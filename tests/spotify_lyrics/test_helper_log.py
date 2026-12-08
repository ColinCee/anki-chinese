from __future__ import annotations

import re
import sys
import threading
from pathlib import Path

import pytest
import typer

from anki_core.spotify.helper_log import (
    EXIT_MARK,
    LIMIT_BYTES,
    START_MARK,
    TimestampedLog,
    last_run_ended_cleanly,
    open_helper_log,
)

STAMP = r"\d{4}-\d\d-\d\d \d\d:\d\d:\d\d "


def test_every_line_is_timestamped_even_when_written_in_pieces(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    path = tmp_path / "helper.log"
    log = TimestampedLog(path.open("a", encoding="utf-8"))
    log.write("Traceback:\n  line")
    log.write(" one\nError\n")
    monkeypatch.setattr(sys, "stdout", log)
    typer.echo("echoed")
    print("printed", file=log)
    assert re.fullmatch(
        f"{STAMP}Traceback:\n{STAMP}  line one\n{STAMP}Error\n{STAMP}echoed\n{STAMP}printed\n",
        path.read_text(encoding="utf-8"),
    )


def test_a_run_that_was_killed_is_named_at_the_next_start(tmp_path: Path) -> None:
    path = tmp_path / "helper.log"
    assert last_run_ended_cleanly(path) is None
    path.write_text("2026-12-08 18:00:00 add-on: status\n", encoding="utf-8")
    assert last_run_ended_cleanly(path) is None
    path.write_text(
        f"2026-12-08 18:59:00 {START_MARK}pid 1\n"
        f"2026-12-08 19:00:00 {EXIT_MARK}error, traceback above\n"
        "2026-12-08 19:00:00 Traceback (most recent call last):\n",
        encoding="utf-8",
    )
    assert last_run_ended_cleanly(path) is True
    with path.open("a", encoding="utf-8") as file:
        file.write(f"2026-12-08 19:01:00 {START_MARK}pid 2\n")
        file.write("2026-12-08 19:04:00 add-on: status\n")
    assert last_run_ended_cleanly(path) is False

    log = open_helper_log(path)
    log.write("after\n")
    log.flush()
    text = path.read_text(encoding="utf-8")
    assert "19:04:00 add-on: status\n" in text
    assert "previous helper run ended without exiting" in text.split("19:04:00 add-on")[1]
    assert "helper started: pid" in text


def test_a_full_log_is_kept_as_the_previous_one(tmp_path: Path) -> None:
    path = tmp_path / "helper.log"
    path.write_text("old\n" * (LIMIT_BYTES // 4 + 1), encoding="utf-8")
    open_helper_log(path).flush()
    assert (tmp_path / "helper.1.log").read_text(encoding="utf-8").startswith("old\n")
    assert "old" not in path.read_text(encoding="utf-8")


def test_lines_from_threads_do_not_run_together(tmp_path: Path) -> None:
    path = tmp_path / "helper.log"
    log = TimestampedLog(path.open("a", encoding="utf-8"))

    def talk(name: str) -> None:
        for _ in range(200):
            print(f"{name} says hello", file=log)

    threads = [threading.Thread(target=talk, args=(name,)) for name in "ab"]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    lines = path.read_text(encoding="utf-8").splitlines()
    assert len(lines) == 400
    assert all(re.fullmatch(f"{STAMP}[ab] says hello", line) for line in lines)
