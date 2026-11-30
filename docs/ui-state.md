# 1. User preferences & device state

Where does the app remember things? Two scopes with one hard rule:

- **Cross-account preferences follow the user to any device** — they live in
  Postgres: the dashboard's on-demand **Views (tabs)** and their per-tab
  filters (`user_dashboard_views`), the Parade State
  Calendars/Users filters, the event-search history and the calendar **week
  start** (`user_preferences`).
- **"Where you are" is device-local** — it lives in one small cookie
  `cloudy2.ui`: the last visited page, the sidebar rail state, the dashboard
  `date`/`month` anchor, the zooms — the Day/Week (H) hour-slot `zoom`, the
  Week (Grid) column/row `gridWeekColZoom`/`gridWeekRowZoom`, the Week (D)
  day-column `weekMatrixZoom`, and the Month
  grid's fit-width `monthZoom`.

This document covers the split, the two Postgres tables and their lazy seeding,
the tab-resolution order the dashboard follows, the reduced cookie and
its writers, and the sign-out path. The dashboard's tab management UI and
filter semantics are described in [`dashboard-views.md`](dashboard-views.md).

## Table of contents

- [1.1 Why the split](#11-why-the-split)
- [1.2 Server-side storage](#12-server-side-storage)
- [1.2.1 Dashboard Views (`user_dashboard_views`)](#121-dashboard-views-user_dashboard_views)
- [1.2.2 Scalar preferences (`user_preferences`)](#122-scalar-preferences-user_preferences)
- [1.2.3 Lazy seeding & concurrency](#123-lazy-seeding--concurrency)
- [1.3 Active-tab resolution](#13-active-tab-resolution)
- [1.4 Per-tab filter storage](#14-per-tab-filter-storage)
- [1.5 The device cookie](#15-the-device-cookie)
- [1.5.1 Stored JSON](#151-stored-json)
- [1.5.2 Versioning & trust](#152-versioning--trust)
- [1.6 Server read: per-key fallback](#16-server-read-per-key-fallback)
- [1.7 Client writers](#17-client-writers)
- [1.8 Parade filters](#18-parade-filters)
- [1.9 Sign-out](#19-sign-out)
- [1.10 Pure helpers & testing](#110-pure-helpers--testing)
- [1.11 File index & related docs](#111-file-index--related-docs)

## 1.1 Why the split

The app is a mobile PWA: a genuine cold start (installed shortcut,
`start_url /`) goes through the service worker, and the launch shell
(`public/loading.html`) must decide *where to go* on the client before any
bundle or network — it cannot query Postgres. So the launch target
(`lastPage`) and the dashboard's period anchor stay in a cookie the inline
shell script can read. Everything the user *configures* — their view tabs,
which calendars/users/types each tab shows, parade filters — is a preference
that should follow the account, so it lives server-side and syncs across
devices (the old cookie carried all of it and was per-device).

## 1.2 Server-side storage

### 1.2.1 Dashboard Views (`user_dashboard_views`)

One row per tab: `userId` (FK `users.id`, cascade), `viewType` (one of the
seven renderer kinds — `src/lib/dashboardViews/views.ts`), `name` (user
chosen), `sortOrder` (per-user strip order), the three filter overrides
`calFilter`/`usersFilter`/`typesFilter` (each JSON array or SQL `NULL`, §1.4),
timestamps. Index `(user_id, sort_order)`. Rows cascade-delete with the user.
Duplicates of the same kind are allowed — the row UUID is the tab's identity.

### 1.2.2 Scalar preferences (`user_preferences`)

Singleton row per user (`userId` PK, FK cascade):

- `paradeCal` / `paradeUsers` — Parade State filter lists (empty = all
  departments / no user filter; parade has no role-default distinction).
- `searchHistory` — the user's recent event-search queries (most-recent-first,
  deduped, capped at 8) surfaced as "Recent searches" badges in the search
  modal ([`event-search.md`](event-search.md) §1.10).
- `weekStart` — which day the account's calendar week opens on (`"monday"` |
  `"sunday"`, default Monday), set from the profile menu's **Preferences**
  dialog. Applied to every week/month dashboard grid and its fetch set
  (`firstDayOfWeek`, `weekDays`/`monthGridRows`/`monthGridMonths`), so the
  dashboard snapshot version bumps when it changes
  ([`dashboard-views.md`](dashboard-views.md) §1.1).
- timestamps.

### 1.2.3 Lazy seeding & concurrency

There is no registration-time seeding — rows appear on first use:

- `getUserPreferences(userId)` (React-`cache()`d) upserts the
  `user_preferences` row on first read.
- `getDashboardViews(userId)` reads the user's tabs **first** and only calls
  `ensureDefaultDashboardView(userId)` when that read comes back empty (then
  re-reads). The seed transaction upserts the preferences row,
  `SELECT … FOR UPDATE`s it as a serialization point, and inserts a single
  **"Month"** tab. The row lock stops two racing renders (cold start + an early
  navigation) from double-inserting two identical default tabs. Reading before
  seeding keeps the common path (tabs already exist) free of the write
  transaction — important because a dashboard launch reads views twice (the
  `/api/dashboard/load` read and the tab preload).

All queries short-circuit for the **virtual break-glass admin** session
(`session.user.id === "admin"`, no `users` row — the FK/uuid columns can never
match it): it has no stored tabs or prefs, and the dashboard renders a static
single Month tab with view management hidden (`canManageViews = false`).

## 1.3 Active-tab resolution

The dashboard resolves the tab to render, in order:

1. **URL `?view=<tab id>`** — the tab's UUID, wins when it is one of the
   user's tabs. A legacy `?view=<kind>` string (a pre-feature deep link /
   bookmark) maps to the **first tab of that kind**.
2. **First tab** in strip order.

The last-active tab is **not remembered**: a bare `/dashboard` (no `?view=`)
always lands on the first tab, so every cold open starts from the same place.
The tab's `kind` then drives the renderer, the skeleton
flavor, anchored/date semantics and the event-title template assignment; its
filters resolve to the fetch (next section).

Pure `resolveActiveTab` (`src/lib/dashboardViews/views.ts`) encodes the order
and is unit-tested. The client passes the currently-held tab id as its
fallback so an in-flight navigation without a committed `?view=` keeps the
current tab; the server always passes `null`.

## 1.4 Per-tab filter storage

Each of a tab's three filters is either:

- **SQL `NULL`** — *role default*, re-resolved on every render (admin: all
  calendars; non-admin: their own department; Users/Event Types: nothing). A
  department added later appears in a `NULL` tab without any edit.
- **An explicit array** — that exact selection, stored verbatim. An explicit
  **`[]`** is a genuine "cleared" selection (an empty grid), distinct from
  `NULL`.

`saveDashboardViewFilters` (a server action) persists the active tab's filters in
one `UPDATE … RETURNING` (ownership and write in one statement);
the client maps a selection that equals the role default onto `NULL` before
calling it. The filter modal's **Clear** button maps every group to `NULL` (role
default); only a per-group **Deselect All** stores the explicit `[]`. Reads
validate stored ids/names against live calendars/users/types
each render (`buildDashboardData`, `src/lib/dashboard/data.ts`) and drop stale
entries — an all-stale list
degrades to the role default. There are **no `cal`/`users`/`types` URL params**
any more: applying/clearing is an action followed by the dashboard's own data
re-read (`/api/dashboard/load`), which refetches the events under the new set.
See [`dashboard-views.md`](dashboard-views.md) §1.2.

```mermaid
flowchart LR
 T["tabs (user_dashboard_views)"] --> ROW["cal_filter / users_filter / types_filter<br/>NULL = role default · [] = cleared"]
 DATA["buildDashboardData (data.ts)"] --> R1["?view=&lt;tab id&gt; / kind"]
 R1 --> R2["first tab in strip order"]
 DATA --> FILT["validated per-tab filters"]
 FILT --> FETCH["events read (role default fallback)"]
```

## 1.5 The device cookie

**Name**: `cloudy2.ui` (`UI_STATE_COOKIE`, `src/lib/ui/uiState.ts`). Value:
`base64url(JSON)` of `{ v: [major, minor], ...state }`. Attributes:
`path=/; max-age=31536000` (one year). Server components read it with
`decodeUiState`; the client owns writes (`writeUiState`, a read-modify-write).

### 1.5.1 Stored JSON

```jsonc
{
  "lastPage": "/settings/users", // bottom-nav path, incl. /settings sub-tab
  "sidebarCollapsed": false, // desktop sidebar minimized to the icon rail
  "pageZoom": 1.25, // whole-page magnification (pageZoom.ts), applied to the viewport meta
  "dashboard": { // per-device "where you are"
 "date": "2026-08-21", // day-anchored views
 "month": "2026-08", // Month view
 "zoom": 1.5, // Day/Week (H) hour-slot zoom (slotZoom.ts)
 "gridWeekColZoom": 1.5, // Week (Grid) column-width zoom (slotZoom.ts)
 "gridWeekRowZoom": 0.75, // Week (Grid) slot-height zoom (slotZoom.ts)
 "weekMatrixZoom": 1.5, // Week (D) day-column zoom (slotZoom.ts)
 "monthZoom": 1.5 // Month-grid zoom, fit-width multiplier (monthZoom.ts)
  }
}
```

Everything the pre-feature cookie carried on top of this — the active view,
`pinnedViews`, per-view `views` memory, `filterMode`, the parade section — is
either server-side now or deleted. `normalizeUiState` drops those keys if a
legacy cookie still carries them, and the versioned decode below refuses the
old majors wholesale on first read (see §1.5.2).

### 1.5.2 Versioning & trust

- The cookie is **user-editable** and never trusted: `decodeUiState` is total
  (bad base64, broken JSON, a non-object, or an incompatible **major** — in
  either direction — all return `null`, never throw). Major 3 dropped the v2
  shape (per-view filters + pinned tabs), so every pre-feature cookie decodes
  to `null` once and is re-stamped fresh on the next write.
- Within the current major, a **newer minor** decodes as-is (forward
  compatible, unknown fields dropped by `normalizeUiState`); an **older
  minor** runs the pure `MINOR_MIGRATIONS` chain first. v3.1 added
  `monthZoom`, v3.2 added `dualSplit` (retired in v3.7 with the Month & Agenda
  view), v3.3 added `gridWeekZoom`, and v3.4 split that into the independent
  `gridWeekColZoom`/`gridWeekRowZoom` — those steps are pass-throughs (an
  older cookie simply lacks the key and the consumer falls back to its default
  (fit zoom); the dropped `gridWeekZoom` and the retired `dualSplit` are
  ignored). **v3.5 is the first real migration**: the Week
  (Grid) column default moved from fit (`1`) to 2× fit (`2`,
  `GRID_WEEK_COL_ZOOM_DEFAULT` in slotZoom.ts), and the persist effect writes
  the current level on every mount, so v3.4 devices sitting at exactly `1`
  carry the auto-persisted old default (a deliberate 100% is
  indistinguishable) — the migration drops that key so the new default
  re-seeds, and keeps any explicitly remembered non-default level. v3.6 added
  the Week (D) `weekMatrixZoom` — another pass-through (missing key = the fit
  default), and v3.7 dropped `dualSplit` — also a pass-through
  (`normalizeUiState` discards the key). v3.8 added `pageZoom` — again a
   pass-through (a missing key means 100%). It is the only key the **pre-paint**
   scripts read (the root layout's inline script plus the launch and offline
   documents), which is why it is clamped to the ladder on the way in
   (`clampPageZoom`): a corrupt value must degrade to a rung of the ladder, never
   to an arbitrary `initial-scale`.
- The cookie is tiny (scalars + short id lists nowhere near the ~4 KiB browser
  cap), so the old overflow-trimming machinery is gone.

## 1.6 Server read: per-key fallback

Contract: **URL param wins; else the remembered value, re-validated; else the
default.**

- **Dashboard** (`buildDashboardData`, `src/lib/dashboard/data.ts`): `date` — URL
  wins; a remembered cookie
  `date` anchors the **day views only** (`view !== "month"`); in Month view the
  remembered `month` (else current) drives the read. `zoom` (Day/Week (H)),
  `gridWeekColZoom`/`gridWeekRowZoom` (Week (Grid)), `weekMatrixZoom` (Week (D)),
  `monthZoom` (Month grid) are read from the raw
  cookie and snapped via `clampGridWeekColZoom`/`clampZoom`/`clampMonthZoom`
  before first paint (no width jump on relaunch).
  The **active tab is not cookie state** — it resolves from `?view=` else the
  first tab (§1.3).
- **`?event=` / `?edit=` deep links** (Google "Edit:" notes, Pinned Events,
  event search) land on the user's active tab + its filters (search carries
  `?view=`); the link's `date` pins the fetched period and `_eventCal` lets the
  server resolve the target event separately (only its calendar, no type/user
  filters), so it opens even when the tab's filters exclude it.
- **Protected layout** (`(protected)/layout.tsx`) reads `sidebarCollapsed`
  from the cookie before first paint and passes it to the shell as initial
  state (no client restore, no flash); the shell persists every toggle back.

## 1.7 Client writers

| Writer | Where | What it persists |
| ------ | ----- | ---------------- |
| `useRememberedPage(pathname)` | `AppShellShell` — every authenticated page | `{ lastPage: pathname }` (incl. `/settings` sub-tabs) |
| sidebar toggle effect | `AppShellShell` | `{ sidebarCollapsed }` on mount + every toggle |
| `usePersistDashboardNav({ date?, month, zoom, gridWeekColZoom, gridWeekRowZoom, weekMatrixZoom, monthZoom })` | `DashboardView` | the dashboard    section; `date` is stored only when the URL pins one (day views), `month`/`zoom`/`gridWeekColZoom`/`gridWeekRowZoom`/`weekMatrixZoom`/`monthZoom` always |
| `setPageZoom(level)` (`src/lib/ui/pageZoomClient.ts`) | profile menu's **Page zoom** row | `{ pageZoom }`, plus the live viewport-meta rewrite and a `cloudy2:page-zoom-changed` event |

Server-side writes happen through server actions (the client never writes
Postgres directly): tab CRUD + per-tab filters via `src/lib/dashboardViews`,
`saveParadeFilters` via `src/lib/userPrefs`. The last-active dashboard tab is
**not** persisted — a tab tap only updates `?view=`, and a bare load always
lands on the first tab.

## 1.8 Parade filters

Parade State resolves its Calendars/Users filters from
`user_preferences.parade_cal` / `parade_users` (empty = all). The **day is
deliberately not remembered**: a bare `/parade-state` always opens on today;
only an explicit `?date=` wins. Applying/clearing is a server action
(`saveParadeFilters`) followed by a re-render, mirroring the dashboard.

## 1.9 Sign-out

`clearUiState()` expires the cookie; the **Log out** item in `UserMenu` calls
it right before NextAuth's `signOut` so the next account on the device starts
from pure defaults. The in-memory event-history cache
(`src/lib/events/historyCache.ts`) is cleared alongside it
(`clearEventHistoryCache()`) so the next account never paints the previous
user's history. (Server-side prefs are per-account and follow the user, so
they are not cleared on sign-out.) `pageZoom` goes with the rest of the cookie —
deliberate, and consistent with `sidebarCollapsed`: this is *device* state, and
the next person on the device starts at their own 100%.

## 1.10 Pure helpers & testing

| Helper | Behavior |
| ------ | -------- |
| `src/lib/dashboardViews/views.ts` | kind vocabulary/labels, name sanitization, filter-override normalization, `resolveActiveTab` (URL id → kind string → fallback → first) — unit-tested |
| `src/lib/ui/uiState.ts` | cookie codec (`encodeUiState`/`decodeUiState`), `normalizeUiState`, `mergeUiState`, `resolveLaunchTarget` + route whitelists — unit-tested |
| `src/lib/ui/slotZoom.ts` | `clampZoom`/`clampGridWeekColZoom` snapping (imported by the cookie normalizer; the latter also floors the Week (D) `weekMatrixZoom`) |
| `src/lib/ui/monthZoom.ts` | `clampMonthZoom` snapping (imported by the cookie normalizer) |
| `src/lib/ui/pageZoom.ts` | the page-zoom ladder, `clampPageZoom`/`stepPageZoom` (imported by the cookie normalizer) and `viewportMetaContent` — unit-tested, and re-checked against the pre-paint script by `pageZoomHead.test.ts` |

I/O-bound (not unit-tested): the `db` calls in `src/lib/userPrefs` /
`src/lib/dashboardViews` (incl. the transactional seed), the `cookies()` reads
in the pages/layout, and the writer hooks.

## 1.11 File index & related docs

| File | Role |
| ---- | ---- |
| `src/lib/dashboardViews/views.ts` | Kind vocabulary, tab DTO, `resolveActiveTab`, filter normalizers (pure) |
| `src/lib/dashboardViews/queries.ts` | `getDashboardViews` (+ mutex-guarded default seed) |
| `src/lib/dashboardViews/actions.ts` | Tab CRUD + per-tab filter saves |
| `src/lib/userPrefs/queries.ts` | `getUserPreferences` (cached ensure + read) |
| `src/lib/userPrefs/actions.ts` | `saveParadeFilters`, `getWeekStart`/`setWeekStart` |
| `src/components/PreferencesModal.tsx` | Profile-menu Preferences dialog (week start) |
| `src/lib/events/searchHistoryActions.ts` | `getSearchHistory` / `recordSearchHistory` / `removeSearchHistory` (search-history prefs) |
| `src/db/schema.ts` | `user_dashboard_views`, `user_preferences` |
| `src/lib/dashboard/data.ts` | Active-tab resolution + per-tab filter validation + date/month fallback (via `buildDashboardData`) |
| `src/app/(protected)/parade-state/page.tsx` | Parade filters from `user_preferences` |
| `src/app/(protected)/layout.tsx` | `sidebarCollapsed` read before first paint |
| `src/components/AppShellShell.tsx` | `useRememberedPage`, sidebar toggle persist |
| `src/components/UserMenu.tsx` | Sign-out → `clearUiState` |
| `src/lib/ui/uiState.ts` / `uiStateClient.ts` | Cookie model/codec + client writers |
| `src/lib/ui/pageZoom.ts` / `pageZoomScript.ts` / `pageZoomClient.ts` | Page-zoom ladder (pure), the pre-paint `<head>` copy, and the client hook/writer |
| `src/app/(protected)/dashboard/DashboardView.tsx` | View chrome (strip + Add-view button + view-list popover), `usePersistDashboardNav`, `switchTab` |

Related docs:

- [`dashboard-views.md`](dashboard-views.md) — the tabs themselves: kinds,
  management UI, per-tab filter semantics, period-preservation rules.
- [`loading-transitions.md`](loading-transitions.md) — plain-box route/cold-start
  loading and the in-page skeletons.
- [`accessibility.md`](accessibility.md#182-the-apps-own-page-zoom) — why
  `pageZoom` is a viewport-meta rewrite and what the profile menu does with it.
- [`developer-guide.md`](developer-guide.md#112-related-docs) — documentation index.
- `progress-archive.md` — phase write-ups: 1.69 (remembered UI state), 1.71 (user filter
  row narrowing), 1.72 (pinned tabs — replaced by on-demand views), 1.81 (collapsible
  sidebar rail).
