import streamDeck, {
	action,
	type DidReceiveSettingsEvent,
	type KeyAction,
	type KeyDownEvent,
	type SendToPluginEvent,
	SingletonAction,
	type WillAppearEvent,
} from "@elgato/streamdeck";
import type { JsonValue } from "@elgato/utils";
import { type Asana, localDate } from "../asana";
import { resolveLang } from "../i18n";
import { matchUser, parseTitle } from "../parse";
import { promptText } from "../prompt";
import { client, errorImage, flash, globals, hasCredentials, keyImage, noTokenImage, sendProjects, sendSections, sendWorkspaces, t } from "../shared";

type Settings = {
	/** Optional project; without it the task lands in My Tasks. */
	project?: string;
	/** Optional column within the project. */
	section?: string;
	/** Assign to me (default true; always true without a project). */
	assignToMe?: boolean;
	due?: "none" | "today" | "tomorrow";
	/** Open the new task in the browser afterwards (default false). */
	openAfter?: boolean;
	label?: string;
};

/** workspace → users, for @mentions (refreshed every 10 min). */
const userCache = new Map<string, { at: number; users: { gid: string; name: string; email?: string }[] }>();

async function resolveMention(api: Asana, workspace: string, mention: string): Promise<string | undefined> {
	let entry = userCache.get(workspace);
	if (!entry || Date.now() - entry.at > 10 * 60_000) {
		entry = { at: Date.now(), users: await api.users(workspace) };
		userCache.set(workspace, entry);
	}
	return matchUser(mention, entry.users);
}

/** Action ids with a dialog currently open (ignore extra presses). */
const busy = new Set<string>();

function dueDate(due: Settings["due"]): string | undefined {
	if (due === "today") return localDate(new Date());
	if (due === "tomorrow") return localDate(new Date(Date.now() + 24 * 60 * 60 * 1000));
	return undefined;
}

/** Press → native dialog asks for a title → task is created in Asana. */
@action({ UUID: "dk.ajjawi.taskcounter.quickadd" })
export class QuickAddAction extends SingletonAction<Settings> {
	override onWillAppear(ev: WillAppearEvent<Settings>): Promise<void> | void {
		if (ev.action.isKey()) return this.render(ev.action, ev.payload.settings);
	}

	override async onDidReceiveSettings(ev: DidReceiveSettingsEvent<Settings>): Promise<void> {
		await sendSections(ev.payload.settings.project, (await t()).noSection);
		if (ev.action.isKey()) await this.render(ev.action, ev.payload.settings);
	}

	override async onKeyDown(ev: KeyDownEvent<Settings>): Promise<void> {
		const id = ev.action.id;
		if (busy.has(id)) return;
		const s = ev.payload.settings;
		const restore = () => this.render(ev.action, s);
		// Offline check only, so the dialog is not delayed by network calls.
		if (!(await hasCredentials())) return flash(ev.action, "fail", restore);

		busy.add(id);
		// Resolve client/workspace while the user is typing.
		const clientP = client();
		clientP.catch(() => {});
		try {
			const str = await t();
			const name = await promptText({
				title: str.dialogTitle,
				message: str.dialogMessage,
				ok: str.dialogOk,
				cancel: str.dialogCancel,
			});
			if (!name) return; // cancelled

			const c = await clientP;
			if (!c) return flash(ev.action, "fail", restore);

			// "Ring Peter i morgen @mads" → title, due date, assignee.
			const monthFirst = resolveLang((await globals()).language) === "en";
			const parsed = parseTitle(name, new Date(), monthFirst);
			let title = parsed.title;
			let assignee: string | undefined;
			if (parsed.mention) {
				assignee = await resolveMention(c.api, c.workspace, parsed.mention).catch(() => undefined);
				// Unknown / ambiguous name: keep it in the title so nothing is lost.
				if (!assignee) title = `${title} @${parsed.mention}`;
			}

			const task = await c.api.createTask({
				name: title,
				workspace: c.workspace,
				project: s.project || undefined,
				section: (s.project && s.section) || undefined,
				assignToMe: s.assignToMe ?? true,
				assignee,
				dueOn: parsed.dueOn ?? dueDate(s.due),
			});
			await flash(ev.action, "ok", restore);
			if (s.openAfter && task.permalink_url) await streamDeck.system.openUrl(task.permalink_url);
		} catch (e) {
			// Show why (invalid token, offline…) briefly, then restore the key.
			await ev.action.setImage(await errorImage(e));
			await ev.action.showAlert();
			setTimeout(() => void restore().catch(() => {}), 4000);
		} finally {
			busy.delete(id);
		}
	}

	override async onSendToPlugin(ev: SendToPluginEvent<JsonValue, Settings>): Promise<void> {
		const p = ev.payload as { event?: string };
		switch (p?.event) {
			case "getWorkspaces":
				return sendWorkspaces();
			case "getProjects":
				return sendProjects((await t()).noProject);
			case "getSections":
				return sendSections((await ev.action.getSettings()).project, (await t()).noSection);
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
		if (!(await client().catch(() => null))) return a.setImage(await noTokenImage());
		await a.setImage(keyImage({ value: "+", label: s.label?.trim() || (await t()).quickAdd }));
	}
}
