/**
 * Roster capabilities: users, contacts, and the signed-in user's own access.
 *
 * Two endpoints read the same table on purpose. `/users` is the admin roster —
 * every status, plus each user's grant list, because that is what the Users
 * settings page renders and what a subsequent `PUT` must round-trip. `/contacts`
 * is the staff directory — active users only, projected to the card fields —
 * because that is all `/contacts` shows. One route serving both would either
 * leak inactive rows to a staff session or hide them from the admin who needs
 * them to re-activate someone, so the two guards and the two projections stay
 * separate, exactly as the pages are.
 *
 * `googleCalendarId` never appears in a response. It is the app's handle on a
 * Google resource, not something the interface shows, and once it is in a test's
 * expectations it becomes a contract on a value that can change when an admin
 * re-points a department.
 */

import { actionFailure, fail, ok, type EndpointMap, type HandlerResult } from "@/lib/api/handler";
import { ID_PARAMS, USER_CREATE_SPEC, USER_STATUS_SPEC, type InputOf } from "@/lib/api/inputs";
import { listDepartments, listUserAccess, listUsers, type RosterUser } from "@/lib/roster/queries";
import {
  createUser,
  getMyCalendarAccess,
  setUserStatus,
  updateUser,
  type RosterActionResult,
} from "@/lib/roster/actions";
import type { UserFormValues } from "@/lib/roster/validate";

type UserInput = InputOf<typeof USER_CREATE_SPEC>;
type UserStatusInput = InputOf<typeof USER_STATUS_SPEC>;

/** A roster row plus the grants the edit dialog shows and a `PUT` must echo. */
function projectUser(
  user: RosterUser,
  grants: { calendarId: string; name: string; role: string }[],
) {
  return {
    ...user,
    /** Cross-department grants only — the user's own department is implied. */
    access: grants,
  };
}

/** Grants grouped by user, so a list costs one read rather than N. */
async function grantsByUser(): Promise<
  Map<string, { calendarId: string; name: string; role: string }[]>
> {
  const rows = await listUserAccess();
  const grouped = new Map<string, { calendarId: string; name: string; role: string }[]>();
  for (const row of rows) {
    const list = grouped.get(row.userId);
    if (list) {
      list.push({ calendarId: row.calendarId, name: row.name, role: row.role });
    } else {
      grouped.set(row.userId, [{ calendarId: row.calendarId, name: row.name, role: row.role }]);
    }
  }
  return grouped;
}

/** The department fields the roster and the contacts page both render. */
function projectDepartmentRow(row: {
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

function fromRoster(result: RosterActionResult, okStatus = 200): HandlerResult {
  if (result.ok) {
    return ok({ warnings: result.warnings ?? [] }, okStatus);
  }
  return actionFailure(result);
}

/** The form values, from the validated body. `access` is normalized by the action. */
function toUserForm(input: UserInput): UserFormValues {
  return {
    name: input.name,
    shortname: input.shortname,
    phone: input.phone,
    email: input.email ?? null,
    birthday: input.birthday ?? null,
    role: input.role,
    status: input.status,
    departmentId: input.departmentId ?? null,
    ...(input.access === undefined ? {} : { access: input.access }),
    ...(input.ownDepartmentRole === undefined
      ? {}
      : { ownDepartmentRole: input.ownDepartmentRole }),
  };
}

export const rosterEndpoints: EndpointMap<
  | "users.list"
  | "users.read"
  | "users.create"
  | "users.update"
  | "users.status"
  | "contacts.list"
  | "me.calendarAccess"
> = {
  "users.list": {
    handler: async () => {
      const [users, grouped] = await Promise.all([listUsers(), grantsByUser()]);
      return ok({
        users: users.map((user) => projectUser(user, grouped.get(user.id) ?? [])),
      });
    },
  },

  "users.read": {
    params: ID_PARAMS,
    handler: async (context) => {
      const [users, grouped] = await Promise.all([listUsers(), grantsByUser()]);
      const user = users.find((row) => row.id === context.params.id);
      if (!user) {
        return fail("NOT_FOUND", "No user has that id");
      }
      return ok({ user: projectUser(user, grouped.get(user.id) ?? []) });
    },
  },

  "users.create": {
    input: { spec: USER_CREATE_SPEC, from: "body" },
    handler: async (context) =>
      fromRoster(await createUser(toUserForm(context.input as UserInput)), 201),
  },

  "users.update": {
    input: { spec: USER_CREATE_SPEC, from: "body" },
    params: ID_PARAMS,
    handler: async (context) =>
      fromRoster(await updateUser(context.params.id, toUserForm(context.input as UserInput))),
  },

  "users.status": {
    input: { spec: USER_STATUS_SPEC, from: "body" },
    params: ID_PARAMS,
    handler: async (context) =>
      fromRoster(await setUserStatus(context.params.id, (context.input as UserStatusInput).status)),
  },

  "contacts.list": {
    handler: async () => {
      const [users, departments] = await Promise.all([listUsers(), listDepartments()]);
      return ok({
        users: users
          .filter((user) => user.status === "active")
          .map((user) => ({
            id: user.id,
            name: user.name,
            shortname: user.shortname,
            phone: user.phone,
            email: user.email,
            department: user.department,
          })),
        departments: departments.map(projectDepartmentRow),
      });
    },
  },

  "me.calendarAccess": {
    handler: async () => {
      const result = await getMyCalendarAccess();
      if (!result.ok) {
        return actionFailure(result);
      }
      if (!result.hasProfile) {
        // The shared Admin login has no roster row: the modal says so, and the
        // API reports the same thing rather than inventing an empty list.
        return ok({ hasProfile: false, email: null, departmentName: null, calendars: [] });
      }
      return ok({
        hasProfile: true,
        email: result.email,
        departmentName: result.departmentName,
        // `googleCalendarId` is on the row the action returns for the modal's
        // own purposes; it is not part of this contract.
        calendars: result.calendars.map((row) => ({
          calendarId: row.calendarId,
          name: row.name,
          role: row.role,
          source: row.source,
        })),
      });
    },
  },
};
