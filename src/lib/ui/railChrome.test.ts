import { describe, expect, it } from "vitest";

import {
  ACTION_LABEL_PX,
  RAIL_LABEL_ACTIONS_ROW_PX,
  RAIL_MIN_ROW_PX,
  pickRailChrome,
  type RailChromeConditions,
} from "./railChrome";

// The two derived thresholds are the contract every doc quotes: the rail
// appears at 999px of row, the two primary actions regain their labels at
// 1179px. They are derived from the measured parts, so pinning them here
// catches an edit to any of the budgets that was not re-measured.
describe("rail budget", () => {
  it("puts the rail floor at 999px of row and the label tier at 1179px", () => {
    expect(RAIL_MIN_ROW_PX).toBe(999);
    expect(RAIL_LABEL_ACTIONS_ROW_PX).toBe(1179);
  });

  it("keeps the two tiers ordered, and the label tier is the labels' own cost", () => {
    expect(RAIL_MIN_ROW_PX).toBeLessThan(RAIL_LABEL_ACTIONS_ROW_PX);
    expect(RAIL_LABEL_ACTIONS_ROW_PX - RAIL_MIN_ROW_PX).toBe(ACTION_LABEL_PX);
  });
});

const wideRail = {
  desktopChrome: "rail" as const,
  isWideDesktop: true,
  isNarrowDesktop: false,
};

function decide(rowWidth: number, overrides: Partial<RailChromeConditions> = {}) {
  return pickRailChrome({ ...wideRail, ...overrides, rowWidth });
}

describe("pickRailChrome — the rail ladder (flag `rail`, wide desktop)", () => {
  it("walks compact → squares → labelled across both boundaries", () => {
    const ladder: Array<[number, boolean, boolean]> = [
      [0, false, false], // the row has not mounted yet — nothing renders a rail
      [998, false, false], // one pixel under the floor: compact slab, labelled
      [999, true, true], // the floor: rail appears, actions are squares
      [1000, true, true], // the probe's narrowest rail (row 1000)
      [1178, true, true], // one pixel under the label tier: still squares
      [1179, true, false], // the label tier: labels return
      [1180, true, false], // the probe's labelled rail (row 1180)
      [1648, true, false], // a 1920px window: rail, labelled, strip 994px
    ];
    for (const [rowWidth, useRail, iconOnlyActions] of ladder) {
      expect(decide(rowWidth), `row ${rowWidth}`).toEqual({ useRail, iconOnlyActions });
    }
  });
});

describe("pickRailChrome — the other shapes", () => {
  it("never renders a rail under the `compact` flag, whatever the row width", () => {
    expect(decide(1920, { desktopChrome: "compact" })).toEqual({
      useRail: false,
      iconOnlyActions: false,
    });
  });

  it("keeps the 640-799px band's squares in the compact slab", () => {
    expect(
      decide(700, { desktopChrome: "compact", isWideDesktop: false, isNarrowDesktop: true }),
    ).toEqual({ useRail: false, iconOnlyActions: true });
  });

  it("leaves the labelled actions alone in the wide compact slab", () => {
    // Row 900-998 with the rail flag: too narrow for a rail, but the slab has
    // room for labels — the square decision is rail-scoped.
    expect(decide(950)).toEqual({ useRail: false, iconOnlyActions: false });
  });
});