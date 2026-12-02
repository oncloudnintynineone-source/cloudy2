import dayjs from "dayjs";

import {
  isDashboardViewKind,
  type DashboardViewKind,
} from "@/lib/dashboardViews/views";
import {
  addDays,
  daysBetween,
  monthGridRows,
  subOneDay,
  weekDays,
  type WeekStart,
} from "@/lib/events/datetime";
import type { CalendarEvent } from "@/lib/events/queries";
import { monthLabel } from "@/lib/events/searchRange";

/**
 * Remembered view previews (docs/dashboard-views.md §1.1, docs/pwa-offline.md
 * §1.18).
 *
 * The view gallery shows each saved view as a live miniature of the last time
 * it was opened. A preview is a compact, derived snapshot — event times and a
 * tone, never titles, notes, event ids or calendar ids — built from the events
 * the dashboard was already showing. That keeps it honest (it is exactly what
 * the user last saw) and cheap: the device never fetches a tab's data just to
 * paint a card.
 *
 * The shape is versioned. A bump invalidates every stored marker, so the
 * renderer can evolve without reading data it no longer understands.
 */

/** Bump when the marker shape or the preview semantics change. */
export const VIEW_PREVIEW_VERSION = 1;

/**
 * Cap on the events a marker keeps. The card is a thumbnail: the month
 * intensity comes from `dayCounts` (exact), and the bar list is a schematic.
 * The cap bounds storage (at most one marker per view, ≤ 20 views).
 */
export const MAX_PREVIEW_EVENTS = 240;

/** Bar list cap for the layout (defensive; far above what a thumbnail shows). */
export const MAX_PREVIEW_BLOCKS = 160;

export const PREVIEW_TONES = ["mine", "external", "other"] as const;
export type PreviewTone = (typeof PREVIEW_TONES)[number];

export interface PreviewEvent {
  /** Naive `YYYY-MM-DD HH:mm:ss`, as stored on `CalendarEvent`. */
  start: string;
  end: string;
  allDay: boolean;
  tone: PreviewTone;
}

export interface StoredViewPreview {
  version: number;
  /** The tab this preview belongs to (also its store key). */
  tabId: string;
  /** The kind that was rendered when the view was last opened. */
  kind: DashboardViewKind;
  savedAt: number;
  /** The shown period: `YYYY-MM` plus the anchor day. */
  month: string;
  date: string;
  /** The account's week start when the preview was taken. */
  weekStartsOn: WeekStart;
  /** Clipped to the visible window, mine-first, capped. */
  events: PreviewEvent[];
  /** Exact count per visible `YYYY-MM-DD` day (drives month cell intensity). */
  dayCounts: Record<string, number>;
}

export interface BuildViewPreviewInput {
  tabId: string;
  kind: DashboardViewKind;
  /** `YYYY-MM` of the shown period. */
  month: string;
  /** `YYYY-MM-DD` anchor (Day/Agenda day, week day, or Month anchor). */
  date: string;
  weekStartsOn: WeekStart;
  savedAt: number;
  /** Events already filtered for this tab (the dashboard's `viewEvents`). */
  events: readonly CalendarEvent[];
  /** Event ids the current user is tagged on (`myEventIds`). */
  mineIds: ReadonlySet<string>;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;

/** The visible `YYYY-MM-DD` days a preview of this kind/period covers. */
export function viewPreviewDays(
  kind: DashboardViewKind,
  month: string,
  date: string,
  weekStartsOn: WeekStart,
): string[] {
  if (kind === "month") {
    const gridStart = weekDays(`${month}-01`, weekStartsOn)[0];
    const rows = monthGridRows(month, weekStartsOn);
    return daysBetween(gridStart, addDays(gridStart, rows * 7 - 1));
  }
  if (kind === "week" || kind === "weekv2" || kind === "weekgrid") {
    return weekDays(date, weekStartsOn);
  }
  return [date];
}

/**
 * The last day an event occupies, in the preview's day grid. Google all-day
 * ends are exclusive (`YYYY-MM-DD 00:00:00` on the day after the last), so the
 * last rendered day steps back once; a timed event's end date is used as-is.
 */
function lastOccupiedDay(event: CalendarEvent): string {
  const startDay = event.start.slice(0, 10);
  const endDay = event.end.slice(0, 10);
  if (endDay <= startDay) {
    return startDay;
  }
  if (event.payload.allDay) {
    return subOneDay(endDay);
  }
  return endDay;
}

/** Pure tone resolution: mine wins over external, which wins over other. */
export function previewToneFor(
  event: Pick<CalendarEvent, "id" | "payload">,
  mineIds: ReadonlySet<string>,
): PreviewTone {
  if (mineIds.has(event.id)) {
    return "mine";
  }
  return event.payload.external ? "external" : "other";
}

/**
 * Build a preview marker from the events a view was last showing. Pure and
 * deterministic (the caller supplies `savedAt`), so the clipping/tone rules
 * are unit-testable without a DOM or IndexedDB.
 */
export function buildViewPreview({
  tabId,
  kind,
  month,
  date,
  weekStartsOn,
  savedAt,
  events,
  mineIds,
}: BuildViewPreviewInput): StoredViewPreview {
  const days = viewPreviewDays(kind, month, date, weekStartsOn);
  const windowStart = days[0];
  const windowEnd = days[days.length - 1];
  const visible = new Set(days);
  const dayCounts: Record<string, number> = {};

  const clipped: { event: CalendarEvent; tone: PreviewTone }[] = [];
  for (const event of events) {
    const startDay = event.start.slice(0, 10);
    const endDay = lastOccupiedDay(event);
    if (endDay < windowStart || startDay > windowEnd) {
      continue;
    }
    // Multi-day events count on every visible day they cover.
    const first = startDay < windowStart ? windowStart : startDay;
    const last = endDay > windowEnd ? windowEnd : endDay;
    for (const day of daysBetween(first, last)) {
      if (visible.has(day)) {
        dayCounts[day] = (dayCounts[day] ?? 0) + 1;
      }
    }
    clipped.push({ event, tone: previewToneFor(event, mineIds) });
  }

  // Mine-first, then chronological, then a stable id tie-break — the same
  // emphasis the month grid gives the user's own entries.
  const toneRank: Record<PreviewTone, number> = { mine: 0, external: 1, other: 2 };
  clipped.sort(
    (a, b) =>
      toneRank[a.tone] - toneRank[b.tone] ||
      a.event.start.localeCompare(b.event.start) ||
      a.event.end.localeCompare(b.event.end) ||
      a.event.id.localeCompare(b.event.id),
  );

  return {
    version: VIEW_PREVIEW_VERSION,
    tabId,
    kind,
    savedAt,
    month,
    date,
    weekStartsOn,
    events: clipped.slice(0, MAX_PREVIEW_EVENTS).map(({ event, tone }) => ({
      start: event.start,
      end: event.end,
      allDay: event.payload.allDay,
      tone,
    })),
    dayCounts,
  };
}

function isPreviewEvent(value: unknown): value is PreviewEvent {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as PreviewEvent;
  return (
    typeof candidate.start === "string" &&
    typeof candidate.end === "string" &&
    typeof candidate.allDay === "boolean" &&
    (PREVIEW_TONES as readonly string[]).includes(candidate.tone)
  );
}

/** Whether a stored value is a current, well-formed preview marker. */
export function isStoredViewPreview(value: unknown): value is StoredViewPreview {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as StoredViewPreview;
  if (
    candidate.version !== VIEW_PREVIEW_VERSION ||
    typeof candidate.tabId !== "string" ||
    candidate.tabId.length === 0 ||
    !isDashboardViewKind(candidate.kind) ||
    typeof candidate.savedAt !== "number" ||
    !Number.isFinite(candidate.savedAt) ||
    typeof candidate.month !== "string" ||
    !MONTH_RE.test(candidate.month) ||
    typeof candidate.date !== "string" ||
    !DATE_RE.test(candidate.date) ||
    (candidate.weekStartsOn !== "monday" && candidate.weekStartsOn !== "sunday") ||
    !Array.isArray(candidate.events) ||
    candidate.events.length > MAX_PREVIEW_EVENTS ||
    !candidate.events.every(isPreviewEvent) ||
    typeof candidate.dayCounts !== "object" ||
    candidate.dayCounts === null
  ) {
    return false;
  }
  return Object.values(candidate.dayCounts).every(
    (count) => typeof count === "number" && Number.isFinite(count) && count >= 0,
  );
}

/**
 * The period a card prints under its preview: `Nov 2026` for Month, the week
 * range for every week kind (matching the dashboard's period label), and the
 * anchor day for Day/Agenda.
 */
export function previewPeriodLabel(
  kind: DashboardViewKind,
  month: string,
  date: string,
  weekStartsOn: WeekStart = "monday",
): string {
  if (kind === "month") {
    return monthLabel(month);
  }
  if (kind === "week" || kind === "weekv2" || kind === "weekgrid") {
    const days = weekDays(date, weekStartsOn);
    return previewDayRangeLabel(days[0], days[6]);
  }
  return dayjs(date).format("D MMM YYYY");
}

/**
 * `7–13 Dec 2026` (same month), `30 Nov – 6 Dec 2026` (same year), or
 * `29 Dec 2025 – 4 Jan 2026` (cross-year). The en dash has no surrounding
 * spaces inside one month; a monospaced app string still reads as one range.
 */
function previewDayRangeLabel(start: string, end: string): string {
  const from = dayjs(start);
  const to = dayjs(end);
  if (from.year() === to.year() && from.month() === to.month()) {
    return `${from.format("D")}–${to.format("D MMM YYYY")}`;
  }
  if (from.year() === to.year()) {
    return `${from.format("D MMM")} – ${to.format("D MMM YYYY")}`;
  }
  return `${from.format("D MMM YYYY")} – ${to.format("D MMM YYYY")}`;
}

/**
 * `Updated 3 Dec 2026` — always with the year. A remembered preview can be
 * arbitrarily old ("forever"), so the year is never noise, and dropping the
 * conditional keeps this pure (no render-time clock) and the card's copy
 * unambiguous at a glance.
 */
export function previewUpdatedLabel(savedAt: number): string {
  return `Updated ${dayjs(savedAt).format("D MMM YYYY")}`;
}

/**
 * The card's status line. Kept pure so the four states are unit-tested and the
 * card component only maps them:
 * - the active view is always **Current**, even before the store hydrates;
 * - before hydration no card may claim **Not opened yet** (it may have a marker
 *   that simply has not been read yet) — it says **Loading preview**;
 * - a remembered marker prints its freshness, otherwise the view is new here.
 */
export function viewCardStatusLabel(input: {
  active: boolean;
  hasPreview: boolean;
  savedAt: number;
  hydrated: boolean;
}): string {
  if (input.active) {
    return "Current";
  }
  if (!input.hydrated) {
    return "Loading preview";
  }
  if (input.hasPreview) {
    return previewUpdatedLabel(input.savedAt);
  }
  return "Not opened yet";
}
