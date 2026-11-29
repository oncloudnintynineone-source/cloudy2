/**
 * Which live copies does the manifest not know about, and what are they called?
 *
 * The relabel pass works from `.scratch/demo-data/manifest.json`, so a copy the
 * seeder never recorded is invisible to it — the migration pass scans the
 * calendar instead, and its numbers (779 copies in range) are the reason to look.
 * This lists every copy in the seeded window that is not in the manifest, with
 * the title it carries, so the leftovers can be judged rather than guessed at.
 *
 *   pnpm tsx .scratch/demo-data/find-orphans.ts
 */

import "../../scripts/demo-data/target";

import { readFileSync } from "node:fs";

import { BASE_URL } from "../../tests/api/helpers";
import { DEFAULTS } from "../../scripts/demo-data/cli";
import { type Manifest } from "../../scripts/demo-data/api";

interface Copy {
  eventId: string;
  calendarId: string;
  title: string;
  date: string;
  external: boolean;
  recurrence: unknown;
  recurrenceSummary: string | null;
  recurringEventId: string | null;
  originalStartTime: string | null;
  googleEventId: string | null;
}

// `events.list` refuses a window longer than 31 days, so the seeded year is
// walked month by month.
const WINDOWS: [string, string][] = [];
for (let y = 2026; y <= 2027; y += 1) {
  for (let m = 1; m <= 12; m += 1) {
    const first = new Date(Date.UTC(y, m - 1, 1));
    const last = new Date(Date.UTC(y, m, 0));
    if (last < new Date("2026-06-01") || first > new Date("2027-05-31")) {
      continue;
    }
    WINDOWS.push([first.toISOString().slice(0, 10), last.toISOString().slice(0, 10)]);
  }
}

async function main(): Promise<void> {
  process.env.API_ADMIN_PHONE ??= DEFAULTS.adminPhone;
  process.env.API_ADMIN_PIN ??= DEFAULTS.adminPin;
  // Imported lazily so the credential defaults above land before the first login.
  const { DemoApi } = await import("../../scripts/demo-data/api");
  const api = new DemoApi({ staffKeyword: DEFAULTS.keyword });

  const manifest = JSON.parse(
    readFileSync(process.argv[2] ?? ".scratch/demo-data/manifest.json", "utf8"),
  ) as Manifest;
  const known = new Set<string>();
  const knownDays = new Set<string>();
  for (const entry of Object.values(manifest.events)) {
    if (!entry.eventId) {
      continue;
    }
    for (const calendarId of entry.calendars) {
      known.add(`${entry.eventId}:${calendarId}`);
      knownDays.add(`${calendarId}:${entry.date}`);
    }
  }

  const departments = (
    await api.get<{ departments: { id: string; name: string }[] }>("/api/v1/departments")
  ).departments;
  console.log(`${departments.length} calendars, ${known.size} manifest copies, target ${BASE_URL}`);

  const orphans: Copy[] = [];
  let total = 0;
  for (const dept of departments) {
    for (const [from, to] of WINDOWS) {
      const page = await api.get<{ events: Copy[] }>("/api/v1/events", {
        calendarId: dept.id,
        from,
        to,
      });
      for (const copy of page.events ?? []) {
        total += 1;
        if (!known.has(`${copy.eventId}:${dept.id}`)) {
          orphans.push({ ...copy, calendarId: dept.id });
        }
      }
    }
    process.stdout.write(".");
  }
  console.log(`\n\n${total} copies in range, ${orphans.length} not in the manifest`);

  const byTitle = new Map<string, number>();
  for (const copy of orphans) {
    byTitle.set(copy.title, (byTitle.get(copy.title) ?? 0) + 1);
  }
  console.log(`\ndistinct orphan titles (${byTitle.size}):`);
  for (const [title, count] of [...byTitle].sort((a, b) => b[1] - a[1]).slice(0, 40)) {
    console.log(`  ${String(count).padStart(3)}  ${JSON.stringify(title)}`);
  }
  const sameDay = orphans.filter((copy) => knownDays.has(`${copy.calendarId}:${copy.date}`));
  console.log(
    `\n${sameDay.length} of them share a calendar and a date with a manifest event ` +
      `(a lost duplicate, or simply a busy day)`,
  );
  console.log(`\nfirst 12 orphan rows:`);
  for (const copy of orphans.slice(0, 12)) {
    console.log(
      `  ${copy.date}  ${JSON.stringify(copy.title)}  external=${copy.external}` +
        `  repeat=${copy.recurrenceSummary ?? "-"}  renews=${copy.recurringEventId ? "yes" : "no"}` +
        `  orig=${copy.originalStartTime?.slice(0, 16) ?? "-"}`,
    );
  }
  const repeating = orphans.filter((copy) => copy.recurrence || copy.recurringEventId);
  console.log(
    `\n${repeating.length} of ${orphans.length} orphans belong to a repeating group ` +
      `(${orphans.filter((c) => c.recurrence).length} are the parent, ` +
      `${orphans.filter((c) => c.recurringEventId).length} carry a recurringEventId)`,
  );
  const byEvent = new Map<string, number>();
  for (const copy of orphans) {
    byEvent.set(copy.eventId, (byEvent.get(copy.eventId) ?? 0) + 1);
  }
  console.log(
    `${byEvent.size} distinct event groups among them; ` +
      `${[...byEvent.values()].filter((n) => n > 1).length} appear on more than one calendar`,
  );
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
