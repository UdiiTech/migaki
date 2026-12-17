import { Anki } from './anki.js';
import { readYomitanNote } from './yomitan.js';
import { makeCard, estimateBatch, DEFAULT_SYSTEM_PROMPT, POS_LIST } from './ai.js';
import { post } from './http.js';
import { MODEL_FIELDS, TEMPLATE_NAME, modelName, buildTemplates, buildCss, buildFields, renderCardPreview, makeImage, googleTts, normalizeSentences } from './card.js';
import { DEFAULTS, CARD_THEMES, levelLabel, effectiveModel, parseTags } from './settings.js';
import { esc, bracketToText } from './util.js';

const $ = (id) => document.getElementById(id);

// ---------------- settings ----------------
function loadCfg() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('migaki.settings') || '{}') || {}; } catch { saved = {}; }
  if (saved.audio && !saved.audioWord) {
    saved.audioWord = saved.audio;
    saved.audioSentence = saved.audio;
  }
  return { ...DEFAULTS, ...saved };
}
let cfg = loadCfg();
const saveCfg = () => { try { localStorage.setItem('migaki.settings', JSON.stringify(cfg)); } catch {} };

function loadJSON(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; }
}
function saveRows() {
  try {
    const slim = state.rows.slice(0, 100).map((r) => ({
      key: r.key, id: r.id, time: r.time, status: r.status, word: r.word, reading: r.reading,
      meaning: r.meaning, card: r.card, msg: r.msg, ms: r.ms, saved: r.saved,
    }));
    localStorage.setItem('migaki.rows', JSON.stringify(slim));
  } catch {}
}

function sampleCard() {
  return {
    word: '体育', reading: 'たいいく', pos: 'Noun', meaning: 'physical education (PE); gym class',
    sentences: [{ sentence: '今日[きょう]の**体育[たいいく]**は雨[あめ]のため、体育[たいいく]館[かん]で行[おこな]います。', translation: "Because of the rain, today's PE class will be held in the gym." }],
    emoji: '🏃',
  };
}

const state = {
  connected: null, error: '',
  pendingItems: [], pendingNew: [], pendingOlder: [], scopeIds: [],
  olderSelected: new Set(), olderSearch: '', olderSort: { key: 'added', dir: 1 },
  cleanedSort: { key: 'time', dir: -1 },
  rows: loadJSON('migaki.rows', []),
  lastBatch: loadJSON('migaki.lastBatch', null),
  busy: false, done: 0, total: 0, setupDone: false,
  view: 'inbox', settingsTab: 'connection',
  log: [], logOpen: true,
  previewCard: sampleCard(), previewImageUrl: null, previewSide: 'back', previewNight: null, previewNote: 'Sample card',
  kbdId: null, settingsDirty: false,
};
state.rows.forEach((r, i) => { if (!r.key) r.key = `${r.time || Date.now()}-${r.id || i}-${i}`; });

const anki = () => new Anki(cfg.ankiUrl);
const imageCache = new Map();
function getImage(emoji, word) {
  const key = `${emoji}|${word}`;
  if (!imageCache.has(key)) imageCache.set(key, makeImage(emoji || '📘', word || 'word').url);
  return imageCache.get(key);
}
const fmtTokens = (n) => (n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n));
const fmtCost = (c) => '$' + (c < 0.1 ? c.toFixed(3) : c.toFixed(2));
const fmtTime = (t) => t ? new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—';
const fmtDate = (t) => t ? new Date(t).toLocaleString() : '—';
const kb = (n) => (n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n));
const stripHtml = (s) => String(s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const nowLabel = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

// ---------------- toasts / log / notifications ----------------
function toast(msg, type = 'info', ms = 3600) {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  $('toasts').appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 250); }, ms);
}
function addLog(level, text) {
  state.log.push({ t: Date.now(), level, text });
  if (state.log.length > 400) state.log.shift();
  renderLog();
}
function renderLog() {
  const body = $('log-body'); if (!body) return;
  body.innerHTML = state.log.map((l) => `<div class="log-line ${l.level}"><span class="log-time">${fmtTime(l.t)}</span><span>${esc(l.text)}</span></div>`).join('') || '<div class="log-empty">No activity yet.</div>';
  $('log-count').textContent = state.log.length ? `(${state.log.length})` : '';
  body.scrollTop = body.scrollHeight;
}
function notify(title, body) {
  if (!cfg.notifications) return;
  try {
    if (window.native?.notify) { window.native.notify(title, body); return; }
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') new Notification(title, { body });
  } catch {}
}

// ---------------- dialogs ----------------
let confirmResolve = null;
function confirmDialog({ title, bodyHtml, okLabel = 'OK', cancelLabel = 'Cancel', danger = false }) {
  return new Promise((resolve) => {
    confirmResolve = resolve;
    $('confirm-title').textContent = title;
    $('confirm-body').innerHTML = bodyHtml;
    const ok = $('confirm-ok');
    ok.textContent = okLabel;
    ok.className = danger ? 'danger' : 'primary';
    $('confirm-cancel').textContent = cancelLabel;
    $('confirm-dialog').showModal();
  });
}
function closeConfirm(v) {
  const d = $('confirm-dialog');
  if (d.open) d.close();
  const r = confirmResolve; confirmResolve = null;
  if (r) r(v);
}
$('confirm-form').addEventListener('submit', (e) => { e.preventDefault(); closeConfirm(true); });
$('confirm-cancel').addEventListener('click', () => closeConfirm(false));
$('confirm-dialog').addEventListener('cancel', (e) => { e.preventDefault(); closeConfirm(false); });

let reviewResolve = null;
function openReview(card, evidence) {
  return new Promise((resolve) => {
    reviewResolve = resolve;
    const f = $('review-form').elements;
    const sentences = normalizeSentences(card);
    f.revWord.value = card.word || '';
    f.revReading.value = card.reading || '';
    f.revPos.value = card.pos || '';
    f.revChip.value = card.chip !== undefined ? card.chip : (cfg.chipText || '');
    f.revMeaning.value = card.meaning || '';
    f.revSentences.value = sentences.map((s) => s.sentence).join('\n');
    f.revTranslations.value = sentences.map((s) => s.translation).join('\n');
    f.revEmoji.value = card.emoji || '';
    $('review-source').textContent = `Source: ${evidence.word || ''}${evidence.reading ? ' (' + evidence.reading + ')' : ''}`;
    updateReviewPreview();
    $('review-dialog').showModal();
    f.revWord.focus();
  });
}
function collectReviewCard() {
  const f = $('review-form').elements;
  const sentences = f.revSentences.value.split('\n').map((s) => s.trim()).filter(Boolean);
  const trans = f.revTranslations.value.split('\n').map((s) => s.trim()).filter(Boolean);
  const emojiText = f.revEmoji.value.trim();
  return {
    word: f.revWord.value.trim(), reading: f.revReading.value.trim(), pos: f.revPos.value.trim(),
    meaning: f.revMeaning.value.trim(), chip: f.revChip.value,
    emoji: [...emojiText][0] || '📘',
    sentences: sentences.map((s, i) => ({ sentence: s, translation: trans[i] || trans[0] || '' })),
  };
}
function updateReviewPreview() {
  const card = collectReviewCard();
  const img = cfg.imageType !== 'none' && card.emoji ? getImage(card.emoji, card.word) : null;
  $('review-preview').srcdoc = renderCardPreview(cfg, card, img, 'back', false);
}
$('review-form').addEventListener('input', updateReviewPreview);
$('review-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const action = e.submitter?.value || 'approve';
  const card = collectReviewCard();
  $('review-dialog').close();
  const r = reviewResolve; reviewResolve = null;
  if (r) r({ action, card });
});
$('review-dialog').addEventListener('cancel', (e) => {
  e.preventDefault();
  $('review-dialog').close();
  const r = reviewResolve; reviewResolve = null;
  if (r) r({ action: 'skip' });
});

// ---------------- theme / panes / native ----------------
const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
const resolvedTheme = () => (cfg.theme === 'system' ? (mq?.matches ? 'dark' : 'light') : cfg.theme);
function applyTheme() {
  const dark = resolvedTheme() === 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  const btn = $('theme-toggle');
  if (btn) {
    btn.textContent = cfg.theme === 'system' ? '🖥' : dark ? '🌙' : '☀';
    btn.title = `Theme: ${cfg.theme} (click to change)`;
  }
}
if (mq?.addEventListener) mq.addEventListener('change', () => { if (cfg.theme === 'system') { applyTheme(); updatePreview(); } });

function applyPaneWidths() {
  const root = document.documentElement.style;
  root.setProperty('--sidebar-w', `${Math.max(160, Math.min(360, Number(cfg.sidebarWidth) || 224))}px`);
  root.setProperty('--preview-w', `${Math.max(260, Math.min(640, Number(cfg.previewWidth) || 380))}px`);
}
function syncNative() {
  try {
    window.native?.setTray?.(!!cfg.minimizeToTray);
    window.native?.setAutoStart?.(!!cfg.runOnStartup);
  } catch {}
}

// ---------------- Anki side ----------------
const baseQuery = () => `"note:${String(cfg.sourceType || '').replace(/"/g, '')}" -tag:migaki`;
const isNewItem = (item) => {
  if (!cfg.startedAt) return false;
  if (item.added != null) return Number(item.added) >= Number(cfg.startedAt);
  if (item.id >= 1e12) return item.id >= Number(cfg.startedAt);
  return true;
};
async function fetchInfos(a, ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 150) {
    const chunk = ids.slice(i, i + 150);
    const infos = await a.info(chunk);
    if (Array.isArray(infos)) out.push(...infos.filter(Boolean));
  }
  return out;
}
async function computeScopeIds(a, allIds, newIds) {
  const allowed = new Set(allIds);
  let ids;
  switch (cfg.cleanScope) {
    case 'recent': {
      const days = Math.max(1, Math.floor(Number(cfg.scopeDays) || 7));
      ids = await a.find(`${baseQuery()} added:${days}`);
      break;
    }
    case 'deck': {
      const d = String(cfg.scopeDeck || '').replace(/"/g, '').trim();
      ids = d ? await a.find(`${baseQuery()} deck:"${d}"`) : [];
      break;
    }
    case 'tag': {
      const t = String(cfg.scopeTag || '').replace(/"/g, '').trim();
      ids = t ? await a.find(`${baseQuery()} tag:"${t}"`) : [];
      break;
    }
    case 'all': ids = allIds; break;
    default: ids = newIds;
  }
  return ids.filter((id) => allowed.has(id));
}

async function refresh() {
  if (state.busy) return;
  const prevConnected = state.connected;
  try {
    const a = anki();
    await a.version();
    state.connected = true;
    state.error = '';
    if (!cfg.startedAt) {
      cfg.startedAt = Date.now();
      saveCfg();
      addLog('info', 'Start point saved: only cards added from now on are "new".');
    }
    const allIds = await a.find(baseQuery());
    const infos = await fetchInfos(a, allIds);
    state.pendingItems = infos.map((info) => {
      const parsed = readYomitanNote(info);
      return {
        id: info.noteId, cards: info.cards || [], info,
        word: parsed.evidence.word || '(no word)',
        reading: parsed.evidence.reading || '',
        meaning: parsed.evidence.meaning[0] || '',
        meanings: parsed.evidence.meaning,
        added: info.added != null ? Number(info.added) : null,
        parsed,
      };
    });
    state.pendingNew = state.pendingItems.filter(isNewItem);
    state.pendingOlder = state.pendingItems.filter((i) => !isNewItem(i));
    try {
      state.scopeIds = await computeScopeIds(a, allIds, state.pendingNew.map((i) => i.id));
    } catch (e) {
      state.scopeIds = [];
      addLog('error', `Clean scope query failed: ${e.message || e}`);
    }
    const valid = new Set(state.pendingItems.map((i) => i.id));
    for (const id of [...state.olderSelected]) if (!valid.has(id)) state.olderSelected.delete(id);
    if (prevConnected !== true) addLog('ok', `Connected to Anki — ${state.pendingNew.length} new, ${state.pendingOlder.length} older pending.`);
  } catch (e) {
    state.connected = false;
    state.error = String(e.message || e);
    state.pendingItems = []; state.pendingNew = []; state.pendingOlder = []; state.scopeIds = [];
    if (prevConnected !== false) addLog('error', `Can't reach Anki: ${state.error}`);
  }
  renderAll();
}
let refreshTimer = null;
function scheduleRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => { refresh(); }, 450);
}

async function setup(a) {
  if (state.setupDone) return;
  const templates = buildTemplates(cfg);
  await a.ensureModel({
    name: modelName(cfg), fields: MODEL_FIELDS, css: buildCss(cfg), templateName: TEMPLATE_NAME,
    front: templates.front, back: templates.back,
  });
  await a.createDeck(cfg.deck || 'LN Vocab');
  if (cfg.afterClean === 'archive') await a.createDeck(cfg.archiveDeck || 'LN Raw');
  state.setupDone = true;
}

function ensureApiKey() {
  if (String(cfg.apiKey || '').trim()) return true;
  toast('Add your Claude API key in Settings first.', 'error');
  setView('settings');
  return false;
}

async function getOriginalDeck(a, cards) {
  try {
    if (!cards?.length) return '';
    const info = await a.cardsInfo(cards);
    return info?.[0]?.deck || '';
  } catch { return ''; }
}

async function addGoogleAudio(a, fields, card, id) {
  const stamp = `${Date.now().toString(36)}_${id}`;
  if (cfg.audioWord === 'google') {
    const w = await googleTts(card.reading || card.word, cfg, post);
    const fname = `migaki_w_${stamp}.mp3`;
    await a.storeMedia(fname, w);
    fields.WordAudio = `[sound:${fname}]`;
  }
  if (cfg.audioSentence === 'google') {
    const text = normalizeSentences(card).map((s) => bracketToText(s.sentence)).join(' ');
    const s = await googleTts(text, cfg, post);
    const fname = `migaki_s_${stamp}.mp3`;
    await a.storeMedia(fname, s);
    fields.SentenceAudio = `[sound:${fname}]`;
  }
}

async function processNote(id, row, batch) {
  const a = anki();
  const [info] = await a.info([id]);
  if (!info || !info.fields) throw new Error('Note not found in Anki');
  const parsed = readYomitanNote(info);
  row.word = parsed.evidence.word || '…';
  row.reading = parsed.evidence.reading || '';
  row.meaning = parsed.evidence.meaning[0] || '';
  row.msg = 'Asking Claude…';
  renderView();

  let card = await makeCard(parsed.evidence, cfg);
  if (cfg.reviewMode) {
    for (let guard = 0; guard < 12; guard++) {
      row.msg = 'Waiting for review…';
      renderView();
      const decision = await openReview(card, parsed.evidence);
      if (decision.action === 'skip') {
        row.status = 'skipped'; row.msg = 'Skipped in review'; row.card = card;
        addLog('warn', `↷ ${parsed.evidence.word || id}: skipped in review`);
        return;
      }
      if (decision.action === 'regenerate') {
        row.msg = 'Regenerating…'; renderView();
        card = await makeCard(parsed.evidence, cfg, { feedback: 'Write a fresh, different example sentence from the previous one.' });
        continue;
      }
      card = decision.card;
      break;
    }
  }
  row.card = card;
  row.word = card.word || row.word;
  row.reading = card.reading || row.reading;
  row.meaning = card.meaning || row.meaning;

  if ((cfg.audioWord === 'google' || cfg.audioSentence === 'google') && !String(cfg.googleKey || '').trim()) {
    throw new Error('Google Cloud TTS is selected but no TTS key is set (Settings > Audio).');
  }

  const wantImage = cfg.imageType !== 'none' && (cfg.frontImage || cfg.backImage);
  const img = wantImage ? makeImage(card.emoji, card.word) : null;
  const imgName = img ? `migaki_${Date.now().toString(36)}_${id}.jpg` : '';
  const fields = buildFields(card, imgName, cfg);

  if (cfg.dryRun) {
    const acts = [`add a note to "${cfg.deck}"`];
    if (cfg.afterClean === 'archive') acts.push(`move the original to "${cfg.archiveDeck}" and suspend it`);
    else if (cfg.afterClean === 'delete') acts.push('delete the original');
    else acts.push('leave the original in place');
    row.msg = `Dry run: would ${acts.join(' and ')}` + (img ? ', store an image' : '') + (cfg.audioWord === 'google' || cfg.audioSentence === 'google' ? ', store audio files' : '') + '. Nothing was changed in Anki.';
    row.status = 'dry';
    row.saved = Math.max(0, parsed.rawSize - JSON.stringify(fields).length);
    state.previewCard = card; state.previewImageUrl = img?.url || null; state.previewNote = `Dry run · ${card.word}`;
    updatePreview();
    return;
  }

  row.msg = 'Saving…'; renderView();
  await setup(a);
  if (img) await a.storeMedia(imgName, img.base64);
  if (cfg.audioWord === 'google' || cfg.audioSentence === 'google') await addGoogleAudio(a, fields, card, id);

  let duplicate = false;
  let createdId = null;
  try {
    createdId = await a.addNote({
      deckName: cfg.deck || 'LN Vocab', modelName: modelName(cfg), fields,
      tags: parseTags(cfg.tags), options: { allowDuplicate: false, duplicateScope: 'deck' },
    });
    if (createdId) batch.createdNoteIds.push(createdId);
  } catch (e) {
    if (/duplicate/i.test(e.message)) duplicate = true;
    else throw e;
  }

  const origDeck = (cfg.afterClean === 'archive') ? await getOriginalDeck(a, parsed.cards) : '';
  if (cfg.afterClean === 'delete') {
    const snapshot = {
      modelName: info.modelName, deck: origDeck || info.deck || '',
      fields: Object.fromEntries(Object.entries(info.fields).map(([k, v]) => [k, v.value])),
      tags: Array.isArray(info.tags) ? [...info.tags] : [],
    };
    await a.deleteNotes([id]);
    batch.originals.push({ noteId: id, action: 'delete', snapshot });
  } else {
    await a.addTags([id], 'migaki');
    const orig = { noteId: id, cards: parsed.cards, deck: origDeck, action: cfg.afterClean };
    if (cfg.afterClean === 'archive') {
      await a.changeDeck(parsed.cards, cfg.archiveDeck || 'LN Raw');
      await a.suspend(parsed.cards);
    }
    batch.originals.push(orig);
  }

  row.status = duplicate ? 'skipped' : 'done';
  row.msg = duplicate ? 'Already in your deck; original tidied away' : '';
  row.saved = Math.max(0, parsed.rawSize - JSON.stringify(fields).length);
  state.previewCard = card; state.previewImageUrl = img?.url || null; state.previewNote = `${card.word} · added to ${cfg.deck}`;
  updatePreview();
}

async function startBatch(ids) {
  if (state.busy) return;
  if (!state.connected) { toast('Not connected to Anki.', 'error'); return; }
  if (!ensureApiKey()) return;
  let list = [...ids];
  if (!list.length) { toast('Nothing selected to clean.'); return; }
  const limit = Math.max(1, Number(cfg.batchLimit) || 20);
  if (list.length > limit) {
    toast(`Batch limit is ${limit}: cleaning the first ${limit} of ${list.length}. The rest stay pending.`);
    list = list.slice(0, limit);
  }
  if (cfg.showEstimate && list.length >= 4) {
    const est = estimateBatch(list.length, cfg);
    const ok = await confirmDialog({
      title: 'Cost and token estimate',
      bodyHtml: `<p>About to process <b>${list.length}</b> card${list.length > 1 ? 's' : ''} with <b>${esc(est.model)}</b>${cfg.dryRun ? ' in <b>dry run</b> mode' : ''}.</p>
        <table class="mini-table"><tr><td>Input tokens</td><td>≈ ${fmtTokens(est.inputTokens)}</td></tr>
        <tr><td>Output tokens</td><td>≈ ${fmtTokens(est.outputTokens)}</td></tr>
        <tr><td>Total tokens</td><td>≈ ${fmtTokens(est.totalTokens)}</td></tr>
        <tr><td>Estimated cost</td><td>≈ ${fmtCost(est.cost)}</td></tr></table>
        <p class="muted">Rough estimate only. Retries and long sentences can cost more.</p>`,
      okLabel: cfg.dryRun ? 'Run dry run' : `Clean ${list.length}`,
    });
    if (!ok) return;
  }

  state.busy = true; state.total = list.length; state.done = 0;
  const batch = { startedAt: Date.now(), createdNoteIds: [], originals: [], dryRun: !!cfg.dryRun };
  addLog('info', `Started ${cfg.dryRun ? 'dry run' : 'cleaning'} of ${list.length} card${list.length > 1 ? 's' : ''} (${cfg.cleanScope} scope / manual selection).`);
  renderAll();
  for (const id of list) {
    const row = {
      id, key: `${Date.now()}-${id}-${Math.random().toString(36).slice(2, 6)}`, time: Date.now(),
      status: 'working', word: '…', reading: '', meaning: '', msg: 'Reading the card…', card: null, ms: 0, saved: 0,
    };
    const item = state.pendingItems.find((i) => i.id === id);
    if (item) { row.word = item.word; row.reading = item.reading; row.meaning = item.meaning; }
    const t0 = performance.now();
    try {
      await processNote(id, row, batch);
    } catch (e) {
      row.status = 'error';
      row.msg = String(e.message || e);
    }
    row.ms = Math.round(performance.now() - t0);
    state.rows.unshift(row);
    state.rows = state.rows.slice(0, 100);
    saveRows();
    if (row.status === 'error') addLog('error', `✗ ${row.word || '#' + id}: ${row.msg} (${row.ms} ms)`);
    else if (row.status === 'skipped') addLog('warn', `↷ ${row.word}: ${row.msg || 'skipped'} (${row.ms} ms)`);
    else if (row.status === 'dry') addLog('info', `◇ ${row.word}: ${row.msg} (${row.ms} ms)`);
    else addLog('ok', `✓ ${row.word}: added to ${cfg.deck} in ${row.ms} ms`);
    if (row.status !== 'error') state.olderSelected.delete(id);
    state.done++;
    renderAll();
  }
  state.busy = false;
  if (!cfg.dryRun && (batch.createdNoteIds.length || batch.originals.length)) {
    state.lastBatch = batch;
    try { localStorage.setItem('migaki.lastBatch', JSON.stringify(batch)); } catch {}
  }
  const okCount = state.rows.slice(0, list.length).filter((r) => r.status === 'done').length;
  const errCount = state.rows.slice(0, list.length).filter((r) => r.status === 'error').length;
  const dryCount = state.rows.slice(0, list.length).filter((r) => r.status === 'dry').length;
  addLog('info', `Batch finished: ${okCount} cleaned, ${errCount} error${errCount === 1 ? '' : 's'}, ${dryCount} dry run, in ${Math.round((Date.now() - batch.startedAt) / 1000)} s.`);
  if (cfg.dryRun) toast(`Dry run finished for ${dryCount} card${dryCount === 1 ? '' : 's'} — Anki was not changed.`);
  else notify('Migaki finished', `${okCount} card${okCount === 1 ? '' : 's'} cleaned${errCount ? `, ${errCount} error(s)` : ''}.`);
  await refresh();
}

async function undoLastBatch() {
  const b = state.lastBatch;
  if (!b) { toast('No batch to undo.'); return; }
  if (state.busy) return;
  const ok = await confirmDialog({
    title: 'Undo last batch?',
    bodyHtml: `<p>This will delete <b>${b.createdNoteIds.length}</b> created card${b.createdNoteIds.length === 1 ? '' : 's'} and restore <b>${b.originals.length}</b> original card${b.originals.length === 1 ? '' : 's'}.</p>`,
    okLabel: 'Undo batch', danger: true,
  });
  if (!ok) return;
  state.busy = true; renderAll();
  let restored = 0; let removed = 0;
  try {
    const a = anki();
    const created = (b.createdNoteIds || []).filter(Boolean);
    if (created.length) { await a.deleteNotes(created); removed = created.length; }
    for (const o of b.originals || []) {
      if (o.action === 'delete') {
        if (o.snapshot) {
          await a.addNote({ deckName: o.snapshot.deck || 'Default', modelName: o.snapshot.modelName, fields: o.snapshot.fields, tags: o.snapshot.tags || [] });
          restored++;
        }
      } else {
        const ids = [o.noteId];
        try { await a.removeTags(ids, 'migaki'); } catch {}
        if (o.action === 'archive' && o.cards?.length) {
          if (o.deck) await a.changeDeck(o.cards, o.deck);
          await a.unsuspend(o.cards);
        }
        restored++;
      }
    }
    state.lastBatch = null;
    try { localStorage.removeItem('migaki.lastBatch'); } catch {}
    addLog('ok', `Undo complete: deleted ${removed} new card(s), restored ${restored} original(s).`);
    toast(`Undid last batch: removed ${removed}, restored ${restored}.`);
  } catch (e) {
    addLog('error', `Undo failed: ${e.message || e}`);
    toast(`Undo failed: ${e.message || e}`, 'error');
  }
  state.busy = false;
  await refresh();
}

// ---------------- cleaning entry points ----------------
async function cleanScope() {
  if (state.busy) return;
  if (!state.connected) { toast('Not connected to Anki.', 'error'); return; }
  if (!state.scopeIds.length) { toast('No pending cards in the current clean scope.'); return; }
  await startBatch(state.scopeIds);
}
async function cleanSelected() {
  if (state.busy) return;
  const ids = [...state.olderSelected];
  if (!ids.length) { toast('Tick some cards first.'); return; }
  await startBatch(ids);
}

// ---------------- preview ----------------
function previewDraft(item) {
  return {
    word: item.word, reading: item.reading, pos: '', meaning: item.meaning || '(no dictionary meaning)',
    sentences: [], emoji: '📘',
  };
}
function updatePreview() {
  const frame = $('preview-frame'); if (!frame) return;
  const card = state.previewCard || sampleCard();
  const night = state.previewNight === null ? resolvedTheme() === 'dark' : state.previewNight;
  let img = state.previewImageUrl;
  if (!img && cfg.imageType !== 'none') img = getImage(card.emoji, card.word);
  frame.srcdoc = renderCardPreview(cfg, card, img, state.previewSide, night);
  const foot = $('preview-foot');
  if (foot) {
    const tpls = buildTemplates(cfg);
    const parts = state.previewSide === 'front' ? tpls.front : tpls.back;
    foot.textContent = `${state.previewNote || 'Preview'} · ${night ? 'night' : 'light'} card`;
    frame.dataset.tplHash = String(parts.length + buildCss(cfg).length);
  }
  $('preview-night').textContent = night ? 'Night' : 'Light';
}
let previewTimer = null;
function schedulePreview() { clearTimeout(previewTimer); previewTimer = setTimeout(updatePreview, 60); }
function setPreview(card, imageUrl, note) {
  state.previewCard = card || sampleCard();
  state.previewImageUrl = imageUrl || null;
  state.previewNote = note || 'Preview';
  updatePreview();
}

// ---------------- rendering: shell ----------------
const VIEW_TITLES = { inbox: 'Inbox', cleaned: 'Cleaned', older: 'Older cards', style: 'Card style', settings: 'Settings' };

function renderStatus() {
  const s = $('status');
  if (state.connected === null) s.innerHTML = '<span class="dot"></span>Looking for Anki…';
  else if (state.connected) s.innerHTML = '<span class="dot ok"></span>Connected to Anki';
  else s.innerHTML = `<span class="dot bad"></span><span>Can't reach Anki. <button class="link-btn" data-action="retry">Try again</button></span>`;
}
function updateBadges() {
  $('badge-new').textContent = state.pendingNew.length;
  $('badge-older').textContent = state.pendingOlder.length;
  $('badge-cleaned').textContent = state.rows.length;
  $('pending-summary').innerHTML = state.connected
    ? `<span class="sum-new">${state.pendingNew.length} new</span> · <span class="sum-old">${state.pendingOlder.length} older</span>`
    : '';
  const bi = $('busy-indicator');
  if (bi) bi.hidden = !state.busy;
  if (state.busy) bi.textContent = `Cleaning ${Math.min(state.done + 1, state.total)} / ${state.total}`;
}
function renderAll() {
  applyTheme();
  renderStatus();
  updateBadges();
  $('view-title').textContent = VIEW_TITLES[state.view] || 'Migaki';
  document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === state.view));
  renderView();
  renderLog();
  updatePreview();
}
function renderView() {
  const v = $('view'); if (!v) return;
  if (state.view === 'inbox') renderInbox(v);
  else if (state.view === 'older') renderOlder(v);
  else if (state.view === 'cleaned') renderCleaned(v);
  else if (state.view === 'style') renderStyle(v);
  else renderSettings(v);
  updateBadges();
}
function setView(view) {
  state.view = view;
  state.kbdId = null;
  renderAll();
}

// ---------------- rendering: inbox ----------------
function scopeLabel() {
  const base = 'cards of type "' + (cfg.sourceType || '—') + '" not tagged migaki';
  switch (cfg.cleanScope) {
    case 'recent': return `added in the last ${Number(cfg.scopeDays) || 7} day(s)`;
    case 'deck': return cfg.scopeDeck ? `in deck "${cfg.scopeDeck}"` : 'in deck (no deck set)';
    case 'tag': return cfg.scopeTag ? `with tag "${cfg.scopeTag}"` : 'with tag (no tag set)';
    case 'all': return 'all pending cards';
    default: return `added after your start point (${fmtDate(cfg.startedAt)})`;
  }
}
function estimateLine(count) {
  if (!cfg.showEstimate || !count) return '';
  const est = estimateBatch(count, cfg);
  return `Estimated for ${count} card${count > 1 ? 's' : ''}: ≈ ${fmtTokens(est.totalTokens)} tokens · ≈ ${fmtCost(est.cost)} (${esc(est.model)})`;
}
function renderInbox(v) {
  const newN = state.pendingNew.length, oldN = state.pendingOlder.length, scoped = state.scopeIds.length;
  const itemMap = new Map(state.pendingItems.map((i) => [i.id, i]));
  const scopeItems = state.scopeIds.map((id) => itemMap.get(id)).filter(Boolean);
  const dry = cfg.dryRun ? '<span class="pill warn">DRY RUN — Anki will not be changed</span>' : '';
  const review = cfg.reviewMode ? '<span class="pill">Review before saving</span>' : '';
  const level = esc(levelLabel(cfg));
  let progress = '';
  if (state.busy) {
    progress = `<div class="run-box"><div class="run-top"><b>${cfg.dryRun ? 'Dry running' : 'Cleaning'} ${Math.min(state.done + 1, state.total)} of ${state.total}</b><span class="muted">Keep Migaki open until it finishes.</span></div>
      <div class="bar"><i style="width:${state.total ? (state.done / state.total) * 100 : 0}%"></i></div></div>`;
  }
  const rows = scopeItems.slice(0, 300).map((it) => `<tr data-kbd-id="p-${it.id}" data-pending-id="${it.id}" class="clickable${state.kbdId === 'p-' + it.id ? ' kbd-focus' : ''}">
      <td class="word-cell">${esc(it.word)}</td><td class="reading-cell">${esc(it.reading)}</td>
      <td class="meaning-cell">${esc(it.meaning)}</td><td class="time-cell">${it.added ? fmtDate(it.added) : '—'}</td>
    </tr>`).join('');
  v.innerHTML = `
    <div class="hero panel">
      <div class="hero-top">
        <div><h2 class="big">${newN} new · ${oldN} older pending</h2>
          <p class="muted">Scope: ${esc(scopeLabel())}. Each clean card keeps only the word and meaning; Claude writes example sentence(s) at ${level}.</p></div>
        <div class="pills">${dry}${review}</div>
      </div>
      <div class="stat-row">
        <div class="stat"><b id="count-new">${newN}</b><span>new pending</span></div>
        <div class="stat"><b id="count-older">${oldN}</b><span>older pending</span></div>
        <div class="stat accent"><b id="count-scope">${scoped}</b><span>in clean scope</span></div>
      </div>
      <div class="actions">
        <button class="primary" id="clean" ${state.busy || !scoped || !state.connected ? 'disabled' : ''}>${cfg.dryRun ? 'Dry run' : 'Clean'} ${scoped} card${scoped === 1 ? '' : 's'}</button>
        ${oldN ? `<button class="ghost" data-nav="older">Review older cards (${oldN})</button>` : ''}
        <span class="shortcut-hint">Ctrl+Enter</span>
      </div>
      <div class="estimate" id="estimate-line">${estimateLine(scoped)}</div>
      ${progress}
    </div>
    <div class="panel flush">
      <div class="panel-head"><b>Pending in scope</b><span class="muted">${scopeItems.length ? `${scopeItems.length} card(s)` : 'Nothing to clean here'}</span></div>
      ${scopeItems.length ? `<table class="table"><thead><tr><th>Word</th><th>Reading</th><th>Meaning</th><th>Added</th></tr></thead><tbody>${rows}</tbody></table>` : `<div class="empty">${state.connected ? 'No pending cards in this scope. Mine a word with Yomitan and it will appear here.' : 'Waiting for Anki…'}</div>`}
    </div>`;
}
function retryConnect() { state.connected = null; renderAll(); refresh(); }

// ---------------- rendering: older cards ----------------
function olderFilteredSorted() {
  const q = state.olderSearch.trim().toLowerCase();
  let items = state.pendingItems.filter((it) => {
    if (!q) return true;
    return `${it.word} ${it.reading} ${it.meaning} ${it.meanings.join(' ')} ${it.id}`.toLowerCase().includes(q);
  });
  const { key, dir } = state.olderSort;
  items = [...items].sort((a, b) => {
    if (key === 'added') return ((a.added || 0) - (b.added || 0)) * dir;
    if (key === 'type') return ((isNewItem(a) ? 1 : 0) - (isNewItem(b) ? 1 : 0)) * dir;
    const av = String(a[key] || ''), bv = String(b[key] || '');
    return av.localeCompare(bv, 'ja') * dir;
  });
  return items;
}
function typeBadge(it) {
  return isNewItem(it) ? '<span class="badge-pill new">new</span>' : '<span class="badge-pill old">older</span>';
}
function renderOlder(v) {
  const sortArrow = (k) => (state.olderSort.key === k ? (state.olderSort.dir > 0 ? ' ▲' : ' ▼') : '');
  v.innerHTML = `
    <div class="panel flush">
      <div class="panel-head wrap-head">
        <div><b>Older cards</b> <span class="muted">Every pending card you haven't cleaned yet. Nothing here is touched unless you select it.</span></div>
        <div class="toolbar">
          <input id="older-search" class="search" type="search" placeholder="Search word, reading, meaning…" value="${esc(state.olderSearch)}">
          <button class="ghost" id="older-select-all">Select all</button>
          <button class="primary" id="clean-selected" ${state.busy || !state.olderSelected.size || !state.connected ? 'disabled' : ''}>Clean selected (${state.olderSelected.size})</button>
        </div>
      </div>
      <div class="selection-row"><span class="muted" id="older-selected-info">${state.olderSelected.size} selected · ${state.pendingNew.length} new · ${state.pendingOlder.length} older</span><span class="shortcut-hint">Ctrl+Enter cleans selected</span></div>
      <table class="table" id="older-table">
        <thead><tr>
          <th class="col-check"><input type="checkbox" id="older-check-all" title="Select all visible"></th>
          <th class="sortable" data-sort-key="word">Word${sortArrow('word')}</th>
          <th class="sortable" data-sort-key="reading">Reading${sortArrow('reading')}</th>
          <th class="sortable" data-sort-key="meaning">Meaning${sortArrow('meaning')}</th>
          <th class="sortable" data-sort-key="added">Added${sortArrow('added')}</th>
          <th class="sortable" data-sort-key="type">Type${sortArrow('type')}</th>
        </tr></thead>
        <tbody id="older-body"></tbody>
      </table>
    </div>`;
  renderOlderRows();
}
function renderOlderRows() {
  const body = $('older-body'); if (!body) return;
  const items = olderFilteredSorted();
  body.innerHTML = items.map((it) => `<tr data-kbd-id="p-${it.id}" data-pending-id="${it.id}" class="clickable${state.kbdId === 'p-' + it.id ? ' kbd-focus' : ''}">
      <td class="col-check"><input type="checkbox" class="older-check" data-id="${it.id}" ${state.olderSelected.has(it.id) ? 'checked' : ''}></td>
      <td class="word-cell">${esc(it.word)}</td><td class="reading-cell">${esc(it.reading)}</td>
      <td class="meaning-cell">${esc(it.meaning)}</td>
      <td class="time-cell">${it.added ? fmtDate(it.added) : '—'}</td>
      <td>${typeBadge(it)}</td>
    </tr>`).join('') || `<tr><td colspan="6"><div class="empty">${state.pendingItems.length ? 'No cards match your search.' : (state.connected ? 'No pending cards. Everything is cleaned.' : 'Waiting for Anki…')}</div></td></tr>`;
  const allBox = $('older-check-all');
  if (allBox) {
    const filtered = items.map((i) => i.id);
    const selectedVisible = filtered.filter((id) => state.olderSelected.has(id));
    allBox.checked = filtered.length > 0 && selectedVisible.length === filtered.length;
    allBox.indeterminate = selectedVisible.length > 0 && selectedVisible.length < filtered.length;
  }
  const selAllBtn = $('older-select-all');
  if (selAllBtn) {
    const filtered = items.map((i) => i.id);
    const allSelected = filtered.length > 0 && filtered.every((id) => state.olderSelected.has(id));
    selAllBtn.textContent = allSelected ? 'Clear selection' : 'Select all';
  }
  const btn = $('clean-selected');
  if (btn) { btn.textContent = `Clean selected (${state.olderSelected.size})`; btn.disabled = state.busy || !state.olderSelected.size || !state.connected; }
  const info = $('older-selected-info');
  if (info) info.textContent = `${state.olderSelected.size} selected · ${state.pendingNew.length} new · ${state.pendingOlder.length} older`;
}
function toggleOlderSort(key) {
  if (state.olderSort.key === key) state.olderSort.dir *= -1;
  else state.olderSort = { key, dir: 1 };
  renderOlder($('view'));
}

// ---------------- rendering: cleaned ----------------
function statusLabel(s) {
  return { done: 'Cleaned', skipped: 'Skipped', error: 'Error', dry: 'Dry run', working: 'Working' }[s] || s;
}
function renderCleaned(v) {
  const { key, dir } = state.cleanedSort;
  const rows = [...state.rows].sort((a, b) => {
    if (key === 'time') return ((a.time || 0) - (b.time || 0)) * dir;
    if (key === 'ms') return ((a.ms || 0) - (b.ms || 0)) * dir;
    if (key === 'status') return String(a.status).localeCompare(String(b.status)) * dir;
    return String(a[key] || '').localeCompare(String(b[key] || ''), 'ja') * dir;
  });
  const arrow = (k) => (key === k ? (dir > 0 ? ' ▲' : ' ▼') : '');
  const b = state.lastBatch;
  const undoBtn = `<button class="ghost" id="undo-batch" ${state.busy || !b ? 'disabled' : ''}>Undo last batch${b ? ` (${b.createdNoteIds.length} created / ${b.originals.length} originals)` : ''}</button>`;
  v.innerHTML = `
    <div class="panel flush">
      <div class="panel-head wrap-head">
        <div><b>Cleaned cards</b> <span class="muted">Results from this and recent runs. Click a row to preview it.</span></div>
        <div class="toolbar">${undoBtn}</div>
      </div>
      <table class="table" id="cleaned-table">
        <thead><tr>
          <th class="sortable" data-cleaned-sort="status">Status${arrow('status')}</th>
          <th class="sortable" data-cleaned-sort="word">Word${arrow('word')}</th>
          <th>Reading</th>
          <th class="sortable" data-cleaned-sort="meaning">Meaning${arrow('meaning')}</th>
          <th class="sortable" data-cleaned-sort="time">Time${arrow('time')}</th>
          <th class="sortable" data-cleaned-sort="ms">Took${arrow('ms')}</th>
          <th>Detail</th>
        </tr></thead>
        <tbody>${rows.map((r) => `<tr data-kbd-id="r-${esc(r.key)}" data-row-key="${esc(r.key)}" class="clickable${state.kbdId === 'r-' + r.key ? ' kbd-focus' : ''}">
            <td><span class="status-pill ${r.status}">${statusLabel(r.status)}</span></td>
            <td class="word-cell">${esc(r.word || '')}</td><td class="reading-cell">${esc(r.reading || '')}</td>
            <td class="meaning-cell">${esc(r.meaning || '')}</td><td class="time-cell">${fmtTime(r.time)}</td>
            <td class="time-cell">${r.ms ? r.ms + ' ms' : '—'}</td>
            <td class="detail-cell">${esc(r.msg || (r.saved ? `${kb(r.saved)} chars cut` : ''))}</td>
          </tr>`).join('') || `<tr><td colspan="7"><div class="empty">Nothing cleaned yet. Clean cards from the Inbox or Older cards screen.</div></td></tr>`}</tbody>
      </table>
    </div>`;
}

// ---------------- settings / style forms ----------------
function optList(options, current) {
  return options.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(current) ? ' selected' : ''}>${esc(l)}</option>`).join('');
}
function fText(name, label, o = {}) {
  return `<label class="field${o.wide ? ' wide' : ''}"><span>${label}</span><input type="${o.type || 'text'}" name="${name}" value="${esc(cfg[name] ?? '')}"${o.attrs || ''}></label>`;
}
function fNum(name, label, min, max, step = 1) {
  return `<label class="field"><span>${label}</span><input type="number" name="${name}" value="${esc(cfg[name] ?? '')}" min="${min}" max="${max}" step="${step}"></label>`;
}
function fSelect(name, label, options) {
  return `<label class="field"><span>${label}</span><select name="${name}">${optList(options, cfg[name])}</select></label>`;
}
function fCheck(name, label) {
  return `<label class="check"><input type="checkbox" name="${name}"${cfg[name] ? ' checked' : ''}><span>${label}</span></label>`;
}
function fColor(name, label) {
  return `<label class="field color-field"><span>${label}</span><input type="color" name="${name}" value="${esc(cfg[name] || '#000000')}"></label>`;
}
function fArea(name, label, value, rows = 4, hint = '') {
  return `<label class="field wide"><span>${label}${hint ? ` <small class="muted">${hint}</small>` : ''}</span><textarea name="${name}" rows="${rows}">${esc(value)}</textarea></label>`;
}

function renderStyle(v) {
  const themes = Object.entries(CARD_THEMES).map(([k, t]) => [k, t.label]);
  v.innerHTML = `
    <div class="page-head"><div><h2>Card style</h2><p class="muted">Changes save automatically and update the live preview. Templates and CSS are applied to Anki the next time Migaki cleans a card.</p></div></div>
    <div class="panel">
      <div class="section-title">Preset & colours</div>
      <div class="grid3">
        ${fSelect('cardTheme', 'Card colour preset', themes)}
        <div class="field"><span>Cards</span><div class="theme-swatches">${Object.entries(CARD_THEMES).filter(([k]) => k !== 'custom').map(([k, t]) => `<button type="button" class="swatch${cfg.cardTheme === k ? ' active' : ''}" data-action="set-theme" data-theme="${k}" title="${esc(t.label)}" style="background:linear-gradient(135deg,${t.light.card},${t.light.accent})"></button>`).join('')}</div></div>
      </div>
      <p class="muted small">Custom colours below are used when the preset is <b>Custom colours</b>.</p>
      <div class="color-grid">
        <div><div class="sub-title">Light mode</div><div class="grid3">
          ${fColor('lightBg', 'Background 1')}${fColor('lightBg2', 'Background 2')}${fColor('lightCard', 'Card')}
          ${fColor('lightText', 'Text')}${fColor('lightAccent', 'Word / accent')}${fColor('lightMeaning', 'Meaning')}${fColor('lightSentence', 'Sentence')}
        </div></div>
        <div><div class="sub-title">Night mode</div><div class="grid3">
          ${fColor('nightBg', 'Background 1')}${fColor('nightBg2', 'Background 2')}${fColor('nightCard', 'Card')}
          ${fColor('nightText', 'Text')}${fColor('nightAccent', 'Word / accent')}${fColor('nightMeaning', 'Meaning')}${fColor('nightSentence', 'Sentence')}
        </div></div>
      </div>
    </div>
    <div class="panel">
      <div class="section-title">Typography & shape</div>
      <div class="grid3">
        ${fSelect('fontBody', 'Body font', [['sans', 'Sans'], ['serif', 'Serif'], ['custom', 'Installed font…']])}
        ${fText('fontBodyCustom', 'Installed body font name', { attrs: ' list="font-list" placeholder="e.g. Yu Gothic UI"' })}
        ${fSelect('fontWord', 'Word font', [['serif', 'Serif'], ['sans', 'Sans'], ['custom', 'Installed font…']])}
        ${fText('fontWordCustom', 'Installed word font name', { attrs: ' list="font-list" placeholder="e.g. Yu Mincho"' })}
        <div class="field"><span>Installed fonts</span><button type="button" class="ghost" data-action="load-fonts">Load installed fonts</button></div>
        ${fNum('wordSize', 'Word size (px)', 20, 110)}
        ${fNum('meaningSize', 'Meaning size (px)', 12, 60)}
        ${fNum('sentenceSize', 'Sentence size (px)', 12, 60)}
        ${fNum('cornerRadius', 'Rounded corners (px)', 0, 60)}
        <div class="field"><span>Shadow</span>${fCheck('shadow', 'Show card shadow')}</div>
      </div>
      <datalist id="font-list"></datalist>
    </div>
    <div class="panel">
      <div class="section-title">Highlight & furigana</div>
      <div class="grid3">
        ${fSelect('highlightStyle', 'Target word highlight', [['marker', 'Marker highlight'], ['underline', 'Underline'], ['color', 'Colour only'], ['none', 'Bold only']])}
        ${fNum('furiganaSize', 'Furigana size (%)', 25, 140)}
        ${fColor('furiganaColorLight', 'Furigana colour (light)')}
        ${fColor('furiganaColorNight', 'Furigana colour (night)')}
      </div>
    </div>`;
  refreshSettingsInputs();
}
function refreshSettingsInputs() {}

function settingsToggleTable() {
  const rows = [
    ['Word', 'frontWord', 'backWord'],
    ['Reading / furigana', 'frontReading', 'backReading'],
    ['Part of speech', 'frontPos', 'backPos'],
    ['Meaning', 'frontMeaning', 'backMeaning'],
    ['Example sentence', 'frontSentence', 'backSentence'],
    ['Translation', 'frontTranslation', 'backTranslation'],
    ['Image', 'frontImage', 'backImage'],
    ['Audio', 'frontAudio', 'backAudio'],
  ];
  return `<table class="toggle-table"><thead><tr><th>Element</th><th>Front</th><th>Back</th></tr></thead><tbody>${rows.map(([label, f, b]) =>
    `<tr><td>${label}</td><td><input type="checkbox" name="${f}"${cfg[f] ? ' checked' : ''}></td><td><input type="checkbox" name="${b}"${cfg[b] ? ' checked' : ''}></td></tr>`).join('')}</tbody></table>`;
}

function renderSettings(v) {
  const tabs = [
    ['connection', 'Connection & scope'], ['content', 'Content'], ['ai', 'AI'], ['audio', 'Audio'],
    ['behaviour', 'Behaviour'], ['safety', 'Safety & data'],
  ];
  let body = '';
  const t = state.settingsTab;
  if (t === 'connection') {
    body = `
      <div class="section-title">Anki & Claude connection</div>
      <div class="grid2">
        ${fText('apiKey', 'Claude API key', { type: 'password', attrs: ' autocomplete="off" placeholder="sk-ant-…"' })}
        ${fText('apiBase', 'Claude API address', { attrs: ' placeholder="https://api.anthropic.com"' })}
        ${fText('ankiUrl', 'AnkiConnect address', { attrs: ' inputmode="url" placeholder="http://127.0.0.1:8765"' })}
        ${fText('sourceType', 'Yomitan card type to clean', { attrs: ' placeholder="yomitan sentence minned cards"' })}
      </div>
      <div class="section-title">Clean scope</div>
      <div class="grid2">
        ${fSelect('cleanScope', 'Clean scope', [['new', 'Only new cards (added after start point)'], ['recent', 'Cards added in the last N days'], ['deck', 'A specific deck'], ['tag', 'A specific tag'], ['all', 'All pending cards']])}
        ${cfg.cleanScope === 'recent' ? fNum('scopeDays', 'Last N days', 1, 3650) : ''}
        ${cfg.cleanScope === 'deck' ? fText('scopeDeck', 'Deck name', { attrs: ' placeholder="e.g. LN"' }) : ''}
        ${cfg.cleanScope === 'tag' ? fText('scopeTag', 'Tag name', { attrs: ' placeholder="e.g. NHK"' }) : ''}
      </div>
      <div class="start-box">
        <div><b>Start point</b><span class="muted">${cfg.startedAt ? fmtDate(cfg.startedAt) : 'Will be saved when Migaki first connects to Anki.'}</span></div>
        <button type="button" class="ghost" data-action="reset-start">Reset start point to now</button>
      </div>
      <div class="section-title">Where clean cards go</div>
      <div class="grid3">
        ${fText('deck', 'Clean cards deck', { attrs: ' placeholder="LN Vocab"' })}
        ${fSelect('afterClean', 'What happens to the original card', [['archive', 'Move to Raw deck and suspend'], ['delete', 'Delete'], ['keep', 'Keep where it is']])}
        ${fText('archiveDeck', 'Raw deck name', { attrs: ' placeholder="LN Raw"' })}
      </div>`;
  } else if (t === 'content') {
    body = `
      <div class="section-title">Level & card identity</div>
      <div class="grid3">
        ${fSelect('levelMode', 'My level', [['N5', 'N5'], ['N4', 'N4'], ['N3', 'N3'], ['N2', 'N2'], ['N1', 'N1'], ['custom', 'Custom…']])}
        ${cfg.levelMode === 'custom' ? fText('levelCustom', 'Custom level text', { attrs: ' placeholder="e.g. beginner / JLPT N4.5"' }) : ''}
        ${fText('cardTypeName', 'Card type name', { attrs: ' placeholder="Migaki Vocab"' })}
        ${fText('chipText', 'Chip text on card', { attrs: ' placeholder="blank (default)"' })}
      </div>
      <p class="muted small">"My level" controls the difficulty of Claude's example sentences and furigana. Chip text is the small badge on the card; leave it blank for no chip.</p>
      <div class="section-title">Card content options</div>
      <div class="grid3">
        ${fText('meaningLanguage', 'Meaning language', { attrs: ' list="lang-list" placeholder="English"' })}
        ${fNum('maxSenses', 'Maximum meaning senses', 1, 8)}
        ${fSelect('sentenceLength', 'Sentence length', [['short', 'Short (8–15 chars)'], ['medium', 'Medium (15–30 chars)'], ['long', 'Long (25–45 chars)']])}
        ${fNum('sentenceCount', 'Example sentences', 1, 3)}
        ${fSelect('furiganaMode', 'Furigana', [['all', 'On all kanji'], ['level', 'Only kanji above my level']])}
        ${fSelect('imageType', 'Image type', [['emoji', 'Emoji illustration'], ['none', 'None'], ['custom', 'My own style']])}
        ${cfg.imageType === 'custom' ? fText('imageStyle', 'Picture style instructions', { attrs: ' placeholder="e.g. anime-style watercolour scene"' }) : ''}
        ${fText('tags', 'Tag names (comma separated)', { attrs: ' placeholder="migaki"' })}
      </div>
      <datalist id="lang-list"><option value="English"><option value="Japanese"><option value="Chinese"><option value="Korean"><option value="Spanish"><option value="French"><option value="German"></datalist>
      <div class="section-title">Front & back layout</div>
      <p class="muted small">Tick what appears on the front (before "Show answer") and on the back (after "Show answer"). Reading on the back shows furigana on the word and sentence; on the front it shows the plain reading.</p>
      ${settingsToggleTable()}`;
  } else if (t === 'ai') {
    body = `
      <div class="section-title">Claude</div>
      <div class="grid3">
        ${fSelect('model', 'Model', [['claude-sonnet-5-5', 'Claude Sonnet 5.5 (most accurate furigana)'], ['claude-haiku-5-5', 'Claude Haiku 5.5 (faster, cheaper)'], ['custom', 'Custom model ID…']])}
        ${cfg.model === 'custom' ? fText('customModel', 'Custom model ID', { attrs: ' placeholder="claude-…"' }) : ''}
        ${fNum('temperature', 'Temperature', 0, 1, 0.05)}
        ${fNum('retries', 'Retry count on errors / bad cards', 0, 6)}
        ${fNum('batchLimit', 'Batch size limit', 1, 500)}
        <div class="field"><span>Estimate</span>${fCheck('showEstimate', 'Show cost & token estimate before big batches')}</div>
      </div>
      ${fArea('systemPrompt', 'System prompt', cfg.systemPrompt || DEFAULT_SYSTEM_PROMPT, 14, 'editable — placeholders like {level}, {meaningLanguage}, {maxSenses}, {sentenceCount}, {lengthHint}, {furiganaRule}, {pictureRule} are filled in automatically')}
      <div class="actions-inline"><button type="button" class="ghost" data-action="reset-prompt">Reset prompt to default</button></div>
      ${fArea('extraInstructions', 'Extra instructions', cfg.extraInstructions || '', 3, 'for example: use anime-style sentences, keep sentences about school life')}`;
  } else if (t === 'audio') {
    const audioOpts = [['anki', "Anki's built-in Japanese voice"], ['google', 'Google Cloud TTS audio file'], ['none', 'No audio']];
    body = `
      <div class="section-title">Audio</div>
      <div class="grid2">
        ${fSelect('audioWord', 'Word audio', audioOpts)}
        ${fSelect('audioSentence', 'Sentence audio', audioOpts)}
      </div>
      <p class="muted small">Anki's built-in voice uses <code>{{tts ja_JP:…}}</code> and needs a Japanese voice on the device. Google Cloud TTS saves real mp3 files into the note.</p>
      <div class="section-title">Google Cloud Text-to-Speech (only when Google is selected)</div>
      <div class="grid3">
        ${fText('googleKey', 'Google Cloud TTS key', { type: 'password', attrs: ' autocomplete="off"' })}
        ${fText('googleVoice', 'Voice', { attrs: ' list="voice-list" placeholder="ja-JP-Neural2-B"' })}
        ${fNum('googleSpeed', 'Speaking speed', 0.5, 2, 0.05)}
      </div>
      <datalist id="voice-list"><option value="ja-JP-Neural2-B"><option value="ja-JP-Neural2-C"><option value="ja-JP-Neural2-D"><option value="ja-JP-Wavenet-A"><option value="ja-JP-Standard-A"></datalist>`;
  } else if (t === 'behaviour') {
    body = `
      <div class="section-title">Behaviour</div>
      <div class="grid2">
        <div class="field"><span>Auto-clean</span>${fCheck('auto', 'Clean new cards automatically while Migaki is open')}</div>
        ${fNum('autoInterval', 'Auto-clean interval (seconds)', 5, 3600)}
        <div class="field"><span>Startup</span>${fCheck('runOnStartup', 'Launch Migaki when Windows starts (and check for new cards at startup)')}</div>
        <div class="field"><span>Window</span>${fCheck('minimizeToTray', 'Minimise to tray on Windows instead of closing')}</div>
        <div class="field"><span>Alerts</span>${fCheck('notifications', 'Show system notifications when a batch finishes')}</div>
      </div>
      <div class="section-title">Appearance</div>
      <div class="grid3">
        ${fSelect('theme', 'App theme', [['system', 'Follow system'], ['light', 'Light'], ['dark', 'Dark']])}
      </div>`;
  } else {
    const b = state.lastBatch;
    body = `
      <div class="section-title">Safety</div>
      <div class="grid2">
        <div class="field"><span>Review</span>${fCheck('reviewMode', 'Review before saving — edit AI cards, Approve / Regenerate / Skip')}</div>
        <div class="field"><span>Dry run</span>${fCheck('dryRun', 'Dry run — show what would happen without changing Anki')}</div>
      </div>
      <div class="section-title">Undo</div>
      <div class="start-box">
        <div><b>Last batch</b><span class="muted">${b ? `${b.createdNoteIds.length} created card(s), ${b.originals.length} original(s) at ${fmtDate(b.startedAt)}` : 'No batch to undo yet.'}</span></div>
        <button type="button" class="ghost" id="undo-batch-settings" data-action="undo-batch" ${!b || state.busy ? 'disabled' : ''}>Undo last batch</button>
      </div>
      <div class="section-title">Settings file</div>
      <p class="muted small">Import or export all settings as a JSON file. API keys are included, so keep the file private.</p>
      <div class="toolbar">
        <button type="button" class="ghost" data-action="import-settings">Import JSON…</button>
        <button type="button" class="ghost" data-action="export-settings">Export JSON</button>
      </div>`;
  }
  v.innerHTML = `
    <div class="page-head">
      <div><h2>Settings</h2><p class="muted">Changes are saved automatically on this device.</p></div>
      <div class="page-actions">
        <button type="button" class="ghost" data-action="import-settings">Import JSON</button>
        <button type="button" class="ghost" data-action="export-settings">Export JSON</button>
      </div>
    </div>
    <div class="tabs">${tabs.map(([k, l]) => `<button type="button" class="tab${t === k ? ' active' : ''}" data-action="settings-tab" data-tab="${k}">${l}</button>`).join('')}</div>
    <div class="panel settings-panel">${body}</div>
    <div class="panel danger-zone">
      <div><b>Restore defaults</b><span class="muted">Reset every setting on this device to the original values.</span></div>
      <button type="button" class="danger" data-action="restore-defaults">Restore defaults</button>
    </div>`;
}

// ---------------- settings input handling ----------------
const REFRESH_FIELDS = new Set(['ankiUrl', 'apiKey', 'apiBase', 'sourceType', 'cleanScope', 'scopeDays', 'scopeDeck', 'scopeTag', 'startedAt']);
const RERENDER_FIELDS = new Set(['cleanScope', 'levelMode', 'model', 'imageType', 'cardTheme', 'fontBody', 'fontWord']);

function readInput(el) {
  if (el.type === 'checkbox') return el.checked;
  if (el.type === 'number' || el.type === 'range') {
    const n = Number(el.value);
    return Number.isFinite(n) ? n : 0;
  }
  return el.value;
}
function onSettingChange(e) {
  const el = e.target;
  if (!el || !el.name || !(el.name in DEFAULTS)) return;
  cfg[el.name] = readInput(el);
  saveCfg();
  state.setupDone = false;
  if (el.name === 'theme') applyTheme();
  if (el.name === 'minimizeToTray' || el.name === 'runOnStartup') syncNative();
  schedulePreview();
  if (REFRESH_FIELDS.has(el.name)) scheduleRefresh();
  if (e.type === 'change' && RERENDER_FIELDS.has(el.name)) {
    if (state.view === 'settings') renderSettings($('view'));
    else if (state.view === 'style') renderStyle($('view'));
  }
  if (state.view === 'inbox' && (REFRESH_FIELDS.has(el.name) || el.name === 'showEstimate' || el.name === 'dryRun' || el.name === 'reviewMode')) scheduleRefresh();
}

function exportSettings() {
  const blob = new Blob([JSON.stringify(cfg, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'migaki-settings.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  toast('Settings exported as migaki-settings.json');
}
async function importSettingsFile(file) {
  try {
    const text = await file.text();
    const obj = JSON.parse(text);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('Not a settings JSON file');
    cfg = { ...DEFAULTS, ...obj };
    saveCfg();
    state.setupDone = false;
    applyTheme(); applyPaneWidths(); syncNative();
    toast('Settings imported.');
    addLog('info', 'Settings imported from file.');
    renderAll();
    await refresh();
  } catch (e) {
    toast(`Import failed: ${e.message || e}`, 'error');
  }
}
async function restoreDefaults() {
  const ok = await confirmDialog({
    title: 'Restore defaults?',
    bodyHtml: '<p>All settings on this device — including API keys, card style and behaviour options — will be reset to their default values.</p>',
    okLabel: 'Restore defaults', danger: true,
  });
  if (!ok) return;
  cfg = { ...DEFAULTS };
  saveCfg();
  state.setupDone = false;
  applyTheme(); applyPaneWidths(); syncNative();
  toast('Settings restored to defaults.');
  addLog('info', 'Settings restored to defaults.');
  renderAll();
  await refresh();
}
async function loadInstalledFonts() {
  try {
    if (!window.queryLocalFonts) { toast('Installed font listing is not available in this build. Type the font name manually.'); return; }
    const fonts = await window.queryLocalFonts();
    const names = [...new Set(fonts.map((f) => f.family))].sort();
    let dl = $('font-list');
    if (!dl) { dl = document.createElement('datalist'); dl.id = 'font-list'; document.body.appendChild(dl); }
    dl.innerHTML = names.map((n) => `<option value="${esc(n)}">`).join('');
    toast(`Loaded ${names.length} installed font families.`);
  } catch (e) {
    toast(`Could not load installed fonts: ${e.message || e}`, 'error');
  }
}

// ---------------- global events ----------------
document.addEventListener('click', async (e) => {
  const nav = e.target.closest('[data-view]');
  if (nav) { setView(nav.dataset.view); return; }
  const dataNav = e.target.closest('[data-nav]');
  if (dataNav) { setView(dataNav.dataset.nav); return; }
  const actionEl = e.target.closest('[data-action]');
  if (actionEl) {
    const action = actionEl.dataset.action;
    if (action === 'retry') retryConnect();
    else if (action === 'settings-tab') { state.settingsTab = actionEl.dataset.tab; renderSettings($('view')); }
    else if (action === 'reset-start') {
      cfg.startedAt = Date.now(); saveCfg(); state.setupDone = false;
      toast('Start point reset to now.'); addLog('info', 'Start point reset to now.');
      renderSettings($('view')); await refresh();
    } else if (action === 'reset-prompt') {
      cfg.systemPrompt = ''; saveCfg(); renderSettings($('view')); toast('System prompt reset to default.');
    } else if (action === 'export-settings') exportSettings();
    else if (action === 'import-settings') $('import-file').click();
    else if (action === 'restore-defaults') await restoreDefaults();
    else if (action === 'load-fonts') await loadInstalledFonts();
    else if (action === 'undo-batch') await undoLastBatch();
    else if (action === 'set-theme') {
      cfg.cardTheme = actionEl.dataset.theme; saveCfg(); state.setupDone = false;
      renderStyle($('view')); schedulePreview();
    }
    return;
  }
  const t = e.target.closest('button');
  if (t) {
    if (t.id === 'open-settings') { setView('settings'); return; }
    if (t.id === 'clean') { cleanScope(); return; }
    if (t.id === 'older-select-all') {
      const items = olderFilteredSorted();
      const ids = items.map((i) => i.id);
      const allSelected = ids.length > 0 && ids.every((id) => state.olderSelected.has(id));
      if (allSelected) ids.forEach((id) => state.olderSelected.delete(id));
      else ids.forEach((id) => state.olderSelected.add(id));
      renderOlderRows();
      return;
    }
    if (t.id === 'clean-selected') { cleanSelected(); return; }
    if (t.id === 'undo-batch') { undoLastBatch(); return; }
    if (t.id === 'theme-toggle') {
      const order = ['light', 'dark', 'system'];
      cfg.theme = order[(order.indexOf(cfg.theme) + 1) % order.length];
      saveCfg(); applyTheme(); schedulePreview();
      toast(`App theme: ${cfg.theme}`);
      if (state.view === 'settings' || state.view === 'style') renderView();
      return;
    }
    if (t.id === 'clear-log') { state.log = []; renderLog(); return; }
    if (t.id === 'toggle-log') {
      state.logOpen = !state.logOpen;
      $('logpanel').classList.toggle('collapsed', !state.logOpen);
      t.textContent = state.logOpen ? 'Hide' : 'Show';
      return;
    }
    if (t.dataset.side) {
      state.previewSide = t.dataset.side;
      document.querySelectorAll('#preview-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.side === state.previewSide));
      updatePreview();
      return;
    }
    if (t.id === 'preview-night') {
      const curNight = state.previewNight === null ? resolvedTheme() === 'dark' : state.previewNight;
      state.previewNight = !curNight;
      updatePreview();
      return;
    }
    return;
  }
  if (e.target.closest('#preview-tabs')) return;

  const sortTh = e.target.closest('th[data-sort-key]');
  if (sortTh) { toggleOlderSort(sortTh.dataset.sortKey); return; }
  const cleanedTh = e.target.closest('th[data-cleaned-sort]');
  if (cleanedTh) {
    const k = cleanedTh.dataset.cleanedSort;
    if (state.cleanedSort.key === k) state.cleanedSort.dir *= -1;
    else state.cleanedSort = { key: k, dir: k === 'time' || k === 'ms' ? -1 : 1 };
    renderCleaned($('view'));
    return;
  }
  const row = e.target.closest('tr[data-kbd-id]');
  if (row && !e.target.closest('input,button,a,label')) {
    state.kbdId = row.dataset.kbdId;
    document.querySelectorAll('tr.kbd-focus').forEach((r) => r.classList.remove('kbd-focus'));
    row.classList.add('kbd-focus');
    if (row.dataset.pendingId) {
      const id = Number(row.dataset.pendingId);
      const item = state.pendingItems.find((i) => i.id === id);
      if (item) setPreview(previewDraft(item), null, `Pending · ${item.word}`);
    } else if (row.dataset.rowKey) {
      const r = state.rows.find((x) => x.key === row.dataset.rowKey);
      if (r?.card) setPreview(r.card, cfg.imageType !== 'none' ? getImage(r.card.emoji, r.card.word) : null, `${r.word} · ${statusLabel(r.status)}`);
    }
  }
});

document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'import-file') {
    const file = t.files?.[0];
    if (file) importSettingsFile(file).finally(() => { t.value = ''; });
    return;
  }
  if (t.id === 'older-check-all') {
    const items = olderFilteredSorted();
    items.forEach((it) => { if (t.checked) state.olderSelected.add(it.id); else state.olderSelected.delete(it.id); });
    renderOlderRows();
    return;
  }
  if (t.classList?.contains('older-check')) {
    const id = Number(t.dataset.id);
    if (t.checked) state.olderSelected.add(id); else state.olderSelected.delete(id);
    renderOlderRows();
    return;
  }
  if (t.name && t.name in DEFAULTS) onSettingChange(e);
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'older-search') {
    state.olderSearch = t.value;
    renderOlderRows();
    return;
  }
  if (t.name && t.name in DEFAULTS) onSettingChange(e);
});

// drag resizers
let dragResize = null;
document.addEventListener('pointerdown', (e) => {
  const r = e.target.closest('.resizer');
  if (!r) return;
  dragResize = r.dataset.resize;
  document.body.classList.add('resizing');
  r.setPointerCapture?.(e.pointerId);
});
document.addEventListener('pointermove', (e) => {
  if (!dragResize) return;
  const w = window.innerWidth;
  if (dragResize === 'sidebar') {
    cfg.sidebarWidth = Math.max(160, Math.min(360, e.clientX));
  } else {
    cfg.previewWidth = Math.max(260, Math.min(Math.min(640, w - 500), w - e.clientX));
  }
  applyPaneWidths();
});
document.addEventListener('pointerup', () => {
  if (!dragResize) return;
  dragResize = null;
  document.body.classList.remove('resizing');
  saveCfg();
});

// keyboard shortcuts
function anyDialogOpen() {
  return ['review-dialog', 'confirm-dialog'].some((id) => $(id)?.open);
}
function handleArrow(delta) {
  const rows = [...document.querySelectorAll('#view tr[data-kbd-id]')];
  if (!rows.length) return;
  let idx = rows.findIndex((r) => r.dataset.kbdId === state.kbdId);
  if (idx === -1) idx = delta > 0 ? -1 : 0;
  idx = Math.max(0, Math.min(rows.length - 1, idx + delta));
  const row = rows[idx];
  state.kbdId = row.dataset.kbdId;
  document.querySelectorAll('tr.kbd-focus').forEach((r) => r.classList.remove('kbd-focus'));
  row.classList.add('kbd-focus');
  row.scrollIntoView({ block: 'nearest' });
  if (row.dataset.pendingId) {
    const item = state.pendingItems.find((i) => i.id === Number(row.dataset.pendingId));
    if (item) setPreview(previewDraft(item), null, `Pending · ${item.word}`);
  } else if (row.dataset.rowKey) {
    const r = state.rows.find((x) => x.key === row.dataset.rowKey);
    if (r?.card) setPreview(r.card, cfg.imageType !== 'none' ? getImage(r.card.emoji, r.card.word) : null, `${r.word} · ${statusLabel(r.status)}`);
  }
}
document.addEventListener('keydown', (e) => {
  const el = e.target;
  const typing = el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable);
  if (e.key === ',' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    if (!anyDialogOpen()) setView('settings');
    return;
  }
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    if (anyDialogOpen()) return;
    e.preventDefault();
    if (state.busy) return;
    if (state.view === 'older' && state.olderSelected.size) cleanSelected();
    else if (state.view === 'inbox' || state.view === 'older' || state.view === 'cleaned') cleanScope();
    return;
  }
  if (typing || anyDialogOpen()) return;
  if (e.key === 'ArrowDown') { e.preventDefault(); handleArrow(1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); handleArrow(-1); }
});

// ---------------- start ----------------
$('version').textContent = '0.2.0';
$('pos-list').innerHTML = POS_LIST.map((p) => `<option value="${esc(p)}">`).join('');
applyTheme();
applyPaneWidths();
syncNative();
renderAll();
refresh().then(() => {
  if (cfg.auto && cfg.apiKey && state.connected && !state.busy && state.scopeIds.length) cleanScope();
});
setInterval(async () => {
  if (state.busy) return;
  state.autoTick = (state.autoTick || 0) + 1;
  const every = Math.max(5, Number(cfg.autoInterval) || 20);
  if (state.autoTick < every) return;
  state.autoTick = 0;
  await refresh();
  if (cfg.auto && cfg.apiKey && state.connected && !state.busy && state.scopeIds.length) cleanScope();
}, 1000);
