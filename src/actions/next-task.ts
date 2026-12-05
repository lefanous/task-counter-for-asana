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
import { dueDay, localDate, type OpenTask } from "../asana";
import { type Lang, resolveLang } from "../i18n";
import { client, errorImage, flash, globals, keyImage, noTokenImage, sendWorkspaces, t, taskImage } from "../shared";

type Settings = {
	/** Which tasks to consider: all (default), only with a due date, or only overdue + today. */
	filter?: "all" | "due" | "today";
};

/** Hold this long to complete the task. */
const HOLD_MS = 600;

const LOCALES: Record<Lang, string> = { da: "da-DK", en: "en-GB", zh: "zh-CN", hi: "hi-IN", es: "es-ES", fr: "fr-FR" };

/** Action id → task currently shown. */
const shown = new Map<string, OpenTask>();
/** Action id → pending "hold to complete" timer. */
const holdTimers = new Map<string, NodeJS.Timeout>();
/** Action ids whose current press already completed a task. */
const handled = new Set<string>();

/** Sort: overdue/earliest due first, then tasks without a due date (in Asana's order). */
function pickTasks(tasks: OpenTask[], filter: Settings["filter"]): OpenTask[] {
	const today = localDate(new Date());
	const withDue = tasks.filter((t) => dueDay(t));
	const noDue = tasks.filter((t) => !dueDay(t));
	withDue.sort((a, b) => {
		const da = a.due_at ?? `${a.due_on}T23:59:59`;
		const db = b.due_at ?? `${b.due_on}T23:59:59`;
		return da.localeCompare(db);
	});
	if (filter === "today") return withDue.filter((t) => (dueDay(t) ?? "") <= today);
	if (filter === "due") return withDue;
	return [...withDue, ...noDue];
}

/** Shows my next task. Press → open it; hold → mark it complete. */
@action({ UUID: "dk.ajjawi.taskcounter.nexttask" })
export class NextTaskAction extends SingletonAction<Settings> {
	override onWillAppear(ev: WillAppearEvent<Settings>): Promise<void> | void {
		if (ev.action.isKey()) return this.render(ev.action, ev.payload.settings);
	}

	override onWillDisappear(ev: WillDisappearEvent<Settings>): void {
		clearTimeout(holdTimers.get(ev.action.id));
		holdTimers.delete(ev.action.id);
	}

	override onDidReceiveSettings(ev: DidReceiveSettingsEvent<Settings>): Promise<void> | void {
		if (ev.action.isKey()) return this.render(ev.action, ev.payload.settings);
	}

	override onKeyDown(ev: KeyDownEvent<Settings>): void {
		const id = ev.action.id;
		handled.delete(id);
		clearTimeout(holdTimers.get(id));
		holdTimers.set(
			id,
			setTimeout(() => {
				holdTimers.delete(id);
				handled.add(id);
				void this.complete(ev.action, ev.payload.settings);
			}, HOLD_MS),
		);
	}

	override async onKeyUp(ev: KeyUpEvent<Settings>): Promise<void> {
		const id = ev.action.id;
		clearTimeout(holdTimers.get(id));
		holdTimers.delete(id);
		if (handled.delete(id)) return; // long press already completed the task
		const task = shown.get(id);
		await streamDeck.system.openUrl(task?.permalink_url ?? "https://app.asana.com/");
	}

	override async onSendToPlugin(ev: SendToPluginEvent<JsonValue, Settings>): Promise<void> {
		if ((ev.payload as { event?: string })?.event === "getWorkspaces") await sendWorkspaces();
	}

	async refreshAll(): Promise<void> {
		await Promise.all(
			[...this.actions].map(async (a) => {
				if (a.isKey()) await this.render(a, await a.getSettings());
			}),
		);
	}

	private async complete(a: KeyAction<Settings>, s: Settings): Promise<void> {
		const task = shown.get(a.id);
		if (!task) return;
		try {
			const c = await client();
			if (!c) return flash(a, "fail", () => this.render(a, s));
			await c.api.completeTask(task.gid);
			shown.delete(a.id);
			await flash(a, "ok", () => this.refreshAll(), 900);
		} catch (e) {
			await a.setImage(await errorImage(e));
			await a.showAlert();
			setTimeout(() => void this.render(a, s).catch(() => {}), 4000);
		}
	}

	private async render(a: KeyAction<Settings>, s: Settings): Promise<void> {
		try {
			const c = await client();
			if (!c) {
				shown.delete(a.id);
				return a.setImage(await noTokenImage());
			}
			const str = await t();
			const tasks = pickTasks(await c.api.myOpenTasks(c.workspace), s.filter);
			const next = tasks[0];
			if (!next) {
				shown.delete(a.id);
				return a.setImage(keyImage({ value: "✓", label: str.allClear, dim: true }));
			}
			shown.set(a.id, next);

			const today = localDate(new Date());
			const tomorrow = localDate(new Date(Date.now() + 86_400_000));
			const day = dueDay(next);
			const locale = LOCALES[resolveLang((await globals()).language)];
			let due: string | undefined;
			if (day && day < today) due = str.overdueShort;
			else if (day === today) due = str.today;
			else if (day === tomorrow) due = str.tomorrow;
			else if (day) {
				due = new Date(`${day}T12:00:00`).toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "numeric" });
			}
			await a.setImage(
				taskImage({
					title: next.name || "—",
					due,
					overdue: !!day && day < today,
					position: tasks.length > 1 ? `1/${tasks.length}` : undefined,
				}),
			);
		} catch (e) {
			await a.setImage(await errorImage(e));
		}
	}
}
