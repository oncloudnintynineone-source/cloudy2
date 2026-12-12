/**
 * Month-grid zoom. Unlike the Day/Week (H) timeline zoom (slotZoom.ts), which
 * scales a fixed pixel slot width, the Month view's zoom is applied on top of
 * a **fit-to-width** base: at zoom 1 the grid's day columns are exactly 1/7 of
 * the viewport width (every day visible, no horizontal scroll on any screen);
 * zooming in multiplies that width so the columns widen and the grid overflows
 * into the horizontal pan the dashboard already has for its wide grids.
 *
 * The level is a pure multiplier ≥ 1 of the fit width — there is no level below
 * 1 because the grid can never be narrower than the viewport. It is remembered
 * per device in the UI-state cookie (`dashboard.monthZoom`, see uiState.ts) and
 * is NOT URL-backed — zooming never navigates.
 *
 * The helpers here are pure (no I/O, no React) so the level math is unit-tested
 * without a DOM.
 */

/** Discrete month zoom levels, smallest to largest. 1 = fit to viewport width. */
export const MONTH_ZOOM_LEVELS = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6] as const;
export type MonthZoom = (typeof MONTH_ZOOM_LEVELS)[number];

export const MIN_MONTH_ZOOM = MONTH_ZOOM_LEVELS[0];
export const MAX_MONTH_ZOOM = MONTH_ZOOM_LEVELS[MONTH_ZOOM_LEVELS.length - 1];

/**
 * Coerce an arbitrary decoded value (a remembered cookie `monthZoom`) into a
 * zoom level: a finite number snaps to the nearest level, anything else
 * (absent, non-numeric, non-finite) degrades to `null` so the caller falls
 * back to the fit default. A corrupted cookie must never break a render.
 */
export function clampMonthZoom(raw: unknown): MonthZoom | null {
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return null;
  }
  let best: MonthZoom = MIN_MONTH_ZOOM;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const level of MONTH_ZOOM_LEVELS) {
    const distance = Math.abs(level - raw);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = level;
    }
  }
  return best;
}

/**
 * Step a month zoom level one notch toward `dir` (+1 = zoom in, -1 = zoom
 * out), clamped at the extremes so the buttons disable rather than loop. The
 * minimum level is the fit default (1) — zooming out stops there.
 */
export function stepMonthZoom(zoom: MonthZoom, dir: 1 | -1): MonthZoom {
  const index = MONTH_ZOOM_LEVELS.indexOf(zoom);
  const next = Math.min(MONTH_ZOOM_LEVELS.length - 1, Math.max(0, index + dir));
  return MONTH_ZOOM_LEVELS[next];
}

/** Shared row math for the fit-height helpers (row borders included). */
function fitRowHeight(availableHeightPx: number, rows: number): number | null {
  if (rows <= 0 || !Number.isFinite(availableHeightPx) || availableHeightPx <= 0) {
    return null;
  }
  return (availableHeightPx - rows) / rows;
}

/**
 * Fit-to-height month fill. Mantine sizes each month week row from
 * `--month-view-max-events` — row height = `52px + N * 24px` — so a fractional
 * `N` makes `rows` natural rows (4–6) land exactly inside `availableHeightPx`
 * (minus one row border per row) and the grid fills the bounded box with no
 * vertical scroll. `null` for an unmeasured box so the caller falls back to the
 * library's natural height. The 76px legibility floor (52 + one 24px chip slot)
 * keeps at least one whole chip per row.
 */
export function monthFillEvents(availableHeightPx: number, rows: number): number | null {
  const rowHeight = fitRowHeight(availableHeightPx, rows);
  if (rowHeight === null) {
    return null;
  }
  return (Math.max(76, rowHeight) - 52) / 24;
}

/**
 * The tightest month chip slot that still renders an unclipped title. The month
 * chip root carries **no** inset of its own (globals.css zeroes the library's
 * 1px `padding` so the bar fills its slot and the visible gap between chips is
 * the 2px inline inset only), so a slot of `S` leaves `S − 2` of inner box; the
 * month chip's text is `--c2-grid-chip-fz` (11px) on a 1.1 line-height at `lg`
 * (globals.css, same rule) = 12.1px, and its block padding is dropped there too,
 * so the line box is all that has to fit: `15 − 2 = 13px ≥ 12.1px`. A smaller
 * slot clips ascenders/descenders.
 */
export const MONTH_CHIP_MIN_SLOT_PX = 15;

/**
 * Fitted per-day chip ceiling. Without it a tall fitted row would print the
 * library's 10-chip maximum and the cell would scan as a list of titles instead
 * of a calendar; 8 is the densest the grid goes, and only on rows tall enough to
 * hold eight 15px slots (a 1080p 5-row month). Anything beyond stays on the
 * "+N more" trigger.
 */
export const MONTH_CHIP_CAP = 8;

/**
 * The natural (non-fitted) per-day **ceiling** at every width. Below `lg` the
 * month grid solves its actual count from the rendered events
 * (`naturalMonthChipCount`, `src/lib/events/monthDensity.ts`) and clamps to this
 * — a busy month gets four 24px slots (148px cells), a quiet one fewer. The
 * fitted `lg` grid ignores this in favour of `monthFitChipCount`, and it is the
 * pre-measurement fallback there.
 */
export const MONTH_NATURAL_CHIP_COUNT = 4;

/**
 * Fit-height chip count. Mantine lays month chips as `100 / maxEventsPerDay`
 * rows of the day's event layer, so the chip slot shrinks with the fitted row
 * (slot = `(rowHeight − 52px) / count`). This returns the count that keeps
 * every slot at least `minSlotPx` tall, growing toward `cap` as the fitted rows
 * get taller and shrinking toward 1 as they get shorter; the overflow lands on
 * the existing "+N more" trigger, which rides the day's fixed bottom inset and
 * never collides with the chips. `null` for an unmeasured box so the caller
 * falls back to `MONTH_NATURAL_CHIP_COUNT`.
 *
 * `minSlotPx` is the chip's **physical** floor (`MONTH_CHIP_MIN_SLOT_PX`, 15px
 * — the derivation lives on the constant), not a comfort margin: at 15px the
 * 11px line box (12.1px at the 1.1 line-height globals.css sets for this grid)
 * still fits the 13px inner box, and the library's `@container (max-height:
 * 18px)` auto-size tier cannot drop the text to 9px because globals.css
 * overrides the month chip with a 3-class selector (0-3-0 against that tier's
 * 0-1-0). The count is `floor(content / minSlotPx)` clamped to `1…cap`, so
 * `content / count` is always ≥ `minSlotPx`.
 */
export function monthFitChipCount(
  availableHeightPx: number,
  rows: number,
  cap: number = MONTH_CHIP_CAP,
  minSlotPx: number = MONTH_CHIP_MIN_SLOT_PX,
): number | null {
  const rowHeight = fitRowHeight(availableHeightPx, rows);
  if (rowHeight === null) {
    return null;
  }
  return Math.max(1, Math.min(cap, Math.floor((rowHeight - 52) / minSlotPx)));
}
