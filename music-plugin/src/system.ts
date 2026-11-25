import streamDeck from "@elgato/streamdeck";

import { type BrightnessState, parseBrightness, parseVolume, type VolumeState } from "./levels.js";
import { HelperProcess, MACOS_HELPER } from "./native-helper.js";
import { Poller } from "./poller.js";

const logError = (message: string) => streamDeck.logger.error(message);

/**
 * Reads and changes volume, brightness, and appearance. Separate from the Music.app helper,
 * so a Music.app that is slow to answer AppleScript doesn't hold up these dials.
 */
const systemHelper = new HelperProcess(MACOS_HELPER);

export async function getVolume(): Promise<VolumeState> {
	return parseVolume(await systemHelper.request({ command: "volume" }));
}

/** Changes the output volume, clamped to 0–100, unmuting like the volume keys do. */
export async function changeVolumeBy(amount: number): Promise<void> {
	await systemHelper.request({ command: "change-volume", amount });
}

export async function toggleMute(): Promise<void> {
	await systemHelper.request({ command: "toggle-mute" });
}

/** Switches macOS between light and dark appearance. */
export async function toggleDarkMode(): Promise<void> {
	await systemHelper.request({
		command: "applescript",
		script: 'tell application "System Events" to tell appearance preferences to set dark mode to not dark mode',
	});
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
