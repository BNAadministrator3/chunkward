import { asResponse } from '../docs/core.mjs';
import { payloads } from './stream.mjs';

async function render(response) {
  const values = [];
  for await (const payload of payloads(response.body)) {
    if (payload === '[DONE]') return { values, done: true };
    const packet = JSON.parse(payload);
    if (packet.type === 'response.completed') return { values, done: true };
    values.push(packet.choices?.[0]?.delta ?? packet.delta);
  }
  return { values, done: false };
}

export default chunks => render(asResponse(chunks));
