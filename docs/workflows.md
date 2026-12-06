# Workflows

Run `uv run anki-chinese <command> --help` for full options.

## Fix one card

```bash
uv run anki-chinese card show 水
uv run anki-chinese card set 水 --meaning "water" --sentence "我喝水。"
uv run anki-chinese sync
```

## Customize card templates

Edit HTML/CSS under `packages/anki-chinese/src/anki_chinese/cards/`, then rebuild:

```bash
uv run anki-chinese build
```

## Generate audio

MiniMax generates missing or stale Mandarin sentence clips (`cmn_sentence_*.mp3`). Existing single-character MP3s (`cmn_*.mp3`, `yue_*.mp3`) on disk are preserved during `init` and `build`.

```bash
sops exec-env secrets.sops.yaml uv run anki-chinese audio
uv run anki-chinese audio-clean --apply
```

## Learn characters from songs

Read-only analysis works with Anki Desktop open (AnkiConnect) or closed (headless AnkiWeb sync via `ANKIWEB_USERNAME`/`ANKIWEB_PASSWORD`). Live activation writes an undo snapshot under `data/chinese/build/anki_backups/` before mutating Anki Desktop.

```bash
uv run anki-chinese songs verify
uv run anki-chinese songs next
uv run anki-chinese songs learn "泡沫" --dry-run
uv run anki-chinese songs learn "泡沫" --confirm
uv run anki-chinese activate undo latest --confirm
```

## Study lyrics in Spotify

```bash
uv run anki-chinese spotify serve
```

Build and deploy the Spicetify extension from `apps/spotify-addon/` (reloads inside a running Spotify without stopping playback; restarts only if the add-on does not answer):

```bash
cd apps/spotify-addon && npm ci && npm run deploy
```

## Chinese tutor

```bash
sops exec-env secrets.sops.yaml uv run anki-chinese tutor serve
```
