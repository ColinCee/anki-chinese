# Agent instructions

Python 3.13 `uv` workspace for Chinese (`anki-chinese`) and German (`anki-german`) Anki decks, shared sync/TTS (`anki-core`), and the Spotify lyrics extension (`apps/spotify-addon`).

Checks: `uv run ruff check && uv run ruff format --check && uv run ty check && uv run pytest && uv run anki-chinese songs verify && uv run anki-chinese --help && uv run anki-german --help` (plus `npm run check` in `apps/spotify-addon/` when it changes).

| Task | Owner |
| --- | --- |
| Setup / start | [README](README.md#start) |
| German deck | [German guide](docs/german.md) |
| Code map | [Contributing](CONTRIBUTING.md) |
| Chinese workflows (cards, songs, Spotify, tutor) | [Workflows](docs/workflows.md) |
| Paths, secrets, Anki identity | [Reference](docs/reference.md) |
| Lyric curation policy | [Study target policy](docs/decisions/study-target-policy.md) |

## Guardrails

[`tests/test_guardrails.py`](tests/test_guardrails.py) enforces these from source ASTs:

- Change Chinese `MODEL_ID`, `DECK_ID`, 14-field order, or GUID behavior only with an explicit migration.
- Keep AnkiConnect and headless AnkiWeb (`anki`) transport inside `packages/anki-core/`.
- `doctor` is strictly read-only; `--check-anki` only probes `version()`.
- Runtime song planning in `anki_chinese.songs` stays deterministic and offline.
