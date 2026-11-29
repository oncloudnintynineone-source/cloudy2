/**
 * The console and timing helpers both demo-data scripts share.
 *
 * They live here rather than in `seed.ts` because `relabel.ts` needs the same
 * ones, and a second copy of "how long do I wait for a stale read" is exactly the
 * kind of fact that should only be written down once.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** The dev target's own credentials, overridable from the shell. */
export const DEFAULTS = {
  adminPhone: "88939928",
  adminPin: "1234",
  keyword: "leave",
  manifest: ".scratch/demo-data/manifest.json",
  journal: ".scratch/demo-data/relabel.json",
};

export function todayInSingapore(): string {
  // The app's own fixed UTC+8 civil calendar, whatever machine this runs on.
  const now = new Date(Date.now() + 8 * 3_600_000);
  return now.toISOString().slice(0, 10);
}

export function log(message: string): void {
  console.log(message);
}

export function heading(message: string): void {
  log(`\n${"─".repeat(4)} ${message}`);
}

export function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

/**
 * Poll a read until it says what a just-finished write already promised.
 *
 * The reference reads — calendars, users, event types and groups — ride
 * `cachedConfig` (`src/lib/configCache.ts`): a 60-second, **per-instance** cache
 * whose invalidation clears only the instance that served the write. On a
 * serverless deployment the next request routinely lands on a warm neighbour,
 * which answers honestly with the list from before the write. Waiting out the
 * TTL is the correct response; treating the stale read as a failed write would be
 * the tool mistaking a documented property of the system for a defect — and
 * retrying a create would be worse, because a department create that "failed"
 * this way has already provisioned a real Google calendar.
 */
export async function retryUntil<T>(
  probe: () => Promise<T>,
  done: (value: T) => boolean,
  budgetMs: number,
  pollMs = 2_500,
): Promise<T> {
  const deadline = Date.now() + budgetMs;
  let value = await probe();
  while (!done(value)) {
    if (Date.now() >= deadline) {
      return value;
    }
    await sleep(pollMs);
    value = await probe();
  }
  return value;
}

/** How long a written row is allowed to take to show up in a list read. */
export const READ_AFTER_WRITE_MS = 90_000;

/** The version the target is serving, for the banner. Never fatal. */
export async function servedVersion(read: (path: string) => Promise<string>): Promise<string> {
  try {
    return (await read("/api/version")).slice(0, 120);
  } catch {
    return "unavailable";
  }
}

export function localVersion(): string {
  try {
    const source = readFileSync(resolve(process.cwd(), "src/lib/appVersion.ts"), "utf8");
    return source.match(/APP_VERSION\s*=\s*"([^"]+)"/)?.[1] ?? "unknown";
  } catch {
    return "unknown";
  }
}
