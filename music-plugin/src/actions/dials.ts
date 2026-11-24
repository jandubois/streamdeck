import streamDeck, {
	action,
	type Action,
	type DialDownEvent,
	type DialRotateEvent,
	type TouchTapEvent,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";

import { Accumulator } from "../accumulator";
import { marqueeFrame } from "../marquee";
import * as music from "../music";
import { errorMessage, nowPlaying } from "../now-playing";
import { formatTime, type PlayerState, progressPercent } from "../player-state";
import { MusicAction } from "./music-action";

type Settings = Record<string, never>;

const SEEK_SECONDS_PER_TICK = 5;
const VOLUME_PER_TICK = 2;

/** Width and font of the "track" item in layouts/track.json; titles wider than this scroll. */
const TITLE_WIDTH = 120;
const TITLE_FONT_SIZE = 15;
/** NSFont weight matching the layout's font weight 600 (semibold). */
const TITLE_FONT_WEIGHT = 0.3;
const MARQUEE_INTERVAL_MS = 250;

/** Scrolling state of the title on one dial. */
type TitleMarquee = {
	title: string;
	frame: number;
	timer?: NodeJS.Timeout;
};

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
 * Touch strip shows artwork, title, artist, and progress; titles too long to fit scroll
 * like a marquee. Rotating seeks within the track; pushing the dial or tapping the strip
 * toggles play/pause.
 */
@action({ UUID: "com.jandubois.music.track-dial" })
export class TrackDialAction extends MusicAction {
	private readonly seek = dialAccumulator(music.seekBy);
	private readonly marquees = new Map<string, TitleMarquee>();

	override onWillAppear(ev: WillAppearEvent<Settings>): void {
		this.stopMarquee(ev.action.id);
		super.onWillAppear(ev);
	}

	override onWillDisappear(ev: WillDisappearEvent<Settings>): void {
		this.stopMarquee(ev.action.id);
		super.onWillDisappear(ev);
	}

	protected override render(action: Action<Settings>, state: PlayerState): void {
		const track = state.track;
		this.showTitle(action, track?.name ?? "Music");
		this.showFeedback(action, {
			art: state.artwork ?? "imgs/keys/now-playing.svg",
			artist: track?.artist ?? (state.running ? "Nothing playing" : "Not running"),
			time: track ? `${formatTime(state.position)} / ${formatTime(track.duration)}` : "",
			progress: progressPercent(state),
		});
	}

	/** Shows a new title, then starts scrolling it if it turns out to be wider than the title item. */
	private showTitle(action: Action<Settings>, title: string): void {
		if (this.marquees.get(action.id)?.title === title) {
			return;
		}
		this.stopMarquee(action.id);
		const marquee: TitleMarquee = { title, frame: 0 };
		this.marquees.set(action.id, marquee);
		this.showFeedback(action, { track: title });

		music
			.textWidth(title, TITLE_FONT_SIZE, TITLE_FONT_WEIGHT)
			.then((width) => {
				// The title may have changed, or the dial disappeared, while measuring.
				if (this.marquees.get(action.id) !== marquee || width <= TITLE_WIDTH) {
					return;
				}
				marquee.timer = setInterval(() => {
					marquee.frame++;
					this.showFeedback(action, { track: marqueeFrame(title, marquee.frame) });
				}, MARQUEE_INTERVAL_MS);
			})
			.catch((error) => streamDeck.logger.error(`Measuring title width failed: ${errorMessage(error)}`));
	}

	private stopMarquee(actionId: string): void {
		clearInterval(this.marquees.get(actionId)?.timer);
		this.marquees.delete(actionId);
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
 * the dial or tapping the strip mutes Music (volume 0) or restores its previous volume.
 */
@action({ UUID: "com.jandubois.music.volume-dial" })
export class VolumeDialAction extends MusicAction {
	private readonly volume = dialAccumulator(music.changeVolumeBy);

	protected override render(action: Action<Settings>, state: PlayerState): void {
		const muted = state.running && state.volume === 0;
		this.showFeedback(action, {
			title: "Music Volume",
			icon: `imgs/keys/${muted ? "volume-muted" : "volume"}.svg`,
			value: !state.running ? "–" : muted ? "Muted" : `${Math.round(state.volume)}%`,
			indicator: state.volume,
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
