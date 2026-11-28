/**
 * Event capabilities: the calendar the dashboard drives.
 *
 * Every write here goes through the same server action the wizard calls, with
 * the same arguments it would pass. Nothing is re-implemented: the organizer
 * rule, the owner-only lock, the cross-department copy fan-out, the KAH breach
 * check, the webhook, the audit row and the cache invalidation all come along
 * because the action is the only thing being called.
 *
 * The one thing the HTTP layer adds is the **address**. A logical event is a
 * set of Google copies, so `PUT`/`DELETE` need to know which copy the caller
 * means; `resolveEventTarget` answers that with the same window and the same
 * lookup the `?event=` deep link uses, and the action then re-verifies the lock
 * against Google's live copy rather than trusting this read.
 */

import { eventWindow, resolveEventTarget } from "@/lib/api/eventTarget";
import {
  actionFailure,
  fail,
  ok,
  type EndpointMap,
  type HandlerContext,
  type HandlerResult,
} from "@/lib/api/handler";
import {
  EVENT_CREATE_SPEC,
  EVENT_ID_PARAMS,
  EVENT_LIST_SPEC,
  EVENT_TARGET_SPEC,
  EVENT_UPDATE_SPEC,
  type InputOf,
} from "@/lib/api/inputs";
import { createEvent, deleteEvent, setEventRegistration, updateEvent } from "@/lib/events/actions";
import type { EventActionResult } from "@/lib/events/actions";
import type { CalendarEvent } from "@/lib/events/queries";
import { fetchRangeEvents } from "@/lib/events/queries";
import type { EventRef } from "@/lib/events/targets";
import type { EventFormValues } from "@/lib/events/validate";

type EventCreateInput = InputOf<typeof EVENT_CREATE_SPEC>;
type EventUpdateInput = InputOf<typeof EVENT_UPDATE_SPEC>;
type EventTargetInput = InputOf<typeof EVENT_TARGET_SPEC>;
type EventListInput = InputOf<typeof EVENT_LIST_SPEC>;

/**
 * One event copy, as the API reports it.
 *
 * Deliberately a hand-written projection rather than the `CalendarEvent` the
 * read produces: the schedule model carries presentation (`color`, resolved at
 * read time from the event type) and the payload nests the address inside a
 * `payload` bag. Flattening both keeps the response shape stable when the
 * internal model changes, and it is what lets the response echo back the exact
 * `calendarId` + `date` a caller needs to address the copy again.
 *
 * `googleCalendarId` is not in `CalendarEventPayload`, so there is nothing to
 * strip — but nothing here may reach for it either.
 */
function projectEvent(event: CalendarEvent) {
  const p = event.payload;
  return {
    eventId: p.eventId,
    calendarId: p.calendarId,
    calendarName: p.calendarName,
    googleEventId: p.googleEventId,
    /** The `date` this copy is addressed by on a subsequent PUT/DELETE. */
    date: event.start.slice(0, 10),
    title: event.title,
    start: event.start,
    end: event.end,
    allDay: p.allDay,
    timeOption: p.timeOption,
    startAmPm: p.startAmPm,
    endAmPm: p.endAmPm,
    eventType: p.eventType,
    location: p.location,
    remarks: p.remarks ?? "",
    rawTitle: p.rawTitle,
    creatorId: p.creatorId,
    inviteeUserIds: p.inviteeUserIds,
    inviteeDepartmentIds: p.inviteeDepartmentIds,
    ownerOnlyEdits: p.ownerOnlyEdits,
    registrationEnabled: p.registrationEnabled,
    registrationCap: p.registrationCap,
    outOfCamp: p.outOfCamp,
    overseas: p.overseas,
    pinned: p.pinned,
    pinnedDepartments: p.pinnedDepartments ?? [],
    recurrence: p.recurrence ?? null,
    recurrenceSummary: p.recurrenceSummary ?? null,
    recurringEventId: p.recurringEventId ?? null,
    originalStartTime: p.originalStartTime ?? null,
    occurrenceOverride: p.occurrenceOverride ?? false,
    /** True when the copy was made in Google Calendar, not in this app. */
    external: p.external,
  };
}

/** The event mutations all return this shape; the payload is worth echoing. */
function fromEventAction(result: EventActionResult, okStatus = 200): HandlerResult {
  if (result.ok) {
    return ok(
      {
        eventId: result.eventId,
        copies: result.copies,
        scope: result.scope ?? null,
        successorEventId: result.successorEventId ?? null,
      },
      okStatus,
    );
  }
  return actionFailure(result);
}

/**
 * Resolve the addressed copy and hand it to `run`, or return the 404 that says
 * it could not be resolved.
 *
 * Both failures are 404 and neither widens the search: an unknown calendar is
 * not probed against the others, and an event that is not on that calendar that
 * day is not looked for on another day.
 */
async function withTarget(
  context: HandlerContext,
  run: (target: { ref: EventRef; event: CalendarEvent }) => Promise<HandlerResult>,
): Promise<HandlerResult> {
  const input = context.input as EventTargetInput;
  const target = await resolveEventTarget({
    eventId: context.params.eventId,
    calendarId: input.calendarId,
    date: input.date,
  });
  if (!target.ok) {
    return fail(
      "NOT_FOUND",
      target.reason === "unknown-calendar"
        ? "No department matches that calendarId"
        : "No event copy matches that eventId on that calendar and date",
    );
  }
  return run(target);
}

/** The wizard's payload, with the one server-owned field filled in. */
function toFormValues(
  input: EventCreateInput | EventUpdateInput,
  sessionUserId: string,
): EventFormValues {
  // `recurrence` is the one field the boundary passes through unexamined: it is
  // a `RecurrenceRule`, and `validateEventForm`/`validateRecurrence` is the
  // app's only definition of a valid one. Re-typing it here would be a second
  // definition to keep in sync, so it is carried across as the value it is.
  //
  // `notify` never reaches this function: the caller splits it out first, because
  // it is an option on the *call* and not part of the event.
  const { recurrence, ...rest } = input;
  return {
    ...rest,
    recurrence: recurrence as EventFormValues["recurrence"],
    // The organizer. `resolveEventAuthor` overrides this on both create and
    // edit, so a body cannot name one — which is why the create spec has no
    // `creatorId` key to reject.
    creatorId: sessionUserId,
  };
}

/**
 * The shared shape of every copy-targeting endpoint: addressed by the `{eventId}`
 * path segment plus the `calendarId` + `date` in the query, which together name
 * one Google copy.
 */
const TARGET_ENDPOINT = {
  input: { spec: EVENT_TARGET_SPEC, from: "query" as const },
  params: EVENT_ID_PARAMS,
};

export const eventEndpoints: EndpointMap<
  | "events.list"
  | "events.read"
  | "events.create"
  | "events.update"
  | "events.delete"
  | "events.register"
  | "events.deregister"
> = {
  "events.list": {
    input: { spec: EVENT_LIST_SPEC, from: "query" },
    handler: async (context) => {
      const { calendarId, from, to } = context.input as EventListInput;
      const window = eventWindow(from, to);
      if (!window.ok) {
        return fail("VALIDATION", 'The window must be 1 to 31 days with "to" on or after "from"');
      }
      const events = await fetchRangeEvents({
        months: window.months,
        calendarIds: [calendarId],
        typeFilter: [],
        userFilter: [],
      });
      return ok({ events: events.map(projectEvent), from, to });
    },
  },

  "events.read": {
    ...TARGET_ENDPOINT,
    handler: async (context) =>
      withTarget(context, async ({ event }) => ok({ event: projectEvent(event) })),
  },

  "events.create": {
    input: { spec: EVENT_CREATE_SPEC, from: "body" },
    handler: async (context) => {
      // `notify` is the wizard's toggle, and it travels as an option on the call
      // rather than as a field of the event — which is exactly how `EventForm`
      // sends it on both its save paths.
      const { notify, ...form } = context.input as EventCreateInput;
      return fromEventAction(
        await createEvent(toFormValues(form, context.session.user.id), { notify }),
        201,
      );
    },
  },

  "events.update": {
    ...TARGET_ENDPOINT,
    input: { spec: EVENT_UPDATE_SPEC, from: "body" },
    handler: async (context) => {
      const { notify, scope, ...form } = context.input as EventUpdateInput;
      return withTarget(context, async ({ ref }) =>
        fromEventAction(
          await updateEvent(ref, toFormValues(form, context.session.user.id), scope, { notify }),
        ),
      );
    },
  },

  "events.delete": {
    ...TARGET_ENDPOINT,
    handler: async (context) =>
      withTarget(context, async ({ ref }) =>
        fromEventAction(await deleteEvent(ref, (context.input as EventTargetInput).scope)),
      ),
  },

  "events.register": {
    ...TARGET_ENDPOINT,
    handler: async (context) =>
      withTarget(context, async ({ ref }) =>
        fromEventAction(await setEventRegistration(ref, "register")),
      ),
  },

  "events.deregister": {
    ...TARGET_ENDPOINT,
    handler: async (context) =>
      withTarget(context, async ({ ref }) =>
        fromEventAction(await setEventRegistration(ref, "deregister")),
      ),
  },
};
