import assert from 'node:assert/strict';
import { asResponse, bytesFor, check } from '../../docs/core.mjs';
import { expected, verifyCompletion } from './completion.mjs';

const baseURL = 'https://replay.invalid/v1';
const apiKey = 'synthetic-placeholder';
const model = 'fixture-chat';

process.env.LANGSMITH_TRACING = 'false';
process.env.LANGCHAIN_TRACING_V2 = 'false';
process.env.LANGCHAIN_TRACING = 'false';
globalThis.fetch = async () => { throw new Error('Unexpected network request'); };

const { streamText, tool } = await import('ai');
const { createOpenAI } = await import('@ai-sdk/openai');
const { z } = await import('zod');
const { ChatOpenAI } = await import('@langchain/openai');

const tools = {
  route: tool({ inputSchema: z.object({ stop: z.string() }) }),
  clock: tool({ inputSchema: z.object({ hour: z.number() }) })
};

async function vercel(fetch) {
  const provider = createOpenAI({ apiKey, baseURL, fetch });
  const stream = streamText({ model: provider.chat(model), tools, prompt: 'Replay', maxRetries: 0 });
  const calls = [];
  let text = '';
  let finish = null;
  for await (const part of stream.fullStream) {
    if (part.type === 'error' || part.type === 'tool-error') throw part.error;
    if (part.type === 'text-delta') text += part.text;
    if (part.type === 'tool-call') {
      if (part.invalid) throw new Error('Invalid tool call');
      calls.push({ id: part.toolCallId, name: part.toolName, input: part.input });
    }
    if (part.type === 'finish') finish = part.finishReason;
  }
  return { text, calls, finish };
}

async function langchain(fetch) {
  const client = new ChatOpenAI({
    model, apiKey, streamUsage: false, maxRetries: 0, configuration: { baseURL, fetch }
  });
  let message;
  for await (const part of await client.stream('Replay')) {
    message = message ? message.concat(part) : part;
  }
  assert.ok(message, 'Missing message');
  assert.equal(message.invalid_tool_calls?.length ?? 0, 0);
  const calls = message.tool_calls.map(call => ({ id: call.id, name: call.name, input: call.args }));
  const reason = message.response_metadata.finish_reason;
  return { text: message.content, calls, finish: reason === 'tool_calls' ? 'tool-calls' : reason };
}

function adapter(reader) {
  return async chunks => {
    let requests = 0;
    const output = await reader(async request => {
      assert.equal(String(request.url ?? request), `${baseURL}/chat/completions`);
      assert.equal(++requests, 1);
      return asResponse(chunks);
    });
    assert.equal(requests, 1);
    return output;
  };
}

const full = process.argv.includes('--full');
for (const reader of [vercel, langchain]) {
  if (process.argv.includes('--completion')) {
    const results = await verifyCompletion(adapter(reader));
    const missing = results.filter(row => !row.hasReason).map(row => row.finish ?? 'absent');
    console.log(`PASS ${reader.name}: ${results.length} completion checks; missing reason: ${[...new Set(missing)].join(', ')}`);
    if (!full) continue;
  }
  for (const [name, value] of Object.entries(expected)) {
    const bytes = bytesFor(name);
    const plans = full ? [undefined] : [name === 'chat' ? 138 : 407, 'mixed', 'bytes'];
    let tested = 0;
    for (const plan of plans) {
      const report = await check(adapter(reader), { bytes, expected: value, plan, first: true });
      assert.deepEqual(report.failed, [], `${reader.name}/${name}: ${JSON.stringify(report.witness)}`);
      tested += report.tested;
    }
    console.log(`PASS ${reader.name}/${name}: ${tested} split plans plus whole-input control`);
  }
}
