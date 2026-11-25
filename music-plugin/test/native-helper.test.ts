import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { parseVolume } from "../src/levels.js";
import { HelperProcess } from "../src/native-helper.js";

/** The helper as built by `npm run build:native`, which `npm test` runs first. */
const HELPER = fileURLToPath(new URL("../../com.jandubois.music.sdPlugin/bin/macos-helper", import.meta.url));

const applescript = (script: string) => ({ command: "applescript", script }) as const;

describe("HelperProcess with the macOS helper", () => {
	const helper = new HelperProcess(HELPER);
	after(() => helper.close());

	it("reads the output volume and mute state", async () => {
		assert.match(await helper.request({ command: "volume" }), /^(\d+|missing value),(true|false)$/);
	});

	it("changes the volume by an amount, replying with the new state", async () => {
		const before = parseVolume(await helper.request({ command: "volume" }));
		// A zero change exercises the request without altering the volume.
		const after = parseVolume(await helper.request({ command: "change-volume", amount: 0 }));
		assert.equal(after.volume, before.volume);
	});

	it("toggles mute, replying with the new state", async () => {
		const before = parseVolume(await helper.request({ command: "volume" }));
		const toggled = parseVolume(await helper.request({ command: "toggle-mute" }));
		const restored = parseVolume(await helper.request({ command: "toggle-mute" }));
		assert.equal(toggled.muted, !before.muted);
		assert.equal(restored.muted, before.muted);
	});

	it("unmutes when changing the volume, like the volume keys", async () => {
		const before = parseVolume(await helper.request({ command: "volume" }));
		if (!before.muted) {
			await helper.request({ command: "toggle-mute" });
		}
		const changed = parseVolume(await helper.request({ command: "change-volume", amount: 0 }));
		if (before.muted) {
			await helper.request({ command: "toggle-mute" });
		}
		assert.equal(changed.muted, false);
	});

	it("reads the display brightness and appearance", async () => {
		assert.match(await helper.request({ command: "brightness" }), /^\d+ (light|dark)$/);
	});

	it("changes the brightness by an amount, replying with the new state", async () => {
		// A zero change exercises the request without altering the display.
		assert.match(await helper.request({ command: "change-brightness", amount: 0 }), /^\d+ (light|dark)$/);
	});

	it("returns AppleScript results, keeping line breaks", async () => {
		assert.equal(await helper.request(applescript('return "one" & linefeed & "two"')), "one\ntwo");
	});

	it("passes arguments to the AppleScript's run handler", async () => {
		const script = 'on run argv\nreturn ((count of argv) as text) & ":" & (item 2 of argv)\nend run';
		assert.equal(await helper.request({ ...applescript(script), arguments: ["a", "b c\nd"] }), "2:b c\nd");
	});

	it("runs scripts without a run handler when given arguments", async () => {
		assert.equal(await helper.request({ ...applescript('return "implicit"'), arguments: [] }), "implicit");
	});

	it("reuses a compiled script with different arguments", async () => {
		const script = "on run argv\nreturn ((item 1 of argv as integer) + 1) as text\nend run";
		assert.equal(await helper.request({ ...applescript(script), arguments: ["-5"] }), "-4");
		assert.equal(await helper.request({ ...applescript(script), arguments: ["9"] }), "10");
	});

	it("rejects with the error of a failing AppleScript", async () => {
		await assert.rejects(helper.request(applescript('error "boom"')), { message: "boom" });
	});

	it("rejects with the error of an AppleScript that doesn't compile", async () => {
		await assert.rejects(helper.request(applescript("this is not valid")), /not defined/);
	});

	it("answers concurrent requests in order", async () => {
		const numbers = Array.from({ length: 20 }, (_, i) => i);
		const results = await Promise.all(numbers.map((i) => helper.request(applescript(`return ${i}`))));
		assert.deepEqual(results, numbers.map(String));
	});

	it("rejects requests the helper never answered when it dies, then restarts it", async () => {
		// "do shell script" runs a shell whose parent is the helper.
		await assert.rejects(helper.request(applescript('do shell script "kill -9 $PPID"')), /exited with SIGKILL/);
		assert.equal(await helper.request(applescript("return 42")), "42");
	});
});

describe("HelperProcess with a missing executable", () => {
	it("rejects requests", async () => {
		const helper = new HelperProcess("/nonexistent/macos-helper");
		await assert.rejects(helper.request({ command: "volume" }), /ENOENT/);
	});
});
