import { bytesFor, replay, samples } from '../docs/core.mjs';

const selected = {
  chat: [138, 'Split a three-byte character in a chat delta.'],
  tools: [407, 'Preserve interleaved arguments when two calls finish in reverse order.'],
  lines: [82, 'Keep a CRLF pair intact across reads after multiline SSE data.'],
  responses: [286, 'Decode a four-byte emoji split across reads in a named event.']
};

const cases = {};
for (const [name, [cut, purpose]] of Object.entries(selected)) {
  cases[name] = { purpose, packet: replay(bytesFor(name), cut, samples[name].expected) };
}

console.log(JSON.stringify({ format: 'chunkward-catalog/1', cases }, null, 2));
