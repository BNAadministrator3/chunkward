import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { regression, samples } from '../docs/core.mjs';

function run(source) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  return spawnSync(process.execPath, ['--test-reporter=tap', '--input-type=module'], { input: source, encoding: 'utf8', env });
}

for (const name of Object.keys(samples)) {
  test(`${name}: exported Node test is self-contained`, () => {
    const result = run(regression(name, 43, 'node'));
    assert.equal(result.status, 0, result.stderr + result.stdout);
    assert.match(result.stdout, /whole input matches the fixture/);
    assert.match(result.stdout, /splitting does not change the result/);
  });
}

test('exported test detects a decoder reset inside a character', () => {
  const source = regression('chat', 138, 'node').replace('stream: true', 'stream: false');
  const result = run(source);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /not ok 2 - chat at byte 138/);
});

test('generated tests only use known fixtures, integer cuts and supported runtimes', () => {
  assert.throws(() => regression('unknown', 4, 'node'));
  assert.throws(() => regression('tools', 'bytes', 'python'));
  assert.throws(() => regression('lines', 1000, 'node'));
  assert.throws(() => regression('chat', 1, 'typo'));
  assert.match(regression('chat', 138, 'python'), /class BoundaryTest/);
});
