import assert from 'node:assert/strict';
import { samples, split } from '../../docs/core.mjs';

export const expected = {
  chat: { text: samples.chat.expected.text, calls: [], finish: 'stop' },
  tools: { text: '', calls: [
    { id: 'call_0', name: 'route', input: { stop: '北門' } },
    { id: 'call_1', name: 'clock', input: { hour: 18 } }
  ], finish: 'tool-calls' }
};

export async function verifyCompletion(read) {
  const observations = [];
  for (const [name, target] of Object.entries(expected)) {
    const frames = samples[name].wire.trimEnd().split('\n\n');
    const done = frames.pop();
    const finish = frames.pop();
    assert.equal(done, 'data: [DONE]');
    assert.equal(JSON.parse(finish.slice(6)).choices[0].finish_reason, name === 'chat' ? 'stop' : 'tool_calls');
    for (const hasReason of [true, false]) {
      for (const hasDone of [true, false]) {
        const events = [...frames];
        if (hasReason) events.push(finish);
        if (hasDone) events.push(done);
        const bytes = new TextEncoder().encode(events.join('\n\n') + '\n\n');
        for (const plan of ['whole', name === 'chat' ? 138 : 407, 'mixed', 'bytes']) {
          const result = await read(split(bytes, plan));
          const context = `${name}, finish_reason=${hasReason}, [DONE]=${hasDone}, plan=${plan}`;
          assert.equal(result.text, target.text, context);
          assert.deepEqual(result.calls, target.calls, context);
          assert.ok(Object.hasOwn(result, 'finish'), `Reader omitted finish: ${context}`);
          if (hasReason) assert.equal(result.finish, target.finish, context);
          else assert.ok(result.finish == null || result.finish === 'interrupted', `Unexpected finish: ${context}`);
          observations.push({ name, hasReason, hasDone, plan, finish: result.finish ?? null });
        }
      }
    }
  }
  return observations;
}
