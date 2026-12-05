# Token proxy (Cloudflare Worker)

Asana requires the OAuth `client_secret` for code exchange and refresh. The secret must not ship inside the plugin, so this tiny stateless worker adds it server-side.

Endpoints (all `POST`, JSON body):

| Path | Body | Forwards to |
| --- | --- | --- |
| `/token` | `{ code, code_verifier }` | `oauth_token` (authorization_code) |
| `/refresh` | `{ refresh_token }` | `oauth_token` (refresh_token) |
| `/revoke` | `{ token }` | `oauth_revoke` |

Nothing is stored or logged.

## Deploy

```bash
cd worker
npx wrangler login
# put your Asana client id in wrangler.toml → [vars] ASANA_CLIENT_ID
npx wrangler secret put ASANA_CLIENT_SECRET
npx wrangler deploy
```

Then set `OAUTH.clientId` and `OAUTH.tokenProxy` (the `*.workers.dev` URL) in `src/config.ts` and rebuild the plugin.
