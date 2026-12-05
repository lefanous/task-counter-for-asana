# Task Counter for Asana — Stream Deck plugin

Live Asana task counts on your Stream Deck.

> Not affiliated with, sponsored or endorsed by Asana, Inc. "Asana" is a trademark of Asana, Inc.

[Privacy policy](https://lefanous.github.io/task-counter-for-asana/PRIVACY) · [Report an issue](https://github.com/lefanous/task-counter-for-asana/issues)

## Actions

| Action | Shows | Press |
| --- | --- | --- |
| **My tasks today** | Incomplete tasks assigned to you, due today (+ overdue, optional). Turns red with an "N overdue" line when anything is late. | Opens My Tasks |
| **Next task** | Title of your next task (earliest due first), due label and position (1/7); red when overdue. Filter: all / with due date / overdue + today. | Press: open the task. Hold 0.6 s: mark it complete, then the next one appears. |
| **Column counter** | Open tasks in a chosen project column (section), e.g. a leads pipeline. Optional: turns red at a threshold, shows "+N new" for tasks that arrived since your last press (optionally blinking). | Resets "new" (opens board if nothing new). Hold to open board. Configurable. |
| **Quick add task** | A "+" key. | Opens a small dialog: type a title, press Enter, and the task is created (in My Tasks or a chosen project/column). Smart titles: "Call Peter tomorrow @mads" sets due date and assignee (today/tomorrow/weekdays/next week/dates, in all 6 languages). |

**Platforms:** macOS (tested). Windows support is **experimental**: it should work, but has not been tested yet. Please [open an issue](https://github.com/lefanous/task-counter-for-asana/issues) if something doesn't.

Keys refresh every 60 s. Languages: English, Dansk, 中文, हिन्दी, Español, Français (or Auto = Stream Deck language).

## Setup

1. Drag an action onto a key and click **Sign in with Asana**, then approve in the browser.
   - Advanced alternative: Asana → profile picture → **Settings → Apps → Developer apps → Create new token**, and paste it under *Advanced: Personal Access Token*.
2. Pick workspace (optional), and for Column counter: project → column.

Sign-in uses OAuth (PKCE) via Elgato's redirect proxy and a stateless token proxy in [`worker/`](worker/README.md) that keeps the client secret out of the plugin. Configure it in `src/config.ts`.

## Development

Requires Node.js 24+ and Stream Deck 7.1+.

```bash
npm install
npm run build     # bundle to dk.ajjawi.taskcounter.sdPlugin/bin
npm run link      # link plugin into Stream Deck (once)
npm run watch     # rebuild + restart plugin on change
npm run release   # validate + pack to dist/*.streamDeckPlugin
```

To attach a debugger, temporarily add `"Debug": "enabled"` under `Nodejs` in `manifest.json` (do not ship it).

Source: `src/auth.ts` (OAuth + refresh), `src/asana.ts` (API client, retry + 15 s cache), `src/actions/*` (keys), `src/shared.ts` (key rendering), `src/i18n.ts` + `ui/i18n.js` (translations).

## License

MIT, see [LICENSE](LICENSE). Free and open source.
