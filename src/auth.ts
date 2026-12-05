import streamDeck from "@elgato/streamdeck";
import { createHash, randomBytes } from "node:crypto";
import { OAUTH, oauthConfigured } from "./config";
import { globals, saveGlobals } from "./shared";

export type OAuthTokens = {
	accessToken: string;
	refreshToken: string;
	/** Epoch ms when the access token expires. */
	expiresAt: number;
	userName?: string;
};

type TokenResponse = {
	access_token?: string;
	refresh_token?: string;
	expires_in?: number;
	data?: { name?: string };
	error?: string;
	error_description?: string;
};

/** Refresh this long before expiry. */
const REFRESH_MARGIN_MS = 2 * 60_000;
/** A started login is valid for this long. */
const PENDING_TTL_MS = 10 * 60_000;

/** state → PKCE verifier for logins in progress. */
const pending = new Map<string, { verifier: string; at: number }>();
let refreshing: Promise<string | null> | undefined;
const listeners = new Set<() => void | Promise<void>>();

const b64url = (buf: Buffer) => buf.toString("base64url");

/** Subscribe to login / logout / token changes. */
export function onAuthChanged(fn: () => void | Promise<void>): void {
	listeners.add(fn);
}

async function emitChanged(): Promise<void> {
	await sendAuthStatus();
	for (const fn of listeners) await fn();
}

async function callProxy(path: string, body: Record<string, string>): Promise<TokenResponse> {
	const res = await fetch(`${OAUTH.tokenProxy}${path}`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(15_000),
	});
	const data = (await res.json().catch(() => ({}))) as TokenResponse;
	if (!res.ok) throw new Error(`${path} ${res.status}: ${data.error_description ?? data.error ?? res.statusText}`);
	return data;
}

/** Open Asana's consent page in the browser. The answer comes back via deep link. */
export async function startLogin(): Promise<void> {
	if (!oauthConfigured()) {
		streamDeck.logger.error("OAuth not configured (src/config.ts)");
		return;
	}
	const now = Date.now();
	for (const [k, v] of pending) if (now - v.at > PENDING_TTL_MS) pending.delete(k);

	const verifier = b64url(randomBytes(32));
	const state = b64url(randomBytes(16));
	pending.set(state, { verifier, at: now });

	const url = new URL("https://app.asana.com/-/oauth_authorize");
	url.searchParams.set("client_id", OAUTH.clientId);
	url.searchParams.set("redirect_uri", OAUTH.redirectUri);
	url.searchParams.set("response_type", "code");
	url.searchParams.set("state", state);
	url.searchParams.set("code_challenge", b64url(createHash("sha256").update(verifier).digest()));
	url.searchParams.set("code_challenge_method", "S256");
	url.searchParams.set("scope", OAUTH.scopes.join(" "));
	await streamDeck.system.openUrl(url.toString());
}

/** Handle the OAuth callback forwarded by Elgato's redirect proxy. */
export async function handleCallback(params: URLSearchParams): Promise<void> {
	const state = params.get("state") ?? "";
	const entry = pending.get(state);
	pending.delete(state);

	const error = params.get("error");
	const code = params.get("code");
	if (error || !code || !entry || Date.now() - entry.at > PENDING_TTL_MS) {
		streamDeck.logger.error(`OAuth callback rejected: ${error ?? (!entry ? "unknown state" : "missing code")}`);
		await sendAuthStatus("failed");
		return;
	}
	try {
		const t = await callProxy("/token", { code, code_verifier: entry.verifier });
		if (!t.access_token || !t.refresh_token) throw new Error("token response missing tokens");
		const g = await globals();
		await saveGlobals({
			...g,
			oauth: {
				accessToken: t.access_token,
				refreshToken: t.refresh_token,
				expiresAt: Date.now() + (t.expires_in ?? 3600) * 1000,
				userName: t.data?.name,
			},
		});
		await emitChanged();
	} catch (e) {
		streamDeck.logger.error(`OAuth token exchange failed: ${e}`);
		await sendAuthStatus("failed");
	}
}

/** Refresh the OAuth access token (single-flight). Returns null if logged out / refresh rejected. */
export function refreshAccessToken(): Promise<string | null> {
	refreshing ??= (async () => {
		const g = await globals();
		if (!g.oauth) return null;
		try {
			const t = await callProxy("/refresh", { refresh_token: g.oauth.refreshToken });
			if (!t.access_token) throw new Error("refresh response missing access_token");
			const oauth: OAuthTokens = {
				...g.oauth,
				accessToken: t.access_token,
				refreshToken: t.refresh_token ?? g.oauth.refreshToken,
				expiresAt: Date.now() + (t.expires_in ?? 3600) * 1000,
			};
			await saveGlobals({ ...(await globals()), oauth });
			return oauth.accessToken;
		} catch (e) {
			streamDeck.logger.error(`OAuth refresh failed: ${e}`);
			// 4xx from Asana = refresh token revoked → treat as logged out.
			if (/\/refresh 4\d\d/.test(String(e))) {
				await saveGlobals({ ...(await globals()), oauth: undefined });
				await emitChanged();
			}
			return null;
		}
	})().finally(() => (refreshing = undefined));
	return refreshing;
}

/** Bearer token to use: OAuth (refreshed when near expiry), else Personal Access Token. */
export async function accessToken(): Promise<string | null> {
	const g = await globals();
	if (g.oauth) {
		if (Date.now() < g.oauth.expiresAt - REFRESH_MARGIN_MS) return g.oauth.accessToken;
		const fresh = await refreshAccessToken();
		if (fresh) return fresh;
	}
	return g.token?.trim() || null;
}

/** Whether the current credentials are OAuth (so a 401 is worth a refresh). */
export async function usingOAuth(): Promise<boolean> {
	return !!(await globals()).oauth;
}

export async function logout(): Promise<void> {
	const g = await globals();
	if (g.oauth) {
		await callProxy("/revoke", { token: g.oauth.refreshToken }).catch((e) =>
			streamDeck.logger.warn(`OAuth revoke failed: ${e}`),
		);
	}
	await saveGlobals({ ...g, oauth: undefined });
	await emitChanged();
}

/** Tell the property inspector who is logged in. */
export async function sendAuthStatus(result?: "failed"): Promise<void> {
	const g = await globals();
	await streamDeck.ui.sendToPropertyInspector({
		event: "authStatus",
		configured: oauthConfigured(),
		loggedIn: !!g.oauth,
		userName: g.oauth?.userName ?? null,
		hasToken: !!g.token?.trim(),
		result: result ?? null,
	});
}
