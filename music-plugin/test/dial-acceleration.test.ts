import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DialAcceleration } from "../src/dial-acceleration.js";

/** An acceleration whose clock the test sets. */
function acceleration() {
	let time = 0;
	const dial = new DialAcceleration(() => time);
	/** Reports a rotate event `delayMs` after the previous one and returns the steps to apply. */
	const turn = (ticks: number, delayMs = 120) => {
		time += delayMs;
		return dial.steps(ticks);
	};
	return { turn };
}

describe("DialAcceleration", () => {
	it("applies single clicks one step each", () => {
		const { turn } = acceleration();
		for (let i = 0; i < 5; i++) {
			assert.equal(turn(1, 1800), 1);
		}
	});

	it("doesn't accelerate a moderate turn", () => {
		const { turn } = acceleration();
		assert.deepEqual([turn(1), turn(1), turn(1), turn(2), turn(1), turn(1)], [1, 1, 1, 2, 1, 1]);
	});

	it("accelerates a fast spin, up to the maximum factor", () => {
		const { turn } = acceleration();
		// The window holds 3 ticks (factor 1), then 7 (2.5), then 11 (4.5, capped at 4), then 16 (capped).
		assert.deepEqual([turn(3), turn(4), turn(4), turn(8)], [3, 10, 16, 32]);
	});

	it("accelerates turning down the same way", () => {
		const { turn } = acceleration();
		assert.deepEqual([turn(-3), turn(-4)], [-3, -10]);
	});

	it("starts over when the direction reverses", () => {
		const { turn } = acceleration();
		turn(4);
		turn(4);
		assert.equal(turn(-1), -1);
	});

	it("starts over after a pause", () => {
		const { turn } = acceleration();
		turn(4);
		turn(4);
		assert.equal(turn(1, 600), 1);
	});

	it("rounds to whole steps, the same way in both directions", () => {
		const up = acceleration();
		up.turn(2);
		// The window holds 5 ticks, factor 1.5: 4.5 steps round to 5.
		assert.equal(up.turn(3), 5);
		const down = acceleration();
		down.turn(-2);
		assert.equal(down.turn(-3), -5);
	});
});
