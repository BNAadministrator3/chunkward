import { decoders, replay, split } from './core.mjs';
import { cases, makeCase } from './unicode-cases.mjs';

const byId = id => document.getElementById(id);
const selector = byId('sample');
const slider = byId('cut');
const map = byId('map');
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join(' ').toUpperCase();
let sample;
let failures;
for (const [name, [label]] of Object.entries(cases)) selector.add(new Option(label, name));

function move(cut) {
  const { bytes, lang } = sample;
  const chunks = split(bytes, cut);
  const reset = decoders.reset(chunks).text;
  const kept = decoders.buffered(chunks).text;
  const mismatch = reset !== kept;
  slider.value = cut;
  map.querySelector('[data-current]')?.removeAttribute('data-current');
  map.children[cut - 1].dataset.current = '';
  byId('position').textContent = cut;
  byId('left').textContent = hex(bytes.slice(Math.max(0, cut - 5), cut));
  byId('right').textContent = hex(bytes.slice(cut, cut + 5));
  byId('reset').textContent = reset;
  byId('kept').textContent = kept;
  for (const id of ['reset', 'kept']) {
    byId(id).lang = lang;
    byId(id).dir = lang === 'ar' ? 'rtl' : 'auto';
  }
  byId('reset').classList.toggle('bad', mismatch);
  byId('state').classList.toggle('bad', mismatch);
  byId('state').textContent = mismatch ? 'Mismatch' : 'Stable';
  byId('explanation').textContent = mismatch
    ? 'The cut is inside a UTF-8 sequence. The second decoder sees continuation bytes without their start.'
    : failures.length ? 'This cut is between complete code points. Choose an orange bar to split one.'
      : 'Every character here takes one byte. An ASCII-only test would miss this bug.';
  byId('share').textContent = 'Copy link';
}

function store() {
  history.replaceState(null, '', `#sample=${selector.value}&cut=${slider.value}`);
}

function scan(name, cut) {
  selector.value = name;
  sample = makeCase(name);
  const { bytes, expected } = sample;
  failures = [];
  map.replaceChildren();
  slider.max = bytes.length - 1;
  map.style.setProperty('--cuts', slider.max);
  for (let offset = 1; offset < bytes.length; offset++) {
    const bar = document.createElement('i');
    if (decoders.reset(split(bytes, offset)).text !== expected.text) {
      failures.push(offset);
      bar.className = 'miss';
    }
    bar.title = `Cut ${offset}`;
    bar.onclick = () => { move(offset); store(); };
    map.append(bar);
  }
  byId('headline').textContent = `${failures.length} of ${slider.max} cuts change the text`;
  byId('next').disabled = !failures.length;
  byId('compare').textContent = name === 'ascii' ? 'Try curly punctuation' : 'Try ASCII instead';
  move(Number.isInteger(cut) && cut > 0 && cut < bytes.length ? cut : (failures[0] ?? 1));
}

function load() {
  const params = new URLSearchParams(location.hash.slice(1));
  const name = params.get('sample');
  scan(Object.hasOwn(cases, name) ? name : 'english', Number(params.get('cut')));
}
slider.oninput = () => move(Number(slider.value));
slider.onchange = store;
selector.onchange = () => { scan(selector.value); store(); };
byId('compare').onclick = () => { scan(selector.value === 'ascii' ? 'english' : 'ascii'); store(); };
byId('next').onclick = () => { move(failures.find(cut => cut > Number(slider.value)) ?? failures[0]); store(); };
byId('share').onclick = async () => {
  store();
  try {
    await navigator.clipboard.writeText(location.href);
    byId('share').textContent = 'Copied';
  } catch {
    byId('share').textContent = 'Copy address bar';
  }
};
byId('save').onclick = () => {
  const packet = replay(sample.bytes, Number(slider.value), sample.expected);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(packet, null, 2)], { type: 'application/json' }));
  link.download = `chunkward-${selector.value}-${slider.value}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1500);
};
window.addEventListener('hashchange', load);
load();
