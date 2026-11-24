import { nowPlaying } from "../now-playing.js";
import type { PlayerState } from "../player-state.js";
import { PolledAction } from "./polled-action.js";

/** Base class for actions that display and control Music.app. */
export abstract class MusicAction extends PolledAction<PlayerState> {
	protected readonly poller = nowPlaying;
}
