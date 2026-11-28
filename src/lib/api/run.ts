/**
 * The single entry point behind every `/api/v1/**` route file.
 *
 * A route file is two lines: name a capability, hand over the request. Everything
 * else — the environment gate, the guard, the input allowlist, the error
 * envelope, the `no-store` header — happens here, once, so that no route can
 * forget one of them and no two routes can disagree about what a 409 means.
 *
 * Two properties are worth stating because they are the whole point of the
 * surface:
 *
 * 1. **The gate is the first statement, outside the `try`.** When
 *    `ENABLE_TEST_API` is not `"1"`, or when this is Cloud Run (`K_SERVICE`),
 *    every `/api/v1` route answers with `notFound()` exactly as if it did not
 *    exist. `notFound()` works by throwing, so it must never sit inside a
 *    `catch` that would turn it into a 500.
 * 2. **A handler never returns a `Response`.** It returns a
 *    {@link HandlerResult}; this file is the only place that serializes, so the
 *    real error message of an unexpected throw goes to the log and never into
 *    the body.
 */

import { notFound } from "next/navigation";

import { CAPABILITY_BY_ID, type CapabilityId } from "@/lib/api/capabilities";
import { boundaryFailure, type ApiResponseBody, type Endpoint } from "@/lib/api/handler";
import { endpoints } from "@/lib/api/handlers";
import { readInput, readQuery, type InputSpec } from "@/lib/api/inputs";
import { INTERNAL_ERROR_MESSAGE, statusForCode, type ApiErrorCode } from "@/lib/api/status";
import { isTestApiEnabled } from "@/lib/api/run-gate";
import { API_NO_STORE, readApiJson, withApiSession, type ApiGuardReason } from "@/lib/api/server";

/**
 * What each guard refusal says over HTTP.
 *
 * The statuses match the ones `withApiSession` already returns to the older
 * `/api/*` routes; only the body is richer, because a test needs to tell "not
 * signed in" from "signed in but not entitled" without reading prose.
 */
const GUARD_FAILURE: Record<ApiGuardReason, { code: ApiErrorCode; error: string }> = {
  "missing-header": {
    code: "UNAUTHORIZED",
    error: "Send the x-cloudy2-api: 1 header on every write (it is the CSRF guard)",
  },
  "no-session": { code: "UNAUTHORIZED", error: "Not signed in" },
  "not-admin": { code: "FORBIDDEN", error: "Admins only" },
  "not-kah": { code: "FORBIDDEN", error: "KAH group members only" },
};

/** Next's second argument to a route handler, narrowed to what this needs. */
type RouteContext = { params?: Promise<Record<string, string>> | Record<string, string> };

/**
 * Run one capability. `capability` names the registry entry, which fixes the
 * method, the guard and the input shape; a route file gets to choose nothing
 * else.
 */
export async function handle(
  capability: CapabilityId,
  request: Request,
  context: RouteContext = {},
): Promise<Response> {
  // First statement, and outside the try: see the file comment.
  if (!isTestApiEnabled()) {
    notFound();
  }

  const entry = CAPABILITY_BY_ID.get(capability);
  const endpoint = endpoints[capability];
  if (!entry || !endpoint) {
    // A route file naming a capability the registry no longer has is a mistake
    // in this repo, not a caller's: answer as if the route did not exist rather
    // than inventing an error shape for it.
    notFound();
  }

  try {
    const method = request.method.toUpperCase();
    if (method !== entry.method) {
      return respond(
        {
          ok: false,
          error: `${entry.path} supports ${entry.method} only`,
          code: "METHOD_NOT_ALLOWED",
        },
        { allow: entry.method },
      );
    }

    // Parsed once, after the verb refusal: the query is read by the handler
    // context and, for an endpoint whose input comes from the query, by
    // `readBody` — two readers of one URL.
    const searchParams = new URL(request.url).searchParams;

    const guard = await withApiSession(request, {
      guard: entry.guard,
      // The CSRF header guards writes; a GET has no side effect to forge.
      requireApiHeader: method !== "GET",
    });
    if (!guard.ok) {
      const failure = GUARD_FAILURE[guard.reason];
      return respond({ ok: false, error: failure.error, code: failure.code });
    }

    const params = await readParams(endpoint.params, await context.params);
    if (!params.ok) {
      return respond(params.body);
    }

    const input = await readBody(endpoint, request, searchParams);
    if (!input.ok) {
      return respond(input.body);
    }

    const result = await endpoint.handler({
      session: guard.session,
      params: params.value,
      input: input.value,
      query: searchParams,
    });
    return respond(result.body, { status: result.status });
  } catch (error) {
    // The one place a thrown action error is turned into a response. The real
    // error goes to the log; the body gets a fixed sentence, because an
    // exception message can carry a connection string or a Google payload and
    // this body is written to a test's expectations.
    console.error(`[api/v1] unhandled error in ${capability}`, error);
    return respond({ ok: false, error: INTERNAL_ERROR_MESSAGE, code: "INTERNAL" });
  }
}

/** Validate the path parameters, so a handler may trust `context.params`. */
async function readParams(
  spec: InputSpec | undefined,
  raw: Record<string, string> | undefined,
): Promise<{ ok: true; value: Record<string, string> } | { ok: false; body: ApiResponseBody }> {
  const source = raw ?? {};
  if (!spec) {
    return { ok: true, value: { ...source } };
  }
  const parsed = readInput(spec, source);
  if (!parsed.ok) {
    return { ok: false, body: boundaryFailure(parsed.error, parsed.field).body };
  }
  // Every path rule is string-valued — a UUID, or an opaque string — and this is
  // where that is *enforced* rather than asserted. A rule that let a non-string
  // through would be a bug in this file, and the honest answer for a bug in the
  // boundary is a 400 naming the field, not a `params` object that lies to every
  // handler about its own type.
  const value: Record<string, string> = {};
  for (const [key, entry] of Object.entries(parsed.value)) {
    if (typeof entry !== "string") {
      return { ok: false, body: boundaryFailure(`${key} must be a string`, key).body };
    }
    value[key] = entry;
  }
  return { ok: true, value };
}

/** Read and validate the body or the query, per the endpoint's own declaration. */
async function readBody(
  endpoint: Endpoint,
  request: Request,
  searchParams: URLSearchParams,
): Promise<{ ok: true; value: Record<string, unknown> } | { ok: false; body: ApiResponseBody }> {
  const declared = endpoint.input;
  if (!declared) {
    return { ok: true, value: {} };
  }

  if (declared.from === "query") {
    const parsed = readQuery(declared.spec, searchParams);
    return parsed.ok
      ? { ok: true, value: parsed.value }
      : { ok: false, body: boundaryFailure(parsed.error, parsed.field).body };
  }

  const raw = await readApiJson<unknown>(request);
  if (raw === null) {
    return { ok: false, body: boundaryFailure("Request body must be valid JSON").body };
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { ok: false, body: boundaryFailure("Request body must be a JSON object").body };
  }
  const parsed = readInput(declared.spec, raw as Record<string, unknown>);
  return parsed.ok
    ? { ok: true, value: parsed.value }
    : { ok: false, body: boundaryFailure(parsed.error, parsed.field).body };
}

/** The only serialization in the surface: one body shape, one set of headers. */
function respond(
  body: ApiResponseBody,
  options: { status?: number; allow?: string } = {},
): Response {
  const status = options.status ?? (body.ok === true ? 200 : statusForCode(body.code));
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...API_NO_STORE,
  };
  if (options.allow) {
    headers.Allow = options.allow;
  }
  return new Response(JSON.stringify(body), { status, headers });
}
