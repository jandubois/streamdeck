import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { MARQUEE_GAP, MARQUEE_PAUSE_FRAMES, marqueeFrame } from "../src/marquee.js";

describe("marqueeFrame", () => {
	const text = "Long Title";
	const period = MARQUEE_PAUSE_FRAMES + text.length + MARQUEE_GAP.length;

	it("rests on the unscrolled text during the pause", () => {
		for (let frame = 0; frame <= MARQUEE_PAUSE_FRAMES; frame++) {
			assert.ok(marqueeFrame(text, frame).startsWith(text + MARQUEE_GAP), `frame ${frame}`);
		}
	});

	it("scrolls one character per frame after the pause", () => {
		assert.ok(marqueeFrame(text, MARQUEE_PAUSE_FRAMES + 1).startsWith("ong Title" + MARQUEE_GAP + "Long"));
		assert.ok(marqueeFrame(text, MARQUEE_PAUSE_FRAMES + 2).startsWith("ng Title"));
	});

	it("shows the gap followed by the repeated text near the end of a pass", () => {
		// The last gap character is a space, so the frame is protected by a leading word joiner.
		assert.equal(marqueeFrame(text, period - 1), "\u2060" + MARQUEE_GAP.slice(-1) + text);
	});

	it("loops back to the unscrolled text after a full period", () => {
		assert.equal(marqueeFrame(text, period), marqueeFrame(text, 0));
		assert.equal(marqueeFrame(text, period + MARQUEE_PAUSE_FRAMES + 3), marqueeFrame(text, MARQUEE_PAUSE_FRAMES + 3));
	});

	it("always includes enough text to fill the item", () => {
		for (let frame = 0; frame < period; frame++) {
			assert.ok(Array.from(marqueeFrame(text, frame)).length >= text.length + 1, `frame ${frame}`);
		}
	});

	it("never starts a frame with whitespace, which the touch strip would strip", () => {
		for (let frame = 0; frame < period; frame++) {
			assert.ok(!/^\s/.test(marqueeFrame(text, frame)), `frame ${frame}: ${JSON.stringify(marqueeFrame(text, frame))}`);
		}
	});

	it("renders each scrolling frame differently once leading whitespace is stripped", () => {
		const rendered = new Set<string>();
		for (let frame = MARQUEE_PAUSE_FRAMES; frame < period; frame++) {
			rendered.add(marqueeFrame(text, frame).trimStart());
		}
		assert.equal(rendered.size, period - MARQUEE_PAUSE_FRAMES);
	});

	it("never splits emoji", () => {
		const emoji = "🎸 Rock 🎶";
		for (let frame = 0; frame < 30; frame++) {
			assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(marqueeFrame(emoji, frame)));
		}
	});
});
