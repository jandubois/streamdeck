import streamDeck from "@elgato/streamdeck";

const POLL_INTERVAL_MS = 1000;

type Listener<T> = (state: T) => void;

export function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/**
 * Polls some state once per second and shares it with every subscribed action, so one
 * query serves all visible actions. Polling runs only while something is subscribed, i.e.
 * while an action using this state is on screen.
 */
export class Poller<T> {
	private readonly listeners = new Set<Listener<T>>();
	private timer: NodeJS.Timeout | undefined;
	private polling = false;
	private refreshRequested = false;
	private lastError: string | undefined;

	/**
	 * @param description What is polled, for error messages.
	 * @param fetch Reads the current state.
	 * @param current State reported before the first poll completes.
	 */
	constructor(
		private readonly description: string,
		private readonly fetch: () => Promise<T>,
		public current: T,
	) {}

	/** Registers a listener, immediately calls it with the last known state, and returns an unsubscribe function. */
	subscribe(listener: Listener<T>): () => void {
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

	/** Polls now; called on the timer and right after commands so actions update without waiting. */
	async refresh(): Promise<void> {
		if (this.polling) {
			// A poll that started before a command ran may report stale state; poll again once it finishes.
			this.refreshRequested = true;
			return;
		}
		this.polling = true;
		try {
			const state = await this.fetch();
			this.lastError = undefined;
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

	/** Sends a new state to all listeners; also used to publish data fetched outside the regular poll. */
	publish(state: T): void {
		this.current = state;
		for (const listener of this.listeners) {
			listener(state);
		}
	}

	/** Logs each distinct polling error once, instead of once per second. */
	private logPollError(error: unknown): void {
		const message = errorMessage(error);
		if (message !== this.lastError) {
			this.lastError = message;
			streamDeck.logger.error(`Reading ${this.description} failed: ${message}`);
		}
	}
}
