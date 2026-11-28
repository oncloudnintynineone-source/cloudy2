/**
 * Addressing one event copy over HTTP.
 *
 * A logical event has no single row: it is a set of Google copies fanned out
 * across department calendars, and a copy of a repeating series is further
 * identified by its occurrence. The app already solves this for the `?event=`
 * deep link, and this module deliberately reuses that exact machinery rather
 * than inventing a second resolver:
 *
 * - `calendarId` and `date` are **required**. The deep link can fall back to
 *   scanning every calendar when its `_eventCal` hint is missing; an HTTP
 *   caller always tapped a specific copy, and an unbounded scan would turn one
 *   typo'd id into a fetch across every department and two months.
 * - The month window is `deepLinkMonths(date)` — the target's month plus the
 *   previous one, because the app's fixed UTC+8 clock means an early-morning
 *   SGT event is stored under the previous UTC month. Narrowing to a single
 *   month would 404 on events the UI opens happily; widening further would be a
 *   capability the UI does not have.
 * - An unknown calendar or an event that is not there is a **404**. The resolver
 *   never falls back to another calendar, another month, or "closest match".
 *
 * The resolver produces the `EventRef` the actions take. It does not authorize
 * anything: `updateEvent`/`deleteEvent` re-run `verifyStoredGuard` against
 * Google's live copy, so a stale read cannot smuggle an edit past a lock that
 * has since been set.
 */

import { monthsInRange } from "@/lib/events/datetime";
import { deepLinkMonths, findEventByGroupId } from "@/lib/events/deepLink";
import { listCalendars, fetchRangeEvents, type CalendarEvent } from "@/lib/events/queries";
import { eventRefFromCalendarEvent, type EventRef } from "@/lib/events/targets";

/** The widest window `GET /events` will read in one call. */
export const MAX_EVENT_WINDOW_DAYS = 31;

export type EventTargetFailure =
  /** The id is not a department calendar this app knows. Never probed further. */
  | "unknown-calendar"
  /** The calendar is real, but that group id has no copy on it that day. */
  | "event-not-found";

export type EventTargetResult =
  { ok: true; event: CalendarEvent; ref: EventRef } | { ok: false; reason: EventTargetFailure };

/**
 * Resolve one copy of a logical event on one calendar on one day.
 *
 * `eventId` is the notes-block group id (the `?event=` deep link's `event`
 * param), not a Google id — which is what makes the address stable across the
 * per-department copies and across a re-sync.
 */
export async function resolveEventTarget(params: {
  eventId: string;
  calendarId: string;
  date: string;
}): Promise<EventTargetResult> {
  // Unknown calendar first: it is a cheap DB-cached lookup, and it keeps a bad
  // id from reaching the events cache with a Google calendar id we never had.
  const calendars = await listCalendars();
  if (!calendars.some((calendar) => calendar.id === params.calendarId)) {
    return { ok: false, reason: "unknown-calendar" };
  }

  const events = await fetchTargetEvents(params.calendarId, params.date);
  const event = findEventByGroupId(events, params.eventId, params.date);
  if (!event) {
    return { ok: false, reason: "event-not-found" };
  }
  return { ok: true, event, ref: eventRefFromCalendarEvent(event) };
}

/**
 * The cache-backed read a target lookup runs: one calendar, the deep link's own
 * month window, no type or user filter (the filters belong to a dashboard tab,
 * and a deep link must resolve its target regardless of them).
 */
async function fetchTargetEvents(calendarId: string, date: string): Promise<CalendarEvent[]> {
  return fetchRangeEvents({
    months: deepLinkMonths(date),
    calendarIds: [calendarId],
    typeFilter: [],
    userFilter: [],
  });
}

export type EventWindowFailure =
  /** `to` before `from`, or a window wider than {@link MAX_EVENT_WINDOW_DAYS}. */
  "invalid-window";

export type EventWindow =
  { ok: true; months: string[] } | { ok: false; reason: EventWindowFailure };

/**
 * Validate a `from`/`to` pair and turn it into the months to read.
 *
 * The bound is the point of the endpoint: an unbounded range read fans out
 * across every month in the window, and a test that asks for ten years would
 * make the app fetch ten years of Google data — work no UI action can trigger.
 * The dashboard never shows more than a month grid at a time, so a month is the
 * ceiling the interface actually offers.
 */
export function eventWindow(from: string, to: string): EventWindow {
  const days = daysInclusive(from, to);
  if (days === null || days < 1 || days > MAX_EVENT_WINDOW_DAYS) {
    return { ok: false, reason: "invalid-window" };
  }
  return { ok: true, months: monthsInRange(`${from} 00:00:00`, `${to} 23:59:59`) };
}

/** Inclusive day count between two civil dates, or null when `to` precedes `from`. */
function daysInclusive(from: string, to: string): number | null {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) {
    return null;
  }
  return Math.round((end - start) / 86_400_000) + 1;
}
