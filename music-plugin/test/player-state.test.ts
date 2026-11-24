import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
	FIELD_SEPARATOR,
	formatTime,
	NOT_RUNNING,
	NOT_RUNNING_STATE,
	parseState,
	progressPercent,
} from "../src/player-state.js";

const output = (...fields: string[]) => fields.join(FIELD_SEPARATOR) + "\n";

describe("parseState", () => {
	it("reports Music.app as not running", () => {
		assert.deepEqual(parseState(`${NOT_RUNNING}\n`), NOT_RUNNING_STATE);
	});

	it("parses a playing track", () => {
		const state = parseState(
			output("playing", "true", "all", "65", "false", "34BE6891DC96C9F4", "The Great River", "Rick Wakeman",
				"Songs of Middle Earth", "310.882995605469", "72.444999694824", "true"),
		);
		assert.deepEqual(state, {
			running: true,
			playing: true,
			shuffle: true,
			repeat: "all",
			volume: 65,
			muted: false,
			position: 72.444999694824,
			track: {
				id: "34BE6891DC96C9F4",
				name: "The Great River",
				artist: "Rick Wakeman",
				album: "Songs of Middle Earth",
				duration: 310.882995605469,
				favorited: true,
			},
		});
	});

	it("parses state without a current track", () => {
		const state = parseState(output("stopped", "false", "off", "100", "true"));
		assert.equal(state.running, true);
		assert.equal(state.playing, false);
		assert.equal(state.muted, true);
		assert.equal(state.track, undefined);
		assert.equal(state.position, 0);
	});

	it("treats paused as not playing", () => {
		assert.equal(parseState(output("paused", "false", "off", "50", "false")).playing, false);
	});

	it("parses repeat one, and unknown repeat values as off", () => {
		assert.equal(parseState(output("paused", "false", "one", "50", "false")).repeat, "one");
		assert.equal(parseState(output("paused", "false", "bogus", "50", "false")).repeat, "off");
	});

	it("parses numbers formatted with a comma decimal separator", () => {
		const state = parseState(
			output("playing", "false", "off", "50", "false", "ID", "Name", "Artist", "Album", "310,5", "72,25", "false"),
		);
		assert.equal(state.track?.duration, 310.5);
		assert.equal(state.position, 72.25);
	});

	it("keeps separator-free punctuation in track names intact", () => {
		const name = "Track | with, odd: characters\ttab";
		const state = parseState(
			output("playing", "false", "off", "50", "false", "ID", name, "Artist", "Album", "10", "1", "false"),
		);
		assert.equal(state.track?.name, name);
	});
});

describe("formatTime", () => {
	it("formats minutes and seconds", () => {
		assert.equal(formatTime(0), "0:00");
		assert.equal(formatTime(72.9), "1:12");
		assert.equal(formatTime(310.88), "5:10");
	});

	it("includes hours for long tracks", () => {
		assert.equal(formatTime(3725), "1:02:05");
	});

	it("clamps negative values to zero", () => {
		assert.equal(formatTime(-5), "0:00");
	});
});

describe("progressPercent", () => {
	const withTrack = (position: number, duration: number) => ({
		...NOT_RUNNING_STATE,
		position,
		track: { id: "ID", name: "", artist: "", album: "", duration, favorited: false },
	});

	it("computes the percentage played", () => {
		assert.equal(progressPercent(withTrack(50, 200)), 25);
	});

	it("is zero without a track or duration", () => {
		assert.equal(progressPercent(NOT_RUNNING_STATE), 0);
		assert.equal(progressPercent(withTrack(10, 0)), 0);
	});

	it("clamps to 100", () => {
		assert.equal(progressPercent(withTrack(250, 200)), 100);
	});
});
