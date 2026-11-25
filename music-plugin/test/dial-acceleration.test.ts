import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { acceleratedSteps } from "../src/dial-acceleration.js";

describe("acceleratedSteps", () => {
	it("moves single clicks and moderate turns one step per tick", () => {
		assert.deepEqual([1, 2, -1, -2].map(acceleratedSteps), [1, 2, -1, -2]);
	});

	it("accelerates fast turns, up to the maximum factor", () => {
		// Factors 1.5, 2, 3, then capped at 4.
		assert.deepEqual([3, 4, 6, 10].map(acceleratedSteps), [5, 8, 18, 40]);
	});

	it("accelerates turning down the same way, rounding the magnitude", () => {
		assert.deepEqual([-3, -4, -6, -10].map(acceleratedSteps), [-5, -8, -18, -40]);
	});

	it("moves the slow ticks at the end of a fast spin one step each", () => {
		// Recorded: a fast reverse spin slowing down until the dial was pushed.
		assert.deepEqual([-2, -6, -4, -1, -1].map(acceleratedSteps), [-2, -18, -8, -1, -1]);
	});

	it("doesn't move for an event without ticks", () => {
		assert.equal(acceleratedSteps(0), 0);
	});
});
