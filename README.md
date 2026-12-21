# Chunkward

**Find the byte that breaks your AI streaming client.** Split the same server-sent events (SSE) at every byte boundary, then save a standalone Python or Node.js regression test. No model, API key or package install.

[Open the interactive lab](https://bnaadministrator3.github.io/chunkward/) · [Download the offline lab](https://github.com/BNAadministrator3/chunkward/releases/latest/download/chunkward.html) · [中文说明](README.zh-CN.md)

**Try it:** [Open byte 138](https://bnaadministrator3.github.io/chunkward/#fixture=chat&mode=reset&cut=138). Switch from **Reset UTF-8** to **Keep both**. The broken character comes back without changing a single byte.

```text
one read      Meet me at 月台 🚲 at 6.
two reads     Meet me at ���台 🚲 at 6.
                       E6 | 9C 88     ← cut after byte 138, inside 月
```

An HTTP read can end inside a character, a line, or a tool argument. Even English can break: [split the apostrophe in “It’s”](https://bnaadministrator3.github.io/chunkward/unicode.html#sample=english&cut=42), then compare it with an ASCII-only control.

**No clone needed:** open the [Python case](https://bnaadministrator3.github.io/chunkward/#fixture=chat&mode=reset&cut=138) or [Node.js case](https://bnaadministrator3.github.io/chunkward/#fixture=chat&mode=reset&cut=138&runtime=node). Select **Python or Node.js regression test**, then **Save test**. Run `python test_chat_138.py` or `node --test chat_138.test.mjs`. Both checks should pass with the included stateful reader. Replace `parse` with your reader to test your own code. **Copy link** preserves the fixture, decoder, cut and runtime for a teammate.

[Test Vercel AI SDK and LangChain.js](examples/sdk/README.md) · [SSE test fixtures (JSON)](https://bnaadministrator3.github.io/chunkward/fixtures.json) · [Plain-text index](https://bnaadministrator3.github.io/chunkward/llms.txt)

**What if every cut passes?** [Swap two parallel tool calls](https://bnaadministrator3.github.io/chunkward/parallel-tools.html) and see how valid JSON can turn Lima → Oslo into Oslo → Lima. [Run the regression test](examples/tools.test.mjs).

More byte splits: [interleaved tool arguments](https://bnaadministrator3.github.io/chunkward/#fixture=tools&mode=frames&cut=145) · [a split across SSE lines](https://bnaadministrator3.github.io/chunkward/#fixture=lines&mode=frames&cut=43).

![The lab marks seven single cuts in orange and shows the damaged text at byte 138](media/lab.png)

## Scan every cut from the CLI

Use Node.js 20+ in a clone. No `npm install` step.

```sh
git clone https://github.com/BNAadministrator3/chunkward.git
cd chunkward
node chunkward.mjs demo
```

The first command inside the repo **intentionally exits 1**. Its decoder starts over on every read. On the 417-byte fixture, 7 of 416 single cuts break the text. The CLI also tries uneven chunks and one byte at a time. The latter fails too: **8 of 418 plans**.

```sh
node chunkward.mjs demo buffered
node chunkward.mjs check examples/response.mjs --fixture tools
node chunkward.mjs check examples/stream.mjs --fixture lines
```

These should pass. The [buffered control](docs/core.mjs) is deliberately simple; the [incremental example](examples/stream.mjs) dispatches complete SSE payloads before the stream ends.

## Replay through Vercel AI SDK and LangChain.js

The [optional SDK example](examples/sdk/README.md) injects the same byte chunks into both clients' Chat Completions readers. It checks text, finish reasons, tool IDs and parsed arguments. No API calls or tool execution. Only this example requires npm packages and Node.js 22+.

```sh
cd examples/sdk
npm install --ignore-scripts --no-audit --no-fund
node verify.mjs --full
cd ../..
```

The full run covers 418 text plans and 534 parallel tool plans **per client**. These are independent checks against specific package versions and synthetic responses, not official integrations or guarantees about live providers.

**Can a reply look complete but still be interrupted?** Run `node verify.mjs --completion` in `examples/sdk`. The [completion checks](examples/sdk/README.md#do-not-treat-text-as-completion) keep every word and tool argument intact while independently removing `finish_reason` and `[DONE]`. You can also import the helper into your own tests without installing either SDK.

## Test your code, not our demo

Write a local `adapter.mjs` next to the CLI. Create fresh parser state **on every call**. Return just the observable output: text, ordered tool arguments, final state, or a sequence of UI updates. Leave out clocks, random IDs and read counts.

```js
import { asResponse } from './docs/core.mjs';
import { consumeReply } from './your-client.mjs';

export default async function adapter(chunks) {
  const response = asResponse(chunks);
  return await consumeReply(response);
}
```

`asResponse` supplies a real Web `Response` with an SSE content type, not a network request. Already accept `Uint8Array[]`? Export that function directly. [Here is a complete runnable adapter.](examples/response.mjs)

```sh
node chunkward.mjs check adapter.mjs --fixture chat --first
node chunkward.mjs check adapter.mjs --fixture chat --plan 138 --json
node chunkward.mjs check adapter.mjs --input synthetic.bin --plan mixed
```

Use `check` as a CI step: **0** stable, **1** changed output or exception after splitting, **2** invalid setup or failed whole-input baseline. `--first` stops at the earliest failing plan. `--json` includes the baseline, failed plans and first observation. Only use trusted adapters: they run as ordinary local code. Errors and JSON output can contain fixture data. Never share real transcripts or credentials.

| Fixture | What crosses the boundary | What to assert |
| --- | --- | --- |
| `chat` | CJK characters, an emoji, a final marker | Text and completion |
| `tools` | Two interleaved calls completed in reverse order | Arguments accumulated by index |
| `lines` | Comments, multiline data, CRLF and bare CR | Dispatch at the blank line |
| `responses` | Named text deltas and completion | Event-specific handling |

## Check parallel tool calls, including the right answer

```sh
node --test examples/tools.test.mjs
```

This [runnable example](examples/tools.test.mjs) reads a Web `Response` and checks two final tool arguments under ordered, reversed and separate fragments. It scans every single byte cut plus two chunk schedules for each stream. Replace `readCalls` with your own response consumer and keep the independent expected value.

Why assert an expected value too? A parser can consistently assign one call's arguments to another. With identical argument shapes, both JSON objects can still be valid. Matching the uncut result alone would miss the mistake. Accumulate by `tool_calls[].index`, including when only one call appears in a read.

## Take one failure to another language

The [fixture catalog](docs/fixtures.json) is plain JSON for test runners, coding agents and humans. Each case includes two exact reads and an expected result. For example, after saving it as `fixtures.json`, Python can reconstruct the two reads without any dependencies:

```python
import json
from pathlib import Path

catalog = json.loads(Path('fixtures.json').read_bytes())
packet = catalog['cases']['chat']['packet']
reads = [bytes.fromhex(part) for part in packet['chunksHex']]
assert list(map(len, reads)) == [138, 279]
```

Pass the reads separately to your parser and compare its result with `packet['expected']`. Other case keys: `tools`, `lines`, `responses`. The catalog contains synthetic data, not executable tools. For a reproducible CI input, pin the file to a reviewed commit rather than fetching the latest copy at test time.

Click **Replay JSON** in the lab or run:

```sh
node chunkward.mjs export 138 | python examples/replay.py
```

The Python standard-library example reads the exact 138 + 279 bytes, demonstrates the broken decoder and checks a stateful one. You can also run `python examples/replay.py chunkward-chat-138.json` with the browser download. The artifact is plain data: `chunksHex` holds one hex string per read; `expected` is the synthetic fixture's semantic result, not your adapter's output. [Packet format and test design →](GUIDE.md)

## What a green run means

The adapter returned equivalent JSON for the plans tested. It can still be **consistently wrong**. Assert expected content separately or pass `expected` to the [library API](GUIDE.md). This is not a provider emulator, a latency benchmark, or an exhaustive search over all combinations of cuts. The fixtures are small, invented protocol subsets.

Run `node --test` for the regression suite. Build a new standalone HTML file with `node scripts/pack.mjs chunkward.html`. No third-party runtime assets or telemetry. The hosted demo is served by GitHub Pages; the offline file needs no server.

## Have a split we missed?

An especially useful report is a **small invented byte sequence** with a cut, the intended result and the observed result. [Report a case](https://github.com/BNAadministrator3/chunkward/issues/new?template=boundary.md) or [contribute a fixture](CONTRIBUTING.md). No production data, please.

[License](LICENSE)
