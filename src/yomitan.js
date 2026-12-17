// Reads a raw Yomitan note (whatever its field names are) into a small, clean "evidence" object.
const textOf = (html) => new DOMParser().parseFromString(html, 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
const KANA_ONLY = /^[\u3040-\u30ffー・\s]+$/;

function parseGlossary(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  let headword = '';
  const hr = doc.querySelector('tr[data-sc-content="forms-header-row"]');
  if (hr) { const th = hr.querySelectorAll('th')[1]; if (th) headword = th.textContent.trim(); }
  const dictionaries = [];
  doc.querySelectorAll('li[data-dictionary]').forEach((li) => {
    const lines = [];
    li.querySelectorAll('[data-sc-content="sense-group"]').forEach((g) => {
      const pos = [...g.querySelectorAll('[data-sc-content="part-of-speech-info"]')].map((x) => x.textContent.trim()).join(', ');
      g.querySelectorAll('ul[data-sc-content="glossary"]').forEach((ul) => {
        const gl = [...ul.children].map((x) => x.textContent.trim()).filter(Boolean).join('; ');
        if (gl) lines.push((pos ? `[${pos}] ` : '') + gl);
      });
    });
    if (!lines.length) {
      const c = li.cloneNode(true);
      c.querySelectorAll('[data-sc-content="example-sentence"],[data-sc-content="attribution"],[data-sc-content="forms"]').forEach((x) => x.remove());
      const t = c.textContent.replace(/\s+/g, ' ').trim();
      if (t) lines.push(t.slice(0, 300));
    }
    if (lines.length) dictionaries.push({ name: (li.getAttribute('data-dictionary') || '').replace(/\s*\[.*\]$/, ''), senses: lines.slice(0, 6) });
  });
  return { headword, dictionaries: dictionaries.slice(0, 3) };
}

export function readYomitanNote(info) {
  const fields = Object.entries(info.fields)
    .map(([name, f]) => ({ name, html: f.value || '', order: f.order }))
    .sort((a, b) => a.order - b.order);
  const rawSize = fields.reduce((n, f) => n + f.html.length, 0);

  const glossaryField = fields.find((f) => /yomitan-glossary|data-sc-content|data-dictionary/.test(f.html));
  const rest = fields.filter((f) => f !== glossaryField && f.html.trim());
  const reading = rest.find((f) => { const t = textOf(f.html); return KANA_ONLY.test(t) && t.length <= 30; });
  const others = rest.filter((f) => f !== reading);

  let sentence = '', bold = '', expression = '';
  for (const f of others) {
    const t = textOf(f.html);
    const looksLikeSentence = t.length > 12 || /[。！？、]/.test(t);
    if (looksLikeSentence && t.length > sentence.length) {
      sentence = t;
      const m = f.html.match(/<b>(.*?)<\/b>/);
      bold = m ? textOf(m[1]) : '';
    } else if (!looksLikeSentence && !expression) expression = t;
  }
  const g = glossaryField ? parseGlossary(glossaryField.html) : { headword: '', dictionaries: [] };
  return {
    noteId: info.noteId, cards: info.cards, rawSize,
    evidence: {
      expression: expression || bold || '',
      dictionaryHeadword: g.headword,
      reading: reading ? textOf(reading.html) : '',
      sourceSentence: sentence,
      wordInSentence: bold,
      dictionaries: g.dictionaries,
    },
  };
}
