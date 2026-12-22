import { describe, expect, it } from "vitest";

import { isDepartmentAccessRole } from "@/lib/roster/shares";
import {
  DEPARTMENT_ACCESS_ROLE_QUERY_SPEC,
  DEPARTMENT_ACCESS_SPEC,
  DEPARTMENT_ORDER_SPEC,
  ENUMS,
  EVENT_CREATE_SPEC,
  EVENT_ID_PARAMS,
  EVENT_TYPE_CREATE_SPEC,
  EVENT_TYPE_GROUP_ORDER_SPEC,
  EVENT_UPDATE_SPEC,
  ID_PARAMS,
  USER_CREATE_SPEC,
  bool,
  blankToNull,
  dateOnly,
  email,
  int,
  naiveDateTime,
  nullable,
  object,
  oneOf,
  opaque,
  opaqueString,
  readInput,
  readQuery,
  str,
  uuid,
  array,
  type InputSpec,
} from "@/lib/api/inputs";

const ID = "11111111-1111-4111-8111-111111111111";

// ---------------------------------------------------------------------------
// 1. Rules
// ---------------------------------------------------------------------------

describe("str", () => {
  it("rejects a non-string and an empty one when told to", () => {
    expect(str().parse(7)).toEqual({ ok: false, message: "must be a string" });
    expect(str({ nonEmpty: true }).parse("")).toEqual({ ok: false, message: "must not be empty" });
    expect(str().parse("")).toEqual({ ok: true, value: "" });
  });

  it("trims and then length-checks, so padding cannot buy extra room", () => {
    expect(str({ trim: true }).parse("  hi  ")).toEqual({ ok: true, value: "hi" });
    expect(str({ trim: true, maxLength: 2 }).parse("  ab  ")).toEqual({ ok: true, value: "ab" });
    expect(str({ trim: true, maxLength: 1 }).parse("  ab  ").ok).toBe(false);
  });
});

describe("bool / int", () => {
  it("accepts only real booleans, never a query string", () => {
    expect(bool.parse("true").ok).toBe(false);
    expect(bool.parse(true)).toEqual({ ok: true, value: true });
  });

  it("wants a whole number inside its bounds", () => {
    expect(int().parse(1.5).ok).toBe(false);
    expect(int({ min: 1, max: 3 }).parse(0).ok).toBe(false);
    expect(int({ min: 1, max: 3 }).parse(4).ok).toBe(false);
    expect(int({ min: 0 }).parse(0)).toEqual({ ok: true, value: 0 });
  });
});

describe("uuid", () => {
  it("refuses a non-id before it reaches a query", () => {
    // The virtual `"admin"` session id is the real-world case: it can never
    // match a `users.id` row, and a uuid column rejects it with a database error.
    expect(uuid.parse("admin").ok).toBe(false);
    expect(uuid.parse(`${ID}zz`).ok).toBe(false);
    expect(uuid.parse(ID)).toEqual({ ok: true, value: ID });
  });
});

describe("oneOf", () => {
  it("lists what it wanted, so the message is actionable", () => {
    const rule = oneOf(["up", "down"] as const);
    expect(rule.parse("sideways")).toEqual({
      ok: false,
      message: "must be one of: up, down",
    });
    expect(rule.parse("up")).toEqual({ ok: true, value: "up" });
  });
});

describe("array", () => {
  it("names the index that failed", () => {
    expect(array(uuid).parse([ID, "nope"])).toEqual({
      ok: false,
      message: "item 1 must be a valid id",
    });
    expect(array(uuid, { minItems: 1 }).parse([]).ok).toBe(false);
    expect(array(uuid).parse([ID, ID])).toEqual({ ok: true, value: [ID, ID] });
  });
});

describe("nullable and blankToNull", () => {
  it("treats null as a value, not an absence", () => {
    expect(nullable(uuid).parse(null)).toEqual({ ok: true, value: null });
    expect(nullable(uuid).parse(ID)).toEqual({ ok: true, value: ID });
    expect(nullable(uuid).parse(undefined).ok).toBe(false);
  });

  it("accepts the empty string a cleared select submits, as null", () => {
    // The forms clear a select by submitting `""` and the action reads it back as
    // `input.parentId || null`. Refusing that spelling would make the API
    // stricter than the UI for no benefit and add no capability.
    expect(blankToNull(uuid).parse("")).toEqual({ ok: true, value: null });
    expect(blankToNull(uuid).parse(null)).toEqual({ ok: true, value: null });
    expect(blankToNull(uuid).parse(ID)).toEqual({ ok: true, value: ID });
    expect(blankToNull(uuid).parse("nope").ok).toBe(false);
  });
});

describe("object", () => {
  const spec: InputSpec = {
    calendarId: { rule: uuid, required: true },
    role: { rule: oneOf(["reader", "writer"] as const), required: true },
  };

  it("allowlists inside as well as outside", () => {
    expect(object(spec).parse({ calendarId: ID, role: "reader", extra: 1 })).toEqual({
      ok: false,
      message: 'does not accept "extra"',
    });
    expect(object(spec).parse({ calendarId: ID })).toEqual({
      ok: false,
      message: 'requires "role"',
    });
    expect(object(spec).parse([]).ok).toBe(false);
  });
});

describe("dateOnly and naiveDateTime", () => {
  it("wants a real calendar day, not just the right shape", () => {
    expect(dateOnly.parse("2026-02-30")).toEqual({ ok: false, message: "is not a real date" });
    expect(dateOnly.parse("2026-2-1").ok).toBe(false);
    expect(dateOnly.parse("2026-02-29").ok).toBe(false); // 2026 is not a leap year
    expect(dateOnly.parse("2028-02-29")).toEqual({ ok: true, value: "2028-02-29" });
  });

  it("normalizes the spellings a test author naturally writes", () => {
    // A bare date and an ISO `T` are the same instant as the space-separated form
    // the actions store; accepting them adds no capability.
    expect(naiveDateTime.parse("2026-03-01")).toEqual({ ok: true, value: "2026-03-01 00:00:00" });
    expect(naiveDateTime.parse("2026-03-01T09:30")).toEqual({
      ok: true,
      value: "2026-03-01 09:30:00",
    });
    expect(naiveDateTime.parse("2026-03-01 09:30:15")).toEqual({
      ok: true,
      value: "2026-03-01 09:30:15",
    });
    expect(naiveDateTime.parse("2026-03-01 24:00:00").ok).toBe(false);
    expect(naiveDateTime.parse("2026-03-01 09:60").ok).toBe(false);
  });
});

describe("email and opaque", () => {
  it("checks an address so a typo cannot reach an ACL call", () => {
    expect(email.parse("not-an-address").ok).toBe(false);
    expect(email.parse("a@b.co")).toEqual({ ok: true, value: "a@b.co" });
  });

  it("passes an opaque value through untouched, key still allowlisted", () => {
    const rule: InputSpec = { recurrence: { rule: opaque } };
    const result = readInput(rule, { recurrence: { freq: "WEEKLY", byDay: ["MO"] } });
    expect(result.ok && result.value).toEqual({ recurrence: { freq: "WEEKLY", byDay: ["MO"] } });
  });

  it("refuses anything but a non-empty string where a URL segment is expected", () => {
    // A path parameter arrives as a string or not at all, so the rule guarding
    // one must not accept what a URL cannot carry -- and must not wave through an
    // empty segment, which would reach a handler as a lookup for "".
    expect(opaqueString.parse(123).ok).toBe(false);
    expect(opaqueString.parse(null).ok).toBe(false);
    expect(opaqueString.parse("").ok).toBe(false);
    expect(opaqueString.parse("V2xs9Xk7abc").ok).toBe(true);
  });

  it("declares only string-valued rules for path parameters", () => {
    // `run.ts` narrows the validated params to `Record<string, string>` by
    // checking each value at runtime, and answers 400 if one is not a string.
    // That branch should never fire; this is the test that says why, by naming
    // the only two rule types a path is allowed to be built from.
    for (const [name, field] of Object.entries({ ...ID_PARAMS, ...EVENT_ID_PARAMS })) {
      expect(["uuid", "string"], name).toContain(field.rule.typeName);
    }
  });
});

// ---------------------------------------------------------------------------
// 2. readInput / readQuery
// ---------------------------------------------------------------------------

describe("readInput", () => {
  const spec = {
    name: { rule: str({ trim: true }), required: true },
    color: { rule: str() },
  } satisfies InputSpec;

  it("refuses an unknown key by name", () => {
    expect(readInput(spec, { name: "x", colour: "red" })).toEqual({
      ok: false,
      error: 'Unknown field "colour" — this endpoint does not accept it',
      field: "colour",
    });
  });

  it("refuses a missing required key by name", () => {
    expect(readInput(spec, { color: "red" })).toEqual({
      ok: false,
      error: 'Missing required field "name"',
      field: "name",
    });
  });

  it("leaves an absent optional key absent, so the action's default still applies", () => {
    // This is the whole reason `absent` exists and is almost never set: a
    // boundary that fills in defaults would silently override what the callee
    // decided `undefined` means.
    const result = readInput(spec, { name: "x" });
    expect(result.ok && "color" in result.value).toBe(false);
  });

  it("reports the first problem it finds on a field", () => {
    expect(readInput(spec, { name: 5 })).toEqual({
      ok: false,
      error: 'Field "name" must be a string',
      field: "name",
    });
  });
});

describe("readQuery", () => {
  const spec = {
    calendarId: { rule: uuid, required: true },
    date: { rule: dateOnly, required: true },
    scope: { rule: oneOf(["single", "following", "series"] as const) },
  } satisfies InputSpec;

  it("converts strings to the declared type", () => {
    const result = readQuery(spec, new URLSearchParams(`calendarId=${ID}&date=2026-03-01`));
    expect(result).toEqual({
      ok: true,
      value: { calendarId: ID, date: "2026-03-01" },
    });
  });

  it("names an unknown parameter and a missing required one", () => {
    expect(readQuery(spec, new URLSearchParams("month=2026-03")).ok).toBe(false);
    expect(readQuery(spec, new URLSearchParams(`calendarId=${ID}`))).toMatchObject({
      error: 'Missing required query parameter "date"',
      field: "date",
    });
  });

  it("takes the first value of a repeated parameter", () => {
    // `URLSearchParams.get` has always done this; the test exists so a future
    // rewrite to `getAll` cannot quietly start honouring the last one.
    const params = new URLSearchParams(`calendarId=${ID}&date=2026-03-01&date=2026-03-02`);
    expect(readQuery(spec, params)).toEqual({
      ok: true,
      value: { calendarId: ID, date: "2026-03-01" },
    });
  });
});

// ---------------------------------------------------------------------------
// 3. Spec invariants — the parity promise, expressed as data
// ---------------------------------------------------------------------------

describe("endpoint specs", () => {
  it("never accepts the server-owned organizer", () => {
    // `creatorId` is fixed to the acting session user by `resolveEventAuthor` on
    // create and to the stored value on edit. A body that could name an
    // organizer would be a capability the UI does not have.
    for (const spec of [EVENT_CREATE_SPEC, EVENT_UPDATE_SPEC]) {
      expect("creatorId" in spec).toBe(false);
    }
  });

  it("lets an edit express everything a create can", () => {
    // The wizard's edit pass submits the same payload plus the copy's address, so
    // a key that exists on create but not on update would make an event
    // uneditable in exactly the way the UI can edit it.
    for (const key of Object.keys(EVENT_CREATE_SPEC)) {
      expect(key in EVENT_UPDATE_SPEC).toBe(true);
    }
  });

  it("carries the notify toggle on both save paths, as the wizard does", () => {
    // `EventForm` keeps one `notifyParticipants` state and sends it on create and
    // on edit alike. A spec that accepted it only on edit would answer the create
    // screen's own payload with a 400 for an unknown field.
    expect("notify" in EVENT_CREATE_SPEC).toBe(true);
    expect("notify" in EVENT_UPDATE_SPEC).toBe(true);
    // Optional both ways: absent means the action's default, which is to notify.
    const create: InputSpec = EVENT_CREATE_SPEC;
    expect(create.notify.required).toBeUndefined();
  });

  it("requires the lock toggle, because the action reads it from the input", () => {
    // `updateEvent` takes `ownerOnlyEdits` from the payload when the editor may
    // change the lock; treating it as absent on a PUT would silently clear
    // someone's organizer-only lock — and a registration event must stay locked.
    expect(EVENT_UPDATE_SPEC.ownerOnlyEdits.required).toBe(true);
  });

  it("requires the whole-list renumber to name the row it audited", () => {
    // The action writes its audit row only for the dragged row, so an omitted
    // `movedId` would renumber the list with zero audit rows — a write the UI
    // cannot produce.
    expect(DEPARTMENT_ORDER_SPEC.movedId.required).toBe(true);
    expect(DEPARTMENT_ORDER_SPEC.orderedIds.required).toBe(true);
    // One contract, two lists: departments and event-type groups renumber the
    // same way, so they must not be able to drift.
    expect(EVENT_TYPE_GROUP_ORDER_SPEC).toBe(DEPARTMENT_ORDER_SPEC);
  });

  it("accepts exactly the access levels the access panel offers", () => {
    // `ACCESS_ROLE_OPTIONS` in `src/components/AccessRows.tsx` is the UI's whole
    // vocabulary; the domain union behind it is the same one.
    for (const role of ENUMS.accessRoles) {
      expect(isDepartmentAccessRole(role)).toBe(true);
    }
    expect(DEPARTMENT_ACCESS_SPEC.role.rule.parse("admin").ok).toBe(false);
    expect(DEPARTMENT_ACCESS_SPEC.email.required).toBe(true);
    expect(DEPARTMENT_ACCESS_ROLE_QUERY_SPEC.email.required).toBe(true);
  });

  it("validates a path id as an id", () => {
    expect(readInput(ID_PARAMS, { id: "admin" }).ok).toBe(false);
    expect(readInput(ID_PARAMS, { id: ID })).toEqual({ ok: true, value: { id: ID } });
    expect(readInput(ID_PARAMS, {}).ok).toBe(false);
    // A Google event id is opaque: inventing a shape for it here would be a
    // second definition of a format this app does not own.
    expect(readInput(EVENT_ID_PARAMS, { eventId: "1abc2def@google" })).toEqual({
      ok: true,
      value: { eventId: "1abc2def@google" },
    });
  });

  it("declares no boundary-side defaults", () => {
    // `absent` exists for a value derived from the request itself; nothing on
    // this surface qualifies, and every default it would install is one the
    // action already owns. Asserting the empty set keeps that from eroding one
    // convenient default at a time.
    const defaulted: string[] = [];
    for (const [name, spec] of Object.entries(allSpecs())) {
      for (const [key, field] of Object.entries(spec)) {
        if (field.absent !== undefined) {
          defaulted.push(`${name}.${key}`);
        }
      }
    }
    expect(defaulted).toEqual([]);
  });

  it("requires the flags an action reads with `!== false`", () => {
    // The event-type form always renders its four display switches, and the
    // action treats an absent flag as *on*. A boundary that let one be omitted
    // would silently switch a wizard step back on for the next user.
    const typeSpec: InputSpec = EVENT_TYPE_CREATE_SPEC;
    for (const key of ["showRemarks", "showInvitees", "showLocation", "showInParadeState"]) {
      expect(typeSpec[key]?.required).toBe(true);
    }
    // `groupId` is the opposite case: optional and deliberately **not** defaulted,
    // because omitting it ungroups the type — which is what the form's own clear
    // control does.
    expect(typeSpec.groupId.required).toBeUndefined();
    expect(typeSpec.groupId.absent).toBeUndefined();
  });

  it("requires at least one time option and one location category", () => {
    // An event type with no time options cannot be scheduled at all, so the
    // wizard never offers that state and neither does the API.
    expect(EVENT_TYPE_CREATE_SPEC.timeOptions.rule.parse([]).ok).toBe(false);
    expect(EVENT_TYPE_CREATE_SPEC.allowedLocations.rule.parse([]).ok).toBe(false);
    expect(EVENT_TYPE_CREATE_SPEC.timeOptions.rule.parse(["full"])).toEqual({
      ok: true,
      value: ["full"],
    });
  });
});

/** Every endpoint spec, by the name the docs use. */
function allSpecs(): Record<string, InputSpec> {
  return {
    EVENT_CREATE_SPEC,
    EVENT_UPDATE_SPEC,
    USER_CREATE_SPEC,
    DEPARTMENT_ORDER_SPEC,
    DEPARTMENT_ACCESS_SPEC,
    DEPARTMENT_ACCESS_ROLE_QUERY_SPEC,
    ID_PARAMS,
    EVENT_ID_PARAMS,
  };
}
