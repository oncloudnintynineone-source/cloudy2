# 1. Desktop responsive layout

Cloudy2 started as a strictly mobile-first app (bottom nav, card lists, floating
modals). It now also presents a purpose-built layout for wide screens: at Mantine's
`lg` breakpoint (**640px = 40em** — the width of an unfolded foldable's inner
screen) and above the shell gains a left sidebar, pages
center in a bounded container, data-dense lists become tables, card lists flow into
multi-column grids, and modals/forms widen. Below `lg` **nothing changes** — the
mobile layout is byte-for-byte the same code path. Between 640 and 799px the
sidebar auto-collapses to the 64px icon rail (see [1.2](#12-app-shell-sidebar--collapsed-bottom-nav)).

On the **other end**, very small form-factor phones (≤ 360px — iPhone SE 1st gen,
Galaxy Fold cover, small Androids) get a **compact tier**: the fixed-width chrome
that overflows at that width (header button row, bottom-nav text labels, `sm`
modals) renders tighter variants. See [1.10 Compact tier](#110-compact-tier).

## Table of contents

- [1.1 Breakpoint & detection](#11-breakpoint--detection)
- [1.2 App shell (sidebar + collapsed bottom nav)](#12-app-shell-sidebar--collapsed-bottom-nav)
- [1.3 Layout scaffolding (globals.css)](#13-layout-scaffolding-globalscss)
- [1.4 Dashboard](#14-dashboard)
- [1.5 Settings](#15-settings)
- [1.6 Parade State & Contacts](#16-parade-state--contacts)
- [1.7 Modal sizes](#17-modal-sizes)
- [1.8 Login & PWA](#18-login--pwa)
- [1.9 File index](#19-file-index)
- [1.10 Compact tier](#110-compact-tier)
- [1.11 Control scaling floors](#111-control-scaling-floors)
- [1.12 Related docs](#112-related-docs)

## 1.1 Breakpoint & detection

One breakpoint governs the **shell**: Mantine `lg`, pinned to **640px** via a
theme override (`src/lib/theme.ts` sets `breakpoints.lg` to `"40em"`, matching
the CSS block). Mantine's default `lg` is 75em (1200px); without the override
the JS `isDesktop` query, the `visibleFrom="lg"` props, and the `40em` CSS
would drift apart. The override makes every `lg:` reference mean 640px.
A second JS-only query, `DESKTOP_WIDE_MEDIA_QUERY` (`(min-width: 50em)`, 800px),
marks the band where the full 240px sidebar replaces the auto-collapsed icon
rail. The card grid (`ParadeStateView`) keeps an **earlier**
`36em` (576px) breakpoint; with the shell now switching at 40em it only covers
the 576–639px mobile band (where two 300px columns don't actually fit yet) and
is kept as harmless insurance for future breakpoint moves.

| Medium            | Where                 | Usage                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CSS               | `src/app/globals.css` | `@media (min-width: 36em)` (576px: card-grid ≥300px, vestigial) + `@media (min-width: 40em)` block (40em = 640px at the default 16px root: shell + card-grid ≥320px)                                                                                                                                                                                                                                          |
| Theme             | `src/lib/theme.ts`    | `breakpoints.lg: "40em"` — aligns Mantine's `lg` with the CSS (`xs` is 36em; note `lg` now sits _below_ `sm` = 48em, so prefer `lg:` and don't mix `sm:`/`md:` in one responsive prop). `NARROW_MEDIA_QUERY` (`(max-width: 22.5em)`, 360px) is the compact-tier query — deliberately **not** a Mantine breakpoint, because responsive props like `{ base: … }` use min-width keys and can't express "below X" |
| Client components | `@mantine/hooks`      | `const theme = useMantineTheme(); const isDesktop = useMediaQuery(\`(min-width: ${theme.breakpoints.lg})\`)`(do **not** append`px`—`theme.breakpoints.lg`is an em string);`const isNarrow = useMediaQuery(NARROW_MEDIA_QUERY)`for the compact tier;`DESKTOP_WIDE_MEDIA_QUERY` for the ≥ 800px full-sidebar band                                                                                               |
| Mantine props     | core                  | `visibleFrom="lg"` / `hiddenFrom="lg"` (note: v9 has no `hiddenDown`/`visibleDown`), responsive props like `maw={{ base: 380, lg: 440 }}`, `Grid.Col span={{ base: 12, lg: 6 }}`                                                                                                                                                                                                                              |

Server components do not need the flag: they render both variants and let the
CSS/`visibleFrom`/`hiddenFrom` props decide.

```mermaid
flowchart LR
 A[Viewport width] --> B{≥ 576px?}
 B -- no --> B0{≤ 360px?}
 B0 -- yes --> C0[Compact tier<br/>header/nav/modals tighten]
 B0 -- no --> C[Mobile single-column<br/>bottom nav · card lists · sm modals]
 B -- yes --> B2{≥ 640px?}
 B2 -- no --> C2[Mid-width band<br/>bottom nav · card-grid]
 B2 -- yes --> D[Desktop layout]
 D --> D2{≥ 800px?}
 D2 -- no --> E2[Sidebar auto-collapsed<br/>64px icon rail]
 D2 -- yes --> E[Left sidebar 240px, minimizes to a 64px icon rail<br/>bottom nav collapsed]
 D --> F[PageContainer ≤ 1200px]
 D --> G[Tables / 320px card-grid<br/>md-lg modals · 2-col forms]
```

## 1.2 App shell (sidebar + collapsed bottom nav)

`src/components/AppShellShell.tsx` (client) renders the whole authenticated shell:

- **Navbar** — `AppShell navbar={{ width: collapsed ? 64 : 240, breakpoint: "lg",
collapsed: { mobile: true } }}`: appears at `lg` with a **three-zone column**
  (`src/components/ShellSidebar/SidebarNav.tsx`) built from the same `items`
  array the mobile footer renders (`NavItem` constants in `AppShellShell.tsx`):
  grouped primary nav → utility row (Settings for admins) → account row
  (`UserMenu variant="sidebar"`). Only the primary
  groups scroll (`.c2-side__scroll`); the utility row and the account row stay
  pinned, so a short window never clips a destination. The column deliberately
  holds **no brand and no search trigger** (both removed in 1.456): the shell's
  identity lives on `/login`, the launch shell and `WaitOverlay`, and the
  header's top-right `Search events` button is the one desktop search entry.
  - **Grouped, labelled navigation** — the information architecture is pure and
    unit-tested (`src/lib/ui/sidebarNav.ts`: `SIDEBAR_GROUP_LABELS`,
    `SIDEBAR_GROUP_ORDER`, `ZONE_BY_HREF`, `buildSidebarSections`), mirroring the
    Settings tab strip's labelled groups: **Workspace** (Calendar, Parade State,
    Contacts) and **My work** (Double Booking, My Events, KAH Status), with
    Settings in the utility row. Each group label is an uppercase micro-label
    that is `aria-hidden` — the list under it is a real `<ul aria-label="…">`, so
    the grouping reaches assistive tech once, not twice. Items keep
    `aria-current="page"`, and the KAH entry still reveals its breach badge
    asynchronously. The utility row renders only when it has an entry, so a
    non-admin's column is nav + account with no orphaned hairline.
  - **Row states** — the active row is deliberately **three** signals: a tinted
    fill, semibold text, and a 3px accent bar (`.c2-side-item::before`), because
    fill + accent colour alone is colour-only state (WCAG 1.4.1) and vanishes in
    greyscale. Hover is a light fill; keyboard focus is a 2px ring drawn
    **outside** the fill so it can never be mistaken for "current page".
- **Collapsible rail (desktop only)** — a labelled icon button **hanging as a
  36px drawer handle on the divider between the column and the content** (the
  1.457 disc sat at the column's own centre; 1.459 moved it onto the seam —
  `position: absolute; top: 50%; right: 0; transform: translate(50%, -50%)`
  against `.c2-side`, so it straddles the navbar's own border and rides the
  divider every frame while the width animates — no JS; nothing clips it, as
  Mantine's AppShell navbar sets no `overflow`, and the navbar's z-index paints
  it above the main content; below `lg` it is hidden with the column, since a
  handle that hangs past the navbar's edge would otherwise peek at the screen's
  left edge while the navbar is parked off-canvas), `IconLayoutSidebarLeftCollapse`/`IconLayoutSidebarLeftExpand`,
  `aria-label="Collapse sidebar (Ctrl+B)"` / `"Expand …"` with `aria-expanded`;
  the modifier glyph follows the platform; the `Tooltip` rides the rail items'
  right side) minimizes the sidebar to a 64px
  **icon-only rail**. The handle is about the column, not about a destination,
  so it belongs to no zone — and it wears its own opaque surface, border and
  shadow because it floats over the content's left edge; centred on the seam it
  never sits over a nav row. The shell also binds `mod+B`
  (`useHotkeys`) so the state is
  reachable without aiming at one 36px control. Collapsing **prints the same
  tree** rather than swapping components: labels leave the DOM (never fade to zero
  width, so a row can never wrap mid-animation), rows become 40px squares whose
  names arrive on a right-side `Tooltip` while `aria-label`/`aria-current` stay
  put, and the group structure survives as clusters split by a hairline
  (`.c2-side__sep`) instead of a flat icon column. The first cluster then starts
  straight from the column's own top padding — there is no longer a search box
  above it to keep a gap from.
  The `AppShell` `navbar.width` drops 240 → 64, which Mantine re-emits into the
  `--app-shell-navbar-width`/`-offset` CSS vars every render, so the main area's
  padding follows. The resize animates: the navbar gets an inline
  `transitionProperty: "transform, top, height, width"` (Mantine animates
  transform/top/height by itself; the main area already transitions its padding).
  The state is **remembered per device** in the `cloudy2.ui` cookie as
  `sidebarCollapsed` (see [ui-state.md](ui-state.md)): the (protected) layout
  reads it from the cookie before first paint and passes it to the shell as the
  initial state (the server renders exactly what was remembered — no client
  restore, no flash, no hydration mismatch), and a `useEffect` converges the
  cookie on every toggle. The rail never affects < `lg` (the navbar is hidden
  there by Mantine's `collapsed.mobile`).
  - **Auto-collapse in the foldable band:** entering the 640–799px band
    (`isDesktop && !isDesktopWide`, `DESKTOP_WIDE_MEDIA_QUERY` = 800px)
    one-shot sets `collapsed = true`, since 240px of full sidebar would eat a
    third of a 640px viewport. The effect only fires on _entry_ into the band,
    so a manual expand inside it survives until the next entry (resize across
    800px and back, or a fresh load in the band); above 800px the remembered
    cookie state rules untouched.
- **Footer** — `footer={{ height: `${BOTTOM_NAV_HEIGHT}px`, collapsed: isDesktop }}`:
  the bottom nav stays for mobile; at `lg` it collapses off-screen and its layout
  offset drops to 0 (Mantine's `collapsed` footer behavior), so the FAB clearance
  below it no longer applies. A collapsed footer is only _translated_ off-screen,
  so its measured height is still 56px — the iOS/Android **PWA-standalone
  viewport sync** (`AppShellShell`, `--app-shell-vh` effect) must therefore skip
  writing `--app-shell-footer-offset` when `isDesktop` (an inline custom property
  on the shell root beats Mantine's `:root { …: 0px !important }` for all
  descendants — the old unconditional write left the navbar 56px short of the
  viewport bottom and padded Main's bottom by the same amount on installed PWAs
  at desktop width). The effect uses the resolved shell height (iOS: visual
  viewport; Android/foldables: `max(layout, visual)` so a transient mid-fold
  value cannot shorten the shell), exposes the layout-vs-visual difference as
  `--app-shell-visual-bottom-gap`, re-syncs after the fold settles (250/600/1200
  ms + a `documentElement` observer), and adds the JS-detected
  `app-shell-standalone` class that gates the standalone CSS; see
  [docs/pwa-offline.md](pwa-offline.md) §1.19.
  - **Scrolling rail (locked `tight`):** the mobile footer is always
    the scrolling rail — every destination is a fixed-size tile in the bar
    itself (one tap to reach any page), in the fixed original nav order
    (`RAIL_ORDER` in `src/lib/bottomNav.ts`). The locked variant picks the
    **fixed tile width** (`RAIL_TILE_WIDTHS` in `src/lib/bottomNav.ts`):
    `tight` = 72px (the other widths remain in code for a future experiment).
    Tiles
    never grow or shrink (`flex: 0 0 Wpx`), so wider viewports simply reveal
    **more** tiles; the overflow scrolls behind edge gradient fades with
    decorative `RailEdgeControl` chevrons (`c2-rail-nudge` one-time hint): the
    control is `pointer-events: none` (taps pass through to the clipped tile)
    and dissolves (`.c2-rail-edge`, an opacity transition) on a side once the
    rail reaches that extreme — panning is by touch swipe, re-measured via
    `scrollend`/`pointerup` on the rail element.
    The bar's height never changes, so every footer offset stays intact.
- `isDesktop` comes from `useMediaQuery` (see 1.1); it drives the footer's
  `collapsed` prop and the standalone-sync footer-offset guard — the navbar
  collapse is Mantine's own `breakpoint`.
- **Compact tier (`isNarrow`)** — at ≤ 360px the header gutters tighten and
  the bottom nav drops its per-item text labels to icons only (each button
  keeps `aria-label={item.label}`). The header's pinned-events ticker keeps
  rotating at this width (the logo it replaced is gone, so the pill fits) —
  its max-width caps it in CSS. This is the JS half of the compact tier; the
  `NARROW_MEDIA_QUERY` hook sits next to `isDesktop` in `AppShellShell`.
- The shell root carries `className="app-shell-root"`, the hook for the floating
  offset variable (1.3).

## 1.3 Layout scaffolding (globals.css)

Pure-CSS switches live in `@media (min-width: 36em)` (card-grid early grid)
and `@media (min-width: 40em)` (desktop shell) blocks in
`src/app/globals.css`, plus a few base classes:

| Class / var                                                            | Mobile `< 36em`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Mid `36em – 40em`                                                                                                                                   | At `lg` `≥ 40em`                                                                                                                                                                                                                                                                       | Consumed by                                                                                                                                                                                                         |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.app-shell-root` → `--app-floating-bottom-offset`                     | `calc(56px + env(safe-area-inset-bottom) + 16px)` (clears bottom nav)                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | same                                                                                                                                                | `16px`                                                                                                                                                                                                                                                                                 | `FloatingToolbar` default `bottomOffset`                                                                                                                                                                            |
| `.settings-page-pad` → `--settings-fab-bottom` + `padding-bottom`      | `calc(108px + env(safe-area-inset-bottom) + 16px)` (clears bottom nav + settings tab bar)                                                                                                                                                                                                                                                                                                                                                                                                                                               | same                                                                                                                                                | `16px`                                                                                                                                                                                                                                                                                 | `SettingsShell` wrapper; the four remaining settings FAB pages pass it to `FloatingToolbar`                                                                                                                         |
| `.settings-pill-page-pad`                                              | `calc(var(--settings-fab-bottom) + var(--c2-settings-pill-height, 58px) + 12px)` (clears the settings list control pill; the var is the pill's **measured** height — its circle strip wraps to a second row on narrow phones — and the 58px default is the one-row height)                                                                                                                                                                                                                                                              | same                                                                                                                                                | `var(--mantine-spacing-xl)`                                                                                                                                                                                                                                                            | settings list pages (`UserTable`, `DepartmentTable`, `EventTypeTable`)                                                                                                                                              |
| `.app-shell-root` → `--app-shell-header-offset`                        | `calc(env(safe-area-inset-top) + 56px + var(--app-banner-height))` (declared unconditionally — the AppShell header is fixed at every width and this mirrors its `height` prop exactly; consumers that want desktop-only stickiness gate in JS)                                                                                                                                                                                                                                                                                          | same                                                                                                                                                | same                                                                                                                                                                                                                                                                                   | `AppShell` navbar `top`; `SettingsTabs` sticky row (JS-gated to `lg`+); the dashboard's sticky tabs+date-nav chrome block and Week (D) day-header strip (sticky at all widths); the Week (H) view's day-label strip |
| `.app-shell-root > nav` (at `lg`+)                                     | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | —                                                                                                                                                   | `height: auto; bottom: var(--app-shell-visual-bottom-gap, 0px)` — the sidebar spans header-offset → viewport bottom instead of relying on Mantine's `100dvh - offset` height, so a banner toggle can't leave a bottom gap (installed-PWA safe; the gap var stays 0 outside standalone) | `AppShell.Navbar`                                                                                                                                                                                                   |
| `.app-shell-root > footer` + `--app-shell-footer-offset` (mobile only) | Chrome edge-to-edge fast path: `height: calc(56px + var(--c2-safe-area-max-bottom))`, `padding-bottom: var(--c2-safe-area-max-bottom)`, `bottom: calc(env(safe-area-inset-bottom) - var(--c2-safe-area-max-bottom))`; overridden on iOS/WebKit (`@supports (-webkit-touch-callout: none) and (font: -apple-system-body)`) to the plain live-inset box + `bottom: 0`, and in standalone re-pinned to the visual bottom via `--app-shell-visual-bottom-gap`; offset re-declared as `56px + env(safe-area-inset-bottom)` (minus immersive) | same                                                                                                                                                | untouched (footer collapsed; desktop insets 0)                                                                                                                                                                                                                                         | `AppShell.Footer`; AppShell main padding. See [docs/pwa-offline.md](pwa-offline.md) §1.19                                                                                                                           |
| `.page-container`                                                      | full width                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | full width                                                                                                                                          | `max-width: 1200px; margin-inline: auto`                                                                                                                                                                                                                                               | `PageContainer` component                                                                                                                                                                                           |
| `.card-grid`                                                           | `1fr` single column                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `repeat(auto-fill, minmax(300px, 1fr))` — still bottom-nav, 2 columns only from ~644px (in practice the band is too narrow, so it renders 1 column) | `repeat(auto-fill, minmax(320px, 1fr))`                                                                                                                                                                                                                                                | `ParadeStateView`, `UserTable`, `DepartmentTable`, `EventTypeTable` (Contacts grids its rows instead, §1.6)                                                                                                         |

`PageContainer` (`src/components/PageContainer.tsx`) is the thin wrapper
(`<Box className="page-container">`) that data pages apply to their root so
content centers without touching each page's internals.

The old fixed pixel offsets (`BOTTOM_NAV_FLOATING_OFFSET`,
`SETTINGS_TAB_BAR_OFFSET` / `settingsTabBar.ts`) were deleted — the CSS variables
above replace them, so a FAB's clearance now re-resolves automatically at the
breakpoint.

`FloatingToolbar`'s portaled Affix root carries `c2-fab-cluster`; each glass
`FloatingActionButton` names its own view-transition group (`c2-fab-1…4` in
`globals.css`) so a route transition holds the cluster above the page groups
instead of painting the outgoing page over it (see
[`loading-transitions.md`](loading-transitions.md) §1.14). The names ride the
glass controls themselves, never the Affix/Group wrapper: a named ancestor
becomes a backdrop root and breaks the control's frost. The cluster's staggered
mount entrance was removed — a named group is captured on its first frame,
where a running entrance is still transparent.

## 1.4 Dashboard

`DashboardView.tsx` owns the desktop differences for the calendar tabs (all
gated on `isDesktop`):

| Element                                                                                                 | Mobile                                                              | At `lg`                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Sticky chrome rows (view tabs + date-nav)                                                               | thin name strip + floating bottom pill                              | **one row** at every `lg`+ width, in one of two shapes picked by the `desktopChrome` feature flag: the **view rail** (saved views · period label · Today · ‹ › · New event · Quick links · filter · date) where the row is wide enough to hold it, or the **compact navigator** (a view-trigger slab + the two saturated actions) — New event / Quick links go icon-only only in the narrow 640-799px band — see below |
| Schedule views' resource/group label widths (`--resources-day-view-*` / `--resources-week-view-*` vars) | `3rem` / `1.5rem`                                                   | `6rem` / `3.5rem` — shortnames get room to stop ellipsizing                                                                                                                                                                                                                                                                    |
| Week (H) timeline slot width (`--resources-week-view-slot-width`)                                       | Mantine default (`calc(3.75rem * var(--mantine-scale))`, 60px/hour) | `calc(4.5rem * var(--mantine-scale))` (72px/hour)                                                                                                                                                                                                                                                                              |
| Day timeline slot width (`--resources-day-view-slot-width`)                                             | Mantine default (`calc(5rem * var(--mantine-scale))`, 80px/hour)    | same — both slot widths are then multiplied by the shared **timeline zoom** level (0.25–6, default 1; see [`dashboard-views.md`](dashboard-views.md#17-timeline-and-column-zoom-day-week-h-week-d-and-week-grid))                                                                                                              |
| Week (D) matrix label columns                                                                           | `MOBILE_LABEL_WIDTH` 3rem / group 1.5rem                            | `DESKTOP_LABEL_WIDTH` 5rem / group 2.5rem (header spacers, sticky row labels, `contentMinWidth`, `labelLeft`)                                                                                                                                                                                                                  |
| Month view `maxEventsPerDay`                                                                            | **1–4, solved from the month's busiest day** (`naturalMonthChipCount`) | **1–8, fitted** — `monthFitChipCount` at a 15px slot minimum, ceiling 8 (see [`dashboard-views.md`](dashboard-views.md) §1.8.1/§1.8.2)                                                                                                                                                                                       |
| "New event"                                                                                             | FAB only                                                            | FAB **hidden** (`hiddenFrom="lg"`) — replaced by a `Button visibleFrom="lg"` in the header row beside the ⋮ menu                                                                                                                                                                                                               |
| Agenda day / event form / detail / filter / date-picker modals                                          | `sm`                                                                | `md` (see 1.7)                                                                                                                                                                                                                                                                                                                 |

**Month view shows adjacent-month days with their events (every width):**
`MonthView` renders dimmed outside days with no consistent-weeks padding
(`consistentWeeks={false}` — the natural 4–6 week grid, never a full trailing
week pulled in from the next month), and the page range-reads the months the
grid actually displays — `monthGridMonths()` (`src/lib/events/datetime.ts`), the
Monday on/before the 1st through the last rendered week (2-3 months, via
`fetchRangeEvents`) — so the dimmed cells carry their events and multi-day
events spanning a month boundary render as one bar across them. The loading
skeleton matches the natural shape via `monthGridRows()`.

**Sticky chrome & pinned view headers (every width):** the dashboard pins its
chrome as **frosted-glass sticky boxes** (background bled corner-to-corner
via negative `margin-inline` + matching `padding-inline`, compact 36px controls)
so the period label, filter and date buttons stay
reachable while any view's grid scrolls — on phones too, where losing them
mid-scroll was the old default. At `lg`+ ONE box pins at the top
(`top: var(--app-shell-header-offset)`, bottom divider) holding **a single row**
at every desktop width — the second row of chrome is gone. Which shape that row
takes is the `desktopChrome` feature flag ([`feature-flags.md`](feature-flags.md)
§1.2), and below 800px it is the compact shape either way:

- **View rail** (`rail`, default, and only where the row is wide enough): the
  saved views sit in the same row as the date they belong to —
  `[ rail │ period label · Today · ‹ › · New event · Quick links · filter · date ]`.
  The rail is the row's only flexible element, so it pans behind the shared
  `RailEdgeControl` edge fades when views overflow it — with a plateau fade, so
  the clipped label dissolves *under* the chevron instead of colliding with it —
  and the ⌄ view-list chevron sits outside the scroller. Each tab is only as wide
  as its own icon + name: the per-tab drag handle and ⋮ menu are hover-revealed
  **overlays** on the tab's edges rather than reserved space in the flow (touch,
  which cannot hover, keeps them in the flow), and a vertical mouse wheel pans the
  rail instead of scrolling the calendar beneath it.
- **Compact navigator** (`compact`, and the fallback wherever a rail has no
  room): the row is laid out as two groups. A frosted **navigator slab**
  (`.c2-compact-cluster`, a **squircle**: 40px tall, 12px radius) holds the active
  view's kind icon + name + chevron (opening the same dropdown the mobile view menu
  uses), the period label with the **grouped `[‹][›]` pair immediately after it**,
  and the filter/date controls, with hairline dividers between sections; its 36px
  controls are ghost (`.c2-compact-control`) with a nested 10px radius, so only the
  slab carries the surface. The **New event / Quick links** actions sit outside it,
  right-aligned, at the same 40px height and 12px squircle, fully saturated (solid
  brand blue / amber); they run icon-only squircles in the 640–799px band, where
  the sidebar is already the 64px icon rail and only ~544px of content width is
  left.

The rail's extra condition is **measured, not inferred**: the row element's own
`offsetWidth` (read in a `ResizeObserver` that a **callback ref** keeps bound to
the live row — the row mounts with the chrome, not with the view, so an
`observe(ref.current)` inside the measurement effect could bind to nothing and
never re-bind — and applied in `useLayoutEffect`, so the swap lands before paint)
must reach `RAIL_MIN_ROW_PX` (**999px**, derived from measured parts rather than
guessed). Between there and `RAIL_LABEL_ACTIONS_ROW_PX` (**1179px**) the rail
renders with New event / Quick links as **36px icon squares**, which is exactly
what buys it the strip; above the second threshold their labels come back. In
window terms, with the 240px sidebar open, that is ≈1271px (rail) and ≈1451px
(labels) — or ≈1095px / ≈1275px with the sidebar collapsed to the icon rail:

| Row | Window (sidebar 240 / 64) | Shape | Primary actions |
| --- | --- | --- | --- |
| < 999px | < 1271 / < 1095 | compact navigator | labelled 40px, icon squares below an 800px window |
| 999–1178px | 1271–1450 / 1095–1274 | rail | 36px icon squares |
| ≥ 1179px | ≥ 1451 / ≥ 1275 | rail | labelled "New event" / "Quick links" |

At the first threshold the strip is ~370px of tabs and never less; at the second
it is ~371px again after the labels take their room back, so neither step can
starve the views. Measuring the row instead of the
viewport folds the user-collapsible sidebar into the decision for free, and
because the row fills its container in both shapes, swapping a rail for a slab
can never change what the measurement says — no feedback loop. Like
`isNarrowDesktop`, the choice is width-driven only, so it cannot flip as months
are paged. The **height trigger this replaces is deleted, not parked**: a short
viewport is not a reason to fold the views away, because the single-row shapes
already save the whole row at every height — the projection it needed (a fixed
wide-chrome budget over the worst-case six-row month, `compactDesktopForHeight`
in a module of its own) existed only to stop that trigger from oscillating with
its own height, and with the trigger gone the machinery goes with it. Either
shape leaves the box ~50px tall instead of ~104px, `topChromeHeight` (measured on
the box) simply reflects it, and below `lg` the mobile recipe is untouched.
**Below `lg`
the chrome splits**: a
thin **view-name strip stays pinned at the top** under the header, and the
date controls move to **two floating rows at the bottom** (thumb-zone reach):
a frosted **control pill** (`.c2-control-pill`, an Affix inset **16px from the
viewport edges**) bottom-most with the period label left + circular
filter/date/view-menu/fullscreen buttons right, and above it the
**right-anchored FAB row** — the `[< | >]` **step pill** (`.c2-period-pill`,
sized by its 56px chevron circles), the **Quick-links circle button**
(solid amber `c2-glass-fab--accent-solid`), and the **New-event circle button**
(solid brand-blue `c2-glass-fab--brand-solid`, like the lg nav-row button), both
56px circles — the whole row is one height (`dashboard-views.md` §1.1).
Below `lg` the tab strip row is **dropped** (a full row of chrome) and the pill
instead **carries the compact four-squares view-menu button** (the mobile view
menu, [`dashboard-views.md`](dashboard-views.md) §1.1).
The top box renders at `zIndex: 50`, above every
layer `@mantine/schedule` stacks internally (sticky-left columns reach
z-index 12-13, scrollbars 20), so grid content sliding beneath never paints
over it. The top strip's and the pill's heights are measured with a
`ResizeObserver` (pre-first-paint + on resize, plus a rAF re-read on
`window`/`visualViewport` resize and orientation change): `topChromeHeight` (the full
chrome at `lg`+, the name strip below `lg`) docks every view header via
`top: calc(var(--app-shell-header-offset) + <topChromeHeight>px)`, while
`bottomChromeHeight` (0 at `lg`+) feeds the page pads so the last row clears
the pill + FAB stack (the bounded grids run flush to the bottom nav):

- **Week (D)** day header (`WeekMatrixView`, prop `chromeOffset`) — already
  sticky, now correctly docked below both chrome rows.
- **Week (H)** day-label strip (`WeekDayLabelStrip`, zIndex 45) — sticky with the
  same docking formula; its horizontal pan tracking (`weekDayIndex`) is
  unchanged.
- **Day/Week (H) hour rulers** (`TimeRulerStrip`, zIndex 45) — the library's own
  time-labels rows are hidden and replaced by a pinned strip of compact hourly
  labels whose inner track translates by `-scrollLeft` via direct DOM
  transforms (same mechanics as Week (D)'s header). The measured slot width
  comes from probing each view's `--resources-*-view-slot-width` CSS var; both
  views' `scrollAreaProps.viewportRef` lets a layout effect re-sync the track
  after mounts/loads, since the libraries' `startScrollTime` /
  `startScrollDateTime` effects reposition the grid without a scroll event.
  (Side fix: Week (H) now passes the supported `startScrollDateTime` instead of a
  bogus `startScrollPosition: {y}` prop that was silently ignored.) The anchor
  is dynamic: the Day view uses the current time when its date is today, the
  Week (H) view uses `{today} {now}` when the shown week contains today — both fall
  back to 07:00 / Monday 07:00 otherwise (`DashboardView`:
  `currentScrollTime`).

The **Month weekday-initials row** is replaced by a pinned `MonthWeekdayStrip`
(like the Week (H) day-label strip): Mantine's own row lives inside `MonthView`'s
content-height `ScrollArea` and scrolls away with the page, so the view passes
`withWeekDays={false}` and a custom strip pins beneath the chrome. The strip
**hugs its labels** (`height: auto` + a 2px `paddingBlock` — no fixed 36px box
wasting a band before the grid) and is **non-shrinkable** (`flex-shrink: 0`), so
when it is the fixed header of the Month view's bounded column the
column's overflowing grid can't crush and clip it. In the month view only, the grid
wrapper cancels the page `Stack` gap (`marginTop: calc(-1 * var(--mantine-spacing-sm))`
at every width) so the strip **docks flush under the sticky top chrome** at rest and on
scroll — its rest position equals its pinned `top`, so there is no gap at the
top of the page
and no jump when it sticks; below `lg` the floating pill/FAB rows simply float
over the page's bottom pad, overlaying the grid's bottom edge.
The Month grid
enforces a 5.25rem (84px) minimum column width, so on narrow screens the 7-column
grid (≥588px) scrolls horizontally — the strip's inner track mirrors that width
and translates by `-scrollLeft` via `monthScrollAreaProps`, keeping the initials
over their columns. Agenda is intentionally header-less (the nav row shows the
day).

**Schedule CSS-var gotcha:** `@mantine/schedule` declares its label/slot width
variables on the **view root element** (hashed class), so a parent class cannot
shadow them. `DashboardView` therefore passes the widths through each view's own
`style`/`vars` props, and `WeekMatrixView` (a fully custom component) computes the
widths in JS and inlines them. The timeline zoom's slot width rides the same
mechanism — the zoomed value is written to `--resources-*-view-slot-width` through
each view's `style` prop ([`dashboard-views.md`](dashboard-views.md#17-timeline-and-column-zoom-day-week-h-week-d-and-week-grid)).
The pinned Week (H)-day header strip takes the same
widths as props (`resourceLabelWidth`/`groupLabelWidth`) so its corner spacers
track the label columns at both breakpoints.

**FAB-hiding gotcha:** `FloatingToolbar`'s `Affix` portals its content to
`<body>` (`withinPortal` default), so a `hiddenFrom` wrapper _around_ the
toolbar hides only an empty div while the portaled FABs stay visible at every
width. Responsive visibility must be passed as `hiddenFrom` **on
`FloatingToolbar` itself** — it forwards to the portaled Affix root, where the
CSS actually applies. This is how every mobile-only FAB hides at `lg`
(Dashboard "New event", Users/Departments/Event types/Webhooks "Add …",
Contacts/Audit-log "Export", Parade-state attendance).

## 1.5 Settings

- **`SettingsTabs`** — below `lg` it stays a fixed strip above the bottom nav; at
  `lg` it becomes a **sticky top row** so the tab bar stays visible while a long
  list scrolls. The sticky element is a `Box` wrapping `<Tabs>` — it must be a
  direct child of the settings column (a full-height column), because a sticky
  element pinned to the `Tabs` root alone can't stick: that root is only as tall as
  the tab bar and scrolls away with the page (same pattern as the dashboard's
  sticky chrome block). Unlike the dashboard, this one is deliberately **JS-gated
  to `lg`+** (the component returns a non-sticky version below `lg`) — the CSS var
  it consumes is defined at every width. `SettingsShell` owns the column, measures
  the desktop strip and publishes `--c2-settings-tabs-height` so a list page's own
  sticky chrome docks directly beneath the tabs.
- **List pages use the Contacts recipe** (`Users`, `Departments`, `Event Types`):
  one responsive `.card-grid` at every width (no desktop `Table`), with the shared
  `SettingsListChrome` — a frosted sticky search/action bar under the tabs at
  `lg`+, and the floating bottom control pill below `lg` (the shared
  `ControlPill`: search field + optional filter + action circles, the field
  floored at `--c2-pill-field-min` so the circles pan or wrap instead of
  squeezing it; keyboard lift via `useKeyboardInset`; the page measures the pill
  into `--c2-settings-pill-height` for its page pad, and the pill never hides on
  scroll — only the calendar page does that). The create/manage actions live in the chrome on
  both breakpoints (no separate mobile FAB). Departments disables reorder while a
  search is active (a filtered drag would write indices that don't match the full
  tree).
- **The remaining data-dense settings lists use Mantine `Table` at `lg` only**
  (the scoped exception to the mobile card-list rule — cards stay below `lg` via
  `hiddenFrom="lg"`, the table wrapper uses `visibleFrom="lg"`):

  | Page                           | Desktop columns                                                             |
  | ------------------------------ | --------------------------------------------------------------------------- |
  | Audit Log (`AuditLogView`)     | Time · Actor · Action · Entity · Route · Details (row click = detail modal) |
  | Webhooks (`WebhookTable`)      | Name · URL · Status                                                         |
  | Quick Links (`QuickLinkTable`) | Label · URL · Status                                                        |
  | KAH Groups (`KahGroupTable`)   | Name · Required in country · Members                                        |

- **Audit Log filters** — mobile keeps them in the ⋮ menu; at `lg` they render as
  an inline bar (search field + Actor/Action/Entity selects + from/to date inputs +
  Reset + Export) above the table.
- **Forms go 2-column** at `lg` via `Grid gap="md"` with
  `Grid.Col span={{ base: 12, lg: 6 }}` pairs: `UserForm` (Name/Shortname,
  Phone/Email, Birthday half-width) and `TemplatesForm` (the General tab's
  `SettingsForm` and the Security tab's `SecurityForm` each render a single
  settings card — audit retention and login keyword respectively; the KAH breach-email
  template cards live on the KAH Groups tab). `EventTypeForm` is a **3-column top
  row** at `lg` (`span {{ base: 12, sm: 6, lg: 4 }}` for Name/Acronym/Group — a
  `description` on every field keeps the columns equal height and aligned) over a
  2-column Time options/Allowed locations matrix, a separate **Event form** block
  for the remarks/invitees/location-visibility toggles, and the color swatches.
- Modals widen one size step (1.7); settings pages wrap their content in
  `PageContainer` inside `SettingsShell`. The shell also owns
  `.settings-page-pad` and the tabs-height CSS var; list pages add
  `.settings-pill-page-pad` so their cards clear the mobile control pill.

## 1.6 Parade State & Contacts

Both pages wrap their content in `PageContainer`; Parade State's per-department
user list switches from `<Stack gap="sm">` to a `<Box className="card-grid">`,
so cards reflow into `auto-fill` ≥300px columns at `36em` and ≥320px at `lg`
(40em). With the desktop shell now starting at 640px, the 36em early tier is
effectively vestigial (two 300px columns don't fit until ~644px, which is
already desktop); the ≥320px desktop grid shows 2 columns from ~800px (rail
band) and 3 from ~1024px. **Contacts** grids its rows, not its groups
(docs/ui-ux-improvements.md C2): one bordered card per group (sectioned
alphabetically or by department) stays **one per row** — a grid of unevenly sized
groups leaves ragged gaps — and the dense contact rows **inside** each card flow
into `.c2-contact-rows` auto-fill ≥320px columns, where each cell draws its own
top/left hairline and the blank area beside a partially filled last row is ruled
by a strip the last cell draws out to the card's edge — columns stay uniform and
the matrix still closes. The A–Z jump
rail is a sticky pill beside the cards, **vertically centred in the viewport**
(clamped under the sticky chrome and internally scrollable when it is taller than
the window), highlighting the current section once enough sections exist. Beyond that, the floating buttons swap for inline controls:

- **Contacts** — the search bar gains a **sort** menu (name ↔ department), a
  `FilterButton` (all breakpoints; opens the shared `FilterModal` with a
  Department chip group) and an `Export contacts`
  `Button visibleFrom="lg"` (same confirm modal as the FAB); the export FAB is
  `hiddenFrom="lg"`.
- **Parade State** — the attendance toggle is a circle in the bottom control
  pill below `lg` (the attendance mode bar floats one measured pill-height above
  that pill, fading/
  sliding in and out via `c2-attendance-bar` / `c2-attendance-bar-closing`, and
  neither row hides while the roster scrolls);
  at `lg` the entry point stays the nav-row button beside the ⋮ menu, with the
  mode bar in the sticky top chrome (same entrance).

FAB visibility is set via `hiddenFrom` on `FloatingToolbar` itself — its Affix
portals to `<body>`, so wrapper elements cannot hide it (see the gotcha in 1.4).

## 1.7 Modal sizes

Modals stay **floating centered dialogs** (never `fullScreen`) at every width — the
**event form** is `centered` at every size too; on phones its body simply **fills the
modal's vertical space** (equal gutters, see below). The `size` steps at each breakpoint
are detected with `useMediaQuery` inside the client components. The compact tier (§1.10)
drops the mobile sizes one step so the dialog never approaches the viewport edge:

| Modal                               | Compact ≤ 360px | Mobile       | At `lg`                                |
| ----------------------------------- | --------------- | ------------ | -------------------------------------- |
| Event form (`DashboardView`)        | `xs` (320px)    | `sm` (380px) | `md` (440px) → 720px ≥ 800px           |
| Event detail (`EventDetail`)        | `xs`            | `sm`         | `md`                                   |
| Agenda day modal                    | `xs`            | `sm`         | `md` (list `56dvh` → fills the dialog) |
| Filter modal (`FilterModal`)        | `xs`            | `sm`         | `lg` (620px — two-column budget)       |
| Date picker (`DateSelectorModal`)   | `xs`            | `sm`         | `md`                                   |
| User form                           | `md`            | `md`         | `lg`                                   |
| Event type form                     | `sm`            | `sm`         | `lg`                                   |
| Event search (`EventSearchModal`)   | `sm`            | `md`         | `lg`                                   |
| Pinned events (`PinnedEventsPanel`) | `sm`            | `md`         | `lg`                                   |
| Audit detail (`LogDetailModal`)     | `md`            | `md`         | `lg`                                   |
| Event history (`EventHistoryModal`) | `lg` → 90vw     | `lg` → 90vw  | `lg` (620px)                           |

The **filter dialog** is the one dialog whose wide size is set by its layout rather than
by its form: at `lg`+ it shows the group rows and the open group's option list side by
side, and `md` (440px) leaves the panel ~250px — enough to truncate a department name
beside its own All/Clear pair. Below `lg` it is one level at a time, so the phone tiers
stay on the shared `xs`/`sm` steps (docs/dashboard-views.md §1.2).

`EventDetail`'s shrink animation sizes off the same value through
`modalContentWidth(viewport, sizePx)` in `src/lib/motion/origin.ts`
(`smModalContentWidth` = `modalContentWidth(viewport, 380)`); every component
that animates now passes the same `isNarrow`-aware pixel width (320/380/440/720)
that its `size` prop resolves to, so the shrink stays in sync at every tier — the
event form reads its four widths from one `WIZARD_MODAL_WIDTH_PX` map
(`src/app/(protected)/dashboard/eventFormLayout.ts`), which both the `size` prop and
the animation consume, so the wide tier's off-scale 720px can never drift.

**Height** is the other half of the size story. Mantine clamps a dialog's content to
`calc(100dvh - var(--modal-y-offset) * 2)` — **90dvh** at the default `5dvh` offset — and the
long-list dialogs cap their own box below it, so a tall screen shows more rows instead of a
short scroller marooned in padding: `FilterModal` `min(88dvh, 880px)`, `UserSelectModal`
`min(84dvh, 760px)` (a fixed height, so filtering never resizes the dialog), `EventSearchBody`
and its skeleton `min(84dvh, 760px)` (the literal is repeated so the chunk fallback stays
dependency-free — both sides say they change together). The **event history** dialog is the
opposite case — one reading surface with no list to cap — so it declares a single `lg` size at
every width and lets Mantine's own `max-width: 100%` inside the 5vw inline offset resolve it to
**90vw with equal gutters** on phones: near-full without being a `fullScreen` sheet, which is
what it was below `lg` until it conformed to this section's rule
([`event-history.md`](event-history.md) §1.3). The **agenda day modal** deliberately
has no body cap: it is a single-scrollport flex column — a fixed `md` header, a flex body and
a `flex: 1 1 auto; min-height: 0` day list with `overflow-y: auto`, so desktop fills the dialog
and phones keep the list at `56dvh` (`maxHeight`) because the floating chrome owns the bottom.
The dvh term does the work on laptops; the px term stops a 4K monitor from stretching one
dialog across the desk. These dialogs keep Mantine's default offset, so their header/body
split flexes out of the clamped box and needs no chrome arithmetic. The exception is a cap on
an element **inside** the body, where the ~76px of chrome (60px sticky header + 16px body
padding) must be subtracted by hand: `PinnedEventsPanelBody` runs `min(calc(90dvh - 76px), 640px)`,
and the event form — whose host sets `yOffset="16px"` — runs `calc(100dvh - 108px)` (below).
(The agenda day list used to carry an `84dvh` desktop cap exactly like that and double-scrolled:
`84dvh` plus the header, "New event" footer and padding exceeds 90dvh on almost every desktop
height, so the dialog's own content scrolled too — hence the flex column instead.)

The event form's **Timestamp step** pairs Start/End side by side in a 2-column
`Grid` at `lg` (both the range pickers and the full-day date+AM/PM pairs). The host
modal stays `centered` at every width (see event-lifecycle.md §1.4): on phones it sets
`yOffset="16px"`, so Mantine centers inside a `100dvh - 32px` box and the body
(`WIZARD_BODY_HEIGHT_MOBILE` = `calc(100dvh - 108px)`) fills it — equal ~16px top/bottom
gutters remain and carry no caption. The header's minimize / discard controls are 44px
targets (`py={8}` on the header keeps the ~60px chrome height the body math assumes).
Minimized, the wizard docks into the
mobile chrome: below `lg` it becomes an `EventDraftChip` **inside the FAB row**, to the
left of the period chevrons, flexing into the space the fixed 56px controls leave (label

- detail when there's room, icon-only on tight phones; on the narrowest phones the
  New-event circle gives way to the chip, so it always docks — the control pill stays
  bottom-most in every case). At `lg`+
  it stays the centred,
  max-560px frosted `EventDraftBar` bottom-inset bar with a 44px Resume action and a 44px
  discard control. In both cases it rides the floating-control z-index and — on mobile — the
  chrome auto-hide state. On
  the desktop shell
  the centered modal's body grows with the viewport up to
  `min(88dvh, 900px, calc(100dvh - 108px))` — near-full on a tall screen, capped so it
  still reads as a dialog (the third term is the modal's own hard ceiling: the `16px`
  gutter box minus its 76px of chrome). The body height never depends on the active
  step's content, so the pinned step indicator and Back/Next bar stay put. At the wide
  band (≥ 800px, where the form reaches its 720px width) the step indicator becomes a
  **vertical rail** down the left of the body, and the review step's definition rows
  reflow into a 2-column grid under the full-width calendar preview
  (event-lifecycle.md §1.4).

## 1.8 Login & PWA

- `LoginForm` card: `maw={{ base: 380, lg: 440 }}`.
- `src/app/manifest.ts`: `orientation: "any"` (was `"portrait"`) so an installed
  PWA on a tablet/desktop is not forced to portrait.

## 1.9 File index

| File                                                                                                                      | Role                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/globals.css`                                                                                                     | `@media (min-width: 36em)` (card-grid ≥300px) + `@media (min-width: 40em)` block: offset vars, `.page-container`, `.card-grid` ≥320px                                                                                                                                                       |
| `src/lib/theme.ts`                                                                                                        | `breakpoints.lg: "40em"`; `DESKTOP_MEDIA_QUERY` (40em) + `DESKTOP_WIDE_MEDIA_QUERY` (50em, full-sidebar band) + `NARROW_MEDIA_QUERY` (compact tier)                                                                                                                                         |
| `src/components/AppShellShell.tsx`                                                                                        | Navbar (240px ↔ 64px rail, `breakpoint: "lg"`, remembered via `sidebarCollapsed`, auto-collapsed entering the 640–799px band), footer `collapsed: isDesktop`, standalone viewport sync (skips `--app-shell-footer-offset` at desktop), compact header/nav via `isNarrow`, `.app-shell-root` |
| `src/components/PageContainer.tsx`                                                                                        | 1200px-centered wrapper                                                                                                                                                                                                                                                                     |
| `src/components/FloatingToolbar.tsx`                                                                                      | Default `bottomOffset` = `var(--app-floating-bottom-offset)`                                                                                                                                                                                                                                |
| `src/lib/bottomNav.ts`                                                                                                    | `BOTTOM_NAV_HEIGHT` / `BOTTOM_NAV_HEIGHT_CSS` (floating offset var moved to CSS)                                                                                                                                                                                                            |
| `src/app/(protected)/settings/layout.tsx`                                                                                 | Admin gate + `SettingsShell`                                                                                                                                                                                                                                                                |
| `src/app/(protected)/settings/SettingsShell.tsx`                                                                          | `.settings-page-pad` wrapper + `PageContainer`; measures the desktop tab strip into `--c2-settings-tabs-height`                                                                                                                                                                             |
| `src/app/(protected)/settings/SettingsTabs.tsx`                                                                           | Fixed strip < `lg`, sticky top row ≥ `lg`; reports its height to `SettingsShell`                                                                                                                                                                                                            |
| `src/components/ControlPill.tsx`                                                                                          | The shared mobile control pill surface: leading read-out/field + panning circle strip with edge fades (calendar, Parade State, Contacts, settings lists)                                                                                                                                    |
| `src/lib/ui/elementSize.ts`                                                                                               | `useElementHeight` — callback-ref height measurement for the floating pill (page pads / rows floating above)                                                                                                                                                                                |
| `src/components/SettingsListChrome.tsx`                                                                                   | Shared list chrome: sticky search/action bar ≥ `lg`, floating control pill < `lg` (keyboard lift + measured height; never hides on scroll)                                                                                                                                                  |
| `src/components/SettingsListChromeSkeleton.tsx`                                                                           | Route-loading mirror of the sticky list bar                                                                                                                                                                                                                                                 |
| `src/components/TimeRangeSelect.tsx`                                                                                      | Shared month-window range **pill** (My Events "Range", KAH Status + Double Booking "Look ahead") — a Menu trigger, not a combobox (§1.11)                                                                                                                                                   |
| `src/app/(protected)/settings/users/UserTable.tsx`                                                                        | `.card-grid` at every width + `SettingsListChrome` (search + status/department filter)                                                                                                                                                                                                      |
| `src/app/(protected)/settings/departments/DepartmentTable.tsx`                                                            | `.card-grid` at every width + `SettingsListChrome` (search; reorder disabled while searching)                                                                                                                                                                                               |
| `src/app/(protected)/settings/event-types/EventTypeTable.tsx`                                                             | `.card-grid` at every width + `SettingsListChrome` (search + groups/add)                                                                                                                                                                                                                    |
| `src/app/(protected)/settings/audit-log/AuditLogView.tsx`                                                                 | Menu filters < `lg`, inline bar + `Table` ≥ `lg`                                                                                                                                                                                                                                            |
| `src/app/(protected)/settings/users/UserForm.tsx`                                                                         | 2-col `Grid` at `lg`                                                                                                                                                                                                                                                                        |
| `src/app/(protected)/settings/event-types/EventTypeForm.tsx`                                                              | 2-col `Grid` at `lg`                                                                                                                                                                                                                                                                        |
| `src/app/(protected)/settings/templates/TemplatesForm.tsx`                                                                | Side-by-side cards at `lg`                                                                                                                                                                                                                                                                  |
| `src/app/(protected)/settings/general/SettingsForm.tsx`                                                                   | Side-by-side cards at `lg`                                                                                                                                                                                                                                                                  |
| `src/app/(protected)/dashboard/DashboardView.tsx`                                                                         | Schedule label/slot widths, header New-event button, hidden FAB, modal size tiers (`isNarrow` → `xs`; event form `md` → 720px on the wide band); event-form host `centered` at every width with `yOffset="16px"` (equal gutters, no caption)                                                |
| `src/app/(protected)/dashboard/WeekMatrixView.tsx`                                                                        | MOBILE_/DESKTOP_ label widths, responsive `contentMinWidth`/`labelLeft`                                                                                                                                                                                                                     |
| `src/app/(protected)/dashboard/EventForm.tsx`                                                                             | Body-height tiers (phone fills the box, desktop capped), Timestamp 2-col at `lg`, Review 2-col + vertical step rail at the wide band                                                                                                                                                        |
| `src/app/(protected)/dashboard/EventDetail.tsx`, `src/components/DateSelectorModal.tsx`                                    | `xs` → `sm` → `md` (compact/mobile/lg)                                                                                                                                                                                                                                                      |
| `src/components/FilterModal.tsx`                                                                                            | `xs` → `sm` → `lg` — the wide tier is the two-level sheet's side-by-side budget (§1.9)                                                                                                                                                                                                      |
| `src/components/EventSearchModal.tsx`, `src/components/PinnedEventsPanel.tsx`, `src/components/UserSelectModal.tsx`       | Modal sizes via `isNarrow`/`isDesktop`                                                                                                                                                                                                                                                      |
| `src/lib/motion/origin.ts`                                                                                                | `modalContentWidth(viewport, sizePx)`                                                                                                                                                                                                                                                       |
| `src/app/(protected)/contacts/page.tsx` + `ContactList.tsx`                                                               | `PageContainer` + dense rows gridded inside full-width group cards + centred A–Z rail (§1.6)                                                                                                                                                                                                |
| `src/app/(protected)/parade-state/page.tsx` + `ParadeStateView.tsx`                                                       | `PageContainer` + `.card-grid`                                                                                                                                                                                                                                                              |
| `src/components/LoginForm.tsx`                                                                                            | `maw={{ base: 380, lg: 440 }}`                                                                                                                                                                                                                                                              |
| `src/app/manifest.ts`                                                                                                     | `orientation: "any"`                                                                                                                                                                                                                                                                        |

## 1.10 Compact tier

Very small form-factor phones (≤ 360px) overflow the mobile layout's
fixed-width chrome: the header's brand + button row, the bottom nav's text
labels under 4-5 items, and `sm` modals at the viewport edge. The **compact
tier** tightens these with the `isNarrow` flag — `useMediaQuery(NARROW_MEDIA_QUERY)`
(`(max-width: 22.5em)` from `src/lib/theme.ts`) — mirroring how `isDesktop`
drives the wide layout:

| Surface                                                 | Regular mobile                                                          | Compact ≤ 360px                                                   |
| ------------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Header gutters                                          | `px="md"`, `gap="md"`                                                   | `px="xs"`, `gap` 4 (both `wrap="nowrap"`)                         |
| Pinned-events ticker                                    | pill with count + countdown chips + rotating title (CSS max-width tier) | same pill — the removed logo freed the space                      |
| Bottom nav                                              | icon + text label per item                                              | icon only (`NavButton` `compact`; `aria-label` preserved)         |
| Modals (event form/detail, agenda, filter, date picker) | `sm`                                                                    | `xs`                                                              |
| Modals (event search, pinned events)                    | `md`                                                                    | `sm`                                                              |
| Shrink-animation widths                                 | 380/440/720px per modal                                                 | same values via the `isNarrow` branch in `modalContentWidth(...)` |

Deliberate limits:

- **Not a Mantine breakpoint.** `NARROW_MEDIA_QUERY` is a JS-only query with no
  theme counterpart, so it can't collide with `xs:` responsive props (those mean
  ≥ 576px) or the `lg:` breakpoint. It can only be consumed by `useMediaQuery`
  (and would need a JS match for any CSS mirror).
- **Shell chrome only.** The compact tier is scoped to the persistent shell and
  the shared modals — the things that overflow at every route. Page content
  (cards, forms, grids) already reflows fluidly down to the grid's internal
  minimums (the Month grid scrolls past 588px inside its own ScrollArea), so
  pages need no per-view narrowing.
- **A11y preserved.** Icon-only nav buttons keep their `aria-label`, and the
  pinned-events ticker always carries its count in the accessible name (the
  visual chips are `aria-hidden`), so the compact tier loses no announceable
  context.

## 1.11 Control scaling floors

Two theme-level floors in `src/lib/theme.ts` keep interactive text from
shrinking below a usable size, whatever `size` a call site passes:

| Floor                    | Var                                                                                                                    | Why                                                                                                                                                                                                                      |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Input **field** text     | `Input.vars` → `--input-fz: var(--mantine-font-size-md)` (16px at every size)                                          | iOS Safari auto-zooms the page when a focused field renders smaller than 16px                                                                                                                                            |
| Dropdown **option** text | `Select` / `MultiSelect` / `Combobox` vars → `--combobox-option-fz: max(md, <size>)` (16px at every size the app uses) | Mantine derives option text from `size`, so a `sm` list was 14px and an `xs` list 12px — a menu _smaller than the field that opened it_. A native `<select>` draws its list at the field's font size; this restores that |

```mermaid
flowchart LR
  S["component size prop"] --> F["field text<br/>--input-fz"]
  S --> O["option text<br/>--combobox-option-fz"]
  T1["theme Input.vars"] -.->|"pinned to md"| F
  T2["theme Select/MultiSelect/Combobox vars"] -.->|"floored at md"| O
```

- **A floor, not a cap.** `max()` keeps a future `lg`/`xl` combobox scaling up;
  only sizes below `md` are lifted. Option **padding** stays Mantine's per-size
  value, so rows land at ~37px (16px × 1.55 line-height + `sm` padding) — the
  compact `AccessLevelSelect` row control (`src/components/AccessRows.tsx`,
  `size="xs"`, 132px) keeps its 36px field and `xs` padding, so its rows are
  ~33px.
- **Per static selector.** Mantine merges theme `vars` under the component's own
  `__staticSelector` (`Combobox`'s is `__staticSelector || "Combobox"`, not both
  names), so every combobox-based field needs its own entry — add one when an
  `Autocomplete` / `TagsInput` / `PillsTextInput` is introduced.
- **No shrunken inputs as a space saver.** Tight chrome uses the 44px circles of
  `SettingsListChrome`, not a smaller `Input`; the shared month-window control is
  `TimeRangeSelect` (`src/components/TimeRangeSelect.tsx`).
- **The range pill opts out of both floors.** `TimeRangeSelect` is a `Menu` with a
  native `<button>` target — the shared **`.c2-field-trigger`** base plus its
  `.c2-range-trigger` modifier (`globals.css`) — not a combobox —
  nothing is typeable, so no field text and no `--combobox-option-fz` are involved,
  and a tap can never raise the virtual keyboard. It therefore pins its own values
  in the component: `--mantine-font-size-md` item text at 44px `minHeight` rows, and
  a trigger that is full-width below `40em` and content-sized (`min-width: 11rem`)
  above, so one control fits a stacked mobile header and a sticky desktop chrome row
  without a per-page width override. The one scoped exception is the report heads
  (`.c2-report-range .c2-field-trigger`): there the phone row puts the title and the
  pill side by side, so the pill hugs its value below `40em` too and drops its
  leading calendar glyph (`.c2-report-range .c2-field-trigger-icon`) — the value plus
  the chevron still name the menu, and the freed ~26px keeps Double Booking's two
  controls on one line on a 320px phone. `40em`+ keeps the full pill.
- **`.c2-field-trigger` is that base, and it is the app's one field-shaped button.**
  Icon + value + chevron, `min-height: 44px` (the touch-target floor above), brand outline on
  `:focus-visible` and while open, value truncating with an ellipsis; full width
  below `40em`, `width: auto` / `min-width: 11rem` above. `TimeRangeSelect`
  (`.c2-range-trigger`) and `PickerFieldTrigger`
  ([`user-picker.md`](user-picker.md) §1.6) are its two renderers, so a person picker
  and a range menu sitting in the same row are the same control — the mismatch this
  base was extracted to kill. A control that needs a clear affordance wraps the open
  button in a `div.c2-field-trigger` and puts an `ActionIcon` sibling beside it
  (`.c2-field-trigger-main` / `-clear`), never a button inside a button.

## 1.12 Related docs

- [ui-state.md](ui-state.md) — remembered page/tab/filter state (the nav items
  both the sidebar and the bottom nav render).
- [loading-transitions.md](loading-transitions.md) — skeletons/fades are
  breakpoint-agnostic and unchanged by this design.
- [events-cache.md](events-cache.md) — the data layer behind the dashboard
  views; untouched by the responsive work.
