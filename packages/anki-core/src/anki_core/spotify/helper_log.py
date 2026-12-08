"""The helper's log file under pythonw, which has no console: timestamped, kept across restarts,
and saying how each run ended."""

from __future__ import annotations

import contextlib
import faulthandler
import io
import os
import re
import sys
import threading
from datetime import datetime
from pathlib import Path
from typing import TextIO

LIMIT_BYTES = 2_000_000
START_MARK = "helper started: pid "
EXIT_MARK = "helper exited: pid "


class TimestampedLog(io.TextIOBase):
    """Prefixes every line, tracebacks included, with the time it was written. Each thread's
    lines are written whole, since `print` sends the text and its newline separately."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self._file: TextIO = path.open("a", encoding="utf-8", buffering=1)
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


def log_to_file(path: Path) -> TimestampedLog:
    """Called before the command line is parsed, so a bad command or import is logged too."""
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists() and path.stat().st_size > LIMIT_BYTES:
        # Another helper holding it open blocks the rename on Windows; rotate next time.
        with contextlib.suppress(OSError):
            path.replace(path.with_suffix(".1.log"))
    log = TimestampedLog(path)
    sys.stdout = sys.stderr = log
    # A hard crash (access violation, stack overflow) never reaches Python's error printing.
    faulthandler.enable(log)
    return log


def runs_without_exit(path: Path) -> list[str]:
    """Pids of recent runs that logged their start but never their exit."""
    if not path.exists():
        return []
    with path.open("rb") as file:
        file.seek(max(0, path.stat().st_size - 262_144))
        tail = file.read().decode("utf-8", errors="replace")
    started = re.findall(re.escape(START_MARK) + r"(\d+)", tail)
    exited = set(re.findall(re.escape(EXIT_MARK) + r"(\d+)", tail))
    return [pid for pid in started if pid not in exited]


def log_start() -> None:
    if isinstance(sys.stderr, TimestampedLog):
        for pid in runs_without_exit(sys.stderr.path):
            # Logged as its exit so it is reported once.
            print(
                f"{EXIT_MARK}{pid}, not by itself: killed from outside or crashed hard, "
                "within 10 minutes of its last line",
                file=sys.stderr,
            )
    print(f"{START_MARK}{os.getpid()}, {' '.join(sys.argv[1:])}", file=sys.stderr, flush=True)


def log_exit(how: str) -> None:
    print(f"{EXIT_MARK}{os.getpid()}, {how}", file=sys.stderr, flush=True)
