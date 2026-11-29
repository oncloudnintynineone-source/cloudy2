/**
 * Pure decision module behind the **Toast Notification** — the app's single
 * confirmation surface (`src/components/ToastNotification.tsx`). It owns what a
 * confirmation *means* (defaults, tone → colours, whether the sweep counts down
 * or fills, what the screen reader hears) so the component only renders and the
 * rules are unit-testable without a DOM.
 *
 * The boundary this surface enforces: an **outcome** (something finished —
 * success or partial success) is a Toast Notification; an **interruption**
 * (an error, a validation failure, a pre-flight advisory) stays a Mantine
 * toast. See docs/toast-notification.md.
 */

export type ToastTone = "success" | "warning";

/** The follow-up tap. Its presence is what makes a confirmation actionable. */
export interface ToastAction {
  /** Verb shown on the surface (e.g. "View event"). */
  label: string;
  /**
   * Runs when the surface is tapped (it dismisses itself first). Resolve state
   * at click time — never capture a value that a re-render may replace.
   */
  onClick: () => void;
}

export interface ToastNotificationOptions {
  /** What happened, in words ("Event created"). Always the primary line. */
  title: string;
  /**
   * Secondary line: what to know about the outcome — a partial success's
   * what-didn't-happen. Wraps rather than truncating, because the point of a
   * warning is the part that failed.
   */
  detail?: string;
  /** Present → the surface is a button and its sweep counts down. */
  action?: ToastAction;
  /** Colour pair. Default "success"; "warning" is a partial success. */
  tone?: ToastTone;
  /** Auto-dismiss/progress in ms. Default 5000 (success) / 8000 (warning). */
  duration?: number;
  /**
   * Sweep grows to full over `duration`, then the surface stays until it is
   * actioned or dismissed — the countdown to something the app does by itself
   * (the service-worker update). Meaningless without an `action`, which is
   * rejected back to the plain countdown.
   */
  persist?: boolean;
}

/**
 * The four colours of one tone, as CSS custom-property values. The sweep is a
 * lighter layer over a darker body, and the copy is rendered twice — once per
 * layer — so each layer needs its own text colour that clears 4.5:1 against
 * what sits behind it.
 */
export interface ToastToneVars {
  /** Pill body (the darker of the pair). */
  body: string;
  /** Copy over the body. */
  text: string;
  /** Progress fill (the lighter of the pair). */
  fill: string;
  /** Copy clipped to the fill. */
  fillText: string;
}

export const TOAST_TONES: Record<ToastTone, ToastToneVars> = {
  /** Brand blue — the pair this surface has always worn. */
  success: {
    body: "var(--mantine-color-brand-7)",
    text: "var(--mantine-color-white)",
    fill: "var(--mantine-color-brand-3)",
    // brand-7 over brand-3 is only 3.6:1; the darkest brand step clears 5.5:1.
    fillText: "var(--mantine-color-brand-9)",
  },
  /**
   * Amber over near-black: the OfflineBanner pairing, which keeps the text
   * above 4.5:1 in both schemes without touching the dark-scheme badge ramp.
   * Both amber steps are light, so the copy stays dark on either.
   */
  warning: {
    body: "var(--mantine-color-accent-6)",
    text: "var(--mantine-color-dark-8)",
    fill: "var(--mantine-color-accent-3)",
    fillText: "var(--mantine-color-dark-8)",
  },
};

export const DEFAULT_TOAST_DURATION_MS = 5000;
/** A warning carries more copy (what succeeded, what did not) — it reads slower. */
export const WARNING_TOAST_DURATION_MS = 8000;

export interface ResolvedToast {
  title: string;
  /** `null` = nothing to add to the headline (the common case). */
  detail: string | null;
  /** `null` = inert confirmation: no button, no sweep, quiet auto-dismiss. */
  action: ToastAction | null;
  tone: ToastTone;
  duration: number;
  /** `true` = the sweep fills and the surface stays; `false` = countdown. */
  persist: boolean;
  vars: ToastToneVars;
  /** Text pushed into the app's single live region on show. */
  announcement: string;
}

/**
 * What the polite live region hears for one confirmation: the outcome, what to
 * know about it, plus the verb so the listener knows a follow-up tap exists.
 * The surface itself is deliberately not a live region — the app keeps exactly
 * one — and a button's label replaces its content for a screen reader, so this
 * string is also what the actionable surface names itself with.
 */
export function toastAnnouncement(
  title: string,
  { detail, action }: { detail?: string | null; action?: ToastAction | null } = {},
): string {
  return [title, detail, action?.label].filter((part): part is string => Boolean(part)).join(" — ");
}

/** Applies the defaults and rejects combinations that cannot be rendered. */
export function resolveToast(options: ToastNotificationOptions): ResolvedToast {
  const tone: ToastTone = options.tone ?? "success";
  const action = options.action ?? null;
  const detail = options.detail?.trim() ? options.detail.trim() : null;
  const persist = options.persist === true && action !== null;
  if (options.persist === true && action === null && process.env.NODE_ENV === "development") {
    console.warn("[toast] `persist` needs an `action` — falling back to the countdown.", options);
  }
  return {
    title: options.title,
    detail,
    action,
    tone,
    duration:
      options.duration ??
      (tone === "warning" ? WARNING_TOAST_DURATION_MS : DEFAULT_TOAST_DURATION_MS),
    persist,
    vars: TOAST_TONES[tone],
    announcement: toastAnnouncement(options.title, { detail, action }),
  };
}
