# 1. Cloudy2 — Progress

Internal tool for managing company personnel, leave/event records, and Key Appointment
Holder (KAH) constraints, with Google Calendar as the event/visibility layer.

> This file tracks **current state only**. Detailed per-phase write-ups live in
> [progress-archive.md](progress-archive.md) (section numbers preserved verbatim).
> When you complete a phase: append a one-line entry to §1.3, move/refresh anything
> stateful below, and put the full notes in the archive.

## Table of contents

- [1.1 Status](#11-status)
- [1.2 Decisions locked in (Phase 0)](#12-decisions-locked-in-phase-0)
- [1.3 Phase changelog](#13-phase-changelog)
- [1.4 Open items & next steps](#14-open-items--next-steps)
- [1.5 Deployment & environments](#15-deployment--environments)

## 1.1 Status

- All work through changelog **1.461 (the rail starts at a 1280px window, with squared-off
  primary actions)** is shipped, plus
  **1.460** (11px month chips), **1.459** (the collapse handle on the sidebar divider), **1.458** (page
  zoom as the app's own control), plus
  **1.457** (the collapse toggle floats at the sidebar's centre), plus
  **1.456** (a three-zone sidebar, search back in the header and a
  `desktopChrome` flag that actually flips), plus **1.455** (rail tabs sized to
  their names + wheel panning) and **1.454** (the sidebar's grouped navigation), including
  the **1.453** one-row desktop calendar chrome, the **1.452** unified
  Toast Notification, the **1.451** centred event-history dialog, the **1.450** view-list
  management, the **1.448/1.449** demo-dataset theme + relabel pass,
  the **1.446** filter-dialog Event-name row + whole-group All/Clear,
  the **1.445** contacts rail section indicator,
  the **1.444** filter-dialog field notes,
  the **1.443** change-report convention,
  the **1.442** modal-skeleton reveal fix,
  the **1.441** content-width department chips,
  the **1.440** filter-dialog department labels, the **1.439** filter-dialog polish,
  the **1.438** filter-dialog group chips,
  the **1.437** filter-dialog chip lists,
  the **1.436** filter-dialog two-level sheet,
  the **1.435** resource-usage ledger +
  Egress writer, the **1.434** month-granular
  event-type migration range, the **1.433** UI/UX streamline passes + heading outline, the
  **1.432** compact mobile report heads, the **1.431** compact-desktop chrome fix and the
  **1.430.1** KAH copy-trim and **1.430.2** breach-integration follow-ups.
- Quality gates (`lint` / `typecheck` / `test` / schema-drift check) run in CI on every
  push and PR. Pushes also auto-apply migrations per environment: `dev` →
  `migrate-preview` against the dev Neon DB, `main` → `migrate` against the prod Neon
  DB then `deploy-cloudrun` (Cloud Run production on Google Cloud). Vercel only builds
  the `dev` preview; its Production deployment is disabled. The per-phase "pnpm … pass"
  claims are therefore no longer repeated here.
- Feature surface: single-field login (`[phone][keyword]`, admin PIN modal, phone-less
  env root); departments as Google
  Calendars with service-account ACL sharing; audit logging; event CRUD across department
  calendars with cross-department copies, invitees, templates, time options and location
  policy, recurring events (daily/weekly/monthly/yearly with forever/count/until and
  This event / This and following / All events scopes, series-level registration),
  with outbound webhooks to any number of admin-registered external endpoints on
  create/update/delete and pre-submit event clash warnings on the wizard's review step;
  a Double Booking page where any user can scan their own or a colleague's existing
  schedule for double-bookings over a 1 / 6 / 12-month look-ahead (default 1 month),
  surfaced by a live count pill on
  its nav entry; an on-demand set of user-created
  dashboard **Views (tabs)** over the six renderer kinds (Month / Week (H) / Week (D) /
  Week (Grid) / Day / Agenda; each tab has its own name, order and Cal/Users/Types/Event-name filters, stored server-side) over
  a layered calendar cache; parade-state page with local attendance mode; contacts page;
  PWA installability with offline & instant open (SWR document + RSC, precached offline.html);
  mobile-first UI with a desktop layout at `lg`; remembered UI state across relaunch;
  audit-log viewer with retention + CSV export; admin-managed quick-links menu
  launched from an amber `IconLink` FAB (mobile) / nav-row chip (desktop) on the
  Calendar page; user-facing KAH Status page (read-only, gated to KAH members and
  admins; every member sees every group, own groups marked; 6-month default /
  1-year look-ahead; group cards with the full roster, today's in-country reading
  and each member's away stretches, then the breach periods with the away union +
  causing events); Web Push notifications to users newly added
  as participants to an event (create/update only, per-device permission + an
  account-wide pause switch in Profile → Notifications).
- Google integration is real for Calendar and Gmail-send once configured (service
  account + domain-wide delegation).

## 1.2 Decisions locked in (Phase 0)

| Topic              | Decision                                                                                                         |
| ------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Architecture       | Single Next.js 16 (App Router) app — no monorepo                                                                 |
| UI                 | Mantine v9                                                                                                       |
| Database           | Neon Postgres + Drizzle ORM                                                                                      |
| Auth               | NextAuth v4, Credentials provider, **JWT sessions**                                                              |
| Login UX           | Single clean field: `[phone][keyword]`; admin-role users get a shared-PIN modal; phone-less env root             |
| Google integration | GCP service account (Calendar v3 + Gmail v1); domain-wide delegation                                             |
| GCal notes         | JSON block stored on events                                                                                      |
| Calendars          | Department-level calendars; `calendars` table is the department registry (kind = `department`)                   |
| Parade states      | `parade_states` lookup table (code/label/description)                                                            |
| Settings           | Single-row `settings` table (admin password hash + admin PIN hash, keyword, KAH default % + notification emails) |
| User→dept          | One department per user: `users.department_id` → `calendars.id` (nullable, ON DELETE SET NULL)                   |
| PWA / monorepo     | Deferred / not used                                                                                              |

## 1.3 Phase changelog

One line per phase; full write-ups (incl. Mermaid diagrams and verification notes) in
[progress-archive.md](progress-archive.md) under the same section numbers. A `N.NNN.1`
number marks an entry logged after `N.NNN` had already been published — it keeps every
number unique without renumbering the ~290 later entries and the archive sections that
mirror them (four such entries: 1.106.1, 1.122.1, 1.316.1, 1.331.1).

- 1.3–1.4 Phase 1 scaffold (tooling, DB schema, auth/routing, Google stub, tests)
- 1.5 Vercel deployment blocker diagnosis + fix
- 1.6 CI migrations job (Phase 1.5)
- 1.7 Bootstrap & schema hardening — settings singleton, committed drizzle/meta (Phase 1.5)
- 1.8 Roster & Departments CRUD (Phase 2a)
- 1.9 Dev seeding `db:seed` (Phase 2b)
- 1.10 Next.js 16 upgrade fixing the post-login crash (Phase 2c)
- 1.11 Departments as Google Calendars + ACL sharing + audit log (Phase 2d)
- 1.12 Mobile-only UI refactor; Roster renamed Users (Phase 2e)
- 1.13 Admin Settings hub + login keyword setting (Phase 2f)
- 1.14 Event Types lookup CRUD (Phase 2g)
- 1.15 Next steps (Phase 2+) — superseded by §1.4 below
- 1.16 Calendar events: real month calendar + event create/edit/delete/view (Phase 2h)
- 1.17 Dashboard mobile month view toggle (Phase 2i)
- 1.18 Agenda modal day swipe (Phase 2j)
- 1.19 Schedule view + event invitees (Phase 2k)
- 1.20 Cross-department event copies with reconcile/cascade (Phase 2l)
- 1.21 User shortname (Phase 2m)
- 1.22 Display name template (Phase 2n)
- 1.23 Event title template (Phase 2o)
- 1.24 Event type acronym + Templates tab (Phase 2p)
- 1.25 Schedule view space optimization (Phase 2q)
- 1.26 Git history snapshot (early commits only)
- 1.27 Event time options + live title preview (Phase 2r)
- 1.28 Calendar user filter (Phase 2s)
- 1.28 Admin events on behalf of another user (Phase 2s) _(duplicate number)_
- 1.29 Admin-id UUID guard fix
- 1.30 Empty event title handling (Phase 2t)
- 1.31 Google Calendar "Edit in app" deep link (Phase 2u)
- 1.32 Compressed opaque notes block (Phase 2v)
- 1.33 Searchable user filter (Phase 2w)
- 1.34 PWA installability (Serwist, network-first) (Phase 3a)
- 1.35 Touch-friendly input heights via theme vars (Phase 3b)
- 1.36 Global bottom nav + Overview page (Phase 3c)
- 1.37 Overview cross-department filter fix (Phase 3d)
- 1.38 Cross-department user options in filter dialogs (Phase 3d)
- 1.39 Overview full-selection row scoping fix (Phase 3d)
- 1.40 Externally created events flagged/pinned (Phase 3e)
- 1.41 Additional access levels (Phase 3f)
- 1.42 Calendar caching layer (`google_event_cache`) (Phase 3g)
- 1.43 Calendar force-refresh button (Phase 3h)
- 1.44 Schedule week view; S. Month removed (Phase 3i)
- 1.45 Pinned Week-view day label (Phase 3j)
- 1.46 Out of Camp + location + per-type location policy (Phase 3k)
- 1.47 Staged event form wizard (Phase 3l)
- 1.48 Pinned "On behalf of" select for admins (Phase 3l)
- 1.49 Dashboard toolbar kebab overflow menu (Phase 3m)
- 1.50 Icon-only circular FABs (Phase 3n)
- 1.51 Bigger FABs + download icon optical centering (Phase 3o)
- 1.52 Stale-while-navigating dashboard grid (Phase 3p)
- 1.53 Dashboard grid cold-load reveal (Phase 3p)
- 1.54 Day-view date picker via MobileMonthView (Phase 3q)
- 1.55 Parade State filter row scoping; Event Types filter removed (Phase 3r)
- 1.56 No-keyboard dropdowns (Phase 3s)
- 1.57 Audit log viewer + retention + CSV export (Phase 3t)
- 1.58 Dashboard loading: skeleton only, fade-in on swap (Phase 3u)
- 1.59 Standard loading appearance across the app (Phase 3u)
- 1.60 Event form: stop Enter submitting the draft (Phase 3v)
- 1.61 Email change syncs Google Calendar access (bugfix)
- 1.62 Department selects without type-to-filter search
- 1.63 Dashboard Agenda view (Phase 3w)
- 1.64 Agenda day slide-in + create-event button (Phase 3x)
- 1.65 Agenda-tab day swipe + slide (Phase 3y)
- 1.66 Week v2 matrix view (Phase 3z)
- 1.67 Filter quick actions in the 3-dot menus (Phase 3aa)
- 1.68 Event location polarity fix (bugfix)
- 1.69 Remembered UI state across relaunch (Phase 3ab)
- 1.71 User filter narrows the resource rows (bugfix) _(no 1.70)_
- 1.72 Pinned dashboard view tabs (Phase 3ac)
- 1.73 Legible audit log details (Phase 3ad)
- 1.74 Week v2 event chips + dark-mode tab indicator (Phase 3ae)
- 1.75 Tap-to-show tooltips for user shortnames (Phase 3af)
- 1.76 Documentation deep-dives under docs/ (Phase 3ag)
- 1.77 Desktop responsive layout at lg (Phase 3ah)
- 1.78 Desktop layout review fixes (Phase 3ai)
- 1.79 Desktop responsive bugfixes (Phase 3aj)
- 1.80 Wizard review step, relocated "On behalf of", optional creator (Phase 3ak)
- 1.81 Collapsible sidebar rail (Phase 3al)
- 1.82 Settings list pages: full-size desktop create buttons (Phase 3am)
- 1.83 Mobile FAB: portaled Affix + :root offset vars (bugfix)
- 1.84 Full Day / Half Day time-option split (Phase 3an)
- 1.85 Parade State attendance-taking mode (Phase 3ao)
- 1.86 Calendar skeleton consistency pass (bugfix)
- 1.87 Event webhooks to external systems (Phase 3ap)
- 1.88 Multiple webhook endpoints + in-app payload guide (Phase 3aq)
- 1.89 Attendance report: present wins, no event tags (Phase 3ar)
- 1.90 Branded error/404/offline fallbacks (error boundaries + OfflineBanner)
- 1.91 Mobile correctness: viewport-fit safe areas, toast placement, skeleton fidelity
- 1.92 Interaction consistency: Reset confirm, purge/export loading, filter pills, login errors
- 1.93 Accessibility pass: keyboard-activatable rows/cards, aria-pressed toggles, parade legend
- 1.94 Not-found prerender fix (bugfix)
- 1.95 Department event colors configurable from Settings → Departments (Phase 3as)
- 1.96 Event-type event colors; department color becomes the external-event fallback (Phase 3at)
- 1.97 Sticky calendar chrome: tabs+date-nav pinned at all widths, Week strip docks, mobile headers fixed (Phase 3au)
- 1.98 Pinned Day/Week hour rulers; compact date-nav row; z-order fix for columns overlapping pinned bars (Phase 3av)
- 1.99 Owner hidden from invited-attendee lists; People/Invitees labels renamed (Phase 3aw)
- 1.100 Form validation feedback: toast + scroll to first invalid field + validate-on-blur, all forms
- 1.101 Duplicate phone/shortname crashes fixed: drizzle-wrapped error inspection + no raw SQL in toasts
- 1.102 Slow-network responsiveness: optimistic nav + date-nav chrome, `staleTimes.dynamic=120` client-router reuse (Phase 3ax)
- 1.103 Quick links: admin-managed link menu launched from an amber `IconLink` Calendar FAB (mobile) / labelled "Quick links" nav-row chip (lg), page-scale menu items + kebab-style pop (Phase 3ay)
- 1.104 Fullscreen calendar view: date-nav toggle hides header/nav/sidebar + Fullscreen API, FABs drop to safe-area offset (Phase 3az)
- 1.105 Event invitee picker: non-admins can invite any user and tag any department (Phase 3b0)
- 1.106 Start & End rework: date pickers + 24h TimePicker tap-select dropdowns (15-min step), times set without a keyboard
- 1.106.1 UserSelectModal: badge picker dialog (search + department grouping) replaces the user multi-selects in the event wizard and FilterModal (Phase 3b1)
- 1.107 UserSelectModal: fixed-height picker dialog — search/footer pinned, only badge sections scroll (bugfix)
- 1.108 UserSelectModal: badge taps keep the search-box focus / soft keyboard open (bugfix)
- 1.109 Announcement banner: admin-managed persistent banner above the header (enable/disable, text, curated color) with a dedicated Settings tab (Phase 3b2)
- 1.110 Announcement banner: admin height presets (Short/Medium/Tall/XL), text wraps + clips, offset via inline `--app-banner-height` (Phase 3b3)
- 1.111 Month view hides adjacent-month days (`withOutsideDays={false}`); skeleton row count matches the unpadded grid (bugfix)
- 1.112 Month view range-reads its 6-week grid (2-3 months via `monthGridMonths`); adjacent-month days show their events, cross-month bars span them (supersedes 1.111; includes a `monthsInRange` UTC-midnight fix)
- 1.113 Mobile FAB clearance: `.fab-page-pad` reserves bottom scroll clearance so last rows/card rows scroll above the portaled FABs instead of underneath them (dashboard, parade-state, contacts) (bugfix)
- 1.114 Day/Week timeline views auto-anchor to the current time on mount when the shown day/week contains today (Day: `startScrollTime={now}`, Week: `startScrollDateTime={today} {now}`), falling back to 07:00 / Monday 07:00 otherwise
- 1.115 Parade state always opens on today: the day leaves the remembered-UI cookie (`parade {cal,users}` filters only); explicit `?date=` still wins
- 1.116 KAH constraints: KAH Groups tab (per-group required in-country %, badge-dialog members), General-tab breach notification emails, notify-only breach check on event create/update via the events cache with one combined Gmail (real `sendEmail` wired; Phase 3b2-adjacent)
- 1.117 KAH email delivery: admin-editable subject/body templates with live preview (General tab), SMTP fallback via `SMTP_URL`/nodemailer for non-Workspace deployments, transport selection delegation → SMTP → audit-only
- 1.118 Departments detail modal: row/card tap opens one modal (settings + calendar access + delete) replacing the Share/Edit/Delete buttons; calendar ID off the list; assigned users get an inline role selector (reader/writer/owner override, immediate + reconcile-safe)
- 1.119 Event wizard modal: outside click / Escape minimize instead of discarding (draft keeps in the floating bubble); "Tap outside to minimize" caption floats beneath the dialog
- 1.120 Desktop wide-grid horizontal pan: mouse drag-to-pan + viewport-edge pan chevrons on the Day/Week/Week v2 grids (`useGridPan` over Mantine `useScroller` + `GridPanControls`) — Mantine hides the native scrollbar and its 4px bar sits at the bottom of a table taller than the page, so a wheel mouse had no discoverable horizontal pan (supersedes the committed fade-edge/always-scrollbar attempt)
- 1.121 PWA offline & instant open: stale-while-revalidate document + RSC caches (`app-documents-swr` / `app-rsc-swr`) so the installed app shows the last-saved calendar instantly — even offline — with background revalidation, a precached branded `offline.html`, per-pathname invalidation on every `router.refresh()` (so mutations never render stale), session-expiry purge + `Saved · HH:MM` chip, and sign-out cache clear (pure predicate module `src/lib/pwa/swRules.ts` unit-tested; `docs/pwa-offline.md`)
- 1.122 KAH Status page: read-only user-facing `/kah-status` showing a member's own group(s) live in-country % for a selected day (default today) via the existing month cache — green/amber/red status badges (amber within 10pts below), away members inline, no-keyboard day selector; nav entry only for users in ≥1 KAH group (server-computed `hasKahGroup`); shared KAH reads extracted to `src/lib/kah/status.ts` (pure `kahStatusForWindow` unit-tested)
- 1.122.1 Pin/Unpin tab invalidates the current pathname's SWR document + RSC caches: a pre-pin payload could no longer resurrect the old tab order on reload/tab switch and clobber the fresh pin in the `cloudy2.ui` cookie (bugfix for the 1.121 caches)
- 1.123 SW build-update takeover: page caches are now build-versioned (FNV-1a fingerprint of the precache manifest), the new SW wipes older builds' page caches on activate, and the client detects the build swap via `controllerchange` (ServiceWorker object identity) + `clearAllSavedPages()` + reload — a deployed build no longer leaves installed PWA tabs serving older pages/app versions (bugfix for the 1.121 caches)
- 1.124 Offline fallback: query-less navigations (icon tap, bare F5) serve the most recently saved view (stamped, re-stored under the requested URL) and `offline.html` becomes a saved-views picker (newest-first tappable list over the document caches) — the offline page no longer appears while saved views exist (Phase 3b4)
- 1.125 Offline fallback reachability fix: the branded `offline.html` (and its picker) was precached but never served — `caches.match("/offline.html")` misses Serwist's revisioned `?__WB_REVISION__=` cache key, so the fallback always dropped to a bare "You're offline" string; `handlerDidError` now resolves the precache key via `serwist.matchPrecache`, and the absolute-last-resort inline page is a self-contained branded copy of the picker (`OFFLINE_FALLBACK_HTML`) instead of an error string (bugfix for the 1.124 fallback; `docs/pwa-offline.md` §1.9)
- 1.126 Offline UX: any offline navigation (query-less or a never-visited deep link) serves the most recently saved view — the served page already carries the OfflineBanner + "Saved · HH:MM" stamp — and `offline.html` drops the saved-views picker for a plain branded explainer (it only ever shows when the document cache is empty, so the list was dead UI) (Phase 3b4)
- 1.127 Location categories: per-type allowed-locations matrix replaces the in/out/both location policy — events pick one category (In camp / Out of camp / Overseas) via a single selector, the Overseas category carries the new notes `overseas` flag, per-type `show_remarks` toggle drops the Remarks step, and event-type form/table/audit/webhook payloads all carry the new fields (migrations 0027 backfill + 0028 drop the old column) (Phase 3b5)
- 1.128 KAH in-country fix: a member counts as "away" only when tagged on an Overseas event (`eventTakesMembersOverseas`), so in-camp and local out-of-camp events keep them in-country and legacy events without the flag never count (bugfix for the previous "any tagged event counts" rule)
- 1.129 Per-type Invited Attendees toggle (`event_types.show_invitees`): the wizard's invitees step drops for hidden types, `resolveEventFields` clears attendees (creator always stays invited), and target calendars derive from the cleared input so editing a hidden-type event collapses its copies to the creator's department (migration 0029; mirrors the 1.127 `show_remarks` pattern)
- 1.130 In-camp events may record an optional specific location: the wizard's location input is always enabled (never disabled for In camp), the location step always shows (an exclusively in-camp type just collapses the category selector), switching back to In camp keeps the typed location, and `clampOutOfCamp` preserves the location string in every category — the KAH "away" signal remains purely the Overseas flag
- 1.131 Department hierarchy: `calendars.parent_id` self FK (migration 0030) — departments nest under parent departments (any depth) while users stay in one direct department; Settings → Departments gains a Parent select (self/descendants excluded, server-side cycle check), a tree list (indent + Parent column / "In {parent}" line) and sibling-scoped up/down moves; deleting a parent promotes its children to top level (confirm warns); parade state renders nested sections whose `NAME (present/total)` headers aggregate down the subtree (direct + all sub-departments), and the attendance clipboard report emits flat blocks in tree order with the same aggregated counts (pure `src/lib/roster/hierarchy.ts` + tree-aware `departmentTreeHeadcount`/`buildAttendanceReport`, all unit-tested; `docs/roster-sharing.md` §1.7)
- 1.132 Pinned Events (department agenda): a header pin button beside the light/dark toggle (all pages) opens a centered Modal listing every department-pinned event (`inviteeDepartmentIds` non-empty) over a rolling today→3-months window, ignoring dashboard filters — server fetch through the events cache (`fetchPinnedEvents`), pure `selectUpcomingPinnedEvents` (drops ended, sorts by start), tap jumps to `/dashboard?date=…`, non-dashboard taps navigate to the dashboard first (Phase 3b6)
- 1.133 Pinned Events tap-to-open: the header pin becomes a labelled `brand.8` pill ("Pinned events"), and tapping an agenda event deep-links `/dashboard?date=…&event=<groupId>` where the dashboard auto-opens the event details modal (Edit/Duplicate/Delete per the usual `isAdmin || creator` rule) — mirrors the `?edit=` deep link (cookie-skipped defaults read, one-shot param strip, "Could not open that event" fallback banner); legacy events without a group id fall back to the date alone (Phase 3b6)
- 1.134 Pinned Events count badge: the header pill gains an amber `Indicator` dot showing how many department-pinned events are upcoming (`countPinnedEvents`, the panel's shared read without title resolution) — refreshed on mount, on panel close, on tab refocus, and after every event create/update/delete via the `cloudy2:pinned-events-changed` window event dispatched at the dashboard's `onDeleted` / form `onDone` (Phase 3b6)
- 1.135 Pinned Events grow/shrink transition: the panel modal zooms out of / shrinks back into the header pin button via the app's standard `motion/origin` animation (`originRect` captured at tap and carried through `PinnedPanelContext`; `transitionProps` mirrored from `EventDetail`) (Phase 3b6)
- 1.136 Pinned event title template target: `pinned` joins the 5 dashboard views as an assignable template target (`EVENT_TITLE_ASSIGNMENT_TARGETS` in `src/lib/settings/validate.ts`, stored in the existing `eventTitleTemplateAssignments` jsonb — no migration) — the Pinned Events panel titles render through the pinned assignment (fallback master) via `fetchPinnedEvents`, and the View assignments modal gains a "Pinned events" row using the same library-template Select as the views; `normalizeAssignments`/`validateAssignments` whitelist the new key, and the delete-blocked message labels targets
- 1.137 Pinned Events become an explicit event flag: a "Pin this event" switch on the wizard's Invited Attendees step (any user) sets the new notes `pinned` flag (`parseEventPinned`), and `selectUpcomingPinnedEvents` now keeps only explicitly-pinned events — tagging a whole department no longer pins by itself, so existing department-tagged events drop out of the panel until re-pinned; the flag rides the existing notes block (no migration), round-trips edit/duplicate, and joins the audit snapshot + webhook payloads so pin/unpin shows as a diff (Phase 3b6)
- 1.138 Day/Week (H) timeline zoom: floating zoom-in/out buttons scale the hour-column width (levels 0.5–2 in 25% steps, default 1 = today's widths) by writing the zoomed value to the views' `--resources-*-view-slot-width` CSS var (Mantine re-lays out slots + percentage-based events with no JS geometry work); one shared level, remembered per device in `cloudy2.ui` as `dashboard.zoom` (not URL-backed — zooming never navigates, read from the raw cookie, seeded before first paint); the pinned hour ruler + Week (H) day-label strip re-measure on change (`zoom` in the layout-effect deps); pure `src/lib/ui/slotZoom.ts` (levels/clamp/width math) unit-tested; `docs/dashboard-views.md` §1.5 + `ui-state.md`/`grid-pan.md`/`desktop-responsive.md` updates (Phase 3b7)
- 1.139 Audit log multi-value filters: Actors/Actions/Entity types become multi-selects through the shared `FilterModal` + `UserSelectModal` badge picker (Actors grouped by roster department, "Other" for Admin/deleted users), applied selections show as removable pills (parade-state pattern), URL params `actor`/`action`/`entity` are now comma-joined lists (`multi()` parser, `inArray` conditions, single-value URLs still parse) and flow through load-more and CSV export unchanged (Phase 3b7)
- 1.140 Dev environment isolation: `dev` → preview now runs on a dedicated dev Neon project + dev Google service account (separate accounts from prod); Vercel env vars split per environment, CI `migrate-preview` job on `dev` pushes, docs updated
- 1.141 Bootstrap-admin KAH crash fix: admin-password sessions carry the synthetic id "admin" (no user row), so the protected layout's `userHasKahGroup` / kah-status page's `kahGroupsForUser` sent it against the uuid column `kah_group_members.user_id` and Postgres rejected the cast (22P02) — a 500 on every admin login since the KAH integration; both queries now guard with pure `isUuid` (unit-tested) and treat non-UUID ids as "no KAH groups" (bugfix)
- 1.142 KAH Status for admins: the nav entry no longer requires membership for admins (`AppShellShell` always includes it, and the protected layout skips the membership lookup for them), and the page lists every KAH group via `listKahGroupChecks` with a dimmed "Admin view" hint and an adjusted empty state — member behavior unchanged
- 1.143 Wide-grid pan/zoom buttons are now `position: fixed` and **statically anchored** — the grid's visible-slice center + edge insets are measured once on view load (re-measured only on window resize / anchor size change), with **no scroll listener at all**, so the buttons hold perfectly still at the calendar's visible-area center and never leave the screen. Earlier attempts rejected: React state per scroll event (updates landed a frame late → wobble), a pure-CSS sticky rail (clamped to the grid's own box → rode out of view near its edges), and rAF-synced direct-DOM tracking (moved with the calendar on grids shorter than the viewport, stuttering when scroll frames coalesced) (bugfix; `docs/grid-pan.md` §1.2)
- 1.144 Highlight my entries across all dashboard views: "mine" = created-by or tagged-on (the Myself filter's semantics, `eventMatchesUserFilter`) — Day/Week (H)/Week (D): the user's whole row tints amber via a `data-c2-my-row` label marker + structural CSS `:has()` rules targeting exactly the label cell + row (Week (D) adds a uniform day-cell tint via `myRowId`); Month: events pre-sorted by pure unit-tested `sortMineFirst` so my entries claim the top rows of each day + amber chip ring via `renderEvent` (incl. "+N more" popup); Agenda tab + day modal: amber bar/tint + semibold title via `renderEvent`, chronological order kept; unconditional, amber `accent` palette, roster members only for rows (Phase 3b8; `docs/dashboard-views.md` §1.5)
- 1.145 Dark-mode my-entry tint fix: the 1.144 row/label/agenda tint used the near-white accent-0/1 creams, which glow on the dark body — the tints now switch on color scheme via `--c2-my-row-tint` / `--c2-my-label-tint` custom properties (dark: row `#3d3200` / label `#4a3c00`, matching Parade State's dark amber card), consumed by the `globals.css` rules and read inline by the Week (D) matrix, whose scheme-blind `myTint` prop chain was dropped; accent-6 bars/dot/ring unchanged (dark-mode fix; `docs/dashboard-views.md` §1.5)
- 1.146 KAH Status becomes breach history & forecast: the selected-day view (day nav + per-group day table) is replaced by a month-aligned ±3-month scan that lists each group's consecutive breach periods once each — date span, day count, lowest in-country %, union of away members, edge-clipped runs — each marked Resolved (ended before today) / Active (includes today) / Upcoming (starts after today), plus an "All clear" list for breach-free groups; one `overseasEventsInRange` month-cache read feeds pure `busyDaysInRange` + per-day `kahStatusForWindow` + `kahBreachEpisodes` (all unit-tested), `busyKahsIn` is now a thin wrapper over the same read so the notify path and the status page never diverge, and the `?date=` param is gone (Phase 3b8; `docs/kah.md` §1.7)
- 1.147 Accessibility quick wins: a keyboard skip-to-content link (first focusable element, targets `#main-content` on `AppShell.Main`); one polite live region (`StatusAnnouncer` + `announce()`, mounted in the shell) fed by the dashboard's view/period changes, filter apply/clear counts and zoom level; `LoadingStatus` sr-only `role="status"` announcements on all 14 route skeletons and the client-side skeleton swaps (dashboard/parade-state/audit-log/pinned-events); filter buttons and the pinned-events badge now carry the count in the accessible name with the visual badge `aria-hidden` (`docs/accessibility.md`)
- 1.148 Actionable empty states: shared `EmptyState` component (muted icon + message + one action) replaces the bare dimmed `Text` across the app — settings tables get their "Add …" action (users/event-types/quick-links/webhooks/KAH groups/departments), the audit log and dashboard get "Clear filters", contacts/parade-state/KAH status link into the relevant Settings tab for admins (non-admins keep the plain message), and filter-driven empty states (users/contacts) offer "Clear search & filters" (Phase 3b9)
- 1.149 Sticky Month weekday-initials row: `MonthView` passes `withWeekDays={false}` (its built-in row scrolls away inside the content-height ScrollArea) and a new pinned `MonthWeekdayStrip` sits beneath the chrome like the Week (H) day-label strip; the strip's 7-column track mirrors the grid's 5.25rem minimum column width and translates by `-scrollLeft` via `monthScrollAreaProps`, so the initials stay over their columns on the narrow screens where the ≥588px grid scrolls horizontally (Phase 3b9)
- 1.150 Timeline zoom re-anchoring: zooming the Day/Week (H) grids now keeps the time at the viewport's center centered instead of leaving `scrollLeft` in px — a `useLayoutEffect` (declared before the ruler measurement effect) derives the old slot width from the new width × zoom ratio and re-anchors via the pure, unit-tested `reanchorScrollLeft` (which subtracts the zoom-invariant label column before scaling) (`docs/dashboard-views.md` §1.6)
- 1.151 Cold-open splash fix: the protected layout no longer awaits the announcement-banner / KAH-group DB reads before rendering the AppShell — both stream via Suspense (`ShellBanner` / `ShellKahNav` + the `ShellChromeContext` in `src/components/ShellChrome.tsx`), so a Neon scale-to-zero cold start can't hold up first paint (the Android PWA splash no longer sits 10s+ on cache-miss opens; the shell + route skeleton paint immediately and the banner/KAH nav stream in). The banner slot reserves its 25px while pending (`BannerPlaceholder`) and collapses when the read resolves null; manifest splash `background_color` → brand navy (`docs/announcement-banner.md` §1.1/§1.3)
- 1.152 Android PWA splash, take two — 1.151 streamed the layout correctly but missed the bottleneck: first byte was blocked by **module load**, not the DB. `getGoogleIntegration()` now loads `./real` through a dynamic `import()`, moving the ~200 MB `googleapis` package (~1.4s to `require`) out of `/dashboard`'s eager chunk graph (A/B-verified on a Turbopack build: a 12.3 MB chunk, `EAGER-FOR-DASHBOARD` True → False). The SW now answers the start URL `/` from the **precache unconditionally** — `public/loading.html` paints the branded shell (Chrome lifts the splash on first non-empty paint), then resolves the remembered page from the client-owned `cloudy2.ui` cookie and redirects behind a double `requestAnimationFrame`, so a launch costs no server round trip for `/` at all. Replaces the saved-view/threshold launch rule, which was inert after every deploy (page caches are wiped on activate) and ended on stale data after three round trips (`docs/pwa-offline.md` §1.5.1, `docs/google-integration.md` §1.6)
- 1.153 Document navigations are now routed by cache age instead of always stale-while-revalidate: a metadata-only peek at the stored entry's `Date` feeds pure `isDocumentFresh` — under `DOCUMENT_FRESH_WINDOW_MS` (5 min) → `StaleWhileRevalidate` (instant + background revalidate), otherwise → `NetworkFirst` (fresh content; cache fallback only when the network _fails_, so offline is unchanged, and `handlerDidError` still reaches the offline fallback). No `networkTimeoutSeconds` on purpose — on a cold function + Neon the fresh response outlives any sane timeout, so one would hand back stale data in exactly the case the rule exists for. Both strategies share one plugins array (ExpirationPlugin keys its CacheExpiration by cacheName, so a second instance would double-manage the cache). Completes the launch story: shell paints → redirect → fresh content behind the still-painted skeleton, no stale flash (`docs/pwa-offline.md` §1.5)
- 1.154 Reversed the §1.151 banner-reservation decision: the shell **no longer reserves** the announcement-banner's 25px while its streamed read is pending (`AppShellShell.bannerActive` defaults `false`; `BannerPlaceholder` renders nothing). The header is the bare 56px bar from first paint, so a cold start is launch-shell 56px → app skeleton 56px → no jump when the banner resolves null (previously a double 56→81→56 shift). Trade-off, deliberately chosen: a _configured_ banner now shifts the header downward when it resolves present, on cold and warm loads alike (`docs/announcement-banner.md` §1.3.1)
- 1.155 Single-skeleton launch: the double-skeleton reported on PWA launches (§1.152's dark generic launch shell → §1.153's network-first handoff → streamed `loading.tsx` skeleton → data) is fixed two ways — `public/loading.html` now **pixel-matches the app's route skeleton** (all five view variants selected from the remembered `dashboard.view`, Mantine v9 exact palette + pulse for light/dark/auto incl. the `mantine-color-scheme-value` override, brand-bar header + bottom-nav placeholders; cell geometry mirrors `calendarSkeleton.tsx`), so the shell→`loading.tsx` handoff reads as one continuous skeleton; and `handleLaunchRequest` gained a **fresh-document shortcut** — `launchTargetFromCookieHeader` (pure, in `swRules`) resolves the remembered page from the request's `Cookie` header and a still-fresh (≤5 min) cached doc for it 302s straight to the target, so warm launches paint the full grid with **no skeleton at all** (`docs/pwa-offline.md` §1.5.1, `docs/loading-transitions.md` §1.4)
- 1.156 Per-view dashboard filters + one-button filter UI: the ⋮ kebab loses its Filters section (Today/Select date/Pin tab/Force refresh only) and a dedicated `FilterButton` (icon + active-count badge) opens the filter modal, which keeps Calendars + Users prominent and tucks Event Types behind a Show/Hide disclosure; a "Filter scope" control in the modal footer switches between **Same for all views** (default) and **Different per view** — per-view mode remembers each of Month/Week H/Week D/Day/Agenda its own Cal/Users/Types set in `dashboard.filterMode` + `dashboard.views` (explicit empty lists kept as "cleared"), resolved by the pure `resolveDashboardFilters` (URL → per-view → shared → role default; `_fresh` skips only the current view; `filterMode`/other views read from the raw cookie like pins), `switchView` writes the target view's filters into the URL in per-view mode, and stale ids are validated in the page before resolution (Phase 3b10; `docs/ui-state.md` §1.5.1, `docs/dashboard-views.md` §1.2)
- 1.157 Reset/Clear reverted by the stale `_fresh` strip: the filter dialog's Reset (and parade Clear) "did nothing" in per-view mode because the self-terminating `_fresh` strip was a plain `router.push` back to the bare URL — the client-router/SW RSC cache (`staleTimes.dynamic: 120`) replayed the pre-clear snapshot, reverting the cleared filters and letting `usePersistUiState` re-seed the just-cleared memory. Both `_fresh` strips now mirror the `?refresh=` strip (`router.replace + router.refresh()`), re-serving the bare URL from the server (bugfix; `docs/ui-state.md` §1.9, `docs/loading-transitions.md` §1.7)
- 1.158 Per-view filters silently wiped by the overflow drain; cookie versioning: with 15+ calendars the per-view writer persisted the FULL resolved `views` map (cal=all × five views), crossing `SAFE_COOKIE_VALUE_LENGTH` so the overflow guard permanently dropped the whole `views` map — Users (the only visibly-affected filter) "reset" across switches and survived nothing, not even a reload. Fix: `buildDashboardPersist` now persists only views the user configured/cleared (merged with the previous map — untouched views keep absent keys), `reduceUiStateForCookie` trims least-intentful lists instead of nuking the map, and the cookie carries `v: [major, minor]` — `decodeUiState` drops the cookie on any major mismatch; this ship is the v2 major bump (clean slate), with a `MINOR_MIGRATIONS` chain for future minor fixes (bugfix; `docs/ui-state.md` §1.4/§1.5.1/§1.7, `docs/dashboard-views.md` §1.2)
- 1.159 Per-view filters leaked into untouched views: per-view resolution still fell back to the SHARED set, and the shared set was overwritten with the current view's selection on every render — so a view you never configured inherited the last configured view's filters (and `switchView` even copied them into its URL). Fix: per-view mode ignores the shared set entirely — `resolveDashboardFilters` gained `perView`, resolving `URL → views[view] → role default` for every key; untouched views show role defaults and configuring one view can't leak into another. The shared set stays the global-mode set and the flip-back-to-Same-for-all-views target (bugfix; `docs/ui-state.md` §1.5.1, `docs/dashboard-views.md` §1.2)
- 1.160 External-event highlight across all dashboard views: Google-created events (`payload.external` at read time) get a **purple** treatment in parallel with the amber "mine" one — Month: purple chip ring via `c2-ext-event` (incl. "+N more"); Agenda tab + day modal: purple bar/tint/bold via `c2-ext-agenda-event`; Day / Week (H): purple block ring via `c2-ext-slot-event` on the root (one `> *` outline rule covers timed events, Week (H) all-day bars and Day's custom all-day Box); Week (D): self ring `c2-ext-ring` on the banner box; dark scheme via `--c2-ext-row-tint`; purely additive — event body colors, "mine" treatment and KAH/audit behavior untouched (`docs/dashboard-views.md` §1.6)
- 1.161 Event search: a header search icon (between Pinned events and the theme toggle) opens a lazy-loaded (`dynamic` + `ssr:false`, `searchLoaded` keeps it mounted after first open) modal that free-text searches every department calendar **directly via Google** (`GoogleIntegration.searchEvents` → `events.list` with `q`, bypassing the month cache) over a default one-month-back → three-months-ahead window (user-pickable, span-clamped); results are mapped through the shared `mapCalendarItem` (now exported) and deduped by logical event, rendered in `@mantine/schedule`'s `AgendaView`, and the modal zooms out of / shrinks into the search button (`motion/origin`); tapping a result shows a spinner on that row (`useTransition` `isPending`) and deep-links `/dashboard?date=…&event=…` to the shared full `EventDetail` (Duplicate/Edit/Delete), closing once the navigation commits — no read-only intermediate; `q` matches `summary`/`location`/`description` but not the compressed notes, so type/people only hit when the title template renders them; pure `src/lib/events/searchRange.ts` (defaults, exclusive-end boundaries, span clamp) unit-tested, `mapCalendarItem` export + stub `searchEvents`; `docs/event-search.md`, `developer-guide`/`AGENTS.md` links (Phase 3b11)
- 1.162 Search deep-link opens reliably regardless of filters: clicking a result now also passes `&_eventCal=<calendar id>` so `page.tsx` includes that calendar in the fetch set only (never the filter selection / remembered state — the cookie is skipped on `?event=` deep links, and role-default filters could otherwise exclude the event → "Could not open that event"); the one-shot `event`/`_eventCal` strip re-arms on clear and `DashboardView` re-arms its `prevDetailLinkId` same-id guard, so clicking the same event again re-opens it (previously a dead no-op after the first open); the search modal resets query/results on close so a reopened modal is fresh (bugfix; `docs/event-search.md` §1.9)
- 1.163 Compact tier for very small form-factor phones (≤ 360px): a shared `NARROW_MEDIA_QUERY` + `useMediaQuery` `isNarrow` flag tightens the fixed-width chrome that overflows at that width — the header "Pinned events" button becomes an icon-only `ActionIcon` (count badge still rides the `aria-label`), header gutters/brand shrink and the bottom nav drops its text labels to icons only (`NavButton` `compact`), and the shared modals step down one size (event form/detail/agenda/filter/date picker `sm`→`xs`; search/pinned `md`→`sm`) with the `motion/origin` shrink widths kept in sync per tier; deliberately a JS-only query (not a Mantine breakpoint) so it can't collide with `xs:`/`lg:` min-width props; `docs/desktop-responsive.md` §1.10
- 1.164 Event type groups: admin-defined display categories (`event_type_groups` + nullable `event_types.group_id` FK `ON DELETE SET NULL`, migration 0031) — the wizard's type step renders one labeled section per group in the admin's `sort_order` (types alphabetical, empty groups skipped, ungrouped types in a trailing "Ungrouped" section), groups are managed in Settings → Event Types' "Manage groups" dialog (create / inline rename / delete with ungroup-count confirm / up-down reorder with rank re-gap-closing), and the event type form gains a Group `NoKeyboardSelect` + the type table a Group column/badge; sections come from pure, unit-tested `buildEventTypePickerSections`, group actions audit as `eventTypeGroup.*` — presentation-only, notes/targets/KAH/colors untouched (`docs/event-lifecycle.md` §1.10)
- 1.165 PWA-standalone desktop footer-offset bugfix: the iOS/Android viewport-sync effect measured the collapsed (desktop) bottom nav — still 56px tall, only translated off-screen — and wrote `--app-shell-footer-offset: 56px` **inline on the shell root**, where it beats Mantine's `:root { …: 0px !important }` for every descendant (custom-property cascade is per element); the installed-PWA navbar therefore stopped 56px above the viewport bottom and Main gained 56px of phantom bottom padding that read as huge FAB clearance at desktop widths (surfaced on foldables by the 800px breakpoint). The sync now skips the write (and removes any stale value) while `isDesktop`; browser-mode layouts were never affected (`docs/desktop-responsive.md` §1.2)
- 1.166 Foldable desktop tier: the desktop breakpoint drops 800px → **640px (40em)** so unfolded foldables' inner screens (Galaxy Z Fold ≈653px, Pixel Fold ≈640px) get the shell instead of the mobile single column — `theme.ts` `md`/`lg` + `DESKTOP_MEDIA_QUERY`, `globals.css`'s `@media (min-width: 40em)` block, `postcss.config.cjs`, and `public/loading.html` moved together; a new JS-only `DESKTOP_WIDE_MEDIA_QUERY` (50em) drives one-shot **auto-collapse to the 64px icon rail** when entering the 640–799px band (manual expand inside the band survives until the next entry, ≥800px keeps the remembered cookie state); the 36em card-grid early tier is now vestigial but kept as harmless insurance; note `lg` (40em) sits below `sm` (48em) — prefer `lg:` props, don't mix `sm:`/`md:` in one responsive prop (`docs/desktop-responsive.md` §1.1/§1.2, `AGENTS.md`)
- 1.167 PWA launch regression fixed — the Android splash was back to sitting through the whole cold boot, because the launch burst (§1.152–§1.155) had two defects: the document route's **cache-age rule** (§1.153) sent any copy older than 5 min to `NetworkFirst` (the common case for an app reopened after a coffee break), and §1.155's **fresh-document shortcut** could never fire — it read `request.headers.get("cookie")`, but `Cookie` is a _forbidden request header_ the Fetch standard appends in the network layer **after** service-worker interception, so the one branch that skipped the shell navigated with nothing painted. Now: the launch route answers `/` with the precached shell **unconditionally, never redirecting** (`isStartUrlRequest` also tolerates launcher `utm_*` params, which had been able to drop the launch onto the blocking document route); the document route serves a cached copy at **any age** and revalidates in the background; and staleness is fixed **after** paint by `useStaleDocumentReconcile` (mounted in `AppProviders`) — one non-blocking `router.refresh()` per document load when the SW's stamp is older than `DOCUMENT_FRESH_WINDOW_MS`, clearing **RSC only** via `invalidateRscPathCaches` so the instant-launch document survives (the one exception to the invalidate-before-refresh rule), announcing `cloudy2:document-reconciled` so the "Saved · HH:MM" chip flips to fresh; `launchTargetFromCookieHeader`/`LAUNCH_ROUTE_WHITELIST` deleted (the shell keeps its own client-side decode), and `launchShell.test.ts` gains a static guard that the launch route has no redirect and no cookie peek (bugfix; `docs/pwa-offline.md` §1.4–§1.5.1/§1.7/§1.11–§1.13/§1.15, `docs/ui-state.md`, `AGENTS.md`)
- 1.168 Global activity bar: an indeterminate amber strip pinned flush to the shell header's bottom edge appears whenever anything is loading elsewhere in the chrome — route `<Link>` navigations (shell nav/rail/bottom/logo via `useLinkStatus` in `PendingDim`), the settings tab flips (`startTransition` in `SettingsTabs`), in-page view/filter transitions (dashboard `isPending||isRefreshing`, parade cross-month gate, audit filter `isPending`), and the previously **invisible post-mutation `router.refresh()`** (a new `useActivityRefresh` wraps the SW-cache-invalidate + refresh in a transition so `isPending` tracks the RSC round trip; replaces `invalidateCurrentPathCaches().then(() => router.refresh())` in all 9 settings tables/forms + dashboard + audit). Shared `ActivityProvider`/`useActivity` refcount keys in `src/components/ActivityBar.tsx`; immediate show + min hold (150 ms) so fast loads never blip; hidden in immersive mode (header already hides); complements rather than replaces the skeleton-only system — reverses the old "no progress bars" non-goal in `docs/loading-transitions.md` §1.2 (`docs/loading-transitions.md` §1.13, `AGENTS.md`; Phase 3b12)
- 1.169 Google Calendar note link opens details, not the edit form: the `Edit: <url>` line written into event notes now deep-links `/dashboard?date=…&event=<groupId>&_eventCal=<calendarId>` (the shared details deep link — `eventEditUrl` renamed `eventDetailUrl`, each copy's link carries its own calendar so the fetch includes it even when the arriving user's filters exclude it), landing on the full `EventDetail` modal with Edit/Duplicate/Delete inside instead of dropping straight into the wizard; older notes keep their `&edit=` URLs, which stay fully honored as a legacy deep link (also used by the search modal's "Edit" action), and `event` joins `ONE_SHOT_PARAMS` so the stripped deep-link responses never pollute the document/RSC caches (also closes that pre-existing gap for search/Pinned `?event=` links) (`docs/event-lifecycle.md` §1.4.2/§1.7.3, `docs/loading-transitions.md` §1.7 gains the missing `?event=` row, `docs/pwa-offline.md`, `docs/event-search.md`, `AGENTS.md`)
- 1.170 Pinned-events header ticker: the header's left edge is now the pinned-events pill (`PinnedEventsTicker`) — pin icon kept, "Cloudy2" logo removed — rotating through the upcoming pinned events' titles every 5s with a vertical ticker slide (paused on hover/focus/hidden tab/open panel, reduced-motion swaps in place), an inline amber `1/N` count chip replacing the floating `Indicator`, and a CSS max-width cap so wide headers don't stretch it; the shell now reads `fetchPinnedEvents` (count = list length; the count-only `countPinnedEvents` is deleted), and `fetchPinnedEvents` renders each event twice — panel `title` via the `pinned` target, ticker `tickerTitle` via the new **`pinnedHeader`** template assignment target (`EVENT_TITLE_ASSIGNMENT_TARGETS`, labels "Pinned events (panel)"/"Pinned events (header)", no migration; `docs/pinned-events.md` §1.4, `docs/event-lifecycle.md` §1.8.5)
- 1.171 `db:seed` no longer seeds departments or users: a department (`calendars`) row must mirror a real Google calendar created in-app (`createDepartment` → `integration.createCalendar`), so the seed's fabricated ids (`dept-*@cloudy.local`) broke a configured service account — every Google-backed read (dashboard default fetch, parade/KAH, search, ACL reconcile) 404'd on them. The seed is now a safe, DB-only settings default: it ensures the settings row exists (mirroring `ensureSettingsRow`, hashing `ADMIN_INITIAL_PASSWORD` when set so first admin login still works) and defaults `userKeyword = 'leave'`; departments/users are created in-app on a migrations-only DB. Docs/`AGENTS.md` updated to say departments/users are created in-app only
- 1.172 Remove the "Same for all views" filter mode — dashboard filters are **per view only**: the FilterModal's "Filter scope" SegmentedControl and the whole global/shared-set mode are deleted. `resolveDashboardFilters` drops its `global` fallback and `perView` switch (every view resolves URL → `views[view]` → role default), `buildDashboardPersist` stops writing the legacy shared `cal/users/types` (omitted, so the section-wholesale merge prunes them from pre-removal cookies) and always writes the per-view marker, `normalizeUiState` always keeps `views` (a stale `"global"` `filterMode` is dropped), and `switchView` always writes the target view's filters into the URL. A filter set on one calendar view can no longer leak into another view — an untouched view always
  resolves to the role default — and the dialog's scope hint is now unconditional
  ("These filters apply to {view} only.") (`docs/dashboard-views.md` §1.2,
  `docs/ui-state.md` §1.4/§1.5.1/§1.7/§1.9, `docs/user-guide.md`, `AGENTS.md`)
- 1.173 Cloud Run shadow deployment (dual-hosting): the same commit now also ships to a
  Cloud Run **shadow** (`cloudy2`, `asia-southeast1`) via a `main`-only
  `deploy-cloudrun` job in `ci.yml` (`quality` → `migrate` → Docker build/push to
  Artifact Registry → deploy → env-var revision). The image runs the regular
  `next start` over the full `.next` + `node_modules` — deliberately **not**
  `output: standalone` (pnpm's isolated layout drops packages under standalone
  tracing, e.g. `@swc/helpers`, and pnpm 11 ignores `.npmrc` linker overrides) — so
  `next.config.ts` carries no platform config and Vercel's build is unchanged.
  Lessons fixed live: Docker auth uses `_json_key` + the SA-key JSON (the
  `oauth2accesstoken` pairing needs WIF); `GCP_PROJECT_ID` is a repo **variable**
  (unmasked in logs) not a secret; `--allow-unauthenticated` must ride the gcloud
  `flags` (dropped as an action input); all env vars incl. `NEXTAUTH_URL` land in one
  `--env-vars-file` `gcloud run services update`. Prod = Vercel Production + the
  Cloud Run shadow sharing prod Neon + prod Google (region `asia-southeast1`);
  environments matrix in `docs/developer-guide.md` §1.9/§1.9.1, `AGENTS.md`
- 1.174 Unsupported-browser gate on /login: the stack compiles for Next 16 / React 19's
  Safari 16.4 / Chrome 111 floor, so on older engines (e.g. iPhone SE 1st gen on iOS
  15.8.8) the login page paints but the client bundle throws during hydration — the
  form looked alive but taps did nothing (no spinner, dead mask toggle). Pure
  fail-open `detectLegacyBrowser` (`src/lib/browserSupport.ts`, unit-tested on real UA
  fixtures) now gates `login/page.tsx` (async server component, `headers()` →
  `User-Agent`) and swaps in the server-rendered `UnsupportedBrowserNotice` — works
  with zero JS, replacing the form rather than decorating it. Scoped to /login so the
  PWA precached-shell invariant for `/` is untouched (the only route that flipped
  static→dynamic); legacy browsers are documented as unsupported, not downleveled
  (`docs/browser-support.md`, `AGENTS.md`, `docs/user-guide.md` §1.11)
- 1.175 Cross-department calendar access in Users (migration 0032
  `user_calendar_access`): a user form's "Department access" section grants other
  department calendars at `reader|writer`; the rows record intent and the unified
  reconcile (`reconcileUserAccessChange` with `userId`/`desiredAccess`) diffs rows,
  then re-syncs the affected calendars' managed expectations (members + grants)
  and revokes emails no longer expected — so removals/role changes/email changes/
  department moves all reconcile. Department detail's "Calendar access" now shows a
  read-only **Granted access** group between assigned users and **Additional
  access** (which is for people without a user account only), and
  `grantDepartmentAccess` **blocks** a roster user's email with a pointer to user
  settings. Legacy anonymous rules matching roster users are **adopted** into grant
  rows both on user create/email change (`adoptExternalAccessForEmail`, a
  department-by-department ACL scan) and on department read, and audit
  `user.create`/`user.update` payloads carry the sorted grant list (docs
  `roster-sharing.md` §1.5/§1.9/§1.10/§1.11; filter/access independence documented
  in `dashboard-views.md` §1.2 + `ui-state.md` §1.5.1 + `user-guide.md`/`admin-guide.md`)
- 1.176 User-menu Calendar Access self-service: the profile dropdown now shows the signed-in
  user's full display name with a `role · phone` subtitle, and a "Calendar Access" item opens a
  modal listing the calendars shared with them (own department as reader + cross-department
  grants at their role) — each row links "Add to my Google Calendar" (the `cid=` web link,
  mirroring the department modal) so non-admins can subscribe to their department calendars in
  their own Google account. Data comes from the new `getMyCalendarAccess()` server action
  (any authenticated session; the roster-profile DB read, no Google round-trip), the modal
  fetches on open with a render-phase reset, and the global Admin login gets an explainer
  instead of a roster. `phone` is threaded from the protected layout → `AppShellShell` →
  `UserMenu`; no schema or Google changes
- 1.177 Optimistic event mutations on the dashboard: creates/edits/deletes now show a
  **stand-in chip immediately** at confirm instead of after the serial Google writes +
  read-your-own-writes refresh (~0.5–3 s), via a short-lived client overlay (`optimisticOps`)
  merged into the server `events` prop by the pure, unit-tested `applyOptimisticOps`
  (`src/lib/events/optimistic.ts`); every view memo reads the derived `viewEvents`. The
  server actions now return the ids they already computed (Decision 3): `EventActionResult`
  success carries the group `eventId` + per-copy `{calendarId, googleEventId}` (`EventActionOk`),
  so the chip is pinned to real ids at `ok` and handed off to the authoritative refresh with
  no flicker. Wizard stays open through the action (Decision A) so rejections keep the exact
  field-error UX; settled ops are dropped by a guarded render-phase reconcile on the next
  props arrival; stand-in chips block detail taps (`isOptimisticStandIn`) until pinned.
  `buildOptimisticEvent` mirrors the action's normalization/time/title/color parity
  (`withSelfCreator`→`clampEventEnd`, exclusive all-day ends, view-template title,
  `eventTypes.color` now passed to the client). `docs/optimistic-mutations.md`
- 1.178 Shared admin PIN + clean single-field login (migration 0033
  `settings.admin_pin_hash`): `/login` keeps its single masked input (no mode toggle)
  and a lightweight routing probe `resolveLogin` (`src/lib/loginActions.ts`, hint
  only) decides the flow. **Staff** (`role='user'` only) types `[phone][keyword]` and
  is signed straight in — admin-role users are rejected on that path so the org-wide
  keyword can never yield an admin session. An **admin-role user** is instead asked
  for the **shared admin PIN** (`settings.admin_pin_hash`, seeded/reconciled from the
  **`ADMIN_PIN`** env var on every login — env-authoritative, no in-app path) in a
  modal before any session is issued; the phone-less **break-glass root** types
  `ADMIN_INITIAL_PASSWORD` alone (`settings.admin_password_hash`, same reconcile).
  `authorize` re-checks every credential and stays the sole session issuer + audit
  point (distinct failure reasons `admin.invalid_root_secret`/`admin.invalid_account`/
  `admin.invalid_pin`). `src/lib/bootstrap.ts` → `ensureSettingsRow` +
  `syncAdminSecretsFromEnv` (both envs compared on login, re-hashed only on change);
  `login.ts` drops the dead `classifyLogin`, adds pure `normalizePhoneDigits`; a new
  **Security** settings tab (`/settings/security`) holds the User Login Keyword moved
  out of General (General keeps retention + danger zone). `users.password_hash`
  remains unused; docs/`AGENTS.md` updated
- 1.179 Department-access Owner grants + own-department row: the user form's
  "Department access" grants can now be **Owner** — `ManagedGrantRole` widens to
  `reader|writer|owner` (the `user_calendar_access` role column stays a bare
  `text`, so no migration) and adoption paths keep a raw `owner` ACL rule instead
  of clamping it to reader. The user's own ("home") department now appears as the
  section's first **non-removable row** (no ✕) seeded from its live Google ACL
  via the plain read `getAssignedAccessRole`; changing its level writes straight
  to the ACL like the department modal's assigned-user selector (disabled with an
  explanation for email-less users or a drafted department move — render-phase
  reset + effect fetch only touch state in the async callback, no cascades). The
  permission dropdowns in the section render at the readable `sm` size (were
  `xs`), the `Calendar Access` self-service modal labels Owner (brand badge), and
  the copy/`formatManagedGrants` audit labels/docs/tests cover the third level
- 1.180 Pre-submit event clash warnings in the wizard: the review step runs the
  read-only `checkEventClashes` action, which re-resolves the candidate exactly
  like a create/update (shared chain moved to `src/lib/events/writeContext.ts`),
  reads the overlapping events on its target calendars from the month cache
  (`clashQuery.ts`), and runs the pure `computeClashes` engine — an event occupies
  its creator + tagged users + every active member of each tagged department
  (department-level event = everyone within), and external/people-less events
  occupy their own calendar's members. Warnings (per conflicting event, affected
  people, "you" chip) never block a save. `docs/event-clashes.md`
- 1.181 Double Booking page (`/double-booking`, bottom nav + sidebar for every role):
  an existing-event scan of double-bookings. It reads only the **scanned user's own
  department calendar** over the next 30 days (every event that occupies a user has
  a copy there), runs the pure `findUserClashGroups` — an event matters when it
  occupies the user; each connected component of the pairwise-overlap graph among
  occupying events is one report — and lists the overlap groups (shared people chips
  via the shared `clashUi.tsx` extracted from the wizard panel, amber cards,
  "External" badges). The read-only `checkUserClashes` action lets **admins scan any
  active roster user** (a `NoKeyboardSelect` target picker); regular users may only
  scan themselves. Advisory: never writes or audits. `docs/user-clashes.md`
- 1.181-2 UI polish for the page: responsive header (admin picker full column width on
  mobile, right-aligned 340px from the 40em band; pure-CSS `.c2-db-head` block), a
  status-announced result summary (`role="status"`), mirror-the-card loading skeleton,
  cleaner copy + footnote; and the **live Double Booking nav count pill** — the Double
  Booking entry shows the acting user's exact overlap count (hidden when 0/none),
  fetched by `AppShellShell` via `checkUserClashes({})` on mount, tab refocus, and
  after every successful create/update/delete (trailing-debounced ~400ms) through the
  new `cloudy2:events-changed` window event (`src/lib/ui/eventChanges.ts`, dispatched
  from the dashboard's two post-mutation completion points). No engine/schema changes;
  badge reuses the existing scan.
- 1.182 Dev-ops docs refresh: README gains a **Development & deployment (at a glance)**
  section (§1.4) — moving parts, the `ci.yml` pipeline, and a hosting-environments
  table, with Mermaid diagrams and the Cloud Run shadow + env isolation surfaced
  (Documentation renumbered §1.5); `docs/developer-guide.md` §1.7/§1.8/§1.9 diagrams
  redrawn to mirror `ci.yml` (quality → branch-gated migrate jobs → deploy-cloudrun +
  the independent Vercel build lane) and §1.9 gains a hosting-tier diagram; progress
  §1.1 quality-gate bullet names all three push paths
- 1.183 Double Booking admin target picker: the page's `NoKeyboardSelect` dropdown was
  replaced with the shared **`UserSelectModal` badge dialog in a new optional `single`
  mode** (tapping a badge replaces the current pick; Confirm disabled while empty) —
  per-department badge sections with the shortname as a search term (the admin roster
  prop now carries `shortname`), opened from an Invited-Attendees-style "Check another
  person" label + light Select button with a current-target chip ("Name · Department")
  or a dimmed "Checking your own schedule" when scanning self; `.c2-db-picker` is
  content-sized on desktop instead of a rigid field. Multi-select callers (event
  invitees, dashboard/parade filters, KAH members) are unaffected.
  `docs/user-picker.md` §1.2 documents `single`.
- 1.184 Cold-start readiness indicator: a **once-per-launch** confirmation that all first-paint
  data has loaded, replacing the ambiguous "watch the pinned pill text" gauge. The shell's two
  mount fetches (pinned events, double-booking count) become tracked legs of a pure phase
  machine (`coldStartReducer` + route allowlist in `src/lib/ui/coldStart.ts`, unit-tested):
  amber in the activity bar's slot while they settle, then a brief green `.c2-ready-bar` +
  live-region "Calendar up to date" once the landing route's content has streamed too (content
  **required** for the heavy routes — dashboard/parade/double-booking/KAH/audit log via
  `useColdStartContent`; light routes waive it). MIN 250 ms / MAX 4 s / dwell 1.2 s; runs once
  per shell mount, never re-arms on soft navigations; the pinned pill keeps its static look but
  its accessible name now distinguishes loading / settled-empty / failed (`pinnedStatus`).
  `docs/loading-transitions.md` §1.13.1
- 1.185 Shared trigger/summary layer above `UserSelectModal`: the duplicated "label row +
  trigger button + selected-badge summary" markup is extracted into presentational
  `PickerField`/`PickerBadges` (`src/components/PickerField.tsx`, `PickerBadgeItem` entries
  carry per-item colors) — the event wizard's Invited Attendees, the KAH member field
  (count label, "Choose" trigger, "No members selected." empty state), the Double Booking
  admin "Check another person" picker (self-scan empty text) and FilterModal's
  `search`-variant group summaries (cap 5 + "+N" overflow, "All …" empty text) all render
  through the one component tree; badge look normalized to `variant="light"` md chips with
  semantic colors (creator=brand, departments=accent, target=brand) kept as data; each
  caller still owns its modal + confirm wiring (`docs/user-picker.md` §1.6)
- 1.186 Department sections in the user pickers follow the Settings → Departments order:
  `buildUserGroups` gained an optional per-user `departmentSort` (the department's
  `calendars.sort_order`) — sections now sort by that rank ascending (the flattened
  preorder read top-to-bottom like the Settings list), ties by name, sections without a
  rank alphabetically after the ranked ones, "No department" last (callers that don't
  supply a rank keep the old alphabetical order, so it is backward compatible). The
  `sort_order` every server page already received from `listUsers()` is now threaded
  instead of dropped: event-wizard invitees, dashboard + parade-state Users filter
  options (`FilterOption.departmentSort` → `FilterModal.searchGroupPickerGroups`),
  Double Booking scan targets, KAH `pickerUsers`, and audit-log Actors (whose unmatched
  "Admin"/deleted names stay in a trailing unranked "Other" section); the
  calendar/department grid chips were already `sortOrder`-ordered. Pure sorting +
  section tail unit-tested (`docs/user-picker.md` §1.3, `docs/roster-sharing.md` §1.7)
- 1.187 Create/edit event wizard UX: the wizard body is now a fixed-height flex column
  (`WIZARD_BODY_HEIGHT`, viewport-aware) whose step content scrolls internally, so the
  modal no longer resizes between steps and the Back/Next/Submit bar never jumps; a
  bottom **step strip** above the action bar — a caption always naming the current step
  and position plus a compact non-wrapping Mantine **Stepper** (numbered circles joined
  by connector lines; passed = check, current = filled) — lets the user jump to any
  section as a **free jump** (the old bottom "Go to Summary" anchor's semantics, now
  gone); a step change resets the body scroll and announces `Step N of M: <name>`
  via the shell's polite live region. `docs/event-lifecycle.md` §1.4
- 1.188 Dropdown → badge-picker sweep (user/department picks): the event wizard's admin
  "On behalf of" creator step (the app's last `searchable` dropdown), UserForm's
  "Department to grant" add row, and the Department create/edit "Parent department"
  field all pick through `UserSelectModal` badge dialogs now — no searchable select or
  user/department dropdown remains. `UserSelectModal` gains `allowEmptyConfirm` so an
  optional single picker can commit a cleared selection ("blank = acting user" creator);
  the wizard shares one per-department `userPickerGroups` build between the invitees
  and creator dialogs; fixed role/dropdown lists (reader/writer/owner, event-type
  group, template target) are untouched. `docs/user-picker.md`,
  `docs/event-lifecycle.md`
- 1.189 Activity bar thickened + traveling light: the global activity bar's
  indeterminate amber strip doubles 2px → **4px** (both `.c2-activity-bar-active`
  and the cold-start green `.c2-ready-bar`, `globals.css`), and the old whole-bar
  opacity pulse is replaced by a bright warm-white **comet head sweeping
  left → right** across the strip (`::after` overlay, ~1.4 s crossing, clipped by
  the container's `overflow:hidden`; reduced-motion = the plain 4px strip). The
  in-place pulse was too thin/subtle to spot in peripheral vision; the thicker
  bar + moving highlight read as indeterminate progress at a glance. Pure CSS —
  no component/state/logic change, the cold-start `loading` phase inherits the
  comet via the shared class. `docs/loading-transitions.md` §1.13/§1.13.1,
  `AGENTS.md`
- 1.190 Activity bar no longer blips on quick loads + no abrupt vanish: the bar
  now only appears once a busy source has persisted `ACTIVITY_SHOW_DELAY_MS`
  (300 ms) — warm-cache page switches/refreshes that finish sooner never flash it
  (the previous immediate-show policy showed a split-second bar on _every_
  navigation) — and its exit is animated: after the existing 150 ms min-hold the
  class drops and CSS retracts/fades the strip over ~230 ms (destination-state
  `transition` trick: the base rule carries the slow exit, the active rule a
  ~120 ms pop-in; disabled under reduced motion). The `ActivityBar` timer logic
  moves from render-time `prevBusy`/`held` tracking to effect-driven show/hold
  timers; cold-start readiness is untouched (its bar is mounted/dismounted whole
  elements, no class flip). `docs/loading-transitions.md` §1.13, `AGENTS.md`
- 1.191 Per-type hidden Location step (revised: the category-lock in the original 1.191
  was over-built — an admin can already restrict a type to one location via the matrix;
  the ask was only to hide the Location step). `event_types.show_location` (boolean,
  default true; migrations 0035 add / 0036 drop the superseded `locked_location` of the
  original): a "Show location in the event form" toggle in Settings → Event Types
  (Event form block), usable only when the Allowed locations matrix has exactly one
  category (disabled otherwise; widening the matrix re-shows the step). When off, the
  wizard's Location step is **skipped entirely** and every event of the type saves in
  its sole allowed category with no specific place (client seeds/re-clamps on type
  change + edit/duplicate prefill; the server re-enforces in `resolveEventLocation`,
  writeContext) so even re-saving a legacy event converts it — the
  show-remarks/show-invitees hidden-field pattern applied to location.
  `docs/event-lifecycle.md` §1.9.2, `docs/admin-guide.md` §1.4
- 1.192 Event organizer & collaborative editing rework: the organizer (`createdBy`) is
  fixed to the acting user at create and never changes — the admin "On behalf of"
  wizard step is gone. The organizer is no longer auto-added as an attendee
  (`withCreatorInvited`/creator lock removed; edit prefill keeps stored attendees,
  deselectable). Edit/delete/duplicate now opens to the organizer, individually tagged
  attendees, and active members of tagged departments via pure `modifyGuard` (+ new
  notes `ownerOnlyEdits` organizer-only lock the organizer/admin may set; admins always
  bypass). Occupancy is decoupled — the organizer counts only when self-invited — across
  schedule rows, the clash/double-booking engine, KAH away counts, the Myself filter +
  amber "mine" highlights, `{people}` title tokens and Parade State. `guards.ts`
  replaces `creatorGuard`/`ownershipGuard`; `validate.ts` replaces
  `withSelfCreator`/`withCreatorInvited` with `resolveEventAuthor`. Docs:
  `docs/event-lifecycle.md`, `docs/event-mutations.md`, `docs/event-clashes.md`,
  `docs/admin-guide.md`, `docs/user-guide.md`
- 1.193 Event wizard "Other settings" step + Participants rename: the wizard's always-
  present "Pin this event" and "Only the organizer can edit this event" switches move
  onto a new **Other settings** step between Remarks and Review (so even invitees-hidden
  types can pin/lock; the review step drops its redundant Pinned row). "Invited
  Attendees" is renamed **Participants** everywhere user-facing (wizard picker + step
  chip + review row, EventDetail, audit detail labels/counts, event-type settings
  toggle "Show participants", table badge "No participants", webhook payload guide);
  internal identifiers (`invitees`, `showInvitees`) unchanged. No behavior/logic
  change.
- 1.194 Participants "Add myself" toggle + clearer owner-lock wording: the wizard's
  Participants step gains a compact **Add myself / Remove myself** button below the
  badges (pure `toggleInviteeUser` in `userSelect.ts`) so the organizer (or anyone)
  self-invites without opening the picker dialog. The Other settings owner-lock switch
  is per-actor labelled: "Only I can edit this event" to the organizer (create flow and
  own events), "Only the organizer can edit this event" to an admin editing someone
  else's event — server semantics unchanged (`guards.ts` message + EventDetail badge
  keep the organizer wording). Docs/changelog below.
- 1.195 "(You)" participant highlight: the signed-in user's badge is marked wherever
  participants are listed — wizard Participants step, wizard Review Participants row,
  and the EventDetail modal's Participants list — via a shared `.c2-my-badge` amber
  mine treatment (cream `--c2-my-row-tint` fill + `accent-6` ring + a "(You)" suffix;
  `globals.css`, double-scoped to beat Mantine and work in modal portals). `PickerBadgeItem`
  gains an optional `self` flag; EventForm's review People and EventDetail's Participants
  resolve id-keyed (not name-keyed) so the current user is detected even with duplicate
  display names. Presentational only.
- 1.196 Post-review hygiene on the organizer/participant rework: the owner-lock switch on
  the wizard's Other settings step is keyed off the **stored** organizer
  (`payload.creatorId`, mirroring `canChangeLock`), so a non-admin editing a creator-less
  event no longer sees a switch the server would silently drop (they are adopted as the
  stored organizer on that save, so the switch appears from their next edit). Events can
  no longer be saved with no one on them: a fresh create **pre-selects the acting user as
  a participant by default** (deselectable), and an all-empty invitee set is rejected both
  in the wizard (bounce back to the Participants step before any optimistic chip is
  staged) and server-side (`createEvent`/`updateEvent` refuse an effective input with no
  attendees and no tagged departments, "Add at least one participant or department").
  Docs/comments: organizer adoption reworded to "acting editor"; AGENTS.md, event-lifecycle,
  user-guide, user-picker, event-mutations.
- 1.197 Refresh re-homed + pull-to-refresh disabled: the dashboard ⋮ kebab's Force refresh
  and the "Saved · HH:MM" freshness indicator are removed, and native pull-to-refresh is
  disabled app-wide (root-scroller `overscroll-behavior-y: contain`, `globals.css`). The
  profile menu (all pages) gains **Force refresh**: a full-page reload to a one-shot
  `?refresh=<epoch-ms>` URL the SW never caches (`ONE_SHOT_PARAMS`) — a network render on
  every page (Settings included, fixing the stale-data-on-pull symptom that was SWR-served
  cached docs/RSC); `/dashboard` still honors the nonce → forced Google read. The nonce is
  stripped after the reloaded document mounts by the new global `useOneShotRefreshStrip`
  (`src/lib/pwa/client.ts`, mounted in `AppShellShell`, RSC path entries cleared before the
  clean-URL `router.replace`). `googleConfigured` threads layout → shell → profile menu so
  the item greys out on the calendar when Google is unconfigured. `docs/events-cache.md`
  §1.5.1, `docs/pwa-offline.md` §1.11, `docs/loading-transitions.md` §1.5/§1.7/§1.12/§1.13,
  `docs/immersive-mode.md`, `docs/dashboard-views.md`, `docs/user-guide.md`, `AGENTS.md`
- 1.198 Create/edit event modal makes use of the viewport: the wizard's sizing is no
  longer locked to phone tiers everywhere. The host modal keeps `xs`/`sm` on phones
  but widens `md` (440px) → `lg` (620px) once the shell reaches the wide-desktop band
  (≥800px, `DESKTOP_WIDE_MEDIA_QUERY`, `DashboardView`), and the fixed body height
  grows on the desktop shell (`WIZARD_BODY_HEIGHT_DESKTOP` = `min(68dvh, 720px,
 calc(100dvh - 200px))`) while phones keep the compact `WIZARD_BODY_HEIGHT_MOBILE` —
  the height stays a pure function of the viewport, never of the active step, so the
  pinned step strip and Back/Next/Submit bar never move. At `lg` the review step's
  definition rows reflow into a two-column grid beneath the full-width calendar
  preview / clash check; the shrink-out motion feeds on the form's own
  `formContentWidth` so the zoom still lands on the originating button.
  `docs/event-lifecycle.md` §1.4, `docs/desktop-responsive.md` §1.7, `AGENTS.md`
- 1.199 Event wizard is a bottom sheet on phones: below the desktop band the host
  modal (`DashboardView`) stops centering and bottom-docks — `.c2-event-form-sheet`
  (`globals.css`) bottom-aligns Mantine's modal inner and drops its symmetric y
  gutter (`yOffset="0px"`), so the sheet sits flush with the screen's bottom edge and
  the body fills from there up (`WIZARD_BODY_HEIGHT_SHEET` = `calc(100dvh - 132px)`,
  replacing the phone half-sheet cap), leaving a ~56px top gutter as the overlay's
  tap-to-minimize zone (the header's minimize chevron / X remain). The motion's
  grow/shrink collapses to the sheet's `center bottom` origin (the rect-pinned pivot
  assumes a centered modal); the bottom action bar clears gesture bars via an
  `env(safe-area-inset-bottom)` pad. Desktop (centered `md`/`lg`) is unchanged.
  `docs/event-lifecycle.md` §1.4, `docs/desktop-responsive.md` §1.7, `AGENTS.md`
- 1.200 Mobile bottom-sheet polish (sheet read too low): the "Tap outside to minimize"
  caption — which sat at the viewport bottom and now overlapped the docked sheet — is
  moved into the sheet's **top gutter** on phones (`DashboardView` branches it on
  `isDesktop`: bottom caption for the centered desktop modal, a `safe-area-inset-top`-
  aware top caption for the sheet). The gutter grows to ~68px:
  `WIZARD_BODY_HEIGHT_SHEET` = `calc(100dvh - env(safe-area-inset-top, 0px) - 144px)`
  (was `calc(100dvh - 132px)`), so the caption is clearly visible and there's a
  comfortable tap target above the sheet; the action bar's bottom clearance is bumped
  (`safe-area-inset-bottom` + `sm` spacing) so the Back/Next/Create bar isn't glued to
  the screen edge. Desktop centered modal is unchanged. `docs/event-lifecycle.md` §1.4,
  `docs/desktop-responsive.md` §1.7, `AGENTS.md`
- 1.202 On-demand dashboard Views (tabs): the fixed five-view dashboard is gone — the calendar
  is a per-account set of views (`user_dashboard_views`: renderer kind + user name + strip
  order + that tab's own Cal/Users/Types filters; duplicates allowed), created via a (＋)
  button at the end of the scrolling tab strip ("Add view": kind picker + name) and managed
  through an **Edit views** mode (↑/↓ reorder, tap-to-rename, delete — the last tab can't
  go). Filters are **server-side per tab** (`NULL` = role default, explicit array = the
  selection), applied/cleared via `saveDashboardViewFilters` + `router.refresh()` — the
  `cal/users/types` URL params, the `_fresh` machinery and the pin/unpin star UI are
  deleted. The active tab rides the URL as `?view=<tab id>` (legacy `<kind>` maps to the
  first tab of that kind), is remembered server-side (`user_preferences.dashboardActiveViewId`),
  and resolves URL → remembered → first tab; a single "Month" tab is seeded lazily under a
  `user_preferences` row lock. Scalar preferences moved server-side too (`user_preferences`:
  last-active tab + parade filters; zoom/sidebar/lastPage/date/month stay in the reduced
  device `cloudy2.ui` cookie — major v3). Period is preserved on same-kind and
  anchored↔anchored tab switches; route/cold-start loading is one plain box
  (`loading.tsx` + `public/loading.html`); in-page skeletons still shape to the kind.
  Break-glass admin has no rows (static Month tab, no management). Migrations 0037 +
  `user_preferences`/`user_dashboard_views`; `docs/ui-state.md` rewritten,
  `docs/dashboard-views.md` §1.1/§1.2/§1.8, `AGENTS.md`, `progress-archive.md`
- 1.201 Event wizard back to a centered modal (the bottom-sheet model was wrong — it gave
  unequal gutters and dragged the caption to the top). The host modal is `centered` at
  every width again; on phones the body **fills the centered box** to use as much
  vertical space as possible: `DashboardView` sets `yOffset="44px"` so Mantine centers
  inside a `100dvh - 88px` box and `WIZARD_BODY_HEIGHT_MOBILE` = `calc(100dvh - 164px)`
  fills it, leaving equal ~44px top/bottom gutters. The "Tap outside to minimize"
  caption returns to `bottom: 16` (it was over the sheet / at the top). The rect-pinned
  motion origin is restored (a centered modal again), and the `.c2-event-form-sheet`
  CSS + `WIZARD_BODY_HEIGHT_SHEET` are removed. Desktop keeps its capped height
  (`min(68dvh, 720px, calc(100dvh - 200px))`) unchanged. `docs/event-lifecycle.md` §1.4,
  `docs/desktop-responsive.md` §1.7, `AGENTS.md`
- 1.203 Month-grid zoom (fit-to-width): the Month view's default is now **zoom 100% =
  all seven day columns fit the viewport width** — Mantine's 84px `--min-day-width`
  floor is zeroed and the MonthView ScrollArea content (`monthViewInner`) is widened to
  `zoom × 100%`, so every column/event scales together. Zooming in (levels
  1/1.25/1.5/2/2.5/3, pure `src/lib/ui/monthZoom.ts`) overflows the grid into the
  dashboard's horizontal pan: the MonthView's ScrollArea gets its own `useGridPan`
  instance (`monthPan`) and the shared `GridNavControls` right-edge cluster (zoom +/−
  - pan arrows), which now takes a caller `zoomMin`/`zoomMax` range. Zooming keeps the
    centered day anchored (`reanchorScrollLeft`, no label column); the pinned weekday
    strip is sized to the same zoomed width so initials stay over their columns. Level
    remembered per device as `dashboard.monthZoom` (cookie minor v3.1, distinct from the
    Day/Week (H) `zoom`), read pre-paint and seeded server-side. Columns only —
    `maxEventsPerDay`, cell height and the day modal are unchanged. `docs/dashboard-views.md`
    §1.8 (the file index becomes §1.9), `docs/grid-pan.md`, `docs/ui-state.md`,
    `docs/user-guide.md`, `AGENTS.md`
- 1.204 Participant notifications via Web Push (migration 0038 `push_subscriptions`
  - `user_preferences.event_invite_push`): after every successful event
    **create/update** (never delete), users **newly included** as participants are
    notified by browser push through `dispatchParticipantNotifications`
    (`src/lib/events/participantNotify/`, the `after()` best-effort pattern — never
    blocks/fails the mutation). "Included" = tagged users + **active members of
    tagged departments** (the clash occupancy model); the pure unit-tested
    `computeAddedUserIds` diffs old vs new occupancy against the mutation-time
    membership map, so a no-op/time-only edit adds nobody and the acting user is
    never notified. Recipients are filtered to active roster users with the
    account-wide master switch on and a stored `push_subscriptions` row
    (per-device endpoints, upsert-by-endpoint and re-`userId`d to the signed-in
    account on sync so a shared device never leaks another account's pushes; 404/410
    endpoints prune their row). Delivery needs the VAPID env trio
    (`NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT`, one
    shared pair — without it push is skipped gracefully). The Serwist SW
    (`sw.ts`) gains `push`/`notificationclick` handlers that show the small payload
    and deep-link the event's details on tap; UX is the profile menu's
    **Notifications** dialog (`NotificationSettings.tsx`): enable on this device
    (permission + subscribe) + the pause switch, with iOS-installed-PWA-only and
    denied-state guidance. Audit rows `event.participantNotify`.
    `docs/event-notifications.md`, `AGENTS.md`, `.env.example`,
    `docs/developer-guide.md` §1.4/§1.9/§1.9.1/§1.12
- 1.205 Participant-push hardening + self-test: real-device QA found the
  Notifications dialog could spin forever when the service worker never became
  active (an unraced `navigator.serviceWorker.ready`), and every delivery
  failure was silent. The SW probe now resolves via `getRegistration()` with
  `.ready` raced against a timeout (`pushSwState`, `client.ts`), so the dialog
  always reaches a terminal state with specific copy for each failure (SW not
  ready → reopen/reinstall; server push unconfigured → VAPID env hint; blocked;
  unsupported; global Admin). Server actions return structured errors instead
  of throwing (with a "run the migrations" hint for a missing
  `push_subscriptions` table), settings expose `serverPushEnabled`, and a
  **Send test notification** button (`sendTestPush` server action) pushes one
  notification through the identical `web-push` path (shared `sender.ts`) and
  reports 403/401 (VAPID pair mismatch), 404/410 (stale endpoint → prune +
  re-enable prompt), or success. `docs/event-notifications.md` gains §1.10.1
  troubleshooting (NEXT_PUBLIC rebuild, key-pair mismatch, two-account test,
  migration, audit/log tell-tales)
- 1.206 Participant push on the Cloud Run shadow: device QA showed the `*.run.app`
  PWA reporting "notifications aren't turned on for this server yet" because the
  `deploy-cloudrun` job (ci.yml) never passed the VAPID trio to the runtime
  `--env-vars-file` **or** the Docker build — and the image is built in GitHub
  Actions, so `NEXT_PUBLIC_VAPID_PUBLIC_KEY` was never inlined into the client
  bundle it ships (Vercel inlines at its own build; the Docker build needs an
  explicit build arg). ci.yml now feeds `NEXT_PUBLIC_VAPID_PUBLIC_KEY` as a
  `build-arg` to `docker/build-push-action` and adds all three VAPID vars to the
  service env map; the Dockerfile `builder` stage declares
  `ARG NEXT_PUBLIC_VAPID_PUBLIC_KEY` + `ENV` before `pnpm build`. `pushSwState`
  (`client.ts`) also polls `getRegistration()` a few times before the `.ready`
  race so a fresh install's first-open can't spuriously report the background
  service as not running. Docs `developer-guide.md` §1.9.1 + `AGENTS.md` gotchas
  updated (Cloud Run build-arg note)
- 1.207 Notification art on Android: the push `icon`/`badge` used the app tile
  (`icon-192x192.png`), a near-white rounded square that read as a blank/opaque
  square on Android's light notification surface and as a filled square in the
  status-bar badge slot. New dedicated assets — `notification-icon-192x192.png`
  (the cloud+movement mark recolored white over a full-bleed blue-gradient tile,
  so Android's crop turns it into the round app-icon look with no white halo)
  and `notification-badge-96x96.png` (same white silhouette on transparent,
  tinted monochrome in the status bar) — are wired into `sw.ts`'s
  `showNotification`. Both plus `.svg` sources are derived from `public/icon.svg`
  by the new `scripts/gen-notification-icons.py` (textual recolor +
  `rsvg-convert`, committed for regeneration); documented in
  `docs/event-notifications.md` §1.7/§1.11
- 1.208 Admin-customizable participant-notification content (migration 0039): the
  push title/body is no longer fixed copy — Settings → Templates gains an
  "Event Notification Templates" card (`NotificationTemplatesEditor.tsx`) editing
  per-reason (created/added) title+body templates stored on the `settings` row
  (`participant_notify_*`), rendered at dispatch time by `buildParticipantNotification`
  through the newly-shared `renderTokenTemplate` engine
  (`src/lib/settings/tokenTemplate.ts`, extracted from `formatEventTitle`, which now
  just supplies its event-title resolver) with `{title}`/`{type}`/`{time}`/`{location}`
  tokens + `< >` conditional groups; defaults + blank-field fallback live in
  `participantNotify/templates.ts`; `updateParticipantNotificationTemplates` server
  action (admin, audit diff, revalidate) with pure `validateParticipantNotifyTemplates`
  (single-line, ≤140 title / ≤300 body); live sample previews reuse the real builder.
  `docs/event-notifications.md` §1.11/§1.12, `docs/event-lifecycle.md` §1.8.1,
  `AGENTS.md`, `progress-archive.md`
- 1.209 Dashboard-views ergonomics: a chevron **All-views popover** beside the strip
  gear (accounts with >1 tab) lists every tab (kind icon + name, active ticked) for a
  one-tap jump without scrolling an overflowed strip; and Edit views rows gain a
  **type** control opening the shared five-kind picker (`ViewTypePicker.tsx`, now also
  used by Add view) so a tab's renderer kind can be changed after creation —
  `changeDashboardViewKind` server action keeps the tab's id/order/filters and follows
  the old kind's default label when the name never left it (pure `nameAfterKindChange`,
  unit-tested); changing the active tab's type re-navigates through the usual
  tab-switch period rules (`docs/dashboard-views.md` §1.1)
- 1.210 Structured event-title recipes replace the free-text token/`< >` templates
  (migration 0040): a title is now an ordered list of fields (`type`/`description`/
  `people`/`departments`/`location`/`time`) with per-field style/wrapper/connector,
  authored in a picker (`RecipeTemplateForm.tsx`) instead of hand-typed `{token}< … >`
  text — so an empty field can never leave dangling punctuation (`OL:, …`, `(LZH )`);
  pure `titleRecipe.ts` (types, `renderTitleRecipe`, `sanitizeTitleRecipe`,
  `validateTitleRecipe`) replaces `formatEventTitle.ts`, stored as JSONB
  (`settings.event_title_recipe`, `event_title_templates.recipe`; legacy text columns
  kept for rollback, never read); consumers rewired (`eventTitle`,
  `eventTitleDisplay`, `pinned`, `writeContext`, dashboard page/`DashboardView`/
  `EventForm`, settings queries/actions/UI); existing templates reset to the default
  recipe (migration deletes library rows + clears assignments); notification content
  templates keep their own free-text editor. `docs/event-lifecycle.md` §1.8,
  `AGENTS.md`, `progress-archive.md`
- 1.211 Templates UI overhaul to the app's manage-row/dialog conventions: the Settings →
  Templates page is now three manage-row group cards (Event title templates with Master +
  saved rows + Add/Assign, Display names, Event notification copy) whose editors open in
  centered dialogs (`TemplatesManager.tsx`); title templates are authored as chip rows with
  a six-field card picker (add) and chip/Segmented options (style/wrapper/connector) — no
  stacked dropdowns — reordered with a reduced-motion-safe CSS FLIP (`src/lib/ui/flipReorder.ts`);
  notification copy editing moves into a dialog with a New-event/Added reason switch and a
  contextual token-insert strip with auto "uses:" token badges (`NotificationCopyEditor.tsx`);
  old `TemplatesForm`/`RecipeTemplateForm`/`NotificationTemplatesEditor` deleted. A pass across
  the other settings tabs confirmed they already follow the manage-row/badge conventions.
  `AGENTS.md`, `progress-archive.md`
- 1.212 Unified, template-driven notifications + recipe text segments: recipes gain a literal
  **Text** field (prose segment, shown only when non-blank) usable by every template;
  **notifications now reuse the same template system** — two new assignable targets
  `notifyCreated`/`notifyAdded` render the push body (title = the event's rendered title)
  with built-in default copy in `notifyRecipes.ts` (intro `text` segment + description ·
  location · full wall-clock time via a `timeFull` renderer override), so the separate
  notification-copy editor/action/modules are gone (`NotificationCopyEditor`,
  `updateParticipantNotificationTemplates`, participantNotify token message/validate/tests
  deleted; `participant_notify_*` columns deprecated, never read). The Master template now
  sits in the list as an **unremovable** row (disabled delete + lock hint) and templates can
  be **duplicated** (row copy icon + edit-dialog Duplicate → `duplicateEventTitleTemplate`,
  unique "Copy of X" labels). `docs/event-notifications.md` §1.11 rewritten,
  `docs/event-lifecycle.md` §1.8/§1.8.5, `AGENTS.md`, `progress-archive.md`
- 1.213 Department hierarchy reaches the user & department pickers/filters: the shared
  `buildUserGroups` (`src/lib/users/userSelect.ts`) now keys id-carrying members by their
  department **id** and tags each section with a nesting `depth` (ancestors that also have
  members in the picker), so per-department **user sections** in the badge dialogs render
  indented under their parent. **Department pills/chips** (Calendars/Department filters,
  Participants departments, Parent/grant pickers, own-department badges) stay compact
  wrapped badges whose labels carry the full **ancestor chain** ("HQ › Logistics › Stores"
  via `departmentPathLabels` + `departmentPickerOptions`) — hierarchy reads inside the
  badge, not as indentation. Server pages thread `parentId` + per-user
  `departmentId`/`departmentParentId` (from `listCalendars()`) into the dashboard/parade
  filters, event invitees, double-booking targets, KAH members and audit-log Actors;
  `roster/hierarchy.ts` gains preorder `departmentTreeRows` + `departmentPathLabels`.
  Pure grouping/rows/labels unit-tested (`docs/user-picker.md` §1.2–§1.4,
  `docs/roster-sharing.md` §1.7)
- 1.214 FLIP reorder animation on every manageable list: the title-recipe builder's slide
  (CSS FLIP in `src/lib/ui/flipReorder.ts`) now covers **all** reorderable lists through
  one shared hook `useReorderRows` (`src/lib/ui/reorderRows.ts`) — dashboard views
  (Edit views), event-type groups, departments and quick links — as an **optimistic**
  reorder: tapping an arrow slides the row instantly (snapshot → local re-order → play),
  the server write runs in the background and the list reconciles to the server order
  when the refresh lands (a failed write snaps back), so the chevron spinners are gone
  and reorder arrows disable while a write is in flight. Server-backed lists keep a pure
  key override until the authoritative props catch up (render-phase reconcile, never an
  effect); whole-subtree department moves and event-type-group/quick-link swaps reuse the
  existing pure `moveInTreeOrder`/`moveEventTypeGroupOrder`/adjacent-swap predictors, and
  surfaces with mobile-card + desktop-table twins measure each `data-flip-container`
  separately (hidden lists never animate). Pure helpers (`keysEqualOrder`,
  `sameKeyMembership`, `overrideIsStale`, `swapAdjacent`) unit-tested; the dashboard-views
  Edit-views modal persists the full predicted order, so chained moves stay exact;
  `AGENTS.md` manage-row bullets updated
- 1.215 Half-day-aware clash detection: `half` events now occupy only their AM/PM half
  (`halfDayRange` in `datetime.ts`, UTC+8 `00:00`–`12:00` / `12:00`–`24:00`) when the
  wizard pre-submit advisory (`checkEventClashes`) and the Double Booking scan
  (`checkUserClashes`) compare windows — an AM half-day no longer warns against a PM
  event on the same day, while two same-half overlaps (and any half vs a `full` day)
  still Clash. The engine (`clashes.ts`) carries `timeOption`/`startAmPm`/`endAmPm` on
  both existing-event inputs and the candidate, resolving the effective sub-day window
  via `effectiveEventWindow`/`effectiveCandidateWindow`; a legacy `full` event with
  stray markers keeps its full-day window. Purely detection-side — grading, storage
  and KAH (day-level busy-days) are untouched.
- 1.216 Auto-refresh on return from background: a tab left running goes stale and
  misses deploys, so `useInactivityRefresh` (`AppShellShell`) soft-refreshes when
  the tab returns after >5 min hidden and
  `useSWUpdateReload` (`AppProviders`) calls `registration.update()` on the same
  `visibilitychange` so a deploy that landed meanwhile triggers the existing
  `controllerchange` takeover reload instead of an old-build 404 hang. Fixed:
  the data refresh now drives the **same one-shot `?refresh` force-read** as the
  header Force refresh (soft `router.replace` to a nonce URL → dashboard
  force-reads Google → nonce stripped after commit; a bare `router.refresh()`
  returned the same stale events cache, so the grid never visibly changed), the
  transition pending flag is reported on the activity bar, and the firing is
  hardened with `blur`/`focus`/bfcache `pageshow` fallbacks. Pure
  `INACTIVITY_REFRESH_MS`/`needsInactivityRefresh` in `swRules.ts`, unit-tested
  (`docs/pwa-offline.md` §1.17).
- 1.217 Parade State attendance-mode clarity (UI-only, binary model kept): the entry
  button (desktop nav-row "Attendance", mobile FAB) is now a **true toggle** — in mode it
  becomes "Done"/check (mobile FAB) and no longer hides Exit inside a menu; a teal
  **attendance mode bar** under the date row carries the live `X/Y present` count, a
  Copy button, and a Reset overflow with **Clear this day** (per-date, immediate) vs
  **Clear all dates…** (the destructive confirm); the per-card `Checkbox` is replaced by a
  non-interactive status glyph so the **card itself is the single toggle** (`aria-pressed`,
  keyboard via the shared `activatable`); section headers + summary Total now say
  `X/Y present` in attendance mode vs `X/Y in camp` otherwise (same format, explicit
  metric); the copied report headers read `(X of Y present)`; the mode survives a reload
  via `?attendance=1` and `attendanceStorage` became a `useSyncExternalStore` external
  store (stable snapshot identity, cross-tab storage events); "Saved on this device only"
  caption in the mode bar (pure store snapshots unit-tested;
  `docs/user-guide.md` §1.7, `docs/roster-sharing.md` §1.7)
- 1.218 Banner/initial-loading alignment fix: the announcement banner is no longer
  **streamed** — `(protected)/layout.tsx` resolves `getBanner()` in parallel with the
  session and passes `bannerConfig` to `AppShellShell` as a prop, so `bannerActive`
  (`bannerConfig !== null`) is known on the shell's very first render. A configured
  banner therefore grows the header and positions the route skeleton correctly from
  first SSR paint (no post-hydration jump), and a null config still reserves nothing —
  the old streamed design's trade-off between "phantom-gap collapse when no banner"
  and "mid-load shift when one appears" is gone entirely (the KAH probe stays
  streamed). `ShellBanner`/`BannerPlaceholder`/`BannerLoaded`/`setBannerActive` are
  deleted; `AnnouncementBanner` is exported and rendered directly by the shell
  (`docs/announcement-banner.md` §1.1/§1.3/§1.3.1, `docs/loading-transitions.md`
  §1.4/§1.13.1)
- 1.219 Informational event types excluded from conflict checks (migration 0042
  `event_types.exclude_from_clash`, default false): a "Exclude from conflict checks"
  toggle in the event-type form marks a type informational, and its events are ignored
  by the clash engine in **both** directions — they never trigger a conflict and are
  never checked themselves (`computeClashes` skips an informational candidate;
  `busyUsersOfEvent` occupies nobody) — and drop out of the Double Booking scan. The
  flag is resolved **live** from the type name stored in the notes block
  (`clashQuery.ts` + `listEventTypes`; `writeContext.ts` threads the candidate's flag),
  so toggling reclassifies every event of that type, past and future. Form/table badge,
  audit diff/labels, pure-engine tests, and docs (`event-clashes.md`,
  `user-clashes.md`, `event-lifecycle.md` §1.9.1) updated.
- 1.220 Bespoke action-pill toast (docs/action-pill.md): the Mantine
  `notifications.show({ message: <Button/> })` "View event" toast is replaced by a
  reusable, themeable floating pill — a centered `<button>` above the bottom nav whose
  body is a **darker** color with white text and whose **lighter** color sweeps across as
  a progress fill (`empty` = countdown to auto-dismiss, `fill` = grow then persist;
  per-call `lightColor`/`darkColor`/`duration`, defaulting to the brand blue pair
  `brand-3`/`brand-7`). Legibility on both tones uses a duplicated label: white over the
  dark body + a dark copy clipped to the light fill via `clip-path`. `ActionPillProvider`
  - `useActionPill()` mount in `AppProviders`; EventForm's post-save success now calls
    `showActionPill({ title, label: "View event", onAction })` (plain green/red
    notifications untouched); `.c2-action-pill*` CSS in globals.css; reduced-motion snaps
    the sweep.
- 1.221 Keyboard-free event wizard: the create/edit modal no longer needs the on-screen
  keyboard for anything except the optional Remarks textarea — the date/time inputs are
  natively read-only via the styles-API `attributes` (never the `readOnly` prop, which
  also disables their popovers), so tapping opens only the calendar/time dropdown; a new
  `TimeChipSelector` (horizontally scrollable hour row 00–23 + fixed minute row
  00/15/30/45) sits above each `TimePicker` for two-tap times; and the Location step
  gains a "Recent locations" chip row of the acting user's own past destinations
  (`fetchRecentLocations` server action, month cache, most recent first, at most 8) that
  fills the `TextInput` on tap (`docs/event-lifecycle.md` §1.4.1)
- 1.222 System-bar sync `removeChild` crash fix: `SystemBarSync` removed Next's
  React-hoisted `<meta name="theme-color">` (from `viewport.themeColor`) and appended its
  own node, so React's later `<head>` re-render (soft navigation) deleted a detached
  hoistable fiber → repeated `can't access property "removeChild", finishedRoot.parentNode
 is null`. The meta is now rendered by `SystemBarSync` and remounted via React (a
  hydration-flipped `key`): `viewport.themeColor` is gone, the component's SSR output is
  the pre-hydration meta (manifest `theme_color` still backs the splash), and React
  itself removes/inserts the node at hydration and on each scheme change — the same
  fresh-node swap Chrome needs, with no detached-node deletion (bugfix)
- 1.223 Search / Pinned / note deep links no longer switch the active view or touch
  filters: clicking a search result (or any `?event=` link) opens the target's details
  on the **current** tab — the search link now carries `?view=` for the active tab
  (`buildEventDeepLink`, pure + unit-tested), so it can't fall back to the remembered
  tab, and `_eventCal` is no longer added to the grid's fetch set. The server instead
  resolves that one event separately (its own calendar, empty type/user filters) into
  `deepLinkEvent` on the snapshot record root (never cached), so an event the active
  filters hide still opens **without leaking a chip** into the grid or altering any
  saved filter; the same-period case (`_eventCal`/`event` are absent from
  `dashboardRequestKey`, so no refetch) is covered by a ref-guarded one-shot refetch in
  `DashboardScreen` plus a "pending" deep link in `DashboardView` that opens the modal
  once `deepLinkEvent` lands (bugfix; `docs/event-search.md` §1.9,
  `docs/event-lifecycle.md` §1.4.2, `docs/loading-transitions.md` §1.7,
  `docs/ui-state.md`, `docs/pinned-events.md`)
- 1.224 Instant dashboard tab switches via preload: after the active context is fresh and
  idle, `DashboardScreen` calls the new `preloadDashboardTabs` action once per anchor (the
  tab set + the months those tabs need), deferred to `requestIdleCallback` and skipped
  offline; `buildDashboardPreload` resolves the shared config once and does a single
  `readCalendarRange` over the union of every tab's calendars/months, then projects each
  tab (`projectRangeEvents` + `resolveDisplayTitles`) into a delta, and the client
  `assembleDashboardSnapshot`s each into the warm map + IndexedDB — so a tab switch paints
  with no server round-trip (revalidating only past `WARM_SNAPSHOT_FRESH_MS`). The read
  never forces Google (it warms what the active read fetched; only cold `(calendar, month)`
  combinations fetch), `MAX_SNAPSHOTS_PER_USER` rises 6 → 12 to hold the preloaded tabs,
  and a mutation / force refresh bumps a generation ref so an in-flight preload can't
  repopulate stale records; `fetchRangeEvents` is now a thin wrapper over
  `readCalendarRange` + `projectRangeEvents` (no behavior change), with unit tests for the
  projector and the assembler (`docs/pwa-offline.md` §1.18, `docs/dashboard-views.md`
  §1.4, `docs/events-cache.md` §1.8, `AGENTS.md`)
- 1.225 Daily parade-state email (Settings → Parade State Email): admins pick roster
  recipients, a UTC+8 send time, and subject/body templates (shared `renderTemplate`,
  `{departments}` required); a new `CRON_SECRET`-protected `/api/cron/parade-state-email`
  route (triggered by Cloud Scheduler, not Vercel Cron) claims the day via the unique
  `parade_email_sends.send_date` and emails an org-wide snapshot derived from the same
  shared pure helpers as the parade page (`src/lib/parade/*`; attendance localStorage
  excluded), with a Send Test Now action; `settings` gains five `parade_email_*` columns,
  a `paradeState.emailSend` audit action is logged, and the KAH renderer now shares the
  generic template helper (`docs/parade-state-email.md`)
- 1.226 Loading-indicator fixes + per-view tab load state: (a) the global activity
  bar's refcount no longer leaks when a reporter unmounts mid-load —
  `useReportActivity` releases its key in the effect cleanup and the arithmetic moved
  to the pure, unit-tested `src/lib/ui/activity.ts`, so navigating away from the
  dashboard while a read is in flight can't leave the bar running until a full reload;
  (b) the activity bar's show/hold timers key on `busy`, not the cold-start phase, so
  the cold-start → activity hand-off is seamless (no vanish-for-the-green then
  reappear); (c) the cold-start legs and the first dashboard read are bounded by
  `withTimeout` (`src/lib/async.ts`), and a failed first read with nothing cached shows
  a retryable `EmptyState` instead of an endless skeleton; (d) each dashboard tab now
  shows its own view's load state — loaded solid, loading faded + breathing,
  not-loaded faded — via pure `tabLoadStates` + `DashboardScreen.tabStatus` on the
  existing data context; (e) `resolveDashboardConfig` batches its reads and single-tab
  accounts skip the preload's second config pass (`docs/loading-transitions.md`
  §1.13/§1.13.1/§1.13.2, `AGENTS.md`)
- 1.227 Instant dashboard tab switches (optimistic + prefetch) and a reflow-free
  grid swipe: a tab tap was still gated on the RSC round-trip because the data
  layer resolved the active context from `useSearchParams`, which only updates
  when the payload lands — even though the tapped tab's data was already warm in
  the device cache. `switchTab` now sets a `previewView` in
  `DashboardDataContext` and `DashboardScreen` resolves `candidateKey` /
  `presentation` / `displayRecord` / `tabStatus` / the fetch decision from
  `previewView ?? ?view=`, so a warm tab paints at once (and a cold tab fetches
  immediately, not after the URL commits); the preview clears when the URL
  catches up or after a 6 s revert window (`PREVIEW_REVERT_MS`), and
  `DashboardView` `router.prefetch`es each tab's target URL (the period rule
  extracted to pure `tabSwitchTarget`) so the URL catches up promptly. The grid
  swipe moved from a CSS class + `void el.offsetWidth` forced reflow to the Web
  Animations API (`el.animate`), removing a full-grid synchronous layout on every
  tab/date change (`docs/loading-transitions.md` §1.10/§1.13.2,
  `docs/dashboard-views.md` §1.4, `AGENTS.md`)
- 1.228 Parade-state email fixed to a weekday 08:00 schedule: Cloud Scheduler now fires
  `0 8 * * 1-5` (Asia/Singapore) and the in-app send-time setting is removed — the
  scheduler is authoritative, so `paradeEmailDue` keeps only the enabled/recipients/
  already-sent gates and the `settings.parade_email_send_time` column is dropped
  (migration 0045). The settings tab shows the schedule read-only and the test button is
  relabelled "Send test to my email" (it still emails only the acting admin); public
  holidays remain included, documented as a deliberate limitation
  (`docs/parade-state-email.md`)
- 1.229 View loads leave the global activity bar; the active tab carries the signal:
  the dashboard no longer reports its view/date navigations (`useReportActivity(isPending,
 "dashboard:nav")` removed) and a filter apply now calls `revalidate({ report: false })`,
  so the bar is reserved for refreshes with no in-page skeleton (post-mutation, view CRUD,
  settings, route navs). `DashboardScreen` gains a `refreshing` flag reported as
  `dashboard:refresh`. Because view loads no longer surface on the bar, `tabStatus` now
  forces the **active** tab to `loading` while any read of its context is in flight (cold
  nav, post-mutation refresh, filter apply), and the breathing pulse is stronger — opacity
  `0.35 ↔ 1` over 1.3 s (was `0.45 ↔ 0.8` / 1.6 s) (`docs/loading-transitions.md`
  §1.13/§1.13.2, `AGENTS.md`)

- 1.230 Android edge-to-edge for the bottom nav: the shell footer now uses Chrome's
  fast-path pattern (grow by `safe-area-max-inset-bottom`, pull down with
  `calc(env(safe-area-inset-bottom) - max)`) instead of Mantine's live-inset
  `padding-bottom`, which Chrome reads as a signal to keep its bottom chin and clamp
  the viewport. `--c2-safe-area-max-bottom` falls back to the live inset off Chrome,
  so non-supporting browsers keep the old exact behavior; the override is mobile-scoped
  (`max-width: 39.99em`) and `--app-shell-footer-offset` is re-declared (minus immersive)
  so AppShell main clears the footer's in-viewport height. The launch shell
  (`public/loading.html`) mirrors the pattern, guarded by `launchShell.test.ts`.
  Improves **browser-tab** compatibility only — installed WebAPK edge-to-edge is gated
  on Chrome shipping the fix (`docs/pwa-offline.md` §1.19)
- 1.231 Tab freshness indicators: the dashboard tab strip now distinguishes five states
  instead of three — `fresh` (solid), `stale` (warm snapshot older than the 60 s window,
  background tabs: a small static amber dot), `queued` (the background preload is warming
  it: a pulsing amber dot), `loading` (a read for the active tab: fade + breathe), and
  `not-loaded` (static fade). The active tab is always `fresh` unless a read is in flight.
  `tabLoadStates` (`snapshot.ts`) takes `freshKeys`/`staleKeys`/`queuedKeys`/`loadingKeys`
  - `activeTabId`; `DashboardScreen` computes them from `warmRecords`/`savedAt` via a
    **freshness tick** (a single scheduled timeout at the earliest record expiry, re-armed,
    no polling) so `stale` appears on time. `stale`/`queued` render an absolutely-positioned
    `::after` dot on the `Tabs.Tab` (no layout shift). Stale is indicate-only (tapping
    revalidates); the strip is not auto-refreshed (`docs/loading-transitions.md` §1.13.2,
    `AGENTS.md`)
- 1.232 Removed the stale/queued amber badge from the dashboard tab strip: the corner dot
  read as an unread-notification badge and confused users. The strip is back to three
  states — `fresh` (solid, any age), `loading` (active read: fade + breathe), `not-loaded`
  (static fade) — and `tabLoadStates` takes `warmKeys` + `loadingKeys` + `activeTabId`. A
  warm-but-old tab now just renders solid and revalidates silently on tap; the freshness
  tick and the `preloadBusy` tab signal were deleted (`docs/loading-transitions.md`
  §1.13.2, `AGENTS.md`)
- 1.233 Events no longer land in the organizer's home department unless the organizer is a
  participant: `deriveTargetCalendarIds` now derives the target set purely from
  participants (tagged users' departments + tagged departments), falling back to the
  organizer's department only when no participant carries one. Previously the organizer's
  department was always a target, so an event owned by Dept 1 with its only participant
  in Dept 2 got a copy in Dept 1's calendar and showed up when the dashboard Calendars
  filter was set to Dept 1. `refTargetCalendars` (update/delete reconciliation) keeps the
  old superset via a new `deriveLegacyTargetCalendarIds`, so copies placed under the
  previous rule are still found and removed on the next save/delete. Docs:
  `docs/event-lifecycle.md` §1.6, `docs/event-mutations.md`, `docs/event-clashes.md` §1.4
- 1.234 View management is discoverable again: the tab strip's only entry point used to be
  an unlabeled gear, with Add view buried two levels deep (gear → Manage-views modal → Add
  view), so users didn't find they could create/modify tabs. A **+** button is now the last
  item in the scrolling tab strip and opens the Add-view dialog in one tap; the gear gains
  a real Mantine `Tooltip` and is relabeled
  **Manage views** (aria-label/title + the modal title) — "edit" implied existing-only. Both
  keep the native `title` and open on touch tap (`events.touch`); hidden for the break-glass
  admin (`canManageViews`). Docs: `docs/dashboard-views.md` §1.1/§1.9, `docs/user-guide.md`
  §1.3.1, `docs/immersive-mode.md` §1.4, `docs/ui-state.md`, `AGENTS.md`
- 1.235 Manage-views modal rework: the modal's rows were five cryptic icon-only controls
  (up/down/swap/pencil/trash) with no sense of which tab was active or what kind it was,
  and creation was a footer button opening yet another modal. Now the modal stays lean: a
  compact **Add view** button at the top reuses the strip's quick Add-view dialog (no
  inline form), each row shows the kind icon + name with a dimmed kind label **only when
  the name is custom** (default-named tabs no longer repeat themselves), the active row
  gets a quiet **accent left bar** (no badge), and the row actions are just **Edit** and
  **Delete** — both `variant="subtle"`, with the reorder pair switched to
  `ReorderUpDown`'s new `variant="subtle"` so a row isn't a wall of bordered boxes. Edit
  opens one dialog for name + type (kind applied first so a custom name typed there wins;
  replacing the separate inline rename and Change-type modal) and carries an **Edit
  filters…** button that closes the modal, switches to that view and opens its filter
  dialog once the tab is active (filters resolve server-side per tab). Docs:
  `docs/dashboard-views.md` §1.1/§1.9, `docs/user-guide.md` §1.3.1, `AGENTS.md`
- 1.236 Dual Pane dashboard view: a sixth renderer kind (`dual`) shows the Month grid and
  the Agenda list in one view — side by side at `lg` with a **draggable split handle**
  (device-remembered `dashboard.dualSplit`, clamp 25–75%, arrow keys + double-click reset),
  stacked below `lg`. It is day-anchored (one `?date=` anchor): nav-row chevrons move ±1
  month, the pane header moves ±1 day, and tapping a day cell selects it in the agenda pane
  (no day modal). Pure `src/lib/ui/dualSplit.ts`, new `DualPaneView.tsx` + `DualPaneSkeleton`
  (reusing extracted `MonthWeekdayStrip`/`AgendaSwipeHint`); `dual` joins the title-template
  targets. Docs: `docs/dashboard-views.md` §1.9, `docs/ui-state.md` §1.5, `AGENTS.md`
- 1.237 Dual Pane overlap fix: the floating fullscreen toggle (fixed, 8px below the chrome
  and 8px inside the grid's right edge) sat exactly over the agenda pane's sticky day
  header, swallowing the day chevrons' taps. The header now reserves the toggle's box on
  its right (desktop side-by-side only; exported `FULLSCREEN_BUTTON_SIZE`/`EDGE_INSET`),
  and the toggle geometry is exported from `FullscreenToggle.tsx` instead of module-private.
  Docs: `docs/dashboard-views.md` §1.9
- 1.238 Month & Agenda follow-ups: the month pane's event chips are now inert
  (no `onEventClick` + `tabIndex: -1`; a `c2-inert-event` class from
  `DualPaneView`'s renderEvent disables the chip's whole subtree in `globals.css`
  — Mantine re-enables `pointer-events` on the inner chip, so a root-only
  override left taps swallowed by the chip instead of reaching the day cell —
  so every month-pane tap falls through to the day-cell button with the correct
  cell date and selects the day in the agenda pane; day cells keep their roving
  tabindex), and the view is renamed from "Dual Pane" to **"Month & Agenda"**
  (kind id `dual` unchanged — no migration; tabs already created keep their
  stored "Dual Pane" name, new tabs default to the new label). Docs:
  `docs/dashboard-views.md` §1.9, `docs/user-guide.md`, `AGENTS.md`
- 1.239 Month & Agenda layout fixes: (1) the month pane's zoom/pan cluster stopped
  following the pane once it narrowed past half the viewport — `GridNavControls`
  clamped the edge controls to the **viewport's** midpoint; it now clamps to the
  **anchor's** own midpoint (identical for full-width grids, fixes the dual pane);
  (2) the two panes no longer scroll together — at `lg`+ (the app's desktop layout,
  which large phones like an unfolded Fold adopt) the whole view is bounded to the
  viewport's remaining height and each pane is a fixed-header column with its own
  vertical scroll (`overflow-y: auto` + `overscroll-behavior: contain`); below `lg`
  the panes stack and the document scrolls (calendar first, agenda below) as before.
  `MonthWeekdayStrip` gains a `sticky` prop (`false` inside the bounded pane), the
  agenda day header goes non-sticky at `lg`, and `DualPaneSkeleton` mirrors the
  bounded layout. Docs: `docs/dashboard-views.md` §1.9, `docs/grid-pan.md` §1.2
- 1.240 Dashboard no longer remembers the last-active view: `setActiveDashboardView`,
  the `user_preferences.dashboard_active_view_id` column (migration 0046) and its
  read in `resolveRequestedTab` are removed, so a bare `/dashboard` always resolves
  `?view=` → first tab. The device snapshot hydration also stops painting the
  last-viewed tab on a cold load (it paints the first tab's cached context, else
  fetches), so a cold open always lands on the first view. `?view=` stays
  authoritative for deep links/reloads. `docs/ui-state.md` §1.2/§1.3/§1.7,
  `docs/dashboard-views.md` §1.1, `docs/pwa-offline.md` §1.18, `AGENTS.md`
- 1.241 Month & Agenda narrow-screen behavior: below `lg` the agenda pane is no
  longer stacked below the month grid — it is hidden, and the month pane behaves
  exactly like the standalone Month view: chips open the event detail (live
  `renderMonthEvent` + `onEventClick`, no inert pass-through), a cell tap opens
  the shared agenda day modal (the Month view's `onDayClick` body extracted to a
  shared `openDayModal` helper), and the `+N more` popover works too. At `lg` and
  up the interaction is unchanged (inert chips, cell tap re-anchors the agenda
  pane). `DualPaneSkeleton` is month-only below `lg`. Docs:
  `docs/dashboard-views.md` §1.9, `docs/user-guide.md`, `docs/loading-transitions.md`
- 1.242 Per-tab loading bar → top-right spinner: each dashboard tab's `loading`
  state now shows a small traditional amber `Loader` in the tab's top-right corner
  (absolutely positioned, `aria-hidden`) instead of the sweeping bottom-edge bar;
  `fresh`/`not-loaded` states and the `tabStatus` / flicker-control model are
  unchanged. `.c2-tab-load-bar` + its sweep keyframes are replaced by
  `.c2-tab-spinner` in `globals.css`. `docs/loading-transitions.md` §1.13.2,
  `AGENTS.md`
- 1.243 Event-search modal launch + layout: the chunk now preloads at idle with a
  2s deadline (plus hover/focus/pointer-down/touch-start and a desktop ⌘/Ctrl-K)
  and the modal **mounts closed** the moment the preload resolves, so the first
  open is an instant `opened` flip (a dependency-free `EventSearchModalSkeleton`
  covers the racing-click case); recent searches are prefetched on mount instead
  of on open. The form collapses to a single toolbar row (input + Search + a date
  filter popover with From/To and a non-default badge), recent-search badges are
  a one-line chip row hidden once results exist, results get a count + active-range
  caption with Clear, and the column is capped at `min(72dvh, 680px)` with the
  list as the only scroll region (skeleton while searching, `EmptyState` for no
  matches, amber/purple mine/external row highlight via the action's new
  `myEventIds`, no autofocus). `docs/event-search.md` §1.5/§1.9/§1.12
- 1.244 Pinned-events ticker pills: the header pill drops its pin icon, the amber
  `1/N` count chip moves into the leading (icon) slot, and a new subdued
  days-remaining countdown chip (`5d` lower-d, `0d` for a same-day or
  already-started event, never months) takes the count chip's old slot between
  it and the rotating title; the countdown re-reads the clock every 60s so a
  single non-rotating event still rolls over at midnight (new pure
  `daysUntilDate` in `datetime.ts`, unit-tested). `docs/pinned-events.md` §1.4
- 1.245 Grid-nav controls no longer displaced by the grid-slide transform: the
  fixed pan/zoom cluster measured its anchor with `getBoundingClientRect`, which
  includes ancestor transforms — so for Week (D) and Month & Agenda (whose
  anchors sit inside the transiently transformed slide wrapper) a measurement
  taken mid-slide left the cluster displaced left/right until a resize. It now
  measures with the new transform-free `layoutRect` (`src/lib/ui/layoutRect.ts`),
  reads the anchor ref fresh, re-measures on a `layoutKey` flip (breakpoint +
  measured chrome height, passed by DashboardView / DualPaneView /
  WeekMatrixView), and measures in `useLayoutEffect`. `docs/grid-pan.md` §1.2
- 1.246 Week (Grid) all-day overflow trigger moved inline: the `+N more`
  `MoreEvents` no longer sits in the date-nav row — it overlays the strip's
  sticky-left "All day" cell (hidden via `fontSize: 0` while the trigger shows),
  anchored to the now-`position: relative` `gridSlideRef` with geometry mirroring
  Mantine's WeekView defaults; the button fills the cell (full-cell tap target)
  and opens `bottom-start`. Pure binning / chip suppression unchanged.
  `docs/dashboard-views.md` §1.7.1
- 1.247 Double Booking & wizard clash timelines go per-day: a multi-day episode was
  drawn on a single (first-day) axis, so events on later days clamped to a ~15-min
  sliver at the right edge and the axis stretched across the empty span — the timed
  bars became unlabeled squares. New pure `clashDayBuckets` (`clashDisplay.ts`,
  unit-tested) buckets entries by the civil days they cover and drops days carrying
  fewer than two entries; the new shared `ClashTimelineDays` (`clashTimeline.tsx`)
  renders one `ClashTimeline` per clash day behind a `clashDayLabel` subheading
  (capped at five, then `+N more days`), so each day gets a tight axis and full-width
  labels and a multi-day event's all-day band repeats per clash day. Both the Double
  Booking page and the wizard's review-step advisory now render through it
  (`minEntriesPerDay={2}`), and the wizard no longer shows conflict-free covered
  days. `docs/user-clashes.md` §1.8, `docs/event-clashes.md` §1.6

- 1.248 Event-type folders collapse in the wizard type picker: with more than one
  section the type step renders a Mantine `Accordion` (folder name + count badge in the
  control, type badges in the panel) instead of an always-expanded wall of badges; open
  state comes from the new pure `initialExpandedSectionIds` (single section stays open,
  a pre-selected type opens its folder, otherwise all collapsed), a lone section skips
  the accordion and renders inline, and each picker section now carries a stable `id`
  (group id or `UNGROUPED_ID`). No schema change; search intentionally omitted.
  `docs/event-lifecycle.md` §1.10
- 1.249 Deploy updates surface a "New version available — Reload" pill instead of
  silently stale builds: the SW now runs `skipWaiting: false`, so a deploy installs a
  **waiting** worker that leaves the running old build intact; the new
  `SWUpdateNotice` (`AppProviders`, inside `ActionPillProvider`) polls
  `registration.update()` while visible (15 min + `visibilitychange`/`focus`/`online`)
  and shows the shared action pill, posting `SKIP_WAITING` on tap (or after a 30 s
  grace, so an ignored pill still updates), then clearing caches + reloading on
  `controllerchange`. Registration uses `updateViaCache: "none"` and `next.config.ts`
  serves `/serwist/*` `no-cache` so a cached `sw.js` can never hide a deploy. Pure
  `shouldPromptForUpdate` / `SW_UPDATE_CHECK_INTERVAL_MS` / `SW_UPDATE_PROMPT_GRACE_MS`
  (`swRules.ts`, unit-tested). `docs/pwa-offline.md` §1.8/§1.12/§1.13/§1.15/§1.16/§1.17
- 1.250 Event-type groups choose folder vs. inline: `event_type_groups` gains
  `collapsible` (boolean, default `true`, migration `0047`), so an admin can keep a
  group as the collapsed tap-to-expand folder or flip it off to restore the previous
  always-expanded labeled section; the "Ungrouped" catch-all has no group row and is
  always inline. The wizard renders sections in `sort_order`, each as a single-item
  `Accordion` (folder) or a plain labeled `Box` (inline), and the pure
  `initialExpandedSectionIds` now opens only the collapsible folder holding a
  pre-selected type (a lone collapsible folder still starts collapsed). Manage groups
  gains a per-row **Folder** switch (new `setEventTypeGroupCollapsible` action, audited
  as `eventTypeGroup.update`), and the type table marks folder groups with a folder
  icon. `docs/event-lifecycle.md` §1.10, `docs/admin-guide.md` §1.4
- 1.251 Wizard picker puts folders last + roomier group rows: `buildEventTypePickerSections`
  now partitions into non-folder content first (non-collapsible groups in `sort_order`,
  then the "Ungrouped" catch-all) and collapsible folders last, so the collapsed
  sections sit at the bottom; the Manage-groups dialog stays flat by `sort_order` (the
  partition is display-only). Each Manage-groups row is now two lines — group name +
  type count on top, reorder / **Folder** switch / rename / delete below — so the
  controls no longer squeeze the label, and the rename input spans the label line.
  `docs/event-lifecycle.md` §1.10
- 1.252 iOS update-pill loop fix: the deploy pill now detects staleness from a live
  **server version check** (`GET /api/version`, `no-store`, returns `APP_VERSION`) compared
  with the `APP_VERSION` baked into the running page, instead of the service worker's
  `registration.waiting` — iOS Safari left a waiting worker lingering (and still reported)
  after the new build was already running, so the pill reappeared after every tap. On
  apply the client clears the page caches, **unregisters** the worker (so the stuck
  waiting worker is discarded and `SerwistProvider` installs the current build's worker
  cleanly), and reloads. Pure `shouldPromptForUpdate` re-scoped to
  `{ clientVersion, serverVersion, alreadyPrompted }` (`swRules.ts`, unit-tested).
  `docs/pwa-offline.md` §1.8/§1.12/§1.13/§1.15/§1.17
- 1.253 Update-pill loop-proofing + mobile online-reload fix: `shouldPromptForUpdate`
  gains an `appliedVersion` guard persisted in `sessionStorage`
  (`cloudy2.swUpdateApplied`), so a deploy the user already applied is never prompted
  for again — an update loop cannot be visible on any platform (Android was never
  affected: Chrome clears `registration.waiting` correctly; the loop was iOS-only).
  `SerwistProvider` now gets `reloadOnOnline={false}`, removing Serwist's default
  hard-reload on every `online` event (a surprise on flaky mobile connections, and
  redundant with the app's own refresh paths). New `docs/pwa-offline.md` §1.8.1
  documents the iOS-vs-Android behavior and the multi-tab unregister caveat.
- 1.254 iOS standalone bottom-nav detach fix: on iOS 18 installed PWAs the fixed bottom
  nav could sit above the visible bottom on short-content pages (empty space below it),
  because the standalone shell was sized/positioned from the _layout_ viewport while the
  visible area is the _visual_ viewport. The `AppShellShell` sync now measures
  `window.visualViewport`, exposes `--app-shell-visual-bottom-gap`, listens to
  `visualViewport` `scroll`, and gates its CSS through a JS-added `app-shell-standalone`
  class (so iOS launch paths that miss the `display-mode` query still sync). The footer's
  Chrome edge-to-edge fast path is overridden on iOS/WebKit
  (`@supports (-webkit-touch-callout: none)`) to the plain live-inset box + `bottom: 0`,
  with an explicit `var(…, env(safe-area-inset-bottom))` fallback so an unresolved custom
  property can't collapse `bottom` to `auto`; in standalone the footer re-pins to the
  visual bottom via the measured gap. `docs/pwa-offline.md` §1.19,
  `docs/desktop-responsive.md` §1.2/§1.3
- 1.255 Immediate propagation for admin settings + per-user View edits: admin writes now
  clear the affected `getCachedValue` config keys via the new
  `invalidateConfigCache([...])` (`src/lib/configCache.ts`), so a settings / event-type /
  department / user / template / quick-link edit is visible on the next dashboard read
  instead of after the 60s TTL (per-instance, like the cache itself — other instances
  converge on TTL expiry). Renaming a dashboard View or changing its type is now
  optimistic: `renameDashboardView` / `changeDashboardViewKind` return the updated tab,
  the pure `patchSnapshotTab` patches the held snapshot via the new
  `applyViewTab` context method, so the strip and Manage-views list repaint in the same
  frame before the usual re-read reconciles. `docs/pwa-offline.md` §1.19,
  `docs/events-cache.md` §1.12, `docs/dashboard-views.md` §1.1

- 1.256 Month & Agenda desktop fill: the bounded panes no longer leave a blank
  strip at the bottom. The Agenda card now stretches to the pane (`flex: 1` +
  `agendaViewBody` scroll), so a short day scrolls inside the card instead of
  leaving space below it; the Month grid's six rows grow to fill the pane by
  measuring the pane's scroll box and overriding Mantine's
  `--month-view-max-events` with a fractional value (4-event floor keeps the
  natural height + pane scroll on shorter viewports, chips scale with the row).
  `DualPaneSkeleton` mirrors both fills. `docs/dashboard-views.md` §1.9

- 1.257 Feature Flags + pinned-events indicator variants: a new admin **Settings → Feature
  Flags** tab (last strip slot) built on a small **flag registry**
  (`src/lib/settings/featureFlags.ts`, pure + unit-tested) — each `FeatureFlagDef` maps to
  a typed `settings` column, `getFeatureFlags` resolves every registered flag from the 60s-
  cached singleton row, and a single `updateFeatureFlags` server action validates against
  the closed option set, audits via `diffFields`, invalidates the config cache and
  revalidates; the page renders controls generically from the registry (SegmentedControl +
  Save in the standard form pattern, plus a live mock-pill preview for the ticker flag),
  so a future flag is just a column + an entry. The first flag, `pinnedTickerIndicator`
  (default `classic`), swaps the header pill's `1/N` chip for four org-wide variants that
  free title space (~33–37px): `classic` (inline `1/N` chip), `segmented` (3px bottom
  rotation bar, active segment lit amber, zero in-flow width), `badge` (amber count badge
  on the pill's corner, absolutely positioned), `stacked` (`1/N` over `5d` two-line leading
  block). The `(protected)` layout resolves the flag through the registry and passes it to
  the shell like `bannerConfig`, so a save applies after the next `router.refresh()`; count
  stays in the pill's `aria-label` and all new chrome is `aria-hidden`. New
  `docs/feature-flags.md`; `docs/pinned-events.md` §1.4/§1.6, `docs/user-guide.md` §1.5,
  `AGENTS.md` updated (migration: `settings.pinned_ticker_indicator` text NOT NULL default
  `'classic'`, `pnpm db:migrate`)
- 1.258 Zoomed-in grids reclaim the shell's side gutters: the dashboard content
  sat inside the shell's `md` 16px gutters, so once any zoom level pushed a grid
  past the viewport (overflowing into the horizontal pan) those sides became dead
  space. `DashboardView` now derives `reclaimGutter` from the shown view's
  horizontal zoom (> its fit/base level: Month/Dual `monthZoom`, Day/Week (H)
  shared `zoom`, Week (D) `weekMatrixZoom`, Week (Grid) columns
  `gridWeekColZoom`) and flushes the whole content stack flush to the shell edges
  using exactly the same `calc(-1 * var(--app-shell-padding))` the top already used,
  winning back ~16px of visible content per side while zoomed; the chrome, pinned
  strips and grid widen together so alignment holds, and returning to fit restores
  the gutter. Week (Grid)'s default 2× column zoom reclaims immediately; Agenda
  never zoom → never reclaims. `docs/dashboard-views.md` §1.7/§1.8 updated.
- 1.259 Canvas-only gutter bleed + fixed chrome/controls + animated zoom: 1.258
  bled the whole dashboard stack, which moved the tabs/date-nav and jumped the
  canvas at the zoom-1 boundary. The bleed moved to an inner canvas wrapper
  inside the padded `weekBoxRef`, so only the grid (and its pinned strips) goes
  corner-to-corner; the tabs, date-nav, floating zoom/pan controls and fullscreen
  toggle stay put (Week (D)'s controls now anchor to `weekBoxRef` via a new
  `controlsAnchorRef`). The zoom is now eased: the schedule hour-slot width rides
  a registered `--c2-slot` (transitioned via `.c2-zoom-anim`; grid consumes
  `--resources-*-view-slot-width`, rulers `--ruler-slot`), Month/Week (Grid)
  transition `width` (`.c2-zoom-width`), the Week (D) matrix transitions
  `grid-template-columns`/`min-width` (`.c2-zoom-cols`), and the gutter
  `margin-inline` morphs — all under `prefers-reduced-motion: no-preference`. The
  scroll re-anchor is tweened by the new `src/lib/ui/scrollTween.ts`
  (`MOTION.zoom`, house easing) instead of snapping, and `useGridPan` sets
  `overflow-anchor: none` so browser scroll anchoring can't fight it — fixing the
  "flashes the previous zoom" resize artifact. Week (Grid) row zoom stays instant.
  Docs: `dashboard-views.md` §1.7, `grid-pan.md` §1.1.
- 1.260 Zoom recoil fix: 1.259's scroll re-anchor tween used an ease-out cubic while
  the grid's width/slot CSS transitions use `cubic-bezier(0.22, 1, 0.36, 1)`, which
  is much faster early — so on a button zoom the width outran the scroll, drifting
  the anchored column and snapping it back (a recoil right on zoom-in, left on
  zoom-out). `scrollTween.ts` now evaluates the literal house cubic-bezier (new
  `cubicBezier` solver + `zoomEase`), so the tween and the CSS transition share the
  exact same progress curve and the anchor stays put; unit-tested in
  `scrollTween.test.ts`.
- 1.261 Post-save event confirmation variants behind a feature flag: the bespoke
  post-save action pill ("View event") read as a progress/cancel bar next to the
  app's standard toasts, so `savedEventToastVariant` (Settings → Feature Flags,
  default `pill`) now picks one of four presentations: the **classic** two-tone
  pill, a **restyled pill** (new `ActionPill` `variant: "toast"` — light surface,
  green success rail, no sweep fill, single-line copy, nested into the
  notification corners top-center/bottom-right via `.c2-action-pill-host--toast`),
  a **standard toast + "View event"** action (`notifications.show` with an
  embedded compact button, `notifications.hide` on click, stale-closure-safe via
  the captured group id), or a **plain toast**. The SW-update pill stays classic,
  where the sweep is a meaningful auto-apply countdown. The flag rides
  `settings.featureFlags` → `DashboardSharedConfig` → `EventForm`
  (`resolveFlagValue`), so it works from cached offline snapshots; migration
  `settings.saved_event_toast_variant` text NOT NULL default `'pill'`. Docs:
  `action-pill.md` §1.1/§1.3/§1.5, `feature-flags.md`, AGENTS.md.
  (contents in `progress-archive.md` §1.261)
- 1.262 JS-driven zoom animation (fixes the zoom recoil/jumpiness): 1.259–1.260
  animated the grid width via CSS transitions and the scroll re-anchor via a
  separate JS tween — two clocks that drifted (content slid/recoiled), and the
  registered `--c2-slot` custom-property transition didn't run at all in Chrome
  (the schedule columns snapped). Replaced with **one** rAF loop
  (`src/lib/ui/zoomAnim.ts`, new; `scrollTween.ts` removed) that writes both the
  zoom-derived width/slot and the scroll from the same interpolated value. React
  publishes the active view's multiplier as `--c2-zoom` (+ `--c2-slot-base`) on
  the canvas wrapper; every zoomed width/slot derives from
  `var(--c2-zoom-anim, var(--c2-zoom))` — Month inner + weekday strip, Week (Grid)
  rows, the schedule slot + ruler, and the Week (D) matrix template/min-width.
  `animateZoom` writes `--c2-zoom-anim` and the anchored scroll each frame, then
  clears the override; motion collapses under `prefers-reduced-motion`/`c2-low-end`.
  Removed the `.c2-zoom-*` transitions and `@property --c2-slot`; the gutter
  `margin-inline` still animates via `.c2-gutter-anim`. Docs: `dashboard-views.md`
  §1.7, `grid-pan.md` §1.1.
- 1.263 Zoom-out-to-fit jump fix: 1.262's re-anchor used the zoom ratio and
  `reanchorScrollLeft`, which assumes a **constant viewport width**. On the last
  step (back to 100%) the canvas un-bleeds, so the inner wrapper's `margin-inline`
  morphs `-16px → 0` and the ScrollArea viewport narrows ~32px mid-animation;
  for the percentage-width views the content shrinks with the wrapper too. On
  zoom-out the ratio-based target exceeded the shrunken `maxScroll`, so the
  browser clamped `scrollLeft` → a jump (zoom-in was conservative, hence the
  asymmetry). New `scrollAnchorTracker` (`zoomAnim.ts`) captures the
  time-content point under the anchor at the start zoom and re-centres it each
  frame from the **measured** `viewport.scrollWidth` and the **current** viewport
  width, clamped to the real max — correct for percentage and rem widths and
  across the viewport resize. `animateZoom` now calls `apply(from)` + `onStart()`
  before snapping/animating so the capture sees the old geometry. Wired the five
  re-anchor sites (schedule, Month, Week (Grid) col, dual-pane month, matrix).
  Docs: `dashboard-views.md` §1.7.
- 1.264 Animate the vertical (Week (Grid) row) zoom: it previously snapped while
  every horizontal zoom eased. The row height is Mantine's
  `--week-view-slot-height`, set from the `slotHeight` prop; event positions are
  percentage-based and the library never reads `slotHeight` numerically, so the
  prop now carries `calc(3.5rem * var(--mantine-scale) * ROW_ZOOM_VAR)` and the
  multiplier rides `--c2-row-zoom` / `--c2-row-zoom-anim` on the canvas wrapper —
  `animateZoom` drives it per frame with **no re-render**. Generalized
  `scrollAnchorTracker` to either axis (`axis`/`label`/`focal`); the vertical
  re-anchor measures the content and current viewport (the `maxHeight`-bounded
  ScrollArea shrinks at low row zoom) and subtracts the sticky day-header +
  all-day offset (which doesn't scale). `animateZoom` gained `overrideVar` and a
  per-`(element,var)` in-flight registry so the column and row axes can animate
  the same wrapper concurrently. Removed the now-dead `reanchorScrollLeft` /
  `reanchorScrollTop` helpers (+ tests). Docs: `dashboard-views.md` §1.7,
  `grid-pan.md` §1.1.
- 1.265 Month & Agenda agenda swipe fix (touch): the pane's day swipe stopped
  working on touch once the card began scrolling internally — `agendaViewBody`
  is a scroll container nested inside the swipe container, and the browser
  intersects `touch-action` only up to the **first containing scrolling
  element**, so the outer container's `pan-y` was never consulted; the browser
  claimed the horizontal pan, fired `pointercancel` and `useDrag` dropped the
  gesture. Both the AgendaView root (`overflow: hidden`) and `agendaViewBody`
  now set `touch-action: pan-y`, keeping the vertical scroll native while the
  app owns horizontal. The Agenda tab and day modal have no nested scroller, so
  they were unaffected. Docs: `dashboard-views.md` §1.9.
- 1.266 Pinned-events indicator `split` variant: the `1/N` position counter and
  the `5d` countdown now merge into one **two-tone leading pill** — amber left
  half (counter, `accent-6` on `brand-9`) + blue right half (`brand-6` on
  white) countdown, content-sized and joined with `overflow: hidden` (each half
  keeps a 7px outer cap but only a 4px inner seam, so the two read as one tight
  token; the variant also halves the pill's token→title gap, 8px → 4px) — as a
  fifth `pinnedTickerIndicator` option ("Split pill", Settings →
  Feature Flags; default stays `classic`; no schema change — the option set is
  code-side). Renders in the ticker and the Feature Flags live preview; the
  standalone countdown chip is omitted for it (like `stacked`). Docs:
  `pinned-events.md` §1.4, `feature-flags.md` §1.5, `user-guide.md` §1.5.
- 1.267 Mobile view menu + natural month grid. Below `lg` the dashboard's
  view-tab strip row (tabs, `+` Add-view, All-views chevron, Manage-views gear)
  is dropped to save a full row of sticky chrome; the date-nav row gains one
  compact 36px four-squares (`IconLayoutGrid`) view-menu button at its right
  edge, beside the date selector, whose
  dropdown lists every tab plus **Add view** / **Manage views** (icon-only
  trigger; active name in `aria-label`/tooltip). The Month grid also stops
  Mantine's `consistentWeeks` padding (`consistentWeeks={false}` on both the
  Month and Month & Agenda `MonthView`s): it renders the month's natural 4–6
  rows, never a full trailing week pulled from the next month, and
  `monthGridRows`/`monthGridMonths` (skeleton rows + range read) plus the
  Dual-Pane fill math now follow that count. Docs: `dashboard-views.md` §1.1,
  `desktop-responsive.md`, `events-cache.md` §1.4.1, `immersive-mode.md` §1.4,
  `loading-transitions.md` §1.13.2, `user-guide.md` §1.3.1.
- 1.268 Month weekday strip whitespace fix. The pinned weekday strip was a fixed
  36px box (`2.25rem`) while its height-less inner zoom track only occupied the
  ~22px text line, wasting ~14px before the grid; and the page `Stack`'s
  `gap="sm"` left another 12px above it at rest (which the sticky strip
  swallowed on scroll, so the gap appeared only at the top of the page). The
  strip now hugs its labels (`height: auto` + 2px `paddingBlock`) and the
  month view's grid wrapper cancels the page gap
  (`marginTop: calc(-1 * var(--mantine-spacing-sm))` when `shownView ===
"month"`), so it docks flush under the chrome at rest and on scroll with no
  jump. Docs: `desktop-responsive.md`.
- 1.269 KAH fixes: the KAH Status nav entry now carries the shared amber
  active-breach count badge (groups breaching today — all groups for admins,
  the viewer's own for members) fed by a new read-only `checkKahBreaches`
  server action (`src/lib/kah/statusActions.ts`), fetched on mount/refocus and
  after event changes like Double Booking; and the KAH day scan no longer
  spills a one-day all-day event into the next UTC+8 day —
  `overseasEventsInRange` now reads each overseas event's effective occupancy
  via the clash engine's `effectiveEventWindow` (all-day UTC-midnight bounds
  realigned to the SGT civil day, half-day AM/PM honored) and
  `busyDaysInRange` uses half-open boundaries, with the breach email/audit
  `{window}` showing the inclusive all-day end. Docs: `kah.md`
  §1.1/§1.5.1/§1.7/§1.8.
- 1.270 KAH nav badge looks forward 30 days: `checkKahBreaches`
  (`src/lib/kah/statusActions.ts`) no longer counts only groups breaching
  _today_ (which left the badge empty whenever breaches were only upcoming,
  unlike Double Booking's 30-day scan) — it now runs the `/kah-status` page's
  own per-day math over `[today, today + KAH_BADGE_LOOKAHEAD_DAYS)` via
  `overseasEventsInRange` → `busyDaysInRange` → `kahStatusForWindow` and counts
  distinct groups with any breached day (new pure, unit-tested
  `breachedGroupCount` in `src/lib/kah/status.ts`). Docs: `kah.md` §1.7/§1.8,
  `loading-transitions.md` §1.13.1.
- 1.271 KAH breach cards: each `/kah-status` breach period now renders as a
  collapsible clash-style `ClashCard` (reusing the Double Booking card/row
  components) — the always-visible summary lists the group's **full active
  roster** (away in red, in-country muted, "You" emphasised) with an
  away/in-country count and the Active/Upcoming/Resolved status, and the
  expanded body lists the **overseas events that took those members away**
  (cross-calendar copies collapsed by the new pure
  `dedupeOverseasEventsByGroupId`), each opening the shared read-only
  `EventDetail` in place via the new read-only `getKahBreachEventDetail`
  action (admin, or a member of an affected group; the copy is re-verified
  against the enriched read). The KAH read gained
  `overseasEventEntriesInRange` (`KahBreachEvent` with type/title/color/
  calendar/windows) while `overseasEventsInRange` stays lean for notify; new
  pure `eventsForGroupEpisode` + `memberIdsAwayOnEvent` are unit-tested.
  `conflictWindowNaive` (clashDisplay) and `shapeClashDetail` (new
  `events/clashDetail.ts`) are now shared with the clash reports. Docs:
  `kah.md` §1.7/§1.8, `user-clashes.md` §1.8, guides.
- 1.272 KAH look-ahead & badge fix: the nav badge now counts breach **periods**
  (maximal runs) over the forward window from today through the end of the
  month 3 months ahead (the page's default) — admins combined across all
  groups, members their own — instead of distinct groups over a bare 30-day
  window, so a resolved/past or >30-day breach no longer leaves it hidden. The
  `/kah-status` page is now **forward-only** (no past half) with a **Look
  ahead** dropdown (3 months default / 6 months / 1 year) that is per-view only
  — never saved, so a refresh resets it. `checkKahBreaches` and the page share
  one builder (`buildKahStatusViewData` in new `src/lib/kah/viewData.ts`, with
  the pure client-safe `src/lib/kah/range.ts` helpers); the new
  `getKahStatusView` action serves range changes, and `Resolved` can no longer
  occur. Docs: `kah.md` §1.7/§1.8/§1.9, `loading-transitions.md` §1.13.1.
- 1.273 Parade-state email cron fix + hardening: the Cloud Scheduler job was created with
  gcloud's default HTTP method (POST) while the route exported only GET, so every scheduled
  tick 405'd and Cloud Scheduler recorded `status.code` 2 (UNKNOWN) while a manual GET
  succeeded — the route now exports GET and POST (GET canonical,
  `src/app/api/cron/parade-state-email/route.ts`). `runParadeStateEmail` now audits every
  non-test attempt (`paradeState.emailSend`) with a flat `outcome`
  (`sent`/`failed`/`skipped`) plus a `reason`
  (`disabled`/`no-recipients`/`already-sent`/`no-emails`) or the swallowed `error`, and
  returns that reason/error in its result so a silent no-op is diagnosable;
  `saveParadeEmailSettings` now calls `invalidateConfigCache(["settings"])` like every
  sibling settings action (a just-enabled config no longer serves stale `disabled` for up
  to 60 s). Docs: `parade-state-email.md` §1.1/§1.4/§1.5, `developer-guide.md` §1.9.1,
  `AGENTS.md`.
- 1.274 Mobile period chevrons move to the thumb zone. Below `lg` the dashboard
  nav row's prev/next `<` `>` leave the sticky top row (`visibleFrom="lg"` on
  the desktop row) and join the bottom-right FAB cluster
  (`[<] [>] [LINK] [CREATE]`) beside the Quick-links / New-event FABs as 44px
  circular frosted-glass controls (`.c2-glass-fab` + amber/brand tints); the
  whole mobile cluster is glass, every other page's FABs stay solid. The top
  row keeps the period label, filter, date and view-menu; both sets call one
  shared view-aware `navigatePeriod(±1)` and read their accessible name from
  `periodStepLabel`, so behaviour and the existing live-region announcements
  are unchanged. Also fixes the pre-existing `react-hooks/refs` lint error by
  capturing the modal viewport size on open (`captureModalViewport`) instead
  of reading a ref during render. Docs: `dashboard-views.md` §1.1,
  `desktop-responsive.md`, `immersive-mode.md` §1.4, `accessibility.md` §1.2,
  `AGENTS.md`.
- 1.275 Adjustable glass-FAB opacity: the Calendar mobile bottom button cluster's
  frosted-glass transparency is now a feature flag, `glassFabLevel`
  (subtle / medium / strong; medium = the shipped look) — new
  `settings.glass_fab_level` column (migration 0050) + one registry entry, so
  Settings → Feature Flags auto-renders the control (with a live four-button
  preview over a two-tone checker). The alphas moved into `.c2-glass-fab`
  `--c2g-*` CSS vars consumed by the visual rules (accent/brand hover + active
  derive with `calc()`), and the level applies as a `c2-glass-fab--<level>`
  modifier on the cluster. Resolved into `DashboardSharedConfig` →
  `DashboardView`; `DASHBOARD_SNAPSHOT_VERSION` bumped 1 → 2 so stale device
  snapshots are dropped. Docs: `feature-flags.md`, `dashboard-views.md` §1.1,
  `AGENTS.md`.
- 1.276 Drag-to-reorder on every manageable list: a new `reorderDrag` feature flag
  (Settings → Feature Flags, default `arrows`) adds a dnd-kit drag handle beside the
  existing ↑/↓ chevrons (kept as the a11y fallback) across dashboard views, event-type
  groups, departments, quick links and title-recipe segments. New
  `settings.reorder_drag` column (migration 0051) + one registry entry; shared
  `SortableList`/`SortableRow`/`DragHandle` (`@dnd-kit/react`) and a `moveTo(id, toIndex)`
  path in `useReorderRows`; server-backed drag persists a whole-list
  `reorderX(orderedIds, movedId?)` (transaction renumber) — `reorderQuickLinks`,
  `reorderEventTypeGroups`, `reorderDepartments`; departments drag sibling-only via
  `moveToSiblingIndex`. Resolved into `DashboardSharedConfig.reorderDrag` and the
  settings pages; `DASHBOARD_SNAPSHOT_VERSION` bumped 2 → 3. Docs: new `reorder.md`,
  `feature-flags.md`, `accessibility.md`, `dashboard-views.md`, `quick-links.md`,
  `roster-sharing.md`, `event-lifecycle.md`, `AGENTS.md`.
- 1.277 Drag-only default for reorder: the `reorderDrag` flag gains a third option
  and a new default — `drag` (handle only), `arrowsDrag` (chevrons + handle),
  `arrows` (chevrons only). `settings.reorder_drag` default changed to `'drag'`
  (migration 0051 edited in place, since it was uncommitted); the leaf surfaces
  now take the resolved mode and derive two booleans via `isReorderDragEnabled`
  (handle) / `isReorderArrowsEnabled` (chevrons), rendering the chevrons
  conditionally. `DASHBOARD_SNAPSHOT_VERSION` bumped 3 → 4. In `drag` mode the
  non-mouse path is dnd-kit's KeyboardSensor bound to the grip (Space/Enter +
  arrows); `arrowsDrag` stays available for strict WCAG 2.5.7. Docs:
  `reorder.md`, `feature-flags.md`, `accessibility.md`, `AGENTS.md`.
- 1.278 Fuse.js fuzzy search across the app's client text-search surfaces: new
  `search/fuzzy.ts` (threshold 0.22, `ignoreLocation`, field-norm on, exact
  substring for identifier fields) wired into the user/department pickers
  (`userSelect.ts` — upgrades UserSelectModal, filters, invitees),
  Contacts (`contacts/filter.ts`), and the Users table. Event search is
  reworked to read the month cache (`readCalendarRange` →
  `projectRangeEvents`), trim to the exact window (`eventWithinRange`) and
  fuzzy-rank title/location/type/calendar (`filterRangeForSearch`), replacing
  the per-calendar Google `q` fan-out; its modal now renders a flat
  relevance-ordered list instead of `AgendaView`. Docs: `event-search.md`,
  `user-picker.md`.
- 1.279 App-wide frosted glass: the `glassFabLevel` flag is broadened into one global
  `translucencyLevel` (subtle / medium / strong) governing every surface that overlaps
  content — the navy header, sticky calendar chrome + its inline buttons, the pinned grid
  headers, bottom nav, settings tab strip, desktop sidebar, floating zoom/pan + fullscreen
  controls and every FAB, menus, popovers, modals and tooltips. The column is renamed
  `settings.glass_fab_level` → `settings.translucency_level` (migration 0052) and the shell
  publishes the level on `<html>` as `data-c2-glass`, consumed by the generalized
  `--c2g-*` / `--c2-glass-*` tokens and the `.c2-glass-surface` / `-header` / `-fab` /
  `-btn` classes. Sticky-left label columns stay opaque for legibility, and low-end devices
  (`c2-low-end`) fall back to tint-only. `DASHBOARD_SNAPSHOT_VERSION` bumped 4 → 5 so a
  stale device snapshot (carrying the old field name) is dropped. Docs: `feature-flags.md`,
  `dashboard-views.md` §1.1, `desktop-responsive.md`, `AGENTS.md`.
- 1.280 Translucency theme fix: the composite `--c2-glass-bg` / `--c2-glass-header-bg`
  tokens no longer use `light-dark()` inside a custom property (which resolved to the
  light branch even in dark mode, rendering the sticky chrome / grid headers / bottom nav
  light over a dark body). Scheme-specific values are now scoped with
  `[data-mantine-color-scheme="dark"]`, and the low-end tint-only override matches. Also
  re-applies `c2-glass-fab` to the two mobile period-chevron `ActionIcon`s (dropped during
  the class rename, so they rendered as plain `variant="default"`).
- 1.281 Translucency polish: the dashboard sticky chrome now bleeds its frosted
  background corner-to-corner (negative `margin-inline` + matching `padding-inline` on the
  shell padding var) so grid content scrolling beneath is masked at the sides, with the
  tab/date-nav controls unmoved. `.c2-glass-btn` gets an explicit scheme-aware icon colour
  so the zoom/fullscreen controls (Mantine `variant="filled"`) are visible in light mode.
  Overlays are now opaque: the theme-level glass on Modal/Menu/Popover/Tooltip is removed,
  along with the glass modal scrim, frosted tooltip, Mantine notification card and the
  action-pill toast — glass stays on page-level surfaces only.
- 1.282 Frosted button shadows: `.c2-glass-btn` gains `box-shadow: var(--mantine-shadow-md)`
  (matching the round FABs), so the date-nav / filter / date / view-menu buttons, the
  New-event and Quick-links buttons, and the floating zoom/pan/fullscreen controls lift off
  the frosted chrome instead of blending into it.
- 1.283 Tab-row buttons + colourless header: the desktop tab-strip trailing icons
  (Add / All / Manage views) drop `c2-glass-btn` — fully transparent, no shadow, matching
  the view tabs. The header is now colourless: `--c2-glass-header-bg` is a neutral
  near-black at the same level alphas as every other surface (`--c2g-base-*`), a shade
  darker than the body tint (light `rgba(18,20,24,α)`, dark `rgba(8,9,11,α)`), with the
  opaque fallbacks and `HEADER_STYLE` switched to neutral `dark-8`; white header chrome
  (icons, ticker, profile) is unchanged. Brand navy remains only as the Android/PWA
  status-bar accent. Docs: `dashboard-views.md` §1.1, `announcement-banner.md`.
- 1.284 Colourless status bar + neutral loading/offline chrome: the last brand-navy
  surfaces are gone. `SystemBarSync`'s `theme-color` meta and the manifest `theme_color` are
  neutral (`#111111` splash / scheme-aware `#6C6D70` light · `#151516` dark — the header
  composited over the body); the PWA launch shell (`public/loading.html`) and the offline
  pages (`public/offline.html` + the `sw.ts` inline fallback) drop their navy header/button/
  accent for the neutral header tone (scheme-aware, media + `data-c2-scheme`) and greys.
  Docs: `pwa-offline.md`, `loading-transitions.md`.
- 1.285 Restore brand blue (soft) + drop the header border: the header is brand blue again but
  at the app-wide translucency alpha (`rgba(13,71,161, var(--c2g-base-*))`) — softened, and
  it now tracks the `translucencyLevel` flag like every other surface. The status bar
  (`theme-color` meta, scheme-aware `#698DC5` light / `#173769` dark), manifest `theme_color`
  (`#0D47A1`), the launch shell (`public/loading.html`) and the offline pages
  (`public/offline.html` + the `sw.ts` fallback) all go blue again. `HEADER_STYLE` drops its
  bottom border (`border: "none"`) — the hard dark line under the translucent header is gone.
- 1.286 Opaque header: the header is now a solid brand-navy bar (`HEADER_STYLE` background
  `brand-7`, no `.c2-glass-header`, no `--c2-glass-header-bg` token) — deliberately outside
  the `translucencyLevel` system. Related colours adjusted: the status bar `theme-color` is
  the static brand `#0D47A1`, the pinned ticker reverts to its opaque `brand-8`/`brand-7`/
  `brand-9` pill (no blur), and the launch shell header is opaque `#0d47a1`. Manifest/offline
  pages already brand navy. The `translucencyLevel` flag still governs the remaining page
  surfaces (chrome, bottom nav, sidebar, grid headers, floating controls, FABs). Docs:
  `feature-flags.md`, `AGENTS.md`, `dashboard-views.md` §1.1, `pwa-offline.md`,
  `loading-transitions.md`.
- 1.287 Month & Agenda layout fixes: the weekday strip is pinned non-shrinkable
  (`flex-shrink: 0` in `MonthWeekdayStrip`) so the bounded pane's overflowing
  grid can no longer crush and clip its labels, and the panes now run flush to
  the viewport bottom — the dual's bounded-height recipe drops the shell/page
  padding terms and a new `dual-page-pad` class (0 bottom padding at `lg` + a
  negative bottom margin that reclaims `AppShell.Main`'s padding) keeps the
  container totalling exactly `100dvh` with no document scroll.
  `DualPaneSkeleton` mirrors the flush height. Docs:
  `dashboard-views.md` §1.9, `desktop-responsive.md`.
- 1.288 Week (Grid) under-chrome + flush: at `lg` the grid is lifted behind the
  sticky chrome (a negative top margin on the shared `.c2-gutter-anim`) so its
  hour rows scroll under the frosted chrome like every other week view, with
  the library day header and the app all-day row re-pinned below the chrome
  (`weekViewHeader`/`weekViewAllDaySlots` `top` offsets), the row-zoom
  re-anchor's leading overlay including the chrome, and a one-shot mount nudge
  keeping the opened time unchanged; `--c2-weekgrid-bottom-budget` is now 0 at
  every breakpoint and `.weekgrid-page-pad` drops the page's bottom padding at
  `lg` (with a reclaiming negative margin), so the grid runs flush to the
  viewport bottom. `WeekGridViewSkeleton` mirrors both. Docs:
  `dashboard-views.md` §1.7.
- 1.289 Mobile view indicator: below `lg` the tab strip row is dropped, so the active
  view was announced (the view-menu trigger's accessible name + the live region) but
  never shown. A thin dimmed `text-xs` line naming the active view — the account's
  **own view name**, never the built-in kind label — now sits under the date-nav row
  inside the sticky chrome (`hiddenFrom="lg"`), reading the same optimistic
  `shownTabName` the trigger and the announcement use, so it moves on tap. Passive (no
  focusable element, no new a11y surface). Costs ~20px of mobile sticky chrome, which
  `chromeHeight` propagates to every pinned grid strip's `chromeOffset` and to the
  bounded Week (Grid) container for free. Docs: `dashboard-views.md` §1.1,
  `accessibility.md` §1.2.
- 1.290 Parade-state email lazy trigger: the external Cloud Scheduler job and the
  `CRON_SECRET`-protected route are gone. Admins set a **send time** (`HH:mm`, UTC+8,
  default 08:00) and **send days** (ISO weekdays, default Mon–Fri) on the settings tab;
  a lazy in-app tick (`useParadeEmailTick` → `maybeDispatchParadeEmail`, `after()`)
  fires on the first authenticated activity at/after the cutoff and claims the day via
  the unique `send_date`. The pure window gate runs before any per-tick DB read, and
  benign opportunistic skips are no longer audited. Docs: `parade-state-email.md`
  §1.1/§1.4/§1.5/§1.6, `developer-guide.md` §1.9.1.
- 1.291 Mobile view indicator polish: the below-`lg` view-name line is now
  **centered** (`ta="center"`), has its top margin removed (flush under the
  date-nav row) and the sticky chrome's bottom padding is trimmed on phones
  (`var(--mantine-spacing-xs)` → `calc(0.125rem * var(--mantine-scale))`;
  `lg`+ unchanged) so the line tucks against the grid. Docs:
  `dashboard-views.md` §1.1.

- 1.292 Dashboard navigation deepening (refactor): the URL→displayed
  tab/period, coverage/`isNavigating`, warm-record and fetch-decision rules that
  were spread across `snapshot.ts`, `DashboardScreen`'s effects and
  `DashboardView.switchTab` now live in one pure module
  `src/lib/dashboard/navigation.ts` (`resolveDashboardNavigation`,
  `planDashboardSwitch`, `classifyDashboardFetch`, `candidateKeyForUrl`); the
  five former helpers (`tabSwitchTarget`/`tabSwitchNeedsReload`/
  `dashboardCandidateRequestKey`/`equivalentDashboardTab`/
  `resolveDashboardPresentation`) are now internal seams, with their tests moved
  to `navigation.test.ts` driven through the new interface. Behavior-preserving;
  `GLOSSARY.md` created. Docs: `dashboard-views.md` §1.10,
  `loading-transitions.md` §1.13, `pwa-offline.md`.

- 1.293 Settings-write deepening (refactor): the singleton-settings write ritual
  (auth → read before-row → update → audit diff → invalidate config cache →
  revalidate paths), previously copy-pasted across the eight field actions in
  `src/lib/settings/actions.ts`, now lives once in `editSetting`
  (`src/lib/settings/write.ts`; side effects injectable so the ritual is
  unit-tested without a DB). The pure per-field patch/audit/targets live in
  `src/lib/settings/edits.ts` (keyword, name template, title recipe, assignments,
  retention, banner, feature flags, KAH templates); `updateFeatureFlags` routes
  through `validateFeatureFlags` while keeping its labeled message;
  `prepareTitleRecipe` is shared with the template CRUD. Title-template CRUD and
  `purgeCalendarCache` are unchanged. Behavior-preserving; new `edits.test.ts` /
  `write.test.ts`. GLOSSARY term "settings write". Docs: `feature-flags.md`,
  `event-lifecycle.md`.

- 1.294 Dashboard snapshot ownership (refactor): `DashboardSnapshot` is now
  defined in `src/lib/dashboard/snapshot.ts` as a deliberate typed contract
  instead of `Omit<DashboardViewProps, …>` (which made the client data module
  depend on the 4.9k-line view). `DashboardViewProps` now _extends_
  `DashboardSnapshot` with the view-local fields (URL period, zoom seeds,
  deep-link ids); `EventTypeOption` moved to `src/lib/dashboard/types.ts`
  (deduped from the view + `EventForm`) and `QuickLinkMenuItem` to
  `src/lib/quickLinks/types.ts`, so `lib` owns every snapshot field type.
  `DASHBOARD_SNAPSHOT_VERSION` 5 → 6 drops each device's warm snapshot once
  (first open re-reads). GLOSSARY term "dashboard snapshot". Docs:
  `pwa-offline.md`.
- 1.295 Event history & My Events: two read-only surfaces over the event audit
  rows — a per-event changelog (`/event-history/[eventId]`, opened from a
  standalone History button in the event modal's action row) and **My Events**
  (`/my-events`, a union of a live all-calendar read by organizer plus deleted
  events from audit, over an adjustable ±3/±6/±12-month window; deleted ones
  flagged but still trackable). Both `requireSession()` (reads aren't
  ACL-gated) and always-fresh. New expression index `audit_logs_event_id_idx`
  (migration `0056`) on `details->>'eventId'`; new reads in
  `src/lib/audit/queries.ts`, a union builder in `src/lib/events/myEventsData.ts`,
  pure shaping in `src/lib/events/history.ts`/`myEvents.ts`/`myEventsRange.ts`,
  and a shared `AuditDetails` component with the audit log. History entries are
  collapsible (newest expanded). Bottom nav keeps its four primary tiles and
  moves My Events / KAH Status / Settings into an animated **More** popup
  `Menu`. Docs: `event-history.md`.
- 1.296 Micro-motion pass (seven presentational animations, all `--c2-dur-*`-tokened,
  reduced-motion guarded, low-end-tier neutered): optimistic **hand-off pop** —
  the guarded reconcile parks just-settled group ids in state and the `renderEvent`
  hooks + a new `settledIds` prop on `WeekMatrixView` add `c2-chip-settle`
  (fade+scale; agenda rows fade-only) to the incoming authoritative chip, so the
  stand-in→server swap reads as motion; **count-badge tick** — nav count pills,
  the filter-button badge and the pinned ticker count chips are keyed by their
  count so a changed value remounts and replays `c2-badge-tick` (0.72→1.06→1 pop;
  rotation keeps the key, no pop); **settings-tab amber pill** — the active
  settings tab carries an amber-tinted pill (`c2-settings-tabs [data-active]`)
  that pops in while the outgoing tab's fades out; **banner height reflow** —
  the AppShell header element carries a `height` transition so a re-wrapped
  banner grows smoothly (`@property` custom-property registration deliberately
  avoided: Next 16's CSS pipeline can't parse the at-rule and the build fails);
  **login→dashboard crossfade** — the `/login` form branch wraps in `PageTransition`
  so `completeLogin()`'s router-push gets its missing `c2-page-out` exit half;
  **empty-state reveal** — shared `EmptyState` fades/rises in with the icon a
  beat behind; **FAB cluster entrance** — `FloatingToolbar`'s Affix root carries
  `c2-fab-cluster` and the FABs pop in per-child staggered on first paint. Docs:
  `loading-transitions.md` §1.17, `optimistic-mutations.md` §1.3.1,
  `pinned-events.md` §1.4, `announcement-banner.md` §1.3.2,
  `desktop-responsive.md` §1.3.
- 1.297 Mobile tab-switch entrance: the grid swipe's strip-order `translateX(±10%)`
  direction only exists where the tab strip is on screen, so below `lg` a **tab
  switch** now plays a fade + 8px rise entrance instead (same WAAPI `el.animate`
  on `gridSlideRef`, same cancel/reduced-motion guards — `DashboardView.tsx`
  slide effect); date moves keep the horizontal swipe at every width (chevrons
  carry the direction), desktop switch keeps the strip swipe. Docs:
  `dashboard-views.md` §1.1, `globals.css` swipe comment.
- 1.298 More-popup pop direction: the footer's **More** `Menu` (and the
  `FloatingBottomNav` twin) sits `position="top"` above its tile but used
  `pop-top-right`, so it grew away from the button; switched to
  `pop-bottom-right` (unfurls upward from the More tile, matching
  `QuickLinksMenu`'s top-positioned pattern).
- 1.299 Bottom-nav variants (`bottomNavVariant` flag, Settings → Feature Flags):
  mobile footer overflow was always crammed behind one More popup — research
  says bottom bars want 3–5 destinations (Material) and hidden menus
  discount feature use (NN/g). Three variants: `classic` (today), `roleAware`
  (admins surface Double Booking/KAH Status/Settings as tiles), `sheetExpand`
  (Google Maps expanding rail — hamburger toggle slides the overflow tiles
  out of zero-width flex slots via an animated `max-width` with the delayed-
  `visibility` focusability trick; height fixed so footer offsets untouched;
  tapping the active tile collapses). Primary-tile rule is pure
  `footerPrimaryFor` (`src/lib/bottomNav.ts`, unit-tested); flag resolved in
  the (protected) layout into the shell. Docs: `feature-flags.md`,
  `desktop-responsive.md` §1.2.
- 1.300 Bottom-nav variant round 2: users rejected the expanded/More-menu UX
  (two taps to reach hidden pages + small popup tap targets). Flag options
  cut to `roleAware` (new default) + `scrollRail`; legacy `classic`/
  `sheetExpand` fall back via `resolveFlagValue`. `scrollRail` puts every
  destination in the bar at full tap-target size (72px floor tiles, labels
  kept, `railOrderFor` role ordering leads with the role's own
  destinations), overflow behind a right-edge gradient fade panned by touch
  swipe or snapped by `RailEdgeControl` chevrons (`c2-scroll-rail` +
  `c2-rail-nudge` hint in globals.css); height fixed → offsets intact.
  Schema column default flipped to `roleAware` (new migration).
- 1.301 Rail tile-width round: users found the 72px rail tiles compressed and
  wanted fixed widths so wide screens reveal more buttons. Footer is now
  ALWAYS the scrolling rail — `roleAware`/More-popup footer removed entirely
  (popup machinery deleted from the shell); the `bottomNavVariant` flag
  repurposed to the fixed tile width: `wide` 96 / `medium` 84 (new default)
  / `tight` 72 via `RAIL_TILE_WIDTHS`, tiles `flex: 0 0 Wpx` (no grow —
  wider viewports simply show more tiles, remainder clips under the fade).
  Schema default → `medium` (new migration).
- 1.302 Fixed rail order: the role-aware ordering is dropped — the rail uses
  the original nav order for every role (Calendar, Parade State, Contacts,
  Double Booking, My Events, KAH Status, Settings) via the constant
  `RAIL_ORDER` (`src/lib/bottomNav.ts`, unit-tested; invisible entries
  simply aren't in the item list). Cost: admins' Settings/KAH Status now
  trail the rail (clipped behind the fade on small phones, reachable by
  swipe/chevron).
- 1.303 My Events one-line rows: the card list is replaced by the EventSearchModal
  row recipe — bordered container, 1px-separated rows, 4px event-color bar +
  truncated title + one dim `time · departments` meta line; `MyEventRow` gains
  `color` (live = read-time `CalendarEvent.color`, deleted = `colorForId(type)`
  else gray), deleted rows ride a red bar + small inline `Deleted` badge,
  display times humanize via pure `humanizeMyEventTime` (year only off the
  current year, same-month all-day spans collapse) while `sortKey` stays naive
  and live all-day rows normalize to `00:00` so live/deleted all-day events
  interleave consistently (`docs/event-history.md` §1.4).
- 1.304 Event history: all entries collapsed by default (the newest no longer
  opens expanded) — `HistoryEntry` starts closed; headers still carry the
  one-line change summary (`docs/event-history.md` §1.3).
- 1.305 Sticky-chrome `marginTop` pull: the Contacts / Double Booking / Parade
  State / My Events sticky header boxes now reclaim the shell's top padding
  (`marginTop: calc(-1 * var(--app-shell-padding))` alongside the existing
  gutter bleed) so the frosted chrome sits flush under the app header;
  token unified on `--app-shell-padding` across all four pages.
- 1.306 Mobile period-step pill: the bottom-right cluster's two 44px circular
  chevron FABs merge into one segmented frosted-glass capsule
  (`[<|>][LINK][CREATE]`) — `.c2-period-pill` with two transparent 44px
  segments + hairline divider, so period nav reads as one control instead of
  two more FABs; only the tapped segment tints (`docs/dashboard-views.md`
  §1.1).
- 1.307 Mobile chrome split (below `lg`): the date-nav row leaves the top
  chrome (which shrinks to a thin pinned view-name strip); its controls move
  to **floating bottom rows** — a frosted control pill (`.c2-control-pill`:
  period label left + circular filter/date/view/quick-links buttons right,
  inset 16px from the viewport edges) bottom-most, with the right-anchored
  FAB row (New-event **pill button** — `c2-glass-btn` + `c2-glass-fab--brand`
  brand-blue tint + `c2-glass-btn--bordered` grey ring — parked right of the
  `[<|>]` step pill, `.c2-period-pill`, both matched to the pill's height)
  floating above it. Bounded grids run flush to the bottom
  nav again; page pads (`--c2-bottom-chrome-height`) clear the pill/FAB
  row; the zoom/pan clusters clamp to it (`bottomBarrierRef`)
  (`docs/dashboard-views.md` §1.1).
- 1.308 Mobile bottom-controls reshuffle + zoom-cluster centering: the
  single-axis `GridNavControls` cluster now centers the WHOLE cluster (zoom
  pair above, right pan arrow below) on the grid's visible-slice center
  instead of hanging from its bottom edge; below `lg` the control pill's
  quick-links slot becomes the inline `FullscreenButton` (extracted from
  `FullscreenToggle`, which is now `visibleFrom="lg"`) and Quick links moves
  to the FAB row as an amber `c2-glass-fab--accent` pill beside the New-event
  pill (`docs/dashboard-views.md` §1.1, `docs/grid-pan.md` §1.2,
  `docs/immersive-mode.md` §1.1).
- 1.309 Bottom-nav rail edge chevrons now decorative: `RailEdgeControl` drops
  the snap button (`pointer-events: none`, taps pass through to the clipped
  tile) and each side hides when the rail reaches that extreme, measured
  from `scrollLeft` re-checked on `scrollend`/`pointerup` (`docs/desktop-responsive.md`
  §1.2).
- 1.310 Solid standalone FABs: the `c2-glass-fab--accent` / `--brand` / `--teal`
  modifiers now paint fully opaque (amber `accent-6`, brand `brand-7`, teal
  `#0ca678`) with lighter/darker shade shifts for hover/active instead of alpha
  bumps, scoped with `:not(.c2-glass-btn)` so only the standalone round FABs
  (the Parade attendance toggle, the Contacts download, the settings-table FABs)
  are affected — the dashboard's tinted glass buttons (the `lg` nav-row New
  event / Quick links and the mobile pill row) keep their frosted tint and the
  `--c2g-accent-*` / `--c2g-brand-*` alphas. Docs: `dashboard-views.md` §1.1,
  `feature-flags.md`, `desktop-responsive.md`, `AGENTS.md`.
- 1.311 Parade State attendance UI to the bottom (mobile): the attendance-toggle
  FAB is gone — below `lg` the toggle is now a `c2-glass-btn` circle inside the
  bottom control pill (teal/check while active, `c2-glass-btn` frosted instead
  of the old solid standalone FAB), and the attendance **mode bar** (present
  count + Copy + Reset overflow) now floats full-width above the pill in the
  same frosted-pill language, rendered only in attendance mode. The mode bar
  left the top sticky chrome, so that chrome is now `lg`-only (desktop keeps
  its nav-row "Attendance"/"Done" button + top mode bar unchanged). The shared
  count/Copy/Reset cluster is extracted to one `attendanceControls` fragment
  used by both bars; `.fab-page-pad`'s 65px FAB reserve now clears the floating
  mode bar. Docs: `dashboard-views.md` §1.1, `desktop-responsive.md` §1.6,
  `user-guide.md` §1.7.
- 1.312 Motion pass over the recent chrome changes: the mobile floating
  `.c2-control-pill` (Calendar / Parade / Contacts) fades + rises in on first
  paint (`c2-glass-enter`, applied on the glass element itself so the frost
  survives); the Parade attendance mode bar fades/slides both ways
  (`c2-attendance-bar` / `c2-attendance-bar-closing` — `exitAttendance` holds
  it mounted for the exit, the `action-pill` closing pattern) with the toggle
  icon swapping via `c2-icon-swap`; `.c2-glass-fab` / `.c2-glass-btn` gained a
  `background-color` transition so hover/active and the frosted↔accent/brand/
  teal swaps cross-fade; the per-tab status fade (`.c2-tab-not-loaded` +
  `.c2-fade-in` spinner) and the bottom-nav rail-edge dissolve
  (`.c2-rail-edge`, opacity instead of `display: none`) round it out. All ride
  `--c2-dur-*`, sit under `prefers-reduced-motion` guards with matches resets.
  Docs: `loading-transitions.md` §1.17, `dashboard-views.md` §1.1,
  `desktop-responsive.md` §1.2/§1.6.
- 1.313 Dashboard tab preview is transition-aware: `DashboardView` reports pending
  router transitions to `DashboardScreen`, so an optimistic `previewView` no
  longer reverts after a fixed 6 s window while the tab URL is still catching
  up. Soft dashboard navigations also strip one-shot `refresh`, `event`,
  and `_eventCal` params, allowing tab URLs to prefetch cleanly. Docs:
  `dashboard-views.md` §1.7, `loading-transitions.md` §1.13.2.
- 1.314 Search modal restructured to kill the jarring first open: the Modal chrome
  (responsive size + zoom-from-trigger transition) is static and always mounted
  (the `PinnedEventsPanel` pattern), and only the body (`EventSearchBody.tsx`) is
  lazy-loaded with a skeleton fallback painted _inside_ the already-animating
  dialog — the zoom plays exactly once and content swaps in place. The shell's
  `searchLoaded` gate and the placeholder-Modal skeleton are gone; the header
  trigger's near signals now call the exported `preloadEventSearchBody()`. Recent
  searches skeleton-load (label + placeholder pills while fetching) instead of
  appearing out of nowhere; history moved to the chrome (prefetched at mount,
  refreshed on open). Docs: `event-search.md` §1.9/§1.10/§1.12.
- 1.315 My Events ordering is by last edit: rows sort by the newest recorded
  audit row (`latestEventEditTimes` for live rows; `latestDeleteTimes` —
  newest `event.delete` `created_at` per group id, replacing `deletedEventIds`
  — for deleted rows), falling back to the event's start date when no audit
  history remains. Pure sort key is the new `editKey` field (naive UTC+8) on
  `MyEventRow`; `mergeMyEvents` breaks ties on start (newest first), then key.
  Docs: `event-history.md` §1.4/§1.7.
- 1.316 The mobile FAB row (below `lg`) is now one uniform height of **56px
  circles**: the Quick-links and New-event buttons were 56px wide × pill-height
  (~50px) capsules — read as "not fully circular" — and are now true 56×56
  circles (`radius="50%"`, fixed `h={56}`); the `[< | >]` step pill's chevron
  circles grew 36 → 56px (icons 18 → 24px) and its inline
  `minHeight={bottomChromeHeight}` was dropped so the pill hugs its circles.
  All dependent geometry (`fabStackHeight` → `--c2-bottom-chrome-height` page
  pads, zoom/pan bottom barrier) is `ResizeObserver`-measured, so the taller
  row auto-adapts. Docs: `dashboard-views.md` §1.1, `desktop-responsive.md` §1.2.
- 1.316.1 Contacts search pill lift is keyboard-measured, not guessed: the mobile
  pill's focus lift used `bottom: 40vh`, which floats far above the keys on
  devices whose viewport doesn't shrink with the keyboard (and stayed lifted
  after a swipe-down dismiss). It now rides `useKeyboardInset`
  (`src/lib/ui/keyboardInset.ts`, already unit-tested) — the settled
  `visualViewport` keyboard band + a 16px gap — so the pill lands just above
  the keyboard and drops back as soon as it closes, focus or not
  (`docs/dashboard-views.md` §1.1).
- 1.317 App-wide **motion system**: app-level animations, the primary
  overlays, and every plain dialog (via the shared `MotionModal`) now read
  one shared token set (`src/lib/motion/tokens.ts` + `profile.ts`) instead of
  scattered `ms` literals. An org-wide `motionProfile` feature flag
  (`calm`/`standard`/`snappy`/`playful`) scales duration, distance and
  stagger and sets the easing family + bounce; the shell publishes
  `:root:root` `--c2-*` vars and wraps in `MotionProvider` (`useMotion()`),
  with a live preview on Settings → Feature Flags. Smoothness fixes (activity
  bar `height`→`scaleY`, shortened `content-enter`, `pop` entrances, tokenized
  badge/rail/clash/pill literals). `src/lib/motion/timing.ts` removed. Docs:
  `docs/motion.md`.
- 1.318 `playful` now actually overshoots on overlays: modal/dialog/popover
  transitions carry per-state timing — `in` uses the profile's `pop` curve,
  `out` stays on the non-bouncy `out` curve. Zoom/form modals and every plain
  `MotionModal` now visibly grow past 1× then settle under `playful`; the
  Settings preview adds a mock dialog that replays the bounce. Docs:
  `docs/motion.md` §1.3/§1.4/§1.6.
- 1.319 Event-wizard minimize is accessible and restyled: the header
  minimize/discard controls are 44px labelled targets (minimize advertises Esc),
  minimizing moves focus to a new docked `EventDraftBar` in the frosted-pill
  language (Resume action + per-kind detail + 44px discard), minimize/restore/
  discard are announced, discard always confirms, and starting another wizard
  while a draft exists prompts instead of silently replacing it. Docs:
  `docs/event-lifecycle.md` §1.4.3, `docs/accessibility.md` §1.6,
  `docs/desktop-responsive.md` §1.7, `docs/user-guide.md` §1.4.1.
- 1.320 Minimized draft bar now stays in the calendar floating-control layer: the
  mounted wizard modal root drops to z-index `1` while minimized, and the discard
  confirmation uses the house `size="sm"` confirmation pattern with default button
  sizes. Docs: `docs/event-lifecycle.md` §1.4.3, `docs/desktop-responsive.md` §1.7,
  `docs/accessibility.md` §1.6.
- 1.321 **Zoom/pan cluster no longer jumps when zooming in**: the single-axis
  `GridNavControls` cluster sized itself from `canScrollRight`, so the instant a
  zoom-in overflowed the grid and the right pan arrow appeared, the cluster grew
  88px → 145px and the re-centered zoom pair slid up ~28px out from under the
  finger. Both cluster shapes now **reserve** the arrow slot + divider (inert
  spacer, hidden divider) exactly like the two-axis Week (Grid) cluster, so the
  zoom pair's position is fixed regardless of the arrow; on a visible slice
  shorter than the cluster the zoom pair is centered in the slice instead of the
  whole cluster. Geometry extracted into pure, unit-tested
  `src/lib/ui/gridNavGeometry.ts`. Docs: `docs/grid-pan.md` §1.2, §1.4.
- 1.322 **Mobile floating calendar chrome auto-hides on interaction** (below `lg`):
  the bottom control pill + FAB row fade/sink away while the user touches the
  calendar pane (even without scrolling) or scrolls it either axis, and slide back
  when the interaction stops (last pointer up AND scroll settled via `scrollend` +
  150ms debounce fallback); a tab switch forces them back. Pure unit-tested
  `advanceChromeHide` state machine + `useCalendarChromeHide`
  ( `src/lib/ui/calendarChromeHide.ts`); the pane-scoped `pointerdown` capture can't
  self-trigger (pill/FAB are portaled, clusters are siblings); hidden rows drop
  `pointer-events` incl. buttons; no reflow (Affix-fixed), always on (no flag).
  Docs: `docs/dashboard-views.md` §1.1 (floating-chrome auto-hide bullet).
- 1.323 **Fix: mobile floating chrome stayed hidden until the touch really
  lifts** — the 1.322 handler treated `pointercancel` as a pointer release, but on
  touch that event fires when the browser takes over a scroll _while the finger is
  still down_ (and no `pointerup` follows), so the chrome reappeared the instant
  scrolling settled mid-touch. Contact is now tracked per input type: **touch** via
  `touchend` / `TouchEvent.touches.length` (`pointercancel` and `touchcancel` no
  longer clear it — only `touchend` dropping the count to 0 reveals), **mouse/pen**
  via the `pointerdown`/`pointerup` pair (a non-touch `pointercancel` is a genuine
  release). Reveal = last finger/pointer lifted AND scroll settled, so the rows stay
  hidden through the scroll, momentum and any hold-still. Pure `advanceChromeHide`
  reworked + re-tested (`src/lib/ui/calendarChromeHide.test.ts`). Docs:
  `docs/dashboard-views.md` §1.1 (auto-hide bullet), `AGENTS.md`.
- 1.324 **Floating-chrome auto-hide extends beyond the calendar** (below `lg`):
  the Contacts control pill and the Parade State control pill + attendance
  mode bar now hide while the user touches/scrolls the page content and return
  on settle, on the same `advanceChromeHide` machine; the module generalizes
  to `src/lib/ui/chromeHide.ts` / `useChromeHide` (file + test renamed,
  dashboard import updated, `resetKey` widened to accept booleans). Docs:
  `docs/dashboard-views.md` §1.1 (auto-hide + pill-reuse bullets), `AGENTS.md`.
- 1.325 **My Events inline change timeline**: every row now paints a Mantine
  `Timeline` of the event's changes (Created → Edited → Deleted, newest
  first) — colored bullet per kind, relative age with the absolute UTC+8
  stamp on hover, actor, and changed-field labels for edits — so the list
  shows _when_ each change was made without opening the history page. One
  indexed read per page (`listEventAuditTrail`, create/update/delete only);
  pure `buildChangeTrail` collapses the per-copy same-minute fan-out
  (unit-tested `events/changeTrail.ts`); `changeSummary` moved to
  `audit/format.ts` and shared with the per-event history page; skeleton
  gained trail lines. Docs: `docs/event-history.md` §1.4.1.
- 1.326 **Per-event history is now a modal, not a route**: the
  `/event-history/[eventId]` page is deleted (it squashed its Back button on
  narrow screens and its hardcoded `backHref="/dashboard"` never returned to
  My Events). The shared **`EventHistoryModal`** (`src/components/`,
  zoom-from-trigger, entries in `EventHistoryEntries.tsx`) opens from a My
  Events row tap or the event modal's History button (stacked `zIndex={300}`),
  fetching fresh per open via the `getEventHistory` server action with the
  shaped skeleton inside. `ALWAYS_FRESH_PREFIXES` drops `/event-history`.
  Docs: `docs/event-history.md` §1.3/§1.8, `AGENTS.md`.
- 1.327 **History modal feels instant** (perceived latency): rows prefetch
  their audit rows on hover/press into a session `Map`
  (`src/lib/events/historyCache.ts`), and a My Events row passes its inline
  trail as a `preview` so the modal paints the real title, Deleted badge,
  retention line, and collapsed entry headers before any fetch resolves —
  the fetched entries (identical headers, now expandable) swap in silently.
  The modal list is built by `buildHistoryEntries` with the _same_ collapse
  as the trail (fan-out merged, notify rows dropped) so the swap never
  reflows; the skeleton remains only on the cold no-preview path (the
  dashboard History button, which now passes the event title). Docs:
  `docs/event-history.md` §1.3.
- 1.328 **Documented the perceived-latency pattern** (docs-only): generalized the
  history modal's loading trick as **preview-first paint + intent prefetch** —
  new `docs/loading-transitions.md` §1.18 (four ingredients, when to use/not,
  siblings table: dashboard snapshot paint, optimistic tab, event-search
  body preload) + the `AGENTS.md` loading-bullet pointer + an
  `event-history.md` §1.3 cross-ref.
- 1.329 **Fix: history modal sticky error + history cache survives sign-out** —
  a successful (re)load now clears `failedFor` in `EventHistoryModal`, so
  reopening an event after a failed-then-succeeded fetch shows the entries
  instead of "Could not load the history". The hover-prefetch cache
  (`src/lib/events/historyCache.ts`) is cleared on sign-out via the new
  `clearEventHistoryCache()` (called beside `clearUiState()` in `UserMenu`),
  so the next account on the same tab never paints the previous user's
  history. Docs: `docs/event-history.md` §1.3, `docs/loading-transitions.md`
  §1.18, `docs/ui-state.md` §1.9.
- 1.330 **Branded cold-start overlay on the full-page calendar skeleton**: the
  dashboard's full-area placeholder (`DashboardShellSkeleton`, shared by route
  `loading.tsx` and `DashboardScreen`'s snapshot-read phase) now rides a
  centered decorative overlay — app icon breathing on the ambient cadence +
  "Waking from Deep Sleep…" — mirrored in the PWA launch shell
  (`public/loading.html`, icon precached) so every cold-start phase reads as
  one surface. Decorative (`aria-hidden`, pointer-transparent); the sr-only
  `LoadingStatus` stays the only announcement; `launchShell.test.ts` pins both
  sides. Docs: `docs/loading-transitions.md` §1.4, `docs/pwa-offline.md`
  §1.5.1 table, `docs/dashboard-views.md`.
- 1.331 **Fix: the brand overlay only paints on cold launches** — soft
  navigations into Calendar (Contacts → dashboard, tab/date navs) no longer
  show "Waking from Deep Sleep…". Two gates: `loading.tsx` reads the
  `rsc: 1` header (present on RSC/soft-nav requests, absent on document
  loads — the same signal the SW uses) and passes `brand={false}` to the
  skeleton; `ColdStartBrandOverlay` self-gates on a per-document
  `coldLaunch` flag (`src/lib/loading/coldLaunch.ts`, unit-tested) that
  `ColdStartReadyProvider` clears when the cold-start machine reaches
  `ready`/`done`. Hard reload / Force refresh / PWA launch still show it
  (fresh JS context = cold boot). Docs: `docs/loading-transitions.md`
  §1.4/§1.13.1.
- 1.331.1 **Fix: silent event pop-ins after an in-place calendar re-read**: a month
  tap used to paint the tapped grid from the held record whenever the two grids
  merely _shared_ a month, so the uncovered trailing days rendered empty and
  filled in seconds later (most visible right after Settings → Purge Calendar
  Cache, when every read is cold) with the grid skeleton deliberately
  suppressed. `monthOptimistic` now requires the held record to have read
  **every** month the destination grid renders — pure
  `gridMonthsCovered` (`src/lib/dashboard/navigation.ts`, unit-tested) — and
  the mobile pinned view-name line renders the active view's amber load
  spinner (`tabStatus`, `.c2-tab-line-spinner`), since below `lg` there is no
  tab strip and an in-place swap had no visible signal at all. Docs:
  `docs/loading-transitions.md` §1.8/§1.13.2, `docs/events-cache.md` §1.5.
- 1.332 **Event search ranks literal hits above typo-tolerant ones**:
  `filterRangeForSearch` (`src/lib/events/searchRange.ts`) now buckets the Fuse
  matches into two tiers — the query appearing **verbatim** in
  title/location/type/calendar (`eventSubstringMatch` / `searchMatchTier`) ahead
  of the typo-tolerant hits — each tier keeping Fuse's relevance order (and the
  chronological pre-sort for ties), so a one-edit typo can no longer outrank a
  verbatim hit buried in a long field. `fuzzySearchRanked`
  (`src/lib/search/fuzzy.ts`) returns `{ item, score }` so the tiering needs no
  second Fuse pass, and `fuzzySearch` is now a thin wrapper. Pure + unit-tested;
  the modal renders the returned array unchanged (no section headers). Docs:
  `docs/event-search.md` §1.8.1, §1.11.
- 1.333 **Desktop search trigger: circular icon, taller pill**: the header's
  "Search events" button is now a **34px** brand-8 stadium pill (one step above the
  30px pinned-events ticker, matching the 34px refresh/profile icons) whose magnifier
  sits in a `brand-7` header-blue disc that **is** the pill's left cap — the 34px
  disc is flush-left and concentric with the clamped 17px end arc, so the two curves
  coincide instead of cutting across each other (`--c2-search-button-height`,
  `.c2-header-search` / `.c2-header-search-icon` hook classes; the disc is absolutely
  positioned at the pill's left edge rather than a `leftSection`, whose padding would
  offset it). Pill body/hover go
  through Mantine's `--button-bg` / `--button-hover` vars (replacing the inline
  background that suppressed hover). Docs: `docs/event-search.md` §1.9,
  `docs/pinned-events.md` §1.4.
- 1.334 **Desktop search disc shrunk to 29px**: the magnifier circle no longer
  _is_ the pill's left cap — it is a 29px disc concentric with the 17px cap
  (inset 2.5px), leaving a uniform thin `brand-8` ring so the icon reads smaller
  without shrinking the 34px pill or its tap target (`--c2-search-disc-size` /
  `--c2-search-disc-inset`, label offset recomputed to keep the 8px gap). Docs:
  `docs/event-search.md` §1.9.
- 1.335 **Minimized draft docks in the mobile FAB row instead of replacing it**: the
  minimized wizard no longer unmounts the chevron pill / Quick-links / New-event
  circles — the draft becomes an `EventDraftChip` on the row's left that flexes into
  the space those fixed controls leave (labelled chip ≥220px of room, heading-only
  160–219px, icon + discard 92–159px, icon-only below that). Docking is guaranteed:
  when the leftover is narrower than the chip's 56px floor the New-event circle
  yields its slot to the chip (`createYielded`, latched with a 68px hysteresis band),
  and there is no standalone mobile draft bar at all — the control pill always owns
  the bottom-most slot. The row is pinned edge-to-edge (`FloatingToolbar`'s
  new `leftOffset`) and tap-through, and the chip rides the shared
  `c2-chrome-hide-able` state; `useChromeHide`'s dashboard `resetKey` now includes
  `formMinimized` so a minimize always reveals the chrome. Desktop keeps the full
  centred 560px bar. Docs: `docs/event-lifecycle.md` §1.4.3,
  `docs/dashboard-views.md` §1.1, `docs/desktop-responsive.md` §1.7,
  `docs/accessibility.md` §1.6.
- 1.336 **Fix: the calendar opened two months ahead**: the cold-open paint took the
  _newest_ cached snapshot, but the tab preload writes the active tab's current + next
  two months in one batch stamped with a later `savedAt` than the viewed month — so a
  silent-URL load painted the anchor + 2 months, and `usePersistDashboardNav` then wrote
  that future month into the `cloudy2.ui` cookie, which the server's `resolvePeriod`
  reads back on the next open (drifting forward every session). `pickColdPaintRecord`
  (`src/lib/dashboard/navigation.ts`, unit-tested) now resolves the anchor — URL
  `?month`/`?date`, then the remembered cookie month — and paints only the cached context
  for that anchor on the resolved tab (first tab when the URL is silent), painting
  nothing when no context answers it so the fetch reads it. `page.tsx` passes the
  remembered month to `DashboardScreen`. Docs: `docs/pwa-offline.md` §1.18.
- 1.337 **Month view fits the whole screen at `lg` (no scrolling)**: the month column
  becomes a bounded flex column (fixed weekday strip + the grid filling the remaining
  viewport height, flush to the bottom nav via `month-page-pad`), and the pure
  `monthFillEvents` helper (`src/lib/ui/monthZoom.ts`, unit-tested) hands Mantine a
  fractional `--month-view-max-events` so the natural 4–6 week rows land exactly inside
  the box — no vertical scroll on any desktop viewport; chips scale with the row, the
  cap stays 4 (floor = one 24px chip slot). `DualPaneView`'s month-pane fill now uses the
  same helper (keeping its 148px pane floor). Below `lg` the month stays the
  document-scrolling grid. Docs: `docs/dashboard-views.md` §1.8.1.
- 1.338 **Fit-height month chips keep their legibility floor**: the per-day chip
  count is now solved from the fitted row height — pure `monthFitChipCount`
  (`src/lib/ui/monthZoom.ts`, unit-tested) keeps each chip slot ≥ 21px, so the
  count stays 4 on typical fitted rows and drops to 3/2/1 as they get shorter;
  21px is the floor that keeps the chip box above Mantine's `autoSize`
  `@container (max-height: 18px)` tier, so the standard 12px chip text always
  renders instead of collapsing to 9px. The overflow goes to the existing
  `+N more` popover (its trigger rides the day's fixed bottom inset, so it
  never collides with the chips). The Month & Agenda pane keeps its 148px-row
  floor (slots never fall below 24px there).
  Docs: `docs/dashboard-views.md` §1.8.1.
- 1.339 **Compact desktop band saves a full chrome row**: in the 640–799px desktop band
  (`isNarrowDesktop` = `isDesktop && !isDesktopWide` in `DashboardView`) the sticky
  chrome box is a single row instead of tab strip + date-nav — the strip folds into a
  **view trigger** at the nav row's left end (active view's kind icon + name + chevron)
  opening the same `viewMenuItems` dropdown, which also carries the active tab's
  load-state spinner and not-loaded fade; New event and Quick links run icon-only so the
  row fits the ~544px content width the icon rail leaves, and the row gap/`mt` plus the
  box's `paddingBottom` tighten. ~55–60px of chrome back per screen; `lg`+ wide desktop
  and phones are untouched, and `topChromeHeight`'s `ResizeObserver` re-docks every
  pinned grid strip and the fit-to-height month column automatically.
  Docs: `docs/dashboard-views.md` §1.1, `docs/desktop-responsive.md` §1.4, `AGENTS.md`.
- 1.340 **Compact desktop chrome now triggers on short viewports + centered cell text**:
  the single-row chrome (`isCompactDesktop`) no longer stops at 800px width — it also
  applies on any desktop where the **wide** layout's month day cell would fit at most
  two event chips, projected with the tested `monthFitChipCount` over a fixed
  wide-chrome budget (`WIDE_DESKTOP_CHROME_RESERVE_PX` = 160px) and the current month's
  rows, so the decision cannot oscillate with its own height. `isNarrowDesktop`
  (640–799px) still owns the icon-only New event / Quick links; a wide-but-short
  viewport keeps their labels. Event-chip titles are now **vertically centered in every
  grid cell at all widths** (previously mobile-only; only the tighter mobile chip
  padding stays mobile-scoped). Docs: `docs/dashboard-views.md` §1.1/§1.4,
  `docs/desktop-responsive.md` §1.4, `AGENTS.md`.
- 1.341 **Resize-safe bounded Month/Dual + compact chrome polish + solid CTAs**:
  the Month and Month & Agenda views no longer derive their height from the
  measured `topChromeHeight`; the dashboard page becomes a CSS flex chain
  (`100dvh − header − footer`, chrome as the fixed first item, view wrapper as
  the flex remainder), so a resize/chrome-tier flip can never leave a blank
  strip below the grid until reload. The chrome measurement re-reads on
  `window`/`visualViewport` resize + orientation change, and the Month/Dual
  fill effects re-derive when the chrome height changes. The compact desktop
  row is restyled into a two-group toolbar: a frosted navigator **squircle**
  (40px tall, 12px radius — view trigger · period label + grouped `[‹][›]` pair
  · filter/date, 36px ghost controls with a nested 10px radius + dividers) plus
  a right-aligned action group at the same 40px/12px squircle. New event /
  Quick links are now **fully saturated** at every layout
  (`c2-glass-fab--brand-solid` / `--accent-solid`; no frosted tint, no backdrop
  blur) — including the mobile floating circles. Docs:
  `docs/dashboard-views.md` §1.1/§1.8.1/§1.9, `docs/desktop-responsive.md`
  §1.4, `AGENTS.md`.
- 1.342 **Foldable PWA viewport re-sync**: standalone `--app-shell-vh` now uses
  `max(layout, visual)` on Android (iOS keeps the visual viewport), re-reads at
  250/600/1200 ms after viewport changes, observes `documentElement`, and
  listens to `screen.orientation`. Month/Dual/chrome measurements do the same
  post-fold settle pass, so an outer→inner fold no longer leaves a blank strip
  above the bottom nav until reload. Docs: `docs/pwa-offline.md` §1.19,
  `docs/desktop-responsive.md` §1.1/§1.4.
- 1.343 **Balanced dashboard chunk warming**: removed the all-view/all-route idle
  preloads; idle warms only event details + the renderer kinds the account has
  tabs for, the wizard waits 5 s on capable devices, search warms only when
  recent searches exist, and the date picker/manage views/nav routes warm on
  intent. The always-mounted modals are now lazy-mounted through their first
  open. Docs: `docs/loading-transitions.md` §1.15/§1.18,
  `docs/event-search.md` §1.9, `AGENTS.md`.
- 1.344 **Pinned / deep-link event opens are reliable and fast**: the one-shot
  `?event=`/`?edit=` strip now waits for the link to settle instead of racing
  the target read (which closed the pending details skeleton — the intermittent
  "pinned event doesn't open" bug); the target resolves through a new lean
  `resolveDeepLinkTargetAction` in parallel with the grid read (no longer inside
  `buildDashboardData`, so a warm grid paints without a round-trip and the cold
  `+1` month read is gone), and the pinned panel shows a row loader until the
  navigation commits. Docs: `docs/pinned-events.md` §1.3,
  `docs/event-search.md` §1.9, `docs/event-lifecycle.md` §1.4.2,
  `docs/loading-transitions.md` §1.7.
- 1.345 **Parade State, Contacts and Double Booking idle-preload**: a new idle pass
  in the shell (`NavIdlePreloader.tsx`, pure plan in `src/lib/navPreload/`) runs
  `router.prefetch` + leaf-chunk warm for the three routes once per
  `userId::anchorMonth` on capable devices after the cold start lands — warming the
  config cache, the cache-backed month read, and the router/RSC caches so a tap
  paints without a round-trip; re-planned when the month anchor changes via a new
  `UI_STATE_CHANGED_EVENT` from `writeUiState`. Docs: `docs/loading-transitions.md`
  §1.15, `AGENTS.md`.

- 1.346 **Registration events**: event types can be marked **Open for registration**
  (`event_types.registration_enabled`). Events of that type are organizer/admin-only for
  parameters and roster management; everyone else can only register/deregister
  themselves through a narrow `setEventRegistration` action that reuses the shared update
  pipeline (copy reconciliation, audit/webhook, KAH, cache). Registration types force
  participants on, may be created with zero registrants, and no longer auto-add the
  organizer. Docs: `docs/registration-events.md`, `docs/event-lifecycle.md` §1.14,
  `docs/event-mutations.md` §1.11.

- 1.347 **Shared calendar views**: Manage views → Share generates a self-contained
  `/share/<token>` link (Brotli + base64url + HMAC-SHA256 using `NEXTAUTH_SECRET`, no
  share table). The recipient lands through login, previews the name/kind/effective
  filters, and adds an independent tab copy. `?share=` is a one-shot dashboard/SW param;
  `/share/` is never SW-cached. Docs: `docs/dashboard-views.md` §1.10,
  `docs/user-guide.md` §1.3.1, `docs/pwa-offline.md`.
- 1.348 **Event share link + detail-modal action polish**: the detail modal's **Share**
  icon (left of the More-actions menu / add-to-calendars icon in every branch with an
  event id) opens a Share-View-styled dialog with a self-contained
  `/share/event?e=&c=&d=` link — public landing route → login hop → the `?event=`
  details deep link; nothing stored server-side. Copy-menu items renamed
  (**Copy event** / **Add to Google Calendar** / **Download .ics file**); the
  Register/Deregister toggle now sits **last** (below the action-icon row) for
  organizer/admin. Fix: the minimized-draft chip flashed then vanished until the grid
  was scrolled — `useChromeHide` now re-reads the finger count on `touchcancel` (a
  canceled touch never gets `touchend`, so the count stranded at 1 and the chrome
  could never reveal). Docs: `docs/event-lifecycle.md` §1.4.2/§1.12,
  `docs/dashboard-views.md` §1.1, `docs/registration-events.md` §1.6.

- 1.349 **Calendar interaction performance**: dashboard reads (active context,
  tab preload, deep-link target) and the shell's background reads (pinned,
  Double Booking/KAH badges, parade-email tick) moved from server actions to
  `/api/*` route handlers. Next serializes server actions on one client queue, so
  the recent warm-up/badge work was delaying the user's next save or month read
  for its full duration; the reads are now plain, abortable `fetch`es. Active
  reads are debounced (120 ms) and superseded requests are aborted; the tab
  preload no longer re-runs on tab switches, after mutations, or after a force
  refresh; the nav idle prefetch runs once per session (not per anchor month);
  tab-href prefetches are intent-only. Hardened: 15 s Google request timeout and
  Postgres `statement_timeout`, and the webhook endpoint read moved inside
  `after()`. Docs: `docs/pwa-offline.md` §1.11/§1.18,
  `docs/loading-transitions.md` §1.13.2/§1.15, `docs/events-cache.md` §1.12.

- 1.350 **Calendar skeleton → content crossfade**: the dashboard grid swap now uses a
  shared `CrossfadeSwap` — the skeleton stays mounted for one `--c2-dur-standard` beat
  and dissolves over the already-painted content (all view kinds, both in-page data
  loads and cold renderer chunks). The grid also waits for the active renderer chunk
  before revealing, so the crossfade never lands on `next/dynamic`'s fallback. The
  dashboard's outer `content-enter` fade is now cold-mount-only (no opacity dip before
  the dissolve); reduced-motion / low-end tiers remove the skeleton immediately.
  Docs: `docs/loading-transitions.md` §1.6.

- 1.351 **Unified filter-modals design**: the shared `FilterModal` now renders every
  option through the new `SelectableBadge` (the wizard's filled/light badge, extracted
  for reuse), with a consistent group-level All/None pair (search groups label it
  All/Clear). Dashboard Event Types reuse the wizard's
  `buildEventTypePickerSections` — inline groups, collapsible folders, counts,
  "Ungrouped" — after the group is revealed with Show/Hide; one group-level All/None
  spans every category (no per-category pair).
  `UserSelectModal` gains section counts, per-section All/Clear, a global
  Select all/Clear footer, and an amber "(You)" badge for the acting user. The dialog
  body scrolls with a pinned footer. Docs: `docs/dashboard-views.md` §1.2,
  `docs/user-picker.md` §1.2/§1.4/§1.6, `docs/event-lifecycle.md` §1.10,
  `docs/accessibility.md` §1.4.

- 1.352 **Registration caps**: registration events may carry an optional per-event
  `registrationCap` in the notes (empty = unlimited). The wizard's Participants step has
  a Limit registrations switch + maximum input and a people-only picker; departments are
  stripped from registration rosters on save. `setEventRegistration` rejects a Register
  intent once the stored explicit roster reaches the cap. The detail modal shows
  `Registered (N / cap)` with a progress bar, a full notice, and a disabled Register
  button (Deregister stays available). Audit/webhook snapshots include the cap.
  Docs: `docs/registration-events.md` §1.5.

- 1.353 **Frontend loading speed-ups**: cold dashboard opens preload the remembered
  renderer chunk immediately and start one `/api/dashboard/load` before hydration
  (adopted only on a matching user/URL signature), the IndexedDB cold paint reads a
  lightweight per-account index and one snapshot before hydrating the rest at idle, tab
  and period intent prefetch warms the target context (deduped, abortable, adopted by the
  tap), the filter dialog and pinned panel are lazy, and shell badge scans defer to idle.
  Docs: `docs/loading-transitions.md` §1.15, `docs/pwa-offline.md` §1.18,
  `docs/events-cache.md` §1.12.
- 1.354 **App-wide skeleton crossfades + pinned ticker reliability**: every in-place
  skeleton→content swap now goes through the generalized `CrossfadeSwap`
  (`minHoldMs`, `mode="overlay"` for modal/detail bodies) — dashboard grids, status
  pages, search results, and ~15 modals — replacing bare loading ternaries and
  `useContentEnter` reveals; lazy modal chunk skeletons (`EventForm`, settings forms,
  `TitleRecipeBuilder`, `EventSearchBody`, `DepartmentDetailBody`) gate on
  `useChunkReady` so chunk reveals crossfade too (`DepartmentDetail` split into static
  chrome + lazy body); the shell's background reads (pinned/Double Booking/KAH) retry
  with bounded backoff (`src/lib/api/retry.ts`) and re-run on `online`/bfcache
  `pageshow`, and the pinned panel keeps its last good list on a failed refresh.
  Docs: `docs/loading-transitions.md` §1.6.1/§1.15.1, `docs/pinned-events.md` §1.4.1.
- 1.355 **Pinned ticker loading skeleton**: the header pill shows a skeleton row
  (countdown-chip block + title line) inside its fixed-height shape while the first
  pinned read is in flight and dissolves into the rotating titles through
  `CrossfadeSwap` (`minHoldMs={MIN_SKELETON_HOLD_MS}`); settled-empty and failed reads
  keep the static "Pinned events" label, background refreshes never flash the skeleton,
  the bars are tinted with the pill's own text color (`currentColor` ~28%) instead of
  Mantine's default grey,
  and the button's `aria-label` remains the loading announcement (no nested live region).
  Docs: `docs/pinned-events.md` §1.4, `docs/loading-transitions.md` §1.12,
  `docs/accessibility.md` §1.3.
- 1.356 **Parade State templated titles + day agenda**: a new `paradeState`
  title-template target resolves roster event titles through the shared recipe engine;
  each person's card gains a calendar button opening their full day agenda (in-camp +
  out-of-camp events) whose rows open the shared read-only event detail modal in place.
  Docs: `docs/event-lifecycle.md` §1.8.5, `docs/user-guide.md` §1.7.
- 1.357 **PWA/route loading skeleton alignment**: the precached launch shell now
  mirrors the live header (pinned-events pill + refresh/profile placeholders) and the
  fixed-width (84px default) scrolling-nav rail instead of the old title + four-item
  bar, and reserves the footer's max safe-area inset. Route skeletons now mirror their
  pages' opening blocks via the shared `PageHeaderSkeleton` (Contacts, Parade State,
  KAH Status, Double Booking, My Events), with the desktop-only sticky controls,
  correct page gutters (no extra `p="md"`), `.card-grid` card layouts, and the shared
  `MyEventsListSkeleton` reused by the in-view crossfade. Docs:
  `docs/loading-transitions.md` §1.4, `docs/pwa-offline.md` §1.5.1.
- 1.358 **Durable pinned-events selection cache**: the pinned ticker/panel read stores
  the pinned selection in a `pinned_event_cache` singleton (raw events, 60s
  stale-while-revalidate rebuild, epoch-guarded) instead of rescanning every department
  × 3 months on each cold instance. CRUD + calendar-cache purge delete the row. Docs:
  `docs/pinned-events.md` §1.2, `docs/events-cache.md` §1.12/§1.13, `docs/neon-usage.md` §1.5.

- 1.359 **Per-event registration**: registration is now configured by the event's
  organizer in the wizard's Other settings step (notes `registrationEnabled`) and can
  only be enabled together with the organizer-only edit lock. The admin-only
  `event_types.registration_enabled` setting is removed (migration
  `0063_curly_apocalypse.sql`); existing type-enabled events must be reopened by their
  organizer to opt back in. Docs: `docs/registration-events.md`,
  `docs/event-lifecycle.md` §1.14, `docs/event-mutations.md` §1.11.
- 1.360 **Event wizard step indicators**: new `wizardStepIndicator` feature flag
  defaults to an always-visible labelled step rail (Type · Time · Location ·
  Participants · Remarks · Settings · Review), with optional desktop-labels/mobile-step-list
  and classic number-only variants. Migration `0064_heavy_vulcan.sql`. Docs:
  `docs/event-lifecycle.md` §1.4, `docs/feature-flags.md`.
- 1.361 **Locked-in feature-flag winners**: retire five flags after their trials —
  `pinnedTickerIndicator` → split pill, `translucencyLevel` → subtle,
  `reorderDrag` → drag only, `bottomNavVariant` → tight (72px), and
  `wizardStepIndicator` → labels + step list. `LOCKED_VARIANTS` is the single source of
  truth; the controls are gone from Settings → Feature Flags (only Saved-event
  confirmation and Motion profile remain) and migration `0065_chemical_killraven.sql`
  drops the five settings columns. Snapshot version 10. Docs: `docs/feature-flags.md`.
- 1.362 **Dashboard event-name text filter**: the per-tab filter set gains an optional
  **Event name** field — a case-insensitive substring over the typed name
  (`payload.rawTitle`) and rendered title, applied server-side in the tab projection
  (`filterEventsByText`) and persisted in the new `user_dashboard_views.text_filter`
  column (migration `0066_huge_fixer.sql`). The shared `FilterModal` takes an optional
  `textFilter` prop (all other callers unchanged), sharing the same Apply/Clear path.
  Share links carry an optional `q` field, backward-compatible with existing links.
  `DASHBOARD_SNAPSHOT_VERSION` → 11. Docs: `docs/dashboard-views.md` §1.2.
- 1.363 **Double Booking open to all users + desktop header fix**: every signed-in
  user can now scan themselves or any active roster user (the page loads the roster
  for everyone and both `checkUserClashes` / `getClashEventDetail` drop the
  admin-only target guard); the desktop/wide header row is top-aligned
  (`.c2-db-head` `align-items: flex-start`) so the title no longer sinks to the
  picker's baseline. Docs: `docs/user-clashes.md` §1.2/§1.5/§1.7/§1.8/§1.9,
  `AGENTS.md`.
- 1.364 **Settings list pages → Contacts layout**: Users, Departments and Event Types
  now render one responsive `.card-grid` at every width (the desktop tables are gone)
  under the shared `SettingsListChrome` — a frosted sticky search/action bar docked
  directly beneath the settings tabs at `lg`+, and the floating bottom control pill
  below `lg` (search + optional filter + action circles, keyboard lift and
  hide-on-interaction). `SettingsShell` measures the desktop tab strip into
  `--c2-settings-tabs-height`; Departments and Event Types gain fuzzy search (name +
  hierarchy path / name + shortname + group), and Departments disables reorder while a
  search is active. Docs: `docs/desktop-responsive.md` §1.5/§1.9,
  `docs/loading-transitions.md` §1.4, `AGENTS.md`.
- 1.365 **Wizard double-booking display clipped to the candidate**: each conflicting
  event's effective window is intersected with the event being created/edited
  (new pure `clipClashEffectiveWindow`, `clashDisplay.ts`) before the review-step
  timeline and rows render, so a conflict that runs past the candidate no longer
  stretches a day's axis or prints its own wider range; a whole-day conflict clipped
  to a timed candidate renders as a timed window, and the in-place detail fetch still
  uses the conflict's original window. Docs: `docs/event-clashes.md` §1.6.
- 1.366 **Real view-transition period slides (calendar grid + Parade State)**: a
  period step on the dashboard (Month, Dual Pane and the Week/Day kinds — chevrons,
  Today, the date/month picker) now plays a **real directional cross-slide** via
  `document.startViewTransition` (shared `slideViewTransition` in
  `src/lib/ui/viewTransition.ts`, `flushSync`-committed optimistic chrome, direction
  classes carrying the grid box's `view-transition-name`); Parade State's day steps
  (chevrons, picker, swipe) slide the same way, including month edges (roster out,
  crossfade skeleton in). Tab switches keep the WAAPI nudge (the nudge now stands down
  while a real slide class is present, so nothing double-animates); unsupported
  browsers / reduced motion keep the old passive animations. The idle preload now
  warms the active tab for the **previous** month as well as the next two
  (`PRELOAD_MONTHS_BEHIND`, `preloadAnchors(behind)`, `MAX_SNAPSHOTS_PER_USER` 25) so
  both directions enter with real data, and Parade State chevrons intent-prefetch the
  adjacent day's RSC payload. Follow-up: a period step now sets an optimistic **period
  preview** (mirroring the tab preview) so a warm target paints the real next period in
  the same commit as the slide — the skeleton no longer flashes for preloaded months
  (and the cold skeleton was realigned with the grid: no in-box weekday row, the pinned
  strip renders during loading, fit-var cell heights). The Agenda tab uses the shared
  slide too, and month-edge day steps paint the preloaded adjacent month without the old
  fade/skeleton; a tab-switch **adjacent-only preload** (`adjacentOnly: true`,
  `MAX_SNAPSHOTS_PER_USER` 30) warms the newly active tab's neighbours. Docs:
  `docs/loading-transitions.md` §1.14.1, `docs/pwa-offline.md` §1.18,
  `docs/dashboard-views.md` §1.1, `AGENTS.md`.
- 1.367 **Floating-chrome tap/scroll flash fix**: tapping the mobile floating rows
  (Calendar / Parade State / Contacts / settings list pills, FAB row) no longer flashes
  them away. The pill surface and FAB-row wrapper deliberately pass taps through
  (`pointer-events: none`), so presses on their label/padding/gap areas reach the
  content pane; `useChromeHide` now hit-tests the press point against every
  `.c2-chrome-hide-able` rect and ignores it (`pointInRect`/`pointInAnyRect`, pure +
  unit-tested). Only a user gesture may start a hide: a pane touch/press or a pane
  `wheel` scroll. A `scroll` with no pane press/wheel behind it (dialog scroll-lock,
  focus `scrollIntoView`, a grid reset after a period change, keyboard page scroll) is
  ignored while the chrome is visible — those were the brief hide/reveal flashes when
  opening filters/dates/search or stepping periods. Once hidden, every scroll still
  counts, so momentum keeps it hidden until settle. Docs:
  `docs/dashboard-views.md` §1.1, `AGENTS.md`.
- 1.368 **Portaled floating chrome held above route transitions**: the mobile
  control pill (Calendar / Parade / Contacts / settings lists), the Parade
  attendance bar, the calendar FAB row and the `FloatingToolbar` FABs are
  `Affix`-portaled to `<body>`, so they landed in the `root` view-transition
  group — which paints **below** the page-content group, letting the outgoing
  page's snapshot cover them for the whole route transition (the pill glitched
  out and page content surfaced over it). Each glass element now carries its own
  `view-transition-name` (`c2-control-pill`, `c2-attendance-bar`,
  `c2-fab-step`/`c2-fab-link`/`c2-fab-create`, `c2-fab-1…4`), held at
  `z-index` 110/120 above the page and shell groups with the old snapshot hidden
  and the new one static. Names ride the glass elements themselves, never the
  `Affix` wrappers (a named wrapper is a backdrop root and kills the frost). The
  portaled chrome's mount entrances (`c2-glass-enter`, the FAB stagger) are
  removed — a transition captures the first frame, where a running entrance is
  still transparent; `c2-glass-enter` survives only for the feature-flag motion
  preview. Docs: `docs/loading-transitions.md` §1.14/§1.17,
  `docs/dashboard-views.md` §1.1, `docs/desktop-responsive.md` §1.3.
- 1.369 **Calendar period-step performance**: the real View Transition
  cross-slide no longer runs for heavy grid kinds on coarse-pointer devices,
  while the grid is loading, or on the `c2-low-end` tier — those steps use the
  passive WAAPI nudge (`shouldUsePeriodSlide`, `src/lib/ui/periodSlide.ts`, pure +
  unit-tested); `slideViewTransition` also checks the low-end tier directly and
  `globals.css` zeroes `html.c2-low-end::view-transition-*`. Cold period steps
  no longer publish an optimistic preview (`previewPeriodIfWarm` only sets it
  when the target key is already warm), and the in-page calendar-grid skeletons
  are static (`animate={false}`) so their ~100–170 composited pulse layers stop
  forcing a full-width backdrop-filter recompute under the frosted chrome. The
  mobile view-name line and compact view trigger now read `useDashboardTabStatus`
  in their own components, so per-tab load ticks no longer re-render the whole
  `DashboardView`. Docs: `docs/loading-transitions.md` §1.4/§1.14.1/§1.15.
- 1.370 **Event-type rename migration**: Settings → Event Types gains **Migrate events**
  (also prefilled after a rename/shortname change) — a chunked, resumable admin scan over
  an adjustable From/To range that rewrites the notes `eventType` and (optionally) the
  Google summary with `events.patch`, leaving times/location/reminders intact. Saved tab
  filters are rewritten on finalize; audit rows (`eventType.migrate`) record the range and
  counts. No schema change. Docs: `docs/event-lifecycle.md` §1.10.1.
- 1.371 Read-only widget API + Profile → Widgets: per-device `widget_tokens`, a
  view-bound forward agenda at `GET /api/widget/v1/agenda`, and a manual-refresh
  KWGT Flow recipe. Docs: `docs/widgets.md`.
- 1.372 Signed ICS calendar feed for the native iOS Calendar widget (±3 months,
  per-view filters, durable feed cache); Android uses the directly shared Google
  Calendar. Docs: `docs/calendar-feed.md`.
- 1.373 Calendar feed only: removed the HTTP JSON widget API (agenda endpoint,
  `widget_tokens`, KWGT recipe) and the Android "use the shared Google Calendar"
  workaround; the signed ICS feed is the single native-widget path for iOS + Android,
  keeps the chosen view's filters/title recipe (now shown in the dialog and the ICS
  `X-WR-CALDESC`), and the dialog preselects the calendar's active view. Feed-eligible
  views are limited to the account's own creations — share imports are recorded
  `created_via = 'shared'` and excluded. Migrations `0069_*` (drop `widget_tokens`) and
  `0070_*` (`user_dashboard_views.created_via`). Docs: `docs/calendar-feed.md`.
- 1.374 Calendar feed discontinued: the signed ICS endpoint, Profile → Calendar feed
  dialog, feed cache/signing/window/view libraries and tests, `docs/calendar-feed.md`,
  and the feed-only schema (`widget_feed_cache`, `user_preferences.feed_version`,
  `user_dashboard_views.created_via`) were removed (migration `0071_*`). Android uses
  the shared department Google Calendars; the per-event **Add to Google Calendar** /
  **Download .ics file** links remain. Docs: none (removed).
- 1.375 **Write-path responsiveness**: event create/update/delete fan their per-copy
  Google writes out under `mapSettled` (≤ 4) instead of a serial loop, batch calendar-id
  resolution, overlap the audit name lookups with the Google calls, and run the audit +
  month-cache purge + pinned drop under one `Promise.all`; `invalidateGcalCache` bumps the
  epoch and deletes rows in one CTE (`src/lib/async.ts`, `src/lib/events/actions.ts`,
  `src/lib/google/eventsCache.ts`). `saveDashboardViewFilters` is one
  `UPDATE … RETURNING` and no longer forces an RSC re-render
  (`src/lib/dashboardViews/actions.ts`). Measured: 3-department create 1.5 s vs 3.6 s of
  serial inserts; filter action 48 ms vs 89 ms control. Plan + probes:
  `tasks/responsiveness-plan.md`, `.scratch/perf/`. Docs: `event-mutations.md` §1.4/§1.9/
  §1.12, `events-cache.md` §1.6, `dashboard-views.md` §1.2, `ui-state.md`.
- 1.376 **View-CRUD round trips + no redundant RSC revalidation**: `renameDashboardView`
  folds ownership into one `UPDATE … RETURNING`, `deleteDashboardView` is one CTE
  (ownership + last-view guard + DELETE), `reorderDashboardViews` is one batched
  `UPDATE … FROM (VALUES …)`, and `appendDashboardView` drops the default-seed transaction
  and sort-order SELECT (cap probe + one INSERT with the next order computed in SQL).
  Every view action — and `createEvent`/`updateEvent`/`deleteEvent` — no longer calls
  `revalidatePath("/dashboard")`; the client's own `/api/dashboard/load` re-read carries
  the change. Measured: rename 92 → 44 ms, reorder 99 → 62 ms, create 110–120 → 51–67 ms,
  delete 93–103 → 41–57 ms; event read-your-writes verified without the RSC leg. Docs:
  `event-mutations.md` §1.4/§1.6/§1.9/§1.11, `events-cache.md` §1.6, `dashboard-views.md`
  §1.2/§1.3, `reorder.md` §1.3, `AGENTS.md`.
- 1.377 **Dark-scheme contrast (event badges + wizard steps)**: dark-only `globals.css` rules
  add a `currentColor`-derived hairline ring to `light`/`filled` badges (boundary 1.08–1.76
  → 3.57–4.9:1), lift the event-type folder chip's outline text to brand-3 (4.28 → 6.52:1),
  run the guided step strip on a brand-2 / brand-3 / gray-6 ramp (active label 1.45 → 9.27:1,
  future 4.04 → 4.67:1, focus ring 1.45 → 6.52:1), and move the step captions off
  `c="dimmed"` to `.c2-wizard-step-caption` (7.48:1 dark, unchanged light). Docs:
  `accessibility.md` §1.7 (new), `event-lifecycle.md` §1.4, `AGENTS.md`.
- 1.378 **Event time picker**: the wizard's Start/End time controls become 44px
  "Select time" buttons that open a centered picker dialog (`TimeSelectField`,
  `MotionModal` at z-index 300) with a 24-hour grid (fixed 6 columns so every row
  starts at 00/06/12/18, 44px-tall cells — no scrolling) and the 15-minute stops; the
  dialog opens with the stored time highlighted and applies each pick immediately
  (closing it any way keeps the change), and a minute pick also auto-closes. Replaces
  the read-only
  `TimePicker` + horizontally scrolling chip rows (26px targets). Off-grid stored minutes
  are preserved as an extra cell. A same-date out-of-order pick is rejected in the
  dialog with a red alert and a ringed cell instead of being silently clamped
  (`isTimeWithinBounds`), while `clampEventEnd` stays the date-change/server safety
  net. Docs: `event-lifecycle.md` §1.4.1/§1.11.1/§1.15.
- 1.379 **User modal redesign + one access-row recipe**: the add/edit-user modal now
  reads like the rest of the app — Department is a `PickerField` + `UserSelectModal`
  dialog (was an inline badge cloud), Role a `SegmentedControl`, and the whole
  "Department access" section is **staged until Save**: an own-department row (their
  live Google level, read once an email is typed, written after the reconcile) plus one
  row per grant, all rendered through the new shared `AccessRows` recipe the department
  modal now uses too — one row shape, one role vocabulary, `NoKeyboardSelect` levels.
  Adding departments is one multi-select dialog instead of a repurposed user picker with
  hidden state; the copy says grants only change Google Calendar (never the app filters)
  and land on save; closing with unsaved edits asks first; list cards show the
  ancestor-chain department path and a "+N departments" chip with the names in a
  tooltip. Pure editor in `roster/accessEditor.ts` (19 tests). Docs:
  `roster-sharing.md` §1.5/§1.10/§1.11/§1.12/§1.13.
- 1.380 **Dev-server origin allowlist**: Next 16 refuses `/_next/*` dev resources
  (HMR included) from any host outside `localhost` + the bind host, so opening the dev
  server as `127.0.0.1` silently killed hot reload. `next.config.ts` now sets the
  top-level `allowedDevOrigins` with `127.0.0.1` plus the optional comma-separated
  `DEV_ALLOWED_ORIGINS` env var (bare hostnames, `*.host` wildcards) for LAN devices,
  emulators and tunnels; dev-only, never read by a production build.
- 1.381 **Picker selection state + one-tap removal**: users could not tell what was
  selected — or how to remove it — because the trigger kept reading "Select +" after
  picks, summary chips were inert, and the dialog's Confirm read add-only. Now
  `PickerTrigger` says **Add** → **Edit** (pencil) once picks exist; every summary chip
  carries a ✕ (`PickerBadges onRemove`, ≥22px target, focus ring) that drops that pick
  in place across all consumers (invitees, KAH members, parade recipients, user/parent
  department, Double Booking target, filter groups); `UserSelectModal` pins a removable
  **Selected (N)** strip above its list and its confirm button defaults to **Done**.
  The filter dialog unifies its three group idioms into one header recipe (label +
  All/None state chip + Show/Hide + All/None), shows removable chips beside a collapsed
  group, gives folder chips a count pill / check, the wizard's type step a persistent
  **Selected** banner, and a "Showing: …" line states the effective result set; the
  footer reset is **Reset filters** (role defaults — deliberately distinct from a
  group's **None**). Pure copy/removal helpers in `lib/ui/picker.ts`, `userSelect.ts`
  and `resolveFilterApply.ts` (82 tests). Docs: `user-picker.md` §1.2/§1.6/§1.7,
  `dashboard-views.md` §1.2, `event-lifecycle.md` §1.4.1/§1.10.
- 1.382 **Amber selected badges + distinct Selected strip**: the reserved check slot
  shifted every unselected `SelectableBadge` label right and sat its text off-center —
  selection now reads by **color**: brand-amber fill (#FBC02D) + near-black text in
  both schemes (`.c2-selectable-badge[data-selected]`), no glyph; a `self` badge keeps
  its mine ring + "(You)" suffix (amber fill replaces the cream tint while selected).
  In `UserSelectModal` the pinned Selected strip becomes a bordered, tinted container
  (`.c2-picker-selected-strip`) with amber chips, clearly apart from the gray pool.
  Docs: `user-picker.md` §1.2/§1.7.
- 1.383 **One chip height app-wide**: selectable/clickable user & department chips
  had four heights (39px pool badges, 28px removable summaries, 28px Type banner,
  26px recent-location chips) — now every interactive chip rides a single
  `--c2-chip-height` (36px) token in `globals.css`: `SelectableBadge`, the folder
  container chips, `PickerBadges` (all chips + the `+N`), the wizard's Type-step
  banner and the recent-location chips. `height: auto` + `min-height` keeps
  multi-line ancestor-path labels wrapping. Docs: `user-picker.md` §1.6/§1.7.
- 1.384 **No Selected strip; folder pills outline their state**: the dialog's pinned
  Selected area was redundant chrome — picks are amber in the pool and the footer
  keeps the "N selected" count (dead helpers `selectedChips`/`removeSelectedId` +
  8 tests removed). Event-type folder pills drop the check glyph / count badge:
  the **border** carries the state — dotted outline = some of the folder's types
  picked, solid outline + light brand tint = all (`.c2-event-type-group-tile[data-partial]`;
  the `aria-label` still spells the count). Docs: `user-picker.md` §1.2/§1.3/§1.7,
  `dashboard-views.md` §1.2, `event-lifecycle.md` §1.10.
- 1.385 **Case collision removed — build unblocked**: `eventFormSteps.ts` (pure step
  logic) and `EventFormSteps.tsx` (the step strip) sat in one folder, and on a
  case-insensitive filesystem TypeScript resolved `./EventFormSteps` to the `.ts`
  file — `pnpm typecheck` failed (TS2305/TS1149), which fails CI and blocks every
  deploy (why the picker changes "did not apply"). The pure module is now
  `eventFormStepLogic.ts` (test renamed too), both importers repointed; typecheck
  is fully clean and `pnpm build` passes end to end.
- 1.386 **Type step: no Selected banner; folder pills go yellow**: the wizard's
  persistent "Selected …" chip above the type grid was the last "currently
  selected" section — removed (the chosen type is the amber badge in the grid;
  re-tapping it clears the pick). Folder pills now carry the state in a
  **yellow outline**: 2px gold (bright accent-6 in dark), **dotted** = some of
  the folder's types picked, **solid** = all; the brand tint fill is gone too.
  Docs: `event-lifecycle.md` §1.4.1/§1.10, `dashboard-views.md` §1.2.
- 1.387 **Time picker disables invalid choices**: the wizard's Start/End time dialog
  no longer rejects an out-of-order same-date pick with a red alert + ringed cell —
  every cell that could not complete in bounds is now a disabled button (dimmed,
  inert, out of the tab order, skipped by arrow/Home/End, its badge stripped to a
  transparent gray label — no fill at all, dimmed) and a dimmed caption states
  the window instead. An hour stays pickable while _some_ offered minute still fits
  (`max: 09:30` keeps `09` for `:00`/`:15`/`:30`); tapping it while a now-invalid
  minute is highlighted only stages the hour and narrows the minute row, so nothing
  invalid is ever applied. Same rule across the step: the Start date input gains
  `maxDate` = end date (mirroring the End's `minDate`) and the Half Day AM/PM segment
  that would invert a same-date range is disabled, making the silent `clampEventEnd`
  snap unreachable from the UI (`clampEventEnd` + `validateEventForm` stay the
  option-switch/server safety nets). Pure `enabledHourOptions` /
  `enabledMinuteOptions` (13 tests; both helpers removed again in 1.388).
  Docs: `event-lifecycle.md` §1.4.1/§1.11.1.
- 1.388 **Both time sides cross while editing**: the wizard's Start and End are now
  freely editable in either direction — both date pickers drop their cross-side
  `minDate`/`maxDate`, both Half Day AM/PM segments stay enabled, and no edit setter
  calls `clampEventEnd` (removed from the option switch too). The time picker applies
  no bounds and no out-of-order styling: every hour/minute is selectable, and the
  now-unused `isTimeWithinBounds` / `enabledHourOptions` / `enabledMinuteOptions`
  helpers and their tests were removed. The validator's ordering error is synced onto
  the End control immediately and Next/Submit stay blocked until the pair is fixed.
  `clampEventEnd` + `validateEventForm` remain the write-path safety nets;
  `needsClamp` drives the inline sync (tests).
  Docs: `event-lifecycle.md` §1.4.1/§1.5.2/§1.11.1.
- 1.389 **My Events load performance**: the ±window read is now single-pass and
  cache-friendly — `mapCalendarItem` parses the notes block **once** per event
  (`parseEventDescription`, ~7× cut in projection CPU), months strictly before the
  current one serve from the events cache for 24 h via a per-read freshness override
  (`freshnessFor` → `myEventsFreshnessFor`), the organizer filter runs **inside** the
  projection (`creatorFilter`), `listMyCreatedEvents` projects only
  `{ id, createdAt, details }` behind a new composite index
  (`audit_logs_actor_action_created_idx`, migration `0072`), and the cold Google
  refresh runs one flat pool across all pending (month, calendar) pairs. Measured:
  ±3 cold build 6.64s → **3.89s**, ±12 14.09s → **9.57s**, warm ~21 ms.
  Docs: `event-history.md` §1.4.2, `events-cache.md` §1.7.1/§1.12.1.
- 1.390 **My Events wait overlay + idle preload**: the always-fresh route's residual
  cold wait is now covered twice — `/my-events` joins the idle nav preload (first
  visit per session paints from the router cache; the always-fresh re-read still
  fires on the warm payload), and the shared list skeleton wears a delayed frosted
  **wait overlay** (`MyEventsWaitOverlay`): the app icon breathing over rotating
  "calendar archaeology" lines + a slower tip ticker (pure copy in
  `myEventsWaitCopy.ts`, unit-tested), revealing only after 300 ms so warm loads
  never flash it, static under reduced motion, purely decorative (`aria-hidden`,
  no fake progress bars). Docs: `loading-transitions.md` §1.4/§1.15,
  `event-history.md` §1.4.2.
- 1.391 **Wait overlay generalized + slow-surface rollout**: the My Events overlay is
  now the shared `src/components/WaitOverlay.tsx` (`WaitOverlay` card +
  `RotatingWaitLines` core) with all copy in one pure, unit-tested module
  (`src/lib/loading/waitCopy.ts`) and a documented recipe (rules: delayed reveal,
  honest copy, decorative, reduced-motion static, cold-start mirror). Worn by
  Double Booking's scan card and `KahStatusSkeleton` (also dresses the look-ahead
  recompute), and — as a rotating subline under "Waking from Deep Sleep…" — by both
  cold-start halves: `ColdStartBrandOverlay` and the PWA launch shell (lines embedded
  as `#c2-boot-lines` JSON, deep-equal drift-pinned to `COLD_START_WAIT_LINES` in
  `launchShell.test.ts`). Docs: `loading-transitions.md` §1.4.1 (new),
  `pwa-offline.md`, AGENTS.md loading checklist.
- 1.392 **Dropdown lists match their field (time-range menus first)**: Mantine derives
  dropdown-option text from the component `size` while the theme pins _field_ text to 16px
  for iOS zoom safety, so every menu opened **smaller than the control that spawned it** —
  14px at the default `sm`, and 12px in ~27px rows for the three `size="xs"` selects (My
  Events **Range**, KAH Status **Look ahead**, the roster `AccessLevelSelect`).
  `src/lib/theme.ts` now floors `--combobox-option-fz` at `max(md, <size>)` for
  `Select`/`MultiSelect`/`Combobox` (one entry per `__staticSelector`), so a list draws at
  its field's 16px like a native `<select>`; padding stays per size, giving ~37px rows
  (~33px for the compact access-level row, whose 36px field is unchanged). The two
  time-range menus also move to the shared `TimeRangeSelect`
  (`src/components/TimeRangeSelect.tsx`) — generic over the months union, `w={150}` like the
  audit log's date pickers, firing only with a selectable window, so `KahStatusView` dropped
  its client-side `parseKahRange` (the server action still coerces).
  Docs: `desktop-responsive.md` §1.11, `event-history.md` §1.4, `kah.md` §1.7.
- 1.393 **One removable chip everywhere**: the removable-pill recipe that the event
  wizard and the filter dialog already used is now the app's only one. `PickerChip`
  (`src/components/PickerField.tsx`) holds it — a `variant="light"` Badge on the shared
  `--c2-chip-height` with the ✕ **inside** the chip's right section (≥22px
  `.c2-picker-chip-remove`, `Remove <label>`), `tt="none"` for free-text values, and an
  optional `onSelect` that makes the label tappable while the ✕ stays a sibling control
  (the Badge root is a `div`, so the two buttons never nest). `PickerBadges` renders its
  chips through it, and the two surfaces that hand-rolled their own now render through
  the recipe: the event search's **recent searches** (was a Badge with a sibling ✕
  outside the pill; its skeleton row matches the 36px chip) and the audit log's
  **applied filters** (was Mantine `Pill withRemoveButton`; one chip per value, each ✕
  dropping just that URL param). Docs: `user-picker.md` §1.6/§1.7,
  `event-search.md` §1.10, `audit-log.md`.
- 1.394 **Page pinch-to-zoom off app-wide**: a two-finger spread no longer magnifies the
  document like a magnifying glass on any route. One declaration does it — `touch-action:
pan-x pan-y` on `html` (`globals.css`): pinch-zoom needs the `pinch-zoom` token, and
  `touch-action` restricts every descendant by **intersection**, so a single rule on the
  root scroller covers every page, modal and portal; `manipulation` was not used because it
  still admits pinch in some engines. The viewport meta's `user-scalable=no` /
  `maximum-scale` is deliberately **not** used (iOS Safari and modern Chrome ignore it, and
  it is a WCAG 1.4.4 audit failure), and no `gesturestart` preventDefault either (it leaks
  once a touch turns uncancelable mid-scroll). The three documents rendered outside
  `globals.css` carry the same rule inline: `public/offline.html`, `public/loading.html` and
  the SW's `OFFLINE_FALLBACK_HTML`. Double-tap zoom goes with it; one-finger panning, the
  grids' own `usePinchZoom` gesture, the agenda swipe and the dnd-kit drag handles are
  unchanged (their narrower `touch-action` values intersect to the same thing), and desktop
  `Ctrl`/`Cmd` + `+`, OS text scaling and Android's Force-enable-zoom still work. Docs:
  `accessibility.md` §1.8 (new), `dashboard-views.md` §1.7, `grid-pan.md` §1.3,
  `pwa-offline.md` §1.9.
- 1.395 **Shared composition framework**: the settings/dialog scaffolding that had been
  re-typed per feature now uses one set of primitives — `actorFromSession` (7 helper + 9
  inline copies), `ActionResult` aliases, `WRITE_EFFECTS`/`applyWriteEffects` and
  `commitAdminWrite` (6 presets, ~45 literals), `uniqueViolationResult` (6 catches),
  `cachedConfig` (7 wrappers), `withApiSession`/`withApiJson`/`apiJson`/`apiError` (12
  routes; the push-subscription responses now carry `no-store`), shared URL/text/array
  validation, `uniqueUuidIds`, and the shared `DEPARTMENT_ORDER`/`EVENT_TYPE_GROUP_ORDER`
  orderings. Settings CRUD uses `useEntityEditor` + `LazyModal`, `submitCrudForm` +
  `FormFooterActions`, `ConfirmModal`/`runConfirm` and `CrudTabSkeleton`; trigger dialogs
  use `useModalZoom` (fixing the event-history 520→620 shrink width) and `LazyModal`;
  load-on-open bodies use `useOpenQuery` + `InlineError` (fixing the Preferences /
  Notifications bare `Loader` and the department-access infinite skeleton), and
  `preloadLazyBody` replaces 7 preload wrappers. The `TemplatesManager` keyboard
  double-fire (local `activatable` lacking the child-target guard) is fixed by using the
  shared helper. Behavior, audit payloads, schema and route contracts are unchanged; the
  deferred list/view-layer candidates are recorded in `docs/component-framework.md` §1.8.
  Docs: `component-framework.md` (new), `loading-transitions.md` §1.15.1/§1.16,
  `motion.md` §1.8, `AGENTS.md` conventions.
- 1.396 **Ranges apply instantly, one range vocabulary, event-history revamp**: My Events
  no longer navigates on a range or page change — the pick is optimistic and the new page
  is fetched in place through `getMyEventsPage` (`buildMyEventsPage`, 20 rows) and swapped
  under the in-place skeleton, with `?range=`/`?page=` mirrored by `history.replaceState`,
  so the control answers in the same frame instead of waiting on a multi-second route
  render. All three range surfaces now speak one vocabulary — `src/lib/dateRange/monthRange.ts`
  (1 / 6 / 12 months, forward or symmetric) behind `myEventsRange.ts` (±1 default, was ±3),
  `kah/range.ts` (1 ahead, was 3) and the new `events/clashRange.ts` (Double Booking, was a
  fixed 30-day scan); the two nav badges follow the default window. `TimeRangeSelect` is now
  a `Menu` + native button pill (`.c2-range-*`): full-width on phones, content-sized from
  `40em`, keyboard-native, and it can never raise the virtual keyboard. A wider look-ahead
  means more days, so the Double Booking strip switches to one cell per **month** past 62
  days (`clashStripGranularity` / `buildClashMonthStrip`) and jumps to the earliest
  conflict day. The event history modal is rebuilt: a full-height sheet below `lg` (was a
  small centered dialog with a `ScrollArea` inside a scrolling modal — double scrolling),
  one scroller with a sticky two-line header (eyebrow + ellipsized title), the changelog as
  a connected timeline rail with expandable entries, and details curated to what the user
  can actually change — the derived Google title, the event/calendar ids and the raw `after`
  dump are hidden here and stay forensic in the admin audit log — plus a coverage note when
  the trail starts after the event's first change (audit retention). Docs:
  `event-history.md` §1.3/§1.4/§1.4.3 (new)/§1.8/§1.10/§1.11, `user-clashes.md`
  §1.1/§1.2/§1.5/§1.8/§1.8.1 (new)/§1.9, `kah.md` §1.7/§1.8, `loading-transitions.md` §1.8,
  `desktop-responsive.md` §1.11.
- 1.397 **Event search: aligned toolbar, wrapping-free date range, tiered sections**: the
  dialog's Search submit now shares one 43px control height with the query input and the
  date-filter trigger (it was Mantine's 36px `sm` default, visibly short in that row —
  `TOOLBAR_CONTROL_SIZE` + a `--button-height` override). The From/To popover **stacks the
  two fields full width**: `DatePickerInput` renders its value as _button text_
  (`component="button"` + `multiline`), so two half-width fields in the 300px popover left
  ~60px for `2026-11-21` (the clearable ✕ reserves 50px) and the date wrapped onto a second
  line; `whiteSpace: nowrap` guards it. Results are now **two labelled sections** instead of
  one flat list — `Contains "<query>"` above the events whose fields literally contain the
  text, `Approximate matches` above the typo-tolerant Fuse hits — split by the action's new
  `exactCount` (`countSubstringMatches`, tested: the tier array is contiguous, so it is the
  split index) while paging stays one flat cursor. Docs: `event-search.md`
  §1.5/§1.8.1/§1.9/§1.11/§1.12, `AGENTS.md`.
- 1.398 **UI/UX research backlog (docs-only)**: a full audit of the interface against the code —
  every finding cites a file:line verified at 1.397 — recorded as `docs/ui-ux-improvements.md`:
  what is already right (so it is not re-proposed), 21 findings in five themes (calendar core and
  the touch model, legibility and accessibility, finding things and density, feedback/guidance,
  workflow), and a fixed four-tier order. Headline findings: **"Today" is not one tap away
  anywhere** (`goToday` is wired only to the date-picker modal), **every period step and tab
  switch pushes a history entry** (Back needs N presses on Android/PWA), the **dark-scheme
  event-chip boundary contrast** fix specified in `accessibility.md` §1.7 was never applied,
  **two docs describe the removed dashboard ⋮ menu**, Settings' 13-tab strip has no scroll
  affordance while the bottom nav already owns that recipe, and there is **no in-app help and no
  keyboard layer**. Nine reviewed items (grid swipe, drag-create, delete undo, in-app text size,
  login affordances, first-run coach, pull-to-refresh, registrant export, print CSS) are recorded
  in a **held register** with the date — not to be implemented without a new decision. No code,
  schema or `APP_VERSION` change. Docs: `ui-ux-improvements.md` (new), `AGENTS.md` project state.
- 1.399 **Dashboard Today jump + replace-based view navigation (UI/UX backlog A1/A2/A4)**:
  the off-today **Back to Today** jump now appears without shifting any existing control and
  without covering the calendar: at `lg`+ a pill floats in the date-nav row's permanently empty
  center (compact desktop tier: an icon circle stacked under the floating fullscreen button);
  below `lg` a 56px circle joins the
  FAB row left of the `[<|>]` step pill (right-anchored row). It renders only while today is
  outside the shown period — pure `isOffToday` (`src/lib/ui/todayAffordance.ts`, unit-tested)
  reads the same optimistic `shown*` state as the period label, so control and label never
  disagree. The tap runs the existing `goToday` cross-slide (no new loading surface), the
  hover/focus/press handlers prefetch today's context like the chevrons', and the sr announcement
  rides the existing chrome watcher. **A4**: `navigate`/`navigateLocal`, the in-month agenda-day
  anchor and the one-shot `edit`/`event` URL strips now `router.replace(…, { scroll: false })` —
  view state no longer stacks history entries, so system Back leaves the calendar in one press
  (deep links, post-save nav and `openClashEventInCalendar` keep `push`); the `edit`/`event`
  strips finally honour their own "Back doesn't re-open" comments. **A2**: `user-guide.md` and
  `dashboard-views.md` describe the real chrome (the phantom ⋮ menu is gone; fullscreen is the
  shared `FullscreenButton`) plus the new control. Docs: `dashboard-views.md`
  §1.1 (Today-jump bullet)/§1.2, `user-guide.md` §1.3, `ui-ux-improvements.md` §1.10.1 (Shipped),
  `AGENTS.md`.
- 1.400 **In-app Guide, in-place preferences, delete→History pill, offline-aware wizard (UI/UX
  backlog D2/D5/D6/D7)**: four shipped findings. **D2**: a **Guide** sheet
  (`src/components/GuideSheet.tsx`) rendered from a typed content module
  (`src/lib/help/guideContent.ts`, route matcher unit-tested) — one short "what this page is
  for" block per route, the current page first with a "This page" badge; opened from the
  profile menu at every width and a **?** circle in the dashboard chrome (wide toolbar tail +
  mobile control pill; compact tier → profile menu). The shortcut section is deliberately
  absent until B5 ships; the user guide's prose is not forked. **D5**: saving **Preferences**
  no longer reloads the document — the dialog clears the snapshots, fires
  `cloudy2:prefs-changed` (`src/lib/ui/prefsChanged.ts`), confirms and closes; a mounted
  `DashboardScreen` listens and `revalidate()`s, so the grids rebuild with the new week start
  while scroll, drafts and warm state survive. **D6**: the pill-vs-toast boundary is now
  written down (`action-pill.md` §1.2 — actionable → pill, inert confirmation → toast) and
  the delete success is an action pill offering **History**, opening the shared
  `EventHistoryModal` hosted by `DashboardView` (payload-less events and hosts without a
  trail modal keep the green toast). **D7**: one shared `useIsOffline` hook
  (`src/lib/ui/onlineStatus.ts`, `OfflineBanner` refactored onto it) — while offline every
  wizard start is refused at the `requestFormStart` choke point with a reason toast, the
  New-event affordances render disabled beside the amber banner, and the wizard's submit is
  disabled with a "your draft is saved" one-liner (+ `announce()` guard); drafts stay
  resumable and the conservative signal never gates a flaky connection. Docs:
  `ui-ux-improvements.md` (statuses + Shipped), `action-pill.md` §1.2, `user-guide.md`
  §1.2/§1.3/§1.10, `dashboard-views.md` §1.1/§1.2, `AGENTS.md`.
- 1.401 **Find-things batch (UI/UX backlog C1/C6 + C2/C3/C4/C5)**: six shipped findings.
  **C1**: the Settings tab strip groups into **Roster · Events · Delivery · System** with
  labelled separators at `lg`+ (only KAH Groups moved; the scroller stays below `lg`), and
  both tiers gained the bottom-nav rail's fade + chevron edges — `RailEdgeControl` extracted
  to a shared component, with pure `measureScrollEdges` + `useScrollEdges`
  (`src/lib/ui/scrollEdges.ts`, unit-tested) — plus a scroll-into-view of the active tab on
  entry. **C6**: the event detail modal caps participants and departments at 5 chips via the
  shared `PickerBadges` recipe with the **"+N" as the expand trigger**; the signed-in user's
  chip is pinned first by pure `capBadgeItems` (`src/lib/ui/badgeCap.ts`, unit-tested).
  **C2**: Contacts is no longer a card wall — one bordered container of dense hairline rows
  (template name primary, duplicated name line gone), sectioned by **name or department**
  (sort menu in both chrome tiers) with a right-edge **A–Z jump rail** from four sections up
  (pure `src/lib/contacts/sections.ts`, unit-tested); the VCF export still follows the active
  search + filters. **C3**: Parade State gained a **roster search** — a field in the sticky
  day-nav row at `lg`+, a search circle in the mobile pill that swaps the day label for an
  inline field (keyboard lift included); client-side fuzzy filter over the loaded users, and
  the attendance `X/Y`, roll-call summary and Copy report stay org-wide aggregates. **C4**:
  My Events gained a **title search mirrored in `?q=`** (decision: mirror, like range/page),
  debounced 300 ms, applied server-side in `buildMyEventsPage` before the page slice via pure
  `filterMyEventRowsByTitle` (unit-tested) so paging stays honest. **C5**: audit-log rows lead
  with the **relative age** (shared `relativeChangeLabel`) and the absolute UTC+8 stamp rides
  under it — computed once per render on this fresh-on-entry route; detail modal and CSV stay
  absolute. Docs: `ui-ux-improvements.md` (statuses + tier table + Shipped), `user-guide.md`
  §1.4.2/§1.7/§1.8, `audit-log.md` §1.10, `event-history.md` §1.4, `desktop-responsive.md`
  §1.6, `dashboard-views.md` §1.1, `loading-transitions.md`, `AGENTS.md`.
- 1.402 **Contacts A–Z rail rebuild + per-group cards (C2 follow-up, on-device report)**: the
  rail shipped viewport-fixed _outside_ the list border on the scrollbar zone, with no active
  state and ~16px rows — users reported it unclickable, unlit and detached — and the list read
  as one continuous wall. Now **every group is its own rounded card** (letter groups under the
  name sort, department groups under the department sort), and the rail is a **sticky pill
  beside the cards** (pinned under the app header / lg search bar through the list), with 26×20
  letter targets, the **current section's letter highlighted** while scrolling (capture-phase
  `document` scroll listener + pure `activeSectionKey`, unit-tested — catches window _or_
  inner-container scrolling), a working `scrollIntoView` jump honouring the existing
  `scroll-margin-top`, and a live-region announcement. Route skeleton reshaped to per-group
  cards. Docs: `ui-ux-improvements.md` C2 status, `user-guide.md` §1.8,
  `desktop-responsive.md` §1.6.
- 1.403 **Mobile control pill: static period label + panning control strip (A7)**: the pill's six
  circles left the date label ≈30–100px on a 360–430px phone, so it truncated on every device in
  the range. The label is now a **static read-out** (`.c2-pill-label`) and the circles live in a
  **horizontally scrollable strip** (`.c2-pill-actions` / `.c2-pill-scroll`, scrollbar hidden,
  `overscroll-behavior-x: contain`) right-anchored with an **auto margin** — never
  `justify-content: flex-end`, which clips the scroll start — behind `RailEdgeControl`-style edge
  fades driven by `useScrollEdges`. The row wraps to a second line only when the label +
  `--c2-pill-actions-min` (128px) genuinely cannot share it: flex line-breaking reads the
  **hypothetical** main size, so no JS measurement is involved. `useScrollEdges` gained a
  `ResizeObserver` (a sibling reflow changes the clip) and starts unclipped on both edges, so no
  false fade flashes before the first measurement. The strip keeps `pointer-events: none` (only
  its buttons catch taps), so a pan never starts a chrome hide and never swallows a grid tap, and
  the pill's height stays auto-measured, so a stacked pill reflows the FAB offset + page pads by
  itself. The Guide **"?"** is gone from the dashboard chrome at **both** tiers — the profile menu
  is the only entry to the sheet. Docs: `ui-ux-improvements.md` (A7 + D2 statuses, tier table,
  Shipped), `dashboard-views.md` §1.1/§1.2, `user-guide.md` §1.3.1, `AGENTS.md`.
- 1.404 **Recurring events**: real Google recurring series (RRULE) per department copy,
  with a compact rule mirror in the notes block; daily/weekly (multi-weekday)/monthly/
  yearly frequencies, interval 1–99, forever / N occurrences / until-date durations.
  Occurrence identity is `recurringEventId` + `originalStartTime`, so the read path now
  dedupes department copies **per occurrence** (grids/search/parade/KAH/double-booking
  keep every occurrence; Pinned Events and My Events collapse a series to its next/earliest
  row; deep links pick the matching occurrence by `?date=`). Other settings gained the
  Repeat controls; edit/delete offer This event / This and following / All events, with the scope
  chosen before the wizard (an abortable `/api/dashboard/series-prefill` route feeds the series
  anchor or the remaining rule). "This and following" creates a successor series first,
  removes the old future exceptions, then truncates the old parents; retries reuse the
  successor by its `splitFromEventId`/`splitAt` notes. Single-occurrence edits create
  Google exceptions and keep participants/pin/lock/registration series-level. Registration
  was series-level in 1.404 (superseded by 1.405: per-occurrence rosters; single/following
  parameter edits and deletes are still rejected).
  Google integration gained `getEvent`, recurrence/timeZone writes, a `singleEvents:false`
  read mode (also used by the event-type migration so it patches parents, not instances),
  and an `_R` sub-series PUT→PATCH fallback; series mutations clear the affected
  calendars' cache. External/custom series are occurrence-only. Docs:
  [`recurring-events.md`](docs/recurring-events.md), `event-lifecycle.md`,
  `event-mutations.md`, `registration-events.md`, `google-integration.md`,
  `events-cache.md`, `AGENTS.md`.

- 1.405 **Recurring edit-scope lifecycle + per-occurrence registration**: fixed the
  discard→re-edit hang by tokenizing the series prefill (latest request wins), bounding it
  with `withTimeout`, invalidating on dialog/detail close, resetting busy state on every
  open/event change, guarding double-clicks and offline, raising the scope dialogs above
  the detail modal, and refusing to discard/start a draft while a save is in flight
  (`EventForm.onSubmittingChange`). Registration on a recurring event is now
  **per occurrence**: the parent owns the flag/cap, the occurrence roster is written as a
  Google exception across the series target calendars, and other occurrences are
  untouched; `setOccurrenceRegistration` reuses the occurrence-exception write/audit/cache/
  webhook/KAH tail, the detail patch is keyed by `eventId + originalStartTime`, and series
  registration flag/cap changes reset occurrence exceptions. Docs:
  `registration-events.md`, `recurring-events.md` §1.11, `event-mutations.md` §1.11,
  `AGENTS.md`.

- 1.406 **Touch-sized series-scope chooser (accessibility §1.9)**: the calendar page's
  "Edit repeating event" / "Delete repeating event" dialogs offered This event / This and
  following / All events as bare Mantine radios — a 20px indicator beside a 14px label,
  ~24px tall, i.e. a fingertip miss in a destructive dialog. Both choosers now render
  through the shared **`RadioCardGroup`** (`src/components/RadioCardGroup.tsx`): one
  full-width `Radio.Card` row per scope, `min-height: 48px`, a 24px `Radio.Indicator` and
  a one-line consequence under each label. The whole row is the tap target (≥44×44 for the
  width of the dialog), the `radiogroup` is named by its visible "Apply to" label, each
  card is a `role="radio"` button with `aria-checked`, and Up/Down/Left/Right are roving.
  Selection is a brand ring + tint **plus** the indicator's filled dot
  (`.c2-radio-card` in `globals.css`; the ring is an inset shadow so a selection never
  reflows the row) with scheme-scoped dark values. The option list still follows
  `editScopes` (registration series → "All events" only, external series → "This event"
  only). Docs: `accessibility.md` §1.9 (new touch-target section — file index renumbered
  to §1.10), `recurring-events.md` §1.8/§1.9, `AGENTS.md`.

- 1.407 **Hidden keepMounted surfaces & nested dialogs (bugfix)**: after editing a
  recurring event, opening any event's detail modal could open fully dead — the dialog
  painted, every click swallowed, only Escape working (and every later event modal dead
  the same way). Cause: the detail modal is `keepMounted` in Mantine's default `activity`
  mode. Choosing a scope (or deleting) closes the nested z-300 `ConfirmModal` and the
  detail in one commit; the detail's exit is `modalZoomExit` 200 ms while the nested
  dialog's is `popover` 220 ms, so React 19 `<Activity mode="hidden">` hid the parent
  first and destroyed the subtree's effects, cancelling the child `Transition`'s exit
  timer. `useTransition` only reacts to `mounted` changes, so the dialog never unmounted
  and its portaled, full-screen, z-300 overlay stayed in the DOM as an invisible click
  blocker above every next z-200 detail modal. `EventDetail` and `EventHistoryModal` now
  hide with **`keepMountedMode="display-none"`** (effects stay alive, the child finishes
  its exit); the detail body drops its history dialog on an occurrence change, and the
  wizard's read-only clash detail closes when the wizard minimizes
  (`EventForm.hidden` → `EventClashCheck.paused`). Docs: `event-lifecycle.md` §1.4.4,
  `component-framework.md` §1.6.5, `recurring-events.md` §1.8, `event-history.md`,
  `AGENTS.md`.
- 1.408 **Back to Today anchored left of the period chevrons (bugfix)**: the wide desktop
  tier's pill was absolutely centred in the date-nav row, so on a narrow desktop window (the
  row below ~700px — roughly an 800–960px viewport with the sidebar expanded) its right half
  reached the `‹ ›` chevrons and sat on top of them. It is now an **in-flow** child of that
  row, immediately before the chevrons: the period label is the row's only flexible child, so
  the pill appearing truncates the label while every control to its right keeps its exact
  place, and an overlap is impossible at any width. Below 720px of row the `.c2-nav-row`
  container query in `globals.css` drops the pill to a 36px icon circle (the label span is
  what hides, so `aria-label`/`title` carry the name) — measuring the row rather than the
  viewport covers the collapsed-sidebar and no-Quick-links cases for free. The compact desktop
  tier (circle stacked under the fullscreen button) and the mobile FAB row (already left of
  the `[<|>]` step pill) are unchanged, as is pure `isOffToday`. Docs: `dashboard-views.md`
  §1.1, `user-guide.md` §1.3.2, `ui-ux-improvements.md` A1, `AGENTS.md`.
- 1.409 **Contacts: centred A–Z rail + wide-screen row grid (C2 follow-up)**: the jump rail no
  longer hugs the top of the list — it is a **viewport-centred** sticky index. Its `top` is
  `50dvh − height/2` from the height the component declares (`--c2-rail-h`, from pure
  `contactRailHeightPx`), so no `translateY` is needed and the un-stuck position at page top stays
  clean; `max()` clamps it under the sticky chrome and `max-height` (that space doubled) keeps it
  symmetric, scrolling its own tail instead of losing letters below the viewport. On wide screens
  the dense rows **inside** each group card flow into `.c2-contact-rows` auto-fill columns — each
  cell draws its own top/left hairline (inset shadow, offset under the header and card borders),
  and the blank area beside a partially filled last row is bounded by a strip the last cell draws
  out to the card's edge (clipped by the card, so no column count is needed): columns stay
  uniform, the empty space is accepted, and the matrix still closes. The **groups stay one per row**: gridding unevenly sized groups reintroduces exactly the
  ragged empty space the page should not spend. `activeSectionKey` now resolves level headers to
  the first of them, and the route skeleton rides the same row grid (no reflow on the
  skeleton→content swap). Docs: `desktop-responsive.md` §1.6, `ui-ux-improvements.md` C2.
- 1.410 **Gesture/explainer captions removed, their space reclaimed**: the app stops
  narrating itself. Gone are the wizard's "Tap outside or press Esc to minimize" caption, the
  touch-only "Swipe left or right to change day" caption (Agenda tab, day modal, Month & Agenda
  and Parade State — `AgendaSwipeHint.tsx`, its `agendaSwipeHint` store and the generic
  `sessionHint` helper deleted with it), the picker's "Tap the ✕ on a chip to remove it." line
  (`pickerRemovalHint`) and `FilterModal`'s optional `hint` explainer, whose only caller was
  Contacts' "Filters combine with the search box." Only the words went: outside-tap / Escape
  minimize, the `useDrag` day swipe with its one-shot click suppression, and the ✕ on every
  summary chip behave exactly as before. The space is reclaimed — the phone wizard's
  `yOffset` drops 44px → 16px so `WIZARD_BODY_HEIGHT_MOBILE` grows to `calc(100dvh - 108px)`
  (~56px more body; the desktop `min(68dvh, 720px, …)` comfort cap is untouched), and the
  agenda list, picker row and filter footer now end where their caption used to start. Docs:
  `event-lifecycle.md` §1.4, `desktop-responsive.md` §1.7, `dashboard-views.md` §1.5/§1.9,
  `user-picker.md` §1.6/§1.7.
- 1.411 **Modal height caps raised; vertical wizard step rail at ≥ 800px**: the large
  dialogs stop leaving their own screen space unused. The wizard's desktop body grows from
  `min(68dvh, 720px, calc(100dvh - 200px))` to `min(88dvh, 900px, calc(100dvh - 108px))` —
  near-full on a tall screen (a 1300px viewport gets the whole 900px, 940px gets 827px,
  770px gets 662px where the ceiling binds) yet capped so it still reads as a dialog. The
  third term is the modal's own hard ceiling at **every** width: `yOffset="16px"` leaves a
  `100dvh - 32px` box and Mantine's chrome (60px sticky header + 16px body padding) takes
  76px of it, so the dvh terms can only shorten the body, never overflow it. The sibling
  list dialogs raise their caps under Mantine's own 90dvh content clamp — `FilterModal`
  `min(88dvh, 880px)`, `UserSelectModal` `min(84dvh, 760px)` (its fixed height kept),
  `EventSearchBody` and its skeleton `min(84dvh, 760px)` (the literal is repeated on
  purpose: the chunk fallback stays dependency-free, and both sides say so), the agenda day
  scroller `56dvh` → `84dvh` on desktop — while a cap on an element **inside** the body
  still subtracts the chrome by hand (`PinnedEventsPanelBody`
  `min(calc(90dvh - 76px), 640px)`). Deliberately short
  still: `EditViewsModalBody`, `GuideSheet`, the `min(60vh, 380px)` dropdown lists, and
  `EventDetail`, which sizes to its content. On the wide band the freed height is spent on
  a **vertical step rail** — at `isDesktopWide` (≥ 800px) the guided indicator leaves the
  bottom strip and runs down the left of the body, naming every step in full (the string
  its `aria-label` already carried) beside a connector that fills as steps are passed.
  `EventForm` adds `.c2-event-wizard--split`, a CSS grid whose named areas give the rail a
  column spanning scroll / offline / actions, so the DOM order stays body-first and the
  narrow tier renders byte-identical markup — no `order` hacks, and the rail scrolls itself
  when a short desktop window cannot fit every row. That band also widens 620 → **720px**
  (exactly 0.9 × 800, so Mantine's own `min(size, 90vw)` clamp never desyncs the
  shrink-from-trigger landing), read from one `WIZARD_MODAL_WIDTH_PX` map that both the
  `size` prop and `modalContentWidth` consume. Fixed body height, the internal scroll and
  its reset on step change, free `goToStep` jumps, the minimize/draft bar, the keyboard
  order and the dark contrast ramp are untouched; the `rail` / `classic` variants never see
  the split. Docs: `event-lifecycle.md` §1.4, `desktop-responsive.md` §1.7/§1.9/§1.10,
  `accessibility.md` §1.7/§1.9, `feature-flags.md`.
- 1.412 **Bottom control pill shared as `ControlPill`; auto-hide is calendar-only**: the
  mobile pill's panning-strip layout leaves the dashboard. The new `ControlPill`
  (`src/components/ControlPill.tsx`) renders the leading read-out or search field plus the
  panning circle strip with edge fades, and Parade State, Contacts and `SettingsListChrome`
  (Users / Departments / Event Types) now render it too: a `.c2-pill-field` search box keeps
  `--c2-pill-field-min` (140px) and the strip's floor comes from pure `pillActionsMin`
  (`src/lib/ui/controlPill.ts`, tested — 36px circles → 128px, 44px → 152px, fewer when a page
  has fewer controls), so six Parade circles or three 44px list circles **pan** first and only
  then **wrap** to a second row, instead of crushing the day label to ~30px or the search box
  to a sliver. Because a wrapped pill is taller, the hardcoded 58/50/58px heights are gone:
  each page measures the pill with `useElementHeight` (callback ref — armed when the `Affix`
  portal mounts; reads `offsetHeight`, so a `display: none` pill reports 0) and publishes it to
  its own pad (`--c2-bottom-chrome-height`, the new `--c2-settings-pill-height` behind
  `.settings-pill-page-pad`, and Parade's attendance-bar offset). Second half: the
  hide-on-interaction chrome is the **calendar page alone** — `useChromeHide` stays on the
  dashboard's pill + FAB row (and the docked draft chip) and is dropped from Contacts, Parade
  State (pill + attendance bar) and the settings lists, whose pill is the only path to their
  search and actions; `advanceChromeHide`, the chrome-rect hit test and the pill's tap-through
  contract are unchanged. Docs: `dashboard-views.md` §1.1, `desktop-responsive.md`
  §1.5/§1.6/§1.13, `ui-ux-improvements.md` A8/A9, `AGENTS.md`.
- 1.413 **Contacts A–Z rail scrubs (press, hold, slide)**: the jump rail is the
  phone-Contacts index bar it always looked like. Press a letter, hold, and slide along the
  rail and the list follows the letter under the pointer — instant scroll per section (a
  smooth scroll per letter would queue and lag the finger), the active letter riding along,
  and the final letter announced on release. The mapping is pure (`railIndexFromPoint` /
  `railScrubEdgeDirection`, tested): live letter bands (honest while the rail is internally
  scrolled), clamping to the first/last letter on overshoot, and an edge band that
  auto-scrolls the rail when it is taller than the window, so no letter hides behind the
  `touch-action: none` that keeps drags from panning the page (and `user-select: none` from
  selecting letters). Taps are untouched — smooth jump + announcement; a scrub's trailing
  pointer click (`detail > 0`) is swallowed while keyboard clicks keep jumping, because the
  plumbing rides window pointer events, deliberately **not** pointer capture, which would
  retarget `pointerup` and kill the buttons' native click. Docs: `ui-ux-improvements.md` C2.
- 1.414 **KAH Status page aligned with its sibling report pages**: the page chrome catches
  up with Double Booking / My Events. The head block (title + Look ahead control) is the
  shared sticky-chrome recipe now — a `c2-glass-surface` block pinned under the app header
  while the cards scroll beneath, title-left / control-right from 40em and stacked below —
  with Double Booking's head CSS generalized to `.c2-report-head` (both pages ride it) and
  `loading.tsx` mirroring it. The overloaded subtitle (window + range + counts) becomes the
  window label with the admin-view hint folded in, and the result summary moves to a
  `role="status"` line above the cards ("2 breach periods in the next 1 month — 1 active,
  1 upcoming") — which also fixes the range change being silent for screen readers (the
  cards keep `live={false}`, so it announces exactly once). A failed look-ahead change keeps
  the last good window and shows the inline error + **Retry** strip (the Double Booking
  recipe) instead of a vanishing toast; the no-breach case is an actionable `EmptyState`
  (green check + Open calendar) instead of a bare dimmed line; card headings read
  "Alpha — 40% in country (needs 60%)"; roster chips cap through `capBadgeItems` so the
  "(You)" chip can never hide behind the cap; and a quiet advisory footnote ("never block
  event creation") matches the sibling pages. No data-layer change. Docs: `kah.md` §1.7,
  `ui-ux-improvements.md` D8.
- 1.415 **No more midnight leak — episode-first clash display**: the shared clash
  display core stops letting a midnight-aligned exclusive end (`00:00:00` — a PM
  half-day via `halfDayRange`, a whole-day event, or a 24:00 close) leak into the
  next civil day. `clashCoveredDayKeys` steps such an end back one day (so
  `clashDayBuckets` can no longer fabricate a phantom next-day bucket),
  `buildClashTimeline` renders no bar for a half-open window that does not touch the
  day (no 15-minute midnight stub), and labels read **Midnight** on the day the
  window ends — "8:00 PM – Midnight", "Sep 14, 8:00 PM – Sep 15, Midnight" — with
  legacy "12:00 AM – 11:59 PM" windows collapsing to "All day". Double Booking cards
  now head with the _episode_, not its first event: `clashEpisodeTimeLabel` reads
  "PM" / "AM – PM" for half-day groups and spans clock bounds otherwise, and
  `clashEpisodeDayKey` files a chain under the first day that genuinely holds two
  entries (a run colliding only from day 2 files under day 2). KAH breach cards say
  "down to X% in country (needs Y%)", name the worst day in the summary
  ("4 away · 7 in country · worst Mon 14 Sep" — new `worstDate` on the episode),
  read "Ongoing" / "…+" for runs clipped by the scan window, and the away chips
  carry an explanatory title. Display-only — the clash math was already half-open
  and correct; no schema or server-read change. Docs: `user-clashes.md` §1.8/§1.9,
  `event-clashes.md` §1.6/§1.7, `kah.md` §1.7, `ui-ux-improvements.md` D9/D10.
- 1.416 **Wizard trust pass + a merged, size-normalized detail modal**: the review step
  gains a **Notify participants** switch (default on, rendered only when the save adds
  participants via a tag-level `addedParticipantCount` diff) — `EventSaveOptions { notify }`
  on `createEvent`/`updateEvent` skips the push dispatch and records
  `notifications: "skipped"` in the audit row. The Timestamp step now **snaps** the
  opposite side instead of erroring on an out-of-order pair (`clampEventStart` mirrors
  `clampEventEnd`; half-day options snap too) with a one-line Collapse hint +
  `announce()`. The Remarks step splits into **Description** (the existing `title`
  field, honestly labelled) and a new **Remarks** field written as plain text into the
  Google event's notes above the Edit link (notes-block v3 — `withRemarks` /
  `parseEventRemarks`, round-trip-tested), each with a one-sentence helper; the Other
  settings step groups into `WizardSection` cards (Repeat / Pinned events / Editing &
  registration). The event detail modal merges Departments into one **Participants**
  list (self pinned, accent department chips, one cap + one "+N"), drops read-only
  chips to compact Badge size (36px now means tappable/removable — `PickerBadges
size="compact"`), and renames **Duplicate Event** / **Copy to Other Google
  Calendar**. No schema change. Docs: `event-lifecycle.md` §1.4/§1.4.1/§1.7/§1.12,
  `event-notifications.md` §1.1/§1.6/§1.9, `event-mutations.md` §1.4/§1.5/§1.8,
  `user-picker.md` §1.6, `user-guide.md`, `ui-ux-improvements.md` C7/D11/D12/D13.
- 1.417 **Remarks go read-side — details-modal link previews**: the details modal now
  renders a **Remarks** section whenever the organizer wrote one, through the shared
  `RichRemarks` component — pre-wrap text, URLs as shortened tappable links, and up to
  5 **preview cards** (title, host, description, image) fading in in the background.
  The pipeline (`src/lib/linkPreviews/`) is bounded and SSRF-gated: every URL, every
  redirect hop and every `og:image` passes `isSafePreviewUrl` (private/loopback/
  link-local/CGNAT/metadata IPv4 + IPv6, `.local`/`.internal`/`.onion` names,
  non-http(s) schemes); each fetch runs a 5 s timeout, ≤ 3 re-gated hops, a 256 KB
  read cap, `text/html` only; results cache per server instance (24 h, negatives 1 h)
  and per page load. `POST /api/link-preview` is a plain read route (never queues
  behind a save); failed or unsafe links simply stay plain links. Remarks storage is
  unchanged (plain text in the Google notes). Docs: `event-lifecycle.md`
  §1.7.5/§1.13/§1.15, `user-guide.md` §1.4.2, `ui-ux-improvements.md` D14.
- 1.418 **Details-modal sections tightened + shorter remarks helpers**: every labelled
  details-modal section (Location, Event Type, Owner, Participants/Registered, Remarks)
  now wraps its label and content in a local `DetailSection` (4px inner gap), so the
  dimmed label sits tight above its pills instead of floating a full 16px stack-gap
  away; the between-section rhythm is unchanged. The wizard's Description/Remarks
  helper lines drop their "Optional —" prefix (the fields are self-evidently
  optional). Pure structure + copy — no behavior change. Docs:
  `ui-ux-improvements.md` C8.
- 1.419 **Event wizard hardening (findings D15–D20)**: switching the event type or the
  registration toggle no longer destroys typed values — the clears in
  `handleEventTypeChange`/the registration switch are gone and `effectiveInviteeTags`/
  `effectiveFreeText` (`src/lib/events/effectiveFields.ts`, unit-tested) mirror
  `resolveEventFields` across the title preview, review rows, summary chips, notify diff
  and `valuesToPayload` (switching back restores the full draft); a Full/Half Day round
  trip restores the saved clock times. The participants rule moved early: leaving the
  step with zero tags (non-registration) blocks Next with an inline error + `announce()`,
  and Review always shows the row (red flag / "No registrants yet" / "—"). Review rows
  are tap-to-jump (`.c2-review-jump`, whole-row target; Organizer inert). The 44px floor
  is restored on the phone step strip (guided strip now renders the shared
  `.c2-wizard-guided-steps` row icon-only with 44px rows), the Steps menu trigger, "Add
  myself", the clash Retry and the registration-cap steppers. The offline line tells the
  truth ("minimize to keep your draft"; reload persistence tracked as D21, Tier 2), both
  bare empty states became shared `EmptyState`s (type step role-aware, admin action →
  Settings → Event Types), and the Remarks step is renamed **Details** (it holds
  Description + Remarks). Docs: `ui-ux-improvements.md` D15–D21, `event-lifecycle.md`
  §1.4/§1.4.1/§1.9.1, `accessibility.md` §1.9, `user-guide.md` §1.4.
- 1.420 **Event detail modal hardening (finding D22)**: the action row is now a sticky
  footer — the four action branches render inside `.c2-detail-footer`, pinned to the
  bottom of the modal's scrollport and riding the app-wide frosted surface
  (`.c2-glass-surface`), so long details (remarks + link previews, expanded
  participants) blur behind it as they scroll under instead of pushing
  Share/Edit/Delete/Register below the fold (the C6 disease, new cause). The modal
  body's bottom padding is zeroed and the footer's negative inline margins bleed the
  glass flush to the dialog's edges; Register / Open-in-calendar move to `lg` (44px).
  `RichRemarks` collapses to 6 lines + 2 preview cards behind a measured **Show more**
  toggle (resets per event). Docs: `ui-ux-improvements.md` D22, `event-lifecycle.md`
  §1.7.5/§1.12, `accessibility.md` §1.9, `user-guide.md` §1.4.2.
- 1.421 **Details-modal follow-up (D22 fix + copy)**: the **Show more** toggle was
  invisible — `scrollHeight` on a `-webkit-box` clamp under-reports on some builds, so
  the clip check never fired; `RichRemarks` now measures deterministically by lifting
  the clamp for one pre-paint height read (`useLayoutEffect`, invisible). The
  "Registration applies to this event only…" line is removed from both registration
  branches of the detail modal (the per-occurrence roster behavior is unchanged).
  Docs: `ui-ux-improvements.md` D22 addendum, `registration-events.md` §1.4.
- 1.422 **Details-modal Show more root-caused**: the toggle was invisible whenever the
  body chunk mounted inside the modal's opening transition — Mantine renders kept-mounted
  modal content with `display: none` until the transition leaves `exited` (two frames
  after open), so the one-shot clamp measurement compared 0 against 0 and never re-ran.
  `RichRemarks` now skips reads from a box without layout and re-measures through a
  `ResizeObserver` the moment the content appears (also on the xs→md resize and font
  reflows), resets `clipped` per event, and falls back to a ≥ 420-character guarantee so
  a long note always offers **Show more**. Docs: `ui-ux-improvements.md` D22 addendum.
- 1.423 **Review-step rows no longer left-shifted/clipped**: the tap-to-jump row box
  (`.c2-review-jump`) was `width: 100%; padding: 6px 8px; margin: -6px -8px` — with
  border-box that put the box 8px left of its column and 8px short on the right (the text
  column 16px narrow), and the left overhang was clipped by the wizard body's
  `overflow-x: hidden`. The row box is now its own class (`.c2-review-row`, shared by the
  inert Organizer row so labels stay aligned): 8px inner padding, no inline negative
  margin, vertical bleed kept, focus ring drawn at `outline-offset: -2px` so it is not
  clipped at the column edge. `.c2-clash-row` (the review step's clash advisory and the
  Double Booking page share it) gained the matching `width: calc(100% + 1rem)` so its
  hover box is symmetric inside the card's padding. Pure CSS/markup — no behavior, schema
  or payload change. Docs: `event-lifecycle.md` §1.4.1.
- 1.424 **URLs linkified correctly · external links open in a new tab · hrefs hardened**:
  the remarks linkifier (`src/lib/linkPreviews/extract.ts`) was rewritten around a
  candidate-trimming resolver. Fixed: comma-joined URLs became one bogus href
  (`https://a.com,https://b.com` → `https://a.com,https//b.com`), the rendered href
  dropped `#fragments` (wrong section), and prose glued to a URL's tail was
  percent-encoded into it (`…/a的东西`, `…/a's`) — the tail is now returned to the text
  while IDN hosts survive. Scheme-less hosts (`example.com/x`, `www.x.com`, `foo.sg/a`)
  linkify via a curated TLD list with an email/path/scheme-payload guard, so `e.g.`,
  `report.pdf` and `name@example.com` stay text. Fragments are kept for rendering and
  stripped for the preview key (two anchors on one page cost one card), and cards open
  the author's exact href. Only `http:`/`https:` can ever reach an `href`/`src`: the
  extractor rejects every other scheme (including `mailto:`/`data:`/`file:`/`blob:`/
  `javascript:`), the renderer re-checks with `isHttpUrl` (defense in depth), preview
  images are re-gated, and link display text drops bidi/zero-width controls. New shared
  `LinkifiedText` renderer + `EXTERNAL_LINK_PROPS` (`target="_blank"`,
  `rel="noopener noreferrer"`) applied to remarks links, preview cards, the details
  modal's Location row and every Google Calendar hand-off; Quick Links became real
  anchors instead of `window.open` (middle-click/context menu work). Existing
  `dangerouslySetInnerHTML` sites audited (motion CSS = constants; boot payload already
  escapes `<`/`>`/`&`/U+2028-9) — no new injection point. Docs:
  `event-lifecycle.md` §1.7.5, `quick-links.md` §1.4.
- 1.425 **Neon egress: compressed cache payloads · lazy dashboard tabs · organizer index**:
  the free-tier 5 GiB/month `public_network_transfer_bytes` cap, not Google quota, is the
  constraint (`neon-usage.md` §1.2.1). The Google month cache now stores a **brotli +
  base64url** payload (`google_event_cache.payload`, `br1:` tag, codec in
  `eventsCacheCodec.ts`) with the per-event `calendarId` dropped and empty fields omitted —
  measured ≈0.47× the legacy jsonb on an entropy-heavy synthetic month, better on real ones;
  `pinned_event_cache` uses the same codec. The legacy `events` column stays as a transition
  read fallback (rewritten on each refresh, no backfill; dropped in a later release).
  **Dashboard tabs are no longer preloaded as a strip**: the launch-time union read over
  every tab's calendars × months is gone, so only the active tab's previous/next month warms
  (`PRELOAD_MONTHS_AHEAD = 1`) and other tabs load on tap or on intent (hover/focus/press);
  `scope: "all"` on `/api/dashboard/preload` is the rollback.
  **My Events** gains an organizer index (`google_event_cache_creators`, written in the same
  transaction as the payload; `collectCreatorIds`), so a ±6/±12-month window fetches only
  the `(calendar, month)` rows that can contain the user's events and skips the
  adjacent-month prefetch. The KAH badge reads all its months in one batched cache call.
  Migration `0073`. Docs: `neon-usage.md` §1.2.1, `events-cache.md` §1.4.2–1.4.3,
  `event-history.md` §1.4.2, `pwa-offline.md` §1.18, `loading-transitions.md` §1.13.2,
  `dashboard-views.md` §1.6, `AGENTS.md` (dashboard bullet).
- 1.426 **Calendar view review → Month & Agenda retired**: a review of every renderer kind
  across screen sizes found the split view the weakest — below `lg` its Agenda half never
  rendered (the day modal already covered it), so it was a sixth renderer for a niche
  pairing. Decision: **retire `dual`**. Existing tabs, share tokens and `?view=dual` params
  coerce to **Month** via `resolveViewKind` + `LEGACY_VIEW_KINDS`
  (`src/lib/dashboardViews/views.ts`) — `view_type` is plain text, so no schema migration
  (optional tidy-up SQL in `dashboard-views.md` §1.9). `DualPaneView.tsx` +
  `src/lib/ui/dualSplit.ts` deleted; cookie v3.7 drops `dualSplit` (pass-through migration).
  Two more decisions from the review: the Agenda window becomes **14 days forward** from the
  anchor (chevrons/swipe still step one day), and tap-empty-to-create stays **Week (D)-only**
  (held). Remaining findings + the review register: `ui-ux-improvements.md` §1.14. Docs:
  `dashboard-views.md` §1.9, `ui-state.md` §1.5, `user-guide.md` §1.3, `AGENTS.md`.
- 1.427 **Lazy tab data loading · no not-loaded fade**: a dashboard tab no longer fetches
  its data on hover/focus/press. `prefetchTab` now only warms the tab's renderer chunk and
  `router.prefetch`es its route URL; the per-tab `/api/dashboard/load` intent read (and its
  `prefetchTargetForTab` helper) is gone, so **a tab's data is fetched only when it is
  tapped** — the active tab's period/adjacent-month warm is unchanged, as is the
  `scope: "all"` preload rollback. Because lazy tabs are now the normal state, the
  `not-loaded` tab state and `c2-tab-not-loaded` fade are removed: `tabLoadStates` returns
  only `fresh`/`loading`, and every tab surface (desktop strip, mobile view menu, compact
  desktop view trigger, All-views menu) renders solid with only the active read's amber
  spinner. Tests: `snapshot.test.ts` + `prefetch.test.ts` updated. Docs:
  `loading-transitions.md` §1.13.2/§1.15.1/§1.16/§1.17, `dashboard-views.md`,
  `pwa-offline.md` §1.18, `events-cache.md`, `neon-usage.md` §1.2.1,
  `ui-ux-improvements.md`, `AGENTS.md`.
- 1.428 **Month day-agenda modal: one scrollport**: tapping a Month day cell opened a dialog
  whose content scrolled **and** whose inner list scrolled (the list was capped at `84dvh`
  while header + "New event" footer + padding pushed past Mantine's `90dvh` content clamp,
  so both boxes scrolled and chained). The modal is now a fixed flex column
  (`styles.content` / `styles.header` / `styles.body` on its `MotionModal`) with the day list
  as the only scroller (`overflowY: auto`, `flex: 1 1 auto`, `minHeight: 0`); the dated header
  and the "New event" button stay pinned, desktop fills the dialog, phones keep the `56dvh`
  cap, and a short viewport flex-shrinks the list instead of double-scrolling. Swipe/tap,
  slide-in and grow-from-cell transitions unchanged. Docs: `desktop-responsive.md` §1.7,
  `dashboard-views.md` §1.5.

- 1.429 **Dashboard Users filter: stable option set (bugfix)**: the filter dialog's
  Users group listed only the **selected calendars'** users, while an applied
  `users` filter resolved against the whole roster. Changing Calendars therefore
  changed what the Users filter meant: people of a deselected department dropped
  out of the picker, an applied pick could keep filtering with no chip to remove
  (the header fell back to "All users"), and "every listed user selected" was
  normalised to _no filter_ — silently turning the filter off. The option list is
  now the **active roster + the acting user + the tab's applied picks**
  (`filterUsersFor` in `src/lib/dashboard/data.ts`, `keepUserIds` on
  `filterUserOptionIds`), independent of the Calendars filter, so a pick can never
  become invisible and only selecting every active user means "no filter". The
  search-group "all selected" test is now a **set** comparison against the group's
  option ids (`optionValues` in `resolveFilterApply.ts`, passed by `FilterModalBody`
  via `toApplyGroup`), so a stale id can never read as "All" and an orphan count
  can no longer clamp to "N of N". Parade State keeps its calendar-scoped roster
  but gains `keepUserIds` for the same invisible-chip fix. The filter dialog also
  refuses to open while a tab switch's data hasn't landed (`dataViewId` prop on
  `DashboardView`), so it can no longer edit the new tab with the previous tab's
  selections. Tests: 10 new/changed cases in `filterUserOptions.test.ts` +
  `resolveFilterApply.test.ts`. Docs: `dashboard-views.md` §1.2.

- 1.430 **KAH Status overhaul**: `/kah-status` is gated to KAH members and admins
  (non-members 404) and **every member sees every group** (own groups marked), not
  only their own. The page now leads with group cards — state pill, required %,
  today's in-country reading + meter, worst dip, and the **full roster** with each
  member's merged away stretches (`awaySpansByMember`) — followed by the collapsible
  `ClashCard` breach periods (away union + causing events). Look-ahead is
  **6 months by default / 1 year** (KAH's own set; My Events and Double Booking keep
  1/6/12), and the nav badge counts every group over that 6-month default.
  `KahStatusBadge` pins light-variant status text above 4.5:1 in both schemes. Docs:
  `kah.md` §1.7, `event-history.md` §1.4.3, `ui-ux-improvements.md` D23.

- 1.431 **Compact desktop chrome tier is viewport-stable (bugfix)**: the short-viewport
  trigger projected the _displayed month's_ 4–6 week rows, so February 2027 (the only
  four-row month between 2024 and 2032) projected a third chip and rendered the **full
  desktop chrome** on its own, then reverted in March — the whole tier (tab strip ↔
  navigator squircle, chip font, CTA sizing, `topChromeHeight`) flipped while paging
  months. The projection now lives in the pure, unit-tested
  `compactDesktopForHeight` (`src/lib/ui/dashboardChrome.ts`, with
  `WIDE_DESKTOP_CHROME_RESERVE_PX` / `MAX_MONTH_GRID_ROWS` / `COMPACT_CHROME_CHIP_CEILING`)
  and always assumes the **tightest six-row month**, so the tier is a pure function of
  the viewport height: monotone (never un-compacts a viewport that compacts today),
  immune to the optimistic/skeleton month and to tab switches. The per-cell chip count
  is unchanged — it stays the fitted-row legibility solve, so a six-row month on a short
  laptop shows one chip by geometry, not by a year rollover. Docs:
  `dashboard-views.md` §1.1/§1.8.1, `desktop-responsive.md` §1.4, `AGENTS.md`.

- 1.430.1 **KAH Status copy trim**: removed the head's group/member counts (subtitle is
  the window only), the "Your groups are marked" hint and the advisory footnote. The
  group card's `Needs X% · N active members · P breach periods` line and separate
  `Today: …` line collapsed into one `{current}% now · needs {minimum}%` badge (red
  below the requirement) over the existing in-country meter; `awayTodayCount` /
  `episodeCount` were dropped from `KahGroupRow` and the view builder, and the
  skeleton mirrors the trimmed card. Docs: `kah.md` §1.7, `ui-ux-improvements.md` D23.

- 1.430.2 **KAH Status: breaches integrated into each group card**: the page-level
  "Breach periods" section and the amber `ClashCard` are gone. Each card now carries
  its own breach preview — the shared `ClashMonthStrip` month strip over the window
  with breach days marked (busy months scroll to and focus the matching period row) —
  plus flat collapsible period rows (status, period, down-to %, away chips; expanding
  shows the causing events). `KahGroupRow` now carries `episodes` + `breachDayKeys`
  (top-level `episodes` removed; `breachDaysByGroup` is a pure, tested helper), the
  desktop group grid uses `align-items: stretch` so rows are equal height and the
  vertical gaps even, and the skeleton mirrors the integrated card. Docs: `kah.md`
  §1.7, `user-clashes.md` §1.8, `ui-ux-improvements.md` D23.

- 1.432 **Compact mobile report heads (KAH Status + Double Booking)**: the pinned head
  above the report cards measured **141.5px** on `/kah-status` and **205.8px** on
  `/double-booking` at phone widths — a fifth to a third of the viewport that never scrolls
  away. One shared recipe now: `.c2-report-chrome` owns the sticky frosted wrapper (compact
  `sm` block padding below `40em`, the page rhythm above; My Events adopts it too) and
  `.c2-report-head` is a single wrapping row — title block at zero flex basis with an ~8rem
  `min-width` floor on the left (line breaking follows the floor, so the subtitle wraps
  instead of pushing the controls down; `text-wrap: balance` evens the 320px break) and
  content-hugging controls right via `margin-left: auto`. Double Booking's scan-target
  control renders twice and band-switches in pure CSS (no `useMediaQuery` first-frame shift;
  the hidden copy is `display: none`, so it leaves the focus order and the a11y tree): the
  labelled `PickerField` stack at `40em`+, and one compact control below it — `PickerTrigger`
  labelled "Check someone" (44px tap floor) when self-scanning, or a name-only `PickerChip`
  whose label reopens the dialog and whose ✕ returns to self, so the department can never
  wrap the head. Inside a report head the range pill hugs its value and drops its leading
  calendar glyph on phones (`.c2-report-range .c2-range-trigger-icon`), which is what keeps
  both controls on one line at 320px. Both loading skeletons mirror the new head;
  `.c2-db-day`'s scroll clearance drops 13rem → 7.5rem to match. `PickerTrigger` gains
  optional `size`/`className`. Measured after: `/kah-status` 77.5px (99.2 at 320px),
  `/double-booking` 109.8px (69 with a target picked at 430px); `40em`+ unchanged. Docs:
  `user-clashes.md` §1.8, `kah.md` §1.7, `desktop-responsive.md` §1.11, `user-picker.md`
  §1.6, `ui-ux-improvements.md` C9.

- 1.433 **Five UI/UX streamline passes + a real heading outline**:
  - **Contacts / every control pill (A10)**: `.c2-pill-field` now claims the whole leftover
    line (`flex: 1 1 calc(100% − --c2-pill-actions-min − gap)`), so the mobile search box runs
    up to the action circles instead of the strip's right-anchored slack painting a gap
    between them. `--c2-pill-field-min` still drives line breaking, so the wrap contract and
    the calendar/Parade read-outs are untouched.
  - **Double Booking (C10)**: the scan target is **one control at every width** — a new
    `PickerFieldTrigger` (`src/components/PickerField.tsx`) in the `.c2-report-picker` slot,
    reading "Check someone" → `Name · Department` with a ✕ sibling back to the user's own
    schedule. The labelled `PickerField` stack, its phone-only compact twin and the pure-CSS
    band switch between them are deleted (`.c2-report-picker-stack` / `-compact` /
    `.c2-report-compact-trigger`), and the trigger + range menu now both render the extracted
    **`.c2-field-trigger`** base — the colour/shape mismatch was two control patterns in one
    row, not a sizing bug. The `40em`+ head centres against the now single-line control row.
  - **My Events (C11)**: the sticky bar is one `nowrap` row on phones (search `flex: 1 1 0` /
    `min-width: 0`, menu in `.c2-report-range`) instead of two pinned rows above the list.
  - **KAH Status (D24)**: every fact has one home — the summary line states scope only
    ("2 breach periods across 2 groups in the next 6 months."), the period rows drop the
    `X away · Y in country · worst <day>` tail (away chips moved outside the disclosure), and
    the card's **Breaches** heading is bare.
  - **Event search (C12)**: the modal's window is **whole months** end to end — From/To
    `MonthPickerInput`s bounded by each other and `SEARCH_MAX_RANGE_MONTHS` (24),
    `defaultSearchMonths` (last month → +3 months), `coerceSearchMonths`, and
    `monthStart`/`monthEnd` expanding only at the cache-read edge, with the caption naming the
    window in the pickers' own words (`monthRangeLabel`) and a dot on the trigger while it is
    non-default. `searchEvents(q, fromMonth, toMonth)` takes `YYYY-MM` keys; the day-level
    `coerceSearchRange` / `SEARCH_MAX_RANGE_DAYS` clamp is gone (a 24-month window can be 731
    days). New `src/components/EventSearchRangeFields.tsx`; 23 unit tests in
    `src/lib/events/searchRange.test.ts`.
  - **Headings (B7)**: `PageHeader` renders the page **`h1`** and the section labels below it
    are real headings — Contacts / Parade State / Double Booking / KAH Status / My Events had
    no document outline at all. KAH runs h1 → h2 Groups → h3 group card → h4 Breaches; Double
    Booking h1 → h2 day group.
    Docs: `event-search.md` §1.2/§1.5/§1.7/§1.9/§1.11/§1.12, `kah.md` §1.7, `user-clashes.md`
    §1.8, `user-picker.md` §1.6, `dashboard-views.md` §1.1, `desktop-responsive.md` §1.11,
    `event-history.md` §1.4, `accessibility.md` §1.10 (new) + §1.11, `ui-ux-improvements.md`
    A10/B7/C10–C12/D24 + C9 follow-up.

- 1.434 **Event-type migration range is month-granular, defaulting to Jun 2026**: the
  Migrate-events dialog's From/To are `MonthPickerInput`s (the same month vocabulary the
  search modal settled on in 1.433) instead of day pickers, opening at the hardcoded
  `MIGRATION_DEFAULT_FROM_MONTH` (`2026-06`) through the month two years ahead of today.
  A picked month is always migrated whole: `migrationMonthDays` expands the window to the
  1st → last civil day, so the chunk route, cursor, SGT year windows and audit row keep the
  day-granular `fromDate`/`toDate` contract untouched. `migrationMonthBounds` clamps the
  pickers to the existing hard bounds (`1970-01` … `now + 20y`) — Jun 2026 is only the
  **default**, so older stale references stay reachable — and each picker bounds the other,
  so a reversed window cannot be picked. Docs: `event-lifecycle.md` §1.10.1.

- 1.435 **Resource Usage ledger closes days — and Egress finally has data**: the lazy
  snapshot pass closed _today_ behind a 23:55 cutoff an office-hours app never reaches, so
  the ledger stayed empty forever. A lazy pass now closes **completed days only**:
  `pendingSnapshotDays` takes a `latestDay` (the pass caps at yesterday; the forced
  "Snapshot now" still closes through today), the default cutoff moves to **00:05**
  (migration `0075` re-points the column default and rewrites existing `23:55` rows), and
  the settings copy explains the first-activity-at/after-cutoff semantics end to end. The
  Egress bar had no writer at all: `src/lib/metrics/running.ts` buffers per-route request
  / error counts and serialized response bytes on the dashboard read routes
  (`/api/dashboard/load`, `/api/dashboard/preload`) and upserts them additively into
  `metrics_running` at most once a minute; the snapshot folds those counters into
  `metrics_day` when it closes the day. Also fixed: the protected shell crashed SSR on
  every page (`window.innerWidth` in the `AppShellShell` render body — now measured
  after mount), and the dev DB's migration ledger was missing the applied-but-unrecorded
  `0074` row, which failed every `db:migrate` (repaired in place). Docs: `neon-usage.md`
  §1.5 (new).

- 1.436 **Filter dialog is a two-level sheet (Users + Event Types stop being a puzzle)**: the
  shared filter dialog asked "which of these count?" in four mechanics with two opposite answers
  — Calendars' badge grid meant _all ticked = no filter_, Users' **Add → Edit** trigger opened a
  nested `UserSelectModal` where _nothing picked = no filter_, and Event Types hid behind a
  Show/Hide disclosure as folder chips whose selection state was a yellow border, with both
  groups labelled "All". It is now **one row per group naming what it currently does**
  (`All calendars` · `3 of 12 users` · `No event types` · `Default`) that drills into that
  group's whole option list as 44px checkbox rows (`SelectableRow`, the multi-select twin of
  `RadioCardGroup`), every section header carrying its own `n of m` + All/None pair; at `lg`+ the
  two levels sit side by side, Escape steps back a level before it closes the dialog, and focus
  returns to the row the user came from. The footer states the effective set once
  (`Showing: All calendars · 3 of 12 users · Event name "parade"`) and there is **no instructional
  copy**: the rows themselves say what an empty selection _means_ (grid **None** / search
  **Clear** / footer **Reset filters**). Unticking a grid group's last option now empties it
  instead of silently refusing. Pure presentation model in
  `src/lib/filters/filterDialogModel.ts` (27 tests); `describeFilterGroups` is gone with the
  5-chip strip it fed. Storage semantics, share tokens, per-tab scoping and the
  `FilterModalProps` API (five callers) are unchanged, and the wizard's type step and
  `UserSelectModal` keep the badge idiom. Docs: `dashboard-views.md` §1.2, `user-picker.md`
  §1.4/§1.6, `event-lifecycle.md` §1.10, `ui-ux-improvements.md` E7. **Browser-verified** on a
  production build in Chrome over raw CDP (DevTools MCP is not configured here) at 360/390/430
  and 1280px, light and dark, on the dashboard and the Audit Log consumer — a pass that moved the
  desktop dialog to `lg` (440px could not seat the side-by-side panel without truncating section
  names), disabled a no-op **Clear** on an already-empty search group, restored focus to the row
  after Escape, and replaced the measured 1.66:1 amber state word with `.c2-filter-state`
  (`accessibility.md` §1.7).

- 1.437 **Filter dialog's option lists are chips** (follow-up on 1.436, at the user's request —
  "this looks good, but I still like to see the chip layout for listing the calendars, users, and
  event types"): inside a group panel, every option is now a `SelectableBadge` — the app-wide 36px
  `--c2-chip-height` chip the picker pool and the wizard's type step already use, amber fill = in,
  `aria-pressed` carrying the state, `height: auto` so a long user name wraps inside its chip
  instead of truncating — under the same section headers with their `n of m` + All/Clear pair. A
  straight replacement with no flag: `SelectableRow.tsx` and `.c2-check-row` are deleted, so a
  picked option looks like a picked option everywhere in the app. Nothing else moved — the
  two-level sheet, the row state words, the counts, the `Showing:` line, the All/None/Clear/Reset
  vocabulary, storage semantics and `FilterModalProps` are exactly as 1.436 shipped, and the
  meaning of a selection is still said in words because a chip's fill is colour. The chip's 36px
  height sits under the 44px floor: the same exception every other chip surface in the app makes,
  now written down as `accessibility.md` §1.9.2. One visible tradeoff: a grid group at rest has
  every chip filled, so an unfiltered Calendars / Event Types panel reads as a wall of amber — the
  honest "all of these are in", and the same thing the chip idiom says in the picker pool.
  **Browser-verified** on a production build in Chrome over raw CDP (DevTools MCP is not
  configured here) at 360 and 1280px, light and dark: chips measure 36px in both schemes (amber
  `#FBC02D` + `accent-7` hairline + near-black text picked, tint + hairline unpicked), grid groups
  are `aria-pressed=true` at rest and one tap takes the footer to `4 of 5 event types`, Cancel →
  reopen resets the draft, Space toggles the focused chip whose accessible name is
  `User 1, selected`, and zero console errors. That pass also caught the scrolling panel columns
  clipping the focus ring at the dialog edge on a 360px phone — `.c2-filter-sheet__list/__detail`
  now carry `padding-inline`. Docs: `dashboard-views.md` §1.2, `user-picker.md` §1.4,
  `accessibility.md` §1.9.2, `ui-ux-improvements.md` E7.

- 1.438 **Filter dialog: a group's members hide behind its group chip** (follow-up, at the user's
  request — pointing at the wizard's type picker: "all events are hidden behind the group name. I
  want similar implemented here"): inside a panel, a **section that is a real group** now renders as
  **one chip** named after the group, carrying its `n of m` count, and its member chips live in the
  chip's popup — instead of every option spilling onto the panel. The mechanic was extracted, not
  re-implemented: `EventTypeGroupGrid`'s `GroupTile` became the shared
  `src/components/ChipPopover.tsx` (chip + chevron + `aria-expanded` + `zIndex=300` popup +
  `popoverTransitionProps(useMotion())` + open→first-chip / close→chip focus handoff), and both the
  wizard's folder tiles and the filter dialog's sections render through it. The dialog keeps its own
  skin (`.c2-filter-group-chip`) because a section there holds several picks: the count is printed in
  words (`Logistics 3 of 7`) with the fill language a selected chip uses as a glance-level aid, never
  as the only cue. **Which sections group** is the load-bearing rule — a department always (a
  department is its users' group name; no per-department flag exists), an event-type group only when
  the admin left it `collapsible` (`event_type_groups.collapsible`, the wizard's own flag, so
  `buildEventTypePickerSections`' inline/folder split is now the dialog's too), and **never** a panel
  with one section left — a search that narrows the list to one block lists its matches rather than
  hiding them. A section's All/Clear pair stays beside its chip so a whole department is still one
  tap. Two deliberate divergences from the wizard: the popup is **multi-select and stays open** while
  picking, and **Escape closes the popup without stepping the sheet back a level** — the latter
  needed `FilterModal` to be told a chip is open (`onChipOpenChange`), because Mantine routes Escape
  to the modal too; before that fix one Escape closed the popup _and_ popped the panel (found and
  fixed in the browser pass, not by reasoning). Unchanged: the draft/apply path, storage, share
  tokens, `FilterModalProps`, the level-1 rows, group All/None/Clear, the `Myself` quick action and
  the `Showing:` line. **Browser-verified** on a production build in Chrome over raw CDP (DevTools
  MCP is not configured here) at 360/390/1280px, light and dark, on the dashboard, the Audit Log
  consumer and the wizard's type step (the regression check): Users opens to 4 department chips
  (`Dep1, 0 of 2 selected`, no `aria-pressed`), a chip opens its popup (`Dep1 options`, focus lands
  on `User 1`), picking keeps it open and the chip moves to `1 of 2`, Escape closes the popup and
  leaves the panel, section All takes it to `2 of 2` / `2 of 6 users`, Event Types shows `Ungrouped`
  inline plus `Group 1` as a chip, the Audit Log shows `Dep1`/`Dep2`/`Other` chips, the wizard's tile
  still opens its popup with focus left on itself, and the run reported **zero console errors**.
  Docs: `dashboard-views.md` §1.2, `user-picker.md` §1.4, `event-lifecycle.md` §1.10,
  `ui-ux-improvements.md` E7.

- 1.439 **Filter dialog polish** (four field notes, all applied): **(1)** a section's **All/Clear
  moved inside its popup, pinned top-right** — `ChipPopover` gained an `actions` slot, so a panel row
  is now the group chip and nothing else (an inline section, which has no popup, keeps its pair in
  its header row). **(2)** The group chip **prints no count** — `sectionChipLabel` is gone; the count
  survives in `aria-label` (`"Dep1, 0 of 2 selected"`), in the panel header's state word and in the
  `Showing:` line, and the chip's fill still marks all-in vs partly-in. **(3)** **Nothing in the
  dialog focuses a text field by itself**: panel entry now lands on Back instead of the search box,
  which used to open the phone keyboard the moment Users was opened — tap-to-type search and the
  Event-name field are untouched. **(4)** **"Myself" is a chip** — the same `SelectableBadge` with a
  person glyph (`SelectableBadge` gained an optional `icon`), in the Users panel's header band —
  replacing the full-width `.c2-filter-quick` button, whose CSS rule is deleted. Also: the popup's
  open-focus now targets the first **option** chip rather than the All button it had started landing
  on. Unchanged: the draft/apply path, storage, share tokens, `FilterModalProps`, the level-1 rows,
  the group All/None/Clear pair, the vocabulary and the `Showing:` line. **Browser-verified** on a
  production build in Chrome over raw CDP (DevTools MCP is not configured here) at 390/1280px, light
  and dark, on the dashboard, the Audit Log consumer (as an admin — the page is admin-only) and the
  wizard's type step: group chips read `Dep1`/`Engineering`/`HR`/`Dep2` with the count only in
  `aria-label` and **one button per row**, each popup carries `All`/`Clear` at its top edge and
  clicking `All` takes the section to `2 of 2` / footer `2 of 6 users` while the popup stays open,
  Escape closes the popup and leaves the panel, `document.activeElement` is a BUTTON after opening
  the dialog and after entering a panel (never an input), the Myself chip renders at 36px with a
  glyph, toggles to `aria-label="Myself, selected"` and drives the footer to `1 of 6 users`, the Audit
  Log shows `Dep1`/`Dep2`/`Other` chips, and the run reported **zero console errors**. Docs:
  `dashboard-views.md` §1.2, `ui-ux-improvements.md` E7.

- 1.440 **Filter dialog: department chips in a grid, sub-departments labelled `Parent (Department)`**
  (two field notes): the panel's group chips lay out as a CSS grid (`.c2-filter-chip-grid`,
  `auto-fill minmax(min(100%, 9rem), 1fr)` — two columns at 390px and in the desktop panel) instead
  of one stair-stepped line per department, each chip filling its cell with a long label wrapping
  inside it; and a sub-department's chip reads `Parent (Department)` (`Dep1 (Engineering)`), taken
  from `PickerGroup.parentLabel`, which `buildUserGroups` fills from the nearest **shown** parent
  under the same acceptance rule `depth` uses. The qualifier replaces the depth indent for chips
  (`hierarchyIndent` now applies only to inline sections), `sectionChipText` renders it (and feeds
  the aria-label), and `groupPanelRuns` groups consecutive chip sections into one grid container so
  section order and inline sections are preserved; `ChipPopover` gained a `block` mode for the grid
  cells (the wizard's tiles stay content-width). Unchanged: the popup, the All/Clear placement, the
  Myself chip, the draft/apply path, storage and `FilterModalProps`. **Browser-verified** on a
  production build in Chrome over raw CDP (DevTools MCP is not configured here) at 390px and 1280px,
  light and dark, on the dashboard (staff session), the Audit Log consumer (admin session) and the
  wizard's type step (regression): the grid reports two equal columns with two chips on the first row
  at both widths, the chips read `Dep1` / `Dep1 (Engineering)` / `Dep1 (HR)` / `Dep2` with the count
  and qualifier in `aria-label` (`"Dep1 (Engineering), 0 of 1 selected"`), a child chip's popup still
  opens (`Engineering options`, All/Clear top-right, `User 4`), the Audit Log's grid shows
  `Dep1`/`Dep2`/`Other` (no qualifier for "Other"), the wizard's type tile still measures 98px
  (content-width, not stretched), and the run reported **zero console errors**. Docs:
  `dashboard-views.md` §1.2, `user-picker.md` §1.4, `ui-ux-improvements.md` E7.

- 1.441 **Filter dialog: chips take only the width they need** (correction of 1.440's equal-width
  cells): the chip run is again a plain `<Group gap={6} wrap="wrap">` — the app's chip-cloud idiom
  the picker pool and the wizard's type step already use — so each chip is sized by its own label
  and they pack left-to-right, wrapping. `.c2-filter-chip-grid` and `ChipPopover`'s `block` mode
  were deleted rather than left as dead options; everything else from 1.440 stands (the
  `Parent (Department)` labels, no depth indent for chips, the popup with All/Clear top-right, run
  grouping preserving section order, the Myself chip, the draft/apply path, storage and
  `FilterModalProps`). **Browser-verified** on a production build in Chrome over raw CDP (DevTools
  MCP is not configured here) at 390px and 1280px, light and dark, plus the wizard's type step as
  the regression check: measured chip widths at 390px are `Dep1` 73px, `Dep1 (Engineering)` 176px,
  `Dep1 (HR)` 106px, `Dep2` 73px inside a 319px panel — three distinct widths, two chips on the
  first row, no `.c2-filter-chip-grid` in the DOM — the chips still read `Parent (Department)`, a
  chip's popup still opens with All/Clear, the wizard's tile still measures 98px, and the run
  reported **zero console errors**. Docs: `dashboard-views.md` §1.2, `ui-ux-improvements.md` E7.

- 1.442 **Modal skeleton reveals resize once, never collapse first (bugfix)**: a kept-mounted
  dialog renders its content `display: none` for the opening frames (Mantine's Transition moves
  `exited → entering` two frames after `mounted` flips), so `CrossfadeSwap`'s one-shot skeleton-height
  read recorded 0 and locked the reveal at `height: 0` — the loading modal collapsed to its header,
  then expanded to the real content. The height is now observed with a `ResizeObserver` while the
  skeleton is up, un-measured (0) reads are ignored, and a missing skeleton / 0-high content skips the
  height animation instead of locking to nothing (new pure `swapHeight.ts`, unit-tested). Affects
  every `animateHeight` dialog — the event wizard, the Double Booking / KAH / `?event=` event detail
  and the cold event history. **Browser-verified** over raw CDP (DevTools MCP is not configured here)
  at 1280×1000 and 390×844 plus reduced motion: New event and Add department now reveal with one
  resize and no dip, the wizard's fixed-height skeleton continues straight into the form, and the
  reduced-motion path stays an instant swap. Docs: `loading-transitions.md` §1.6.1.

- 1.443 **Change-report convention recorded in `AGENTS.md`** (docs-only): the handover message
  that ends a task now has a fixed shape — outcome first; `## What changed` with one bold-led
  bullet per change, deletions named and what still stands from earlier phases; inline visual
  evidence with the tooling stated honestly; `## Verification` with real numbers, the
  measurement that proves the point and the regression deliberately re-checked; one
  docs/`APP_VERSION` line; then `## Handoff — you run these (I never touch git)` with the exact
  commands plus the schema note, and nothing after it. A docs-only change collapses the middle
  parts into one honest line. It is a shape, not a copy-paste template, and it defers to the
  git-workflow and visual-verification bullets rather than repeating them. No code, schema or
  `APP_VERSION` change.

- 1.444 **Filter dialog: level-1 only Event-name field, no row bar, no `Showing:` line** (three
  field notes, all subtraction): a new `showLevel1` (`openGroup === null || isDesktop`) now gates
  the free-text Event-name field exactly like the group rows, so on a phone drilling into
  Calendars/Users/Event Types takes the field away and the option list gets the whole dialog
  (`data-aside` follows it; `lg`+ keeps the field above both levels). The level-1 row's amber inset
  bar is gone — `.c2-filter-row[data-active]` (light + dark) and the row's `data-active` attribute
  deleted, because the subtitle already says the state and `data-open` keeps the "which panel"
  tint; the amber state _word_ stays. And the footer `Showing: …` line is removed, with
  `effectiveSetLine` and its 5 tests deleted rather than left unused, so the footer is Reset
  filters · Cancel · Apply. `hasActiveFilter` still drives Reset's disabled state, a typed term
  survives drill-in/Back, and storage/`FilterModalProps`/the chip vocabulary are unchanged.
  **Browser-verified** on a production build in Chrome over raw CDP (DevTools MCP is not configured
  here) at 390px and 1280px, light and dark, on the dashboard (staff session) plus the admin-only
  Users table dialog (no `textFilter`) as the second consumer: at 390px the level-1 field is
  present (`data-aside="true"`, input 319px) and **absent** in a panel (`data-aside` null, sheet
  127–175px = the panel), Back restores it holding `parade`, the footer is Reset filters / Cancel /
  Apply with no `Showing:` text and no `.c2-filter-result` in the DOM, every row computes
  `box-shadow: none` even with `data-active` forced back on (the rule is gone from the stylesheet,
  not just unused), and at 1280px the sheet is `192px 384px` with the field still above both
  levels; the Users table dialog has no aside at all and no empty row reserved when drilled in.
  Zero console errors. Docs: `dashboard-views.md` §1.2, `accessibility.md` §1.7/§1.9.2,
  `ui-ux-improvements.md` E7.

- 1.445 **Contacts rail: floating section indicator beside the A–Z pill** — the quick scrollbar now
  says what it is over. A frosted chip rides 8px left of the rail printing the **active section's
  label**: the letter on name sort, the **department name** on department sort — the case that needs
  it, because three departments sharing an initial collapse to one rail letter. It shows while
  scrubbing the rail and while scrolling the list, then fades 700 ms after the last poke
  (`RAIL_INDICATOR_HOLD_MS`), and it is `aria-hidden`: the letter already carries `aria-current` and
  jumps/scrubs are already announced. The chip cannot live inside the rail — `overflow-y: auto`
  clips both axes — so the rail moved into a non-clipping sticky wrapper (`.c2-contact-rail-wrap`,
  which took over the centring `top` and the `lg`+ override) that is the chip's containing block; its
  `100%` is the pill's _visible_ height, so `top: clamp(14px, …, calc(100% - 14px))` keeps the chip
  inside a collapsed pill for free on short viewports. The letter centre comes from a new pure
  `railIndicatorTopPx(i)` (17, 37, … 517) and the rail's own scroll from `--c2-rail-scroll`,
  published imperatively from a passive listener because the scrub edge-scroll writes `scrollTop`
  6px/frame and must not round-trip through React state. The measure now keys on the **section**
  (`{ railKey, label }`; `activeSectionKey` is key-agnostic and hands back whatever key it was given)
  and bails on identity, so a scroll inside one section re-arms the fade without re-rendering the
  list. Look is the app's floating-surface idiom: `--c2-glass-bg` + `--c2g-blur` +
  `--mantine-shadow-md` + hairline edge, brand-bold text via `light-dark(brand-7, brand-2)`,
  160 ms `--c2-ease-out` on opacity + `top`, `transition: none` under reduced motion (the override
  names `[data-visible="true"]` too — that rule is one specificity step above a bare class).
  **Browser-verified** in headless Edge over raw CDP (DevTools MCP is not configured here) at
  390×844, 360×780 and 1280×900, light and dark: chip centre exactly on the active letter
  (`centreDelta: 0`), 8px gap to the pill, inside the pill's box in every state — including 740×380
  landscape, where the rail collapses to a 50px pill and the chip clamps to its bottom edge;
  department sort prints `Legal Affairs` against a single `L`; a pointer-drag from C to M prints `M`
  at M; hidden with `opacity: 0` 950 ms after the last poke; `color: rgb(13, 71, 161)` light /
  `rgb(180, 201, 239)` dark; `transition: 0s` under emulated reduced motion; no rail and no chip
  below the 4-section floor (the 6-contact dev roster is the no-rail case); zero console errors.
  Docs: `ui-ux-improvements.md` C2.

- 1.446 **Filter dialog: Event-name is the last level-1 row, panel All/Clear reaches every
  section, step-back motion** — the free-text filter is now a **row** in the sheet's first level
  rather than a field spanning its top. `level1Entries` (pure, `filterDialogModel.ts`) returns the
  groups in caller order and the text entry **last**, so the rows read in the order the filters are
  **applied** — calendars → users → types → name — which is the fact the old top field
  contradicted (the projection narrows first and matches the name against what survived:
  `projectRangeEvents` → `filterEventsByText`, `src/lib/dashboard/data.ts:489-499`). A 1px hairline
  (`.c2-filter-sheet__rule`, gray-3 / dark-4) sits above it as the only new mark: no caption, no
  glyph, no copy, because nothing in this dialog explains itself. Tapping it drills into a panel
  with the same header recipe as a group panel (Back · name · state word) over the one field, and
  lands on **Back** like every other panel — the keyboard still never arrives by itself. Below `lg`
  the field used to vanish when a panel opened; now it is a row in the list that survives the
  drill. `textRowState` prints `All event name` / `“night duty”`, so the row says what the field
  does at a glance. **The panel's All/Clear now means the whole group.** `FilterGroupPanel` fed the
  pair's enablement from `groupRowState` — variant-aware, and for a search group an empty draft
  _means_ "All" — so at rest on Users **both** buttons were disabled and the pair looked dead
  exactly where "all users in all departments" is wanted. It now rides `groupDraftState`
  (variant-blind: what is actually ticked), the same question the write path answers;
  `allOptionValues` always covered every section, so one tap of All fills every department and the
  section popups' own pairs are unchanged. Accepted consequence (documented, not a bug): a search
  group filled to the last id applies as _no filter_, so the row keeps reading `All users` — the
  unlocked workflow is "fill everything, then untick a few". **Motion audit**: stepping back slides
  the list in from the left (`data-nav="back"` + `c2-filter-list-enter`, `--c2-dur-quick`
  `--c2-ease-out`, capped below 40em because at `lg`+ both levels are on screen and nothing moves),
  and chips fade their fill instead of snapping (`--c2-dur-micro` on background/border/color —
  Mantine 9's `Badge` has no `transition` prop). Accepted without animation: the `lg`+ grid-track
  snap (grid tracks are not interpolable 1↔2 and animating them is layout-triggering, `motion.md`
  §1.6), the field's ✕ appearing, and the row subtitle re-wording. Deleted rather than parked:
  `.c2-filter-sheet__aside` + `data-aside`, and the row-ref factory (rows take a React 19 `ref`
  prop now). **Browser-verified** in headless Edge over raw CDP (DevTools MCP is not configured
  here) at 390×844 and 1280×900, light and dark, plus emulated reduced motion: level 1 lists
  `Calendars · Users · Event Types · Event name` in that order with exactly **1** 1px rule
  (`rgb(222,226,230)` light / `rgb(66,66,66)` dark) immediately before the last row;
  `.c2-filter-sheet__aside` and `data-aside` absent and no `input` inside the list; the name panel
  focuses `Back to filters` (not the field) with the input 311px wide at 390 / 367px at 1280 and no
  All/Clear pair; typing `night duty` turns the state word `“night duty”` and reveals the ✕; Back
  writes `data-nav="back"` and the list computes `0.16s cubic-bezier(0.22, 1, 0.36, 1)
c2-filter-list-enter` at 390 and `none` at 1280 (`0s` under reduced motion); the Users panel at
  rest has **All enabled / Clear disabled** (the fix — both were disabled before) and one tap of All
  fills all four department chips and flips to All disabled / Clear enabled while the row still
  reads `All users`; Event Types at rest is unchanged (All disabled, None enabled, labelled `None`);
  chips compute `background-color, border-color, color` at `0.12s` (`all 0s` under reduced motion);
  the Users-table dialog (no text filter) still shows 2 rows with **0** rules; every dialog closed
  on Cancel with nothing applied; zero console errors. 46 unit tests cover the pure model
  (`level1Entries`, `textRowState`, `groupDraftState`).
  Docs: `dashboard-views.md` §1.2, `ui-ux-improvements.md` E7, `AGENTS.md` filter bullet.

- 1.447 **`/api/v1` — the UI/API parity surface (test-only)**: every user and admin capability is
  now reachable over HTTP, and nothing the interface cannot do is reachable that way. The point is
  **test validity**: an API wider than the UI is a route into the app's blind spots, where a test
  passes having produced a state no user could ever reach. Three rules make that checkable rather
  than aspirational — a route calls the **same `"use server"` action** the button calls (no service
  layer, so there is no second implementation to drift from the first), a caller signs in through
  NextAuth and sends the session cookie (**no API tokens**, so there is no privilege path the UI
  lacks), and every write also requires `x-cloudy2-api: 1` (the CSRF guard a cross-origin form
  cannot set; a missing header is a **401**, not a 403 — the caller has not yet said who it is).
  **44 capabilities** across events, roster, departments, event types and KAH groups, declared once
  in `src/lib/api/capabilities.ts` as data (id · method · path · guard · `uiRoute` · `action` ·
  note) and dispatched by one `handle()` (`src/lib/api/run.ts`); 25 route files under
  `src/app/api/v1/**` are one-line `handle(...)` calls. `capabilities.test.ts` walks the filesystem
  with the TypeScript compiler API and fails on either direction of the promise: every export of
  every `"use server"` module must be exposed or carry a written reason (`DEFERRED_ACTION` 50,
  `EXCLUDED_ACTION` 2, `NOT_AN_ACTION` 1 — the three lists live in
  `src/lib/api/action-decisions.ts`, split out so `capabilities.ts` stays the list of what
  the surface offers), and every `handle("…")` under `src/app/api/v1` must name
  a registered capability with a matching verb — so a new action can never be silently unreachable
  and an endpoint can never be silently UI-less. It also pins the registry's own shape and that
  every `uiRoute` names a `page.tsx` that exists. **The boundary is syntactic only**
  (`src/lib/api/inputs.ts`): shape, type, enum membership, id format — uniqueness, permissions,
  chronology and Google's opinions stay in the action, which is why **400** ("did you mean to send
  that?") and **422** ("should you have sent it?") are different diagnostics. `creatorId` is the one
  field no body may accept; `googleCalendarId` is never returned. Shapes that are easy to get wrong
  and are deliberate: `POST /departments/{id}/access/sync` is a POST because reading access
  reconciles Google ACLs — a GET that wrote would be the most misleading thing here; `PUT
/departments/order` requires `movedId` because the action audits only the dragged row; there is
  **no `GET /event-types/{id}`** because the UI has no detail screen; a create answers `{ok:true}`
  with no id, because that is all the action returns and the UI re-reads its list. **Gate**:
  `ENABLE_TEST_API === "1" && !K_SERVICE` (`src/lib/api/run-gate.ts`), checked as the first
  statement outside the `try`, answering **404** — never `NODE_ENV`, because Vercel builds the dev
  preview as a _production_ build, and `K_SERVICE` is the backstop a stray env var cannot clear.
  Writing the harness found two real defects: `ok()` built `{ok:true, ...body}` so a payload `ok`
  key could flip the envelope (fixed: flag written last), and `notify` was declared on the update
  spec only, so the create screen's own payload would have been refused with a 400 for an unknown
  field (fixed: it belongs to `EVENT_FORM_FIELDS`, since `EventForm` keeps one toggle for both save
  paths). `uniqueViolationResult` now stamps `code: "CONFLICT"` so `/api/v1` can answer 409 without
  a second error mapper. `tests/api/**` (`pnpm test:api`, `vitest.api.config.ts`) drives the real
  app — contract behaviours plus a full event-type round-trip, the one pure-Postgres resource, so a
  failed run orphans nothing in Google, and an `afterAll` deletes its rows so Postgres stays
  clean too; it is **not** in `pnpm test` or CI, because a suite needing
  a signed-in admin against a seeded database is a tool and making it a gate teaches the team to
  ignore a red build. Known gaps recorded so nobody "fixes" one by inventing an endpoint: no
  `DELETE /users/{id}`, no event-type (non-group) reorder, admin secrets stay env-managed, webhooks
  cannot be suppressed. Pre-existing bug reported, **not** fixed: `createDepartment` provisions the
  Google calendar before the DB transaction, so a failed create orphans a real calendar — noted on
  `departments.create` in the registry. No schema change. Docs: `docs/api-parity.md` (new),
  `AGENTS.md` parity bullet. The code review that followed found three things: three comment
  lines of `tests/api/eventTypes.test.ts` had landed **double-encoded** (an em dash decoded as
  Windows-1252 and re-encoded, twice over) with every gate green, because corruption only ever
  lives inside comments and strings — so `src/lib/sourceEncoding.test.ts` now fails on the byte
  signatures of a mis-decode across `src/**` and `tests/**`, and on its first run caught an older
  instance of the same defect shipping a mojibake em dash in a **user-facing** error string
  (`dashboardViews/actions.ts`); `readParams` narrowed its validated path params to
  `Record<string, string>` on the strength of a comment, which is now a runtime check behind a
  string-valued `opaqueString` rule; and the HTTP suite had no teardown, so a mid-suite failure
  left `API Group <run>` rows on the shared dev preview indefinitely.
- 1.448 **`pnpm demo:seed` — a fake-data generator that speaks only `/api/v1`**: a realistic dataset
  (departments → users → event types → KAH groups → events) built for testing by **creating, through
  the same surface the tests use**, never the database. `scripts/demo-data/plan.ts` is a pure, seeded,
  I/O-free builder — same seed, same plan — and it **validates its own output against the app's rules**
  (`validatePlan`: type↔datetime-option, flags↔`allowedLocations`, half-day AM/PM ordering, the weekly
  rule that a series must start on one of its own days, every participant resolvable) so a generator
  bug is a stack trace at once rather than a 422 nine hundred writes into a forty-minute run. Two of
  those rules were only findable in source: `validateRecurrence` refuses a weekly repeat whose start
  weekday is not selected, and `resolveTargets` does **not** copy the organizer's own department unless
  they are among the tagged people — so every event tags its organizer. `api.ts` is the transport
  (retry with backoff on 429/5xx, sessions per organizer) and carries **no delete method at all**, by
  design: the run is create-only, the surface has no delete-user capability, and the tool that writes
  the dataset must not be the one that could undo it. `seed.ts` stages the work — preflight (gate
  probe, versions, existing counts) → reference data, idempotent by identity → **twelve canary events,
  one per flavour, each read back from `GET /events` and checked** → then a stop, a table, and the
  bulk pass only on `--yes`. Events are created **as the fake users** (staff login), because the
  organizer is always the acting session user and there is no "on behalf of". Every id lands in
  `.scratch/demo-data/manifest.json` as it arrives — the inventory of the run and what `--resume`
  skips. `tests/api/helpers.ts` gains `loginStaff(phone, keyword)`, additive. **The run also proved
  a platform fact worth knowing**: the reference reads ride `cachedConfig` — 60 s, **per serverless
  instance**, and an invalidation clears only the instance that served the write — so a read issued
  straight after a create legitimately answers with the pre-create list. The seeder waits the window
  out (`retryUntil`) instead of re-issuing the create, which for a department would have meant a
  second real Google calendar. A second platform fact came out of the bulk pass: Google writes on the
  preview **403 intermittently under concurrency** — ~1 write in 6 at two streams — and the surface
  folds that into a `422 VALIDATION "Google Calendar access denied"`, indistinguishable to a caller
  from a refusal of the body. The transport now backs off on those two Google sentences specifically
  (never on a real validation failure), which turns every one of them into a retry; the refusals the
  summary prints are the current run's, not the manifest's history. No schema change.
- 1.449 **The dataset has a theme, and `pnpm demo:relabel` renames what was already written**: the
  first pass read like a fixture — `Demo Ops · North · Shift A`, people called `D042`, and events
  titled `Range · D042`, which is a word separator wearing a name. `plan.ts` now builds a
  **Singapore combined-arms formation HQ**: `J3`/`J4`/`J6`/`MED`/`TRN`/`TC`/`QM`/`PERS` with sub-units
  and troops beneath them, 200 people drawn from twenty surnames against twenty given names **at a
  stride** so every name is distinct — shortnames are `TAN` + given initials, which collide exactly
  once in two hundred (`YEOKW` twice) and take a digit, because `users.shortname` is unique-indexed
  and a generator that cannot express a legal roster is a generator that stops mid-run, event types called
  `Annual Leave` / `In-Camp Duty` / `Field Camp` / `Registration`, and titles from a curated pool per
  flavour — `Ops Sync`, `Range Coord`, `KAH Muster`, `Overseas Train 1` — never a template with a
  person's id in it. Clash groups cycle **one title per slot** and the ten pinned events are ten
  distinct titles, because both are surfaces that show the same list side by side. The generator
  cannot emit the old vocabulary again: `validatePlan` now refuses any name matching
  `/demo|canary|\bslot\b|D\d{3}/i` (emails deliberately excluded — see below).
  Renaming the ~1 200 rows already in the preview is `scripts/demo-data/relabel.ts`, **dry run by
  default** and journalled to `.scratch/demo-data/relabel.json` by row id, so a re-run skips what it
  did — the journal stores the name a row was _given_, which is what makes a rerun a
  no-op; the old name is kept nowhere, so a rename is undone only by naming it back. It sends only the settings page's
  own `PUT`, echoing every field the live row carries — these endpoints have no partial update, so an
  omitted field is a cleared one. Order is load-bearing: departments before users (the manifest is
  keyed by name), type groups before types (a `groupId` would ungroup the type), types → **wait the
  60 s `cachedConfig` window** → migration (a chunk landing on a warm instance would resolve the
  _old_ name and write it back), migration before titles (the summary is re-rendered from the notes
  block), users before events (the events phase signs in as the organizer). Event copies are
  **read-modify-write, not plan replays**: a person who registered themselves lives in the same
  `inviteeUserIds` list the wizard edits, so re-saving the create-time roster would unregister them.
  Phones and emails are echoed **verbatim** — the login is the phone and the department ACLs are keyed
  to the address, so `d042@demo.test` stays; the theme is in what rows are _called_, not in how anyone
  signs in. Hand-made rows from earlier browser passes are folded in by name (`Dep1` → `J2`,
  `User 3` → `Loh Mei Foong`), and anything the tables do not recognise is printed and left alone
  rather than guessed at. `--limit N` runs a copy canary before the bulk pass. **Nothing in this pass
  deletes**, and `api.ts` still has no delete method — it gained `put`, documented as the narrow update
  an admin screen already makes. A final **leftovers** phase walks every calendar and renames
  the copies the inventory never recorded — a create that retried a Google write which had in fact
  landed left ~100 of them, still wearing `Range · D016` — naming each from its own address so the
  choice is reproducible, and from pools whose members match none of the fingerprints, so the rule is
  a fixed point: the first table mapped `Range · D016` to `Range Recce`, which still began the way a
  fixture does, and the next pass renamed it again. Two copies titled `(no title)` tag nobody, and the
  write path requires a participant, so they stay as they are and the pass says so. No schema change.
- 1.450 **Manage views merged onto the view lists — the modal is gone**: the gear beside the tab strip
  and its dialog (`EditViewsModal` + `EditViewsModalBody`, deleted rather than parked) are replaced by
  the affordances living **on the lists themselves**. Each desktop strip tab carries a hover/focus-revealed
  **drag handle** + **⋮ menu** (Share/Edit/Delete) as siblings of the tab button inside a
  `role="presentation"` wrapper (`.c2-view-tab` / `.c2-tab-affordance`, opacity-only reveal so nothing
  reflows; always visible on `pointer: coarse`), and the trailing chevron — the mobile pill's view button
  and the compact navigator trigger — all open the **same view-list popover** (`ViewListPopover`):
  sortable 44px rows, load spinner / active tick + accent bar, per-row ⋮, Add-view row at the bottom.
  One engine behind both lists: `ViewActions.tsx` owns the single `useReorderRows` instance (drag-only,
  persists `reorderDashboardViews`) + the Edit/Share/Delete state and rules, `ViewActionDialogs.tsx`
  re-hosts the three dialogs verbatim (name + type grid + Edit filters… + Share view…, delete confirm),
  and the popover closes itself before a ⋮ dialog opens. Reorder stays drag-only; the keyboard path is
  the shared `DragHandle` + dnd-kit KeyboardSensor. Deviation from the plan: the dialogs are **static**
  imports, so `preloadEditViewsBody`/`warmEditViewsChunk` are deleted and `@dnd-kit/react` now rides the
  dashboard chunk — every stored-view account renders the affordances, so splitting it off would only
  add a fetch to a path everyone takes. An account with **no** stored views keeps zero management
  affordances (the synthetic default tab has nothing to manage). One Mantine v9 gotcha worth remembering:
  a **controlled** `Popover` gets no toggle `onClick` on its `Popover.Target` (only uncontrolled ones
  do), so `ViewListPopover` clones its target with a merged handler. No schema change.
- 1.451 **Event history modal: a centered dialog at every width — the last `fullScreen` is gone**:
  tapping a My Events row opened a viewport-filling sheet below `lg`, which is exactly what
  [docs/desktop-responsive.md](docs/desktop-responsive.md) §1.7 says no modal may be; the rule and the
  code had drifted since 1.396 rebuilt that dialog as a sheet to kill a `ScrollArea`-inside-a-modal
  double-scroll. `EventHistoryModal` now passes `centered` + `size="lg"` at every width and no
  `fullScreen`: Mantine's own `max-width: 100%` inside the 5vw inline offset resolves 620px to
  **90vw with equal gutters** on phones, and its 90dvh content clamp plus the content scroller keep the
  trail to **one scroller under the sticky header**, so the double scroll does not return. The
  zoom-from-the-tapped-row transition is now unconditional — below `lg` there is a content width to
  shrink into, and `modalContentWidth` is the same `min(620px, 90vw)` Mantine resolves the size to, so
  the exit collapses to the box actually on screen; the post-delete caller, which passes no rect, keeps
  its plain centred pop. No new CSS, no size steps, no `useModalZoom` spec — one size, and
  `fullScreen` no longer appears in `src/`. Docs: [`event-history.md`](docs/event-history.md) §1.3,
  [`desktop-responsive.md`](docs/desktop-responsive.md) §1.7. No schema change.
- 1.452 **Unified confirmations: the Toast Notification** — the app's two confirmation surfaces (the
  bespoke action pill for an outcome with a follow-up, a green/yellow Mantine toast for one without)
  are now **one surface**: `showToastNotification()` (`src/components/ToastNotification.tsx`, rules in
  the pure `src/lib/ui/toastModel.ts`) is a bottom-floating two-tone pill — a button carrying the one
  follow-up tap, or a plain inert read whose taps fall through to the chrome underneath — and every
  success/partial-success confirmation in the app
  (36 call sites + the shared `submitCrudForm`) goes through it. The copy **wraps instead of
  truncating**, at the full viewport width rather than half of it on a phone. The boundary is now **outcome →
  Toast Notification, interruption (red errors, validation, pre-flight advisories) → Mantine toast**.
  `savedEventToastVariant` is retired **by deletion** (column dropped in `0076`, all four variants
  gone; `motionProfile` is the only live flag), `ActionPill.tsx` is deleted rather than parked, and
  the surface reports through the app's one polite live region instead of adding a second.
  Design: [`toast-notification.md`](docs/toast-notification.md). Schema change: yes.
- 1.453 **Desktop calendar chrome: one row instead of two, behind the `desktopChrome` flag** — the
  `lg`+ box used to pin a view-strip row above the date row; the view rail now sits **in the same row**
  as the period label and controls (rail · divider · label · Today · `‹ ›` · New event · Quick links ·
  filter · date), so the chrome box drops from ~104px to ~50px and the grid gains the row. The rail is
  the row's **only flexible element** (`flex: 1 100 auto`, floor 168px — the shrink weight keeps a
  tight row out of the rail instead of spreading it across the row) and pans behind the shared
  `RailEdgeControl` edge fades — the same idiom as the bottom nav and the Settings tabs — with the ⌄
  view list outside the scroller (the rail passes the shared control a plateau fade, so the hint
  never prints on top of a clipped tab label); the period label truncates next (`lineClamp={1}`,
  floor 128px), so
  **no control loses its label and nothing to the right moves**. The old two-row wide chrome is
  **deleted, not parked**: the flag chooses `rail` (default) or `compact`, the existing navigator
  squircle, which is also the fallback wherever a rail has no room — below 800px always, otherwise
  whenever the row element's own measured `offsetWidth` is under `RAIL_MIN_ROW_PX` (840), measured and
  never viewport-derived so the user-collapsible sidebar counts and swapping shapes cannot change the
  number. Width-driven only, like `isNarrowDesktop`, so it cannot flip as months are paged; the
  short-viewport trigger (`compactDesktopForHeight` / `src/lib/ui/dashboardChrome.ts` + its 7 tests) is
  **deleted, not parked**, and the Today-pill container query moved 720 → 940px of row. The row's
  `ResizeObserver` is owned by a **callback ref**, not by the measurement effect, because the row
  mounts with the chrome rather than with the view: a one-shot `observe(ref.current)` bound to nothing
  while the skeleton was still up and left a 1920px desktop showing the navigator until an unrelated
  element resized.
  `DASHBOARD_SNAPSHOT_VERSION` 11 → 12. Design: [`dashboard-views.md`](docs/dashboard-views.md) §1.1,
  [`desktop-responsive.md`](docs/desktop-responsive.md) §1.4, [`feature-flags.md`](docs/feature-flags.md).
  Schema change: yes.

- 1.454 **The desktop sidebar got its anatomy back** — the 240px column was widths without
  structure: a flat `Stack` of default Mantine `NavLink`s with no identity, no grouping, no
  search entry, no scroller, no `<nav>` label, and an active state carried by a tint alone
  (WCAG 1.4.1 colour-only). It is now a **six-zone column** owned by
  `src/components/ShellSidebar/` (`SidebarNav` + `SidebarBrand` + `SidebarSearchTrigger` +
  `SidebarItem`/`SidebarAction`, `UserMenu variant="sidebar"`): brand row, search trigger
  printing the platform's `⌘K`/`Ctrl K`, **grouped nav** (`Workspace` = Calendar / Parade
  State / Contacts, `My work` = Double Booking / My Events / KAH Status, split by the pure
  unit-tested `src/lib/ui/sidebarNav.ts` and mirroring the Settings tab strip's labelled
  groups), a utility cluster (Guide + Settings) split off by a hairline, and an account row
  carrying the collapse toggle. Only the groups scroll — brand, search, utility and account
  stay pinned, so a short window never clips a destination. The active row is **three**
  signals (tint + semibold + a 3px accent bar) and focus is a ring drawn outside the fill,
  never a fill; the toggle is labelled (`Collapse sidebar (Ctrl+B)` + `aria-expanded`) and
  the shell binds `mod+B`; the rail prints the same tree (labels leave the DOM, names arrive
  on right-side tooltips, groups survive as hairline-split clusters, and the first cluster
  keeps a half-rem gap under the search box — it measured 0px, so the active tile touched
  the search field once the expanded column's group label was gone). `RailNavButton` and the
  four-`NavLink` list are **deleted, not parked**; every row now reports through `PendingDim`
  and the shared activity bar. Measured in the browser: active label 9.71:1 light / 8.03:1
  dark, group labels and the account role moved off `dimmed` (3.32:1 on white) to
  `gray-7`/`dark-1` (8.18:1 / 8.06:1). Docs: [`desktop-responsive.md`](docs/desktop-responsive.md)
  §1.2, [`accessibility.md`](docs/accessibility.md) §1.7, [`ui-ux-improvements.md`](docs/ui-ux-improvements.md)
  §1.6.13 (C13). No schema change.
- 1.455 **Rail tabs are only as wide as their names — and the wheel now pans the rail**: the desktop
  view rail reserved **60px per tab** for two hover-revealed controls nobody can see at rest (a 28px
  drag handle + a 28px ⋮ menu, both in the flow, plus their 2px gaps), so "Month" measured ~166px for
  a 43px word and the five-view fixture's strip measured **1145px**. Both are now **overlays**:
  absolutely positioned and centred on the tab's own edges (−14px / +14px from the item box), so they
  straddle the tab's Mantine padding — the 16px per side _is_ the parking space that keeps a revealed
  chip off the icon and the name, and the CSS comment says not to tighten it. Per-tab overhead drops
  **120 → 58px** (icon 18 + gap 10 + padding 32) and the fixture to **805px**; measured
  `overLabel`/`overIcon` are `false` for all five tabs in both hover states. At rest the chips are
  `pointer-events: none` as well as invisible, so a chip parked on the neighbour's padding can never
  swallow a tap meant for that neighbour's tab — measured by `elementFromPoint` at the chip's centre:
  the tab button at rest, the chip while hovered. The scroller gains 14px inline padding (the first
  tab's handle is no longer clipped, and the last tab's ⋮ adds nothing to `scrollWidth` — no phantom
  pan for `useScrollEdges` to report), and the Add-view button's margin goes 4 → 14px to give that ⋮
  a berth. Touch keeps the in-flow reserved layout: there is no hover to reveal the chips, and a
  permanently-live overlay would be exactly the invisible target on someone else's tile that the
  bottom nav's chevron avoids. Also new: [`wheelPan.ts`](src/lib/ui/wheelPan.ts) — a vertical mouse
  wheel **pans the rail** instead of scrolling the calendar under it, through a non-passive native
  listener (React's `onWheel` is passive, so `preventDefault` there is ignored) and a pure
  `resolveWheelPan` that refuses zoom gestures (ctrl/⌘), leaves horizontal-dominant wheels to the
  browser so trackpad inertia survives, scales line/page deltas, and hands the event back at either
  end so the page scrolls. Measured: 0 → 120 → 240px per notch, ctrl+wheel a no-op, `window.scrollY`
  0 throughout, and at the end (368 = max) the wheel leaves `scrollLeft` at 368. Docs:
  [`dashboard-views.md`](docs/dashboard-views.md) §1.1, [`desktop-responsive.md`](docs/desktop-responsive.md)
  §1.4, [`AGENTS.md`](AGENTS.md). No schema change.

- 1.456 **The sidebar got slim, search went back to the header, and the `desktopChrome` flag
  started working** — three removals and one real bug.
  **(1)** The column is now **three zones, all of them destinations** (grouped nav ·
  Settings · account row): the brand row (`SidebarBrand`) and its `/icon.svg` + wordmark are
  **deleted, not parked** — the shell has no desktop identity, and `/login`, the launch shell
  and `WaitOverlay` keep the mark — along with `.c2-side-brand*` and `.c2-side__top`. The
  column's 8px padding is now the whole top edge, so the rail's clusters start where the
  expanded column's first label does.
  **(2)** The in-app **Guide is deleted, not parked** (the admin judged it not useful):
  `GuideSheet.tsx`, `src/lib/help/` (content module + its tests), the profile-menu row and
  divider, the sidebar's `SidebarAction` row, and the `SidebarAction` export itself. Nothing
  replaced it; `docs/user-guide.md` stays the reference. The utility zone now holds Settings
  alone and **renders nothing when empty**, so a non-admin's column is nav + account with no
  orphaned hairline (its list is labelled "Settings", not "Help and settings").
  **(3)** Search went **back to the header's top right** on **every route** at `lg`
  (`{isDashboard && …}` gate removed, so `searchButtonRef` is always mounted and ⌘/Ctrl-K now
  zooms from it everywhere); `SidebarSearchTrigger.tsx` deleted. Below `lg` the calendar's
  control pill keeps its circle.
  **(4)** The account row stopped printing the break-glass root's name twice
  ("Admin / Admin"): the role line is suppressed when it merely repeats the display name, in
  the row and in the menu's profile block. Real users keep `Name / Admin · phone`.
  **(5)** The reported **"desktopChrome flag does nothing"** was a real server-side bug, not a
  client one: `/api/dashboard/load` answered from its own copy of the 60s config cache because
  `next dev` can instantiate `src/lib/cache.ts` more than once (server-action graph vs
  route-handler graph), so `invalidateConfigCache` on the write cleared a `Map` the read never
  touched — flips landed one change late. The TTL maps now live on `globalThis`
  (`__c2TtlCache`), which fixes every cached config read, not just flags. The save also clears
  the device dashboard snapshots and fires `cloudy2:prefs-changed` (the D5 handoff), and the
  flag's own description now states the measured truth: the rail needs an 840px row (≈1120px
  window with the sidebar expanded) and below 800px the compact row renders either way.
  Verified end-to-end: four alternating flips, each payload and rendered row matching
  (`/api/dashboard/load` → `.c2-rail-row` / `.c2-compact-cluster`). Docs:
  [`desktop-responsive.md`](docs/desktop-responsive.md) §1.2, [`event-search.md`](docs/event-search.md),
  [`feature-flags.md`](docs/feature-flags.md), [`user-guide.md`](docs/user-guide.md),
  [`dashboard-views.md`](docs/dashboard-views.md), [`ui-ux-improvements.md`](docs/ui-ux-improvements.md)
  (D2 removed, C13 follow-up), [`AGENTS.md`](AGENTS.md). No schema change.

- 1.457 **The collapse toggle left the account row and floats at the column's centre** — the
  admin asked for the sidebar's expand/collapse control to move from the bottom to the middle
  of the bar, centrally aligned. It is now a **36px disc absolutely positioned at
  `top: 50%; left: 50%` of `.c2-side`** — dead centre in both the 240px column and the 64px
  rail, and `left: 50%` re-centres it every frame while the width animates (no JS). It is a
  direct child of the column between the nav and the utility row, so tab order is
  nav → toggle → Settings → account, and the `Tooltip` moved from `top` to `right` (the rail
  items' idiom). Because the control is about the column, not a destination, it belongs to no
  zone — and because on a short window the nav list reaches the middle, the disc wears its
  **own opaque surface, border and shadow** (white / dark-7 + `default-border` + a scheme-
  tuned shadow) instead of the old transparent hover square: it floats _above_ rows that
  scroll beneath it, an accepted trade-off the admin chose. The footer is now the account row
  alone (the rail's column-stack rule deleted; the account control sizes itself — `width:
100%` expanded, 40px + `margin-inline: auto` in the rail). `aria-label`/`aria-expanded`/
  `mod+B`/cookie persistence unchanged. Docs: [`desktop-responsive.md`](desktop-responsive.md)
  §1.2, [`ui-ux-improvements.md`](docs/ui-ux-improvements.md) (C13 follow-up). No schema change.

- 1.458 **Page zoom became the app's own control in the profile menu** — the browser's
  magnification has been off app-wide since the pinch-zoom policy (accessibility §1.8), and
  an **installed PWA** has no browser menu to reach `Ctrl`+`+` from either, so a low-vision
  user on a phone had no text-resize path at all. The profile menu grows a **Page zoom**
  row under the theme rows — the word **Zoom**, the live percentage beside it and a zoom-out /
  zoom-in pair, all in the height of one menu item (36px against a 35px item). The number is the
  read-out and, once zoomed, the reset; clicks inside never close the menu, so it updates under the thumb. The level rides the **viewport meta's `initial-scale`**, never
  CSS `zoom`: the browser's own zoom reflows the layout viewport and media queries, so
  `100dvh`, the measured control pill and every grid keep agreeing, where CSS `zoom`
  pre-multiplies used values only and leaves `getBoundingClientRect` disagreeing with
  `offsetWidth`/`getComputedStyle`. Fixed ladder 80–200% (`src/lib/ui/pageZoom.ts`, clamped
  to the nearest rung on read), stored as `pageZoom` in the device cookie (v3.8 — dropped on
  sign-out, like `sidebarCollapsed`), and applied **before the first layout** by an inline
  script in the root layout plus the same copy in the launch shell, `offline.html` and the
  SW's inline offline document, so a cold start never paints one frame at 100%. Measured in Chrome 158: the app
  document carries **two** viewport metas — Next's stream plus one React's metadata
  renderer appends during hydration — and the engine merges them in document order, so the
  **last** wins; rewriting only the first painted the level and then silently reverted, which
  is why every copy rewrites all of them and the head script watches `<head>` for late
  arrivals.
  `user-scalable`/`maximum-scale` stay banned. Docs:
  [`accessibility.md`](docs/accessibility.md) §1.8.1/§1.8.2,
  [`ui-state.md`](docs/ui-state.md) §1.5.2, [`pwa-offline.md`](docs/pwa-offline.md) §1.9. No
  schema change.

- 1.459 **The collapse handle moved from the column's centre onto the divider** — the admin
  saw the 1.457 disc in place and rejected the one thing it cost: on a short window it sat
  over a nav row. It is now a **drawer handle centred on the seam itself** — `right: 0;
transform: translate(50%, -50%)` against `.c2-side`, so the 36px disc straddles the
  navbar's own border, half over the column and half over the content, at mid-height, and
  **rides the divider every frame** while the width animates 240 → 64 (no JS). Nothing had
  to be unhidden — Mantine's AppShell navbar sets no `overflow`, and its z-index already
  paints the handle above the main content — but one thing had to be **hidden**: below `lg`
  the parked navbar would otherwise show the handle as a sliver at the screen's left edge
  (it hangs 18px past that edge), so the control now appears only with the column
  (`display: none` → `grid` at `40em`; the mobile shot is byte-identical to before). The opaque surface, border and shadow stay —
  the handle now floats over the content's left edge instead of over the list — and
  centred on the seam it never covers a nav row again. DOM, tab order, `aria-label`/
  `aria-expanded`, `mod+B` and cookie persistence are exactly as 1.457 left them. Docs:
  [`desktop-responsive.md`](desktop-responsive.md) §1.2,
  [`ui-ux-improvements.md`](docs/ui-ux-improvements.md) (C13 follow-up). No schema change.

- 1.460 **Month chips drop to 11px — one size at every tier** — the month grid's in-cell chips had
  been forced to the day number's 14px at ≥800px, and the cost showed: the chips outshouted the
  dates they sit under, so the grid scanned as a list of titles instead of a calendar. They now
  render at the app's dense-grid chip size — **11px**, the floor for meaningful text (backlog B3)
  — on phones and desktops alike, through a new `--c2-grid-chip-fz` token in `globals.css`, and the
  day number deliberately stays 14px so the date remains the cell's anchor. The
  `c2-month-grid--full-desktop` modifier and its `@media (min-width: 50em)` belt-and-braces floor
  are **deleted, not parked**: the theme's `c2-month-grid` hook marks every month root, so one
  3-class selector covers every width, and its specificity (0-3-0 against the library's 0-1-0
  `:where()` rule) means the `autoSize` 9px text tier can no longer fire in the month grid at all.
  Day / Week (H) / Week (D) / Resources chips are untouched at the library's 12px, and
  `monthFitChipCount`'s 21px slot floor stays as a comfort floor — comment rewritten, tests
  unchanged. Docs: [`dashboard-views.md`](docs/dashboard-views.md) §1.4/§1.8.1,
  [`ui-ux-improvements.md`](docs/ui-ux-improvements.md) (B3 partial). No schema change.
- 1.461 **The rail now starts at a 1280px window instead of a 1024px one — by squaring the two
  primary actions first**: the rail's cutover was a **840px row**, but the chrome beside it
  measures **653px** without the Back-to-Today pill and **809px** with it, so at the moment the
  rail appeared it was handed just **131–187px** — about one sliver of a tab, which is what "the
  transition ignores the width" looked like. The budget is now measured and split in
  `DashboardView.tsx`: `RAIL_MIN_ROW_PX` = **999px** (row chrome 653 − the 180px the two action
  labels cost over their squares + the 156px pill + a 370px strip floor), and the two primary
  actions render as **36×36 saturated icon squares** (`+`, link — `aria-label`/`title` carry the
  name, the labelled button's own 8px corner) from there up to `RAIL_LABEL_ACTIONS_ROW_PX` =
  **1179px**, where their labels return and the strip recomputes to ~371px. In window terms:
  ≈1271px for the rail and ≈1451px for the labels with the 240px sidebar open (≈1095 / ≈1275 with
  it collapsed) — so a 1280 laptop keeps its views in a rail, a 1440 one gets the labels back by
  collapsing the sidebar, and 1024 folds to the navigator as before. Measured: compact at 1264
  (row 992), rail at 1272 (row 1000) with **527px** of strip and 36px squares, 1440 with 695px of
  strip, 1452 with labels and 527px, 1920 with 994px; off-today at 1272 the labelled pill
  (145.7px) leaves **371px**, and at 1452 **372px**; collapsed sidebar at 1280 (row 1184) gives a
  rail with labels and 376px. The **Today pill's 36px icon collapse at 940px of row is deleted,
  not parked** — with the rail's floor now above it, `.c2-nav-row` and its `@container` could never
  match again. Docs: [`dashboard-views.md`](docs/dashboard-views.md) §1.1,
  [`desktop-responsive.md`](docs/desktop-responsive.md) §1.4, [`feature-flags.md`](docs/feature-flags.md),
  [`ui-ux-improvements.md`](docs/ui-ux-improvements.md) A11 (revised 1.461), [`AGENTS.md`](AGENTS.md).
  No schema change.

- 1.462 **Page zoom is parked — hidden at every screen size** — the 1.458 feature stays in the
  codebase but nothing reaches it: `PAGE_ZOOM_ENABLED` in `src/lib/ui/pageZoom.ts` is `false`, so the
  profile menu renders neither the **Zoom** row nor its divider (theme rows → Settings, at every
  width), `layout.tsx` emits no pre-paint script, and the client side never writes a viewport meta
  (`applyPageZoom` returns early; `readPageZoom` reports 100%) — every document loads at the browser
  default. One thing needed more than a hidden row: the launch shell and `offline.html` are static
  documents that apply the cookie **before any bundle exists**, so on the first client render
  `usePageZoomMeta` writes a remembered level back to 100% — otherwise a device that had zoomed would
  keep launching that zoomed with no control left to undo it. The ladder, the `pageZoom` cookie field,
  the mirrored scripts and their tests (pageZoom 21 cases, head script, launch shell 20) are
  untouched, so the feature returns by flipping the constant. Docs:
  [`accessibility.md`](docs/accessibility.md) §1.8.2 (new **Parked** paragraph),
  [`ui-ux-improvements.md`](docs/ui-ux-improvements.md) B2, [`AGENTS.md`](AGENTS.md). No schema change.

- 1.463 **Month grid fits more events per day — 18px chip minimum, 6-chip ceiling, 4 on phones** — the
  fitted `lg` grid stopped at four chips per day because `monthFitChipCount` kept a 21px chip-slot
  floor and a fixed 4-chip cap, so a 135px fitted row (83px of chip area) showed 3. The floor is now
  the chip's **physical** minimum, `MONTH_CHIP_MIN_SLOT_PX` = **18px** (the chip root is inset 1px a
  side, leaving `slot − 4` of inner box, and the 11px/1.25 line box is 13.75px — so the inner's block
  padding is dropped at `lg` on the same 3-class month-chip selector, while phone chips keep their
  1px), and the cap is `MONTH_CHIP_CAP` = **6** for rows tall enough to hold six 18px slots. The
  natural (non-fitted) count is one value at every width now, `MONTH_NATURAL_CHIP_COUNT` = **4**, so
  below `lg` the day cell is `52px + 4 × 24px` = **148px** (was 124px with 3 chips) and the month
  keeps document-scrolling; `MonthGridSkeleton` derives its cell height and block count from the same
  constant. Measured (headless Chrome over raw CDP, break-glass, `?month=2026-12`): 1280×800 rows
  **127px → 4/day (was 3)**, 1440×900 rows **147px → 5/day (was 4)** with Dec 7 showing 5 chips +
  "+2 more", 1920×1080 rows **183px → 6/day (was 4)** with Dec 7 showing 6 + "+1 more" (the cap is
  provable from the 19.9px chip: 131px area / 21.8px slot), 390×844 **148px cells / 4 per day** (the
  360×800 and 320×700 compact tiers are 148px / 4 too); **0 clipped chips** (inner 14.8–15px holds
  the 13.75px line box), 0 "+N more" collisions, and the
  `lg` page still scrolls zero (900/900, 800/800, 1080/1080). Day number stays 14px, chips 11px,
  amber/purple rings and `sortMineFirst` untouched; "+2 more" still lists all 7 of Dec 7's events, and
  zoom 1.25 keeps rows 147px / chips 17px with the pan arrows. Docs:
  [`dashboard-views.md`](docs/dashboard-views.md) §1.4/§1.8.1,
  [`desktop-responsive.md`](docs/desktop-responsive.md) §1.4,
  [`ui-ux-improvements.md`](docs/ui-ux-improvements.md) B3 (revisited), [`AGENTS.md`](AGENTS.md). No
  schema change.

- 1.464 **Month chips now sit 2px apart — and fit up to 8 a day** — the 4px visible gap between
  month chips was two things: the library's `slot − 2px` inline height (2px) plus the chip root's own
  1px `padding` each side. That inset is now zeroed for this grid at every width
  (`.c2-month-grid .c2-schedule-event`, 0-2-0 over the library's 0-1-0), so **the gap is 2px** and
  each bar is 2px taller inside the same slot. The freed height, plus a **1.1** line-height at `lg`
  (11px text → 12.1px line box in the `slot − 2` inner box; block padding already 0 there), lets the
  per-chip minimum drop `MONTH_CHIP_MIN_SLOT_PX` **18 → 15** with `MONTH_CHIP_CAP` **6 → 8** — the
  fitted row's count is now `min(8, floor((row − 52) / 15))` with no other layout change (the 30px
  day-number band and the 22px "+N more" band are untouched, so no library class is overridden).
  Measured (headless Chrome over raw CDP, break-glass, `?month=2026-12`; the applied count is read
  off the DOM as `(row − 52) / (chip + 2)`, which multi-day spanning bars cannot skew):
  1280×800 row **127.19px → 5/day (was 4)**, 1440×900 row **147.19px → 6/day (was 5)** with Dec 7
  showing 6 chips + "+1 more", 1920×1080 row **183.19px → 8/day (was 6)** with all 7 of Dec 7's
  events visible, and a six-row month on the same 1440×900 box (Nov 2026, row 122.5px) **4/day (was 3)**. The **gap measures 2px / 2.02px** (was 4px) at every width; bars are 13.03–14.39px carrying
  the 11px text, inner 13.75px line box on phones; **0 clipped chips**, 0 "+N more" collisions, day
  numbers still 14px, `lg` pages still scroll zero (900/900, 800/800, 1080/1080); below `lg` the
  cells stay 148px with 4 per day (390×844 and 360×800) and the grid document-scrolls. Regressions
  re-checked: the "+1 more" popup still lists all 7 of Dec 7's events, and zoom 1.25 leaves the row
  at 147.19px with the same 6-chip count. Docs:
  [`dashboard-views.md`](docs/dashboard-views.md) §1.4/§1.8.1,
  [`desktop-responsive.md`](docs/desktop-responsive.md) §1.4,
  [`ui-ux-improvements.md`](docs/ui-ux-improvements.md) B3 (tightened again), [`AGENTS.md`](AGENTS.md).
  No schema change.

- 1.465 **Mobile month grid sizes its day cells from the data — and opens centred on today** — below
  `lg` the grid had reserved four chips on every day, so a quiet month kept 148px rows with nothing
  in them. The per-day count is now solved from the events the grid renders — pure
  `naturalMonthChipCount` (`src/lib/events/monthDensity.ts`) counts, for every day the grid spans,
  the events whose start → end dates cover it (the same inclusive walk Mantine's own
  `addEventToDayGroups` uses, so a day can never unexpectedly need "+N more") and returns the
  busiest day's count clamped to `1…MONTH_NATURAL_CHIP_COUNT` (4) — while the day cells themselves
  are `52px + n × 24px`. The month the grid renders is the basis (`monthOptimistic ? shownMonth :
month`), and `monthGridRange` (`src/lib/events/datetime.ts`, new) is the single source for the grid
  span, now shared with `monthGridMonths`. A single `maxEventsPerDay` drives both the cell height and
  every chip slot, so per-day mosaic heights stay impossible without a different grid — the whole
  month shrinks together. Opening **today's** month also centres today: `getDayProps` tags the cell
  (`data-c2-today`) and one effect makes up to three self-confirming passes (next frame, 250 ms,
  900 ms — the last absorbs the page's late banner/chrome/font layout) scrolling the document to
  `centreOffset(...)` (`src/lib/ui/scrollCentre.ts`, pure) from the cell's `offsetTop` chain, so a
  running period slide cannot skew it; the offset is clamped (a today in the first/last week lands as
  close as the page allows, and a grid that fits does not scroll), a pass bails out for good if the
  page is no longer where it placed it (a user scroll always wins), and the latch is keyed by tab +
  month and cleared when the month leaves today's. Measured (headless Chrome over raw CDP, fresh
  profile, service worker bypassed, break-glass; today = Dec 13): 390×640 on Dec 2026 (busiest day 7
  events → count 4, rows **148px**) opened with `scrollY` **6** and today's cell centre at **320.5**
  vs a **320** viewport centre; a manual scroll to the top was **not** undone (latch), and leaving to
  June 2027 then returning re-centred it (scrollY 6 again); 390×844 leaves `scrollY` 0 because today
  already sits above the centre and the page cannot scroll up (the clamp); **June 2027** (one event
  on the 7th) renders **76px** rows with count **1** — six rows now fit a phone where they used to
  need 888px; desktop 1440×900 is untouched (rows 152.19px, count **6**, no page scroll). Console
  clean on the final pass. Docs: [`dashboard-views.md`](docs/dashboard-views.md) §1.8.2 (+ TOC and
  file index), [`desktop-responsive.md`](docs/desktop-responsive.md) §1.4, [`AGENTS.md`](AGENTS.md).
  No schema change.

- 1.466 **Calendar stops jumping to another month/view on a bad connection — the URL's period is authoritative** — the reports ("it jumped to a different month", "a different view entirely", worst on poor networks) were the **data** half of a dashboard step: the RSC navigation committed December, December's `/api/dashboard/load` failed or stalled, and `resolvePresentation` **healed back** to whatever tab/period the device still held, then `usePersistDashboardNav` wrote that healed month into `cloudy2.ui` — so cold reopens landed there too. The heal is **deleted, not parked**: a failed read holds the URL's tab and period (`resolveDashboardNavigation` now reports `contextLoadFailed` + the asked month), the grid area shows the shared `EmptyState` naming the period ("Couldn't load December 2026…") with one **Retry** (`retryContextLoad`, bypassing the warm-entry no-op gate), and the pinned weekday strips/time rulers stand down while it is up (skeleton-only loading — the button carries no spinner). `withTimeout` never cancels the request, so a **late read is now adopted** when it still answers the URL (`shouldAdoptLateRead`: newest attempt, ok, key equals the URL's candidate; anything else is cached, never painted) instead of being discarded. A tap **arms its own read** at press time (`armStepRead` → `prefetchContext`) because `classifyDashboardFetch` deliberately skipped a cold optimistic preview — a stalled step had no data read in flight at all; hover/focus intent still warms URLs and chunks only. `markNavigationPending` arms the `PREVIEW_STALL_MS` watchdog on the reported transition so optimistic chrome cannot stick, and `shiftAgendaDay` now writes `{date, month}` together (a stale `?date=` outranked the `?month=` it wrote, snapping the agenda back a month). Offline: the SW's document fallback now prefers the **newest saved copy of the same page** (`savedViewForPath` — params ignored, and never the exact URL that just failed) before falling back to the newest saved view of any route, which was itself part of the "different view entirely" report. Two perf marks only (`c2:dashboard:fetch-failed`, `c2:dashboard:fetch-late-adopt`) — no telemetry sink. `navigation.test.ts` +9 (hold-the-URL, `shouldAdoptLateRead`), `swRules.test.ts` +6; deliberately untouched: supersede ordering/`AbortController`, boot adoption, warm-snapshot freshness, preload anchors, `previewView`/`previewPeriod` machinery, `OfflineBanner`, `DashboardDataContext`. Docs: [`loading-transitions.md`](docs/loading-transitions.md) §1.9.3 (new) + TOC/file index, [`pwa-offline.md`](docs/pwa-offline.md) §1.9, [`dashboard-views.md`](docs/dashboard-views.md) §1.4, [`AGENTS.md`](AGENTS.md). No schema change.

- 1.467 **The rail's width budget becomes a pure, unit-tested module — same numbers, now
  locked** — 1.461's five measured constants (`ROW_CHROME_PX` 653, `ACTION_LABEL_PX` 180,
  `TODAY_PILL_PX` 156, `RAIL_MIN_STRIP_PX` 370) and the two derived thresholds
  (`RAIL_MIN_ROW_PX` **999**, `RAIL_LABEL_ACTIONS_ROW_PX` **1179**) move out of
  `DashboardView.tsx` into `src/lib/ui/railChrome.ts` — the repo's idiom for chrome decisions
  (`todayAffordance`, `periodSlide`, `chromeHide`) — with the tier decision itself as pure
  `pickRailChrome` (flag × wide band × row width → `{ useRail, iconOnlyActions }`), covered by
  **6 new tests**: the two thresholds and their ordering, the full compact → squares → labelled
  ladder at both boundary pairs (998/999, 1178/1179), the `compact` flag, the 640–799px narrow
  band, and the unmounted row. Behaviour is unchanged — the component still measures the row
  element's own `offsetWidth` (the module owns the arithmetic, the component owns the
  measurement) — and the CDP tier sweep re-confirms every tier after the move. Review-driven:
  the code review of 1.461 flagged the untested arithmetic as its one structural gap. Docs:
  [`dashboard-views.md`](docs/dashboard-views.md) §1.1, [`AGENTS.md`](AGENTS.md), `globals.css`
  comment. No schema change.

- 1.468 **Page zoom is un-parked and fixed — the applier, not the ladder, was flaky** — 1.462's
  park hid the 1.458 control; field reports ("not working half the time") were reproduced in
  headless Chrome (mobile emulation): menu stepping reflowed immediately (390 → 354 → 312 →
  260px), but after a **soft navigation** the layout viewport stayed at the old scale while
  every meta, the cookie and the row claimed the new level (only a full reload restored it),
  and **reset to 100%** updated cookie + row but never touched the metas. Fixes, all inside
  the existing page-zoom subsystem: `usePageZoomMeta` now watches `<head>` with a
  `MutationObserver` and **verifies `visualViewport.scale`** after every step and re-assert,
  reloading once per level (sessionStorage-guarded) only when the layout did not follow;
  a meta is recorded as its pristine `data-c2-base` only when un-zoomed, and an already-zoomed
  live meta is normalised back (`normalizeZoomedBase` / `isZoomedContent`, mirrored in the
  pre-paint head script) instead of becoming its own base. `PAGE_ZOOM_ENABLED` is `true`
  again; the row now renders only on touch-capable devices (desktop browsers ignore
  `initial-scale` — desktop keeps `Ctrl`/`Cmd`+`+`). Re-verified end-to-end in the same
  harness: stepping, soft-nav both ways, reload, and reset (both metas byte-identical to
  base at 390px). No schema change, no cookie-version change (still v3.8).
- 1.469 **Animation polish — press feedback everywhere, menus on the motion clock** — new
  `--c2-scale-press` token; glass controls, Mantine `Button`/`ActionIcon` roots and the
  `c2-pressable` shared primitives shrink on `:active` (transform-only, tokenized, inert
  under reduced motion / snapped under `c2-low-end`); every menu that used a Mantine built-in
  `pop-*` string now goes through `popoverTransitionProps(motion, origin)` so `playful`
  overshoots on entry and exits on `out`, with the corner origin preserved; the Settings-tab
  active enter rides `pop`; the last two raw `120ms ease` literals are tokenized. No new
  animation categories, no flag, no schema change. See `progress-archive.md` §1.469.

- 1.470 **Event types can be hidden from Parade State (and the email)** — new
  `event_types.show_in_parade_state` (default `true`, migration 0078): the event-type form
  gains a "Parade State" block and the list a "No parade state" badge; when off, the type's
  events are fully ignored by Parade State — the shared `filterParadeVisibleEvents` helper
  drops them before `buildEventsByUser`/`buildDayAgendaByUser`, so no out-of-camp marking,
  no roster-card or agenda entry, and the daily email snapshot (same helper in
  `loadParadeSnapshot`) agrees. Matched by the notes-block type name, so external/untyped
  events always show and renamed types fail open until "Migrate events" runs. Threaded
  through `EventTypeFormValues`, server actions + audit diff, and `/api/v1` event-types.
  Docs: [`parade-state-email.md`](docs/parade-state-email.md) §1.3.

- 1.471 **Dashboard shared-config suppression — Cloud Run egress** — `/api/dashboard/load`
  and `/api/dashboard/preload` no longer re-ship the shared config (roster, invitee/filter
  lists, name maps, event types, quick links, tabs) on every read. The server fingerprints
  the shared half (`dashboardSharedKey`, cyrb53 over a key-sorted serialization in
  `src/lib/dashboard/snapshot.ts`); the client returns the last issued key and gets a
  delta-only load / `shared: null` preload, reassembled client-side from the held record
  (`mergeDeltaIntoSnapshot`). No key or a mismatch returns the full response, so cold
  opens and IndexedDB-hydrated paints are unchanged. Docs:
  [`neon-usage.md`](docs/neon-usage.md) §1.2.2. No schema change.

- 1.472 **Cloud Run stays on pure scale-to-zero — first-request 503 caveat documented** —
  on 2027-01-02 the `cloudy2` service (rev `cloudy2-00499-2f7`) returned Google's
  front-end `503 The service you requested is not available yet` for the first requests
  after it had idled to 0 instances, while the service/revision reported `Ready=True`
  and the container logs showed the requests never arrived; a request that woke an
  instance served normally (~3 s cold start). Setting minimum instances to 1 stopped it
  but was reverted the same day: the production design is to scale to zero so idle time
  costs nothing. The deploy job keeps `--min-instances=0` (1 vCPU / 1 GiB / concurrency
  20 / max 4 unchanged), and the known caveat plus the rejected warm-instance workaround
  are recorded in [`developer-guide.md`](docs/developer-guide.md) §1.9.1. No app code or
  schema change.

## 1.4 Open items & next steps

1. **`ADMIN_INITIAL_PASSWORD` + `ADMIN_PIN`** must be set on Vercel Preview, in the
   Cloud Run production GitHub secrets, and `.env.local` — both seed
   their hash on first login and reconcile on every login afterwards (rotating = change
   the env var + redeploy). Named admins can't sign in until `ADMIN_PIN` is set.
2. **Breach email transport**: configure either Workspace domain-wide delegation
   (`gmail.send` scope for `GOOGLE_DELEGATE_EMAIL`) or the SMTP fallback (`SMTP_URL`,
   e.g. a personal Gmail app password) — without one, breaches stay audit-only.
3. Carried-over Phase-0 scope to re-confirm as still wanted: acronym glossary surfaced
   on event titles, VCF contacts export, masquerade permissions beyond "on behalf of".
4. Per-phase manual-QA debts recorded in the archive's verification notes (PWA device
   installs, on-device swipe checks, width sweeps) were never systematically cleared.
5. **Event participant push** needs the VAPID trio set per surface
   (Vercel Preview, Cloud Run production GitHub secrets, `.env.local`) — generate
   once with `npx web-push generate-vapid-keys` and share the same pair; iOS users
   must run iOS/iPadOS 16.4+ from the **installed** home-screen app (remove + re-add
   once if added before 16.4) and tap Enable in Profile → Notifications.
6. **UI/UX backlog**: [`docs/ui-ux-improvements.md`](docs/ui-ux-improvements.md) is the ranked,
   evidence-cited improvement register (Tier 1–4) plus the held items. Cut implementation tickets
   from that doc, not from memory, and move a row when it ships or is rejected.

## 1.5 Deployment & environments

- Three tiers from one codebase — **Local** (`pnpm dev` with `.env.local`), **Dev**
  (Vercel Preview branch, isolated dev Neon + dev Google), **Prod** (Cloud Run
  `cloudy2` on Google Cloud sharing prod Neon + prod Google). Vercel only builds the
  dev preview; its Production deployment is disabled. Full matrix:
  `docs/developer-guide.md` §1.9; Cloud Run details in §1.9.1.
- Vercel auto-builds the `dev` preview only, with **fully isolated environments** —
  separate Neon account (dev DB is migrations-only; `db:seed` never fabricates
  calendars — it only defaults the user login keyword, so it is safe to run;
  departments/users are created in-app so dev gets its own calendars) and separate
  Google account (dev service account). `main` is not built on Vercel.
- Migrations auto-apply per environment via CI: `main` push → prod DB
  (`DATABASE_URL` secret) then `deploy-cloudrun` ships Cloud Run production; `dev`
  push → dev DB (`DATABASE_URL_PREVIEW` secret).
- Env vars are set per environment: the Vercel Preview / Cloud Run production table is
  in `docs/developer-guide.md` §1.9. Cloud Run production sets `NEXTAUTH_URL` to its
  `*.run.app` URL (§1.9.1). Leave `NEXTAUTH_URL` unset on Vercel Preview; set
  `ENABLE_EXPERIMENTAL_COREPACK = 1` for the Vercel build. Canonical gotchas live in
  AGENTS.md.
