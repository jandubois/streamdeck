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
	/** The poll currently running, if any. */
	private inFlight: Promise<void> | undefined;
	/** A poll queued to start after the running one, shared by all callers that asked meanwhile. */
	private queued: Promise<void> | undefined;
	private lastError: string | undefined;

	/**
	 * @param description What is polled, for error messages.
	 * @param fetch Reads the current state.
	 * @param current State reported before the first poll completes.
	 * @param logError Reports polling errors.
	 */
	constructor(
		private readonly description: string,
		private readonly fetch: () => Promise<T>,
		public current: T,
		private readonly logError: (message: string) => void,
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

	/**
	 * Polls now; called on the timer and right after commands so actions update without
	 * waiting. Resolves once a poll that started after this call has been published, so
	 * callers that just changed something see the change reflected.
	 */
	refresh(): Promise<void> {
		if (this.inFlight === undefined) {
			this.inFlight = this.poll().finally(() => {
				this.inFlight = undefined;
			});
			return this.inFlight;
		}
		// The running poll may have started before the caller's change; queue one follow-up poll.
		this.queued ??= this.inFlight.then(() => {
			this.queued = undefined;
			return this.refresh();
		});
		return this.queued;
	}

	private async poll(): Promise<void> {
		try {
			const state = await this.fetch();
			this.lastError = undefined;
			this.publish(state);
		} catch (error) {
			this.logPollError(error);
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
			this.logError(`Reading ${this.description} failed: ${message}`);
		}
	}
}
