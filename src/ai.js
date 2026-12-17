import { post } from './http.js';
import { missingFurigana, KANJI } from './util.js';
import { effectiveModel, levelLabel, DEFAULTS } from './settings.js';

export const POS_LIST = ['Noun', 'Verb · Godan', 'Verb · Ichidan', 'Verb · Irregular', 'i-Adjective', 'na-Adjective', 'no-Adjective',
  'Adverb', 'Expression', 'Grammar', 'Particle', 'Conjunction', 'Interjection', 'Suffix', 'Prefix', 'Counter'];

export const DEFAULT_SYSTEM_PROMPT = `You turn a raw Yomitan vocabulary note into one clean Japanese vocabulary card for a learner at {level} level.
You receive ONLY the word and its dictionary meaning. Keep only the main word and its meaning, and write new example sentence(s) yourself.

Rules:
- word: dictionary form of the main word. Use kanji when the word is normally written with kanji, otherwise kana. Remove brackets such as 〈〉 and never use rare or obsolete kanji (write 鳴く, not 啼く). If the word is a fragment or grammar pattern, keep it as a pattern (for example くせに).
- reading: the whole word in hiragana.
- pos: choose from the allowed values.
- meaning: the sense that fits the word, in {meaningLanguage}. At most {maxSenses} sense(s) separated by "; ", under 70 characters. No dictionary jargon.
- sentences: {sentenceCount} natural sentence(s) at JLPT {level} level (vocabulary and grammar no harder than {level}, {lengthHint}) that use the word, inflected if natural. Do not copy dictionary examples. {furiganaRule} Wrap the target word, with its furigana, in ** **, like **体育[たいいく]**.
- Each sentence has its own translation in {meaningLanguage}.
- emoji: exactly one emoji that illustrates the word or sentence. {pictureRule}
Answer only by calling make_card.`;

const LENGTH_HINT = {
  short: '8-15 characters',
  medium: '15-30 characters',
  long: '25-45 characters',
};

const TOOL = {
  name: 'make_card',
  description: 'Return the cleaned vocabulary card.',
  input_schema: {
    type: 'object',
    properties: {
      word: { type: 'string' },
      reading: { type: 'string' },
      pos: { type: 'string', enum: POS_LIST },
      meaning: { type: 'string' },
      sentences: {
        type: 'array',
        items: {
          type: 'object',
          properties: { sentence: { type: 'string' }, translation: { type: 'string' } },
          required: ['sentence', 'translation'],
        },
      },
      emoji: { type: 'string' },
    },
    required: ['word', 'reading', 'pos', 'meaning', 'sentences', 'emoji'],
  },
};

export function resolvePrompt(cfg) {
  const template = (cfg.systemPrompt || '').trim() || DEFAULT_SYSTEM_PROMPT;
  const level = levelLabel(cfg);
  const furiganaRule = cfg.furiganaMode === 'level'
    ? `Write furigana as [reading] directly after kanji that are above JLPT ${level} level, keeping okurigana outside, like 今日[きょう]は体育[たいいく]を休[やす]みます。`
    : `Write furigana as [reading] directly after every run of kanji, keeping okurigana outside, like 今日[きょう]は体育[たいいく]を休[やす]みます。`;
  const pictureRule = cfg.imageType === 'custom'
    ? `Picture style: ${cfg.imageStyle || 'clean, simple illustration'}. Choose an emoji that fits that style.`
    : '';
  const map = {
    '{level}': level,
    '{meaningLanguage}': cfg.meaningLanguage || 'English',
    '{maxSenses}': String(cfg.maxSenses || 2),
    '{sentenceCount}': String(cfg.sentenceCount || 1),
    '{lengthHint}': LENGTH_HINT[cfg.sentenceLength] || LENGTH_HINT.medium,
    '{furiganaRule}': furiganaRule,
    '{pictureRule}': pictureRule,
  };
  let out = template;
  for (const [k, v] of Object.entries(map)) out = out.split(k).join(v);
  if ((cfg.extraInstructions || '').trim()) out += `\n\nExtra instructions from the learner (follow these):\n${cfg.extraInstructions.trim()}`;
  return out;
}

/** Accept both the new `sentences` array and the old single `sentence`/`translation` shape. */
export function normalizeCard(card) {
  const out = { ...card };
  let list = [];
  if (Array.isArray(card.sentences) && card.sentences.length) {
    list = card.sentences.map((s) => ({
      sentence: String(s?.sentence || '').trim(),
      translation: String(s?.translation || '').trim(),
    }));
  } else if (card.sentence || card.translation) {
    list = [{ sentence: String(card.sentence || '').trim(), translation: String(card.translation || '').trim() }];
  }
  out.sentences = list.filter((s) => s.sentence || s.translation);
  delete out.sentence;
  delete out.translation;
  const emojiText = String(card.emoji || '').replace(/\s/g, '');
  out.emoji = [...emojiText][0] === undefined ? '📘' : [...emojiText][0];
  out.word = String(out.word || '').trim();
  out.reading = String(out.reading || '').trim();
  out.pos = String(out.pos || '').trim();
  out.meaning = String(out.meaning || '').trim();
  return out;
}

async function ask(cfg, content) {
  const { status, json } = await post(
    cfg.apiBase.replace(/\/$/, '') + '/v1/messages',
    {
      model: effectiveModel(cfg),
      max_tokens: 1200,
      temperature: Math.min(1, Math.max(0, Number(cfg.temperature) || 0)),
      system: resolvePrompt(cfg),
      tools: [TOOL],
      tool_choice: { type: 'tool', name: 'make_card' },
      messages: [{ role: 'user', content }],
    },
    { 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
  );
  if (status >= 400 || !json) throw new Error(json?.error?.message || `Claude API error (${status})`);
  const block = (json.content || []).find((b) => b.type === 'tool_use');
  if (!block) throw new Error('Claude did not return a card');
  return normalizeCard(block.input);
}

function check(card) {
  const problems = [];
  for (const k of ['word', 'reading', 'meaning']) if (!String(card[k] || '').trim()) problems.push(`${k} is empty`);
  if (!card.sentences.length) problems.push('sentences is empty');
  card.sentences.forEach((s, i) => {
    if (!s.sentence.trim()) problems.push(`sentence ${i + 1} is empty`);
    if (!s.translation.trim()) problems.push(`translation ${i + 1} is empty`);
    if (s.sentence && !s.sentence.includes('**')) problems.push(`the target word is not wrapped in ** ** in sentence ${i + 1}`);
    const miss = s.sentence ? missingFurigana(s.sentence) : [];
    if (miss.length) problems.push(`these kanji have no [reading] in sentence ${i + 1}: ${miss.join(', ')}`);
  });
  if (card.reading && KANJI.test(card.reading)) problems.push('reading must be hiragana only');
  return problems;
}

export async function makeCard(evidence, cfg, opts = {}) {
  const base = JSON.stringify(evidence);
  const retries = Math.max(0, Math.min(6, Number(cfg.retries ?? DEFAULTS.retries)));
  let content = base + (opts.feedback ? `\n\n${opts.feedback}` : '');
  let lastError = '';
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const card = await ask(cfg, content);
      const problems = check(card);
      if (!problems.length) return card;
      lastError = 'Card needs a look: ' + problems.join('; ');
      content = `${base}\n\nYour previous answer had problems: ${problems.join('; ')}. Fix them.`;
    } catch (e) {
      lastError = String(e.message || e);
      content = base + (opts.feedback ? `\n\n${opts.feedback}` : '');
    }
  }
  throw new Error(lastError || 'Claude did not return a usable card');
}

export function estimateBatch(count, cfg) {
  const model = effectiveModel(cfg);
  const perInput = 420;
  const perOutput = 210 + 130 * Math.max(0, (Number(cfg.sentenceCount) || 1) - 1);
  const inputTokens = count * perInput;
  const outputTokens = count * perOutput;
  const pricing = /haiku/i.test(model) ? { in: 1, out: 5 }
    : /opus/i.test(model) ? { in: 15, out: 75 } : { in: 3, out: 15 };
  const cost = (inputTokens / 1e6) * pricing.in + (outputTokens / 1e6) * pricing.out;
  return { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens, cost, model };
}
