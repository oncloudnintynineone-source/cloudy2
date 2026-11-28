/**
 * Department capabilities: the Google calendar registry behind Settings →
 * Departments.
 *
 * Reads project the `calendars` row by hand. The row carries `googleCalendarId`,
 * which is the app's private handle on a Google resource: the interface never
 * shows it, and echoing it would let a test start depending on a value that
 * changes when an admin re-points a department at a different calendar.
 *
 * The access endpoints are the interesting shape. `POST /access/sync` is a POST
 * and not a GET because reading a department's access *reconciles* assigned
 * readers into Google's ACLs — it writes. The UI has no side-effect-free read
 * either, so the API offers none: a `GET` that silently changed an ACL would be
 * the single most misleading thing this surface could do.
 */

import { actionFailure, ok, type EndpointMap } from "@/lib/api/handler";
import {
  DEPARTMENT_ACCESS_REVOKE_SPEC,
  DEPARTMENT_ACCESS_ROLE_QUERY_SPEC,
  DEPARTMENT_ACCESS_SPEC,
  DEPARTMENT_CREATE_SPEC,
  DEPARTMENT_ORDER_SPEC,
  ID_PARAMS,
  MOVE_POSITION_SPEC,
} from "@/lib/api/inputs";
import {
  createDepartment,
  deleteDepartment,
  getAssignedAccessRole,
  getDepartmentAccess,
  grantDepartmentAccess,
  moveDepartment,
  renameDepartment,
  reorderDepartments,
  revokeDepartmentAccess,
  updateDepartmentAccess,
  type RosterActionResult,
  type ShareActionResult,
} from "@/lib/roster/actions";
import { listDepartments } from "@/lib/roster/queries";
import type { CalendarFormValues } from "@/lib/roster/validate";
import type { InputOf } from "@/lib/api/inputs";

/** Every department endpoint except the order one is addressed by a UUID. */
const BY_ID = { params: ID_PARAMS };

/**
 * The bodies this module reads, typed from their own specs.
 *
 * `HandlerContext.input` is `Record<string, unknown>` — the boundary is dynamic
 * by nature — so each handler casts once to the shape its spec declares. The
 * cast restates the spec rather than trusting a hope: the spec has already
 * refused every other shape.
 */
type DepartmentInput = InputOf<typeof DEPARTMENT_CREATE_SPEC>;
type MoveInput = InputOf<typeof MOVE_POSITION_SPEC>;
type OrderInput = InputOf<typeof DEPARTMENT_ORDER_SPEC>;
type AccessInput = InputOf<typeof DEPARTMENT_ACCESS_SPEC>;
type EmailInput = InputOf<typeof DEPARTMENT_ACCESS_REVOKE_SPEC>;

/** The department row, minus the Google handle. */
function projectDepartment(row: {
  id: string;
  name: string;
  color: string | null;
  parentId: string | null;
  sortOrder: number;
}) {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    parentId: row.parentId,
    sortOrder: row.sortOrder,
  };
}

function fromRoster(result: RosterActionResult, okStatus = 200) {
  if (result.ok) {
    return ok({ warnings: result.warnings ?? [] }, okStatus);
  }
  return actionFailure(result);
}

function fromShare(result: ShareActionResult, okStatus = 200) {
  return result.ok ? ok({}, okStatus) : actionFailure(result);
}

function toCalendarForm(input: DepartmentInput): CalendarFormValues {
  return {
    name: input.name,
    ...(input.color === undefined ? {} : { color: input.color }),
    ...(input.parentId === undefined ? {} : { parentId: input.parentId }),
  };
}

export const departmentEndpoints: EndpointMap<
  | "departments.list"
  | "departments.read"
  | "departments.create"
  | "departments.update"
  | "departments.delete"
  | "departments.position"
  | "departments.order"
  | "departments.accessSync"
  | "departments.accessGrant"
  | "departments.accessUpdate"
  | "departments.accessRevoke"
  | "departments.accessRole"
> = {
  "departments.list": {
    handler: async () => {
      const rows = await listDepartments();
      // Already in display order (sortOrder then name); `parentId` lets a client
      // rebuild the tree the page renders.
      return ok({ departments: rows.map(projectDepartment) });
    },
  },

  "departments.read": {
    ...BY_ID,
    handler: async (context) => {
      const rows = await listDepartments();
      const row = rows.find((candidate) => candidate.id === context.params.id);
      if (!row) {
        return actionFailure({ ok: false, error: "No department has that id", code: "NOT_FOUND" });
      }
      return ok({ department: projectDepartment(row) });
    },
  },

  "departments.create": {
    input: { spec: DEPARTMENT_CREATE_SPEC, from: "body" },
    handler: async (context) =>
      fromRoster(await createDepartment(toCalendarForm(context.input as DepartmentInput)), 201),
  },

  "departments.update": {
    ...BY_ID,
    input: { spec: DEPARTMENT_CREATE_SPEC, from: "body" },
    handler: async (context) =>
      fromRoster(
        await renameDepartment(context.params.id, toCalendarForm(context.input as DepartmentInput)),
      ),
  },

  "departments.delete": {
    ...BY_ID,
    handler: async (context) => fromRoster(await deleteDepartment(context.params.id)),
  },

  "departments.position": {
    ...BY_ID,
    input: { spec: MOVE_POSITION_SPEC, from: "body" },
    handler: async (context) =>
      fromRoster(await moveDepartment(context.params.id, (context.input as MoveInput).direction)),
  },

  "departments.order": {
    input: { spec: DEPARTMENT_ORDER_SPEC, from: "body" },
    handler: async (context) => {
      const input = context.input as OrderInput;
      return fromRoster(await reorderDepartments(input.orderedIds, input.movedId));
    },
  },

  "departments.accessSync": {
    ...BY_ID,
    handler: async (context) => {
      // A POST: `getDepartmentAccess` reconciles assigned readers into the live
      // ACLs before returning, so this call writes. The struct it returns is the
      // access dialog's own shape and carries no Google handle.
      const access = await getDepartmentAccess(context.params.id);
      return ok({ access });
    },
  },

  "departments.accessGrant": {
    ...BY_ID,
    input: { spec: DEPARTMENT_ACCESS_SPEC, from: "body" },
    handler: async (context) => {
      const input = context.input as AccessInput;
      return fromShare(
        await grantDepartmentAccess(context.params.id, input.email, input.role),
        201,
      );
    },
  },

  "departments.accessUpdate": {
    ...BY_ID,
    input: { spec: DEPARTMENT_ACCESS_SPEC, from: "body" },
    handler: async (context) => {
      const input = context.input as AccessInput;
      return fromShare(await updateDepartmentAccess(context.params.id, input.email, input.role));
    },
  },

  "departments.accessRevoke": {
    ...BY_ID,
    input: { spec: DEPARTMENT_ACCESS_REVOKE_SPEC, from: "body" },
    handler: async (context) =>
      fromShare(
        await revokeDepartmentAccess(context.params.id, (context.input as EmailInput).email),
      ),
  },

  "departments.accessRole": {
    ...BY_ID,
    input: { spec: DEPARTMENT_ACCESS_ROLE_QUERY_SPEC, from: "query" },
    handler: async (context) => {
      // `null` is the action's honest "could not be read" (unknown calendar, or
      // Google unavailable) — the form then asks for a level instead of guessing
      // one, and the API says the same rather than inventing "reader".
      const role = await getAssignedAccessRole(
        context.params.id,
        (context.input as EmailInput).email,
      );
      return ok({ role });
    },
  },
};
