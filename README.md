# Migaki 磨き

Cleans the cards Yomitan mines into tidy vocabulary cards: word, reading, meaning, AI-written example sentence(s) with furigana, optional picture and pronunciation. The JLPT level is configurable (N5–N1 or custom), not hardcoded.

## What it does

1. Finds notes of your Yomitan card type (default: `yomitan sentence minned cards`) that don't have the `migaki` tag and match your clean scope (new, recent days, deck, tag, or all).
2. Reads only the word, reading and dictionary meanings. Example sentences, attribution and extra info are discarded.
3. Asks Claude for the clean headword, reading, part of speech, the meaning that fits, one or more new sentences with furigana, and a translation.
4. Adds a clean note (default model `Migaki Vocab`) to your chosen deck, then archives the original to a Raw deck and suspends it, deletes it, or keeps it — your choice.

## Screens

- **Inbox** — new cards waiting since your start point, with counts for new vs older cards.
- **Older cards** — pre-start cards, with search, sortable columns, selection and dry run.
- **Cleaned** — history table with sortable columns and the last batch status.
- **Card style** — live preview (Front / Back / Night), theme presets, colours, fonts, sizes and highlight options.
- **Settings** — Connection & scope, Content, AI, Audio, Behaviour, and Safety & data tabs. Settings auto-save and can be exported/imported as JSON.

Safety features include review-before-adding, dry run, batch limits, cost/volume estimates, and undo of the last batch.

## Setup

- **Windows**: install Anki + the AnkiConnect add-on (code `2055492159`) and keep Anki open.
- **Android**: install AnkiDroid + AnkiConnect Android and keep it running.
- Open Migaki, go to **Settings → Connection & scope**, and paste your Claude API key. Check the API address and AnkiConnect URL.
- Your start point is saved on first run; only cards added after it count as "new". Reset it under Connection & scope.

### Pronunciation

Choose per word and sentence in **Settings → Audio**: Anki's built-in `{{tts ja_JP:...}}` (needs a Japanese voice on the device), Google Cloud Text-to-Speech (saves mp3 media into the note), or none.

## Try it without Anki

```powershell
npm install
npm run build:web
node test/mock.js
```

Then open http://127.0.0.1:8000 and use API key `test`, API address `http://127.0.0.1:8766`, AnkiConnect URL `http://127.0.0.1:8765`.

The mock servers listen on those defaults, but can be moved to avoid a real running Anki:

```powershell
$env:MOCK_ANKI_PORT='18765'; $env:MOCK_AI_PORT='18766'; $env:MOCK_WEB_PORT='18000'; node test/mock.js
```

Use the corresponding URLs in Settings (`http://127.0.0.1:18765` and `http://127.0.0.1:18766`). The mock web page is served on port 18000.

## Build and releases

- **Windows exe**: `npm install && npm run dist:win` (output in `dist/`). Pushing to `main` also runs the "Build Migaki" action and uploads the `Migaki-Windows` artifact.
- **Android apk**: the same action builds `Migaki-Android` (debug apk).
- **Tagged release**: push a tag like `v0.2.0` (`git tag v0.2.0 && git push origin v0.2.0`). The workflow builds both platforms and attaches the `.exe` and `.apk` to a GitHub Release.

## Copying an updated source package

When copying an updated zip over an existing checkout, do **not** replace or delete the `.git` folder, or the copy will lose its Git history and remote. Copy everything else over the existing folder (or merge/overwrite files while keeping `.git` intact), then run:

```powershell
git status
git add .
git commit -m "Migaki 0.2.0"
git push
git tag v0.2.0
git push origin v0.2.0
```

## Notes

- Version 0.2.0 changes settings and card field names; existing settings are migrated where possible. The default card type is now `Migaki Vocab` (editable in Settings → Content) rather than an N3-specific name.
- If a test run or the app cannot connect to Anki, make sure nothing else is using the configured AnkiConnect port. The mock supports alternate ports as shown above.
