// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { translate, watchTrack } from "./loading";
import { song } from "./song";

const NIGHT_WIND = { lines: [{ en: "night wind", note: "", meanings: [] }] };

function playing(
	uri: string,
	translated: boolean,
	translation: object = NIGHT_WIND,
): string[] {
	const posted: string[] = [];
	vi.stubGlobal("Spicetify", {
		Player: { data: { item: { uri, name: "歌" } }, getProgress: () => 0 },
		CosmosAsync: {
			get: async () => ({
				lyrics: { lines: [{ words: "夜里的风", startTimeMs: "0" }] },
			}),
		},
		showNotification: () => {},
	});
	vi.stubGlobal("fetch", async (url: string) => {
		const path = new URL(url).pathname;
		if (path !== "/api/log") posted.push(path);
		const body =
			path === "/api/song"
				? {
						key: "k",
						lines: [[]],
						unknown: [],
						notInDeck: [],
						total: 4,
						translated,
					}
				: path === "/api/translation"
					? translation
					: { source: null };
		return new Response(JSON.stringify(body));
	});
	return posted;
}

async function settle(): Promise<void> {
	await vi.waitFor(() => expect(song?.words).toBeDefined());
	// Long enough that a delayed automatic translation would have started.
	await vi.advanceTimersByTimeAsync(60000);
}

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe("song English", () => {
	it("waits for the Translate button on a song not yet translated", async () => {
		const posted = playing("spotify:track:new", false);
		watchTrack();
		await settle();
		expect(posted).not.toContain("/api/translation");
		expect(song?.translationStatus).toBe("not-asked");

		posted.length = 0;
		if (song) await translate(song);
		// The song goes first, in case the helper restarted and forgot it.
		expect(posted).toEqual(["/api/song", "/api/translation"]);
		expect(song?.translation?.[0]?.en).toBe("night wind");
	});

	it("loads English at once when the helper has it cached", async () => {
		const posted = playing("spotify:track:cached", true);
		watchTrack();
		await settle();
		await vi.waitFor(() => expect(song?.translation).toBeDefined());
		expect(posted).toContain("/api/translation");
	});

	it("takes the dictionary forms a translation corrects", async () => {
		const corrected = [[{ text: "Lass", pinyin: "loslassen", chars: [] }]];
		playing("spotify:track:de", false, {
			...NIGHT_WIND,
			words: corrected,
			unknown: ["loslassen"],
			notInDeck: [],
			total: 1,
		});
		watchTrack();
		await settle();
		if (song) await translate(song);
		expect(song?.words).toEqual(corrected);
		expect([...(song?.unknown ?? [])]).toEqual(["loslassen"]);
	});

	it("switches to the song NetEase filled in before asking for its English", async () => {
		const sent: { path: string; body: { key?: string; lines?: string[] } }[] =
			[];
		vi.stubGlobal("Spicetify", {
			Player: {
				data: { item: { uri: "spotify:track:filled", name: "歌" } },
				getProgress: () => 0,
			},
			CosmosAsync: {
				get: async () => ({
					lyrics: { lines: [{ words: "夜里风", startTimeMs: "0" }] },
				}),
			},
			showNotification: () => {},
		});
		vi.stubGlobal("fetch", async (url: string, init?: { body?: string }) => {
			const path = new URL(url).pathname;
			const body = JSON.parse(init?.body ?? "{}");
			if (path !== "/api/log") sent.push({ path, body });
			const filled = {
				key: "filled",
				lines: [[]],
				unknown: [],
				notInDeck: [],
				total: 4,
				translated: true,
			};
			const reply =
				path === "/api/song"
					? body.lines?.[0] === "夜里的风"
						? filled
						: { ...filled, key: "spotify", translated: false }
					: path === "/api/timing"
						? {
								source: "netease",
								lines: [[0, 1, 2, 3]],
								text: ["夜里的风"],
								song: filled,
							}
						: NIGHT_WIND;
			return new Response(JSON.stringify(reply));
		});
		watchTrack();
		await settle();
		await vi.waitFor(() => expect(song?.translation).toBeDefined());
		expect(song?.lines).toEqual(["夜里风"]);
		expect(song?.shown).toEqual(["夜里的风"]);
		expect(song?.key).toBe("filled");
		const english = sent.filter((s) => s.path === "/api/translation");
		expect(english.map((s) => s.body.key)).toEqual(["filled"]);
	});

	it("translates the filled-in song when Translate is pressed before timing arrives", async () => {
		const english: string[] = [];
		vi.stubGlobal("Spicetify", {
			Player: {
				data: { item: { uri: "spotify:track:early", name: "歌" } },
				getProgress: () => 0,
			},
			CosmosAsync: {
				get: async () => ({
					lyrics: { lines: [{ words: "夜里风", startTimeMs: "0" }] },
				}),
			},
			showNotification: () => {},
		});
		vi.stubGlobal("fetch", async (url: string, init?: { body?: string }) => {
			const path = new URL(url).pathname;
			const body = JSON.parse(init?.body ?? "{}");
			const filled = {
				key: "filled",
				lines: [[]],
				unknown: [],
				notInDeck: [],
				total: 4,
				translated: false,
			};
			if (path === "/api/timing") await new Promise((r) => setTimeout(r, 5000));
			if (path === "/api/translation") english.push(body.key);
			const reply =
				path === "/api/song"
					? body.lines?.[0] === "夜里的风"
						? filled
						: { ...filled, key: "spotify" }
					: path === "/api/timing"
						? {
								source: "netease",
								lines: [[0, 1, 2, 3]],
								text: ["夜里的风"],
								song: filled,
							}
						: NIGHT_WIND;
			return new Response(JSON.stringify(reply));
		});
		watchTrack();
		await vi.waitFor(() => expect(song?.words).toBeDefined());
		const pressed = song ? translate(song) : Promise.resolve();
		await vi.advanceTimersByTimeAsync(6000);
		await pressed;
		expect(english).toEqual(["filled"]);
	});
});
