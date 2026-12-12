import { describe, expect, it } from "vitest";

import { naturalMonthChipCount, type MonthDensityEvent } from "./monthDensity";

const at = (date: string): MonthDensityEvent => ({
  start: `${date} 09:00:00`,
  end: `${date} 10:00:00`,
});

describe("naturalMonthChipCount", () => {
  it("floors an empty month at one chip", () => {
    expect(naturalMonthChipCount([], "2026-12", "monday", 4)).toBe(1);
  });

  it("counts the busiest single day", () => {
    const events = [at("2026-12-07"), at("2026-12-07"), at("2026-12-09")];
    expect(naturalMonthChipCount(events, "2026-12", "monday", 4)).toBe(2);
  });

  it("counts a multi-day event on every day it covers", () => {
    // Three-day span plus two single-day events on its middle day -> 3 that day.
    const events = [
      { start: "2026-12-07 08:00:00", end: "2026-12-09 17:00:00" },
      at("2026-12-08"),
      at("2026-12-08"),
    ];
    expect(naturalMonthChipCount(events, "2026-12", "monday", 4)).toBe(3);
  });

  it("includes an adjacent month's days, which the grid renders", () => {
    // Dec 2026's grid opens on Mon 2026-11-30; a busy 30 Nov still needs slots.
    const events = [at("2026-11-30"), at("2026-11-30"), at("2026-11-30")];
    expect(naturalMonthChipCount(events, "2026-12", "monday", 4)).toBe(3);
  });

  it("clips an event that starts before the grid", () => {
    // 2026-11-01 is outside Dec 2026's grid; only the in-grid days count.
    const events = [{ start: "2026-11-01 00:00:00", end: "2026-12-02 00:00:00" }];
    expect(naturalMonthChipCount(events, "2026-12", "monday", 4)).toBe(1);
  });

  it("ignores events wholly outside the grid", () => {
    const events = [at("2026-09-15"), at("2026-09-15"), at("2026-09-15")];
    expect(naturalMonthChipCount(events, "2026-12", "monday", 4)).toBe(1);
  });

  it("caps a very busy day at the ceiling", () => {
    const events = Array.from({ length: 6 }, () => at("2026-12-07"));
    expect(naturalMonthChipCount(events, "2026-12", "monday", 4)).toBe(4);
  });

  it("re-solves against the Sunday-start grid", () => {
    // Sunday-first May 2026 opens on 2026-04-26, so that day is in the grid;
    // the Monday-first grid starts a day later and ignores it.
    const events = [at("2026-04-26"), at("2026-04-26")];
    expect(naturalMonthChipCount(events, "2026-05", "sunday", 4)).toBe(2);
    expect(naturalMonthChipCount(events, "2026-05", "monday", 4)).toBe(1);
  });

  it("ignores malformed or inverted timestamps", () => {
    const events = [
      { start: "", end: "2026-12-07 10:00:00" },
      { start: "2026-12-08 10:00:00", end: "2026-12-07 10:00:00" },
      at("2026-12-09"),
    ];
    expect(naturalMonthChipCount(events, "2026-12", "monday", 4)).toBe(1);
  });

  it("never returns less than one even for a degenerate ceiling", () => {
    const events = [at("2026-12-07"), at("2026-12-07")];
    expect(naturalMonthChipCount(events, "2026-12", "monday", 0)).toBe(1);
    expect(naturalMonthChipCount(events, "2026-12", "monday", -3)).toBe(1);
    expect(naturalMonthChipCount(events, "2026-12", "monday", 2.9)).toBe(2);
  });
});
