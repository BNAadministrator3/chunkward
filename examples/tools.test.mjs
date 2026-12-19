import assert from 'node:assert/strict';
import test from 'node:test';
import { asResponse, check } from '../docs/core.mjs';
import { payloads } from './stream.mjs';

async function readCalls(response) {
  const calls = [];
  let done = false;
  for await (const payload of payloads(response.body)) {
    if (payload === '[DONE]') {
      done = true;
      break;
    }
    const message = JSON.parse(payload);
    for (const part of message.choices[0].delta.tool_calls ?? []) {
      const call = calls[part.index] ??= { name: '', arguments: '' };
      call.name += part.function.name ?? '';
      call.arguments += part.function.arguments ?? '';
    }
  }
  return { done, calls: calls.map(call => ({ name: call.name, arguments: JSON.parse(call.arguments) })) };
}

const event = parts => `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: parts } }] })}\n\n`;
const first = event([
  { index: 0, function: { name: 'depart', arguments: '{"city":"' } },
  { index: 1, function: { name: 'arrive', arguments: '{"city":"' } }
]);
const last = [
  { index: 0, function: { arguments: 'Lima"}' } },
  { index: 1, function: { arguments: 'Oslo"}' } }
];
const endings = {
  ordered: event(last),
  reversed: event([...last].reverse()),
  separate: event([last[1]]) + event([last[0]])
};
const expected = {
  done: true,
  calls: [
    { name: 'depart', arguments: { city: 'Lima' } },
    { name: 'arrive', arguments: { city: 'Oslo' } }
  ]
};

for (const [order, ending] of Object.entries(endings)) {
  test(`parallel calls: ${order} fragments retain the intended arguments`, async () => {
    const bytes = new TextEncoder().encode(first + ending + 'data: [DONE]\n\n');
    const result = await check(chunks => readCalls(asResponse(chunks)), { bytes, expected });
    assert.deepEqual(result.failed, [], JSON.stringify(result.witness));
  });
}
