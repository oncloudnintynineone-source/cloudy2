import { describe, expect, it } from "vitest";

import type { CalendarEvent } from "@/lib/events/queries";

import {
  MAX_PREVIEW_EVENTS,
  VIEW_PREVIEW_VERSION,
  buildViewPreview,
  isStoredViewPreview,
  previewPeriodLabel,
  previewToneFor,
  previewUpdatedLabel,
  viewCardStatusLabel,
  viewPreviewDays,
  type StoredViewPreview,
} from "./viewPreview";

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

const MINE = new Set(["e1"]);

function build(events: CalendarEvent[], overrides: Partial<Parameters<typeof buildViewPreview>[0]> = {}) {
  return buildViewPreview({
    tabId: "tab-1",
    kind: "month",
    month: "2026-02",
    date: "2026-02-10",
    weekStartsOn: "monday",
    savedAt: 1_767_225_600_000,
    events,
    mineIds: MINE,
    ...overrides,
  });
}

describe("viewPreviewDays", () => {
  it("returns the natural month grid in Monday-first order", () => {
    const days = viewPreviewDays("month", "2026-02", "2026-02-10", "monday");
    expect(days).toHaveLength(35);
    expect(days[0]).toBe("2026-01-26");
    expect(days[34]).toBe("2026-03-01");
  });

  it("honours a Sunday week start", () => {
    const days = viewPreviewDays("month", "2026-02", "2026-02-10", "sunday");
    expect(days).toHaveLength(28);
    expect(days[0]).toBe("2026-02-01");
    expect(days[27]).toBe("2026-02-28");
  });

  it("returns the week containing the anchor day for every week kind", () => {
    for (const kind of ["week", "weekv2", "weekgrid"] as const) {
      const days = viewPreviewDays(kind, "2026-02", "2026-02-11", "monday");
      expect(days).toEqual([
        "2026-02-09",
        "2026-02-10",
        "2026-02-11",
        "2026-02-12",
        "2026-02-13",
        "2026-02-14",
        "2026-02-15",
      ]);
    }
  });

  it("returns the anchor day for Day and Agenda", () => {
    expect(viewPreviewDays("schedule", "2026-02", "2026-02-11", "monday")).toEqual([
      "2026-02-11",
    ]);
    expect(viewPreviewDays("agenda", "2026-02", "2026-02-11", "sunday")).toEqual([
      "2026-02-11",
    ]);
  });
});

describe("previewToneFor", () => {
  it("prefers mine over external over other", () => {
    expect(previewToneFor(makeEvent({ id: "e1", start: "2026-02-03 09:00:00", end: "2026-02-03 10:00:00" }), MINE)).toBe("mine");
    expect(
      previewToneFor(
        makeEvent({ id: "e2", start: "2026-02-03 09:00:00", end: "2026-02-03 10:00:00", external: true }),
        MINE,
      ),
    ).toBe("external");
    expect(
      previewToneFor(makeEvent({ id: "e3", start: "2026-02-03 09:00:00", end: "2026-02-03 10:00:00" }), MINE),
    ).toBe("other");
  });

  it("lets mine win even on an external event", () => {
    const event = makeEvent({
      id: "e1",
      start: "2026-02-03 09:00:00",
      end: "2026-02-03 10:00:00",
      external: true,
    });
    expect(previewToneFor(event, MINE)).toBe("mine");
  });
});

describe("buildViewPreview", () => {
  it("clips to the visible window, counts every covered day and drops the rest", () => {
    const preview = build([
      makeEvent({ id: "e1", start: "2026-02-03 09:00:00", end: "2026-02-03 10:00:00" }),
      makeEvent({
        id: "e2",
        start: "2026-02-03 11:00:00",
        end: "2026-02-03 12:00:00",
        external: true,
      }),
      makeEvent({
        id: "e3",
        start: "2026-01-30 00:00:00",
        end: "2026-02-02 00:00:00",
        allDay: true,
      }),
      makeEvent({ id: "e4", start: "2026-04-01 09:00:00", end: "2026-04-01 10:00:00" }),
    ]);

    expect(preview.version).toBe(VIEW_PREVIEW_VERSION);
    expect(preview.tabId).toBe("tab-1");
    expect(preview.events).toHaveLength(3);
    // The all-day event's exclusive end means Jan 30 + Jan 31 + Feb 1.
    expect(preview.dayCounts["2026-01-30"]).toBe(1);
    expect(preview.dayCounts["2026-01-31"]).toBe(1);
    expect(preview.dayCounts["2026-02-01"]).toBe(1);
    expect(preview.dayCounts["2026-02-02"]).toBeUndefined();
    expect(preview.dayCounts["2026-02-03"]).toBe(2);
    expect(preview.dayCounts["2026-04-01"]).toBeUndefined();
  });

  it("orders the bar list mine-first, then chronologically", () => {
    const preview = build([
      makeEvent({ id: "e3", start: "2026-02-04 09:00:00", end: "2026-02-04 10:00:00" }),
      makeEvent({ id: "e1", start: "2026-02-03 09:00:00", end: "2026-02-03 10:00:00" }),
      makeEvent({
        id: "e2",
        start: "2026-02-02 09:00:00",
        end: "2026-02-02 10:00:00",
        external: true,
      }),
    ]);
    expect(preview.events.map((event) => event.tone)).toEqual(["mine", "external", "other"]);
    expect(preview.events[0].start).toBe("2026-02-03 09:00:00");
  });

  it("caps the stored bar list", () => {
    const events = Array.from({ length: MAX_PREVIEW_EVENTS + 20 }, (_, index) =>
      makeEvent({
        id: `e${index}`,
        start: `2026-02-03 ${String(index % 24).padStart(2, "0")}:00:00`,
        end: `2026-02-03 ${String(index % 24).padStart(2, "0")}:30:00`,
      }),
    );
    const preview = build(events);
    expect(preview.events).toHaveLength(MAX_PREVIEW_EVENTS);
    // Counts stay exact even though the bar list is capped.
    expect(preview.dayCounts["2026-02-03"]).toBe(events.length);
  });

  it("keeps the day/week anchor and week start on the marker", () => {
    const preview = build([], { kind: "week", date: "2026-02-11", weekStartsOn: "sunday" });
    expect(preview.kind).toBe("week");
    expect(preview.date).toBe("2026-02-11");
    expect(preview.weekStartsOn).toBe("sunday");
  });
});

describe("isStoredViewPreview", () => {
  const valid = build([makeEvent({ start: "2026-02-03 09:00:00", end: "2026-02-03 10:00:00" })]);

  it("accepts a current marker", () => {
    expect(isStoredViewPreview(valid)).toBe(true);
  });

  it("rejects other versions and malformed values", () => {
    expect(isStoredViewPreview({ ...valid, version: VIEW_PREVIEW_VERSION + 1 })).toBe(false);
    expect(isStoredViewPreview({ ...valid, savedAt: Number.NaN })).toBe(false);
    expect(isStoredViewPreview({ ...valid, kind: "legacy" })).toBe(false);
    expect(isStoredViewPreview({ ...valid, month: "February" })).toBe(false);
    expect(isStoredViewPreview({ ...valid, weekStartsOn: "friday" })).toBe(false);
    expect(isStoredViewPreview({ ...valid, events: [{ ...valid.events[0], tone: "nope" }] })).toBe(
      false,
    );
    expect(isStoredViewPreview({ ...valid, dayCounts: { "2026-02-03": -1 } })).toBe(false);
    expect(isStoredViewPreview(null)).toBe(false);
    expect(isStoredViewPreview({})).toBe(false);
  });

  it("rejects a marker whose bar list exceeds the cap", () => {
    const tooMany = {
      ...valid,
      events: Array.from({ length: MAX_PREVIEW_EVENTS + 1 }, () => valid.events[0]),
    } as StoredViewPreview;
    expect(isStoredViewPreview(tooMany)).toBe(false);
  });
});

describe("previewPeriodLabel", () => {
  it("prints the month for Month and the anchor day for Day/Agenda", () => {
    expect(previewPeriodLabel("month", "2026-02", "2026-02-10")).toBe("Feb 2026");
    expect(previewPeriodLabel("schedule", "2026-02", "2026-02-03")).toBe("3 Feb 2026");
    expect(previewPeriodLabel("agenda", "2026-02", "2026-02-03")).toBe("3 Feb 2026");
  });

  it("prints the week range for every week kind, honouring week start", () => {
    expect(previewPeriodLabel("week", "2026-02", "2026-02-11")).toBe("9–15 Feb 2026");
    expect(previewPeriodLabel("weekv2", "2026-02", "2026-02-11", "sunday")).toBe(
      "8–14 Feb 2026",
    );
    expect(previewPeriodLabel("weekgrid", "2026-02", "2026-02-11", "monday")).toBe(
      "9–15 Feb 2026",
    );
  });

  it("handles a week that crosses a month or year boundary", () => {
    expect(previewPeriodLabel("week", "2026-03", "2026-03-01", "monday")).toBe(
      "23 Feb – 1 Mar 2026",
    );
    expect(previewPeriodLabel("week", "2027-01", "2027-01-01", "monday")).toBe(
      "28 Dec 2026 – 3 Jan 2027",
    );
  });
});

describe("previewUpdatedLabel", () => {
  it("always prints the year, so an indefinitely old marker stays unambiguous", () => {
    expect(previewUpdatedLabel(new Date(2026, 11, 3, 12).getTime())).toBe(
      "Updated 3 Dec 2026",
    );
    expect(previewUpdatedLabel(new Date(2025, 0, 9, 12).getTime())).toBe(
      "Updated 9 Jan 2025",
    );
  });
});

describe("viewCardStatusLabel", () => {
  const savedAt = new Date(2026, 11, 3, 12).getTime();
  const base = { active: false, hasPreview: true, savedAt, hydrated: true };

  it("marks the active card Current before anything else", () => {
    expect(viewCardStatusLabel({ ...base, active: true, hydrated: false })).toBe("Current");
  });

  it("never claims Not opened yet before the store hydrates", () => {
    expect(viewCardStatusLabel({ ...base, hydrated: false })).toBe("Loading preview");
    expect(viewCardStatusLabel({ ...base, hydrated: false, hasPreview: false })).toBe(
      "Loading preview",
    );
  });

  it("prints freshness, then the never-opened state, after hydration", () => {
    expect(viewCardStatusLabel(base)).toBe("Updated 3 Dec 2026");
    expect(viewCardStatusLabel({ ...base, hasPreview: false })).toBe("Not opened yet");
  });
});
