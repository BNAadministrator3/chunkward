import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { bytesFor, check, decoders, replay, samples } from './docs/core.mjs';

const help = `Chunkward · Does your stream parser care where the bytes split?

  node chunkward.mjs demo [reset|frames|buffered] [options]
  node chunkward.mjs check ./my-parser.mjs [options]
  node chunkward.mjs export <offset|whole|mixed|bytes> [--fixture NAME]

  --fixture NAME    ${Object.keys(samples).join(', ')} (default: chat)
  --input FILE      Small local binary fixture instead of --fixture (check only)
  --plan PLAN       Test just one offset or named plan after the baseline
  --first           Stop at the first mismatch
  --json            Machine-readable result; may include your parser output

Adapters export default (chunks: Uint8Array[]) => JSON or Promise<JSON>.
Use trusted local code only. Exit: 0 stable, 1 mismatch, 2 usage or baseline error.`;

function parsePlan(value) {
  if (/^[1-9]\d*$/.test(value)) return Number(value);
  if (['whole', 'mixed', 'bytes'].includes(value)) return value;
  throw new Error(`Invalid plan: ${value}`);
}

async function main([command, ...args]) {
  if (!command || command === '--help' || command === '-h') return console.log(help);
  if (!['check', 'demo', 'export'].includes(command)) throw new Error(help);
  const operand = args[0]?.startsWith('--') ? undefined : args.shift();
  const options = new Map();
  while (args.length) {
    const flag = args.shift();
    if (options.has(flag)) throw new Error(`Duplicate option: ${flag}`);
    if (['--first', '--json'].includes(flag) && command !== 'export') options.set(flag, true);
    else if (flag === '--fixture' || (flag === '--input' && command === 'check') ||
      (flag === '--plan' && command !== 'export')) {
      const value = args.shift();
      if (!value || value.startsWith('--')) throw new Error(`Missing value for ${flag}`);
      options.set(flag, value);
    } else throw new Error(`Unexpected option: ${flag}`);
  }
  const input = options.get('--input');
  if (input && options.has('--fixture')) throw new Error('Choose either --input or --fixture');
  const fixture = options.get('--fixture') ?? 'chat';
  if (input) {
    const info = await stat(input);
    const limit = options.has('--plan') && options.get('--plan') !== 'bytes' ? 1048576 : 8192;
    if (!info.isFile() || info.size > limit) throw new Error(`Use a regular file up to ${limit} bytes`);
  }
  const bytes = input ? new Uint8Array(await readFile(input)) : bytesFor(fixture);
  if (command === 'export') {
    const packet = replay(bytes, parsePlan(operand), samples[fixture].expected);
    return console.log(JSON.stringify(packet, null, 2));
  }
  let decode;
  if (command === 'demo') {
    const name = operand ?? 'reset';
    if (!Object.hasOwn(decoders, name)) throw new Error(`Unknown demo: ${name}`);
    decode = decoders[name];
  } else {
    if (!operand) throw new Error('Provide a trusted local adapter file');
    decode = (await import(pathToFileURL(resolve(operand)).href)).default;
    if (typeof decode !== 'function') throw new TypeError('The adapter must export a default function');
  }
  const result = await check(decode, {
    bytes,
    expected: command === 'demo' ? samples[fixture].expected : undefined,
    plan: options.has('--plan') ? parsePlan(options.get('--plan')) : undefined,
    first: options.has('--first')
  });
  const { size, tested, failed, witness } = result;
  process.exitCode = failed.length ? 1 : 0;
  if (options.has('--json')) return console.log(JSON.stringify(result, null, 2));
  console.log(`${failed.length ? 'FAIL' : 'PASS'}  ${failed.length}/${tested} plans differed · ${size} bytes`);
  if (!witness) return;
  console.log(`First mismatch: --plan ${witness.plan} (${witness.error !== undefined ? 'adapter threw' : 'output changed'})`);
  if (typeof witness.plan === 'number' && !input) {
    const hex = part => Buffer.from(part).toString('hex').match(/../g).join(' ');
    const cut = witness.plan;
    console.log(`${hex(bytes.slice(Math.max(0, cut - 6), cut))} | ${hex(bytes.slice(cut, cut + 6))}`);
  }
  if (command === 'demo') console.log(`Replay: node chunkward.mjs export ${witness.plan} --fixture ${fixture}`);
}

main(process.argv.slice(2)).catch(error => {
  console.error(`chunkward: ${error.message}`);
  process.exitCode = 2;
});
