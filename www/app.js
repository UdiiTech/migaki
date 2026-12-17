(() => {
  // src/http.js
  var parse = (t) => {
    try {
      return JSON.parse(t);
    } catch {
      return null;
    }
  };
  async function post(url, body, headers = {}) {
    const h = { "Content-Type": "application/json", ...headers };
    const cap = window.Capacitor;
    if (cap?.isNativePlatform?.() && cap.Plugins?.CapacitorHttp) {
      const r2 = await cap.Plugins.CapacitorHttp.post({ url, headers: h, data: body });
      return { status: r2.status, json: typeof r2.data === "string" ? parse(r2.data) : r2.data };
    }
    if (window.native?.post) return window.native.post(url, h, body);
    const r = await fetch(url, { method: "POST", headers: h, body: JSON.stringify(body) });
    return { status: r.status, json: parse(await r.text()) };
  }

  // src/anki.js
  var Anki = class {
    constructor(url) {
      this.url = url;
    }
    async call(action, params = {}) {
      const { json } = await post(this.url, { action, version: 6, params });
      if (!json) throw new Error("No answer from AnkiConnect");
      if (json.error) throw new Error(json.error);
      return json.result;
    }
    version() {
      return this.call("version");
    }
    find(query) {
      return this.call("findNotes", { query });
    }
    async info(ids) {
      return this.call("notesInfo", { notes: ids });
    }
    modelNames() {
      return this.call("modelNames");
    }
    createDeck(deck) {
      return this.call("createDeck", { deck });
    }
    addNote(note) {
      return this.call("addNote", { note });
    }
    addTags(ids, tags) {
      return this.call("addTags", { notes: ids, tags });
    }
    changeDeck(cards, deck) {
      return this.call("changeDeck", { cards, deck });
    }
    suspend(cards) {
      return this.call("suspend", { cards });
    }
    deleteNotes(ids) {
      return this.call("deleteNotes", { notes: ids });
    }
    storeMedia(filename, base64) {
      return this.call("storeMediaFile", { filename, data: base64 });
    }
    /** Create the card type if missing; otherwise refresh its look so updates reach old cards too. */
    async ensureModel({ name, fields, css, templateName, front, back }) {
      const names = await this.modelNames();
      if (!names.includes(name)) {
        await this.call("createModel", {
          modelName: name,
          inOrderFields: fields,
          css,
          isCloze: false,
          cardTemplates: [{ Name: templateName, Front: front, Back: back }]
        });
      } else {
        await this.call("updateModelTemplates", { model: { name, templates: { [templateName]: { Front: front, Back: back } } } });
        await this.call("updateModelStyling", { model: { name, css } });
      }
    }
  };

  // src/yomitan.js
  var textOf = (html) => new DOMParser().parseFromString(html, "text/html").body.textContent.replace(/\s+/g, " ").trim();
  var KANA_ONLY = /^[\u3040-\u30ffー・\s]+$/;
  function parseGlossary(html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    let headword = "";
    const hr = doc.querySelector('tr[data-sc-content="forms-header-row"]');
    if (hr) {
      const th = hr.querySelectorAll("th")[1];
      if (th) headword = th.textContent.trim();
    }
    const dictionaries = [];
    doc.querySelectorAll("li[data-dictionary]").forEach((li) => {
      const lines = [];
      li.querySelectorAll('[data-sc-content="sense-group"]').forEach((g) => {
        const pos = [...g.querySelectorAll('[data-sc-content="part-of-speech-info"]')].map((x) => x.textContent.trim()).join(", ");
        g.querySelectorAll('ul[data-sc-content="glossary"]').forEach((ul) => {
          const gl = [...ul.children].map((x) => x.textContent.trim()).filter(Boolean).join("; ");
          if (gl) lines.push((pos ? `[${pos}] ` : "") + gl);
        });
      });
      if (!lines.length) {
        const c = li.cloneNode(true);
        c.querySelectorAll('[data-sc-content="example-sentence"],[data-sc-content="attribution"],[data-sc-content="forms"]').forEach((x) => x.remove());
        const t = c.textContent.replace(/\s+/g, " ").trim();
        if (t) lines.push(t.slice(0, 300));
      }
      if (lines.length) dictionaries.push({ name: (li.getAttribute("data-dictionary") || "").replace(/\s*\[.*\]$/, ""), senses: lines.slice(0, 6) });
    });
    return { headword, dictionaries: dictionaries.slice(0, 3) };
  }
  function readYomitanNote(info) {
    const fields = Object.entries(info.fields).map(([name, f]) => ({ name, html: f.value || "", order: f.order })).sort((a, b) => a.order - b.order);
    const rawSize = fields.reduce((n, f) => n + f.html.length, 0);
    const glossaryField = fields.find((f) => /yomitan-glossary|data-sc-content|data-dictionary/.test(f.html));
    const rest = fields.filter((f) => f !== glossaryField && f.html.trim());
    const reading = rest.find((f) => {
      const t = textOf(f.html);
      return KANA_ONLY.test(t) && t.length <= 30;
    });
    const others = rest.filter((f) => f !== reading);
    let sentence = "", bold = "", expression = "";
    for (const f of others) {
      const t = textOf(f.html);
      const looksLikeSentence = t.length > 12 || /[。！？、]/.test(t);
      if (looksLikeSentence && t.length > sentence.length) {
        sentence = t;
        const m = f.html.match(/<b>(.*?)<\/b>/);
        bold = m ? textOf(m[1]) : "";
      } else if (!looksLikeSentence && !expression) expression = t;
    }
    const g = glossaryField ? parseGlossary(glossaryField.html) : { headword: "", dictionaries: [] };
    return {
      noteId: info.noteId,
      cards: info.cards,
      rawSize,
      evidence: {
        expression: expression || bold || "",
        dictionaryHeadword: g.headword,
        reading: reading ? textOf(reading.html) : "",
        sourceSentence: sentence,
        wordInSentence: bold,
        dictionaries: g.dictionaries
      }
    };
  }

  // src/util.js
  var KANJI = /[\u4e00-\u9fff々〆]/;
  var KANJI_RUN = "[\\u4e00-\\u9fff\u3005\u3006]+";
  var k2h = (s) => s.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));
  var esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  function alignRuby(surface, reading) {
    if (!KANJI.test(surface)) return esc(surface);
    const runs = surface.match(/[\u4e00-\u9fff々〆]+|[^\u4e00-\u9fff々〆]+/g) || [];
    const pat = runs.map((r) => KANJI.test(r[0]) ? "(.+?)" : k2h(r).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("");
    const m = new RegExp("^" + pat + "$").exec(k2h(reading));
    if (!m) return `<ruby>${esc(surface)}<rt>${esc(k2h(reading))}</rt></ruby>`;
    let i = 1;
    return runs.map((r) => KANJI.test(r[0]) ? `<ruby>${esc(r)}<rt>${esc(m[i++])}</rt></ruby>` : esc(r)).join("");
  }
  function bracketToRuby(text) {
    const html = esc(text).replace(new RegExp(" ?(" + KANJI_RUN + ")\\[([^\\]]+)\\]", "g"), "<ruby>$1<rt>$2</rt></ruby>");
    return toggleBold(html);
  }
  function bracketToPlainHtml(text) {
    return toggleBold(esc(text.replace(new RegExp(" ?(" + KANJI_RUN + ")\\[[^\\]]+\\]", "g"), "$1")));
  }
  function bracketToText(text) {
    return text.replace(/\*\*/g, "").replace(new RegExp(" ?(" + KANJI_RUN + ")\\[[^\\]]+\\]", "g"), "$1");
  }
  function toggleBold(html) {
    let open = false;
    return html.replace(/\*\*/g, () => (open = !open) ? '<b class="hl">' : "</b>");
  }
  function missingFurigana(text) {
    const rest = text.replace(new RegExp(KANJI_RUN + "\\[[^\\]]+\\]", "g"), "");
    return [...new Set(rest.match(new RegExp(KANJI_RUN, "g")) || [])];
  }

  // src/ai.js
  var POS_LIST = [
    "Noun",
    "Verb \xB7 Godan",
    "Verb \xB7 Ichidan",
    "Verb \xB7 Irregular",
    "i-Adjective",
    "na-Adjective",
    "no-Adjective",
    "Adverb",
    "Expression",
    "Grammar",
    "Particle",
    "Conjunction",
    "Interjection",
    "Suffix",
    "Prefix",
    "Counter"
  ];
  var SYSTEM = `You turn a raw Yomitan Anki card into one clean vocabulary card for a Japanese learner at about JLPT N4-N3.
You receive what Yomitan captured: the sentence from a novel, the word, and dictionary entries. Keep only the main word and its meaning, and write ONE new example sentence yourself.

Rules:
- word: dictionary form of the main word. Use kanji when the word is normally written with kanji, otherwise kana. Remove brackets such as \u3008\u3009 and never use rare or obsolete kanji (write \u9CF4\u304F, not \u557C\u304F). If the captured word is a fragment or grammar pattern, keep it as a pattern (for example \u304F\u305B\u306B).
- reading: the whole word in hiragana.
- pos: choose from the allowed values.
- meaning: the sense that fits how the word is used in the source sentence, as short plain English. At most three senses separated by "; ", under 60 characters. No dictionary jargon.
- sentence: one natural sentence at JLPT N3 level (vocabulary and grammar no harder than N3, 15-35 characters) that uses the word, inflected if natural. Do not copy the source sentence or any dictionary example. Write furigana as [reading] directly after every run of kanji, keeping okurigana outside, like \u4ECA\u65E5[\u304D\u3087\u3046]\u306F\u4F53\u80B2[\u305F\u3044\u3044\u304F]\u3092\u4F11[\u3084\u3059]\u307F\u307E\u3059\u3002 Wrap the target word, with its furigana, in ** **, like **\u4F53\u80B2[\u305F\u3044\u3044\u304F]**.
- translation: natural English translation of your sentence.
- emoji: exactly one emoji that illustrates the word or sentence.
Answer only by calling make_card.`;
  var TOOL = {
    name: "make_card",
    description: "Return the cleaned vocabulary card.",
    input_schema: {
      type: "object",
      properties: {
        word: { type: "string" },
        reading: { type: "string" },
        pos: { type: "string", enum: POS_LIST },
        meaning: { type: "string" },
        sentence: { type: "string" },
        translation: { type: "string" },
        emoji: { type: "string" }
      },
      required: ["word", "reading", "pos", "meaning", "sentence", "translation", "emoji"]
    }
  };
  async function ask(cfg2, content) {
    const { status, json } = await post(
      cfg2.apiBase.replace(/\/$/, "") + "/v1/messages",
      { model: cfg2.model, max_tokens: 800, system: SYSTEM, tools: [TOOL], tool_choice: { type: "tool", name: "make_card" }, messages: [{ role: "user", content }] },
      { "x-api-key": cfg2.apiKey, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" }
    );
    if (status >= 400 || !json) throw new Error(json?.error?.message || `Claude API error (${status})`);
    const block = (json.content || []).find((b) => b.type === "tool_use");
    if (!block) throw new Error("Claude did not return a card");
    return block.input;
  }
  function check(card) {
    const problems = [];
    for (const k of ["word", "reading", "meaning", "sentence", "translation"]) if (!String(card[k] || "").trim()) problems.push(`${k} is empty`);
    if (card.sentence && !card.sentence.includes("**")) problems.push("the target word is not wrapped in ** **");
    const miss = card.sentence ? missingFurigana(card.sentence) : [];
    if (miss.length) problems.push(`these kanji have no [reading]: ${miss.join(", ")}`);
    if (card.reading && KANJI.test(card.reading)) problems.push("reading must be hiragana only");
    return problems;
  }
  async function makeCard(evidence, cfg2) {
    const base = JSON.stringify(evidence);
    let card = await ask(cfg2, base);
    let problems = check(card);
    if (problems.length) {
      card = await ask(cfg2, `${base}

Your previous answer had problems: ${problems.join("; ")}. Fix them.`);
      problems = check(card);
    }
    if (problems.length) throw new Error("Card needs a look: " + problems.join("; "));
    card.emoji = [...card.emoji.replace(/\s/g, "")][0] === void 0 ? "\u{1F4D8}" : card.emoji.trim();
    return card;
  }

  // src/card.js
  var MODEL = {
    name: "Migaki N3 Vocab",
    templateName: "Word \u2192 Meaning",
    fields: ["Word", "Reading", "WordRuby", "POS", "Meaning", "Sentence", "SentenceRuby", "Translation", "Image", "WordAudio", "SentenceAudio"]
  };
  var FRONT = `<div class="wrap">
  <div class="chip">N3 \xB7 VOCAB</div>
  <div class="word">{{Word}}</div>
  {{#POS}}<div class="pos">{{POS}}</div>{{/POS}}
  <div class="rule"></div>
  <div class="sentence">{{Sentence}}</div>
</div>`;
  var BACK = `<div class="wrap">
  <div class="chip">N3 \xB7 VOCAB</div>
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
  var CSS = `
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
  function buildFields(card, imageName) {
    return {
      Word: card.word,
      Reading: card.reading,
      WordRuby: alignRuby(card.word.replace(/^〜/, ""), card.reading).replace(/^/, card.word.startsWith("\u301C") ? "\u301C" : ""),
      POS: card.pos,
      Meaning: esc(card.meaning),
      Sentence: bracketToPlainHtml(card.sentence),
      SentenceRuby: bracketToRuby(card.sentence),
      Translation: esc(card.translation),
      Image: imageName ? `<img src="${imageName}">` : "",
      WordAudio: "",
      SentenceAudio: ""
    };
  }
  function previewHtml(fields, imageDataUrl) {
    const f = fields;
    return `<div class="card nightMode"><div class="wrap">
    <div class="chip">N3 \xB7 VOCAB</div><div class="word">${f.WordRuby}</div>
    <div class="pos">${esc(f.POS)}</div><div class="meaning">${f.Meaning}</div><div class="rule"></div>
    <div class="label">EXAMPLE</div><div class="sentence">${f.SentenceRuby}</div><div class="trans">${f.Translation}</div>
    ${imageDataUrl ? `<div class="img"><img src="${imageDataUrl}"></div>` : ""}</div></div>`;
  }
  var PALETTES = [
    ["#ffecd2", "#fcb69f"],
    ["#e0eafc", "#cfdef3"],
    ["#d4fce5", "#a7f3d0"],
    ["#ffdfeb", "#fab0ce"],
    ["#e9e1ff", "#c4b5fd"],
    ["#fef9c3", "#fde047"],
    ["#cffafe", "#7dd3fc"],
    ["#ffe4e6", "#fda4af"]
  ];
  function makeImage(emoji, seedText) {
    let h = 0;
    for (const c of seedText) h = h * 31 + c.codePointAt(0) >>> 0;
    const [c1, c2] = PALETTES[h % PALETTES.length];
    const W = 560, H = 340, cv = document.createElement("canvas");
    cv.width = W;
    cv.height = H;
    const g = cv.getContext("2d");
    const grad = g.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, c1);
    grad.addColorStop(1, c2);
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    let s = h || 1;
    const rnd = () => (s = s * 1664525 + 1013904223 >>> 0) / 4294967296;
    for (let i = 0; i < 9; i++) {
      g.fillStyle = `rgba(255,255,255,${0.15 + rnd() * 0.2})`;
      g.beginPath();
      g.arc(rnd() * W, rnd() * H, 14 + rnd() * 46, 0, 7);
      g.fill();
    }
    g.fillStyle = "rgba(255,255,255,.62)";
    g.beginPath();
    g.arc(W / 2, H / 2, 135, 0, 7);
    g.fill();
    g.fillStyle = "rgba(255,255,255,.45)";
    g.beginPath();
    g.arc(W / 2, H / 2, 112, 0, 7);
    g.fill();
    g.font = '150px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.shadowColor = "rgba(0,0,0,.25)";
    g.shadowBlur = 14;
    g.shadowOffsetY = 6;
    g.fillText(emoji, W / 2, H / 2 + 8);
    const url = cv.toDataURL("image/jpeg", 0.86);
    return { url, base64: url.split(",")[1] };
  }
  async function googleTts(text, key, post2) {
    const { status, json } = await post2(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(key)}`, {
      input: { text },
      voice: { languageCode: "ja-JP", name: "ja-JP-Neural2-B" },
      audioConfig: { audioEncoding: "MP3" }
    });
    if (status >= 400 || !json?.audioContent) throw new Error(json?.error?.message || "Google TTS failed");
    return json.audioContent;
  }

  // src/main.js
  var cardStyle = document.createElement("style");
  cardStyle.textContent = CSS;
  document.head.append(cardStyle);
  var DEFAULTS = {
    ankiUrl: "http://127.0.0.1:8765",
    apiKey: "",
    apiBase: "https://api.anthropic.com",
    model: "claude-sonnet-5-5",
    sourceType: "yomitan sentence minned cards",
    deck: "LN N3 Vocab",
    afterClean: "archive",
    archiveDeck: "LN Raw",
    audio: "anki",
    googleKey: "",
    auto: false
  };
  var load = () => {
    try {
      return { ...DEFAULTS, ...JSON.parse(localStorage.getItem("migaki.settings") || "{}") };
    } catch {
      return { ...DEFAULTS };
    }
  };
  var cfg = load();
  var state = { connected: null, error: "", pending: [], rows: [], busy: false, done: 0, total: 0, setupDone: false };
  var $ = (id) => document.getElementById(id);
  var anki = () => new Anki(cfg.ankiUrl);
  var kb = (n) => n >= 1e3 ? (n / 1e3).toFixed(1) + "k" : String(n);
  async function refresh() {
    if (state.busy) return;
    try {
      await anki().version();
      state.connected = true;
      state.error = "";
      state.pending = await anki().find(`"note:${cfg.sourceType}" -tag:migaki`);
    } catch (e) {
      state.connected = false;
      state.error = String(e.message || e);
      state.pending = [];
    }
    render();
  }
  async function setup(a) {
    if (state.setupDone) return;
    await a.ensureModel({ name: MODEL.name, fields: MODEL.fields, css: CSS, templateName: MODEL.templateName, front: FRONT, back: BACK });
    await a.createDeck(cfg.deck);
    if (cfg.afterClean === "archive") await a.createDeck(cfg.archiveDeck);
    state.setupDone = true;
  }
  async function processNote(id, row) {
    const a = anki();
    const [info] = await a.info([id]);
    if (!info || !info.fields) throw new Error("Note not found in Anki");
    const parsed = readYomitanNote(info);
    row.word = parsed.evidence.dictionaryHeadword || parsed.evidence.expression || parsed.evidence.reading;
    row.msg = "Asking Claude\u2026";
    render();
    const card = await makeCard(parsed.evidence, cfg);
    row.word = card.word;
    row.reading = card.reading;
    row.meaning = card.meaning;
    row.msg = "Saving\u2026";
    render();
    await setup(a);
    const img = makeImage(card.emoji, card.word);
    const imgName = `migaki_${Date.now().toString(36)}_${id}.jpg`;
    await a.storeMedia(imgName, img.base64);
    const fields = buildFields(card, imgName);
    if (cfg.audio === "google" && cfg.googleKey) {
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
      await a.addNote({
        deckName: cfg.deck,
        modelName: MODEL.name,
        fields,
        tags: ["migaki"],
        options: { allowDuplicate: false, duplicateScope: "deck" }
      });
    } catch (e) {
      if (/duplicate/i.test(e.message)) duplicate = true;
      else throw e;
    }
    if (cfg.afterClean === "delete") await a.deleteNotes([id]);
    else {
      await a.addTags([id], "migaki");
      if (cfg.afterClean === "archive") {
        await a.changeDeck(parsed.cards, cfg.archiveDeck);
        await a.suspend(parsed.cards);
      }
    }
    row.status = duplicate ? "skipped" : "done";
    row.msg = duplicate ? "Already in your deck, original tidied away" : "";
    row.saved = Math.max(0, parsed.rawSize - JSON.stringify(fields).length);
    row.preview = previewHtml(fields, img.url);
  }
  async function cleanAll() {
    if (state.busy || !state.pending.length) return;
    if (!cfg.apiKey) {
      openSettings();
      return;
    }
    state.busy = true;
    state.total = state.pending.length;
    state.done = 0;
    const ids = [...state.pending];
    for (const id of ids) {
      const row = { id, status: "working", word: "\u2026", reading: "", meaning: "", msg: "Reading the card\u2026", open: false };
      state.rows.unshift(row);
      render();
      try {
        await processNote(id, row);
      } catch (e) {
        row.status = "error";
        row.msg = String(e.message || e);
      }
      state.done++;
      render();
    }
    state.busy = false;
    await refresh();
  }
  function render() {
    const s = $("status");
    if (state.connected === null) s.innerHTML = '<span class="dot"></span>Looking for Anki\u2026';
    else if (state.connected) s.innerHTML = '<span class="dot ok"></span>Connected to Anki';
    else s.innerHTML = `<span class="dot bad"></span><span>Can't reach Anki. Open it with AnkiConnect running. <button id="retry">Try again</button></span>`;
    const n = state.pending.length, inbox = $("inbox");
    if (state.busy) {
      inbox.innerHTML = `<p class="big">Cleaning ${state.done + 1 > state.total ? state.total : state.done + 1} of ${state.total}</p><p class="sub">Keep this app open until it finishes.</p>
      <div class="bar"><i style="width:${state.done / state.total * 100}%"></i></div>`;
    } else if (!state.connected) {
      inbox.innerHTML = `<p class="big">Waiting for Anki</p><p class="sub">${esc(state.error || "Start Anki, then tap Try again.")}</p>`;
    } else if (n) {
      inbox.innerHTML = `<p class="big">${n} new Yomitan card${n > 1 ? "s" : ""} to clean</p>
      <p class="sub">Each one keeps the word, its meaning and one N3 sentence.</p>
      <button class="primary" id="clean">Clean ${n} card${n > 1 ? "s" : ""}</button>`;
    } else {
      inbox.innerHTML = `<p class="big">Nothing to clean</p><p class="sub">Mine a word with Yomitan and it will show up here.</p>`;
    }
    $("list").innerHTML = state.rows.map((r, i) => `
    <article class="row-card ${r.status}${r.open ? " open" : ""}">
      <button class="row-head" data-i="${i}" ${r.preview ? "" : "disabled"} aria-expanded="${!!r.open}">
        <span class="row-word">${esc(r.word)}${r.reading && r.reading !== r.word ? `<small>${esc(r.reading)}</small>` : ""}</span>
        ${r.saved ? `<span class="row-stat">${kb(r.saved)} characters cut</span>` : "<span></span>"}
        <span class="row-meaning">${esc(r.status === "done" ? r.meaning : r.msg || r.meaning)}</span>
      </button>
      ${r.preview ? `<div class="row-preview">${r.preview}</div>` : ""}
    </article>`).join("");
  }
  document.addEventListener("click", (e) => {
    const t = e.target.closest("button");
    if (!t) return;
    if (t.id === "clean") cleanAll();
    else if (t.id === "retry") {
      state.connected = null;
      render();
      refresh();
    } else if (t.classList.contains("row-head")) {
      const r = state.rows[+t.dataset.i];
      if (r) {
        r.open = !r.open;
        render();
      }
    }
  });
  function openSettings() {
    const f = $("settings-form");
    for (const el of f.elements) {
      if (!el.name) continue;
      if (el.type === "checkbox") el.checked = !!cfg[el.name];
      else el.value = cfg[el.name] ?? "";
    }
    $("settings").showModal();
  }
  $("open-settings").addEventListener("click", openSettings);
  $("settings-form").addEventListener("submit", (e) => {
    if (e.submitter?.value !== "save") return;
    const next = { ...cfg };
    for (const el of e.target.elements) {
      if (!el.name) continue;
      next[el.name] = el.type === "checkbox" ? el.checked : el.value.trim() || DEFAULTS[el.name];
    }
    if (!e.target.elements.apiKey.value.trim()) next.apiKey = "";
    if (!e.target.elements.googleKey.value.trim()) next.googleKey = "";
    cfg = next;
    localStorage.setItem("migaki.settings", JSON.stringify(cfg));
    state.setupDone = false;
    refresh();
  });
  render();
  refresh();
  setInterval(async () => {
    await refresh();
    if (cfg.auto && cfg.apiKey && !state.busy && state.pending.length) cleanAll();
  }, 2e4);
})();
