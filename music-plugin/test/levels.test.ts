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
	it("parses the helper's percentage and appearance", () => {
		assert.deepEqual(parseBrightness("75 dark\n"), { brightness: 75, dark: true });
		assert.deepEqual(parseBrightness("0 light\n"), { brightness: 0, dark: false });
	});

	it("reports no brightness or appearance for unexpected output", () => {
		assert.deepEqual(parseBrightness(""), { brightness: undefined, dark: undefined });
		assert.deepEqual(parseBrightness("75 dim\n"), { brightness: 75, dark: undefined });
	});
});
