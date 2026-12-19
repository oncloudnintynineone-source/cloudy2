// The desktop chrome row's width budget (docs/dashboard-views.md §1.1,
// docs/desktop-responsive.md §1.4).
//
// At `lg`+ the chrome is ONE row in both `desktopChrome` shapes. The `rail`
// shape puts the saved views in the row beside the date controls; it only
// renders when the row element's own measured `offsetWidth` — which the
// component reads, so the user-collapsible sidebar counts for free — can pay
// for the row's chrome AND still leave the view strip whole. Below that the
// `compact` navigator slab renders instead. Between the rail's floor and the
// point where the two primary actions can afford their labels again, they
// render as icon squares: giving up the labels first is what lets a 1280px
// laptop keep its views in a rail instead of folding them away.
//
// The budgets below were MEASURED in the browser (two independent probes
// agree), not estimated — the old single 840px row threshold was a guess and
// left the rail just 131-187px of strip at the moment it appeared. The
// component owns the measurement (a ResizeObserver on the row element, which
// fills its container in both shapes, so swapping shapes can never change
// what is measured); this module owns the arithmetic and the decision.
// Pure + unit-tested.

import type { DesktopChrome } from "@/lib/settings/featureFlags";

// Everything in the row except the rail and the Back-to-Today pill: divider +
// period-label floor + ‹ › + the two labelled actions + filter + date + the
// rail's own ⌄, plus the gaps between them. Read off `row - railStride` at two
// row widths (1168 → 515, 1008 → 355) and confirmed from the off-today pass
// (1344 → 574, with the single-view rail's ⌄ absent: +40 ⇒ 814).
export const ROW_CHROME_PX = 653;
// What the two action labels cost over their icon squares: "New event" 125 and
// "Quick links" 127 measured, against 36px squares.
export const ACTION_LABEL_PX = 180;
// The labelled Back-to-Today pill plus its gap. It is inside the rail's budget
// on purpose: the pill never has to collapse to its icon any more.
export const TODAY_PILL_PX = 156;
// The strip the views must get before the rail is worth choosing: ~three short
// names, or two of the long ones, plus the rail's own +/⌄.
export const RAIL_MIN_STRIP_PX = 370;
// Rail instead of the compact navigator: the actions have already given up their
// labels, so this is the row that still leaves the strip whole. ≈ a 1271px window
// with the 240px sidebar open (≈1095px with it collapsed to the icon rail).
export const RAIL_MIN_ROW_PX = ROW_CHROME_PX - ACTION_LABEL_PX + TODAY_PILL_PX + RAIL_MIN_STRIP_PX;
// The two actions regain their labels once the row can pay for them *and* keep
// the strip whole — ≈ a 1451px window open, ≈1275px collapsed. Between the two
// thresholds the rail is full-width with square actions, which is what lets a
// 1280px laptop keep its views instead of folding them into the navigator.
export const RAIL_LABEL_ACTIONS_ROW_PX = ROW_CHROME_PX + TODAY_PILL_PX + RAIL_MIN_STRIP_PX;

export interface RailChromeConditions {
  /** The org-wide `desktopChrome` flag (Settings → Feature Flags). */
  desktopChrome: DesktopChrome;
  /** The "wide desktop" band (`>= 800px`) — the only band a rail can exist in. */
  isWideDesktop: boolean;
  /** The narrow desktop band (640-799px): no rail can fit, actions go square. */
  isNarrowDesktop: boolean;
  /** The row element's own measured `offsetWidth` (0 before it mounts). */
  rowWidth: number;
}

export interface RailChromeDecision {
  /** The `rail` shape renders, instead of the `compact` navigator slab. */
  useRail: boolean;
  /** The two primary actions render as icon squares instead of labels. */
  iconOnlyActions: boolean;
}

/**
 * Which desktop chrome shape the row takes, and whether its two primary
 * actions keep their labels.
 *
 * Width-driven only — never month/page state — so the row shape can never flip
 * as the user pages periods. The narrow band is rail-scoped on purpose: the
 * compact slab already decides its own action size and has room for the labels
 * at every width it renders, so only the rail's two tiers need this decision.
 */
export function pickRailChrome(conditions: RailChromeConditions): RailChromeDecision {
  const { desktopChrome, isWideDesktop, isNarrowDesktop, rowWidth } = conditions;
  const useRail = desktopChrome === "rail" && isWideDesktop && rowWidth >= RAIL_MIN_ROW_PX;
  const iconOnlyActions = isNarrowDesktop || (useRail && rowWidth < RAIL_LABEL_ACTIONS_ROW_PX);
  return { useRail, iconOnlyActions };
}