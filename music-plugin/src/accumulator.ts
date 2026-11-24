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

	constructor(
		private readonly apply: (amount: number) => Promise<void>,
		private readonly onError: (error: unknown) => void,
	) {}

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
	}
}
