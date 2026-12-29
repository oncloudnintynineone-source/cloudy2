"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { IconCloudOff } from "@tabler/icons-react";

import { EmptyState } from "@/components/EmptyState";
import { useReportActivity } from "@/components/ActivityBar";
import { withTimeout } from "@/lib/async";
import { ApiError, isAbortError, isUnauthorized, postJson } from "@/lib/api/client";
import { isColdLaunchActive } from "@/lib/loading/coldLaunch";
import { useLoadingIndicator } from "@/lib/loading/loadingIndicator";
import type { LoadDashboardDataResult, PreloadDashboardTabsResult } from "@/lib/dashboard/actions";
import type { CalendarEvent } from "@/lib/events/queries";
import {
  clearDashboardSnapshots,
  readDashboardSnapshot,
  readDashboardSnapshotIndex,
  readDashboardSnapshots,
  writeDashboardSnapshot,
  writeDashboardSnapshots,
} from "@/lib/dashboard/localStore";
import {
  DASHBOARD_SNAPSHOT_VERSION,
  assembleDashboardSnapshot,
  capSnapshotMap,
  dashboardRequestKey,
  isRefreshNonceFresh,
  mergeDeltaIntoSnapshot,
  patchSnapshotTab,
  pickColdPaintKey,
  preloadAnchors,
  requiredMonths,
  sharedFromSnapshot,
  tabLoadStates,
  type DashboardSnapshotRecord,
} from "@/lib/dashboard/snapshot";
import {
  candidateKeyForUrl,
  classifyDashboardFetch,
  equivalentTab,
  periodPreviewMatchesUrl,
  periodPreviewRevertDelayMs,
  pickColdPaintRecord,
  previewRevertDelayMs,
  resolveDashboardNavigation,
  shouldAdoptLateRead,
  type PeriodPreview,
} from "@/lib/dashboard/navigation";
import { isUuid } from "@/lib/uuid";
import { dashboardBootSignature } from "@/lib/dashboard/prefetch";
import { takeDashboardBoot } from "@/lib/dashboard/boot";
import { mark } from "@/lib/perf/marks";
import { canPreloadTabs, canWarmRoutes } from "@/lib/pwa/warmup";
import { resolveActiveTab, type DashboardViewTab } from "@/lib/dashboardViews/views";
import { PREFS_CHANGED_EVENT } from "@/lib/ui/prefsChanged";
import type { MonthZoom } from "@/lib/ui/monthZoom";
import type { SlotZoom } from "@/lib/ui/slotZoom";

import { DashboardDataProvider, DashboardTabStatusProvider } from "./DashboardDataContext";
import { DashboardView } from "./DashboardView";
import { DashboardShellSkeleton } from "./DashboardShellSkeleton";
import { preloadRendererKind, readLastRendererKind, rememberRendererKind } from "./rendererPreload";

interface DashboardScreenProps {
  userId: string;
  initialZoom: SlotZoom;
  /** Week (Grid) column-width zoom, seeded from the device cookie. */
  initialGridWeekColZoom: SlotZoom;
  /** Week (Grid) slot-height zoom, seeded from the device cookie. */
  initialGridWeekRowZoom: SlotZoom;
  /** Week (D) day-column zoom, seeded from the device cookie. */
  initialWeekMatrixZoom: SlotZoom;
  initialMonthZoom: MonthZoom;
  /** The device cookie's remembered anchor month, used to pick the cold paint. */
  initialMonth: string | null;
}

/**
 * Upper bound on the first-load dashboard read. A cold backend can legitimately
 * take several seconds, but a request that never settles must not leave the
 * full-area skeleton on screen forever — past this the client stops waiting and
 * (when nothing is cached to fall back on) shows a retryable error instead. When
 * a record is held the grid shows its retry panel for that context; the request
 * itself is not cancelled, so a read that lands afterwards is still applied when
 * it answers the URL (`adoptLateRead`).
 */
const DASHBOARD_LOAD_TIMEOUT_MS = 20_000;

/**
 * Fold a burst of context changes (a held month chevron, a rapid tab + date
 * step) into one read. The read itself is abortable, but only the last tap's
 * context should ever reach the server.
 */
const CONTEXT_FETCH_DEBOUNCE_MS = 120;

/** The lean deep-link target read's response. */
type DeepLinkResult = { ok: true; event: CalendarEvent | null } | { ok: false; error: string };

function inputFromParams(params: URLSearchParams, sharedKey: string | null) {
  return {
    view: params.get("view"),
    month: params.get("month"),
    date: params.get("date"),
    refresh: params.get("refresh"),
    sharedKey,
  };
}

/**
 * The Calendar route's client data layer (docs/pwa-offline.md).
 *
 * On mount it hydrates a per-account map of previously loaded contexts and
 * paints the newest one instantly, then revalidates against the server in the
 * background and swaps the fresh data in place — no skeleton, no remount, no
 * scroll/selection loss. Switching to a context that's already cached paints it
 * immediately (no skeleton) and revalidates only when the cached record is older
 * than `WARM_SNAPSHOT_FRESH_MS`. A mutation clears the cache and re-reads. A
 * failed revalidation keeps the cached render (offline reads keep working).
 */
export function DashboardScreen({
  userId,
  initialZoom,
  initialGridWeekColZoom,
  initialGridWeekRowZoom,
  initialWeekMatrixZoom,
  initialMonthZoom,
  initialMonth,
}: DashboardScreenProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  // The latest URL params, read by the fetch without re-triggering it on
  // one-shot param changes (edit/event/refresh are not data-bearing). Synced in
  // an effect declared before the fetch effects, so it updates first.
  const paramsRef = useRef(searchParams);
  useEffect(() => {
    paramsRef.current = searchParams;
  }, [searchParams]);

  const [record, setRecord] = useState<DashboardSnapshotRecord | null>(null);
  // The latest *freshly verified* record, read by the fetch-decision effect
  // without re-triggering it when the record changes (a completed fetch must
  // not schedule another).
  const recordRef = useRef(record);
  useEffect(() => {
    recordRef.current = record;
    if (record) mark("c2:dashboard:snapshot-paint");
  }, [record]);

  // Device-local warm contexts, keyed by request key. Hydrated from IndexedDB on
  // mount and updated on every successful read; a revisit paints from here
  // instantly instead of showing the skeleton.
  const [warmRecords, setWarmRecordsRaw] = useState<Map<string, DashboardSnapshotRecord>>(
    () => new Map(),
  );
  // Every write goes through the same LRU cap as the on-disk store so the
  // in-memory map can't grow past the tab count (each record is a full
  // snapshot). See capSnapshotMap.
  const setWarmRecords = useCallback(
    (
      updater:
        | Map<string, DashboardSnapshotRecord>
        | ((prev: Map<string, DashboardSnapshotRecord>) => Map<string, DashboardSnapshotRecord>),
    ) => {
      setWarmRecordsRaw((prev) =>
        capSnapshotMap(typeof updater === "function" ? updater(prev) : updater),
      );
    },
    [],
  );
  const warmRecordsRef = useRef(warmRecords);
  useEffect(() => {
    warmRecordsRef.current = warmRecords;
  }, [warmRecords]);

  // Turn a load response into a full record. A delta-only response (the client
  // sent a `sharedKey` the server confirmed) reassembles from the held record's
  // shared half; without any held record there is nothing to merge against, so
  // it is dropped — the caller already painted the cached view and the next
  // keyless read returns the full response. Records the issued key only when a
  // record is actually produced, so a dropped delta never poisons later reads.
  const materializeLoadResult = useCallback(
    (result: LoadDashboardDataResult): DashboardSnapshotRecord | null => {
      if (!result.ok) return null;
      if ("record" in result) {
        sharedKeyRef.current = result.sharedKey;
        return result.record;
      }
      const base = recordRef.current ?? warmRecordsRef.current.values().next().value ?? null;
      if (!base) return null;
      sharedKeyRef.current = result.sharedKey;
      return {
        ...mergeDeltaIntoSnapshot(base, result.delta),
        savedAt: Date.now(),
        context: result.context,
      };
    },
    [],
  );

  // Whether the displayed record came from the device cache or a fresh server
  // read. A cached record is shown through a context-changing revalidation
  // (instant paint, update in place); only once we're on fresh data does a
  // context change read as a navigation and show the grid skeleton.
  const [source, setSource] = useState<"cache" | "fresh">("fresh");
  const [busy, setBusy] = useState(false);
  // Whether a *reported* refresh (post-mutation, view CRUD, inactivity) is in
  // flight. Unlike `busy`, a navigation/filter-apply read does not set it, so
  // the global activity bar covers only refreshes with no in-page skeleton —
  // view loads are carried by the grid skeleton + the active tab's loading bar.
  const [refreshing, setRefreshing] = useState(false);
  // The latest busy flag, read by the fetch-decision effect so an equivalent-tab
  // local swap never races an in-flight read (see the effect below).
  const busyRef = useRef(busy);
  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);
  // The candidate request key whose read last failed. Surfaced (only while the
  // URL still names that exact context) as the grid's retryable failure, so a
  // failed read never repaints the previously loaded tab/period (see
  // `resolveDashboardNavigation`). Cleared by any read that answers it.
  const [failedContextKey, setFailedContextKey] = useState<string | null>(null);
  // True when a read failed while nothing was cached to fall back on, so the
  // screen shows a retryable error instead of an endless skeleton.
  const [loadFailed, setLoadFailed] = useState(false);
  const requestIdRef = useRef(0);
  // The `sharedKey` of the shared config the last full (or delta) response
  // confirmed, sent back on later reads so the server can suppress the shared
  // half. Stays null until a server response lands — an IndexedDB-hydrated
  // record carries no key, so its first revalidation fetches the full shared
  // half once and then keyed reads take over.
  const sharedKeyRef = useRef<string | null>(null);
  const hasFreshRef = useRef(false);
  const lastRefreshRef = useRef<string | null>(null);
  // In-flight reads, aborted when a newer context supersedes them. These are
  // plain route-handler fetches precisely so they can be cancelled — a server
  // action cannot be, and a backlog of them used to stall the calendar.
  const loadAbortRef = useRef<AbortController | null>(null);
  const adjacentAbortRef = useRef<AbortController | null>(null);
  const deepLinkAbortRef = useRef<AbortController | null>(null);
  const contextFetchTimerRef = useRef<number | null>(null);
  const speculativeRef = useRef<{
    key: string;
    controller: AbortController;
    promise: Promise<LoadDashboardDataResult>;
  } | null>(null);
  const prefetchGenerationRef = useRef(0);
  const activeLoadKeyRef = useRef<string | null>(null);
  const bootAdoptedRef = useRef(false);
  useEffect(() => {
    mark("c2:dashboard:screen-mount");
    const kind = readLastRendererKind() ?? "month";
    if (canWarmRoutes()) {
      void preloadRendererKind(kind);
    }
    return () => {
      loadAbortRef.current?.abort();
      adjacentAbortRef.current?.abort();
      deepLinkAbortRef.current?.abort();
      prefetchGenerationRef.current += 1;
      speculativeRef.current?.controller.abort();
      if (contextFetchTimerRef.current !== null) {
        window.clearTimeout(contextFetchTimerRef.current);
      }
    };
  }, []);
  useEffect(() => {
    const kind = record?.data.activeView.kind;
    if (!kind) return;
    rememberRendererKind(kind);
    if (canWarmRoutes()) {
      void preloadRendererKind(kind);
    }
  }, [record?.data.activeView.kind]);
  // Warm-up bookkeeping: a generation counter bumped by any mutation/force
  // refresh so an in-flight adjacent-period warm can't repopulate the warm cache
  // after it was cleared. A tab never fetches its data speculatively; it loads
  // only on tap, and the active tab's periods warm through the adjacent preload.
  const preloadGenerationRef = useRef(0);

  // Optimistic active tab: set on tap (via the data context) so the displayed
  // context can move before the URL navigation commits — a warm tab paints
  // instantly instead of waiting on the RSC round-trip that updates
  // `useSearchParams`. Cleared when the URL catches up (see the sync below), or
  // when the router transition ends without the URL matching.
  const [previewView, setPreviewView] = useState<string | null>(null);
  // Optimistic period step (a month/agenda data navigation): the tapped
  // period paints its warm snapshot in the same commit as the cross-slide, so a
  // preloaded adjacent month never flashes the skeleton
  // (docs/loading-transitions.md §1.14.1). Cleared when the URL catches up (or
  // reverted when the transition ends without it).
  const [previewPeriod, setPreviewPeriod] = useState<PeriodPreview | null>(null);
  // Whether `DashboardView` is currently running a dashboard router transition.
  // The preview may legitimately lead the URL while this is true.
  const navigationPendingRef = useRef(false);
  const [navigationPending, setNavigationPending] = useState(false);
  const reportNavigationPending = useCallback((pending: boolean) => {
    if (navigationPendingRef.current === pending) return;
    navigationPendingRef.current = pending;
    setNavigationPending(pending);
  }, []);

  const view = searchParams.get("view");
  const month = searchParams.get("month");
  const date = searchParams.get("date");

  const editParam = searchParams.get("edit");
  const eventParam = searchParams.get("event");
  const initialEditEventId = editParam && isUuid(editParam) ? editParam : null;
  const initialDetailEventId = eventParam && isUuid(eventParam) ? eventParam : null;

  // The dashboard navigation module owns the display/fetch decision (the
  // candidate request key, warm-record choice, URL-first tab, coverage/skeleton).
  // The screen is a thin adapter over it (src/lib/dashboard/navigation.ts).
  // Deep links no longer bypass the warm cache: their target resolves
  // independently below, so a warm grid can paint without a round-trip.
  const navigation = useMemo(
    () =>
      resolveDashboardNavigation({
        record,
        warmRecords,
        previewView,
        previewPeriod,
        url: { view, month, date },
        failedKey: failedContextKey,
      }),
    [record, warmRecords, previewView, previewPeriod, view, month, date, failedContextKey],
  );
  const candidateKey = navigation.candidateKey;
  const isNavigating = navigation.isNavigating;
  const urlKey = `${view ?? ""}|${month ?? ""}|${date ?? ""}`;
  const refreshParam = searchParams.get("refresh");

  // Once the URL catches up to the optimistic tap the preview has served its
  // purpose — drop it so the URL is authoritative again (render-phase "adjust
  // state during render", the codebase's derived-state pattern).
  if (previewView !== null && view === previewView) {
    setPreviewView(null);
  }
  // Same rule for the optimistic period: once the URL names the previewed
  // period, the URL is authoritative again.
  if (previewPeriod !== null && periodPreviewMatchesUrl(previewPeriod, { month, date })) {
    setPreviewPeriod(null);
  }
  // Revert rule: a tap whose navigation never lands must not strand the
  // displayed view away from the URL, or a later action (which builds its href
  // from `searchParams`) would snap back to the URL's tab. While a router
  // transition is pending, the optimistic tab may legitimately lead the URL;
  // once it ends without the URL catching up, clear immediately.
  useEffect(() => {
    const delay = previewRevertDelayMs({
      previewView,
      urlView: view,
      navigationPending,
    });
    if (delay === null) return;

    const timer = window.setTimeout(() => setPreviewView(null), delay);
    return () => window.clearTimeout(timer);
  }, [previewView, view, navigationPending]);
  // The period preview's revert rule (a failed month/agenda-edge navigation must
  // not strand the grid on a period the URL never adopted).
  useEffect(() => {
    const delay = periodPreviewRevertDelayMs({
      previewPeriod,
      urlMonth: month,
      urlDate: date,
      navigationPending,
    });
    if (delay === null) return;

    const timer = window.setTimeout(() => setPreviewPeriod(null), delay);
    return () => window.clearTimeout(timer);
  }, [previewPeriod, month, date, navigationPending]);

  useReportActivity(refreshing, "dashboard:refresh");

  // Paint a read that answered, and remember it for the warm cache + next cold
  // open. Shared by the awaited read and by a read that lands after its ceiling.
  const applyFreshResult = useCallback(
    (record: DashboardSnapshotRecord) => {
      hasFreshRef.current = true;
      setSource("fresh");
      setFailedContextKey(null);
      setLoadFailed(false);
      setRecord(record);
      setWarmRecords((current) => {
        const next = new Map(current);
        next.set(record.context.requestKey, record);
        return next;
      });
      void writeDashboardSnapshot(userId, record.data, record.context);
    },
    [userId, setWarmRecords],
  );

  // The load ceiling stops the *waiting*, not the request (`withTimeout` has
  // nothing to cancel), so on a slow-but-alive connection the read for the
  // context the user is still looking at can land seconds after we gave up on
  // it. Adopting it is what stops a timed-out month from staying broken until the
  // next navigation; `shouldAdoptLateRead` keeps that honest — newest read, ok,
  // and still answering the URL. Anything else is only worth caching, never
  // painting: displaying a read for a period the user has since left is exactly
  // the "the calendar jumped on me" report.
  const adoptLateRead = useCallback(
    (result: LoadDashboardDataResult, requestId: number) => {
      const materialized = materializeLoadResult(result);
      if (!materialized) return;
      const params = paramsRef.current;
      const candidateKey = candidateKeyForUrl(recordRef.current, {
        view: params.get("view"),
        month: params.get("month"),
        date: params.get("date"),
      });
      const recordKey = materialized.context.requestKey;
      if (
        shouldAdoptLateRead({
          superseded: requestId !== requestIdRef.current,
          ok: true,
          recordKey,
          candidateKey,
        })
      ) {
        mark("c2:dashboard:fetch-late-adopt");
        applyFreshResult(materialized);
        return;
      }
      if (candidateKey === recordKey) return;
      setWarmRecords((warm) =>
        warm.has(recordKey) ? warm : new Map(warm).set(recordKey, materialized),
      );
      void writeDashboardSnapshot(userId, materialized.data, materialized.context);
    },
    [applyFreshResult, materializeLoadResult, setWarmRecords, userId],
  );

  const fetchFresh = useCallback(
    async (overrideParams?: URLSearchParams) => {
      const requestId = ++requestIdRef.current;
      // Yield first: an effect must not call setState synchronously, and this
      // fetch is always kicked off from an effect or an event handler.
      await Promise.resolve();
      setBusy(true);
      // The params this read answers: normally the committed URL, but a
      // definition change (a view's kind edited in place) passes the target URL
      // the navigation is about to push, so the fetch carries the new period
      // instead of racing the not-yet-committed address.
      const params = overrideParams ?? paramsRef.current;
      // The context this read answers, so a failure is attributed to exactly it:
      // the presentation surfaces the retry affordance for that period and keeps
      // the URL's own period on screen (docs/loading-transitions.md §1.9.3).
      const attemptedKey = candidateKeyForUrl(recordRef.current, {
        view: params.get("view"),
        month: params.get("month"),
        date: params.get("date"),
      });
      activeLoadKeyRef.current = attemptedKey;
      const bootSignature = dashboardBootSignature({
        view: params.get("view"),
        month: params.get("month"),
        date: params.get("date"),
        refresh: params.get("refresh"),
      });
      const boot =
        !bootAdoptedRef.current && !hasFreshRef.current
          ? takeDashboardBoot(userId, bootSignature, Date.now())
          : null;
      if (boot) {
        bootAdoptedRef.current = true;
      }

      // Supersede any in-flight read: the previous month/tab context is no
      // longer what the URL asks for, and leaving it to finish would make the
      // newer read wait on the old one.
      const speculative = speculativeRef.current;
      const previousController = loadAbortRef.current;
      previousController?.abort();
      if (speculative && speculative.controller === previousController) {
        speculativeRef.current = null;
      }
      const adoptSpeculative =
        speculative !== null &&
        speculative.controller !== previousController &&
        speculative.key === attemptedKey;
      if (speculative && !adoptSpeculative) {
        speculative.controller.abort();
        speculativeRef.current = null;
      }
      if (adoptSpeculative) {
        speculativeRef.current = null;
      }
      const controller =
        adoptSpeculative && speculative ? speculative.controller : new AbortController();
      loadAbortRef.current = controller;
      if (boot) {
        controller.signal.addEventListener("abort", boot.abort, { once: true });
      }
      mark("c2:dashboard:fetch-start");
      try {
        let result: LoadDashboardDataResult | null = null;
        if (boot) {
          const response = await withTimeout(boot.promise, DASHBOARD_LOAD_TIMEOUT_MS);
          if (response) {
            if (response.status === 401) {
              throw new ApiError(401, "Unauthorized");
            }
            if (typeof response.data !== "object" || response.data === null) {
              throw new ApiError(response.status, "Request failed");
            }
            result = response.data as LoadDashboardDataResult;
          }
        }

        if (result === null && adoptSpeculative && speculative) {
          try {
            result = await withTimeout(speculative.promise, DASHBOARD_LOAD_TIMEOUT_MS);
          } catch (error) {
            if (requestId !== requestIdRef.current || isAbortError(error)) throw error;
            result = null;
          }
        }

        if (result === null && requestId === requestIdRef.current) {
          const pending = postJson<LoadDashboardDataResult>(
            "/api/dashboard/load",
            inputFromParams(params, sharedKeyRef.current),
            { signal: controller.signal, priority: "high" },
          );
          // Keep listening past the ceiling: the request itself keeps running, so
          // a read that arrives after this leg gave up can still fix the period on
          // screen. `abandoned` is set only once this leg has truly given up, so
          // the awaited path below stays the single applier on the normal path.
          let abandoned = false;
          void pending.then(
            (late) => {
              if (abandoned) adoptLateRead(late, requestId);
            },
            () => {},
          );
          try {
            result = await withTimeout(pending, DASHBOARD_LOAD_TIMEOUT_MS);
          } catch (error) {
            abandoned = true;
            throw error;
          }
        }
        if (result === null || requestId !== requestIdRef.current) return;
        mark("c2:dashboard:fetch-end");
        const materialized = materializeLoadResult(result);
        if (materialized) {
          applyFreshResult(materialized);
        } else if (result.ok) {
          // Delta-only answer with no held record to merge against: keep the
          // cached view; the next keyless read returns the full response.
        } else {
          mark("c2:dashboard:fetch-failed");
          setFailedContextKey(attemptedKey);
          if (recordRef.current === null) setLoadFailed(true);
        }
        // A failed read keeps the cached snapshot on screen (offline reads work),
        // but it no longer *repaints* an older period under the current URL: the
        // grid shows its retryable failure for that context, and `OfflineBanner`
        // stays the global signal.
      } catch (error) {
        if (isUnauthorized(error)) {
          // The session expired mid-read: the next authenticated page would
          // redirect anyway, so leave the stale (cached) view and go to login.
          router.replace("/login");
          return;
        }
        // An aborted read was superseded by a newer context — not a failure.
        if (isAbortError(error)) return;
        // Network/session failures: keep the cached render.
        if (requestId === requestIdRef.current) {
          mark("c2:dashboard:fetch-failed");
          setFailedContextKey(attemptedKey);
          if (recordRef.current === null) setLoadFailed(true);
        }
      } finally {
        if (loadAbortRef.current === controller) {
          loadAbortRef.current = null;
        }
        if (requestId === requestIdRef.current) {
          activeLoadKeyRef.current = null;
          setBusy(false);
        }
      }
    },
    [userId, router, applyFreshResult, adoptLateRead, materializeLoadResult],
  );

  // Retry the first read after the retryable error screen (no cached data to
  // fall back on). Clearing the flag flips the screen back to the skeleton.
  const retryInitialLoad = useCallback(() => {
    setLoadFailed(false);
    void fetchFresh();
  }, [fetchFresh]);

  // Retry the read for the context the URL names while a cached snapshot is
  // already on screen (the grid's own retry action). This deliberately calls the
  // read directly instead of going through `classifyDashboardFetch`: a warm entry
  // for that key must not make the retry a no-op, since a warm entry is exactly
  // what a stale/superseded read can leave behind. Clearing the failed key flips
  // the grid back to its skeleton, which is the loading signal.
  const retryContextLoad = useCallback(() => {
    setFailedContextKey(null);
    void fetchFresh();
  }, [fetchFresh]);

  const prefetchContext = useCallback(
    (target: { view: string; month: string; date: string | null }) => {
      const current = recordRef.current;
      if (!current) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      if (!canWarmRoutes()) return;
      const tab = current.data.tabs.find((candidate) => candidate.id === target.view);
      if (!tab) return;
      const date = target.date ?? current.context.date;
      const month = target.date ? target.date.slice(0, 7) : (target.month ?? current.context.month);
      const key = dashboardRequestKey({
        viewId: tab.id,
        months: requiredMonths(tab.kind, month, date, current.data.weekStartsOn),
      });
      if (warmRecordsRef.current.has(key)) return;
      if (speculativeRef.current?.key === key) return;
      if (activeLoadKeyRef.current === key) return;
      // The held record already answers this exact context (an in-month day move,
      // a re-tap of the period on screen): a warm-up here would be a pure extra
      // read. Same for a data-equivalent tab, whose events are already rendered —
      // the local swap in `classifyDashboardFetch` answers that tap with no read.
      if (key === current.context.requestKey) return;
      if (equivalentTab(current, target.view, target.month, target.date)) return;
      speculativeRef.current?.controller.abort();
      const controller = new AbortController();
      const generation = prefetchGenerationRef.current;
      const promise = postJson<LoadDashboardDataResult>(
        "/api/dashboard/load",
        { view: tab.id, month, date: target.date, refresh: null, sharedKey: sharedKeyRef.current },
        { signal: controller.signal, priority: "low" },
      );
      speculativeRef.current = { key, controller, promise };
      promise
        .then((result) => {
          if (speculativeRef.current?.controller === controller) speculativeRef.current = null;
          if (generation !== prefetchGenerationRef.current) return;
          const materialized = materializeLoadResult(result);
          if (!materialized) return;
          const recordKey = materialized.context.requestKey;
          setWarmRecords((entries) => {
            if (entries.has(recordKey)) return entries;
            const next = new Map(entries);
            next.set(recordKey, materialized);
            return next;
          });
          void writeDashboardSnapshot(userId, materialized.data, materialized.context);
        })
        .catch(() => {
          if (speculativeRef.current?.controller === controller) speculativeRef.current = null;
        });
    },
    [materializeLoadResult, setWarmRecords, userId],
  );

  // Publish an optimistic period preview only when the device already holds the
  // target context (docs/loading-transitions.md §1.14.1). A cold target shows
  // the grid skeleton regardless, so setting the preview would only add a
  // synchronous DashboardScreen render to the step without painting data.
  const previewPeriodIfWarm = useCallback((period: PeriodPreview) => {
    const current = recordRef.current;
    if (!current) return;
    const tab =
      resolveActiveTab(
        paramsRef.current.get("view"),
        current.data.activeView.id,
        current.data.tabs,
      ) ?? current.data.activeView;
    const date = period.date ?? current.context.date;
    const key = dashboardRequestKey({
      viewId: tab.id,
      months: requiredMonths(tab.kind, period.month, date, current.data.weekStartsOn),
    });
    if (warmRecordsRef.current.has(key)) {
      setPreviewPeriod(period);
    }
  }, []);

  // Tabs are deliberately NOT preloaded as a strip (docs/pwa-offline.md §1.18):
  // warming every tab at the anchor shipped the union of all their calendars ×
  // months on every launch, which is exactly the Neon egress this app has to
  // stay under (docs/neon-usage.md). A tab now loads only when it is tapped (its
  // own `/api/dashboard/load`); hovering it warms only its renderer chunk and
  // route URL, never its data. Lazy tabs read solid — `tabStatus` has no
  // not-loaded state, only the active read's spinner.

  // Hydrate the warm cache and paint a stored context as soon as it is read: the
  // cached context for the anchor the load names (URL params, then the device
  // cookie) on the resolved tab. A fresh server response always wins if it lands
  // first. A force-refresh reload clears the cache instead of painting it.
  useEffect(() => {
    let alive = true;
    let idleHandle: number | null = null;
    const paintOptions = () => ({
      urlView: paramsRef.current.get("view"),
      urlMonth: paramsRef.current.get("month"),
      urlDate: paramsRef.current.get("date"),
      rememberedMonth: initialMonth,
    });
    const overlay = (cached: readonly DashboardSnapshotRecord[]) => {
      if (cached.length === 0) return;
      setWarmRecords((current) => {
        const next = new Map(cached.map((entry) => [entry.context.requestKey, entry]));
        for (const [key, value] of current) {
          next.set(key, value);
        }
        return next;
      });
    };
    const paint = (record: DashboardSnapshotRecord) => {
      if (hasFreshRef.current) return;
      setSource("cache");
      setRecord(record);
    };
    const hydrateRemaining = () => {
      void readDashboardSnapshots(userId).then((cached) => {
        if (!alive) return;
        overlay(cached);
      });
    };
    const scheduleHydrate = () => {
      if (typeof requestIdleCallback === "function") {
        idleHandle = requestIdleCallback(hydrateRemaining, { timeout: 2000 });
      } else {
        idleHandle = window.setTimeout(hydrateRemaining, 0);
      }
    };

    void (async () => {
      if (isRefreshNonceFresh(paramsRef.current.get("refresh"), Date.now())) {
        void clearDashboardSnapshots(userId);
        return;
      }

      const index = await readDashboardSnapshotIndex(userId);
      if (!alive) return;
      if (index) {
        const key = pickColdPaintKey(index, paintOptions());
        if (key) {
          const record = await readDashboardSnapshot(userId, key);
          if (!alive) return;
          if (record && record.context.requestKey === key) {
            overlay([record]);
            paint(record);
            scheduleHydrate();
            return;
          }
        }
      }

      const cached = await readDashboardSnapshots(userId);
      if (!alive) return;
      overlay(cached);
      if (hasFreshRef.current || cached.length === 0) return;
      const coldPaint = pickColdPaintRecord(cached, paintOptions());
      if (!coldPaint) return;
      paint(coldPaint);
    })();

    return () => {
      alive = false;
      if (idleHandle !== null) {
        if (typeof cancelIdleCallback === "function") {
          cancelIdleCallback(idleHandle);
        } else {
          window.clearTimeout(idleHandle);
        }
      }
    };
  }, [userId, setWarmRecords, initialMonth]);

  // Fetch only when the URL asks for data the held record doesn't already
  // cover (mount, tab switch, month-set change) — never for an in-month day
  // move. A previously loaded context within the freshness window is served
  // from the warm cache without a read. A fresh `?refresh=` nonce is handled
  // separately so it also forces a read when only the nonce changed.
  useEffect(() => {
    if (isRefreshNonceFresh(paramsRef.current.get("refresh"), Date.now())) return;
    const action = classifyDashboardFetch({
      record: recordRef.current,
      warmRecords: warmRecordsRef.current,
      // The optimistic tap drives the decision too, so a not-yet-warm tab
      // fetches immediately on tap instead of waiting for the URL to commit.
      url: {
        view: previewView ?? paramsRef.current.get("view"),
        month: previewPeriod?.month ?? paramsRef.current.get("month"),
        date: previewPeriod ? previewPeriod.date : paramsRef.current.get("date"),
      },
      previewPending: previewView !== null || previewPeriod !== null,
      hasFresh: hasFreshRef.current,
      busy: busyRef.current,
      now: Date.now(),
    });
    if (action.kind === "skip") return;
    if (action.kind === "swap") {
      const patched = action.record;
      // Yield first: an effect must not call setState synchronously (same
      // pattern as `fetchFresh`).
      void Promise.resolve().then(() => {
        setRecord(patched);
        setWarmRecords((map) => {
          const next = new Map(map);
          next.set(action.key, patched);
          return next;
        });
        void writeDashboardSnapshot(userId, patched.data, patched.context);
      });
      return;
    }
    // The first read (nothing cached to paint) stays immediate; later context
    // changes are coalesced so a held month chevron or a rapid tab/date burst
    // issues one read instead of one per tap. `fetchFresh` also aborts the
    // previous request, so only the last context reaches the server.
    if (recordRef.current === null) {
      void fetchFresh();
      return;
    }
    if (contextFetchTimerRef.current !== null) {
      window.clearTimeout(contextFetchTimerRef.current);
    }
    contextFetchTimerRef.current = window.setTimeout(() => {
      contextFetchTimerRef.current = null;
      void fetchFresh();
    }, CONTEXT_FETCH_DEBOUNCE_MS);
    return () => {
      if (contextFetchTimerRef.current !== null) {
        window.clearTimeout(contextFetchTimerRef.current);
        contextFetchTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlKey, previewView, previewPeriod]);

  // A fresh `?refresh=` nonce (header Force refresh reload, or the inactivity
  // refresh's soft navigation) forces a read even though the data key is
  // unchanged. It also drops the warm cache so the read can't be shadowed.
  useEffect(() => {
    if (!refreshParam || lastRefreshRef.current === refreshParam) return;
    lastRefreshRef.current = refreshParam;
    if (isRefreshNonceFresh(refreshParam, Date.now())) {
      // Yield first: an effect must not call setState synchronously (same
      // pattern as `fetchFresh`).
      void Promise.resolve().then(() => {
        preloadGenerationRef.current += 1;
        prefetchGenerationRef.current += 1;
        speculativeRef.current?.controller.abort();
        speculativeRef.current = null;
        adjacentAbortRef.current?.abort();
        setWarmRecords(new Map());
        void clearDashboardSnapshots(userId);
        void fetchFresh();
      });
    }
  }, [refreshParam, fetchFresh, userId, setWarmRecords]);

  // Warm the active tab's neighbouring periods after the context is fresh and
  // idle, so a month step paints from the device cache instead of sliding a
  // skeleton in (docs/loading-transitions.md §1.14.1). Only the active tab is
  // warmed — every other tab loads only on tap, so the strip never ships the
  // union of every tab's calendars × months (docs/neon-usage.md). The full pass
  // is deliberately gone; `scope: "all"` on the preload route is the explicit
  // rollback.
  const adjacentWarmRef = useRef<string | null>(null);
  // The displayed (URL-first) tab/period — never the held record's, which lags a
  // tab switch to a warm tab (the record isn't swapped in that case).
  const adjacentTabId = navigation.activeView?.id ?? null;
  const adjacentTabKind = navigation.activeView?.kind ?? null;
  const adjacentMonth = navigation.month;
  const adjacentDate = navigation.date;
  const adjacentKey = navigation.candidateKey;
  const weekStartsOn = record?.data.weekStartsOn ?? "monday";
  useEffect(() => {
    if (!record || !adjacentTabId || !adjacentTabKind || !adjacentMonth) return;
    if (source !== "fresh" || busy) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    if (!canPreloadTabs()) return;
    const anchors = preloadAnchors({ month: adjacentMonth, date: adjacentDate }).filter(
      (anchor) => anchor.month !== adjacentMonth,
    );
    const keys = anchors.map((anchor) =>
      dashboardRequestKey({
        viewId: adjacentTabId,
        months: requiredMonths(adjacentTabKind, anchor.month, anchor.date, weekStartsOn),
      }),
    );
    const warm = warmRecordsRef.current;
    if (keys.every((key) => key === adjacentKey || warm.has(key))) {
      return;
    }
    const signature = `${adjacentTabId}|${adjacentMonth}|${adjacentDate}`;
    if (adjacentWarmRef.current === signature) return;
    const generation = preloadGenerationRef.current;
    const run = () => {
      if (preloadGenerationRef.current !== generation) return;
      adjacentWarmRef.current = signature;
      adjacentAbortRef.current?.abort();
      const controller = new AbortController();
      adjacentAbortRef.current = controller;
      void postJson<PreloadDashboardTabsResult>(
        "/api/dashboard/preload",
        {
          view: adjacentTabId,
          month: adjacentMonth,
          date: adjacentDate,
          adjacentOnly: true,
          sharedKey: sharedKeyRef.current,
        },
        { signal: controller.signal, priority: "low" },
      )
        .then((result) => {
          if (preloadGenerationRef.current !== generation) return;
          if (!result.ok || result.records.length === 0) return;
          sharedKeyRef.current = result.sharedKey;
          // `shared: null` means the server confirmed the client already holds
          // this shared config — reassemble from the held record (this effect
          // only runs once a record is on screen).
          const shared = result.shared ?? (record ? sharedFromSnapshot(record.data) : null);
          if (!shared) return;
          const records: DashboardSnapshotRecord[] = result.records.map((entry) => ({
            version: DASHBOARD_SNAPSHOT_VERSION,
            savedAt: Date.now(),
            context: entry.context,
            data: assembleDashboardSnapshot(shared, entry.delta),
          }));
          setWarmRecords((current) => {
            const next = new Map(current);
            for (const entry of records) {
              next.set(entry.context.requestKey, entry);
            }
            return next;
          });
          void writeDashboardSnapshots(
            userId,
            records.map((entry) => ({ data: entry.data, context: entry.context })),
          );
        })
        .catch(() => {
          // Best-effort: an aborted/offline/failed warm leaves the target to
          // fetch on tap (or slide its skeleton in).
        })
        .finally(() => {
          if (adjacentAbortRef.current === controller) adjacentAbortRef.current = null;
        });
    };
    const handle =
      typeof requestIdleCallback === "function"
        ? requestIdleCallback(run, { timeout: 2000 })
        : window.setTimeout(run, 0);
    return () => {
      if (typeof cancelIdleCallback === "function") {
        cancelIdleCallback(handle);
      } else {
        window.clearTimeout(handle);
      }
    };
  }, [
    record,
    source,
    busy,
    warmRecords,
    setWarmRecords,
    userId,
    adjacentTabId,
    adjacentTabKind,
    adjacentMonth,
    adjacentDate,
    adjacentKey,
    weekStartsOn,
  ]);

  // Post-mutation / filter-change refresh: drop every cached context (the write
  // may affect any of them), then re-read the current one. `report: false`
  // (filter apply) skips the global activity bar — that read is a view load,
  // carried by the active tab's loading bar instead. An
  // optional `params` override carries the target URL for a definition change
  // whose navigation hasn't committed yet (see `switchTab`).
  const revalidate = useCallback(
    (options?: { report?: boolean; params?: URLSearchParams }) => {
      preloadGenerationRef.current += 1;
      prefetchGenerationRef.current += 1;
      speculativeRef.current?.controller.abort();
      speculativeRef.current = null;
      // Discard an in-flight adjacent-period warm and any intent fetch: the
      // user is waiting on this read, and both would land with pre-mutation data.
      adjacentAbortRef.current?.abort();
      setWarmRecords(new Map());
      const report = options?.report !== false;
      if (report) setRefreshing(true);
      void (async () => {
        try {
          await clearDashboardSnapshots(userId);
          await fetchFresh(options?.params);
        } finally {
          if (report) setRefreshing(false);
        }
      })();
    },
    [fetchFresh, userId, setWarmRecords],
  );

  // Account preference saved (today: week start, docs/ui-ux-improvements.md
  // D5): the dialog has already cleared the device snapshots and bumped the
  // server value, so a plain revalidate re-reads the active context with the
  // new week start and every grid rebuilds from the fresh record — no document
  // reload, no lost scroll or drafts. On other routes no listener exists, and
  // the cleared snapshots make the next dashboard visit re-read anyway.
  useEffect(() => {
    const onPrefsChanged = () => revalidate();
    window.addEventListener(PREFS_CHANGED_EVENT, onPrefsChanged);
    return () => window.removeEventListener(PREFS_CHANGED_EVENT, onPrefsChanged);
  }, [revalidate]);

  // Optimistic View edit (rename / kind change from Manage views): patch the
  // held snapshot's tab definition in place so the strip and the manage list
  // repaint immediately, then the caller's `revalidate()` reconciles against the
  // server. A no-op for a tab the held record doesn't know.
  const applyViewTab = useCallback(
    (tab: DashboardViewTab) => {
      const current = recordRef.current;
      if (!current) return;
      const patched = patchSnapshotTab(current, tab);
      if (patched === current) return;
      setRecord(patched);
      void writeDashboardSnapshot(userId, patched.data, patched.context);
    },
    [userId],
  );

  // Per-tab loading status (docs/loading-transitions.md §1.13.2): fresh (solid)
  // / loading (a sweeping amber bar). Only the active tab's own read lights a
  // bar; a tab the user has not tapped is never fetched and reads solid — there
  // is deliberately no "not-loaded" grey (lazy tabs are the normal state).
  const activeLoading = useLoadingIndicator(busy, { delayMs: 0, minHoldMs: 1000 });

  // Per-tab status for the tab strip (docs/loading-transitions.md §1.13.2).
  // The active tab is the only one that can be loading; every other tab is
  // `fresh` (solid) whether or not its data has ever been fetched.
  const tabStatus = useMemo(() => {
    if (!record) return {};
    const tabs = record.data.tabs;
    const activeId = navigation.activeView?.id ?? record.data.activeView.id;
    const loadingKeys = new Set<string>();
    if (activeLoading) {
      const activeTab = tabs.find((tab) => tab.id === activeId) ?? record.data.activeView;
      loadingKeys.add(
        dashboardRequestKey({
          viewId: activeTab.id,
          months: requiredMonths(
            activeTab.kind,
            record.context.month,
            record.context.date,
            record.data.weekStartsOn,
          ),
        }),
      );
    }

    return tabLoadStates({
      tabs,
      month: record.context.month,
      date: record.context.date,
      weekStartsOn: record.data.weekStartsOn,
      loadingKeys,
    });
  }, [record, activeLoading, navigation.activeView?.id]);

  const context = useMemo(
    () => ({
      revalidate,
      // Coverage-based, not tied to the router transition or `busy`: it stays
      // true from the instant the URL context changes until the held data
      // answers it (or the fetch fails), so the grid skeleton can't flash or gap
      // around the data fetch.
      isNavigating,
      setPreviewView,
      previewPeriodIfWarm,
      reportNavigationPending,
      applyViewTab,
      prefetchContext,
    }),
    [
      revalidate,
      isNavigating,
      setPreviewView,
      previewPeriodIfWarm,
      reportNavigationPending,
      applyViewTab,
      prefetchContext,
    ],
  );

  // A `?event=`/`?edit=` link resolves its target independently of the grid and
  // the snapshot: the lean route-handler read touches only the target's own
  // months and runs genuinely in parallel with the dashboard load (both are
  // plain fetches, not serialized server actions), so the details modal never
  // waits for — or races — the one-shot URL strip.
  const deepLinkId = initialEditEventId ?? initialDetailEventId;
  const deepLinkCalendarId = searchParams.get("_eventCal");
  const deepLinkRequestKey = deepLinkId
    ? `${deepLinkId}|${date ?? ""}|${deepLinkCalendarId ?? ""}|${view ?? ""}`
    : null;
  // The latest request, read by the effect without re-triggering it when the
  // held record changes.
  const deepLinkRequestRef = useRef({
    date,
    calendarId: deepLinkCalendarId,
    view,
  });
  useEffect(() => {
    deepLinkRequestRef.current = {
      date,
      calendarId: deepLinkCalendarId,
      view,
    };
  }, [date, deepLinkCalendarId, view]);

  const [deepLinkTarget, setDeepLinkTarget] = useState<CalendarEvent | null>(null);
  // The link whose independent read has settled (resolved, missing, failed, or
  // timed out). `DashboardView` holds its skeleton until this is true-and-no
  // target, then raises the "Could not open that event" advisory.
  const [settledDeepLinkId, setSettledDeepLinkId] = useState<string | null>(null);
  const attemptedDeepLinkRef = useRef<string | null>(null);
  const deepLinkRequestIdRef = useRef(0);

  useEffect(() => {
    if (!deepLinkRequestKey || !deepLinkId) {
      attemptedDeepLinkRef.current = null;
      deepLinkRequestIdRef.current += 1;
      deepLinkAbortRef.current?.abort();
      // Deferred: an effect must not call setState synchronously (same pattern
      // as `fetchFresh`).
      void Promise.resolve().then(() => {
        setDeepLinkTarget(null);
        setSettledDeepLinkId(null);
      });
      return;
    }
    if (attemptedDeepLinkRef.current === deepLinkRequestKey) return;
    attemptedDeepLinkRef.current = deepLinkRequestKey;
    // Invalidate any in-flight read for an earlier link before deciding whether
    // this one needs a read at all.
    const requestId = ++deepLinkRequestIdRef.current;

    const request = deepLinkRequestRef.current;
    const held = recordRef.current;
    const warm = candidateKey ? (warmRecordsRef.current.get(candidateKey) ?? null) : null;
    // Mirror `resolveDashboardNavigation`'s display-record pick: a warm record is
    // used only when it is a different context than the held one.
    const displayRecord =
      warm !== null && warm.context.requestKey !== held?.context.requestKey ? warm : held;
    const gridHasTarget =
      displayRecord !== null &&
      displayRecord.context.requestKey === candidateKey &&
      displayRecord.data.events.some((event) => event.payload.eventId === deepLinkId);
    if (gridHasTarget) {
      // The grid the screen will paint already carries the target (and
      // `DashboardView` prefers the grid copy): nothing to read.
      deepLinkAbortRef.current?.abort();
      void Promise.resolve().then(() => setSettledDeepLinkId(deepLinkId));
      return;
    }

    const viewKind =
      (request.view
        ? recordRef.current?.data.tabs.find((tab) => tab.id === request.view)?.kind
        : undefined) ??
      recordRef.current?.data.activeView.kind ??
      null;
    deepLinkAbortRef.current?.abort();
    const controller = new AbortController();
    deepLinkAbortRef.current = controller;
    void withTimeout(
      postJson<DeepLinkResult>(
        "/api/dashboard/deep-link",
        {
          eventId: deepLinkId,
          date: request.date,
          calendarId: request.calendarId,
          view: request.view,
          viewKind,
          force: isRefreshNonceFresh(refreshParam, Date.now()),
        },
        { signal: controller.signal },
      ),
      DASHBOARD_LOAD_TIMEOUT_MS,
    )
      .then((result) => {
        if (deepLinkRequestIdRef.current !== requestId) return;
        setDeepLinkTarget(result.ok ? result.event : null);
        setSettledDeepLinkId(deepLinkId);
      })
      .catch((error) => {
        if (isAbortError(error)) return;
        if (deepLinkRequestIdRef.current !== requestId) return;
        setDeepLinkTarget(null);
        setSettledDeepLinkId(deepLinkId);
      })
      .finally(() => {
        if (deepLinkAbortRef.current === controller) {
          deepLinkAbortRef.current = null;
        }
      });
    // The record/freshness reads happen through refs on purpose: a record
    // arriving mid-read must not start a second request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deepLinkRequestKey]);

  // Whether the record the screen is rendering (the held one, or a warm
  // candidate for this URL) already carries the deep link's target — the grid is
  // the authoritative copy when it does.
  const deepLinkGridResolved =
    deepLinkId !== null &&
    navigation.displayRecord !== null &&
    navigation.displayRecord.context.requestKey === candidateKey &&
    navigation.displayRecord.data.events.some((event) => event.payload.eventId === deepLinkId);
  // Whether the deep link has settled: resolved from the grid, or the
  // independent read finished (with or without a target).
  const deepLinkSettled =
    deepLinkId !== null && (deepLinkGridResolved || settledDeepLinkId === deepLinkId);

  if (!record) {
    // Nothing cached to paint: a failed/timed-out first read gets a retryable
    // error instead of an endless skeleton.
    if (loadFailed) {
      return (
        <EmptyState
          icon={<IconCloudOff size={22} />}
          description="Couldn't load the calendar. Check your connection and try again."
          actionLabel="Retry"
          onAction={retryInitialLoad}
        />
      );
    }
    return <DashboardShellSkeleton brand={isColdLaunchActive()} />;
  }

  const shown = navigation.displayRecord ?? record;

  return (
    <DashboardDataProvider value={context}>
      <DashboardTabStatusProvider value={tabStatus}>
        <DashboardView
          {...shown.data}
          activeView={navigation.activeView ?? shown.data.activeView}
          dataViewId={shown.data.activeView.id}
          month={navigation.month}
          date={navigation.date}
          initialZoom={initialZoom}
          initialGridWeekColZoom={initialGridWeekColZoom}
          initialGridWeekRowZoom={initialGridWeekRowZoom}
          initialWeekMatrixZoom={initialWeekMatrixZoom}
          initialMonthZoom={initialMonthZoom}
          initialEditEventId={initialEditEventId}
          initialDetailEventId={initialDetailEventId}
          deepLinkEvent={deepLinkTarget}
          deepLinkSettled={deepLinkSettled}
          contextLoadFailed={navigation.contextLoadFailed}
          onRetryContextLoad={retryContextLoad}
        />
      </DashboardTabStatusProvider>
    </DashboardDataProvider>
  );
}
