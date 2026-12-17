import { post } from './http.js';
import { missingFurigana, KANJI } from './util.js';

export const POS_LIST = ['Noun', 'Verb · Godan', 'Verb · Ichidan', 'Verb · Irregular', 'i-Adjective', 'na-Adjective', 'no-Adjective',
  'Adverb', 'Expression', 'Grammar', 'Particle', 'Conjunction', 'Interjection', 'Suffix', 'Prefix', 'Counter'];

const SYSTEM = `You turn a raw Yomitan Anki card into one clean vocabulary card for a Japanese learner at about JLPT N4-N3.
You receive what Yomitan captured: the sentence from a novel, the word, and dictionary entries. Keep only the main word and its meaning, and write ONE new example sentence yourself.

Rules:
- word: dictionary form of the main word. Use kanji when the word is normally written with kanji, otherwise kana. Remove brackets such as 〈〉 and never use rare or obsolete kanji (write 鳴く, not 啼く). If the captured word is a fragment or grammar pattern, keep it as a pattern (for example くせに).
- reading: the whole word in hiragana.
- pos: choose from the allowed values.
- meaning: the sense that fits how the word is used in the source sentence, as short plain English. At most three senses separated by "; ", under 60 characters. No dictionary jargon.
- sentence: one natural sentence at JLPT N3 level (vocabulary and grammar no harder than N3, 15-35 characters) that uses the word, inflected if natural. Do not copy the source sentence or any dictionary example. Write furigana as [reading] directly after every run of kanji, keeping okurigana outside, like 今日[きょう]は体育[たいいく]を休[やす]みます。 Wrap the target word, with its furigana, in ** **, like **体育[たいいく]**.
- translation: natural English translation of your sentence.
- emoji: exactly one emoji that illustrates the word or sentence.
Answer only by calling make_card.`;

const TOOL = {
  name: 'make_card',
  description: 'Return the cleaned vocabulary card.',
  input_schema: {
    type: 'object',
    properties: {
      word: { type: 'string' }, reading: { type: 'string' },
      pos: { type: 'string', enum: POS_LIST },
      meaning: { type: 'string' }, sentence: { type: 'string' },
      translation: { type: 'string' }, emoji: { type: 'string' },
    },
    required: ['word', 'reading', 'pos', 'meaning', 'sentence', 'translation', 'emoji'],
  },
};

async function ask(cfg, content) {
  const { status, json } = await post(
    cfg.apiBase.replace(/\/$/, '') + '/v1/messages',
    { model: cfg.model, max_tokens: 800, system: SYSTEM, tools: [TOOL], tool_choice: { type: 'tool', name: 'make_card' }, messages: [{ role: 'user', content }] },
    { 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
  );
  if (status >= 400 || !json) throw new Error(json?.error?.message || `Claude API error (${status})`);
  const block = (json.content || []).find((b) => b.type === 'tool_use');
  if (!block) throw new Error('Claude did not return a card');
  return block.input;
}

function check(card) {
  const problems = [];
  for (const k of ['word', 'reading', 'meaning', 'sentence', 'translation']) if (!String(card[k] || '').trim()) problems.push(`${k} is empty`);
  if (card.sentence && !card.sentence.includes('**')) problems.push('the target word is not wrapped in ** **');
  const miss = card.sentence ? missingFurigana(card.sentence) : [];
  if (miss.length) problems.push(`these kanji have no [reading]: ${miss.join(', ')}`);
  if (card.reading && KANJI.test(card.reading)) problems.push('reading must be hiragana only');
  return problems;
}

export async function makeCard(evidence, cfg) {
  const base = JSON.stringify(evidence);
  let card = await ask(cfg, base);
  let problems = check(card);
  if (problems.length) {
    card = await ask(cfg, `${base}\n\nYour previous answer had problems: ${problems.join('; ')}. Fix them.`);
    problems = check(card);
  }
  if (problems.length) throw new Error('Card needs a look: ' + problems.join('; '));
  card.emoji = [...card.emoji.replace(/\s/g, '')][0] === undefined ? '📘' : card.emoji.trim();
  return card;
}
