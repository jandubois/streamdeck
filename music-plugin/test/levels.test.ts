import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseBrightness, parseVolume } from "../src/levels.js";

describe("parseVolume", () => {
	it("parses volume and mute state", () => {
		assert.deepEqual(parseVolume("13,false\n"), { volume: 13, muted: false });
		assert.deepEqual(parseVolume("0,true\n"), { volume: 0, muted: true });
	});

	it("reports no volume for output devices without volume control", () => {
		assert.deepEqual(parseVolume("missing value,false\n"), { volume: undefined, muted: false });
	});
});

describe("parseBrightness", () => {
	it("parses the helper's percentage", () => {
		assert.deepEqual(parseBrightness("75\n"), { brightness: 75 });
		assert.deepEqual(parseBrightness("0\n"), { brightness: 0 });
	});

	it("reports no brightness for unexpected output", () => {
		assert.deepEqual(parseBrightness(""), { brightness: undefined });
	});
});
