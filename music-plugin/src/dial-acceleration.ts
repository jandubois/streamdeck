/**
 * How far back rotate events count toward the dial's speed. Stream Deck batches dial input
 * into one event about every 120 ms, so this spans the current event and the two before it.
 */
const WINDOW_MS = 250;

/**
 * Ticks within the window that still move one step per tick. Measured on this Stream Deck:
 * single clicks give 1, a moderate turn up to 4, and a fast spin 6–16.
 */
const UNACCELERATED_TICKS = 4;

/** Increase of the step factor per tick in the window above UNACCELERATED_TICKS. */
const FACTOR_PER_TICK = 0.5;

const MAX_FACTOR = 4;

type RotateEvent = { time: number; ticks: number };

/**
 * Makes a dial move further per tick the faster it turns, like pointer acceleration: single
 * clicks and moderate turns move one step per tick, a fast spin up to MAX_FACTOR steps per
 * tick. Reversing direction starts over, so fine adjustments back are never accelerated.
 */
export class DialAcceleration {
	/** Recent rotate events, all in the same direction, oldest first. */
	private recent: RotateEvent[] = [];

	constructor(private readonly now: () => number = Date.now) {}

	/** The number of steps to move for a rotate event of `ticks` (negative when turning left). */
	steps(ticks: number): number {
		const time = this.now();
		if (this.recent.length > 0 && Math.sign(this.recent[0].ticks) !== Math.sign(ticks)) {
			this.recent = [];
		}
		this.recent = this.recent.filter((event) => time - event.time < WINDOW_MS);
		this.recent.push({ time, ticks });

		const speed = this.recent.reduce((sum, event) => sum + Math.abs(event.ticks), 0);
		const factor = Math.min(MAX_FACTOR, 1 + Math.max(0, speed - UNACCELERATED_TICKS) * FACTOR_PER_TICK);
		// Rounds the magnitude, so turning either way moves the same distance.
		return Math.sign(ticks) * Math.round(Math.abs(ticks) * factor);
	}
}
