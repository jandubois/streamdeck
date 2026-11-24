import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { Poller } from "../src/poller.js";

/** A fetch whose results the test supplies one at a time. */
function controllableFetch() {
	const pending: ((value: number) => void)[] = [];
	let calls = 0;
	const fetch = () => {
		calls++;
		return new Promise<number>((resolve) => pending.push(resolve));
	};
	const resolveNext = async (value: number) => {
		pending.shift()?.(value);
		await new Promise((resolve) => setImmediate(resolve));
	};
	return { fetch, resolveNext, calls: () => calls };
}

const noErrors = (message: string) => assert.fail(`unexpected error: ${message}`);

describe("Poller.refresh", () => {
	it("publishes the fetched state", async () => {
		const source = controllableFetch();
		const poller = new Poller("test", source.fetch, 0, noErrors);
		const refreshed = poller.refresh();
		await source.resolveNext(7);
		await refreshed;
		assert.equal(poller.current, 7);
	});

	it("resolves only after a poll that started after the call, when one was already running", async () => {
		const source = controllableFetch();
		const poller = new Poller("test", source.fetch, 0, noErrors);
		void poller.refresh(); // e.g. the timer's poll, started before a change
		let done = false;
		const refreshed = poller.refresh().then(() => (done = true)); // requested after the change
		await source.resolveNext(1); // stale result of the first poll
		assert.equal(poller.current, 1);
		assert.equal(done, false);
		assert.equal(source.calls(), 2);
		await source.resolveNext(2); // fresh result
		await refreshed;
		assert.equal(done, true);
		assert.equal(poller.current, 2);
	});

	it("shares one follow-up poll among all callers that asked while a poll was running", async () => {
		const source = controllableFetch();
		const poller = new Poller("test", source.fetch, 0, noErrors);
		void poller.refresh();
		const a = poller.refresh();
		const b = poller.refresh();
		await source.resolveNext(1);
		await source.resolveNext(2);
		await Promise.all([a, b]);
		assert.equal(source.calls(), 2);
	});

	it("logs a failing poll once per distinct error and keeps the last state", async () => {
		const messages: string[] = [];
		const poller = new Poller("test state", () => Promise.reject(new Error("boom")), 5, (m) => messages.push(m));
		await poller.refresh();
		await poller.refresh();
		assert.equal(poller.current, 5);
		assert.deepEqual(messages, ["Reading test state failed: boom"]);
	});
});

describe("Poller.subscribe", () => {
	it("immediately calls a new listener with the current state", () => {
		const poller = new Poller("test", () => new Promise<number>(() => {}), 3, noErrors);
		const seen: number[] = [];
		const unsubscribe = poller.subscribe((state) => seen.push(state));
		unsubscribe();
		assert.deepEqual(seen, [3]);
	});

	it("stops notifying a listener after it unsubscribes", () => {
		const poller = new Poller("test", () => new Promise<number>(() => {}), 0, noErrors);
		const seen: number[] = [];
		const unsubscribe = poller.subscribe((state) => seen.push(state));
		poller.publish(1);
		unsubscribe();
		poller.publish(2);
		assert.deepEqual(seen, [0, 1]);
	});
});
