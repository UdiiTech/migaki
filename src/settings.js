export const DEFAULTS = {
  // Connection
  ankiUrl: 'http://127.0.0.1:8765',
  apiKey: '',
  apiBase: 'https://api.anthropic.com',
  sourceType: 'yomitan sentence minned cards',
  startedAt: 0,

  // Clean scope
  cleanScope: 'new', // new | recent | deck | tag | all
  scopeDays: 7,
  scopeDeck: '',
  scopeTag: '',

  // Card type / level
  levelMode: 'N3', // N5 | N4 | N3 | N2 | N1 | custom
  levelCustom: '',
  cardTypeName: 'Migaki Vocab',
  chipText: '',
  deck: 'LN Vocab',
  afterClean: 'archive', // archive | delete | keep
  archiveDeck: 'LN Raw',

  // Content options
  meaningLanguage: 'English',
  maxSenses: 2,
  sentenceLength: 'medium', // short | medium | long
  sentenceCount: 1,
  furiganaMode: 'all', // all | level
  imageType: 'emoji', // emoji | none | custom
  imageStyle: '',
  tags: 'migaki',

  // Front / back toggles
  frontWord: true, frontReading: false, frontPos: false, frontMeaning: false,
  frontSentence: false, frontTranslation: false, frontImage: false, frontAudio: false,
  backWord: true, backReading: true, backPos: true, backMeaning: true,
  backSentence: true, backTranslation: true, backImage: true, backAudio: true,

  // Card style
  cardTheme: 'indigo', // indigo | paper | sakura | mint | midnight | plain | custom
  lightBg: '#fff7ed', lightBg2: '#e0f2fe', lightCard: '#ffffff', lightText: '#2b2d42',
  lightAccent: '#6366f1', lightMeaning: '#be185d', lightSentence: '#1e1b4b',
  nightBg: '#0f1020', nightBg2: '#0b1b2b', nightCard: '#1b1d33', nightText: '#e5e7f5',
  nightAccent: '#818cf8', nightMeaning: '#f9a8d4', nightSentence: '#f1f5f9',
  fontBody: 'sans', fontWord: 'serif', fontBodyCustom: '', fontWordCustom: '',
  wordSize: 46, meaningSize: 21, sentenceSize: 24,
  cornerRadius: 26, shadow: true,
  highlightStyle: 'marker', // marker | underline | color | none
  furiganaSize: 50, furiganaColorLight: '#7c3aed', furiganaColorNight: '#c4b5fd',

  // AI options
  model: 'claude-sonnet-5-5',
  customModel: '',
  temperature: 0.4,
  systemPrompt: '',
  extraInstructions: '',
  retries: 1,
  batchLimit: 20,
  showEstimate: true,

  // Audio
  audioWord: 'anki', // anki | google | none
  audioSentence: 'anki',
  googleKey: '',
  googleVoice: 'ja-JP-Neural2-B',
  googleSpeed: 1,

  // Behaviour
  auto: false,
  autoInterval: 20,
  runOnStartup: false,
  minimizeToTray: false,
  notifications: true,

  // Safety
  reviewMode: false,
  dryRun: false,

  // UI
  theme: 'system',
  sidebarWidth: 224,
  previewWidth: 380,
};

export const CARD_THEMES = {
  indigo: {
    label: 'Indigo (original)',
    light: { bg: '#fff7ed', bg2: '#e0f2fe', card: '#ffffff', text: '#2b2d42', accent: '#6366f1', accent2: '#8b5cf6', meaning: '#be185d', sentence: '#1e1b4b', posBg: '#ccfbf1', posText: '#0f766e', trans: '#64748b', hl: '#e11d48', hlBg: '#fecdd3', rule: '#c7d2fe' },
    night: { bg: '#0f1020', bg2: '#0b1b2b', card: '#1b1d33', text: '#e5e7f5', accent: '#818cf8', accent2: '#8b5cf6', meaning: '#f9a8d4', sentence: '#f1f5f9', posBg: '#134e4a', posText: '#99f6e4', trans: '#94a3b8', hl: '#fda4af', hlBg: 'rgba(244,63,94,.35)', rule: '#4338ca' },
  },
  paper: {
    label: 'Paper',
    light: { bg: '#f5f0e6', bg2: '#ede4d3', card: '#fffdf8', text: '#2f2a22', accent: '#8a5a2b', accent2: '#b07a45', meaning: '#8a2c2c', sentence: '#2f2a22', posBg: '#eee2cf', posText: '#6b4a22', trans: '#6b6357', hl: '#b45309', hlBg: '#fde68a', rule: '#d9c9ae' },
    night: { bg: '#181612', bg2: '#12100d', card: '#24211c', text: '#efe9dc', accent: '#d5a46a', accent2: '#b4854f', meaning: '#f0a8a8', sentence: '#efe9dc', posBg: '#3a3125', posText: '#e7c79a', trans: '#b3a89a', hl: '#fbbf24', hlBg: 'rgba(251,191,36,.22)', rule: '#4a3f30' },
  },
  sakura: {
    label: 'Sakura',
    light: { bg: '#fff1f5', bg2: '#ffe4ef', card: '#ffffff', text: '#3b2533', accent: '#db2777', accent2: '#f472b6', meaning: '#9d174d', sentence: '#3b2533', posBg: '#fce7f3', posText: '#9d174d', trans: '#7a5b6b', hl: '#be123c', hlBg: '#fecdd3', rule: '#fbcfe8' },
    night: { bg: '#1a0f1a', bg2: '#120b17', card: '#271a2b', text: '#f7e8f2', accent: '#f472b6', accent2: '#db2777', meaning: '#f9a8d4', sentence: '#f7e8f2', posBg: '#4a1d3b', posText: '#fbcfe8', trans: '#c4a5ba', hl: '#fda4af', hlBg: 'rgba(244,63,94,.3)', rule: '#5c2a4d' },
  },
  mint: {
    label: 'Mint',
    light: { bg: '#ecfdf5', bg2: '#e0f2fe', card: '#ffffff', text: '#1f2e2b', accent: '#0d9488', accent2: '#22c55e', meaning: '#0f766e', sentence: '#16302c', posBg: '#d1fae5', posText: '#065f46', trans: '#55706b', hl: '#0e7490', hlBg: '#a5f3fc', rule: '#a7f3d0' },
    night: { bg: '#071a18', bg2: '#0a1620', card: '#122a28', text: '#e2f5f0', accent: '#2dd4bf', accent2: '#34d399', meaning: '#6ee7b7', sentence: '#e2f5f0', posBg: '#134e4a', posText: '#99f6e4', trans: '#9bbdb6', hl: '#67e8f9', hlBg: 'rgba(34,211,238,.22)', rule: '#1f4a45' },
  },
  midnight: {
    label: 'Midnight',
    light: { bg: '#eef2ff', bg2: '#e0e7ff', card: '#ffffff', text: '#1e1b4b', accent: '#4f46e5', accent2: '#7c3aed', meaning: '#7c3aed', sentence: '#1e1b4b', posBg: '#e0e7ff', posText: '#3730a3', trans: '#5b6180', hl: '#6d28d9', hlBg: '#ddd6fe', rule: '#c7d2fe' },
    night: { bg: '#050816', bg2: '#0b1026', card: '#111827', text: '#e0e7ff', accent: '#818cf8', accent2: '#a78bfa', meaning: '#c4b5fd', sentence: '#e0e7ff', posBg: '#312e81', posText: '#c7d2fe', trans: '#94a3b8', hl: '#a5b4fc', hlBg: 'rgba(129,140,248,.28)', rule: '#312e81' },
  },
  plain: {
    label: 'Plain',
    light: { bg: '#ffffff', bg2: '#f8fafc', card: '#ffffff', text: '#111827', accent: '#111827', accent2: '#374151', meaning: '#111827', sentence: '#111827', posBg: '#f3f4f6', posText: '#374151', trans: '#6b7280', hl: '#111827', hlBg: '#e5e7eb', rule: '#e5e7eb' },
    night: { bg: '#101010', bg2: '#171717', card: '#1c1c1c', text: '#f3f4f6', accent: '#f3f4f6', accent2: '#d1d5db', meaning: '#f3f4f6', sentence: '#f3f4f6', posBg: '#2b2b2b', posText: '#d1d5db', trans: '#a3a3a3', hl: '#f3f4f6', hlBg: '#3f3f46', rule: '#3f3f46' },
  },
  custom: { label: 'Custom colours', light: null, night: null },
};

export function resolveThemeColors(cfg, night) {
  const preset = CARD_THEMES[cfg.cardTheme] || CARD_THEMES.indigo;
  if (preset.light) return night ? preset.night : preset.light;
  const p = night ? 'night' : 'light';
  if (night) {
    return {
      bg: cfg.nightBg, bg2: cfg.nightBg2, card: cfg.nightCard, text: cfg.nightText,
      accent: cfg.nightAccent, accent2: cfg.nightAccent, meaning: cfg.nightMeaning, sentence: cfg.nightSentence,
      posBg: cfg.nightCard, posText: cfg.nightAccent, trans: '#94a3b8', hl: cfg.nightMeaning,
      hlBg: 'rgba(129,140,248,.28)', rule: cfg.nightAccent,
    };
  }
  return {
    bg: cfg.lightBg, bg2: cfg.lightBg2, card: cfg.lightCard, text: cfg.lightText,
    accent: cfg.lightAccent, accent2: cfg.lightAccent, meaning: cfg.lightMeaning, sentence: cfg.lightSentence,
    posBg: cfg.lightBg, posText: cfg.lightAccent, trans: '#64748b', hl: cfg.lightMeaning,
    hlBg: cfg.lightBg2, rule: cfg.lightAccent,
  };
}

export function levelLabel(cfg) {
  return cfg.levelMode === 'custom' ? (cfg.levelCustom || 'custom level') : cfg.levelMode;
}

export function effectiveModel(cfg) {
  return cfg.model === 'custom' ? (cfg.customModel || 'claude-sonnet-5-5') : cfg.model;
}

export function parseTags(value) {
  const tags = String(value || '').split(/[,\s]+/).map((t) => t.trim()).filter(Boolean);
  return tags.length ? tags : ['migaki'];
}
