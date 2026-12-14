import type { Lang, LineTranslation, WordInfo } from "./lines";

export interface Song {
	uri: string;
	lang: Lang;
	/** Spotify's text, which finds each line's row on its lyrics page. */
	lines: string[];
	/** What each line draws: Spotify's text with the characters NetEase showed it dropped. */
	shown?: string[];
	starts: number[];
	item?: Spicetify.TrackItem;
	key?: string;
	words?: WordInfo[][];
	unknown: Set<string>;
	notInDeck: Set<string>;
	translation?: LineTranslation[];
	/** Until `translation` arrives; Claude runs only for a playlist check or the Translate button. */
	translationStatus: "not-asked" | "translating" | "failed";
	/** Settles once timing is back, with any characters NetEase filled in, so English waits for them. */
	timing?: Promise<unknown>;
	charTimes?: (number[] | null)[];
	timedLines?: number;
	total?: number;
}

export function shownLines(current: Song): string[] {
	return current.shown ?? current.lines;
}

export let song: Song | null = null;

export function setSong(next: Song | null): void {
	song = next;
}
