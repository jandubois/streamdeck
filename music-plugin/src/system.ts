import streamDeck from "@elgato/streamdeck";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { type BrightnessState, parseBrightness, parseVolume, VOLUME_SEPARATOR, type VolumeState } from "./levels.js";
import { Poller } from "./poller.js";

const execFileAsync = promisify(execFile);

const logError = (message: string) => streamDeck.logger.error(message);

/** Native helper built from native/display-brightness.swift into the plugin's bin/ folder, next to plugin.js. */
const BRIGHTNESS_HELPER = fileURLToPath(new URL("./display-brightness", import.meta.url));

async function runAppleScript(script: string): Promise<string> {
	const { stdout } = await execFileAsync("osascript", ["-e", script]);
	return stdout;
}

const VOLUME_SCRIPT = `set s to get volume settings
return (output volume of s as text) & "${VOLUME_SEPARATOR}" & (output muted of s as text)`;

export async function getVolume(): Promise<VolumeState> {
	return parseVolume(await runAppleScript(VOLUME_SCRIPT));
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
	const { stdout } = await execFileAsync(BRIGHTNESS_HELPER);
	return parseBrightness(stdout);
}

export async function changeBrightnessBy(amount: number): Promise<void> {
	await execFileAsync(BRIGHTNESS_HELPER, ["change", String(amount)]);
}

/** System output volume, shared by all System Volume dials. */
export const systemVolume = new Poller<VolumeState>("system volume", getVolume, { muted: false }, logError);

/** Main display brightness, shared by all Brightness dials. */
export const displayBrightness = new Poller<BrightnessState>("display brightness", getBrightness, {}, logError);
