import { alignRuby, bracketToRuby, bracketToPlainHtml, esc, k2h } from './util.js';
import { resolveThemeColors } from './settings.js';

export const MODEL_FIELDS = ['Word', 'Reading', 'WordRuby', 'Chip', 'POS', 'Meaning', 'Sentence', 'SentenceRuby', 'Translation', 'Image', 'WordAudio', 'SentenceAudio'];
export const TEMPLATE_NAME = 'Word → Meaning';

export function modelName(cfg) {
  return (cfg.cardTypeName || '').trim() || 'Migaki Vocab';
}

export function normalizeSentences(card) {
  if (Array.isArray(card.sentences) && card.sentences.length) {
    return card.sentences.map((s) => ({
      sentence: String(s?.sentence || '').trim(),
      translation: String(s?.translation || '').trim(),
    }));
  }
  if (card.sentence || card.translation) {
    return [{ sentence: String(card.sentence || '').trim(), translation: String(card.translation || '').trim() }];
  }
  return [];
}

function audioSnippet(cfg, side) {
  const wordMode = cfg.audioWord || 'none';
  const sentMode = cfg.audioSentence || 'none';
  let word = '';
  let sent = '';
  if (wordMode === 'anki') word = '{{tts ja_JP:Reading}}';
  else if (wordMode === 'google') word = '{{#WordAudio}}{{WordAudio}}{{/WordAudio}}';
  if (sentMode === 'anki') sent = '{{tts ja_JP:Sentence}}';
  else if (sentMode === 'google') sent = '{{#SentenceAudio}}{{SentenceAudio}}{{/SentenceAudio}}';
  const showWord = side === 'front' ? cfg.frontAudio : cfg.backAudio;
  const showSent = side === 'front' ? cfg.frontAudio : cfg.backAudio;
  const parts = [showWord ? word : '', showSent ? sent : ''].filter(Boolean);
  return parts.length ? `<div class="audio">${parts.join(' ')}</div>` : '';
}

export function buildTemplates(cfg) {
  let front = '';
  if (cfg.frontWord) front += '<div class="word">{{Word}}</div>\n';
  if (cfg.frontReading) front += '<div class="reading">{{Reading}}</div>\n';
  if (cfg.frontPos) front += '{{#POS}}<div class="pos">{{POS}}</div>{{/POS}}\n';
  if (cfg.frontMeaning) front += '{{#Meaning}}<div class="meaning">{{Meaning}}</div>{{/Meaning}}\n';
  if (cfg.frontSentence || cfg.frontTranslation) {
    front += '<div class="rule"></div>\n';
    if (cfg.frontSentence) front += `<div class="sentence">{{${cfg.frontReading ? 'SentenceRuby' : 'Sentence'}}}</div>\n`;
    if (cfg.frontTranslation) front += '<div class="trans">{{Translation}}</div>\n';
  }
  if (cfg.frontImage) front += '{{#Image}}<div class="img">{{Image}}</div>{{/Image}}\n';
  front += audioSnippet(cfg, 'front');

  let back = '';
  if (cfg.backWord) back += `<div class="word">{{${cfg.backReading ? 'WordRuby' : 'Word'}}}</div>\n`;
  else if (cfg.backReading) back += '<div class="reading">{{Reading}}</div>\n';
  if (cfg.backPos) back += '{{#POS}}<div class="pos">{{POS}}</div>{{/POS}}\n';
  if (cfg.backMeaning) back += '{{#Meaning}}<div class="meaning">{{Meaning}}</div>{{/Meaning}}\n';
  if (cfg.backSentence || cfg.backTranslation) {
    if (cfg.backMeaning) back += '<div class="rule"></div>\n';
    if (cfg.backSentence) back += `<div class="label">EXAMPLE</div>\n<div class="sentence">{{${cfg.backReading ? 'SentenceRuby' : 'Sentence'}}}</div>\n`;
    if (cfg.backTranslation) back += '<div class="trans">{{Translation}}</div>\n';
  }
  if (cfg.backImage) back += '{{#Image}}<div class="img">{{Image}}</div>{{/Image}}\n';
  back += audioSnippet(cfg, 'back');

  const FRONT = `<div class="wrap">\n{{#Chip}}<div class="chip">{{Chip}}</div>{{/Chip}}\n${front}</div>`;
  const BACK = `<div class="wrap">\n{{#Chip}}<div class="chip">{{Chip}}</div>{{/Chip}}\n${back}</div>`;
  return { front: FRONT, back: BACK };
}

export function fontStack(kind, custom) {
  const clean = String(custom || '').replace(/["';{}<>]/g, '').trim();
  if (kind === 'custom' && clean) {
    return `"${clean}","Noto Sans JP","Noto Sans CJK JP","Hiragino Sans","Yu Gothic",sans-serif`;
  }
  if (kind === 'serif') return '"Noto Serif JP","Noto Serif CJK JP","Hiragino Mincho ProN","Yu Mincho","MS Mincho",serif';
  return '"Noto Sans JP","Noto Sans CJK JP","Hiragino Sans","Yu Gothic","Meiryo",sans-serif';
}

export function buildCss(cfg) {
  const L = resolveThemeColors(cfg, false);
  const N = resolveThemeColors(cfg, true);
  const bodyFont = fontStack(cfg.fontBody, cfg.fontBodyCustom);
  const wordFont = fontStack(cfg.fontWord, cfg.fontWordCustom);
  const radius = Number(cfg.cornerRadius) || 0;
  const shadow = cfg.shadow
    ? 'box-shadow: 0 10px 30px rgba(30,27,75,.16), 0 2px 6px rgba(0,0,0,.07);'
    : 'box-shadow: none;';
  const nightShadow = cfg.shadow ? 'box-shadow: 0 10px 30px rgba(0,0,0,.5);' : 'box-shadow: none;';
  const fSize = Math.max(0.25, Math.min(1.4, (Number(cfg.furiganaSize) || 50) / 100));
  const fgLight = cfg.furiganaColorLight || '#7c3aed';
  const fgNight = cfg.furiganaColorNight || '#c4b5fd';

  const hl = (c) => {
    switch (cfg.highlightStyle) {
      case 'underline': return `.hl { color: ${c.hl}; font-weight: 700; text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 3px; }`;
      case 'color': return `.hl { color: ${c.hl}; font-weight: 700; }`;
      case 'none': return `.hl { font-weight: 700; }`;
      default: return `.hl { color: ${c.hl}; font-weight: 700; background: linear-gradient(transparent 62%, ${c.hlBg} 62%); }`;
    }
  };

  return `
.card { font-family: ${bodyFont};
  font-size: 20px; line-height: 1.7; text-align: center; color: ${L.text};
  background: linear-gradient(160deg, ${L.bg} 0%, ${L.bg2} 100%); padding: 14px 10px; }
.wrap { max-width: 520px; margin: 0 auto; padding: 22px 18px 20px; background: ${L.card}; border-radius: ${radius}px;
  ${shadow} border-top: 6px solid ${L.accent}; }
.chip { display: inline-block; font-size: 11px; letter-spacing: 2px; font-weight: 700; color: #fff;
  background: linear-gradient(90deg, ${L.accent}, ${L.accent2}); padding: 3px 12px; border-radius: 999px; margin-bottom: 10px; }
.word { font-family: ${wordFont}; font-weight: 700; font-size: ${Number(cfg.wordSize) || 46}px; line-height: 1.5; color: ${L.accent}; margin: 2px 0; }
.reading { font-size: 16px; color: ${L.trans}; margin-top: -2px; }
.pos { display: inline-block; font-size: 12px; font-weight: 700; color: ${L.posText}; background: ${L.posBg}; padding: 2px 11px; border-radius: 999px; margin-top: 2px; }
.meaning { font-size: ${Number(cfg.meaningSize) || 21}px; font-weight: 700; color: ${L.meaning}; margin: 12px 4px 2px; line-height: 1.45; }
.rule { height: 2px; width: 60%; margin: 16px auto; border-radius: 2px; background: linear-gradient(90deg, transparent, ${L.rule}, transparent); }
.label { font-size: 11px; letter-spacing: 2px; font-weight: 700; color: ${L.accent}; opacity: .8; margin-bottom: 2px; }
.sentence { font-size: ${Number(cfg.sentenceSize) || 24}px; line-height: 2.1; color: ${L.sentence}; }
.hl { color: ${L.hl}; }
${hl(L)}
.trans { font-size: 15px; color: ${L.trans}; margin-top: 2px; line-height: 1.5; font-style: italic; }
.audio { margin-top: 8px; }
.sound { display: inline-block; font-size: 13px; color: ${L.accent}; margin: 0 6px; }
ruby rt { font-size: ${fSize}em; color: ${fgLight}; font-weight: 400; letter-spacing: 0; }
.word ruby rt { font-size: ${Math.max(0.28, fSize * 0.68)}em; }
.img { margin-top: 18px; }
.img img { width: 100%; max-width: 380px; height: auto; border-radius: ${Math.max(0, radius * 0.7)}px; box-shadow: 0 6px 18px rgba(0,0,0,.15); }

.card.nightMode, .card.night_mode { color: ${N.text}; background: linear-gradient(160deg, ${N.bg} 0%, ${N.bg2} 100%); }
.card.nightMode .wrap, .card.night_mode .wrap { background: ${N.card}; border-top-color: ${N.accent}; ${nightShadow} }
.card.nightMode .word, .card.night_mode .word { color: ${N.accent}; }
.card.nightMode .reading, .card.night_mode .reading { color: ${N.trans}; }
.card.nightMode .meaning, .card.night_mode .meaning { color: ${N.meaning}; }
.card.nightMode .sentence, .card.night_mode .sentence { color: ${N.sentence}; }
.card.nightMode .trans, .card.night_mode .trans { color: ${N.trans}; }
.card.nightMode .pos, .card.night_mode .pos { background: ${N.posBg}; color: ${N.posText}; }
.card.nightMode .label, .card.night_mode .label { color: ${N.accent}; }
.card.nightMode .sound, .card.night_mode .sound { color: ${N.accent}; }
.card.nightMode .rule, .card.night_mode .rule { background: linear-gradient(90deg, transparent, ${N.rule}, transparent); }
.card.nightMode .hl, .card.night_mode .hl { color: ${N.hl}; }
.card.nightMode .hl, .night_mode .hl { ${cfg.highlightStyle === 'marker' ? `background: linear-gradient(transparent 62%, ${N.hlBg} 62%);` : ''} ${cfg.highlightStyle === 'underline' ? 'text-decoration: underline;' : ''} }
.card.nightMode ruby rt, .card.night_mode ruby rt { color: ${fgNight}; }
`;
}

/** Turn the AI's answer into the Anki note fields. */
export function buildFields(card, imageName, cfg) {
  const sentences = normalizeSentences(card);
  const word = String(card.word || '');
  const reading = String(card.reading || '');
  const chip = card.chip !== undefined ? card.chip : (cfg.chipText || '');
  const rubyWord = alignRuby(word.replace(/^〜/, ''), reading).replace(/^/, word.startsWith('〜') ? '〜' : '');
  return {
    Word: esc(word),
    Reading: esc(reading),
    WordRuby: rubyWord,
    Chip: esc(chip || ''),
    POS: esc(card.pos || ''),
    Meaning: esc(card.meaning || ''),
    Sentence: sentences.map((s) => bracketToPlainHtml(s.sentence)).join('<br>'),
    SentenceRuby: sentences.map((s) => bracketToRuby(s.sentence)).join('<br>'),
    Translation: sentences.map((s) => esc(s.translation)).join('<br>'),
    Image: cfg.imageType !== 'none' && imageName ? `<img src="${imageName}">` : '',
    WordAudio: '',
    SentenceAudio: '',
  };
}

function stripTags(html) {
  return String(html || '').replace(/<[^>]+>/g, '');
}

export function renderTemplate(tpl, fields) {
  let s = tpl;
  for (let pass = 0; pass < 4; pass++) {
    const before = s;
    s = s.replace(/\{\{#(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (_, k, inner) => (String(fields[k] ?? '').trim() ? inner : ''));
    s = s.replace(/\{\{\^(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (_, k, inner) => (String(fields[k] ?? '').trim() ? '' : inner));
    if (s === before) break;
  }
  s = s.replace(/\{\{tts ja_JP:(\w+)\}\}/g, (_, k) => `<span class="sound" title="Anki Japanese voice">🔊 ${esc(stripTags(fields[k] || ''))}</span>`);
  s = s.replace(/\{\{(\w+)\}\}/g, (_, k) => fields[k] ?? '');
  return s;
}

/** Full HTML document for the live preview iframe (same CSS and templates as Anki). */
export function renderCardPreview(cfg, card, imageDataUrl, side = 'back', night = false) {
  const fields = buildFields(card, null, cfg);
  if (cfg.imageType !== 'none' && imageDataUrl) fields.Image = `<img src="${imageDataUrl}">`;
  if (cfg.audioWord === 'google') fields.WordAudio = `<span class="sound" title="Audio file">🔊 ${esc(card.reading || card.word || '')}</span>`;
  if (cfg.audioSentence === 'google') fields.SentenceAudio = `<span class="sound" title="Audio file">🔊 ${esc(stripTags(fields.Sentence || ''))}</span>`;
  if (cfg.audioWord !== 'google') fields.WordAudio = fields.WordAudio || '';
  if (cfg.audioSentence !== 'google') fields.SentenceAudio = fields.SentenceAudio || '';
  const { front, back } = buildTemplates(cfg);
  const tpl = side === 'front' ? front : back;
  const inner = renderTemplate(tpl, fields);
  const css = buildCss(cfg);
  const bodyBg = night ? '#0b0d17' : '#eef2f7';
  return `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;padding:0}body{padding:14px;background:${bodyBg};font-family:system-ui,sans-serif}
${css}
</style></head><body><div class="card${night ? ' nightMode' : ''}">${inner}</div></body></html>`;
}

// ---------- picture: soft gradient with the emoji, drawn on a canvas ----------
const PALETTES = [['#ffecd2', '#fcb69f'], ['#e0eafc', '#cfdef3'], ['#d4fce5', '#a7f3d0'], ['#ffdfeb', '#fab0ce'],
  ['#e9e1ff', '#c4b5fd'], ['#fef9c3', '#fde047'], ['#cffafe', '#7dd3fc'], ['#ffe4e6', '#fda4af']];
export function makeImage(emoji, seedText) {
  let h = 0; for (const c of seedText) h = (h * 31 + c.codePointAt(0)) >>> 0;
  const [c1, c2] = PALETTES[h % PALETTES.length];
  const W = 560, H = 340, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const grad = g.createLinearGradient(0, 0, W, H); grad.addColorStop(0, c1); grad.addColorStop(1, c2);
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  let s = h || 1; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(255,255,255,${0.15 + rnd() * 0.2})`; g.beginPath(); g.arc(rnd() * W, rnd() * H, 14 + rnd() * 46, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(255,255,255,.62)'; g.beginPath(); g.arc(W / 2, H / 2, 135, 0, 7); g.fill();
  g.fillStyle = 'rgba(255,255,255,.45)'; g.beginPath(); g.arc(W / 2, H / 2, 112, 0, 7); g.fill();
  g.font = '150px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowBlur = 14; g.shadowOffsetY = 6;
  g.fillText(emoji || '📘', W / 2, H / 2 + 8);
  const url = cv.toDataURL('image/jpeg', 0.86);
  return { url, base64: url.split(',')[1] };
}

// ---------- optional: real audio files via Google Cloud Text-to-Speech ----------
export async function googleTts(text, cfg, post) {
  const voice = (cfg.googleVoice || 'ja-JP-Neural2-B').trim();
  const speed = Math.min(4, Math.max(0.25, Number(cfg.googleSpeed) || 1));
  const { status, json } = await post(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(cfg.googleKey)}`, {
    input: { text },
    voice: { languageCode: 'ja-JP', name: voice },
    audioConfig: { audioEncoding: 'MP3', speakingRate: speed },
  });
  if (status >= 400 || !json?.audioContent) throw new Error(json?.error?.message || 'Google TTS failed');
  return json.audioContent;
}
