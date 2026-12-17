// Fake AnkiConnect (8765), fake Claude API (8766) and a static server for www (8000) for testing without Anki.
const http = require('http'), fs = require('fs'), path = require('path');
const seed = JSON.parse(fs.readFileSync(path.join(__dirname, 'seed.json'), 'utf8'));
const aiMap = JSON.parse(fs.readFileSync(path.join(__dirname, 'mock_ai.json'), 'utf8'));
const out = path.join(__dirname, 'out'); fs.mkdirSync(path.join(out, 'media'), { recursive: true });

const notes = seed.map((s) => ({ ...s, suspended: false }));
let models = {}, decks = new Set(['Default', 'LN']), nextId = 5000, calls = [];
const save = () => fs.writeFileSync(path.join(out, 'state.json'), JSON.stringify({ models, decks: [...decks], notes, calls }, null, 1));

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', 'Access-Control-Allow-Private-Network': 'true' };
const readBody = (req) => new Promise((r) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => r(b)); });

function anki(action, p) {
  calls.push(action);
  switch (action) {
    case 'version': return 6;
    case 'findNotes': {
      const m = /note:([^"]+)"/.exec(p.query);
      return notes.filter((n) => (!m || n.modelName === m[1]) && !(p.query.includes('-tag:migaki') && n.tags.includes('migaki'))).map((n) => n.noteId);
    }
    case 'notesInfo': return p.notes.map((id) => notes.find((n) => n.noteId === id)).filter(Boolean).map((n) => ({ noteId: n.noteId, cards: n.cards, modelName: n.modelName, tags: n.tags, fields: n.fields }));
    case 'modelNames': return Object.keys(models);
    case 'createModel': models[p.modelName] = p; return {};
    case 'updateModelTemplates': case 'updateModelStyling': return null;
    case 'createDeck': decks.add(p.deck); return 1;
    case 'storeMediaFile': fs.writeFileSync(path.join(out, 'media', p.filename), Buffer.from(p.data, 'base64')); return p.filename;
    case 'addNote': {
      const n = p.note, first = Object.values(n.fields)[0];
      if (notes.some((x) => x.deck === n.deckName && x.modelName === n.modelName && Object.values(x.fields)[0].value === first)) throw new Error('cannot create note because it is a duplicate');
      const id = nextId++;
      notes.push({ noteId: id, cards: [id + 9000], modelName: n.modelName, deck: n.deckName, tags: n.tags || [], fields: Object.fromEntries(Object.entries(n.fields).map(([k, v], i) => [k, { value: v, order: i }])) });
      return id;
    }
    case 'addTags': p.notes.forEach((id) => { const n = notes.find((x) => x.noteId === id); if (n && !n.tags.includes(p.tags)) n.tags.push(p.tags); }); return null;
    case 'changeDeck': notes.forEach((n) => { if (n.cards.some((c) => p.cards.includes(c))) n.deck = p.deck; }); return null;
    case 'suspend': notes.forEach((n) => { if (n.cards.some((c) => p.cards.includes(c))) n.suspended = true; }); return true;
    case 'deleteNotes': p.notes.forEach((id) => notes.splice(notes.findIndex((n) => n.noteId === id), 1)); return null;
    default: throw new Error('unsupported action ' + action);
  }
}

http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const body = JSON.parse((await readBody(req)) || '{}');
  let reply;
  try { reply = { result: anki(body.action, body.params || {}), error: null }; } catch (e) { reply = { result: null, error: e.message }; }
  save(); res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify(reply));
}).listen(8765, '127.0.0.1');

http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const body = JSON.parse((await readBody(req)) || '{}');
  const send = (code, obj) => { res.writeHead(code, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
  if (req.headers['x-api-key'] !== 'test') return send(401, { error: { message: 'invalid x-api-key' } });
  const ev = JSON.parse(body.messages[0].content.split('\n\nYour previous')[0]);
  const card = aiMap[ev.reading];
  if (!card) return send(200, { content: [{ type: 'text', text: 'no mock' }] });
  send(200, { content: [{ type: 'tool_use', id: 't1', name: 'make_card', input: card }] });
}).listen(8766, '127.0.0.1');

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
http.createServer((req, res) => {
  const f = path.join(__dirname, '..', 'www', req.url === '/' ? 'index.html' : req.url.split('?')[0]);
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'text/plain; charset=utf-8' }); res.end(d); });
}).listen(8000, '127.0.0.1');
console.log('mock up');
