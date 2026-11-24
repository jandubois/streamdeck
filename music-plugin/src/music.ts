import { execFile } from "node:child_process";
import { readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { NOT_RUNNING, parseState, type PlayerState } from "./player-state";

const execFileAsync = promisify(execFile);

/** Size (px) artwork is scaled to; matches a Stream Deck key at 2x resolution. */
const ARTWORK_SIZE = 144;

async function runAppleScript(script: string, ...args: string[]): Promise<string> {
	const { stdout } = await execFileAsync("osascript", ["-e", script, ...args]);
	return stdout;
}

/**
 * Wraps commands so they act only on a running Music.app; pressing a key while Music
 * is closed should not launch it, except for play/pause and "show Music".
 */
function whenRunning(body: string): string {
	return `if application "Music" is running then
	tell application "Music"
		${body}
	end tell
end if`;
}

const STATE_SCRIPT = `if application "Music" is not running then return "${NOT_RUNNING}"
set sep to character id 31
tell application "Music"
	set fields to {player state as text, shuffle enabled as text, song repeat as text, sound volume as text, mute as text}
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

export async function seekBy(seconds: number): Promise<void> {
	await runAppleScript(whenRunning(`set player position to (player position + (${seconds}))`));
}

export async function changeVolumeBy(amount: number): Promise<void> {
	await runAppleScript(whenRunning(`set sound volume to (sound volume + (${amount}))`));
}

export async function toggleMute(): Promise<void> {
	await runAppleScript(whenRunning("set mute to not mute"));
}

/** Brings Music.app to the front and selects the current track. */
export async function showMusic(): Promise<void> {
	await runAppleScript(`tell application "Music"
	activate
	try
		reveal current track
	end try
end tell`);
}
