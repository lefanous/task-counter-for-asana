import streamDeck, { type KeyAction } from "@elgato/streamdeck";
import type { JsonObject } from "@elgato/utils";
import { Asana, AsanaError } from "./asana";
import { accessToken, type OAuthTokens, refreshAccessToken, usingOAuth } from "./auth";
import { strings } from "./i18n";

export type GlobalSettings = {
	/** Personal Access Token (advanced alternative to OAuth). */
	token?: string;
	/** OAuth tokens from "Sign in with Asana". Takes precedence over `token`. */
	oauth?: OAuthTokens;
	workspace?: string;
	/** "auto" or a language code from i18n.LANGS. */
	language?: string;
};

let cached: GlobalSettings | undefined;

export async function globals(): Promise<GlobalSettings> {
	cached ??= await streamDeck.settings.getGlobalSettings<GlobalSettings>();
	return cached;
}

export function setCachedGlobals(s: GlobalSettings): void {
	cached = s;
}

export async function saveGlobals(s: GlobalSettings): Promise<void> {
	cached = s;
	await streamDeck.settings.setGlobalSettings(s);
}

/** Asana client using current credentials; on 401 with OAuth it refreshes once and retries. */
export async function api(): Promise<Asana | null> {
	const token = await accessToken();
	if (!token) return null;
	return new Asana(token, async () => ((await usingOAuth()) ? refreshAccessToken() : null));
}

/** Fast, offline check: are any credentials configured? */
export async function hasCredentials(): Promise<boolean> {
	const g = await globals();
	return !!g.oauth || !!g.token?.trim();
}

/** Client + resolved workspace, or null when no token is configured. */
export async function client(): Promise<{ api: Asana; workspace: string } | null> {
	const g = await globals();
	const client = await api();
	if (!client) return null;
	let workspace = g.workspace;
	if (!workspace) {
		workspace = (await client.me()).workspaces[0]?.gid;
		if (!workspace) throw new AsanaError("No workspace", 0);
	}
	return { api: client, workspace };
}

const ACCENT = "#14B8A6";
const ALERT = "#EF4444";

function esc(s: string): string {
	return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/**
 * Render a 144x144 key image: big number + label, optional sub-line.
 * alert = red (overdue / over threshold), highlight = accent tint (new tasks).
 */
export function keyImage(opts: {
	value: string;
	label: string;
	sub?: string;
	alert?: boolean;
	highlight?: boolean;
	dim?: boolean;
}): string {
	const label = opts.label.length > 14 ? opts.label.slice(0, 13) + "…" : opts.label;
	const fg = opts.alert ? ALERT : opts.dim ? "#8a8a8a" : "#ffffff";
	const bg = opts.alert ? "#3a1416" : opts.highlight ? "#0e3531" : "#1e1f21";
	const bar = opts.alert ? ALERT : ACCENT;
	const subColor = opts.highlight ? ACCENT : ALERT;
	const size = opts.value.length > 3 ? 44 : 64;
	const font = `font-family="-apple-system, Helvetica, Arial"`;
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
<rect width="144" height="144" fill="${bg}"/>
<rect x="0" y="0" width="144" height="${opts.highlight ? 12 : 8}" fill="${bar}"/>
<text x="72" y="${opts.sub ? 82 : 90}" text-anchor="middle" ${font} font-weight="700" font-size="${size}" fill="${fg}">${esc(opts.value)}</text>
${opts.sub ? `<text x="72" y="106" text-anchor="middle" ${font} font-weight="600" font-size="17" fill="${subColor}">${esc(opts.sub)}</text>` : ""}
<text x="72" y="132" text-anchor="middle" ${font} font-size="18" fill="#c8c8c8">${esc(label)}</text>
</svg>`;
	return `data:image/svg+xml;charset=utf8,${encodeURIComponent(svg)}`;
}

export async function t() {
	return strings((await globals()).language);
}

export async function errorImage(err: unknown): Promise<string> {
	const status = err instanceof AsanaError ? err.status : 0;
	const s = await t();
	const network = !(err instanceof AsanaError) && err instanceof Error && /fetch|abort|timeout|network/i.test(`${err.name} ${err.message}`);
	const label = status === 401 ? s.invalidToken : status === 429 ? s.rateLimit : network ? s.offline : s.error;
	streamDeck.logger.error(err instanceof Error ? err.message : String(err));
	return keyImage({ value: "!", label, alert: true });
}

/** Full-key on-brand feedback: teal check (ok) or red cross (fail). Failures also get Stream Deck's showAlert. */
export function feedbackImage(kind: "ok" | "fail"): string {
	const ok = kind === "ok";
	const color = ok ? ACCENT : ALERT;
	const mark = ok
		? `<path d="M44 74l20 20 38-42" fill="none" stroke="${color}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>`
		: `<path d="M50 50l44 44M94 50l-44 44" fill="none" stroke="${color}" stroke-width="12" stroke-linecap="round"/>`;
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
<rect width="144" height="144" fill="${ok ? "#0e3531" : "#3a1416"}"/>
<rect width="144" height="12" fill="${color}"/>
<circle cx="72" cy="72" r="44" fill="none" stroke="${color}" stroke-width="6" opacity=".35"/>
${mark}
</svg>`;
	return `data:image/svg+xml;charset=utf8,${encodeURIComponent(svg)}`;
}

/** Show feedback on a key for a moment, then let `restore` redraw it. */
export async function flash<S extends JsonObject>(a: KeyAction<S>, kind: "ok" | "fail", restore: () => Promise<void>, ms = 1200): Promise<void> {
	await a.setImage(feedbackImage(kind));
	if (kind === "fail") await a.showAlert();
	setTimeout(() => void restore().catch(() => {}), ms);
}

export async function noTokenImage(): Promise<string> {
	return keyImage({ value: "?", label: (await t()).enterToken, dim: true });
}

/** Push workspace list to the property inspector (sdpi datasource "getWorkspaces"). */
export async function sendWorkspaces(): Promise<void> {
	const client = await api();
	if (!client) return streamDeck.ui.sendToPropertyInspector({ event: "getWorkspaces", items: [] });
	try {
		const me = await client.me();
		await streamDeck.ui.sendToPropertyInspector({
			event: "getWorkspaces",
			items: me.workspaces.map((w) => ({ label: w.name, value: w.gid })),
		});
	} catch (e) {
		streamDeck.logger.error(`getWorkspaces: ${e}`);
		await streamDeck.ui.sendToPropertyInspector({ event: "getWorkspaces", items: [] });
	}
}

/** Section gid → name (filled when sections are listed). */
export const sectionNames = new Map<string, string>();

/**
 * Push project list to the property inspector (sdpi datasource "getProjects").
 * @param noneLabel When given, a first "no project" item with an empty value is added.
 */
export async function sendProjects(noneLabel?: string): Promise<void> {
	let items: { label: string; value: string }[] = [];
	try {
		const c = await client();
		if (c) items = (await c.api.projects(c.workspace)).map((p) => ({ label: p.name, value: p.gid }));
	} catch (e) {
		streamDeck.logger.error(`getProjects: ${e}`);
	}
	if (noneLabel !== undefined) items.unshift({ label: noneLabel, value: "" });
	await streamDeck.ui.sendToPropertyInspector({ event: "getProjects", items });
}

/**
 * Push a project's sections to the property inspector (sdpi datasource "getSections").
 * @param noneLabel When given, a first "no section" item with an empty value is added.
 */
export async function sendSections(project: string | undefined, noneLabel?: string): Promise<void> {
	let items: { label: string; value: string }[] = [];
	try {
		const c = await client();
		if (c && project) {
			const sections = await c.api.sections(project);
			for (const s of sections) sectionNames.set(s.gid, s.name);
			items = sections.map((s) => ({ label: s.name, value: s.gid }));
		}
	} catch (e) {
		streamDeck.logger.error(`getSections: ${e}`);
	}
	if (noneLabel !== undefined) items.unshift({ label: noneLabel, value: "" });
	await streamDeck.ui.sendToPropertyInspector({ event: "getSections", items });
}

/** Rough glyph width in em, for wrapping text in SVG (which has no automatic wrapping). */
function glyphWidth(ch: string): number {
	if (/[　-鿿＀-￯]/.test(ch)) return 1;
	if (/[ऀ-ॿ]/.test(ch)) return 0.6;
	if (/[MW@%&]/.test(ch)) return 0.85;
	if (/[A-Z0-9ÆØÅ]/.test(ch)) return 0.65;
	if (/[ilj.,:;'!|()\s]/.test(ch)) return 0.3;
	return 0.55;
}

/** Wrap text into at most `maxLines` lines of `maxEm` width; ellipsis if it does not fit. */
export function wrapText(text: string, maxEm: number, maxLines: number): string[] {
	const width = (s: string) => [...s].reduce((w, c) => w + glyphWidth(c), 0);
	// CJK has no spaces: treat every character as breakable.
	const tokens = text.split(/(\s+)/).flatMap((t) => (/[　-鿿]/.test(t) ? [...t] : [t]));
	const lines: string[] = [];
	let line = "";
	const push = () => {
		lines.push(line.trim());
		line = "";
	};
	for (const tok of tokens) {
		if (/^\s+$/.test(tok)) {
			if (line) line += " ";
			continue;
		}
		if (width(line + tok) <= maxEm) {
			line += tok;
			continue;
		}
		if (line.trim()) push();
		// Word longer than a line: hard-break it.
		let rest = tok;
		while (width(rest) > maxEm) {
			let cut = 0;
			let w = 0;
			for (const c of rest) {
				if (w + glyphWidth(c) > maxEm) break;
				w += glyphWidth(c);
				cut += c.length;
			}
			line = rest.slice(0, cut);
			push();
			rest = rest.slice(cut);
		}
		line = rest;
	}
	if (line.trim()) push();
	if (lines.length > maxLines) {
		const kept = lines.slice(0, maxLines);
		let last = kept[maxLines - 1];
		while (last && width(last + "…") > maxEm) last = [...last].slice(0, -1).join("");
		kept[maxLines - 1] = last.trimEnd() + "…";
		return kept;
	}
	return lines;
}

/** Key image for a single task: due label + position on top, wrapped title below. */
export function taskImage(opts: { title: string; due?: string; overdue?: boolean; position?: string; done?: boolean }): string {
	const font = `font-family="-apple-system, Helvetica, Arial"`;
	const size = 18;
	const lines = wrapText(opts.title, 128 / size, 4);
	const startY = 54 + (4 - lines.length) * 10;
	const color = opts.overdue ? ALERT : ACCENT;
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
<rect width="144" height="144" fill="${opts.overdue ? "#3a1416" : "#1e1f21"}"/>
<rect width="144" height="8" fill="${color}"/>
${opts.due ? `<text x="8" y="28" ${font} font-weight="600" font-size="14" fill="${color}">${esc(opts.due)}</text>` : ""}
${opts.position ? `<text x="136" y="28" text-anchor="end" ${font} font-size="13" fill="#8a8a8a">${esc(opts.position)}</text>` : ""}
${lines.map((l, i) => `<text x="8" y="${startY + i * 21}" ${font} font-weight="600" font-size="${size}" fill="#ffffff">${esc(l)}</text>`).join("\n")}
</svg>`;
	return `data:image/svg+xml;charset=utf8,${encodeURIComponent(svg)}`;
}
