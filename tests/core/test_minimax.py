from __future__ import annotations

from pathlib import Path

import pytest

from anki_core.minimax import (
    DEFAULT_MANDARIN_REPLY_VOICE_ID,
    DEFAULT_MANDARIN_VOICE_ID,
    MiniMaxClient,
    TTSConfigurationError,
    join_mp3_segments,
)


def test_synthesize_skips_existing_file(tmp_path: Path) -> None:
    out = tmp_path / "clip.mp3"
    out.write_bytes(b"existing-mp3")
    client = MiniMaxClient()
    assert client.synthesize_to_file(text="你好", output_path=out) == out
    assert out.read_bytes() == b"existing-mp3"


def test_missing_api_key_raises(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("MINIMAX_API_KEY", raising=False)
    client = MiniMaxClient()
    with pytest.raises(TTSConfigurationError):
        client.synthesize_to_file(text="你好", output_path=tmp_path / "new.mp3")


def test_dialogue_uses_two_voices_and_inserts_pause(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("MINIMAX_API_KEY", "test-key")
    client = MiniMaxClient()
    calls: list[tuple[str, str]] = []

    def fake_post(api_key: str, payload: dict[str, object]) -> bytes:
        voice_setting = payload["voice_setting"]
        assert isinstance(voice_setting, dict)
        calls.append((str(payload["text"]), str(voice_setting["voice_id"])))
        return b"ID3\x03\x00\x00\x00\x00\x00\x02abFRAME" + str(len(calls)).encode()

    monkeypatch.setattr(client, "_post_and_decode", fake_post)
    out = tmp_path / "dialogue.mp3"
    client.synthesize_to_file(
        text="饿不饿？——有点，先吃点东西吧。",
        output_path=out,
        force=True,
    )

    assert calls == [
        ("饿不饿？", DEFAULT_MANDARIN_VOICE_ID),
        ("有点，先吃点东西吧。", DEFAULT_MANDARIN_REPLY_VOICE_ID),
    ]
    data = out.read_bytes()
    assert data.startswith(b"ID3\x03\x00\x00\x00\x00\x00\x02abFRAME1")
    assert data.endswith(b"FRAME2")
    assert len(data) > len(b"ID3\x03\x00\x00\x00\x00\x00\x02abFRAME1") + len(b"FRAME2")


def test_join_mp3_segments_strips_inner_id3_tags() -> None:
    first = b"AUDIO1" + b"TAG" + b"x" * 125
    second = b"ID3\x03\x00\x00\x00\x00\x00\x03xyzAUDIO2"
    joined = join_mp3_segments([first, second], pause_frames=2)
    assert joined.startswith(b"AUDIO1")
    assert b"TAG" not in joined
    assert b"ID3" not in joined
    assert joined.endswith(b"AUDIO2")
