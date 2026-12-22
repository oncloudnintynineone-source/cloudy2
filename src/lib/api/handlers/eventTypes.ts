/**
 * Event-type and event-type-group capabilities, plus the rename migration.
 *
 * The migration endpoints are here because the UI has them: Settings → Event
 * Types → Migrate events runs the same chunked rewrite, one POST per chunk with
 * the previous chunk's cursor echoed back. Excluding them would have left the
 * API unable to do something an admin can do from a modal, which is the half of
 * the parity rule that bites when it is forgotten.
 *
 * `cursor` passes through this boundary unexamined. It is a value the action
 * produces and re-validates itself (`isMigrationCursor`), and a second
 * definition of its shape here would be a second thing to keep in sync — and the
 * one that would break first.
 */

import {
  actionFailure,
  fail,
  fromAction,
  ok,
  type EndpointMap,
  type HandlerResult,
} from "@/lib/api/handler";
import {
  EVENT_TYPE_CREATE_SPEC,
  EVENT_TYPE_GROUP_COLLAPSIBLE_SPEC,
  EVENT_TYPE_GROUP_CREATE_SPEC,
  EVENT_TYPE_GROUP_ORDER_SPEC,
  EVENT_TYPE_MIGRATION_FINALIZE_SPEC,
  EVENT_TYPE_MIGRATION_RUN_SPEC,
  ID_PARAMS,
  MOVE_POSITION_SPEC,
} from "@/lib/api/inputs";
import {
  createEventType,
  deleteEventType,
  renameEventType,
  type EventTypeActionResult,
} from "@/lib/eventTypes/actions";
import {
  createEventTypeGroup,
  deleteEventTypeGroup,
  moveEventTypeGroup,
  renameEventTypeGroup,
  reorderEventTypeGroups,
  setEventTypeGroupCollapsible,
} from "@/lib/eventTypes/groupActions";
import { finalizeEventTypeMigration } from "@/lib/eventTypes/migrationActions";
import { runMigrationChunk } from "@/lib/eventTypes/migrationRun";
import type { MigrationCursor } from "@/lib/eventTypes/migration";
import { listEventTypeGroups, listEventTypes } from "@/lib/eventTypes/queries";
import type { EventTypeFormValues } from "@/lib/eventTypes/validate";
import type { InputOf } from "@/lib/api/inputs";

/** Every addressed endpoint in this module is a UUID row. */
const BY_ID = { params: ID_PARAMS };

/**
 * The three bodies this module reads, typed from their own specs.
 *
 * `HandlerContext.input` is `Record<string, unknown>` — the boundary is dynamic
 * by nature — so each handler casts once, at the top, to the shape its spec
 * declares. The cast is a restatement of the spec, not a leap of faith: the spec
 * has already refused anything else.
 */
type EventTypeInput = InputOf<typeof EVENT_TYPE_CREATE_SPEC>;
type GroupNameInput = InputOf<typeof EVENT_TYPE_GROUP_CREATE_SPEC>;
type CollapsibleInput = InputOf<typeof EVENT_TYPE_GROUP_COLLAPSIBLE_SPEC>;
type MoveInput = InputOf<typeof MOVE_POSITION_SPEC>;
type OrderInput = InputOf<typeof EVENT_TYPE_GROUP_ORDER_SPEC>;
type MigrationRunInput = InputOf<typeof EVENT_TYPE_MIGRATION_RUN_SPEC>;
type MigrationFinalizeInput = InputOf<typeof EVENT_TYPE_MIGRATION_FINALIZE_SPEC>;

/**
 * One event type as the settings page sees it.
 *
 * `timeOptions` and `allowedLocations` are the **normalized** arrays the read
 * already resolves (an empty column means "the default", not "nothing"), so the
 * response says what the form will show rather than what the column holds.
 */
function projectEventType(row: Awaited<ReturnType<typeof listEventTypes>>[number]) {
  return {
    id: row.id,
    name: row.name,
    shortname: row.shortname,
    groupId: row.groupId,
    timeOptions: row.timeOptions,
    allowedLocations: row.allowedLocations,
    showRemarks: row.showRemarks,
    showInvitees: row.showInvitees,
    showLocation: row.showLocation,
    showInParadeState: row.showInParadeState,
    excludeFromClash: row.excludeFromClash,
    color: row.color,
  };
}

function fromEventType(result: EventTypeActionResult, okStatus = 200): HandlerResult {
  if (result.ok) {
    // `migration` is the hint the rename returns so the dialog can offer to
    // open the migration prefilled; a test driving a rename needs the same hook.
    return ok({ migration: result.migration ?? null }, okStatus);
  }
  return actionFailure(result);
}

function toFormValues(input: EventTypeInput): EventTypeFormValues {
  return {
    name: input.name,
    shortname: input.shortname,
    timeOptions: input.timeOptions,
    allowedLocations: input.allowedLocations,
    showRemarks: input.showRemarks,
    showInvitees: input.showInvitees,
    showLocation: input.showLocation,
    showInParadeState: input.showInParadeState,
    ...(input.excludeFromClash === undefined ? {} : { excludeFromClash: input.excludeFromClash }),
    ...(input.color === undefined ? {} : { color: input.color }),
    ...(input.groupId === undefined ? {} : { groupId: input.groupId }),
  };
}

export const eventTypeEndpoints: EndpointMap<
  | "eventTypes.list"
  | "eventTypes.create"
  | "eventTypes.update"
  | "eventTypes.delete"
  | "eventTypeGroups.list"
  | "eventTypeGroups.create"
  | "eventTypeGroups.update"
  | "eventTypeGroups.delete"
  | "eventTypeGroups.collapsible"
  | "eventTypeGroups.position"
  | "eventTypeGroups.order"
  | "eventTypeMigrations.run"
  | "eventTypeMigrations.finalize"
> = {
  "eventTypes.list": {
    handler: async () => {
      const rows = await listEventTypes();
      return ok({ eventTypes: rows.map(projectEventType) });
    },
  },

  "eventTypes.create": {
    input: { spec: EVENT_TYPE_CREATE_SPEC, from: "body" },
    handler: async (context) =>
      fromEventType(await createEventType(toFormValues(context.input as EventTypeInput)), 201),
  },

  "eventTypes.update": {
    ...BY_ID,
    input: { spec: EVENT_TYPE_CREATE_SPEC, from: "body" },
    handler: async (context) =>
      fromEventType(
        await renameEventType(context.params.id, toFormValues(context.input as EventTypeInput)),
      ),
  },

  "eventTypes.delete": {
    ...BY_ID,
    handler: async (context) => fromEventType(await deleteEventType(context.params.id)),
  },

  "eventTypeGroups.list": {
    handler: async () => {
      const groups = await listEventTypeGroups();
      return ok({ groups });
    },
  },

  "eventTypeGroups.create": {
    input: { spec: EVENT_TYPE_GROUP_CREATE_SPEC, from: "body" },
    handler: async (context) =>
      fromAction(await createEventTypeGroup((context.input as GroupNameInput).name), 201),
  },

  "eventTypeGroups.update": {
    ...BY_ID,
    input: { spec: EVENT_TYPE_GROUP_CREATE_SPEC, from: "body" },
    handler: async (context) =>
      fromAction(
        await renameEventTypeGroup(context.params.id, (context.input as GroupNameInput).name),
      ),
  },

  "eventTypeGroups.delete": {
    ...BY_ID,
    handler: async (context) => fromAction(await deleteEventTypeGroup(context.params.id)),
  },

  "eventTypeGroups.collapsible": {
    ...BY_ID,
    input: { spec: EVENT_TYPE_GROUP_COLLAPSIBLE_SPEC, from: "body" },
    handler: async (context) =>
      fromAction(
        await setEventTypeGroupCollapsible(
          context.params.id,
          (context.input as CollapsibleInput).collapsible,
        ),
      ),
  },

  "eventTypeGroups.position": {
    ...BY_ID,
    input: { spec: MOVE_POSITION_SPEC, from: "body" },
    handler: async (context) =>
      fromAction(
        await moveEventTypeGroup(context.params.id, (context.input as MoveInput).direction),
      ),
  },

  "eventTypeGroups.order": {
    input: { spec: EVENT_TYPE_GROUP_ORDER_SPEC, from: "body" },
    handler: async (context) => {
      const input = context.input as OrderInput;
      return fromAction(await reorderEventTypeGroups(input.orderedIds, input.movedId));
    },
  },

  "eventTypeMigrations.run": {
    input: { spec: EVENT_TYPE_MIGRATION_RUN_SPEC, from: "body" },
    handler: async (context) => {
      const input = context.input as MigrationRunInput;
      const result = await runMigrationChunk({
        fromName: input.fromName,
        toTypeId: input.toTypeId,
        fromDate: input.fromDate,
        toDate: input.toDate,
        updateTitles: input.updateTitles,
        // Unexamined on purpose: `isMigrationCursor` is the cursor's only
        // definition and the chunk re-validates every value it is handed, so a
        // second shape here would only be a second thing to keep in sync.
        cursor: input.cursor as MigrationCursor | null,
      });
      if (result.ok) {
        return ok({
          scanned: result.scanned,
          matched: result.matched,
          updated: result.updated,
          failed: result.failed,
          errors: result.errors,
          cursor: result.cursor,
          done: result.done,
          calendarCount: result.calendarCount,
          yearCount: result.yearCount,
        });
      }
      // `retryable` is the action's own word for "Google failed, the chunk can
      // be re-sent"; it is exactly the DEPENDENCY/VALIDATION split.
      return fail(result.retryable ? "DEPENDENCY" : "VALIDATION", result.error);
    },
  },

  "eventTypeMigrations.finalize": {
    input: { spec: EVENT_TYPE_MIGRATION_FINALIZE_SPEC, from: "body" },
    handler: async (context) => {
      const input = context.input as MigrationFinalizeInput;
      return fromAction(
        await finalizeEventTypeMigration({
          fromName: input.fromName,
          toName: input.toName,
          toTypeId: input.toTypeId,
          fromDate: input.fromDate,
          toDate: input.toDate,
          updateTitles: input.updateTitles,
          eventsScanned: input.eventsScanned,
          eventsUpdated: input.eventsUpdated,
          failed: input.failed,
          cancelled: input.cancelled,
        }),
      );
    },
  },
};
