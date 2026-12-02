/**
 * Keyboard navigation for the view gallery's card grid
 * (docs/dashboard-views.md §1.1).
 *
 * The grid is a roving-tabindex collection: one card body is a tab stop, and
 * arrow keys move between cards by their rendered column count. Pure so the
 * geometry (which changes with the auto-fill columns) is unit-tested rather
 * than discovered through the DOM.
 */

export const GALLERY_NAV_KEYS = [
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
] as const;

export type GalleryNavKey = (typeof GALLERY_NAV_KEYS)[number];

export function isGalleryNavKey(key: string): key is GalleryNavKey {
  return (GALLERY_NAV_KEYS as readonly string[]).includes(key);
}

/**
 * The card index a navigation key moves to, or null when the key is not a
 * navigation key, the grid is empty, or the move would leave the collection
 * (no wrapping — the APG grid convention).
 *
 * `columns` is the rendered column count (1..n); Up/Down jump a whole row.
 */
export function nextCardIndex(
  key: string,
  current: number,
  columns: number,
  count: number,
): number | null {
  if (!isGalleryNavKey(key) || count <= 0) {
    return null;
  }
  if (key === "Home") {
    return 0;
  }
  if (key === "End") {
    return count - 1;
  }
  if (current < 0 || current >= count) {
    return null;
  }
  const cols = Number.isFinite(columns) && columns >= 1 ? Math.floor(columns) : 1;
  switch (key) {
    case "ArrowLeft": {
      const next = current - 1;
      return next >= 0 ? next : null;
    }
    case "ArrowRight": {
      const next = current + 1;
      return next < count ? next : null;
    }
    case "ArrowUp": {
      const next = current - cols;
      return next >= 0 ? next : null;
    }
    case "ArrowDown": {
      const next = current + cols;
      return next < count ? next : null;
    }
    default:
      return null;
  }
}
