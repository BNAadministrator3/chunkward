# Replay the same SSE bytes through two JavaScript clients

Do you lose text or mix up parallel tool arguments after updating a client? This optional example sends the same synthetic response through **Vercel AI SDK** and **LangChain.js**. It tests their Chat Completions readers, not a live model or real service.

## Run it

From the repository root, with Node.js 22+ and npm:

```sh
cd examples/sdk
npm install --ignore-scripts --no-audit --no-fund
node verify.mjs
node verify.mjs --full
```

Only the optional installation needs the npm registry. No model key is needed. Run this as a standalone process, not inside a server: the example disables tracing flags and replaces the process's default `fetch` with a function that rejects requests. Both SDKs receive a local fetch implementation that returns a fresh `Response` for each trial. The URL uses the reserved `.invalid` suffix. No tool handler is installed or executed.

The quick check exercises a known split inside a character, mixed lengths and one byte per read. The full check adds every possible single cut instead of just the selected one. Each client gets 418 split plans for `chat` and 534 for `tools`, plus the uncut controls. An exception or a changed result fails the process.

| What is checked | Expected result |
| --- | --- |
| Text deltas | CJK characters and the bicycle emoji survive exactly; finish reason is `stop` |
| Interleaved calls | `call_0` is `route` with stop `北門`; `call_1` is `clock` with hour `18` |
| Completion | Both client-specific spellings of the tool-call finish reason normalize to `tool-calls` |

## Use your own client

In [verify.mjs](verify.mjs), add a reader that accepts the injected fetch function, creates a new client per trial and returns `{ text, calls, finish }`. Keep the expected result independent of the streamed output. Returning text alone can hide a lost tool call or missing finish event.

The two libraries are optional: the core CLI and browser lab still require no packages. The [manifest](package.json) records the direct versions used by the example. This is an independent compatibility exercise, not an endorsement or an official integration. It covers only these synthetic events, not every provider, SDK version, retry policy or transport.

## Do not treat text as completion

Run `node verify.mjs --completion` in this folder. Each client processes two payloads with four different endings and four read schedules. The text, tool IDs and arguments stay identical. Only the two final events vary.

| Final events in these fixtures | Vercel AI SDK | LangChain.js |
| --- | --- | --- |
| Finish reason and `[DONE]` | `stop` or `tool-calls` | `stop` or `tool_calls` |
| Finish reason only | Same as complete | Same as complete |
| `[DONE]` only | `interrupted` | No finish reason |
| Neither | `interrupted` | No finish reason |

These are observations for the pinned readers, not a universal rule. The test requires the expected reason for each complete payload. A missing reason must not turn into success just because `[DONE]` arrived. The fixtures end at event boundaries; they do not simulate a socket error or partial JSON.

To run the same contract in an existing Node test suite, import the [dependency-free helper](completion.mjs), not the standalone runner. It does not change global fetch, environment variables or tracing settings. From this directory:

```js
import { verifyCompletion } from './completion.mjs';
import { asResponse } from '../../docs/core.mjs';
import { consumeReply } from './your-reader.mjs';

await verifyCompletion(chunks => consumeReply(asResponse(chunks)));
```

The reader must return `{ text, calls, finish }` for each new response. Each call is `{ id, name, input }`. Map `tool_calls` to `tool-calls`; use `null` or `interrupted` for a missing reason. Keep the `finish` property even when its value is null. A thrown assertion identifies the fixture, the two markers and the split plan.
