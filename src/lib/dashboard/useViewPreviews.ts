"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { StoredViewPreview } from "./viewPreview";
import {
  deleteViewPreview,
  pruneViewPreviews,
  readViewPreviews,
  writeViewPreview,
} from "./viewPreviewStore";

/**
 * Client state for remembered view previews (docs/dashboard-views.md §1.1).
 *
 * - Hydrates the device store once at idle, so opening the gallery is
 *   synchronous in the common case (the map is already in memory).
 * - `remember` is write-through: the in-memory map updates immediately (the
 *   gallery's active card is always current) while the IndexedDB write is
 *   coalesced to one idle pass. A stale read can never overwrite a newer
 *   in-memory marker (compared by `savedAt`).
 * - `forget` drops one view's marker (the view was deleted); hydration prunes
 *   markers for tabs the account no longer has.
 */

export interface UseViewPreviewsResult {
  previews: ReadonlyMap<string, StoredViewPreview>;
  /** True once the device store's first read has settled (or failed). */
  hydrated: boolean;
  /** Record what the current view is showing (called once per settled visit). */
  remember: (preview: StoredViewPreview) => void;
  /** Drop one view's remembered preview (view deleted). */
  forget: (tabId: string) => void;
}

export function useViewPreviews(
  userId: string,
  validTabIds: readonly string[],
): UseViewPreviewsResult {
  const [previews, setPreviews] = useState<ReadonlyMap<string, StoredViewPreview>>(
    () => new Map(),
  );
  const [hydrated, setHydrated] = useState(false);
  const validIdsRef = useRef<readonly string[]>(validTabIds);
  const pendingRef = useRef(new Map<string, StoredViewPreview>());
  const scheduledRef = useRef(false);

  // Keep the prune target current without writing a ref during render.
  useEffect(() => {
    validIdsRef.current = validTabIds;
  }, [validTabIds]);

  const flush = useCallback(() => {
    scheduledRef.current = false;
    if (pendingRef.current.size === 0) return;
    const writes = [...pendingRef.current.values()];
    pendingRef.current.clear();
    for (const preview of writes) {
      void writeViewPreview(userId, preview);
    }
  }, [userId]);

  const schedule = useCallback(() => {
    if (scheduledRef.current) return;
    scheduledRef.current = true;
    if (typeof requestIdleCallback === "function") {
      requestIdleCallback(() => flush(), { timeout: 2000 });
    } else {
      window.setTimeout(() => flush(), 0);
    }
  }, [flush]);

  // Hydrate on mount (again if the account changes). The read runs at idle so
  // it never competes with the dashboard's first paint; a newer in-memory write
  // wins the merge. StrictMode's mount → cleanup → mount deliberately starts a
  // second read rather than latching "already hydrated": the first pass's
  // cancellation must not leave the gallery permanently on "Loading preview".
  useEffect(() => {
    let alive = true;
    const load = () => {
      void readViewPreviews(userId)
        .then((stored) => {
          if (!alive) return;
          setPreviews((current) => {
            const next = new Map(stored);
            for (const [tabId, marker] of current) {
              const persisted = next.get(tabId);
              if (!persisted || marker.savedAt >= persisted.savedAt) {
                next.set(tabId, marker);
              }
            }
            return next;
          });
          setHydrated(true);
          void pruneViewPreviews(userId, validIdsRef.current);
        })
        .catch(() => {
          if (alive) setHydrated(true);
        });
    };
    if (typeof requestIdleCallback === "function") {
      requestIdleCallback(load, { timeout: 2000 });
    } else {
      window.setTimeout(load, 0);
    }
    return () => {
      alive = false;
    };
  }, [userId]);

  // A route change can unmount before the idle write lands; flush the pending
  // markers synchronously (the IDB puts are fire-and-forget and survive).
  useEffect(() => {
    const pending = pendingRef.current;
    return () => {
      for (const preview of pending.values()) {
        void writeViewPreview(userId, preview);
      }
      pending.clear();
    };
  }, [userId]);

  const remember = useCallback(
    (preview: StoredViewPreview) => {
      setPreviews((current) => {
        const existing = current.get(preview.tabId);
        if (existing && existing.savedAt >= preview.savedAt) {
          return current;
        }
        const next = new Map(current);
        next.set(preview.tabId, preview);
        return next;
      });
      const queued = pendingRef.current.get(preview.tabId);
      if (!queued || queued.savedAt <= preview.savedAt) {
        pendingRef.current.set(preview.tabId, preview);
      }
      schedule();
    },
    [schedule],
  );

  const forget = useCallback(
    (tabId: string) => {
      setPreviews((current) => {
        if (!current.has(tabId)) return current;
        const next = new Map(current);
        next.delete(tabId);
        return next;
      });
      pendingRef.current.delete(tabId);
      void deleteViewPreview(userId, tabId);
    },
    [userId],
  );

  return { previews, hydrated, remember, forget };
}
