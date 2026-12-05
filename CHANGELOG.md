# Changelog

## 1.0.0 — unreleased

Free and open source (MIT). Tested on macOS; Windows support is experimental.

- **My tasks today**: count of tasks due today (+ overdue), red overdue state, press opens My Tasks (falls back to Asana home).
- **Column counter**: open tasks in a chosen project section, press opens the board.
  - Threshold: key turns red when count ≥ N.
  - "+N new" indicator for tasks added since last press (optional blink). Press resets "new", or opens the board when nothing is new; long press always opens the board. Configurable.
- **Quick add task**: press, type a title in a native dialog (macOS / Windows), task is created in My Tasks or a chosen project/column; options for assignee, due date, open afterwards.
- **Next task**: shows your next task; press opens it, hold completes it.
- Quick add **smart titles**: due date (today, tomorrow, weekdays, next week, 24.12, 2026-12-24) and @mention assignee parsed from the title.
- Branded ✓/✕ key feedback instead of Stream Deck's generic icons; dialog opens in ~0.3 s.
- Languages: English, Danish, Chinese, Hindi, Spanish, French + Auto.
- **Sign in with Asana** (OAuth + PKCE, automatic token refresh, sign out revokes). Personal Access Token kept as advanced option.
- Rate-limit retry (Retry-After), 15 s shared response cache, offline / invalid-token states.
