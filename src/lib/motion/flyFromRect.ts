import type { Rect, ViewportSize } from "./origin";

/**
 * Geometry for the view gallery's "card expands into the view" fly layer
 * (docs/dashboard-views.md §1.1).
 *
 * The layer starts at the selected card's measured rect and scales uniformly
 * about its own centre until it covers the viewport, then fades. Uniform cover
 * (the larger of the two axis ratios) avoids the stretched/letterboxed look a
 * non-uniform scale would give the card's 3:2 preview. Pure, so the transform
 * math is testable without a DOM.
 */

export interface FlyTransform {
  /** Translation of the card centre onto the viewport centre, in px. */
  dx: number;
  dy: number;
  /** Uniform scale that makes the rect cover the viewport. */
  scale: number;
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * The transform that takes `rect` (already positioned at its viewport
 * coordinates) to a full-viewport cover. Returns null when the rect or the
 * viewport is unusable — callers then skip the fly entirely.
 */
export function flyFromRect(rect: Rect | null, viewport: ViewportSize): FlyTransform | null {
  if (
    rect === null ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height) ||
    rect.width <= 0 ||
    rect.height <= 0 ||
    !Number.isFinite(viewport.w) ||
    !Number.isFinite(viewport.h) ||
    viewport.w <= 0 ||
    viewport.h <= 0
  ) {
    return null;
  }
  const scale = Math.max(viewport.w / rect.width, viewport.h / rect.height, 1);
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  return {
    dx: round(viewport.w / 2 - centerX),
    dy: round(viewport.h / 2 - centerY),
    scale: round(scale),
  };
}

/** The CSS transform for a fly transform's end state (start is identity). */
export function flyTransformCss(value: FlyTransform): string {
  return `translate(${value.dx}px, ${value.dy}px) scale(${value.scale})`;
}
