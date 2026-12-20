import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyCompletion } from '../examples/sdk/completion.mjs';
import { asResponse } from '../docs/core.mjs';
import { payloads } from '../examples/stream.mjs';

async function consume(response) {
  const calls = [];
  let text = '';
  let finish = null;
  for await (const value of payloads(response.body)) {
    if (value === '[DONE]') break;
    const { delta, finish_reason } = JSON.parse(value).choices[0];
    text += delta.content ?? '';
    if (finish_reason) finish = finish_reason.replace('_', '-');
    for (const part of delta.tool_calls ?? []) {
      const call = calls[part.index] ??= { id: part.id, name: part.function.name, args: '' };
      call.args += part.function.arguments;
    }
  }
  return { text, finish, calls: calls.map(({ id, name, args }) => ({ id, name, input: JSON.parse(args) })) };
}

test('a response reader preserves payloads across all four endings', async () => {
  const results = await verifyCompletion(chunks => consume(asResponse(chunks)));
  assert.equal(results.length, 32);
  assert.equal(results.filter(row => row.finish === null).length, 16);
  assert.equal(results.filter(row => row.hasDone && !row.hasReason).length, 8);
});

test('a text-only reader cannot accidentally pass by dropping its finish field', async () => {
  await assert.rejects(verifyCompletion(async chunks => {
    const { text, calls } = await consume(asResponse(chunks));
    return { text, calls };
  }), /Reader omitted finish/);
});

test('a reader that infers success from the sentinel fails despite correct text', async () => {
  await assert.rejects(verifyCompletion(async chunks => {
    const result = await consume(asResponse(chunks));
    if (Buffer.concat(chunks).includes('[DONE]')) result.finish ??= 'stop';
    return result;
  }), /Unexpected finish: chat, finish_reason=false, \[DONE\]=true/);
});
