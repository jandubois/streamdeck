#!/usr/bin/env node
// Builds profiles/dist/Music.streamDeckProfile for the Stream Deck + from the layout below.
// Import it by opening the file (double-click, or `open profiles/dist/Music.streamDeckProfile`).
//
// The file format mirrors what Stream Deck 7.x stores in ProfilesV3: a zipped
// <profile-uuid>.sdProfile directory with a profile manifest and one directory per page.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const pluginManifest = JSON.parse(
	readFileSync(path.join(here, "../music-plugin/com.jandubois.music.sdPlugin/manifest.json"), "utf8"),
);

// Fixed IDs keep the generated profile identical from build to build.
const PROFILE_ID = "6B0F3E2A-9C4D-4E1B-8A57-3D2C1F0E9B11";
const PAGE_ID = "2E8D4C1B-7A3F-4B6E-9D05-8C1A2B3E4F60";
const DEFAULT_PAGE_ID = "9F1E2D3C-4B5A-4C6D-8E7F-0A1B2C3D4E5F";
const STREAM_DECK_PLUS_MODEL = "20GBD9901";

/** An action provided by the Music plugin; `id` is the action UUID suffix after the plugin UUID. */
function musicAction(id, actionId) {
	const uuid = `${pluginManifest.UUID}.${id}`;
	const declaration = pluginManifest.Actions.find((a) => a.UUID === uuid);
	if (!declaration) {
		throw new Error(`Action ${uuid} is not declared in the plugin manifest`);
	}
	return {
		ActionID: actionId,
		LinkedTitle: true,
		Name: declaration.Name,
		Plugin: { Name: pluginManifest.Name, UUID: pluginManifest.UUID, Version: pluginManifest.Version },
		Resources: null,
		Settings: {},
		State: 0,
		States: [{}],
		UUID: uuid,
	};
}

/** Stream Deck's built-in system volume dial (rotate: volume, push: mute), as on the default profile. */
function systemVolumeDial(actionId) {
	return {
		ActionID: actionId,
		Encoder: { IconVisible: true },
		LinkedTitle: true,
		Name: "Multimedia",
		Plugin: { Name: "Multimedia", UUID: "com.elgato.streamdeck.system.multimedia", Version: "1.0" },
		Resources: null,
		Settings: { actionIdx: 18 },
		State: 0,
		States: [{ Title: "System Volume" }],
		UUID: "com.elgato.streamdeck.system.multimedia",
	};
}

// Keys are addressed "column,row" (4 columns × 2 rows); dials "column,0".
const keys = {
	"0,0": musicAction("previous", "c1a0e7f2-0b1d-4c3e-9f20-1a2b3c4d5e01"),
	"1,0": musicAction("play-pause", "c1a0e7f2-0b1d-4c3e-9f20-1a2b3c4d5e02"),
	"2,0": musicAction("next", "c1a0e7f2-0b1d-4c3e-9f20-1a2b3c4d5e03"),
	"3,0": musicAction("now-playing", "c1a0e7f2-0b1d-4c3e-9f20-1a2b3c4d5e04"),
	"0,1": musicAction("shuffle", "c1a0e7f2-0b1d-4c3e-9f20-1a2b3c4d5e05"),
	"1,1": musicAction("repeat", "c1a0e7f2-0b1d-4c3e-9f20-1a2b3c4d5e06"),
	"2,1": musicAction("favorite", "c1a0e7f2-0b1d-4c3e-9f20-1a2b3c4d5e07"),
};

const dials = {
	"0,0": musicAction("track-dial", "c1a0e7f2-0b1d-4c3e-9f20-1a2b3c4d5e11"),
	"1,0": systemVolumeDial("c1a0e7f2-0b1d-4c3e-9f20-1a2b3c4d5e12"),
	"2,0": musicAction("volume-dial", "c1a0e7f2-0b1d-4c3e-9f20-1a2b3c4d5e13"),
};

const profileManifest = {
	Device: { Model: STREAM_DECK_PLUS_MODEL, UUID: "" },
	Name: "Music",
	Pages: {
		Current: PAGE_ID.toLowerCase(),
		Default: DEFAULT_PAGE_ID.toLowerCase(),
		Pages: [PAGE_ID.toLowerCase()],
	},
	Version: "3.0",
};

const page = {
	Controllers: [
		{ Actions: keys, Type: "Keypad" },
		{ Actions: dials, Type: "Encoder" },
	],
	Icon: "",
	Name: "",
};

const emptyPage = {
	Controllers: [
		{ Actions: null, Type: "Keypad" },
		{ Actions: null, Type: "Encoder" },
	],
	Icon: "",
	Name: "",
};

function writePage(profileDir, pageId, manifest) {
	const pageDir = path.join(profileDir, "Profiles", pageId);
	mkdirSync(path.join(pageDir, "Images"), { recursive: true });
	writeFileSync(path.join(pageDir, "manifest.json"), JSON.stringify(manifest));
}

const staging = mkdtempSync(path.join(tmpdir(), "music-profile-"));
try {
	const profileDirName = `${PROFILE_ID}.sdProfile`;
	const profileDir = path.join(staging, profileDirName);
	mkdirSync(path.join(profileDir, "Images"), { recursive: true });
	writeFileSync(path.join(profileDir, "manifest.json"), JSON.stringify(profileManifest));
	writePage(profileDir, PAGE_ID, page);
	writePage(profileDir, DEFAULT_PAGE_ID, emptyPage);

	const outDir = path.join(here, "dist");
	const outFile = path.join(outDir, "Music.streamDeckProfile");
	mkdirSync(outDir, { recursive: true });
	rmSync(outFile, { force: true });
	execFileSync("zip", ["-q", "-r", "-X", outFile, profileDirName], { cwd: staging });
	console.log(`Wrote ${path.relative(process.cwd(), outFile)}`);
} finally {
	rmSync(staging, { recursive: true, force: true });
}
