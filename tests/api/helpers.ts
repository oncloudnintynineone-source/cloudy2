/**
 * The HTTP harness for `/api/v1`.
 *
 * These tests talk to a **running app** over real HTTP — that is the entire
 * point. A unit test can prove a handler maps `{ok:false, code:"NOT_FOUND"}` to
 * a 404; only a request can prove the route exists, the guard fires before the
 * action, the session cookie is honoured, and the action's own rules still
 * refuse the same things the UI refuses.
 *
 * They are deliberately **not** part of `pnpm test`: the default vitest config
 * collects unit tests under `src` only, so CI stays hermetic and this suite runs
 * on demand against a dev preview with `pnpm test:api`.
 *
 * Environment (all read from the shell, never from `.env.local`):
 *
 * - `API_BASE_URL` — the app to hit. Defaults to `http://localhost:3000`.
 * - `API_ADMIN_PHONE` + `API_ADMIN_PIN` — a named admin.
 * - `API_ROOT_SECRET` — or the break-glass root instead, which needs no roster
 *   row and so survives a wiped database.
 *
 * The suite skips itself with a clear message when the base URL is unreachable
 * or the surface is gated off, because "not configured" and "broken" must never
 * look the same in a test report.
 */

/** Where the running app lives. */
export const BASE_URL = (process.env.API_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");

/** The CSRF guard header every write needs. */
export const API_HEADER = "x-cloudy2-api";

export interface ApiResponse<T = Record<string, unknown>> {
  status: number;
  body: T;
  headers: Headers;
}

/** A response body that failed to be JSON, kept verbatim for the message. */
interface RawResponse {
  status: number;
  headers: Headers;
  text: string;
}

async function send(url: string, init: RequestInit): Promise<RawResponse> {
  const response = await fetch(url, init);
  return {
    status: response.status,
    headers: response.headers,
    text: await response.text(),
  };
}

function parse<T>(response: RawResponse): ApiResponse<T> {
  let body: unknown;
  try {
    body = response.text === "" ? {} : JSON.parse(response.text);
  } catch {
    // A non-JSON body is itself a finding — the surface promises JSON always —
    // so keep the first 200 characters for the assertion message rather than
    // swallowing it into `{}`.
    body = { __raw: response.text.slice(0, 200) };
  }
  return { status: response.status, body: body as T, headers: response.headers };
}

// ---------------------------------------------------------------------------
// Reachability
// ---------------------------------------------------------------------------

let reachable: boolean | undefined;

/**
 * True when something is serving `BASE_URL`.
 *
 * A 404 still means reachable: `/api/auth/csrf` answering at all is the only
 * fact being established here.
 */
export async function appIsUp(): Promise<boolean> {
  if (reachable !== undefined) {
    return reachable;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    await fetch(`${BASE_URL}/api/auth/csrf`, { signal: controller.signal, redirect: "manual" });
    clearTimeout(timer);
    reachable = true;
  } catch {
    reachable = false;
  }
  return reachable;
}

/**
 * Print why a suite is skipping, once per reason, and hand the value back.
 *
 * `it.skipIf` takes a boolean and discards the string, so without this a run with
 * no app is a wall of grey ticks and not one sentence to explain it. "No app",
 * "surface gated off" and "no credentials" must not look identical — the whole
 * value of a self-skipping suite is that it tells you what to fix.
 */
const announced = new Set<string>();

export function explainSkip(reason: string | false): string | false {
  if (reason && !announced.has(reason)) {
    announced.add(reason);
    console.warn(`[api] skipping this suite — ${reason}`);
  }
  return reason;
}

// ---------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------

/**
 * Sign in and return the `Cookie` header value for the session.
 *
 * This is the real NextAuth v4 credentials dance — CSRF token, then the
 * callback, then the session cookie off the redirect — because a test that
 * minted a JWT itself would be testing its own secret instead of the app's
 * guard. One login per run is cached: the JWT is stateless, so a second login
 * buys nothing and costs a round-trip.
 */
const sessionCache = new Map<string, string>();

export async function login(kind: "admin" = "admin"): Promise<string> {
  const cached = sessionCache.get(kind);
  if (cached) {
    return cached;
  }

  const csrf = await send(`${BASE_URL}/api/auth/csrf`, { method: "GET", redirect: "manual" });
  const token = (JSON.parse(csrf.text) as { csrfToken: string }).csrfToken;
  const cookies = collect(csrf.headers);

  const form = new URLSearchParams({
    csrfToken: token,
    callbackUrl: `${BASE_URL}/dashboard`,
    json: "true",
    mode: "admin",
    phone: process.env.API_ADMIN_PHONE ?? "",
    secret: process.env.API_ADMIN_PIN ?? process.env.API_ROOT_SECRET ?? "",
  });
  // With no named admin, fall back to the phone-less break-glass root, which
  // needs no roster row and so works against a freshly seeded database.
  if (!process.env.API_ADMIN_PHONE) {
    form.set("secret", process.env.API_ROOT_SECRET ?? "");
  }

  const callback = await send(`${BASE_URL}/api/auth/callback/credentials`, {
    method: "POST",
    redirect: "manual",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Cookie: cookies,
    },
    body: form.toString(),
  });

  const granted = collect(callback.headers);
  const session = granted
    .split("; ")
    .filter((pair) => /session-token/.test(pair))
    .join("; ");
  if (!session) {
    throw new Error(
      `Login failed (HTTP ${callback.status}). Set API_ADMIN_PHONE + API_ADMIN_PIN, or ` +
        `API_ROOT_SECRET, for ${BASE_URL}.`,
    );
  }
  sessionCache.set(kind, session);
  return session;
}

/**
 * Sign in as a roster user through the staff flow: the raw `[phone][keyword]`
 * input, exactly as the login form submits it.
 *
 * The event surface fixes the organizer to the **acting session user**, so data
 * that should read as many people's work has to be created *as* those people —
 * one admin writing everything would leave every row owned by one id and every
 * "mine" highlight pointing at the wrong person. Cached per phone: a seeding run
 * signs each user in once and reuses the JWT.
 */
export async function loginStaff(phone: string, keyword: string): Promise<string> {
  const key = `staff:${phone}`;
  const cached = sessionCache.get(key);
  if (cached) {
    return cached;
  }

  const csrf = await send(`${BASE_URL}/api/auth/csrf`, { method: "GET", redirect: "manual" });
  const token = (JSON.parse(csrf.text) as { csrfToken: string }).csrfToken;

  const form = new URLSearchParams({
    csrfToken: token,
    callbackUrl: `${BASE_URL}/dashboard`,
    json: "true",
    mode: "staff",
    input: `${phone}${keyword}`,
  });

  const callback = await send(`${BASE_URL}/api/auth/callback/credentials`, {
    method: "POST",
    redirect: "manual",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Cookie: collect(csrf.headers),
    },
    body: form.toString(),
  });

  const session = collect(callback.headers)
    .split("; ")
    .filter((pair) => /session-token/.test(pair))
    .join("; ");
  if (!session) {
    throw new Error(
      `Staff login failed for ${phone} (HTTP ${callback.status}). ` +
        `Check the user is active and the keyword is correct.`,
    );
  }
  sessionCache.set(key, session);
  return session;
}

function collect(headers: Headers): string {
  const raw =
    typeof headers.getSetCookie === "function"
      ? headers.getSetCookie()
      : (headers.get("set-cookie") ?? "").split(/,(?=\s*[^;]+=[^;]+)/);
  return raw
    .map((cookie) => cookie.split(";")[0])
    .filter(Boolean)
    .join("; ");
}

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

export interface CallOptions {
  /** Query string; `undefined` entries are dropped. */
  query?: Record<string, string | number | undefined>;
  body?: unknown;
  /** Omit to send an unauthenticated request. */
  cookie?: string;
  /** Set false to test the CSRF guard itself. */
  apiHeader?: boolean;
  headers?: Record<string, string>;
}

/**
 * One call to the surface.
 *
 * `apiHeader` defaults to on, because every real client sends it — the one
 * exception being the test that proves a write without it is refused.
 */
export async function call<T = Record<string, unknown>>(
  method: string,
  path: string,
  options: CallOptions = {},
): Promise<ApiResponse<T>> {
  const url = new URL(`${BASE_URL}${path}`);
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined) {
      url.searchParams.set(key, String(value));
    }
  }

  const headers: Record<string, string> = { ...options.headers };
  if (options.apiHeader !== false) {
    headers[API_HEADER] = "1";
  }
  if (options.cookie) {
    headers.Cookie = options.cookie;
  }

  const hasBody = options.body !== undefined && method !== "GET" && method !== "DELETE";
  if (hasBody) {
    headers["Content-Type"] = "application/json";
  }

  return parse<T>(
    await send(url.toString(), {
      method,
      headers,
      redirect: "manual",
      ...(hasBody ? { body: JSON.stringify(options.body) } : {}),
    }),
  );
}

/** A successful call, unwrapped — so a suite reads as a sequence of facts. */
export async function expectOk<T = Record<string, unknown>>(
  method: string,
  path: string,
  options: CallOptions = {},
): Promise<T> {
  const response = await call<T>(method, path, options);
  if (response.status >= 300 || (response.body as { ok?: boolean }).ok !== true) {
    throw new Error(
      `${method} ${path} → ${response.status} ${JSON.stringify(response.body).slice(0, 400)}`,
    );
  }
  return response.body;
}

/**
 * A unique-ish suffix for names this run creates.
 *
 * The surface has no delete-user path (mirroring the UI), so a test row cannot
 * always be cleaned up; a suffix keeps repeated runs from colliding on the
 * shortname and phone unique indexes, which would look like a product bug.
 */
export const RUN = Date.now().toString(36).slice(-5);

/** Credentials for a roster row this run creates. */
export function uniquePhone(): string {
  return `9${RUN}${RUN}`.slice(0, 8);
}
