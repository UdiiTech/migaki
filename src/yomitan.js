// Reads a raw Yomitan note (whatever its field names are) and keeps ONLY the word and its dictionary meaning.
const textOf = (html) => new DOMParser().parseFromString(html, 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
const KANA_ONLY = /^[\u3040-\u30ffー・\s]+$/;

function parseGlossary(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  let headword = '';
  const hr = doc.querySelector('tr[data-sc-content="forms-header-row"]');
  if (hr) { const th = hr.querySelectorAll('th')[1]; if (th) headword = th.textContent.trim(); }

  // Drop examples, attributions and extra clutter before reading anything.
  doc.querySelectorAll('[data-sc-content="example-sentence"],[data-sc-content="attribution"],[data-sc-content="forms"],[data-sc-content="extra-info"]').forEach((x) => x.remove());

  const meanings = [];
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
      const t = c.textContent.replace(/\s+/g, ' ').trim();
      if (t) lines.push(t.slice(0, 300));
    }
    if (lines.length) meanings.push(...lines.slice(0, 4));
  });
  return { headword, meanings: [...new Set(meanings)].slice(0, 8) };
}

export function readYomitanNote(info) {
  const fields = Object.entries(info.fields)
    .map(([name, f]) => ({ name, html: f.value || '', order: f.order }))
    .sort((a, b) => a.order - b.order);
  const rawSize = fields.reduce((n, f) => n + f.html.length, 0);

  const glossaryField = fields.find((f) => /yomitan-glossary|data-sc-content|data-dictionary/.test(f.html));
  const rest = fields.filter((f) => f !== glossaryField && f.html.trim());
  const readingField = rest.find((f) => { const t = textOf(f.html); return KANA_ONLY.test(t) && t.length <= 30; });
  const otherText = rest.filter((f) => f !== readingField).map((f) => textOf(f.html)).filter(Boolean);

  const g = glossaryField ? parseGlossary(glossaryField.html) : { headword: '', meanings: [] };
  const reading = readingField ? textOf(readingField.html) : '';
  const word = g.headword || otherText.find((t) => !KANA_ONLY.test(t)) || otherText[otherText.length - 1] || reading;

  return {
    noteId: info.noteId,
    cards: info.cards,
    rawSize,
    // Only the word and its meaning are passed on. Source sentences and dictionary examples are dropped.
    evidence: {
      word: word || reading || '',
      reading,
      meaning: g.meanings,
    },
  };
}
