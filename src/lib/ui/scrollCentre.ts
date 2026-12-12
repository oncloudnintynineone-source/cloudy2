/**
 * Scroll target that puts a point at the viewport's vertical centre.
 *
 * Used by the mobile Month grid: below `lg` it document-scrolls, and opening
 * today's month should land on today rather than the top of the month
 * (`docs/dashboard-views.md` §1.8.2). The clamp is what makes "as much as
 * possible" honest — a target in the first or last rendered week can only be
 * scrolled as close to centre as the page physically allows, and a grid that
 * already fits leaves the page where it is.
 *
 * Pure so the clamping is unit-tested without a DOM.
 */
export function centreOffset(
  targetCentreY: number,
  viewportHeight: number,
  maxScrollTop: number,
): number {
  if (
    !Number.isFinite(targetCentreY) ||
    !Number.isFinite(viewportHeight) ||
    !Number.isFinite(maxScrollTop)
  ) {
    return 0;
  }
  const max = Math.max(0, maxScrollTop);
  return Math.min(max, Math.max(0, targetCentreY - viewportHeight / 2));
}
