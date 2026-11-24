#!/bin/bash
# Copies the live Stream Deck configuration into snapshot/ so it can be committed.
#
# snapshot/ProfilesV3   all profiles, pages, and key images
# snapshot/plugins.txt  installed plugins and versions (plugins themselves reinstall from Marketplace)
#
# Restore: quit Stream Deck, copy snapshot/ProfilesV3 back over the live directory, start Stream Deck.
set -euo pipefail

live="$HOME/Library/Application Support/com.elgato.StreamDeck"
repo="$(cd "$(dirname "$0")/.." && pwd)"
dest="$repo/snapshot"

mkdir -p "$dest"
rsync -a --delete --exclude .DS_Store "$live/ProfilesV3/" "$dest/ProfilesV3/"

for manifest in "$live"/Plugins/*.sdPlugin/manifest.json; do
	plugin_dir="$(dirname "$manifest")"
	version="$(/usr/bin/plutil -extract Version raw -o - "$manifest" 2>/dev/null || echo "(version unreadable)")"
	if [ -L "$plugin_dir" ]; then
		echo "$(basename "$plugin_dir") $version (linked from $(readlink "$plugin_dir"))"
	else
		echo "$(basename "$plugin_dir") $version"
	fi
done | sed "s#$HOME#~#" > "$dest/plugins.txt"

echo "Snapshot written to $dest"
git -C "$repo" status --short -- snapshot
