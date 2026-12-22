import { describe, expect, it } from "vitest";

import {
  BASE_VIEWPORT_META,
  MAX_PAGE_ZOOM,
  MIN_PAGE_ZOOM,
  PAGE_ZOOM_LEVELS,
  clampPageZoom,
  isZoomedContent,
  normalizeZoomedBase,
  pageZoomLabel,
  stepPageZoom,
  viewportMetaContent,
  viewportMetaWrite,
} from "./pageZoom";

describe("clampPageZoom", () => {
  it("passes a known level through unchanged", () => {
    for (const level of PAGE_ZOOM_LEVELS) {
      expect(clampPageZoom(level)).toBe(level);
    }
  });

  it("snaps an arbitrary finite number to the nearest level", () => {
    expect(clampPageZoom(1.02)).toBe(1);
    expect(clampPageZoom(1.14)).toBe(1.1);
    expect(clampPageZoom(1.4)).toBe(1.5);
    expect(clampPageZoom(0.5)).toBe(MIN_PAGE_ZOOM);
    expect(clampPageZoom(99)).toBe(MAX_PAGE_ZOOM);
  });

  it("degrades anything non-numeric to null so the caller defaults", () => {
    expect(clampPageZoom(undefined)).toBeNull();
    expect(clampPageZoom(null)).toBeNull();
    expect(clampPageZoom("1.5")).toBeNull();
    expect(clampPageZoom(Number.NaN)).toBeNull();
    expect(clampPageZoom(Number.POSITIVE_INFINITY)).toBeNull();
    expect(clampPageZoom({})).toBeNull();
  });
});

describe("stepPageZoom", () => {
  it("walks the ladder in both directions", () => {
    expect(stepPageZoom(1, 1)).toBe(1.1);
    expect(stepPageZoom(1.1, -1)).toBe(1);
    expect(stepPageZoom(1.25, 1)).toBe(1.5);
    expect(stepPageZoom(1.5, -1)).toBe(1.25);
  });

  it("clamps at both ends instead of wrapping", () => {
    expect(stepPageZoom(MIN_PAGE_ZOOM, -1)).toBe(MIN_PAGE_ZOOM);
    expect(stepPageZoom(MAX_PAGE_ZOOM, 1)).toBe(MAX_PAGE_ZOOM);
  });

  it("can always step back to the default", () => {
    for (const level of PAGE_ZOOM_LEVELS) {
      let current = level;
      let guard = 0;
      while (current !== 1 && guard++ < PAGE_ZOOM_LEVELS.length) {
        current = stepPageZoom(current, current > 1 ? -1 : 1);
      }
      expect(current).toBe(1);
    }
  });

  it("falls back to the default for an unknown level", () => {
    expect(stepPageZoom(1.3 as (typeof PAGE_ZOOM_LEVELS)[number], 1)).toBe(1);
  });
});

describe("pageZoomLabel", () => {
  it("prints whole-number percentages for every rung", () => {
    expect(pageZoomLabel(1)).toBe("100%");
    expect(pageZoomLabel(1.25)).toBe("125%");
    expect(pageZoomLabel(1.1)).toBe("110%");
    expect(pageZoomLabel(0.8)).toBe("80%");
    expect(pageZoomLabel(2)).toBe("200%");
  });
});

describe("viewportMetaContent", () => {
  const base = BASE_VIEWPORT_META;

  it("returns the base untouched at 100%", () => {
    expect(viewportMetaContent(1, base)).toBe(base);
  });

  it("drops width/height and sets initial-scale when zoomed", () => {
    expect(viewportMetaContent(1.5, base)).toBe(
      "initial-scale=1.5, viewport-fit=cover, color-scheme=light dark",
    );
  });

  it("replaces an existing initial-scale in place, keeping the property order", () => {
    expect(
      viewportMetaContent(1.25, "initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content"),
    ).toBe("initial-scale=1.25, viewport-fit=cover, interactive-widget=resizes-content");
  });

  it("appends initial-scale when the base carries none", () => {
    expect(viewportMetaContent(2, "width=device-width, viewport-fit=cover")).toBe(
      "viewport-fit=cover, initial-scale=2",
    );
  });

  it("preserves properties it does not understand", () => {
    expect(viewportMetaContent(1.1, "width=device-width, target-densitydpi=device-dpi")).toBe(
      "target-densitydpi=device-dpi, initial-scale=1.1",
    );
  });

  it("never emits a scaling restriction", () => {
    for (const level of PAGE_ZOOM_LEVELS) {
      const content = viewportMetaContent(level, base);
      expect(content).not.toContain("user-scalable");
      expect(content).not.toContain("maximum-scale");
      expect(content).not.toContain("minimum-scale");
    }
  });

  it("falls back to the documented base for an empty or absent base", () => {
    expect(viewportMetaContent(1, "")).toBe(BASE_VIEWPORT_META);
    expect(viewportMetaContent(1.5, undefined)).toBe(
      "initial-scale=1.5, viewport-fit=cover, color-scheme=light dark",
    );
  });

  it("writes the level verbatim, without float artifacts", () => {
    for (const level of PAGE_ZOOM_LEVELS) {
      expect(viewportMetaContent(level, base)).toContain(`initial-scale=${String(level)}`);
    }
  });
});

describe("normalizeZoomedBase / isZoomedContent", () => {
  it("restores initial-scale=1 and width=device-width on a zoomed meta", () => {
    expect(normalizeZoomedBase("initial-scale=1.75, viewport-fit=cover")).toBe(
      "width=device-width, initial-scale=1, viewport-fit=cover",
    );
    expect(normalizeZoomedBase("initial-scale=2, width=device-width, viewport-fit=cover")).toBe(
      "initial-scale=1, width=device-width, viewport-fit=cover",
    );
  });

  it("detects a non-1 initial-scale only", () => {
    expect(isZoomedContent("initial-scale=1.5, viewport-fit=cover")).toBe(true);
    expect(isZoomedContent("width=device-width, initial-scale=1")).toBe(false);
    expect(isZoomedContent("width=device-width")).toBe(false);
    expect(isZoomedContent(null)).toBe(false);
    expect(isZoomedContent("")).toBe(false);
  });
});

describe("viewportMetaWrite", () => {
  const base = "width=device-width, initial-scale=1, viewport-fit=cover";
  const zoomed = viewportMetaContent(1.5, base);

  it("writes nothing at 100% when nothing was recorded", () => {
    // The whole point: a default document keeps the bytes Next emitted, and no
    // bookkeeping attribute is hung on a React-owned node to get there.
    expect(viewportMetaWrite(1, base, null)).toBeNull();
    expect(viewportMetaWrite(1, "", null)).toBeNull();
  });

  it("restores the recorded base when stepping back to 100%", () => {
    expect(viewportMetaWrite(1, zoomed, base)).toBe(base);
  });

  it("treats the live content as pristine until a base is recorded", () => {
    expect(viewportMetaWrite(1.5, base, null)).toBe(zoomed);
  });

  it("restores 100% from an already-zoomed live meta with no recorded base", () => {
    // Regression: a meta that arrived zoomed with no data-c2-base used to
    // make the reset a permanent no-op.
    expect(viewportMetaWrite(1, "initial-scale=1.75, viewport-fit=cover", null)).toBe(
      "width=device-width, initial-scale=1, viewport-fit=cover",
    );
    expect(viewportMetaWrite(1, "initial-scale=1.5, width=device-width", null)).toBe(
      "initial-scale=1, width=device-width",
    );
    expect(viewportMetaWrite(1, "initial-scale=1, viewport-fit=cover", null)).toBeNull();
  });

  it("writes nothing when the meta already carries the level", () => {
    expect(viewportMetaWrite(1.5, zoomed, base)).toBeNull();
    for (const level of PAGE_ZOOM_LEVELS) {
      expect(viewportMetaWrite(level, viewportMetaContent(level, base), base)).toBeNull();
    }
  });

  it("re-derives from the recorded base, never from the zoomed content", () => {
    // A meta already at 150% stepping to 110% must not stack scales.
    expect(viewportMetaWrite(1.1, zoomed, base)).toBe(viewportMetaContent(1.1, base));
  });
});
