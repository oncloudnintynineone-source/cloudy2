# 1. Feature Flags

Admin-controlled, org-wide switches that let UI variants be tested **live** before
one is shipped as the default. Two flags remain live: the app-wide motion cadence
and the shape of the dashboard's desktop calendar chrome. Six earlier flags have
finished their trial — five are **locked in** (their winning
variants are fixed in code as `LOCKED_VARIANTS` in
`src/lib/settings/featureFlags.ts`, their settings columns and controls are gone,
and consumers read the constant instead) and one was **retired by deletion**
(`savedEventToastVariant`, whose four variants collapsed into a single surface —
§1.5). New flags join the same registry (Settings → Feature Flags, last strip tab).

## Table of contents

- [1.1 Purpose](#11-purpose)
- [1.2 The registry](#12-the-registry)
- [1.3 The Settings page](#13-the-settings-page)
- [1.4 Adding a new flag](#14-adding-a-new-flag)
- [1.5 Locked-in variants](#15-locked-in-variants)
- [1.6 File index & related docs](#16-file-index--related-docs)

## 1.1 Purpose

- **Global, not per-user.** A flag applies to every signed-in user the moment an
  admin saves it — the header/admin surface is the place to compare variants in
  the real app head, then keep the winner. There is no per-user override.
- **Isolated surface.** Flags are small, presentational/behavioral knobs; their
  resolved values are never part of audit payloads, dashboard filters, KAH
  computations or any cached event read.
- All toggles are audited as a normal `settingsUpdate` (**Settings → Audit Log**),
  so flipping a variant on/off while testing is fully recorded.
- **Retiring a flag** means promoting its winner to a fixed constant, removing
  its control and settings column, and leaving the other variant implementations
  in code (unreachable through configuration). See §1.5.

## 1.2 The registry

`src/lib/settings/featureFlags.ts` is the single source of truth — a pure,
I/O-free list of typed definitions:

```ts
interface FeatureFlagDef<TOption extends string> {
  key: string;          // must equal the settings column name (camelCase)
  label: string;        // control label on the Feature Flags page
  description: string;
  options: readonly TOption[];        // closed set of allowed values
  optionLabels: Record<TOption, string>; // SegmentedControl captions
  defaultValue: TOption;
}
```

- `key` must match the Drizzle column the value is stored in — that is how
  `getFeatureFlags`/`updateFeatureFlags` read and write without a per-flag
  switch in the page.
- `resolveFlagValue` enforces the closed set: a non-string or an option outside
  `options` falls back to `defaultValue`, so a stale or hand-edited row can
  never reach the client as an invalid value.
- All reads flow through the 60 s-cached singleton settings row
  (`src/lib/settings/queries.ts`); admin saves call `invalidateConfigCache`
  first, so the next read — and the **header's next render after
  `router.refresh()`** — already reflects the new flag.
- **That invalidation only works because the TTL maps live on `globalThis`**
  (1.456, `src/lib/cache.ts`). `next dev` can instantiate the cache module more
  than once — the server-action graph is not always the route-handler graph —
  and with a module-scoped `Map` an admin save cleared a copy the reading route
  never touched, so the next dashboard load answered from the pre-save settings
  for the full TTL. A feature-flag flip then looked like a dead switch even
  though the column had changed. One map per process fixes every cached config
  read (settings, calendars, users, event types, quick links), not just flags.
- A flip also tells the client: the save clears the device-local dashboard
  snapshots and fires `cloudy2:prefs-changed` (the Preferences handoff), so a
  mounted calendar re-reads its shared config instead of painting the
  `desktopChrome` it captured earlier.

The two live flags:

| Flag | Column | Options (default in bold) | What it changes |
| --- | --- | --- | --- |
| `motionProfile` | `motion_profile` | `calm` / **`standard`** / `snappy` / `playful` | The app-wide animation cadence — every duration, distance and stagger, plus the easing family ([`motion.md`](motion.md)). |
| `desktopChrome` | `desktop_chrome` | **`rail`** / `compact` | The shape of the dashboard's single desktop chrome row at `lg`+: the saved views in a panning **rail** beside the date controls, or folded into a **compact navigator** slab. Both are one row. The rail also needs room: the row must measure **999px** (≈ a 1271px window with the 240px sidebar expanded, ≈1095px with it collapsed), and between there and **1179px** (≈1451px / ≈1275px) its New-event / Quick-links actions render as **icon squares** so the strip keeps ~370px; their labels return above it. Below 800px the compact shape renders **either way** — on a small laptop both options look the same, which is why the flag's own description says so ([`dashboard-views.md`](dashboard-views.md) §1.1, [`desktop-responsive.md`](desktop-responsive.md) §1.4). |

## 1.3 The Settings page

`/settings/feature-flags` (admin-only, last strip tab) renders the registry
generically: one `SegmentedControl` per registered flag (label + description),
a **Save** button in the standard form pattern (`validateInputOnBlur`,
button-local loading, amber activity-bar refresh on success, validation-failure
toast). Today it shows **Motion profile** and **Desktop calendar chrome**; each
carries a live preview under its control — the motion flag replays the
animation, the chrome flag draws a wireframe of the two row shapes.
`FeatureFlagsForm` owns the preview renderers keyed by flag key — the control
rendering itself needs no
change when a flag is added.

## 1.4 Adding a new flag

1. **Add the column** to `settings` in `src/db/schema.ts` (typed, `notNull()`
   with a default matching the registry default), then `pnpm db:generate` and
   commit the migration + `drizzle/meta/` alongside the code.
2. **Register it** in `src/lib/settings/featureFlags.ts` with a
   `FeatureFlagDef` (the flag constant pattern: `motionProfileFlag`).
   `FEATURE_FLAGS` picks it up automatically.
3. **Ship it somewhere**: read it via `getFeatureFlags()`/`SettingsView.featureFlags`
   and pass it down (the shell's header receives its values as props from the
   `(protected)` layout, resolved through the registry — see
   [`pinned-events.md`](pinned-events.md) §1.4; the dashboard's wizard step
   indicator travels through `DashboardSharedConfig` into `EventForm`).
4. **Preview (optional)**: add a renderer to `FeatureFlagsForm.previewFor`.

Run `pnpm test -- src/lib/settings/featureFlags.test.ts` (registry invariants +
normalization) and the full quality gates before pushing.

## 1.5 Locked-in variants

These flags were compared live and then retired. `LOCKED_VARIANTS` in
`src/lib/settings/featureFlags.ts` is the single source of truth; the old
`settings` columns are dropped by migration `0065`.

| Retired flag | Locked value | Behavior |
| --- | --- | --- |
| `pinnedTickerIndicator` | `split` | Split pill — amber counter + blue countdown in one two-tone leading token. |
| `translucencyLevel` | `subtle` | The most see-through frosted-glass level for overlapping page surfaces. |
| `reorderDrag` | `drag` | Drag-handle-only reordering (the keyboard path is the handle's Space/Enter + arrow keys). |
| `bottomNavVariant` | `tight` | 72px mobile scrolling-rail tiles. |
| `wizardStepIndicator` | `guided` | Labels + step list — a labelled vertical rail at the wide desktop tier, a compact step list below it. |

The other variant implementations remain in the components for a future
experiment, but no setting can select them.

### 1.5.1 Retired by deletion: `savedEventToastVariant`

`savedEventToastVariant` (Settings → Feature Flags) offered four presentations of
the post-save event confirmation: classic pill, restyled pill, toast + **View
event**, plain toast. It is the one retirement with **no entry in
`LOCKED_VARIANTS`**: the four presentations did not narrow to a winner, they
collapsed into one surface — the [`toast-notification.md`](toast-notification.md)
confirmation, which is the classic pill's shape and sweep with the follow-up tap
the toast variants existed to offer. Its settings column was dropped
(migration `0076`) and all four implementations were **deleted rather than
parked**, because the surface that replaces them is the same code path, not a
variant of it.

## 1.6 File index & related docs

| File | Role |
| ---- | ---- |
| `src/lib/settings/featureFlags.ts` | Registry (defs, resolve/normalize/validate, types, `LOCKED_VARIANTS`) |
| `src/lib/settings/featureFlags.test.ts` | Registry invariants + normalization tests |
| `src/lib/settings/queries.ts` | `getFeatureFlags` + `SettingsView.featureFlags` |
| `src/lib/settings/{write,edits}.ts` | `updateFeatureFlags` through the shared settings-write ritual (`editSetting`) + the pure flag edit (audited, cache-invalidating) |
| `src/app/(protected)/settings/feature-flags/` | Page + generic `FeatureFlagsForm` + skeleton |
| `src/app/(protected)/layout.tsx` | Resolves the shell-facing flags and the `motionProfile` into the shell (publishes the motion CSS vars + wraps in `MotionProvider`); passes the locked ticker/translucency/rail values |
| `src/lib/bottomNav.ts` | `footerPrimaryFor` — the pure rail tile rule (unit-tested in `bottomNav.test.ts`) |
| `src/lib/dashboard/data.ts` | Resolves the locked reorder/wizard values **and the live `desktopChrome` flag** into `DashboardSharedConfig` (→ `DashboardSnapshot` → `DashboardView`) |

Related docs:

- [`pinned-events.md`](pinned-events.md) — the header pill (now locked to the
  split indicator).
- [`toast-notification.md`](toast-notification.md) — the surface that replaced the
  retired `savedEventToastVariant` flag's four presentations (§1.5.1).
- [`dashboard-views.md`](dashboard-views.md) §1.1 — the locked `subtle`
  translucent surfaces.
- [`reorder.md`](reorder.md) — the shared drag-to-reorder plumbing (locked to
  drag-only).
- [`desktop-responsive.md`](desktop-responsive.md) §1.2 — the always-scrolling
  mobile footer rail, locked to the 72px tile width.
- [`desktop-responsive.md`](desktop-responsive.md) §1.4 +
  [`dashboard-views.md`](dashboard-views.md) §1.1 — the live `desktopChrome`
  flag: the two shapes of the dashboard's single desktop chrome row, and the
  measured row width that decides whether the rail fits.
- [`motion.md`](motion.md) — the `motionProfile` flag: the app-wide animation
  system (durations, easings, distances, stagger) and its four profiles.
- [`event-lifecycle.md`](event-lifecycle.md) §1.4 — the wizard's locked
  labels + step list presentation.
- [`audit-log.md`](audit-log.md) — how admin writes are recorded.
