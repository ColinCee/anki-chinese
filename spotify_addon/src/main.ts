import * as OpenCC from "opencc-js/t2cn";
import {
	charSpans,
	charStartTimes,
	currentLineIndex,
	type LineTranslation,
	learnMessage,
	lineIndexFor,
	lineStarts,
	phraseGroups,
	type Recall,
	recallLabel,
	singingPace,
	sungCount,
	syllables,
	type WordInfo,
} from "./lines";

const HELPER = "http://127.0.0.1:8791";
const LYRIC_SCOPE = '[data-testid*="lyric" i], [class*="lyric" i]';
const LINE_TEXT = ".lyrics-lyricsContent-text";
const OURS = ".sl-line, .sl-panel";
const HAN = /[㐀-鿿]/;
const toSimplified = OpenCC.Converter({ from: "tw", to: "cn" });

interface Song {
	uri: string;
	lines: string[];
	starts: number[];
	key?: string;
	words?: WordInfo[][];
	unknown: Set<string>;
	translation?: LineTranslation[];
	translationFailed: boolean;
	charTimes?: (number[] | null)[];
	timedLines?: number;
	hanzi?: number;
}

interface LyricsResponse {
	lyrics?: { lines?: { words?: string; startTimeMs?: string }[] };
}

let song: Song | null = null;
let panel: HTMLDivElement | null = null;
let panelFor: { line: number; word: number } | null = null;
let warnedHelper = false;
const rendered = new Set<HTMLElement>();
const pending = new Set<HTMLElement>();

function addStyles(): void {
	const style = document.createElement("style");
	style.textContent = `
@font-face {
  font-family: "SimplifiedLyricsHan";
  src: local("Microsoft YaHei UI"), local("Microsoft YaHei");
  font-weight: 100 900;
  unicode-range: U+3000-303F, U+3400-9FFF, U+FF00-FFEF;
}
@property --sl-fs { syntax: "<length>"; inherits: true; initial-value: 16px; }
/* Spotify animates every style change on the line text, so the size comes from its unanimated wrapper. */
:has(> .sl-hidden-text) { --sl-fs: 1em; }
.sl-hidden-text { font-size: 0 !important; }
.sl-line { font-size: var(--sl-fs); text-wrap: balance; line-height: 1.2; }
.sl-pinyin-on .sl-line { padding-top: 0.45em; line-height: 1.65; }
.sl-pinyin-on .sl-c { position: relative; }
.sl-pinyin-on .sl-c::before { content: attr(data-py); position: absolute; left: 50%; bottom: 100%;
  transform: translateX(-50%); font-size: 0.34em; font-weight: 400; line-height: 1; white-space: nowrap; opacity: 0.8; }
.sl-word { cursor: pointer; border-radius: 4px; display: inline-block; white-space: nowrap; margin-right: 0.22em; }
.sl-phrase { display: inline-block; margin-right: 0.6em; }
.sl-word:hover { background: rgba(255, 255, 255, 0.14); }
.sl-new { box-shadow: inset 0 -0.09em 0 #f5a623; }
.sl-c { transition: color 0.1s; }
.sl-line.sl-active .sl-c.sl-sung { color: #1ed760; }
.sl-eye { cursor: pointer; font-size: 0.4em; font-weight: 500; vertical-align: middle; opacity: 0.45;
  border: 1px solid currentColor; border-radius: 4px; padding: 0 0.3em; margin-left: 0.3em; }
.sl-eye:hover { opacity: 0.9; }
.sl-en { font-size: 0.5em; font-weight: 400; opacity: 0.85; margin-top: 0.15em; }
.sl-note { font-size: 0.85em; opacity: 0.75; }
.sl-panel { position: fixed; z-index: 10000; max-width: 320px; background: #282828; color: #fff;
  border-radius: 8px; padding: 12px 14px; font: 14px/1.5 sans-serif; box-shadow: 0 8px 24px rgba(0,0,0,.5); }
.sl-panel-word { font-size: 24px; font-weight: 600; font-family: "SimplifiedLyricsHan", sans-serif; }
.sl-panel-pinyin { color: #b3b3b3; margin-left: 8px; font-size: 15px; }
.sl-panel-row { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
.sl-panel-char { font-size: 18px; font-family: "SimplifiedLyricsHan", sans-serif; }
.sl-panel-muted { color: #b3b3b3; }
.sl-panel .sl-play { margin-left: 6px; background: none; color: #fff; border: 1px solid #727272; border-radius: 50%;
  width: 22px; height: 22px; padding: 0; font-size: 10px; cursor: pointer; vertical-align: middle; }
.sl-panel .sl-play:hover { border-color: #fff; }
.sl-recall { font: 12px ui-monospace, Consolas, monospace; white-space: nowrap; }
.sl-panel button[data-action=learn] { margin-left: auto; background: #f5a623; color: #000; border: 0; border-radius: 12px;
  padding: 2px 10px; font: 600 12px sans-serif; cursor: pointer; }
.sl-info { position: fixed; z-index: 9999; width: 200px; padding: 10px 12px; border-radius: 8px;
  background: rgba(0, 0, 0, 0.55); color: #fff; font: 12px/1.4 sans-serif; pointer-events: none;
  transition: opacity 0.15s; }
.sl-info[hidden] { display: block; opacity: 0; }
.sl-info-compact:not(:hover) { width: 24px; height: 24px; padding: 0; border-radius: 50%;
  display: grid; place-items: center; font-weight: 700; }
.sl-info-compact:not(:hover)::before { content: "i"; }
.sl-info-compact:not(:hover) > * { display: none; }
.sl-info-compact { pointer-events: auto; }
.sl-info-row { display: flex; justify-content: space-between; gap: 8px; }
.sl-info-row + .sl-info-row { margin-top: 4px; }
.sl-info-label { color: #b3b3b3; }
.sl-info-value { font-family: ui-monospace, Consolas, monospace; text-align: right; }
.sl-info-hints { margin-top: 8px; padding-top: 6px; border-top: 1px solid rgba(255,255,255,0.15); color: #b3b3b3; }
.sl-good { color: #1ed760; }
.sl-unsure { color: #f5a623; }
.sl-bad { color: #ff6b6b; }
@media (prefers-reduced-motion: reduce) { .sl-info, .sl-c { transition: none; } }`;
	document.head.appendChild(style);
}

function useHanFont(el: HTMLElement): void {
	if (el.dataset.simplifiedFont) return;
	el.dataset.simplifiedFont = "1";
	el.lang = "zh-CN";
	el.style.fontFamily = `"SimplifiedLyricsHan", ${getComputedStyle(el).fontFamily}`;
}

function convertNode(node: Node): void {
	const text = node.nodeValue;
	const parent = node.parentElement;
	if (!text || !HAN.test(text) || !parent || parent.closest(OURS)) return;
	if (!parent.closest(LYRIC_SCOPE)) return;
	useHanFont(parent);
	const simplified = toSimplified(text);
	if (simplified !== text) node.nodeValue = simplified;
}

function convertTree(root: Node): void {
	if (root.nodeType === Node.TEXT_NODE) {
		convertNode(root);
		return;
	}
	if (!(root instanceof Element) || root.closest(OURS)) return;
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	while (walker.nextNode()) convertNode(walker.currentNode);
}

function reactText(el: HTMLElement): string {
	return [...el.childNodes]
		.filter((n) => n.nodeType === Node.TEXT_NODE)
		.map((n) => n.nodeValue ?? "")
		.join("");
}

function lineIndexOf(el: HTMLElement, current: Song): number {
	const wrapper = el.parentElement;
	const container = wrapper?.parentElement;
	if (!wrapper || !container) return -1;
	const shown = [...container.children].filter((c) =>
		c.querySelector(LINE_TEXT),
	);
	return lineIndexFor(
		reactText(el),
		shown.indexOf(wrapper),
		shown.length,
		current.lines,
	);
}

function englishText(
	current: Song,
	line: number,
): { en: string; note: string } {
	if (current.translation) {
		const t = current.translation[line];
		return { en: t?.en || "(no translation)", note: t?.note ?? "" };
	}
	return {
		en: current.translationFailed ? "Translation unavailable" : "Translating…",
		note: "",
	};
}

function fillEnglish(box: HTMLElement, current: Song, line: number): void {
	const { en, note } = englishText(current, line);
	box.replaceChildren(document.createTextNode(en));
	if (note) {
		const n = document.createElement("div");
		n.className = "sl-note";
		n.textContent = note;
		box.appendChild(n);
	}
	box.hidden = !englishOn;
}

function unrender(el: HTMLElement): void {
	el.querySelector(":scope > .sl-line")?.remove();
	el.classList.remove("sl-hidden-text");
	rendered.delete(el);
}

const renderMisses = new Map<string, number>();

function missed(reason: string): void {
	renderMisses.set(reason, (renderMisses.get(reason) ?? 0) + 1);
}

function render(el: HTMLElement): void {
	const current = song;
	unrender(el);
	if (!current?.words) {
		missed("no words yet");
		return;
	}
	if (!el.isConnected) {
		missed("detached");
		return;
	}
	const line = lineIndexOf(el, current);
	const words = current.words[line];
	if (line < 0) {
		missed("no matching line");
		return;
	}
	if (!words?.length || !HAN.test(current.lines[line] ?? "")) return;
	renderMisses.set("drawn", (renderMisses.get("drawn") ?? 0) + 1);

	const box = document.createElement("div");
	box.className = "sl-line";
	box.dataset.line = String(line);
	let hanIndex = 0;
	const groups = phraseGroups(current.lines[line] ?? "", words);
	const phrases = groups.map(() => {
		const phrase = document.createElement("span");
		phrase.className = "sl-phrase";
		box.appendChild(phrase);
		return phrase;
	});
	const phraseOf = new Map<number, HTMLElement>();
	groups.forEach((group, g) => {
		for (const i of group) phraseOf.set(i, phrases[g] as HTMLElement);
	});
	words.forEach((word, i) => {
		const span = document.createElement("span");
		span.className = "sl-word";
		span.dataset.line = String(line);
		span.dataset.word = String(i);
		const readings = syllables(word);
		let k = 0;
		for (const c of charSpans(word, current.unknown)) {
			const ch = document.createElement("span");
			ch.textContent = c.char;
			if (HAN.test(c.char)) {
				ch.classList.add("sl-c");
				ch.dataset.py = readings[k++] ?? "";
				ch.dataset.i = String(hanIndex++);
			}
			if (c.isNew) ch.classList.add("sl-new");
			span.appendChild(ch);
		}
		(phraseOf.get(i) ?? box).appendChild(span);
	});
	const eye = document.createElement("span");
	eye.className = "sl-eye";
	eye.dataset.line = String(line);
	eye.textContent = "EN";
	eye.title = "Show English (E)";
	(phrases.at(-1) ?? box).appendChild(eye);
	const english = document.createElement("div");
	english.className = "sl-en";
	fillEnglish(english, current, line);
	box.appendChild(english);

	el.appendChild(box);
	el.classList.add("sl-hidden-text");
	rendered.add(el);
}

/** Spotify sometimes swaps lyric elements without a change the observer catches; draw any it left bare. */
function drawMissing(): void {
	if (!song?.words) return;
	for (const el of document.querySelectorAll<HTMLElement>(LINE_TEXT)) {
		if (!el.querySelector(":scope > .sl-line") && HAN.test(reactText(el))) {
			missed("redrawn");
			render(el);
		}
	}
}

function renderAll(): void {
	for (const el of [...rendered]) unrender(el);
	for (const el of document.querySelectorAll<HTMLElement>(LINE_TEXT))
		render(el);
}

function refreshEnglish(): void {
	if (!song) return;
	for (const box of document.querySelectorAll<HTMLElement>(".sl-line .sl-en")) {
		const line = Number(box.parentElement?.dataset.line);
		fillEnglish(box, song, line);
	}
}

let englishOn = false;

/** Pinyin and English make lines taller; keep the line being sung where it was on screen. */
function keepPlace(change: () => void): number {
	const view = lyricsView();
	const lines = fullViewLines();
	const viewTop = view?.getBoundingClientRect().top ?? 0;
	const anchor =
		lines.find((b) => b.classList.contains("sl-active")) ??
		lines.find((b) => b.getBoundingClientRect().top >= viewTop);
	const before = anchor?.getBoundingClientRect().top;
	change();
	if (!view || !anchor || before === undefined) return 0;
	view.scrollTop += anchor.getBoundingClientRect().top - before;
	return Math.round(anchor.getBoundingClientRect().top - before);
}

function toggleEnglish(): number {
	return keepPlace(() => {
		englishOn = !englishOn;
		refreshEnglish();
	});
}

function togglePinyin(): number {
	return keepPlace(() => document.body.classList.toggle("sl-pinyin-on"));
}

function schedule(el: HTMLElement): void {
	if (pending.size === 0) {
		requestAnimationFrame(() => {
			for (const p of pending) render(p);
			pending.clear();
		});
	}
	pending.add(el);
}

function lineTextFor(node: Node): HTMLElement | null {
	const el = node instanceof Element ? node : node.parentElement;
	if (!el || el.closest(OURS)) return null;
	return el.closest<HTMLElement>(LINE_TEXT);
}

function onMutations(mutations: MutationRecord[]): void {
	for (const m of mutations) {
		if (m.type === "characterData") {
			convertNode(m.target);
			const el = lineTextFor(m.target);
			if (el && song?.words) schedule(el);
			continue;
		}
		for (const node of m.addedNodes) {
			if (node instanceof Element && node.closest(OURS)) continue;
			convertTree(node);
			if (!song?.words) continue;
			const own = lineTextFor(node);
			if (own) schedule(own);
			if (node instanceof Element) {
				for (const el of node.querySelectorAll<HTMLElement>(LINE_TEXT))
					schedule(el);
			}
		}
	}
}

function closePanel(): void {
	panel?.remove();
	panel = null;
	panelFor = null;
}

function div(className: string, text = ""): HTMLDivElement {
	const d = document.createElement("div");
	d.className = className;
	d.textContent = text;
	return d;
}

const recalls = new Map<string, Recall>();
// Anki answers each lookup with a dozen searches, so a character is asked about once per session.
const lookedUp = new Set<string>();
let recallsLoaded = false;

function playButton(text: string, pinyin: string): HTMLButtonElement {
	const b = document.createElement("button");
	b.className = "sl-play";
	b.dataset.action = "play";
	b.dataset.text = text;
	b.dataset.pinyin = pinyin;
	b.textContent = "▶";
	b.title = "Hear it";
	return b;
}

const DUCKED_VOLUME = 0.2;

async function playSound(text: string, pinyin: string): Promise<void> {
	const res = await fetch(`${HELPER}/api/sound`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ text, pinyin }),
	});
	if (!res.ok) {
		Spicetify.showNotification(`No recording of ${text}`);
		return;
	}
	const url = URL.createObjectURL(await res.blob());
	const audio = new Audio(url);
	const volume = Spicetify.Player.getVolume();
	Spicetify.Player.setVolume(Math.min(volume, DUCKED_VOLUME));
	const restore = () => {
		Spicetify.Player.setVolume(volume);
		URL.revokeObjectURL(url);
	};
	audio.addEventListener("ended", restore);
	audio.addEventListener("error", restore);
	await audio.play().catch(restore);
}

async function loadRecalls(text: string): Promise<void> {
	const chars = [...text]
		.filter((c) => HAN.test(c) && !lookedUp.has(c))
		.join("");
	if (!chars) {
		recallsLoaded = true;
		return;
	}
	recallsLoaded = false;
	try {
		const found = await post<Record<string, Recall>>("/api/memory", { chars });
		for (const [c, r] of Object.entries(found)) recalls.set(c, r);
		for (const c of chars) lookedUp.add(c);
	} catch {
		// Anki closed: the panel just leaves recall out.
	}
	recallsLoaded = true;
	fillPanel();
}

function fillPanel(): void {
	if (!panel || !panelFor || !song?.words) return;
	const word = song.words[panelFor.line]?.[panelFor.word];
	if (!word) {
		closePanel();
		return;
	}
	const meaning = song.translation?.[panelFor.line]?.meanings[panelFor.word];
	const head = div("");
	const w = document.createElement("span");
	w.className = "sl-panel-word";
	w.textContent = word.text;
	const p = document.createElement("span");
	p.className = "sl-panel-pinyin";
	p.textContent = word.pinyin;
	head.append(w, p, playButton(word.text, word.pinyin));
	const inLine = div(
		"",
		meaning
			? `In this line: ${meaning}`
			: song.translationFailed
				? ""
				: "Meaning in this line is coming…",
	);
	panel.replaceChildren(head, inLine);
	for (const c of word.chars) {
		const row = div("sl-panel-row");
		const ch = document.createElement("span");
		ch.className = "sl-panel-char";
		ch.textContent = c.char;
		const [label, verdict] = recallLabel(recalls.get(c.char));
		row.append(
			ch,
			playButton(c.char, c.pinyin),
			div("sl-panel-muted", [c.pinyin, c.gloss].filter(Boolean).join("  ")),
			div(
				`sl-recall ${verdict ? `sl-${verdict}` : "sl-panel-muted"}`,
				recalls.has(c.char) || recallsLoaded ? label : "",
			),
		);
		if (song.unknown.has(c.char)) {
			const button = document.createElement("button");
			button.dataset.action = "learn";
			button.dataset.char = c.char;
			button.textContent = "Start learning";
			row.appendChild(button);
		}
		panel.appendChild(row);
	}
}

function openPanel(line: number, word: number, anchor: DOMRect): void {
	closePanel();
	panel = document.createElement("div");
	panel.className = "sl-panel";
	panelFor = { line, word };
	document.body.appendChild(panel);
	const text = song?.words?.[line]?.[word]?.text ?? "";
	fillPanel();
	void loadRecalls(text);
	const width = panel.offsetWidth;
	const height = panel.offsetHeight;
	const below = anchor.bottom + 8 + height < innerHeight;
	panel.style.left = `${Math.max(8, Math.min(anchor.left, innerWidth - width - 8))}px`;
	panel.style.top = `${below ? anchor.bottom + 8 : Math.max(8, anchor.top - height - 8)}px`;
}

async function post<T>(path: string, body: unknown): Promise<T> {
	const res = await fetch(HELPER + path, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
	const data = await res.json();
	if (!res.ok) throw new Error(data?.error ?? `helper returned ${res.status}`);
	return data as T;
}

async function learn(char: string): Promise<void> {
	try {
		const { outcome } = await post<{ outcome: string }>("/api/learn", { char });
		if (outcome === "started" || outcome === "already")
			song?.unknown.delete(char);
		lookedUp.delete(char);
		recalls.delete(char);
		Spicetify.showNotification(learnMessage(char, outcome));
		renderAll();
		fillPanel();
	} catch (error) {
		Spicetify.showNotification(
			`Couldn't start ${char}: ${(error as Error).message}`,
		);
	}
}

const CAPTURED = [
	"pointerdown",
	"pointerup",
	"mousedown",
	"mouseup",
	"click",
	"dblclick",
];

const DOUBLE_CLICK_MS = 250;
let panelTimer = 0;

function jumpTo(line: number): void {
	const start = song?.starts[line];
	if (start === undefined) return;
	Spicetify.Player.seek(start);
	report(`jumped to line ${line}`);
}

function onCapturedEvent(event: Event): void {
	const target = event.target instanceof Element ? event.target : null;
	const hit = target?.closest<HTMLElement>(".sl-word, .sl-eye, .sl-panel");
	if (!hit) {
		if (event.type === "click" && panel) closePanel();
		return;
	}
	// Spotify jumps to a lyric line on click; words, the English toggle and the panel must not.
	event.stopImmediatePropagation();
	if (event.type === "dblclick" && hit.classList.contains("sl-word")) {
		clearTimeout(panelTimer);
		closePanel();
		jumpTo(Number(hit.dataset.line));
		return;
	}
	if (event.type !== "click") return;
	event.preventDefault();
	if (hit.classList.contains("sl-eye")) {
		toggleEnglish();
	} else if (hit.classList.contains("sl-word")) {
		if ((event as MouseEvent).detail > 1) return;
		const anchor = hit.getBoundingClientRect();
		clearTimeout(panelTimer);
		// Wait out a possible second click, which jumps to the line instead.
		panelTimer = window.setTimeout(
			() =>
				openPanel(Number(hit.dataset.line), Number(hit.dataset.word), anchor),
			DOUBLE_CLICK_MS,
		);
	} else {
		const play = target?.closest<HTMLElement>("[data-action=play]");
		if (play?.dataset.text) {
			void guarded(() =>
				playSound(play.dataset.text ?? "", play.dataset.pinyin ?? ""),
			);
			return;
		}
		const button = target?.closest<HTMLElement>("[data-action=learn]");
		if (button?.dataset.char) void learn(button.dataset.char);
	}
}

function onKey(event: KeyboardEvent): void {
	if (event.key === "Escape") {
		closePanel();
		return;
	}
	const key = event.key.toLowerCase();
	if (
		(key !== "e" && key !== "p") ||
		event.ctrlKey ||
		event.altKey ||
		event.metaKey
	)
		return;
	const t = event.target;
	if (
		t instanceof HTMLElement &&
		(t.isContentEditable || /^(INPUT|TEXTAREA)$/.test(t.tagName))
	) {
		return;
	}
	if (key === "p") togglePinyin();
	else toggleEnglish();
}

interface SongLyrics {
	lines: string[];
	starts: number[];
}

class LyricsUnavailable extends Error {}

const LYRICS_TIMEOUT_MS = 10000;

const lyricsCache = new Map<string, SongLyrics | null>();

/** Null when the song has no Chinese lyrics; throws when Spotify refused, so a failure is never mistaken for "no lyrics". */
async function fetchLyrics(uri: string): Promise<SongLyrics | null> {
	if (!uri.startsWith("spotify:track:")) return null;
	const cached = lyricsCache.get(uri);
	if (cached !== undefined) return cached;
	let res: LyricsResponse & { code?: number; error?: unknown };
	try {
		res = (await Promise.race([
			Spicetify.CosmosAsync.get(
				`https://spclient.wg.spotify.com/color-lyrics/v2/track/${uri.split(":")[2]}?format=json&vocalRemoval=false&market=from_token`,
			),
			// Right after Spotify starts, this request can hang without ever answering.
			new Promise((_, reject) =>
				setTimeout(
					() => reject({ message: "no answer in 10 s" }),
					LYRICS_TIMEOUT_MS,
				),
			),
		])) as LyricsResponse;
	} catch (error) {
		const detail = error as { status?: number; message?: string };
		// Spotify answers 404 for a song without lyrics.
		if (detail?.status === 404) {
			lyricsCache.set(uri, null);
			return null;
		}
		throw new LyricsUnavailable(
			`Spotify lyrics request failed: ${detail?.status ?? ""} ${detail?.message ?? String(error)}`,
		);
	}
	const lines = res?.lyrics?.lines ?? [];
	const lyrics = lines.some((l) => HAN.test(l.words ?? ""))
		? {
				lines: lines.map((l) => toSimplified(l.words ?? "")),
				starts: lines.map((l) => Math.round(Number(l.startTimeMs ?? 0))),
			}
		: null;
	lyricsCache.set(uri, lyrics);
	return lyrics;
}

function trackMeta(item: Spicetify.TrackItem | undefined): {
	title: string;
	artist: string;
	durationMs: number;
} {
	return {
		title: toSimplified(item?.name ?? item?.metadata?.title ?? ""),
		artist: item?.artists?.[0]?.name ?? item?.metadata?.artist_name ?? "",
		durationMs: Math.round(
			item?.duration?.milliseconds ?? Number(item?.metadata?.duration ?? 0),
		),
	};
}

interface SongData {
	key: string;
	lines: WordInfo[][];
	unknown: string;
	hanzi: number;
	translated: boolean;
}

function sendSong(lyrics: SongLyrics, item: Spicetify.TrackItem | undefined) {
	return post<SongData>("/api/song", {
		lines: lyrics.lines,
		starts: lyrics.starts,
		...trackMeta(item),
	});
}

let shownKey = "";

let seenUri: string | null = null;

function tick(): void {
	requestAnimationFrame(tick);
	// Spotify's songchange event is not reliable after a restart, so watch the playing track too.
	const uri = Spicetify.Player.data?.item?.uri ?? "";
	if (uri !== seenUri) {
		seenUri = uri;
		void guarded(loadSong).then((ok) => {
			if (!ok)
				setTimeout(() => {
					if (seenUri === uri) seenUri = null;
				}, RETRY_MS);
		});
	}
	const current = song;
	if (!current?.words || rendered.size === 0) return;
	const progress = Spicetify.Player.getProgress();
	const starts = lineStarts(current.starts, current.charTimes);
	const line = currentLineIndex(starts, progress);
	const count = current.lines[line]?.match(new RegExp(HAN, "g"))?.length ?? 0;
	const charStarts = charStartTimes(
		current.charTimes?.[line],
		starts[line] ?? 0,
		starts[line + 1],
		count,
	);
	const sung = sungCount(charStarts, progress);
	const key = `${line}:${sung}:${rendered.size}`;
	if (key === shownKey) return;
	shownKey = key;
	for (const box of document.querySelectorAll<HTMLElement>(".sl-line")) {
		const active = Number(box.dataset.line) === line;
		box.classList.toggle("sl-active", active);
		for (const ch of box.querySelectorAll<HTMLElement>(".sl-c")) {
			ch.classList.toggle("sl-sung", active && Number(ch.dataset.i) < sung);
		}
	}
}

async function loadTiming(current: Song): Promise<void> {
	try {
		const data = await post<{
			source: string | null;
			lines?: (number[] | null)[];
		}>("/api/timing", { key: current.key });
		if (data.source && data.lines) {
			current.charTimes = data.lines;
			current.timedLines = data.lines.filter(Boolean).length;
		}
	} catch {
		// Without NetEase timing each line is estimated.
	}
}

const CHECKED_PREFIX = "sl-timing-checked-v4:";

async function checkPlaylistTiming(): Promise<void> {
	const context = Spicetify.Player.data?.context?.uri ?? "";
	const api = Spicetify.Platform?.PlaylistAPI;
	if (!context.startsWith("spotify:playlist:") || !api) return;
	const last = Date.parse(localStorage.getItem(CHECKED_PREFIX + context) ?? "");
	if (checking || Date.now() - last < CHECK_AGAIN_MS) return;
	checking = true;
	try {
		const { items = [] } = await api.getContents(context);
		report(`playlist check: ${items.length} songs`);
		// Marked first, so a check Spotify cuts short waits a day rather than restarting on every song.
		localStorage.setItem(CHECKED_PREFIX + context, new Date().toISOString());
		for (const item of items) {
			const uri = item.uri ?? "";
			if (!uri.startsWith("spotify:track:")) continue;
			// Spotify stops serving lyrics after a burst of requests.
			if (!lyricsCache.has(uri))
				await new Promise((r) => setTimeout(r, CHECK_PACE_MS));
			let lyrics: SongLyrics | null;
			try {
				lyrics = await fetchLyrics(uri);
			} catch (error) {
				report(`playlist check stopped: ${(error as Error).message}`);
				return;
			}
			if (!lyrics) continue;
			try {
				const { key } = await sendSong(lyrics, item);
				await post("/api/timing", { key });
			} catch (error) {
				report(`playlist check: ${(error as Error).message}`);
			}
		}
		report("playlist check: done");
	} finally {
		checking = false;
	}
}

let checking = false;
const TRANSLATE_AFTER_MS = 8000;
const CHECK_PACE_MS = 6000;
const CHECK_AGAIN_MS = 24 * 60 * 60 * 1000;

async function loadSong(): Promise<void> {
	const item = Spicetify.Player.data?.item;
	const uri = item?.uri ?? "";
	if (song?.uri === uri) return;
	song = null;
	closePanel();
	renderAll();
	void guarded(checkPlaylistTiming);
	const lyrics = await fetchLyrics(uri);
	report(
		lyrics
			? `song ${uri}: ${lyrics.lines.length} lines`
			: `song ${uri || "(none)"}: no Chinese lyrics`,
	);
	if (!lyrics) return;
	const current: Song = {
		uri,
		...lyrics,
		unknown: new Set(),
		translationFailed: false,
	};
	song = current;
	let translated = false;
	try {
		const data = await sendSong(lyrics, item);
		if (song !== current) return;
		current.key = data.key;
		current.words = data.lines;
		current.unknown = new Set(data.unknown);
		current.hanzi = data.hanzi;
		translated = data.translated;
		void loadTiming(current);
	} catch (error) {
		if (song === current) song = null;
		if (!warnedHelper) {
			warnedHelper = true;
			Spicetify.showNotification(
				`Lyrics study helper: ${(error as Error).message}. Is anki-chinese spotify serve running?`,
			);
		}
		// Thrown so the track is tried again once the helper is up.
		throw error;
	}
	warnedHelper = false;
	renderAll();
	if (!translated) {
		// Skipping through songs should not start a translation for each one.
		await new Promise((r) => setTimeout(r, TRANSLATE_AFTER_MS));
		if (song !== current) return;
	}
	try {
		const data = await post<{ lines: LineTranslation[] }>("/api/translation", {
			key: current.key,
		});
		current.translation = data.lines;
	} catch {
		current.translationFailed = true;
	}
	if (song === current) {
		refreshEnglish();
		fillPanel();
	}
}

function start(): void {
	if (
		!document.body ||
		typeof Spicetify === "undefined" ||
		!Spicetify.Player?.addEventListener ||
		!Spicetify.CosmosAsync?.get
	) {
		setTimeout(start, 300);
		return;
	}
	addStyles();
	new MutationObserver(onMutations).observe(document.body, {
		childList: true,
		subtree: true,
		characterData: true,
	});
	convertTree(document.body);
	for (const type of CAPTURED)
		window.addEventListener(type, onCapturedEvent, true);
	window.addEventListener("keydown", onKey, true);
	requestAnimationFrame(tick);
	setInterval(reportStatus, 3000);
	setInterval(updateInfo, 500);
	setInterval(drawMissing, 1000);
	void takeCommands();
	report("started");
}

let info: HTMLDivElement | null = null;

function lyricsView(): HTMLElement | null {
	for (const el of document.querySelectorAll<HTMLElement>(".sl-line")) {
		if (el.closest('[data-testid="lyrics-npv-section"]')) continue;
		for (let a = el.parentElement; a; a = a.parentElement) {
			const overflow = getComputedStyle(a).overflowY;
			if (
				(overflow === "auto" || overflow === "scroll") &&
				a.scrollHeight > a.clientHeight + 1
			)
				return a;
		}
	}
	return null;
}

function infoRow(label: string, value: string, verdict = ""): HTMLDivElement {
	const row = div("sl-info-row");
	const v = div(`sl-info-value ${verdict}`, value);
	row.append(div("sl-info-label", label), v);
	return row;
}

const INFO_WIDTH = 224;
const INFO_MARGIN = 24;

function placeInfo(box: HTMLDivElement, view: HTMLElement): void {
	const viewRect = view.getBoundingClientRect();
	let left = Number.POSITIVE_INFINITY;
	let right = Number.NEGATIVE_INFINITY;
	for (const line of fullViewLines()) {
		for (const w of line.querySelectorAll(".sl-word, .sl-eye")) {
			const r = w.getBoundingClientRect();
			left = Math.min(left, r.left);
			right = Math.max(right, r.right);
		}
	}
	const needed = INFO_WIDTH + 2 * INFO_MARGIN;
	let x = viewRect.right - INFO_MARGIN;
	let compact = false;
	if (viewRect.right - right >= needed) x = right + INFO_MARGIN;
	else if (left - viewRect.left >= needed) x = viewRect.left + INFO_MARGIN;
	else compact = true;
	box.classList.toggle("sl-info-compact", compact);
	box.style.left = compact ? "" : `${x}px`;
	box.style.right = compact ? `${innerWidth - x}px` : "";
	box.style.top = `${viewRect.top + 16}px`;
}

function updateInfo(): void {
	const current = song;
	const view = current?.words ? lyricsView() : null;
	if (!info) {
		info = div("sl-info");
		document.body.appendChild(info);
	}
	if (!current || !view) {
		info.hidden = true;
		return;
	}
	placeInfo(info, view);
	const han = current.lines.filter((l) => HAN.test(l)).length;
	const timed = current.timedLines ?? 0;
	const starts = lineStarts(current.starts, current.charTimes);
	const line = currentLineIndex(starts, Spicetify.Player.getProgress());
	const english = current.translation
		? ["Ready", "sl-good"]
		: current.translationFailed
			? ["Unavailable", "sl-bad"]
			: ["Translating", "sl-unsure"];
	const rows = [
		current.charTimes
			? infoRow("Timing", `Word-exact ${timed}/${han}`, "sl-good")
			: infoRow("Timing", "Estimated", "sl-unsure"),
		infoRow("English", english[0] ?? "", english[1]),
		infoRow(
			"Known",
			current.hanzi
				? `${Math.round((1 - current.unknown.size / current.hanzi) * 100)}%`
				: "-",
		),
		infoRow("Pace", `${singingPace(current.lines, starts).toFixed(1)} chars/s`),
		infoRow("Line", `${Math.max(line + 1, 0)}/${current.lines.length}`),
	];
	const hints = div("sl-info-hints");
	hints.append(
		infoRow("Click a word", "meaning"),
		infoRow("Double-click", "play line"),
		infoRow("E", "English"),
		infoRow("P", "pinyin"),
	);
	info.replaceChildren(...rows, hints);
	info.hidden = false;
}

function layout(): string {
	const current = song;
	if (!current) return "layout=-";
	let outOfOrder = 0;
	let wrongText = 0;
	let splitWords = 0;
	let maxRows = 0;
	let previous = -1;
	for (const box of document.querySelectorAll<HTMLElement>(".sl-line")) {
		if (box.closest('[data-testid="lyrics-npv-section"]')) continue;
		const line = Number(box.dataset.line);
		if (line < previous) outOfOrder++;
		previous = line;
		const source = box.parentElement ? reactText(box.parentElement) : "";
		if (source.trim() !== (current.lines[line] ?? "").trim()) wrongText++;
		const tops = new Set<number>();
		for (const word of box.querySelectorAll<HTMLElement>(".sl-word")) {
			const rects = word.getClientRects();
			if (rects.length > 1) splitWords++;
			if (rects[0]) tops.add(Math.round(rects[0].top));
		}
		maxRows = Math.max(maxRows, tops.size);
	}
	const infoRect = info && !info.hidden ? info.getBoundingClientRect() : null;
	const covered = infoRect
		? fullViewLines()
				.flatMap((b) => [...b.querySelectorAll<HTMLElement>(".sl-word")])
				.filter((w) => {
					const r = w.getBoundingClientRect();
					return (
						r.left < infoRect.right &&
						r.right > infoRect.left &&
						r.top < infoRect.bottom &&
						r.bottom > infoRect.top
					);
				}).length
		: 0;
	return `outOfOrder=${outOfOrder} wrongText=${wrongText} splitWords=${splitWords} maxRows=${maxRows} infoShown=${infoRect ? `${Math.round(infoRect.left)},${Math.round(infoRect.top)}` : "no"} window=${innerWidth}x${innerHeight} wordsUnderInfo=${covered}`;
}

function rect(el: Element | null | undefined) {
	if (!el) return null;
	const r = el.getBoundingClientRect();
	return [r.left, r.top, r.width, r.height].map(Math.round);
}

function fullViewLines(): HTMLElement[] {
	return [...document.querySelectorAll<HTMLElement>(".sl-line")].filter(
		(b) => !b.closest('[data-testid="lyrics-npv-section"]'),
	);
}

function wordEl(line: number, word: number): HTMLElement | null {
	return document.querySelector<HTMLElement>(
		`.sl-word[data-line="${line}"][data-word="${word}"]`,
	);
}

function onScreen(r: DOMRect): boolean {
	return (
		r.top >= 0 &&
		r.left >= 0 &&
		r.bottom <= innerHeight &&
		r.right <= innerWidth
	);
}

async function selfTest(): Promise<Record<string, boolean | string>> {
	const lines = fullViewLines();
	const bare = [...document.querySelectorAll<HTMLElement>(LINE_TEXT)].filter(
		(el) =>
			!el.closest('[data-testid="lyrics-npv-section"]') &&
			HAN.test(reactText(el)) &&
			!el.querySelector(":scope > .sl-line"),
	);
	const sizes = new Set(lines.map((b) => getComputedStyle(b).fontSize));
	const lefts = lines.flatMap((b) => {
		const box = b.getBoundingClientRect().left;
		return [...b.querySelectorAll(".sl-word")]
			.map((w) => w.getBoundingClientRect().left - box)
			.filter((x) => x < 2);
	});
	const rowStarts = lines.every((b) => {
		const tops = new Map<number, number>();
		for (const w of b.querySelectorAll(".sl-word")) {
			const r = w.getBoundingClientRect();
			const top = Math.round(r.top);
			tops.set(top, Math.min(tops.get(top) ?? r.left, r.left));
		}
		const starts = [...tops.values()];
		return starts.every((x) => Math.abs(x - (starts[0] ?? x)) < 2);
	});
	const pinyinMoves = [togglePinyin(), togglePinyin()];
	const englishMoves = [toggleEnglish()];
	const allEnglish = lines.every(
		(b) => !b.querySelector<HTMLElement>(".sl-en")?.hidden,
	);
	englishMoves.push(toggleEnglish());
	const word = lines
		.flatMap((b) => [...b.querySelectorAll<HTMLElement>(".sl-word")])
		.find((w) => onScreen(w.getBoundingClientRect()));
	let panelOk: boolean | string = "no word on screen";
	if (word) {
		openPanel(
			Number(word.dataset.line),
			Number(word.dataset.word),
			word.getBoundingClientRect(),
		);
		await new Promise((r) => setTimeout(r, 1500));
		const problems = [
			!panel && "no panel",
			panel && !onScreen(panel.getBoundingClientRect()) && "off-screen",
			!panel?.querySelector("[data-action=play]") && "no play button",
			[...(panel?.querySelectorAll(".sl-recall") ?? [])].some(
				(e) => !e.textContent,
			) && "recall not loaded",
		].filter(Boolean);
		panelOk = problems.length === 0 || problems.join(", ");
		closePanel();
	}
	const infoRect = info && !info.hidden ? info.getBoundingClientRect() : null;
	const report = layout();
	return {
		lyricsViewOpen: lines.length > 0 || "open the full lyrics view first",
		everyLineDrawn: bare.length === 0 || `${bare.length} bare`,
		linesInOrder: report.includes("outOfOrder=0"),
		linesShowOwnText: report.includes("wrongText=0"),
		noWordSplitAcrossRows: report.includes("splitWords=0"),
		oneFontSize: sizes.size <= 1 || [...sizes].join(","),
		noIndentedRows:
			(rowStarts && lefts.length > 0) || "rows start at different x",
		infoBoxOnScreen:
			(!!infoRect && onScreen(infoRect)) || "missing or off-screen",
		infoCoversNoWords: report.includes("wordsUnderInfo=0"),
		pinyinKeepsPlace:
			pinyinMoves.every((m) => Math.abs(m) <= 2) || pinyinMoves.join(","),
		englishKeepsPlace:
			englishMoves.every((m) => Math.abs(m) <= 2) || englishMoves.join(","),
		englishShowsOnEveryLine: allEnglish,
		wordPanelWorks: panelOk,
	};
}

/** Answers carry shapes and states, never lyric text. */
const ACTIONS: Record<string, (a: Record<string, unknown>) => unknown> = {
	state: () => ({
		status: status(),
		view: Spicetify.Platform?.History?.location?.pathname,
		progress: Math.round(Spicetify.Player.getProgress()),
		info: rect(info && !info.hidden ? info : null),
		panel: rect(panel),
	}),
	dom: () => {
		const chain = [];
		for (let a = fullViewLines()[0] as Element | null; a; a = a.parentElement) {
			chain.push({
				tag: a.tagName,
				cls: String(a.className).slice(0, 80),
				testid: a.getAttribute("data-testid"),
				overflowY: getComputedStyle(a).overflowY,
				scroll: [a.scrollHeight, a.clientHeight],
				rect: rect(a),
			});
		}
		return chain;
	},
	lines: () =>
		fullViewLines().map((box) => ({
			line: Number(box.dataset.line),
			rect: rect(box),
			fontSize: [
				box,
				box.parentElement,
				box.parentElement?.parentElement,
				box.parentElement?.parentElement?.parentElement,
			].map((e) =>
				e
					? `${getComputedStyle(e).fontSize} ${getComputedStyle(e).transitionProperty}`
					: null,
			),
			lineHeight: getComputedStyle(box).lineHeight,
			phrases: [...box.querySelectorAll(".sl-phrase")].map(rect),
		})),
	undrawn: () => {
		const current = song;
		if (!current) return { error: "no song" };
		return [...document.querySelectorAll<HTMLElement>(LINE_TEXT)]
			.filter((el) => !el.closest('[data-testid="lyrics-npv-section"]'))
			.map((el) => ({
				index: lineIndexOf(el, current),
				ownHan: HAN.test(reactText(el)),
				hasBox: Boolean(el.querySelector(":scope > .sl-line")),
				tracked: rendered.has(el),
				connected: el.isConnected,
			}));
	},
	render: () => {
		renderAll();
		return { drawn: document.querySelectorAll(".sl-line").length };
	},
	lyrics: () => Spicetify.Platform?.History?.push("/lyrics"),
	play: (a) => Spicetify.Player.playUri(String(a.uri)),
	seek: (a) => Spicetify.Player.seek(Number(a.ms)),
	pause: () => Spicetify.Player.pause(),
	resume: () => Spicetify.Player.play(),
	word: (a) => {
		const el = wordEl(Number(a.line), Number(a.word));
		if (!el) return { error: "word not on screen" };
		openPanel(Number(a.line), Number(a.word), el.getBoundingClientRect());
		return {
			panel: rect(panel),
			learnButtons: panel?.querySelectorAll("[data-action=learn]").length,
		};
	},
	panelInfo: () => ({
		recall: [...(panel?.querySelectorAll(".sl-recall") ?? [])].map(
			(e) => `${e.textContent} ${e.className}`,
		),
		playButtons: panel?.querySelectorAll("[data-action=play]").length,
	}),
	soundBytes: async (a) => {
		const res = await fetch(`${HELPER}/api/sound`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ text: a.text, pinyin: a.pinyin ?? "" }),
		});
		return { status: res.status, bytes: (await res.blob()).size };
	},
	pinyin: () => {
		const moved = togglePinyin();
		const c = document.querySelector<HTMLElement>(".sl-line .sl-c");
		return {
			on: document.body.classList.contains("sl-pinyin-on"),
			moved,
			hasReading: Boolean(c?.dataset.py),
			above: c ? getComputedStyle(c, "::before").content !== "none" : false,
		};
	},
	selftest: () => selfTest(),
	close: () => closePanel(),
	jump: (a) => jumpTo(Number(a.line)),
	english: () => ({ moved: toggleEnglish(), on: englishOn }),
};

async function takeCommand(): Promise<void> {
	const { command } = await post<{
		command: ({ id: string; action: string } & Record<string, unknown>) | null;
	}>("/api/control/next", {});
	if (!command) return;
	let result: unknown;
	try {
		const run = ACTIONS[command.action];
		result = run
			? ((await run(command)) ?? { ok: true })
			: { error: `unknown action ${command.action}` };
	} catch (error) {
		result = { error: String(error) };
	}
	await post("/api/control/answer", { id: command.id, result });
}

async function takeCommands(): Promise<void> {
	for (;;) {
		if (!(await guarded(takeCommand)))
			await new Promise((r) => setTimeout(r, RETRY_MS));
	}
}

let lastStatus = "";

/** Without lyric text, since it lands in the helper's log. */
function status(): string {
	const current = song;
	const boxes = [...document.querySelectorAll<HTMLElement>(".sl-line")];
	const english = boxes.filter((b) =>
		b.querySelector(".sl-en")?.textContent?.trim(),
	);
	const translation = current?.translation
		? `${current.translation.filter((t) => t.en).length} lines`
		: current?.translationFailed
			? "failed"
			: "pending";
	return [
		`track=${Spicetify.Player.data?.item?.uri ?? "-"}`,
		`song=${current ? `${current.lines.length} lines` : "none"}`,
		`words=${current?.words ? "yes" : "no"}`,
		`translation=${current ? translation : "-"}`,
		`timing=${current?.charTimes ? "netease" : "estimate"}`,
		`lyricLinesOnScreen=${document.querySelectorAll(LINE_TEXT).length}`,
		`drawn=${boxes.length}`,
		`withEnglish=${english.length}`,
		`active=${shownKey || "-"}`,
		layout(),
		`renders=${[...renderMisses].map(([k, v]) => `${k.replaceAll(" ", "-")}:${v}`).join(",")}`,
	].join(" ");
}

let lastClock = 0;

function reportStatus(): void {
	const now = status();
	const clockDue = song !== null && Date.now() - lastClock > 10000;
	const same =
		now.replace(/active=\S+/, "") === lastStatus.replace(/active=\S+/, "");
	if (same && !clockDue) return;
	lastStatus = now;
	if (clockDue) lastClock = Date.now();
	const progress = Spicetify.Player.getProgress();
	const starts = song ? lineStarts(song.starts, song.charTimes) : [];
	report(
		`status ${now} progress=${Math.round(progress)} line=${currentLineIndex(starts, progress)} firstStart=${starts[0] ?? "-"} lastStart=${starts.at(-1) ?? "-"}`,
	);
}

function report(message: string): void {
	void fetch(`${HELPER}/api/log`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ message }),
	}).catch(() => {});
}

const RETRY_MS = 15000;

async function guarded(run: () => Promise<void>): Promise<boolean> {
	try {
		await run();
		return true;
	} catch (error) {
		report(`error: ${(error as Error)?.stack ?? String(error)}`);
		return false;
	}
}

window.addEventListener("error", (event) => {
	if (String(event.filename).includes("simplified-lyrics")) {
		report(`error: ${event.message} at ${event.lineno}:${event.colno}`);
	}
});

try {
	start();
} catch (error) {
	report(`start failed: ${(error as Error)?.stack ?? String(error)}`);
}
