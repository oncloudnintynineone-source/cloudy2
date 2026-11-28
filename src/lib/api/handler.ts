/**
 * The contract every `/api/v1` handler implements, plus the result helpers it
 * uses to say "ok" or "no".
 *
 * A handler is a plain async function returning a serializable result — never a
 * `Response`. That keeps the HTTP envelope (status line, `no-store`, JSON
 * encoding, and the `try/catch` that turns a thrown error into a fixed 500) in
 * exactly one place: `src/lib/api/run.ts`.
 */

import { DEFAULT_ACTION_CODE, INTERNAL_ERROR_MESSAGE, statusForCode } from "@/lib/api/status";
import type { ActionCode, ApiErrorCode } from "@/lib/api/status";
import type { CapabilityId } from "@/lib/api/capabilities";
import type { InputSpec } from "@/lib/api/inputs";
import type { Session } from "next-auth";

/** The body of every response: `{ ok: true, … }` or `{ ok: false, … }`. */
export type ApiResponseBody = ({ ok: true } & Record<string, unknown>) | ApiErrorBody;

export interface ApiErrorBody {
  ok: false;
  /** Prose for a human. Not contractual — branch on `code`. */
  error: string;
  code: ApiErrorCode;
  /** The form input a client should highlight, when the failure names one. */
  field?: string;
}

/** What a handler returns; `run.ts` turns it into a `Response`. */
export interface HandlerResult {
  status: number;
  body: ApiResponseBody;
}

/** Everything a handler is allowed to know about the call. */
export interface HandlerContext {
  session: Session;
  /** Path parameters, already decoded (`{ eventId: "…" }`). */
  params: Record<string, string>;
  /**
   * The request body (or, for a GET/DELETE, the query string) after the
   * endpoint's allowlist ran in `src/lib/api/inputs.ts`: every key is known and
   * every value has the declared type. `{}` when the endpoint takes neither.
   */
  input: Record<string, unknown>;
  /** The raw query string, for the rare handler that needs an unlisted param. */
  query: URLSearchParams;
}

export type Handler = (context: HandlerContext) => Promise<HandlerResult>;

/**
 * The type a resource module gives its endpoint map.
 *
 * Listing the capability ids in the type means TypeScript checks both
 * directions at once: every listed id must exist in the registry, and every id
 * listed must have an entry. The aggregate map in
 * `src/lib/api/handlers/index.ts` is a plain `Record<CapabilityId, Endpoint>`,
 * so a capability registered without an entry — or with a typo'd one — is a
 * compile error rather than a runtime 500.
 */
export type EndpointMap<K extends CapabilityId> = { [P in K]: Endpoint };

/**
 * One registered endpoint: the handler plus the shape of what it accepts.
 *
 * The pairing lives here rather than in the capability registry so the registry
 * stays pure data a test can read without loading any domain module, and so a
 * handler and its allowlist cannot drift apart by being edited in two files.
 */
export interface Endpoint {
  handler: Handler;
  /**
   * The endpoint's allowlist and where to read it from. `query` for a GET (and
   * for the DELETEs addressed by parameters); `body` for the writes. Absent
   * means the endpoint takes no input beyond its path parameters, and a body
   * sent to it is simply never read.
   */
  input?: { spec: InputSpec; from: "body" | "query" };
  /**
   * Path parameters and their rules. Every addressed row in this surface is a
   * UUID, so this is what turns a nonsense id into a 400 before it reaches a
   * query — and what makes a handler free to trust `context.params`.
   */
  params?: InputSpec;
}

/** A success envelope. `status` is 201 on a create, 200 otherwise. */
export function ok(body: Record<string, unknown> = {}, status = 200): HandlerResult {
  // The flag goes **last** so a projected row that happens to carry an `ok` key
  // cannot turn a success back into a failure: the envelope is not negotiable by
  // a payload, and a handler should not have to know that one field name is
  // reserved.
  return { status, body: { ...body, ok: true } };
}

/** A failure envelope, with the status the code earns. */
export function fail(code: ApiErrorCode, error: string, field?: string): HandlerResult {
  const body: ApiErrorBody = { ok: false, error, code };
  if (field) {
    body.field = field;
  }
  return { status: statusForCode(code), body };
}

/** The minimal shape every action result in the app is assignable to. */
export interface ActionResultLike {
  ok: boolean;
  error?: string;
  field?: string;
  code?: ActionCode;
}

/**
 * Map an action's own result onto a response, preserving its semantics.
 *
 * The action stays the authority: this never re-decides whether a write was
 * allowed, it only translates. An unannotated refusal becomes
 * `DEFAULT_ACTION_CODE` — see `src/lib/api/status.ts` for why that is the safe
 * default.
 */
export function fromAction(result: ActionResultLike, okStatus = 200): HandlerResult {
  if (result.ok) {
    return ok({}, okStatus);
  }
  return actionFailure(result);
}

/** The failure half of {@link fromAction}, for a handler that branches itself to add a payload. */
export function actionFailure(result: ActionResultLike): HandlerResult {
  return fail(
    result.code ?? DEFAULT_ACTION_CODE,
    result.error || INTERNAL_ERROR_MESSAGE,
    result.field,
  );
}

/**
 * A failure the boundary produced, not an action: malformed JSON, an unknown
 * key, a missing required field, a path id that is not an id.
 *
 * `MALFORMED` earns 400 — the request never described a valid attempt, so no
 * action ran and nothing was audited.
 */
export function boundaryFailure(error: string, field?: string): HandlerResult {
  return fail("MALFORMED", error, field);
}
