import re
from collections import Counter, defaultdict

import pytest

from anki_chinese.config import CANONICAL_SOURCE_PATH
from anki_chinese.notes.source import CharacterSourceStore

HANZI = re.compile(r"[\u4e00-\u9fff]")
PINYIN_SPLIT = re.compile(r"[/,;，、\s]+")
PINYIN_TOKEN = re.compile(r"[a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü]+")
TONE_STRIP = str.maketrans(
    "āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ",
    "aaaaeeeeiiiioooouuuuvvvv",
)


@pytest.fixture(scope="module")
def notes():
    return CharacterSourceStore(CANONICAL_SOURCE_PATH).load()


@pytest.fixture(scope="module")
def sentences(notes) -> dict[str, str]:
    return {note.hanzi: "".join(HANZI.findall(note.sentence)) for note in notes}


def _bigrams(text: str) -> frozenset[str]:
    return frozenset(text[i : i + 2] for i in range(len(text) - 1))


def test_each_sentence_shows_its_character(sentences: dict[str, str]) -> None:
    assert [hanzi for hanzi, text in sentences.items() if hanzi not in text] == []


def test_no_sentence_repeats(sentences: dict[str, str]) -> None:
    counts = Counter(sentences.values())
    assert {text: n for text, n in counts.items() if n > 1} == {}


def test_no_two_sentences_differ_by_a_word(sentences: dict[str, str]) -> None:
    keys = list(sentences)
    grams = [_bigrams(sentences[key]) for key in keys]
    holders: defaultdict[str, set[int]] = defaultdict(set)
    for index, gram_set in enumerate(grams):
        for gram in gram_set:
            holders[gram].add(index)
    pairs = []
    for index, gram_set in enumerate(grams):
        shared = Counter(other for gram in gram_set for other in holders[gram] if other > index)
        for other, overlap in shared.items():
            if overlap / len(gram_set | grams[other]) >= 0.45:
                pairs.append((sentences[keys[index]], sentences[keys[other]]))
    assert pairs == []


def test_no_opening_is_overused(sentences: dict[str, str]) -> None:
    cap = len(sentences) // 100
    openings = Counter(text[:3] for text in sentences.values())
    assert {opening: n for opening, n in openings.items() if n > cap} == {}


def test_at_most_a_third_start_with_wo(sentences: dict[str, str]) -> None:
    starting = sum(text.startswith("我") for text in sentences.values())
    assert starting <= len(sentences) / 3


def test_each_sentence_matches_card_pinyin(notes) -> None:
    mismatches = []
    for note in notes:
        readings = [r for r in PINYIN_SPLIT.split(note.pinyin.strip().lower()) if r]
        sent_py = note.sentence_pinyin.lower()
        if not readings or any(r in sent_py for r in readings):
            continue
        neutrals = [r.replace("ü", "v").translate(TONE_STRIP) for r in readings]
        tokens = set(PINYIN_TOKEN.findall(sent_py))
        if not any(token.endswith(n) for token in tokens for n in neutrals):
            mismatches.append((note.hanzi, note.pinyin, note.sentence, note.sentence_pinyin))
    assert mismatches == []
