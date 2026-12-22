"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";

import {
  DEFAULT_PAGE_ZOOM,
  MAX_PAGE_ZOOM,
  MIN_PAGE_ZOOM,
  PAGE_ZOOM_ENABLED,
  VIEWPORT_BASE_ATTR,
  isZoomedContent,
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

/** The remembered level, or 100% when nothing is remembered (always 100%
 *  while the feature is disabled — see {@link PAGE_ZOOM_ENABLED}). */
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
    // Only a pristine live meta may be recorded as the base. Recording a
    // zoomed one (or an empty string for a meta with no content yet) would
    // make stepping back to 100% restore the zoom instead of removing it.
    if (!recorded && live && !isZoomedContent(live)) {
      meta.setAttribute(VIEWPORT_BASE_ATTR, live);
    }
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
  // The meta may now say the right level while the layout viewport still
  // shows the old one (soft navigation re-streams head metadata; some
  // engines only re-read the meta at a navigation). Verify the visual scale
  // and, only if it did not follow, reload once so the pre-paint script
  // applies the persisted level before first paint.
  void verifyVisualScale(level);
}

/** Client-side touch capability (SSR has no viewport, so the server snapshot
 *  is false and the row appears after hydration on touch devices). */
export function useIsTouchCapable(): boolean {
  return useSyncExternalStore(
    (onStoreChange) => {
      const mq = window.matchMedia("(pointer: coarse)");
      mq.addEventListener("change", onStoreChange);
      return () => mq.removeEventListener("change", onStoreChange);
    },
    () => window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0,
    () => false,
  );
}

/** Touch-capable devices are the ones a viewport meta can actually zoom. */
export function isTouchCapable(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  return window.matchMedia?.("(pointer: coarse)").matches === true || navigator.maxTouchPoints > 0;
}

/** Does the live visual viewport match `level`? Desktop browsers ignore the
 *  viewport meta, so there is nothing to verify there. */
function visualScaleMatches(level: PageZoom): boolean {
  if (!isTouchCapable() || typeof window === "undefined" || !window.visualViewport) return true;
  const scale = window.visualViewport.scale;
  return Math.abs(scale - level) < 0.02;
}

const ZOOM_RELOAD_GUARD_KEY = "cloudy2.zoom-reload-for";

function readReloadGuard(): string | null {
  try {
    return window.sessionStorage.getItem(ZOOM_RELOAD_GUARD_KEY);
  } catch {
    return null;
  }
}

function writeReloadGuard(value: string | null): void {
  try {
    if (value === null) window.sessionStorage.removeItem(ZOOM_RELOAD_GUARD_KEY);
    else window.sessionStorage.setItem(ZOOM_RELOAD_GUARD_KEY, value);
  } catch {}
}

/** After two frames, reload once if the visual scale did not follow the
 *  remembered level. Guarded per level in sessionStorage so a stubborn
 *  engine cannot loop: after one reload for a level, stop trying it. */
export async function verifyVisualScale(level: PageZoom): Promise<void> {
  if (!PAGE_ZOOM_ENABLED || typeof window === "undefined") return;
  if (!isTouchCapable()) return;
  await new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
  if (visualScaleMatches(level)) {
    writeReloadGuard(null);
    return;
  }
  if (readReloadGuard() === String(level)) {
    writeReloadGuard(null);
    return;
  }
  writeReloadGuard(String(level));
  window.location.reload();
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
 * Re-assert the remembered level on every navigation, and whenever `<head>`
 * gains or replaces a viewport meta. Next re-renders head metadata on soft
 * navigation, which can hand back a pristine viewport meta and silently undo
 * the zoom — and the browser may keep the old layout viewport even after the
 * meta is corrected, so the visual scale is verified after each re-assert
 * (see `verifyVisualScale`). The observer covers metas that land after the
 * pathname effect ran (hydration, late head re-renders); the head script's
 * own observer only covers the pre-hydration window.
 */
export function usePageZoomMeta(): void {
  const pathname = usePathname();
  useEffect(() => {
    if (!PAGE_ZOOM_ENABLED) return;
    const level = readPageZoom();
    applyPageZoom(level);
    void verifyVisualScale(level);
  }, [pathname]);

  useEffect(() => {
    if (!PAGE_ZOOM_ENABLED || typeof document === "undefined" || !document.head) return;
    const observer = new MutationObserver((records) => {
      const touchedViewportMeta = records.some((record) =>
        [...record.addedNodes, ...record.removedNodes].some(
          (node) =>
            node instanceof Element &&
            (node.matches?.('meta[name="viewport"]') ||
              node.querySelector?.('meta[name="viewport"]')),
        ),
      );
      if (!touchedViewportMeta) return;
      const level = readPageZoom();
      applyPageZoom(level);
      void verifyVisualScale(level);
    });
    observer.observe(document.head, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
}
