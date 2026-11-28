/**
 * The one error taxonomy of the `/api/v1` surface: a failure category and the
 * HTTP status it earns.
 *
 * Kept free of Next and of every domain module so it unit-tests as a pure
 * table (`src/lib/api/status.test.ts`). The category itself lives with the
 * action result type (`src/lib/actions/result.ts`) — this file only says what
 * each one is worth over HTTP.
 */

import type { ActionCode } from "@/lib/actions/result";

export type { ActionCode };

/**
 * Every code the HTTP surface can return: the categories an action can report,
 * plus the three the boundary itself produces. An action never returns
 * `MALFORMED`, `UNAUTHORIZED` or `METHOD_NOT_ALLOWED` — it never sees such a
 * request — which is why none of them is part of {@link ActionCode}.
 */
export type ApiErrorCode = ActionCode | "MALFORMED" | "UNAUTHORIZED" | "METHOD_NOT_ALLOWED";

/** Every response code, in status order. The parity test walks it, so it is closed. */
export const API_ERROR_CODES = [
  "MALFORMED",
  "UNAUTHORIZED",
  "VALIDATION",
  "FORBIDDEN",
  "NOT_FOUND",
  "METHOD_NOT_ALLOWED",
  "CONFLICT",
  "DEPENDENCY",
  "INTERNAL",
] as const satisfies readonly ApiErrorCode[];

/**
 * Code → status.
 *
 * `VALIDATION` is 422 rather than 400 on purpose: 400 (`MALFORMED`) is reserved
 * for a request that never made it through the boundary — malformed JSON, an
 * unknown key, a missing required field — which is a caller bug, while 422 says
 * "well-formed request, the app refused it". That is the exact distinction a
 * test needs when it checks that an action's own rules still fire over HTTP.
 */
const STATUS_BY_CODE: Record<ApiErrorCode, number> = {
  MALFORMED: 400,
  UNAUTHORIZED: 401,
  VALIDATION: 422,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  METHOD_NOT_ALLOWED: 405,
  CONFLICT: 409,
  DEPENDENCY: 502,
  INTERNAL: 500,
};

export function statusForCode(code: ApiErrorCode): number {
  return STATUS_BY_CODE[code];
}

/**
 * The category an unannotated `{ ok: false }` earns.
 *
 * Deliberately `VALIDATION` and never `INTERNAL`: an action that refuses a write
 * without naming a category is refusing the *input* — that is what every
 * unannotated site in the action modules does (the categories worth naming are
 * annotated at the source, see {@link ActionCode}). Defaulting to 500 would turn
 * a hundred ordinary refusals into fake server faults and hide the real ones.
 */
export const DEFAULT_ACTION_CODE: ActionCode = "VALIDATION";

/** The message a failure carries when the action gave none. */
export const INTERNAL_ERROR_MESSAGE = "The request could not be completed";
