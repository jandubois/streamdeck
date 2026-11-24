import streamDeck, {
	type Action,
	type FeedbackPayload,
	SingletonAction,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";

import { errorMessage, nowPlaying } from "../now-playing";
import type { PlayerState } from "../player-state";

type Settings = Record<string, never>;

/**
 * Base class for all Music actions: keeps each visible action subscribed to the shared
 * Music.app state, avoids resending unchanged images, and runs commands with error
 * reporting.
 */
export abstract class MusicAction extends SingletonAction<Settings> {
	private readonly unsubscribers = new Map<string, () => void>();
	/** Last image or feedback sent per action instance, so polling doesn't resend identical content every second. */
	private readonly lastRendered = new Map<string, string>();

	override onWillAppear(ev: WillAppearEvent<Settings>): void {
		const action = ev.action;
		this.stopRendering(action.id);
		this.unsubscribers.set(
			action.id,
			nowPlaying.subscribe((state) => this.render(action, state)),
		);
	}

	override onWillDisappear(ev: WillDisappearEvent<Settings>): void {
		this.stopRendering(ev.action.id);
	}

	private stopRendering(actionId: string): void {
		this.unsubscribers.get(actionId)?.();
		this.unsubscribers.delete(actionId);
		this.lastRendered.delete(actionId);
	}

	/** Updates the action's appearance for the given state; actions with a fixed icon keep the default no-op. */
	protected render(_action: Action<Settings>, _state: PlayerState): void {}

	protected showImage(action: Action<Settings>, image: string): void {
		if (action.isKey() && this.markRendered(action.id, image)) {
			void action.setImage(image);
		}
	}

	protected showFeedback(action: Action<Settings>, feedback: FeedbackPayload): void {
		if (action.isDial() && this.markRendered(action.id, JSON.stringify(feedback))) {
			void action.setFeedback(feedback);
		}
	}

	/** Records what is being rendered; returns false when it is identical to what is already shown. */
	private markRendered(actionId: string, content: string): boolean {
		if (this.lastRendered.get(actionId) === content) {
			return false;
		}
		this.lastRendered.set(actionId, content);
		return true;
	}

	/** Runs a Music.app command, shows an alert on the action if it fails, then refreshes all actions. */
	protected async run(action: Action<Settings>, command: () => Promise<void>): Promise<void> {
		try {
			await command();
		} catch (error) {
			streamDeck.logger.error(`Music command failed: ${errorMessage(error)}`);
			if (action.isKey() || action.isDial()) {
				await action.showAlert();
			}
		}
		await nowPlaying.refresh();
	}
}
