"""Run the helper only while Spotify runs: a Task Scheduler task starts it when Spotify starts,
and again every few minutes in case it died."""

from __future__ import annotations

import os
import subprocess
import sys
import tempfile
import threading
import xml.etree.ElementTree as ET
from collections.abc import Callable
from pathlib import Path
from xml.sax.saxutils import escape

TASK_NAME = r"\anki-chinese\Spotify lyrics helper"
# Windows' GUID for the "Process Creation" audit subcategory; its display name is localised.
PROCESS_CREATION_AUDIT = "{0CCE922B-69AE-11D9-BED3-505054503030}"
# How soon a helper that died while Spotify runs is started again.
RESTART_CHECK = "PT5M"
_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def spotify_dir() -> Path:
    return Path(os.environ["APPDATA"]) / "Spotify"


def spotify_running() -> bool:
    listing = subprocess.run(
        ["tasklist", "/FI", "IMAGENAME eq Spotify.exe", "/FO", "CSV", "/NH"],
        capture_output=True,
        text=True,
        check=True,
        creationflags=_NO_WINDOW,
    ).stdout
    return '"Spotify.exe"' in listing


def spicetify_wiped(spotify: Path) -> bool:
    """A Spotify update puts back the packed `xpui.spa` that Spicetify unpacks and patches."""
    return (spotify / "Apps" / "xpui.spa").exists()


def reapply_spicetify() -> None:
    """Logs a failure instead of raising: the helper still serves lyrics to a Spotify patched by hand."""
    spicetify = Path(os.environ["LOCALAPPDATA"]) / "spicetify" / "spicetify.exe"
    try:
        result = subprocess.run(
            [str(spicetify), "backup", "apply"],
            capture_output=True,
            text=True,
            creationflags=_NO_WINDOW,
        )
    except OSError as error:
        outcome = f"could not run {spicetify}: {error}"
    else:
        outcome = f"exited {result.returncode}\n{result.stdout}{result.stderr}"
    print(f"spicetify backup apply {outcome}", file=sys.stderr, flush=True)


def wait_while_spotify_runs(
    stop: threading.Event,
    running: Callable[[], bool] = spotify_running,
    interval_seconds: float = 5.0,
    misses_allowed: int = 3,
) -> None:
    """Sets `stop` once Spotify has been gone for a few checks in a row, so a restart
    (such as Spicetify re-applying) does not end the helper."""
    misses = 0
    while not stop.wait(interval_seconds):
        misses = 0 if running() else misses + 1
        if misses >= misses_allowed:
            print("Spotify closed", file=sys.stderr, flush=True)
            stop.set()


def task_xml(*, spotify_exe: Path, pythonw: Path, repo: Path) -> str:
    query = (
        '<QueryList><Query Id="0" Path="Security"><Select Path="Security">'
        "*[System[EventID=4688]] and "
        f"*[EventData[Data[@Name='NewProcessName']='{escape(str(spotify_exe))}']]"
        "</Select></Query></QueryList>"
    )
    return f"""<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>Starts the Spotify lyrics study helper when Spotify starts; the helper exits when Spotify closes.</Description>
  </RegistrationInfo>
  <Triggers>
    <EventTrigger>
      <Enabled>true</Enabled>
      <Subscription>{escape(query)}</Subscription>
    </EventTrigger>
    <TimeTrigger>
      <Enabled>true</Enabled>
      <StartBoundary>2026-01-01T00:00:00</StartBoundary>
      <Repetition>
        <Interval>{RESTART_CHECK}</Interval>
      </Repetition>
    </TimeTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author">
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>LeastPrivilege</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Enabled>true</Enabled>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>{escape(str(pythonw))}</Command>
      <Arguments>-m anki_core.cli spotify serve --while-spotify</Arguments>
      <WorkingDirectory>{escape(str(repo))}</WorkingDirectory>
    </Exec>
  </Actions>
</Task>
"""


def running_as_admin() -> bool:
    if sys.platform != "win32":
        return False
    import ctypes

    return bool(ctypes.windll.shell32.IsUserAnAdmin())


def install_task(repo: Path) -> None:
    """Needs admin: Windows lets only administrators trigger tasks from the Security log."""
    subprocess.run(
        ["auditpol", "/set", f"/subcategory:{PROCESS_CREATION_AUDIT}", "/success:enable"],
        check=True,
    )
    xml = task_xml(
        spotify_exe=spotify_dir() / "Spotify.exe",
        pythonw=repo / ".venv" / "Scripts" / "pythonw.exe",
        repo=repo,
    )
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "task.xml"
        path.write_text(xml, encoding="utf-16")
        subprocess.run(
            ["schtasks", "/Create", "/TN", TASK_NAME, "/XML", str(path), "/F"], check=True
        )
    if spotify_running():
        subprocess.run(["schtasks", "/Run", "/TN", TASK_NAME], check=True)


def installed_task_xml() -> str | None:
    """None when the task is not installed."""
    result = subprocess.run(
        ["schtasks", "/Query", "/TN", TASK_NAME, "/XML"],
        capture_output=True,
        text=True,
        creationflags=_NO_WINDOW,
    )
    return result.stdout if result.returncode == 0 else None


def task_drift(installed: str, expected: str) -> list[str]:
    """What an installed task does differently from the current code's: an old install keeps
    running an old command after the code moves on. Paths are left out, since a worktree's
    differ from the checkout the task was installed from."""
    ns = {"t": "http://schemas.microsoft.com/windows/2004/02/mit/task"}

    def facts(xml: str) -> dict[str, str]:
        root = ET.fromstring(xml.split("?>", 1)[1])
        return {
            "arguments": root.findtext("t:Actions/t:Exec/t:Arguments", "", ns),
            "triggers": " ".join(
                sorted(child.tag.split("}")[1] for child in root.findall("t:Triggers/*", ns))
            ),
            "repeat": root.findtext(".//t:Repetition/t:Interval", "", ns),
        }

    have, want = facts(installed), facts(expected)
    return [
        f"{key}: installed {have[key]!r}, code wants {want[key]!r}"
        for key in want
        if have[key] != want[key]
    ]
