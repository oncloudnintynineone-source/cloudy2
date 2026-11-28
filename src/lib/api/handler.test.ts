import { describe, expect, it } from "vitest";

import {
  actionFailure,
  boundaryFailure,
  fail,
  fromAction,
  ok,
  type ActionResultLike,
} from "@/lib/api/handler";
import { INTERNAL_ERROR_MESSAGE } from "@/lib/api/status";

/**
 * The envelope helpers are the last thing between an action's `{ok, error, code}`
 * and the bytes a test asserts on, so the mapping is pinned here rather than
 * discovered through a live HTTP call.
 */
describe("ok", () => {
  it("spreads the payload beside the flag", () => {
    expect(ok({ users: [1, 2] })).toEqual({ status: 200, body: { ok: true, users: [1, 2] } });
    expect(ok({}, 201).status).toBe(201);
  });

  it("cannot be talked into an ok: false", () => {
    // A projected row that happens to carry an `ok` key must not be able to turn
    // a success back into a failure — the envelope is not negotiable by payload.
    expect(ok({ ok: false }).body).toEqual({ ok: true });
  });
});

describe("fail", () => {
  it("takes the status from the code and carries the field when named", () => {
    expect(fail("CONFLICT", "Taken", "phone")).toEqual({
      status: 409,
      body: { ok: false, error: "Taken", code: "CONFLICT", field: "phone" },
    });
  });

  it("omits `field` entirely rather than setting it to undefined", () => {
    // `"field" in body` is a thing a client checks; an explicit undefined would
    // make every failure look like it names one.
    const result = fail("VALIDATION", "No");
    expect("field" in result.body).toBe(false);
  });
});

describe("fromAction", () => {
  it("maps a success to the given status with an empty payload", () => {
    expect(fromAction({ ok: true })).toEqual({ status: 200, body: { ok: true } });
    expect(fromAction({ ok: true }, 201).status).toBe(201);
  });

  it("honours a code the action annotated", () => {
    const result: ActionResultLike = { ok: false, error: "Gone", code: "NOT_FOUND" };
    expect(fromAction(result)).toEqual({
      status: 404,
      body: { ok: false, error: "Gone", code: "NOT_FOUND" },
    });
  });

  it("falls back to VALIDATION when the action named no code", () => {
    expect(fromAction({ ok: false, error: "Bad" }).status).toBe(422);
    expect(fromAction({ ok: false, error: "Bad" }).body).toMatchObject({ code: "VALIDATION" });
  });

  it("substitutes the fixed sentence when the action gave an empty message", () => {
    const body = fromAction({ ok: false, error: "" }).body;
    expect(body).toMatchObject({ error: INTERNAL_ERROR_MESSAGE });
  });

  it("keeps the field the action blamed", () => {
    const body = fromAction({
      ok: false,
      error: "Dupe",
      field: "shortname",
      code: "CONFLICT",
    }).body;
    expect(body).toMatchObject({ field: "shortname" });
  });
});

describe("actionFailure", () => {
  it("is the failure half, usable on its own", () => {
    expect(actionFailure({ ok: false, error: "Nope", code: "DEPENDENCY" }).status).toBe(502);
  });
});

describe("boundaryFailure", () => {
  it("is always a 400 MALFORMED", () => {
    expect(boundaryFailure('Unknown field "x"', "x")).toEqual({
      status: 400,
      body: { ok: false, error: 'Unknown field "x"', code: "MALFORMED", field: "x" },
    });
  });
});
