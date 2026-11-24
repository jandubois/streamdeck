import streamDeck, { type FeedbackPayload } from "@elgato/streamdeck";

import { Accumulator } from "../accumulator";
import { errorMessage } from "../poller";

/** Percentage points a level dial (volume, brightness) changes per tick. */
export const LEVEL_PER_TICK = 2;

/** Accumulator that applies a command for the summed dial ticks, then refreshes the state the dial shows. */
export function dialAccumulator(
	poller: { refresh(): Promise<void> },
	apply: (amount: number) => Promise<void>,
): Accumulator {
	return new Accumulator(
		async (amount) => {
			await apply(amount);
			await poller.refresh();
		},
		(error) => streamDeck.logger.error(`Dial command failed: ${errorMessage(error)}`),
	);
}

/**
 * Touch strip content for a level dial using the built-in $B1 layout: title, icon,
 * percentage, and a bar. `level` is undefined when the level can't be read.
 */
export function levelFeedback(title: string, icon: string, level: number | undefined, muted = false): FeedbackPayload {
	return {
		title,
		icon: `imgs/keys/${icon}.svg`,
		value: level === undefined ? "–" : muted ? "Muted" : `${Math.round(level)}%`,
		indicator: muted ? 0 : (level ?? 0),
	};
}
