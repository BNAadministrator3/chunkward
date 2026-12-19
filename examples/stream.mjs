export async function* payloads(chunks) {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let pending = '';
  let afterCR = false;
  let fields = [];
  for await (const chunk of chunks) {
    for (const char of decoder.decode(chunk, { stream: true })) {
      if (afterCR && char === '\n') {
        afterCR = false;
        continue;
      }
      afterCR = char === '\r';
      if (!afterCR && char !== '\n') {
        pending += char;
        continue;
      }
      if (pending === '' && fields.length) {
        yield fields.join('\n');
        fields = [];
      } else if (pending === 'data' || pending.startsWith('data:')) {
        const value = pending.substring(5);
        fields.push(value.startsWith(' ') ? value.substring(1) : value);
      }
      pending = '';
    }
  }
  decoder.decode();
}

export default async function decode(chunks) {
  const output = [];
  for await (const payload of payloads(chunks)) {
    output.push(payload === '[DONE]' ? payload : JSON.parse(payload));
  }
  return output;
}
