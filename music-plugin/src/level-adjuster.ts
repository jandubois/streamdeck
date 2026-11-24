import { Accumulator } from "./accumulator.js";
import type { Poller } from "./poller.js";

/**
 * Makes a level dial (volume, brightness) respond instantly: turning it immediately shows
 * the new target level, while the commands that actually change the level run in the
 * background. The target is shown until all commands have finished and a fresh poll has
 * confirmed the result, so stale polls can't make the display jump back.
 */
export class LevelAdjuster<T> {
	/** Level being changed to; undefined when no change is in progress. */
	private target: number | undefined;
	private readonly accumulator: Accumulator;

	/**
	 * @param poller The polled state the level is part of.
	 * @param level Extracts the level (0–100) from the state; undefined when unknown.
	 * @param changeBy Changes the actual level by the given amount.
	 * @param onError Reports a failed change.
	 */
	constructor(
		private readonly poller: Pick<Poller<T>, "current" | "publish" | "refresh">,
		private readonly level: (state: T) => number | undefined,
		changeBy: (amount: number) => Promise<void>,
		onError: (error: unknown) => void,
	) {
		this.accumulator = new Accumulator(changeBy, onError, () => void this.settle());
	}

	/** The level to display for `state`: the target while a change is in progress, else the polled level. */
	displayed(state: T): number | undefined {
		return this.target ?? this.level(state);
	}

	/** Changes the level by `amount`, clamped to 0–100, and immediately redisplays. */
	adjust(amount: number): void {
		const current = this.displayed(this.poller.current);
		if (current === undefined) {
			return;
		}
		const target = Math.min(100, Math.max(0, current + amount));
		if (target === current) {
			return;
		}
		this.target = target;
		// Send the clamped change, so e.g. turning past 100 and back down lands where shown.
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
