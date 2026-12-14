"""When each character of a Spotify lyric line is sung, from NetEase Cloud Music's word-timed lyrics.

NetEase's lyric endpoints are unofficial and may stop working; callers fall back
to Spotify's line timing.
"""

from __future__ import annotations

import json
import re
import statistics
import threading
import unicodedata
import urllib.parse
import urllib.request
from collections.abc import Callable
from dataclasses import asdict, dataclass
from difflib import SequenceMatcher
from pathlib import Path

from .study import is_hanzi

_HEADERS = {"Referer": "https://music.163.com", "User-Agent": "Mozilla/5.0"}
_LINE = re.compile(r"^\[(\d+),(\d+)\](.*)$")
_PIECE = re.compile(r"\((\d+),(\d+),\d+\)([^(]*)")
_BRACKETS = re.compile(r"[（(\[【].*?[)）\]】]")
_MIN_LINE_MATCH = 0.75
_MIN_ANCHORED = 0.5
_MAX_SPREAD_MS = 1500
_MAX_DURATION_GAP_MS = 6000
_MIN_SONG_MATCH = 0.5
_MAX_DROPPED = 3
_OPENING = "（【["
_CLOSING = "）】]"
_SONG_EDGE = -1


@dataclass(frozen=True)
class TimedLine:
    start: int
    chars: tuple[tuple[str, int], ...]
    # Indexes of characters in brackets: backing vocals, which Spotify's line may leave out.
    asides: frozenset[int] = frozenset()

    @property
    def text(self) -> str:
        return "".join(c for c, _ in self.chars)


@dataclass(frozen=True)
class SongTiming:
    source: str
    lines: list[list[int] | None]
    matched: int
    han_lines: int
    offset_ms: int
    spread_ms: int
    text: list[str]


def parse_yrc(text: str) -> list[TimedLine]:
    """Han characters with start times; a piece covering several characters is spread evenly."""
    lines: list[TimedLine] = []
    for raw in text.splitlines():
        m = _LINE.match(raw.strip())
        if not m:
            continue
        chars: list[tuple[str, int]] = []
        asides: set[int] = set()
        depth = 0
        for start, duration, piece in _PIECE.findall(m.group(3)):
            step = int(duration) / max(sum(is_hanzi(c) for c in piece), 1)
            first = len(chars)
            for c in piece:
                depth += (c in _OPENING) - (c in _CLOSING)
                if is_hanzi(c):
                    if depth > 0:
                        asides.add(len(chars))
                    chars.append((c, int(int(start) + (len(chars) - first) * step)))
        if chars:
            lines.append(
                TimedLine(start=int(m.group(1)), chars=tuple(chars), asides=frozenset(asides))
            )
    return lines


def _han(text: str) -> str:
    return "".join(c for c in text if is_hanzi(c))


def _fill_gaps(times: list[int | None]) -> list[int] | None:
    """Interpolate characters NetEase spells differently between their matched neighbours."""
    known = [(i, t) for i, t in enumerate(times) if t is not None]
    if not known:
        return None
    out: list[int] = []
    for i, t in enumerate(times):
        if t is not None:
            out.append(t)
            continue
        before = max(((j, v) for j, v in known if j < i), default=None)
        after = min(((j, v) for j, v in known if j > i), default=None)
        if before and after:
            out.append(
                before[1] + (after[1] - before[1]) * (i - before[0]) // (after[0] - before[0])
            )
        else:
            out.append((before or after or known[0])[1])
    return out


def _separates(text: str) -> bool:
    return all(c.isspace() or unicodedata.category(c).startswith("P") for c in text)


def _dropped(
    line: str,
    anchors: list[int | None],
    netease: list[tuple[str, int]],
    line_of: list[int],
    blocked: set[int],
    previous: int | None,
    following: int | None,
) -> dict[int, str]:
    """Characters NetEase sings in this line that Spotify left out, keyed by the Han index they go
    before. Taken only from one NetEase line, between matching characters with nothing but spaces
    or punctuation between them in Spotify's line, and at a line's start or end only when the
    neighbouring line's character matches in another NetEase line, so a line NetEase joins lends
    it nothing. ``previous`` and ``following`` are where the Han characters just outside the line
    matched: None when they did not, ``_SONG_EDGE`` when there are none."""
    at = [i for i, c in enumerate(line) if is_hanzi(c)]

    def run(lo: int, hi: int, netease_line: int) -> str:
        if hi <= lo or any(j in blocked or line_of[j] != netease_line for j in range(lo, hi)):
            return ""
        return "".join(netease[j][0] for j in range(lo, hi))

    def apart(a: int, neighbour: int | None) -> bool:
        return neighbour == _SONG_EDGE or (
            neighbour is not None and line_of[neighbour] != line_of[a]
        )

    found: dict[int, str] = {}
    marked = [(k, a) for k, a in enumerate(anchors) if a is not None]
    for (k1, a1), (k2, a2) in zip(marked, marked[1:], strict=False):
        if (
            k2 == k1 + 1
            and _separates(line[at[k1] + 1 : at[k2]])
            and (missing := run(a1 + 1, a2, line_of[a1]))
        ):
            found[k2] = missing
    if marked and marked[-1][0] == len(at) - 1 and _separates(line[at[-1] + 1 :]):
        a = marked[-1][1]
        end = a + 1
        while end < len(netease) and line_of[end] == line_of[a]:
            end += 1
        if apart(a, following) and (missing := run(a + 1, end, line_of[a])):
            found[len(at)] = missing
    if marked and marked[0][0] == 0 and _separates(line[: at[0]]):
        a = marked[0][1]
        begin = a
        while begin > 0 and line_of[begin - 1] == line_of[a]:
            begin -= 1
        if apart(a, previous) and (missing := run(begin, a, line_of[a])):
            found[0] = missing
    return found if sum(map(len, found.values())) <= _MAX_DROPPED else {}


def _insert(line: str, found: dict[int, str]) -> str:
    if not found:
        return line
    last = max(i for i, c in enumerate(line) if is_hanzi(c))
    out: list[str] = []
    k = 0
    for i, c in enumerate(line):
        if is_hanzi(c):
            out.append(found.get(k, ""))
            k += 1
        out.append(c)
        if i == last:
            out.append(found.get(k, ""))
    return "".join(out)


def align(spotify_lines: list[str], starts_ms: list[int], timed: list[TimedLine]) -> SongTiming:
    """Find where each line sits in NetEase's lyrics from runs of two or more matching characters
    across the whole song (so NetEase may break lines differently and a repeated chorus maps to
    the right repeat), fill in characters Spotify dropped, match the line's characters only around
    there, then shift NetEase's clock to Spotify's. A lone shared character is too common to place
    a line by."""
    spotify_text = "".join(_han(line) for line in spotify_lines)
    netease = [char for line in timed for char in line.chars]
    line_of = [i for i, line in enumerate(timed) for _ in line.chars]
    netease_text = "".join(c for c, _ in netease)
    anchor: list[int | None] = [None] * len(spotify_text)
    matcher = SequenceMatcher(None, spotify_text, netease_text, autojunk=False)
    for block in matcher.get_matching_blocks():
        if block.size >= 2:
            for k in range(block.size):
                anchor[block.a + k] = block.b + k
    blocked = {a for a in anchor if a is not None}
    first = 0
    for timed_line in timed:
        blocked.update(first + k for k in timed_line.asides)
        first += len(timed_line.chars)

    raw: list[list[int] | None] = [None] * len(spotify_lines)
    shown = list(spotify_lines)
    offsets: list[int] = []
    han_lines = 0
    cursor = 0
    for i, line in enumerate(spotify_lines):
        spotify_han = _han(line)
        own = anchor[cursor : cursor + len(spotify_han)]
        previous = anchor[cursor - 1] if cursor > 0 else _SONG_EDGE
        cursor += len(spotify_han)
        following = anchor[cursor] if cursor < len(anchor) else _SONG_EDGE
        if not spotify_han:
            continue
        han_lines += 1
        anchors = [a for a in own if a is not None]
        if len(anchors) < len(spotify_han) * _MIN_ANCHORED:
            continue
        repaired = _insert(
            line, _dropped(line, own, netease, line_of, blocked, previous, following)
        )
        text = _han(repaired)
        start = max(0, min(anchors) - len(text))
        window = netease[start : max(anchors) + len(text) + 1]
        times: list[int | None] = [None] * len(text)
        local = SequenceMatcher(None, text, "".join(c for c, _ in window), autojunk=False)
        for block in local.get_matching_blocks():
            for k in range(block.size):
                times[block.a + k] = window[block.b + k][1]
        if sum(t is not None for t in times) < len(text) * _MIN_LINE_MATCH:
            continue
        filled = _fill_gaps(times)
        if filled:
            raw[i] = filled
            shown[i] = repaired
            offsets.append(starts_ms[i] - filled[0])
    if not offsets:
        return SongTiming(
            "netease", [None] * len(spotify_lines), 0, han_lines, 0, 0, list(spotify_lines)
        )
    offset = int(statistics.median(offsets))
    spread = int(statistics.median(abs(o - offset) for o in offsets))
    lines = [[t + offset for t in times] if times else None for times in raw]
    return SongTiming("netease", lines, len(offsets), han_lines, offset, spread, shown)


def _clean_title(title: str) -> str:
    return _BRACKETS.sub("", title).split(" - ")[0].strip()


def _get_json(url: str) -> dict:
    request = urllib.request.Request(url, headers=_HEADERS)
    with urllib.request.urlopen(request, timeout=10) as response:
        return json.loads(response.read().decode("utf-8"))


def find_song(
    title: str, artist: str, duration_ms: int, get: Callable[[str], dict] = _get_json
) -> int | None:
    """Search by title alone first: Spotify often gives an English artist name NetEase doesn't use."""
    wanted = _han(_clean_title(title)) or _clean_title(title).lower()
    for query in (_clean_title(title), f"{_clean_title(title)} {artist}"):
        url = f"https://music.163.com/api/search/get?s={urllib.parse.quote(query)}&type=1&limit=20"
        songs = (get(url).get("result") or {}).get("songs") or []
        for song in songs:
            name = _han(_clean_title(song.get("name", ""))) or song.get("name", "").lower()
            close = abs(int(song.get("duration") or 0) - duration_ms) <= _MAX_DURATION_GAP_MS
            if SequenceMatcher(None, wanted, name).ratio() >= 0.6 and (close or not duration_ms):
                return int(song["id"])
    return None


def fetch_yrc(song_id: int, get: Callable[[str], dict] = _get_json) -> str:
    data = get(f"https://music.163.com/api/song/lyric/v1?id={song_id}&lv=1&yv=1")
    return ((data.get("yrc") or {}).get("lyric")) or ""


def song_timing(
    title: str,
    artist: str,
    duration_ms: int,
    lines: list[str],
    starts_ms: list[int],
    get: Callable[[str], dict] = _get_json,
) -> SongTiming | None:
    """None when NetEase has no word timing for the song or its clock disagrees with Spotify's."""
    song_id = find_song(title, artist, duration_ms, get)
    if song_id is None:
        return None
    timed = parse_yrc(fetch_yrc(song_id, get))
    if not timed:
        return None
    result = align(lines, starts_ms, timed)
    # A different version (live, remix, cover) matches only a few lines.
    if (
        result.han_lines == 0
        or result.matched < result.han_lines * _MIN_SONG_MATCH
        or result.spread_ms > _MAX_SPREAD_MS
    ):
        return None
    return result


# The playing song and the playlist check can ask for the same song at once.
_LOOKUP = threading.Lock()


def cached_song_timing(
    cache_dir: Path,
    key: str,
    title: str,
    artist: str,
    duration_ms: int,
    lines: list[str],
    starts_ms: list[int],
) -> dict[str, object]:
    # v2 added the filled-in text; earlier files hold only times.
    path = cache_dir / f"timing-v2-{key}.json"
    with _LOOKUP:
        if path.exists():
            return json.loads(path.read_text(encoding="utf-8")) or {"source": None}
        found = song_timing(title, artist, duration_ms, lines, starts_ms)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(asdict(found) if found else None), encoding="utf-8")
        _record_coverage(cache_dir / "coverage.jsonl", title, artist, lines, found)
    return asdict(found) if found else {"source": None}


def _record_coverage(
    path: Path, title: str, artist: str, lines: list[str], found: SongTiming | None
) -> None:
    """One line per song: how much of it NetEase timed, and how far its clock sat from Spotify's."""
    entry = {
        "title": title,
        "artist": artist,
        "han_lines": sum(1 for line in lines if any(is_hanzi(c) for c in line)),
        "matched": found.matched if found else 0,
        "offset_ms": found.offset_ms if found else None,
        "spread_ms": found.spread_ms if found else None,
    }
    with path.open("a", encoding="utf-8") as log:
        log.write(json.dumps(entry, ensure_ascii=False) + "\n")
