/**
 * Token proxy for "Task Counter for Asana".
 *
 * Asana requires the OAuth client_secret for code exchange and refresh, and the secret must
 * never ship inside the Stream Deck plugin. This worker adds it server-side and forwards to
 * Asana's token/revoke endpoints. It is stateless: it stores and logs nothing.
 *
 * Env (set with `wrangler secret put` / vars in wrangler.toml):
 *   ASANA_CLIENT_ID      Asana app client id
 *   ASANA_CLIENT_SECRET  Asana app client secret (secret!)
 *   REDIRECT_URI         The exact redirect URI registered in Asana (Elgato OAuth proxy URL)
 */
const ASANA = "https://app.asana.com/-";

const json = (body, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json", "cache-control": "no-store" },
	});

async function forward(endpoint, form) {
	const res = await fetch(`${ASANA}/${endpoint}`, {
		method: "POST",
		headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
		body: new URLSearchParams(form),
	});
	const text = await res.text();
	return new Response(text || "{}", {
		status: res.status,
		headers: { "content-type": "application/json", "cache-control": "no-store" },
	});
}

const str = (v) => (typeof v === "string" && v.length > 0 && v.length < 4096 ? v : null);

export default {
	async fetch(request, env) {
		const url = new URL(request.url);
		if (request.method === "GET" && url.pathname === "/") return json({ ok: true });
		if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

		let body;
		try {
			body = await request.json();
		} catch {
			return json({ error: "invalid_json" }, 400);
		}

		const client = { client_id: env.ASANA_CLIENT_ID, client_secret: env.ASANA_CLIENT_SECRET };

		switch (url.pathname) {
			case "/token": {
				const code = str(body.code);
				const verifier = str(body.code_verifier);
				if (!code || !verifier) return json({ error: "missing_parameters" }, 400);
				return forward("oauth_token", {
					...client,
					grant_type: "authorization_code",
					redirect_uri: env.REDIRECT_URI,
					code,
					code_verifier: verifier,
				});
			}
			case "/refresh": {
				const refresh = str(body.refresh_token);
				if (!refresh) return json({ error: "missing_parameters" }, 400);
				return forward("oauth_token", {
					...client,
					grant_type: "refresh_token",
					redirect_uri: env.REDIRECT_URI,
					refresh_token: refresh,
				});
			}
			case "/revoke": {
				const token = str(body.token);
				if (!token) return json({ error: "missing_parameters" }, 400);
				return forward("oauth_revoke", { ...client, token });
			}
			default:
				return json({ error: "not_found" }, 404);
		}
	},
};
