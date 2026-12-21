import { bytesFor, check, decoders, regression, replay, samples, split } from './core.mjs';

const byId = id => document.getElementById(id);
const selector = byId('fixture');
const slider = byId('cut');
const grid = byId('map');
const modes = Array.from(document.querySelectorAll('[data-mode]'));
const tips = {
  reset: 'One decoder per chunk can replace a partial character with �. Keep a single TextDecoder, use { stream: true }, then flush it at the end.',
  frames: 'A network read is not an SSE event. Keep unfinished lines and data fields across reads. Only dispatch an event at a blank line.',
  buffered: 'This control preserves UTF-8 state and joins decoded text before parsing events. For a live UI, keep partial lines instead of waiting for the whole reply.'
};
const format = value => {
  if (value.calls.length) return value.calls.map(call => `${call.name}(${call.arguments})`).join('\n') + (value.done ? '' : ' [unfinished]');
  return (value.text || '∅') + (value.done ? '' : ' [unfinished]');
};
const hex = part => Array.from(part, byte => byte.toString(16).toUpperCase().padStart(2, '0')).join(' ');
let mode, bytes, failures, current;
for (const [key, sample] of Object.entries(samples)) selector.add(new Option(sample.title, key));

function move(offset) {
  const bad = failures.includes(offset);
  slider.value = offset;
  if (current) current.removeAttribute('data-current');
  current = grid.children[offset - 1];
  current.dataset.current = '';
  byId('position').textContent = offset;
  byId('state').textContent = bad ? 'Mismatch' : 'Stable';
  byId('state').classList.toggle('bad', bad);
  byId('before').textContent = hex(bytes.slice(Math.max(offset - 6, 0), offset));
  byId('after').textContent = hex(bytes.slice(offset, offset + 6));
  const observed = byId('observed');
  try {
    observed.textContent = format(decoders[mode](split(bytes, offset)));
  } catch {
    observed.textContent = 'Incomplete JSON event';
  }
  observed.classList.toggle('bad', bad);
  updateTest();
}

async function scan(next, requested) {
  mode = next;
  const name = selector.value;
  bytes = bytesFor(name);
  const expected = samples[name].expected;
  const result = await check(decoders[mode], { bytes, expected });
  failures = result.failed.filter(Number.isInteger);
  const total = bytes.length - 1;
  for (const button of modes) button.setAttribute('aria-pressed', button.dataset.mode === mode);
  byId('headline').textContent = `${failures.length} of ${total} cuts change the reply`;
  byId('end').textContent = total;
  byId('summary').textContent = `${bytes.length} bytes · one cut per bar`;
  byId('next').disabled = !failures.length;
  byId('advice').textContent = tips[mode];
  byId('whole').textContent = format(expected);
  byId('command').textContent = `node chunkward.mjs check examples/stream.mjs --fixture ${name}`;
  slider.max = total;
  grid.replaceChildren();
  for (let offset = 1; offset <= total; offset++) {
    const bar = document.createElement('i');
    if (failures.includes(offset)) bar.className = 'miss';
    bar.title = `Cut ${offset}`;
    bar.onclick = () => move(offset);
    grid.append(bar);
  }
  move(Number.isInteger(requested) && requested > 0 && requested <= total ? requested : failures[0] ?? Math.floor(total / 2));
}

function load() {
  const params = new URLSearchParams(location.hash.slice(1));
  const name = params.get('fixture');
  const choice = params.get('mode');
  byId('language').value = params.get('runtime') === 'node' ? 'node' : 'python';
  selector.value = Object.hasOwn(samples, name) ? name : 'chat';
  scan(Object.hasOwn(decoders, choice) ? choice : 'reset', Number(params.get('cut')));
}

selector.onchange = () => scan(mode);
for (const button of modes) button.onclick = () => scan(button.dataset.mode, button.dataset.mode === 'buffered' ? +slider.value : 0);
slider.oninput = () => move(+slider.value);
byId('next').onclick = () => move(failures.find(offset => offset > +slider.value) ?? failures[0]);
function download(name, content, type) {
  const file = new Blob([content], { type });
  const anchor = document.createElement('a');
  anchor.href = URL.createObjectURL(file);
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1500);
}

function updateTest() {
  const language = byId('language').value;
  const cut = Number(slider.value);
  const stem = `${selector.value}_${cut}`;
  const filename = language === 'node' ? `${stem}.test.mjs` : `test_${stem}.py`;
  const source = regression(selector.value, cut, language);
  byId('case-label').textContent = `${samples[selector.value].title} · ${cut} + ${bytes.length - cut} bytes. Two checks, no packages or API key.`;
  byId('run-test').textContent = `${language === 'node' ? 'node --test' : 'python'} ${filename}`;
  byId('source').textContent = source;
  byId('download-test').onclick = () => download(filename, source, 'text/plain;charset=utf-8');
  byId('share').textContent = 'Copy link';
  if (location.protocol !== 'file:') {
    const params = new URLSearchParams({ fixture: selector.value, mode, cut });
    if (language === 'node') params.set('runtime', 'node');
    history.replaceState(null, '', `#${params}`);
  }
}

byId('jump').onclick = event => {
  event.preventDefault();
  byId('test-kit').scrollIntoView();
  byId('language').focus({ preventScroll: true });
};
byId('language').onchange = updateTest;
byId('save').onclick = () => {
  const packet = replay(bytes, +slider.value, samples[selector.value].expected);
  download(`chunkward-${selector.value}-${slider.value}.json`, JSON.stringify(packet, null, 2), 'application/json');
};
byId('share').onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    byId('share').textContent = 'Copied';
  } catch {
    byId('share').textContent = 'Copy address bar';
  }
};
byId('share').hidden = location.protocol === 'file:';
window.onhashchange = load;
load();
