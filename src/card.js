import { alignRuby, bracketToRuby, bracketToPlainHtml, esc } from './util.js';

export const MODEL = {
  name: 'Migaki N3 Vocab',
  templateName: 'Word → Meaning',
  fields: ['Word', 'Reading', 'WordRuby', 'POS', 'Meaning', 'Sentence', 'SentenceRuby', 'Translation', 'Image', 'WordAudio', 'SentenceAudio'],
};

export const FRONT = `<div class="wrap">
  <div class="chip">N3 · VOCAB</div>
  <div class="word">{{Word}}</div>
  {{#POS}}<div class="pos">{{POS}}</div>{{/POS}}
  <div class="rule"></div>
  <div class="sentence">{{Sentence}}</div>
</div>`;

export const BACK = `<div class="wrap">
  <div class="chip">N3 · VOCAB</div>
  <div class="word">{{WordRuby}}</div>
  {{#POS}}<div class="pos">{{POS}}</div>{{/POS}}
  <div class="meaning">{{Meaning}}</div>
  <div class="rule"></div>
  <div class="label">EXAMPLE</div>
  <div class="sentence">{{SentenceRuby}}</div>
  <div class="trans">{{Translation}}</div>
  <div class="audio">
    {{#WordAudio}}{{WordAudio}}{{/WordAudio}}{{^WordAudio}}{{tts ja_JP:Reading}}{{/WordAudio}}
    {{#SentenceAudio}}{{SentenceAudio}}{{/SentenceAudio}}{{^SentenceAudio}}{{tts ja_JP:Sentence}}{{/SentenceAudio}}
  </div>
  <div class="img">{{Image}}</div>
</div>`;

export const CSS = `
.card { font-family: "Noto Sans JP","Noto Sans CJK JP","Hiragino Sans","Yu Gothic","Meiryo",sans-serif;
  font-size: 20px; line-height: 1.7; text-align: center; color: #2b2d42;
  background: linear-gradient(160deg,#fff7ed 0%,#f5f3ff 55%,#e0f2fe 100%); padding: 14px 10px; }
.wrap { max-width: 520px; margin: 0 auto; padding: 22px 18px 20px; background: #fff; border-radius: 26px;
  box-shadow: 0 10px 30px rgba(79,70,229,.14),0 2px 6px rgba(0,0,0,.06); border-top: 6px solid #6366f1; }
.chip { display: inline-block; font-size: 11px; letter-spacing: 2px; font-weight: 700; color: #fff;
  background: linear-gradient(90deg,#6366f1,#8b5cf6); padding: 3px 12px; border-radius: 999px; margin-bottom: 10px; }
.word { font-family: "Noto Serif JP","Noto Serif CJK JP","Hiragino Mincho ProN","Yu Mincho","MS Mincho",serif;
  font-weight: 700; font-size: 46px; line-height: 1.5; color: #3730a3; margin: 2px 0; }
.pos { display: inline-block; font-size: 12px; font-weight: 700; color: #0f766e; background: #ccfbf1; padding: 2px 11px; border-radius: 999px; margin-top: 2px; }
.meaning { font-size: 21px; font-weight: 700; color: #be185d; margin: 12px 4px 2px; line-height: 1.45; }
.rule { height: 2px; width: 60%; margin: 16px auto; border-radius: 2px; background: linear-gradient(90deg,transparent,#c7d2fe,transparent); }
.label { font-size: 11px; letter-spacing: 2px; font-weight: 700; color: #a5b4fc; margin-bottom: 2px; }
.sentence { font-size: 24px; line-height: 2.1; color: #1e1b4b; }
.hl { color: #e11d48; font-weight: 700; background: linear-gradient(transparent 62%,#fecdd3 62%); }
.trans { font-size: 15px; color: #64748b; margin-top: 2px; line-height: 1.5; font-style: italic; }
.audio { margin-top: 8px; }
ruby rt { font-size: .5em; color: #7c3aed; font-weight: 400; letter-spacing: 0; }
.word ruby rt { font-size: .34em; color: #8b5cf6; }
.img { margin-top: 18px; }
.img img { width: 100%; max-width: 380px; height: auto; border-radius: 18px; box-shadow: 0 6px 18px rgba(0,0,0,.15); }
.nightMode.card, .night_mode.card { color: #e5e7f5; background: linear-gradient(160deg,#0f1020 0%,#17142e 60%,#0b1b2b 100%); }
.nightMode .wrap, .night_mode .wrap, .card.nightMode .wrap { background: #1b1d33; border-top-color: #818cf8; box-shadow: 0 10px 30px rgba(0,0,0,.5); }
.nightMode .word, .night_mode .word { color: #c7d2fe; }
.nightMode .meaning, .night_mode .meaning { color: #f9a8d4; }
.nightMode .sentence, .night_mode .sentence { color: #f1f5f9; }
.nightMode .hl, .night_mode .hl { color: #fda4af; background: linear-gradient(transparent 62%,rgba(244,63,94,.35) 62%); }
.nightMode .trans, .night_mode .trans { color: #94a3b8; }
.nightMode .pos, .night_mode .pos { background: #134e4a; color: #99f6e4; }
.nightMode ruby rt, .night_mode ruby rt { color: #c4b5fd; }
.nightMode .rule, .night_mode .rule { background: linear-gradient(90deg,transparent,#4338ca,transparent); }
`;

/** Turn the AI's answer into the Anki note fields. */
export function buildFields(card, imageName) {
  return {
    Word: card.word,
    Reading: card.reading,
    WordRuby: alignRuby(card.word.replace(/^〜/, ''), card.reading).replace(/^/, card.word.startsWith('〜') ? '〜' : ''),
    POS: card.pos,
    Meaning: esc(card.meaning),
    Sentence: bracketToPlainHtml(card.sentence),
    SentenceRuby: bracketToRuby(card.sentence),
    Translation: esc(card.translation),
    Image: imageName ? `<img src="${imageName}">` : '',
    WordAudio: '',
    SentenceAudio: '',
  };
}

/** The back of the card, for the preview inside the app (same markup and CSS as Anki). */
export function previewHtml(fields, imageDataUrl) {
  const f = fields;
  return `<div class="card nightMode"><div class="wrap">
    <div class="chip">N3 · VOCAB</div><div class="word">${f.WordRuby}</div>
    <div class="pos">${esc(f.POS)}</div><div class="meaning">${f.Meaning}</div><div class="rule"></div>
    <div class="label">EXAMPLE</div><div class="sentence">${f.SentenceRuby}</div><div class="trans">${f.Translation}</div>
    ${imageDataUrl ? `<div class="img"><img src="${imageDataUrl}"></div>` : ''}</div></div>`;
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
  g.fillText(emoji, W / 2, H / 2 + 8);
  const url = cv.toDataURL('image/jpeg', 0.86);
  return { url, base64: url.split(',')[1] };
}

// ---------- optional: real audio files via Google Cloud Text-to-Speech ----------
export async function googleTts(text, key, post) {
  const { status, json } = await post(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(key)}`, {
    input: { text }, voice: { languageCode: 'ja-JP', name: 'ja-JP-Neural2-B' }, audioConfig: { audioEncoding: 'MP3' },
  });
  if (status >= 400 || !json?.audioContent) throw new Error(json?.error?.message || 'Google TTS failed');
  return json.audioContent;
}
