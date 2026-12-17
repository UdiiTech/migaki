import { Anki } from './anki.js';
import { readYomitanNote } from './yomitan.js';
import { makeCard } from './ai.js';
import { post } from './http.js';
import { MODEL, FRONT, BACK, CSS, buildFields, previewHtml, makeImage, googleTts } from './card.js';
import { esc, bracketToText } from './util.js';

const cardStyle = document.createElement('style'); cardStyle.textContent = CSS; document.head.append(cardStyle);

const DEFAULTS = {
  ankiUrl: 'http://127.0.0.1:8765', apiKey: '', apiBase: 'https://api.anthropic.com', model: 'claude-sonnet-5-5',
  sourceType: 'yomitan sentence minned cards', deck: 'LN N3 Vocab', afterClean: 'archive', archiveDeck: 'LN Raw',
  audio: 'anki', googleKey: '', auto: false,
};
const load = () => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('migaki.settings') || '{}') }; } catch { return { ...DEFAULTS }; } };
let cfg = load();
const state = { connected: null, error: '', pending: [], rows: [], busy: false, done: 0, total: 0, setupDone: false };
const $ = (id) => document.getElementById(id);
const anki = () => new Anki(cfg.ankiUrl);
const kb = (n) => (n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n));

// ---------------- Anki side ----------------
async function refresh() {
  if (state.busy) return;
  try {
    await anki().version();
    state.connected = true; state.error = '';
    state.pending = await anki().find(`"note:${cfg.sourceType}" -tag:migaki`);
  } catch (e) {
    state.connected = false; state.error = String(e.message || e); state.pending = [];
  }
  render();
}

async function setup(a) {
  if (state.setupDone) return;
  await a.ensureModel({ name: MODEL.name, fields: MODEL.fields, css: CSS, templateName: MODEL.templateName, front: FRONT, back: BACK });
  await a.createDeck(cfg.deck);
  if (cfg.afterClean === 'archive') await a.createDeck(cfg.archiveDeck);
  state.setupDone = true;
}

async function processNote(id, row) {
  const a = anki();
  const [info] = await a.info([id]);
  if (!info || !info.fields) throw new Error('Note not found in Anki');
  const parsed = readYomitanNote(info);
  row.word = parsed.evidence.dictionaryHeadword || parsed.evidence.expression || parsed.evidence.reading;
  row.msg = 'Asking Claude…'; render();
  const card = await makeCard(parsed.evidence, cfg);
  row.word = card.word; row.reading = card.reading; row.meaning = card.meaning; row.msg = 'Saving…'; render();

  await setup(a);
  const img = makeImage(card.emoji, card.word);
  const imgName = `migaki_${Date.now().toString(36)}_${id}.jpg`;
  await a.storeMedia(imgName, img.base64);
  const fields = buildFields(card, imgName);

  if (cfg.audio === 'google' && cfg.googleKey) {
    const stamp = `${Date.now().toString(36)}_${id}`;
    const w = await googleTts(card.reading, cfg.googleKey, post);
    await a.storeMedia(`migaki_w_${stamp}.mp3`, w);
    fields.WordAudio = `[sound:migaki_w_${stamp}.mp3]`;
    const s = await googleTts(bracketToText(card.sentence), cfg.googleKey, post);
    await a.storeMedia(`migaki_s_${stamp}.mp3`, s);
    fields.SentenceAudio = `[sound:migaki_s_${stamp}.mp3]`;
  }

  let duplicate = false;
  try {
    await a.addNote({ deckName: cfg.deck, modelName: MODEL.name, fields, tags: ['migaki'],
      options: { allowDuplicate: false, duplicateScope: 'deck' } });
  } catch (e) {
    if (/duplicate/i.test(e.message)) duplicate = true; else throw e;
  }

  if (cfg.afterClean === 'delete') await a.deleteNotes([id]);
  else {
    await a.addTags([id], 'migaki');
    if (cfg.afterClean === 'archive') { await a.changeDeck(parsed.cards, cfg.archiveDeck); await a.suspend(parsed.cards); }
  }
  row.status = duplicate ? 'skipped' : 'done';
  row.msg = duplicate ? 'Already in your deck, original tidied away' : '';
  row.saved = Math.max(0, parsed.rawSize - JSON.stringify(fields).length);
  row.preview = previewHtml(fields, img.url);
}

async function cleanAll() {
  if (state.busy || !state.pending.length) return;
  if (!cfg.apiKey) { openSettings(); return; }
  state.busy = true; state.total = state.pending.length; state.done = 0;
  const ids = [...state.pending];
  for (const id of ids) {
    const row = { id, status: 'working', word: '…', reading: '', meaning: '', msg: 'Reading the card…', open: false };
    state.rows.unshift(row); render();
    try { await processNote(id, row); }
    catch (e) { row.status = 'error'; row.msg = String(e.message || e); }
    state.done++; render();
  }
  state.busy = false;
  await refresh();
}

// ---------------- screen ----------------
function render() {
  const s = $('status');
  if (state.connected === null) s.innerHTML = '<span class="dot"></span>Looking for Anki…';
  else if (state.connected) s.innerHTML = '<span class="dot ok"></span>Connected to Anki';
  else s.innerHTML = `<span class="dot bad"></span><span>Can't reach Anki. Open it with AnkiConnect running. <button id="retry">Try again</button></span>`;

  const n = state.pending.length, inbox = $('inbox');
  if (state.busy) {
    inbox.innerHTML = `<p class="big">Cleaning ${state.done + 1 > state.total ? state.total : state.done + 1} of ${state.total}</p><p class="sub">Keep this app open until it finishes.</p>
      <div class="bar"><i style="width:${(state.done / state.total) * 100}%"></i></div>`;
  } else if (!state.connected) {
    inbox.innerHTML = `<p class="big">Waiting for Anki</p><p class="sub">${esc(state.error || 'Start Anki, then tap Try again.')}</p>`;
  } else if (n) {
    inbox.innerHTML = `<p class="big">${n} new Yomitan card${n > 1 ? 's' : ''} to clean</p>
      <p class="sub">Each one keeps the word, its meaning and one N3 sentence.</p>
      <button class="primary" id="clean">Clean ${n} card${n > 1 ? 's' : ''}</button>`;
  } else {
    inbox.innerHTML = `<p class="big">Nothing to clean</p><p class="sub">Mine a word with Yomitan and it will show up here.</p>`;
  }

  $('list').innerHTML = state.rows.map((r, i) => `
    <article class="row-card ${r.status}${r.open ? ' open' : ''}">
      <button class="row-head" data-i="${i}" ${r.preview ? '' : 'disabled'} aria-expanded="${!!r.open}">
        <span class="row-word">${esc(r.word)}${r.reading && r.reading !== r.word ? `<small>${esc(r.reading)}</small>` : ''}</span>
        ${r.saved ? `<span class="row-stat">${kb(r.saved)} characters cut</span>` : '<span></span>'}
        <span class="row-meaning">${esc(r.status === 'done' ? r.meaning : r.msg || r.meaning)}</span>
      </button>
      ${r.preview ? `<div class="row-preview">${r.preview}</div>` : ''}
    </article>`).join('');
}

document.addEventListener('click', (e) => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.id === 'clean') cleanAll();
  else if (t.id === 'retry') { state.connected = null; render(); refresh(); }
  else if (t.classList.contains('row-head')) { const r = state.rows[+t.dataset.i]; if (r) { r.open = !r.open; render(); } }
});

// ---------------- settings ----------------
function openSettings() {
  const f = $('settings-form');
  for (const el of f.elements) { if (!el.name) continue; if (el.type === 'checkbox') el.checked = !!cfg[el.name]; else el.value = cfg[el.name] ?? ''; }
  $('settings').showModal();
}
$('open-settings').addEventListener('click', openSettings);
$('settings-form').addEventListener('submit', (e) => {
  if (e.submitter?.value !== 'save') return;
  const next = { ...cfg };
  for (const el of e.target.elements) { if (!el.name) continue; next[el.name] = el.type === 'checkbox' ? el.checked : el.value.trim() || DEFAULTS[el.name]; }
  if (!e.target.elements.apiKey.value.trim()) next.apiKey = '';
  if (!e.target.elements.googleKey.value.trim()) next.googleKey = '';
  cfg = next; localStorage.setItem('migaki.settings', JSON.stringify(cfg));
  state.setupDone = false; refresh();
});

// ---------------- start ----------------
render(); refresh();
setInterval(async () => { await refresh(); if (cfg.auto && cfg.apiKey && !state.busy && state.pending.length) cleanAll(); }, 20000);
