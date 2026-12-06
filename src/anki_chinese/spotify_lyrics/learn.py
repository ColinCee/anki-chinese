"""Start learning one character from a song: unsuspend its card, with the usual undo snapshot."""

from __future__ import annotations

from pathlib import Path
from typing import Literal

from ..activation import AnkiClient, activate_characters

TAG = "spotify-lyrics"

Outcome = Literal["started", "already", "missing", "no-card"]


def learn_character(
    client: AnkiClient, char: str, snapshot_dir: Path
) -> tuple[Outcome, Path | None]:
    result = activate_characters(
        client, [char], tag=TAG, snapshot_dir=snapshot_dir, operation="activate-spotify"
    )
    preview = result.preview
    if char in preview.missing_chars:
        return "missing", None
    # A note with no activation-template card shows as "already active" with nothing done.
    if not preview.card_ids:
        return "no-card", None
    if char in preview.already_active_chars:
        return "already", None
    return "started", result.snapshot_path


def sound_file(text: str, pinyin: str, directory: Path) -> Path | None:
    """The deck's own recording of a word or character, preferring the reading given."""
    exact = directory / f"cmn_{text}_{pinyin.replace(' ', '_')}.mp3"
    if exact.is_file():
        return exact
    return next(iter(sorted(directory.glob(f"cmn_{text}_*.mp3"))), None)
