/**
 * The `/api/v1` capability registry — the whole surface as data.
 *
 * This file is the contract the parity guarantee is checked against, so it is
 * deliberately **data only**: no imports of domain modules, no functions, no
 * `Response`. That is what lets `src/lib/api/capabilities.test.ts` read it
 * alongside the action modules and the route files and fail the build when the
 * three disagree.
 *
 * Two directions are asserted by that test:
 *
 * - **UI ⊆ API** — every export of every `"use server"` module is either a
 *   {@link CAPABILITIES} entry or carries a recorded decision in
 *   [action-decisions.ts](./action-decisions.ts): deferred to a later slice,
 *   excluded on purpose with the reason, or not an action at all. Adding an
 *   action without deciding its status fails CI.
 * - **API ⊄ UI** — a capability names the `uiRoute` whose capability it mirrors,
 *   and its `guard` may not be weaker than that route's own. The API can never
 *   reach a code path the interface does not offer.
 *
 * The binding from an id to real code lives in `src/lib/api/handlers/`, whose
 * exported map is `Record<CapabilityId, Handler>` — an unimplemented capability
 * is a type error, not a runtime 500.
 */

/** The HTTP verb of a capability. One verb per path+id; no method overloading. */
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/**
 * The guard a capability declares.
 *
 * `kah` is the KAH Status page's rule — admin **or** a member of any KAH group —
 * which is neither `session` nor `admin` and cannot be expressed as a role.
 */
export type CapabilityGuard = "session" | "admin" | "kah";

export interface Capability {
  /** Stable identifier: `<resource>.<verb>`. Never reused. */
  id: string;
  method: HttpMethod;
  /** Full path from the site root, with `{param}` placeholders. */
  path: string;
  guard: CapabilityGuard;
  /**
   * The UI route whose capability this mirrors. The parity test parses that
   * page and its ancestor layouts and asserts the declared guard is not weaker
   * than what the page itself enforces.
   */
  uiRoute: string;
  /**
   * `module#export` of the code this endpoint calls, for the guard-consistency
   * check and for a human reading the table. Absent only for a read that goes
   * straight to a query module.
   */
  action?: string;
  /** What it does, and any contract detail a caller cannot infer from the path. */
  note: string;
}

/** Every capability. The test asserts ids and method+path pairs are unique. */
export const CAPABILITIES = [
  // -------------------------------------------------------------------------
  // Events — the calendar the dashboard drives.
  // -------------------------------------------------------------------------
  {
    id: "events.list",
    method: "GET",
    path: "/api/v1/events",
    guard: "session",
    uiRoute: "/dashboard",
    action: "src/lib/events/queries.ts#fetchRangeEvents",
    note: "Cache-backed range read of one department calendar: `calendarId`, `from`, `to` (≤ 31 days). The grid's own read, not a raw Google listing.",
  },
  {
    id: "events.read",
    method: "GET",
    path: "/api/v1/events/{eventId}",
    guard: "session",
    uiRoute: "/dashboard",
    action: "src/lib/api/eventTarget.ts#resolveEventTarget",
    note: "One copy of a logical event, addressed by group id + `calendarId` + `date`. An unknown calendar or month is a 404 — the resolver never widens to other calendars.",
  },
  {
    id: "events.create",
    method: "POST",
    path: "/api/v1/events",
    guard: "session",
    uiRoute: "/dashboard",
    action: "src/lib/events/actions.ts#createEvent",
    note: "The wizard's save. `creatorId` is the only server-owned field and is rejected in a body; `notify` mirrors the wizard's notify toggle.",
  },
  {
    id: "events.update",
    method: "PUT",
    path: "/api/v1/events/{eventId}",
    guard: "session",
    uiRoute: "/dashboard",
    action: "src/lib/events/actions.ts#updateEvent",
    note: "Whole-form replace of the wizard payload plus the copy's `calendarId`/`date`; `scope` is required when the copy belongs to a repeating series.",
  },
  {
    id: "events.delete",
    method: "DELETE",
    path: "/api/v1/events/{eventId}",
    guard: "session",
    uiRoute: "/dashboard",
    action: "src/lib/events/actions.ts#deleteEvent",
    note: "Deletes every linked department copy of the logical event, or one `scope` of a repeating series.",
  },
  {
    id: "events.register",
    method: "POST",
    path: "/api/v1/events/{eventId}/registration",
    guard: "session",
    uiRoute: "/dashboard",
    action: "src/lib/events/actions.ts#setEventRegistration",
    note: "The detail modal's self-toggle: register the signed-in user. Not a partial edit — a registration event is locked to its organizer.",
  },
  {
    id: "events.deregister",
    method: "DELETE",
    path: "/api/v1/events/{eventId}/registration",
    guard: "session",
    uiRoute: "/dashboard",
    action: "src/lib/events/actions.ts#setEventRegistration",
    note: "The other half of the same toggle.",
  },

  // -------------------------------------------------------------------------
  // Users — the admin roster.
  // -------------------------------------------------------------------------
  {
    id: "users.list",
    method: "GET",
    path: "/api/v1/users",
    guard: "admin",
    uiRoute: "/settings/users",
    action: "src/lib/roster/queries.ts#listUsers",
    note: "Every status, with the embedded department and cross-department grants the edit form seeds itself from.",
  },
  {
    id: "users.read",
    method: "GET",
    path: "/api/v1/users/{id}",
    guard: "admin",
    uiRoute: "/settings/users",
    action: "src/lib/roster/queries.ts#listUsers",
    note: "One row of the same projection, grants included.",
  },
  {
    id: "users.create",
    method: "POST",
    path: "/api/v1/users",
    guard: "admin",
    uiRoute: "/settings/users",
    action: "src/lib/roster/actions.ts#createUser",
    note: "Carries the `access` grant list and the own-department role override, exactly as the user form submits them.",
  },
  {
    id: "users.update",
    method: "PUT",
    path: "/api/v1/users/{id}",
    guard: "admin",
    uiRoute: "/settings/users",
    action: "src/lib/roster/actions.ts#updateUser",
    note: "Whole-form replace; the action reconciles Google ACLs against the submitted grant set.",
  },
  {
    id: "users.status",
    method: "PATCH",
    path: "/api/v1/users/{id}",
    guard: "admin",
    uiRoute: "/settings/users",
    action: "src/lib/roster/actions.ts#setUserStatus",
    note: "Activate / deactivate. There is deliberately no DELETE: the UI has no delete-user control, so the API has none either.",
  },

  // -------------------------------------------------------------------------
  // Contacts — the same roster, scoped to what a staff member may see.
  // -------------------------------------------------------------------------
  {
    id: "contacts.list",
    method: "GET",
    path: "/api/v1/contacts",
    guard: "session",
    uiRoute: "/contacts",
    action: "src/lib/roster/queries.ts#listUsers",
    note: "Active users only, projected to the card fields. A separate endpoint from `/users` because the page applies a status filter and a narrower projection — one route for both would let a staff session read inactive rows.",
  },
  {
    id: "me.calendarAccess",
    method: "GET",
    path: "/api/v1/me/calendar-access",
    guard: "session",
    uiRoute: "/dashboard",
    action: "src/lib/roster/actions.ts#getMyCalendarAccess",
    note: "The profile menu's Calendar access modal: the signed-in user's own department plus their grants. Scoped to the session — the unguarded `listUserAccess()` read is admin-only and is not exposed.",
  },

  // -------------------------------------------------------------------------
  // Departments — the Google calendar registry.
  // -------------------------------------------------------------------------
  {
    id: "departments.list",
    method: "GET",
    path: "/api/v1/departments",
    guard: "admin",
    uiRoute: "/settings/departments",
    action: "src/lib/roster/queries.ts#listDepartments",
    note: "Preorder display order, `parentId` included so a client can rebuild the tree. `googleCalendarId` is never projected.",
  },
  {
    id: "departments.read",
    method: "GET",
    path: "/api/v1/departments/{id}",
    guard: "admin",
    uiRoute: "/settings/departments",
    action: "src/lib/roster/queries.ts#listDepartments",
    note: "One department row.",
  },
  {
    id: "departments.create",
    method: "POST",
    path: "/api/v1/departments",
    guard: "admin",
    uiRoute: "/settings/departments",
    action: "src/lib/roster/actions.ts#createDepartment",
    note: "Creates the Google calendar as well as the row. Known defect, unchanged here: the calendar is created before the DB transaction, so a failed create can orphan one.",
  },
  {
    id: "departments.update",
    method: "PUT",
    path: "/api/v1/departments/{id}",
    guard: "admin",
    uiRoute: "/settings/departments",
    action: "src/lib/roster/actions.ts#renameDepartment",
    note: "Whole-form replace (name, colour, parent). A parent change re-ranks the subtree inside the action.",
  },
  {
    id: "departments.delete",
    method: "DELETE",
    path: "/api/v1/departments/{id}",
    guard: "admin",
    uiRoute: "/settings/departments",
    action: "src/lib/roster/actions.ts#deleteDepartment",
    note: "Idempotent, like the UI: a second delete of the same id reports success, because the action reports success for an absent row.",
  },
  {
    id: "departments.position",
    method: "POST",
    path: "/api/v1/departments/{id}/position",
    guard: "admin",
    uiRoute: "/settings/departments",
    action: "src/lib/roster/actions.ts#moveDepartment",
    note: "One step in the preorder (`direction: up|down`). A no-op at either end succeeds, as in the UI.",
  },
  {
    id: "departments.order",
    method: "PUT",
    path: "/api/v1/departments/order",
    guard: "admin",
    uiRoute: "/settings/departments",
    action: "src/lib/roster/actions.ts#reorderDepartments",
    note: "Whole-list renumber. `movedId` is required: the action writes its audit row only for the dragged department, and omitting it silently produces an unaudited reorder.",
  },
  {
    id: "departments.accessSync",
    method: "POST",
    path: "/api/v1/departments/{id}/access/sync",
    guard: "admin",
    uiRoute: "/settings/departments",
    action: "src/lib/roster/actions.ts#getDepartmentAccess",
    note: "A POST, not a GET: the read reconciles assigned readers into Google's ACLs, so it writes. There is no side-effect-free GET equivalent, because the UI has none either.",
  },
  {
    id: "departments.accessGrant",
    method: "POST",
    path: "/api/v1/departments/{id}/access",
    guard: "admin",
    uiRoute: "/settings/departments",
    action: "src/lib/roster/actions.ts#grantDepartmentAccess",
    note: "Additional access for a non-roster email; `role` is reader | writer | owner, the three levels `ACCESS_ROLE_OPTIONS` offers in the access panel. A roster user's email is refused (409) — that belongs on the user's own settings.",
  },
  {
    id: "departments.accessUpdate",
    method: "PUT",
    path: "/api/v1/departments/{id}/access",
    guard: "admin",
    uiRoute: "/settings/departments",
    action: "src/lib/roster/actions.ts#updateDepartmentAccess",
    note: "Change an existing additional-access rule's role.",
  },
  {
    id: "departments.accessRevoke",
    method: "POST",
    path: "/api/v1/departments/{id}/access/revoke",
    guard: "admin",
    uiRoute: "/settings/departments",
    action: "src/lib/roster/actions.ts#revokeDepartmentAccess",
    note: "A POST with the email in the body: an ACL rule is addressed by an email that cannot be a path segment without encoding surprises.",
  },
  {
    id: "departments.accessRole",
    method: "GET",
    path: "/api/v1/departments/{id}/access-role",
    guard: "admin",
    uiRoute: "/settings/users",
    action: "src/lib/roster/actions.ts#getAssignedAccessRole",
    note: "The live Google role one email holds on this calendar — the user form's non-removable own-department row.",
  },

  // -------------------------------------------------------------------------
  // Event types and their display groups.
  // -------------------------------------------------------------------------
  {
    id: "eventTypes.list",
    method: "GET",
    path: "/api/v1/event-types",
    guard: "admin",
    uiRoute: "/settings/event-types",
    action: "src/lib/eventTypes/queries.ts#listEventTypes",
    note: "Normalized time options, allowed locations and field-visibility flags.",
  },
  {
    id: "eventTypes.create",
    method: "POST",
    path: "/api/v1/event-types",
    guard: "admin",
    uiRoute: "/settings/event-types",
    action: "src/lib/eventTypes/actions.ts#createEventType",
    note: "The three `show*` flags default to true when omitted, so a PUT that omits one flips it — send the whole form.",
  },
  {
    id: "eventTypes.update",
    method: "PUT",
    path: "/api/v1/event-types/{id}",
    guard: "admin",
    uiRoute: "/settings/event-types",
    action: "src/lib/eventTypes/actions.ts#renameEventType",
    note: "Whole-form replace. An omitted `groupId` ungroups the type, matching the form's own clear control.",
  },
  {
    id: "eventTypes.delete",
    method: "DELETE",
    path: "/api/v1/event-types/{id}",
    guard: "admin",
    uiRoute: "/settings/event-types",
    action: "src/lib/eventTypes/actions.ts#deleteEventType",
    note: "Idempotent, like the UI.",
  },
  {
    id: "eventTypeGroups.list",
    method: "GET",
    path: "/api/v1/event-type-groups",
    guard: "admin",
    uiRoute: "/settings/event-types",
    action: "src/lib/eventTypes/queries.ts#listEventTypeGroups",
    note: "Display order plus the `collapsible` flag the filter sheet and wizard read.",
  },
  {
    id: "eventTypeGroups.create",
    method: "POST",
    path: "/api/v1/event-type-groups",
    guard: "admin",
    uiRoute: "/settings/event-types",
    action: "src/lib/eventTypes/groupActions.ts#createEventTypeGroup",
    note: "Name only; the order is assigned by the action.",
  },
  {
    id: "eventTypeGroups.update",
    method: "PUT",
    path: "/api/v1/event-type-groups/{id}",
    guard: "admin",
    uiRoute: "/settings/event-types",
    action: "src/lib/eventTypes/groupActions.ts#renameEventTypeGroup",
    note: "Renames the group. `collapsible` is a separate PATCH because the UI toggles it independently.",
  },
  {
    id: "eventTypeGroups.delete",
    method: "DELETE",
    path: "/api/v1/event-type-groups/{id}",
    guard: "admin",
    uiRoute: "/settings/event-types",
    action: "src/lib/eventTypes/groupActions.ts#deleteEventTypeGroup",
    note: "Ungroups the group's types (the FK is `ON DELETE SET NULL`). Idempotent, like the UI.",
  },
  {
    id: "eventTypeGroups.collapsible",
    method: "PATCH",
    path: "/api/v1/event-type-groups/{id}",
    guard: "admin",
    uiRoute: "/settings/event-types",
    action: "src/lib/eventTypes/groupActions.ts#setEventTypeGroupCollapsible",
    note: "The one narrow write: `{ collapsible: boolean }`.",
  },
  {
    id: "eventTypeGroups.position",
    method: "POST",
    path: "/api/v1/event-type-groups/{id}/position",
    guard: "admin",
    uiRoute: "/settings/event-types",
    action: "src/lib/eventTypes/groupActions.ts#moveEventTypeGroup",
    note: "One step (`direction: up|down`); a no-op at either end succeeds.",
  },
  {
    id: "eventTypeGroups.order",
    method: "PUT",
    path: "/api/v1/event-type-groups/order",
    guard: "admin",
    uiRoute: "/settings/event-types",
    action: "src/lib/eventTypes/groupActions.ts#reorderEventTypeGroups",
    note: "Whole-list renumber; `movedId` required for the same audit reason as the department reorder.",
  },
  {
    id: "eventTypeMigrations.run",
    method: "POST",
    path: "/api/v1/event-type-migrations",
    guard: "admin",
    uiRoute: "/settings/event-types",
    action: "src/lib/eventTypes/migrationRun.ts#runMigrationChunk",
    note: "One bounded chunk of a rename migration, cursor in / cursor out. Exposed because a rename without it leaves stale notes — a state no test should have to clean up by hand. The guard lives in the route, as it does for the existing internal migrate endpoint.",
  },
  {
    id: "eventTypeMigrations.finalize",
    method: "POST",
    path: "/api/v1/event-type-migrations/finalize",
    guard: "admin",
    uiRoute: "/settings/event-types",
    action: "src/lib/eventTypes/migrationActions.ts#finalizeEventTypeMigration",
    note: "Audits the finished run and rewrites saved tab filters that still name the old type.",
  },

  // -------------------------------------------------------------------------
  // KAH groups.
  // -------------------------------------------------------------------------
  {
    id: "kahGroups.list",
    method: "GET",
    path: "/api/v1/kah-groups",
    guard: "kah",
    uiRoute: "/kah-status",
    action: "src/lib/kah/queries.ts#listKahGroupsWithMembers",
    note: "Every group with its roster: the KAH Status page shows every member every group, so the read is not admin-only.",
  },
  {
    id: "kahGroups.read",
    method: "GET",
    path: "/api/v1/kah-groups/{id}",
    guard: "kah",
    uiRoute: "/kah-status",
    action: "src/lib/kah/queries.ts#listKahGroupsWithMembers",
    note: "One group of the same projection.",
  },
  {
    id: "kahGroups.create",
    method: "POST",
    path: "/api/v1/kah-groups",
    guard: "admin",
    uiRoute: "/settings/kah-groups",
    action: "src/lib/kah/actions.ts#createKahGroup",
    note: "`memberIds` is a roster id list; the action drops unknown ids.",
  },
  {
    id: "kahGroups.update",
    method: "PUT",
    path: "/api/v1/kah-groups/{id}",
    guard: "admin",
    uiRoute: "/settings/kah-groups",
    action: "src/lib/kah/actions.ts#updateKahGroup",
    note: "Whole-form replace including the membership set.",
  },
  {
    id: "kahGroups.delete",
    method: "DELETE",
    path: "/api/v1/kah-groups/{id}",
    guard: "admin",
    uiRoute: "/settings/kah-groups",
    action: "src/lib/kah/actions.ts#deleteKahGroup",
    note: "Idempotent, like the UI.",
  },
] as const satisfies readonly Capability[];

/** Every registered capability id. The handler map must cover exactly these. */
export type CapabilityId = (typeof CAPABILITIES)[number]["id"];

/** Lookup by id. Built once at module load. */
export const CAPABILITY_BY_ID: ReadonlyMap<string, Capability> = new Map<string, Capability>(
  CAPABILITIES.map((capability) => [capability.id, capability]),
);

/** Lookup by `METHOD /path`, for the route-file cross-check. */
export function capabilityKey(method: HttpMethod, path: string): string {
  return `${method} ${path}`;
}
