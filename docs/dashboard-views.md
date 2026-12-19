# 1. Dashboard views & filters

The Calendar dashboard (`/dashboard`) renders one of the six event-view
**kinds** (Month / Week (H) / Week (D) / Week (Grid) / Day / Agenda) over the
shared server-side events cache ([`events-cache.md`](events-cache.md)). The
dashboard does **not** show one fixed instance of each kind: the user builds an
on-demand set of **views (tabs)** — one per-account row per tab (kind + user
name + strip order + that tab's own filter state), stored server-side in
`user_dashboard_views` (`src/lib/dashboardViews`). This document covers the tab
inventory & management, the filters (one button + modal, scoped per tab), the
custom Week (D) matrix — the one view no Mantine Schedule component can render —
the per-view "mine" and
external-entry highlights, and the Day / Week (H) timeline zoom plus the Month
grid's fit-to-width zoom.

## Table of contents

- [1.1 View inventory & tab management](#11-view-inventory--tab-management)
- [1.2 Filters](#12-filters)
- [1.3 Week (D): the custom week matrix](#13-week-d-the-custom-week-matrix)
- [1.4 Data flow shared by all views](#14-data-flow-shared-by-all-views)
- [1.5 My-entry highlight](#15-my-entry-highlight)
- [1.6 External-event highlight](#16-external-event-highlight)
- [1.7 Timeline zoom (Day, Week (H) and Week (Grid))](#17-timeline-zoom-day-week-h-and-week-grid)
- [1.7.1 Week (Grid) all-day overflow](#171-week-grid-all-day-overflow)
- [1.8 Month-grid zoom (fit-to-width)](#18-month-grid-zoom-fit-to-width)
- [1.8.1 Fit-to-height (lg, no scrolling)](#181-fit-to-height-lg-no-scrolling)
- [1.8.2 Below `lg`: density from the data, opening on today](#182-below-lg-density-from-the-data-opening-on-today)
- [1.9 Month & Agenda (retired)](#19-month--agenda-retired)
- [1.10 Sharing views](#110-sharing-views)
- [1.11 File index & related docs](#111-file-index--related-docs)

## 1.1 View inventory & tab management

The renderer kinds (`DASHBOARD_VIEW_KINDS`, `src/lib/dashboardViews/views.ts`):

| Kind       | Label       | Renderer                                                                                   |
| ---------- | ----------- | ------------------------------------------------------------------------------------------ |
| `month`    | Month       | Mantine calendar month grid (natural 4–6 weeks — see [`events-cache.md`](events-cache.md)) |
| `week`     | Week (H)    | Mantine Schedule, hour columns per resource row                                            |
| `weekv2`   | Week (D)    | custom week matrix (§1.3)                                                                  |
| `weekgrid` | Week (Grid) | Mantine Schedule `WeekView`, conventional 7-day grid (time on the vertical axis; §1.7)     |
| `schedule` | Day         | Mantine Schedule, single day per resource row                                              |
| `agenda`   | Agenda      | list view                                                                                  |

Retired kinds never appear here: `LEGACY_VIEW_KINDS` maps each retired kind to
its replacement (`dual` → `month`) and `resolveViewKind` coerces stored rows,
share tokens and legacy `?view=` params on read (§1.9), so a retired kind can
never be selected or rendered.

The `DASHBOARD_VIEW_KINDS` array's order is the **type-picker display order**
(Month first, then Week (H), …); it is not a default — a new account is
seeded with a single "Month" tab.

**Week start.** A per-account preference (`user_preferences.week_start`, set
from the profile menu's **Preferences** dialog — [`ui-state.md`](ui-state.md)
§1.2.2) chooses whether every week/month grid opens on **Monday** (default) or
**Sunday**. It drives Mantine's `firstDayOfWeek` on the Month/Week (H)/Week
(Grid) views, the pinned weekday-initials strip, and the `requiredMonths` fetch
set through `weekDays`/`monthGridRows`/`monthGridMonths`
(`src/lib/events/datetime.ts`); because it changes which months a view depends
on, the dashboard snapshot version bumps when it is introduced.

Mobile-month is the sub-`lg` rendering of the `month` kind. Tabs are **not**
the kinds themselves: each `user_dashboard_views` row binds one of these kinds
to a user-chosen **name**, a per-user `sortOrder`, and that tab's own filter
overrides (see `src/db/schema.ts`). **Duplicates of the same kind are allowed**
(two "Agenda" tabs with different names/filters), so a tab's **UUID is its
identity** — carried in the URL as `?view=<tab id>`; a legacy `?view=<kind>`
string maps to the first tab of that kind.

- **Seed**: `getDashboardViews` reads the account's tabs first and only when
  that read is empty calls `ensureDefaultDashboardView` to create one "Month"
  tab (mutex-guarded on the `user_preferences` row so racing requests can't
  double-insert), then re-reads. The read-first order keeps the common path
  free of the seed transaction.
- **Add view** has two entry points, both opening the same quick **Add-view
  dialog** (the shared **seven-kind picker** `ViewTypePicker.tsx` rendered in
  its **thumbnail-grid** variant — one wireframe SVG preview per kind, from
  `viewThumbnails.tsx` — plus a name; the default name follows the chosen kind
  until edited; the dialog anchors initial focus to a visually hidden top
  element via `FocusTrap.InitialFocus` rather than the Name field, so it always
  opens scrolled to the top and never pops the mobile keyboard on open):
  - the strip's **`+` button at the end of the scrolling tab strip** (the
    strip's last item, shown for accounts that own stored views; tooltip "Add
    view"). Because it scrolls with the strip it can sit off-screen on a long
    strip. Desktop (`lg`+) only — below `lg` the view popover carries it;
  - the **Add view row at the bottom of the view-list popover** (see the
    view-management bullet), so creation is reachable at every screen size
    without scrolling the strip.
    Creating appends the tab and navigates to it; the new id is unknown to the
    held tab list (the request key `viewId|months` is definition-blind), so the
    switch forces a server re-read and the tab appears without a Force refresh.
- **View management lives on the view list itself.** The old centered
  **Manage-views modal** (`EditViewsModal`) is **gone** — deleted rather than
  parked — and its affordances sit directly on the two view lists: the desktop
  tab strip and the **view-list popover** (below), which share one engine
  (`ViewActions.tsx`: the `useReorderRows` instance, the Edit/Share/Delete
  dialogs, and the `useViewActions` context both lists read).
  - **On the desktop strip** each tab is wrapped in a `role="presentation"`
    span (`.c2-view-tab`) carrying the affordances as **siblings of the tab
    button** (the tab is a `<button>`, so nothing interactive may nest in it):
    a **drag handle** on the left and the **⋮ menu** on the right, both in
    `.c2-tab-affordance` spans. They are **overlays**, absolutely positioned and
    centred on the tab's own edges (each straddles 14px inside and 14px outside),
    so a tab is only as wide as its own icon + name — the old in-flow layout
    reserved 60px per tab for two controls nobody can see at rest, and the rail's
    measure went 1145 → 845px for the same five views. They **reveal on
    hover/focus** of the item (`opacity`, so the strip never reflows as they
    appear) and are **always visible on coarse pointers**, where hover never
    happens — there they keep the in-flow, width-reserved layout, because a
    permanent chip parked on the neighbour's padding would be a live target on
    someone else's tap area. At rest they are also `pointer-events: none`, so an
    invisible chip can never swallow a tap meant for the neighbouring tab; the
    tab's own 16px inline padding is the parking space that keeps a revealed chip
    clear of the icon and the name (**do not tighten it**), and the scroller's
    14px end padding is where the first tab's handle and the last tab's ⋮ land so
    neither is clipped nor adds a phantom pan. The handle is the
    shared `useReorderRows` control in the locked `reorderDrag` mode (**drag
    only**); dropping commits `reorderDashboardViews` (one batched
    `UPDATE … FROM (VALUES …)` for the whole strip) — see
    [`reorder.md`](reorder.md) — and the non-mouse path is dnd-kit's
    `KeyboardSensor` on the handle.
  - **The ⋮ menu** (a subtle `IconDotsVertical` `ActionIcon`, aria-label
    "Options for <name>") opens a small dropdown headed by the tab's name
    (truncated) holding its three actions — **Share**, **Edit** and **Delete**:
    - **Share** opens the per-view **Share** dialog (generate + copy the
      `/share/<token>` link — see §1.10);
    - **Edit** opens a single **Edit view** dialog with the name and the
      seven-kind picker — one place for both, replacing the old separate
      inline rename field and Change-type modal. The tab keeps its id, strip
      order and stored filters; a name that is still the old kind's default
      label follows to the new kind's default (a custom name is kept; the rule
      is applied server-side by `changeDashboardViewKind`, and a custom name
      typed in the dialog is applied after the kind so it always wins).
      Changing the **active** tab's type re-navigates to the same id under its
      new kind, so the tab-switch period rules below apply (Month → anchored
      starts today; anchored → Month keeps the month) — and because the request
      key (`viewId|months`) is definition-blind, the same id would otherwise
      look already covered, so the switch also forces a server re-read with the
      target period (the grid reloads in place instead of waiting for a Force
      refresh); editing an inactive tab just refreshes the list. This dialog's
      picker uses the same **thumbnail-grid** variant as the Add-view dialog —
      choosing a type is the same decision in both places (the row being
      edited's own kind is shown dimmed with "(current)"). The edit is applied
      **optimistically**: the action returns the updated tab and `applyViewTab`
      patches the held snapshot, so the strip repaints in the same frame, then
      the usual re-read reconciles against the server;
    - **Delete** (red; **disabled for the last tab** — it can't be deleted)
      deletes behind a nested `size="sm"` confirm; deleting the active tab
      navigates to the first remaining and forces a re-read, so the deleted row
      can't linger behind a data-equivalent local swap.
      The Edit dialog also carries the per-view
      **Filters** entry point: an **Edit
      filters…** button closes the dialog, switches to that view and opens its filter
      dialog (the dashboard's one per-view filter UI — see §1.2). Filters resolve
      server-side per tab, so the dialog opens once the target tab is the active view
      (the tab's own read resolves it). The old **pin/unpin** affordance
      and its star UI are gone — ordering is fully user-controlled. Tabs themselves
      are **content-sized** — each shrink-wraps its label (so the active underline
      hugs the text), they never stretch to fill the row, and a long set overflows
      into natural horizontal scrolling.
- **View-list popover** (the chevron at the RIGHT end of the view rail, only
  when the account has more than one tab; also what the mobile pill's view
  button and the compact navigator's view trigger open): the manageable twin of the
  strip for reaching a specific view without scrolling — a `Popover` listing
  **every** tab in strip order as **44px rows**: drag handle + kind icon + name
  (dimmed **kind label** underneath **only when the name is custom**), the
  row's per-view load state + active tick, the quiet **accent left border** on
  the active row, and the same **⋮ menu** on the right; a divider then the
  **Add view** row. Tapping a row body switches (`switchTab`) and closes the
  popover; a ⋮ action closes it first so its dialog is never stacked on a
  popover that would close on its first outside click. Rows reorder by drag
  exactly like the strip (same `useReorderRows` instance — the two lists are
  always in step). Accounts without stored views see the plain switch list —
  same rows, no affordances.
- **Mobile view menu (below `lg`).** The whole view rail — tabs, the `+`
  Add-view button and the All-views chevron — is dropped
  below `lg` to save a full row of sticky chrome. In its place the **floating
  control pill carries one compact 36px circular view-menu button** beside the
  filter and date buttons, so the control set is unchanged. It is a generic
  four-squares `IconLayoutGrid` deliberately distinct from the FAB cluster's
  step chevrons, the filter funnel and the calendar-date icon (the active
  view's kind icon would clash with the adjacent date-picker calendar).
  Tapping it opens the same **view-list popover** the desktop chevron uses —
  every tab as a row (kind icon + name, active row ticked, per-view load
  state: fresh solid, loading shows a small amber spinner beside the tick,
  [loading-transitions.md](loading-transitions.md) §1.13.2), the drag handle +
  **⋮ menu** affordances (always visible on touch — coarse pointer), and the
  **Add view** row (both only for accounts that own stored views). It is
  icon-only: the active view's name
  rides the button's accessible name (`Calendar view: <name>`) and its
  tooltip, the period label stays the pill's static read-out — the name
  itself is shown on its own line (see below). The dropdown opens **upward**
  (`position="top-end"`): the pill floats inset 16px at the bottom below
  `lg` (see the floating-control-pill bullet below). At `lg` and up this pill button
  is hidden; there the view menu lives in the sticky chrome box — in the view
  rail, or in the compact navigator's trigger (see the next bullet), whichever
  the `desktopChrome` flag picks.
- **Desktop chrome — one row, two shapes (`desktopChrome`).** At `lg`+ the sticky
  chrome box is **a single row** at every desktop width: the saved views, the
  period label, the steppers and the two primary actions all share the line that
  used to be two. Which of the two shapes renders is an admin setting (Settings →
  Feature Flags → **Desktop calendar chrome**, [feature-flags.md](feature-flags.md)
  §1.2); below 800px the compact shape renders either way, because there is no
  room for a rail beside the date controls.
  - **Single-row rail** (`rail`, the default): `[ view rail │ period label ·
    Today · ‹ › · New event · Quick links · filter · date ]`. The rail is
    `ViewTabStrip` itself — same sortable tabs, same hover-revealed drag handle
    and ⋮ menu, same `+` Add-view item, same trailing ⌄ popover — so nothing about
    view management changed, it simply moved into the row. The rail is the row's
    **only flexible element** (`flex: 1 100 auto` in `.c2-view-rail` — the shrink
    weight is the point: a tight row is taken out of the rail, not spread across
    the row): it takes exactly what the date controls leave, and when there are
    more views than fit it **pans** — by swipe, by keyboard, and, on a mouse, by a
    plain vertical wheel (`useWheelPan`/`resolveWheelPan`: a rail that only pans
    horizontally would otherwise scroll the calendar underneath it) — behind the
    shared `RailEdgeControl` edge fades (the bottom-nav / `SettingsTabs` idiom)
    with no scrollbar; a horizontal-dominant wheel is left to the browser so a
    trackpad keeps its native inertia, and at either end the wheel is passed
    through so the page scrolls. The ⌄ sits outside
    the scroller, so the full list stays reachable at any pan position. The rail
    passes the control a **plateau** fade (`railEdgeFade` — opaque across the outer
    two-thirds of the band, ramping only over the inner third): rail items are
    words, and the shared chevron sits mid-band, so the plain ramp the bottom nav
    uses left the hint printed on top of a still-crisp label. The period label
    (`.c2-rail-label`, floor 128px — the widest `November 2026` the Month view can
    print) truncates only once the rail has reached its own 168px floor, and the
    two primary action labels never shrink in place — which is what a plain
    `flex-shrink: 1` on every child would have done. What yields first, before the
    rail itself does, is those two labels becoming **36px icon squares** (`+` and
    the link icon, still saturated, `aria-label` + `title` carrying the name):
    between `RAIL_MIN_ROW_PX` and `RAIL_LABEL_ACTIONS_ROW_PX` the row renders the
    rail with square actions, and past the second threshold the labels return. The
    **Back to Today** pill keeps its label at every rail width — its ~146px is part
    of the row budget, so its old 36px icon collapse is gone with the old
    threshold.
  - **Compact navigator** (`compact`, and the shape the row falls back to
    wherever a rail has no room): the row is laid out as **two groups**, not a
    flat run of pills.
    - **Navigator slab** (`.c2-compact-cluster`, a **squircle** hairline surface —
      40px tall, 12px radius, not a pill): the active view's kind icon + name +
      chevron at the left (opening the same **view-list popover** — sortable tab
      rows with the ⋮ menu, then Add view; it carries the active tab's load state,
      the amber spinner, so §1.13.2 stays
      visible without the rail; a passive `Text` name instead when the account has
      one tab and cannot manage views), then a divider, the period label with the
      **grouped `[‹][›]` pair immediately after it** (never split around the label),
      another divider, and the filter/date controls. Those 36px controls are ghost
      (`.c2-compact-control`) with a nested 10px radius inside the slab, so only the
      slab carries the surface.
    - **Action group** (outside the slab, right-aligned, same 40px height/12px
      squircle): **New event** and **Quick links**, fully saturated
      (`c2-glass-fab--brand-solid` / `--accent-solid`) on every layout — never the
      frosted tint; icon-only squircles in the 640–799px band.

  The rail additionally needs **room**, which is measured, not inferred from the
  viewport: the row element's own `offsetWidth` (read in the chrome
  `ResizeObserver`, so the swap happens before paint) must reach
  `RAIL_MIN_ROW_PX` — **999px**, built in `src/lib/ui/railChrome.ts` from measured
  parts rather than a guess: the row's non-rail chrome (653px), minus the 180px
  the two action labels cost over their icon squares, plus the labelled
  Back-to-Today pill (156px), plus a **370px strip floor**. Above that threshold
  the rail renders with the two primary actions as 36px icon squares; at
  `RAIL_LABEL_ACTIONS_ROW_PX` (**1179px**) the row can pay for their labels again
  and they return, with the strip still whole. In window terms that is ≈1271px
  and ≈1451px with the 240px sidebar open (≈1095px / ≈1275px with it collapsed to
  the icon rail) — so a 1280px laptop keeps its rail with square actions, and a
  1440px one gets the labels back by collapsing the sidebar. Measuring the row
  rather than the window is what makes the user-collapsible sidebar part of the
  decision for free, and the row fills its container in both shapes, so swapping a
  rail for a slab can never change what the measurement says — no feedback loop.
  Like `isNarrowDesktop`, the choice is **width-driven only**: it can never change
  as the user pages months. The height trigger this replaces is gone — see the
  [ui-ux backlog](ui-ux-improvements.md) A-series row for why a short viewport is
  no longer a reason to fold the views away.

  In both shapes the box's block padding tightens to 4px top/bottom — the second
  row of chrome is simply gone — and `topChromeHeight` (measured on the box by a
  `ResizeObserver` plus a viewport-resize re-read, feeding every pinned grid strip)
  reflects the shorter box, so nothing else needs to know which shape is showing.

- **Mobile view indicator (below `lg`).** Because the view rail is dropped under
  `lg`, the active view would otherwise be _announced_ (the view-menu trigger's
  accessible name, plus the live region's `"<view> view, <period>"`) but never
  _shown_ — so on a phone nothing on screen said which view you were in. A
  **thin dimmed text line** (`size="xs"`, `fw={500}`, `c="dimmed"`, `ta="center"`,
  `lineClamp={1}`) naming the active view therefore owns the **top sticky strip
  below `lg`**: the chrome box that holds the single desktop chrome row at `lg`+
  shrinks to just this line (block padding trimmed, bottom divider,
  `c2-glass-surface`), pinned under the app header while the grid scrolls
  beneath it (`hiddenFrom="lg"`, so `lg`+ is unchanged — there the active tab's
  underline says it). It is **centered** on the screen. It reads
  **`shownTabName`**, the account's
  **own view name** (e.g. "Ops Week") and never the built-in kind label
  (`DASHBOARD_VIEW_KIND_LABELS`), from the same optimistic chrome the trigger
  and the announcement use — so it moves the instant a tab is tapped, ahead of
  the grid's data. It is **passive**: not a control, so it adds no focusable
  element and its `title` is only a hover fallback for a truncated name. Its
  measured height is `topChromeHeight` below `lg`: the pinned grid strips dock
  under it and the viewport-height grids subtract it (the bottom pill/FAB rows
  only overlay the bottom edge — see the floating-control-pill bullet). It
  deliberately does **not** surface per-tab load state (see
  [`loading-transitions.md`](loading-transitions.md) §1.13.2, a `lg`-only
  affordance).
- **Period cross-slide.** A period step (month/week/day chevrons, Today, the
  date/month picker, and the Agenda tab's day changes) plays a **real view
  transition** — the old grid slides out opposite the direction of travel and
  the new one slides in from the tapped side. It runs through
  `slideViewTransition` (`src/lib/ui/viewTransition.ts`) in the step handlers
  and is documented in [`loading-transitions.md`](loading-transitions.md)
  §1.14.1. The preload warms the previous and next month of the **active tab** only
  (other tabs load only on tap), and the step publishes an
  optimistic period preview, so a warm target paints the **real** next period in
  the same commit — no skeleton flash. Only genuinely cold targets slide the
  skeleton in (the skeleton now matches the grid's header/row geometry).
- **Today jump (A1).** Rendered **only while today is outside the shown
  period**, and always anchored **immediately left of the period chevrons**, so
  it can never land on top of them. Below `lg` it is a 56px frosted circle in
  the **FAB row, immediately left of the `[< | >]` step pill** (the row is
  right-anchored, so the step pill, Quick links and New-event circle never
  move). At `lg`+ it lives in the pinned chrome — **never over the canvas**,
  where it would cover the weekday labels and first-row chips: the rail's
  **"Back to Today"** pill is an **in-flow child of the chrome row, placed
  immediately before the chevrons** — the view rail is that row's flexible
  element and the period label truncates next, so the pill appearing never moves
  a control to its right, and being in flow is what makes an overlap impossible
  (the pill used to be absolutely centred in the row's empty
  middle, which reached the chevrons as soon as the row fell below ~700px); it
  rides the sticky chrome, staying pinned and following immersive mode for
  free. It **keeps its label at every rail width**: the ~146px is inside
  `RAIL_MIN_ROW_PX`'s budget, so a row that renders a rail is always wide enough
  to read "Back to Today"; the 36px icon-circle collapse the old 940px container
  query carried was **deleted, not parked**, because the rail's new floor sits
  above it and it could never match again. When the row is genuinely tight it is
  the two primary action labels that yield instead (see the rail bullet above).
  Measuring the row rather than the
  viewport covers the collapsed-sidebar and no-Quick-links cases for free. The
  compact navigator, whose row is full (the squircle fills it), docks a 40px icon
  circle **stacked under the floating fullscreen button** in that top-right
  cluster (`FullscreenToggle`'s `below` slot). The period rule: Month compares
  the shown month, the week kinds the whole
  shown week (Monday/Sunday per `weekStartsOn` — a week merely _containing_
  today is on today), and Day / Agenda the anchored day (Agenda its
  viewed day). Pure `isOffToday` (`src/lib/ui/todayAffordance.ts`, unit-tested)
  reads the same optimistic `shown*` state the period label renders, so control
  and label never disagree — and on today the control is simply absent, leaving
  the date picker's own **Today** button as the only other jump (nothing
  duplicates it). The tap runs the existing `goToday` path (real period
  cross-slide + the view-state URL replace —
  [`loading-transitions.md`](loading-transitions.md) §1.14.1 and
  [`ui-ux-improvements.md`](ui-ux-improvements.md) A4), the hover/focus/press
  handlers prefetch today's context exactly like the chevrons', and the sr
  announcement rides the single chrome watcher
  ([`accessibility.md`](accessibility.md) §1.2) — no new live-region path.
- **Mobile tab-switch entrance (below `lg`).** The fallback grid swipe (WAAPI
  on `gridSlideRef`, `DashboardView.tsx` — used when the View Transitions API
  is unavailable or reduced motion is on, and always for tab switches) slides
  the incoming grid in from the side the target sits on — but below `lg` the
  tab strip is gone, so the strip-order side metaphor has nothing on screen to
  match. A **tab switch** there instead plays the app's reveal entrance (fade +
  8px rise, like `c2-page-in`); period steps carry the direction on mobile too
  (the chevrons).
- **Floating control pill (below `lg`).** The sticky chrome **splits** below
  `lg`: a **thin view-name strip stays pinned at the top** under the app
  header (see the mobile-view-indicator bullet), and the date controls move to
  **two floating rows at the bottom** (thumb-zone reach): the frosted
  **control pill** (`.c2-control-pill`, an `Affix` inset **16px from the
  viewport edges** — `left: 16, right: 16`, the same clearance as the FAB
  toolbar) sits **bottom-most**: the period label is a **static read-out** on
  the **left** and the **circular** search / filter / date / view-menu /
  fullscreen buttons on the
  **right** (the search circle is the mobile trigger, used below `lg`; at
  `lg`+ the shell header's "Search events" button is the trigger, on every
  route; both open
  the shell-owned modal through
  `SearchPanelContext`, §1.9 of [`event-search.md`](event-search.md))
  (the fullscreen button is `FullscreenButton`, the same inline toggle the
  floating lg-only `FullscreenToggle` uses); above it floats the
  **FAB row** — pinned **edge-to-edge** so it has a measurable width, with the **Today** circle (A1 — 56px frosted, left of the step pill while today is off-screen; the row's right anchor means nothing else moves) and the
  `[< | >]` **period-step
  pill** (`.c2-period-pill`, sized by its 56px chevron circles), then the
  **Quick-links circle button** (`c2-glass-fab--accent`, amber —
  shown only when the org has links) and the **New-event circle button**
  (`c2-glass-btn` + `c2-glass-fab--brand` — the same brand-blue tint as the lg
  nav-row button — + `c2-glass-btn--bordered`, the grey hairline ring matching
  the pill containers) parked on the **right**. Every control is a **56px
  circle** (the step pill hugs its chevron circles, so the whole row is one
  height). When the event wizard is **minimized**, the draft docks as a chip on the
  row's **left** (`EventDraftChip`, §1.4.3 of
  [`event-lifecycle.md`](event-lifecycle.md)) — the only `flex: 1` item, so it takes
  exactly the space the fixed controls leave. On phones too narrow for even the
  44px icon chip the **New-event circle gives way** to it (the chip already carries
  the create/resume action), so the row never clips off the edge. The row sits at

  `bottom: calc(--app-floating-bottom-offset + pillH + 12px)`. All ride the
  same frosted treatment (`c2-glass-surface`) with pill/circle radius +
  hairline edge, so grid content scrolls _under_ them (the row wrapper is
  `pointer-events: none` and only the controls re-enable it, so the empty stretch of
  the edge-to-edge row never swallows taps on the grid). Neither the pill nor the
  FAB row plays a mount entrance: both are named view-transition groups
  (`c2-control-pill`, `c2-fab-step` / `c2-fab-link` / `c2-fab-create`) held above
  the page groups so a route transition can't paint the outgoing page over them
  — see [`loading-transitions.md`](loading-transitions.md) §1.14. The grid
  starts under the top strip: the pinned strips (Week (H) day strip / hour
  rulers, Month weekday strip, Week (D) day header) dock under the name strip
  (`chromeOffset` = measured `topChromeHeight`), and the viewport-bounded
  grids (Week (Grid), skeletons) run flush to the bottom nav — the floating
  rows overlay the bottom edge. The document-scrolling page pads
  (`.fab-page-pad`) add the inline
  `--c2-bottom-chrome-height` var (measured pill + FAB row, net of the FAB
  diameter the formula already adds — the docked draft chip rides inside the FAB
  row, so it needs no extra clearance) so the last row
  clears the whole stack.

  **Pill layout: static label, panning control strip (`.c2-pill-row`).** The
  pill's content is a wrapping flex row, rendered by the shared
  **`ControlPill`** (`src/components/ControlPill.tsx`) — the calendar's pill and
  the Parade State / Contacts / settings-list pills are the same component, only
  their leading slot and controls differ (a `.c2-pill-field` search box, or
  Parade's centred `.c2-pill-label--fill` day read-out). The period label
  (`.c2-pill-label`) is
  a **static read-out** — it keeps its natural width and is the last thing that
  would ever ellipsis — and the circular controls live in their own
  **horizontally scrollable strip** (`.c2-pill-actions` → `.c2-pill-scroll`,
  scrollbar hidden, `overscroll-behavior-x: contain`) that pans under a finger.
  The strip's flex-basis is `--c2-pill-actions-min` — `pillActionsMin(circleSize,
minActions)` (`src/lib/ui/controlPill.ts`, unit-tested): three 36px circles +
  two gaps (128px) on the calendar/Parade pills, three 44px circles (152px) on the
  list pills, fewer when a page has fewer controls — and because flex
  **line-breaking reads the hypothetical main
  size** (ignoring shrink), the strip shares the row with the label whenever
  `label + min` fits and otherwise drops to a full-width **second row** instead
  of collapsing to a sliver — no JS measurement. A `.c2-pill-field` behaves the
  same way from the other side, and **claims the whole leftover line**: its basis is
   `calc(100% − --c2-pill-actions-min − gap)` with `flex-grow: 1`, so a search box runs
   right up to the circles instead of stopping short and leaving a gap before them
   (with both items growing, the strip's `margin-inline-start: auto` used to paint the
   split slack as exactly that gap), while `min-width: --c2-pill-field-min` (140px),
  still stops it being squeezed to a few characters — the strip gives up the line
  first. The strip's inner box is
  right-anchored with an **auto margin**, never `justify-content: flex-end`
  (that clips the scroll start unrecoverably; auto margins resolve to zero on
  overflow). Frosted **edge fades** (`.c2-pill-edge`, the `RailEdgeControl`
  gradient recipe) sit on the non-scrolling wrapper and appear only on the side
  that still has content (`useScrollEdges` + pure `measureScrollEdges`,
  `src/lib/ui/scrollEdges.ts` — it also watches the element with a
  `ResizeObserver`, since a sibling reflow changes the clip). The strip stays
  `pointer-events: none` (only its buttons opt back in), so a swipe starting on
  a circle pans the strip while a swipe on the gap still reaches the grid — and
  because `scroll` does not bubble, panning can never start a chrome hide.
  `padding-block`/`margin-block: ±4px` keeps the focus rings out of the
  scroller's clip. The pill's height is measured on every page that floats it
  (the dashboard's `bottomBarRef`, the others' `useElementHeight` callback ref,
  `src/lib/ui/elementSize.ts`) and published to that page's pad, so a stacked
  (two-row) pill re-flows the FAB offset, the page pads and Parade's
  attendance-bar offset by itself.

  The **prev/next chevrons** in the step pill call the same view-aware
  `navigatePeriod(±1)` dispatch and read their accessible name from
  `periodStepLabel` as the `lg` nav row (`DashboardView.tsx`). The floating
  zoom/pan clusters clamp their visible slice to the FAB row's top edge
  (`bottomBarrierRef` on `GridNavControls`); the floating `FullscreenToggle`
  anchors below the top strip **at `lg`+ only** (`visibleFrom="lg"`) — below `lg`
  the control pill's inline `FullscreenButton` is the fullscreen path. At `lg`+
  everything is unchanged: one chrome box pinned top
  (the single row: view rail or navigator slab + period label + chevrons +
  New event + Quick links + filter + date), FABs and
  pill hidden.

- **Floating chrome auto-hide (below `lg`, calendar page only).** While the user
  is **touching the calendar pane** (even without any scrolling) or **scrolling
  it** in
  either direction (document scroll, the dashboard's month/week/day horizontal
  pan, Week (Grid) hour rows), the floating rows — the
  dashboard's control pill + FAB row (a docked minimized-draft chip rides its
  FAB row) — fade out and sink away so the
  canvas owns the whole viewport. They
  slide back **only once the interaction has fully stopped**: the last
  finger/pointer has lifted **AND** the scrolling has settled — so the chrome
  stays hidden through the scroll, the momentum, and any hold-still, and does
  **not** reappear merely because scrolling stopped while a finger is still
  down. Settling is a `scrollend` on the scroller — caught on the pane for the
  internal ScrollArea viewports (it bubbles) and on the `document` capture
  phase for document scrolling — with a 150 ms debounce after the last
  `scroll` event as the fallback where `scrollend` doesn't exist.
  The floating rows pass taps through their label/padding/gap areas
  (`pointer-events: none`), so a press that lands _over_ the chrome reaches the
  pane beneath; the pane handler hit-tests the press point against every
  `.c2-chrome-hide-able` rect and ignores it, so tapping the chrome (visible
  controls or its tap-through areas) never flashes it away. Only a **user
  gesture** may _start_ a hide: a pane touch/press or a wheel scroll. A
  `scroll` with no pane press or wheel behind it is a programmatic side effect
  (a dialog's scroll lock, a focus `scrollIntoView`, a grid scroll reset after
  a period change) and is ignored while the chrome is visible — it cannot
  flash it. Once hidden, every scroll still counts, so momentum keeps the
  chrome hidden until it settles.
  The visibility transition is the pure, unit-tested `advanceChromeHide` state
  machine in `src/lib/ui/chromeHide.ts`; `useChromeHide` only
  wires the DOM events into it: a `touchstart` + `pointerdown` capture on the
  pane (the triggers, after the chrome-rect hit test), the touch/pointer
  **contact** listeners on `document`,
  `scroll` capture on the pane + `window`, a pane `wheel` trigger, and the two
  `scrollend` sites; a
  context switch (the dashboard's `shownTabId` tab switch or a wizard
  minimize/restore — its `resetKey` is `${shownTabId}:${formMinimized}`, so
  minimizing always puts the chrome and the docked draft chip back) forces the
  chrome back via a `reset` event.
  ```mermaid
  stateDiagram-v2
    [*] --> Visible
    Visible --> Hidden : pane touch/press / wheel scroll
    Hidden --> Hidden : a finger or pointer still down / scroll unsettled
     Hidden --> Visible : last finger/pointer lifted AND scroll settled
     Hidden --> Visible : context switch (reset)
  ```
  "**The pane**" is the page's content element: the dashboard's `weekBoxRef`
  content box (every grid + the pinned day/hour strips) — the only pane this
  hook is mounted against today. The floating rows are
  `Affix`-portaled to `<body>` and the pan/zoom + fullscreen clusters are
  **siblings** of the box, so the pane-scoped **trigger** can never
  self-fire: tapping a pill button (or the zoom cluster) keeps the chrome up,
  and the chrome-rect hit test extends that to the pill/FAB-row areas that
  pass taps through to the pane.
  **Contact tracking, by contrast,
  is screen-wide** (on `document`): once hidden, the chrome stays hidden while
  _any_ finger/pointer is down, even if it slides off the pane onto the bottom
  nav. Contact is tracked per input type because the two event systems disagree
  about when a touch gesture ends: **touch** uses `TouchEvent.touches.length`
  (authoritative finger count, updated on `touchstart`/`touchend` **and**
  `touchcancel` — a canceled touch is removed from `touches` and never gets a
  `touchend`, e.g. when the modal overlay a tap started on is removed
  mid-gesture, so ignoring `touchcancel` would strand the count above zero and
  the chrome could never reveal again; this was the minimized-draft chip's
  "flashes then disappears" bug) — the
  pointer-events `pointercancel` fires when the browser takes over a touch to
  drive a native scroll _while the finger is still down_ (and no `pointerup`
  follows), so it must **not** read as a release.
  **Mouse/pen** use the `pointerdown`/`pointerup` pair (a non-touch
  `pointercancel` is a genuine release). The counts are clamped at zero so a
  stray release and a multi-touch gesture both settle correctly. Motion:
  `--c2-dur-quick` / `--c2-ease-out`
  opacity + a `--c2-dist-sm` sink (`.c2-chrome-hide-able` / `.c2-chrome-hidden`
  in `globals.css`, the "target state carries the transition" recipe),
  instant under `prefers-reduced-motion`. The hidden state drops
  `pointer-events` on the row **and** its buttons (overriding the pill's
  tap-through rule) so a hidden pill never catches stray taps. The rows are
  `Affix`-fixed, so hiding causes **no reflow** (the measured
  `--c2-bottom-chrome-height` pads are unchanged). Desktop (`lg`+) is
  untouched; the behavior is always on (no feature flag). The scope is the
  **calendar page alone**: Parade State (pill + attendance mode bar), Contacts
  and the settings list pages no longer mount `useChromeHide` at all — their
  pill is the only path to that page's search and actions, so it stays put
  under a scrolling finger (the pill's tap-through surface still keeps its
  gaps from swallowing list taps).
- **Bottom control pill reuse (Parade State / Contacts / settings lists).** Below
  `lg` these pages shed their sticky top chrome and render the same
  `ControlPill` + `.c2-control-pill`
  Affix recipe as the calendar (inset 16, zIndex 100; one row is 50px on Parade
  with its 36px circles, 58px on Contacts and the settings lists with 44px). The
  pill and the attendance bar are named view-transition groups
  (`c2-control-pill` / `c2-attendance-bar`, held above the page groups so a
  route transition can't paint the outgoing page over them — never name the
  Affix wrapper, which would starve the inner `backdrop-filter`):
  **Parade** puts the day label (`.c2-pill-label--fill`) + search + `<`/`>` step + filter + date-picker +
  attendance-toggle circles in one pill (the roster search (C3) swaps the day
  label for an inline `.c2-pill-field` and hides the other circles while open —
  and drops `minActions` to 1, so the lone close circle never wraps to a row of
  its own; the
  attendance **mode bar** floats
  above it while in attendance mode and slides out on exit —
  `c2-attendance-bar-closing`, the pill's toggle icon swaps with a scale-in via
  `c2-icon-swap`; the top chrome is `lg`-only); **Contacts** puts a
  **rounded search field** (`.c2-pill-field`, a pill-radius `TextInput` at the default `sm`
  size — the themed ~43px input height, same as the lg+ search bar, with a
  matching 44px filter circle; sizing/padding props must go on the input
  via `size`, since `h`/`pl`/`pr` land on the label wrapper and desync the
  field from the pill's padding) + sort circle + filter circle + a brand-blue **download
  circle** (the export FAB's action moved into the pill, `c2-glass-btn
 c2-glass-fab--brand`) in it, and `SettingsListChrome` (Users / Departments /
  Event Types) the same field + optional filter + action circles — the field
  never surrenders `--c2-pill-field-min`, so the circles pan (and on a 320px
  phone wrap to a second row) instead of squeezing the search box — with a
  **keyboard lift** (`.c2-pill-lift`, a
  `bottom` transition on the Affix root): while the OS keyboard is up the pill
  floats to its **measured** top edge + a 16px gap (`useKeyboardInset`,
  `src/lib/ui/keyboardInset.ts` — a settled `visualViewport` measurement, so it
  lands just above the keys whatever the keyboard height is, instead of a
  guessed `vh` fraction that overshoots), and drops back the moment the
  keyboard closes — even when the field keeps focus (swipe-down dismiss never
  fires `blur`). Parade rides the same keyboard lift while its roster-search field
  is open (C3). Each page **measures** the pill with `useElementHeight`
  (`src/lib/ui/elementSize.ts` — a callback ref, so the observer arms when the
  `Affix` portal mounts, reading `offsetHeight` so a `display: none` pill reports 0) and publishes it: Parade and Contacts set
  `--c2-bottom-chrome-height` (pill + gap) under `fab-page-pad` — Parade also
  floats the attendance bar one measured pill-height + 12px above the pill, and
  the class's hardcoded 65px FAB reserve now clears that floating bar. Contacts
  has no floating bar above its pill, so its var subtracts
  the class's hardcoded 65px FAB diameter and carries just pill + gap; the
  settings pages publish `--c2-settings-pill-height` for
  `.settings-pill-page-pad`, whose 58px CSS default keeps the pre-measurement
  frame honest. At `lg`+
  their top chrome rows are unchanged. **None of these pages rides the
  floating-chrome auto-hide above** — that is the calendar page alone: their
  pill (and Parade's attendance bar) stay put while the list scrolls, because
  that pill is the only path to the page's search and actions.
- **App-wide frosted glass (locked `subtle`).** Beyond the mobile cluster,
  the surfaces that overlap page content are translucent: the
  bottom nav, the settings tab strip, the desktop sidebar, the dashboard sticky
  chrome (view tabs + date nav + the mobile view-indicator line) and its inline
  buttons, the pinned horizontal
  grid headers (Week (H) day strip / hour ruler, Month weekday strip, Week (D)
  day header, Week (Grid) day header + all-day row),
  and the floating zoom/pan cluster and fullscreen toggle. The app **header** and
  overlays (modals, menus, popovers, tooltips, toasts) stay **opaque** — only
  page-level surfaces are translucent. The **sticky-left label columns** (resource/hour labels and
  the Week (Grid) day-header corner) also stay opaque so event chips scrolling
  beside them stay legible. Low-end devices (`c2-low-end`) fall back to tint only. The
  standalone round FABs (`c2-glass-fab--accent` / `--brand` / `--teal` without
  `c2-glass-btn` — the Contacts download, the
  settings-table FABs) are solid/opaque; the dashboard's tinted glass buttons
  (and the Parade attendance toggle, now a `c2-glass-btn` circle in the control
  pill) keep the frosted tint.
- **Period preservation on switch** (`switchTab` in `DashboardView.tsx`): a
  tab switch is a _filter/context_ change, so switching between two tabs of the
  same kind (or any two day-anchored kinds) keeps the current date; leaving
  Month for an anchored kind starts on today; leaving an anchored kind for
  Month keeps the anchor's month. The last-active tab is **not** remembered —
  the tap only updates `?view=`.
- **The active tab resolves** (`buildDashboardData`, `src/lib/dashboard/data.ts`)
  as URL `?view=` → the first tab in strip order. Title-template assignments (§ of
  [`event-lifecycle.md`](event-lifecycle.md)) stay keyed by **kind**, so all
  tabs of a kind share that kind's display template.

`/?view=` is now an id, the last-active tab is not remembered (a bare load
defaults to the first tab), and the device cookie no longer carries a view, so
**route/cold-start loading cannot shape its skeleton to the arriving kind**:
`loading.tsx` and the PWA launch shell (`public/loading.html`) show one plain
full-page loading box with the centered brand overlay (app icon breathing over
"Waking from Deep Sleep…"); the in-page transition skeletons inside `DashboardView`
still shape to the active tab's kind. The break-glass admin session
(`id="admin"`, no `users` row) renders a static single Month tab with view
management hidden.

## 1.2 Filters

Filtering has **one primary affordance**: a dedicated filter button (funnel icon + active-group-count badge, `FilterButton`) in the nav row
opens `FilterModal` (`src/components/FilterModal.tsx`). The nav row's date controls are the period label, the ‹ › steppers
and the **Select date** circle (the **Today** jump floats in the toolbar row at `lg`+ — compact tier: under the fullscreen button — / on the FAB row below `lg` — see the Today-jump bullet in §1.1); the chrome carries no help affordance of its own (the in-app Guide was removed in 1.456 — [`user-guide.md`](user-guide.md) is the documentation); Force refresh
is a header button, view management lives on the strip's right settings
button, and fullscreen is the shared `FullscreenButton` (floating top-right at `lg`+, inline in the mobile control pill below). Dashboards'
"Myself" quick action lives inside the filter dialog's **Users panel**; "Reset
filters" clears (role defaults).

The dialog is a **two-level sheet**: level 1 is one row per filter, level 2 is
that filter's own option list or field. A row names the filter over what it
currently does — **Calendars · All calendars**, **Users · 3 of 12 users**,
**Event Types · No event types**, **Event name · “night duty”** — with a chevron
that says it opens; tapping it fills the dialog with the list (at `lg`+ the two
levels sit side by side instead — the dialog wears
the `lg` (620px) modal size for exactly that budget,
[`desktop-responsive.md`](desktop-responsive.md) §1.9 — the open row highlighted,
Escape steps back a level before it closes the dialog, and focus lands back on the
row the panel opened from). One
gesture per group — *open it, tap chips* — replaces the four mechanics this dialog
used to mix: an inline badge grid, an Add/Edit trigger into a nested picker,
folder chips opening popovers, and a Show/Hide disclosure that hid Event Types
behind an extra tap for the most common pick.

**The rows read in the order the filters are applied** (1.446): calendars, users,
event types, then the free-text name **last**, under a hairline — because the name
matches against what those three left (`projectRangeEvents` → `filterEventsByText`,
`src/lib/dashboard/data.ts`). That position is the whole of how it is
communicated: this dialog carries no instructional copy, and a caption explaining
the order would have been the first thing to go stale. `level1Entries` owns the
order (pure, unit-tested), so the list cannot quietly be reordered out from under
the fact, and the free-text entry renders through the very same row component as
the groups — same 44px floor, same hover, same `aria-expanded` — which is what
makes it read as the fourth filter rather than as a field that wandered into the
list.

The rows' state words come from the same pure model Apply reads
(`src/lib/filters/filterDialogModel.ts` over `groupFilterState`): `All` / `None`
/ `"N of M"` / `Default`, where grid groups treat "all selected" as no filter and
search groups treat empty _and_ all-selected as no filter — "all-selected" being
a **set** comparison against the group's option ids, so a stored id that is no
longer an option is never read as "everything". Because each row says what its
empty selection *means*, the dialog no longer asks the user to discover that a
Calendars group with every chip filled and an empty Users group are the same
thing.

Because that word *is* the dialog's payload, it never rides a fill shade:
`.c2-filter-state` takes the text end of the accent ramp (accent-9 / gray-7 in
light, accent-4 / dark-2 in dark) after the shipped-first version measured
**1.66:1** for `c="accent"` on white and 3.33:1 for `c="dimmed"` — both under AA
at 12px ([`accessibility.md`](accessibility.md) §1.7). The row itself carries no
state graphic: 1.444 removed the amber inset bar, so the subtitle is the whole cue.

A panel is header + sections: back chevron, the group's own state word, its
**All / None** pair, a search box once the list is longer than
`FILTER_SEARCH_THRESHOLD` (12) options, then the group's sections. Each section
carries its own All/None pair, and its members are either listed inline or
**hidden behind the section's own group chip**:

- **A section that is a real group renders as one chip** — the group's name, a
  chevron, and nothing else (no count: 1.439 removed it) — and its option chips
  live in the chip's popup (`src/components/ChipPopover.tsx`, the same mechanic
  the wizard's event-type picker uses for a folder group: group name → tap → its
  chips). This is what stops a 40-department roster from becoming one wall of 200
  user chips.
- **The chips are content-width and pack left-to-right** (1.440/1.441): consecutive
  chip sections share one plain `<Group gap={6} wrap="wrap">` — the app's chip-cloud
  idiom, the same one the user picker's pool and the wizard's type step use — so
  `Dep1` takes 73px and `Dep1 (Engineering)` takes its 176px, several fit per row
  and a long label takes the row it needs. No equal-width grid cells: a chip is
  never wider than its own text.
- **A sub-department says so in its label** — `Parent (Department)`, e.g.
  `Dep1 (Engineering)`, from the nearest **shown** parent (the same rule `depth`
  uses: a parent with no members in the panel contributes neither an indent nor a
  qualifier). The label replaces the old left-indent;
  `hierarchyIndent` now applies only to inline sections. Top-level departments,
  "No department", the audit log's "Other" and any parent that is not shown keep
  the plain name.
- **Which sections group**: a department section (no admin flag exists — a
  department *is* its users' group name) and an event-type section the admin left
  collapsible (`event_type_groups.collapsible`, the wizard's own setting). A
  section the admin marked **inline** lists its chips straight away, as does any
  panel that has **one** section left (a search that narrows to one block shows
  its matches immediately instead of hiding them behind a chip).
- **A section's All / Clear pair lives inside its popup, pinned top-right** (it
  moved there in 1.439), so the panel row is the chip alone; an inline section —
  which has no popup — keeps its pair in its own header row.
- **The popup is multi-select and stays open while picking** (the wizard's tile
  closes on its single pick instead). Escape closes the popup and leaves the
  panel where it is — the sheet only steps back a level on the next Escape.
- **Nothing in the dialog focuses a text field by itself.** Entering a panel puts
  the caret on its Back button (it used to jump into the search box, which opened
  the phone keyboard before the user had asked for it, 1.439); the search box and
  the Event-name field are only focused by a tap — the name filter got its own
  panel in 1.446 and keeps that rule, landing on Back like every other panel.
- **Stepping back moves, too** (1.446): below `lg` the list slides in from the
  left as the panel leaves, mirroring the panel's own enter from the right, so
  "went back" and "reopened" are not the same nothing. `FilterModal` owns the
  level, so it says which way it moved (`data-nav`) in the same commit that
  re-mounts the list; at `lg`+ both levels stay put and nothing animates.

The **Myself** quick action (Users only) is an ordinary `SelectableBadge` chip
with a person glyph, sitting in the header band above the section chips — the
same one-tap toggle it always was, in the dialog's one visual idiom (1.439).

Options are **`SelectableBadge` chips** (`src/components/SelectableBadge.tsx` —
the app-wide 36px `--c2-chip-height` chip the user picker's pool and the wizard's
type step use, `aria-pressed` carrying the state, amber `accent-6` fill = in),
wrapping freely so a long user name breaks inside its chip instead of being
truncated. Because a chip's fill is colour, the meaning of a selection is always
said in words as well — the row state words, the panel header's state word and
the section counts — and the chip keeps a hairline plus the fill-vs-tint switch,
so picked and unpicked still differ in greyscale. A **group chip** prints no
count, so its closed state is the fill (all-in / partly-in) plus its
`aria-label`, which carries `n of m`; the count is also in the panel header and
the section's own popup.

The pair's second word names what an empty selection means in that group —
**None** (nothing will match) for a grid group, **Clear** (no picks, so nothing is
filtered) for a search group — and the row above says the same thing. Emptying a
grid group's last option now *does* empty it: the old dialog refused silently,
which read as a broken checkbox.

The pair belongs to the **group**, not to a section: **All** fills every option of
every section (all departments' users, all folders' event types) and **Clear**
empties them the same way, so a section chip is a way into a subset and never a
wall in front of the whole. Its buttons are enabled by what a click would change
— `groupDraftState`, *what is ticked* — and not by the state word beside it, *what
the selection means*, because in a search group those two disagree on exactly the
state the panel opens in: an empty Users draft already reads "All users", and
reading that word here left **All** disabled in the one place "all users in all
departments" has to be reachable from (1.446 — the write was always whole-group;
only the enablement lied). Filling every user still *applies* as no filter, which
is the storage rule above, not a bug: what the pair buys is the workflow of
filling everything in one tap and unticking the few you do not want.

The footer is the actions only — **Reset filters** (restore the role defaults; the
rows then read `Default`, because that is what Apply will store) · Cancel ·
Apply. 1.444 removed the `Showing: …` line that used to echo the rows: it said
nothing they did not already say, and on a phone it cost the option list a line.
**Reset filters** stays deliberately named apart from a group's **None** (an
explicit empty selection → an empty grid).

**Event Types keep the wizard's section order** — `buildEventTypePickerSections(eventTypes,
eventTypeGroups)` (`src/lib/eventTypes/groups.ts`): inline groups in display
order, then Ungrouped, then the folder groups, empty groups skipped — but the
dialog renders every section as the same header + rows; the folder/inline split
only decides the wizard's chips (`EventTypeGroupGrid` is now the wizard's
single-select type step). The group's flat `options` remain the canonical value
list for apply/count logic; sections are presentation only.

The **Users** panel renders the roster as chips grouped into department
sections (nested by `departmentId`/`departmentParentId`, ordered by
`departmentSort`), the acting user suffixed **(You)**, and the group's **Myself**
quick action as a chip in the header band. Filter scoping is **per tab**:
each tab stores its own Calendars/Users/Event Types/Event-name selection, and
clearing one tab's filters never touches the others.

The Users group's **option list is the whole active roster** (plus the acting
user and any pick already applied), deliberately **independent of the Calendars
filter**. An option list that followed the calendar selection made the same
`users` filter mean different things as the calendars changed: people of a
deselected department vanished from the list, an applied pick could lose its row
while still filtering, and "every listed user selected" could be normalised
to *no filter* and silently turn the filter off. Keeping the universe fixed means
the only way to reach "all users" is to actually select every active user —
which since 1.446 is one tap of the panel's **All**, not a department popup at a
time.

An optional **Event name** filter is the **last row of level 1** (1.446 — it used
to span the top of the sheet above both levels, where it read as the first filter
applied, and below `lg` it vanished when a panel opened; the dashboard is its only
caller). Tapping the row opens a level-2 panel with the same header recipe as a
group's — Back, the entry's name, its state word — over the one text field. The
field's own ✕ is its clear; there is no All/Clear pair, because that pair is the
vocabulary of an option group and this has no options. Its row state follows a
search group's grammar exactly: blank reads **All event names** (where Users reads
"All users"), a term reads as the term, quoted — `textRowState`, pure and
unit-tested. It is a case-insensitive **substring** match over the event's
typed name (`payload.rawTitle`) and its rendered title (`title`, after the view's
title recipe). Blank means "no filter"; it has no All/None and no role default.
It is staged in the same draft as the groups and persisted/applied through the
same Apply/Clear path, and it is applied **server-side while projecting the tab**
(`filterEventsByText` in `src/lib/events/textFilter.ts`, after
`resolveDisplayTitles`) — that is, **after** the calendar/user/type narrowing of
the same projection, which is the fact the row's last position under the hairline
says without a word of copy. Preloaded tabs and cold starts therefore resolve it
identically. Matching deliberately covers the typed name _and_ the composed title:
a name that the recipe wraps ("[AM] Logistics — HQ") still matches its plain text.

Filter storage & resolution:

- On the dashboard an active **Users** filter also narrows the rows of
  Day/Week (H)/Week (D) — `buildScheduleResources` takes a `userFilter`
  (`src/lib/events/schedule.ts`) and the Week (D) matrix reuses the same rows.
  An event matches a selected user when it is tagged on them **or** on a
  department they are an active member of (`eventMatchesUserFilter`, with the
  dept→active-member map from the roster), mirroring the clash occupancy model.
- The **Users option list** (`filterUsers` in the snapshot) is the active roster +
  the acting user + the tab's applied picks (`filterUserOptionIds` with
  `keepUserIds`, `src/lib/filters/filterUserOptions.ts`). It is not scoped by the
  Calendars filter, and an applied pick therefore always has a row in the Users
  panel —
  a stored filter can never be invisible or unremovable in the dialog.
- A tab's filter state lives **on the tab row** (`user_dashboard_views.cal_filter`
  / `users_filter` / `types_filter`, each JSON array or SQL `NULL`; plus
  `text_filter`, a nullable text substring). `NULL`
  means **role default** (admin: all calendars; non-admin: their own department;
  Users/Event Types: none) and is re-resolved on every render — a department
  added later shows up without touching the tab. An **explicit array** (including
  `[]` = a genuine "cleared" selection) is stored verbatim. The text substring is
  trimmed/capped and applied as typed — it has no role default and is not
  validated against live data.
- **Applying or clearing is a server action**, not a URL navigation: the client
  calls `saveDashboardViewFilters` (empty/role-default selections are stored as
  `NULL`), then re-renders from the server so the events refetch under the new
  filter set. Filters never travel in `cal/users/types` URL params. The modal's
  **Reset filters** button (then Apply) restores the role defaults (`NULL`); a group or
  section **None** stores the explicit empty array (an empty grid), which is the
  only path that resolves to "no events" (search groups instead treat both empty
  and fully selected as "no filter" — fully selected meaning the selection is
  exactly the group's listed options, by set). Applying is covered end-to-end: the
  dialog's **Apply** button spins through the server write, then the active tab's
  loading bar sweeps through the follow-up read
  ([`loading-transitions.md`](loading-transitions.md) §1.13.2).
  The write is **one statement** (`UPDATE … WHERE id AND user_id RETURNING`), so
  ownership and persistence cost one Neon round trip, and the action deliberately
  does **not** call `revalidatePath("/dashboard")`: the dashboard route is a thin
  client shell that reads no view data, and the strip/events come from the client's
  `/api/dashboard/load` re-read. Forcing the RSC re-render only added a full
  layout+page render (~66–75 ms server-side measured) to the Apply wait
  (`tasks/responsiveness-plan.md`).
- **Tab CRUD skips the RSC revalidation too.** `createDashboardView`,
  `renameDashboardView`, `deleteDashboardView`, `reorderDashboardViews`,
  `changeDashboardViewKind` and `addSharedDashboardView` all resolve after their DB
  write; the client's manage dialog calls the dashboard's `revalidate()` (or navigates
  with `force`) and the strip repaints from that data read. The writes are as short as
  the work allows: create = cap probe + one INSERT with the next `sortOrder` computed in
  SQL; rename = ownership + UPDATE in one `RETURNING`; delete = ownership probe +
  last-view guard + DELETE in one CTE; reorder = one batched
  `UPDATE … FROM (VALUES …)` instead of a transaction of N UPDATEs. Measured ~44–67 ms
  per action vs ~92–120 ms before.
- Stored ids/names are re-validated against live calendars/users/types on every
  dashboard read (stale entries drop out; an all-stale list degrades to the role
  default), exactly like the URL params they replaced.
- **Access is unrelated to filters.** A user's department membership — or any
  extra department calendars granted to them — has nothing to do with which
  departments they can filter: every user can always select _every_ department
  in the Calendars filter (the reads are not access-gated). Cross-department
  grants affect only Google Calendar sharing/roles
  ([`roster-sharing.md`](roster-sharing.md) §1.5), and a non-admin's **role
  default** stays their own department — extra grants never expand it.
- The Parade State page mirrors the same split: its filters live on the
  `user_preferences.parade_cal` / `parade_users` row (empty = all), applied via
  `saveParadeFilters` ([`ui-state.md`](ui-state.md)).

```mermaid
flowchart LR
 FB["FilterButton (nav row)<br/>icon + active-group badge"] --> FM["FilterModal<br/>(two-level sheet)"]
 ROWS["Level 1: one row per group<br/>(name · what it does · chevron)"]
	ROWS --> CAL["Calendars panel<br/>(selectable chips + All/None)"]
 ROWS --> US["Users panel<br/>(search + department chips + Myself)"]
 ROWS --> ET["Event Types panel<br/>(group chips + the admin's inline groups)"]
 FM --> FOOT["Pinned footer (actions only)<br/>Reset filters · Cancel · Apply"]
 FOOT --> APPLY["saveDashboardViewFilters<br/>(server action)"]
 APPLY --> ROW["active tab row<br/>(cal/users/types, NULL = role default)"]
 ROW --> RESOLVE["buildDashboardData (data.ts)<br/>validates ids vs live data"]
 RESOLVE --> DEF["role default"]
```

## 1.3 Week (D): the custom week matrix

A tab whose kind is `weekv2` renders a custom week matrix — **7 day-columns × the same resource
rows as Day/Week (H)** — in `WeekMatrixView.tsx`
(`src/app/(protected)/dashboard/WeekMatrixView.tsx`). No Mantine Schedule component
fits this shape, so the view is hand-built.

Cell binning is pure and unit-tested in `src/lib/events/weekMatrix.ts`:

- **`coveredDays(event, week)`** — the week days an event's naive start/end
  range occupies; all-day events carry an _exclusive_ end date, so the final covered
  day is the end date minus one.
- **`buildWeekLanes(events, week, memberships)`** — one `WeekSpan` per event per row,
  merged into non-overlapping lanes by greedy interval partitioning (sorted by
  startDay → start time → title). Lane `n` renders on grid row `n + 1` of the
  resource row's nested grid. Row semantics (`rowsForEvent`, `departmentRowId`)
  match the schedule views exactly: events with no row still appear when they are
  **external** (pinned to their calendar's department row); unlinked non-external
  events are dropped. A multi-day event is a single span across its covered columns.
  A `memberships` map (department id → active member user ids) expands each tagged
  department to its active members' rows, so a department-level event shows in
  every member's cell, not just the department row — matching the clash occupancy
  model ([`event-clashes.md`](event-clashes.md) §1.2).

## 1.4 Data flow shared by all views

All views read through the same range/month helpers — never `integration.listEvents`
directly ([`events-cache.md`](events-cache.md)):

- Week (H) and Week (D) both use the same `fetchRangeEvents` 2-month read, so the
  cache, the dashboard filters and the force-refresh nonce are inherited unchanged
  by Week (D).
- The Month view range-reads the months its natural (4–6) week grid displays
  (`monthGridMonths()`, `src/lib/events/datetime.ts`).
- Tabs are **not** preloaded as a strip. After the active context is fresh,
  `DashboardScreen` calls `/api/dashboard/preload` once per active tab + anchor,
  which reads only that tab's previous/next month in one pass (see
  [`pwa-offline.md`](pwa-offline.md) §1.18). A tab's `/api/dashboard/load` runs only
  when it is tapped — never on hover/focus/press — so a tab the user
  never opens ships no payload. The old all-tab union read was the
  largest source of Neon egress ([`neon-usage.md`](neon-usage.md)). "Tapped" means
  **at tap time**: the step's own read is armed through the same deduped
  speculative path the chevron hover uses (`armStepRead` → `prefetchContext`),
  because the RSC-commit-gated decision skipped a cold target — on a slow
  connection that left a tapped period with no read in flight at all
  ([`loading-transitions.md`](loading-transitions.md) §1.9.3).
- **Tab switches are optimistic, decoupled from the router.** A tap sets a
  `previewView` in `DashboardDataContext`; `DashboardScreen` resolves the
  displayed context from `previewView ?? searchParams.view`, so a warm tab paints
  immediately instead of waiting for the RSC round-trip that updates
  `useSearchParams` (a warm tab's data is already local — the route payload was
  the only lag). The `router.push` still runs for persistence/back-forward; the
  preview is transition-aware: it stays while `DashboardView` reports a pending
  router transition, clears once `?view=` catches up, and reverts immediately if
  the transition ends without the URL matching. That report goes through
  `markNavigationPending`, which arms a `PREVIEW_STALL_MS` watchdog, so a transition
   that never produces a pending edge still releases the preview on the same ceiling
   (`DashboardView` clears the timer on the pending edge and on unmount). `DashboardView` also
  `router.prefetch`es a tab's clean target URL on intent (hover/focus/press), so
  the URL catches up promptly without prefetching every tab on every date change.
  (`docs/loading-transitions.md` §1.10/§1.13.2.)
- Wide grids (Day/Week (H)/Week (D), plus Month once its fit-width zoom makes it
  overflow) pan horizontally through `useGridPan` + `GridPanControls`
  ([`grid-pan.md`](grid-pan.md)); the dashboard chrome can go fullscreen
  through immersive mode ([`immersive-mode.md`](immersive-mode.md)).
- **Event-chip text alignment & mobile padding.** Every grid chip's title is
  **vertically centered at all widths**. The `ScheduleEvent` inner box is
  switched to column-flex centering (`display: flex; flex-direction: column;
justify-content: center`) so a single-line title no longer hugs the top of the
  fixed-height cell — the library defaults to `display: block; line-height: 1`,
  which pools all the leftover height below the text. Column direction keeps the
  title a full-width block item, preserving the `nowrap` chips'
  `text-overflow: ellipsis` (the same maneuver the library uses at
  `max-height: 18px`). App-owned classes (`c2-schedule-event` /
  `c2-event-inner`) are attached to the library part through the theme's
  `ScheduleEvent` `classNames` (`src/lib/theme.ts`, matched by the component's
  `__staticSelector` string — no `@mantine/schedule` import), then overridden in
  `globals.css` with a two-class selector that beats the library's `.m_*` rule.
  All grid chips (Month / Day / Week (H) / Week (Grid) / per-department
  Resources) render through `ScheduleEvent`, so one rule covers them.
  **Month chips render at the dense-grid chip size — 11px — at every tier.** The
  month cell is the only grid whose chips compete with a label of their own (the
  14px day number), and the earlier rule forced the two equal at ≥800px; at 14px
  the chips outshouted the dates they sit under, so the grid scanned as a list of
  titles instead of a calendar. The size is now one token, `--c2-grid-chip-fz`
  (11px — the app's floor for meaningful text, see
  [`ui-ux-improvements.md`](ui-ux-improvements.md) §1.5.2), applied by
  `.c2-month-grid .c2-schedule-event .c2-event-inner` in `globals.css` with **no
  width gate**: the `c2-month-grid` theme hook marks every month root, so the
  `c2-month-grid--full-desktop` modifier and its `@media (min-width: 50em)`
  belt-and-braces floor are **deleted, not parked**. The day number deliberately
  stays `--mantine-font-size-sm` (14px) — the date is the cell's anchor and the
  chip is secondary text. Keeping the month root in the selector is what scopes
  the rule: the two-class `.c2-schedule-event .c2-event-inner` is shared by every
  grid, so Day / Week (H) / Week (D) / Resources chips stay at the library's
  12px. That 3-class specificity (0-3-0) also outranks the library's
  `@container (max-height: 18px)` auto-size tier (0-1-0 — `:where()` contributes
  nothing), so the 9px text tier can never fire inside the month grid at any
  width.
  Separately, on the mobile band (`max-width: 39.99em`, below the app's `lg`
  breakpoint) the inner box's padding is tightened from the library's `3px 4px`
  (`4px 6px` at `size="md"`) to `1px 2px`, so more of a small chip's width is
  text; that padding rule stays mobile-only. At `lg` the month chip's **block**
  padding is dropped to `0` and its line-height tightens to **1.1** on the same
  3-class selector: the fitted chip count (`monthFitChipCount`, §1.8.1) is
  solved at a 15px slot minimum, which leaves a 13px inner box, and the 11px line
  box at 1.1 (12.1px) needs it all. Phone chips keep the library's 1.25
  line-height and their 1px block padding — their natural 24px slot has room.
  The chip **root's** own 1px padding (the library's `.m_1ac94670`) is zeroed for
  this grid at every width (`.c2-month-grid .c2-schedule-event`): that inset was
  half of the old 4px visible gap between two chips, so the gap is now **2px**
  and each bar is 2px taller inside the same slot.

## 1.5 My-entry highlight

The logged-in user's entries are visually distinguished in every view, so a
roster member can spot their own rows/chips without reaching for the Users
filter. "Mine" means the event was **tagged on the current user or on a
department the current user is an active member of** — exactly the Myself
quick-filter's semantics (`eventMatchesUserFilter`,
`src/lib/events/userFilter.ts`; the organizer counts only when self-invited, and
a tagged department matches every active member, matching the schedule rows and
the clash occupancy model). The highlight is
unconditional (it stays on when the Myself filter is already active) and only
exists for roster members: an admin without a roster row gets the event-level
highlights but no row tint (the same boundary as `onlyMeAvailable`).

Per-view mechanics (all client-side — no cache or server impact):

- **Week (H) / Day / Week (D) — whole-row tint.** `renderResourceLabel`
  (DashboardView) renders the current user's label as a `data-c2-my-row`
  marker span (amber dot + semibold shortname). Structural CSS `:has()` rules
  in `globals.css` — the label cell is the only element containing the marker
  directly, and the row the only element containing it through a direct child
  — tint exactly those two elements (label cell: accent-1 + inset accent-6
  bar; row: accent-0). Mantine rows/slots are transparent by default, so the
  row background shows through and events sit above it. The Week (D) matrix
  additionally tints its day cells uniformly (the row tint wins over the
  today tint there).
- **Month — top rows + chip ring.** `MonthView` assigns each day's rows
  greedily in input order, so the events array is pre-sorted with
  `sortMineFirst()` (`src/lib/events/mineFirst.ts`, pure and unit-tested):
  the user's events first, each block time-sorted — they claim the top rows
  of every day (the topmost _non-conflicting_ row: an earlier-placed multi-day
  event can still hold row 1). With `maxEventsPerDay` this pushes more of
  _other_ events behind "+N more" on dense days — the intended trade-off.
  The user's chips (and their copies in the "+N more" popup) get an amber
  ring via the `renderEvent` hook (`c2-my-event`, `globals.css`).
- **Agenda — row highlight, time order kept.** The Agenda tab and the month
  day modal pass a `renderEvent` that adds `c2-my-agenda-event` to the
  user's rows: amber left bar + light tint + semibold title. The
  chronological order is intentionally not changed.
- **Agenda — swipe to change day.** Both agenda listings (the tab and the day modal)
  support a horizontal swipe to change day (`useDrag`, `DAY_SWIPE_THRESHOLD`) for every
  pointer. The gesture is deliberately unannounced: no caption explains it — the day
  header's ‹ › chevrons are the visible affordance, and the swipe simply reaches the
  same day faster. A swipe arms a one-shot click-suppression flag (`swipedRef`) so the
  synthesized click a mouse drag emits on release can't open the row it ended over; the
  wrappers clear it on every `pointerdown`, so a touch swipe (which emits no trailing
  click) can never swallow the next event tap.
- **Agenda day modal — one scrollport.** The modal is a fixed flex column
  (`styles.content`/`styles.header`/`styles.body` on its `MotionModal`): the dated
  header and the "New event" footer keep their height, and the day list
  (`overflow-y: auto`, `flex: 1 1 auto`, `minHeight: 0`) is the **only** scroller.
  Desktop lets the list fill the dialog instead of an `84dvh` cap; phones keep the
  `56dvh` cap so the floating chrome still owns the bottom. A short viewport
  flex-shrinks the list rather than making the dialog's content scroll a second time.

Colors: the brand amber `accent` family (secondary `#FBC02D`) — distinct from
the event-type colors and the blue `brand` accents used for today/primary. The
tint backgrounds switch on color scheme via the `--c2-my-row-tint` /
`--c2-my-label-tint` custom properties (defined in `globals.css`, consumed by
the `:has()`/agenda rules and — inline — by the Week (D) matrix): light mode
uses the near-white accent-0/1 creams; in dark mode those would glow on the
dark body, so both go to the darker olive amber (row `#3d3200`, label
`#4a3c00` — the same `#3d3200` Parade State uses for its dark-mode amber card).
The accent-6 bars, dot and chip ring are unchanged across schemes.

```mermaid
flowchart LR
 U["currentUser<br/>(session)"] --> M["myEventIds<br/>(eventMatchesUserFilter)"]
 M --> SM["sortMineFirst → MonthView events<br/>(top rows per day)"]
 M --> RE["renderMyMonthEvent / renderMyAgendaEvent<br/>(c2-my-event / c2-my-agenda-event)"]
 U --> ML["renderResourceLabel<br/>(data-c2-my-row marker)"]
 ML --> CSS[":has() rules (globals.css)<br/>(row + label cell tint)"]
 U --> WM["myRowId → WeekMatrixView<br/>(uniform day-cell tint)"]
```

## 1.6 External-event highlight

Events created directly in Google Calendar (no `Created in cloudy2` marker and no
notes block — `isExternalEvent`, [`event-lifecycle.md`](event-lifecycle.md)) carry
`payload.external === true` at read time (`mapCalendarItem`,
`src/lib/events/queries.ts`). Every dashboard view marks them with a **purple**
treatment, in parallel with the amber "mine" language above: amber says "yours",
purple says "created outside the app". An external event can never be _mine_
(it has no recorded creator), so the two highlight classes never collide on one
event.

Per-view mechanics (all client-side over the same `renderEvent` / render-hook
pattern as §1.5 — no cache or server impact):

- **Month — purple chip ring.** `renderMyMonthEvent` (DashboardView) also adds
  `c2-ext-event` to external events; `globals.css` outlines the inner chip
  element (the child carrying the rounded background, exactly like the amber
  `c2-my-event` ring) — including the copies in the "+N more" popup, which
  share the `renderEvent` path.
- **Agenda — purple row bar.** The Agenda tab and the month day modal both pass
  `renderMyAgendaEvent`, which adds `c2-ext-agenda-event` to external rows:
  purple left bar + tint + semibold title. Chronological order is kept, as with
  §1.5.
- **Day / Week (H) — purple block ring.** A shared `renderScheduleEvent` hook
  (new on Week (H); Day folds it into its existing all-day sticky-title hook)
  appends `c2-ext-slot-event` to the event root for external events. The root's
  single child is the chip in every shape — the ScheduleEvent inner box for
  timed events and Week (H) all-day bars, and Day's custom all-day Box — so one
  `> *` outline rule covers all of them.
- **Week (D) — purple banner ring.** The matrix banner's inner Box carries the
  rounded background (and the event's 1px border) itself, so it gets the
  self-ring class `c2-ext-ring` instead of the `> *` variant.

Colors: Mantine's built-in `purple` family — deliberately distinct from the
brand amber (`accent`, mine), the brand blue (`brand`, today/primary) and red
(errors / KAH warnings), so the highlight can't be misread as any of those.
`purple-6` holds on both light and dark bodies for the ring and bar; the agenda
tint switches on color scheme via `--c2-ext-row-tint` (light: near-white
`purple-0`; dark: deep purple `#241a45`, mirroring the mine row's olive-dark
pattern) next to the `--c2-my-*` properties in `globals.css`. Event body colors
are untouched — the highlight is purely additive (ring / bar / tint), so the
department-calendar colors of untyped events keep their meaning.

```mermaid
flowchart LR
 E["payload.external<br/>(isExternalEvent, read time)"] --> M["renderMyMonthEvent<br/>(+ c2-ext-event chip ring)"]
 E --> A["renderMyAgendaEvent<br/>(+ c2-ext-agenda-event bar)"]
 E --> S["renderScheduleEvent / Day all-day hook<br/>(+ c2-ext-slot-event block ring)"]
 E --> W["WeekMatrixView banner<br/>(+ c2-ext-ring)"]
 M --> C["globals.css<br/>(purple outline / bar / tint)"]
 A --> C
 S --> C
 W --> C
```

## 1.7 Timeline zoom (Day, Week (H) and Week (Grid))

The Day and Week (H) schedule views can zoom their hour columns in and out, so the
user can fit more of the day/week in view (overview) or expand it for detail. One
**shared** zoom level scales the width of every hour slot; it does not change the
slot granularity (still 60-minute columns) or the row height.

**Gutter reclamation (canvas only).** The dashboard's content sits inside the
shell's `md` gutter (16px each side, `--app-shell-padding`). At fit the grids fill
that padded width, but any zoomed-in grid overflows into a horizontal pan — so the
gutters become dead space. Whenever the shown view's horizontal zoom is above its
fit/base level (`reclaimGutter` in DashboardView: Month `monthZoom > 1`,
Day/Week (H) `zoom > 1`, Week (D) `weekMatrixZoom > 1`, Week (Grid) columns
`gridWeekColZoom > 1`), an **inner canvas wrapper** inside the padded
`weekBoxRef` is flushed to the shell edges (`margin-inline: calc(-1 *
var(--app-shell-padding))`, `overflow: clip`), reclaiming ~16px of visible content
per side. The pinned strips and grid live inside that wrapper and widen together,
so weekday/ruler/column alignment is preserved; the tabs, date-nav and their
buttons (and the floating zoom/pan + fullscreen controls, which anchor to the
padded `weekBoxRef`) never move. Returning to fit restores the gutter. Week
(Grid)'s default 2× column zoom means that tab reclaims immediately unless the
user zooms out; Agenda has no zoom and never reclaims.

**Animated zoom (single JS clock).** The zoom is eased rather than snapped, and
the width/slot and the scroll re-anchor are driven by **one** rAF loop so they
can never diverge. React publishes the active view's zoom multiplier as
`--c2-zoom` on the canvas wrapper (plus `--c2-slot-base` for the schedule slot)
and, separately, the Week (Grid) row multiplier as `--c2-row-zoom`; every zoomed
width/slot derives from `var(--c2-zoom-anim, var(--c2-zoom))` — Month's
`monthViewInner` and the weekday strip (`calc(<zoom> * 100%)`), Week (Grid)'s
inner/header/all-day rows (`calc(max(1, <zoom>) * 100%)`), the schedule slot +
ruler (`calc(var(--c2-slot-base) * <zoom>)`), and the Week (D) matrix's day
template/min-width (`calc(112px * max(1, <zoom>))`) — while the Week (Grid) hour
rows derive from `var(--c2-row-zoom-anim, var(--c2-row-zoom, 1))`: the row zoom
is handed to Mantine's `slotHeight` prop as
`calc(3.5rem * var(--mantine-scale) * <rowZoom>)`, so `--week-view-slot-height`
tracks the wrapper var and the grid animates **without a re-render** (its event
positions are percentage-based and its JS never reads `slotHeight` numerically).
On a zoom change `animateZoom` (`src/lib/ui/zoomAnim.ts`, `MOTION.zoom`, the
house `cubic-bezier(0.22, 1, 0.36, 1)`) writes the axis's override var
(`--c2-zoom-anim` / `--c2-row-zoom-anim`) **and** the anchored scroll from the
same interpolated value each frame, then clears the override; the in-flight
registry is keyed per `(element, var)` so the two axes can animate the same
canvas wrapper concurrently.
The scroll is re-anchored by `scrollAnchorTracker`, which captures the
time-content point under the anchor at the start zoom and re-centres it using the
**measured** current content size (`scrollWidth` / `scrollHeight`) and the
**current** viewport size, clamped to the real max; a `label` subtracts the fixed
leading offset that doesn't scale (the horizontal slot-label column, or the
vertical sticky day-header + all-day row). Measuring (rather than using the zoom
ratio) is what makes the last step — zooming out to 100%, where the canvas gutter
morphs and the wrapper/viewport both resize — land without a jump; a fixed-ratio
re-anchor assumed a constant viewport size and overshot the shrunken `maxScroll`,
so the browser clamped it. The row axis needs the same treatment because the
Week (Grid) `ScrollArea` is `maxHeight`-bounded: at low row zoom its viewport
shrinks with the content, and the sticky header/all-day row above the slots don't
scale. The grid viewports also set `overflow-anchor: none` so the browser's own
scroll anchoring can't fight it. This replaced an earlier CSS-transition +
separate JS tween, which drifted (two clocks → the content slid/recoiled) and
whose registered custom-property transition didn't run in Chrome (the columns
snapped).
Motion collapses (instant) under `prefers-reduced-motion: reduce` or the
`c2-low-end` tier, matching the CSS override; only the canvas gutter
`margin-inline` still animates via CSS (`.c2-gutter-anim`).

Week (Grid) is different: it is a conventional 7-day grid whose right-edge
cluster carries **two independent zoom pairs split around the right pan arrow**
— **columns** above it and **rows** below (each side behind its own divider),
each with its **own** remembered level
(`dashboard.gridWeekColZoom` / `dashboard.gridWeekRowZoom`, so neither affects
the Day / Week (H) column widths):

- **Columns** (`gridWeekColumnWidth`, `width = max(1, zoom) × 100%`): scales the
  day-column width. **Defaults to 2× fit** (`GRID_WEEK_COL_ZOOM_DEFAULT` — a
  fresh device opens the grid zoomed in and panning); floored at the fit level
  (its pair disables zoom-out there), so columns never shrink below the
  viewport width (which would leave empty space beside the grid). The
  day-header, all-day and column rows all take the same multiplier, so they
  stay aligned while the grid overflows; at that point the full pan controls
  (drag + edge arrows, `useGridPan`) appear, exactly like Week (H)/Day. A
  layout effect re-anchors the horizontal scroll (measured, accounting for the
  fixed slot-label column) so the day under the viewport's center stays put.
- **Rows** (`gridWeekSlotHeight`, base 3.5rem/56px): scales the hour-slot height
  across the full `0.25–6` range (default 1) and is **animated** like the
  horizontal zooms (ROW_ZOOM_VAR above); a layout effect re-anchors the vertical
  scroll (measured, minus the sticky header/all-day offset).
- **Internal scroll (pinned header + all-day row + left column).** The grid's
  `ScrollArea` is **viewport-bounded** (`scrollAreaProps.style.maxHeight` — the
  viewport minus the shell offsets and `--c2-weekgrid-bottom-budget`, which is
  **0 at every breakpoint**: the grid runs flush to the bottom nav on mobile
  with the floating FABs allowed to overlay its bottom-right, and flush to the
  viewport bottom at `lg`; the page drops its own bottom padding via
  `.weekgrid-page-pad`, which at `lg` also reclaims Main's bottom padding with a
  negative margin), so it scrolls **internally** rather than growing the page.
  At `lg` the whole grid is additionally **lifted behind the sticky chrome** (a
  negative top margin on the shared `.c2-gutter-anim`) so the hour rows scroll
  under the frosted chrome like every other week view, while the library's day
  header and the app's all-day row are **re-pinned below the chrome**:
  (`weekViewHeader` gains `top: <chromeHeight>`, and `weekViewAllDaySlots` becomes
  `top: calc(<chromeHeight> + var(--week-view-week-day-height) - 1px)`) so they
  stay pinned while the hour rows scroll. Below `lg` the top chrome is just the
  name strip and the grid runs flush to the bottom nav again (the floating
  pill/FAB rows overlay its bottom edge, §1.1). The sticky chrome is stacked above
  both the library's timed-event root (`z-index: 3`) **and** the app's highlight
  classes (`.c2-my-event` / `.c2-ext-event`, `z-index: 4` in globals.css):
  **regular events (3) < highlighted events (4) < hour labels (5) < all-day row
  (6) < day header (7)**. Without that headroom the in-day chips paint over the
  all-day row / pinned column once the grid scrolls. The **left label column**
  (week-number corner, "All day", hour labels) is `position: sticky; left: 0`
  too, so it stays put while the columns pan (they overflow by default at the 2×
  zoom); the hour labels need `weekViewInner { overflow: visible }` to escape the
  library's `overflow: hidden`, which would otherwise trap the sticky in a
  scrollport that never scrolls. Once scrolled (the library sets `data-scrolled`
  on the day header), a globals.css rule
  (`c2-weekgrid-head[data-scrolled] + c2-weekgrid-allday`) puts a 1px bottom line
  - drop shadow under the all-day row so events visibly pass beneath the block.
    That bound is also why `startScrollTime` (open at the current time) and the
    row-zoom re-anchor — both read the viewport's `scrollTop` — work here. Unlike
    Month / Day / Week (H) / Week (D), which page-scroll with pinned strips
    rendered outside their scrollers.
- The cluster anchors to the grid's **visible-slice center** like every other
  view — the right pan arrow slot's center lands on it — with the columns pair
  above and the rows pair below; the arrow slot (and its dividers) is reserved
  even when the grid fits without overflowing, so the pairs never shift while
  panning. (Anchoring to the visible slice, not the raw viewport center, keeps
  the cluster below the sticky chrome; a viewport-centered cluster reached the
  floating fullscreen toggle at the top-right on short viewports. The row zoom
  changes the grid's height, but on a grid taller than the viewport the visible
  slice — and so the anchor — is stable, the same contract as the other views.)
  The row pair is passed as the cluster's `secondaryZoom` group.

The rest of this section describes the shared horizontal mechanism.

- **Levels**: discrete `0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6` (`ZOOM_LEVELS`,
  `src/lib/ui/slotZoom.ts`); `1` is the default (today's fixed widths) for the
  Day / Week (H) timeline zoom and the Week (Grid) rows — the Week (Grid)
  columns default to `2` (2× fit, see above). The buttons
  step one level at a time and clamp at the extremes (disabled there).
- **Controls**: `GridNavControls` (`src/components/GridNavControls.tsx`) — the zoom
  in/out pair lives in the **same right-edge control cluster** as the right pan
  arrow (zoom +/− on top, a divider, then the pan arrow), with the left pan arrow
  edge-anchored on the left; the pair is the familiar map-controls layout and can
  never overlap the pan arrow. The **whole cluster is centered** on the grid's
  visible-slice center (zoom pair above, right pan arrow below); the left pan
  arrow stays edge-anchored at that center, so the right pan arrow now rides
  below it ([`grid-pan.md`](grid-pan.md)).
  Rendered whenever the schedule grid is shown (skeleton/empty excluded) — unlike
  the pan arrows it shows even when the grid fits without overflowing.
- **Pinch-to-zoom (touch).** Every zoom site is also pinchable: a two-finger spread
  drives the **same discrete levels** (the `clampZoom` / `clampGridWeekColZoom` /
  `clampMonthZoom` helpers snap the raw scale, so persistence and the re-anchor
  effects need no special casing). `usePinchZoom` (`src/lib/ui/pinchZoom.ts`)
  attaches **native, non-passive** touch listeners to the ScrollArea viewport
  (React's touch handlers are passive at the root, and `preventDefault` is what
  stops the browser's own page pinch); the grids pass `touch-action: pan-x pan-y`
  through `useGridPan` so native panning keeps working — the same value the whole
  document now carries, which makes this gesture the **only** pinch on the page
  (the browser's own page magnification is off app-wide,
  [`accessibility.md`](accessibility.md#18-page-zoom-policy) §1.8). The Week (Grid)'s initial
  finger spread picks the axis (side by side → columns, stacked → rows) and locks
  it for the gesture; Month / Day / Week (H) have a single axis. The zoom
  re-anchors on the **pinch midpoint** — both re-anchor helpers take an optional
  focal offset (default: the viewport centre, the button contract) — so the
  content stays under the fingers, and the level is announced once on release.
- **Mechanism**: each view reads its slot width from a CSS variable on the view root
  (`--resources-week-view-slot-width` / `--resources-day-view-slot-width`). Mantine
  sizes the day container from that var and lays every event out as a **percentage**
  of it, so changing the var re-lays out slots _and_ events with no JS geometry work.
  `DashboardView` computes the zoomed width (`weekSlotWidth` / `daySlotWidth`) and
  writes it to the var through the view's `style` prop (the Schedule CSS-var gotcha —
  [`desktop-responsive.md`](desktop-responsive.md)).
- **Rulers follow**: the pinned hour ruler and the Week (H) day-label strip follow the
  slot width through a `useLayoutEffect` that probes the var from the DOM and publishes
  it as `--ruler-slot`. Both are a **viewport-width wrapper**, translated by `-scrollLeft`
  via a direct DOM transform on the scroll frame — no re-renders — with only the cells
  that can intersect the viewport rendered (absolutely positioned at their global day /
  slot offsets). The wrapper itself must NOT clip (`overflow: visible`; the parent box
  clips to the viewport): an `overflow: hidden` on the wrapper would keep every cell
  beyond its own (viewport-width) box out of the layer's paint, so translating it could
  never reveal them. The day
  window follows the leftmost visible day; the ruler window advances in 8-slot batches.
  Rendering just the visible window (instead of a full 168-slot / 7-day track) keeps the
  composited layer small, so the labels track the pan smoothly instead of re-rastering
  tiles on the fly. A window update re-renders only the small strip (each registers a
  one-shot advance callback), never the whole dashboard. `zoom` is in that effect's
  dependency list, so both strips re-measure on every zoom change.
  - **Ruler height is explicit** (`1.15rem`): every ruler cell is absolutely positioned,
    so without a set height the sticky strip would collapse to 0px and hide the hour
    markers.
  - **Day labels are anchored, not column-fixed.** A day column (24 slots) is far wider
    than the viewport, so a label fixed at a column's left edge is only visible near
    that edge and "scrolls away" while panning. Instead each label's `left` is clamped
    against the per-frame `--c2-scroll-x` (published alongside the wrapper transform):
    the leftmost visible day's label stays pinned at the strip's left edge while its
    column pans through the viewport, handing off at the day boundary — so a date label
    is always visible during a horizontal pan, on any viewport width.
- **Persistence**: the level is remembered per device in the `cloudy2.ui` cookie as
  `dashboard.zoom` — not URL-backed (zooming never navigates), so it is read from the
  raw cookie and seeded into the client state before first paint (no width jump on
  relaunch). See [`ui-state.md`](ui-state.md).
- **Scope**: the shared horizontal level covers Day and Week (H). Week (D) — its
  columns are day-granularity, not hour slots — and Month and Agenda are
  unaffected. (Week (Grid) uses the vertical variant with its own level, above.)
- **Re-anchoring**: zooming keeps the time that was at the viewport's _center_
  centered — a `useLayoutEffect` (declared before the ruler measurement effect)
  re-anchors `scrollLeft` from the previous/next slot-width ratio via the pure
  `reanchorScrollLeft` helper, subtracting the zoom-invariant label-column width
  before scaling and re-adding it after. See `src/lib/ui/slotZoom.ts`.

```mermaid
flowchart LR
 B["Zoom in / out<br/>(GridNavControls cluster)"] --> S["zoom state<br/>(DashboardView)"]
 S --> W["weekSlotWidth / daySlotWidth<br/>(slotZoom.ts)"]
 W --> V["CSS var --resources-*-view-slot-width<br/>(view root style)"]
 V --> G["Mantine grid re-lays out<br/>slots + events (percentage-based)"]
 V --> M["useLayoutEffect re-measures<br/>(zoom in deps)"]
 M --> R["pinned hour ruler +<br/>Week (H) day-label strip"]
 S --> A["reanchorScrollLeft effect<br/>(re-anchors scrollLeft)"]
 S --> C["dashboard.zoom cookie<br/>(usePersistDashboardNav)"]
```

## 1.7.1 Week (Grid) all-day overflow

Mantine's `WeekView` renders all-day events in a **fixed-height strip** whose
chips are half the strip tall (`top: row * 50%`, `height: 50%` of
`--week-view-all-day-slots-height`, default `3rem`), and clips the events layer
with `overflow: hidden`. Only the **first two lanes** are therefore ever
visible; a third and beyond are clipped and only revealed transiently on
hover/focus-within — never on touch. The app does not fight that layout: the
strip keeps its two lanes, and the events in the hidden lanes are surfaced
behind an **inline `+N more`** trigger that replaces the stock "All day" label
in the strip's sticky-left cell.

- **Pure binning** (`src/lib/events/gridWeek.ts`):
  `gridWeekAllDayLayout(events, days, visibleLanes = 2)` mirrors the library's
  classification (`allDay = isMultiday || isActuallyAllDay` — a multi-day timed
  event shares the strip, a half-day `00:00–12:00` / `12:00–24:00` event stays
  on the timed grid, out-of-week events are dropped) and its `sortEvents` +
  greedy `assignEventRows` lane assignment, returning `{ laneCount, hidden,
hiddenIds }`. Because the assignment is replicated exactly, `hidden` matches
  precisely what the library clips.
- **Grid suppression** (`renderGridWeekEvent`, the Week (Grid) `renderEvent`):
  the Month renderer's amber/purple highlight classes, plus a `display: none`
  placeholder for every all-day chip whose id is in `hiddenIds` — so the hidden
  lanes no longer bleed out on hover and leave the a11y tree. They stay
  reachable from the popover.
- **`+N more` trigger**: Mantine's own `MoreEvents` component (the same one the
  Month view's built-in overflow uses) overlaid on the strip's sticky-left
  "All day" cell, rendered only while the view is Week (Grid) and
  `hidden.length > 0`. The library owns that cell, so the trigger is an
  absolutely-positioned overlay anchored to `gridSlideRef` (which is
  `position: relative`); its geometry mirrors the library's
  `--week-view-week-day-height` / `--week-view-slots-label-width` /
  `--week-view-all-day-slots-height` defaults because the overlay sits outside
  the `WeekView` subtree and can't inherit those vars. While the trigger shows,
  the stock "All day" text is hidden (`fontSize: 0` on `weekViewAllDaySlotsLabel`)
  so the cell reads as the trigger alone; it fills the cell for a full-cell tap
  target and opens `bottom-start` so its popover drops to the right. The popover
  lists the hidden all-day events (day-prefixed via `renderEventBody`) and opens
  the shared `EventDetail` on tap. One week-level trigger — the strip height,
  chip geometry, sticky behaviour and zoom/pan are untouched.

```mermaid
flowchart LR
 E["viewEvents (all-day + multiday)"] --> L["gridWeekAllDayLayout<br/>(gridWeek.ts)"]
 L --> H["hidden / hiddenIds"]
 H --> S["renderGridWeekEvent<br/>(display:none chips)"]
 H --> P["MoreEvents '+N more'<br/>(absolute overlay over the 'All day' cell)"]
```

## 1.8 Month-grid zoom (fit-to-width)

The Month view can zoom its day columns in and out. The **default (zoom 100%) is
"fit to viewport"**: all seven columns are sized to exactly 1/7 of the grid's
width, so the whole week is visible on any screen with no horizontal scroll.
Zooming in widens every day column from there (columns only — `maxEventsPerDay`, cell height and the "+N more" day modal are unchanged), overflowing the grid into the same horizontal pan the other views use. At `lg` the grid also fits the viewport **height** — see §1.8.1. As with the other zooms, a zoomed-in
grid reclaims the shell's side gutters for content (see the gutter-reclamation
note in §1.7).

- **Mechanism**: Mantine's MonthView lays each day column out as a percentage of
  its week row (`flex: 0 0 calc(100% / 7)`), which fills the ScrollArea content
  (`monthViewInner`). `DashboardView` therefore sizes that content by the zoom
  multiplier — `width: ${zoom × 100}%` via the MonthView `styles` API — so every
  column, chip and "+N" popup scales together with no JS geometry. The library's
  84px `--min-day-width` floor is zeroed on the same element (`monthViewInnerStyle`)
  so the fit width can squeeze all seven columns into a phone (~50px each).
- **Levels**: discrete `1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6` (`MONTH_ZOOM_LEVELS`,
  `src/lib/ui/monthZoom.ts`). `1` (fit) is the **floor** — the grid can never be
  narrower than the viewport, so zoom-out is disabled there — and the buttons step
  one level at a time and clamp at the extremes.
- **Controls**: the same right-edge `GridNavControls` cluster as the timeline zoom
  (zoom +/− over the right pan arrow, whole cluster centered on the visible slice;
  the left pan arrow edge-anchored on the left), fed by the Month
  view's own `useGridPan` instance (`monthPan`). The zoom pair always shows; the pan
  arrows and drag-to-pan appear only once a zoom level overflows the viewport.
  `GridNavControls` takes the month's level range via `zoomMin`/`zoomMax` (the
  component's defaults remain the timeline zoom's 0.25–6). **Pinch-to-zoom** drives
  the same level (§1.7).
- **Pinned weekday strip**: the `MonthWeekdayStrip` track is sized to the same
  zoomed content width (`width: ${zoom × 100}%`, cells `flex: 0 0 100%/7` — no
  84px floor), so the initials stay exactly over their day columns at every zoom
  level while the strip translates by `-scrollLeft`.
- **Re-anchoring**: zooming keeps the day at the viewport's _center_ centered. A
  `useLayoutEffect` re-anchors `scrollLeft` from the previous/next zoom ratio via
  the pure `reanchorScrollLeft` helper (no label column — the ratio is just
  oldZoom→newZoom, since per-day width = viewportWidth × zoom / 7).
- **Persistence**: the level is remembered per device in the `cloudy2.ui` cookie as
  `dashboard.monthZoom` — a key separate from the Day/Week (H) `zoom` so each view
  keeps its own level — read from the raw cookie and seeded before first paint.
  See [`ui-state.md`](ui-state.md).

```mermaid
flowchart LR
 B["Zoom in / out<br/>(GridNavControls cluster)"] --> S["monthZoom state<br/>(DashboardView)"]
 S --> I["monthViewInnerStyle<br/>(monthViewInner width %, --min-day-width 0)"]
 I --> G["Mantine grid re-lays out<br/>columns + events (percentage-based)"]
 S --> A["reanchorScrollLeft effect<br/>(re-anchors scrollLeft)"]
 S --> P["monthPan → pan arrows/drag<br/>(only when the grid overflows)"]
 S --> T["MonthWeekdayStrip track<br/>(same zoomed width)"]
 S --> C["dashboard.monthZoom cookie<br/>(usePersistDashboardNav)"]
```

### 1.8.1 Fit-to-height (lg, no scrolling)

At `lg` the standalone Month tab also fits **height**: the whole grid lands
inside the screen with no vertical scroll (below `lg` the month stays the
document-scrolling grid, unchanged). The dashboard page itself becomes a
**bounded flex chain**: the root `Stack` is exactly
`calc(100dvh − header − footer)` at `lg`, the sticky chrome is its fixed first
item and the view wrapper is the flex remainder (no measured-chrome term in the
height, so a chrome-tier flip or a missed observer tick can never leave a stale
blank strip after a resize). Inside the Month column the `MonthWeekdayStrip` is
its fixed header (`sticky={false}` there) and the grid box below fills the
remaining height, running flush to the bottom nav through `month-page-pad`
(zeroed page bottom padding + a negative margin reclaiming Main's, exactly like
`.weekgrid-page-pad`). The row heights come from the shared pure helper
`monthFillEvents` (`src/lib/ui/monthZoom.ts`, unit-tested): Mantine sizes each
week row from `--month-view-max-events` (`52px + N * 24px`), so the view root
gets a **fractional** `N` solved from the measured box height (minus one row
border per row) — the natural 4–6 rows then land exactly inside the box, so
nothing scrolls. The chip count follows the fitted height: Mantine lays chips as
`100 / maxEventsPerDay` rows of the day, so the pure `monthFitChipCount` solves
the count from the row's room at a **15px chip-slot minimum**
(`MONTH_CHIP_MIN_SLOT_PX`) up to an **8-chip ceiling** (`MONTH_CHIP_CAP`), floor 1
— so the count grows with the fitted row instead of stopping at four. 15px is
the chip's *physical* floor, not a comfort margin: the chip root carries no inset
of its own (its 1px padding is zeroed for this grid, which is what halves the
visible gap between chips to **2px** — §1.4), so the inner box is `slot − 2`, and
the 11px text (`--c2-grid-chip-fz`) on the 1.1 line-height set for this grid at
`lg` is 12.1px — `15 − 2 = 13px` clears it, and the inner's block padding is
dropped there too (§1.4). The library's `autoSize` 9px tier (`@container
(max-height: 18px)`) stays outranked by the app's own selector, so it can never
fire in this grid. The count is therefore a function of the month's
**shape** as well as the viewport: a four-row month has the tallest day cells
(up to eight chips), a six-row month the shortest (one chip on a short laptop) —
that is the fit working as intended, not a regression, and the *chrome* tier
above never changes with it. Overflow goes to the
existing `+N more` trigger (which rides the day's fixed bottom inset, so it
never collides with the chips) and `sortMineFirst` keeps the user's events at
the head of the visible set. The fill floor is one whole chip slot (76px row),
which any real desktop viewport beats. The box is
measured with a `ResizeObserver`, so resizes and immersive mode re-fill without
re-deriving the chrome vars, and the fill follows the month the grid actually
renders (the optimistic month during an adjacent-month read).
`MonthGridSkeleton` fills the same bounded column during loads (`fill`). Horizontal
zoom/pan is untouched: fit-width is still the zoom-1 base at every width.

Below `lg` there is no fitted math: the grid document-scrolls and solves its
per-day count from the data it renders (§1.8.2), ceiling
`MONTH_NATURAL_CHIP_COUNT` (4) — so a busy month still gets 148px cells and a
quiet one shrinks.

### 1.8.2 Below `lg`: density from the data, opening on today

Below `lg` the month grid document-scrolls and Mantine sizes every day cell from
one `maxEventsPerDay` (`52px + n × 24px`). That count is now solved from the
events the grid actually renders — `naturalMonthChipCount`
(`src/lib/events/monthDensity.ts`, pure + unit-tested) counts, for every day the
grid spans (`monthGridRange`, `src/lib/events/datetime.ts`), the events whose
start → end **dates** cover it, and returns the busiest day's count clamped to
`1…MONTH_NATURAL_CHIP_COUNT` (4). The walk mirrors the library's own
`addEventToDayGroups` — inclusive of the end date, multi-day bars counting on
every day they cover, adjacent-month days included because they render and are
range-read too — so the solved count can never leave a day overflowing into
`+N more` that previously fit. A busy month therefore looks exactly as it did at
four slots (148px cells); a quiet one shrinks: one event a day gives 76px cells,
two 100px. The count is the *ceiling*, not a fixed height, which is the only
shape the library allows — a single `maxEventsPerDay` drives both the cell height
and every chip slot, so per-day (mosaic) heights would require a different grid
and stay out of scope. The loading skeleton keeps the four-slot height (the data
isn't known while it shows), so a quiet month's grid shrinks once on reveal. The
fitted `lg` grid (§1.8.1) and every other renderer are untouched.

Opening today's month also **centres today**: `getDayProps` tags today's cell
(`data-c2-today`) and one effect, once per visit to today's month, scrolls the
document so the cell's centre sits at the viewport centre (`centreOffset`,
`src/lib/ui/scrollCentre.ts`, pure + unit-tested). The document position comes
from the `offsetTop` chain rather than the bounding rect, so a running period
slide (an ancestor transform) cannot skew it; the offset is clamped to the
scrollable range, so a today in the first or last rendered week lands as close
to centre as the page allows, and a grid that already fits does not scroll at
all. The latch is keyed by the tab + month and cleared whenever the shown month
leaves today's month, so returning ("Back to Today", or paging back) re-centres
while a revalidation, a filter apply or a manual scroll on the same month never
yanks the user. It is mobile-only (`lg`+ never scrolls vertically) and leaves
every other renderer alone.

## 1.9 Month & Agenda (retired)

The `dual` kind (Month grid + Agenda list side by side, a resizable split
remembered in the device cookie) was **retired**: it is no longer a renderer
kind, `DualPaneView.tsx` and `src/lib/ui/dualSplit.ts` are gone, and the type
picker no longer offers it. The split earned its keep on wide desktops only —
below `lg` the Agenda pane never rendered, so the view was the Month view with
a dead kind name — and the standalone Month + Agenda tabs cover both halves at
every width.

Retirement is read-side coercion, never a migration: `LEGACY_VIEW_KINDS`
(`src/lib/dashboardViews/views.ts`) maps `dual` → `month` and `resolveViewKind`
applies it to stored rows (`toDashboardViewTab`), share-token payloads (links
are stateless and cannot be revoked), legacy `?view=dual` params and the
event-title target list, so an existing Month & Agenda tab simply opens as a
Month tab and the kind rewrites itself on the next save. `view_type` is plain
`text` in `user_dashboard_views` (no check constraint), so no schema migration
is needed; an optional data-only `UPDATE "user_dashboard_views" SET
"view_type" = 'month' WHERE "view_type" = 'dual';` can tidy existing rows at
leisure. The `dualSplit` cookie key was dropped with cookie v3.7
([`ui-state.md`](ui-state.md)); a pre-retirement cookie simply loses it.

## 1.10 Sharing views

A view can be shared as a **self-contained hyperlink** — no `dashboard_view_shares`
table exists. The view lists expose **Share** in each row's **⋮ menu** (and the
Edit-view dialog has a **Share view…** button for the saved definition). The link is
`<origin>/share/<token>`; opening it verifies the token, sends a signed-out
visitor through login (returning straight to the share dialog) and sends a
signed-in user to `/dashboard?share=<token>`, where the import dialog previews
the definition and offers **Add view**.

```mermaid
flowchart LR
  A["Owner: Share"] --> B["resolve effective filters"]
  B --> C["JSON → Brotli → base64url<br/>+ HMAC-SHA256"]
  C --> D["/share/&lt;token&gt;"]
  D -->|signed out| E["/login?next=/dashboard?share=…"]
  D -->|signed in| F["/dashboard?share=…"]
  E --> F
  F --> G["ShareImportDialog"]
  G -->|Add view| H["appendDashboardView copy"]
```

- **Payload.** `{ v: 1, n: name, k: kind, c: calendarIds, u: userIds,
t: eventTypeNames, b: sharerName }`. The owner's effective filters are
  resolved **before encoding** (`resolveTabFilters`), so a `null` role-default
  filter becomes the owner's concrete calendar list rather than the recipient's
  default.
- **Integrity.** The token is Brotli-compressed, base64url-encoded and signed
  with HMAC-SHA256 keyed by `NEXTAUTH_SECRET` (domain-separated
  `cloudy2:view-share:v1:`). Decode rejects tampered/unsupported tokens and caps
  decompressed size. Base64 is not encryption: ids/names are visible to anyone
  holding the link.
- **Lifetime.** Links have no individual revocation or expiry. Rotating
  `NEXTAUTH_SECRET` invalidates every outstanding link. The token also has a
  length guard, so an enormous filter selection returns a “narrow the filters”
  error instead of an unusable URL.
- **Import.** The recipient receives a normal, independent
  `user_dashboard_views` row appended at the end of the strip (same
  `MAX_VIEWS_PER_USER` cap). Stale calendar/user/type ids in an old link are
  dropped by the ordinary read-time filter validation; the preview warns and
  counts them. Later edits by the sharer do not propagate.
- **No auth boundary crossed.** The link grants no event access; it only
  pre-fills a display filter for an already-signed-in account. The import action
  re-validates the token server-side.
- **PWA.** `/share/` is excluded from the service-worker document/RSC caches,
  and `?share=` is a one-shot cache-key param on the dashboard, so a stale
  redirect/dialog is never replayed offline.

## 1.11 File index & related docs

| File                                                  | Role                                                                                                                                                                                                              |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/dashboardViews/views.ts`                     | Kind vocabulary + labels, tab DTO, filter-override normalizers, `resolveActiveTab`, `resolveTabFilters`, `MAX_VIEWS_PER_USER` (pure)                                                                              |
| `src/lib/dashboard/navigation.ts`                     | Dashboard navigation decision (URL → displayed tab/period/coverage + fetch classification), incl. the period-follows-kind URL rule (`planDashboardSwitch`) shared by the tab tap and the tab-URL prefetch (pure)  |
| `src/lib/dashboardViews/queries.ts`                   | Tab reads + the mutex-guarded default "Month" seed                                                                                                                                                                |
| `src/lib/dashboardViews/actions.ts`                   | Tab CRUD: `create/rename/delete/reorderDashboardViews`, `saveDashboardViewFilters`                                                                                                                                |
| `src/lib/dashboardViews/mutate.ts`                    | Shared tab insertion (default seed, cap, dense strip order) used by create and shared-view import                                                                                                                 |
| `src/lib/dashboardViews/shareToken.ts`                | Self-contained share-token codec: Brotli + base64url + HMAC-SHA256, payload validation                                                                                                                            |
| `src/lib/dashboardViews/shareActions.ts`              | Share-link create, preview inspect, and add-copy actions                                                                                                                                                          |
| `src/app/share/[token]/page.tsx`                      | Public share landing route (verify → login or dashboard with `?share=`)                                                                                                                                           |
| `src/app/(protected)/dashboard/ShareViewDialog.tsx`   | Sharer dialog: generate/copy the `/share/<token>` link                                                                                                                                                            |
| `src/app/(protected)/dashboard/ShareImportDialog.tsx` | Recipient preview + Add-view dialog                                                                                                                                                                               |
| `src/lib/userPrefs/queries.ts` + `actions.ts`         | `user_preferences` row: parade filters (incl. `saveParadeFilters`)                                                                                                                                                |
| `src/app/(protected)/dashboard/DashboardView.tsx`     | Chrome shell: optimistic tab switch + period rules + tab-URL prefetch, filter state, schedule zoom + month zoom state & widths; mounts `ViewActionsProvider` + the pill/compact view triggers |
| `src/app/(protected)/dashboard/DashboardScreen.tsx`   | Snapshot/warm-cache/preload owner; resolves the displayed context from `previewView ?? ?view=` so warm tab switches paint without waiting on the RSC                                                              |
| `src/app/(protected)/dashboard/ViewTabStrip.tsx`      | Desktop view rail: `SortableRow`-wrapped tabs whose hover-revealed drag handle + **⋮ menu** are overlays on the tab's own edges (a tab is only as wide as its icon + name), trailing Add-view button and All-views popover chevron; the row's only flexible element, panning by swipe, wheel (`useWheelPan`) and keyboard behind `RailEdgeControl` edge fades |
| `src/app/(protected)/dashboard/ViewListPopover.tsx`   | View-list popover (strip chevron / mobile pill / compact trigger): sortable rows, load state + active tick, per-row **⋮ menu**, Add-view row                                                                       |
| `src/app/(protected)/dashboard/ViewActions.tsx`       | Shared view-management engine: `useViewActions` context, the one `useReorderRows` instance, Edit/Share/Delete state + rules, `ViewRowMenu`                                                                        |
| `src/app/(protected)/dashboard/ViewActionDialogs.tsx` | Re-hosted dialogs: Edit view (name + type + Edit filters… + Share view…), Share link, Delete confirm                                                                                                              |
| `src/app/(protected)/dashboard/ViewTypePicker.tsx`    | Shared six-kind picker (Month/Week (H)/Week (D)/Week (Grid)/Day/Agenda): a **thumbnail grid** in the Add-view dialog and the Edit-view dialog's type chooser, a compact text list for other uses                  |
| `src/app/(protected)/dashboard/MonthWeekdayStrip.tsx` | Pinned weekday-initials strip for the Month view                                                                                                                                                                  |
| `src/app/(protected)/dashboard/viewMeta.tsx`          | Kind → icon/label/thumbnail map shared by the strip, the type picker, the view-list rows                                                                                                                          |
| `src/app/(protected)/dashboard/viewThumbnails.tsx`    | Hand-drawn SVG wireframe previews (120×80, `currentColor` strokes + amber event chips) for each of the six kinds                                                                                                  |
| `src/components/reorderUpDown.tsx`                    | Shared touch-friendly manage-row recipe: ~40px ↑/↓ chevron pair (`ReorderUpDown`) + row-action sizes                                                                                                              |
| `src/app/(protected)/dashboard/page.tsx`              | Resolves tabs + active tab (`?view=` → remembered → first), validates per-tab filters                                                                                                                             |
| `src/app/(protected)/dashboard/WeekMatrixView.tsx`    | Week (D) matrix renderer                                                                                                                                                                                          |
| `src/lib/events/weekMatrix.ts`                        | Pure Week (D) lane binning (`coveredDays`, `buildWeekLanes`)                                                                                                                                                      |
| `src/lib/events/gridWeek.ts`                          | Pure Week (Grid) all-day lane binning (`gridWeekAllDayLayout`) for the `+N more` overflow (§1.7.1)                                                                                                                |
| `src/lib/events/mineFirst.ts`                         | Pure "mine first" sort for the month view's greedy row assignment                                                                                                                                                 |
| `src/lib/events/monthDensity.ts`                      | Pure below-`lg` month density solve: `naturalMonthChipCount` (busiest day in the rendered grid, 1–4) — §1.8.2                                                                                                    |
| `src/lib/events/schedule.ts`                          | Resource rows (`buildScheduleResources`, `userFilter`)                                                                                                                                                            |
| `src/lib/ui/slotZoom.ts`                              | Pure zoom levels + slot-width math (`clampZoom`, `stepZoom`, `weekSlotWidth`, `daySlotWidth`)                                                                                                                     |
| `src/lib/ui/monthZoom.ts`                             | Pure Month fit-width zoom levels + stepping (`clampMonthZoom`, `stepMonthZoom`) + the fit-height fill + chip-count math (`monthFillEvents`, `monthFitChipCount`, §1.8.1)                                          |
| `src/lib/ui/scrollCentre.ts`                          | Pure clamped "centre this point in the viewport" scroll offset (`centreOffset`) for the mobile month open (§1.8.2)                                                                                                |
| `src/components/GridNavControls.tsx`                  | Day/Week (H) + Month right-edge cluster: zoom +/− + right pan, plus left-edge pan                                                                                                                                 |
| `src/components/FilterButton.tsx`                     | Dedicated filter button (icon + active-group badge) replacing the kebab's filter menu                                                                                                                             |
| `src/components/FilterModal.tsx`                      | Filters dialog chrome (two-level sheet, lazy body, origin-rect zoom, level-aware Escape, level direction for the step-back motion)                |
| `src/components/FilterModalBody.tsx`                  | The sheet itself: level-1 rows in application order (name filter last, under a hairline), group panels (search, sections, selectable chips) whose All/Clear spans every section, the name panel, Reset filters |
| `src/lib/filters/filterDialogModel.ts`                | Pure presentation model: row state words/subtitles, level-1 entry order, text row state, what-is-ticked vs what-it-means, search threshold, section building + counts |
| `src/components/SelectableBadge.tsx`                  | The app-wide 36px selectable chip (`aria-pressed`, amber fill = in) — the filter dialog's option lists and every picker pool render through it      |
| `src/components/ChipPopover.tsx`                      | The group chip: a container chip whose popup holds its members' chips — the wizard's folder tiles and the filter dialog's sections both use it      |

Related docs:

- [`events-cache.md`](events-cache.md) — the read path every view uses.
- [`grid-pan.md`](grid-pan.md) — horizontal pan for the wide grids.
- [`immersive-mode.md`](immersive-mode.md) — fullscreen calendar chrome.
- [`user-picker.md`](user-picker.md) — the shared selectable chip the filter dialog's option lists use (and the badge dialog the wizard picks through).
- [`desktop-responsive.md`](desktop-responsive.md) — the slot/label width table and the Schedule CSS-var gotcha zoom builds on.
- [`ui-state.md`](ui-state.md) — server-side prefs (tabs + filters) vs the device-local cookie (`zoom`, date/month, sidebar).
