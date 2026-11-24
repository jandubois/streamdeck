import streamDeck from "@elgato/streamdeck";

import { getArtwork, getState } from "./music";
import { NOT_RUNNING_STATE, type PlayerState } from "./player-state";

const POLL_INTERVAL_MS = 1000;

type Listener = (state: PlayerState) => void;

/**
 * Polls Music.app and shares the result with every visible action, so one AppleScript
 * call per second serves the whole profile. Polling runs only while at least one
 * action is subscribed, i.e. while the Music profile is on screen.
 */
class NowPlaying {
	private readonly listeners = new Set<Listener>();
	private timer: NodeJS.Timeout | undefined;
	private polling = false;
	private refreshRequested = false;
	private lastError: string | undefined;
	private artworkTrackId: string | undefined;
	private artwork: string | undefined;

	current: PlayerState = NOT_RUNNING_STATE;

	/** Registers a listener, immediately calls it with the last known state, and returns an unsubscribe function. */
	subscribe(listener: Listener): () => void {
		this.listeners.add(listener);
		listener(this.current);
		if (this.timer === undefined) {
			this.timer = setInterval(() => void this.refresh(), POLL_INTERVAL_MS);
			void this.refresh();
		}
		return () => {
			this.listeners.delete(listener);
			if (this.listeners.size === 0 && this.timer !== undefined) {
				clearInterval(this.timer);
				this.timer = undefined;
			}
		};
	}

	/** Polls Music.app now; called on the timer and right after commands so keys update without waiting. */
	async refresh(): Promise<void> {
		if (this.polling) {
			// A poll that started before a command ran may report stale state; poll again once it finishes.
			this.refreshRequested = true;
			return;
		}
		this.polling = true;
		try {
			const state = await getState();
			this.lastError = undefined;
			this.updateArtwork(state);
			state.artwork = this.artwork;
			this.publish(state);
		} catch (error) {
			this.logPollError(error);
		} finally {
			this.polling = false;
		}
		if (this.refreshRequested) {
			this.refreshRequested = false;
			await this.refresh();
		}
	}

	private publish(state: PlayerState): void {
		this.current = state;
		for (const listener of this.listeners) {
			listener(state);
		}
	}

	/** Fetches artwork in the background whenever the track changes, then republishes the state with it. */
	private updateArtwork(state: PlayerState): void {
		const trackId = state.track?.id;
		if (trackId === this.artworkTrackId) {
			return;
		}
		this.artworkTrackId = trackId;
		this.artwork = undefined;
		if (trackId === undefined) {
			return;
		}
		getArtwork()
			.then((artwork) => {
				if (this.artworkTrackId === trackId) {
					this.artwork = artwork;
					this.publish({ ...this.current, artwork });
				}
			})
			.catch((error) => streamDeck.logger.error(`Fetching artwork failed: ${errorMessage(error)}`));
	}

	/** Logs each distinct polling error once, instead of once per second. */
	private logPollError(error: unknown): void {
		const message = errorMessage(error);
		if (message !== this.lastError) {
			this.lastError = message;
			streamDeck.logger.error(`Reading Music.app state failed: ${message}`);
		}
	}
}

export function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

export const nowPlaying = new NowPlaying();
