# Changelog

## 0.2.0

### New
- Desktop-first, resizable three-pane layout (sidebar, list, live card preview) with a stacked mobile layout.
- Light, dark and system app themes, toast notifications, an activity log panel, and keyboard shortcuts (Ctrl+Enter to start, Ctrl+, for settings, arrow keys to move through rows).
- Settings are now grouped into Connection & scope, Content, AI, Audio, Behaviour and Safety & data tabs, with auto-save, JSON export/import and restore-to-defaults.
- Clean scope options: new cards, recent days, specific deck, specific tag, or all unmatched cards.
- Safety tools: dry run, review-before-adding, batch size limit, optional cost/volume estimate, and undo for the last batch (restores archived/kept cards or recreates deleted notes).
- Per-side front/back toggles for word, reading, part of speech, meaning, sentence, translation, image and audio, plus up to multiple generated sentences.
- Card style editor with presets, light/night colour pickers, fonts, sizes, corner radius, shadow, highlight style and furigana options, all reflected in the live preview.
- Configurable card type name and optional chip text; default naming is now neutral (`Migaki Vocab`) and the JLPT level is configurable (N5–N1 or custom) instead of hardcoded N3.
- AI controls: model selection, temperature, retries, editable system prompt, extra instructions, and response validation for missing furigana.
- Audio options per word/sentence: Anki TTS, Google Cloud TTS (saved as media files) or none.
- Behaviour controls: tray icon, run on startup, desktop notifications and optional auto-clean on an interval.
- Mock Anki/AI/web servers are configurable with `MOCK_ANKI_PORT`, `MOCK_AI_PORT` and `MOCK_WEB_PORT`.

### Changed
- Yomitan input now uses only the word, reading and dictionary meanings; example sentences, attribution and extra info are discarded.
- Claude now generates fresh sentences from the word and meaning, with a normalised `sentences[]` schema.
- Card templates and styling are generated dynamically from settings.
- GitHub Actions builds also run on `v*` tags and attach the Windows `.exe` and Android `.apk` to a GitHub Release.

### Fixed
- Importing a settings JSON file no longer fails when the file input is cleared.
- Cards are no longer falsely treated as duplicates: `Word` is the first model field used for duplicate detection.
- Prevents needless image generation when both front and back image toggles are off.
