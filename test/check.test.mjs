import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { bytesFor, check, cutsFor, decoders, replay, samples, split } from '../docs/core.mjs';
import stream, { payloads } from '../examples/stream.mjs';
import render from '../examples/response.mjs';

const chat = bytesFor('chat');
const cli = (...args) => spawnSync(process.execPath, ['chunkward.mjs', ...args], {
  cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8'
});

for (const [name, { expected }] of Object.entries(samples)) {
  const bytes = bytesFor(name);
  test(`${name}: control matches golden output under every plan`, async () => {
    const result = await check(decoders.buffered, { bytes, expected });
    assert.deepEqual(result.failed, []);
    assert.equal(result.tested, bytes.length + 1);
  });
  test(`${name}: an incremental SSE adapter preserves every payload`, async () => {
    const result = await check(stream, { bytes });
    assert.deepEqual(result.failed, []);
    assert.ok(result.expected.length >= 2);
  });
  test(`${name}: SSE resets lose events; UTF-8 resets lose exactly continuation bytes`, async () => {
    const reset = await check(decoders.reset, { bytes, expected });
    const continuation = Array.from(bytes.keys()).filter(index => (bytes[index] & 192) === 128);
    assert.deepEqual(reset.failed.filter(Number.isInteger), continuation);
    assert.ok(continuation.length);
    const frames = await check(decoders.frames, { bytes, expected });
    assert.ok(frames.failed.includes('bytes'));
    assert.equal(frames.witness.plan, samples[name].wire.indexOf('data:') + 1);
  });
}

test('the documented split isolates the first byte of 月', async () => {
  const result = await check(decoders.reset, { bytes: chat });
  assert.equal(result.size, 417);
  assert.equal(result.witness.plan, 138);
  assert.equal(result.failed.length, 8);
  assert.equal(result.witness.value.text, 'Meet me at ���台 🚲 at 6.');
  assert.deepEqual([...chat.slice(137, 140)], [230, 156, 136]);
});

test('a Web Response adapter consumes streaming chunks and sees completion', async () => {
  for (const name of Object.keys(samples)) {
    const result = await check(render, { bytes: bytesFor(name), plan: 'bytes' });
    assert.equal(result.expected.done, true);
    assert.deepEqual(result.failed, []);
  }
});

test('check reads local wire bytes and rejects conflicting options', () => {
  const result = cli('check', 'examples/stream.mjs', '--input', 'package.json', '--plan', 'mixed', '--json');
  assert.equal(result.status, 0);
  assert.equal(JSON.parse(result.stdout).tested, 1);
  assert.equal(cli('check', 'examples/stream.mjs', '--input', 'docs').status, 2);
  assert.equal(cli('check', 'examples/stream.mjs', '--input', 'package.json', '--fixture', 'chat').status, 2);
});

test('a cut cannot change the original, even with a Node buffer', async () => {
  const bytes = Buffer.from('abc');
  const report = await check(chunks => {
    const first = chunks[0][0];
    chunks[0][0] = 0;
    return first;
  }, { bytes });
  assert.deepEqual(report.failed, []);
  assert.equal(bytes.toString(), 'abc');
});

test('mixed and individual byte plans are lossless and have no empty tails', () => {
  for (const length of [1, 2, 7, 8, 27, 81, 137]) {
    for (const plan of ['whole', 'mixed', 'bytes']) {
      const chunks = split(chat.slice(0, length), plan);
      assert.ok(chunks.every(chunk => chunk.length));
      assert.deepEqual(new Uint8Array(Buffer.concat(chunks)), chat.slice(0, length));
    }
  }
  assert.deepEqual(cutsFor(33, 'mixed'), [7, 8, 27, 29]);
});

test('an adapter exception can be replayed and short circuits --first', async () => {
  const parse = chunks => {
    if (chunks.length > 1 && chunks[0].length === 4) throw new Error('lost state');
    return false;
  };
  const result = await check(parse, { bytes: chat, first: true });
  assert.deepEqual(result.witness, { plan: 4, error: 'lost state' });
  assert.equal(result.tested, 4);
  const packet = replay(chat, result.witness.plan, result.expected);
  assert.throws(() => parse(packet.chunksHex.map(hex => Buffer.from(hex, 'hex'))), /lost state/);
});

test('comparison ignores key order, but not array order', async () => {
  const report = await check(chunks => chunks.length > 1 ? { b: 1, a: [2, 3] } : { a: [2, 3], b: 1 }, { bytes: chat, plan: 3 });
  assert.deepEqual(report.failed, []);
  const changed = await check(chunks => chunks.length > 1 ? [2, 3] : [3, 2], { bytes: chat, plan: 3 });
  assert.deepEqual(changed.failed, [3]);
});

test('invalid baseline, non-JSON outputs and invalid plans cannot silently pass', async () => {
  for (const value of [undefined, NaN, Infinity, new Date(), 1n]) {
    await assert.rejects(check(() => value, { bytes: chat }), /Whole input failed/);
  }
  await assert.rejects(check(() => '', { bytes: chat, expected: 'ok' }), /does not match/);
  await assert.rejects(check(stream, { bytes: new Uint8Array(8193) }), /limited/);
  for (const plan of [-1, 0, chat.length, 1.5, 'no']) assert.throws(() => split(chat, plan), RangeError);
});

test('incremental decoder dispatches before EOF and rejects malformed UTF-8', async () => {
  const encode = value => new TextEncoder().encode(value);
  async function* source() {
    yield encode('data: abc\r');
    yield encode('\n\r');
    throw new Error('unexpected read');
  }
  assert.equal((await payloads(source()).next()).value, 'abc');
  assert.deepEqual(await stream([encode('data: 1\n\ndata: 2\n')]), [1]);
  await assert.rejects(stream([Uint8Array.of(0xe6)]), TypeError);
});

test('CLI exit statuses, JSON and exact replay', () => {
  const mismatch = cli('demo', '--first', '--json');
  assert.equal(mismatch.status, 1);
  assert.equal(JSON.parse(mismatch.stdout).witness.plan, 138);
  assert.equal(cli('check', 'examples/stream.mjs').status, 0);
  assert.equal(cli('demo', '--plan', '0').status, 2);
  assert.equal(cli('demo', '--fixture', 'constructor').status, 2);
  const packet = JSON.parse(cli('export', '138').stdout);
  assert.equal(packet.chunksHex[0].length, 276);
  assert.deepEqual(Buffer.from(packet.chunksHex.join(''), 'hex'), Buffer.from(chat));
  assert.deepEqual(packet.expected, samples.chat.expected);
});
