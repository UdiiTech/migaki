// Fake AnkiConnect (8765), fake Claude API (8766) and a static server for www (8000) for testing without Anki.
const http = require('http'), fs = require('fs'), path = require('path');
const seed = JSON.parse(fs.readFileSync(path.join(__dirname, 'seed.json'), 'utf8'));
const aiMap = JSON.parse(fs.readFileSync(path.join(__dirname, 'mock_ai.json'), 'utf8'));
const out = path.join(__dirname, 'out'); fs.mkdirSync(path.join(out, 'media'), { recursive: true });
const ANKI_PORT = Number(process.env.MOCK_ANKI_PORT || 8765);
const AI_PORT = Number(process.env.MOCK_AI_PORT || 8766);
const WEB_PORT = Number(process.env.MOCK_WEB_PORT || 8000);

const NEW_KEYS = new Set(['たいいく', 'しょうがくせい', 'きちんと']);
const now = Date.now();
const notes = seed.map((s) => ({ ...s, suspended: false, added: NEW_KEYS.has(s.k) ? now - 3600 * 1000 : now - 30 * 86400 * 1000 }));
let models = {}, decks = new Set(['Default', 'LN']), nextId = 5000, calls = [];
const save = () => fs.writeFileSync(path.join(out, 'state.json'), JSON.stringify({ models, decks: [...decks], notes, calls }, null, 1));

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', 'Access-Control-Allow-Private-Network': 'true' };
const readBody = (req) => new Promise((r) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => r(b)); });
const tagsOf = (v) => (Array.isArray(v) ? v : String(v || '').split(/\s+/)).map((s) => String(s).trim()).filter(Boolean);

function matchQuery(query) {
  const noteM = /"note:([^"]+)"/.exec(query) || /note:"([^"]+)"/.exec(query) || /note:(\S+)/.exec(query);
  const wantedModel = noteM ? noteM[1] : null;
  const tokens = query.match(/-?(?:tag|deck):(?:"[^"]*"|\S+)|added:\d+/g) || [];
  let maxAgeMs = null;
  let list = notes.filter((n) => !wantedModel || n.modelName === wantedModel);
  for (const raw of tokens) {
    if (raw.startsWith('added:')) { maxAgeMs = Number(raw.slice(6)) * 86400 * 1000; continue; }
    const neg = raw.startsWith('-');
    const body = neg ? raw.slice(1) : raw;
    const m = /^(tag|deck):(?:"([^"]*)"|(\S+))$/.exec(body);
    if (!m) continue;
    const kind = m[1], val = m[2] != null ? m[2] : m[3];
    list = list.filter((n) => {
      const hit = kind === 'tag' ? (n.tags || []).includes(val) : n.deck === val;
      return neg ? !hit : hit;
    });
  }
  if (maxAgeMs != null) list = list.filter((n) => (n.added || 0) >= Date.now() - maxAgeMs);
  return list;
}

function anki(action, p) {
  calls.push(action);
  switch (action) {
    case 'version': return 6;
    case 'findNotes': return matchQuery(p.query).map((n) => n.noteId);
    case 'notesInfo': return p.notes.map((id) => notes.find((n) => n.noteId === id)).filter(Boolean).map((n) => ({ noteId: n.noteId, cards: n.cards, modelName: n.modelName, tags: n.tags, added: n.added, fields: n.fields }));
    case 'cardsInfo': return (p.cards || []).map((cardId) => {
      const n = notes.find((x) => (x.cards || []).includes(cardId));
      return n ? { cardId, note: n.noteId, deck: n.deck, queue: n.suspended ? -1 : 0 } : null;
    }).filter(Boolean);
    case 'modelNames': return Object.keys(models);
    case 'createModel': models[p.modelName] = JSON.parse(JSON.stringify(p)); return {};
    case 'updateModelTemplates': {
      const m = models[p.model.name];
      if (m) {
        const templates = p.model.templates || {};
        for (const [name, tpl] of Object.entries(templates)) {
          const existing = (m.cardTemplates || []).find((x) => x.Name === name);
          if (existing) Object.assign(existing, tpl);
          else (m.cardTemplates = m.cardTemplates || []).push({ Name: name, ...tpl });
        }
      }
      return null;
    }
    case 'updateModelStyling': if (models[p.model.name]) models[p.model.name].css = p.model.css; return null;
    case 'createDeck': decks.add(p.deck); return 1;
    case 'storeMediaFile': fs.writeFileSync(path.join(out, 'media', p.filename), Buffer.from(p.data, 'base64')); return p.filename;
    case 'addNote': {
      const n = p.note, first = Object.values(n.fields)[0];
      if (notes.some((x) => x.deck === n.deckName && x.modelName === n.modelName && Object.values(x.fields)[0].value === first)) throw new Error('cannot create note because it is a duplicate');
      const id = nextId++;
      notes.push({ noteId: id, cards: [id + 9000], modelName: n.modelName, deck: n.deckName, tags: tagsOf(n.tags), added: Date.now(), suspended: false, fields: Object.fromEntries(Object.entries(n.fields).map(([k, v], i) => [k, { value: v, order: i }])) });
      return id;
    }
    case 'addTags': {
      const tags = tagsOf(p.tags);
      p.notes.forEach((id) => { const n = notes.find((x) => x.noteId === id); if (n) tags.forEach((t) => { if (!n.tags.includes(t)) n.tags.push(t); }); });
      return null;
    }
    case 'removeTags': {
      const tags = tagsOf(p.tags);
      p.notes.forEach((id) => { const n = notes.find((x) => x.noteId === id); if (n) n.tags = n.tags.filter((t) => !tags.includes(t)); });
      return null;
    }
    case 'changeDeck': notes.forEach((n) => { if ((n.cards || []).some((c) => p.cards.includes(c))) n.deck = p.deck; }); return null;
    case 'suspend': notes.forEach((n) => { if ((n.cards || []).some((c) => p.cards.includes(c))) n.suspended = true; }); return true;
    case 'unsuspend': notes.forEach((n) => { if ((n.cards || []).some((c) => p.cards.includes(c))) n.suspended = false; }); return true;
    case 'deleteNotes': p.notes.forEach((id) => { const i = notes.findIndex((n) => n.noteId === id); if (i >= 0) notes.splice(i, 1); }); return null;
    default: throw new Error('unsupported action ' + action);
  }
}

http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const body = JSON.parse((await readBody(req)) || '{}');
  let reply;
  try { reply = { result: anki(body.action, body.params || {}), error: null }; } catch (e) { reply = { result: null, error: e.message }; }
  save(); res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify(reply));
}).listen(ANKI_PORT, '127.0.0.1');

http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const body = JSON.parse((await readBody(req)) || '{}');
  const send = (code, obj) => { res.writeHead(code, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
  if (req.headers['x-api-key'] !== 'test') return send(401, { error: { message: 'invalid x-api-key' } });
  let ev;
  try { ev = JSON.parse(body.messages[0].content.split('\n\n')[0]); } catch { return send(400, { error: { message: 'bad mock request' } }); }
  const card = aiMap[ev.reading];
  if (!card) return send(200, { content: [{ type: 'text', text: 'no mock' }] });
  send(200, { content: [{ type: 'tool_use', id: 't1', name: 'make_card', input: card }] });
}).listen(AI_PORT, '127.0.0.1');

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
http.createServer((req, res) => {
  const f = path.join(__dirname, '..', 'www', req.url === '/' ? 'index.html' : req.url.split('?')[0]);
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'text/plain; charset=utf-8' }); res.end(d); });
}).listen(WEB_PORT, '127.0.0.1');
console.log('mock up');

