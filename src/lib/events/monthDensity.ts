/**
 * How tall the Month view's day cells need to be, from the events it renders.
 *
 * Below `lg` the month grid document-scrolls and Mantine sizes every day cell
 * from one `maxEventsPerDay` (`52px + n × 24px`). A fixed four slots left quiet
 * months with rows taller than they need, so the dashboard solves `n` from the
 * data instead: the busiest day in the rendered grid, clamped to `[1, cap]`
 * (see `docs/dashboard-views.md` §1.8.2).
 *
 * The per-day walk deliberately mirrors Mantine's `addEventToDayGroups` — every
 * day from the event's **start date through its end date inclusive**, clipped to
 * the grid range — so the solved count always matches the chips the library
 * actually renders (including a multi-day bar, and Google's exclusive all-day
 * end, which the library itself renders across two days). Counting anything
 * narrower would push a day into "+N more" that previously fit.
 *
 * Pure (no I/O, no React) so the solve is unit-tested without a DOM.
 */

import { addDays, monthGridRange, type WeekStart } from "@/lib/events/datetime";

/** The only fields the solve needs from a rendered event. */
export interface MonthDensityEvent {
  /** Naive date-time (`YYYY-MM-DD HH:mm:ss`); only its date part is read. */
  start: string;
  end: string;
}

/**
 * The per-day chip count the Month grid needs for `month`: the largest number of
 * events rendered on any single day of the grid, clamped to `1…cap`. Adjacent
 * months' days are included (they render and range-read too); an event that
 * extends past the grid is clipped to it; an empty month yields 1.
 */
export function naturalMonthChipCount(
  events: readonly MonthDensityEvent[],
  month: string,
  weekStart: WeekStart,
  cap: number,
): number {
  const maxCap = Math.max(1, Math.floor(cap));
  const { start: gridStart, end: gridEnd } = monthGridRange(month, weekStart);
  const counts = new Map<string, number>();
  let busiest = 0;
  for (const event of events) {
    const from = event.start.slice(0, 10);
    const to = event.end.slice(0, 10);
    // Malformed timestamps can't be placed on a day; ignore them rather than
    // letting a NaN date widen the walk.
    if (from.length !== 10 || to.length !== 10 || to < from) {
      continue;
    }
    const first = from > gridStart ? from : gridStart;
    const last = to < gridEnd ? to : gridEnd;
    if (last < first) {
      continue;
    }
    for (let day = first; day <= last; day = addDays(day, 1)) {
      const hits = (counts.get(day) ?? 0) + 1;
      counts.set(day, hits);
      if (hits > busiest) {
        busiest = hits;
        if (busiest >= maxCap) {
          return maxCap;
        }
      }
    }
  }
  return Math.max(1, Math.min(maxCap, busiest));
}
