import { describe, expect, it } from "vitest";

import { resolveWheelPan, type WheelPanInput } from "@/lib/ui/wheelPan";

/** A 1000px-wide rail showing 400px, scrolled to the start unless overridden. */
const base = (over: Partial<WheelPanInput> = {}): WheelPanInput => ({
  deltaX: 0,
  deltaY: 100,
  deltaMode: 0,
  ctrlKey: false,
  metaKey: false,
  scrollLeft: 0,
  scrollWidth: 1000,
  clientWidth: 400,
  ...over,
});

describe("resolveWheelPan", () => {
  it("pans by a vertical pixel delta", () => {
    expect(resolveWheelPan(base())).toBe(100);
    expect(resolveWheelPan(base({ scrollLeft: 300 }))).toBe(400);
  });

  it("pans backwards on a negative delta", () => {
    expect(resolveWheelPan(base({ scrollLeft: 300, deltaY: -120 }))).toBe(180);
  });

  it("leaves the browser alone when nothing is clipped", () => {
    expect(resolveWheelPan(base({ scrollWidth: 400 }))).toBeNull();
    // Sub-pixel remainder only: still nothing to reveal.
    expect(resolveWheelPan(base({ scrollWidth: 401 }))).toBeNull();
  });

  it("leaves zoom gestures alone", () => {
    expect(resolveWheelPan(base({ ctrlKey: true }))).toBeNull();
    expect(resolveWheelPan(base({ metaKey: true }))).toBeNull();
  });

  it("leaves a horizontal-dominant wheel to the browser (native trackpad pan)", () => {
    expect(resolveWheelPan(base({ deltaX: 80, deltaY: 10 }))).toBeNull();
    // Equal magnitudes count as horizontal: the browser's own shift+wheel mapping.
    expect(resolveWheelPan(base({ deltaX: 40, deltaY: 40 }))).toBeNull();
    // No movement at all is not ours either.
    expect(resolveWheelPan(base({ deltaX: 0, deltaY: 0 }))).toBeNull();
  });

  it("scales line and page deltas to pixels", () => {
    expect(resolveWheelPan(base({ deltaMode: 1, deltaY: 3 }))).toBe(48);
    expect(resolveWheelPan(base({ deltaMode: 2, deltaY: 1 }))).toBe(400);
  });

  it("clamps to the scroll range", () => {
    expect(resolveWheelPan(base({ scrollLeft: 580, deltaY: 200 }))).toBe(600);
    expect(resolveWheelPan(base({ scrollLeft: 20, deltaY: -200 }))).toBe(0);
  });

  it("hands the event back at the extreme it asks for, so the page scrolls", () => {
    // Parked at the right end, wheeling further right.
    expect(resolveWheelPan(base({ scrollLeft: 600 }))).toBeNull();
    // Parked at the left end, wheeling further left.
    expect(resolveWheelPan(base({ scrollLeft: 0, deltaY: -100 }))).toBeNull();
  });
});
