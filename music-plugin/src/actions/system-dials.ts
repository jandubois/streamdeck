import { action, type Action, type DialDownEvent, type DialRotateEvent, type TouchTapEvent } from "@elgato/streamdeck";

import { DialAcceleration } from "../dial-acceleration.js";
import type { BrightnessState, VolumeState } from "../levels.js";
import {
	changeBrightnessBy,
	changeVolumeBy,
	displayBrightness,
	systemVolume,
	toggleDarkMode,
	toggleMute,
} from "../system.js";
import { LEVEL_PER_TICK, levelAdjuster, levelFeedback } from "./dial-helpers.js";
import { PolledAction, type Settings } from "./polled-action.js";

/** System output volume, shown on the touch strip. Pushing the dial or tapping the strip toggles mute. */
@action({ UUID: "com.jandubois.music.system-volume-dial" })
export class SystemVolumeDialAction extends PolledAction<VolumeState> {
	protected readonly poller = systemVolume;
	private readonly volume = levelAdjuster(systemVolume, (state) => state.volume, changeVolumeBy);
	private readonly acceleration = new DialAcceleration();

	protected override render(action: Action<Settings>, state: VolumeState): void {
		this.showFeedback(
			action,
			levelFeedback(
				"System Volume",
				state.muted ? "volume-muted" : "volume",
				this.volume.displayed(state),
				state.muted,
			),
		);
	}

	override onDialRotate(ev: DialRotateEvent<Settings>): void {
		this.volume.adjust(this.acceleration.steps(ev.payload.ticks) * LEVEL_PER_TICK);
	}

	override onDialDown(ev: DialDownEvent<Settings>): Promise<void> {
		return this.run(ev.action, toggleMute);
	}

	override onTouchTap(ev: TouchTapEvent<Settings>): Promise<void> {
		return this.run(ev.action, toggleMute);
	}
}

/**
 * Brightness of the main display, shown on the touch strip, with a sun or moon icon for
 * light or dark mode. Pushing the dial or tapping the strip switches between the two.
 */
@action({ UUID: "com.jandubois.music.brightness-dial" })
export class BrightnessDialAction extends PolledAction<BrightnessState> {
	protected readonly poller = displayBrightness;
	private readonly brightness = levelAdjuster(displayBrightness, (state) => state.brightness, changeBrightnessBy);
	private readonly acceleration = new DialAcceleration();

	protected override render(action: Action<Settings>, state: BrightnessState): void {
		const icon = state.dark ? "appearance-dark" : "appearance-light";
		this.showFeedback(action, levelFeedback("Brightness", icon, this.brightness.displayed(state)));
	}

	override onDialRotate(ev: DialRotateEvent<Settings>): void {
		this.brightness.adjust(this.acceleration.steps(ev.payload.ticks) * LEVEL_PER_TICK);
	}

	override onDialDown(ev: DialDownEvent<Settings>): Promise<void> {
		return this.run(ev.action, toggleDarkMode);
	}

	override onTouchTap(ev: TouchTapEvent<Settings>): Promise<void> {
		return this.run(ev.action, toggleDarkMode);
	}
}
