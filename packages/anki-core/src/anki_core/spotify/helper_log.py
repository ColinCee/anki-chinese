"""The helper's log file under pythonw, which has no console: timestamped, kept across restarts,
and saying how the last run ended."""

from __future__ import annotations

import io
import os
import sys
import threading
from datetime import datetime
from pathlib import Path
from typing import TextIO

LIMIT_BYTES = 2_000_000
START_MARK = "helper started: "
EXIT_MARK = "helper exited: "


class TimestampedLog(io.TextIOBase):
    """Prefixes every line, tracebacks included, with the time it was written. Each thread's
    lines are written whole, since `print` sends the text and its newline separately."""

    def __init__(self, file: TextIO) -> None:
        self._file = file
        self._lock = threading.Lock()
        self._pending = threading.local()

    def writable(self) -> bool:
        return True

    def write(self, text: str) -> int:
        # Click probes with `write(b"")`; accepting it would make Click send bytes from then on.
        if not isinstance(text, str):
            raise TypeError(f"write() argument must be str, not {type(text).__name__}")
        lines = (getattr(self._pending, "text", "") + text).splitlines(keepends=True)
        self._pending.text = lines.pop() if lines and not lines[-1].endswith("\n") else ""
        if lines:
            stamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S ")
            with self._lock:
                self._file.write("".join(stamp + line for line in lines))
                self._file.flush()
        return len(text)

    def flush(self) -> None:
        self._file.flush()

    def fileno(self) -> int:
        return self._file.fileno()


def last_run_ended_cleanly(path: Path) -> bool | None:
    """Whether the last run that started also logged its exit; None when no run is logged."""
    if not path.exists():
        return None
    with path.open("rb") as file:
        file.seek(max(0, path.stat().st_size - 65536))
        tail = file.read().decode("utf-8", errors="replace").splitlines()
    for line in reversed(tail):
        if EXIT_MARK in line:
            return True
        if START_MARK in line:
            return False
    return None


def open_helper_log(path: Path) -> TimestampedLog:
    path.parent.mkdir(parents=True, exist_ok=True)
    clean = last_run_ended_cleanly(path)
    if path.exists() and path.stat().st_size > LIMIT_BYTES:
        path.replace(path.with_suffix(".1.log"))
    log = TimestampedLog(path.open("a", encoding="utf-8", buffering=1))
    if clean is False:
        log.write(
            "previous helper run ended without exiting (killed from outside, or crashed): "
            "its last line, here or in spotify_helper.1.log, is when it was last alive\n"
        )
    log.write(f"{START_MARK}pid {os.getpid()}, {' '.join(sys.argv[1:])}\n")
    return log
