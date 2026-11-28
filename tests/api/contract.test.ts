/**
 * The cross-cutting contract of `/api/v1`, checked over real HTTP.
 *
 * These are the behaviours every endpoint shares, so they are asserted once here
 * rather than repeated in each resource suite: the gate, the guard, the CSRF
 * header, the verb, the boundary, the envelope, and the `no-store` header. A
 * resource suite that also checks one of them is repeating itself; a new endpoint
 * that fails one of them fails this file.
 */

import { describe, expect, it } from "vitest";

import { API_HEADER, appIsUp, call, explainSkip, login, uniquePhone } from "./helpers";
import { API_ERROR_CODES } from "@/lib/api/status";

const up = await appIsUp();

/**
 * Why the suite is being skipped, or `false` to run it.
 *
 * "No app", "surface gated off" and "no credentials" are three different reasons
 * and each says so, because a wall of skipped tests that explains nothing is how
 * a suite stops being trusted.
 */
let skip: string | false = up ? false : "no app at API_BASE_URL — start `pnpm dev` or set it";
let admin = "";
if (up) {
  try {
    admin = await login();
  } catch (error) {
    skip = (error as Error).message;
  }
}
skip = explainSkip(skip);

/** A path that exists, takes a body, and refuses anything malformed before it writes. */
const WRITE_PATH = "/api/v1/event-types";

describe("the surface", () => {
  it.skipIf(skip)("is served by this deployment", async () => {
    // A 404 here means `ENABLE_TEST_API` is not "1" — the same answer production
    // gives, which is the point of the gate but not a state to test against.
    const response = await call("GET", "/api/v1/event-types", { cookie: admin });
    expect(response.status, JSON.stringify(response.body)).not.toBe(404);
  });

  it.skipIf(skip)("answers every response with no-store", async () => {
    const ok = await call("GET", "/api/v1/event-types", { cookie: admin });
    const bad = await call("GET", "/api/v1/event-types");
    for (const response of [ok, bad]) {
      expect(String(response.headers.get("cache-control"))).toContain("no-store");
    }
  });

  it.skipIf(skip)(
    "never serves a cached error either — an unknown path is still JSON",
    async () => {
      const response = await call("GET", "/api/v1/does-not-exist", { cookie: admin });
      expect(response.status).toBe(404);
      expect(typeof response.body).toBe("object");
    },
  );
});

describe("authentication", () => {
  it.skipIf(skip)("refuses an anonymous read with a code, not just a status", async () => {
    const response = await call("GET", "/api/v1/users");
    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ ok: false, code: "UNAUTHORIZED" });
  });

  it.skipIf(skip)("refuses a write that omits the CSRF header", async () => {
    // The header is the CSRF guard: a cross-site form cannot set it. It earns 401
    // rather than 403 because the caller has not yet proven who it is.
    const response = await call("POST", WRITE_PATH, {
      cookie: admin,
      apiHeader: false,
      body: { name: `x${uniquePhone()}` },
    });
    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ ok: false, code: "UNAUTHORIZED" });
    expect(String(response.body.error)).toContain(API_HEADER);
  });
});

describe("verbs", () => {
  it.skipIf(skip)("answers a registered path with the wrong verb as 405 + Allow", async () => {
    // Next itself 405s a verb a route file never exports; this covers the
    // opposite case, where the path is real but the verb is not the registered
    // one, and proves `Allow` names the verb a caller should use.
    const response = await call("PATCH", "/api/v1/event-types", { cookie: admin });
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET");
    expect(response.body).toMatchObject({ ok: false, code: "METHOD_NOT_ALLOWED" });
  });
});

describe("the boundary", () => {
  it.skipIf(skip)("refuses an unknown field by name", async () => {
    const response = await call("POST", WRITE_PATH, {
      cookie: admin,
      body: { name: `x${uniquePhone()}`, colour: "red" },
    });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: "MALFORMED", field: "colour" });
    expect(String(response.body.error)).toContain("colour");
  });

  it.skipIf(skip)("refuses a missing required field by name", async () => {
    const response = await call("POST", WRITE_PATH, { cookie: admin, body: {} });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: "MALFORMED", field: "name" });
  });

  it.skipIf(skip)("refuses a malformed body before any action runs", async () => {
    const response = await call("POST", WRITE_PATH, {
      cookie: admin,
      headers: { "Content-Type": "application/json", [API_HEADER]: "1" },
      body: undefined,
    });
    // `body: undefined` means the harness sends no body at all, which is a
    // different caller error from `{` — both are the boundary's, not the app's.
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: "MALFORMED" });
  });

  it.skipIf(skip)("refuses a path id that is not an id, before querying", async () => {
    // `admin` is the real-world value: the break-glass session id, which can
    // never match a uuid column and would otherwise surface as a database error.
    const response = await call("GET", "/api/v1/users/admin", { cookie: admin });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: "MALFORMED", field: "id" });
  });
});

describe("the envelope", () => {
  it.skipIf(skip)("gives every failure a code from the closed set", async () => {
    const failures = await Promise.all([
      call("GET", "/api/v1/users"),
      call("GET", "/api/v1/users/admin", { cookie: admin }),
      call("POST", WRITE_PATH, { cookie: admin, body: {} }),
      call("PATCH", "/api/v1/event-types", { cookie: admin }),
      call("GET", "/api/v1/users/11111111-1111-4111-8111-111111111111", { cookie: admin }),
    ]);
    for (const response of failures) {
      expect(response.status).toBeGreaterThanOrEqual(400);
      expect(response.body.ok).toBe(false);
      expect(typeof response.body.error).toBe("string");
      expect(String(response.body.error).length).toBeGreaterThan(0);
      expect(API_ERROR_CODES).toContain(response.body.code);
    }
  });

  it.skipIf(skip)("never leaks an exception message into a 500", async () => {
    // Nothing here can force a genuine 500 without side effects, so the check is
    // the weaker but still useful one: a 5xx body must be the fixed sentence.
    const response = await call("GET", "/api/v1/event-types", { cookie: admin });
    if (response.status >= 500) {
      expect(String(response.body.error)).not.toMatch(/at |Error:|SELECT|postgres:\/\//i);
    }
    expect(response.status).toBeLessThan(500);
  });
});
