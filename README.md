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

All dials accelerate like a mouse pointer: single clicks and moderate turns move one step per tick, while a fast spin moves up to four steps per tick.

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

### How the plugin works

| File | Role |
|---|---|
| `src/music.ts` | All Music.app commands and queries, as AppleScript (and JXA for AppKit calls); AppleScript runs in the native helper, JXA via `osascript` |
| `src/system.ts` | System volume, display brightness and appearance, light/dark toggle (System Events), all through the native helper |
| `src/native-helper.ts` | Runs the native helper as a long-lived process and matches its line-by-line JSON responses to requests |
| `src/poller.ts` | Polls a state once per second and shares it with all visible actions; stops when none are visible |
| `src/now-playing.ts` | The Music.app poller, plus artwork fetching (only when the track changes, scaled to 144 px with `sips`) |
| `src/dial-acceleration.ts` | Scales dial ticks by turning speed, measured as ticks per rotate event (Stream Deck sends one about every 120 ms) |
| `src/dial-adjuster.ts` | Makes dials respond instantly: shows the target value while the change runs, until a fresh poll confirms it |
| `src/accumulator.ts` | Coalesces fast dial ticks into one command while the previous one is still running |
| `src/marquee.ts` | Frames for scrolling long titles |
| `src/actions/polled-action.ts` | Base class: subscribes visible actions to a poller; resends only changed images and touch strip items |
| `native/macos-helper.swift` | Long-lived helper: output volume and mute (CoreAudio), main display brightness (private DisplayServices) and light/dark mode, and cached compiled AppleScripts with arguments |

Design decisions worth knowing:

- **A custom plugin rather than Stream Deck's built-in media keys**: the media keys control whatever app is "Now Playing", not specifically Music.app, and can't show state.
- **Folders, not profiles**: the Music controls are a folder in the Default Profile (like Apps, Links, …), so other folders can be added the same way later. Plugins can't switch to user profiles anyway.
- **Dials 1 and 2 are plugin actions everywhere**: a dial's touch strip can only be drawn by the action on it, so showing the brightness/volume level required replacing Stream Deck's built-in dials.
- **Polling, once per second**: changes made outside the Stream Deck (keyboard, Control Center) show up within ~1 s. Change notifications would make that ~0.1 s, but were judged not worth the complexity; turning a dial is instant regardless (see `dial-adjuster.ts`).
- **Polls and commands go to a long-lived native helper, not a new process each**: every `osascript` process registers and unregisters as a WindowServer client, and polling Music.app and the volume that way churned through ~170,000 clients a day. WindowServer once exited after exceeding its memory limit (taking the whole login session with it) while this churn had been running for 9 days; the link is suspected, not proven. There are two helper processes, one for Music.app and one for volume/brightness, so a Music.app that is slow to answer can't stall the system dials. It also makes dial turns faster: a helper request takes milliseconds, an `osascript` process ~170 ms. Only the JXA scripts (title width, hiding Music.app) still run `osascript`; they run once per track change or key press.
- **The Music.app folder icon is converted from the installed app at install time**, so Apple's artwork isn't a source file in this repo (it does end up in `snapshot/`).

### Pitfalls found along the way

- **`streamdeck restart` silently does nothing unless developer mode is on** (`npx streamdeck dev`). It reports success either way; check the plugin process start time (`ps -o lstart -p $(pgrep -f jandubois.music)`).
- **New plugins are only discovered when the Stream Deck app starts**; restart the app after the first `npm run link`.
- **Profiles must only be edited while Stream Deck is quit**; it keeps them in memory and overwrites the files.
- **Music.app rejects `set mute to true`** (error 9038 on macOS 26), hence muting via volume 0.
- **Music.app ignores a volume change that arrives within ~100 ms of the previous one**, so a fast spin of the Music volume dial lost steps and jumped back on release. `changeVolumeBy` waits 150 ms after each change while the accumulator collects ticks. The system volume dial doesn't need this; it writes CoreAudio directly.
- **The touch strip strips leading whitespace from text**, which froze the marquee while the separator's spaces scrolled by; frames starting with whitespace get an invisible word joiner (U+2060) in front.
- **Touch strip text can't be measured by the layout engine**; `music.ts` measures titles with `NSString.sizeWithAttributes` in the system font (via JXA) to decide whether to scroll.
- **Text passed to `osascript` after `-e`** needs a `--` first, or a title starting with `-` is parsed as an option.
- **AppleScript formats numbers in the user's locale** (`310,5`), so parsing accepts commas.
- **Stream Deck bundles Node 20**, although the SDK docs ask for 24; the manifest requests 20, which the SDK supports.
- **`npm install vitest` failed** with an npm 10 resolver bug ("Cannot read properties of null (reading 'edgesOut')"), so tests use `node:test` on `tsc` output. That's also why relative imports end in `.js`.
- **zsh treats `repeat` as a keyword**, so a shell function can't be named that.
- **Permissions**: Stream Deck needs Automation access to Music (playback) and System Events (light/dark toggle); macOS asks on first use. Hiding Music uses AppKit and needs none.

### Ideas not implemented

- Star-rating dial, "dislike" key, or a key that plays a specific playlist.
- Scrolling the artist line too (only the title scrolls).
- Near-instant display of outside changes via change notifications in the native helper (see design decisions).
- Renaming the plugin (it's called "Music" but also provides the brightness/volume dials).
- Controlling non-Apple external monitors would need DDC (e.g. DisplayBuddy, for which a license exists); DisplayServices only covers Apple displays.

## Brightness and system volume dials

Dials 1 and 2 on every page and folder are the plugin's **Display Brightness** and **System Volume** dials. Their touch strips show the current level, updated once per second, so changes made with the keyboard show up too. Like the Music dials, they accelerate when turned quickly.

- **Brightness**: rotate to change the main display's brightness by 2% per tick; the icon is a sun or moon for light or dark mode, and push or tap switches between them (asks once for permission to control System Events). macOS has no public API for reading display brightness, so `native/macos-helper.swift` uses the private DisplayServices framework (works for Apple displays such as the Studio Display). `npm run build` compiles it into the plugin's `bin/`, which needs the Xcode command line tools.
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
