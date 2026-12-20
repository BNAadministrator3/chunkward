export const cases = {
  english: ['English · punctuation', 'en', 'It’s ready — $20 🚲'],
  ascii: ['English · ASCII control', 'en', 'Your order is ready.'],
  spanish: ['Español', 'es', '¿Está listo el café?'],
  portuguese: ['Português', 'pt', 'São Paulo amanhã'],
  french: ['Français', 'fr', 'Rendez-vous à Noël'],
  german: ['Deutsch', 'de', 'Grüße aus Köln'],
  chinese: ['中文', 'zh', '上海见'],
  japanese: ['日本語', 'ja', '東京で会いましょう'],
  korean: ['한국어', 'ko', '서울에서 만나요'],
  arabic: ['العربية', 'ar', 'موعدنا غدًا'],
  hindi: ['हिन्दी', 'hi', 'कल मिलेंगे'],
  combining: ['Combining accent', 'fr', 'Cafe\u0301'],
  emoji: ['Joined emoji', 'und', '👩🏽‍💻']
};

export function makeCase(name) {
  if (!Object.hasOwn(cases, name)) throw new Error('Unknown text sample');
  const [label, lang, text] = cases[name];
  const event = { choices: [{ delta: { content: text } }] };
  const wire = `data: ${JSON.stringify(event)}\n\ndata: [DONE]\n\n`;
  const bytes = new TextEncoder().encode(wire);
  return { label, lang, bytes, event, expected: { text, done: true, calls: [] } };
}
