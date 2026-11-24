#!/usr/bin/env node
// Installs the plugin's actions into a Stream Deck profile:
//
// - Dials 1 and 2 on every page and folder become the plugin's Display Brightness and
//   System Volume dials, which show the current level on the touch strip. A slot is only
//   replaced when it is empty or holds Stream Deck's built-in brightness or system volume
//   dial; anything else is left alone and reported.
// - A key on the first page opens the "Music" folder, which holds the Music keys and dials,
//   with a back key in the top-left corner like Stream Deck's own folders.
//
// Re-running updates everything in place. Stream Deck must be quit first: it keeps
// profiles in memory and would overwrite the change.
//
// Usage: node profiles/install.mjs [--profile "Default Profile"] [--key 0,1]
//   --key is the "column,row" of the folder key on the first page; ignored when the folder
//   key already exists (it stays wherever it is).

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const here = path.dirname(fileURLToPath(import.meta.url));
const profilesRoot = path.join(homedir(), "Library/Application Support/com.elgato.StreamDeck/ProfilesV3");
const pluginManifest = readJson(path.join(here, "../music-plugin/com.jandubois.music.sdPlugin/manifest.json"));

// A fixed folder ID makes reinstalling update the same folder instead of creating another one.
const FOLDER_ID = "2e8d4c1b-7a3f-4b6e-9d05-8c1a2b3e4f60";
const FOLDER_ICON = "Images/MUSICFOLDERICON.png";
const OPEN_FOLDER_UUID = "com.elgato.streamdeck.profile.openchild";
/** Music.app's own icon, converted for the folder key at install time. */
const MUSIC_APP_ICON = "/System/Applications/Music.app/Contents/Resources/AppIcon.icns";

const BRIGHTNESS_DIAL = "brightness-dial";
const SYSTEM_VOLUME_DIAL = "system-volume-dial";

/** Dial slots that show brightness and system volume on every page. */
const LEVEL_DIALS = { "0,0": BRIGHTNESS_DIAL, "1,0": SYSTEM_VOLUME_DIAL };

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

/**
 * Every placed action needs its own ActionID. Deriving it from the page and slot keeps IDs
 * unique and stable across reinstalls.
 */
function actionId(pageId, slot) {
	const hex = createHash("sha256").update(`${pageId}/${slot}`).digest("hex");
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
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

/** An action provided by the plugin; `id` is the action UUID suffix after the plugin UUID. */
function pluginAction(id, actionId) {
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

function folderKey(actionId) {
	return {
		ActionID: actionId,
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

/** Whether a dial slot may be taken over by a level dial: empty, a built-in brightness/volume dial, or already ours. */
function isReplaceableLevelDial(action) {
	if (!action) {
		return true;
	}
	if (action.UUID.startsWith(`${pluginManifest.UUID}.`)) {
		return true;
	}
	if (action.UUID === "com.elgato.streamdeck.system.multimedia" && action.Settings?.actionIdx === 18) {
		return true; // System volume
	}
	return action.UUID === "com.elgato.streamdeck.system.hotkey" && action.States?.[0]?.Title === "Brightness";
}

/** Puts the brightness and system volume dials on a page; returns the slots that were left alone. */
function installLevelDials(pageId, dials) {
	const skipped = [];
	for (const [slot, id] of Object.entries(LEVEL_DIALS)) {
		if (isReplaceableLevelDial(dials[slot])) {
			dials[slot] = pluginAction(id, actionId(pageId, `dial ${slot}`));
		} else {
			skipped.push(`dial ${slot} ("${dials[slot].Name}")`);
		}
	}
	return skipped;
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

function musicFolderPage() {
	const id = (slot) => actionId(FOLDER_ID, slot);
	// Keys are addressed "column,row" (4 columns × 2 rows); dials "column,0".
	const keys = {
		"0,0": backKey(id("key 0,0")),
		"1,0": pluginAction("previous", id("key 1,0")),
		"2,0": pluginAction("play-pause", id("key 2,0")),
		"3,0": pluginAction("next", id("key 3,0")),
		"0,1": pluginAction("now-playing", id("key 0,1")),
		"1,1": pluginAction("shuffle", id("key 1,1")),
		"2,1": pluginAction("repeat", id("key 2,1")),
		"3,1": pluginAction("favorite", id("key 3,1")),
	};
	const dials = {
		"2,0": pluginAction("volume-dial", id("dial 2,0")),
		"3,0": pluginAction("track-dial", id("dial 3,0")),
	};
	installLevelDials(FOLDER_ID, dials);
	return {
		Controllers: [
			{ Actions: keys, Type: "Keypad" },
			{ Actions: dials, Type: "Encoder" },
		],
		Icon: "",
		Name: "",
	};
}

if (streamDeckIsRunning()) {
	fail("quit Stream Deck first; it would overwrite the change");
}

const profileDir = findProfileDir(options.profile);
const profileManifest = readJson(path.join(profileDir, "manifest.json"));
const firstPageId = profileManifest.Pages.Pages[0];

// The Music folder and the key opening it on the first page.
const folderDir = pageDir(profileDir, FOLDER_ID);
mkdirSync(path.join(folderDir, "Images"), { recursive: true });
writeFileSync(path.join(folderDir, "manifest.json"), JSON.stringify(musicFolderPage()));

const firstPageDir = pageDir(profileDir, firstPageId);
const firstPage = readJson(path.join(firstPageDir, "manifest.json"));
const firstPageKeys = controller(firstPage, "Keypad").Actions;
const position = folderKeyPosition(firstPageKeys, options.key);
firstPageKeys[position] = folderKey(actionId(firstPageId, `key ${position}`));
mkdirSync(path.join(firstPageDir, "Images"), { recursive: true });
execFileSync("sips", ["-s", "format", "png", "-Z", "144", MUSIC_APP_ICON, "--out", path.join(firstPageDir, FOLDER_ICON)], {
	stdio: "ignore",
});
writeFileSync(path.join(firstPageDir, "manifest.json"), JSON.stringify(firstPage));
console.log(`Music folder: key ${position} on the first page opens it.`);

// Brightness and system volume dials on every other page and folder.
for (const entry of readdirSync(path.join(profileDir, "Profiles"))) {
	const pageId = entry.toLowerCase();
	if (pageId === FOLDER_ID) {
		continue;
	}
	const manifestPath = path.join(profileDir, "Profiles", entry, "manifest.json");
	const page = readJson(manifestPath);
	const skipped = installLevelDials(pageId, controller(page, "Encoder").Actions);
	writeFileSync(manifestPath, JSON.stringify(page));
	if (skipped.length > 0) {
		console.log(`Page ${entry}: left ${skipped.join(" and ")} in place.`);
	}
}
console.log("Brightness and system volume dials installed on all pages.");
