import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

/** Native helper built from native/macos-helper.swift into the plugin's bin/ folder, next to plugin.js. */
export const MACOS_HELPER = fileURLToPath(new URL("./macos-helper", import.meta.url));

/** A request understood by native/macos-helper.swift. */
export type HelperRequest =
	| { command: "volume" }
	| { command: "change-volume"; amount: number }
	| { command: "toggle-mute" }
	| { command: "brightness" }
	| { command: "change-brightness"; amount: number }
	| { command: "applescript"; script: string; arguments?: string[] };

type PendingRequest = {
	resolve: (result: string) => void;
	reject: (error: Error) => void;
};

/**
 * A long-lived native helper process that answers one JSON request per line with one JSON
 * response per line, in order. Keeping one process running avoids spawning a new process
 * for every poll and command. The helper starts on the first request, and again on the
 * next request after it exits.
 */
export class HelperProcess {
	private child: ChildProcessWithoutNullStreams | undefined;
	/** Requests sent to the current child and not yet answered, oldest first. */
	private pending: PendingRequest[] = [];

	constructor(private readonly executable: string) {}

	/** Sends a request and resolves with the helper's result text, or rejects with its error. */
	request(request: HelperRequest): Promise<string> {
		const child = this.child ?? this.start();
		return new Promise((resolve, reject) => {
			this.pending.push({ resolve, reject });
			child.stdin.write(`${JSON.stringify(request)}\n`);
		});
	}

	/** Closes the helper's input, which makes it exit once it has answered all requests. */
	close(): void {
		this.child?.stdin.end();
	}

	private start(): ChildProcessWithoutNullStreams {
		const child = spawn(this.executable, [], { stdio: "pipe" });
		this.child = child;
		let stderr = "";

		createInterface({ input: child.stdout }).on("line", (line) => this.answer(line));
		child.stderr.on("data", (data: Buffer) => {
			stderr += data.toString();
		});
		// Writing to a helper that just died fails with EPIPE; its requests are rejected on exit.
		child.stdin.on("error", () => {});
		// Fires instead of "exit" when the executable can't be started, e.g. when it hasn't been built.
		child.on("error", (error) => this.stopped(child, error));
		child.on("exit", (code, signal) => {
			const details = stderr.trim() === "" ? "" : `: ${stderr.trim()}`;
			this.stopped(child, new Error(`${this.executable} exited with ${signal ?? `code ${code}`}${details}`));
		});
		return child;
	}

	private answer(line: string): void {
		const request = this.pending.shift();
		if (request === undefined) {
			return;
		}
		let response: { result?: string; error?: string };
		try {
			response = JSON.parse(line);
		} catch {
			request.reject(new Error(`unreadable response from ${this.executable}: ${line}`));
			return;
		}
		if (response.error !== undefined) {
			request.reject(new Error(response.error));
		} else {
			request.resolve(response.result ?? "");
		}
	}

	/** Forgets an exited helper and rejects the requests it never answered. */
	private stopped(child: ChildProcessWithoutNullStreams, error: Error): void {
		if (this.child !== child) {
			return;
		}
		this.child = undefined;
		const unanswered = this.pending;
		this.pending = [];
		for (const request of unanswered) {
			request.reject(error);
		}
	}
}
