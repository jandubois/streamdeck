/**
 * Ticks per rotate event that still move one step per tick. Stream Deck batches dial input
 * into one event about every 120 ms, so ticks per event measure how fast the dial turns.
 * Measured on this Stream Deck: single clicks and moderate turns give 1–2 ticks per event,
 * a fast spin 3–10.
 */
const UNACCELERATED_TICKS = 2;

/** Increase of the step factor per tick in the event above UNACCELERATED_TICKS. */
const FACTOR_PER_TICK = 0.5;

const MAX_FACTOR = 4;

/**
 * The number of steps a dial moves for a rotate event of `ticks` (negative when turning left),
 * accelerating like a mouse pointer: single clicks and moderate turns move one step per tick,
 * a fast spin up to MAX_FACTOR steps per tick.
 *
 * Only the current event counts, so the slow ticks at the end of a spin, while the dial comes
 * to rest, move one step each again instead of keeping the spin's speed.
 */
export function acceleratedSteps(ticks: number): number {
	const speed = Math.abs(ticks);
	const factor = Math.min(MAX_FACTOR, 1 + Math.max(0, speed - UNACCELERATED_TICKS) * FACTOR_PER_TICK);
	// Rounds the magnitude, so turning either way moves the same distance.
	return Math.sign(ticks) * Math.round(speed * factor);
}
