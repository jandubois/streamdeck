/**
 * Coalesces rapid numeric inputs (e.g. dial ticks) into as few calls as possible.
 *
 * Each AppleScript call takes a few hundred milliseconds, so spinning a dial would
 * otherwise queue up a long backlog. While one call is running, further inputs are
 * summed and sent together as a single call once it finishes.
 */
export class Accumulator {
	private pending = 0;
	private running = false;

	/**
	 * @param apply Applies a summed amount.
	 * @param onError Reports a failed `apply`; later inputs are still processed.
	 * @param onSettled Called whenever all inputs so far have been applied.
	 */
	constructor(
		private readonly apply: (amount: number) => Promise<void>,
		private readonly onError: (error: unknown) => void,
		private readonly onSettled: () => void = () => {},
	) {}

	/** Whether inputs are still waiting to be applied or being applied. */
	get busy(): boolean {
		return this.running || this.pending !== 0;
	}

	add(amount: number): void {
		this.pending += amount;
		if (!this.running) {
			void this.drain();
		}
	}

	private async drain(): Promise<void> {
		this.running = true;
		try {
			while (this.pending !== 0) {
				const amount = this.pending;
				this.pending = 0;
				try {
					await this.apply(amount);
				} catch (error) {
					this.onError(error);
				}
			}
		} finally {
			this.running = false;
		}
		this.onSettled();
	}
}
