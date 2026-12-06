# Reference

## Environment variables

Secrets live in `secrets.sops.yaml` and are injected with `sops exec-env secrets.sops.yaml <command>`.

| Variable | Used by | Purpose |
| --- | --- | --- |
| `MINIMAX_API_KEY` | `anki-core` (`minimax.py`) | Mandarin sentence audio and tutor streaming |
| `ANKIWEB_USERNAME` | `anki-core` (`anki_sync.py`) | Headless AnkiWeb sync when Anki Desktop is closed |
| `ANKIWEB_PASSWORD` | `anki-core` (`anki_sync.py`) | Headless AnkiWeb sync when Anki Desktop is closed |
| `ANKIWEB_ENDPOINT` | `anki-core` (`anki_sync.py`) | Optional custom Anki sync server URL |
| `ANKICONNECT_API_KEY` | `anki-core` (`ankiconnect.py`) | Optional AnkiConnect key when Desktop is running |

## Data layout

- `data/chinese/source/characters.json` — canonical Chinese card content
- `data/chinese/songs/lyrics/*.md` — curated Mandarin song lyrics
- `data/chinese/reference/cedict_1_0_ts_utf-8_mdbg.txt` — CC-CEDICT dictionary
- `data/chinese/state/` — derived `enriched.json`, `audio_manifest.json`, tutor state (gitignored)
- `data/chinese/build/` — generated audio, `decks/chinese_rsh.apkg`, `anki_backups/` undo snapshots (gitignored)
- `data/german/source/` — German idioms, Präludium, corrections, and topic decks
- `data/cache/anki/collection.anki2` — headless AnkiWeb shadow collection (gitignored)

## Anki model

Chinese RSH identity is pinned in `packages/anki-chinese/src/anki_chinese/config.py` and enforced by `tests/test_guardrails.py`:

- `MODEL_ID = 1_704_328_571`
- `DECK_ID = 1_704_328_572`
- `GUID = genanki.guid_for("chinese-rsh", hanzi)`
- 14 fields: `Hanzi`, `Meaning`, `Pinyin`, `Jyutping`, `MandarinAudio`, `CantoneseAudio`, `StrokeOrder`, `HeisigNum`, `Lesson`, `Story`, `SentenceAudio`, `Sentence`, `SentencePinyin`, `SentenceEnglish`

German deck identity is pinned in `packages/anki-german/src/anki_german/config.py`:

- `MODEL_ID = 1_946_215_803`
- `DECK_ID = 1_946_215_804`
