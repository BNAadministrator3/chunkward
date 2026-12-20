import assert from 'node:assert/strict';
import test from 'node:test';
import { check, decoders } from '../docs/core.mjs';
import { cases, makeCase } from '../docs/unicode-cases.mjs';
import stream from '../examples/stream.mjs';

for (const name of Object.keys(cases)) {
  test(`UTF-8: ${name} survives every single cut and both multi-read plans`, async () => {
    const { bytes, event, expected } = makeCase(name);
    const parsed = await check(stream, { bytes, expected: [event, '[DONE]'] });
    assert.deepEqual(parsed.failed, []);
    const stateful = await check(decoders.buffered, { bytes, expected });
    assert.deepEqual(stateful.failed, []);
    const broken = await check(decoders.reset, { bytes, expected });
    const interior = Array.from(bytes.keys()).filter(index => (bytes[index] & 192) === 128);
    assert.deepEqual(broken.failed.filter(Number.isInteger), interior);
    assert.equal(interior.length === 0, name === 'ascii');
  });
}
