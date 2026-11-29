/**
 * Read-only audit: does anything in the target still look like a fixture?
 *
 * Scans the five reference lists for the words and shapes the old generator
 * used, then reads back a sample of event copies — one per flavour, plus every
 * registration event it can find — and prints their titles and rosters. The
 * roster column is the point of the second half: the relabel pass re-saves an
 * event by echoing the copy it read, and a self-registered participant lives in
 * the same `inviteeUserIds` list the wizard edits, so a wrong body would show up
 * here as a shrinking count rather than as an error.
 *
 *   pnpm tsx .scratch/demo-data/check-traces.ts
 */

import "../../scripts/demo-data/target";

import { readFileSync } from "node:fs";

import { BASE_URL } from "../../tests/api/helpers";
import { DemoApi, type Manifest, type ManifestEvent } from "../../scripts/demo-data/api";
import { DEFAULTS } from "../../scripts/demo-data/cli";
import { type DemoPlan } from "../../scripts/demo-data/plan";

/** The same shape `validatePlan` refuses to emit, pointed at the live rows. */
const TRACE = /demo|canary|\bslot\b|D\d{3}|·/i;

interface Row {
  id: string;
  name?: string;
  shortname?: string | null;
}

async function main(): Promise<void> {
  process.env.API_ADMIN_PHONE ??= DEFAULTS.adminPhone;
  process.env.API_ADMIN_PIN ??= DEFAULTS.adminPin;
  const api = new DemoApi({ staffKeyword: DEFAULTS.keyword });
  const offenders: string[] = [];
  const scan = (label: string, rows: Row[], fields: (row: Row) => [string, string | null | undefined][]) => {
    for (const row of rows) {
      for (const [field, value] of fields(row)) {
        if (typeof value === "string" && TRACE.test(value)) {
          offenders.push(`${label} ${field} = ${JSON.stringify(value)} (${row.id.slice(0, 8)})`);
        }
      }
    }
  };

  const departments = (await api.get<{ departments: Row[] }>("/api/v1/departments")).departments;
  scan("department", departments, (row) => [["name", row.name]]);

  const groups = (await api.get<{ groups: Row[] }>("/api/v1/event-type-groups")).groups;
  scan("type group", groups, (row) => [["name", row.name]]);

  const eventTypes = (await api.get<{ eventTypes: Row[] }>("/api/v1/event-types")).eventTypes;
  scan("event type", eventTypes, (row) => [
    ["name", row.name],
    ["shortname", row.shortname],
  ]);

  const kah = (await api.get<{ groups: Row[] }>("/api/v1/kah-groups")).groups;
  scan("KAH group", kah, (row) => [["name", row.name]]);

  const users = (
    await api.get<{ users: { id: string; name: string; shortname: string | null; email: string | null }[] }>(
      "/api/v1/users",
    )
  ).users;
  // `email` is deliberately not scanned: the addresses stay `@demo.test` because
  // the department ACLs are keyed to them — see relabel.ts.
  scan(
    "user",
    users,
    (row) => [
      ["name", row.name],
      ["shortname", row.shortname],
    ],
  );

  console.log(`reference data: ${departments.length} departments, ${users.length} users, ` +
    `${eventTypes.length} types, ${groups.length} groups, ${kah.length} KAH groups`);
  if (offenders.length === 0) {
    console.log("  no fixture-shaped names outside the email column");
  } else {
    for (const line of offenders) {
      console.log(`  ! ${line}`);
    }
  }

  // ---- event copies -------------------------------------------------------
  const manifestPath = process.argv[2] ?? ".scratch/demo-data/manifest.json";
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Manifest;
  const planPath = process.argv[3] ?? ".scratch/demo-data/plan-after.json";
  const plan = JSON.parse(readFileSync(planPath, "utf8")) as DemoPlan;
  const byKey = new Map(plan.events.map((event) => [event.key, event]));

  const sample: ManifestEvent[] = [];
  const seen = new Set<string>();
  for (const entry of Object.values(manifest.events)) {
    const row = byKey.get(entry.key);
    if (!row || entry.calendars.length === 0 || !entry.eventId) {
      continue;
    }
    const want = row.registrationEnabled || !seen.has(row.flavour);
    if (!want) {
      continue;
    }
    seen.add(row.flavour);
    sample.push(entry);
  }

  console.log(`\nevent copies (${sample.length} read back):`);
  for (const entry of sample) {
    const row = byKey.get(entry.key);
    if (!row) {
      continue;
    }
    try {
      const found = await api.get<{
        event: { title: string; inviteeUserIds: string[]; eventType: string; recurrence: unknown };
      }>(`/api/v1/events/${entry.eventId}`, { calendarId: entry.calendars[0], date: entry.date });
      const copy = found.event;
      const flag = TRACE.test(copy.title) ? "! " : "  ";
      const drift = copy.title === row.title ? "" : `  ≠ plan ${JSON.stringify(row.title)}`;
      console.log(
        `  ${flag}${row.flavour.padEnd(17)} ${JSON.stringify(copy.title)}` +
          `  [${copy.eventType}, ${copy.inviteeUserIds.length} people` +
          `${copy.recurrence ? ", repeating" : ""}]${drift}`,
      );
    } catch (error) {
      console.log(`  ! ${row.flavour}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  // The theme is the thing being checked, so print it — a clean regex is not the
  // same as a roster that reads like an organisation.
  console.log("\ndepartments:");
  console.log("  " + departments.map((row) => row.name ?? "?").join(" · "));
  console.log(`\nusers (first 10 of ${users.length}):`);
  console.log(
    users
      .slice(0, 10)
      .map((row) => `  ${row.shortname ?? "-"}  ${row.name}`)
      .join("\n"),
  );
  console.log(`\nevent types: ${eventTypes.map((row) => row.name).join(" · ")}`);
  console.log(`KAH groups:  ${kah.map((row) => row.name).join(" · ")}`);
  console.log(`type groups: ${groups.map((row) => row.name).join(" · ")}`);

  // A wider sweep: every Nth written event, printing only what looks wrong plus
  // the size of the vocabulary the pass produced. A sample of eleven proves the
  // shape; this one is what makes "no traces left" a measured claim.
  const stride = Number(process.env.STRIDE ?? "0");
  if (stride > 0) {
    const all = Object.values(manifest.events).filter(
      (entry) => byKey.has(entry.key) && entry.calendars.length > 0 && entry.eventId,
    );
    const titles = new Set<string>();
    let bad = 0;
    let failed = 0;
    let read = 0;
    for (let i = 0; i < all.length; i += stride) {
      const entry = all[i];
      try {
        const found = await api.get<{ event: { title: string } }>(
          `/api/v1/events/${entry.eventId}`,
          { calendarId: entry.calendars[0], date: entry.date },
        );
        read += 1;
        titles.add(found.event.title);
        if (TRACE.test(found.event.title)) {
          bad += 1;
          console.log(`  ! ${entry.key} ${JSON.stringify(found.event.title)}`);
        }
      } catch (error) {
        failed += 1;
        console.log(`  ! ${entry.key}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    console.log(
      `\nsweep: ${read} copies read back, ${bad} with a trace, ${failed} unreadable, ` +
        `${titles.size} distinct titles ` +
        `(e.g. ${[...titles].slice(0, 4).map((title) => JSON.stringify(title)).join(", ")})`,
    );
  }
  console.log(`\ntarget ${BASE_URL}`);
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
