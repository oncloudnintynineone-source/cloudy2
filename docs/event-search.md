# 1. Event search

A **fuzzy** free-text search over every department calendar, launched from the
shell header's "Search events" button (every route at `lg`+) or the
calendar-page bottom control pill's search circle (below `lg`).
It reads the **layered events cache** for the months the date window touches,
trims the result to the exact window, and Fuse.js-ranks title/location/type/
calendar matches — a query that appears **verbatim** in a field leads, the
typo-tolerant matches follow (§1.8.1) — so a small typo still finds the event.
Results render as a tier-then-relevance-ranked list in **two labelled sections** —
events that literally contain the text, then the approximate (typo-tolerant)
matches (§1.8.1); tapping one shows a
**spinner on that row** while it navigates to the dashboard, which opens the
**shared** full event detail modal (with in-place Duplicate/Edit/Delete).

## Table of contents

- [1.1 Problem](#11-problem)
- [1.2 Goals & non-goals](#12-goals--non-goals)
- [1.3 Architecture overview](#13-architecture-overview)
- [1.4 The read path](#14-the-read-path)
- [1.5 The server action](#15-the-server-action)
- [1.6 Search scope & security](#16-search-scope--security)
- [1.7 Date range & defaults](#17-date-range--defaults)
- [1.8 Searchable surface & fuzzy matching](#18-searchable-surface--fuzzy-matching)
  - [1.8.1 Result tiers](#181-result-tiers)
- [1.9 The search modal (lazy-loaded)](#19-the-search-modal-lazy-loaded)
- [1.10 Search history](#110-search-history)
- [1.11 Pure helpers & testing](#111-pure-helpers--testing)
- [1.12 File index & related docs](#112-file-index--related-docs)

## 1.1 Problem

The dashboard answers "what is happening this month in these departments", but
it has no way to answer "where and when did we mention _X_" — the three views
(five calendar views + filters) only show the currently fetched month range,
and the event cache only holds months that have already been viewed. Finding an
event means knowing roughly _when_ it happened and paging to it. Search closes
that gap: enter a term (typos welcome), choose a (defaulted) date window, and
get every matching event across every department, best matches first.

## 1.2 Goals & non-goals

**Goals**

- Fuzzy free-text lookup across **all** department calendars (any signed-in user).
- Typo tolerance and relevance ranking (a near-miss still surfaces, best first).
- A user-chosen window of **whole months** with sensible defaults (the month
  before today through three months ahead) — the same month vocabulary the cache
  and the app's other range controls use (§1.7).
- Reuse the warm month cache so repeated searches and the dashboard share work.
- A zero-cost entry point: the modal and its imports stay out of the shell's
  initial bundle until the user opens search.

**Non-goals**

- Not a structured query: the term matches a fixed set of event fields (title,
  location, event type, calendar name) — no people/date-range beyond the window.
- No separate search index: results are derived from the cache-backed month read
  and recomputed on every search. (The _query history_ is a small per-account
  preference — see §1.10 — not a results cache.)
- No Google-side search: the app no longer calls `events.list` with `q` for this
  feature (see §1.4); a cold month is filled by the normal month fetch.
- No edit-in-place from search: tapping a result deep-links to the dashboard,
  which owns the event detail (Duplicate/Edit/Delete) and all mutation wiring.
  The search results are a lookup, not an editor.

## 1.3 Architecture overview

```mermaid
flowchart LR
 subgraph SHELL["AppShellShell (client)"]
 B["header 'Search events' button (lg+)<br/>+ pill search circle (below lg)"]
  M["EventSearchModal chrome<br/>(static Modal + zoom transition)<br/>+ lazy EventSearchBody"]
 SPIN["row spinner<br/>(useTransition isPending)"]
 end
 subgraph ACTION["Server action (search.ts)"]
 R["requireSession()"]
 C["listCalendars()"]
 RC["readCalendarRange(months, allCalendars)"]
 PJ["projectRangeEvents()"]
 FF["filterRangeForSearch()<br/>window trim + Fuse rank + tiers"]
 end
 subgraph CACHE["Layered month cache"]
 MC["getCachedMonthEventsForCalendarsMulti<br/>(Google fill on miss)"]
 end
 B -->|open| M
 M -->|"searchEvents(q, fromMonth, toMonth)"| R --> C --> RC --> MC
 RC --> PJ --> FF --> M
 M -->|result click| SPIN
 SPIN -->|"/dashboard?date=..&event=.."| DEEP["dashboard EventDetail<br/>(Duplicate / Edit / Delete)"]
```

Search reads through `readCalendarRange` (`queries.ts`) — the same cache-through
path the dashboard uses — so a range the dashboard already loaded is served from
cache, while a cold month is filled from Google in one batched read.

## 1.4 The read path

The action expands the picked month window to whole days (§1.7), walks it as
`YYYY-MM` months (`monthsInRange`), reads the
months for every registry calendar via `readCalendarRange` (which calls
`getCachedMonthEventsForCalendarsMulti`; a cache miss fills that month from
Google and warms adjacent months after the response), then projects them with
`projectRangeEvents(data, { typeFilter: [], userFilter: [] })` — the shared
mapper/deduper, so one logical event appears once regardless of how many
department calendars it lives in.

`GoogleIntegration.searchEvents` (Google `events.list` with `q`) still exists on
the interface and is implemented in `src/lib/google/real.ts`, but the app's
event search no longer calls it. Structured Google-side matching may return for
an indexed feature, but it is not this one.

## 1.5 The server action

`searchEvents(q, fromMonth, toMonth)` (`src/lib/events/search.ts`, `"use server"`),
where both range arguments are `YYYY-MM` **month keys**:

1. `requireSession()`.
2. Trims and enforces `SEARCH_MIN_QUERY_LENGTH` (2) characters.
3. Coerces the month window and expands it to whole days — the first of
   `fromMonth` through the last day of `toMonth` (§1.7).
4. `listCalendars()` → `readCalendarRange({ months, calendarIds })` (§1.4).
5. `projectRangeEvents` → the deduped, start-sorted `CalendarEvent[]`.
6. `filterRangeForSearch(events, from, to, q)` — trims whole months down to the
   exact window (`eventWithinRange`) and, for a query, fuzzy-ranks by
   title/location/type/calendar (relevance first; chronological on ties / blank).
7. Returns `{ ok: true, events, exactCount, myEventIds }` — `exactCount` is how
   many **leading** results contain the query verbatim (`countSubstringMatches`),
   i.e. the split index between the two sections the modal renders (§1.8.1);
   `myEventIds` are the current user's own (tagged-attendee, or a tagged
   department they belong to) events among the results, so the modal can apply
   the amber "mine" row highlight.

Failure surfaces as `{ ok: false, error }` (the client shows it inline); there
is no throw. The result events are `CalendarEvent[]`, the same shape the
dashboard consumes.

## 1.6 Search scope & security

Search runs over **every** registry calendar (`listCalendars()`), for **every
authenticated user** — no admin/own-department narrowing. This mirrors "any
user can invite anyone / tag any department" policy: calendar _visibility_ is
department scoped via Google ACLs, but the app does not hide other departments'
events from signed-in users. Editing an event from a result is still gated by
`modifyGuard` in the detail modal it deep-links to. Stub (unconfigured Google)
returns empty months, so search degrades to "0 matches" rather than erroring.

Note: because reads go through the service account (owner of every calendar), a
search result set is the union of every department calendar — it is not
per-user ACL-filtered. That matches the existing dashboard read path (which the
service account also serves un-scoped).

## 1.7 Date range & defaults

The window is an inclusive **month** window — a `YYYY-MM` key pair the user
picks — because that is the unit the cache stores and the unit every other range
control in the app speaks (`src/lib/dateRange/monthRange.ts`). The default is the
month before today through three months ahead. At the edge of the read the window
becomes days again: `monthStart(from)` … `monthEnd(to)`, so "Nov 2026 – Feb 2027"
means 1 Nov through 28 Feb inclusive. The pure helpers live in
`src/lib/events/searchRange.ts`:

- `MONTH_KEY_PATTERN` — `YYYY-MM` shape check; a malformed key on the server
  falls back to the default window.
- `defaultSearchMonths(today)` — the `SEARCH_DEFAULT_MONTHS_BACK` (1) /
  `SEARCH_DEFAULT_MONTHS_AHEAD` (3) pair, year wrap included.
- `coerceSearchMonths(from, to)` — swaps a reversed pair and clamps the inclusive
  span to `SEARCH_MAX_RANGE_MONTHS` (24), keeping `from`. The pickers bound each
  other so neither case is reachable through the UI; this is the server-side
  guarantee, and it is what bounds how many months one search can read.
- `monthStart` / `monthEnd` — the day window a month window expands to
  (`monthEnd` reuses `lastDayOfMonth`, so Feb 29 lands on leap years).
- `monthLabel` / `monthRangeLabel` — `Nov 2026` and `Nov 2026 – Feb 2027` (one
  label when the window is a single month): the results caption names the scope
  with the same words the pickers show.
- `searchRangeBoundaries` — `from` → `timeMin = UTC-midnight`, `to` →
  `timeMax = UTC-midnight of addOneDay(to)` (Google's exclusive all-day-end
  convention), so an event on the `to` date is still included.
- `eventWithinRange` — overlaps the event's absolute span (all-day exclusive-end
  via `exclusiveAbsEventRange`) with the window; the cache read returns whole
  months, so this trims the extra days at the edges.
- `filterRangeForSearch` — the window trim above plus the Fuse relevance rank.

The day-level clamp this feature used to carry (`coerceSearchRange` /
`SEARCH_MAX_RANGE_DAYS`) is gone: with month-granular pickers, one clamp at month
granularity is the whole contract, and a 730-day cap would silently shave the
last day off a full 24-month window.

## 1.8 Searchable surface & fuzzy matching

Matching runs client-and-server-safe through the shared
`src/lib/search/fuzzy.ts` (Fuse.js). The event keys are **title**, **location**,
**event type**, and **calendar name** — the rendered title template's output
(by default just `{description}`, i.e. the raw remarks) plus first-class fields.
People/departments encoded in the notes block are still not directly matchable.

Defaults (see `fuzzy.ts`): `threshold: 0.22`, `ignoreLocation: true`, field-length
norm left on. This tolerates a one-edit typo (`"alise"` → `"Alice"`,
`"sembawng"` → `"Sembawang"`) while rejecting short-word false positives
(`"ling"` does not drag in `"Ming"`). Multi-word queries are matched as one
fuzzy pattern, so distant words fail. `shouldSort` is off for order-preserving
callers and on for event search (relevance ranking).

Numeric identifiers are matched **exactly** (case-insensitive substring), never
fuzzily — see the `{ value, fuzzy: false }` field in §1.11.

### 1.8.1 Result tiers

Fuse's raw score alone can put a one-edit typo ahead of a verbatim hit buried in
a long field (the field-length norm penalises long text), so
`filterRangeForSearch` re-buckets the ranked matches into two tiers before
returning them:

1. **`substring`** — the query occurs verbatim (case-insensitive) in any of the
   four fields (`eventSubstringMatch` / `searchMatchTier`,
   `src/lib/events/searchRange.ts`).
2. **`fuzzy`** — everything else Fuse accepted, i.e. typo-tolerant hits
   (`"brieffng"` → "Safety briefing").

The buckets are concatenated in that order, and each keeps Fuse's relevance order
(the partition is a stable concatenation, and the chronological pre-sort still
resolves score ties). `fuzzySearchRanked` (`src/lib/search/fuzzy.ts`) returns
`{ item, score }` so the tiering needs no second Fuse pass; `fuzzySearch` is now a
thin wrapper over it.

The two tiers are **visible sections**, not just an ordering: because the returned
array is contiguous, the action's `exactCount` is the split index, and the modal
renders `Contains “<query>” · N` above the literal hits and `Approximate matches ·
M` above the typo-tolerant ones (a section and its header appear only when it has
rows, so a pure-typo search shows just the second). Paging stays one flat cursor
— `RESULT_PAGE_SIZE` slices the array first, then the slice is split at
`min(exactCount, slice.length)`, so "Show more" extends the literal section before
the approximate one — and each header carries its section's **total**, not its
visible count.

## 1.9 The search modal (lazy-loaded)

`EventSearchModal` (`src/components/EventSearchModal.tsx`):

- Split chrome/body so the open animation never races the chunk download. The
  chrome — the `Modal` itself, its responsive size and the zoom-from-trigger
  `transitionProps` — is **static and always mounted** (Mantine core is already
  in the shell bundle), exactly like `PinnedEventsPanel`: `opened` is passed
  straight through, so the zoom-out plays on _every_ open, including a click
  that beats the chunk. Only the body (`EventSearchBody.tsx` — the toolbar,
  `EventSearchRangeFields`, recents and results) is lazy:
  `dynamic(() => import("./EventSearchBody"), { ssr: false, loading: () =>
<EventSearchBodySkeleton /> })` renders a dependency-free skeleton _inside_
  the already-animating dialog, and the real content swaps in place when the
  chunk lands — no placeholder modal, no second animation. The body chunk is
  **prefetched in the background only for accounts that use search**: once the
  recent-search list resolves non-empty, an idle `requestIdleCallback` warms it
  (capable devices only, `canPreloadTabs()`). With no history it stays cold until
  the header trigger's near signals (hover/focus/pointer-down/touch-start)
  call the exported `preloadEventSearchBody()` or the modal opens.
  The Modal unmounts its children on close (Mantine's default `keepMounted:
false`), so the search state resets for free on every reopen; the chrome
  stays mounted and keeps the history list (§1.10).
- Owned by `AppShellShell`: at `lg`+ the shell header's "Search events" button
  opens it on **every route** (1.456 moved it back out of the sidebar, which no
  longer carries a search row); below `lg` the floating control pill's own
  search circle (left of the filter button) does. The desktop trigger is a
  `brand-8` pill **34px** tall — one step taller than the 30px pinned-events pill,
  so it lines up with the refresh/profile icons (`size="compact-md"`, `radius="xl"`,
  `--button-bg`/`--button-hover` set through Mantine's button vars, height from
  `.c2-header-search` → `--c2-search-button-height`). Its magnifier sits in a
  `brand-7` (header-blue) **29px disc** concentric with the pill's left cap:
  `radius="xl"` (32px) clamps to half the height, so the end is a 17px-radius arc
  centred at (17,17), and the disc — absolutely positioned 2.5px in from the button
  root's left edge (Mantine's root is already `position: relative`), not a
  `leftSection`, whose padding would offset it — shares that centre, leaving a
  uniform thin `brand-8` ring instead of a circle cutting across the cap; the label
  text is offset by `--c2-search-disc-inset + --c2-search-disc-size + 8px`.
  `.c2-header-search-icon` in
  `globals.css`; the disc steps to `brand-8` on hover so it stays lighter than the
  darkened pill. Both are triggers into the
  shell-owned modal through `SearchPanelContext` (`src/lib/ui/searchPanel.ts`,
  the same channel pattern as `PinnedPanelContext`); the tapped trigger's rect
  rides along as `originRect`, so the modal zooms out of / shrinks back into it
  via the app's standard `motion/origin` transition (mirroring
  `PinnedEventsPanel`). The mobile header bar carries no search control.
- Contents: a single toolbar row — the query `TextInput` (no autofocus;
  in-field clear) plus a Search submit (`Button` at `lg`, an icon-only button
  below it) and a date-filter `ActionIcon` that opens a popover with the From/To
  `MonthPickerInput`s and a Reset (`src/components/EventSearchRangeFields.tsx`,
  §1.7). All three controls share `TOOLBAR_CONTROL_SIZE` (43px ≈
  the theme's `--input-height-sm`, which every `Input` field already renders at):
  the `Button` overrides Mantine's 36px `sm` height through
  `__vars={{ "--button-height" }}`, because a 36px submit between two 43px
  neighbours read as visibly short (the shared `.c2-button-label` nudge in
  `globals.css` was measured at 43px, so its label stays optically centred).
  The date popover puts the two month fields **side by side**, and neither is
  clearable: a month value is eight characters (`Nov 2026`) and the window always
  has exactly two ends, so there is no empty state to return to — the day pickers
  this replaced needed the full width for `2026-11-21` plus the clear ✕'s reserved
  50px. Each picker's `minDate`/`maxDate` are the other's month and
  `SEARCH_MAX_RANGE_MONTHS` away from it, so an impossible window cannot be
  picked (the server re-checks it regardless). Both pass
  `popoverProps={{ returnFocus: true }}` — the dropdown's own Popover defaults to
  `false`, which drops focus on `<body>` after every pick. The trigger is
  icon-only, so its `aria-label` names the window it opens (`Search date range:
  Nov 2026 – Feb 2027`), and while the window is away from its default a brand
  dot (`.c2-range-dirty-dot`) marks it — a dot, not the old per-field count badge,
  because the window is one value. Below it the recent-search badges scroll as one
  horizontal chip row and are **hidden once results exist** — while the history
  is still loading the row shows the label plus a few skeleton pills (sized to
  the chip's 36px `--c2-chip-height`, with a `LoadingStatus`), so the badges never
  pop in out of nowhere; an empty history collapses the section. A result-count +
  active-range caption (the month window the search actually ran with, not the
  result extremes — `monthRangeLabel`, §1.7) with
  a Clear action heads the list. Results render as a **tier-then-relevance list in
  two labelled sections** (§1.8.1) — each row a colored stripe + title + a date/time/all-day line, plus
  location and calendar — reusing the dashboard's amber `c2-my-agenda-event` /
  purple `c2-ext-agenda-event` highlight (the action returns `myEventIds`).
  The row markup exists once in a module-level `ResultRow`; the header row is
  `SectionHeader` (dimmed label + section total, on the scheme-aware
  `--mantine-color-default-hover` fill, carrying the section's top border so the
  tiers never double up on a rule).
  Rows are paged (`RESULT_PAGE_SIZE` = 150) with a single "Show more" button under
  both sections to keep the DOM bounded. The column is capped at `min(72dvh, 680px)` with the result list
  as the only scroll region, so the Modal body never scrolls and the mobile
  keyboard (`dvh`) shrinks it cleanly. While searching it shows a skeleton (with
  a `LoadingStatus`), and no matches render the shared `EmptyState`.
- A result click shows a **spinner on that row** — an overlay sized to the
  clicked row's box (positional, so nothing shifts) — and navigates
  `/dashboard?date=<start day>&event=<group id>&_eventCal=<calendar id>`
  (built by the pure `buildEventDeepLink`, `src/lib/events/deepLink.ts`) inside a
  `useTransition`. The link **preserves the active dashboard tab** (`?view=` is
  carried over when the search was opened from `/dashboard`), so opening a
  result can never fall back to the remembered tab and switch views. It never
  writes the tab's stored filters: the search covers every calendar and the
  active filters may exclude the event, so `_eventCal` names the tapped copy's
  calendar and a **lean server action** (`resolveDeepLinkTargetAction`) resolves
  **that one event separately** — only its calendar, no type/user filters, and
  over the target's **own** months (`deepLinkMonths(date)`, never the active
  tab's required months). It returns the event to `DashboardScreen` as
  `deepLinkEvent`; the snapshot/record no longer carries it, so it is never
  cached and the grid's `events` stay the filtered set (the result does **not**
  leak a chip the filters hide). The dashboard's own full `EventDetail`
  (Duplicate/Edit/Delete) opens from the resolved event. The action runs in
  parallel with the grid read — `_eventCal`/`event` are absent from
  `dashboardRequestKey`, so a warm grid can paint without a round-trip. The
  details modal opens **immediately as a skeleton** and the target resolves
  underneath (the Double Booking detail's pattern); the "not in your current
  view" advisory appears only once that resolution has settled without a match.
  The one-shot `event`/`_eventCal` params are stripped only **after** the link
  settles (an early strip used to close the pending skeleton first), and
  `DashboardView` re-arms its same-id guard when they clear. Rows stay clickable
  throughout, so a re-click re-triggers navigation. There is no read-only detail
  step.

The Google Calendar notes' `Edit:` link is another producer of the same
`?event=` deep link (it carries `?date=` plus `_eventCal` naming the tapped
copy's calendar, exactly like this search link), and Pinned Events'
tap-to-open a third. See
[`event-lifecycle.md` §1.4.2](event-lifecycle.md#142-deep-links-back-to-the-event).

## 1.10 Search history

The modal shows the user's recent queries as tappable **"Recent searches"
badges** above the form (only when non-empty). History is **per-account** — it
lives in `user_preferences.search_history` (see
[`ui-state.md`](ui-state.md)), a most-recent-first string list that is
case-insensitively deduped and capped at `SEARCH_HISTORY_MAX` (8). Tapping a
badge fills the query and runs the search immediately; the ✕ **inside** the badge
removes it; both are the shared removable chip (`PickerChip`, [`user-picker.md`](user-picker.md) §1.6) — label button, ✕ sibling, 36px chip height.

- **Pure helpers** (`src/lib/events/searchHistory.ts`): `addSearchHistoryEntry`
  / `removeSearchHistoryEntry` / `cleanSearchHistoryList` — trim, dedupe, cap.
- **Server actions** (`src/lib/events/searchHistoryActions.ts`, `"use server"`):
  `getSearchHistory`, `recordSearchHistory` (fire-and-forget after a successful
  search), `removeSearchHistory`. The virtual break-glass admin (`id ===
"admin"`, no `users` row) returns an empty history and no-op writes.
- **Modal wiring**: the history lives in the chrome (`EventSearchModal.tsx`),
  prefetched once when the chrome mounts (long before the first open, so the
  pills are usually warm) and refreshed on every open (so queries run on other
  devices surface here); the body only renders pills from the `history` prop.
  The body records a query + updates the badge list optimistically after a
  successful search via `onRecordSearch`/`onRemoveSearch`, which also write
  server-side. History is _not_ cleared by the close/reset path (which only
  resets the query/results).

This history is a convenience shortcut, not a results cache — a badge re-runs
the cache-backed search with the current (defaulted) date window.

## 1.11 Pure helpers & testing

The decision-making parts are pure and unit-tested. `searchRange.test.ts` covers
the month-window helpers (defaults, year wrap, the 24-month clamp, leap-year
`monthEnd`, labels) plus `eventWithinRange` / `filterRangeForSearch` /
`countSubstringMatches` (including the contiguity invariant the two UI sections
rely on);
`searchHistory.test.ts` covers the history list; `fuzzy.test.ts` covers
`fuzzyFilter` / `fuzzySearch` / `fuzzySearchRanked` / `fuzzyMatches`. Everything that touches Google,
Postgres, or the Next runtime (the `searchEvents` action, `readCalendarRange`
wiring, the `searchHistoryActions` actions) follows the repo convention of being
I/O-bound and untested.

The shared `src/lib/search/fuzzy.ts` wraps Fuse.js once for the whole app
(pickers, Contacts, Users, events):

- `fuzzyFilter(items, query, getFields)` — filter a list by text fields, order
  preserved. `getFields` may return `{ value, fuzzy: false }` for identifiers
  (e.g. phone) matched by case-insensitive substring instead of fuzzily.
- `fuzzySearch(items, query, keys)` — relevance-ranked match by object keys.
- `fuzzySearchRanked(items, query, keys)` — the same, but returning
  `{ item, score }` so a caller can re-tier the ranking (event search).
- `fuzzyMatches(fields, query)` — one-off boolean test.

| Helper                                                                          | Module                    | Tests                   |
| ------------------------------------------------------------------------------- | ------------------------- | ----------------------- |
| `defaultSearchMonths` / `coerceSearchMonths` / `monthStart` / `monthEnd`         | `events/searchRange.ts`   | `searchRange.test.ts`   |
| `monthLabel` / `monthRangeLabel`                                                 | `events/searchRange.ts`   | `searchRange.test.ts`   |
| `searchRangeBoundaries`                                                          | `events/searchRange.ts`   | `searchRange.test.ts`   |
| `eventWithinRange` / `filterRangeForSearch`                                     | `events/searchRange.ts`   | `searchRange.test.ts`   |
| `eventSubstringMatch` / `searchMatchTier` / `countSubstringMatches`             | `events/searchRange.ts`   | `searchRange.test.ts`   |
| `fuzzyFilter` / `fuzzySearch` / `fuzzySearchRanked` / `fuzzyMatches`            | `search/fuzzy.ts`         | `fuzzy.test.ts`         |
| `addSearchHistoryEntry` / `removeSearchHistoryEntry` / `cleanSearchHistoryList` | `events/searchHistory.ts` | `searchHistory.test.ts` |

## 1.12 File index & related docs

| File                                            | Role                                                                                                                                              |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/search/fuzzy.ts`                       | Shared Fuse.js wrapper (fuzzy filter/search/matches)                                                                                              |
| `src/lib/events/search.ts`                      | `searchEvents` server action (cache read → project → fuzzy rank → tier split)                                                                     |
| `src/lib/events/searchRange.ts`                 | Pure month-window helpers + day trim + Fuse rank + tier split (tested)                                                                            |
| `src/lib/events/searchHistory.ts`               | Pure history-list helpers (tested)                                                                                                                |
| `src/lib/events/searchHistoryActions.ts`        | `getSearchHistory` / `recordSearchHistory` / `removeSearchHistory` actions                                                                        |
| `src/lib/userPrefs/queries.ts`                  | `getUserPreferences` (now exposes `searchHistory`)                                                                                                |
| `src/lib/events/queries.ts`                     | `readCalendarRange` / `projectRangeEvents` (the cache-backed read)                                                                                |
| `src/lib/google/types.ts`                       | `searchEvents` contract (retained; not called by search)                                                                                          |
| `src/lib/google/real.ts`                        | `events.list({ ..., q })` implementation (retained)                                                                                               |
| `src/lib/google/stub.ts`                        | `searchEvents` → `[]`                                                                                                                             |
| `src/app/(protected)/dashboard/EventDetail.tsx` | The shared detail modal the deep link lands on (unchanged)                                                                                        |
| `src/components/EventSearchModal.tsx`           | Search modal chrome: always-mounted `Modal` + zoom transition + history state + body chunk preload                                                |
| `src/components/EventSearchBody.tsx`            | Lazy body: toolbar + two tier sections (contains-text / approximate) + history badges + row-spinner deep link                                       |
| `src/components/EventSearchRangeFields.tsx`     | The range popover's From/To `MonthPickerInput`s + Reset (month keys in, month keys out)                                                           |
| `src/components/EventSearchBodySkeleton.tsx`    | Dependency-free body loading fallback painted inside the open chrome                                                                              |
| `src/components/AppShellShell.tsx`              | Desktop header "Search events" trigger + ⌘/Ctrl-K + always-mounted modal + origin rect + near-signal body preload + `SearchPanelContext` provider |
| `src/lib/ui/searchPanel.ts`                     | `SearchPanelContext` — the calendar's search triggers (desktop header + mobile pill) → shell-owned modal                                          |

Related docs:

- [`events-cache.md`](events-cache.md) — the month cache the search now reads
  through.
- [`event-lifecycle.md`](event-lifecycle.md) — the notes codec (§1.7) and title
  template (§1.8), which determine the rendered title.
- [`developer-guide.md`](developer-guide.md#112-related-docs) — documentation index.
