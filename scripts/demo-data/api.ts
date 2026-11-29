/**
 * Transport for the demo-data scripts: reads, creates, and the narrow updates
 * an admin screen already makes.
 *
 * There is no delete method, and that is deliberate and load-bearing. The
 * dataset is meant to stay, the surface has no delete-user path at all, and the
 * tool that writes it must not be the tool that could undo it. Anything that
 * could remove a row is left out of the vocabulary entirely rather than "just in
 * case". The writes that are not creates are the ones the settings pages make
 * anyway: the event type group's `collapsible` flag, and the PUT that renames a
 * department, a roster row, an event type, a KAH group or an event.
 *
 * Two things a unit-test harness can ignore are handled here:
 *
 * - **Transient failure.** ~2 000 writes against a serverless app that fans each
 *   one out to Google will meet a 502 or a 429. Those are retried with jittered
 *   exponential backoff. A 400 or a 422 is **never** retried: it is the app
 *   refusing the request on purpose, and hammering it is both rude and a way to
 *   turn one bad body into five hundred log lines.
 * - **A manifest on disk.** Nothing here can be undone, so every id the surface
 *   hands back is appended to `.scratch/demo-data/manifest.json` the moment it
 *   arrives. That file is the inventory of what the run created, and the reason
 *   `--resume` can pick up mid-phase instead of starting over.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import {
  API_HEADER,
  BASE_URL,
  call,
  login,
  loginStaff,
  type ApiResponse,
  type CallOptions,
} from "../../tests/api/helpers";

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/** A response the surface refused. `code`/`field` are the envelope's own. */
export class ApiFailure extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(method: string, path: string, response: ApiResponse) {
    const body = response.body as { error?: string; code?: string; field?: string };
    super(
      `${method} ${path} → ${response.status} ` +
        `${body?.code ?? ""} ${body?.field ?? ""} ${body?.error ?? ""}`.replace(/\s+/g, " ").trim() +
        (Object.keys(response.body).length > 3
          ? ` ${JSON.stringify(response.body).slice(0, 300)}`
          : ""),
    );
    this.name = "ApiFailure";
    this.status = response.status;
    this.body = response.body;
  }
}

/**
 * Retryable: the app or the platform blinked, and the request may be unsent.
 *
 * Status alone is not enough here. A Google failure inside a write is translated
 * to a 422 by the surface — `fail()` in `src/lib/google/real.ts` turns a Google
 * 401/403 into "Google Calendar access denied" and a 429 into "is rate limited",
 * and the route reports both as a validation refusal. Those two sentences are
 * downstream conditions, not the app's own opinion about the body, so they are
 * worth backing off on; a genuine contract refusal ("Unknown field", a clash
 * rule) never matches them and still fails loudly on the first attempt.
 */
const GOOGLE_DOWNSTREAM = /Google Calendar (access denied|is rate limited)/;

function isTransient(status: number, body?: unknown): boolean {
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  if (status !== 422) {
    return false;
  }
  const error = (body as { error?: string } | undefined)?.error;
  return typeof error === "string" && GOOGLE_DOWNSTREAM.test(error);
}

const MAX_ATTEMPTS = 5;
const BASE_BACKOFF_MS = 2_000;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------------------------------------------------------------------------
// Manifest
// ---------------------------------------------------------------------------

export interface ManifestEvent {
  key: string;
  flavour: string;
  organizer: string;
  eventId: string;
  date: string;
  calendars: string[];
  googleEventIds: string[];
}

export interface Manifest {
  version: 1;
  createdAt: string;
  base: string;
  scale: string;
  seed: number;
  /** Name → id, for every row this run created or matched. */
  departments: Record<string, string>;
  users: Record<string, string>;
  eventTypeGroups: Record<string, string>;
  eventTypes: Record<string, string>;
  kahGroups: Record<string, string>;
  /** Manifest key → what the create returned. */
  events: Record<string, ManifestEvent>;
  /** Non-fatal `{warnings:[…]}` from the surface, counted not swallowed. */
  warnings: { phase: string; key: string; message: string }[];
  /** Requests that were refused, so a re-run can look at them. */
  failures: { key: string; status: number; message: string }[];
}

export function emptyManifest(seed: number, scale: string): Manifest {
  return {
    version: 1,
    createdAt: new Date().toISOString(),
    base: BASE_URL,
    scale,
    seed,
    departments: {},
    users: {},
    eventTypeGroups: {},
    eventTypes: {},
    kahGroups: {},
    events: {},
    warnings: [],
    failures: [],
  };
}

export function loadManifest(path: string, seed: number, scale: string): Manifest {
  if (!existsSync(path)) {
    return emptyManifest(seed, scale);
  }
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as Manifest;
    // A manifest from a different target or seed is a different dataset; mixing
    // them would make `--resume` skip rows it never wrote.
    if (parsed.base !== BASE_URL || parsed.seed !== seed) {
      throw new Error(
        `${path} was written for ${parsed.base} seed ${parsed.seed}, ` +
          `not ${BASE_URL} seed ${seed}. Use a different --manifest, or drop --resume.`,
      );
    }
    return parsed;
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`${path} is not readable JSON. Fix or move it before resuming.`);
    }
    throw error;
  }
}

/** Write-after-every-phase: a crash must not lose what already exists. */
export function saveManifest(path: string, manifest: Manifest): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

export interface DemoApiOptions {
  /** Staff login keyword, appended to a phone as `[phone][keyword]`. */
  staffKeyword: string;
  /** Called once per retry so a noisy run is visible, not silent. */
  onRetry?: (info: { method: string; path: string; attempt: number; reason: string }) => void;
}

export class DemoApi {
  private readonly options: DemoApiOptions;
  private adminCookie: Promise<string> | null = null;
  private readonly staffCookies = new Map<string, Promise<string>>();

  constructor(options: DemoApiOptions) {
    this.options = options;
  }

  /** The admin session: every reference-data write is an admin capability. */
  admin(): Promise<string> {
    this.adminCookie ??= login("admin");
    return this.adminCookie;
  }

  /**
   * A staff session for one roster user. Events are created **as** the fake
   * users because the organizer is always the acting session user.
   */
  staff(phone: string): Promise<string> {
    let cookie = this.staffCookies.get(phone);
    if (!cookie) {
      cookie = loginStaff(phone, this.options.staffKeyword);
      this.staffCookies.set(phone, cookie);
    }
    return cookie;
  }

  /** Drop cached staff sessions after a phase, so 200 JWTs are not held. */
  forgetStaff(): void {
    this.staffCookies.clear();
  }

  async get<T = Record<string, unknown>>(
    path: string,
    query: CallOptions["query"] = undefined,
    cookie?: string,
  ): Promise<T> {
    const session = cookie ?? (await this.admin());
    return this.request<T>("GET", path, { query, cookie: session });
  }

  async post<T = Record<string, unknown>>(
    path: string,
    body: unknown,
    cookie?: string,
    query: CallOptions["query"] = undefined,
  ): Promise<T> {
    const session = cookie ?? (await this.admin());
    return this.request<T>("POST", path, { body, query, cookie: session });
  }

  /**
   * The two narrow writes the surface offers that are not creates:
   * `PATCH /event-type-groups/{id}` sets `collapsible`, and `PUT` replaces a
   * row — the settings page's own save, with every field it renders.
   */
  async patch<T = Record<string, unknown>>(
    path: string,
    body: unknown,
    cookie?: string,
  ): Promise<T> {
    const session = cookie ?? (await this.admin());
    return this.request<T>("PATCH", path, { body, cookie: session });
  }

  /**
   * `PUT` — a rename, or a re-save. The surface has no partial update for these
   * rows because the UI has no partial form for them: an omitted field is a
   * cleared field, so a caller that renames a user has to echo the rest of the
   * row back. `relabel.ts` reads the live row first for exactly that reason.
   */
  async put<T = Record<string, unknown>>(
    path: string,
    body: unknown,
    cookie?: string,
  ): Promise<T> {
    const session = cookie ?? (await this.admin());
    return this.request<T>("PUT", path, { body, cookie: session });
  }

  /**
   * One call, unwrapped, with retries for transient failure only.
   *
   * The `x-cloudy2-api` header is added by the harness — a write without it is
   * refused with a 401, which is exactly the kind of thing worth failing loudly
   * on rather than retrying into a timeout.
   */
  private async request<T>(
    method: "GET" | "POST" | "PATCH" | "PUT",
    path: string,
    options: CallOptions,
  ): Promise<T> {
    let lastStatus = 0;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      let response: ApiResponse<T>;
      try {
        response = await call<T>(method, path, options);
      } catch (error) {
        // A transport error means the request may never have been delivered, so
        // retrying a create is safe; a 4xx response is not this branch.
        lastStatus = 0;
        if (attempt < MAX_ATTEMPTS) {
          this.options.onRetry?.({
            method,
            path,
            attempt,
            reason: error instanceof Error ? error.message : String(error),
          });
          await delay(backoff(attempt));
          continue;
        }
        throw error;
      }

      if (response.status < 300 && (response.body as { ok?: boolean }).ok !== false) {
        return response.body;
      }
      if (isTransient(response.status, response.body) && attempt < MAX_ATTEMPTS) {
        lastStatus = response.status;
        this.options.onRetry?.({
          method,
          path,
          attempt,
          reason:
            response.status === 422
              ? String((response.body as { error?: string }).error ?? "Google downstream")
              : `HTTP ${response.status}`,
        });
        await delay(backoff(attempt));
        continue;
      }
      throw new ApiFailure(method, path, response as ApiResponse);
    }
    throw new Error(`${method} ${path} still failing after ${MAX_ATTEMPTS} attempts (${lastStatus})`);
  }
}

function backoff(attempt: number): number {
  const base = Math.min(BASE_BACKOFF_MS * 2 ** (attempt - 1), 32_000);
  // Jitter, so a fleet of retried writes does not arrive as a second wave.
  return Math.round(base * (0.75 + Math.random() * 0.5));
}

// ---------------------------------------------------------------------------
// Bounded concurrency
// ---------------------------------------------------------------------------

/**
 * Run `worker` over `items` with at most `limit` in flight, preserving order in
 * the result. Rejections settle to `null` so one refused row never abandons the
 * other 199 — the caller counts them.
 */
export async function mapPool<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R | null>,
  onError?: (error: unknown, item: T, index: number) => void,
): Promise<(R | null)[]> {
  const results: (R | null)[] = new Array(items.length).fill(null);
  let cursor = 0;
  const runners = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    for (;;) {
      const index = cursor;
      cursor += 1;
      if (index >= items.length) {
        return;
      }
      try {
        results[index] = await worker(items[index], index);
      } catch (error) {
        onError?.(error, items[index], index);
      }
    }
  });
  await Promise.all(runners);
  return results;
}

/** The header every request carries, for the banner that names the target. */
export function describeTarget(): string {
  return `${BASE_URL} (write header ${API_HEADER}: 1)`;
}
