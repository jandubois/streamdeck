import { action, type Action, type KeyDownEvent } from "@elgato/streamdeck";

import * as music from "../music.js";
import type { PlayerState } from "../player-state.js";
import { MusicAction } from "./music-action.js";
import type { Settings } from "./polled-action.js";

const keyImage = (name: string) => `imgs/keys/${name}.svg`;

@action({ UUID: "com.jandubois.music.play-pause" })
export class PlayPauseAction extends MusicAction {
	protected override render(action: Action<Settings>, state: PlayerState): void {
		this.showImage(action, keyImage(state.playing ? "pause" : "play"));
	}

	override onKeyDown(ev: KeyDownEvent<Settings>): Promise<void> {
		return this.run(ev.action, music.playPause);
	}
}

@action({ UUID: "com.jandubois.music.next" })
export class NextAction extends MusicAction {
	override onKeyDown(ev: KeyDownEvent<Settings>): Promise<void> {
		return this.run(ev.action, music.nextTrack);
	}
}

@action({ UUID: "com.jandubois.music.previous" })
export class PreviousAction extends MusicAction {
	override onKeyDown(ev: KeyDownEvent<Settings>): Promise<void> {
		return this.run(ev.action, music.backTrack);
	}
}

@action({ UUID: "com.jandubois.music.shuffle" })
export class ShuffleAction extends MusicAction {
	protected override render(action: Action<Settings>, state: PlayerState): void {
		this.showImage(action, keyImage(state.shuffle ? "shuffle-on" : "shuffle-off"));
	}

	override onKeyDown(ev: KeyDownEvent<Settings>): Promise<void> {
		return this.run(ev.action, music.toggleShuffle);
	}
}

@action({ UUID: "com.jandubois.music.repeat" })
export class RepeatAction extends MusicAction {
	protected override render(action: Action<Settings>, state: PlayerState): void {
		this.showImage(action, keyImage(`repeat-${state.repeat}`));
	}

	override onKeyDown(ev: KeyDownEvent<Settings>): Promise<void> {
		return this.run(ev.action, music.cycleRepeat);
	}
}

@action({ UUID: "com.jandubois.music.favorite" })
export class FavoriteAction extends MusicAction {
	protected override render(action: Action<Settings>, state: PlayerState): void {
		this.showImage(action, keyImage(state.track?.favorited ? "favorite-on" : "favorite-off"));
	}

	override onKeyDown(ev: KeyDownEvent<Settings>): Promise<void> {
		return this.run(ev.action, music.toggleFavorite);
	}
}

/** Shows the current track's album artwork; pressing it hides Music.app when frontmost, otherwise brings it to the front. */
@action({ UUID: "com.jandubois.music.now-playing" })
export class NowPlayingAction extends MusicAction {
	protected override render(action: Action<Settings>, state: PlayerState): void {
		this.showImage(action, state.artwork ?? keyImage("now-playing"));
	}

	override onKeyDown(ev: KeyDownEvent<Settings>): Promise<void> {
		return this.run(ev.action, music.toggleMusicVisibility);
	}
}
