import { describe, expect, it } from "vitest";

import type { CalendarEvent } from "@/lib/events/queries";

import { buildViewPreview, type StoredViewPreview } from "./viewPreview";
import { PREVIEW_CANVAS, buildViewPreviewLayout } from "./viewPreviewLayout";

function makeEvent(overrides: {
  id?: string;
  start: string;
  end: string;
  allDay?: boolean;
  external?: boolean;
}): CalendarEvent {
  return {
    id: overrides.id ?? "e1",
    title: "Event",
    start: overrides.start,
    end: overrides.end,
    color: "blue",
    payload: {
      calendarId: "c1",
      googleEventId: "g1",
      allDay: overrides.allDay ?? false,
      eventType: null,
      calendarName: "Cal",
      eventId: null,
      creatorId: null,
      inviteeUserIds: [],
      inviteeDepartmentIds: [],
      ownerOnlyEdits: false,
      registrationEnabled: false,
      registrationCap: null,
      rawTitle: null,
      timeOption: "range",
      startAmPm: null,
      endAmPm: null,
      outOfCamp: false,
      overseas: false,
      pinned: false,
      location: "",
      external: overrides.external ?? false,
    },
  };
}

function build(
  events: CalendarEvent[],
  overrides: Partial<Parameters<typeof buildViewPreview>[0]> = {},
): StoredViewPreview {
  return buildViewPreview({
    tabId: "tab-1",
    kind: "month",
    month: "2026-02",
    date: "2026-02-10",
    weekStartsOn: "monday",
    savedAt: 1_767_225_600_000,
    events,
    mineIds: new Set(),
    ...overrides,
  });
}

function expectInsideCanvas(preview: StoredViewPreview): void {
  const layout = buildViewPreviewLayout(preview);
  for (const rect of [...layout.cells, ...layout.blocks]) {
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.y).toBeGreaterThanOrEqual(0);
    expect(rect.x + rect.w).toBeLessThanOrEqual(PREVIEW_CANVAS.width);
    expect(rect.y + rect.h).toBeLessThanOrEqual(PREVIEW_CANVAS.height);
  }
  for (const line of layout.lines) {
    for (const value of [line.x1, line.x2]) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(PREVIEW_CANVAS.width);
    }
    for (const value of [line.y1, line.y2]) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(PREVIEW_CANVAS.height);
    }
  }
}

describe("buildViewPreviewLayout — month", () => {
  it("draws day-cell intensity, one bar per event and the 5-row grid", () => {
    const preview = build(
      [
        makeEvent({ id: "e1", start: "2026-02-03 09:00:00", end: "2026-02-03 10:00:00" }),
        makeEvent({
          id: "e2",
          start: "2026-02-03 11:00:00",
          end: "2026-02-03 12:00:00",
          external: true,
        }),
      ],
      { mineIds: new Set(["e1"]) },
    );
    const layout = buildViewPreviewLayout(preview);
    // 5 rows → 6 vertical lines + 4 horizontal lines.
    expect(layout.lines).toHaveLength(10);
    expect(layout.cells).toHaveLength(1);
    expect(layout.blocks).toHaveLength(2);
    expect(layout.blocks.map((block) => block.tone)).toEqual(["mine", "external"]);
    expectInsideCanvas(preview);
  });

  it("shows an empty month as grid lines only", () => {
    const layout = buildViewPreviewLayout(build([]));
    expect(layout.cells).toHaveLength(0);
    expect(layout.blocks).toHaveLength(0);
    expect(layout.lines.length).toBeGreaterThan(0);
  });

  it("spreads a multi-day all-day event across its covered days", () => {
    const preview = build([
      makeEvent({
        start: "2026-02-02 00:00:00",
        end: "2026-02-05 00:00:00",
        allDay: true,
      }),
    ]);
    const layout = buildViewPreviewLayout(preview);
    expect(layout.blocks).toHaveLength(3);
    expectInsideCanvas(preview);
  });

  it("caps the bars per day at the grid's three", () => {
    const preview = build(
      [
        makeEvent({ id: "a", start: "2026-02-03 08:00:00", end: "2026-02-03 09:00:00" }),
        makeEvent({ id: "b", start: "2026-02-03 09:00:00", end: "2026-02-03 10:00:00" }),
        makeEvent({ id: "c", start: "2026-02-03 10:00:00", end: "2026-02-03 11:00:00" }),
        makeEvent({ id: "d", start: "2026-02-03 11:00:00", end: "2026-02-03 12:00:00" }),
      ],
    );
    expect(buildViewPreviewLayout(preview).blocks).toHaveLength(3);
  });
});

describe("buildViewPreviewLayout — week and day", () => {
  it("uses seven columns with an all-day lane and a timed block", () => {
    const preview = build(
      [
        makeEvent({
          id: "all-day",
          start: "2026-02-09 00:00:00",
          end: "2026-02-10 00:00:00",
          allDay: true,
        }),
        makeEvent({
          id: "timed",
          start: "2026-02-11 09:00:00",
          end: "2026-02-11 10:00:00",
        }),
      ],
      { kind: "week", date: "2026-02-11" },
    );
    const layout = buildViewPreviewLayout(preview);
    // 6 vertical + 1 all-day divider + 4 time lines.
    expect(layout.lines).toHaveLength(11);
    expect(layout.blocks).toHaveLength(2);
    const allDay = layout.blocks.find((block) => block.y < 22);
    const timed = layout.blocks.find((block) => block.y >= 22);
    expect(allDay).toBeDefined();
    expect(timed).toBeDefined();
    expect(timed?.y).toBeGreaterThan(22);
    expectInsideCanvas(preview);
  });

  it("draws a single column for Day", () => {
    const preview = build(
      [makeEvent({ start: "2026-02-03 09:00:00", end: "2026-02-03 10:00:00" })],
      { kind: "schedule", date: "2026-02-03" },
    );
    const layout = buildViewPreviewLayout(preview);
    // No column dividers: 1 all-day divider + 4 time lines.
    expect(layout.lines).toHaveLength(5);
    expect(layout.blocks).toHaveLength(1);
  });
});

describe("buildViewPreviewLayout — agenda", () => {
  it("draws a date tile plus a row per event", () => {
    const preview = build(
      [
        makeEvent({ id: "a", start: "2026-02-03 08:00:00", end: "2026-02-03 09:00:00" }),
        makeEvent({ id: "b", start: "2026-02-03 10:00:00", end: "2026-02-03 11:00:00" }),
      ],
      { kind: "agenda", date: "2026-02-03" },
    );
    const layout = buildViewPreviewLayout(preview);
    expect(layout.cells).toHaveLength(0);
    expect(layout.lines).toHaveLength(0);
    expect(layout.blocks).toHaveLength(4);
  });
});
