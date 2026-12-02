import { describe, expect, it } from "vitest";

import { flyFromRect, flyTransformCss } from "./flyFromRect";

const VIEWPORT = { w: 1000, h: 800 };

describe("flyFromRect", () => {
  it("covers the viewport uniformly and centres the card", () => {
    const result = flyFromRect({ left: 300, top: 200, width: 200, height: 150 }, VIEWPORT);
    expect(result).not.toBeNull();
    // The larger ratio (800 / 150 = 5.33) wins over 1000 / 200 = 5.
    expect(result?.scale).toBe(5.333);
    // The card's centre (400, 275) moves to the viewport centre (500, 400).
    expect(result?.dx).toBe(100);
    expect(result?.dy).toBe(125);
  });

  it("translates an off-centre card onto the viewport centre", () => {
    const result = flyFromRect({ left: 0, top: 0, width: 100, height: 100 }, VIEWPORT);
    expect(result?.scale).toBe(10);
    expect(result?.dx).toBe(450);
    expect(result?.dy).toBe(350);
  });

  it("never scales down below identity", () => {
    const result = flyFromRect({ left: 0, top: 0, width: 2000, height: 1600 }, VIEWPORT);
    expect(result?.scale).toBe(1);
    expect(result?.dx).toBe(-500);
    expect(result?.dy).toBe(-400);
  });

  it("returns null for a missing or unusable rect/viewport", () => {
    expect(flyFromRect(null, VIEWPORT)).toBeNull();
    expect(flyFromRect({ left: 0, top: 0, width: 0, height: 10 }, VIEWPORT)).toBeNull();
    expect(flyFromRect({ left: 0, top: 0, width: 10, height: 10 }, { w: 0, h: 0 })).toBeNull();
    expect(flyFromRect({ left: 0, top: 0, width: Number.NaN, height: 10 }, VIEWPORT)).toBeNull();
  });

  it("formats the CSS transform", () => {
    expect(flyTransformCss({ dx: 10, dy: -4, scale: 2 })).toBe(
      "translate(10px, -4px) scale(2)",
    );
  });
});
