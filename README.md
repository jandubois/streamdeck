# Stream Deck

Configuration and custom plugins for the Stream Deck + (4×2 keys, 4 dials with touch strip).

## Layout

| Path | What |
|---|---|
| `music-plugin/` | Stream Deck plugin that controls Music.app via AppleScript |
| `profiles/build-music-profile.mjs` | Generates the "Music" profile that uses the plugin |
| `scripts/snapshot.sh` | Copies the live Stream Deck configuration into `snapshot/` |
| `snapshot/` | Committed copy of all profiles, plus a list of installed plugins |

## Music plugin

Keys:

| Previous | Play / Pause | Next | Now Playing (artwork; press shows Music) |
|---|---|---|---|
| **Shuffle** | **Repeat** (off → all → one) | **Favorite** | *(empty)* |

Dials:

1. **Track**: touch strip shows artwork, title, artist, time, and progress. Rotate to seek 5 s per tick; push or tap to play/pause.
2. **System Volume**: Stream Deck's built-in volume dial (push mutes), same as on the default profile.
3. **Music Volume**: Music.app's own volume slider. Push or tap toggles Music's mute.
4. *(empty)*

Keys and the touch strip reflect Music.app's live state (polled once per second, only while the profile is on screen). Commands other than Play / Pause and Now Playing do nothing when Music.app isn't running, rather than launching it.

The first time a key talks to Music, macOS asks whether Stream Deck may control Music; allow it. If it was denied, re-enable it in System Settings → Privacy & Security → Automation → Stream Deck → Music.

### Development

```sh
cd music-plugin
npm install
npm test             # unit tests (node:test)
npm run build        # bundles src/ into com.jandubois.music.sdPlugin/bin/plugin.js
npm run link         # one-time: symlinks the plugin into Stream Deck's Plugins folder
npm run watch        # rebuilds and restarts the plugin on every change
```

After the first `link`, restart the Stream Deck app so it discovers the plugin. Plugin logs are in `music-plugin/com.jandubois.music.sdPlugin/logs/`; the app's own log is `~/Library/Logs/ElgatoStreamDeck/StreamDeck.log`.

The plugin icon PNGs in `imgs/plugin/` are rendered from `marketplace.svg` (Stream Deck requires PNG for the plugin icon); key icons are SVGs used directly.

## Music profile

```sh
node profiles/build-music-profile.mjs
open profiles/dist/Music.streamDeckProfile   # Stream Deck asks to import it
```

Importing always creates a new profile; delete the old "Music" profile in Stream Deck first when re-importing.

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
