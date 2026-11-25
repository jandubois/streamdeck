import streamDeck from "@elgato/streamdeck";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { type BrightnessState, parseBrightness, parseVolume, type VolumeState } from "./levels.js";
import { HelperProcess, MACOS_HELPER } from "./native-helper.js";
import { Poller } from "./poller.js";

const execFileAsync = promisify(execFile);

const logError = (message: string) => streamDeck.logger.error(message);

/**
 * Reads volume and brightness. Separate from the Music.app helper, so a Music.app that is
 * slow to answer AppleScript doesn't hold up these dials.
 */
const systemHelper = new HelperProcess(MACOS_HELPER);

async function runAppleScript(script: string): Promise<string> {
	const { stdout } = await execFileAsync("osascript", ["-e", script]);
	return stdout;
}

export async function getVolume(): Promise<VolumeState> {
	return parseVolume(await systemHelper.request({ command: "volume" }));
}

export async function changeVolumeBy(amount: number): Promise<void> {
	await runAppleScript(`set v to (output volume of (get volume settings)) + (${amount})
if v < 0 then set v to 0
if v > 100 then set v to 100
set volume output volume v`);
}

export async function toggleMute(): Promise<void> {
	await runAppleScript("set volume output muted (not (output muted of (get volume settings)))");
}

/** Switches macOS between light and dark appearance. */
export async function toggleDarkMode(): Promise<void> {
	await runAppleScript(
		'tell application "System Events" to tell appearance preferences to set dark mode to not dark mode',
	);
}

export async function getBrightness(): Promise<BrightnessState> {
	return parseBrightness(await systemHelper.request({ command: "brightness" }));
}

export async function changeBrightnessBy(amount: number): Promise<void> {
	await systemHelper.request({ command: "change-brightness", amount });
}

/** System output volume, shared by all System Volume dials. */
export const systemVolume = new Poller<VolumeState>("system volume", getVolume, { muted: false }, logError);

/** Main display brightness, shared by all Brightness dials. */
export const displayBrightness = new Poller<BrightnessState>("display brightness", getBrightness, {}, logError);
