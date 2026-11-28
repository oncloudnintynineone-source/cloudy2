import { describe, expect, it } from "vitest";

import {
  API_ERROR_CODES,
  DEFAULT_ACTION_CODE,
  INTERNAL_ERROR_MESSAGE,
  statusForCode,
} from "@/lib/api/status";

/**
 * The status table is the whole error contract in nine lines, so it is worth
 * pinning exactly: a test that branches on `code` is only as stable as the code
 * → status mapping, and the 400/422 split is the single most load-bearing line
 * in the file.
 */
describe("statusForCode", () => {
  it("covers every code in the closed set", () => {
    for (const code of API_ERROR_CODES) {
      expect(statusForCode(code)).toBeGreaterThanOrEqual(400);
      expect(statusForCode(code)).toBeLessThan(600);
    }
  });

  it("maps each code to the status it documents", () => {
    expect(statusForCode("MALFORMED")).toBe(400);
    expect(statusForCode("UNAUTHORIZED")).toBe(401);
    expect(statusForCode("VALIDATION")).toBe(422);
    expect(statusForCode("FORBIDDEN")).toBe(403);
    expect(statusForCode("NOT_FOUND")).toBe(404);
    expect(statusForCode("METHOD_NOT_ALLOWED")).toBe(405);
    expect(statusForCode("CONFLICT")).toBe(409);
    expect(statusForCode("DEPENDENCY")).toBe(502);
    expect(statusForCode("INTERNAL")).toBe(500);
  });

  it("keeps 400 and 422 apart", () => {
    // 400 is the boundary's ("your request was not a well-formed attempt") and
    // 422 is the app's ("well-formed, and we refused it"). Conflating them would
    // erase the one distinction a test is usually written to check, and would
    // make an action's own rule look like a caller bug.
    expect(statusForCode("MALFORMED")).not.toBe(statusForCode("VALIDATION"));
  });

  it("gives no code a 2xx or a 3xx", () => {
    // A success must be `ok: true`, never an error body wearing a friendly code.
    for (const code of API_ERROR_CODES) {
      expect(statusForCode(code) < 400).toBe(false);
    }
  });
});

describe("defaults", () => {
  it("defaults an unannotated refusal to VALIDATION, never INTERNAL", () => {
    // An action that says `ok: false` without a code is refusing the input — that
    // is what every unannotated site in the action modules does. Defaulting to
    // 500 would turn ordinary refusals into fake server faults and bury the real
    // ones in the noise.
    expect(DEFAULT_ACTION_CODE).toBe("VALIDATION");
  });

  it("carries a fixed sentence for a failure with no message", () => {
    // The body must never be built from an exception's `message`, which can
    // carry a connection string or a raw Google payload.
    expect(INTERNAL_ERROR_MESSAGE).not.toMatch(/error|exception|stack|at \w/i);
    expect(INTERNAL_ERROR_MESSAGE.length).toBeGreaterThan(0);
  });
});
