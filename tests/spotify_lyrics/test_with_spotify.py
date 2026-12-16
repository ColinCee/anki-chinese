from __future__ import annotations

import sys
import threading
import xml.etree.ElementTree as ET
from pathlib import Path

import pytest
from typer.testing import CliRunner

from anki_core.cli import create_app
from anki_core.spotify.with_spotify import (
    reapply_spicetify,
    spicetify_wiped,
    task_xml,
    wait_while_spotify_runs,
)

NS = {"t": "http://schemas.microsoft.com/windows/2004/02/mit/task"}


def test_task_starts_helper_when_that_spotify_exe_starts() -> None:
    spotify = Path(r"C:\Users\a&b\AppData\Roaming\Spotify\Spotify.exe")
    root = ET.fromstring(
        task_xml(
            spotify_exe=spotify, pythonw=Path(r"D:\repo\pythonw.exe"), repo=Path(r"D:\repo")
        ).split("?>", 1)[1]
    )
    query = ET.fromstring(
        root.findtext("t:Triggers/t:EventTrigger/t:Subscription", namespaces=NS) or ""
    )
    select = query.findtext("Query/Select") or ""
    assert "EventID=4688" in select
    assert f"='{spotify}'" in select
    assert root.findtext("t:Settings/t:MultipleInstancesPolicy", namespaces=NS) == "IgnoreNew"
    arguments = (root.findtext("t:Actions/t:Exec/t:Arguments", namespaces=NS) or "").split()
    assert arguments[:2] == ["-m", "anki_core.cli"]
    assert "--while-spotify" in arguments
    # The installed task outlives renames: its command must still parse.
    result = CliRunner().invoke(create_app(), [*arguments[2:], "--help"])
    assert result.exit_code == 0, result.output


def test_helper_stops_only_after_spotify_stays_closed() -> None:
    answers = iter([True, False, False, True, False, False, False])
    calls: list[bool] = []

    def running() -> bool:
        calls.append(answer := next(answers))
        return answer

    stop = threading.Event()
    wait_while_spotify_runs(stop, running, interval_seconds=0, misses_allowed=3)
    assert stop.is_set()
    assert len(calls) == 7


def test_spotify_update_is_seen_as_spicetify_wiped(tmp_path: Path) -> None:
    (tmp_path / "Apps" / "xpui").mkdir(parents=True)
    assert not spicetify_wiped(tmp_path)
    (tmp_path / "Apps" / "xpui.spa").write_bytes(b"")
    assert spicetify_wiped(tmp_path)


def test_missing_spicetify_is_logged_not_raised(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    reapply_spicetify()
    assert "could not run" in capsys.readouterr().err


def test_task_also_retries_so_a_dead_helper_comes_back() -> None:
    root = ET.fromstring(
        task_xml(
            spotify_exe=Path(r"C:\Spotify.exe"), pythonw=Path(r"D:\pythonw.exe"), repo=Path("D:/")
        ).split("?>", 1)[1]
    )
    interval = root.findtext("t:Triggers/t:TimeTrigger/t:Repetition/t:Interval", namespaces=NS)
    assert interval == "PT5M"


def test_retry_without_spotify_does_nothing(monkeypatch: pytest.MonkeyPatch) -> None:
    from anki_core.spotify import with_spotify

    monkeypatch.setattr(with_spotify, "spotify_running", lambda: False)
    monkeypatch.setattr(with_spotify, "spicetify_wiped", lambda _: pytest.fail("went on"))
    result = CliRunner().invoke(create_app(), ["spotify", "serve", "--while-spotify"])
    assert result.exit_code == 0, result.output


def test_installed_task_matches_the_code() -> None:
    """Checks this computer's task, so a merge that changes the task asks for a reinstall."""
    from anki_core.paths import repo_root
    from anki_core.spotify.with_spotify import installed_task_xml, spotify_dir, task_drift

    if sys.platform != "win32" or (installed := installed_task_xml()) is None:
        pytest.skip("Spotify helper task not installed here")
    repo = repo_root()
    expected = task_xml(
        spotify_exe=spotify_dir() / "Spotify.exe",
        pythonw=repo / ".venv" / "Scripts" / "pythonw.exe",
        repo=repo,
    )
    drift = task_drift(installed, expected)
    assert not drift, (
        "run `uv run anki spotify install` in an administrator PowerShell: " + "; ".join(drift)
    )
