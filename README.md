# Stream Deck

Configuration and custom plugins for the Stream Deck + (4×2 keys, 4 dials with touch strip).

## Layout

| Path | What |
|---|---|
| `music-plugin/` | Stream Deck plugin: Music.app controls, plus brightness and system volume dials that show their level |
| `profiles/install.mjs` | Puts the plugin's dials and the "Music" folder into the Default Profile |
| `scripts/snapshot.sh` | Copies the live Stream Deck configuration into `snapshot/` |
| `snapshot/` | Committed copy of all profiles, plus a list of installed plugins |

## Music plugin

The **Music** key (Music.app icon, bottom-left of the Default Profile's first page) opens a folder:

| Back | Previous | Play / Pause | Next |
|---|---|---|---|
| **Now Playing** (artwork; press hides Music, or brings it to the front) | **Shuffle** | **Repeat** (off → all → one) | **Favorite** |

Dials inside the folder:

1. **Brightness** and 2. **System Volume**: same as on every page (see below).
3. **Music Volume**: Music.app's own volume slider. Push or tap mutes (sets Music's volume to 0) and restores the previous volume; Music.app's own mute can't be set via AppleScript (error 9038).
4. **Track**: touch strip shows artwork, title, artist, time, and progress. Rotate to seek 5 s per tick; push or tap to play/pause.

Titles too long for the touch strip scroll like a marquee. Whether a title fits is measured in the system font the touch strip uses.

Keys and the touch strip reflect Music.app's live state (polled once per second, only while the folder is open). Commands other than Play / Pause and Now Playing do nothing when Music.app isn't running, rather than launching it.

The first time a key talks to Music, macOS asks whether Stream Deck may control Music; allow it. If it was denied, re-enable it in System Settings → Privacy & Security → Automation → Stream Deck → Music.

### Development

```sh
cd music-plugin
npm install
npm test             # unit tests (node:test)
npm run build        # bundles src/ into com.jandubois.music.sdPlugin/bin/plugin.js
npm run link         # one-time: symlinks the plugin into Stream Deck's Plugins folder
npx streamdeck dev   # one-time: enables developer mode; without it Stream Deck silently ignores restarts
npm run watch        # rebuilds and restarts the plugin on every change
```

After the first `link`, restart the Stream Deck app so it discovers the plugin. Plugin logs are in `music-plugin/com.jandubois.music.sdPlugin/logs/`; the app's own log is `~/Library/Logs/ElgatoStreamDeck/StreamDeck.log`.

The plugin icon PNGs in `imgs/plugin/` are rendered from `marketplace.svg` (Stream Deck requires PNG for the plugin icon); key icons are SVGs used directly.

## Brightness and system volume dials

Dials 1 and 2 on every page and folder are the plugin's **Display Brightness** and **System Volume** dials. Their touch strips show the current level, updated once per second, so changes made with the keyboard show up too.

- **Brightness**: rotate to change the main display's brightness by 2% per tick; the icon is a sun or moon for light or dark mode, and push or tap switches between them (asks once for permission to control System Events). macOS has no public API for reading display brightness, so `native/display-brightness.swift` uses the private DisplayServices framework (works for Apple displays such as the Studio Display). `npm run build` compiles it into the plugin's `bin/`, which needs the Xcode command line tools.
- **System Volume**: rotate to change the output volume by 2% per tick; push or tap toggles mute.

## Installing into the profile

```sh
# quit Stream Deck first
node profiles/install.mjs     # options: --profile "Default Profile" --key 0,1
open -a "Elgato Stream Deck"
```

The script creates or updates the Music folder and the key that opens it (the Music.app icon, converted at install time), and puts the brightness and system volume dials on dials 1 and 2 of every page and folder. It only replaces a dial slot that is empty or holds Stream Deck's built-in brightness or volume dial, and reports any slot it left alone. Re-running is safe; it updates everything in place. Run it again after adding new folders so they get the dials too.

## Backups

Stream Deck already keeps automatic backups (one per day the app starts) in
`~/Library/Application Support/com.elgato.StreamDeck/BackupV3/`, restorable from Stream Deck → Settings → Profiles.

To version the configuration in this repo:

```sh
scripts/snapshot.sh
git add snapshot && git commit -m "Snapshot Stream Deck config"
```

Restore from a snapshot: quit Stream Deck, copy `snapshot/ProfilesV3/` over
`~/Library/Application Support/com.elgato.StreamDeck/ProfilesV3/`, and start Stream Deck again.
Plugins listed in `snapshot/plugins.txt` reinstall from the Marketplace; the Music plugin from this repo via `npm run link`.

The live `ProfilesV3` folder is deliberately copied rather than tracked in place: Stream Deck rewrites it constantly (e.g. the current page), which would make the working tree permanently dirty and could clash with git operations.
