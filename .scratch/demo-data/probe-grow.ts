/**
 * What appeared on the calendar between two walks?
 *
 * The live copy count went 769 → 806 across two relabel passes that only write a
 * title. First run snapshots every Google copy id; each later run prints what
 * showed up since and re-saves.
 *
 *   pnpm tsx .scratch/demo-data/probe-grow.ts
 */

import "../../scripts/demo-data/target";

import { readFileSync, writeFileSync, existsSync } from "node:fs";

import { DEFAULTS } from "../../scripts/demo-data/cli";

interface Copy {
  eventId: string;
  googleEventId: string | null;
  calendarId: string;
  title: string;
  date: string;
}

const FILE = ".scratch/demo-data/copies-snapshot.json";

async function main(): Promise<void> {
  process.env.API_ADMIN_PHONE ??= DEFAULTS.adminPhone;
  process.env.API_ADMIN_PIN ??= DEFAULTS.adminPin;
  const { DemoApi } = await import("../../scripts/demo-data/api");
  const api = new DemoApi({ staffKeyword: DEFAULTS.keyword });

  const depts = await api.get<{ departments: { id: string; name: string }[] }>("/api/v1/departments");
  const windows: [string, string][] = [];
  for (let year = 2026; year <= 2027; year += 1) {
    for (let month = 1; month <= 12; month += 1) {
      const first = `${year}-${String(month).padStart(2, "0")}-01`;
      if (first < "2026-06-01" || first > "2027-05-01") {
        continue;
      }
      const last = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
      windows.push([first, last]);
    }
  }

  const copies = new Map<string, Copy>();
  for (const dept of depts.departments ?? []) {
    for (const [from, to] of windows) {
      const page = await api.get<{ events: Copy[] }>("/api/v1/events", {
        calendarId: dept.id,
        from,
        to,
      });
      for (const copy of page.events ?? []) {
        copies.set(`${copy.googleEventId}|${copy.calendarId}`, copy);
      }
    }
  }
  console.log(`${copies.size} copies walked`);

  if (!existsSync(FILE)) {
    writeFileSync(FILE, JSON.stringify([...copies.keys()], null, 0));
    console.log("baseline written — run the pass, then run this again");
    return;
  }
  const before = new Set(JSON.parse(readFileSync(FILE, "utf8")) as string[]);
  const added = [...copies.entries()].filter(([key]) => !before.has(key));
  const gone = [...before].filter((key) => !copies.has(key));
  console.log(`+${added.length} new copies, -${gone.length} gone`);
  for (const [, copy] of added.slice(0, 20)) {
    console.log(`  + ${copy.date} ${JSON.stringify(copy.title)} on ${copy.calendarId.slice(0, 8)}`);
  }
  writeFileSync(FILE, JSON.stringify([...copies.keys()], null, 0));
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
