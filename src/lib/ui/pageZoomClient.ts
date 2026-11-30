"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

import {
  DEFAULT_PAGE_ZOOM,
  MAX_PAGE_ZOOM,
  MIN_PAGE_ZOOM,
  PAGE_ZOOM_ENABLED,
  VIEWPORT_BASE_ATTR,
  type PageZoom,
  clampPageZoom,
  stepPageZoom,
  viewportMetaWrite,
} from "./pageZoom";
import { readUiState, writeUiState } from "./uiStateClient";

/**
 * Client half of the page zoom (pageZoom.ts): read/write the remembered level
 * and keep the live document in step with it. The pre-paint copy of the rewrite
 * is pageZoomScript.ts; this module owns every change made *after* load.
 */

/** Dispatched on `window` after a level change, for anything that caches
 *  viewport-derived measurements. `event.detail.level` carries the new level. */
export const PAGE_ZOOM_CHANGED_EVENT = "cloudy2:page-zoom-changed";

/** The remembered level, or 100% when nothing is remembered (always 100% while
 *  the feature is parked — see {@link PAGE_ZOOM_ENABLED}). */
export function readPageZoom(): PageZoom {
  if (!PAGE_ZOOM_ENABLED) return DEFAULT_PAGE_ZOOM;
  return clampPageZoom(readUiState()?.pageZoom) ?? DEFAULT_PAGE_ZOOM;
}

/**
 * Point the document's viewport meta at a level.
 *
 * The `content` attribute is mutated **in place** and the node is never
 * detached: Next renders the viewport meta through its metadata API, and
 * detaching a React-metadata-owned node is the crash SystemBarSync exists to
 * avoid (see its comment on `theme-color`).
 *
 * Every viewport meta is rewritten, not just the first: the app document carries
 * two of them (the one Next streams plus the one React's metadata renderer
 * appends during hydration) and Blink lets the **last** win, so leaving a
 * pristine copy behind would silently undo the level. The pre-paint script
 * (pageZoomScript.ts) watches `<head>` for the same reason.
 *
 * What each node was originally given is recorded on {@link VIEWPORT_BASE_ATTR}
 * the first time it is rewritten, so stepping back to 100% restores exactly that
 * rather than a re-derivation — and a document already at 100% is left
 * completely untouched, bookkeeping attribute included.
 */
export function applyPageZoom(level: PageZoom): void {
  if (!PAGE_ZOOM_ENABLED) return;
  if (typeof document === "undefined") return;
  document.querySelectorAll<HTMLMetaElement>('meta[name="viewport"]').forEach((meta) => {
    const live = meta.getAttribute("content");
    const recorded = meta.getAttribute(VIEWPORT_BASE_ATTR);
    const next = viewportMetaWrite(level, live, recorded);
    if (next === null) return;
    if (recorded === null) meta.setAttribute(VIEWPORT_BASE_ATTR, live ?? "");
    meta.setAttribute("content", next);
  });
}

/** Persist the level and apply it to this document. */
export function setPageZoom(level: PageZoom): void {
  writeUiState({ pageZoom: level });
  applyPageZoom(level);
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(PAGE_ZOOM_CHANGED_EVENT, { detail: { level } }),
    );
  }
}

/**
 * The profile menu's control: the current level plus the three actions.
 *
 * The level is read after mount rather than during the first render — the
 * cookie only exists on the client, and the menu is server-rendered too, so a
 * render-time read would be a hydration mismatch. The menu is closed at that
 * point, so nothing visible flickers.
 */
export function usePageZoom(): {
  level: PageZoom;
  zoomIn: () => void;
  zoomOut: () => void;
  reset: () => void;
  canZoomIn: boolean;
  canZoomOut: boolean;
  isDefault: boolean;
} {
  const [level, setLevel] = useState<PageZoom>(DEFAULT_PAGE_ZOOM);
  const current = useRef<PageZoom>(DEFAULT_PAGE_ZOOM);

  useEffect(() => {
    current.current = readPageZoom();
    setLevel(current.current);
  }, []);

  const commit = useCallback((next: PageZoom) => {
    if (next === current.current) return;
    current.current = next;
    setLevel(next);
    setPageZoom(next);
  }, []);

  return {
    level,
    zoomIn: useCallback(() => commit(stepPageZoom(current.current, 1)), [commit]),
    zoomOut: useCallback(() => commit(stepPageZoom(current.current, -1)), [commit]),
    reset: useCallback(() => commit(DEFAULT_PAGE_ZOOM), [commit]),
    canZoomIn: level < MAX_PAGE_ZOOM,
    canZoomOut: level > MIN_PAGE_ZOOM,
    isDefault: level === DEFAULT_PAGE_ZOOM,
  };
}

/**
 * Re-assert the remembered level on every navigation. Next re-renders the head
 * metadata on soft navigation, which can hand back a pristine viewport meta and
 * silently undo the zoom; this is the cheap idempotent guard (a no-op when the
 * meta already says what the cookie says).
 *
 * While the feature is parked it does the opposite: a level an older build left
 * in the cookie is **forgotten** here, once. The launch shell and the offline
 * page are static documents that apply the cookie before any bundle exists, so
 * leaving 150% behind would keep painting them zoomed on every cold start with
 * no control left to undo it.
 */
export function usePageZoomMeta(): void {
  const pathname = usePathname();
  useEffect(() => {
    if (!PAGE_ZOOM_ENABLED) {
      const remembered = readUiState()?.pageZoom;
      if (remembered !== undefined && remembered !== DEFAULT_PAGE_ZOOM) {
        writeUiState({ pageZoom: DEFAULT_PAGE_ZOOM });
      }
      return;
    }
    applyPageZoom(readPageZoom());
  }, [pathname]);
}
