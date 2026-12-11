import { execFile } from "node:child_process";
import { readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

import { HelperProcess, MACOS_HELPER } from "./native-helper.js";
import { NOT_RUNNING, parseState, type PlayerState } from "./player-state.js";

const execFileAsync = promisify(execFile);

/** Size (px) artwork is scaled to; matches a Stream Deck key at 2x resolution. */
const ARTWORK_SIZE = 144;

/**
 * Runs all Music.app AppleScript, so neither the once-per-second state query nor a command
 * spawns a process. JXA scripts still go through osascript, which the helper can't run.
 */
const musicHelper = new HelperProcess(MACOS_HELPER);

/**
 * Runs an AppleScript in the Music helper. The helper caches each distinct script compiled,
 * so values go in `args`, which reach the script's run handler as `argv`.
 */
async function runAppleScript(script: string, ...args: string[]): Promise<string> {
	return musicHelper.request({ command: "applescript", script, arguments: args });
}

/**
 * Wraps commands so they act only on a running Music.app; pressing a key while Music
 * is closed should not launch it, except for play/pause and "show Music".
 */
function whenRunning(body: string): string {
	return `on run argv
	if application "Music" is running then
		tell application "Music"
			${body}
		end tell
	end if
end run`;
}

const STATE_SCRIPT = `if application "Music" is not running then return "${NOT_RUNNING}"
set sep to character id 31
tell application "Music"
	set fields to {player state as text, shuffle enabled as text, song repeat as text, sound volume as text}
	try
		set t to current track
		set end of fields to persistent ID of t
		set end of fields to name of t
		set end of fields to artist of t
		set end of fields to album of t
		set end of fields to duration of t as text
		set end of fields to player position as text
		set end of fields to favorited of t as text
	end try
end tell
set AppleScript's text item delimiters to sep
return fields as text`;

export async function getState(): Promise<PlayerState> {
	return parseState(await runAppleScript(STATE_SCRIPT));
}

const ARTWORK_SCRIPT = `on run argv
	tell application "Music"
		if (count of artworks of current track) is 0 then return "none"
		set d to raw data of artwork 1 of current track
	end tell
	set f to open for access (POSIX file (item 1 of argv)) with write permission
	try
		set eof f to 0
		write d to f
	end try
	close access f
	return "ok"
end run`;

function imageMimeType(data: Buffer): string {
	return data[0] === 0x89 && data[1] === 0x50 ? "image/png" : "image/jpeg";
}

/**
 * Returns the current track's artwork, scaled down, as a data URL; undefined when the
 * track has no artwork.
 */
export async function getArtwork(): Promise<string | undefined> {
	const file = path.join(tmpdir(), "com.jandubois.music-artwork");
	try {
		const result = await runAppleScript(ARTWORK_SCRIPT, file);
		if (result.trim() !== "ok") {
			return undefined;
		}
		await execFileAsync("sips", ["-Z", String(ARTWORK_SIZE), file]);
		const data = await readFile(file);
		return `data:${imageMimeType(data)};base64,${data.toString("base64")}`;
	} finally {
		await rm(file, { force: true });
	}
}

const TEXT_WIDTH_SCRIPT = `ObjC.import("AppKit");
function run(argv) {
	const font = $.NSFont.systemFontOfSizeWeight(parseFloat(argv[1]), parseFloat(argv[2]));
	const attributes = $.NSDictionary.dictionaryWithObjectForKey(font, $.NSFontAttributeName);
	return $.NSString.alloc.initWithString(argv[0]).sizeWithAttributes(attributes).width;
}`;

/**
 * Measures how wide `text` renders in the macOS system font, which is the font Stream Deck
 * uses on the touch strip. `weight` is an NSFont weight (-1 to 1; semibold is 0.3).
 */
export async function textWidth(text: string, size: number, weight: number): Promise<number> {
	const { stdout } = await execFileAsync("osascript", [
		"-l",
		"JavaScript",
		"-e",
		TEXT_WIDTH_SCRIPT,
		// Ends option parsing, so titles starting with "-" aren't taken as osascript flags.
		"--",
		text,
		String(size),
		String(weight),
	]);
	return Number.parseFloat(stdout);
}

export async function playPause(): Promise<void> {
	await runAppleScript(`tell application "Music" to playpause`);
}

export async function nextTrack(): Promise<void> {
	await runAppleScript(whenRunning("next track"));
}

/** Restarts the current track, or goes to the previous one when already near the start. */
export async function backTrack(): Promise<void> {
	await runAppleScript(whenRunning("back track"));
}

export async function toggleShuffle(): Promise<void> {
	await runAppleScript(whenRunning("set shuffle enabled to not shuffle enabled"));
}

/** Cycles repeat: off → all → one → off. */
export async function cycleRepeat(): Promise<void> {
	await runAppleScript(
		whenRunning(`set r to song repeat
		if r is off then
			set song repeat to all
		else if r is all then
			set song repeat to one
		else
			set song repeat to off
		end if`),
	);
}

export async function toggleFavorite(): Promise<void> {
	await runAppleScript(whenRunning("set favorited of current track to not (favorited of current track)"));
}

const SEEK_SCRIPT = whenRunning("set player position to (player position + (item 1 of argv as integer))");

/** Moves the playback position by a whole number of seconds. */
export async function seekBy(seconds: number): Promise<void> {
	await runAppleScript(SEEK_SCRIPT, String(seconds));
}

const CHANGE_VOLUME_SCRIPT = whenRunning("set sound volume to (sound volume + (item 1 of argv as integer))");

/**
 * Music.app ignores a volume change that arrives within about 100 ms of the previous one,
 * so back-to-back changes from a fast dial spin would be lost. Measured: 90 ms gaps dropped
 * changes, 100 ms gaps did not.
 */
const VOLUME_CHANGE_INTERVAL_MS = 150;

/**
 * Changes Music.app's volume by a whole number of percent. Resolves only once Music.app will
 * accept the next change; the dial accumulates ticks meanwhile and sends them as one change.
 */
export async function changeVolumeBy(amount: number): Promise<void> {
	await runAppleScript(CHANGE_VOLUME_SCRIPT, String(amount));
	await sleep(VOLUME_CHANGE_INTERVAL_MS);
}

/** Volume to restore when unmuting; set when muting. */
let volumeBeforeMute: number | undefined;

/** Volume to unmute to when the volume was already 0 before any mute. */
const DEFAULT_UNMUTE_VOLUME = 50;

/**
 * Mutes Music.app by setting its volume to 0, remembering the previous volume, or restores
 * that volume when it is already 0. Music.app's own "mute" property can't be used: setting
 * it to true fails with error 9038.
 */
const TOGGLE_MUTE_SCRIPT = `on run argv
	if application "Music" is not running then return ""
	tell application "Music"
		set previous to sound volume
		if previous > 0 then
			set sound volume to 0
		else
			set sound volume to (item 1 of argv as integer)
		end if
		return previous
	end tell
end run`;

export async function toggleMute(): Promise<void> {
	const previous = Number.parseInt(
		await runAppleScript(TOGGLE_MUTE_SCRIPT, String(volumeBeforeMute ?? DEFAULT_UNMUTE_VOLUME)),
	);
	if (previous > 0) {
		volumeBeforeMute = previous;
	}
}

/**
 * Hides Music.app if it is the frontmost app. Uses AppKit rather than System Events, so it
 * needs no automation permission. Prints "hidden" when it hid Music.
 */
const HIDE_IF_FRONTMOST_SCRIPT = `ObjC.import("AppKit");
function run() {
	const apps = $.NSRunningApplication.runningApplicationsWithBundleIdentifier("com.apple.Music");
	if (apps.count === 0) return "not-running";
	const app = apps.objectAtIndex(0);
	if (!app.active || app.hidden) return "not-frontmost";
	app.hide;
	return "hidden";
}`;

/**
 * Hides Music.app when it is the frontmost app; otherwise unhides it (launching it if
 * needed), brings it to the front, and selects the current track.
 */
export async function toggleMusicVisibility(): Promise<void> {
	const { stdout } = await execFileAsync("osascript", ["-l", "JavaScript", "-e", HIDE_IF_FRONTMOST_SCRIPT]);
	if (stdout.trim() === "hidden") {
		return;
	}
	await runAppleScript(`tell application "Music"
	activate
	try
		reveal current track
	end try
end tell`);
}
