/**
 * Does one echo-write create an event?
 *
 * The live calendar grew by 37 copies across two relabel passes that only ever
 * wrote a title. This snapshots one department calendar for one month, writes a
 * single event back **with its own title** — a no-op on the data — and snapshots
 * again, diffing on `googleEventId` so a new copy cannot hide behind a matching
 * `eventId`.
 *
 *   pnpm tsx .scratch/demo-data/probe-diff.ts
 */

import "../../scripts/demo-data/target";

import { readFileSync } from "node:fs";

import { DEFAULTS } from "../../scripts/demo-data/cli";
import { type Manifest } from "../../scripts/demo-data/api";

interface Stored {
  eventId: string;
  title: string;
  remarks: string;
  timeOption: string;
  startAmPm: string | null;
  endAmPm: string | null;
  start: string;
  end: string;
  eventType: string;
  inviteeUserIds: string[];
  inviteeDepartmentIds: string[];
  ownerOnlyEdits: boolean;
  outOfCamp: boolean;
  overseas: boolean;
  pinned: boolean;
  pinnedDepartments: string[];
  location: string | null;
  registrationEnabled: boolean;
  registrationCap: number | null;
  recurrence: unknown;
  calendarId: string;
  date: string;
  googleEventId: string | null;
}

async function main(): Promise<void> {
  process.env.API_ADMIN_PHONE ??= DEFAULTS.adminPhone;
  process.env.API_ADMIN_PIN ??= DEFAULTS.adminPin;
  const { DemoApi } = await import("../../scripts/demo-data/api");
  const api = new DemoApi({ staffKeyword: DEFAULTS.keyword });

  const manifest = JSON.parse(
    readFileSync(".scratch/demo-data/manifest.json", "utf8"),
  ) as Manifest;
  const entry = Object.values(manifest.events).find((row) => row.eventId && row.calendars[0]);
  if (!entry?.eventId) {
    throw new Error("empty manifest");
  }
  let calendarId = entry.calendars[0];
  let date = entry.date;
  let eventId = entry.eventId;

  // `ORPHAN=1` points the same experiment at a copy the manifest does not know —
  // the ones the relabel pass was renaming when the calendar started growing.
  if (process.env.ORPHAN) {
    const known = new Set<string>();
    for (const row of Object.values(manifest.events)) {
      for (const cal of row.calendars ?? []) {
        known.add(`${row.eventId}:${cal}`);
      }
    }
    const depts = await api.get<{ departments: { id: string }[] }>("/api/v1/departments");
    outer: for (const dept of depts.departments ?? []) {
      const page = await api.get<{ events: Stored[] }>("/api/v1/events", {
        calendarId: dept.id,
        from: "2026-11-01",
        to: "2026-11-30",
      });
      for (const copy of page.events ?? []) {
        if (!known.has(`${copy.eventId}:${dept.id}`) && copy.inviteeUserIds.length > 0) {
          eventId = copy.eventId;
          calendarId = dept.id;
          date = copy.date;
          break outer;
        }
      }
    }
  }
  const month = `${date.slice(0, 7)}-01`;
  const lastDay = new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0));
  const to = lastDay.toISOString().slice(0, 10);

  const snapshot = async () => {
    const page = await api.get<{ events: Stored[] }>("/api/v1/events", {
      calendarId,
      from: month,
      to,
    });
    return new Map((page.events ?? []).map((row) => [`${row.googleEventId}`, row.eventId]));
  };

  const read = await api.get<{ event: Stored }>(`/api/v1/events/${eventId}`, {
    calendarId,
    date,
  });
  const stored = read.event;
  console.log(`event ${eventId} on ${calendarId.slice(0, 8)} at ${date}`);
  console.log(`title ${JSON.stringify(stored.title)}, recurrence=${stored.recurrence ? "yes" : "no"}`);

  const before = await snapshot();
  console.log(`before: ${before.size} copies on this calendar in ${month.slice(0, 7)}`);

  const body = (title: string) => ({
    title,
    remarks: stored.remarks,
    timeOption: stored.timeOption,
    startAmPm: stored.startAmPm ?? "",
    endAmPm: stored.endAmPm ?? "",
    start: stored.start,
    end: stored.end,
    eventType: stored.eventType,
    inviteeUserIds: stored.inviteeUserIds,
    inviteeDepartments: stored.inviteeDepartmentIds,
    ownerOnlyEdits: stored.ownerOnlyEdits,
    outOfCamp: stored.outOfCamp,
    overseas: stored.overseas,
    pinned: stored.pinned,
    pinnedDepartments: stored.pinnedDepartments,
    location: stored.location ?? "",
    registrationEnabled: stored.registrationEnabled,
    registrationCap: stored.registrationCap,
    recurrence: stored.recurrence,
    notify: false,
    calendarId: stored.calendarId,
    date: stored.date,
    ...(stored.recurrence ? { scope: "series" as const } : {}),
  });

  // A write that changes nothing is not a test: the pass skips it. Rename, diff,
  // rename back, diff — the row ends where it started either way.
  const report = (label: string, after: Map<string, string>) => {
    console.log(`${label}: ${after.size} copies`);
    for (const [googleId, id] of after) {
      if (!before.has(googleId)) {
        console.log(`  + new copy ${googleId?.slice(0, 12)} of event ${id.slice(0, 8)}`);
      }
    }
    for (const googleId of before.keys()) {
      if (!after.has(googleId)) {
        console.log(`  - gone ${googleId?.slice(0, 12)}`);
      }
    }
  };

  await api.put(`/api/v1/events/${eventId}`, body("Probe Rename Alpha"));
  report("after the rename", await snapshot());
  await api.put(`/api/v1/events/${eventId}`, body(stored.title));
  report("after the rename back", await snapshot());
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
