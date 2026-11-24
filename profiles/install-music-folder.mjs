#!/usr/bin/env node
// Installs (or updates) the "Music" folder in a Stream Deck profile: a key on the profile's
// first page opens a folder holding the Music plugin's keys and dials, with a back key in
// the top-left corner like Stream Deck's own folders.
//
// Dials 1 and 2 inside the folder are copies of dials 1 and 2 on the first page, so they keep
// working the same way (brightness and system volume) while the folder is open.
//
// Stream Deck must be quit first: it keeps profiles in memory and would overwrite the change.
//
// Usage: node profiles/install-music-folder.mjs [--profile "Default Profile"] [--key 0,1]
//   --key is the "column,row" of the folder key on the first page; ignored when the folder
//   key already exists (it stays wherever it is).

import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const here = path.dirname(fileURLToPath(import.meta.url));
const profilesRoot = path.join(homedir(), "Library/Application Support/com.elgato.StreamDeck/ProfilesV3");
const pluginManifest = readJson(path.join(here, "../music-plugin/com.jandubois.music.sdPlugin/manifest.json"));

// Fixed IDs make reinstalling update the same folder instead of creating another one.
const FOLDER_ID = "2e8d4c1b-7a3f-4b6e-9d05-8c1a2b3e4f60";
const FOLDER_KEY_ACTION_ID = "c1a0e7f2-0b1d-4c3e-9f20-1a2b3c4d5e00";
const FOLDER_ICON = "Images/MUSICFOLDERICON.png";
const OPEN_FOLDER_UUID = "com.elgato.streamdeck.profile.openchild";
/** Music.app's own icon, converted for the folder key at install time. */
const MUSIC_APP_ICON = "/System/Applications/Music.app/Contents/Resources/AppIcon.icns";

const { values: options } = parseArgs({
	options: {
		profile: { type: "string", default: "Default Profile" },
		key: { type: "string", default: "0,1" },
	},
});

function readJson(file) {
	return JSON.parse(readFileSync(file, "utf8"));
}

function fail(message) {
	console.error(`Error: ${message}`);
	process.exit(1);
}

function streamDeckIsRunning() {
	try {
		execFileSync("pgrep", ["-x", "Stream Deck"], { stdio: "ignore" });
		return true;
	} catch {
		return false;
	}
}

/** Page directories are named with the upper-case page UUID; manifests reference them in lower case. */
function pageDir(profileDir, pageId) {
	return path.join(profileDir, "Profiles", pageId.toUpperCase());
}

function findProfileDir(name) {
	const matches = readdirSync(profilesRoot)
		.filter((entry) => entry.endsWith(".sdProfile"))
		.map((entry) => path.join(profilesRoot, entry))
		.filter((dir) => readJson(path.join(dir, "manifest.json")).Name === name);
	if (matches.length !== 1) {
		fail(`expected exactly one profile named "${name}", found ${matches.length}`);
	}
	return matches[0];
}

function controller(page, type) {
	let found = page.Controllers.find((c) => c.Type === type);
	if (!found) {
		found = { Actions: null, Type: type };
		page.Controllers.push(found);
	}
	found.Actions ??= {};
	return found;
}

/** An action provided by the Music plugin; `id` is the action UUID suffix after the plugin UUID. */
function musicAction(id, actionId) {
	const uuid = `${pluginManifest.UUID}.${id}`;
	const declaration = pluginManifest.Actions.find((a) => a.UUID === uuid);
	if (!declaration) {
		fail(`action ${uuid} is not declared in the plugin manifest`);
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

function backKey(actionId) {
	return {
		ActionID: actionId,
		LinkedTitle: true,
		Name: "Parent Folder",
		Plugin: { Name: "Open Parent Folder", UUID: "com.elgato.streamdeck.profile.backtoparent", Version: "1.0" },
		Resources: null,
		Settings: {},
		State: 0,
		States: [{}],
		UUID: "com.elgato.streamdeck.profile.backtoparent",
	};
}

function folderKey() {
	return {
		ActionID: FOLDER_KEY_ACTION_ID,
		LinkedTitle: true,
		Name: "Create Folder",
		Plugin: { Name: "Create Folder", UUID: OPEN_FOLDER_UUID, Version: "1.0" },
		Resources: null,
		Settings: { ProfileUUID: FOLDER_ID },
		State: 0,
		States: [
			{
				FontFamily: "",
				FontSize: 12,
				FontStyle: "",
				FontUnderline: false,
				Image: FOLDER_ICON,
				OutlineThickness: 2,
				ShowTitle: true,
				Title: "Music",
				TitleAlignment: "bottom",
				TitleColor: "#ffffff",
			},
		],
		UUID: OPEN_FOLDER_UUID,
	};
}

/** Copy of a first-page dial for use inside the folder; each placed action needs its own ActionID. */
function copyDial(dial, actionId) {
	return dial ? { ...structuredClone(dial), ActionID: actionId } : undefined;
}

/** Returns the position of the key that opens the Music folder, placing it at `requested` if there is none yet. */
function folderKeyPosition(keys, requested) {
	const existing = Object.entries(keys).find(
		([, action]) => action.UUID === OPEN_FOLDER_UUID && action.Settings?.ProfileUUID === FOLDER_ID,
	);
	if (existing) {
		return existing[0];
	}
	if (keys[requested]) {
		fail(`key ${requested} on the first page is already used by "${keys[requested].Name}"; choose another with --key`);
	}
	return requested;
}

if (streamDeckIsRunning()) {
	fail("quit Stream Deck first; it would overwrite the change");
}

const profileDir = findProfileDir(options.profile);
const profileManifest = readJson(path.join(profileDir, "manifest.json"));
const firstPageDir = pageDir(profileDir, profileManifest.Pages.Pages[0]);
const firstPage = readJson(path.join(firstPageDir, "manifest.json"));
const firstPageKeys = controller(firstPage, "Keypad").Actions;
const firstPageDials = controller(firstPage, "Encoder").Actions;

const position = folderKeyPosition(firstPageKeys, options.key);
firstPageKeys[position] = folderKey();
mkdirSync(path.join(firstPageDir, "Images"), { recursive: true });
execFileSync("sips", ["-s", "format", "png", "-Z", "144", MUSIC_APP_ICON, "--out", path.join(firstPageDir, FOLDER_ICON)], {
	stdio: "ignore",
});
writeFileSync(path.join(firstPageDir, "manifest.json"), JSON.stringify(firstPage));

// Keys are addressed "column,row" (4 columns × 2 rows); dials "column,0".
const folderKeys = {
	"0,0": backKey("c1a0e7f2-0b1d-4c3e-9f20-1a2b3c4d5e10"),
	"1,0": musicAction("previous", "c1a0e7f2-0b1d-4c3e-9f20-1a2b3c4d5e01"),
	"2,0": musicAction("play-pause", "c1a0e7f2-0b1d-4c3e-9f20-1a2b3c4d5e02"),
	"3,0": musicAction("next", "c1a0e7f2-0b1d-4c3e-9f20-1a2b3c4d5e03"),
	"0,1": musicAction("now-playing", "c1a0e7f2-0b1d-4c3e-9f20-1a2b3c4d5e04"),
	"1,1": musicAction("shuffle", "c1a0e7f2-0b1d-4c3e-9f20-1a2b3c4d5e05"),
	"2,1": musicAction("repeat", "c1a0e7f2-0b1d-4c3e-9f20-1a2b3c4d5e06"),
	"3,1": musicAction("favorite", "c1a0e7f2-0b1d-4c3e-9f20-1a2b3c4d5e07"),
};

const folderDials = Object.fromEntries(
	Object.entries({
		"0,0": copyDial(firstPageDials["0,0"], "c1a0e7f2-0b1d-4c3e-9f20-1a2b3c4d5e14"),
		"1,0": copyDial(firstPageDials["1,0"], "c1a0e7f2-0b1d-4c3e-9f20-1a2b3c4d5e12"),
		"2,0": musicAction("track-dial", "c1a0e7f2-0b1d-4c3e-9f20-1a2b3c4d5e11"),
		"3,0": musicAction("volume-dial", "c1a0e7f2-0b1d-4c3e-9f20-1a2b3c4d5e13"),
	}).filter(([, action]) => action !== undefined),
);

const folderPage = {
	Controllers: [
		{ Actions: folderKeys, Type: "Keypad" },
		{ Actions: folderDials, Type: "Encoder" },
	],
	Icon: "",
	Name: "",
};

const folderDir = pageDir(profileDir, FOLDER_ID);
mkdirSync(path.join(folderDir, "Images"), { recursive: true });
writeFileSync(path.join(folderDir, "manifest.json"), JSON.stringify(folderPage));

console.log(`Installed Music folder in "${options.profile}": key ${position} on the first page opens it.`);
