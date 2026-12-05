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
import { client, errorImage, keyImage, noTokenImage, sendWorkspaces, t } from "../shared";

type Settings = {
	/** Include overdue tasks in the big number (default true). */
	includeOverdue?: boolean;
	label?: string;
};

/** workspace gid → "My Tasks" list gid. */
const myTaskListGids = new Map<string, string>();

/** Shows how many of my tasks are due today (and overdue). Press → open My Tasks. */
@action({ UUID: "dk.ajjawi.taskcounter.mytasks" })
export class MyTasksAction extends SingletonAction<Settings> {
	override onWillAppear(ev: WillAppearEvent<Settings>): Promise<void> | void {
		if (ev.action.isKey()) return this.render(ev.action, ev.payload.settings);
	}

	override onDidReceiveSettings(ev: DidReceiveSettingsEvent<Settings>): Promise<void> | void {
		if (ev.action.isKey()) return this.render(ev.action, ev.payload.settings);
	}

	override async onKeyDown(ev: KeyDownEvent<Settings>): Promise<void> {
		// Always open Asana: My Tasks when we can resolve it, otherwise the Asana home page.
		let url = "https://app.asana.com/";
		try {
			const c = await client();
			if (c) {
				const key = c.workspace;
				let gid = myTaskListGids.get(key);
				if (!gid) {
					gid = await c.api.myTaskListGid(c.workspace);
					myTaskListGids.set(key, gid);
				}
				url = `https://app.asana.com/0/${gid}/list`;
			}
		} catch (e) {
			streamDeck.logger.error(`myTaskListGid: ${e}`);
		}
		await streamDeck.system.openUrl(url);
		await this.render(ev.action, ev.payload.settings);
	}

	override async onSendToPlugin(ev: SendToPluginEvent<JsonValue, Settings>): Promise<void> {
		const p = ev.payload as { event?: string };
		if (p?.event === "getWorkspaces") await sendWorkspaces();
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
			if (!c) return a.setImage(await noTokenImage());
			const { today, overdue } = await c.api.myDue(c.workspace);
			const str = await t();
			const includeOverdue = s.includeOverdue ?? true;
			const value = includeOverdue ? today + overdue : today;
			await a.setImage(
				keyImage({
					value: String(value),
					label: s.label?.trim() || str.today,
					sub: overdue > 0 ? str.overdue(overdue) : undefined,
					alert: overdue > 0,
					dim: value === 0,
				}),
			);
		} catch (e) {
			await a.setImage(await errorImage(e));
		}
	}
}
