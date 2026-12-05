import streamDeck, {
	action,
	type DidReceiveSettingsEvent,
	type KeyAction,
	type KeyDownEvent,
	type KeyUpEvent,
	type SendToPluginEvent,
	SingletonAction,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";
import type { JsonValue } from "@elgato/utils";
import { client, errorImage, flash, keyImage, noTokenImage, sectionNames, sendProjects, sendSections, sendWorkspaces, t } from "../shared";

type Settings = {
	project?: string;
	section?: string;
	label?: string;
	/** Turn the key red when the count is >= this number (text field → string). */
	warnAt?: string;
	/** Show "+N new" for tasks that arrived since the last press (default true). */
	notifyNew?: boolean;
	/**
	 * Short press behaviour (long press always opens the board):
	 * "smart" (default) = acknowledge if there are new tasks, otherwise open board;
	 * "ack" = only acknowledge; "open" = acknowledge + open board.
	 */
	pressAction?: "smart" | "ack" | "open";
	/** Blink while there are new tasks (default false). */
	blink?: boolean;
	/** Acknowledged task gids (baseline for "new") and the section they belong to. */
	seen?: string[];
	seenSection?: string;
};

const BLINK_MS = 800;
const LONG_PRESS_MS = 500;

/** Action id → task gids from the last successful fetch (what the user has actually seen on the key). */
const lastGids = new Map<string, string[]>();
/** Action id → number of "new" tasks currently shown. */
const lastFresh = new Map<string, number>();
/** Action id → key-down timestamp, to detect long press. */
const pressedAt = new Map<string, number>();
/** Action id → running blink timer. */
const blinkers = new Map<string, NodeJS.Timeout>();

function stopBlink(id: string): void {
	const timer = blinkers.get(id);
	if (timer) clearInterval(timer);
	blinkers.delete(id);
}

function parseThreshold(v: unknown): number | undefined {
	const n = Number.parseInt(String(v ?? "").trim(), 10);
	return Number.isFinite(n) && n > 0 ? n : undefined;
}

/**
 * Shows number of open tasks in a chosen project column (section).
 * Optional: red above a threshold, "+N new" since last press (optionally blinking).
 * Press → acknowledge new tasks (or open board if none); long press → open board.
 */
@action({ UUID: "dk.ajjawi.taskcounter.sectioncount" })
export class SectionCountAction extends SingletonAction<Settings> {
	override onWillAppear(ev: WillAppearEvent<Settings>): Promise<void> | void {
		if (ev.action.isKey()) return this.render(ev.action, ev.payload.settings);
	}

	override onWillDisappear(ev: WillDisappearEvent<Settings>): void {
		stopBlink(ev.action.id);
		pressedAt.delete(ev.action.id);
	}

	override async onDidReceiveSettings(ev: DidReceiveSettingsEvent<Settings>): Promise<void> {
		// Project may have changed → refresh section dropdown in the PI.
		await sendSections(ev.payload.settings.project);
		if (ev.action.isKey()) await this.render(ev.action, ev.payload.settings);
	}

	override onKeyDown(ev: KeyDownEvent<Settings>): void {
		pressedAt.set(ev.action.id, Date.now());
	}

	override async onKeyUp(ev: KeyUpEvent<Settings>): Promise<void> {
		const s = ev.payload.settings;
		const id = ev.action.id;
		const held = Date.now() - (pressedAt.get(id) ?? Date.now());
		pressedAt.delete(id);
		if (!s.project) return flash(ev.action, "fail", () => this.render(ev.action, s));

		const mode = s.pressAction ?? "smart";
		const hasNew = (lastFresh.get(id) ?? 0) > 0;
		const open = held >= LONG_PRESS_MS || mode === "open" || (mode === "smart" && !hasNew);

		// Acknowledge: everything currently shown on the key is no longer "new".
		stopBlink(id);
		const shown = lastGids.get(id);
		const next = shown && s.section ? { ...s, seen: shown, seenSection: s.section } : s;
		if (next !== s) await ev.action.setSettings(next);
		if (open) {
			await streamDeck.system.openUrl(`https://app.asana.com/0/${s.project}/board`);
			await this.render(ev.action, next);
		} else if (hasNew) {
			await flash(ev.action, "ok", () => this.render(ev.action, next), 900);
		} else {
			await this.render(ev.action, next);
		}
	}

	override async onSendToPlugin(ev: SendToPluginEvent<JsonValue, Settings>): Promise<void> {
		const p = ev.payload as { event?: string };
		switch (p?.event) {
			case "getWorkspaces":
				return sendWorkspaces();
			case "getProjects":
				return sendProjects();
			case "getSections":
				return sendSections((await ev.action.getSettings()).project);
		}
	}

	async refreshAll(): Promise<void> {
		await Promise.all(
			[...this.actions].map(async (a) => {
				if (a.isKey()) await this.render(a, await a.getSettings());
			}),
		);
	}

	private async render(a: KeyAction<Settings>, s: Settings): Promise<void> {
		try {
			const c = await client();
			if (!c) {
				stopBlink(a.id);
				return a.setImage(await noTokenImage());
			}
			const str = await t();
			if (!s.section) {
				stopBlink(a.id);
				lastGids.delete(a.id);
				return a.setImage(keyImage({ value: "–", label: str.pickColumn, dim: true }));
			}
			let name = sectionNames.get(s.section);
			if (!name) {
				name = (await c.api.section(s.section)).name;
				sectionNames.set(s.section, name);
			}
			const gids = await c.api.openTaskGidsInSection(s.section);
			lastGids.set(a.id, gids);

			// "New" = open tasks not in the acknowledged baseline. First run (or new column) → baseline = now.
			let fresh = 0;
			if (s.notifyNew ?? true) {
				if (!s.seen || s.seenSection !== s.section) {
					await a.setSettings({ ...s, seen: gids, seenSection: s.section });
				} else {
					const seen = new Set(s.seen);
					fresh = gids.filter((g) => !seen.has(g)).length;
				}
			}

			lastFresh.set(a.id, fresh);
			const n = gids.length;
			const warnAt = parseThreshold(s.warnAt);
			const base = {
				value: String(n),
				label: s.label?.trim() || name,
				alert: warnAt !== undefined && n >= warnAt,
				dim: n === 0,
				sub: fresh > 0 ? str.newTasks(fresh) : undefined,
			};
			const on = keyImage({ ...base, highlight: fresh > 0 });
			await a.setImage(on);

			stopBlink(a.id);
			if (fresh > 0 && s.blink) {
				const off = keyImage(base);
				let lit = true;
				blinkers.set(
					a.id,
					setInterval(() => {
						lit = !lit;
						void a.setImage(lit ? on : off).catch(() => stopBlink(a.id));
					}, BLINK_MS),
				);
			}
		} catch (e) {
			stopBlink(a.id);
			await a.setImage(await errorImage(e));
		}
	}
}
