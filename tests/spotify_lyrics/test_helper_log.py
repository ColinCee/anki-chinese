from __future__ import annotations

import re
import sys
import threading
from collections.abc import Callable
from pathlib import Path

import pytest
import typer

from anki_core.spotify.helper_log import (
    EXIT_MARK,
    LIMIT_BYTES,
    START_MARK,
    log_start,
    log_to_file,
    runs_without_exit,
)

STAMP = r"\d{4}-\d\d-\d\d \d\d:\d\d:\d\d "


@pytest.fixture
def to_log(monkeypatch: pytest.MonkeyPatch) -> Callable[[Path], None]:
    """Points stdout and stderr at a helper log the way pythonw does. Call it inside the test:
    pytest puts its own capture back between fixture setup and the test."""
    monkeypatch.setattr("faulthandler.enable", lambda file: None)

    def redirect(path: Path) -> None:
        monkeypatch.setattr(sys, "stdout", sys.stdout)
        monkeypatch.setattr(sys, "stderr", sys.stderr)
        log_to_file(path)

    return redirect


def test_every_line_is_timestamped_even_when_written_in_pieces(
    tmp_path: Path, to_log: Callable[[Path], None]
) -> None:
    logged = tmp_path / "helper.log"
    to_log(logged)
    sys.stderr.write("Traceback:\n  line")
    sys.stderr.write(" one\nError\n")
    typer.echo("echoed")
    print("printed")
    assert re.fullmatch(
        f"{STAMP}Traceback:\n{STAMP}  line one\n{STAMP}Error\n{STAMP}echoed\n{STAMP}printed\n",
        logged.read_text(encoding="utf-8"),
    )


def test_lines_from_threads_do_not_run_together(
    tmp_path: Path, to_log: Callable[[Path], None]
) -> None:
    logged = tmp_path / "helper.log"
    to_log(logged)

    def talk(name: str) -> None:
        for _ in range(200):
            print(f"{name} says hello")

    threads = [threading.Thread(target=talk, args=(name,)) for name in "ab"]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    lines = logged.read_text(encoding="utf-8").splitlines()
    assert len(lines) == 400
    assert all(re.fullmatch(f"{STAMP}[ab] says hello", line) for line in lines)


def test_a_killed_run_is_logged_once_at_the_next_start(
    tmp_path: Path, to_log: Callable[[Path], None]
) -> None:
    path = tmp_path / "helper.log"
    path.write_text(
        f"t {START_MARK}1, serve\n"
        f"t {START_MARK}2, serve\n"  # overlapped run 1, found the port taken
        f"t {EXIT_MARK}2, port taken\n"
        "t add-on: status\n",
        encoding="utf-8",
    )
    assert runs_without_exit(path) == ["1"]
    to_log(path)
    log_start()
    text = path.read_text(encoding="utf-8")
    assert re.search(f"{STAMP}{EXIT_MARK}1, not by itself: killed", text)
    assert runs_without_exit(path) != ["1"]
    assert len(runs_without_exit(path)) == 1  # this run, still going


def test_a_full_log_is_kept_as_the_previous_one(
    tmp_path: Path, to_log: Callable[[Path], None]
) -> None:
    path = tmp_path / "full.log"
    path.write_text("old\n" * (LIMIT_BYTES // 4 + 1), encoding="utf-8")
    to_log(path)
    assert (tmp_path / "full.1.log").read_text(encoding="utf-8").startswith("old\n")
    assert "old" not in path.read_text(encoding="utf-8")


def test_a_full_log_held_open_elsewhere_is_appended_to(
    tmp_path: Path, to_log: Callable[[Path], None]
) -> None:
    path = tmp_path / "held.log"
    path.write_text("old\n" * (LIMIT_BYTES // 4 + 1), encoding="utf-8")
    with path.open("a", encoding="utf-8"):
        to_log(path)
    print("still logged")
    assert path.read_text(encoding="utf-8").endswith("still logged\n")
