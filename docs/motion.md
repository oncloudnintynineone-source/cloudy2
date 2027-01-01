# 1. Motion System

A single, tunable animation language for the whole app. Every app-level
transition, reveal and modal zoom reads one shared set of tokens — durations,
easing curves, travel distances, scale factors and a sibling stagger — so the
app can be re-tuned in one place and an admin can switch the whole app's cadence
live via the `motionProfile` feature flag.

## Table of contents

- [1.1 Why one system](#11-why-one-system)
- [1.2 The token model](#12-the-token-model)
- [1.3 Profiles](#13-profiles)
- [1.4 How the profile reaches CSS and JS](#14-how-the-profile-reaches-css-and-js)
- [1.5 Reduced motion & low-end devices](#15-reduced-motion--low-end-devices)
- [1.6 Smoothness audit](#16-smoothness-audit)
- [1.7 Adding or moving an animation](#17-adding-or-moving-an-animation)
- [1.8 File index & related docs](#18-file-index--related-docs)

## 1.1 Why one system

Before this, durations lived in a `MOTION` object (`src/lib/motion/timing.ts`)
with a compile-time `MOTION_SCALE`, and CSS hardcoded its own `ms`/`ease`
literals in dozens of places. That made the app impossible to re-tune at
runtime and left the CSS and JS clocks drifting apart (the grid zoom tween
animating against CSS transitions it couldn't see).

The new system keeps one source of truth (`src/lib/motion/tokens.ts`) and a
runtime scaling layer (`src/lib/motion/profile.ts`):

```mermaid
flowchart LR
  T[tokens.ts<br/>base durations/easings/distances] --> P[profile.ts<br/>resolveMotion scales them]
  P --> CSS[motionCssText → :root:root vars]
  P --> JS[MotionProvider → useMotion()]
  CSS --> G[globals.css reads --c2-*]
  JS --> M[Mantine transitionProps / WAAPI / FLIP / zoom tween]
```

Nothing outside these modules may hardcode a duration, easing curve or travel
distance.

## 1.2 The token model

`src/lib/motion/tokens.ts` defines the *standard* profile's raw numbers:

| Group | Keys | Notes |
| ---- | ---- | ---- |
| Durations (ms) | `instant`, `micro`, `quick`, `standard`, `emphasized`, `deliberate`, `ambient`, `spin`, `popover`, `modalZoom`, `modalZoomExit`, `modalForm`, `fade`, `zoom`, `pillProgress` | each names the *role* the animation plays |
| Easings (cubic-bezier) | `out`, `in`, `inOut`, `emphasized`, `pop`, `rise`, `linear` | `pop` is the scale-entrance overshoot; `rise` is the gentler overshoot for small fade+rises (defaults to `out` except under `playful`) |
| Distances (px) | `xs`, `sm`, `md`, `lg`, `xl` | slide/rise keyframes and WAAPI tweens |
| Scales | `chip`, `pop`, `fab`, `badge`, `badgePeak`, `tabActive`, `dialogStart`, `peak`, `press` | pop/settle animations; `dialogStart` is the plain-dialog start scale, `peak` the explicit 70% overshoot keyframe; `press` is the `:active` shrink |
| Stagger (ms) | `40` base | sibling entrance offsets (FAB cluster) |

`cubicBezier(curve)` in the same file is a Newton–Raphson evaluator so a
JS-driven tween (the grid zoom) can follow the *literal* CSS curve instead of
drifting against CSS transitions still in flight.

## 1.3 Profiles

`resolveMotion(profile)` scales the base tokens. A profile carries four knobs:
`speed` (multiplies every duration), `distance` (multiplies every travel),
`stagger` (multiplies the sibling offset) and `bounce` (0–1 overshoot), plus an
`outCurve` easing family, and — for `playful` — three more: `popSpeed` (extra
×1.15 on pop-family durations only: `popover`, `modalZoom`, `modalForm`,
`emphasized`, so the overshoot has time to settle), `scaleDepth` (×1.35,
deepens every start/peak scale away from 1 except `press`/`dialogStart`),
`dialogStartScale` (0.86), and explicit `popCurve`/`riseCurve` overrides.

| Profile | speed | distance | stagger | bounce | popSpeed | feel |
| ---- | ---- | ---- | ---- | ---- | ---- | ---- |
| `calm` | 1.2 | 1 | 1.25 | 0 | 1 | slower, softer, no overshoot |
| `standard` (default) | 1 | 1 | 1 | 0.45 | 1 | tuned default |
| `snappy` | 0.8 | 0.8 | 0.75 | 0 | 1 | fast, crisp, no overshoot |
| `playful` | 1 | 1.25 | 1.1 | 1 | 1.15 | travels further, iOS-style settle-once spring |

`bounce` becomes the `pop` curve `[0.34, 1 + 0.4·bounce, 0.64, 1]` — a y2
overshoot. `playful` overrides it with `[0.34, 1.35, 0.56, 1]` (peak earlier,
less tail drag) and adds a gentler `rise` curve `[0.34, 1.3, 0.6, 1]` for small
fade+rises (glass surfaces, empty states, filter panels, the mobile tab-switch
rise). Scale-pop keyframes (`c2-chip-settle`, `c2-toast-enter`) and the glass
rise carry an explicit 70% overshoot keyframe (`--c2-scale-peak` /
`--c2-dist-xs` past rest) so the peak timing is explicit, not just curve-shaped.
Overshoot is only ever applied to **entrances**; exits stay on the non-bouncy
curves and at base timing so modals never snap back. Horizontal slides (wizard
steps, agenda days, period swipes, page enter) stay on `out` — they get
`playful`'s longer travel only. Modal, dialog and popover factories express
this asymmetrically by putting `transitionTimingFunction` in the transition's
`in`/`out` style objects: `in` uses `pop` (so `playful` opens past 1× and
settles), `out` uses `out` (so closing never kicks back).

`STANDARD_MOTION` is the pre-hydration fallback and the `/login` default (login
is intentionally hardcoded to standard). A parity test
(`src/lib/motion/profile.test.ts`) asserts the `:root` block in `globals.css`
matches `STANDARD_MOTION` exactly.

## 1.4 How the profile reaches CSS and JS

The `(protected)` layout resolves the flag and publishes it two ways:

1. **Server-rendered CSS:** `motionCssText(tokens)` emits a
   `:root:root { --c2-dur-standard: 220ms; … }` block. `:root:root` (specificity
   0,2,0) beats the plain `:root` fallback in `globals.css`, so the active
   profile always wins — with no hydration flash.
2. **React context:** `MotionProvider` (`src/components/MotionProvider.tsx`)
   exposes `useMotion()` returning the same `MotionTokens` as numbers/strings,
   because Mantine `transitionProps` needs a numeric duration and a
   timing-function string, and WAAPI/FLIP/zoom tweens need numbers.

`src/lib/motion/transitions.ts` turns the tokens into the shared Mantine
transition factories (`modalZoomTransitionProps`, `modalFormTransitionProps`,
`popoverTransitionProps`, `fadeTransitionProps`, …) so the primary modal/menu
surfaces use the same clock. Mantine applies the transition's `in`/`out` state
styles after the shared timing function, so each factory can give the enter and
exit different curves without a second transition component.

Every standalone dialog uses the shared `MotionModal`
(`src/components/MotionModal.tsx`), which defaults to `fadeTransitionProps` but
honors an explicit `transitionProps` — grow-from-trigger dialogs pass their zoom
factory there too. Menus use `popoverTransitionProps`; `Collapse`/`Accordion`
pass `transitionDuration` + (for Collapse) `transitionTimingFunction`.

## 1.5 Reduced motion & low-end devices

A profile can never re-enable motion for users who opted out:

- `prefers-reduced-motion: reduce` collapses CSS animations/transitions to a
  hard cut (`animation-duration: 0s !important`, etc.).
- `c2-low-end` (added by `AppProviders` on weak devices) does the same.
- In JS, `resolveMotion(profile, { disabled: true })` sets every duration to
  `instant` (0 ms), so tweens snap. `flipReorder` and the zoom tween check
  `useMotion().duration.standard === 0` / the low-end class and skip the work.

## 1.6 Smoothness audit

The audit replaced the rough edges that made motion feel jerky:

| Before | After | Why |
| ---- | ---- | ---- |
| Activity bar animated `height` | `transform: scaleY` | layout-triggering height animation is janky; transform is GPU-cheap |
| `content-enter` reveal | shortened to `quick` | content appeared too slowly |
| FAB/chip entrances | `pop` easing | felt flat without a settle |
| Modal/dialog/popover enter | `pop` curve on `in` only | `playful` visibly grows past full size, then settles |
| Modal exits | non-bouncy curves | overshoot on exit looked like a bounce-back |
| Badge tick, rail nudge, clash rows, pill progress | tokenized durations/easings | raw `120ms ease`/`500ms` literals drifted from the system |
| Press feedback (glass controls, Mantine `Button`/`ActionIcon`, `.c2-pressable` primitives) | `:active` shrink to `--c2-scale-press` on `var(--c2-dur-micro)` | presses darkened only (or not at all); no tap acknowledgement |
| Menus on Mantine built-in `pop-*` strings | `popoverTransitionProps(motion, origin)` everywhere | enter used the plain `out` curve; `playful` overshoot never reached menus |
| Settings-tab active enter, wizard step pill, review-jump rows | `pop` enter curve; last raw `120ms ease` literals tokenized | tab activation felt flat; two rules still drifted from the profile clock |
| `playful` bounce reached only modal/dialog/popover factories | Spring Language: `pop` for scale-pops, new `rise` curve for small fade+rises, `popSpeed` ×1.15 on pop-family durations, `scaleDepth`-deepened start/peak scales, explicit 70% peak keyframes | the profile read as on/off per surface and the overshoot was clipped at `standard` speed; slides and exits stay on `out` |

Layout-inherent motion (banner height) stays but reads from
the tokens.

## 1.7 Adding or moving an animation

- **CSS:** reference `var(--c2-dur-*)`, `var(--c2-ease-*)`, `var(--c2-dist-*)`,
  `var(--c2-scale-*)` — never a raw `ms` or `cubic-bezier(...)`.
- **Mantine:** use a factory from `src/lib/motion/transitions.ts` (plain dialogs:
  render `MotionModal`; menus: `popoverTransitionProps`; or `useMotion()` for a
  one-off `transitionDuration`).
- **Lazily mounted overlays:** Mantine's `Transition` starts in the `entered`
  state when its first render is already `opened`, so an overlay mounted open
  (a lazily imported modal or one rendered conditionally on open) would skip its
  enter animation. **Every standalone dialog renders through `MotionModal`** —
  including grow-from-trigger ones, which pass their zoom factory as
  `transitionProps` — so the guard is intrinsic and cannot be forgotten. The
  only exception is a compound `Modal.Root`, which must pass its `opened` value
  through `useEnterTransitionReady` (`src/lib/motion/useEnterTransitionReady.ts`)
  so the closed state commits for one frame before the real open. A lint rule
  (`eslint.config.mjs`) rejects raw `Modal` imports outside `MotionModal` and
  the one `Modal.Root` consumer.
- **JS tween:** pass `useMotion()` into the tween and use `cubicBezier(motion.easingCurves.out)`
  so the curve matches the CSS.
- **Press feedback:** don't add a per-component `:active` scale. Glass controls
  (`.c2-glass-fab`, `.c2-glass-btn`, `.c2-compact-control`) and every Mantine
  `Button`/`ActionIcon` root already shrink to `var(--c2-scale-press)` on `:active`
  via the shared rule in `globals.css`; non-glass, non-Mantine shared primitives
  (badges, picker tiles, swatches, nav items) opt in with the `c2-pressable`
  class. Transform only — never animate width/height — and the rules live inside
  `@media (prefers-reduced-motion: no-preference)` (the `c2-low-end` tier
  collapses their duration to ~0, so the scale snaps there). Disabled controls
  never scale.
- **Menus/popovers:** pass `transitionProps={popoverTransitionProps(motion,
  origin)}` — never a Mantine built-in `pop-*` string — with `origin` set to the
  corner the surface grows from (`"top right"` for `bottom-end`, `"bottom right"`
  for `top-end`, `"top left"` for `bottom-start`); the default `"center center"`
  suits trigger-agnostic popovers. Plain dialogs keep the `MotionModal` default
  (`fadeTransitionProps`); do not override it with a string transition.

## 1.8 File index & related docs

| File | Role |
| ---- | ---- |
| `src/lib/motion/tokens.ts` | base durations/easings/distances/scales + `cubicBezier` evaluator |
| `src/lib/motion/profile.ts` | profiles, `resolveMotion`, `motionCssText`, `motionStyleVars`, `STANDARD_MOTION` |
| `src/lib/motion/transitions.ts` | shared Mantine transition factories (`fade`, `pop`, zoom) |
| `src/lib/motion/useModalZoom.ts` | responsive modal size + viewport/content-width + zoom transition props in one call (`useModalSize` for non-zoom dialogs) |
| `src/lib/motion/useEnterTransitionReady.ts` | defers a first-mount-open overlay one frame so its enter transition plays |
| `src/components/MotionProvider.tsx` | `useMotion()` context |
| `src/components/MotionModal.tsx` | the app's standalone-modal wrapper: profile fade by default + first-mount-open guard |
| `src/app/(protected)/layout.tsx` | resolves `motionProfile`, publishes `:root:root` vars, wraps in `MotionProvider` |
| `src/app/globals.css` | standard `:root` fallback + every `--c2-*` consumer |
| `src/lib/motion/profile.test.ts` | profile scaling + CSS parity |

Related docs:

- [`feature-flags.md`](feature-flags.md) — the `motionProfile` flag registry.
- [`loading-transitions.md`](loading-transitions.md) — skeletons, the activity
  bar and cold-start readiness (all now token-driven).
- [`accessibility.md`](accessibility.md) — reduced-motion tiers.
