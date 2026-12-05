/**
 * Minimal Asana REST client (Personal Access Token auth).
 */
const BASE = "https://app.asana.com/api/1.0";

export class AsanaError extends Error {
	constructor(
		message: string,
		public readonly status: number,
	) {
		super(message);
	}
}

type Page<T> = { data: T[]; next_page: { offset: string } | null };

export type Named = { gid: string; name: string };
export type OpenTask = {
	gid: string;
	name: string;
	due_on: string | null;
	due_at: string | null;
	permalink_url: string;
};

const CACHE_TTL_MS = 15_000;
const MAX_RETRIES = 3;

/** Short-lived response cache + in-flight dedupe, so several keys showing the same data share one request. */
const cache = new Map<string, { at: number; value: Promise<unknown> }>();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class Asana {
	/**
	 * @param token Bearer token (OAuth access token or Personal Access Token).
	 * @param onUnauthorized Called once on 401; may return a fresh token to retry with.
	 */
	constructor(
		private token: string,
		private readonly onUnauthorized?: () => Promise<string | null>,
	) {}

	private get<T>(path: string, params: Record<string, string> = {}): Promise<T> {
		const url = new URL(BASE + path);
		for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
		const key = `${this.token}\n${url}`;
		const hit = cache.get(key);
		if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value as Promise<T>;
		const value = this.fetchJson<T>(url);
		cache.set(key, { at: Date.now(), value });
		value.catch(() => cache.delete(key));
		return value;
	}

	private async fetchJson<T>(url: URL, body?: unknown, method?: "POST" | "PUT"): Promise<T> {
		let res: Response;
		for (let attempt = 0; ; attempt++) {
			// 401/429 responses mean the request was not applied, so retrying a POST is safe.
			res = await fetch(url, {
				method: body === undefined ? "GET" : (method ?? "POST"),
				headers: {
					Authorization: `Bearer ${this.token}`,
					Accept: "application/json",
					...(body === undefined ? {} : { "Content-Type": "application/json" }),
				},
				body: body === undefined ? undefined : JSON.stringify(body),
				signal: AbortSignal.timeout(15_000),
			});
			// Expired/revoked OAuth token: refresh once and retry.
			if (res.status === 401 && attempt === 0 && this.onUnauthorized) {
				const fresh = await this.onUnauthorized();
				if (fresh && fresh !== this.token) {
					this.token = fresh;
					continue;
				}
			}
			// Rate limited: honour Retry-After, then try again.
			if (res.status === 429 && attempt < MAX_RETRIES) {
				const wait = Number(res.headers.get("retry-after")) || 2 ** attempt;
				await sleep(Math.min(wait, 60) * 1000);
				continue;
			}
			break;
		}
		if (!res.ok) {
			let msg = res.statusText;
			try {
				const body = (await res.json()) as { errors?: { message: string }[] };
				msg = body.errors?.[0]?.message ?? msg;
			} catch {
				/* ignore */
			}
			throw new AsanaError(msg, res.status);
		}
		return (await res.json()) as T;
	}

	/** Fetch every page of a paginated collection endpoint. */
	private async all<T>(path: string, params: Record<string, string> = {}): Promise<T[]> {
		const out: T[] = [];
		let offset: string | undefined;
		do {
			const page = await this.get<Page<T>>(path, { ...params, limit: "100", ...(offset ? { offset } : {}) });
			out.push(...page.data);
			offset = page.next_page?.offset;
		} while (offset);
		return out;
	}

	/** Create a task. Without a project it lands in the assignee's My Tasks. */
	async createTask(opts: {
		name: string;
		workspace: string;
		project?: string;
		section?: string;
		assignToMe: boolean;
		/** Explicit assignee gid (from an @mention); overrides assignToMe. */
		assignee?: string;
		dueOn?: string;
	}): Promise<{ gid: string; permalink_url: string }> {
		const data: Record<string, unknown> = { name: opts.name, workspace: opts.workspace };
		if (opts.assignee) data.assignee = opts.assignee;
		else if (opts.assignToMe || !opts.project) data.assignee = "me";
		if (opts.project) {
			data.memberships = [opts.section ? { project: opts.project, section: opts.section } : { project: opts.project }];
		}
		if (opts.dueOn) data.due_on = opts.dueOn;
		const url = new URL(BASE + "/tasks");
		url.searchParams.set("opt_fields", "permalink_url");
		const res = await this.fetchJson<{ data: { gid: string; permalink_url: string } }>(url, { data });
		cache.clear(); // counts changed
		return res.data;
	}

	/** Users in a workspace (name + email), for @mentions. */
	async users(workspace: string): Promise<{ gid: string; name: string; email?: string }[]> {
		return this.all(`/workspaces/${workspace}/users`, { opt_fields: "name,email" });
	}

	async me(): Promise<{ gid: string; name: string; workspaces: Named[] }> {
		const res = await this.get<{ data: { gid: string; name: string; workspaces: Named[] } }>("/users/me", {
			opt_fields: "name,workspaces.name",
		});
		return res.data;
	}

	async myTaskListGid(workspace: string): Promise<string> {
		const res = await this.get<{ data: { gid: string } }>("/users/me/user_task_list", { workspace });
		return res.data.gid;
	}

	async projects(workspace: string): Promise<Named[]> {
		const list = await this.all<Named>("/projects", { workspace, archived: "false", opt_fields: "name" });
		return list.sort((a, b) => a.name.localeCompare(b.name, "da"));
	}

	async sections(project: string): Promise<Named[]> {
		return this.all<Named>(`/projects/${project}/sections`, { opt_fields: "name" });
	}

	async section(section: string): Promise<Named> {
		const res = await this.get<{ data: Named }>(`/sections/${section}`, { opt_fields: "name" });
		return res.data;
	}

	/** Gids of incomplete tasks in a section (column). */
	async openTaskGidsInSection(section: string): Promise<string[]> {
		const tasks = await this.all<{ gid: string }>(`/sections/${section}/tasks`, {
			completed_since: "now",
			opt_fields: "gid",
		});
		return tasks.map((t) => t.gid);
	}

	/** Incomplete tasks assigned to me, bucketed by due date relative to today (local time). */
	/** Incomplete tasks assigned to me (shared request for "My tasks today" and "Next task"). */
	async myOpenTasks(workspace: string): Promise<OpenTask[]> {
		return this.all<OpenTask>("/tasks", {
			assignee: "me",
			workspace,
			completed_since: "now",
			opt_fields: "name,due_on,due_at,permalink_url",
		});
	}

	/** Incomplete tasks assigned to me, bucketed by due date relative to today (local time). */
	async myDue(workspace: string): Promise<{ today: number; overdue: number }> {
		const tasks = await this.myOpenTasks(workspace);
		const todayStr = localDate(new Date());
		let today = 0;
		let overdue = 0;
		for (const t of tasks) {
			const due = dueDay(t);
			if (!due) continue;
			if (due === todayStr) today++;
			else if (due < todayStr) overdue++;
		}
		return { today, overdue };
	}

	async completeTask(gid: string): Promise<void> {
		await this.fetchJson(new URL(`${BASE}/tasks/${gid}`), { data: { completed: true } }, "PUT");
		cache.clear(); // counts changed
	}
}

/** A task's due day (YYYY-MM-DD, local time), or null. */
export function dueDay(t: { due_on: string | null; due_at: string | null }): string | null {
	return t.due_at ? localDate(new Date(t.due_at)) : t.due_on;
}

/** YYYY-MM-DD in the machine's local timezone. */
export function localDate(d: Date): string {
	return d.toLocaleDateString("sv-SE");
}
