import { Accumulator } from "./accumulator.js";
import type { Poller } from "./poller.js";

/**
 * Makes a dial that adjusts a value (volume, brightness, playback position) respond
 * instantly: turning it immediately shows the new target value, while the commands that
 * actually change the value run in the background. The target is shown until all commands
 * have finished and a fresh poll has confirmed the result, so stale polls can't make the
 * display jump back.
 */
export class DialAdjuster<T> {
	/** Value being changed to; undefined when no change is in progress. */
	private target: number | undefined;
	private readonly accumulator: Accumulator;

	/**
	 * @param poller The polled state the value is part of.
	 * @param value Extracts the value from the state; undefined when unknown.
	 * @param maximum Upper limit of the value for the state (the lower limit is 0).
	 * @param changeBy Changes the actual value by the given amount.
	 * @param onError Reports a failed change.
	 */
	constructor(
		private readonly poller: Pick<Poller<T>, "current" | "publish" | "refresh">,
		private readonly value: (state: T) => number | undefined,
		private readonly maximum: (state: T) => number,
		changeBy: (amount: number) => Promise<void>,
		onError: (error: unknown) => void,
	) {
		this.accumulator = new Accumulator(changeBy, onError, () => void this.settle());
	}

	/** The value to display for `state`: the target while a change is in progress, else the polled value. */
	displayed(state: T): number | undefined {
		return this.target ?? this.value(state);
	}

	/** Changes the value by `amount`, clamped to 0–maximum, and immediately redisplays. */
	adjust(amount: number): void {
		const state = this.poller.current;
		const current = this.displayed(state);
		if (current === undefined) {
			return;
		}
		const target = Math.min(this.maximum(state), Math.max(0, current + amount));
		if (target === current) {
			return;
		}
		this.target = target;
		// Send the clamped change, so e.g. turning past the maximum and back lands where shown.
		this.accumulator.add(target - current);
		this.redisplay();
	}

	private async settle(): Promise<void> {
		await this.poller.refresh();
		if (!this.accumulator.busy) {
			this.target = undefined;
			this.redisplay();
		}
	}

	/** Re-renders every action showing this state. */
	private redisplay(): void {
		this.poller.publish(this.poller.current);
	}
}
