import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { bytesFor, decoders, samples } from '../docs/core.mjs';

const catalog = JSON.parse(readFileSync(new URL('../docs/fixtures.json', import.meta.url), 'utf8'));
const index = readFileSync(new URL('../docs/llms.txt', import.meta.url), 'utf8');

test('published catalog matches the generator and covers every synthetic fixture', () => {
  const generator = fileURLToPath(new URL('../scripts/fixtures.mjs', import.meta.url));
  const generated = JSON.parse(execFileSync(process.execPath, [generator], { encoding: 'utf8' }));
  assert.deepEqual(catalog, generated);
  assert.equal(catalog.format, 'chunkward-catalog/1');
  assert.deepEqual(Object.keys(catalog.cases).sort(), Object.keys(samples).sort());
});

for (const [name, { packet }] of Object.entries(catalog.cases)) {
  test(`${name}: public data replay and linked browser case agree`, () => {
    assert.equal(packet.format, 'chunkward/1');
    const chunks = packet.chunksHex.map(hex => {
      assert.match(hex, /^(?:[0-9a-f]{2})+$/);
      return Buffer.from(hex, 'hex');
    });
    assert.equal(chunks.length, 2);
    assert.equal(chunks[0].length, packet.plan);
    assert.deepEqual(Buffer.concat(chunks), Buffer.from(bytesFor(name)));
    assert.deepEqual(decoders.buffered(chunks), packet.expected);
    const mode = name === 'lines' ? 'frames' : 'reset';
    assert.ok(index.includes(`#fixture=${name}&mode=${mode}&cut=${packet.plan})`));
    assert.notDeepEqual(decoders[mode](chunks), packet.expected);
  });
}
