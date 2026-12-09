import re
from collections import Counter, defaultdict

import pytest

from anki_chinese.config import CANONICAL_SOURCE_PATH
from anki_chinese.notes.source import CharacterSourceStore

HANZI = re.compile(r"[\u4e00-\u9fff]")


@pytest.fixture(scope="module")
def sentences() -> dict[str, str]:
    notes = CharacterSourceStore(CANONICAL_SOURCE_PATH).load()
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
            if overlap / len(gram_set | grams[other]) >= 0.6:
                pairs.append((sentences[keys[index]], sentences[keys[other]]))
    assert pairs == []


def test_no_opening_is_overused(sentences: dict[str, str]) -> None:
    cap = len(sentences) // 100
    openings = Counter(text[:3] for text in sentences.values())
    assert {opening: n for opening, n in openings.items() if n > cap} == {}


def test_at_most_a_third_start_with_wo(sentences: dict[str, str]) -> None:
    starting = sum(text.startswith("我") for text in sentences.values())
    assert starting <= len(sentences) / 3
