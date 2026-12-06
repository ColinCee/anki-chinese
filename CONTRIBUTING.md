# Contributing

## Workspace layout

| Path | Owns |
| --- | --- |
| `packages/anki-core/src/anki_core/` | `anki_sync.py` (headless AnkiWeb), `ankiconnect.py`, `anki_state.py`, `activation.py`, `minimax.py`, `claude.py`, `loopback.py`, `paths.py` |
| `packages/anki-chinese/src/anki_chinese/` | `config.py`, `deck.py`, `cards/`, `notes/`, `audio/`, `data_sources/`, `songs/`, `tutor/`, `spotify/`, `sync.py`, `cli/` |
| `packages/anki-german/src/anki_german/` | `config.py`, `sources.py`, `analysis.py`, `phrases.py`, `deck.py`, `cli.py`, `cards/` |
| `apps/spotify-addon/` | TypeScript Spicetify extension (Biome + Vitest + esbuild) |
| `data/chinese/` | Tracked `source/characters.json`, `songs/lyrics/*.md`, `reference/cedict_1_0_ts_utf-8_mdbg.txt`; gitignored `state/`, `build/` |
| `data/german/` | Tracked `source/*.json` and `source/topics/*.json`; gitignored `reference/`, `state/`, `build/` |
| `data/cache/` | Gitignored headless AnkiWeb shadow collection (`data/cache/anki/collection.anki2`) |
| `tests/` | `core/`, `german/`, `deck/`, `notes/`, `songs/`, `spotify_lyrics/`, `test_guardrails.py` |

## Checks

See [AGENTS.md](AGENTS.md) for the full check command.
