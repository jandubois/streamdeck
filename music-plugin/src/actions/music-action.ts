import { nowPlaying } from "../now-playing";
import type { PlayerState } from "../player-state";
import { PolledAction } from "./polled-action";

/** Base class for actions that display and control Music.app. */
export abstract class MusicAction extends PolledAction<PlayerState> {
	protected readonly poller = nowPlaying;
}
