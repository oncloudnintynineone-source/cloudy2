"use server";

import { eq, inArray, sql } from "drizzle-orm";

import { db } from "@/db";
import { DEPARTMENT_ORDER } from "@/lib/db/order";
import { describeError, uniqueViolationResult } from "@/db/pgErrors";
import { calendars, userCalendarAccess, users, type Calendar, type User } from "@/db/schema";
import { applyWriteEffects } from "@/lib/actions/effects";
import type { ActionCode, ActionResult } from "@/lib/actions/result";
import { AUDIT_ACTIONS, actorFromSession } from "@/lib/audit/build";
import { diffFields } from "@/lib/audit/diff";
import { logAction } from "@/lib/audit/log";
import { normalizeEventColor } from "@/lib/events/eventColors";
import { getGoogleIntegration, googleCalendarConfigured } from "@/lib/google";
import { requireAdmin, requireSession } from "@/lib/session";
import {
  buildDepartmentTree,
  descendantIds,
  findDepartmentNode,
  flattenDepartmentTree,
  moveInTreeOrder,
} from "@/lib/roster/hierarchy";
import {
  adoptExternalAccessForEmail,
  formatManagedGrants,
  isDepartmentAccessRole,
  isManagedGrantRole,
  isValidEmail,
  listDepartmentAccess,
  normalizeAccessSelection,
  normalizeGrantRole,
  reconcileUserAccessChange,
  type DepartmentAccess,
  type DepartmentAccessRole,
  type ManagedGrantRole,
  type UserCalendarGrant,
} from "@/lib/roster/shares";
import {
  normalizePhone,
  validateCalendarForm,
  validateUserForm,
  type CalendarFormValues,
  type UserFormValues,
  type UserStatus,
} from "@/lib/roster/validate";

export type RosterActionResult = ActionResult<
  { warnings?: string[] },
  "phone" | "shortname" | "name" | "email" | "parentId"
>;

/**
 * The sharing actions' own result. Bespoke rather than `ActionResult` because
 * none of them highlight a form field — the access dialog surfaces the message
 * in a toast. `code` is the machine-readable half, for the same reason it
 * exists on `ActionErr`: the HTTP layer branches on it, the UI never does.
 */
export type ShareActionResult =
  | { ok: true }
  | { ok: false; error: string; code?: ActionCode };

/** Sanitized user snapshot for audit details (never includes the password hash). */
function userSnapshot(user: User, departmentNames: Record<string, string>, access: string[] = []) {
  return {
    name: user.name,
    shortname: user.shortname,
    phone: user.phone,
    email: user.email,
    birthday: user.birthday,
    role: user.role,
    status: user.status,
    department: user.departmentId ? (departmentNames[user.departmentId] ?? null) : null,
    access,
  };
}

async function getCalendarOrNull(calendarId: string): Promise<Calendar | null> {
  const [row] = await db.select().from(calendars).where(eq(calendars.id, calendarId)).limit(1);
  return row ?? null;
}

/** Department (calendar) name for a user's department id, or null. */
async function calendarNameOrNull(calendarId: string | null | undefined): Promise<string | null> {
  if (!calendarId) {
    return null;
  }
  const calendar = await getCalendarOrNull(calendarId);
  return calendar?.name ?? null;
}

/** Department (calendar) id → name map for a set of ids, for audit display. */
async function calendarNamesByIds(ids: string[]): Promise<Record<string, string>> {
  if (ids.length === 0) {
    return {};
  }
  const rows = await db
    .select({ id: calendars.id, name: calendars.name })
    .from(calendars)
    .where(inArray(calendars.id, ids));
  return Object.fromEntries(rows.map((row) => [row.id, row.name]));
}

/**
 * Resolve a client-submitted access selection against the live roster: drop
 * unknown calendar ids (and the user's own department) and return the clean
 * managed grants plus a `calendarId → name` map for audit display.
 */
async function resolveAccessGrants(
  raw: unknown,
  ownDepartmentId: string | null,
): Promise<{ grants: UserCalendarGrant[]; names: Record<string, string> }> {
  const cleaned = normalizeAccessSelection(raw, ownDepartmentId);
  if (cleaned.length === 0) {
    return { grants: [], names: {} };
  }
  const names = await calendarNamesByIds(cleaned.map((grant) => grant.calendarId));
  const grants = cleaned.filter((grant) => names[grant.calendarId] !== undefined);
  return { grants, names };
}

/** A user's current grant rows as `UserCalendarGrant`s (for audit/diff). */
async function listUserGrants(userId: string): Promise<UserCalendarGrant[]> {
  const rows = await db
    .select({ calendarId: userCalendarAccess.calendarId, role: userCalendarAccess.role })
    .from(userCalendarAccess)
    .where(eq(userCalendarAccess.userId, userId));
  return rows.map((row) => ({ calendarId: row.calendarId, role: row.role }));
}

/** Whether an email belongs to an existing roster user (case-insensitive). */
async function findUserByEmail(email: string) {
  const trimmed = email.trim();
  if (!trimmed) {
    return null;
  }
  const [match] = await db
    .select({ id: users.id, name: users.name, departmentId: users.departmentId })
    .from(users)
    .where(sql`lower(${users.email}) = ${trimmed.toLowerCase()}`)
    .limit(1);
  return match ?? null;
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export async function createUser(input: UserFormValues): Promise<RosterActionResult> {
  const session = await requireAdmin();

  const errors = validateUserForm(input);
  if (Object.keys(errors).length > 0) {
    return { ok: false, error: "Check the highlighted fields", field: "phone" };
  }

  const phone = normalizePhone(input.phone)!;
  const departmentId = input.departmentId || null;
  const email = input.email?.trim() || null;
  // Never trust the client: an own-department level is applied only when it is
  // one of the three selectable levels.
  const ownRole = isManagedGrantRole(input.ownDepartmentRole) ? input.ownDepartmentRole : null;
  const department = await calendarNameOrNull(departmentId);
  const { grants: access, names: accessNames } = await resolveAccessGrants(
    input.access,
    departmentId,
  );
  let created: { id: string; name: string };
  try {
    const [row] = await db
      .insert(users)
      .values({
        name: input.name.trim(),
        shortname: input.shortname,
        phone,
        email,
        birthday: input.birthday || null,
        role: input.role,
        status: input.status,
        departmentId,
      })
      .returning({ id: users.id, name: users.name });
    created = row;

    await logAction({
      ...actorFromSession(session),
      action: AUDIT_ACTIONS.userCreate,
      entityType: "user",
      entityId: created.id,
      entityName: created.name,
      method: "createUser",
      details: {
        name: input.name.trim(),
        shortname: input.shortname,
        phone,
        email,
        birthday: input.birthday || null,
        role: input.role,
        status: input.status,
        department,
        access: formatManagedGrants(access, accessNames),
      },
    });
  } catch (error) {
    // Drizzle wraps the PostgresError in a DrizzleQueryError, so the
    // constraint name lives down the .cause chain (see src/db/pgErrors.ts).
    const mapped = uniqueViolationResult(
      error,
      {
        users_shortname_idx: {
          error: "A user with this shortname already exists",
          field: "shortname",
        },
      },
      { error: "A user with this phone number already exists", field: "phone" },
    );
    if (mapped) {
      return mapped;
    }
    throw error;
  }

  applyWriteEffects("users");

  const warnings = await reconcileUserAccessChange({
    oldEmail: null,
    newEmail: email,
    oldDepartmentId: null,
    newDepartmentId: departmentId,
    userId: created.id,
    desiredAccess: access,
  });
  if (email) {
    warnings.push(...(await adoptExternalAccessForEmail(created.id, email, departmentId)));
  }
  if (ownRole && email && departmentId) {
    warnings.push(...(await applyAssignedRoleOverride(departmentId, email, ownRole)));
  }
  return warnings.length > 0 ? { ok: true, warnings } : { ok: true };
}

export async function updateUser(id: string, input: UserFormValues): Promise<RosterActionResult> {
  const session = await requireAdmin();

  const errors = validateUserForm(input);
  if (Object.keys(errors).length > 0) {
    return { ok: false, error: "Check the highlighted fields", field: "phone" };
  }

  const phone = normalizePhone(input.phone)!;
  const newEmail = input.email?.trim() || null;
  const newDepartmentId = input.departmentId || null;
  // Never trust the client: an own-department level is applied only when it is
  // one of the three selectable levels.
  const ownRole = isManagedGrantRole(input.ownDepartmentRole) ? input.ownDepartmentRole : null;
  const [before] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!before) {
    return { ok: false, error: "User not found", field: "name", code: "NOT_FOUND" };
  }

  const departmentNames = await calendarNamesByIds([
    ...new Set(
      [before.departmentId, newDepartmentId].filter((value): value is string => value !== null),
    ),
  ]);
  const beforeGrants = await listUserGrants(id);
  const beforeAccessNames = await calendarNamesByIds(beforeGrants.map((grant) => grant.calendarId));
  const beforeAccess = formatManagedGrants(beforeGrants, beforeAccessNames);
  const { grants: afterGrants, names: afterAccessNames } = await resolveAccessGrants(
    input.access,
    newDepartmentId,
  );
  const afterAccess = formatManagedGrants(afterGrants, afterAccessNames);

  const after = userSnapshot(
    {
      ...before,
      name: input.name.trim(),
      shortname: input.shortname,
      phone,
      email: newEmail,
      birthday: input.birthday || null,
      role: input.role,
      status: input.status,
      departmentId: newDepartmentId,
    },
    departmentNames,
    afterAccess,
  );
  const beforeSnapshot = userSnapshot(before, departmentNames, beforeAccess);

  try {
    await db
      .update(users)
      .set({
        name: input.name.trim(),
        shortname: input.shortname,
        phone,
        email: newEmail,
        birthday: input.birthday || null,
        role: input.role,
        status: input.status,
        departmentId: newDepartmentId,
        updatedAt: new Date(),
      })
      .where(eq(users.id, id));

    await logAction({
      ...actorFromSession(session),
      action: AUDIT_ACTIONS.userUpdate,
      entityType: "user",
      entityId: id,
      entityName: input.name.trim(),
      method: "updateUser",
      details: diffFields(beforeSnapshot, after),
    });
  } catch (error) {
    // Drizzle wraps the PostgresError in a DrizzleQueryError, so the
    // constraint name lives down the .cause chain (see src/db/pgErrors.ts).
    const mapped = uniqueViolationResult(
      error,
      {
        users_shortname_idx: {
          error: "A user with this shortname already exists",
          field: "shortname",
        },
      },
      { error: "A user with this phone number already exists", field: "phone" },
    );
    if (mapped) {
      return mapped;
    }
    throw error;
  }

  applyWriteEffects("users");

  const emailChanged = (before.email?.trim() || null) !== newEmail;
  const departmentChanged = (before.departmentId ?? null) !== newDepartmentId;
  const accessChanged = JSON.stringify(beforeAccess) !== JSON.stringify(afterAccess);

  const warnings: string[] = [];
  if (emailChanged || departmentChanged || accessChanged) {
    warnings.push(
      ...(await reconcileUserAccessChange({
        oldEmail: before.email,
        newEmail,
        oldDepartmentId: before.departmentId,
        newDepartmentId,
        userId: id,
        desiredAccess: afterGrants,
      })),
    );
    if (newEmail && emailChanged) {
      warnings.push(...(await adoptExternalAccessForEmail(id, newEmail, newDepartmentId)));
    }
  }
  // The own-department level is an ACL override with no column of its own, so
  // it rides on the save instead of writing Google immediately — and it goes
  // last, after the reconcile re-asserted the membership default.
  if (ownRole && newEmail && newDepartmentId) {
    warnings.push(...(await applyAssignedRoleOverride(newDepartmentId, newEmail, ownRole)));
  }

  return warnings.length > 0 ? { ok: true, warnings } : { ok: true };
}

export async function setUserStatus(id: string, status: UserStatus): Promise<RosterActionResult> {
  const session = await requireAdmin();

  const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!user) {
    return { ok: false, error: "User not found", code: "NOT_FOUND" };
  }

  await db.update(users).set({ status, updatedAt: new Date() }).where(eq(users.id, id));

  await logAction({
    ...actorFromSession(session),
    action: AUDIT_ACTIONS.userStatusChange,
    entityType: "user",
    entityId: id,
    entityName: user.name,
    method: "setUserStatus",
    details: diffFields({ status: user.status }, { status }),
  });

  applyWriteEffects("userStatus");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Departments (Google Calendars)
// ---------------------------------------------------------------------------

export async function createDepartment(input: CalendarFormValues): Promise<RosterActionResult> {
  const session = await requireAdmin();

  const errors = validateCalendarForm(input);
  if (Object.keys(errors).length > 0) {
    return { ok: false, error: "Name is required", field: "name" };
  }

  if (!googleCalendarConfigured()) {
    return {
      ok: false,
      error: "Google Calendar is not configured",
      field: "name",
      code: "DEPENDENCY",
    };
  }

  const name = input.name.trim();
  const color = normalizeEventColor(input.color);
  const parentId = input.parentId || null;

  const existing = await db
    .select({
      id: calendars.id,
      name: calendars.name,
      sortOrder: calendars.sortOrder,
      parentId: calendars.parentId,
    })
    .from(calendars)
    .orderBy(...DEPARTMENT_ORDER);

  let parentName: string | null = null;
  if (parentId) {
    const parent = existing.find((row) => row.id === parentId);
    if (!parent) {
      return { ok: false, error: "Parent department not found", field: "parentId", code: "NOT_FOUND" };
    }
    parentName = parent.name;
  }

  // sortOrder encodes preorder tree rank: a new top-level department ranks
  // last overall; a new child ranks at the end of its parent's subtree
  // (shifted rows are renumbered in the same transaction as the insert).
  let newRank: number;
  let ranked: { id: string; sortOrder: number }[] | null = null;
  if (parentId) {
    const tree = buildDepartmentTree(existing);
    const parent = findDepartmentNode(tree, parentId);
    if (!parent) {
      return { ok: false, error: "Parent department not found", field: "parentId", code: "NOT_FOUND" };
    }
    parent.children.push({
      id: "__new__",
      name,
      sortOrder: Number.MAX_SAFE_INTEGER,
      parentId,
      children: [],
    });
    // The placeholder stands in for the new row, so each combined-preorder
    // index IS the final rank (the placeholder's own index is the new rank).
    const flat = flattenDepartmentTree(tree);
    newRank = flat.findIndex((node) => node.id === "__new__");
    ranked = flat
      .map((node, index) => ({ id: node.id, sortOrder: index }))
      .filter((entry) => entry.id !== "__new__");
  } else {
    newRank = existing.reduce((max, row) => Math.max(max, row.sortOrder), -1) + 1;
  }

  try {
    const integration = await getGoogleIntegration();
    const created = await integration.createCalendar(name);
    const [row] = await db.transaction(async (tx) => {
      if (ranked) {
        for (const entry of ranked) {
          const current = existing.find((row) => row.id === entry.id);
          if (current && current.sortOrder !== entry.sortOrder) {
            await tx
              .update(calendars)
              .set({ sortOrder: entry.sortOrder })
              .where(eq(calendars.id, entry.id));
          }
        }
      }
      return tx
        .insert(calendars)
        .values({
          name,
          googleCalendarId: created.calendarId,
          kind: "department",
          color,
          parentId,
          sortOrder: newRank,
        })
        .returning({ id: calendars.id, name: calendars.name });
    });

    await logAction({
      ...actorFromSession(session),
      action: AUDIT_ACTIONS.calendarCreate,
      entityType: "calendar",
      entityId: row.id,
      entityName: row.name,
      method: "createDepartment",
      details: { googleCalendarId: created.calendarId, color, parent: parentName },
    });
  } catch (error) {
    const mapped = uniqueViolationResult(
      error,
      {},
      { error: "A department with this Google Calendar already exists", field: "name" },
    );
    if (mapped) {
      return mapped;
    }
    // `DEPENDENCY` because this try block's usual failure is the Google
    // calendar create ahead of the transaction; a unique collision on the
    // Google id is already mapped to `CONFLICT` just above.
    return {
      ok: false,
      error: describeError(error, "Could not create the department"),
      field: "name",
      code: "DEPENDENCY",
    };
  }

  applyWriteEffects("departments");
  return { ok: true };
}

export async function renameDepartment(
  id: string,
  input: CalendarFormValues,
): Promise<RosterActionResult> {
  const session = await requireAdmin();

  const errors = validateCalendarForm(input);
  if (Object.keys(errors).length > 0) {
    return { ok: false, error: "Name is required", field: "name" };
  }

  const calendar = await getCalendarOrNull(id);
  if (!calendar) {
    return { ok: false, error: "Department not found", field: "name", code: "NOT_FOUND" };
  }

  const name = input.name.trim();
  const color = normalizeEventColor(input.color);
  const targetParentId = input.parentId || null;

  // A parent change moves the department's whole subtree, so it needs the
  // full list: validate existence + cycle-freedom, then renumber preorder
  // ranks in the same transaction.
  let ranked: { id: string; sortOrder: number }[] | null = null;
  let rows:
    | {
        id: string;
        name: string;
        sortOrder: number;
        parentId: string | null;
      }[]
    | null = null;
  if (targetParentId !== calendar.parentId) {
    if (targetParentId === id) {
      return {
        ok: false,
        error: "A department cannot be its own sub-department",
        field: "parentId",
      };
    }
    rows = await db
      .select({
        id: calendars.id,
        name: calendars.name,
        sortOrder: calendars.sortOrder,
        parentId: calendars.parentId,
      })
      .from(calendars)
      .orderBy(...DEPARTMENT_ORDER);
    if (!rows.some((row) => row.id === targetParentId)) {
      return { ok: false, error: "Parent department not found", field: "parentId", code: "NOT_FOUND" };
    }
    // Moving to top level (null) can never create a cycle.
    if (targetParentId !== null && descendantIds(rows, id).has(targetParentId)) {
      return {
        ok: false,
        error: "A department cannot be moved under one of its own sub-departments",
        field: "parentId",
      };
    }
    const reordered = rows.map((row) =>
      row.id === id ? { ...row, parentId: targetParentId } : row,
    );
    ranked = flattenDepartmentTree(buildDepartmentTree(reordered)).map((node, index) => ({
      id: node.id,
      sortOrder: index,
    }));
  }

  try {
    if (name !== calendar.name && googleCalendarConfigured()) {
      const integration = await getGoogleIntegration();
      await integration.renameCalendar(calendar.googleCalendarId, name);
    }
    await db.transaction(async (tx) => {
      await tx
        .update(calendars)
        .set({ name, color, parentId: targetParentId, updatedAt: new Date() })
        .where(eq(calendars.id, id));
      if (ranked && rows) {
        for (const entry of ranked) {
          const current = rows.find((row) => row.id === entry.id);
          if (current && current.sortOrder !== entry.sortOrder) {
            await tx
              .update(calendars)
              .set({ sortOrder: entry.sortOrder })
              .where(eq(calendars.id, entry.id));
          }
        }
      }
    });

    const parentIds = [calendar.parentId, targetParentId].filter(
      (value): value is string => value !== null && value !== undefined,
    );
    const parentNames = await calendarNamesByIds([...new Set(parentIds)]);
    await logAction({
      ...actorFromSession(session),
      action: AUDIT_ACTIONS.calendarUpdate,
      entityType: "calendar",
      entityId: id,
      entityName: name,
      method: "renameDepartment",
      details: diffFields(
        {
          name: calendar.name,
          color: calendar.color,
          parent: calendar.parentId ? (parentNames[calendar.parentId] ?? null) : null,
        },
        { name, color, parent: targetParentId ? (parentNames[targetParentId] ?? null) : null },
      ),
    });
  } catch (error) {
    return {
      ok: false,
      error: describeError(error, "Could not update the department"),
      field: "name",
      code: "DEPENDENCY",
    };
  }

  applyWriteEffects("departments");
  return { ok: true };
}

export async function deleteDepartment(id: string): Promise<RosterActionResult> {
  const session = await requireAdmin();

  const calendar = await getCalendarOrNull(id);
  if (!calendar) {
    return { ok: true };
  }

  try {
    if (googleCalendarConfigured()) {
      const integration = await getGoogleIntegration();
      await integration.deleteCalendar(calendar.googleCalendarId);
    }
    await db.delete(calendars).where(eq(calendars.id, id));

    await logAction({
      ...actorFromSession(session),
      action: AUDIT_ACTIONS.calendarDelete,
      entityType: "calendar",
      entityId: id,
      entityName: calendar.name,
      method: "deleteDepartment",
      details: { googleCalendarId: calendar.googleCalendarId },
    });
  } catch (error) {
    return {
      ok: false,
      error: describeError(error, "Could not delete the department"),
      code: "DEPENDENCY",
    };
  }

  applyWriteEffects("departments");
  return { ok: true };
}

/**
 * Move a department one step toward the front ("up") or back ("down") among
 * its siblings (same parent, or both top level); the whole subtree moves
 * with the department. The result is re-ranked in preorder, which also
 * closes gaps left by legacy duplicate sortOrder values. No-op at either end
 * of the sibling group. The order is shared by all calendar sub-views
 * (Month/Day/Week) and parade state.
 */
export async function moveDepartment(
  id: string,
  direction: "up" | "down",
): Promise<RosterActionResult> {
  const session = await requireAdmin();

  const rows = await db
    .select()
    .from(calendars)
    .orderBy(...DEPARTMENT_ORDER);
  const index = rows.findIndex((row) => row.id === id);
  if (index === -1) {
    return { ok: false, error: "Department not found", field: "name", code: "NOT_FOUND" };
  }
  const moved = moveInTreeOrder(rows, id, direction);
  if (!moved) {
    return { ok: true };
  }
  const neighborIndex = moved.findIndex((row) => row.id === id);

  await db.transaction(async (tx) => {
    for (const entry of moved) {
      const current = rows.find((row) => row.id === entry.id);
      if (current && current.sortOrder !== entry.sortOrder) {
        await tx
          .update(calendars)
          .set({ sortOrder: entry.sortOrder })
          .where(eq(calendars.id, entry.id));
      }
    }
  });

  await logAction({
    ...actorFromSession(session),
    action: AUDIT_ACTIONS.calendarUpdate,
    entityType: "calendar",
    entityId: id,
    entityName: rows[index].name,
    method: "moveDepartment",
    details: diffFields(
      { order: index + 1, name: rows[index].name },
      { order: neighborIndex + 1, name: rows[index].name },
    ),
  });

  applyWriteEffects("departmentOrder");
  return { ok: true };
}

/**
 * Apply a whole new preorder (drag). `orderedIds` must be exactly the current
 * department ids in the desired order; every row is renumbered to its index in
 * a transaction, so `sortOrder` stays dense and unique. Sibling constraints are
 * enforced client-side (`moveToSiblingIndex`); `movedId` is the dragged
 * department, used only for the audit entry.
 */
export async function reorderDepartments(
  orderedIds: string[],
  movedId?: string,
): Promise<RosterActionResult> {
  const session = await requireAdmin();

  const rows = await db
    .select()
    .from(calendars)
    .orderBy(...DEPARTMENT_ORDER);
  if (
    rows.length !== orderedIds.length ||
    new Set(orderedIds).size !== orderedIds.length ||
    !orderedIds.every((id) => rows.some((row) => row.id === id))
  ) {
    return {
      ok: false,
      error: "The department list changed — try again",
      field: "name",
      code: "CONFLICT",
    };
  }

  const beforeIndex = new Map(rows.map((row, index) => [row.id, index] as const));

  await db.transaction(async (tx) => {
    for (let i = 0; i < orderedIds.length; i += 1) {
      const current = rows.find((row) => row.id === orderedIds[i]);
      if (current && current.sortOrder !== i) {
        await tx.update(calendars).set({ sortOrder: i }).where(eq(calendars.id, orderedIds[i]));
      }
    }
  });

  const moved = movedId ? rows.find((row) => row.id === movedId) : undefined;
  const from = movedId ? beforeIndex.get(movedId) : undefined;
  if (moved && movedId && from !== undefined) {
    await logAction({
      ...actorFromSession(session),
      action: AUDIT_ACTIONS.calendarUpdate,
      entityType: "calendar",
      entityId: movedId,
      entityName: moved.name,
      method: "reorderDepartments",
      details: diffFields(
        { order: from + 1, name: moved.name },
        { order: orderedIds.indexOf(movedId) + 1, name: moved.name },
      ),
    });
  }

  applyWriteEffects("departmentOrder");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Calendar sharing
// ---------------------------------------------------------------------------

/** Read the department calendar's access, reconciling assigned readers first. */
export async function getDepartmentAccess(calendarId: string): Promise<DepartmentAccess> {
  await requireAdmin();
  return listDepartmentAccess(calendarId);
}

/**
 * A roster user's live ACL role on their own department calendar, for the user
 * form's non-removable own-department row. Plain read (no reconcile): a missing
 * rule or an unknown role is not a failure, it is the membership default,
 * "reader". `null` means it could not be read at all (unknown calendar, or a
 * Google error) — the form then asks for a level instead of guessing one.
 */
export async function getAssignedAccessRole(
  calendarId: string,
  email: string,
): Promise<ManagedGrantRole | null> {
  await requireAdmin();
  const trimmed = email.trim();
  if (!trimmed || !googleCalendarConfigured()) {
    return "reader";
  }
  const calendar = await getCalendarOrNull(calendarId);
  if (!calendar) {
    return null;
  }
  try {
    const integration = await getGoogleIntegration();
    const acls = await integration.listCalendarAccess(calendar.googleCalendarId);
    const rule = acls.find((item) => item.email.toLowerCase() === trimmed.toLowerCase());
    return normalizeGrantRole(rule?.role);
  } catch {
    return null;
  }
}

/**
 * Set the access level a roster user holds on their **own** department calendar.
 *
 * Membership already shares that calendar at `reader`; anything above it is a
 * raw Google ACL override — there is deliberately no column for it, because the
 * membership row is the source of truth for who belongs to the department (and
 * a direct Google edit stays authoritative). So the live rule is re-read first
 * and written only when it actually differs, which keeps the `access.update`
 * audit honest with a real prev → new diff even when another admin (or Google)
 * moved the rule in the meantime.
 *
 * Called after {@link reconcileUserAccessChange}, which only ever sets the
 * membership default and never downgrades an elevated rule. Like the reconcile,
 * this degrades to human-readable warnings: the roster row is already committed,
 * so a Google hiccup must not fail the save. No email, no department, or an
 * unconfigured Google Calendar means there is nothing to write.
 */
async function applyAssignedRoleOverride(
  calendarId: string,
  email: string,
  role: ManagedGrantRole,
): Promise<string[]> {
  const session = await requireAdmin();
  const trimmed = email.trim();
  if (!trimmed || !googleCalendarConfigured()) {
    return [];
  }
  const calendar = await getCalendarOrNull(calendarId);
  if (!calendar) {
    return [];
  }

  let previousRole: string | null = null;
  try {
    const integration = await getGoogleIntegration();
    const accessRules = await integration.listCalendarAccess(calendar.googleCalendarId);
    previousRole =
      accessRules.find((rule) => rule.email.toLowerCase() === trimmed.toLowerCase())?.role ?? null;
    if (normalizeGrantRole(previousRole) === role) {
      return [];
    }
    await integration.setCalendarAccess(calendar.googleCalendarId, trimmed, role);
  } catch (error) {
    return [describeError(error, "Google Calendar request failed")];
  }

  await logAction({
    ...actorFromSession(session),
    action: AUDIT_ACTIONS.accessUpdate,
    entityType: "calendar",
    entityId: calendar.id,
    entityName: calendar.name,
    method: "applyAssignedRoleOverride",
    details: { email: trimmed, ...diffFields({ role: previousRole }, { role }) },
  });
  return [];
}

export async function grantDepartmentAccess(
  calendarId: string,
  email: string,
  role: DepartmentAccessRole,
): Promise<ShareActionResult> {
  const session = await requireAdmin();

  const trimmed = email.trim();
  if (!isValidEmail(trimmed)) {
    return { ok: false, error: "Enter a valid email address" };
  }
  if (!isDepartmentAccessRole(role)) {
    return { ok: false, error: "Invalid access level" };
  }

  const calendar = await getCalendarOrNull(calendarId);
  if (!calendar) {
    return { ok: false, error: "Department not found", code: "NOT_FOUND" };
  }
  if (!googleCalendarConfigured()) {
    return { ok: false, error: "Google Calendar is not configured", code: "DEPENDENCY" };
  }

  // Access for roster users is managed from their user settings (the user's
  // own "Department access"), never as an anonymous raw-email rule here — a raw
  // rule would duplicate the user and break on email changes. A member of this
  // very department already has automatic reader access.
  const existingUser = await findUserByEmail(trimmed);
  if (existingUser) {
    if (existingUser.departmentId === calendarId) {
      return {
        ok: false,
        error: `${existingUser.name} is already a member of ${calendar.name}`,
        code: "CONFLICT",
      };
    }
    return {
      ok: false,
      error: `That email belongs to ${existingUser.name} — give them access from their user settings instead`,
      code: "CONFLICT",
    };
  }

  try {
    const integration = await getGoogleIntegration();
    await integration.setCalendarAccess(calendar.googleCalendarId, trimmed, role);
  } catch (error) {
    return {
      ok: false,
      error: describeError(error, "Google Calendar request failed"),
      code: "DEPENDENCY",
    };
  }

  await logAction({
    ...actorFromSession(session),
    action: AUDIT_ACTIONS.accessGrant,
    entityType: "calendar",
    entityId: calendar.id,
    entityName: calendar.name,
    method: "grantDepartmentAccess",
    details: { email: trimmed, ...diffFields({ role: null }, { role }) },
  });

  return { ok: true };
}

/** Change the access level of an existing additional-access rule. */
export async function updateDepartmentAccess(
  calendarId: string,
  email: string,
  role: DepartmentAccessRole,
): Promise<ShareActionResult> {
  const session = await requireAdmin();

  const trimmed = email.trim();
  if (!isValidEmail(trimmed)) {
    return { ok: false, error: "Enter a valid email address" };
  }
  if (!isDepartmentAccessRole(role)) {
    return { ok: false, error: "Invalid access level" };
  }

  const calendar = await getCalendarOrNull(calendarId);
  if (!calendar) {
    return { ok: false, error: "Department not found", code: "NOT_FOUND" };
  }
  if (!googleCalendarConfigured()) {
    return { ok: false, error: "Google Calendar is not configured", code: "DEPENDENCY" };
  }

  let previousRole: string | null = null;
  try {
    const integration = await getGoogleIntegration();
    const accessRules = await integration.listCalendarAccess(calendar.googleCalendarId);
    previousRole =
      accessRules.find((rule) => rule.email.toLowerCase() === trimmed.toLowerCase())?.role ?? null;
    await integration.setCalendarAccess(calendar.googleCalendarId, trimmed, role);
  } catch (error) {
    return {
      ok: false,
      error: describeError(error, "Google Calendar request failed"),
      code: "DEPENDENCY",
    };
  }

  await logAction({
    ...actorFromSession(session),
    action: AUDIT_ACTIONS.accessUpdate,
    entityType: "calendar",
    entityId: calendar.id,
    entityName: calendar.name,
    method: "updateDepartmentAccess",
    details: { email: trimmed, ...diffFields({ role: previousRole }, { role }) },
  });

  return { ok: true };
}

export async function revokeDepartmentAccess(
  calendarId: string,
  email: string,
): Promise<ShareActionResult> {
  const session = await requireAdmin();

  const trimmed = email.trim();
  const calendar = await getCalendarOrNull(calendarId);
  if (!calendar) {
    return { ok: false, error: "Department not found", code: "NOT_FOUND" };
  }
  if (!googleCalendarConfigured()) {
    return { ok: false, error: "Google Calendar is not configured", code: "DEPENDENCY" };
  }

  let previousRole: string | null = null;
  try {
    const integration = await getGoogleIntegration();
    const accessRules = await integration.listCalendarAccess(calendar.googleCalendarId);
    previousRole =
      accessRules.find((rule) => rule.email.toLowerCase() === trimmed.toLowerCase())?.role ?? null;
    await integration.removeCalendarAccess(calendar.googleCalendarId, trimmed);
  } catch (error) {
    return {
      ok: false,
      error: describeError(error, "Google Calendar request failed"),
      code: "DEPENDENCY",
    };
  }

  await logAction({
    ...actorFromSession(session),
    action: AUDIT_ACTIONS.accessRevoke,
    entityType: "calendar",
    entityId: calendar.id,
    entityName: calendar.name,
    method: "revokeDepartmentAccess",
    details: { email: trimmed, ...diffFields({ role: previousRole }, { role: null }) },
  });

  return { ok: true };
}

// ---------------------------------------------------------------------------
// Profile self-service (the "Calendar Access" modal in the user menu)
// ---------------------------------------------------------------------------

/** A calendar shared with the signed-in user, ready for the client. */
export type MyCalendarRow = {
  calendarId: string;
  googleCalendarId: string;
  name: string;
  /** The managed access level: own department is always a reader; grants carry their role. */
  role: "reader" | "writer" | "owner";
  /** Where the access comes from: the user's own department vs. a cross-department grant. */
  source: "department" | "grant";
};

export type MyCalendarAccessResult =
  | {
      ok: true;
      /** A roster profile backs this session; false for the global Admin login. */
      hasProfile: true;
      /** The user's roster email (the address department calendars are shared with). */
      email: string | null;
      /** The user's own department's display name, when assigned. */
      departmentName: string | null;
      calendars: MyCalendarRow[];
    }
  | { ok: true; hasProfile: false }
  | { ok: false; error: string; code?: ActionCode };

/**
 * The signed-in user's calendar access: their own department (automatic
 * reader membership) plus any cross-department grants, read from the roster
 * tables — the DB records intent; Google ACLs are reconciled separately by
 * the sharing paths. Any authenticated account may call this.
 */
export async function getMyCalendarAccess(): Promise<MyCalendarAccessResult> {
  const session = await requireSession();
  try {
    const [user] = await db
      .select({ id: users.id, departmentId: users.departmentId, email: users.email })
      .from(users)
      .where(eq(users.id, session.user.id))
      .limit(1);
    if (!user) {
      return { ok: true, hasProfile: false };
    }

    const rows: MyCalendarRow[] = [];

    let departmentName: string | null = null;
    if (user.departmentId) {
      const [department] = await db
        .select({
          id: calendars.id,
          googleCalendarId: calendars.googleCalendarId,
          name: calendars.name,
        })
        .from(calendars)
        .where(eq(calendars.id, user.departmentId))
        .limit(1);
      if (department) {
        departmentName = department.name;
        rows.push({
          calendarId: department.id,
          googleCalendarId: department.googleCalendarId,
          name: department.name,
          role: "reader",
          source: "department",
        });
      }
    }

    // Cross-department grants, ordered like the departments list. A stale grant
    // row pointing at the user's own department is skipped (never double-listed).
    const grants = await db
      .select({
        calendarId: userCalendarAccess.calendarId,
        role: userCalendarAccess.role,
        googleCalendarId: calendars.googleCalendarId,
        name: calendars.name,
      })
      .from(userCalendarAccess)
      .leftJoin(calendars, eq(calendars.id, userCalendarAccess.calendarId))
      .where(eq(userCalendarAccess.userId, user.id))
      .orderBy(...DEPARTMENT_ORDER);

    for (const grant of grants) {
      if (grant.calendarId === user.departmentId || !grant.googleCalendarId) {
        continue;
      }
      rows.push({
        calendarId: grant.calendarId,
        googleCalendarId: grant.googleCalendarId,
        name: grant.name ?? grant.calendarId,
        role: grant.role,
        source: "grant",
      });
    }

    return { ok: true, hasProfile: true, email: user.email, departmentName, calendars: rows };
  } catch (error) {
    return {
      ok: false,
      error: describeError(error, "Couldn't load your calendar access"),
      code: "DEPENDENCY",
    };
  }
}
