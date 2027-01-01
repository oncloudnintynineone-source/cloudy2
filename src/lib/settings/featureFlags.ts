/**
 * Feature-flag registry (Settings → Feature Flags). Each entry is a typed,
 * pure-data definition whose `key` must equal the `settings` column name the
 * flag is stored in. The settings page renders one labeled control per
 * registered flag and `getFeatureFlags` / `updateFeatureFlags` read and write
 * through the registry — so shipping a future flag is: add the column to
 * `src/db/schema.ts`, add one entry here, and nothing else changes.
 *
 * Flags that have finished their live A/B trial are retired: their winning
 * variant is locked in `LOCKED_VARIANTS`, their settings column/control is
 * removed, and consumers read the constant instead. See `docs/feature-flags.md`.
 *
 * Kept free of I/O and framework code so it unit-tests without a database.
 */

import { MOTION_PROFILE_OPTIONS, type MotionProfile } from "@/lib/motion/profile";

export interface FeatureFlagDef<TKey extends string = string, TOption extends string = string> {
  /** Must match the `settings` column name (camelCase) the flag is stored in. */
  key: TKey;
  /** UI label shown on the Feature Flags page. */
  label: string;
  /** Short description shown under the label. */
  description: string;
  /** Closed set of allowed values; also the SegmentedControl's options. */
  options: readonly TOption[];
  /** Display caption for each option (parallel to `options`). */
  optionLabels: Record<TOption, string>;
  /** Value used when the stored value is missing, blank or unknown. */
  defaultValue: TOption;
}

// --- Locked-in variants ----------------------------------------------------
//
// The winners of the retired A/B flags. These are fixed in code (no settings
// column, no admin control); components still implement the other variants,
// but the app always resolves these values.

export type PinnedTickerIndicator = "classic" | "split" | "segmented" | "badge" | "stacked";
export type TranslucencyLevel = "subtle" | "medium" | "strong";
export type ReorderDrag = "drag" | "arrowsDrag" | "arrows";
export type BottomNavVariant = "wide" | "medium" | "tight";
export type WizardStepIndicator = "rail" | "guided" | "classic";

export const LOCKED_VARIANTS = {
  /** Split pill — two-tone counter + countdown chip. */
  pinnedTickerIndicator: "split",
  /** Subtle — the most see-through frosted-glass level. */
  translucencyLevel: "subtle",
  /** Drag only — handle-based reorder, no up/down chevrons. */
  reorderDrag: "drag",
  /** Tight — 72px mobile scrolling-rail tiles. */
  bottomNavVariant: "tight",
  /** Labels + step list — desktop labels, mobile step list. */
  wizardStepIndicator: "guided",
} as const satisfies {
  pinnedTickerIndicator: PinnedTickerIndicator;
  translucencyLevel: TranslucencyLevel;
  reorderDrag: ReorderDrag;
  bottomNavVariant: BottomNavVariant;
  wizardStepIndicator: WizardStepIndicator;
};

// --- Live flags ------------------------------------------------------------
//
// `savedEventToastVariant` was retired by *deletion*, not locking: its four
// post-save presentations collapsed into one surface (the Toast Notification,
// `docs/toast-notification.md`), so there is no winner to pin and no variant
// left in code.

export const motionProfileFlag: FeatureFlagDef<"motionProfile", MotionProfile> = {
  key: "motionProfile",
  label: "Motion profile",
  description:
    "How the app's animations move — every transition, reveal and modal zoom " +
    "follows one shared cadence. Calm is slower and softer, Standard is the " +
    "tuned default, Snappy is fast and crisp with no overshoot, and Playful " +
    "travels further with an iOS-style springy pop that settles once. " +
    "Reduced-motion and low-end devices " +
    "always collapse the motion regardless of this setting. Toggle to compare " +
    "the profiles live, then keep the one you want.",
  options: MOTION_PROFILE_OPTIONS,
  optionLabels: {
    calm: "Calm",
    standard: "Standard",
    snappy: "Snappy",
    playful: "Playful",
  },
  defaultValue: "standard",
};

/**
 * The desktop calendar chrome — both variants are **one** sticky row; they
 * differ in what the row spends its width on. `rail` keeps the full view rail
 * (tabs + Add view + All views) in the same row as the period label, the
 * chevrons, filter/date and the two primary actions, so the grid gets the row
 * the old two-row chrome used to spend; `compact` folds the rail behind a view
 * trigger inside a navigator slab. The rail has its own two steps: while the row
 * cannot pay for the "New event" / "Quick links" labels *and* leave the view
 * strip whole (~999–1178px of row), those two buttons render as icon squares so
 * the views keep their room. Below 800px the compact row renders either way —
 * there is no room for a rail next to the date controls.
 */
export type DesktopChrome = "rail" | "compact";

export const DESKTOP_CHROME_OPTIONS = ["rail", "compact"] as const;

export const desktopChromeFlag: FeatureFlagDef<"desktopChrome", DesktopChrome> = {
  key: "desktopChrome",
  label: "Desktop calendar chrome",
  description:
    "How the calendar's single desktop row spends its width. Single-row rail " +
    "keeps your saved views visible beside the date, the ‹ › steppers and the " +
    "New event / Quick links buttons — the rail pans when there are more views " +
    "than fit, and the ⌄ button always opens the full view list. Compact " +
    "navigator folds the views behind one trigger button, which leaves the row " +
    "roomier but hides which views exist. Both are a single row, so the calendar " +
    "keeps the height either way. The rail also needs room to exist: with the " +
    "sidebar expanded the window has to be about 1270px wide (the row itself " +
    "needs 999px of it), and between there and about 1450px its New event / " +
    "Quick links buttons shrink to icon squares so the views keep their room. " +
    "Below 800px the compact row renders whichever " +
    "option is picked — so on a small laptop both choices look the same. " +
    "Toggle to compare them live.",
  options: DESKTOP_CHROME_OPTIONS,
  optionLabels: {
    rail: "Single-row rail",
    compact: "Compact navigator",
  },
  defaultValue: "rail",
};

export const FEATURE_FLAGS = [motionProfileFlag, desktopChromeFlag] as const;
export type FeatureFlagKey = (typeof FEATURE_FLAGS)[number]["key"];

/** True when the locked reorder mode shows the drag handle. */
export function isReorderDragEnabled(value: string | undefined): boolean {
  return value === "drag" || value === "arrowsDrag";
}

/** True when the locked reorder mode shows the up/down chevrons. */
export function isReorderArrowsEnabled(value: string | undefined): boolean {
  return value === "arrows" || value === "arrowsDrag";
}

export function isFeatureFlagKey(value: unknown): value is FeatureFlagKey {
  return FEATURE_FLAGS.some((def) => def.key === value);
}

/**
 * Resolve a flag's stored value against its definition: a non-string or an
 * option outside the def's closed set falls back to the default, so stale or
 * hand-edited rows can never produce an invalid value.
 */
export function resolveFlagValue<TOption extends string>(
  def: FeatureFlagDef<string, TOption>,
  stored: unknown,
): TOption {
  return typeof stored === "string" && (def.options as readonly string[]).includes(stored)
    ? (stored as TOption)
    : def.defaultValue;
}

/** Resolve every registered flag from a raw settings row's record. */
export function normalizeFeatureFlags(
  raw: Record<string, unknown>,
): Record<FeatureFlagKey, string> {
  const out: Record<string, string> = {};
  for (const def of FEATURE_FLAGS as readonly FeatureFlagDef[]) {
    out[def.key] = resolveFlagValue(def, raw[def.key]);
  }
  return out as Record<FeatureFlagKey, string>;
}

export interface FeatureFlagsErrors {
  [key: string]: string | undefined;
}

/** Flag keys whose value isn't one of their closed option set. */
export function validateFeatureFlags(values: Record<FeatureFlagKey, string>): FeatureFlagsErrors {
  const errors: FeatureFlagsErrors = {};
  for (const def of FEATURE_FLAGS) {
    if (!(def.options as readonly string[]).includes(values[def.key])) {
      errors[def.key] = "Choose one of the available options";
    }
  }
  return errors;
}
