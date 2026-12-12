import { describe, expect, it } from "vitest";

import { centreOffset } from "./scrollCentre";

describe("centreOffset", () => {
  it("puts a mid-page target at the viewport centre", () => {
    // Target centre at 1000, 800px viewport, 2000px of scrollable range.
    expect(centreOffset(1000, 800, 2000)).toBe(600);
  });

  it("clamps a target near the top to the page start", () => {
    expect(centreOffset(120, 800, 2000)).toBe(0);
    expect(centreOffset(0, 800, 2000)).toBe(0);
  });

  it("clamps a target near the end to the maximum scroll", () => {
    expect(centreOffset(2900, 800, 2000)).toBe(2000);
    expect(centreOffset(1000, 800, 600)).toBe(600);
  });

  it("does not scroll a page that already fits", () => {
    expect(centreOffset(400, 800, 0)).toBe(0);
    expect(centreOffset(400, 800, -50)).toBe(0);
  });

  it("treats non-finite input as no scroll", () => {
    expect(centreOffset(Number.NaN, 800, 1000)).toBe(0);
    expect(centreOffset(500, Number.POSITIVE_INFINITY, 1000)).toBe(0);
    expect(centreOffset(500, 800, Number.NaN)).toBe(0);
  });

  it("is exact at the boundary of the two clamps", () => {
    // Centre target == half the viewport -> scroll 0; == max + half -> max.
    expect(centreOffset(400, 800, 1000)).toBe(0);
    expect(centreOffset(1400, 800, 1000)).toBe(1000);
  });
});
