import streamDeck from "@elgato/streamdeck";

import { getArtwork, getState } from "./music.js";
import { NOT_RUNNING_STATE, type PlayerState } from "./player-state.js";
import { errorMessage, Poller } from "./poller.js";

/** Track whose artwork is cached (or being fetched), and the artwork itself. */
let artworkTrackId: string | undefined;
let artwork: string | undefined;

/** Reads Music.app's state, attaching the cached artwork of the current track. */
async function fetchNowPlaying(): Promise<PlayerState> {
	const state = await getState();
	updateArtwork(state.track?.id);
	return { ...state, artwork };
}

/** Fetches artwork in the background whenever the track changes, then republishes the state with it. */
function updateArtwork(trackId: string | undefined): void {
	if (trackId === artworkTrackId) {
		return;
	}
	artworkTrackId = trackId;
	artwork = undefined;
	if (trackId === undefined) {
		return;
	}
	getArtwork()
		.then((fetched) => {
			if (artworkTrackId === trackId) {
				artwork = fetched;
				nowPlaying.publish({ ...nowPlaying.current, artwork });
			}
		})
		.catch((error) => streamDeck.logger.error(`Fetching artwork failed: ${errorMessage(error)}`));
}

/** Music.app's playback state, shared by all Music actions. */
export const nowPlaying = new Poller<PlayerState>("Music.app state", fetchNowPlaying, NOT_RUNNING_STATE, (message) =>
	streamDeck.logger.error(message),
);
