/**
 * OAuth configuration. The client id is public (it appears in the browser URL anyway);
 * the client secret lives only in the token proxy (see /worker).
 */
export const OAUTH = {
	/** Asana app client id (developer console → your app → OAuth). */
	clientId: "1221214138182701",
	/** Base URL of the deployed token proxy worker, no trailing slash. */
	tokenProxy: "https://taskcounter-asana-oauth.ajjawidk.workers.dev",
	/** Must match the redirect URL registered in the Asana app exactly. */
	redirectUri: "https://oauth2-redirect.elgato.com/streamdeck/plugins/message/dk.ajjawi.taskcounter",
	/** tasks:write is requested now so the planned "Quick add" action needs no re-consent. */
	scopes: ["tasks:read", "tasks:write", "projects:read", "users:read", "workspaces:read"],
};

export function oauthConfigured(): boolean {
	return !OAUTH.clientId.includes("SET_ME") && !OAUTH.tokenProxy.includes("SET_ME");
}
