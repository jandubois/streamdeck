/** System output volume as reported by AppleScript's "get volume settings". */
export type VolumeState = {
	/** 0–100, or undefined when the output device has no volume control (e.g. some HDMI outputs). */
	volume?: number;
	muted: boolean;
};

/** Display brightness of the main display. */
export type BrightnessState = {
	/** 0–100, or undefined before the first successful read. */
	brightness?: number;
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

/** Parses the brightness percentage printed by the display-brightness helper. */
export function parseBrightness(output: string): BrightnessState {
	const parsed = Number.parseInt(output.trim(), 10);
	return { brightness: Number.isFinite(parsed) ? parsed : undefined };
}
