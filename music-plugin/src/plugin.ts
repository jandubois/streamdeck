import streamDeck from "@elgato/streamdeck";

import { TrackDialAction, VolumeDialAction } from "./actions/dials.js";
import {
	FavoriteAction,
	NextAction,
	NowPlayingAction,
	PlayPauseAction,
	PreviousAction,
	RepeatAction,
	ShuffleAction,
} from "./actions/keys.js";
import { BrightnessDialAction, SystemVolumeDialAction } from "./actions/system-dials.js";

streamDeck.logger.setLevel("info");

streamDeck.actions.registerAction(new PlayPauseAction());
streamDeck.actions.registerAction(new NextAction());
streamDeck.actions.registerAction(new PreviousAction());
streamDeck.actions.registerAction(new ShuffleAction());
streamDeck.actions.registerAction(new RepeatAction());
streamDeck.actions.registerAction(new FavoriteAction());
streamDeck.actions.registerAction(new NowPlayingAction());
streamDeck.actions.registerAction(new TrackDialAction());
streamDeck.actions.registerAction(new VolumeDialAction());
streamDeck.actions.registerAction(new SystemVolumeDialAction());
streamDeck.actions.registerAction(new BrightnessDialAction());

streamDeck.connect();
