# Privacy Policy — Task Counter for Asana

_Last updated: 2026-12-05_

Task Counter for Asana ("the plugin") runs entirely on your computer inside the Elgato Stream Deck app.

**What is stored.** Your Asana sign-in tokens (or, if you use the advanced option, your Personal Access Token), selected workspace and language are saved in Stream Deck's plugin settings on your machine. Per-key settings (project, column, label) are saved in your Stream Deck profile.

**What is sent, and where.** The plugin reads task counts, projects and sections directly from Asana's official API (`https://app.asana.com/api/1.0`).

When you sign in with Asana, the login confirmation is passed back to Stream Deck through Elgato's OAuth redirect service (`oauth2-redirect.elgato.com`). Sign-in, token renewal (about once an hour) and sign-out then go through a small token service run by the plugin author. It adds the app's private Asana credentials and passes the request on to Asana. This service does not store or log your tokens or any Asana data. It never sees your tasks, because all task data comes straight from Asana to your computer. If you use a Personal Access Token instead, neither service is involved.

**What is collected.** Nothing. The plugin has no analytics, telemetry, tracking or advertising, and the author never receives your token or Asana data.

**Removing your data.** Click **Sign out** in the plugin settings (this also revokes access in Asana), clear the token field, or uninstall the plugin. You can also revoke access in Asana under Settings → Apps.

**Contact.** Questions or requests: open an issue at [https://github.com/lefanous/task-counter-for-asana/issues](https://github.com/lefanous/task-counter-for-asana/issues).

The source code of the plugin and the token service is public: [https://github.com/lefanous/task-counter-for-asana](https://github.com/lefanous/task-counter-for-asana).
