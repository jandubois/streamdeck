import streamDeck, {
	type Action,
	type FeedbackPayload,
	SingletonAction,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";

import { errorMessage, type Poller } from "../poller.js";

export type Settings = Record<string, never>;

/**
 * Base class for actions that display polled state (Music.app, system volume, display
 * brightness): keeps each visible action subscribed to the shared state, avoids resending
 * unchanged images and touch strip items, and runs commands with error reporting.
 */
export abstract class PolledAction<TState> extends SingletonAction<Settings> {
	/** The shared state this action displays and refreshes after commands. */
	protected abstract readonly poller: Poller<TState>;

	private readonly unsubscribers = new Map<string, () => void>();
	/** Last key image sent per action instance, so polling doesn't resend identical images every second. */
	private readonly lastImage = new Map<string, string>();
	/** Last value sent per touch strip layout item, per action instance; only changed items are resent. */
	private readonly lastFeedback = new Map<string, Map<string, string>>();

	override onWillAppear(ev: WillAppearEvent<Settings>): void {
		const action = ev.action;
		this.stopRendering(action.id);
		this.unsubscribers.set(
			action.id,
			this.poller.subscribe((state) => this.render(action, state)),
		);
	}

	override onWillDisappear(ev: WillDisappearEvent<Settings>): void {
		this.stopRendering(ev.action.id);
	}

	private stopRendering(actionId: string): void {
		this.unsubscribers.get(actionId)?.();
		this.unsubscribers.delete(actionId);
		this.lastImage.delete(actionId);
		this.lastFeedback.delete(actionId);
	}

	/** Updates the action's appearance for the given state; actions with a fixed icon keep the default no-op. */
	protected render(_action: Action<Settings>, _state: TState): void {}

	protected showImage(action: Action<Settings>, image: string): void {
		if (action.isKey() && this.lastImage.get(action.id) !== image) {
			this.lastImage.set(action.id, image);
			void action.setImage(image);
		}
	}

	/**
	 * Updates touch strip layout items, sending only items whose value changed; this keeps
	 * e.g. the album artwork from being resent every time the progress bar moves.
	 */
	protected showFeedback(action: Action<Settings>, feedback: FeedbackPayload): void {
		if (!action.isDial()) {
			return;
		}
		let shown = this.lastFeedback.get(action.id);
		if (!shown) {
			shown = new Map();
			this.lastFeedback.set(action.id, shown);
		}
		const changed: FeedbackPayload = {};
		for (const [key, value] of Object.entries(feedback)) {
			const serialized = JSON.stringify(value);
			if (shown.get(key) !== serialized) {
				shown.set(key, serialized);
				changed[key] = value;
			}
		}
		if (Object.keys(changed).length > 0) {
			void action.setFeedback(changed);
		}
	}

	/** Runs a command, shows an alert on the action if it fails, then refreshes all actions showing this state. */
	protected async run(action: Action<Settings>, command: () => Promise<void>): Promise<void> {
		try {
			await command();
		} catch (error) {
			streamDeck.logger.error(`Command failed: ${errorMessage(error)}`);
			if (action.isKey() || action.isDial()) {
				await action.showAlert();
			}
		}
		await this.poller.refresh();
	}
}
