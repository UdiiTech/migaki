# Migaki 磨き

Cleans the cards Yomitan mines into tidy N3 vocab cards (word, meaning, one N3 sentence with furigana, picture, pronunciation).

## What it does
1. Finds new notes of your Yomitan card type (default: `yomitan sentence minned cards`) that don't have the tag `migaki`.
2. Reads the word, reading, source sentence and dictionary entries, and drops everything else.
3. Asks Claude for: the clean headword, reading, part of speech, the meaning that fits your sentence, one new N3 sentence with furigana, and an English translation.
4. Adds a clean note ("Migaki N3 Vocab") to your deck, then moves the original to a Raw deck and suspends it (or deletes it, your choice in Settings).

## Setup
- Windows: install Anki + the AnkiConnect add-on (code 2055492159), keep Anki open.
- Android: install AnkiDroid + AnkiConnect Android, keep it running.
- Open Migaki, tap the gear, paste your Claude API key.

## Pronunciation
Default: the card uses Anki's built-in `{{tts ja_JP:...}}` for the word and for the sentence (needs a Japanese voice on the device).
Optional: Settings > Pronunciation > Google Cloud Text-to-Speech saves real mp3 files into the note instead.

## Build
- Windows exe: push to GitHub, run the "Build Migaki" action, download `Migaki-Windows`. Locally: `npm install && npm run dist:win`.
- Android apk: same action, download `Migaki-Android` (debug apk).
- Try it without Anki: `npm run build:web && node test/mock.js`, open http://127.0.0.1:8000 (API key `test`, API address `http://127.0.0.1:8766`).
