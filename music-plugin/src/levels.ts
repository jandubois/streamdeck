/** System output volume as reported by AppleScript's "get volume settings". */
export type VolumeState = {
	/** 0–100, or undefined when the output device has no volume control (e.g. some HDMI outputs). */
	volume?: number;
	muted: boolean;
};

/** Display brightness of the main display, and the system appearance. */
export type BrightnessState = {
	/** 0–100, or undefined before the first successful read. */
	brightness?: number;
	/** Whether macOS is in dark mode; undefined before the first successful read. */
	dark?: boolean;
};

/** Separator between volume and mute in the volume query output. */
export const VOLUME_SEPARATOR = ",";

/** Parses "<output volume>,<output muted>" from the volume query; volume is "missing value" for devices without volume control. */
export function parseVolume(output: string): VolumeState {
	const [volume, muted] = output.trim().split(VOLUME_SEPARATOR);
	const parsed = Number.parseInt(volume, 10);
	return {
		volume: Number.isFinite(parsed) ? parsed : undefined,
		muted: muted === "true",
	};
}

/** Parses "<brightness percentage> <light|dark>" printed by the display-brightness helper. */
export function parseBrightness(output: string): BrightnessState {
	const [brightness, appearance] = output.trim().split(" ");
	const parsed = Number.parseInt(brightness, 10);
	return {
		brightness: Number.isFinite(parsed) ? parsed : undefined,
		dark: appearance === "dark" ? true : appearance === "light" ? false : undefined,
	};
}
