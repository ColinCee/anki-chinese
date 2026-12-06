# Anki Decks

Python 3.13 `uv` workspace for building and studying Chinese (`anki-chinese`) and German (`anki-german`) Anki decks, with a shared headless AnkiWeb sync + MiniMax TTS core (`anki-core`) and a Spicetify Spotify lyrics extension (`apps/spotify-addon`).

## Start

```bash
uv sync --all-packages --group dev
uv run anki-chinese --help
uv run anki-german --help
```

## Packages

| Package | What it does | Guide |
| --- | --- | --- |
| `packages/anki-core` | Headless AnkiWeb sync, AnkiConnect client, snapshot-backed activation, MiniMax TTS, `claude` runner | [Reference](docs/reference.md) |
| `packages/anki-chinese` | Mandarin/Cantonese RSH deck builder, song planner, voiced Claude tutor, Spotify lyrics helper | [Workflows](docs/workflows.md) |
| `packages/anki-german` | CEFR-graded German deck from Tatoeba, idioms, and topic decks | [German guide](docs/german.md) |
| `apps/spotify-addon` | Spicetify extension for simplified lyrics, word panel, and Anki recall status | [Workflows](docs/workflows.md#study-lyrics-in-spotify) |

## Docs

- [Workflows](docs/workflows.md) — editing cards, rebuilding decks, song study, Spotify lyrics, voiced tutor
- [German guide](docs/german.md) — fetching Tatoeba/Goethe/Wiktionary and building German decks
- [Reference](docs/reference.md) — data paths, encrypted secrets (`secrets.sops.yaml`), pinned Anki identity
- [Contributing](CONTRIBUTING.md) — workspace layout and checks
