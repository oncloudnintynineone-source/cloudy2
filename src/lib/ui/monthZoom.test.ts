import { describe, expect, it } from "vitest";

import {
  MAX_MONTH_ZOOM,
  MIN_MONTH_ZOOM,
  MONTH_CHIP_CAP,
  MONTH_CHIP_MIN_SLOT_PX,
  MONTH_NATURAL_CHIP_COUNT,
  MONTH_ZOOM_LEVELS,
  clampMonthZoom,
  monthFillEvents,
  monthFitChipCount,
  stepMonthZoom,
} from "./monthZoom";

describe("clampMonthZoom", () => {
  it("passes a known level through unchanged", () => {
    for (const level of MONTH_ZOOM_LEVELS) {
      expect(clampMonthZoom(level)).toBe(level);
    }
  });

  it("snaps an off-level number to the nearest level", () => {
    expect(clampMonthZoom(1.1)).toBe(1);
    expect(clampMonthZoom(1.4)).toBe(1.5);
    expect(clampMonthZoom(0.3)).toBe(1);
    expect(clampMonthZoom(2.6)).toBe(2.5);
    expect(clampMonthZoom(3.4)).toBe(3);
    expect(clampMonthZoom(5)).toBe(5);
    expect(clampMonthZoom(99)).toBe(6);
  });

  it("returns null for non-numeric or non-finite input", () => {
    expect(clampMonthZoom("2")).toBeNull();
    expect(clampMonthZoom(null)).toBeNull();
    expect(clampMonthZoom(undefined)).toBeNull();
    expect(clampMonthZoom({})).toBeNull();
    expect(clampMonthZoom(Number.NaN)).toBeNull();
    expect(clampMonthZoom(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe("stepMonthZoom", () => {
  it("steps one notch in each direction", () => {
    expect(stepMonthZoom(1, 1)).toBe(1.25);
    expect(stepMonthZoom(1.25, 1)).toBe(1.5);
    expect(stepMonthZoom(3, -1)).toBe(2.5);
    expect(stepMonthZoom(1.5, -1)).toBe(1.25);
    // The doubled top end gains whole-number levels.
    expect(stepMonthZoom(3, 1)).toBe(4);
    expect(stepMonthZoom(5, 1)).toBe(6);
    expect(stepMonthZoom(6, -1)).toBe(5);
  });

  it("clamps at the extremes instead of looping", () => {
    expect(stepMonthZoom(MAX_MONTH_ZOOM, 1)).toBe(MAX_MONTH_ZOOM);
    // Fit (1) is the floor — zooming out never goes below the fit width.
    expect(stepMonthZoom(MIN_MONTH_ZOOM, -1)).toBe(MIN_MONTH_ZOOM);
  });
});

describe("monthFillEvents", () => {
  it("returns a fractional N that fills the box exactly (52 + N * 24 per row)", () => {
    // 6 rows in 800px: (800 - 6) / 6 = 132.33px per row -> 3.347 chip slots.
    const events = monthFillEvents(800, 6);
    if (events === null) throw new Error("a measured box must produce a fill value");
    expect(events).toBeCloseTo(((800 - 6) / 6 - 52) / 24, 10);
    const rowHeight = 52 + events * 24;
    expect(rowHeight * 6 + 6).toBeCloseTo(800, 6);
  });

  it("passes the natural four-chip height through when the box matches it", () => {
    // 148px rows = 52 + 4 * 24 exactly, borders included.
    expect(monthFillEvents(148 * 5 + 5, 5)).toBe(4);
  });

  it("floors at one chip slot", () => {
    // Degenerate box: one 24px slot minimum (row = 76px -> N = 1).
    expect(monthFillEvents(10, 4)).toBe(1);
  });

  it("returns null for unmeasured or invalid input", () => {
    expect(monthFillEvents(0, 5)).toBeNull();
    expect(monthFillEvents(-40, 5)).toBeNull();
    expect(monthFillEvents(800, 0)).toBeNull();
    expect(monthFillEvents(Number.NaN, 5)).toBeNull();
    expect(monthFillEvents(Number.POSITIVE_INFINITY, 5)).toBeNull();
  });
});

describe("monthFitChipCount", () => {
  it("keeps the fitted-row cap of eight on tall rows", () => {
    // 240px rows -> 188px of chip area -> twelve 15px slots, clamped to the cap.
    expect(monthFitChipCount(1205, 5)).toBe(MONTH_CHIP_CAP);
    expect(MONTH_CHIP_CAP).toBe(8);
  });

  it("shows more than the natural four once the row has the room", () => {
    // The regression this count exists for: a tall fitted row used to stop at 4.
    expect(monthFitChipCount(1205, 5)).toBeGreaterThan(MONTH_NATURAL_CHIP_COUNT);
  });

  it("solves the count from the row's room at the 15px slot minimum", () => {
    // 135px rows -> 83px area -> five 15px slots (four under the old 18px floor).
    expect(monthFitChipCount(680, 5)).toBe(5);
    // 136px rows -> 84px area -> five slots.
    expect(monthFitChipCount((52 + 84) * 5 + 5, 5)).toBe(5);
    // 94px rows -> 42px area -> two slots.
    expect(monthFitChipCount(475, 5)).toBe(2);
    // 93px rows -> 41px area -> two slots.
    expect(monthFitChipCount(470, 5)).toBe(2);
  });

  it("always leaves the chip's inner box room for its 11px line box", () => {
    // The chip root carries no inset of its own (globals.css zeroes it), and the
    // library's inline height is `slot - 2`, so the inner box is `slot - 2`. The
    // month chip's line is 11px at the 1.1 line-height the app sets for this grid
    // at lg = 12.1px (block padding is dropped there too).
    const lineBoxPx = 11 * 1.1;
    expect(MONTH_CHIP_MIN_SLOT_PX - 2).toBeGreaterThanOrEqual(lineBoxPx);
    for (const n of [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6]) {
      const count = monthFitChipCount((52 + 24 * n) * 5 + 5, 5);
      expect(count).not.toBeNull();
      expect((24 * n) / (count as number) - 2).toBeGreaterThanOrEqual(lineBoxPx);
    }
  });

  it("never drops below one chip", () => {
    // Degenerate row: the count floors at 1.
    expect(monthFitChipCount(100, 4)).toBe(1);
  });

  it("returns null for unmeasured or invalid input", () => {
    expect(monthFitChipCount(0, 5)).toBeNull();
    expect(monthFitChipCount(400, 0)).toBeNull();
    expect(monthFitChipCount(Number.NaN, 5)).toBeNull();
  });
});
