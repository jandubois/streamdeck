import { action, type Action, type DialDownEvent, type DialRotateEvent, type TouchTapEvent } from "@elgato/streamdeck";

import type { BrightnessState, VolumeState } from "../levels";
import { changeBrightnessBy, changeVolumeBy, displayBrightness, systemVolume, toggleMute } from "../system";
import { dialAccumulator, LEVEL_PER_TICK, levelFeedback } from "./dial-helpers";
import { PolledAction, type Settings } from "./polled-action";

/** System output volume, shown on the touch strip. Pushing the dial or tapping the strip toggles mute. */
@action({ UUID: "com.jandubois.music.system-volume-dial" })
export class SystemVolumeDialAction extends PolledAction<VolumeState> {
	protected readonly poller = systemVolume;
	private readonly volume = dialAccumulator(systemVolume, changeVolumeBy);

	protected override render(action: Action<Settings>, state: VolumeState): void {
		this.showFeedback(
			action,
			levelFeedback("System Volume", state.muted ? "volume-muted" : "volume", state.volume, state.muted),
		);
	}

	override onDialRotate(ev: DialRotateEvent<Settings>): void {
		this.volume.add(ev.payload.ticks * LEVEL_PER_TICK);
	}

	override onDialDown(ev: DialDownEvent<Settings>): Promise<void> {
		return this.run(ev.action, toggleMute);
	}

	override onTouchTap(ev: TouchTapEvent<Settings>): Promise<void> {
		return this.run(ev.action, toggleMute);
	}
}

/** Brightness of the main display, shown on the touch strip. */
@action({ UUID: "com.jandubois.music.brightness-dial" })
export class BrightnessDialAction extends PolledAction<BrightnessState> {
	protected readonly poller = displayBrightness;
	private readonly brightness = dialAccumulator(displayBrightness, changeBrightnessBy);

	protected override render(action: Action<Settings>, state: BrightnessState): void {
		this.showFeedback(action, levelFeedback("Brightness", "brightness", state.brightness));
	}

	override onDialRotate(ev: DialRotateEvent<Settings>): void {
		this.brightness.add(ev.payload.ticks * LEVEL_PER_TICK);
	}
}
