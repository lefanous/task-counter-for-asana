import streamDeck from "@elgato/streamdeck";
import { MyTasksAction } from "./actions/my-tasks";
import { NextTaskAction } from "./actions/next-task";
import { QuickAddAction } from "./actions/quick-add";
import { SectionCountAction } from "./actions/section-count";
import { handleCallback, logout, onAuthChanged, sendAuthStatus, startLogin } from "./auth";
import { type GlobalSettings, sendProjects, sendWorkspaces, setCachedGlobals } from "./shared";

const REFRESH_MS = 60_000;

const myTasks = new MyTasksAction();
const sectionCount = new SectionCountAction();
const quickAdd = new QuickAddAction();
const nextTask = new NextTaskAction();

streamDeck.actions.registerAction(myTasks);
streamDeck.actions.registerAction(sectionCount);
streamDeck.actions.registerAction(quickAdd);
streamDeck.actions.registerAction(nextTask);

const refreshAll = () => Promise.all([myTasks.refreshAll(), sectionCount.refreshAll(), quickAdd.refreshAll(), nextTask.refreshAll()]);

/** Credentials or workspace changed → refresh PI dropdowns and all keys. */
async function credentialsChanged(): Promise<void> {
	await sendWorkspaces();
	await sendProjects();
	await refreshAll();
}

// Token / workspace / language changed in the property inspector.
streamDeck.settings.onDidReceiveGlobalSettings<GlobalSettings>(async (ev) => {
	setCachedGlobals(ev.settings);
	await sendAuthStatus();
	await credentialsChanged();
});

// Login / logout finished in the plugin.
onAuthChanged(credentialsChanged);

// OAuth callback, forwarded by Elgato's redirect proxy as a deep link.
streamDeck.system.onDidReceiveDeepLink(async (ev) => {
	const params = ev.url.queryParameters;
	if (params.has("code") || params.has("error")) await handleCallback(params);
});

// Account buttons in the property inspector (shared by all actions).
streamDeck.ui.onSendToPlugin(async (ev) => {
	const event = (ev.payload as { event?: string } | null)?.event;
	if (event === "login") await startLogin();
	else if (event === "logout") await logout();
	else if (event === "getAuthStatus") await sendAuthStatus();
});

setInterval(() => void refreshAll().catch((e) => streamDeck.logger.error(e)), REFRESH_MS);

streamDeck.connect();
