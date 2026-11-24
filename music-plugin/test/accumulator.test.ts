import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { Accumulator } from "../src/accumulator.js";

const failOnError = (error: unknown) => assert.fail(`unexpected error: ${String(error)}`);

/** A command whose completion the test controls, recording the amounts it was called with. */
function controllableCommand() {
	const calls: number[] = [];
	const pending: (() => void)[] = [];
	const apply = (amount: number) => {
		calls.push(amount);
		return new Promise<void>((resolve) => pending.push(resolve));
	};
	const finishNext = async () => {
		pending.shift()?.();
		// Let the accumulator's drain loop observe the completion.
		await new Promise((resolve) => setImmediate(resolve));
	};
	return { calls, apply, finishNext };
}

describe("Accumulator", () => {
	it("applies a single input immediately", async () => {
		const command = controllableCommand();
		const accumulator = new Accumulator(command.apply, failOnError);
		accumulator.add(5);
		assert.deepEqual(command.calls, [5]);
		await command.finishNext();
		assert.deepEqual(command.calls, [5]);
	});

	it("sums inputs that arrive while a call is running into one call", async () => {
		const command = controllableCommand();
		const accumulator = new Accumulator(command.apply, failOnError);
		accumulator.add(5);
		accumulator.add(5);
		accumulator.add(-2);
		accumulator.add(4);
		assert.deepEqual(command.calls, [5]);
		await command.finishNext();
		assert.deepEqual(command.calls, [5, 7]);
		await command.finishNext();
		assert.deepEqual(command.calls, [5, 7]);
	});

	it("skips the follow-up call when queued inputs cancel out", async () => {
		const command = controllableCommand();
		const accumulator = new Accumulator(command.apply, failOnError);
		accumulator.add(5);
		accumulator.add(3);
		accumulator.add(-3);
		await command.finishNext();
		assert.deepEqual(command.calls, [5]);
	});

	it("reports errors and keeps processing later inputs", async () => {
		const errors: unknown[] = [];
		const calls: number[] = [];
		const accumulator = new Accumulator(async (amount) => {
			calls.push(amount);
			if (amount === 1) {
				throw new Error("boom");
			}
		}, (error) => errors.push(error));
		accumulator.add(1);
		await new Promise((resolve) => setImmediate(resolve));
		accumulator.add(2);
		await new Promise((resolve) => setImmediate(resolve));
		assert.deepEqual(calls, [1, 2]);
		assert.equal(errors.length, 1);
		assert.equal((errors[0] as Error).message, "boom");
	});
});

describe("Accumulator settling", () => {
	it("reports busy until all inputs are applied, then calls onSettled once", async () => {
		const command = controllableCommand();
		let settled = 0;
		const accumulator = new Accumulator(command.apply, failOnError, () => settled++);
		assert.equal(accumulator.busy, false);
		accumulator.add(1);
		accumulator.add(1);
		assert.equal(accumulator.busy, true);
		await command.finishNext();
		assert.equal(accumulator.busy, true);
		assert.equal(settled, 0);
		await command.finishNext();
		assert.equal(accumulator.busy, false);
		assert.equal(settled, 1);
	});

	it("accepts new inputs from within onSettled", async () => {
		const calls: number[] = [];
		let settled = 0;
		const accumulator: Accumulator = new Accumulator(
			async (amount) => {
				calls.push(amount);
			},
			failOnError,
			() => {
				settled++;
				if (settled === 1) {
					accumulator.add(3);
				}
			},
		);
		accumulator.add(2);
		await new Promise((resolve) => setImmediate(resolve));
		await new Promise((resolve) => setImmediate(resolve));
		assert.deepEqual(calls, [2, 3]);
		assert.equal(settled, 2);
	});
});
