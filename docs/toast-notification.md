# 1. Toast Notification

The **Toast Notification** is the app's single confirmation surface: one pill
floating bottom-center that carries every outcome the app reports — "Event
created", "Department deleted", "New version available". With an `action` it is a
button whose two-tone fill sweeps as a countdown; without one it is a quiet, inert
read that simply goes away. It replaced the bespoke **action pill** (same shape,
same sweep, same spot) and the ad-hoc green/yellow `notifications.show` calls, so
a confirmation looks the same wherever it comes from.

## Table of contents

- [1.1 Shape & behavior](#11-shape--behavior)
- [1.2 The boundary: outcome vs interruption](#12-the-boundary-outcome-vs-interruption)
- [1.3 Tone & the two-tone sweep](#13-tone--the-two-tone-sweep)
- [1.4 API](#14-api)
- [1.5 Accessibility](#15-accessibility)
- [1.6 File index](#16-file-index)

## 1.1 Shape & behavior

- One surface at a time, rendered from the app root (`ToastNotificationProvider`
  in `AppProviders`), so it survives route navigations. A new `show(...)` replaces
  the current one rather than stacking.
- It floats fixed at the bottom, centered: above the bottom nav on mobile (via
  `--app-floating-bottom-offset`), 16px from the viewport edge on desktop. The host
  is a full-width box with `margin-inline: auto` + `width: fit-content` — never
  `left: 50%` + `translateX(-50%)`, which leaves a fixed element only the viewport
  to its *right* to lay out in and wrapped the copy at half a phone's width.
  Because it is `position: fixed` on the document, it stays visible in fullscreen
  (immersive) mode, where the shell chrome is hidden.
- **Actionable** → a `<button type="button">` with the sweep; tapping dismisses the
  surface and runs `action.onClick`. **Inert** → a plain `<div>`: no action, so no
  focus stop, no sweep — just the copy, then it goes away.
- **Only the actionable surface takes pointer events.** Below `lg` this band also
  carries the page's control pill and the dashboard FAB row (measured at 360×800:
  the pill row sits 79–115px above the viewport bottom, exactly where the surface
  parks), so the inert read is `pointer-events: none` — a tap falls through to the
  chrome underneath rather than being swallowed for five seconds by a confirmation
  that has nothing to tap. The actionable one keeps pointer events because
  capturing that tap *is* its purpose.
- `Escape` dismisses whatever is showing: the keyboard's way out of a surface it
  cannot tap.
- The copy stacks headline · detail · verb and each line **wraps rather than
  truncating** — a confirmation that hides its own words is not a confirmation.
- The surface **stores** `action.onClick` in provider state, so the callback must
  not read React state captured at `show(...)` time — a surface shown from inside
  an async handler keeps the *pre-mutation* closure (the original "View event"
  create/edit bug: the just-saved id was absent from the stale event list).
  Resolve such state at click time instead, e.g. through a latest-value ref
  (`optimistic-mutations.md` §1.7), or capture a value that arrives with the
  response, as `EventForm` does with the group id.

```mermaid
flowchart LR
  A["show(options)"] --> B["render surface<br/>announce() the outcome"]
  B --> C{action?}
  C -- "no" --> D["inert div<br/>auto-dismiss after duration"]
  C -- "yes" --> E{persist?}
  E -- "no" --> F["sweep drains 100→0<br/>auto-dismiss"]
  E -- "yes" --> G["sweep grows 0→100<br/>stays until actioned"]
  B --> H["tap / Escape"]
  H --> I["exit transition → dismiss<br/>then action.onClick()"]
  G --> H
```

## 1.2 The boundary: outcome vs interruption

The house rule (docs/ui-ux-improvements.md D6) splits the app's two notification
surfaces by **what the moment is**, not by whether it has a button:

- **An outcome is a Toast Notification.** Anything the app finished doing —
  success (`success` tone) or partial success (`warning` tone) — confirms here,
  with the follow-up tap when there is one. This is every confirmation in the
  app: saves, deletes, grants, purges, copies, the SW-update prompt.
- **An interruption stays a Mantine toast.** Red errors (`color: "red"`),
  `showValidationFailure`, and the orange pre-flight advisories ("Saving — please
  wait.", the offline notices). Those interrupt what the user was doing; a
  confirmation reports what already happened, and stacking the two in one surface
  would make an error look like a receipt.

Two rules keep the actionable variant honest:

- The verb is only offered when it works at tap time. The delete confirmation
  offers **History** only for events with a group id and a hosted trail modal;
  payload-less (external) events get the same surface without the tap.
- A confirmation never gets a ceremonial action. If nothing follows, it is inert.

## 1.3 Tone & the two-tone sweep

The body is the tone's darker colour with its own copy colour; a lighter fill
sweeps across it as the progress indicator. The fill is a full-size layer whose
`clip-path` reveals its leading edge, so the copy is rendered **twice** — once over
the body, once clipped to the fill — which keeps the text legible on both tones at
any point of the sweep.

| Tone | Body | Copy on body | Fill | Copy on fill |
| ---- | ---- | ------------ | ---- | ------------ |
| `success` | `brand-7` #0D47A1 | white — 8.6:1 | `brand-3` #8ca8e2 | `brand-9` #072d66 — 5.6:1 |
| `warning` | `accent-6` #FBC02D | `dark-8` — 10.7:1 | `accent-3` #ffd95f | `dark-8` — 9.8:1 |

Every pair clears WCAG AA for the small text the surface sets. The success fill's
copy deliberately uses the darkest brand step: `brand-7` text over `brand-3` is
only 3.65:1, which is why the tone carries four colours and not two. The warning
tone is the OfflineBanner pairing, so it holds in both schemes without touching
the dark-scheme badge ramp (accessibility.md §1.7).

The fill's `clip-path` transition runs the full `--c2-toast-duration`, so a
countdown drains in step with its auto-dismiss timer and a `persist` growth
completes exactly when the fill is full. Under `prefers-reduced-motion: reduce`
(and on the `c2-low-end` tier) the pop-in, the exit fade and the sweep collapse —
the fill snaps to its target and the timer still runs.

## 1.4 API

```ts
import { showToastNotification } from "@/components/ToastNotification";

showToastNotification({
  title: "Event created",                       // what happened (always)
  detail: "Could not share with: a@x.com",      // optional secondary line
  action: { label: "View event", onClick: open }, // present → it is a button
  tone: "success",                              // "success" | "warning"
  duration: 5000,                               // ms; 5000 success / 8000 warning
  persist: false,                               // true → sweep grows, then stays
});
```

- **`showToastNotification(options)`** is the accessor every call site uses: a
  module singleton in the shape of `announce()` (`lib/ui/announcer.tsx`), so a
  confirmation is one line with no hook and no prop drilling. Calls made before
  the provider mounts (public routes) are dropped, like an announcement with no
  live region to read it.
- **`useToastNotification()`** returns `{ show, dismiss }` for a consumer that
  wants the handle itself — `SWUpdateNotice` uses it, and `dismiss(id)` is there
  for a caller that resolves the outcome later.
- The rules (defaults, tone → colours, `persist` needing an `action`, what the
  screen reader hears) live in the pure `src/lib/ui/toastModel.ts` and are
  unit-tested without a DOM; the component only renders.
- `persist: true` without an `action` is rejected back to the plain countdown
  (warned in development): a surface that stays forever with nothing to tap is a
  banner, not a confirmation.

## 1.5 Accessibility

- The surface is **deliberately not a live region**. The app keeps exactly one
  polite region (`StatusAnnouncer`); showing a confirmation calls `announce()`
  with the same string the surface names itself with, so nothing is spoken twice.
- An actionable surface is a `<button>` whose `aria-label` is the whole outcome —
  headline, detail and verb — because a button's label replaces its content for a
  screen reader and the verb must survive.
- An inert confirmation is a `<div>`: it is not a focus stop, so keyboard focus
  never lands on something with no affordance.
- The button shows an accent focus ring on `:focus-visible`, and `Escape` dismisses
  it, so it can be operated and escaped without a pointer.

## 1.6 File index

| File | Role |
| ---- | ---- |
| `src/lib/ui/toastModel.ts` | Pure decision module: tones + colours, cadences, `persist` rules, the announcement string |
| `src/components/ToastNotification.tsx` | `ToastNotificationProvider`, `useToastNotification()`, `showToastNotification()`, the host + view |
| `src/components/AppProviders.tsx` | Mounts `ToastNotificationProvider` at the app root |
| `src/app/globals.css` | `.c2-toast*` — placement, tone vars, fill clip, enter/exit motion |
| `src/app/(protected)/dashboard/EventForm.tsx` | Post-save confirmation with the **View event** action |
| `src/app/(protected)/dashboard/EventDetailBody.tsx` | Delete → **History**; no action when there is no trail to open |
| `src/components/SWUpdateNotice.tsx` | `tone: "warning"` + `persist: true` — the sweep is the warned countdown to the auto-reload |
| `src/lib/ui/submitCrudForm.ts` | Confirms every admin CRUD write (warning tone when the action reports warnings) |

Related docs:

- [`feature-flags.md`](feature-flags.md) — the retired `savedEventToastVariant`
  flag whose four presentations this surface replaced.
- [`event-lifecycle.md`](event-lifecycle.md) — the save flow that surfaces it.
- [`loading-transitions.md`](loading-transitions.md) — the motion cadence it reuses
  (`--c2-dur-*`, `--c2-ease-pop`).
- [`accessibility.md`](accessibility.md) §1.2 — the single live region it reports
  through.
