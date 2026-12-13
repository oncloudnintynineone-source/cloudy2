# 1. Loading & transitions

The app renders data-heavy pages (a month of Google Calendar events behind a
server cache) on small mobile screens, where a flash-of-skeleton or a content
hard-cut reads as jank. This document describes the standard **loading
appearance** — skeleton only, minimum hold, fade-in on reveal — the
**optimistic navigation chrome** that keeps controls answering instantly while
data loads (§1.9), the **preview-first paint + intent prefetch** pattern that
skips visible loads entirely (§1.18), and the **one-shot URL param** pattern
(`?event=` / `?edit=` / `?refresh=`) that drives forced renders without
polluting history. The rules here are canonical for the repo (see also the checklist
bullet in `AGENTS.md`); this is the reference for _why_ each piece exists and
where it is wired.

## Table of contents

- [1.1 Problem](#11-problem)
- [1.2 Goals & non-goals](#12-goals--non-goals)
- [1.3 The standard sequence](#13-the-standard-sequence)
- [1.4 Route-level loading](#14-route-level-loading)
  - [1.4.1 Wait overlay (shared recipe)](#141-wait-overlay-shared-recipe)
- [1.5 Minimum skeleton hold](#15-minimum-skeleton-hold)
- [1.6 Reveal & crossfade](#16-reveal--crossfade)
  - [1.6.1 `CrossfadeSwap` — the shared swap primitive](#161-crossfadeswap--the-shared-swap-primitive)
- [1.7 One-shot URL params](#17-one-shot-url-params)
- [1.8 No-op navigations & in-page exceptions](#18-no-op-navigations--in-page-exceptions)
- [1.9 Optimistic navigation chrome](#19-optimistic-navigation-chrome)
  - [1.9.1 Bottom nav & sidebar](#191-bottom-nav--sidebar-appshellshelltsx)
  - [1.9.2 Dashboard date-nav chrome](#192-dashboard-date-nav-chrome-dashboardviewtsx)
  - [1.9.3 A read that fails or lands late](#193-a-read-that-fails-or-lands-late)
- [1.10 Client-router reuse window](#110-client-router-reuse-window)
- [1.11 Mutations are out of scope](#111-mutations-are-out-of-scope)
- [1.12 Usage inventory](#112-usage-inventory)
- [1.13 Global activity bar](#113-global-activity-bar)
- [1.13.1 Cold-start readiness](#1131-cold-start-readiness)
- [1.13.2 Per-view tab load indicator](#1132-per-view-tab-load-indicator)
- [1.14 Route-change page transition](#114-route-change-page-transition)
  - [1.14.1 In-page period & day cross-slide](#1141-in-page-period--day-cross-slide)
- [1.15 Code-splitting & low-end device tier](#115-code-splitting--low-end-device-tier)
  - [1.15.1 Chunk reveals crossfade too](#1151-chunk-reveals-crossfade-too)
- [1.16 File index & related docs](#116-file-index--related-docs)
- [1.17 Micro-motion polish](#117-micro-motion-polish)
- [1.18 Preview-first paint & intent prefetch](#118-preview-first-paint--intent-prefetch)

## 1.1 Problem

Three failure modes, all observed before this system existed:

- **Skeleton flash**: with warm data (L1 cache hit, or the no-op Google stub in
  dev) an RSC round-trip can land in well under 100 ms. Showing a skeleton for
  that long flashes and makes the content swap read as a hard cut, not a
  load.
- **Scroll position loss**: the dashboard's week/schedule `ScrollArea` is
  horizontally scrollable; remounting the container to reveal content (the
  naive `loading ? <Skeleton/> : <Content/>` with remounting children) drops
  the user's scroll position on every navigation.
- **Stale one-shot params**: `?edit=`/`?refresh=`-style params that force a
  special render must not survive into back/forward history — otherwise a
  back navigation re-triggers the forced behavior.

## 1.2 Goals & non-goals

**Goals**

- **The skeleton is the only loading indicator** — content is never dimmed or
  darkened while loading (the `opacity: isPending ? 0.6 : 1` pattern is banned).
- Every skeleton→content reveal reads as a deliberate, perceptible sequence,
  even for sub-100 ms loads (minimum hold, §1.5).
- Content fades in on cold first paint — the class ships in the SSR HTML, so
  no JS is needed for the first fade — and the dashboard's skeleton → content
  swap is a crossfade/dissolve on every load (§1.6).
- Containers that must not remount (scroll position) keep their identity; the
  animation is restarted on them, not the DOM (§1.6).
- One-shot params force exactly one render and strip themselves out of the
  URL, so history entries stay clean (§1.7).
- Reduced-motion users get the hard swap: all animation lives inside
  `@media (prefers-reduced-motion: no-preference)`.

**Non-goals**

- **No per-resource loading states** — no percentages, no bounded progress fills
  tied to a measure of completion. The one sanctioned exception is the shared
  **indeterminate activity bar** (§1.13): a single glanceable strip that says
  "something in the chrome is busy" without pretending to know how much is left.
- Mutations (server actions) do not use skeletons at all — the button's loader
  covers them (§1.9), and the `router.refresh()` that follows is now surfaced by
  the activity bar (§1.13).
- Not a data cache: freshness/invalidation is
  [`events-cache.md`](events-cache.md)'s job; this doc only describes the
  _appearance_ of a load.

## 1.3 The standard sequence

```mermaid
stateDiagram-v2
 [*] --> loading: navigation starts (startTransition)
 loading --> loading: pending stays true
 loading --> hold: pending false, but < 150ms since start
 hold --> revealed: hold expires
 loading --> revealed: pending false after >= 150ms
 revealed --> [*]: skeleton dissolves into content (crossfade)
 note right of hold
 holds never stack:
 a new pending supersedes
 an outstanding hold
 end note
```

1. A **data navigation** (view/tab/date/month/filter change that changes the
   server fetch) runs inside `startTransition`; the route's `loading.tsx`
   (or the in-page skeleton swap) shows while `isPending`.
2. `useMinSkeletonHold` extends the hold to a minimum of
   `MIN_SKELETON_HOLD_MS` (150 ms) from the load's start.
3. On reveal, the dashboard's `CrossfadeSwap` dissolves the outgoing skeleton
   while the content is already painted underneath; other pages play the
   `content-enter` fade (`useContentEnter` or the SSR-shipped class).
4. URL-only changes (one-shot param strips, in-month day sync) use **plain
   `router.push` outside `startTransition`** — no pending flag, no skeleton,
   no fade.

## 1.4 Route-level loading

Every route segment that awaits data has a `loading.tsx` (the automatic
Suspense fallback), shaped to match the real content:

| Segment                            | `loading.tsx`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `(protected)/dashboard`            | one plain full-page skeleton box with a decorative centered brand overlay (app icon breathing over "Waking from Deep Sleep…", `c2-boot-*` in `globals.css`) — **cold-launch only**: `loading.tsx` skips it for soft navigations (RSC requests carry the `rsc: 1` header, the same signal the SW uses in `swRules.ts`), and `ColdStartBrandOverlay` self-gates on the per-document flag in `src/lib/loading/coldLaunch.ts`, which the cold-start machine (`ColdStartReadyProvider`) clears once the landing content settles. Views are on-demand tabs whose renderer kind is only known after the server resolves the active tab (and loading files receive no URL props), so the route skeleton can no longer shape to a kind — the in-page transition skeletons inside `DashboardView` still do |
| `(protected)/parade-state`         | `PageHeader` mirror + day-controls row at `lg` + `paradeStateSkeleton.tsx` department cards in the shared `.card-grid`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `(protected)/contacts`             | `PageHeader` mirror + desktop-only search/sort/export bar + dense row skeletons in per-group cards on the `.c2-contact-rows` grid (C2)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `(protected)/my-events`             | `PageHeader` mirror + sticky Range-control mirror + the shared `MyEventsListSkeleton`, which carries the delayed **wait overlay** (§1.4.1)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `(protected)/settings/users`       | `SettingsListChromeSkeleton` (search + filter + Add) + user card skeletons in the shared `.card-grid`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `(protected)/settings/audit-log`   | search bar + 4 × `AuditLogRowSkeleton`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `(protected)/settings/templates`   | form skeleton                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `(protected)/settings/departments` | `SettingsListChromeSkeleton` (search + Add) + department card skeletons in the shared `.card-grid`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `(protected)/settings/event-types` | `SettingsListChromeSkeleton` (search + groups/add) + event-type card skeletons in the shared `.card-grid`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `(protected)/settings/general`     | form skeleton                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `(protected)/settings/security`    | form skeleton                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `(protected)/settings/webhooks`    | card list (mobile) + `SettingsTableSkeleton` (desktop)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `(protected)/settings/quick-links` | card list (mobile) + `SettingsTableSkeleton` (desktop)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `(protected)/settings/banner`      | form skeleton                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `(protected)/settings/kah-groups`  | card list (mobile) + `SettingsTableSkeleton` (desktop)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `(protected)/kah-status`           | `PageHeader` mirror + look-ahead select mirror + breach-card list (roster chips + event rows) carrying the **wait overlay** (§1.4.1)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `(protected)/double-booking`       | `PageHeader` mirror in the page's header gutter + scan-result card skeleton carrying the **wait overlay** (§1.4.1)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

The `(protected)` **layout awaits only the banner read (a cheap single-row
SELECT, in parallel with the JWT-only session) before rendering the AppShell** —
the announcement banner is passed to the shell as a resolved prop so the header
carries it from first paint — while the **KAH-status probe is streamed** inside a
`<Suspense>` slot. The shell chrome + the route skeleton above paint as soon as
the session resolves; a Neon scale-to-zero cold start never holds up the Android
PWA splash (the precached launch shell covers that wait — §1.5.1). See
[`announcement-banner.md`](announcement-banner.md) §1.1/§1.3.

The row/card skeletons are extracted into small **shared components** so the
route fallback and the in-page swap stay in sync: `PageHeaderSkeleton`
(exported beside `PageHeader`, so every page that opens with that orientation
block loads with the same two-line shape), `my-events/myEventsSkeleton.tsx` (the
bordered result list, shared by the route fallback and `MyEventsView`'s
`CrossfadeSwap`), `dashboard/calendarSkeleton.tsx`
(the view grids — `MonthGridSkeleton`, `WeekMatrixSkeleton` (Week (D)
matrix), `WeekGridSkeleton` (Week (H)), `AgendaListSkeleton`, `ScheduleGridSkeleton`;
used by the
dashboard's **in-page** kind-shaped transitions, not the plain-box
route fallback), `parade-state/paradeStateSkeleton.tsx`,
`settings/audit-log/AuditLogRowSkeleton.tsx`.

The in-page calendar-grid skeletons are **static** (`animate={false}`): a
Month placeholder renders ~100–170 blocks, and Mantine's pulse animates each
block on its own compositor layer. Under the frosted sticky chrome that forced
a full-width `backdrop-filter` recompute every frame and dropped frames on
mid-range devices. The single-block route/launch-shell skeleton keeps its
pulse; loading stays announced by `LoadingStatus` and the tab-strip spinner.

The PWA **launch shell** (`public/loading.html`, served unconditionally by the
service worker for the start URL) mirrors that plain-box route skeleton — one
neutral full-page loading block with Mantine's exact palette values and pulse,
the same centered brand overlay as the route skeleton (precached app icon
breathing over "Waking from Deep Sleep…"). Its chrome mirrors the current live
shell too: the brand-blue header renders the pinned-events pill skeleton at the
left with the refresh/profile placeholders at the right, and the mobile footer
is a fixed-width (72px, locked `tight`) scrolling-rail skeleton rather than the old
evenly-spaced bar. The handoff from the precached shell therefore reads as
**one continuous loading surface** whatever page the launch resolves to (it
cannot know the arriving dashboard tab's kind, and non-dashboard targets share
the same chrome anyway): it either hands off to the
document route's cached copy (served instantly, at any age) or, when nothing is
cached, stays painted while the network read runs behind it, then gives way to
the streamed `loading.tsx` fallback. Every launch paints the shell — the launch
route never redirects, because on a cold launch nothing else has painted yet
(`pwa-offline.md` §1.5.1). `launchShell.test.ts` guards the drift.

Every skeleton block also includes a **`LoadingStatus`**
(`src/components/LoadingStatus.tsx`): a sr-only `role="status"` announcement
("Loading calendar…" etc.), since skeletons are visual-only. Server-safe, so
the same component serves the route `loading.tsx` files and the client-side
skeleton swaps (dashboard `gridLoading`, parade-state `contentLoading`,
audit-log `listLoading`, pinned-events panel). See
[`accessibility.md`](accessibility.md) §1.3.

The committed content's root carries `CONTENT_ENTER_CLASS`
(`src/lib/loading/contentEnter.ts`): the class ships in the SSR HTML, so
the fade plays on first paint (no JS, no hydration flash), segment remounts
replay it, and `router.refresh()` mutations don't remount — so they never
replay it.

### 1.4.1 Wait overlay (shared recipe)

Some routes' cold builds take seconds (a wide multi-calendar cache read, a
30-day scan, a cold start). On those, a silently pulsing skeleton reads as a
stall, so the skeleton additionally wears a **wait overlay** — a decorative
frosted card riding dead-centre on the loading shape: the app icon breathing
(the same ambient keyframe as the cold-start brand overlay) over a rotating
line of honest copy, with a slower dimmed tip ticker below.

**Worn by:** My Events (`myEventsSkeleton.tsx` — the always-fresh route cannot
paint from a stale document replay, and the idle nav preload (§1.15) only
covers the first visit per session), Double Booking (the scan card in
`double-booking/loading.tsx`), KAH Status (`KahStatusSkeleton.tsx`, which also
dresses the in-view look-ahead recompute), and — as a rotating subline under
the static "Waking from Deep Sleep…" headline — **both halves of the
cold-start surface**: `ColdStartBrandOverlay` and the PWA launch shell
(`public/loading.html`, `pwa-offline.md` §1.5.1), so the app's longest wait
reads as alive on the precached shell and the route skeleton alike.

**The pieces:**

- `src/components/WaitOverlay.tsx` — `WaitOverlay({ lines, tips, revealMs })`
  (the card) and `RotatingWaitLines({ lines, tips, subline })` (the rotation
  core, reused bare by the cold-start overlay). Client-only; SSR renders the
  hidden state, so the reveal can never mismatch.
- `src/lib/loading/waitCopy.ts` — every copy set + the pure `pickRotating`
  picker, unit-tested for uniqueness and length (lines ≤ 48 chars so one fits
  a 360 px phone). One home keeps the voice consistent and lets
  `launchShell.test.ts` deep-equal the launch shell's `#c2-boot-lines` JSON
  block against `COLD_START_WAIT_LINES` — the two cold-start halves can never
  drift apart.
- `c2-wait-*` in `globals.css` — the borderless frosted card (blends into the
  skeleton — no hairline), the icon, and the small `c2-wait-swap` rise each
  rotation replays (keyed remount, same trick as the pinned ticker).

**The rules (non-negotiable):**

1. **Delayed reveal** (~300 ms, mirroring the ActivityBar show-delay) — warm
   loads must never flash the card.
2. **Honest copy only** — lines describe what the load is *like*; never fake
   progress bars, percentages, or "3 of 25 months" counters.
3. **Purely decorative** — `aria-hidden`, pointer-transparent; the sr-only
   `LoadingStatus` / `CrossfadeSwap` label stays the only announcement.
4. **Reduced motion** — static first line, no intervals, no animations.
5. **Rotation pauses** on hidden tabs.
6. **Cold-start surfaces mirror** into `public/loading.html` (same cadence,
   same guard, lines embedded as JSON) with the drift test pinning both sides.

**To dress a new route:** give the skeleton's main block `pos="relative"`,
render `<WaitOverlay lines={X_WAIT_LINES} tips={X_WAIT_TIPS} />` inside it,
add the copy set to `waitCopy.ts` (the quality test picks it up automatically),
and list the route above. Apply when the cold build can exceed ~1 s; routes
that always paint from cache or a fast indexed read stay bare — the overlay
dresses waits, it does not excuse slow loads (fix those per
[`event-history.md`](event-history.md) §1.4.2 first).

## 1.5 Minimum skeleton hold

`useMinSkeletonHold(pending, holdMs = 150)`
(`src/lib/loading/minHoldLoading.ts`):

- Returns `pending || holdRemaining`. While `pending`, it records
  `performance.now()` on the rising edge. When the load ends early,
  `holdRemaining` stays true until `holdMs` have elapsed since the start.
- **Holds never stack**: a new `pending` supersedes any outstanding hold —
  fast consecutive navigations each hold from their own start, so the
  skeleton can't accumulate delays.
- Timing uses `performance.now()` **in a layout effect only**, so SSR renders
  are unaffected. The layout effect is deliberate: it engages the hold on the
  render where `pending` flips false **before the browser paints**, so the
  just-loaded content is never shown for a single frame between the skeleton and
  the held skeleton (a passive `useEffect` let that one-frame flash through —
  same reasoning as `useContentEnter`, §1.6).
- The 150 ms constant is `MIN_SKELETON_HOLD_MS` — long enough to read as a
  deliberate beat, short enough not to feel slow (most warm revisits skip the
  skeleton entirely via the device cache, so this only shapes first-time loads).

Callers gate their _in-page_ skeleton on the held value, e.g.
`gridLoading = useMinSkeletonHold(isNavigating)` (`DashboardView.tsx`) — data
navigations only. Force refresh no longer participates: the header button
reloads the whole document, so its wait is the route `loading.tsx` skeleton
(§1.4), not this hold.

## 1.6 Reveal & crossfade

**Cold mount**: `CONTENT_ENTER_CLASS` on the content root (see §1.4). The
animation is `content-enter` — `opacity: 0 → 1`, 160 ms ease-out
(`src/app/globals.css`) — inside the
`prefers-reduced-motion: no-preference` guard.

**Dashboard skeleton → content crossfade**: the in-page grid swap is owned by
`CrossfadeSwap` (`src/components/CrossfadeSwap.tsx`). When `gridLoading` flips
false, the skeleton stays mounted for one `--c2-dur-standard` beat while
`c2-crossfade-out` dissolves it over the already-painted content; both layers
share one grid cell, so the content owns the final size and the swap never
hard-cuts. The dashboard's grid skeleton also waits for the active renderer
chunk (`useRendererReady`) so the crossfade never dissolves into
`next/dynamic`'s fallback and then hard-cuts to the real grid. Reduced-motion
and low-end tiers remove the skeleton immediately. The outer
`content-enter` class now only carries the cold-mount fade on the dashboard —
`useContentEnter` is deliberately **not** restarted on the reveal, because that
would fade the whole box (including the outgoing skeleton) from opacity 0
before the crossfade.

**In-page reveal into a stable container (other pages)**: a container that
must **not** remount across navigations (e.g. a list that keeps its identity
across filter changes) uses `CrossfadeSwap` (§1.6.1) — the same dissolve the
dashboard grid uses — rather than a bare `loading ? <Skeleton/> : <Content/>`
ternary. `useContentEnter(ref, shown)` (`src/lib/loading/contentEnter.ts`)
remains for cold-mount-only fades where the surface never re-loads in place:

- watches `shown` (i.e. `!loading`) and, on a `false → true` flip,
- removes the class, forces a style flush (`void el.offsetWidth`), and
  re-adds it — restarting the one-shot CSS animation;
- runs in `useLayoutEffect`, so it happens **before paint**: the reveal frame
  already shows the fade at frame 0 instead of a fully-opaque flash;
- skips the first mount (`prev === null`) — the SSR-shipped class is already
  playing there.

### 1.6.1 `CrossfadeSwap` — the shared swap primitive

`CrossfadeSwap` (`src/components/CrossfadeSwap.tsx`) owns every skeleton →
content swap that happens **inside an already-open surface**: the dashboard
grid, modal/detail bodies, status pages, and search results. Rules:

- **Never hand-roll the ternary.** A bare `loading ? <Skeleton/> : <Content/>`
  hard-cuts; wrap the pair in `CrossfadeSwap` instead. The outgoing skeleton
  stays mounted for one `--c2-dur-standard` beat while `c2-crossfade-out`
  dissolves it over the already-painted content.
- **`minHoldMs`** (default `0`): hold the skeleton at least this long after
  `loading` turns false. Pass `MIN_SKELETON_HOLD_MS` when the caller's `loading`
  is a raw flag (not already wrapped in `useMinSkeletonHold`); pass nothing
  when the caller holds upstream, so the hold is never applied twice.
- **`mode="overlay"`** for modal/detail bodies: the skeleton stays in flow
  while loading (it sizes the dialog), then becomes absolutely positioned over
  the content for the dissolve, so the modal never snaps height at the end of
  the beat. The default `stack` mode (dashboard grid) keeps both layers in one
  grid cell with the content owning the final size.
- **`contentClassName`** styles the content wrapper (e.g. the search body's
  fill column).
- **`animateHeight`** (opt-in, content-driven modal bodies): the skeleton
  dissolve happens first at the skeleton's layout height — the wrapper locks to
  that height (`offsetHeight`, so the modal's entrance scale cannot pollute it)
  and clips the mounted content. Only after the dissolve ends does the wrapper
  animate to the content's height — **one resize, never a collapse-then-expand**.
  This avoids the skeleton boxes looking detached while the dialog grows/shrinks
  around them. The skeleton height is **observed, not read once**: a
  `keepMounted` dialog renders its content with `display: none` for the opening
  frames (Mantine's `Transition` moves `exited → entering` two animation frames
  after `mounted` flips), so a one-shot read there is `0` — recording it locked
  the dialog to `height: 0` and played the collapse before the expand. A
  `ResizeObserver` re-records the moment the box is laid out, and an
  un-measured skeleton (or a 0-high content box) skips the height animation
  entirely rather than locking to nothing (`recordSkeletonHeight` /
  `shouldAnimateSwapHeight`, `src/lib/loading/swapHeight.ts`). Bounded/page
  surfaces leave it off (their boxes must not animate), and reduced-motion /
  `c2-low-end` keep the instant swap. `flex: 0 1 auto` is applied for the beat
  so the filter body's `flex: 1` wrapper can be driven by the explicit height.

Related CSS in `globals.css`: the agenda day's directional slide-in
(`agenda-slide-next`/`agenda-slide-prev`) — the in-month day
change plays the slide _instead_ of the skeleton (§1.8).

## 1.7 One-shot URL params

Three params force a special render for exactly one request, then strip
themselves. All strips run **outside** `startTransition` (no skeleton, no
fade), and all are ref-guarded or self-terminating so a stale history entry
can't re-trigger the behavior. The `edit`/`event` strips are plain
`router.push`; the `refresh` strip is a **global** per-document `router.replace` that first
clears the pathname's RSC cache entries (`useOneShotRefreshStrip`,
`src/lib/pwa/client.ts`, mounted in `AppShellShell` — a plain replace back to
the bare URL would be answered by the stale client-router/SW RSC snapshot saved
before the special render: undone edits, resurrected filters, an old nonce
still forcing). None of the three is ever written to the document/RSC caches
([`pwa-offline.md`](pwa-offline.md) — `ONE_SHOT_PARAMS`).

| Param                 | Purpose                                                                                                                                                                                                                                                                                             | Validity                                                                                                                                                                                                                                                                                | Stripped by                                                                                                                                                                                                                                                              |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `?event=<uuid>`       | open the event's details modal (deep link from the Google Calendar `Edit:` note line, Pinned Events, event search; `_eventCal` names the target's calendar so the lean `resolveDeepLinkTargetAction` resolves that one event separately)                                                            | `isUuid` — anything else ignored (`dashboard/page.tsx`); the link's `date` pins the fetched period; the render keeps the active tab (search carries `?view=`) and its filters — the grid's filtered `events` are never widened, the target rides as the client-resolved `deepLinkEvent` | ref-guarded effect **after the link settles** (`deepLinkSettled`, `DashboardView.tsx`) — a refresh won't reopen the modal; re-arms once stripped so the same event can open again; the target action runs in parallel with the grid read (a warm grid does not re-fetch) |
| `?edit=<uuid>`        | open the event's edit form directly (the event search modal's "Edit" action / legacy note links)                                                                                                                                                                                                    | `isUuid` — anything else ignored (`dashboard/page.tsx`); the link's `date` pins the fetched month; the render reads the remembered-UI-state cookie                                                                                                                                      | ref-guarded effect **after the link settles** (`DashboardView.tsx`) — a refresh won't reopen the form; re-arms once stripped so the same event can be edited again                                                                                                       |
| `?refresh=<epoch-ms>` | Force refresh (header button, every page): a **full page reload** to the nonce URL — the SW never caches it, so every page gets a network render; on the dashboard the server additionally bypasses the events-cache freshness windows and blocks on fresh Google reads **inside the same request** | finite number younger than `REFRESH_NONCE_TTL_MS` (5 min, `snapshot.ts`) — a stale history entry can't silently re-force (`events-cache.md` §1.5.1)                                                                                                                                     | `useOneShotRefreshStrip` after the reloaded document mounts (`src/lib/pwa/client.ts`, mounted in `AppShellShell`) — clears the pathname's RSC entries first, then `router.replace`s to the clean URL (once per document load)                                            |

```mermaid
sequenceDiagram
 participant V as Shell header Force refresh (client)
 participant SW as Service worker
 participant P as Page (server, thin shell)
 participant R as DashboardScreen → /api/dashboard/load
 V->>V: window.location.assign(?refresh=<epoch-ms>)
 V->>SW: navigation — nonce URL never cached → network
 SW-->>P: full document render (route loading.tsx skeleton)
 P-->>R: document mounts
 alt /dashboard (nonce fresh)
 R->>P: POST /api/dashboard/load { refresh } → force: true → fresh Google reads in-request
 P-->>R: fresh snapshot
 end
 R->>P: useOneShotRefreshStrip — invalidate RSC path entries + router.replace stripping ?refresh=
```

Doing the forced work **inside the same request** (rather than
invalidate-then-`router.refresh()`) guarantees the response carries the
just-fetched data — a separate re-read could be served by another instance
whose warm L1 entry still shadows the fresh rows
([`events-cache.md` §1.5.1](events-cache.md#151-force-refresh-manual-one-shot)).

## 1.8 No-op navigations & in-page exceptions

- **No-op guard**: `navigate()` builds the href and returns early when it
  equals the current URL — tapping "Today" while already there doesn't run a
  transition or flash the skeleton (`DashboardView.tsx`).
- **Parade state**: in-month day switches and filter applies update from local
  state optimistically (already correct), so they show no skeleton; only a
  cross-month switch (the server must fetch the new month) is a data
  navigation — hence `useMinSkeletonHold(initialMonth !== month)`
  (`ParadeStateView.tsx`).
- **Dashboard day/week-anchored views (Day / Week (H) / Week (D) / Agenda)**:
  an in-month day/week move applies to local state instantly and syncs `?date=`
  with a plain no-transition push (`navigateLocal`), so no skeleton flashes; the
  Agenda also plays its **directional slide-in**. The fetch is gated on the
  required month set (`requiredMonths`, `src/lib/dashboard/snapshot.ts`), so
  these moves make no server read at all. The `?date=` param is passed down as
  the URL-first `date` prop (`DashboardScreen`), so the Day/Week grids and the
  chrome follow it — and so do back/forward and deep links — even without a read.
  **Today** sets the `?date=` anchor for every one of these kinds (Week (H)
  included, not just the Month-style month jump). Only a month-set change (a
  cross-month move, or a week crossing a boundary into a new month) is a data
  navigation with the skeleton, driven by `isNavigating` rather than `isPending`
  (`DashboardView.tsx`, `DashboardScreen.tsx`).
- **Dashboard view (tab) switches**: the skeleton is driven by **data coverage**,
  not the router transition. `resolveDashboardNavigation`
  (`src/lib/dashboard/navigation.ts`) returns a URL-first `activeView` (fresh,
  un-failed data) so the tab highlight and renderer kind move with the URL
  immediately instead of snapping back to the held tab while the fetch is in
  flight — this is what previously flickered between the two tabs and two views.
  `isNavigating` is true from the instant the URL context changes until the held
  data answers it (or the fetch fails, which restores the held tab), and
  `gridLoading = useMinSkeletonHold(isNavigating)` — dropping `isPending` so a
  covered/equivalent switch shows no skeleton at all.
  (`DashboardScreen.tsx`, `src/lib/dashboard/navigation.ts`.)
- **View-switch swipe**: on a tab change the grid/skeleton wrapper plays a
  directional slide (`.view-slide-enter`, `--slide-dir`) — a target earlier in
  the strip enters from the left, later from the right — fired on the tab change
  (not the reveal, so a warm switch animates too). `viewSwitchDirection` maps the
  `tabs` order to the direction; the class is restarted on the stable wrapper
  (remove → reflow → add) and `weekBoxRef`'s `overflow: clip` contains the
  transient 10% offset. The pinned strips/rulers and pan controls stay outside,
  static. Reduced motion drops the slide (`globals.css`, `DashboardView.tsx`,
  `src/lib/dashboardViews/views.ts`).
- **Date-nav swipe**: the same wrapper also slides on a date move within a view
  (chevrons, Today, the date/month pickers): forward in time enters from the
  right, backward from the left (`periodSwitchDirection`, matching the Agenda
  slide). It is driven by the optimistic chrome (`shown*`), so it starts on tap
  while the skeleton is up — an adjacent month change slides the newly drawn
  grid, a far-jump month change slides the skeleton (then the grid fades in),
  and a cached in-month week/day move slides the real grid.
  A tab switch takes precedence, and the date branch is suppressed while a tab
  transition is in flight, so a Month↔anchored switch (which also resets the
  date) slides once. The Agenda tab is excluded — it keeps its own inner keyed
  slide (`DashboardView.tsx`, `src/lib/dashboardViews/views.ts`).
- **Month load gate**: the month grid renders the committed record's `month`,
  which lags the URL while a new month is read — and `isNavigating` can itself
  lag through the router transition (`useSearchParams` updates only when the RSC
  payload lands, so even a device-cached month would flash its skeleton during
  that gap). When the held record already read **every** month the destination
  grid renders (`gridMonthsCovered`, `src/lib/dashboard/navigation.ts` — pure,
  unit-tested), `monthOptimistic` anchors the grid to the tapped `shownMonth` and
  draws it from the held events, suppressing the skeleton; the read swaps the full
  event set in place. A partial overlap is _not_ optimistic: the tapped month would
  render with empty trailing days that silently fill in when the read lands, and
  with the skeleton suppressed there is no loading signal for that pop-in (below
  `lg` the tab strip is gone entirely). Everything else — a far jump, or a
  neighbour whose grid reaches a month the held record never read — keeps the
  skeleton (`monthPending`). A warmed target month still paints instantly, because
  it becomes the displayed record and `month` already equals the tapped month. The
  render-phase chrome sync is held while `isNavigating`, so the
  optimistic month/kind isn't snapped back mid-load (a read that fails holds the
   URL's period and offers a retry — §1.9.3),
  and `DashboardScreen`'s `cached` flag suppresses the skeleton only for a
  genuinely warm candidate record (`DashboardView.tsx`, `DashboardScreen.tsx`).
- **My Events range & page changes**: the route owns the first page; every change
  after it is fetched **in place** and never navigates. The pick is optimistic —
  `selection` (the control and the header subtitle) updates in the same frame — and
  only the list waits, on the in-place `CrossfadeSwap` skeleton
  (`useMinSkeletonHold(liveRefreshing || pending)`), so the change reads as applied
  the moment it is made. Navigating instead swaps the whole segment through the
  route skeleton on a read that can take seconds, which is what made a range change
  look like it had never applied. `?range=`/`?page=` are mirrored with a plain
  `history.replaceState` (Next patches it, so `useSearchParams` and a later
  `router.refresh()` still see the picked query), a request token makes the latest
  pick win, a failed read reverts the control, and the always-fresh re-read is
  adopted only when it answers the window/page the user is looking at — otherwise
  the view re-reads its own selection (`MyEventsView.tsx`,
  [`event-history.md`](event-history.md) §1.4.3).

## 1.9 Optimistic navigation chrome

The skeleton sequence (§1.3) governs the **content**, but on a slow network it
used to leave the _controls_ frozen until the RSC response landed: the bottom
nav's active highlight derives from the committed `pathname`, and the
dashboard's tab value / period label derive from server-resolved props. A tap
on a flaky connection read as dead for seconds. The fix is a two-layer split:

- **Chrome** (tab highlight, nav highlight, period label, chevron aria-labels,
  skeleton flavor) flips **optimistically at tap time**, from local state.
- **Data** (grids, rulers, agenda machinery, persisted UI state) keeps
  rendering from committed props — the skeleton covers the gap.

```mermaid
sequenceDiagram
 participant U as User
 participant C as Chrome (local state)
 participant N as Next router
 participant S as Server
 U->>C: tap Week (H) tab
 C->>C: highlight + label flip instantly (shown* state)
 C->>N: startTransition(router.push)
 N->>S: RSC fetch (may take seconds)
 N-->>C: WeekGridSkeleton (Week (H)) meanwhile (optimistic flavor)
 S-->>N: payload
 N-->>C: commit → props update → sync snaps shown* to props
 Note over C: failed read: the URL keeps the asked period,<br/>the grid shows a retry (§1.9.3)
```

### 1.9.1 Bottom nav & sidebar (`AppShellShell.tsx`)

`tappedHref` tracks the tapped destination; `active` becomes
`matches(pathname) || href === tappedHref`. Two revert paths keep the
highlight honest:

1. **Commit**: render-phase "adjust state on prop change" sync clears
   `tappedHref` when `pathname` changes.
2. **Abandonment**: a timer (`NAV_TAP_REVERT_MS`, 6 s) clears it when no
   navigation ever lands (stalled or offline request), so the highlight can't
   stick to a destination that was never reached.

Additionally each nav `<Link>` wraps its content in `PendingDim`, which calls
`useLinkStatus()` and dims the icon (~55 %) while that link's navigation is in
flight — subtle inline feedback exactly as the Next.js docs prescribe. (The
hook must run inside the Link subtree; hence the wrapper component rather than
state on the button.)

### 1.9.2 Dashboard date-nav chrome (`DashboardView.tsx`)

`shownView` / `shownMonth` / `shownDate` mirror the server props but lead them
after a tap. Written by `shiftMonth/shiftDay/shiftWeek/switchView/goToday/
pickDate`; reconciled by one render-phase sync keyed on
`(view, month, date, isPending)`:

- While our transition is pending, optimistic values stand (rapid taps compose
  — shifts base on `shown*`, so two quick "+" presses advance two months
  instead of the second being eaten by the no-op guard).
- When the transition ends — commit **or failure** — the sync snaps `shown*` onto
  whatever the URL now names, so a navigation that never lands leaves the chrome on
  the page the URL still describes instead of stranding the label on an intent
  nobody reached. What the URL's period means when its **read** fails is its own
  contract: §1.9.3.

What deliberately stays on **committed** props: grid/ruler/agenda rendering
and their guards (`isWeekV2`, `isAnchoredView`, `headerDate`),
`usePersistDashboardNav` (a relaunch restores last _committed_ state), chevron click
dispatch. The invariant that makes this safe: whenever the data renders
(`!gridLoading`), the sync guarantees `shown === committed`.

The grid **skeleton flavor** and the period label both select by the
optimistic view — the shape and text you asked for are what appear while it
loads (the in-page skeleton follows the target tab's kind; the route/cold-start
fallback cannot know it and shows the plain box instead).

### 1.9.3 A read that fails or lands late

A dashboard step is two requests: the RSC navigation (which moves the URL) and the
client's own `/api/dashboard/load` (which fills the grid). Poor network conditions
break them independently, and the reports this section answers — "the calendar jumped
to another month", "it changed view on me" — were the **data** half: the URL named
December, December's read failed, and the presentation quietly painted whichever
period or tab the device still held. The chrome said December, the grid showed
November, and `usePersistDashboardNav` persisted that healed month too, so the next
cold open landed on November as well.

The contract now, in `resolveDashboardNavigation`
(`src/lib/dashboard/navigation.ts`, pure + unit-tested):

- **The committed URL is authoritative.** The displayed tab is the URL's tab and the
  displayed period is the URL's period, even when the read for it failed. The
  heal-back is deleted, not parked — and because the reported `month` is the asked
  month, the device cookie stops learning the healed one.
- **A failed read is surfaced, not hidden.** When the read for the URL's own context
  fails or exceeds `DASHBOARD_LOAD_TIMEOUT_MS`, the presentation reports
  `contextLoadFailed` and the grid area renders the shared `EmptyState`: the asked
  period named in the copy ("Couldn't load December 2026…") and one **Retry**
  (`retryContextLoad`, which re-reads that period even when a stale warm entry would
  otherwise classify the step as a no-op). The grid skeleton is the retry's loading
  signal, so its button carries no spinner of its own; the pinned strips and rulers
  stand down while the panel is up, since a ruler measured from another period's
  resources would dock above a panel naming a different one. A failure that names
  another candidate — an older read superseded by a newer one — is not a failure of
  what is on screen, and a warm candidate is never one.
- **A late read is adopted only while it still answers the URL.** `withTimeout`
  stops the *waiting*, not the request, so a slow-but-alive read can land after the
  ceiling. `shouldAdoptLateRead` admits it — newest attempt, ok, and its `requestKey`
  equals the candidate key for the URL as it stands — and the period heals without
  another tap. A read for a period the user has moved on from goes to the warm cache
  and IndexedDB, never to the screen: painting _that_ is the jump this section exists
  to kill.
- **The step's read starts at tap time.** `classifyDashboardFetch` deliberately skips
  a *cold* optimistic preview (its fetch input is the not-yet-committed URL), so a
  step whose navigation stalls had no data read in flight at all. `armStepRead`
  (`DashboardView.tsx`) hands the tapped period to the intent-prefetch path
  (`prefetchContext`) the moment the control is pressed: deduped against the held
  record, the warm cache, the in-flight read and a data-equivalent tab, offline-gated,
  and its result lands in the warm cache — where `resolveDashboardNavigation` paints
  it the moment it arrives. In the normal case this is the same single request,
  started a beat earlier; hover/focus intent still warms route URLs and renderer
  chunks only, never data.
- **Optimistic chrome cannot stick.** `DashboardView` reports `navigationPending` up
  to `DashboardScreen`, and `markNavigationPending` arms a `PREVIEW_STALL_MS`
  watchdog so a transition that never produces an `isPending` edge releases its tab /
  period preview on the same ceiling every other preview revert already uses.
- **Every period carries both params.** `shiftAgendaDay` used to write only
  `?month=` across a month edge; `?date=` outranks it on the server and in the
  request key, so the URL still named the previous month's day and the grid snapped
  back a month after the step. Steps now always write `{date, month}` together.

Deliberately unchanged: a router navigation that never lands at all (the URL never
moved) still reverts the optimistic chrome to the page the URL names — that is the
URL being authoritative, not a heal. The two perf marks of this contract
(`c2:dashboard:fetch-failed`, `c2:dashboard:fetch-late-adopt`) are
`performance.mark`s only; the app has no telemetry sink
([`ui-ux-improvements.md`](ui-ux-improvements.md)).

## 1.10 Client-router reuse window

Next.js defaults `staleTimes.dynamic` to **0** — every soft navigation to a
dynamic page blocks on the network, even one visited moments ago. The config
raises it (`next.config.ts`):

```ts
experimental: {
  staleTimes: {
    dynamic: 120;
  }
}
```

Within 2 minutes, revisiting a URL renders its cached client-router payload
instantly — bottom-nav round trips and dashboard tab flips become zero-wait
when the prefetch/cache is warm. This is a _page-snapshot_ window only:
hard loads, new param combinations, and the force-refresh nonce are different
cache keys and always hit the server, and freshness of the underlying event
data remains [`events-cache.md`](events-cache.md)'s job. It matches the data
layer's existing tolerance (60 s fresh window, 30 min stale-while-revalidate).
The dashboard additionally `router.prefetch`es a tab's target URL **on intent**
(hover/focus/press, `DashboardView`), so a tab tap's `router.push` is a
client-router hit instead of a fresh server render — the URL catches up promptly
and the optimistic tab preview (§1.13.2) clears. Prefetching every tab on every
date change was removed: a month scroll turned into a burst of RSC renders. Even
before the URL commits, the displayed context no longer waits on it.

## 1.11 Mutations are out of scope

A `router.refresh()` after a server action is **not** wrapped in a transition:
the button's own loader covers it (Mantine `loading` +
`loaderProps={BUTTON_LOADER_PROPS}`; `form.submitting` for form submits). No
skeleton, no fade — the content stays put while the data updates in place,
and the non-remounting container means `useContentEnter` never replays.

## 1.12 Usage inventory

| Consumer                                                                                                                                                                                                           | Minimum hold                                        | Reveal                                                 | Notes                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DashboardView` (week/schedule grid)                                                                                                                                                                               | `useMinSkeletonHold(…) \|\| !rendererReady`         | `CrossfadeSwap` (static `content-enter` on cold mount) | stable `ScrollArea` keeps scroll position; holds until the renderer chunk is ready; force refresh is a full page reload (route `loading.tsx`), not an in-app transition             |
| `ParadeStateView`                                                                                                                                                                                                  | `useMinSkeletonHold(initialMonth !== month)`        | `CrossfadeSwap`                                        | in-month changes are optimistic — no skeleton                                                                                                                                       |
| `AuditLogView`                                                                                                                                                                                                     | `useMinSkeletonHold(isPending \|\| liveRefreshing)` | `CrossfadeSwap`                                        | filter navigations (no-op guard skips the transition) + the always-fresh live re-read (`useLiveRouteRefresh`, §1.13)                                                                |
| `MyEventsView`, `DoubleBookingView`, `KahStatusView`, `EventDetail`, `EventHistoryModal`, `PinnedEventsPanel`, `EventSearchBody`, `CalendarAccessModal`, `EventClashCheck`, `ShareViewDialog`, `ShareImportDialog` | `useMinSkeletonHold` / held flag                    | `CrossfadeSwap` (`mode="overlay"` for modal bodies)    | in-place data swaps (§1.6.1)                                                                                                                                                        |
| Lazy modal bodies (`EventForm`, settings forms, `TitleRecipeBuilder`, `EventSearchBody`, `FilterModalBody`, `DateSelectorModalBody`, `ShareImportDialogBody`, `EventDetailBody`, `PinnedEventsPanelBody`, `DepartmentDetailBody`) | `MIN_SKELETON_HOLD_MS` on the swap                  | `CrossfadeSwap` gated on `useChunkReady`               | chunk reveals (§1.15.1)                                                                                                                                                             |
| `PinnedEventsTicker` (header pill)                                                                                                                                                                                 | `MIN_SKELETON_HOLD_MS` on the swap                  | `CrossfadeSwap` (stack)                                | skeleton only for the first read (`status === "pending"`); settled empty/error fall back to the static label; no nested `LoadingStatus` (the button's aria-label announces loading) |
| `SettingsForm`, `DepartmentTable`, `ContactList`, `UserTable`, `EventTypeTable`, `TemplatesForm`                                                                                                                   | —                                                   | static `CONTENT_ENTER_CLASS` on the content root       | server-rendered pages; the SSR fade plays on first paint                                                                                                                            |
| all sixteen route segments                                                                                                                                                                                         | —                                                   | `loading.tsx` skeletons                                | §1.4 table                                                                                                                                                                          |

## 1.13 Global activity bar

The skeleton sequence governs the **content** — but not every busy moment has a
content-shaped skeleton:

- the **post-mutation `router.refresh()`** — the button's loader blinks during
  the server action, then the refresh that re-reads the route is silent on a
  slow network;
- **settings tab flips** and other same-shell `router.push` navigations (their
  per-segment `loading.tsx` may take a moment to stream in, or resolve so fast
  no skeleton ever paints);
- the **brief warm-cache window** where a view lands faster than a skeleton
  reads, where the only honest signal is "a request is in flight".

The **activity bar** covers these as a complement — it never replaces a
skeleton. It is a single **indeterminate amber strip** pinned flush to the
shell header's bottom edge (`position: absolute; bottom: 0`, no margin/padding
above it) while _any_ named source is busy.

```mermaid
flowchart LR
 A[route &lt;Link&gt; nav] --> C{ActivityProvider}
 B[settings tab flip] --> C
 D[parade/audit transitions] --> C
 E[post-mutation refresh] --> C
 C -->|anyBusy >= 300ms| F[indeterminate amber bar]
 F -->|idle, hold 150ms + fade| F
```

**Sources.** A refcounted `begin(key)`/`end(key)` context
(`ActivityProvider`, `src/components/ActivityBar.tsx`) lets
overlapping sources (a route nav mid-refresh) share the bar without fighting.
The context is split into a **stable controls** half (`useActivityControls`,
read by every `useReportActivity` reporter — its identity never changes, so the
bar's visibility flips never re-render those consumers) and a **changing state**
half (`useActivityState` → `anyBusy`/`stripVisible`, read only by the bar and
the header refresh icon).
The refcount arithmetic is the pure `src/lib/ui/activity.ts` (unit-tested), and
every reporter releases its key in its effect cleanup (`useReportActivity`) — so
a reporter that unmounts while still active (navigating away from the dashboard
while its read is in flight) can't leak its key and leave the bar running until
a full reload:

| Source                          | Wiring                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Route `<Link>` navigation       | each shell nav/rail/bottom/logo link renders `PendingDim`, which now reports its `useLinkStatus().pending` up via `useReportActivity`                                                                                                                                                                                                                                                                                                                                                                                           |
| Settings tab flips              | `SettingsTabs` wraps `router.push` in `useTransition` and reports `isPending` (tabs are `router.push`, not `<Link>`, so `useLinkStatus` alone can't see them)                                                                                                                                                                                                                                                                                                                                                                   |
| In-page view/filter transitions | parade reports the cross-month gate, audit reports its filter `isPending` and its always-fresh live re-read (`route:live`, `useLiveRouteRefresh`). The dashboard deliberately does **not** report its view/date/filter navigations — those update in place with a grid skeleton and the active tab's loading bar (§1.13.2), so the bar is reserved for its refreshes                                                                                                                                                            |
| Post-mutation refresh           | the dashboard's `revalidate()` reports `refreshing` (`dashboard:refresh`) for event create/edit/delete, detail actions and view CRUD — the in-place re-read that has no skeleton. A filter apply calls `revalidate({ report: false })` (a view load, no bar). Settings tables/forms use `useActivityRefresh(busyKey)`, which invalidates the SW caches then calls `router.refresh()` **inside** `useTransition`, so `isPending` stays true until the refreshed RSC payload commits (`router.refresh()` itself is not awaitable) |

**Flicker control.** The bar only appears once a busy source has persisted
`ACTIVITY_SHOW_DELAY_MS` (300 ms) — an edge the `ActivityBar` watches with a
rising-edge timer. Quick warm-cache page switches and fast refreshes end inside
that window and the pending show is cancelled, so they never flash a
split-second bar (the earlier immediate-show policy did, on every navigation).
A load that does earn the bar pops in promptly (~120 ms) and, once busy clears,
lingers `ACTIVITY_MIN_HOLD_MS` (150 ms) before its class drops; the exit is a
CSS retract + fade (~230 ms, in `globals.css`), never a single-frame vanish.
Both timers live in effects — SSR renders are unaffected. Sources that hold
themselves visibly while pending (route `<Link>` icons dim via `PendingDim`)
keep giving immediate feedback even for the sub-threshold loads the bar skips.

**Presentation & a11y.** The bar is a 4px amber strip whose busy state is a
bright warm-white **comet head sweeping left → right** across it (~1.4 s
crossing; in `globals.css` `.c2-activity-bar-active::after` /
`c2-activity-travel`, under `prefers-reduced-motion: no-preference` for a
plain static strip). An in-place opacity pulse proved too subtle in peripheral
vision; a moving highlight reads as indeterminate progress at a glance. Show
and hide are animated CSS transitions (~120 ms pop-in, ~230 ms retract + fade;
CSS transitions read the _target_ state's `transition`, so the base and active
rules carry different durations per direction) — all disabled under
`prefers-reduced-motion: reduce`, where the strip appears/disappears
instantly. It carries `role="progressbar"` (indeterminate — no
`aria-valuenow`) and is `aria-hidden` while collapsed. Mounted inside
`AppShell.Header` it is automatically hidden in immersive mode (the header
itself is `display: none` there).

**Refresh-icon mirror.** The header's Force refresh glyph rotates for exactly as
long as the header loading strip is on screen — reading the shared
`stripVisible` (the generic bar, post show-delay/min-hold) plus the cold-start
phase (`loading`/`ready`, §1.13.1) through `useActivityState`. It is a
reduced-motion-guarded CSS spin (`.c2-icon-spin`, `globals.css`), so under
`prefers-reduced-motion: reduce` the glyph stays static and the strip alone
signals the load. Tapping also spins it **optimistically** from the click
(local `pressed` state held for the activity bar's own show-delay + min-hold),
so the hard-reload path — which unloads the document before the strip's timer
can run — still reads as an immediate action; that window always covers the
hand-off to the real strip/cold-start signal, and stops the glyph on schedule
if the read was fast enough that no strip ever appeared. On the
hard-reload Force refresh path the tapped button unmounts before the strip
appears; the _reloaded_ document's button spins while that document's strip is
up.

### 1.13.1 Cold-start readiness

The activity bar covers navigations and mutations — but a **fresh document
load** (PWA relaunch, hard navigation) has a tail it never sees. The shell
paints its chrome and skeleton first for perceived-fast cold starts, then
pulls the remaining data asynchronously, and none of it has an explicit
"still working" signal:

- the **pinned-events list** and the **double-booking count** are client-side
  server-action fetches kicked off by shell mount effects (`AppShellShell`);
- the **landing route's content** streams over the RSC tree (the dashboard's
  month grid, parade state, etc.).

Before this subsection, users inferred readiness from the pinned pill's text
flipping from the static "Pinned events" label to a rotating title — an
ambiguous gauge (the same label also means "loaded, nothing pinned", or a
failed fetch). The **cold-start readiness indicator** replaces that guesswork
with an explicit confirmation, reusing the activity bar's slot: amber while
the cold-start legs are in flight, then a brief **green bar** (`.c2-ready-bar`)
once the last leg settles, then nothing — it runs **once per shell mount** and
never re-arms on soft navigations.

```mermaid
stateDiagram-v2
 [*] --> idle: shell mounts
 idle --> loading: first cold-start leg begins
 loading --> loading: a leg still in flight
 loading --> ready: all legs settled + content ready<br/>+ load >= MIN_COLD_LOAD_MS
 loading --> done: load imperceptibly short
 ready --> done: READY_DWELL_MS dwell (green bar)
 done --> [*]: never re-arms this session
```

**Legs & the content gate.** The machine waits for every _registered_ leg to
settle (success **or** failure), plus the route's content when that route
streams independently of the chrome:

| Gate      | Registers / settles at                                                                                                                    | Source                                                                                                           |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `pinned`  | the shell's _initial_ `fetchPinnedEvents()` (one durable `pinned_event_cache` row + shaping) — the mount effect wraps it; later refreshes (panel close, refocus, event CRUD) run untracked | `AppShellShell.tsx`, `src/lib/events/pinnedCache.ts`                                                             |
| `clashes` | the shell's _initial_ `checkUserClashes({})` scan (same rule)                                                                             | `AppShellShell.tsx`                                                                                              |
| `kah`     | the shell's _initial_ `checkKahBreaches()` forward 3-month episode scan (same rule); only registered for users who see the KAH nav entry  | `AppShellShell.tsx`                                                                                              |
| content   | the landing data view reports content-shown on mount — a view only mounts after its RSC data has streamed, so mount ≈ painted             | `DashboardView`, `ParadeStateView`, `DoubleBookingView`, `KahStatusView`, `AuditLogView` (`useColdStartContent`) |

Routes that stream heavy content **require** the content report before the bar
confirms (`COLD_CONTENT_ROUTES` in `src/lib/ui/coldStart.ts`, resolved by the
pure `coldStartRouteRequiresContent`); a slow dashboard stream therefore holds
the amber pulse instead of flashing a false green while the grid skeleton is
still up. Light routes (settings tabs, contacts) **waive** the content
requirement — their reads resolve with the layout/chrome stream, so the bar
confirms when the client legs settle. The banner read resolves with the layout
(prop-seeded, before the shell renders) and the KAH probe is streamed; neither
is tracked — their only UI effect is additive (header growth, a nav entry).

**Decisions.** All timing lives in the pure `coldStartReducer`
(`src/lib/ui/coldStart.ts`, unit-tested):

- **MIN_COLD_LOAD_MS (250 ms)** — a load that ends sooner never promised
  anything visible, so it goes straight to `done` without the green: a warm
  open must not flash a meaningless confirmation.
- **No time cap** — the amber strip pulses for as long as any leg is genuinely
  in flight, so it only disappears once the work actually settles; a cold
  backend (Neon scale-to-zero + serverless/Cloud Run cold start + Google reads)
  is simply a long, legitimate load, never a reason to hide the indicator.
  Every leg settles on resolve **or** reject (the shell wraps them in `.finally`),
  so they cannot hang indefinitely.
- **READY_DWELL_MS (1.2 s)** — how long the green bar stays before the machine
  finishes for the session.

**Cold-launch brand overlay.** The machine also retires the dashboard skeleton's
brand overlay (§1.4): entering `ready` or `done` calls `markColdLaunchSettled()`
(`src/lib/loading/coldLaunch.ts`, a pure per-document flag). Since the flag lives
in the JS context, it is `true` for a fresh document load (PWA launch, F5, Force
refresh — all cold boots) and stays `false` for every later soft navigation, so
the "Waking from Deep Sleep…" overlay never repaints mid-session.

**Presentation & a11y.** During `loading` the indicator renders the standard
amber strip (`.c2-activity-bar c2-activity-bar-active`, `role="progressbar"`);
during `ready` it renders `.c2-ready-bar` — the same 4px slot filled green and
drawn in from the left (`c2-ready-grow`, reduced-motion: instant). The generic
`ActivityBar` suppresses itself while the machine is `loading`/`ready` so two
strips never share the slot, and resumes once it reaches `done`. The
suppression is render-only: the activity bar's own show/hold timers are keyed on
its busy source, **not** on the cold-start phase, so the hand-off is seamless —
a source already busy through the cold start appears immediately at `done`
instead of restarting its 300 ms show-delay (which used to make the bar vanish
for the green confirmation and then pop back in). On entering `ready` the
shell's polite live region announces _"Calendar up to date"_ via `announce()`.
Immersive mode hides the bar with the header. The header refresh glyph spins
through both this strip's `loading`/`ready` phases (§1.13 refresh-icon mirror).

**Wiring.** `ColdStartReadyProvider` mounts in the (protected) layout around
`AppShellShell`; the shell consumes it for the two leg fetches and renders
`ColdStartReadyBar` beside `ActivityBar` in the header. Adding a new data-heavy
route: mount `useColdStartContent()` from its root client view **and** add its
path to `COLD_CONTENT_ROUTES`, or readiness will confirm on the chrome legs
alone while that route's skeleton is still up. Each leg fetch is bounded by a
timeout (`COLD_LEG_TIMEOUT_MS`, `AppShellShell`) so a hung server action can't
leave the amber bar pulsing forever.

## 1.13.2 Per-view tab load indicator

The dashboard's tab strip used to read as static while a tapped view's grid
waited behind the skeleton. Each tab now shows **its own view's** load state on
its icon + label, decoupled from the active view's skeleton (`DashboardView.tsx`,
styled by `.c2-tab-spinner` in `globals.css`):

- **fresh** — no read is in flight for this tab. Rendered solid. This includes a
  tab whose data has never been fetched: tabs load only on tap, and a lazy tab
  deliberately reads as a normal tab (there is no greyed-out “not loaded” state).
- **loading** — a read for that key is in flight (the active/on-tap read). A small
  amber spinner sits in the tab's top-right corner. Loading text stays solid — the
  spinner is the signal.

**State model.** `DashboardScreen` computes `tabStatus` from the active read's
in-flight flag and each tab's request key (`dashboardRequestKey` + `requiredMonths`);
the pure, unit-tested `tabLoadStates` (`snapshot.ts`) maps keys → `fresh`/`loading`.
It rides the `DashboardTabStatusContext` (no new props) and the rail tab renders the
spinner on the tab itself. Loading tabs carry `aria-busy`. Below `lg` the rail is
dropped, but the mobile view-selector menu mirrors the same states per row
(`DashboardViewMenuItem` — the amber spinner in the row's right slot beside the active
check, `aria-busy`), consuming the status context itself so a loading tick re-renders
only the open menu rows, not the whole view.

**The mobile name line carries the active view's spinner.** The menu is only
open on demand, so a _passive_ load signal is still needed: the thin pinned
view-name line (`nameLine`, `DashboardView.tsx`) renders the same amber spinner
next to the view name while the active tab's status is `loading`
(`.c2-tab-line-spinner`, `aria-busy` on the line). Without it an in-place
revalidation has no visible signal at all below `lg`: the grid paints from a warm
snapshot with the skeleton suppressed (`cached`), and the authoritative read —
seconds long when the Google cache is cold, e.g. right after Settings → Purge
Calendar Cache — lands as a silent pop-in of new chips.

**Flicker control.** The active read flag passes through the shared
`useLoadingIndicator` (`src/lib/loading/loadingIndicator.ts`, the activity bar's
show-delay/min-hold timer machine):

- **Active tab** — the active read (`busy`) shows the spinner immediately
  (`delayMs: 0`) and holds it a minimum of **1 s**, so a fast read can't flash.
  There is no strip-wide background pass and no tab data prefetch: a cold tab's
  own tap-driven read lights its spinner the same way.

Freshness is deliberately **not** surfaced as a badge: an earlier iteration put a
small amber dot on warm-but-old / background-preloading tabs, but a corner dot
reads as an unread notification and confused users. Warm copies of any age render
solid; a tap revalidates them silently.

**Loading strategy (lazy tabs).** Tabs other than the active one are not
preloaded and are **never fetched on intent**. A tab's own `/api/dashboard/load`
runs only when it is tapped, so a tab the user never opens ships no payload. A tap
with no warm record fires that priority read, whose spinner shows immediately and
holds for 1 s; a tap on a warm record paints it at once and revalidates silently
if stale. Hover/focus/press still warms the renderer chunk and `router.prefetch`es
the tab's URL, but never its data. This replaced the strip-wide
`/api/dashboard/preload` union pass, which shipped every tab's calendars × months
on every launch (the largest Neon egress source — [`neon-usage.md`](neon-usage.md));
`scope: "all"` on the preload route restores it. The active tab's own
previous/current/next month still warms in one read per anchor, so month steps
keep painting from the device cache.

**Optimistic switch.** A tap also sets `previewView` in `DashboardDataContext`;
`DashboardScreen` resolves the displayed context from `previewView ??
searchParams.view`, so a warm tab paints at once instead of waiting for the RSC
round-trip that updates `useSearchParams`. The URL push still runs (and is
prefetched, §1.10); the preview is transition-aware: it stays while the router
transition is pending, clears when `?view=` catches up, and reverts immediately
when the transition ends without the URL matching. `PREVIEW_STALL_MS` remains as
a safety net for a transition that never resolves.

**Per-tab feedback on any active fetch.** Because view loads no longer surface on
the global activity bar (§1.13), the tab itself carries the signal:
`DashboardScreen` shows the active tab's spinner whenever a read for its context
is in flight (`busy`) — a cold navigation, a post-mutation refresh, or a filter
apply (`revalidate({ report: false })`, treated as a view load). A filter apply
therefore has two cues: the dialog's Apply button spins through the server write
(`FilterModal`), then the active tab's spinner turns through the follow-up read.

## 1.14 Route-change page transition

Switching routes (Calendar ⇄ Parade State, settings tabs, …) plays a short
**fade + rise** on the content region. It uses React's `<ViewTransition>`
(React canary, bundled by Next 16 — no config flag, no extra dependency) and the
browser's View Transitions API. The persistent shell (header, sidebar, footer,
activity bar) does **not** move; only the page content does.

**Where the wrapper lives.** `PageTransition`
(`src/components/PageTransition.tsx`) wraps each `page.tsx`'s returned content:

```tsx
<ViewTransition enter="c2-page-in" exit="c2-page-out" default="none">
  {children}
</ViewTransition>
```

It must sit in the **page**, not a layout: layouts persist across navigations,
so their enter/exit never fire. A page mount = enter, a page unmount = exit, and
a route navigation is a React Transition, so the animations activate
automatically. Every protected page renders through `PageTransition`; the
`/settings` redirect page is the only exception. The public `/login` page wraps
its sign-in form in `PageTransition` too, so a successful `completeLogin()`
router-push gets both halves — the login card's `c2-page-out` exit crossfading
into the dashboard's `c2-page-in` enter (the unsupported-browser notice branch
never signs in and stays unwrapped).

**Search-param-only navigations do not animate.** The dashboard's `?date=`,
`?view=`, `?event=` and the parade page's `?date=` change search params without
changing the pathname, so the page does not remount and no route transition
runs — in-place updates (and their own `content-enter` reveal, §1.6) are
untouched. Period/day steps get their own real cross-slide instead (§1.14.1).

**CSS.** The `enter`/`exit` classes map to `::view-transition-old`/`-new` rules
in `globals.css`: the outgoing page fades out over 60% of `--c2-dur-standard`
and the incoming page fades in over the full token while rising 8px. The root
group is held still (`animation: none`) so the shell never crossfades, and the
overlay is `pointer-events: none` so the live page stays interactive. Reduced
motion disables all view-transition animation.

**Shell anchoring.** The page content is its own view-transition group, painted
above the root group — so on pages taller than the viewport its snapshot would
briefly cover the fixed shell. The header, sidebar and bottom nav
(`AppShellShell`) and the settings tab bar (`SettingsTabs`) therefore carry
their own `view-transition-name`s, and `globals.css` holds those groups at
`z-index: 100` above the content with no animation (old snapshot hidden).

**Portaled floating chrome.** The mobile control pill (`c2-control-pill`), the
Parade attendance bar (`c2-attendance-bar`), the calendar FAB row
(`c2-fab-step` / `c2-fab-link` / `c2-fab-create`) and the settings
`FloatingToolbar` FABs (`c2-fab-1…4`) are portaled to `<body>`, so without a
name they land in the `root` group — which paints **below** the page-transition
groups, meaning the outgoing page's snapshot covered the incoming pill/cluster
for the whole transition (it looked half-rendered behind other UI until the
animation completed). Each glass element therefore carries its own
`view-transition-name`, held at `z-index: 110` (attendance bar `120`) above the
page and shell groups, `animation: none` with the old snapshot hidden, so the
chrome rides through the navigation like the header/footer. The minimized-draft
bar and mobile chip are also `.c2-control-pill` surfaces, so they take their own
names (`c2-draft-bar` / `c2-draft-chip`) — they can co-exist with the page's real
pill, and a duplicate name aborts the whole transition.

The name must ride the **glass element itself**, never an `Affix` wrapper: a
named ancestor becomes a backdrop root and starves every `backdrop-filter`
descendant, so the frosted pill/buttons render as flat translucent blocks. The
mount entrance animations (`c2-glass-enter`, the FAB-cluster stagger) were
removed for the same reason a route transition can't carry them: the new
snapshot is captured on the element's first frame, so a running entrance is
snapshotted at `opacity: 0` and the chrome would be invisible for the
transition, then pop in. A `view-transition-name` must be unique per document —
never render two `FloatingToolbar`s on one page (a duplicate aborts the whole
transition).

**Interaction with `content-enter`.** Both can fire when a route lands with a
cold `loading.tsx` skeleton (the page transition animates the navigation;
`content-enter` animates the skeleton→content reveal). Both are short opacity
fades, so the overlap reads as one gentle reveal.

**Browser support.** Chromium 125+ and recent Safari/Firefox. Without support
the navigation simply happens with no animation — the app is unaffected.

### 1.14.1 In-page period & day cross-slide

The dashboard grid (Month and the Week/Day kinds) and the Parade
State roster play a **real directional cross-slide** on a period step: the old
period slides out opposite the direction of travel while the new one slides in
from the tapped side. Forward (next month/week/day, Today, a later date) slides
left; backward slides right. It uses the browser's View Transitions API directly
(`document.startViewTransition`), with the shared helpers in
`src/lib/ui/viewTransition.ts`.

**Why not `<ViewTransition>`.** A route-change transition is a single React
Transition commit, but a period step commits twice: the optimistic chrome
(`shownMonth`/`shownDate`) on the tap, then the warm snapshot or the fetched
data when it lands. Wrapping the subtree in React's `<ViewTransition>` would
animate whichever commit happens to change the DOM — and the data-fill commit
would re-slide the grid. The period slide is therefore started manually on the
tap: the helper adds a direction class to the grid box, calls
`startViewTransition`, and commits the chrome update inside it with
`flushSync` (the documented React recipe). Later data fills paint in place (the
shared `CrossfadeSwap` skeleton→content dissolve), never as a second slide.
Parade State's in-month day steps are pure client state (the month's events are
already loaded), so they slide the same way and need no flushSync gap.

**Where it lives.**

- `src/lib/ui/viewTransition.ts` — `slideViewTransition(el, dir, mutate, classes)`:
  adds the direction class (`view-transition-name`), runs the mutation inside
  `flushSync` in the transition callback, returns `false` (caller applies the
  mutation itself) when the API is missing or reduced motion is on, and removes
  the class when the transition finishes or is skipped. `GRID_SLIDE_*` and
  `PARADE_SLIDE_*` are the two class pairs.
- `DashboardView` — `shiftMonth`/`shiftDay`/`shiftWeek`,
  `goToday`, `pickDate`, `pickMonth`, and the Agenda tab's `applyAgendaDay`
  run their chrome update through `slidePeriod`/`slidePeriodTo`
  (`slidePeriodTo` skips a no-op jump); the data-bearing ones also set the
  period preview. The grid box (`gridSlideRef`/`monthFitRef`) is the named
  group; the pinned weekday strip, rulers and pan controls sit outside it and
  stay still.
- `ParadeStateView` — `shiftDay`, `goToday`, `pickDate` use
  `slideDay`; the roster wrapper (`contentRef`) is the named group. Month
  edges slide the roster out and the crossfade skeleton in; the fresh month
  then dissolves in place.
- `globals.css` — `.c2-grid-slide-next|prev` / `.c2-parade-slide-next|prev`
  carry the `view-transition-name`s; the `c2-grid-out/in-next|prev` keyframes
  (shared by both groups) translate ±100%. **Both halves run on one clock** —
  the same `--c2-dur-emphasized` *and* the same `--c2-ease-emphasized`, so the
  outgoing pane's trailing edge and the incoming pane's leading edge coincide
  every frame (a true push). Two details make it read as one surface rather
  than two panes: `mix-blend-mode: normal` overrides the UA's `plus-lighter`
  snapshot blend (which ghosts any overlap), and `object-fit: fill` makes both
  snapshots fill the group box. The group's own UA size animation is disabled
  (`animation: none`) so a month that differs by a row (4–6) can't scale the
  snapshots mid-slide; the group simply snaps to the new box. (Earlier versions
  mixed a 220 ms ease-in exit with a 260 ms ease-out entry — the desync plus
  `plus-lighter` was the "two overlapping panes" artifact.)

**No double animation.** The dashboard's existing WAAPI nudge effect ("a 10%
shift and back") now stands down whenever the grid box still carries a slide
class — it is present exactly while the real transition runs, because the
effect executes inside the transition's `flushSync` commit. Tab switches and
external navigations (browser back/forward, deep links) never carry the class,
so they keep the nudge; below `lg`, tab switches keep their fade + rise.
Parade State's keyed `agenda-slide-*` CSS slide likewise remains as the
fallback and is cleared (`slideDir === 0`) when the real transition ran.

**Warm targets paint in the same commit.** The preload warms the active tab for
the **previous and next month** (docs/pwa-offline.md §1.18), and a
tab-switch follow-up warms any newly active tab's neighbours. A period step
also publishes an optimistic **period preview** (`setPreviewPeriod`, mirroring
the tab `previewView`): `DashboardScreen` resolves the warm record for the
tapped period and paints it *inside the transition's commit*, so the incoming
snapshot is the real next month — the skeleton never flashes for data the
device already holds. The preview is dropped when the URL catches up and
reverted when the transition ends without it (the same rule as the tab
preview). Cold/offline targets still slide the skeleton in (see below), then
dissolve the data in place.

**Agenda uses the same slide.** `applyAgendaDay` (chevrons, swipe, Today, the
date picker) runs through `slidePeriod` like the grid kinds; the agenda's own
keyed `agenda-slide-*` CSS slide remains only as the unsupported-browser /
reduced-motion fallback. A month-edge day step sets the period preview too, so
the preloaded adjacent month paints instantly instead of the old fade +
skeleton.

**The cold skeleton matches the grid.** `MonthGridSkeleton` no longer draws its
own weekday row inside the animated box (the pinned `MonthWeekdayStrip` is the
real header and now renders during loading too, outside the group), and its day
cells mirror the library's `calc(52px + --month-view-max-events * 24px)` with
the same `monthFitStyle` vars — so the skeleton fills the fit-to-height box
instead of overflowing it. (Below `lg` the month is document-height, so adjacent
months can differ by a row and the group's box animates that small height
change during the slide.)

**Class hygiene.** The direction class is removed when the transition finishes
and when it is skipped (a held chevron starts a new transition that supersedes
the old one). A stray `view-transition-name` would otherwise be captured as an
extra named group by a later route transition; the browser test asserts none
remains.

**Performance gate.** The real slide is deliberately not free: it names the
whole grid box, synchronously commits a full grid render inside the transition
callback (`flushSync`), and makes the browser rasterise/animate two full-grid
snapshots. `shouldUsePeriodSlide` (`src/lib/ui/periodSlide.ts`, pure +
unit-tested) keeps it off when:

- the grid is still loading (`gridLoading` — sliding the skeleton is the most
  expensive and least useful case);
- the device is the `c2-low-end` tier;
- the view is a heavy grid kind (`month`, `week`, `weekv2`, `weekgrid`,
  `schedule`) on a **coarse pointer** (touch) device. The Agenda list is small
  enough to slide everywhere.

In those cases `DashboardView` falls back to the passive WAAPI nudge. Desktop
fine-pointer devices keep the real cross-slide. `slideViewTransition` also
checks `lowEndTierActive()` itself (covering Parade State), and `globals.css`
zeroes `html.c2-low-end::view-transition-*` animations because the
`html.c2-low-end *` duration collapse does not reach the view-transition
pseudo-element tree.

**Cold steps never publish a preview.** `previewPeriodIfWarm`
(`DashboardScreen`) only sets the optimistic period preview when the target
request key is already in the warm cache; a cold step would paint the skeleton
anyway, so publishing a preview for it only added a synchronous
`DashboardScreen` render to the step.

**Browser support / fallbacks.** Without the API (or under
`prefers-reduced-motion: reduce`, the low-end tier, or the performance gate
above) the update runs directly and the existing passive animation takes over
(the nudge on the dashboard, the keyed CSS slide on Parade State). The
reduced-motion and low-end blocks in `globals.css` additionally zero every
view-transition animation.

## 1.15 Code-splitting & low-end device tier

The dashboard is the app's heaviest route and the one every signed-in user
lands on, so it carries the most aggressive splitting.

**Lazy dashboard chunks.** `DashboardView` statically renders the active grid
(via `@mantine/schedule`), but everything used on demand is a `next/dynamic`
import: the event wizard (`EventForm`, plus its `@mantine/dates`/`@mantine/form`
chain), the single-kind custom grid (`WeekMatrixView`), the
event-details modal (`EventDetail`)
and the date picker. Only the target screen's active renderer loads on first
paint; the warm policy is deliberately probability-based. (The manage-views
modal's lazy body is gone with the modal itself — view management now lives on
the strip and the view-list popover, so the shared reorder stack
(`@dnd-kit/react`) rides the dashboard chunk: every stored-view account renders
the affordances, so splitting it off would only add a fetch to a path everyone
takes.) The warm policy:

| Trigger                              | Warms                                                                                                                                                                                                                                                                                                                                                   | Gate                                    |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| After the active view paints, idle   | `EventDetail` + the renderer kinds the account actually has tabs for                                                                                                                                                                                                                                                                                    | `canWarmRoutes()`                       |
| 5 s after the active view            | The wizard                                                                                                                                                                                                                                                                                                                                              | `googleConfigured` + `canPreloadTabs()` |
| Hover/focus/pointer-down/touch-start | View kind, wizard, date picker, event detail                                                                                                                                                                                                                                                                                              | `canWarmRoutes()`                       |
| Search history is non-empty          | Search body, idle                                                                                                                                                                                                                                                                                                                                       | `canPreloadTabs()`                      |
| Cold start landed, idle              | Parade State / Contacts / Double Booking / My Events: `router.prefetch` of each bare href (runs the page's server render — warms the config cache + the cache-backed month read, lands the payload in the router + RSC caches) + their leaf chunks — once per signed-in user per document (pure plan in `src/lib/navPreload/navPreload.ts`, `NavIdlePreloader.tsx`) | `canPreloadTabs()`                      |

Every other schedule view kind, the date picker and the remaining
nav routes stay unloaded until the idle pass above or intent. The four
high-traffic pages in that row are the deliberate exception: they are the pages
a user most often opens right after the calendar, so their RSC payload is paid
once per session instead of per visit (re-running it on every month step was
competing with the read the user was waiting for). My Events joins them because
it is the one **always-fresh content route** — the SW never replays a stale
document for it, so without the warm pass every entry pays the full
wide-window build on the critical path; the always-fresh guarantee survives the
warm payload because `useLiveRouteRefresh` forces one live re-read when the
painted payload is older than `LIVE_ROUTE_MAX_AGE_MS` (paint-then-swap,
`src/lib/loading/liveRefreshRules.ts`). The tab **data** warm is now the active
tab's previous/next month only (§1.11/§1.13.2); other tabs load only on tap,
which is what keeps a launch from shipping every tab's calendars ×
months (docs/neon-usage.md). The Double Booking
scan itself is not re-fetched by the pass — its month cache is already warmed by
the shell's nav-badge read (see the row above); the pass only adds its route
prefetch and leaf chunk. The wizard's lazy
fallback (`EventFormSkeleton`) reuses the same fixed body height as the real form
(`eventFormLayout.ts`) so the modal never resizes while the chunk lands.

**Cold-start parallelism.** The dashboard no longer waits for the data read
before it starts downloading the active renderer chunk. `DashboardScreen`
preloads the remembered renderer kind (`localStorage`) immediately on mount,
falls back to `month`, and re-preloads the snapshot's actual
`activeView.kind` as soon as the first record paints. The existing idle warm
pass still covers the account's other view kinds. On hover/focus/press, a tab
or a period chevron also speculatively warms its target context through the
existing `/api/dashboard/load` (one in-flight speculative request, deduped by
request key; the tap adopts it instead of issuing a duplicate). The filter
dialog is now lazy and only mounted after its first open, so its picker chain
is not part of the initial dashboard chunk.

**Boot read.** `page.tsx` starts one `/api/dashboard/load` fetch in an inline
script before React hydrates, and `DashboardScreen` adopts it only when the
user, URL signature, and 15 s freshness window all match. This overlaps the
server/DB round trip with the client bundle download and parse; a cached or
failed boot read falls back to the normal fetch. The shell's Double Booking and
KAH badge scans are deferred to idle so they do not compete with that first
read.

**View-gated computations.** The per-view-kind `useMemo`s that are expensive but
only consumed by one grid — `scheduleResources` (O(events × users)),
`scheduleEvents`, `departmentMemberships`, `monthEvents` — early-return a stable
empty value for view kinds that do not use them, so a Month/Agenda user never
pays for the schedule resource build and vice versa.

**Settings & shared components.** The settings modal forms (`UserForm`,
`DepartmentDetail`, `EventTypeForm`, `KahGroupForm`, `WebhookForm`,
`QuickLinkForm`) and `TitleRecipeBuilder` are lazy (`FormModalSkeleton`
fallback); the quick-link icon set (39 glyphs) lives in a separate module loaded
on first `QuickLinkIcon` mount. The webhook integration guide's example payloads
are built on the server and passed down, keeping `notes.ts`'s `node:zlib` import
out of the client graph (a ~230 KB polyfill chunk otherwise).

### 1.15.1 Chunk reveals crossfade too

`next/dynamic` swaps its fallback for the real component the instant the chunk
resolves — a hard cut that contradicts §1.6. Every lazy modal body now goes
through the shared `LazyModal` (`src/components/LazyModal.tsx`), which packages
the recipe:

1. keep the `dynamic()` call at **module level** with `loading: () => null`
   (rendering a hook-returned component trips `react-hooks/static-components`);
   `LazyModal` accepts the already-created component — it never calls
   `dynamic()` itself, so the chunk split is preserved;
2. pass `ready={useChunkReady(loadX, opened)}`
   (`src/lib/loading/chunkReady.ts`) — the same load as a boolean, keyed by the
   loader function in a `WeakMap`, so the dynamic component, the idle/intent
   preloads (`preloadLazyBody`) and the gate share one in-flight promise;
3. `LazyModal` renders `mode="overlay"` + `minHoldMs={MIN_SKELETON_HOLD_MS}` so
   the skeleton sizes the dialog, holds its beat, and dissolves in place.

Every modal follows the same split: a static `MotionModal` chrome plus a lazy
`…Body` (the wizard, the settings forms, the search/filter dialogs, the date
picker, manage views, share import, event detail, the pinned panel, and the
department detail). The dialog therefore zooms out of its trigger instantly
while the body chunk downloads; the chrome never unmounts/replays its entrance
when the chunk lands. A failed chunk load leaves the flag false (skeleton
stays, next open retries). Body-only imports (heavy pickers, actions, nested
dialogs) stay in the lazy module so the page's initial chunk keeps only the
chrome. `EventDetail`, `EventForm`, `FilterModal` and `UserSelectModal` keep
their bespoke composition where mount/flex/size semantics are unique.

**Viewport reads.** Modal "grow from tapped element" origin math reads the
viewport through `useViewportSize` (resize-subscribed) rather than
`window.innerWidth/innerHeight` during render, which forced a layout pass on
every render of `DashboardView` and the zoom modals.

**Low-end device tier.** `AppProviders` adds `c2-low-end` to `<html>` when the
device reports both a low core count and low memory (`isLowEndDevice`,
`src/lib/motion/lowEndDevice.ts` — conservative, so capable phones are never
flagged). `globals.css` collapses transition/animation durations under that
class, including the `::view-transition-*` pseudo-element tree, and
`slideViewTransition` / `shouldUsePeriodSlide` stand the real period slide down
in JS (the pseudo-elements do not inherit the `html.c2-low-end *` rule). It is
applied after mount rather than baked into the motion tokens at module load, so
the server-rendered inline transition durations never mismatch at hydration.

**Tab-status subscriptions stay small.** `DashboardViewImpl` does not read
`useDashboardTabStatus()` itself: the mobile view-name line (`ViewNameLine`),
the compact desktop view trigger (`CompactViewButton`) and each rail tab
(`DashboardTab`, memoized inside `ViewTabStrip.tsx`) subscribe in their own
small components, so per-tab loading ticks and background preload writes never
re-render the whole dashboard view.

## 1.16 File index & related docs

| File                                                             | Role                                                                                                                                                                                                                                                                                                                          |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/loading/minHoldLoading.ts`                              | `useMinSkeletonHold` + `MIN_SKELETON_HOLD_MS`                                                                                                                                                                                                                                                                                 |
| `src/lib/loading/swapHeight.ts`                                  | Pure `recordSkeletonHeight` / `shouldAnimateSwapHeight` — never records an un-laid-out (0) skeleton height, so a `keepMounted` dialog's `display:none` opening frames can't collapse the modal before the one resize (§1.6.1)                                                                                                  |
| `src/lib/loading/contentEnter.ts`                                | `CONTENT_ENTER_CLASS` + `useContentEnter` (cold-mount fades only; in-place swaps use `CrossfadeSwap`)                                                                                                                                                                                                                         |
| `src/lib/loading/chunkReady.ts`                                  | `loadChunk`/`useChunkReady`/`preloadLazyBody` — lazy modal-chunk loads as a boolean so the chunk skeleton dissolves through `CrossfadeSwap` (§1.15.1)                                                                                                                                                                        |
| `src/components/LazyModal.tsx`                                   | The shared chrome + chunk-gate + crossfade composition for lazy modal bodies (§1.15.1)                                                                                                                                                                                                                                      |
| `src/lib/loading/useOpenQuery.ts`                                | Load-on-open state machine: render-phase reset, stale-response guard, terminal ready/error + `reload` (§1.6.3 of [`component-framework.md`](component-framework.md))                                                                                                                                                          |
| `src/components/ConfirmModal.tsx`                                | The shared small confirmation dialog (§1.6.1 of [`component-framework.md`](component-framework.md))                                                                                                                                                                                                                         |
| `src/components/InlineError.tsx`                                 | Inline dialog failure line + optional retry                                                                                                                                                                                                                                                                                  |
| `src/components/CrossfadeSwap.tsx`                               | The shared skeleton → content swap (retains the outgoing skeleton for one motion beat; `minHoldMs`, `mode="stack"/"overlay"`) — §1.6.1                                                                                                                                                                                        |
| `src/components/LoadingStatus.tsx`                               | Sr-only `role="status"` announcement included with every skeleton block (§1.4, [`accessibility.md`](accessibility.md) §1.3)                                                                                                                                                                                                   |
| `src/app/globals.css`                                            | `content-enter` / `c2-crossfade-*` / `agenda-slide-*` / `c2-page-in`/`c2-page-out` / `c2-grid-*` period-slide keyframes, `::view-transition-*` page + named-group rules, reduced-motion guard                                                                                                                                |
| `src/components/PageTransition.tsx`                              | Per-page `<ViewTransition>` wrapper (fade + rise on route change) — §1.14                                                                                                                                                                                                                                                     |
| `src/lib/ui/viewTransition.ts`                                   | Manual View-Transitions helper (`slideViewTransition`, `GRID_SLIDE_*`, `PARADE_SLIDE_*`, capability/reduced-motion/low-end probes) — §1.14.1                                                                                                                                                                                   |
| `src/lib/ui/periodSlide.ts`                                      | Pure `shouldUsePeriodSlide` gate (loading / low-end / heavy-grid-on-touch) for the real period cross-slide — §1.14.1                                                                                                                                                                                                           |
| `src/app/(protected)/**/page.tsx`                                | Each protected page renders its content through `PageTransition` (§1.14)                                                                                                                                                                                                                                                      |
| `src/app/(protected)/*/loading.tsx`                              | Route-level skeletons (16 segments)                                                                                                                                                                                                                                                                                           |
| `src/app/(protected)/dashboard/calendarSkeleton.tsx`             | The view grid skeletons (shared by route + in-page): `MonthGridSkeleton`, `WeekMatrixSkeleton`, `WeekGridSkeleton`, `AgendaListSkeleton`, `ScheduleGridSkeleton`                                                                                                                                          |
| `src/app/(protected)/dashboard/eventFormLayout.ts`               | Fixed wizard body-height tokens shared by `EventForm` and its lazy `EventFormSkeleton` fallback (§1.15)                                                                                                                                                                                                                       |
| `src/app/(protected)/dashboard/EventFormSkeleton.tsx`            | Lazy fallback for the code-split event wizard (§1.15)                                                                                                                                                                                                                                                                         |
| `src/components/FormModalSkeleton.tsx`                           | Generic modal skeleton — `dynamic` fallback and `CrossfadeSwap` skeleton for the lazy settings modal forms (§1.15/§1.15.1)                                                                                                                                                                                                    |
| `src/components/SettingsListChromeSkeleton.tsx`                  | Route-loading mirror of the settings list pages' search/action bar (§1.4)                                                                                                                                                                                                                                                     |
| `src/lib/motion/lowEndDevice.ts`                                 | Pure `isLowEndDevice` detection backing the `c2-low-end` motion tier (§1.15)                                                                                                                                                                                                                                                  |
| `src/components/quickLinkIconMap.tsx`                            | The 39-glyph quick-link icon set, loaded on first `QuickLinkIcon` mount (§1.15)                                                                                                                                                                                                                                               |
| `src/lib/ui/uiState.ts`                                          | `resolveDashboardView` — shared view resolution for page + route fallback                                                                                                                                                                                                                                                     |
| `src/app/(protected)/parade-state/paradeStateSkeleton.tsx`       | Parade row skeletons (shared)                                                                                                                                                                                                                                                                                                 |
| `src/app/(protected)/settings/audit-log/AuditLogRowSkeleton.tsx` | Audit row skeleton (shared)                                                                                                                                                                                                                                                                                                   |
| `src/app/(protected)/dashboard/DashboardView.tsx`                | Held loading, reveal fade, one-shot strips (`event`/`edit`/`refresh`/`share`), agenda slide, optimistic date-nav chrome (`shown*`, §1.9.2), per-tab load styling incl. the mobile name-line spinner (§1.13.2), optimistic tab switch + tab-URL prefetch (§1.10/§1.13.2), period cross-slide via `slidePeriod` (§1.14.1) with the WAAPI nudge as fallback/tab-switch animation (no forced reflow), failed-read grid panel + **Retry**, tap-time read arming (`armStepRead`) and the `markNavigationPending` watchdog (§1.9.3) |
| `src/app/(protected)/parade-state/ParadeStateView.tsx`           | Month-gated hold; day cross-slide via `slideDay` (§1.14.1); chevron intent prefetch of the adjacent day's RSC payload                                                                                                                                                                                                          |
| `src/components/AppShellShell.tsx`                               | Optimistic nav highlight (`tappedHref`) + `PendingDim`/`useLinkStatus` (§1.9.1); own-handler `HeaderRefreshButton` whose glyph spins while the header strip is up (§1.13)                                                                                                                                                     |
| `src/components/ActivityBar.tsx`                                 | `ActivityProvider` + split `useActivityControls` (stable `begin`/`end`) / `useActivityState` (`anyBusy`/`stripVisible`) contexts, `useReportActivity`, `useActivityRefresh`, `ActivityBar` (provider-owned 300 ms show delay + min hold, indeterminate strip, suppresses itself during the cold-start phases) — §1.13/§1.13.1 |
| `src/lib/ui/activity.ts`                                         | Pure activity refcount (`beginActivity`/`endActivity`/`isActivityBusy`), unit-tested; backs the provider so an unmounting reporter can't leak a key — §1.13                                                                                                                                                                   |
| `src/lib/async.ts`                                               | `mapWithConcurrency` + `withTimeout` (bounds the cold-start legs and the first dashboard read) — §1.13.1                                                                                                                                                                                                                      |
| `src/lib/ui/coldStart.ts`                                        | Pure readiness reducer (`coldStartReducer`), route allowlist + `coldStartRouteRequiresContent`, timing constants (MIN/MAX/dwell/check) — §1.13.1                                                                                                                                                                              |
| `src/components/ColdStartReady.tsx`                              | `ColdStartReadyProvider` + `useColdStartReady`/`useColdStartContent` + `ColdStartReadyBar` (amber → green once-per-launch) — §1.13.1                                                                                                                                                                                          |
| `src/lib/dashboard/snapshot.ts`                                  | Pure snapshot/request-key + IndexedDB-cache policy helpers incl. `tabLoadStates` (per-tab fresh/loading) — §1.13.2                                                                                                                                                                                                 |
| `src/lib/dashboard/navigation.ts`                                | Dashboard navigation decision: URL + held record → displayed tab/period, coverage/`isNavigating`, warm-record choice, fetch classification (`resolveDashboardNavigation`, `planDashboardSwitch`, `classifyDashboardFetch`, `gridMonthsCovered`, `shouldAdoptLateRead`); URL-authoritative presentation and late-read adoption — §1.10, §1.9.3                              |
| `src/lib/dashboardViews/views.ts`                                | Pure view vocabulary + `resolveActiveTab` (tab resolution) — §1.10                                                                                                                                                                                                                                                            |
| `src/components/EventHistoryModal.tsx`                           | Preview-first paint + background revalidate (reference implementation) — §1.18                                                                                                                                                                                                                                                |
| `src/lib/events/historyCache.ts`                                 | Intent-prefetch + in-flight-promise cache (session lifetime; cleared on sign-out) — §1.18                                                                                                                                                                                                                                     |
| `src/app/(protected)/my-events/MyEventsView.tsx`                 | Hover/press prefetch + passes the row trail as `preview` — §1.18; in-place range/page refetch — §1.8                                                                                                                                                                                                                          |
| `src/components/WaitOverlay.tsx`                                 | Shared wait overlay — `WaitOverlay` (delayed frosted card on a slow route's skeleton) + `RotatingWaitLines` (rotation core, bare under the cold-start headline) — §1.4.1                                                                                                                                                          |
| `src/lib/loading/waitCopy.ts`                                    | All wait-copy sets + modulo picker (unit-tested; drift-pinned to the launch shell's `#c2-boot-lines`) — §1.4.1                                                                                                                                                                                                                     |
| `src/app/(protected)/dashboard/DashboardScreen.tsx`              | Owns the snapshot, warm map, preload, per-tab `tabStatus`, and the optimistic `previewView`; first-load timeout + retryable error — §1.13.2                                                                                                                                                                                   |
| `next.config.ts`                                                 | `experimental.staleTimes.dynamic = 120` client-router reuse window (§1.10)                                                                                                                                                                                                                                                    |
| `src/app/(protected)/dashboard/page.tsx`                         | `?event=`/`?edit=`/`?refresh=` param validation                                                                                                                                                                                                                                                                               |

Related docs:

- [`accessibility.md`](accessibility.md) — the `LoadingStatus` skeleton
  announcement convention (§1.4) and the shell's live region.
- [`ui-state.md`](ui-state.md) — remembered UI state and the cookie the one-shot
  `?event=`/`?edit=` deep links read.
- [`events-cache.md`](events-cache.md) — what the loads load (the month cache)
  and the force-refresh mechanism.
- [`event-lifecycle.md`](event-lifecycle.md) — where the `?event=` / `?edit=`
  deep links come from (the notes' `Edit:` line, §1.4.2).
- `AGENTS.md` — the "Standard loading appearance" checklist (canonical rules).
- [`developer-guide.md`](developer-guide.md#112-related-docs) — documentation index.
- `progress-archive.md` — phase write-ups: 1.52/1.53 (stale-while-navigating grid,
  cold-load reveal), 1.58/1.59 (skeleton-only loading across the app), 1.64/1.65
  (agenda slide-in), 1.168 (the global activity bar).

## 1.17 Micro-motion polish

A set of small, purely presentational animations that make state changes read as
motion instead of hard cuts. All ride the `--c2-dur-*` tokens, sit inside
`prefers-reduced-motion: no-preference` guards (with matching reduce-block resets
where a transition is involved), and are neutered globally by the `c2-low-end`
tier (§1.15). None change layout logic — removing any of them is always safe.

- **Optimistic hand-off pop** (`c2-chip-settle` / `c2-chip-settle-agenda`): when
  a settled overlay op drops and the authoritative chip takes over, the incoming
  node is fresh (renderers key chips by event id), so the `renderEvent` hooks
  add the class to it for one replay of a fade + 0.94→1 scale (agenda rows only
  fade). The just-settled group ids are guarded render-phase state in
  `DashboardView` and passed to `WeekMatrixView` as a prop — see
  [`optimistic-mutations.md`](optimistic-mutations.md) §1.3.
- **Count badge tick** (`c2-badge-tick`): count pills whose value changes
  remount (the React nodes are keyed by the count — nav pills, filter badge,
  pinned ticker chips) and replay a 0.72→1.06→1 scale pop, so a live breach/
  overlap count change is visible before the aria-label updates.
- **Settings tab amber pill** (`c2-settings-tabs [data-active]`): the active
  settings tab carries an amber-tinted pill that pops in on the newly active
  tab while the outgoing tab's fades out — the tab flip (a route navigation,
  §1.14) now animates its chrome too, not just the content crossfade.
- **Banner height reflow**: the AppShell header element carries a `height`
  transition, so a re-wrapped announcement banner grows the header smoothly
  instead of snapping. The banner custom properties are NOT `@property`-
  registered — Next 16's CSS pipeline can't parse the at-rule (build fails) —
  so var-derived consumers still recompute instantly (see
  [`announcement-banner.md`](announcement-banner.md) §1.3.2).
- **Empty-state reveal** (`c2-empty-state`): the shared `EmptyState` block fades
  - rises in on mount with the icon a beat behind, so empty panels read as
    arriving rather than switching on.
- **Portaled chrome has no mount entrance.** The FAB cluster and the mobile
  control pill used to pop/rise in on first paint (`c2-fab-enter` /
  `c2-glass-enter`); both were removed when those portaled surfaces became named
  view-transition groups (§1.14) — a route transition captures the element on
  its first frame, so a running entrance is snapshotted transparent. They now
  ride the route transition like the header/footer. `c2-glass-enter` survives
  only for the Settings → Feature Flags motion preview.
- **Glass control colour cross-fade**: `.c2-glass-fab` / `.c2-glass-btn` carry a
  `background-color` transition, so hover/active states and the frosted↔
  accent/brand/teal tint swaps ramp instead of cutting (the tint modifiers only
  set `background`, so the base transition rides them).
- **Attendance mode-bar exit** (`.c2-attendance-bar-closing`): the Parade State
  attendance mode bar (mobile floating bar) no longer plays a mount entrance —
  it is a named view-transition group held above the page groups (§1.14). On
  exit `exitAttendance` holds it mounted for the closing transition (the shared
  `c2-toast` closing pattern) so it slides back down before it unmounts.
- **Attendance toggle icon swap** (`c2-icon-swap`): the Parade pill's toggle
  icon is keyed by the mode, so it remounts and replays a fade + scale-in while
  the circle's tint cross-fades (above).
- **Load-spinner fade** (`.c2-fade-in`): the amber load spinner fades in instead
  of snapping (§1.13.2).
- **Rail-edge dissolve** (`.c2-rail-edge`): the bottom-nav rail's gradient fade
  - chevron dissolves when the rail reaches that extreme instead of snapping
    out of the layout (still `pointer-events: none`).

## 1.18 Preview-first paint & intent prefetch

The skeleton rules (§1.3–§1.6) make a _cold_ load read well. This pattern makes
the load **not happen where the user can see it**: when a detail surface is
opened from a list that already displays the data, the user should never wait
on a round-trip they didn't need. It is the read-side sibling of optimistic
mutations ([`optimistic-mutations.md`](optimistic-mutations.md)) — the same
idea (paint the answer first, reconcile after) applied to reads instead of
writes. Reference implementation: the event history modal
([`event-history.md`](event-history.md) §1.3) — `EventHistoryModal` +
`src/lib/events/historyCache.ts`.

```mermaid
sequenceDiagram
    participant U as User
    participant L as List row
    participant C as historyCache (session Map)
    participant D as Detail surface
    participant S as Server action
    U->>L: hover / press (intent)
    L->>C: prefetch(id) — warm the fetch early
    U->>L: tap
    L->>D: open with the row's own data as preview
    D->>U: instant: real headers/badges/rows (preview, not skeleton)
    D->>C: get(id) — usually already resolved
    C-->>D: real rows → complete/expandable
    D->>S: fresh fetch (background revalidate)
    S-->>D: swap in silently (shape-identical)
```

Four ingredients, all required for the swap to feel like nothing happened:

1. **Preview** — the caller passes the row's already-on-screen data into the
   detail surface, which paints it immediately: real title, badges, and entry
   rows — never a skeleton for data that is already in memory. The skeleton
   stays only for the cold no-preview path (e.g. the dashboard History button,
   which has no trail but still passes the event `title` for an instant
   header).
2. **Shape-identical swap** — preview and final render must come from the
   _same pure builder_ (here `buildChangeTrail` / `buildHistoryEntries` share
   one collapse loop), so the fetched rows swap in with identical headers and
   zero reflow. If the two shapes can drift, the swap visibly jumps and the
   pattern is worse than a skeleton.
3. **Intent prefetch** — warm the fetch on `onMouseEnter` + `onPointerDown`
   (not just click), caching the **in-flight promise** in a session-lifetime
   `Map` keyed by id, so hover→tap dedupes to one request. Evict rejected
   promises so a later open retries, and clear the whole map on sign-out so the
   next account on the tab never paints the previous user's data.
4. **Silent revalidate** — always fetch fresh in the background and swap in;
   the preview is a paint, not a cache. Missing data renders as _shaped
   absence_ (the history preview's entries carry no disclosure affordance
   until their diffs arrive) — never fake or placeholder values. A failed
   fetch is only surfaced when there is no preview on screen.

**When to use it:** a detail surface (modal/panel) opened from a list that
already carries a summary of the same data, where the full read is a separate
round-trip. **When not to:** the first paint of a route (nothing to preview —
use `loading.tsx` + the §1.3 sequence); reads already served from the server
cache ([`events-cache.md`](events-cache.md)) or a local snapshot (below) —
those _are_ the fast path; and tiny payloads where a prefetch costs more than
the fetch.

Siblings of the same idea elsewhere in the app:

| Surface               | Preview                                                                                                                                                                         | Prefetch                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Dashboard first paint | last IndexedDB snapshot paints instantly, revalidation swaps in ([`pwa-offline.md`](pwa-offline.md) §1.11/§1.18)                                                                | —                                                                                       |
| Dashboard tab switch  | `previewView` paints the warm tab during the RSC round-trip (§1.10, §1.13.2)                                                                                                    | the tab's URL is `router.prefetch`ed and its view kind warms, both on hover/focus/press |
| Event search          | dialog chrome always mounted while the body chunk idle-preloads only when recent searches exist + near-signal `preloadEventSearchBody()` ([`event-search.md`](event-search.md)) | body chunk                                                                              |
| History modal         | the tapped row's inline trail as `preview`                                                                                                                                      | hover/press `prefetchEventHistory`                                                      |
