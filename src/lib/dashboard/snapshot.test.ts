import { describe, expect, it } from "vitest";

import {
  DASHBOARD_SNAPSHOT_VERSION,
  MAX_SNAPSHOTS_PER_USER,
  PRELOAD_MONTHS_AHEAD,
  PRELOAD_MONTHS_BEHIND,
  REFRESH_NONCE_TTL_MS,
  WARM_SNAPSHOT_FRESH_MS,
  assembleDashboardSnapshot,
  capSnapshotMap,
  dashboardRequestKey,
  dashboardSharedKey,
  dashboardTabFiltersEqual,
  isRefreshNonceFresh,
  isSnapshotRecordUsable,
  isWarmSnapshotFresh,
  mergeDeltaIntoSnapshot,
  patchSnapshotTab,
  preloadAnchors,
  requiredMonths,
  selectSnapshotsToEvict,
  sharedFromSnapshot,
  snapshotStorageKey,
  tabLoadStates,
  type DashboardSharedConfig,
  type DashboardSnapshot,
  type DashboardSnapshotRecord,
  type DashboardTabDelta,
} from "./snapshot";
import type { DashboardTabFilters, DashboardViewTab } from "@/lib/dashboardViews/views";

function record(overrides: Partial<DashboardSnapshotRecord> = {}): DashboardSnapshotRecord {
  return {
    version: DASHBOARD_SNAPSHOT_VERSION,
    savedAt: 1_700_000_000_000,
    context: { month: "2026-09", date: "2026-09-12", viewId: "tab-1", requestKey: "" },
    data: {} as DashboardSnapshotRecord["data"],
    ...overrides,
  };
}

describe("requiredMonths", () => {
  it("reads the whole 6-week grid for the Month view", () => {
    // 2026-09-01 is a Tuesday, so the Monday-first grid opens on 2026-08-31 and
    // closes six weeks later on 2026-10-11 -> three months.
    expect(requiredMonths("month", "2026-09", "2026-09-12")).toEqual([
      "2026-08",
      "2026-09",
      "2026-10",
    ]);
  });

  it("reads the single containing month for Day and Agenda", () => {
    expect(requiredMonths("schedule", "2026-09", "2026-09-12")).toEqual(["2026-09"]);
    expect(requiredMonths("agenda", "2026-09", "2026-09-30")).toEqual(["2026-09"]);
  });

  it("reads one month for a week inside a month and two at a boundary", () => {
    // Mon 2026-09-07 .. Sun 2026-09-13.
    expect(requiredMonths("week", "2026-09", "2026-09-12")).toEqual(["2026-09"]);
    expect(requiredMonths("weekv2", "2026-09", "2026-09-12")).toEqual(["2026-09"]);
    expect(requiredMonths("weekgrid", "2026-09", "2026-09-12")).toEqual(["2026-09"]);
    // Mon 2026-08-31 .. Sun 2026-09-06.
    expect(requiredMonths("week", "2026-08", "2026-08-31")).toEqual(["2026-08", "2026-09"]);
    expect(requiredMonths("weekgrid", "2026-08", "2026-08-31")).toEqual(["2026-08", "2026-09"]);
  });

  it("follows a Sunday-start week (weeks now open on Sunday)", () => {
    // Sun 2026-08-30 .. Sat 2026-09-05 spans two months, where the Monday-first
    // week (2026-08-24 .. 2026-08-30) stays inside August.
    expect(requiredMonths("week", "2026-08", "2026-08-30", "sunday")).toEqual([
      "2026-08",
      "2026-09",
    ]);
    expect(requiredMonths("week", "2026-08", "2026-08-30", "monday")).toEqual(["2026-08"]);
  });

  it("re-anchors the month grid for a Sunday start", () => {
    // Sun 2026-08-30 .. Sat 2026-10-03 (5 rows) still touches three months.
    expect(requiredMonths("month", "2026-09", "2026-09-12", "sunday")).toEqual([
      "2026-08",
      "2026-09",
      "2026-10",
    ]);
  });
});

describe("preloadAnchors", () => {
  it("includes the previous month, the current anchor, and the next one by default", () => {
    const anchors = preloadAnchors({ month: "2026-10", date: "2026-10-24" });
    expect(anchors).toEqual([
      { month: "2026-09", date: "2026-09-24" },
      { month: "2026-10", date: "2026-10-24" },
      { month: "2026-11", date: "2026-11-24" },
    ]);
  });

  it("rolls over the year in both directions", () => {
    const anchors = preloadAnchors({ month: "2026-12", date: "2026-12-15" });
    expect(anchors.map((anchor) => anchor.month)).toEqual(["2026-11", "2026-12", "2027-01"]);
    expect(anchors[2].date).toBe("2027-01-15");
    const jan = preloadAnchors({ month: "2027-01", date: "2027-01-05" });
    expect(jan.map((anchor) => anchor.month)).toEqual(["2026-12", "2027-01", "2027-02"]);
  });

  it("clamps the day to the shifted month's length, back and forward", () => {
    // Mar 31 -> Feb 28 (2026 is not a leap year); Jan 31 -> Dec 31 back.
    const anchors = preloadAnchors({ month: "2026-03", date: "2026-03-31" });
    expect(anchors.map((anchor) => anchor.date)).toEqual([
      "2026-02-28",
      "2026-03-31",
      "2026-04-30",
    ]);
    const jan = preloadAnchors({ month: "2026-01", date: "2026-01-31" });
    expect(jan[0].date).toBe("2025-12-31");
  });

  it("honours custom ahead and behind counts", () => {
    const anchors = preloadAnchors({ month: "2026-10", date: "2026-10-24" }, 1, 0);
    expect(anchors).toEqual([
      { month: "2026-10", date: "2026-10-24" },
      { month: "2026-11", date: "2026-11-24" },
    ]);
    const back = preloadAnchors({ month: "2026-10", date: "2026-10-24" }, 0, 2);
    expect(back.map((anchor) => anchor.month)).toEqual(["2026-08", "2026-09", "2026-10"]);
  });

  it("defaults ahead/behind to PRELOAD_MONTHS_AHEAD/PRELOAD_MONTHS_BEHIND", () => {
    expect(preloadAnchors({ month: "2026-10", date: "2026-10-24" }).length).toBe(
      PRELOAD_MONTHS_AHEAD + 1 + PRELOAD_MONTHS_BEHIND,
    );
  });
});

describe("dashboardRequestKey", () => {
  it("is the resolved tab id plus the sorted, de-duplicated months", () => {
    expect(
      dashboardRequestKey({ viewId: "tab-1", months: ["2026-09", "2026-08", "2026-09"] }),
    ).toBe("tab-1|2026-08,2026-09");
  });

  it("is stable across an in-month day move (no refetch)", () => {
    const key = (date: string) =>
      dashboardRequestKey({
        viewId: "tab-1",
        months: requiredMonths("agenda", "2026-09", date),
      });
    expect(key("2026-09-01")).toBe(key("2026-09-30"));
  });

  it("changes when the required month set changes", () => {
    const monthKey = dashboardRequestKey({
      viewId: "tab-1",
      months: requiredMonths("agenda", "2026-09", "2026-09-30"),
    });
    const nextKey = dashboardRequestKey({
      viewId: "tab-1",
      months: requiredMonths("agenda", "2026-10", "2026-10-01"),
    });
    expect(monthKey).not.toBe(nextKey);
  });

  it("handles an empty month set", () => {
    expect(dashboardRequestKey({ viewId: "default", months: [] })).toBe("default|");
  });
});

describe("tabLoadStates", () => {
  function tab(over: Partial<DashboardViewTab> = {}): DashboardViewTab {
    return {
      id: "tab-a",
      kind: "month",
      name: "A",
      sortOrder: 0,
      filters: { cal: null, users: null, types: null, text: null },
      ...over,
    };
  }

  function keyFor(t: DashboardViewTab): string {
    return dashboardRequestKey({
      viewId: t.id,
      months: requiredMonths(t.kind, "2026-09", "2026-09-12"),
    });
  }

  const monthTab = tab({ id: "tab-a", kind: "month" });
  const agendaTab = tab({ id: "tab-b", kind: "agenda" });
  const base = {
    tabs: [monthTab, agendaTab],
    month: "2026-09",
    date: "2026-09-12",
    weekStartsOn: "monday" as const,
    loadingKeys: new Set<string>(),
  };

  it("marks every tab fresh when no read is in flight", () => {
    const states = tabLoadStates(base);
    expect(states).toEqual({ "tab-a": "fresh", "tab-b": "fresh" });
  });

  it("marks only the tab whose read is in flight as loading", () => {
    const states = tabLoadStates({ ...base, loadingKeys: new Set([keyFor(agendaTab)]) });
    expect(states["tab-a"]).toBe("fresh");
    expect(states["tab-b"]).toBe("loading");
  });

  it("resolves each tab's key independently", () => {
    const states = tabLoadStates({
      ...base,
      loadingKeys: new Set([keyFor(monthTab)]),
    });
    expect(states).toEqual({ "tab-a": "loading", "tab-b": "fresh" });
  });
});

describe("dashboardTabFiltersEqual", () => {
  const f = (over: Partial<DashboardTabFilters> = {}): DashboardTabFilters => ({
    cal: null,
    users: null,
    types: null,
    text: null,
    ...over,
  });

  it("treats two role-default (null) tabs as equal", () => {
    expect(dashboardTabFiltersEqual(f(), f())).toBe(true);
  });

  it("distinguishes null (role default) from an explicit empty array", () => {
    expect(dashboardTabFiltersEqual(f({ cal: null }), f({ cal: [] }))).toBe(false);
  });

  it("is order-insensitive", () => {
    expect(dashboardTabFiltersEqual(f({ cal: ["a", "b"] }), f({ cal: ["b", "a"] }))).toBe(true);
  });

  it("detects a differing selection", () => {
    expect(dashboardTabFiltersEqual(f({ cal: ["a"] }), f({ cal: ["a", "b"] }))).toBe(false);
  });

  it("compares the text filter (null and empty are equivalent)", () => {
    expect(dashboardTabFiltersEqual(f({ text: "duty" }), f({ text: "duty" }))).toBe(true);
    expect(dashboardTabFiltersEqual(f({ text: "duty" }), f({ text: "leave" }))).toBe(false);
    expect(dashboardTabFiltersEqual(f({ text: null }), f({ text: "" }))).toBe(true);
  });
});

describe("isSnapshotRecordUsable", () => {
  it("accepts a current-version record with a context", () => {
    expect(isSnapshotRecordUsable(record())).toBe(true);
  });

  it("rejects a version mismatch", () => {
    expect(isSnapshotRecordUsable(record({ version: DASHBOARD_SNAPSHOT_VERSION + 1 }))).toBe(false);
  });

  it("rejects null / missing context / missing data", () => {
    expect(isSnapshotRecordUsable(null)).toBe(false);
    expect(isSnapshotRecordUsable(undefined)).toBe(false);
    expect(isSnapshotRecordUsable(record({ data: undefined as never }))).toBe(false);
    expect(
      isSnapshotRecordUsable(
        record({ context: { month: undefined as never, date: "", viewId: "", requestKey: "" } }),
      ),
    ).toBe(false);
  });
});

describe("isRefreshNonceFresh", () => {
  const now = 1_700_000_000_000;

  it("accepts a recent finite nonce", () => {
    expect(isRefreshNonceFresh(String(now - 1_000), now)).toBe(true);
  });

  it("rejects a nonce older than the window", () => {
    expect(isRefreshNonceFresh(String(now - REFRESH_NONCE_TTL_MS - 1), now)).toBe(false);
  });

  it("rejects missing / non-numeric values", () => {
    expect(isRefreshNonceFresh(null, now)).toBe(false);
    expect(isRefreshNonceFresh(undefined, now)).toBe(false);
    expect(isRefreshNonceFresh("", now)).toBe(false);
    expect(isRefreshNonceFresh("not-a-number", now)).toBe(false);
  });
});

describe("snapshotStorageKey", () => {
  it("namespaces the request key by account", () => {
    expect(snapshotStorageKey("user-1", "tab-a|2026-09")).toBe("user-1::tab-a|2026-09");
  });
});

describe("isWarmSnapshotFresh", () => {
  const now = 1_700_000_000_000;

  it("is fresh inside the window and stale outside it", () => {
    expect(isWarmSnapshotFresh(now - 1_000, now)).toBe(true);
    expect(isWarmSnapshotFresh(now - WARM_SNAPSHOT_FRESH_MS - 1, now)).toBe(false);
  });
});

describe("assembleDashboardSnapshot", () => {
  const tab: DashboardViewTab = {
    id: "tab-1",
    kind: "month",
    name: "Month",
    sortOrder: 0,
    filters: { cal: null, users: null, types: null, text: null },
  };

  it("recombines the shared config with one tab's delta", () => {
    const shared = {
      tabs: [tab],
      canManageViews: true,
      currentUser: "user-1",
    } as unknown as DashboardSharedConfig;
    const delta = {
      activeView: tab,
      events: [],
      selectedCalendarIds: ["cal-a"],
      selectedTypes: [],
      selectedUserIds: ["user-1"],
      selectedText: null,
      viewEventTitleRecipe: {
        segments: [],
      } as unknown as DashboardTabDelta["viewEventTitleRecipe"],
      scheduleUsers: [],
      filterUsers: [],
    } as unknown as DashboardTabDelta;

    const snapshot = assembleDashboardSnapshot(shared, delta);
    expect(snapshot.activeView).toBe(tab);
    expect(snapshot.selectedCalendarIds).toEqual(["cal-a"]);
    expect(snapshot.selectedUserIds).toEqual(["user-1"]);
    expect(snapshot.canManageViews).toBe(true);
    expect(snapshot.currentUser).toBe("user-1");
  });
});

describe("patchSnapshotTab", () => {
  const tab = (over: Partial<DashboardViewTab> = {}): DashboardViewTab => ({
    id: "tab-1",
    kind: "month",
    name: "Month",
    sortOrder: 0,
    filters: { cal: null, users: null, types: null, text: null },
    ...over,
  });

  function recordFor(active: DashboardViewTab, tabs: DashboardViewTab[]): DashboardSnapshotRecord {
    return {
      version: DASHBOARD_SNAPSHOT_VERSION,
      savedAt: 1_700_000_000_000,
      context: {
        month: "2026-09",
        date: "2026-09-12",
        viewId: active.id,
        requestKey: "tab-1|2026-09",
      },
      data: { activeView: active, tabs } as unknown as DashboardSnapshotRecord["data"],
    };
  }

  it("replaces an inactive tab's definition", () => {
    const active = tab({ id: "tab-a", name: "A" });
    const other = tab({ id: "tab-b", name: "B" });
    const patched = patchSnapshotTab(
      recordFor(active, [active, other]),
      tab({ id: "tab-b", name: "Renamed" }),
    );
    expect(patched.data.tabs.map((t) => t.name)).toEqual(["A", "Renamed"]);
    expect(patched.data.activeView.name).toBe("A");
  });

  it("patches the active view too when its id matches", () => {
    const active = tab({ id: "tab-a", kind: "month", name: "Month" });
    const patched = patchSnapshotTab(
      recordFor(active, [active]),
      tab({ id: "tab-a", kind: "weekv2", name: "Week (D)" }),
    );
    expect(patched.data.activeView.kind).toBe("weekv2");
    expect(patched.data.activeView.name).toBe("Week (D)");
  });

  it("returns the record unchanged for an unknown tab", () => {
    const active = tab({ id: "tab-a" });
    const record = recordFor(active, [active]);
    expect(patchSnapshotTab(record, tab({ id: "tab-missing" }))).toBe(record);
  });
});

describe("selectSnapshotsToEvict", () => {
  const entry = (key: string, savedAt: number) => ({ key, savedAt });

  it("returns nothing while at or under the cap", () => {
    expect(selectSnapshotsToEvict([entry("u::a", 1), entry("u::b", 2)], "u", 2)).toEqual([]);
  });

  it("evicts the oldest beyond the cap, ignoring other accounts", () => {
    expect(
      selectSnapshotsToEvict(
        [entry("u::a", 30), entry("u::b", 10), entry("u::c", 20), entry("other::x", 1)],
        "u",
        2,
      ),
    ).toEqual(["u::b"]);
  });

  it("uses MAX_SNAPSHOTS_PER_USER as the default cap", () => {
    const entries = Array.from({ length: MAX_SNAPSHOTS_PER_USER + 2 }, (_, i) =>
      entry(`u::${i}`, i),
    );
    expect(selectSnapshotsToEvict(entries, "u")).toEqual(["u::0", "u::1"]);
  });
});

describe("capSnapshotMap", () => {
  it("returns the map untouched while at or under the cap", () => {
    const map = new Map([
      ["a", record({ savedAt: 1 })],
      ["b", record({ savedAt: 2 })],
    ]);
    expect(capSnapshotMap(map, 2)).toBe(map);
  });

  it("keeps the newest entries beyond the cap", () => {
    const map = new Map([
      ["old", record({ savedAt: 10 })],
      ["mid", record({ savedAt: 20 })],
      ["new", record({ savedAt: 30 })],
    ]);
    expect([...capSnapshotMap(map, 2).keys()]).toEqual(["mid", "new"]);
  });

  it("uses MAX_SNAPSHOTS_PER_USER as the default cap", () => {
    const map = new Map(
      Array.from({ length: MAX_SNAPSHOTS_PER_USER + 2 }, (_, i) => [
        `k${i}`,
        record({ savedAt: i }),
      ]),
    );
    const capped = capSnapshotMap(map);
    expect(capped.size).toBe(MAX_SNAPSHOTS_PER_USER);
    expect(capped.has("k0")).toBe(false);
    expect(capped.has(`k${MAX_SNAPSHOTS_PER_USER + 1}`)).toBe(true);
  });
});

describe("dashboardSharedKey", () => {
  const shared = {
    tabs: [{ id: "tab-1", kind: "month", name: "Month", sortOrder: 0, filters: null }],
    currentUser: "user-1",
    currentUserName: "Alice",
    quickLinks: [
      { id: "ql-1", label: "Portal", url: "https://example.test", icon: "link", color: "#0D47A1" },
    ],
    peopleNames: { "user-1": "Alice" },
  } as unknown as DashboardSharedConfig;

  it("is stable for structurally equal configs regardless of key order", () => {
    const reordered = {
      peopleNames: { "user-1": "Alice" },
      quickLinks: [
        {
          color: "#0D47A1",
          icon: "link",
          url: "https://example.test",
          label: "Portal",
          id: "ql-1",
        },
      ],
      currentUserName: "Alice",
      currentUser: "user-1",
      tabs: [{ filters: null, sortOrder: 0, name: "Month", kind: "month", id: "tab-1" }],
    } as unknown as DashboardSharedConfig;
    expect(dashboardSharedKey(reordered)).toBe(dashboardSharedKey(shared));
  });

  it("changes when any shared field changes", () => {
    expect(
      dashboardSharedKey({ ...shared, currentUserName: "Alicia" } as DashboardSharedConfig),
    ).not.toBe(dashboardSharedKey(shared));
    expect(dashboardSharedKey({ ...shared, quickLinks: [] } as DashboardSharedConfig)).not.toBe(
      dashboardSharedKey(shared),
    );
  });
});

describe("sharedFromSnapshot / mergeDeltaIntoSnapshot", () => {
  const shared = {
    tabs: [{ id: "tab-1", kind: "month", name: "Month", sortOrder: 0, filters: null }],
    currentUser: "user-1",
    currentUserName: "Alice",
    peopleNames: { "user-1": "Alice" },
  } as unknown as DashboardSharedConfig;
  const delta = {
    activeView: { id: "tab-1", kind: "month", name: "Month", sortOrder: 0, filters: null },
    events: [],
    selectedCalendarIds: ["cal-1"],
    selectedTypes: [],
    selectedUserIds: [],
    selectedText: null,
    viewEventTitleRecipe: { segments: [] },
    scheduleUsers: [],
    filterUsers: [],
  } as unknown as DashboardTabDelta;

  it("round-trips the shared half through assemble + sharedFromSnapshot", () => {
    expect(sharedFromSnapshot(assembleDashboardSnapshot(shared, delta))).toEqual(shared);
  });

  it("merges a fresh delta onto a held record's shared half", () => {
    const base = record({
      data: assembleDashboardSnapshot(shared, delta) as DashboardSnapshot,
    });
    const nextDelta = { ...delta, selectedCalendarIds: ["cal-2"], selectedText: "leave" };
    const merged = mergeDeltaIntoSnapshot(base, nextDelta as DashboardTabDelta);
    expect(merged.data).toEqual(assembleDashboardSnapshot(shared, nextDelta as DashboardTabDelta));
    expect(merged.context).toBe(base.context);
    expect(merged.savedAt).toBe(base.savedAt);
  });
});
