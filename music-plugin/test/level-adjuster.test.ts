import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LevelAdjuster } from "../src/level-adjuster.js";
import { Poller } from "../src/poller.js";

const tick = () => new Promise((resolve) => setImmediate(resolve));
const noErrors = (error: unknown) => assert.fail(`unexpected error: ${String(error)}`);

/**
 * A simulated device level: `changeBy` commands and polls complete only when the test says
 * so, like the real AppleScript calls that take a few hundred milliseconds.
 */
function simulatedLevel(initial: number) {
	let actual = initial;
	const pendingChanges: (() => void)[] = [];
	const pendingPolls: (() => void)[] = [];
	const changes: number[] = [];
	const poller = new Poller<number>(
		"level",
		() => new Promise((resolve) => pendingPolls.push(() => resolve(actual))),
		initial,
		(message) => assert.fail(message),
	);
	const changeBy = (amount: number) => {
		changes.push(amount);
		return new Promise<void>((resolve) =>
			pendingChanges.push(() => {
				actual = Math.min(100, Math.max(0, actual + amount));
				resolve();
			}),
		);
	};
	const adjuster = new LevelAdjuster<number>(poller, (state) => state, changeBy, noErrors);
	/** What a dial would display right now. */
	const shown = () => adjuster.displayed(poller.current);
	const finishChange = async () => {
		pendingChanges.shift()?.();
		await tick();
	};
	const finishPoll = async () => {
		pendingPolls.shift()?.();
		await tick();
	};
	return { poller, adjuster, shown, changes, finishChange, finishPoll, actual: () => actual };
}

describe("LevelAdjuster", () => {
	it("shows the new level immediately, before the change completes", () => {
		const level = simulatedLevel(50);
		level.adjuster.adjust(2);
		assert.equal(level.shown(), 52);
		assert.equal(level.actual(), 50);
	});

	it("re-renders listeners immediately when adjusted", () => {
		const level = simulatedLevel(50);
		const seen: (number | undefined)[] = [];
		const unsubscribe = level.poller.subscribe((state) => seen.push(level.adjuster.displayed(state)));
		level.adjuster.adjust(2);
		unsubscribe();
		assert.deepEqual(seen, [50, 52]);
	});

	it("keeps showing the target while a stale poll arrives", async () => {
		const level = simulatedLevel(50);
		void level.poller.refresh(); // timer poll started before the dial was turned
		level.adjuster.adjust(2);
		await level.finishPoll(); // reports the old level 50
		assert.equal(level.poller.current, 50);
		assert.equal(level.shown(), 52);
	});

	it("shows the polled level again once the change is confirmed", async () => {
		const level = simulatedLevel(50);
		level.adjuster.adjust(2);
		await level.finishChange();
		assert.equal(level.shown(), 52);
		await level.finishPoll(); // confirming poll
		assert.equal(level.poller.current, 52);
		assert.equal(level.shown(), 52);
		// No target is pending anymore: a later outside change shows up directly.
		level.poller.publish(40);
		assert.equal(level.shown(), 40);
	});

	it("accumulates rapid turns into the target and into a single follow-up change", async () => {
		const level = simulatedLevel(50);
		level.adjuster.adjust(2);
		level.adjuster.adjust(2);
		level.adjuster.adjust(2);
		assert.equal(level.shown(), 56);
		await level.finishChange();
		await level.finishChange();
		assert.deepEqual(level.changes, [2, 4]);
		assert.equal(level.actual(), 56);
	});

	it("clamps at 100 so turning back down lands where shown", async () => {
		const level = simulatedLevel(98);
		level.adjuster.adjust(2);
		level.adjuster.adjust(2);
		level.adjuster.adjust(2);
		assert.equal(level.shown(), 100);
		level.adjuster.adjust(-2);
		assert.equal(level.shown(), 98);
		await level.finishChange();
		await level.finishChange();
		await level.finishPoll();
		assert.equal(level.actual(), 98);
		assert.equal(level.shown(), 98);
	});

	it("ignores turns while the level is unknown", () => {
		const poller = new Poller<number | undefined>("level", () => new Promise(() => {}), undefined, assert.fail);
		const adjuster = new LevelAdjuster<number | undefined>(poller, (state) => state, () => assert.fail("changed"), noErrors);
		adjuster.adjust(2);
		assert.equal(adjuster.displayed(poller.current), undefined);
	});
});
