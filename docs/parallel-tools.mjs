const byId = id => document.getElementById(id);
const calls = ['depart', 'arrive'];
const itinerary = ['Lima', 'Oslo'];
const start = calls.map((name, index) => ({ index, function: { name, arguments: '{"city":"' } }));
const endings = itinerary.map((city, index) => ({ index, function: { arguments: `${city}"}` } }));
const schedules = {
  ordered: [endings],
  reversed: [[endings[1], endings[0]]],
  separate: [[endings[1]], [endings[0]]]
};
const explanations = {
  ordered: 'Both methods work here. The array positions happen to match the call indices. Try Reversed.',
  reversed: 'The first city in Event 2 belongs to the second call. Merging by position swaps the trip without breaking JSON.',
  separate: 'Both cities arrive in slot zero of their own events. A position-based reader appends both to one argument and leaves the other unfinished.'
};

function renderRoute(method, events) {
  const buffers = ['', ''];
  for (const batch of events) {
    batch.forEach((part, position) => {
      buffers[method === 'index' ? part.index : position] += part.function.arguments;
    });
  }
  const route = byId(`${method}-route`);
  const detail = byId(`${method}-detail`);
  let correct = false;
  try {
    const cities = buffers.map(value => JSON.parse(value).city);
    correct = cities.every((city, index) => city === itinerary[index]);
    route.textContent = cities.join(' → ');
    detail.textContent = correct ? 'Valid JSON · correct route' : 'Valid JSON · cities swapped';
  } catch {
    route.textContent = 'Cannot parse';
    detail.textContent = 'Invalid JSON · calls mixed';
  }
  route.classList.toggle('bad', !correct);
}

function render(order) {
  const batches = schedules[order];
  for (const button of document.querySelectorAll('[data-order]')) {
    button.setAttribute('aria-pressed', button.dataset.order === order);
  }
  const fragments = byId('fragments');
  fragments.replaceChildren();
  batches.forEach((batch, offset) => {
    const row = document.createElement('div');
    row.className = 'event';
    const label = document.createElement('span');
    label.textContent = `Event ${offset + 2}`;
    const parts = document.createElement('div');
    for (const part of batch) {
      const chip = document.createElement('code');
      chip.textContent = `${part.index} · ${itinerary[part.index]}`;
      parts.append(chip);
    }
    row.append(label, parts);
    fragments.append(row);
  });
  const events = [start, ...batches];
  renderRoute('position', events);
  renderRoute('index', events);
  byId('source').textContent = events.map(tool_calls => JSON.stringify({ tool_calls }, null, 2)).join('\n\n');
  byId('why').textContent = explanations[order];
  byId('share').textContent = 'Copy this case';
}

function load() {
  const order = location.hash.slice(1);
  render(Object.hasOwn(schedules, order) ? order : 'reversed');
}
for (const button of document.querySelectorAll('[data-order]')) {
  button.onclick = () => {
    history.replaceState(null, '', `#${button.dataset.order}`);
    load();
  };
}
byId('share').onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    byId('share').textContent = 'Copied';
  } catch {
    byId('share').textContent = 'Copy the address bar';
  }
};
window.addEventListener('hashchange', load);
load();
