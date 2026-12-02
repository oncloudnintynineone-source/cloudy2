import { describe, expect, it } from "vitest";

import { GALLERY_NAV_KEYS, isGalleryNavKey, nextCardIndex } from "./viewGalleryNav";

describe("isGalleryNavKey", () => {
  it("accepts only the six collection-navigation keys", () => {
    for (const key of GALLERY_NAV_KEYS) {
      expect(isGalleryNavKey(key)).toBe(true);
    }
    for (const key of ["Enter", " ", "Tab", "Escape", "a"]) {
      expect(isGalleryNavKey(key)).toBe(false);
    }
  });
});

describe("nextCardIndex — horizontal", () => {
  const count = 7;

  it("moves one card left/right and stops at the edges", () => {
    expect(nextCardIndex("ArrowRight", 0, 3, count)).toBe(1);
    expect(nextCardIndex("ArrowLeft", 3, 3, count)).toBe(2);
    expect(nextCardIndex("ArrowLeft", 0, 3, count)).toBeNull();
    expect(nextCardIndex("ArrowRight", 6, 3, count)).toBeNull();
  });

  it("Home and End jump to the collection edges", () => {
    expect(nextCardIndex("Home", 4, 3, count)).toBe(0);
    expect(nextCardIndex("End", 2, 3, count)).toBe(6);
  });
});

describe("nextCardIndex — rows", () => {
  it("moves a whole rendered row up/down", () => {
    expect(nextCardIndex("ArrowDown", 1, 3, 7)).toBe(4);
    expect(nextCardIndex("ArrowUp", 4, 3, 7)).toBe(1);
    expect(nextCardIndex("ArrowUp", 1, 3, 7)).toBeNull();
    expect(nextCardIndex("ArrowDown", 5, 3, 7)).toBeNull();
  });

  it("uses the one-column layout as a linear list", () => {
    expect(nextCardIndex("ArrowDown", 2, 1, 7)).toBe(3);
    expect(nextCardIndex("ArrowUp", 2, 1, 7)).toBe(1);
  });

  it("treats a missing/invalid column count as one column", () => {
    expect(nextCardIndex("ArrowDown", 2, 0, 7)).toBe(3);
    expect(nextCardIndex("ArrowDown", 2, Number.NaN, 7)).toBe(3);
  });
});

describe("nextCardIndex — guards", () => {
  it("returns null for non-navigation keys, empty grids and stale indices", () => {
    expect(nextCardIndex("Enter", 0, 3, 7)).toBeNull();
    expect(nextCardIndex("ArrowRight", 0, 3, 0)).toBeNull();
    expect(nextCardIndex("ArrowRight", -1, 3, 7)).toBeNull();
    expect(nextCardIndex("ArrowRight", 7, 3, 7)).toBeNull();
  });
});
