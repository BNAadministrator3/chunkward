const encoder = new TextEncoder();
const data = value => `data: ${JSON.stringify(value)}\n\n`;
const chat = (delta, finish_reason = null) => data({ choices: [{ index: 0, delta, finish_reason }] });
const tool = (index, args, name) => ({
  index,
  ...(name ? { id: `call_${index}`, type: 'function' } : {}),
  function: { ...(name ? { name } : {}), arguments: args }
});
const done = 'data: [DONE]\n\n';
const words = ['Meet me ', 'at 月台 ', '🚲', ' at 6.'];
const text = words.join('');
const reply = words.map(content => chat({ content })).join('') + chat({}, 'stop') + done;

export const samples = {
  chat: {
    title: 'Chat text',
    wire: reply,
    expected: { text, done: true, calls: [] }
  },
  tools: {
    title: 'Parallel tools',
    wire: chat({ tool_calls: [tool(0, '{"stop":"', 'route'), tool(1, '{"hour":', 'clock')] }) +
      chat({ tool_calls: [tool(1, '18}'), tool(0, '北門"}')] }) + chat({}, 'tool_calls') + done,
    expected: { text: '', done: true, calls: [
      { name: 'route', arguments: '{"stop":"北門"}' }, { name: 'clock', arguments: '{"hour":18}' }
    ] }
  },
  lines: {
    title: 'SSE line endings',
    wire: ': tick\r\nevent: message\r\ndata: {"choices":\r\ndata: [{"delta":{"content":"café"}}]}\r\n\r\n' +
      ': pulse\r\rdata: [DONE]\r\r',
    expected: { text: 'café', done: true, calls: [] }
  },
  responses: {
    title: 'Responses events',
    wire: words.map(delta => 'event: response.output_text.delta\n' +
      data({ type: 'response.output_text.delta', delta })).join('') +
      'event: response.completed\n' + data({ type: 'response.completed' }),
    expected: { text, done: true, calls: [] }
  }
};

export function bytesFor(name) {
  if (!Object.hasOwn(samples, name)) throw new Error(`Unknown fixture: ${name}`);
  return encoder.encode(samples[name].wire);
}

function events(source) {
  const payloads = [];
  let fields = [];
  const lines = source.split(/\r\n|\r|\n/);
  for (const line of lines.slice(0, -1)) {
    if (line === '') {
      if (fields.length) payloads.push(fields.join('\n'));
      fields = [];
    } else if (line === 'data' || line.startsWith('data:')) {
      fields.push(line.slice(5).replace(/^ /, ''));
    }
  }
  return payloads;
}

function assemble(payloads) {
  const result = { text: '', done: false, calls: [] };
  for (const payload of payloads) {
    if (payload === '[DONE]') {
      result.done = true;
      break;
    }
    const packet = JSON.parse(payload);
    if (packet.type === 'response.completed') result.done = true;
    if (packet.type === 'response.output_text.delta') result.text += packet.delta;
    const delta = packet.choices?.[0]?.delta;
    result.text += delta?.content ?? '';
    for (const part of delta?.tool_calls ?? []) {
      const call = result.calls[part.index] ??= { name: '', arguments: '' };
      call.name += part.function.name ?? '';
      call.arguments += part.function.arguments ?? '';
    }
  }
  return result;
}

export const decoders = {
  reset(chunks) {
    return assemble(events(chunks.map(chunk => new TextDecoder().decode(chunk)).join('')));
  },
  frames(chunks) {
    return assemble(chunks.flatMap(chunk => events(new TextDecoder().decode(chunk))));
  },
  buffered(chunks) {
    const decoder = new TextDecoder();
    const source = chunks.map(chunk => decoder.decode(chunk, { stream: true })).join('') + decoder.decode();
    return assemble(events(source));
  }
};

export function cutsFor(size, plan) {
  if (plan === 'whole') return [];
  if (plan === 'bytes') return Array.from({ length: size - 1 }, (_, index) => index + 1);
  if (plan === 'mixed') {
    const cuts = [];
    const steps = [7, 1, 19, 2, 4, 31];
    for (let end = steps[0]; end < size; end += steps[cuts.length % steps.length]) cuts.push(end);
    return cuts;
  }
  if (Number.isInteger(plan) && plan > 0 && plan < size) return [plan];
  throw new RangeError(`Use whole, bytes, mixed or a cut between 1 and ${size - 1}`);
}

export function split(bytes, plan) {
  const edges = [0, ...cutsFor(bytes.length, plan), bytes.length];
  return edges.slice(1).map((end, index) => bytes.slice(edges[index], end));
}

export function asResponse(chunks) {
  let index = 0;
  const body = new ReadableStream({
    pull(controller) {
      if (index < chunks.length) controller.enqueue(chunks[index++]);
      else controller.close();
    }
  });
  return new Response(body, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } });
}

function stable(value, seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' ||
      (typeof value === 'number' && Number.isFinite(value))) return JSON.stringify(value);
  if (typeof value !== 'object' || seen.has(value)) throw new TypeError('Return a JSON value');
  seen.add(value);
  let serialized;
  if (Array.isArray(value)) {
    serialized = `[${Array.from(value, item => stable(item, seen)).join(',')}]`;
  } else {
    if (![null, Object.prototype].includes(Object.getPrototypeOf(value))) throw new TypeError('Return plain JSON objects');
    const pairs = Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key], seen)}`);
    serialized = `{${pairs.join(',')}}`;
  }
  seen.delete(value);
  return serialized;
}

export async function check(decode, { bytes, expected, plan, first = false } = {}) {
  if (!(bytes instanceof Uint8Array) || !bytes.length) throw new TypeError('Supply nonempty Uint8Array bytes');
  if (plan === undefined && bytes.length > 8192) throw new RangeError('Full scan limited to 8192 bytes; specify one plan');
  const input = new Uint8Array(bytes);
  const run = async trial => {
    try {
      const value = await decode(split(input, trial));
      return { value: JSON.parse(stable(value)) };
    } catch (error) {
      return { error: String(error?.message ?? error) };
    }
  };
  const baseline = await run('whole');
  if ('error' in baseline) throw new Error(`Whole input failed: ${baseline.error}`);
  const target = stable(expected === undefined ? baseline.value : expected);
  if (stable(baseline.value) !== target) throw new Error('Whole input does not match expected output');
  const plans = plan === undefined ? [...cutsFor(input.length, 'bytes'), 'mixed', 'bytes'] : [plan];
  const failed = [];
  let tested = 0;
  let witness;
  for (const trial of plans) {
    cutsFor(input.length, trial);
    const observation = await run(trial);
    tested++;
    if ('error' in observation || stable(observation.value) !== target) {
      failed.push(trial);
      witness ??= { plan: trial, ...observation };
      if (first) break;
    }
  }
  return { size: input.length, tested, failed, expected: baseline.value, witness };
}

export function replay(bytes, plan, expected) {
  const chunksHex = split(bytes, plan).map(chunk =>
    Array.from(chunk, byte => byte.toString(16).padStart(2, '0')).join(''));
  return { format: 'chunkward/1', plan, chunksHex, expected };
}

export function regression(name, cut, language) {
  const bytes = bytesFor(name);
  if (!Number.isInteger(cut)) throw new TypeError('Select a single byte offset');
  const { chunksHex } = replay(bytes, cut);
  const reads = JSON.stringify(chunksHex, null, 2);
  const golden = JSON.stringify(events(samples[name].wire), null, 2);
  const title = `${name} at byte ${cut}`;
  if (language === 'node') return String.raw`import assert from 'node:assert/strict';
import test from 'node:test';

const chunks = ${reads}.map(hex => new Uint8Array(Buffer.from(hex, 'hex')));
const expected = ${golden};

function parse(parts) {
  const decoder = new TextDecoder();
  const text = parts.map(part => decoder.decode(part, { stream: true })).join('') + decoder.decode();
  return text.replace(/\r\n?/g, '\n').split('\n\n').slice(0, -1).flatMap(block => {
    const lines = block.split('\n').filter(line => line.startsWith('data:'));
    return lines.length ? [lines.map(line => line.slice(5).replace(/^ /, '')).join('\n')] : [];
  });
}

test('${title}: whole input matches the fixture', async () => {
  assert.deepEqual(await parse([new Uint8Array(Buffer.concat(chunks))]), expected);
});

test('${title}: splitting does not change the result', async () => {
  assert.deepEqual(await parse(chunks), expected);
});
`;
  if (language === 'python') return String.raw`import codecs
import unittest

CHUNKS = [bytes.fromhex(part) for part in ${reads}]
EXPECTED = ${golden}


def parse(parts):
    decoder = codecs.getincrementaldecoder('utf-8')()
    text = ''.join(decoder.decode(part) for part in parts) + decoder.decode(b'', final=True)
    blocks = text.replace('\r\n', '\n').replace('\r', '\n').split('\n\n')
    payloads = []
    for block in blocks[:-1]:
        lines = [line[5:].removeprefix(' ') for line in block.split('\n') if line.startswith('data:')]
        if lines:
            payloads.append('\n'.join(lines))
    return payloads


class BoundaryTest(unittest.TestCase):
    def test_whole(self):
        self.assertEqual(parse([b''.join(CHUNKS)]), EXPECTED, '${title}')

    def test_split(self):
        self.assertEqual(parse(CHUNKS), EXPECTED, '${title}')


if __name__ == '__main__':
    unittest.main()
`;
  throw new RangeError('Select node or python');
}
