# Boundary testing in practice

## Export a standalone regression test

The lab can generate a Python 3.9+ `unittest` file or a Node 20+ `node:test` file at the selected offset. Each embeds two byte strings and the expected ordered SSE `data` payloads, including `[DONE]` if present. The example preserves UTF-8 state, then reads complete events from the joined text. It is a small control for these fixtures, not a general-purpose SSE client. It does not run your code in the browser.

Keep the whole-input test as a control. Replace `parse` with your own fresh reader and adapt the expected value if you return semantic events rather than payload strings. If both tests fail, check the expected shape first. If only the split test fails, you have isolated a chunk-dependent change. For example, replacing the Python reader's incremental decode with a separate `part.decode('utf-8')` on each part of `chat` at 138 should break the split test but not the whole one.

## A meaningful assertion

A parser that always returns `null` is perfectly invariant. To rule that out, compare the uncut pass with a value you chose independently. For example, this checks a real application contract: did both tool calls survive in the right order?

```js
import assert from 'node:assert/strict';
import { bytesFor, check, samples } from './docs/core.mjs';
import parse from './my-tool-adapter.mjs';

const result = await check(parse, {
  bytes: bytesFor('tools'),
  expected: samples.tools.expected,
  first: true
});
assert.deepEqual(result.failed, [], JSON.stringify(result.witness));
```

The fixture expects `{text, done, calls}`. Each call holds `name` and the original `arguments` string. If your app parses arguments into objects, use your own expected shape. Avoid returning raw stream objects, errors, dates or maps. Comparison ignores object key order, but preserves array order and string contents. `check` always runs the baseline first, then gives each trial a new array of copied `Uint8Array` chunks. Provide fresh state in the adapter; do not reuse a consumed response.

## Plans

For `N` bytes, offset `k` means `[0,k)` followed by `[k,N)`. A full run tries `1` through `N-1`, then `mixed` (repeating lengths 7, 1, 19, 2, 4, 31), then `bytes` (one byte per read). The last chunk may be short. `whole` repeats the baseline, useful for checking determinism. Two plans can coincide on short inputs. This does not model delivery timing, a missing final event, or every possible partition.

Full scans process a quadratic number of bytes. Keep invented fixtures small. The CLI caps regular input files at 8,192 bytes for full and bytewise runs and 1 MiB for other explicit plans. The library caps full scans at 8,192 bytes. To isolate a bug, reduce your synthetic stream and re-run `--first`; the earliest offset is not necessarily the smallest input.

## Replay contract: `chunkward/1`

The download records a plan, the ordered chunks as lowercase pairs of hex digits, and the fixture's expected semantic result. The chunks, not the plan name, define the exact read boundaries. Decode each string into bytes separately. Do **not** decode each string into Unicode before feeding your client.

```js
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import parse from './my-adapter.mjs';

const packet = JSON.parse(await readFile('chunkward-chat-138.json', 'utf8'));
assert.equal(packet.format, 'chunkward/1');
const chunks = packet.chunksHex.map(hex => new Uint8Array(Buffer.from(hex, 'hex')));
assert.deepEqual(await parse(chunks), await parse([new Uint8Array(Buffer.concat(chunks))]));
```

Only the built-in synthetic fixtures have a CLI export command. For other inputs keep replays local. In a public bug report, write a fresh minimal fixture rather than editing a real conversation.

## Where to fix a failure

1. **Replacement characters:** preserve the decoder, including pending UTF-8 bytes, and flush it once at EOF.
2. **Missing JSON:** decode text first, carry unfinished lines between reads, and dispatch accumulated SSE data only at a blank line. CR followed by LF across reads is still one line ending.
3. **Mixed-up tools:** accumulate argument fragments by call index. The closing fragment for call 1 can arrive before the closing fragment for call 0. Do not execute a tool to test its parser.
4. **No completion:** assert the terminal signal as well as text. A text-only comparison cannot detect a spinner that never stops.

The demo reads selected fields from synthetic events only. It is not a production SSE implementation. The incremental example yields data payloads, not retry policy, IDs or connection management. The browser's bar chart shows only single cuts; the CLI exercises two additional schedules.
