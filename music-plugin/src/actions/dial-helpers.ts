import streamDeck, { type FeedbackPayload } from "@elgato/streamdeck";

import { DialAdjuster } from "../dial-adjuster.js";
import { errorMessage, type Poller } from "../poller.js";

/** Percentage points a level dial (volume, brightness) changes per tick. */
export const LEVEL_PER_TICK = 2;

function logDialError(error: unknown): void {
	streamDeck.logger.error(`Dial command failed: ${errorMessage(error)}`);
}

/** Adjuster for a 0–100 level dial (volume, brightness) that shows the new level as soon as the dial turns. */
export function levelAdjuster<T>(
	poller: Poller<T>,
	level: (state: T) => number | undefined,
	changeBy: (amount: number) => Promise<void>,
): DialAdjuster<T> {
	return new DialAdjuster(poller, level, () => 100, changeBy, logDialError);
}

/** Adjuster for a dial that changes some other value; see DialAdjuster. */
export function dialAdjuster<T>(
	poller: Poller<T>,
	value: (state: T) => number | undefined,
	maximum: (state: T) => number,
	changeBy: (amount: number) => Promise<void>,
): DialAdjuster<T> {
	return new DialAdjuster(poller, value, maximum, changeBy, logDialError);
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
