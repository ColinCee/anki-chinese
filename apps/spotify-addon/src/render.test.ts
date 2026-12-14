// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { fakeLyricsPage, loadSong } from "./lyrics-page.fixture";
import { englishOn, highlightSung, renderAll, toggleEnglish } from "./render";
import { setSong } from "./song";

const chorus = ["夜里的风", "吹过安静的街", "夜里的风", "回到原地", "夜里的风"];

function drawnLines(): number[] {
	return [...document.querySelectorAll<HTMLElement>(".sl-line")].map((b) =>
		Number(b.dataset.line),
	);
}

describe("renderAll", () => {
	it("draws a repeated chorus line as its own copy when Spotify adds rows above", () => {
		loadSong(chorus);
		fakeLyricsPage(["♪", "♪", ...chorus]);
		renderAll();
		expect(drawnLines()).toEqual([0, 1, 2, 3, 4]);
	});

	it("shows English on every line, not just one", () => {
		loadSong(chorus);
		fakeLyricsPage(chorus);
		renderAll();
		if (!englishOn) toggleEnglish();
		const hidden = [...document.querySelectorAll<HTMLElement>(".sl-en")].filter(
			(e) => e.hidden,
		);
		expect(hidden).toHaveLength(0);
		toggleEnglish();
	});

	it("draws and highlights the characters NetEase filled in on the row Spotify shows without them", () => {
		vi.stubGlobal("Spicetify", { Player: { getProgress: () => 250 } });
		const current = loadSong(["夜里风", "回到原地"]);
		current.shown = ["夜里的风", "回到原地"];
		current.words = current.shown.map((line) =>
			[...line].map((char) => ({
				text: char,
				pinyin: "x",
				chars: [{ char, pinyin: "x", gloss: "" }],
			})),
		);
		current.charTimes = [[0, 100, 200, 300], null];
		fakeLyricsPage(["夜里风", "回到原地"]);
		renderAll();
		highlightSung();
		const chars = [
			...document.querySelectorAll<HTMLElement>(
				'.sl-line[data-line="0"] .sl-c',
			),
		];
		expect(chars.map((c) => c.textContent).join("")).toBe("夜里的风");
		expect(chars.filter((c) => c.classList.contains("sl-sung"))).toHaveLength(
			3,
		);
		vi.unstubAllGlobals();
	});
});

describe("German lines", () => {
	it("highlights whole words, shows base forms, and keeps punctuation", () => {
		const line = "Ich rufe dich an, Liebling!";
		const word = (text: string, base = "", lemma = "") => ({
			text,
			pinyin: base,
			chars: lemma ? [{ char: lemma, pinyin: "A1", gloss: "" }] : [],
		});
		setSong({
			uri: "spotify:track:de",
			lang: "de",
			lines: [line],
			starts: [0],
			words: [
				[
					word("Ich"),
					word("rufe", "anrufen", "anrufen"),
					word("dich"),
					word("an", "anrufen", "anrufen"),
					word("Liebling", "", "Liebling"),
				],
			],
			unknown: new Set(["Liebling"]),
			notInDeck: new Set(),
			translationStatus: "not-asked",
		});
		fakeLyricsPage([line]);
		renderAll();
		const box = document.querySelector<HTMLElement>(".sl-line");
		const units = [...(box?.querySelectorAll<HTMLElement>(".sl-c") ?? [])];
		expect(units.map((u) => u.textContent)).toEqual([
			"Ich",
			"rufe",
			"dich",
			"an",
			"Liebling",
		]);
		expect(units.map((u) => u.dataset.py)).toEqual([
			"",
			"anrufen",
			"",
			"anrufen",
			"",
		]);
		expect(units.filter((u) => u.classList.contains("sl-new"))).toHaveLength(1);
		// The comma follows "an" in its phrase, so it never wraps onto the next row alone.
		const phrases = [...(box?.querySelectorAll(".sl-phrase") ?? [])];
		expect(phrases.map((p) => p.textContent)).toContain("an,");
		expect(phrases.at(-1)?.textContent).toContain("Liebling!");
	});
});
