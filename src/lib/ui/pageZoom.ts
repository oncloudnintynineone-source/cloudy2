/**
 * Page zoom — the app's own magnification of the WHOLE document.
 *
 * Why this exists: the browser's page magnification is switched off app-wide
 * (`touch-action: pan-x pan-y` on `html`, docs/accessibility.md §1.8), and an
 * installed PWA has no browser menu to reach `+/−` from at all. So the profile
 * menu carries the control.
 *
 * The mechanism is the **viewport meta tag** — `initial-scale` is the browser's
 * own page zoom, so the layout viewport shrinks in CSS pixels and everything
 * downstream (media queries, `100dvh`, fixed header/footer, `innerWidth`, every
 * measurement in the app) keeps working untouched. The alternative, CSS `zoom`
 * on `<html>`, only pre-multiplies *used values* (css-viewport §4): the layout
 * viewport, media queries and `innerWidth` do not change, viewport units and
 * fixed-position offsets overshoot, and the page becomes a two-axis magnifier
 * that would need a correction pass through every JS-measured height.
 *
 * Two consequences of the mechanism are deliberate and recorded in
 * docs/accessibility.md §1.8:
 *   - only `initial-scale` is ever written — never `user-scalable=no` or
 *     `maximum-scale`, which the repo bans (ignored by iOS Safari, and a WCAG
 *     1.4.4 audit failure);
 *   - `width`/`height` are dropped while zoomed, because a specified `width`
 *     wins over `initial-scale` for the layout width and would turn the reflow
 *     zoom back into a pan-the-page magnifier.
 *
 * Desktop browsers ignore the viewport meta, so the level simply has no layout
 * effect there (native Ctrl/Cmd +/− still does).
 *
 * The helpers are pure (no DOM, no I/O) so the ladder and the meta-string
 * rewrite are unit-tested without a browser; the pre-paint copy of the rewrite
 * lives in pageZoomScript.ts and is kept honest against `viewportMetaContent`.
 */

/** Discrete page-zoom levels, smallest to largest. 1 = the browser default. */
export const PAGE_ZOOM_LEVELS = [0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2] as const;
export type PageZoom = (typeof PAGE_ZOOM_LEVELS)[number];

export const MIN_PAGE_ZOOM: PageZoom = PAGE_ZOOM_LEVELS[0];
export const MAX_PAGE_ZOOM: PageZoom = PAGE_ZOOM_LEVELS[PAGE_ZOOM_LEVELS.length - 1];

/** The unzoomed state: no meta rewrite at all. */
export const DEFAULT_PAGE_ZOOM: PageZoom = 1;

/**
 * Master switch for the whole feature. `false` hides the control from every
 * screen size and keeps every document at 100%: the profile-menu row is not
 * rendered, the pre-paint `<head>` script is not emitted, and the client
 * applier never touches a viewport meta. Un-parked in 1.468 after the applier
 * flakiness was fixed (docs/accessibility.md §1.8.2). Typed `boolean` rather
 * than the literal so the guarded code below is not narrowed away as
 * unreachable.
 */
export const PAGE_ZOOM_ENABLED: boolean = true;

/**
 * The viewport meta content Next renders from `export const viewport` in
 * `src/app/layout.tsx` today. Only a last-resort fallback: the pre-paint script
 * and the client hook both record the live content as the pristine base before
 * rewriting, so this is used only when no base was captured (a meta created by
 * the script itself because none existed yet).
 */
export const BASE_VIEWPORT_META =
  "width=device-width, initial-scale=1, viewport-fit=cover, color-scheme=light dark";

/**
 * Attribute the pre-paint script / client hook stamp on the viewport meta with
 * the pristine (unzoomed) content they replaced, so stepping back to 100%
 * restores exactly what the engine was given rather than a re-derivation.
 */
export const VIEWPORT_BASE_ATTR = "data-c2-base";

/**
 * Coerce an arbitrary decoded value (a remembered cookie `pageZoom`) into a
 * page-zoom level: a finite number snaps to the nearest level, anything else
 * (absent, non-numeric, non-finite) degrades to `null` so the caller falls back
 * to the default. A corrupted cookie must never break a render.
 */
export function clampPageZoom(raw: unknown): PageZoom | null {
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return null;
  }
  let best: PageZoom = MIN_PAGE_ZOOM;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const level of PAGE_ZOOM_LEVELS) {
    const distance = Math.abs(level - raw);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = level;
    }
  }
  return best;
}

/**
 * Move one step along the ladder. Clamped at both ends (the control stays
 * enabled but does nothing past the extremes, like the grid zoom pair), and
 * because 1 is a rung, stepping can never skip past the default.
 */
export function stepPageZoom(level: PageZoom, direction: 1 | -1): PageZoom {
  const index = PAGE_ZOOM_LEVELS.indexOf(level);
  if (index === -1) {
    return DEFAULT_PAGE_ZOOM;
  }
  const next = Math.min(PAGE_ZOOM_LEVELS.length - 1, Math.max(0, index + direction));
  return PAGE_ZOOM_LEVELS[next];
}

/** Read-out for the menu label: `1.25` → `"125%"`. */
export function pageZoomLabel(level: PageZoom): string {
  return `${Math.round(level * 100)}%`;
}

/**
 * The viewport meta content for a level, derived from the pristine (unzoomed)
 * content:
 *
 *   - 100% returns the base untouched, so the default document is byte-identical
 *     to a build without this feature;
 *   - any other level keeps every property it was given (order included),
 *     replaces `initial-scale` in place or appends it, and drops `width`/`height`
 *     (see the module note for why).
 *
 * An empty/absent base falls back to {@link BASE_VIEWPORT_META}.
 */
export function viewportMetaContent(level: PageZoom, baseContent: string | null | undefined): string {
  const base = typeof baseContent === "string" && baseContent.trim() !== ""
    ? baseContent
    : BASE_VIEWPORT_META;
  if (level === DEFAULT_PAGE_ZOOM) {
    return base;
  }
  const pairs: string[] = [];
  let replaced = false;
  for (const part of base.split(",")) {
    const entry = part.trim();
    if (entry === "") continue;
    const eq = entry.indexOf("=");
    const key = (eq === -1 ? entry : entry.slice(0, eq)).trim().toLowerCase();
    if (key === "width" || key === "height") continue;
    if (key === "initial-scale") {
      pairs.push(`initial-scale=${level}`);
      replaced = true;
      continue;
    }
    pairs.push(entry);
  }
  if (!replaced) {
    pairs.push(`initial-scale=${level}`);
  }
  return pairs.join(", ");
}

/**
 * What to write on a viewport meta to put it at `level`, or `null` when the meta
 * already says that and must not be touched at all.
 *
 * `live` is the node's current content; `recorded` is the pristine content an
 * earlier write saved on {@link VIEWPORT_BASE_ATTR} (null when this module has
 * never rewritten the node, in which case the live content is pristine by
 * definition). Returning null is what keeps a 100% document byte-identical to a
 * build without this feature — no rewrite, and no bookkeeping attribute added to
 * a React-owned node either.
 */
/**
 * Normalise a meta content that is already zoomed (it carries a non-1
 * `initial-scale`, and usually lost its `width` when it was zoomed) back to
 * its pristine form: `initial-scale` back to 1 and `width=device-width`
 * restored when absent. Used when no pristine base was ever recorded — a
 * meta that arrived already zoomed must never be recorded as its own base,
 * or stepping back to 100% would restore the zoom instead of removing it.
 */
export function normalizeZoomedBase(content: string): string {
  const pairs: string[] = [];
  let hasWidth = false;
  let sawScale = false;
  for (const part of content.split(",")) {
    const entry = part.trim();
    if (entry === "") continue;
    const eq = entry.indexOf("=");
    const key = (eq === -1 ? entry : entry.slice(0, eq)).trim().toLowerCase();
    if (key === "width" || key === "height") {
      hasWidth = true;
      pairs.push(entry);
      continue;
    }
    if (key === "initial-scale") {
      sawScale = true;
      pairs.push("initial-scale=1");
      continue;
    }
    pairs.push(entry);
  }
  if (!sawScale) pairs.push("initial-scale=1");
  if (!hasWidth) pairs.unshift("width=device-width");
  return pairs.join(", ");
}

/** Whether a meta content carries a non-1 `initial-scale` (i.e. is zoomed). */
export function isZoomedContent(content: string | null | undefined): boolean {
  if (typeof content !== "string" || content.trim() === "") return false;
  for (const part of content.split(",")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim().toLowerCase() === "initial-scale") {
      const value = Number(part.slice(eq + 1).trim());
      return Number.isFinite(value) && value !== DEFAULT_PAGE_ZOOM;
    }
  }
  return false;
}

export function viewportMetaWrite(
  level: PageZoom,
  live: string | null | undefined,
  recorded: string | null | undefined,
): string | null {
  const hasBase = typeof recorded === "string" && recorded !== "";
  if (level === DEFAULT_PAGE_ZOOM && !hasBase) {
    // No recorded base: a pristine live meta needs no write, but a live meta
    // that is already zoomed (no base was ever captured) must be normalised
    // back — otherwise resetting to 100% silently does nothing.
    if (!isZoomedContent(live)) return null;
    const next = normalizeZoomedBase(live ?? "");
    return next === (live ?? "") ? null : next;
  }
  const next = viewportMetaContent(level, hasBase ? recorded : (live ?? ""));
  return (live ?? "") === next ? null : next;
}
