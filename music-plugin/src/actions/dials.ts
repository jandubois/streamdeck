import streamDeck, {
	action,
	type Action,
	type DialDownEvent,
	type DialRotateEvent,
	type TouchTapEvent,
} from "@elgato/streamdeck";

import { Accumulator } from "../accumulator";
import * as music from "../music";
import { errorMessage, nowPlaying } from "../now-playing";
import { formatTime, type PlayerState, progressPercent } from "../player-state";
import { MusicAction } from "./music-action";

type Settings = Record<string, never>;

const SEEK_SECONDS_PER_TICK = 5;
const VOLUME_PER_TICK = 2;

/** Accumulator that applies a Music.app command for the summed dial ticks, then refreshes the display. */
function dialAccumulator(apply: (amount: number) => Promise<void>): Accumulator {
	return new Accumulator(
		async (amount) => {
			await apply(amount);
			await nowPlaying.refresh();
		},
		(error) => streamDeck.logger.error(`Music dial command failed: ${errorMessage(error)}`),
	);
}

/**
 * Touch strip shows artwork, title, artist, and progress. Rotating seeks within the
 * track; pushing the dial or tapping the strip toggles play/pause.
 */
@action({ UUID: "com.jandubois.music.track-dial" })
export class TrackDialAction extends MusicAction {
	private readonly seek = dialAccumulator(music.seekBy);

	protected override render(action: Action<Settings>, state: PlayerState): void {
		const track = state.track;
		this.showFeedback(action, {
			art: state.artwork ?? "imgs/keys/now-playing.svg",
			track: track?.name ?? "Music",
			artist: track?.artist ?? (state.running ? "Nothing playing" : "Not running"),
			time: track ? `${formatTime(state.position)} / ${formatTime(track.duration)}` : "",
			progress: progressPercent(state),
		});
	}

	override onDialRotate(ev: DialRotateEvent<Settings>): void {
		this.seek.add(ev.payload.ticks * SEEK_SECONDS_PER_TICK);
	}

	override onDialDown(ev: DialDownEvent<Settings>): Promise<void> {
		return this.run(ev.action, music.playPause);
	}

	override onTouchTap(ev: TouchTapEvent<Settings>): Promise<void> {
		return this.run(ev.action, music.playPause);
	}
}

/**
 * Controls Music.app's own volume slider, independent of the system volume. Pushing
 * the dial or tapping the strip toggles Music's mute.
 */
@action({ UUID: "com.jandubois.music.volume-dial" })
export class VolumeDialAction extends MusicAction {
	private readonly volume = dialAccumulator(music.changeVolumeBy);

	protected override render(action: Action<Settings>, state: PlayerState): void {
		this.showFeedback(action, {
			title: "Music Volume",
			icon: `imgs/keys/${state.muted ? "volume-muted" : "volume"}.svg`,
			value: !state.running ? "–" : state.muted ? "Muted" : `${Math.round(state.volume)}%`,
			indicator: state.muted ? 0 : state.volume,
		});
	}

	override onDialRotate(ev: DialRotateEvent<Settings>): void {
		this.volume.add(ev.payload.ticks * VOLUME_PER_TICK);
	}

	override onDialDown(ev: DialDownEvent<Settings>): Promise<void> {
		return this.run(ev.action, music.toggleMute);
	}

	override onTouchTap(ev: TouchTapEvent<Settings>): Promise<void> {
		return this.run(ev.action, music.toggleMute);
	}
}
