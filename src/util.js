export const KANJI = /[\u4e00-\u9fff々〆]/;
const KANJI_RUN = '[\\u4e00-\\u9fff々〆]+';

export const k2h = (s) => s.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Put furigana over the kanji of `surface`, keeping okurigana outside. */
export function alignRuby(surface, reading) {
  if (!KANJI.test(surface)) return esc(surface);
  const runs = surface.match(/[\u4e00-\u9fff々〆]+|[^\u4e00-\u9fff々〆]+/g) || [];
  const pat = runs.map((r) => (KANJI.test(r[0]) ? '(.+?)' : k2h(r).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('');
  const m = new RegExp('^' + pat + '$').exec(k2h(reading));
  if (!m) return `<ruby>${esc(surface)}<rt>${esc(k2h(reading))}</rt></ruby>`;
  let i = 1;
  return runs.map((r) => (KANJI.test(r[0]) ? `<ruby>${esc(r)}<rt>${esc(m[i++])}</rt></ruby>` : esc(r))).join('');
}

/** "今日[きょう]の**体育[たいいく]**" -> ruby HTML with a highlighted target word */
export function bracketToRuby(text) {
  const html = esc(text).replace(new RegExp(' ?(' + KANJI_RUN + ')\\[([^\\]]+)\\]', 'g'), '<ruby>$1<rt>$2</rt></ruby>');
  return toggleBold(html);
}
/** Same sentence without furigana (front of the card, and text-to-speech). */
export function bracketToPlainHtml(text) {
  return toggleBold(esc(text.replace(new RegExp(' ?(' + KANJI_RUN + ')\\[[^\\]]+\\]', 'g'), '$1')));
}
export function bracketToText(text) {
  return text.replace(/\*\*/g, '').replace(new RegExp(' ?(' + KANJI_RUN + ')\\[[^\\]]+\\]', 'g'), '$1');
}
function toggleBold(html) {
  let open = false;
  return html.replace(/\*\*/g, () => ((open = !open) ? '<b class="hl">' : '</b>'));
}
/** Kanji that still have no [reading] after them. */
export function missingFurigana(text) {
  const rest = text.replace(new RegExp(KANJI_RUN + '\\[[^\\]]+\\]', 'g'), '');
  return [...new Set(rest.match(new RegExp(KANJI_RUN, 'g')) || [])];
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
