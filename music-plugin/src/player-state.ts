/**
 * Field separator used by the AppleScript state query (ASCII unit separator),
 * chosen because it cannot appear in track metadata typed by humans.
 */
export const FIELD_SEPARATOR = "\u001f";

/** Output of the state query when Music.app is not running. */
export const NOT_RUNNING = "not-running";

export type RepeatMode = "off" | "one" | "all";

export type Track = {
	/** Music.app persistent ID; stable across polls, used to detect track changes. */
	id: string;
	name: string;
	artist: string;
	album: string;
	/** Track length in seconds. */
	duration: number;
	favorited: boolean;
};

export type PlayerState = {
	running: boolean;
	playing: boolean;
	shuffle: boolean;
	repeat: RepeatMode;
	/** Music.app's own output volume, 0–100 (independent of the system volume). */
	volume: number;
	muted: boolean;
	/** Playback position in seconds. */
	position: number;
	track?: Track;
	/** Album artwork of the current track as a data URL, when available. */
	artwork?: string;
};

export const NOT_RUNNING_STATE: PlayerState = {
	running: false,
	playing: false,
	shuffle: false,
	repeat: "off",
	volume: 0,
	muted: false,
	position: 0,
};

/**
 * AppleScript formats reals using the user's locale, so "310,88" must parse like "310.88".
 */
function parseNumber(text: string): number {
	const value = Number.parseFloat(text.replace(",", "."));
	return Number.isFinite(value) ? value : 0;
}

function parseRepeat(text: string): RepeatMode {
	return text === "one" || text === "all" ? text : "off";
}

/**
 * Parses the output of the state query script in music.ts.
 *
 * Field order: player state, shuffle, repeat, volume, mute, then (only when there is a
 * current track) persistent ID, name, artist, album, duration, position, favorited.
 */
export function parseState(output: string): PlayerState {
	const text = output.trim();
	if (text === NOT_RUNNING) {
		return NOT_RUNNING_STATE;
	}

	const fields = text.split(FIELD_SEPARATOR);
	const [playerState, shuffle, repeat, volume, muted] = fields;
	const state: PlayerState = {
		running: true,
		playing: playerState === "playing",
		shuffle: shuffle === "true",
		repeat: parseRepeat(repeat ?? ""),
		volume: parseNumber(volume ?? ""),
		muted: muted === "true",
		position: 0,
	};

	if (fields.length >= 12) {
		const [id, name, artist, album, duration, position, favorited] = fields.slice(5);
		state.position = parseNumber(position);
		state.track = {
			id,
			name,
			artist,
			album,
			duration: parseNumber(duration),
			favorited: favorited === "true",
		};
	}

	return state;
}

/** Formats seconds as m:ss, or h:mm:ss for long tracks. */
export function formatTime(seconds: number): string {
	const total = Math.max(0, Math.floor(seconds));
	const hours = Math.floor(total / 3600);
	const minutes = Math.floor((total % 3600) / 60);
	const secs = String(total % 60).padStart(2, "0");
	return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${secs}` : `${minutes}:${secs}`;
}

/** Playback progress as a percentage, 0–100. */
export function progressPercent(state: PlayerState): number {
	const duration = state.track?.duration ?? 0;
	if (duration <= 0) {
		return 0;
	}
	return Math.min(100, Math.max(0, (state.position / duration) * 100));
}
