"use client";

import dayjs from "dayjs";
import {
  forwardRef,
  memo,
  type ComponentPropsWithoutRef,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import {
  ActionIcon,
  Affix,
  Alert,
  Box,
  Button,
  type ButtonProps,
  FocusTrap,
  Group,
  Loader,
  Modal,
  Paper,
  Stack,
  Text,
  TextInput,
  Tooltip,
  UnstyledButton,
  useMantineTheme,
} from "@mantine/core";
import { useDisclosure, useDrag, useMediaQuery, useMergedRef } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
// `@mantine/schedule` is the app's heaviest client dependency and is only
// needed once a schedule-backed view renders. Its views are code-split behind
// lazy wrappers (aliased back to their original names so the JSX is unchanged);
// the resource types are type-only and erased at build.
import type { ScheduleResourceData, ScheduleResourceGroup } from "@mantine/schedule";
import {
  LazyAgendaView as AgendaView,
  LazyMonthView as MonthView,
  LazyMoreEvents as MoreEvents,
  LazyResourcesDayView as ResourcesDayView,
  LazyResourcesWeekView as ResourcesWeekView,
  LazyWeekView as WeekView,
  preloadScheduleViewKinds,
} from "./scheduleViews";
import {
  IconBuilding,
  IconCalendarClock,
  IconCalendarDot,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconCloudOff,
  IconLayoutGrid,
  IconLink,
  IconPlus,
  IconSearch,
  IconUser,
  IconUserOff,
  IconX,
} from "@tabler/icons-react";

import {
  AgendaListSkeleton,
  MonthGridSkeleton,
  ScheduleGridSkeleton,
  WeekGridSkeleton,
  WeekGridViewSkeleton,
  WeekMatrixSkeleton,
  monthGridRows,
} from "./calendarSkeleton";
import { formatWeekLabel } from "./clientDateTime";
import { EventDraftBar, EventDraftChip } from "./EventDraftBar";
import { EmptyState } from "@/components/EmptyState";
import { ControlPill } from "@/components/ControlPill";
import { FilterButton } from "@/components/FilterButton";
import {
  FilterModal,
  preloadFilterModalBody as preloadFilterModal,
  type FilterGroup,
} from "@/components/FilterModal";
import { DateSelectorModal, preloadDateSelectorBody } from "@/components/DateSelectorModal";
import { EventDetail, preloadEventDetailBody } from "./EventDetail";
import { ViewActionsProvider } from "./ViewActions";
import { ViewListPopover } from "./ViewListPopover";
import { ViewTabStrip } from "./ViewTabStrip";
import { EventHistoryModal } from "@/components/EventHistoryModal";
import { ShareImportDialog } from "./ShareImportDialog";
import { GridNavControls } from "@/components/GridNavControls";
import { FullscreenButton, FullscreenToggle } from "@/components/FullscreenToggle";
import {
  BUTTON_LOADER_PROPS,
  COARSE_POINTER_MEDIA_QUERY,
  DESKTOP_WIDE_MEDIA_QUERY,
  NARROW_MEDIA_QUERY,
} from "@/lib/theme";
import { FAB_SIZE, FloatingToolbar } from "@/components/FloatingToolbar";
import { CrossfadeSwap } from "@/components/CrossfadeSwap";
import { MotionModal } from "@/components/MotionModal";
import { QuickLinksMenu } from "@/components/QuickLinksMenu";
import type { DashboardSnapshot } from "@/lib/dashboard/snapshot";
import { eventsOnDay } from "@/lib/events/agenda";
import { firstDayOfWeek, weekDays } from "@/lib/events/datetime";
import { naturalMonthChipCount } from "@/lib/events/monthDensity";
import { sortMineFirst } from "@/lib/events/mineFirst";
import { buildEventDeepLink } from "@/lib/events/deepLink";
import { findEventByOccurrence } from "@/lib/events/occurrence";
import type { CalendarEvent } from "@/lib/events/queries";
import type { EventActionOk, EventMutationScope } from "@/lib/events/actions";
import {
  applyOptimisticOps,
  isOptimisticStandIn,
  type OptimisticOp,
} from "@/lib/events/optimistic";
import { eventMatchesUserFilter } from "@/lib/events/userFilter";
import { buildEventTypePickerSections } from "@/lib/eventTypes/groups";
import { CONTENT_ENTER_CLASS } from "@/lib/loading/contentEnter";
import { MIN_SKELETON_HOLD_MS, useMinSkeletonHold } from "@/lib/loading/minHoldLoading";
import { preloadLazyBody, useChunkReady } from "@/lib/loading/chunkReady";
import { canPreloadTabs, canWarmRoutes } from "@/lib/pwa/warmup";
import { departmentPathLabels, departmentTreeRows } from "@/lib/roster/hierarchy";
import { useColdStartContent } from "@/components/ColdStartReady";
import { modalContentWidth, type Rect } from "@/lib/motion/origin";
import { modalFormTransitionProps, modalZoomTransitionProps } from "@/lib/motion/transitions";
import { useEnterTransitionReady } from "@/lib/motion/useEnterTransitionReady";
import { useMotion } from "@/components/MotionProvider";
import {
  buildScheduleResources,
  expandScheduleEvents,
  isDepartmentRowId,
  type ScheduleResource,
  type ScheduleResources,
} from "@/lib/events/schedule";
import { gridWeekAllDayLayout, type GridWeekAllDayLayout } from "@/lib/events/gridWeek";
import { announce } from "@/lib/ui/announcer";
import { useChromeHide } from "@/lib/ui/chromeHide";
import { useGridPan } from "@/lib/ui/gridPan";
import { useImmersiveMode } from "@/lib/ui/immersiveMode";
import { useIsOffline } from "@/lib/ui/onlineStatus";
import {
  clampMonthZoom,
  monthFillEvents,
  monthFitChipCount,
  MONTH_NATURAL_CHIP_COUNT,
  MAX_MONTH_ZOOM,
  MIN_MONTH_ZOOM,
  stepMonthZoom,
  type MonthZoom,
} from "@/lib/ui/monthZoom";
import { usePinchZoom } from "@/lib/ui/pinchZoom";
import { centreOffset } from "@/lib/ui/scrollCentre";
import { animateZoom, scrollAnchorTracker } from "@/lib/ui/zoomAnim";
import {
  clampGridWeekColZoom,
  clampZoom,
  daySlotWidth,
  gridWeekSlotHeight,
  MIN_COLUMN_ZOOM,
  stepZoom,
  weekSlotWidth,
  type SlotZoom,
} from "@/lib/ui/slotZoom";
import { usePersistDashboardNav } from "@/lib/ui/uiStateClient";
import { isOffToday } from "@/lib/ui/todayAffordance";
import { PINNED_EVENTS_CHANGED_EVENT } from "@/lib/ui/pinnedPanel";
import { useSearchPanel } from "@/lib/ui/searchPanel";
import { notifyEventsChanged } from "@/lib/ui/eventChanges";
import { createDashboardView, saveDashboardViewFilters } from "@/lib/dashboardViews/actions";
import {
  DASHBOARD_VIEW_KIND_LABELS,
  periodSwitchDirection,
  viewSwitchDirection,
  type DashboardTabFilters,
  type DashboardViewKind,
  type DashboardViewTab,
} from "@/lib/dashboardViews/views";
import {
  gridMonthsCovered,
  planDashboardSwitch,
  PREVIEW_STALL_MS,
} from "@/lib/dashboard/navigation";
import {
  GRID_SLIDE_NEXT,
  GRID_SLIDE_PREV,
  lowEndTierActive,
  slideViewTransition,
} from "@/lib/ui/viewTransition";
import { shouldUsePeriodSlide } from "@/lib/ui/periodSlide";
import { WIZARD_WARM_DELAY_MS, tabWarmKinds } from "@/lib/dashboard/warmup";
import { EventFormSkeleton } from "./EventFormSkeleton";
import { WIZARD_MODAL_WIDTH_PX } from "./eventFormLayout";
import { ViewTypePicker } from "./ViewTypePicker";
import { VIEW_TAB_META } from "./viewMeta";
import { MonthWeekdayStrip } from "./MonthWeekdayStrip";
import { useDashboardData, useDashboardTabStatus } from "./DashboardDataContext";
import { prefetchTargetForPeriod } from "@/lib/dashboard/prefetch";
import { mark } from "@/lib/perf/marks";

// The event wizard is the heaviest client component in the app (its own form,
// the @mantine/dates pickers, @mantine/form and the invitee picker). It is
// only needed once the user opens the form, so it is code-split out of the
// dashboard's initial chunk. It warms on intent and after a longer idle delay
// (not as part of the first idle pass). `useChunkReady` exposes the load as a
// flag so the chunk skeleton dissolves through `CrossfadeSwap` instead of
// `dynamic`'s hard-cut fallback; `loadChunk` (same loader) keeps the
// idle/intent preloads.
const loadEventForm = () => import("./EventForm").then((mod) => mod.EventForm);
const EventForm = dynamic(loadEventForm, { ssr: false, loading: () => null });

// The custom Week (D) matrix view is used by exactly one view kind. It warms
// only when the account actually has a tab of that kind, or on tab intent.
const WeekMatrixView = dynamic(() => import("./WeekMatrixView").then((mod) => mod.WeekMatrixView), {
  ssr: false,
  loading: () => <WeekMatrixSkeleton rows={6} />,
});

type Preloadable = { preload?: () => Promise<unknown> };

const preloadEventFormChunk = () => {
  preloadLazyBody(loadEventForm);
};
const preloadEventDetailChunk = () => preloadEventDetailBody();

const warmWizardChunk = () => {
  if (canWarmRoutes()) {
    preloadEventFormChunk();
  }
};
const warmEventDetailChunk = () => {
  if (canWarmRoutes()) {
    preloadEventDetailChunk();
  }
};
const warmDatePickerChunk = () => {
  if (canWarmRoutes()) {
    preloadDateSelectorBody();
  }
};

/** Renderer kinds whose chunks have finished loading, with a change feed. */
const rendererReadyKinds = new Set<DashboardViewKind>();
const rendererReadyListeners = new Set<() => void>();

function isRendererKindReady(kind: DashboardViewKind): boolean {
  return rendererReadyKinds.has(kind);
}

function markRendererKindReady(kind: DashboardViewKind): void {
  if (rendererReadyKinds.has(kind)) {
    return;
  }
  rendererReadyKinds.add(kind);
  for (const listener of rendererReadyListeners) {
    listener();
  }
}

function subscribeRendererReady(listener: () => void): () => void {
  rendererReadyListeners.add(listener);
  return () => rendererReadyListeners.delete(listener);
}

/**
 * Ensure one view kind's renderer chunk is loaded. Used to hold the dashboard
 * skeleton until the real grid can mount, instead of letting the crossfade
 * finish against `next/dynamic`'s skeleton fallback. Resolves even on failure
 * (the fallback remains the safety net).
 */
function ensureRendererKind(kind: DashboardViewKind): Promise<void> {
  const done = () => markRendererKindReady(kind);
  let loading: Promise<unknown> | undefined;
  if (kind === "weekv2") {
    loading = (WeekMatrixView as Preloadable).preload?.() ?? Promise.resolve();
  } else {
    loading = preloadScheduleViewKinds([kind]);
  }
  return Promise.resolve(loading).then(done, done);
}

/**
 * `true` once the active renderer chunk is available. When a kind is not
 * warmed yet, the dashboard holds its in-page skeleton while the chunk loads
 * (bounded by a fallback timeout so a failed fetch cannot trap it).
 *
 * `useSyncExternalStore` keeps the server snapshot (`false`) hydration-safe
 * while client-side tab remounts read the warmed set synchronously, so a
 * warmed renderer never flashes a skeleton.
 */
function useRendererReady(kind: DashboardViewKind): boolean {
  const ready = useSyncExternalStore(
    subscribeRendererReady,
    () => isRendererKindReady(kind),
    () => false,
  );
  useEffect(() => {
    if (ready) {
      mark("c2:dashboard:renderer-ready");
      return;
    }
    void ensureRendererKind(kind);
    const timer = window.setTimeout(() => markRendererKindReady(kind), 2000);
    return () => window.clearTimeout(timer);
  }, [kind, ready]);
  return ready;
}

/** Warm the renderer chunk(s) for one view kind (custom grids or schedule). */
const warmViewChunk = (kind: DashboardViewKind) => {
  if (!canWarmRoutes()) {
    return;
  }
  void ensureRendererKind(kind);
};

/** Near-signal handlers: hover, focus, pointer-down and touch-start. */
const warmOnIntent = (warm: () => void) => ({
  onPointerEnter: warm,
  onFocus: warm,
  onPointerDown: warm,
  onTouchStart: warm,
});

type ChipProps = ComponentPropsWithoutRef<"button">;

/** Merge the detail warm-up into a chip's existing button props. */
const withDetailWarm = (props: ChipProps): ChipProps => ({
  ...props,
  onPointerEnter: (event) => {
    props.onPointerEnter?.(event);
    warmEventDetailChunk();
  },
  onFocus: (event) => {
    props.onFocus?.(event);
    warmEventDetailChunk();
  },
  onPointerDown: (event) => {
    props.onPointerDown?.(event);
    warmEventDetailChunk();
  },
  onTouchStart: (event) => {
    props.onTouchStart?.(event);
    warmEventDetailChunk();
  },
});

type ViewMode = DashboardViewKind;

/**
 * Mantine's `RenderEvent` signature (the type itself is not re-exported from
 * the package root) — the Month/Agenda `renderEvent` prop contract.
 */
type MyEventRender = (
  event: { id: string | number },
  props: ComponentPropsWithoutRef<"button"> & { children: ReactNode },
) => ReactElement;

/** Stable empty layout for the non-Week-(Grid) renders (no overflow). */
// Shared empty just-settled id set (the cleared state; identity keeps memo
// deps stable when nothing settled).
const EMPTY_SETTLED_IDS: ReadonlySet<string> = new Set();

// A chip whose logical group just took over from an optimistic stand-in
// (docs/optimistic-mutations.md §1.3): module-level so the renderEvent
// callbacks can call it while `justSettledIds` stays their memo dep.
const isJustSettledRenderEvent = (ids: ReadonlySet<string>, event: { id: string | number }) => {
  if (ids.size === 0) {
    return false;
  }
  const eventId = (event as unknown as CalendarEvent).payload?.eventId;
  return eventId != null && ids.has(eventId);
};

const NO_GRID_WEEK_ALLDAY: GridWeekAllDayLayout = {
  laneCount: 0,
  hidden: [],
  hiddenIds: new Set(),
};

// Stable empties for the per-view-kind computations below: Month / Agenda never
// consume the schedule resources (and vice versa for the month event sort), so
// those O(events × users) builds are skipped entirely and the unused consumers
// read these.
const EMPTY_SCHEDULE_RESOURCES: ScheduleResources = { resources: [], groups: undefined };
const EMPTY_SCHEDULE_EVENTS: CalendarEvent[] = [];
const EMPTY_MONTH_EVENTS: CalendarEvent[] = [];

export interface DashboardViewProps extends DashboardSnapshot {
  month: string;
  /**
   * The rendered day anchor. URL-first: `DashboardScreen` passes the `?date=`
   * param when present (so back/forward, deep links and in-month day moves
   * reposition the Day/Week (H) grids and chrome even though no fetch runs),
   * falling back to the server-resolved day when the URL omits it.
   */
  date: string;
  /**
   * Remembered Day/Week (H) hour-slot zoom level, resolved from the UI-state
   * cookie before first paint (a relaunch restores the last zoom with no
   * width jump). Seeding value for the client zoom state only.
   */
  initialZoom: SlotZoom;
  /**
   * Remembered Week (Grid) column-width zoom level, resolved from the UI-state
   * cookie before first paint the same way. Seeding value for the client
   * grid-week column-zoom state.
   */
  initialGridWeekColZoom: SlotZoom;
  /**
   * Remembered Week (Grid) hour-slot-height zoom level, resolved from the
   * UI-state cookie before first paint the same way. Seeding value for the
   * client grid-week row-zoom state.
   */
  initialGridWeekRowZoom: SlotZoom;
  /**
   * Remembered Week (D) day-column zoom level, resolved from the UI-state
   * cookie before first paint the same way. Seeding value for the client
   * week-matrix zoom state.
   */
  initialWeekMatrixZoom: SlotZoom;
  /**
   * Remembered Month-grid zoom level (a fit-width multiplier, 1 = the whole
   * week fits the viewport width), resolved from the UI-state cookie before
   * first paint the same way. Seeding value for the client month-zoom state.
   */
  initialMonthZoom: MonthZoom;
  /**
   * Event group id from the `?edit=` deep link (the event search modal's
   * "Edit" action); its edit form opens automatically once the events are
   * loaded.
   */
  initialEditEventId: string | null;
  /**
   * Event group id from the `?event=` deep link (a Google Calendar "Edit:"
   * note, the Pinned Events agenda's tap-to-open, or an event search result);
   * the event's details modal opens automatically once the fetched events
   * include a copy of the group.
   */
  initialDetailEventId: string | null;
  /**
   * The `?event=` deep link's target event, resolved by the server separately
   * from the grid's filtered `events` (only its own calendar, no type/user
   * filters). Fallback source for the details/edit deep-link lookup, so a
   * filtered-out event still opens without altering the grid or the filters.
   */
  deepLinkEvent: CalendarEvent | null;
  /**
   * Whether the deep link's resolution has settled: the held fresh record either
   * carries the target or its read finished without a match. The details modal
   * opens as a skeleton immediately regardless; only when this is true and the
   * target is still absent does the "not in your current view" advisory appear.
   */
  deepLinkSettled: boolean;
  /**
   * The tab whose data this render actually carries (`DashboardSnapshot.activeView`
   * before `DashboardScreen` overrides it with the URL-first tab). During an
   * uncovered tab switch the two differ: the chrome already names the target tab
   * while events/filters are still the previous tab's. The filter dialog must not
   * open then — it would edit the new tab with the old tab's selections.
   */
  dataViewId: string;
  /**
   * The read for the context the URL names failed or timed out, and nothing warm
   * answers it. The grid then shows its own retryable failure **for that period**
   * instead of the events of whichever period loaded last — the silent heal-back
   * that read as "the calendar jumped to another month" (docs/loading-transitions.md
   * §1.9.3). Only ever true while a record is held (the no-record case is
   * `DashboardScreen`'s own retryable error).
   */
  contextLoadFailed: boolean;
  /** Retry the read for the context on screen (the grid failure panel's action). */
  onRetryContextLoad: () => void;
}

interface FormState {
  event: CalendarEvent | null;
  /** When set (and `event` is null), the form pre-fills from this source event
      in create mode — the "duplicate" flow. */
  templateEvent: CalendarEvent | null;
  defaultDate: string;
  /** Which slice of a repeating series an edit applies to. */
  scope?: EventMutationScope | null;
}

interface PendingFormStart {
  state: FormState;
  originRect: Rect | null;
}

const DAY_SWIPE_THRESHOLD = 48;

/**
 * Day-label strip for the Week (H) view. `ResourcesWeekView`'s own day labels are
 * centered in each full-width day column, so on a phone they are only visible
 * when the viewport happens to sit over the middle of a day. This strip replaces
 * that row and pins a date label beneath the shared chrome; its inner wrapper
 * translates by -scrollLeft via a direct DOM transform and each label's `left` is
 * clamped against the per-frame `--c2-scroll-x`, so the leftmost visible day's
 * label stays anchored at the strip's left edge while its column pans through the
 * viewport and hands off at the day boundary — instead of a label that only
 * appears near a column's left edge and scrolls away, or one being swapped on a
 * day boundary (which left only one of two side-by-side dates visible). The cells
 * thinly re-render only when the label window advances (see `WEEK_DAY_WINDOW`),
 * never per frame. The strip itself is sticky under the shared tabs+date-nav
 * chrome at every breakpoint, mirroring the Week (D) day header.
 */
// Day cells are 24 slots wide, so a narrow viewport can intersect at most two
// day columns; a small fixed window around the leftmost visible day (base) is
// enough to always show the labels of the columns on screen while they pan.
const WEEK_DAY_WINDOW = 4;

function WeekDayLabelStrip({
  days,
  hasGroups,
  resourceLabelWidth,
  groupLabelWidth,
  chromeOffset,
  innerRef,
  windowChangeRef,
}: {
  days: string[];
  hasGroups: boolean;
  resourceLabelWidth: string;
  groupLabelWidth: string;
  /** Height of the sticky tabs+date-nav chrome this strip docks below. */
  chromeOffset: number;
  /** The inner day track; synced to the grid's scroll via a direct transform. */
  innerRef: RefObject<HTMLDivElement | null>;
  /** Registers this strip's window-advance callback (called on scroll/zoom). */
  windowChangeRef: RefObject<((x: number, slot: number) => void) | null>;
}) {
  // The leftmost visible day index (0-6); the rendered window follows it. Owned
  // here so a scroll frame's window update re-renders only this small strip,
  // never the whole dashboard.
  const [base, setBase] = useState(0);
  useLayoutEffect(() => {
    windowChangeRef.current = (x, slot) => {
      const next = Math.min(days.length - 1, Math.max(0, Math.floor(x / (slot * SLOTS_PER_DAY))));
      setBase((prev) => (prev === next ? prev : next));
    };
    return () => {
      windowChangeRef.current = null;
    };
  }, [windowChangeRef, days.length]);
  // The width of the sticky corner/label columns the grid scrolls beneath,
  // matching the ResourcesWeekView sizing overrides on the view itself.
  // +1px accounts for the grid root's left border so the day cells align
  // with the grid's day columns.
  const leftWidth = hasGroups
    ? `calc(${groupLabelWidth} + ${resourceLabelWidth} + 1px)`
    : `calc(${resourceLabelWidth} + 1px)`;
  const start = Math.max(0, base - 1);
  const end = Math.min(days.length - 1, start + WEEK_DAY_WINDOW - 1);
  return (
    <Box
      component="div"
      className="c2-glass-surface"
      style={{
        position: "sticky",
        top: `calc(var(--app-shell-header-offset) + ${chromeOffset}px)`,
        zIndex: 45,
        display: "flex",
        overflow: "hidden",
        height: "calc(2rem * var(--mantine-scale))",
        borderBottom: "1px solid var(--mantine-color-default-border)",
      }}
    >
      {/* Continues the corner's vertical divider across the strip's band. */}
      <Box
        component="div"
        style={{
          flexShrink: 0,
          width: leftWidth,
          borderRight: "1px solid var(--mantine-color-default-border)",
        }}
      />
      <Box
        component="div"
        style={{ flex: 1, minWidth: 0, overflow: "hidden", position: "relative" }}
      >
        {/* Viewport-width wrapper, translated by -scrollLeft each frame; only
            the intersecting day cells are rendered (absolute), so the painted
            recording stays small and panning stays smooth. The wrapper itself
            must NOT clip (the parent box does): its cells sit at global day
            offsets far beyond its own box, and an overflow:hidden here would
            keep them out of the layer's paint entirely — invisible while
            panning. */}
        <Box
          ref={innerRef}
          component="div"
          className="c2-zoom-track"
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 0,
            right: 0,
            willChange: "transform",
          }}
        >
          {Array.from({ length: end - start + 1 }, (_, offset) => {
            const index = start + offset;
            const day = days[index];
            const dayObj = dayjs(day);
            const isToday = dayObj.isSame(dayjs(), "day");
            const isWeekend = dayObj.day() === 0 || dayObj.day() === 6;
            return (
              <Box
                key={day}
                component="div"
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  left: `calc(var(--ruler-slot, 60px) * ${SLOTS_PER_DAY * index})`,
                  width: `calc(var(--ruler-slot, 60px) * ${SLOTS_PER_DAY})`,
                  borderLeft: "1px solid var(--mantine-color-default-border)",
                }}
              >
                <Text
                  size="sm"
                  style={{
                    position: "absolute",
                    top: "50%",
                    transform: "translateY(-50%)",
                    left: `clamp(
                      0.5rem,
                      calc(var(--c2-scroll-x, 0px) - var(--ruler-slot, 60px) * ${SLOTS_PER_DAY * index} + 0.5rem),
                      calc(var(--ruler-slot, 60px) * ${SLOTS_PER_DAY} - 3rem)
                    )`,
                    lineHeight: 1.2,
                    whiteSpace: "nowrap",
                    textTransform: "capitalize",
                    userSelect: "none",
                    fontWeight: isToday
                      ? "var(--mantine-font-weight-bold)"
                      : "var(--mantine-font-weight-medium)",
                    background: isToday ? "var(--mantine-primary-color-filled)" : "transparent",
                    color: isToday
                      ? "var(--mantine-primary-color-contrast)"
                      : isWeekend
                        ? "var(--mantine-color-red-6)"
                        : undefined,
                  }}
                >
                  {dayObj.format("ddd D")}
                </Text>
              </Box>
            );
          })}
        </Box>
      </Box>
    </Box>
  );
}

/** Hourly slots per day in the schedule views (00:00–23:59 @ 60min). */
const SLOTS_PER_DAY = 24;

// The pinned ruler + day-label strips follow the grid's pan via a transform
// on a viewport-width wrapper. Only the cells that can be visible are rendered
// (absolutely positioned, clipped by the wrapper): painting a full-height week
// of label/track cells (168 × 60px = 10080px+) into a `will-change: transform`
// layer means the browser must re-raster tiles on the fly while panning, which
// is the lag the strips showed. The rendered window keys off a coarse batch —
// re-rendering on every day/hour boundary crossing like the old index math —
// with enough cells past the batch to always cover the widest viewport.
/** Slots per batch; the rendered window advances (and re-renders) once per batch. */
const RULER_BATCH_SLOTS = 8;
/** Cells rendered per batch — must cover 2 batches + the widest viewport. */
const RULER_RENDER_SLOTS = 48;

/**
 * Pinned hour ruler for the Day and Week (H) schedule views. The library's own
 * time-labels row is sticky only inside its ScrollArea viewport, which never
 * scrolls vertically (the page does), so during page scroll the axis scrolls
 * away with the grid. This strip replaces that row: it pins beneath the shared
 * chrome (like the Week (H) day-label strip) and its inner hour track translates
 * by -scrollLeft via a direct DOM transform — no per-frame re-renders — so
 * labels stay over their columns while the grid pans horizontally, mirroring
 * the Week (D) day-header mechanics. Only the slot cells that can intersect the
 * viewport are rendered (a window that advances one batch at a time), since a
 * full-height week (168 slots) painted into a `will-change` layer re-rasters on
 * the fly and lags the pan.
 */
function TimeRulerStrip({
  hasGroups,
  resourceLabelWidth,
  groupLabelWidth,
  chromeOffset,
  /** Extra sticky offset when another strip stacks above this one. */
  stackBelowHeight,
  innerRef,
  /** Number of days the ruler spans (1 for Day view, 7 for Week (H) view). */
  days = 1,
  windowChangeRef,
}: {
  hasGroups: boolean;
  resourceLabelWidth: string;
  groupLabelWidth: string;
  chromeOffset: number;
  stackBelowHeight?: string;
  innerRef: RefObject<HTMLDivElement | null>;
  days?: number;
  /** Registers this strip's window-advance callback (called on scroll/zoom). */
  windowChangeRef: RefObject<((x: number, slot: number) => void) | null>;
}) {
  // The coarse scroll batch (in slots) that picks the rendered cell window.
  // Owned here so a scroll frame's window update re-renders only this small
  // strip, never the whole dashboard.
  const [batch, setBatch] = useState(0);
  useLayoutEffect(() => {
    windowChangeRef.current = (x, slot) => {
      const next = Math.max(0, Math.floor(x / (slot * RULER_BATCH_SLOTS)));
      setBatch((prev) => (prev === next ? prev : next));
    };
    return () => {
      windowChangeRef.current = null;
    };
  }, [windowChangeRef]);
  // The width of the sticky corner/label columns the grid scrolls beneath,
  // matching the ResourcesWeekView/ResourcesDayView sizing overrides.
  // +1px accounts for the grid root's left border so the ruler aligns with
  // the grid's slot columns.
  const leftWidth = hasGroups
    ? `calc(${groupLabelWidth} + ${resourceLabelWidth} + 1px)`
    : `calc(${resourceLabelWidth} + 1px)`;
  const totalSlots = SLOTS_PER_DAY * days;
  const first = Math.max(0, Math.min(totalSlots - 1, (batch - 1) * RULER_BATCH_SLOTS));
  const last = Math.min(totalSlots - 1, first + RULER_RENDER_SLOTS - 1);
  return (
    <Box
      component="div"
      aria-hidden
      className="c2-glass-surface"
      style={{
        position: "sticky",
        top: stackBelowHeight
          ? `calc(var(--app-shell-header-offset) + ${chromeOffset}px + ${stackBelowHeight})`
          : `calc(var(--app-shell-header-offset) + ${chromeOffset}px)`,
        zIndex: 45,
        display: "flex",
        overflow: "hidden",
        height: "calc(1.15rem * var(--mantine-scale))",
        borderBottom: "1px solid var(--mantine-color-default-border)",
      }}
    >
      <Box
        component="div"
        aria-hidden
        style={{
          flexShrink: 0,
          width: leftWidth,
          // Continues the corner's vertical divider across the ruler band.
          borderRight: "1px solid var(--mantine-color-default-border)",
        }}
      />
      <Box
        component="div"
        aria-hidden
        style={{ flex: 1, minWidth: 0, overflow: "hidden", position: "relative" }}
      >
        {/* Viewport-width wrapper, translated by -scrollLeft each frame; only
            the intersecting slot cells are rendered (absolute), so the painted
            recording stays small and the ruler tracks the pan smoothly. The
            wrapper itself must NOT clip (the parent box does): its cells sit at
            global slot offsets far beyond its own box, and an overflow:hidden
            here would keep them out of the layer's paint entirely — invisible
            while panning. */}
        <Box
          ref={innerRef}
          component="div"
          className="c2-zoom-track"
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 0,
            right: 0,
            willChange: "transform",
          }}
        >
          {Array.from({ length: last - first + 1 }, (_, offset) => {
            const slot = first + offset;
            return (
              <Box
                key={slot}
                component="div"
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  left: `calc(var(--ruler-slot, 60px) * ${slot})`,
                  width: "var(--ruler-slot, 60px)",
                  borderLeft: "1px solid var(--mantine-color-default-border)",
                  padding: "2px 0 2px 4px",
                }}
              >
                <Text
                  size="xs"
                  c="dimmed"
                  style={{ lineHeight: 1.2, userSelect: "none", whiteSpace: "nowrap" }}
                >
                  {String(slot % SLOTS_PER_DAY).padStart(2, "0")}
                </Text>
              </Box>
            );
          })}
        </Box>
      </Box>
    </Box>
  );
}

/**
 * Resolves a CSS `width` value against `root` by appending a temporary block
 * probe and reading its offsetWidth (the same technique the ruler effect uses
 * to measure the schedule slot width). Used to measure realized px widths for
 * the timeline re-anchor and the month weekday strip.
 */
function measuredWidth(root: Element, cssWidth: string): number {
  const probe = document.createElement("span");
  probe.style.display = "block";
  probe.style.width = cssWidth;
  root.append(probe);
  const width = probe.offsetWidth;
  root.removeChild(probe);
  return width;
}

/**
 * Duration of the grid swipe on a view/date change. Mirrors the CSS
 * `--c2-dur-standard`; the animation is driven through the Web Animations API
 * rather than a CSS class so restarting it needs no forced reflow of the whole
 * grid (see the slide effect in `DashboardView`). The actual value comes from
 * the active `MotionTokens` so it tracks the profile.
 */

/**
 * The active zoom multiplier as a CSS expression: the JS-animated override
 * (`--c2-zoom-anim`, written each frame by `animateZoom`) when a zoom is in
 * flight, else React's target (`--c2-zoom`). Every zoomed width/slot derives
 * from this one number so the width and the scroll re-anchor share a clock.
 */
const ZOOM_VAR = "var(--c2-zoom-anim, var(--c2-zoom))";

/**
 * The Week (Grid) **row**-zoom multiplier as a CSS expression, mirroring
 * `ZOOM_VAR`: the JS-animated override (`--c2-row-zoom-anim`) when a row zoom is
 * in flight, else React's target (`--c2-row-zoom`). It drives Mantine's
 * `--week-view-slot-height` (via the `slotHeight` prop) so the hour rows animate
 * without re-rendering the grid.
 */
const ROW_ZOOM_VAR = "var(--c2-row-zoom-anim, var(--c2-row-zoom, 1))";

/** Month scroll-content width (see the Month view's zoom mechanics). */
const MONTH_INNER_STYLE = {
  width: `calc(${ZOOM_VAR} * 100%)`,
  "--min-day-width": "0px",
} as CSSProperties;

/** Week (Grid) day-column width multiplier (columns zoom). */
const WEEK_GRID_COLUMN_WIDTH = `calc(max(1, ${ZOOM_VAR}) * 100%)`;

/**
 * The mobile thin view-name line. Extracted so its per-tab load state
 * (`useDashboardTabStatus`) re-renders only this line — a background preload
 * or the active load ticking must never re-render the whole dashboard view.
 */
function ViewNameLine({ tabId, name }: { tabId: string; name: string }) {
  const status = useDashboardTabStatus()[tabId] ?? "fresh";
  return (
    <Group
      gap="xs"
      align="center"
      justify="center"
      wrap="nowrap"
      hiddenFrom="lg"
      aria-busy={status === "loading" || undefined}
    >
      <Text size="xs" fw={500} c="dimmed" lineClamp={1} title={name} style={{ minWidth: 0 }}>
        {name}
      </Text>
      {status === "loading" && (
        <Loader size={9} color="accent" className="c2-tab-line-spinner c2-fade-in" aria-hidden />
      )}
    </Group>
  );
}

/**
 * The compact desktop row's view trigger. Extracted (like `DashboardTab`) so the
 * tab-load ticks re-render only this button, never the whole view.
 *
 * It is rendered as `<Menu.Target>`, whose `Popover.Target` clones the child and
 * injects a `ref` plus `onClick`/`aria-*` (that is how the dropdown opens), so
 * the component must forward its ref and spread the injected props onto the
 * inner `Button`.
 */
const CompactViewButton = forwardRef<
  HTMLButtonElement,
  { tabId: string; kind: DashboardViewKind; name: string } & ButtonProps
>(function CompactViewButton({ tabId, kind, name, className, ...rest }, ref) {
  const status = useDashboardTabStatus()[tabId] ?? "fresh";
  const icon = VIEW_TAB_META[kind].icon;
  return (
    <Button
      ref={ref}
      {...rest}
      variant="subtle"
      color="gray"
      size="compact-md"
      radius={10}
      className={`c2-compact-control${className ? ` ${className}` : ""}`}
      __vars={{ "--button-height": "36px" }}
      leftSection={icon}
      rightSection={
        <Group gap={4} wrap="nowrap">
          {status === "loading" && (
            <Loader size={9} color="accent" className="c2-fade-in" aria-hidden />
          )}
          <IconChevronDown size={16} aria-hidden />
        </Group>
      }
      aria-label={`Calendar view: ${name}`}
      title={`Calendar view: ${name}`}
      aria-busy={status === "loading" || undefined}
      style={{ flex: "0 1 auto", minWidth: 0, maxWidth: 168 }}
    >
      <Text size="sm" fw={600} truncate style={{ maxWidth: 110 }}>
        {name}
      </Text>
    </Button>
  );
});

const ONE_SHOT_PARAMS = ["refresh", "edit", "event", "_eventCal", "share"];

// Widths the minimized-draft chip needs in the mobile FAB row (measured leftover
// on the row's left edge): 56px is the absolute floor (the 44px icon circle plus
// the pill's 6px padding), 92px also fits the discard circle, 160px the heading,
// and 220px the heading + detail line.
const CHIP_FLOOR = 56;
const CHIP_DISCARD_MIN = 92;
const CHIP_TEXT_MIN = 160;
const CHIP_DETAIL_MIN = 220;

// The desktop row's width budgets, MEASURED in the browser (two independent
// probes agree) rather than estimated — the old single 840px threshold was a
// guess and left the rail just 131-187px of strip at the moment it appeared,
// about one sliver of a tab.
//
// `ROW_CHROME_PX` is everything in the row except the rail and the Back-to-Today
// pill: divider + period-label floor + ‹ › + the two labelled actions + filter +
// date + the rail's own ⌄, plus the gaps between them. Read off `row - railStride`
// at two row widths (1168 → 515, 1008 → 355) and confirmed from the off-today
// pass (1344 → 574, with the single-view rail's ⌄ absent: +40 ⇒ 814).
const ROW_CHROME_PX = 653;
// What the two action labels cost over their icon squares: "New event" 125 and
// "Quick links" 127 measured, against 36px squares.
const ACTION_LABEL_PX = 180;
// The labelled Back-to-Today pill plus its gap. It is inside the rail's budget
// on purpose: the pill never has to collapse to its icon any more.
const TODAY_PILL_PX = 156;
// The strip the views must get before the rail is worth choosing: ~three short
// names, or two of the long ones, plus the rail's own +/⌄.
const RAIL_MIN_STRIP_PX = 370;
// Rail instead of the compact navigator: the actions have already given up their
// labels, so this is the row that still leaves the strip whole. ≈ a 1271px window
// with the 240px sidebar open (≈1095px with it collapsed to the icon rail).
const RAIL_MIN_ROW_PX = ROW_CHROME_PX - ACTION_LABEL_PX + TODAY_PILL_PX + RAIL_MIN_STRIP_PX;
// The two actions regain their labels once the row can pay for them *and* keep
// the strip whole — ≈ a 1451px window open, ≈1275px collapsed. Between the two
// thresholds the rail is full-width with square actions, which is what lets a
// 1280px laptop keep its views instead of folding them into the navigator.
const RAIL_LABEL_ACTIONS_ROW_PX = ROW_CHROME_PX + TODAY_PILL_PX + RAIL_MIN_STRIP_PX;

function DashboardViewImpl({
  month,
  date,
  tabs,
  activeView,
  canManageViews,
  initialZoom,
  initialGridWeekColZoom,
  initialGridWeekRowZoom,
  initialWeekMatrixZoom,
  initialMonthZoom,
  events,
  calendars,
  eventTypes,
  eventTypeGroups,
  eventTitleRecipe,
  viewEventTitleRecipe,
  googleConfigured,
  reorderDrag,
  wizardStepIndicator,
  desktopChrome,
  weekStartsOn,
  quickLinks,
  selectedCalendarIds,
  selectedTypes,
  selectedUserIds,
  selectedText,
  defaultFilters,
  currentUser,
  isAdmin,
  initialEditEventId,
  initialDetailEventId,
  deepLinkEvent,
  deepLinkSettled,
  dataViewId,
  contextLoadFailed,
  onRetryContextLoad,
  scheduleUsers,
  allActiveUsers,
  inviteeDepartments,
  inviteeUsers,
  filterUsers,
  peopleNames,
  calendarNames,
  currentUserName,
}: DashboardViewProps) {
  const motion = useMotion();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  // The route is now a thin client shell (docs/pwa-offline.md): data lives in
  // DashboardScreen, which revalidates in place. Mutations call `revalidate()`
  // instead of `router.refresh()` (which no longer carries data), and a
  // context-change fetch drives the grid skeleton via `isNavigating`.
  const {
    revalidate,
    isNavigating,
    setPreviewView,
    previewPeriodIfWarm,
    reportNavigationPending,
    applyViewTab,
    prefetchContext,
  } = useDashboardData();
  // The optimistic tab/period previews may lead the URL only while a router
  // transition is running, and the transition ending is the one thing that clears
  // the reported flag (the effect below). A transition whose `isPending` never
  // toggles — a request that stalls without the router noticing, a nav Next
  // dropped — would leave the flag true forever, and the previews would hold to
  // their stall ceiling indefinitely: the chrome stranded on a period the URL
  // never adopted. Arm the same ceiling the previews use, so the flag can never
  // outlive the stall it exists to signal.
  const navigationStallTimerRef = useRef<number | null>(null);
  const clearNavigationStallTimer = useCallback(() => {
    if (navigationStallTimerRef.current !== null) {
      window.clearTimeout(navigationStallTimerRef.current);
      navigationStallTimerRef.current = null;
    }
  }, []);
  const markNavigationPending = useCallback(
    (pending: boolean) => {
      clearNavigationStallTimer();
      if (pending) {
        navigationStallTimerRef.current = window.setTimeout(() => {
          navigationStallTimerRef.current = null;
          reportNavigationPending(false);
        }, PREVIEW_STALL_MS);
      }
      reportNavigationPending(pending);
    },
    [clearNavigationStallTimer, reportNavigationPending],
  );
  useEffect(() => clearNavigationStallTimer, [clearNavigationStallTimer]);
  const navigationTransitionSeenRef = useRef(false);
  useEffect(() => {
    if (isPending) {
      navigationTransitionSeenRef.current = true;
    } else if (navigationTransitionSeenRef.current) {
      navigationTransitionSeenRef.current = false;
      clearNavigationStallTimer();
      reportNavigationPending(false);
    }
  }, [isPending, reportNavigationPending, clearNavigationStallTimer]);
  // The active tab's renderer kind (Month/Week (H)/…). Booleans, the skeleton
  // chain and the period label key off this exactly like the old `view` prop.
  const view: ViewMode = activeView.kind;
  // Cold-start readiness: the grid content is server-rendered into this
  // component's props, so the view only mounts once the route's events have
  // streamed — reporting on mount is exactly "content painted".
  useColdStartContent();

  // Post-delete history trail (docs/ui-ux-improvements.md D6): hosted here
  // because the details modal is already gone by the time the pill's "History"
  // action is tapped.
  const [deletedHistory, setDeletedHistory] = useState<{ eventId: string; title: string } | null>(
    null,
  );
  // The browser's offline report (docs/ui-ux-improvements.md D7): create
  // affordances go unavailable with the amber OfflineBanner as the standing
  // one-line reason, so nobody fills a wizard only to be rejected at submit.
  const offline = useIsOffline();

  const theme = useMantineTheme();
  // Desktop = the theme's lg breakpoint: schedule label columns widen, the
  // week view's hour slots grow, modals get a wider size, and the "New event"
  // FAB moves into the nav row. The schedule views declare their label/slot
  // widths on the view root (inline var / styles-API var), so the override
  // lives here — a parent CSS class can't shadow the root's own declaration.
  const isDesktop = useMediaQuery(`(min-width: ${theme.breakpoints.lg})`);
  const isDesktopWide = useMediaQuery(DESKTOP_WIDE_MEDIA_QUERY);
  // The narrow desktop band (640-799px): the sidebar is already the auto-collapsed
  // icon rail, so there is no horizontal room for the labelled New-event / Quick-links
  // buttons (they go icon-only) and the row runs with tighter gaps. It is also the
  // band where no view rail can fit beside the date controls, so the compact
  // navigator renders there whatever the `desktopChrome` flag says.
  const isNarrowDesktop = isDesktop && !isDesktopWide;
  const isNarrow = useMediaQuery(NARROW_MEDIA_QUERY);
  // Touch-first devices: heavy grids skip the real cross-slide on them (see
  // `slidePeriod` below).
  const isCoarsePointer = useMediaQuery(COARSE_POINTER_MEDIA_QUERY);

  // Heights of the two chrome pieces. At lg ONE box pins at the top holding the
  // single desktop row (rail + date controls, or the compact navigator):
  // topChromeHeight = its height, bottomChromeHeight = 0.
  // Below lg the chrome SPLITS: a thin view-name strip pins at the top
  // (topChromeHeight) and the date controls move to a FULL-WIDTH floating pill
  // at the bottom (bottomChromeHeight = its measured height; fabStackHeight =
  // the right-anchored New-event-FAB + chevron-pill stack above it). Measured
  // before first paint
  // (and on resize / breakpoint flip) so the pinned grid strips dock under the
  // top strip and the floating controls + FABs clear the pill.
  const tabsListRef = useRef<HTMLDivElement | null>(null);
  const bottomBarRef = useRef<HTMLDivElement | null>(null);
  const fabStackRef = useRef<HTMLDivElement | null>(null);
  const fabControlsRef = useRef<HTMLDivElement | null>(null);
  const [topChromeHeight, setTopChromeHeight] = useState(0);
  const [bottomChromeHeight, setBottomChromeHeight] = useState(0);
  const [fabStackHeight, setFabStackHeight] = useState(0);
  // Widths of the FAB row and of its always-present controls (the chevron pill +
  // the Quick-links circle): the leftover on the row's left is where the
  // minimized-draft chip docks (see `chipRoom` below). The New-event circle is
  // deliberately NOT inside the measured box so the swap decision never measures
  // the row mid-swap and flip-flops on resize ticks.
  const [fabStackWidth, setFabStackWidth] = useState(0);
  const [fabControlsWidth, setFabControlsWidth] = useState(0);
  // The desktop row's own inline size — the number that decides whether the view
  // rail fits beside the date controls (see `useRailChrome` below). Measured off
  // the row element rather than the viewport because the content width depends on
  // the sidebar the user can collapse at any width, and it is deliberately NOT
  // derived from the row's content: the row fills its container in both variants,
  // so swapping a rail for a navigator slab can never change what this measures.
  const chromeRowRef = useRef<HTMLDivElement | null>(null);
  const chromeRowObserverRef = useRef<ResizeObserver | null>(null);
  const [chromeRowWidth, setChromeRowWidth] = useState(0);
  // The row element belongs to the chrome, not to this component: it is absent
  // while the dashboard is still painting its skeleton, and it appears only once
  // the real chrome mounts. So the observer has to follow the NODE — a one-shot
  // `observe(chromeRowRef.current)` inside the effect below binds to nothing when
  // the row is not there yet and never re-binds, which could leave a 1920px desktop
  // showing the navigator slab until some unrelated element happened to resize.
  const attachChromeRow = useCallback((el: HTMLDivElement | null) => {
    chromeRowRef.current = el;
    chromeRowObserverRef.current?.disconnect();
    chromeRowObserverRef.current = null;
    if (!el) {
      return;
    }
    setChromeRowWidth(el.offsetWidth);
    const observer = new ResizeObserver(() => setChromeRowWidth(el.offsetWidth));
    observer.observe(el);
    chromeRowObserverRef.current = observer;
  }, []);
  useLayoutEffect(() => {
    const update = () => {
      setTopChromeHeight(tabsListRef.current?.offsetHeight ?? 0);
      setBottomChromeHeight(bottomBarRef.current?.offsetHeight ?? 0);
      setFabStackHeight(fabStackRef.current?.offsetHeight ?? 0);
      setFabStackWidth(fabStackRef.current?.offsetWidth ?? 0);
      setFabControlsWidth(fabControlsRef.current?.offsetWidth ?? 0);
      setChromeRowWidth(chromeRowRef.current?.offsetWidth ?? 0);
    };
    let frame = 0;
    let settleTimers: number[] = [];
    const schedule = () => {
      if (frame !== 0) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = 0;
        update();
      });
      // A fold/posture change can settle after the viewport event; re-read once
      // the transition has had time to finish.
      for (const timer of settleTimers) {
        window.clearTimeout(timer);
      }
      settleTimers = [250, 600, 1200].map((delay) => window.setTimeout(update, delay));
    };
    update();
    const observer = new ResizeObserver(update);
    if (tabsListRef.current) {
      observer.observe(tabsListRef.current);
    }
    if (bottomBarRef.current) {
      observer.observe(bottomBarRef.current);
    }
    if (fabStackRef.current) {
      observer.observe(fabStackRef.current);
    }
    if (fabControlsRef.current) {
      observer.observe(fabControlsRef.current);
    }
    // `chromeRowRef` is deliberately NOT observed here — the row mounts and
    // unmounts with the chrome, so `attachChromeRow` above owns that observer and
    // re-binds it to the live element. `update()` still reads the row, so a
    // viewport change re-reads it along with everything else.
    // Belt-and-braces for a chrome **tier flip** (compact ↔ wide) and the
    // standalone visual-viewport sync: the banner/box height is a fresh layout
    // after a viewport change, and some engines coalesce the observer
    // notification past the paint. Re-read on the viewport events too, so
    // `topChromeHeight` (pinned strips, Week (Grid) offsets) can never go stale
    // until a full reload.
    window.addEventListener("resize", schedule);
    window.addEventListener("orientationchange", schedule);
    const screenOrientation = window.screen?.orientation;
    screenOrientation?.addEventListener("change", schedule);
    const visualViewport = window.visualViewport;
    visualViewport?.addEventListener("resize", schedule);
    return () => {
      observer.disconnect();
      if (frame !== 0) cancelAnimationFrame(frame);
      for (const timer of settleTimers) {
        window.clearTimeout(timer);
      }
      window.removeEventListener("resize", schedule);
      window.removeEventListener("orientationchange", schedule);
      screenOrientation?.removeEventListener("change", schedule);
      visualViewport?.removeEventListener("resize", schedule);
    };
  }, [isDesktop]);

  // Desktop calendar chrome (Settings → Feature Flags): at `lg`+ the chrome is
  // ONE sticky row in both variants — `rail` keeps the saved views visible
  // beside the period label, the steppers and the two primary actions (the rail
  // is the row's only flexible element: it pans behind edge fades, and the ⌄
  // view list stays reachable), `compact` folds the views behind one navigator
  // trigger inside a slab. The rail additionally needs the measured row to be
  // wide enough to hold it (`RAIL_MIN_ROW_PX`) — measured, so the
  // user-collapsible sidebar and a missing Quick-links button are accounted for
  // without a viewport guess. Below it the navigator slab renders instead, so the
  // row never has to squeeze the period label or fold the views into a sliver.
  // Both are width-driven, like `isNarrowDesktop`: the row shape can never change
  // as the user pages months, and the vertical saving is identical either way.
  const useRailChrome =
    desktopChrome === "rail" && isDesktopWide && chromeRowWidth >= RAIL_MIN_ROW_PX;
  const isCompactRow = isDesktop && !useRailChrome;
  // The rail's two tiers: while the row cannot pay for both labels *and* leave
  // the strip whole, the primary actions become icon squares (their labels come
  // back above `RAIL_LABEL_ACTIONS_ROW_PX`). Deliberately rail-scoped — the
  // compact slab already decides its own action size (`isNarrowDesktop`), and it
  // has room for the labels at every width it renders.
  const iconOnlyActions =
    isNarrowDesktop || (useRailChrome && chromeRowWidth < RAIL_LABEL_ACTIONS_ROW_PX);

  // The event wizard modal scales with the viewport: it keeps phone widths
  // (xs/sm) below the desktop band, holds md (440px) across the narrow
  // desktop band, and widens to 720px once the shell's "wide desktop" band
  // (>= 800px) frees real horizontal space — that band also swaps the bottom
  // step strip for a left vertical step rail, whose column the extra width
  // pays for. The width is a pure function of the viewport — never of the
  // active step's content — so the fixed-height body keeps the step strip and
  // Back/Next bar from moving. One constant feeds the `size` prop and the
  // shrink-from-trigger width below so the two can never drift.
  const formModalWidthPx = isNarrow
    ? WIZARD_MODAL_WIDTH_PX.narrow
    : isDesktopWide
      ? WIZARD_MODAL_WIDTH_PX.wide
      : isDesktop
        ? WIZARD_MODAL_WIDTH_PX.desktop
        : WIZARD_MODAL_WIDTH_PX.mobile;

  // Immersive ("fullscreen") mode is owned by the AppShell — it renders the
  // header / bottom nav / sidebar being hidden. We only control it here and
  // always exit on unmount, so navigating away from the calendar restores
  // the chrome (the shell's fullscreenchange listener covers Esc / the
  // Android status-bar edge gesture).
  const immersiveMode = useImmersiveMode();
  const exitImmersive = immersiveMode.exit;
  useEffect(() => {
    return () => exitImmersive();
  }, [exitImmersive]);

  // The shell-owned event search modal: at `lg`+ the shell header's "Search
  // events" button opens it; below `lg` the floating control pill's own search
  // circle does. Both reach it through this context.
  const searchPanel = useSearchPanel();

  // In immersive mode the hidden bottom nav frees its clearance: the floating
  // clusters drop to the bare safe-area offset. Undefined keeps
  // FloatingToolbar's default var (the var lives on :root — the Affix portals
  // to <body>, outside any class scope). Below `lg` the bottom-most slot always
  // belongs to the full-width control pill, and the FAB row (with the minimized
  // draft docked in it) floats above it.
  const floatingBaseOffset = immersiveMode.active
    ? "var(--app-floating-bottom-offset-immersive)"
    : "var(--app-floating-bottom-offset)";

  // Timeline zoom (Day/Week (H) hour-slot width). Purely client-owned, seeded
  // once from the remembered cookie; `usePersistDashboardNav` below writes the
  // level back so a relaunch restores it. No render-phase sync: the user's
  // latest tap always wins, and the cookie (hence the next server seed) has
  // already converged to it.
  const [zoom, setZoom] = useState<SlotZoom>(initialZoom);
  // Tracks the previous zoom so the consolidated geometry effect (below) only
  // re-anchors the scroll on a genuine zoom change — never on mount, view
  // switches or breakpoint flips.
  const prevZoomRef = useRef(zoom);

  // Week (Grid) zoom is split into two independent levels: the day-column
  // WIDTH (slotZoom.gridWeekColumnWidth, floored at fit) and the hour-slot
  // HEIGHT (gridWeekSlotHeight). Same ownership contract as the other zooms —
  // client state seeded from the cookie, persisted back below. The grid's
  // scroll viewport is captured so each axis re-anchors its own scroll.
  const [gridWeekColZoom, setGridWeekColZoom] = useState<SlotZoom>(initialGridWeekColZoom);
  const [gridWeekRowZoom, setGridWeekRowZoom] = useState<SlotZoom>(initialGridWeekRowZoom);
  const prevGridWeekColZoomRef = useRef(gridWeekColZoom);
  const prevGridWeekRowZoomRef = useRef(gridWeekRowZoom);
  const gridWeekViewportRef = useRef<HTMLDivElement | null>(null);

  // Week (D) day-column zoom: a single horizontal axis over the matrix's
  // absolute px column floor (1 = the default readable width; zooming out stops
  // there). Same ownership contract as the other zooms — client state seeded
  // from the cookie, persisted back by `usePersistDashboardNav` below. The
  // matrix view owns the viewport, pinch and controls; this state is the
  // persisted level it renders from.
  const [weekMatrixZoom, setWeekMatrixZoom] = useState<SlotZoom>(initialWeekMatrixZoom);

  // Month-grid zoom: a multiplier of the "fit to viewport width" day columns
  // (1 = all seven days fit; the grid can never be narrower). Same ownership
  // contract as the timeline zoom: client state seeded from the cookie,
  // persisted back by `usePersistDashboardNav` below.
  const [monthZoom, setMonthZoom] = useState<MonthZoom>(initialMonthZoom);
  const prevMonthZoomRef = useRef(monthZoom);

  // Label-column widths for the schedule views: mobile-narrowed 48px/24px for
  // phones, comfortable 96px/56px on desktop.
  const scheduleLabelWidths = isDesktop
    ? { resource: "6rem", group: "3.5rem" }
    : { resource: "3rem", group: "1.5rem" };
  // Hour-slot (column) width for the schedule views, driven by the shared
  // timeline zoom: Week (H) slots are 60px phone-tuned / 72px at lg, the Day
  // view keeps Mantine's 80px — each multiplied by the zoom level (1 = these
  // defaults). See src/lib/ui/slotZoom.ts and GridNavControls.
  const weekSlotWidthValue = weekSlotWidth(zoom, isDesktop);
  const daySlotWidthValue = daySlotWidth(zoom);
  // The active schedule view's **base** hour-slot width (zoom 1), published as
  // `--c2-slot-base` on the canvas wrapper. The grid root and the pinned ruler
  // strips then derive their slot as `calc(var(--c2-slot-base) * <zoom>)`, with
  // the zoom multiplier driven by `--c2-zoom` / `--c2-zoom-anim` (see ZOOM_VAR).
  const scheduleSlotBase =
    view === "week"
      ? weekSlotWidth(1, isDesktop)
      : view === "schedule"
        ? daySlotWidth(1)
        : undefined;
  // The active view's zoom multiplier, published as `--c2-zoom` on the canvas
  // wrapper so every zoomed width/slot derives from one number (ZOOM_VAR).
  // Week (Grid) uses its columns level here; its row level is vertical and rides
  // its own `--c2-row-zoom` / ROW_ZOOM_VAR.
  const activeZoom =
    view === "month"
      ? monthZoom
      : view === "weekv2"
        ? weekMatrixZoom
        : view === "weekgrid"
          ? gridWeekColZoom
          : view === "schedule" || view === "week"
            ? zoom
            : undefined;
  // Week (Grid) zoom: independent column-width and slot-height levels. The
  // height expression carries no baked multiplier — the row zoom rides
  // ROW_ZOOM_VAR so `animateZoom` can drive it per frame.
  const gridWeekSlotHeightValue = gridWeekSlotHeight(ROW_ZOOM_VAR);

  // A deep-link target resolves from the grid's filtered `events` first (the
  // common case: it is on a selected calendar and matches the filters), then
  // from the client-resolved `deepLinkEvent` (the lean target action's result,
  // for an event the active filters or month window would otherwise drop).
  // Resolved synchronously at mount so the edit form / details modal initialize
  // without a follow-up render.
  const resolveDeepLinkEvent = (id: string | null): CalendarEvent | null => {
    if (!id) {
      return null;
    }
    return (
      findEventByOccurrence(events, id, date) ??
      (deepLinkEvent?.payload.eventId === id ? deepLinkEvent : null)
    );
  };

  const initialEditEvent = resolveDeepLinkEvent(initialEditEventId);

  const initialDetailEvent = resolveDeepLinkEvent(initialDetailEventId);

  // Registration events are organizer/admin-only. A `?edit=` link from a
  // participant or bystander opens the details modal instead of the wizard;
  // the server action enforces the same rule authoritatively.
  const canOpenEditForm = (event: CalendarEvent): boolean =>
    !event.payload.registrationEnabled || isAdmin || event.payload.creatorId === currentUser;
  const initialEditBlocked =
    initialEditEvent !== null && !canOpenEditForm(initialEditEvent) ? initialEditEvent : null;

  const [detailEvent, setDetailEvent] = useState<CalendarEvent | null>(
    initialDetailEvent ?? initialEditBlocked,
  );
  // A `?event=` deep link opens the details modal **immediately** as a skeleton
  // and resolves the target in the background, matching the app's standard
  // "open the modal, fetch underneath" pattern (the Double Booking detail). The
  // modal is never withheld until the server/filters resolve the event — the
  // pending flag drives `EventDetail`'s `loading` prop instead.
  const [detailLinkPending, setDetailLinkPending] = useState(
    initialDetailEventId !== null && initialDetailEvent === null,
  );
  // Mount the lazy details modal on first open, then keep it mounted so its
  // close animation is preserved. A deep link mounts it immediately.
  const [detailEverOpened, setDetailEverOpened] = useState(
    initialDetailEvent !== null || initialDetailEventId !== null || initialEditBlocked !== null,
  );
  if ((detailEvent !== null || detailLinkPending) && !detailEverOpened) {
    setDetailEverOpened(true);
  }
  // Where the tapped element sat on screen; the modal grows out of / shrinks
  // back into it (see src/lib/motion/origin.ts).
  const [detailOriginRect, setDetailOriginRect] = useState<Rect | null>(null);
  const [agendaOriginRect, setAgendaOriginRect] = useState<Rect | null>(null);
  const [formOriginRect, setFormOriginRect] = useState<Rect | null>(null);
  const [formState, setFormState] = useState<FormState | null>(() =>
    initialEditEvent && !initialEditBlocked
      ? {
          event: initialEditEvent,
          templateEvent: null,
          defaultDate: initialEditEvent.start.slice(0, 10),
        }
      : null,
  );
  // The wizard's submit-in-flight state. Discarding/minimizing while a save is
  // still running leaves the server action (and the serialized action queue)
  // behind a torn-down draft; the host refuses those paths until it settles.
  const [formSubmitting, setFormSubmitting] = useState(false);
  // Minimize: the wizard collapses into the docked draft bar while
  // `formMinimized` is true. The modal stays mounted (`keepMounted`) so the
  // draft survives.
  const [formMinimized, setFormMinimized] = useState(false);
  // A form start (new/edit/duplicate) requested while another draft is still
  // open. Confirming the discard prompt applies it; cancelling keeps the draft.
  const [pendingFormStart, setPendingFormStart] = useState<PendingFormStart | null>(null);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);
  // Focus lands on the draft bar's resume action after minimizing, so keyboard
  // and screen-reader users are not left on a hidden modal.
  const resumeDraftRef = useRef<HTMLButtonElement | null>(null);
  const formIsOpen = formState !== null;
  // The wizard chunk starts downloading the moment the draft exists (not when
  // the modal finishes its enter transition), so the skeleton beat is as short
  // as the network allows.
  const eventFormReady = useChunkReady(loadEventForm, formIsOpen);
  // A `?edit=` deep link opens the wizard on the dashboard's first mount; hold
  // that first open one frame so its enter transition runs (every later open
  // starts from the always-mounted closed modal and animates normally).
  const formModalOpened = useEnterTransitionReady(formIsOpen && !formMinimized);
  // The minimized draft's presentation, shared by the desktop bar and the mobile
  // FAB-row chip so both read from one place.
  const draftKind = formState?.event ? "edit" : formState?.templateEvent ? "duplicate" : "create";
  const draftTitle = formState?.event
    ? (formState.event.payload.rawTitle ?? formState.event.title)
    : formState?.templateEvent
      ? (formState.templateEvent.payload.rawTitle ?? formState.templateEvent.title)
      : null;
  // The minimized draft always docks as a chip inside the FAB row: the control pill
  // owns the bottom slot, the FAB row floats above it, and the chip flexes into
  // whatever the fixed controls leave on the row's left.
  //
  // `fabControlsWidth` measures only the always-present controls (chevron pill +
  // Quick-links circle), so the New-event circle's footprint is added back
  // analytically. When the leftover would be narrower than the chip's 56px floor,
  // the New-event circle yields its slot to the chip — it already carries the
  // create/resume affordance — which guarantees a dock at every viewport width.
  const createFootprint = FAB_SIZE + 12;
  const roomWithCreate = fabStackWidth - fabControlsWidth - createFootprint - 12;
  const createYielded = formState !== null && formMinimized && roomWithCreate < CHIP_FLOOR;
  const chipRoom = fabStackWidth - fabControlsWidth - 12 - (createYielded ? 0 : createFootprint);
  const chipCompact = chipRoom < CHIP_TEXT_MIN;
  const chipDiscard = chipRoom >= CHIP_DISCARD_MIN;
  const chipDetail = chipRoom >= CHIP_DETAIL_MIN;
  const fabBottomOffset = isDesktop
    ? undefined
    : `calc(${floatingBaseOffset} + ${bottomChromeHeight + 12}px)`;
  useEffect(() => {
    if (formMinimized) {
      resumeDraftRef.current?.focus({ preventScroll: true });
    }
  }, [formMinimized]);
  const [agendaDate, setAgendaDate] = useState<string | null>(null);
  // Direction of the last in-modal day change, so the new agenda can slide in
  // from the swipe/chevron direction (1 = next day, -1 = previous day,
  // 0 = none yet, e.g. right after the modal opened).
  const [agendaSlideDir, setAgendaSlideDir] = useState<0 | 1 | -1>(0);
  // The day the Agenda *tab* is showing (client source of truth while the tab
  // is up); null = follow the `?date=` prop. In-month changes apply locally
  // and sync the URL with a no-transition replace so no skeleton flashes.
  const [viewedDay, setViewedDay] = useState<string | null>(null);
  // `?date=` prop value before the last day write from the Agenda tab: while
  // the prop still holds it, a prop ≠ viewedDay diff is our own write in
  // flight, not an external navigation to follow. State (not a ref) so the
  // render-phase sync below can read it.
  const [agendaUrlBase, setAgendaUrlBase] = useState<string | null>(null);
  // Keep the last shown agenda date so the closing (shrink) animation still has
  // content while `opened` is already false.
  const [displayAgendaDate, setDisplayAgendaDate] = useState<string | null>(agendaDate);
  const [prevAgendaDate, setPrevAgendaDate] = useState<string | null>(agendaDate);
  if (agendaDate && agendaDate !== prevAgendaDate) {
    setPrevAgendaDate(agendaDate);
    setDisplayAgendaDate(agendaDate);
  }
  // Neither deep link is a failure while its independent target read is still in
  // flight: the details modal opens as a skeleton and the edit form opens when
  // the target lands. The alert is raised only once the link settles without a
  // match (see the pending-link reconciliation below).
  const [editLinkFailed, setEditLinkFailed] = useState(false);
  // A `?event=` deep link resolved while the component is already mounted (a
  // pinned-events tap on /dashboard is a same-route param change, so the
  // mount-time initializer above never re-runs). Track the last-handled id and
  // re-open the details for each new one; null (a stripped param) is ignored.
  const [prevDetailLinkId, setPrevDetailLinkId] = useState<string | null>(null);
  // A deep link whose target is not resolvable yet (a filtered-out event the
  // independent target action is still resolving) is held "pending" so the
  // details open when `deepLinkEvent` arrives. A manual close clears it, so a
  // closed modal is never force-reopened.
  const [pendingDetailLinkId, setPendingDetailLinkId] = useState<string | null>(
    initialDetailEventId !== null && initialDetailEvent === null ? initialDetailEventId : null,
  );
  // A stripped `event` param (the one-shot deep link is cleaned from the URL
  // after opening) should re-arm the same-id guard below, so clicking the same
  // search/pinned event again re-opens its details instead of silently no-oping.
  if (initialDetailEventId === null && prevDetailLinkId !== null) {
    setPrevDetailLinkId(null);
    setPendingDetailLinkId(null);
    setDetailLinkPending(false);
  }
  if (initialDetailEventId !== null && initialDetailEventId !== prevDetailLinkId) {
    setPrevDetailLinkId(initialDetailEventId);
    const found = resolveDeepLinkEvent(initialDetailEventId);
    setDetailEvent(found);
    // Show the skeleton modal first, then resolve underneath (never withhold the
    // modal until the target lands). The failure alert is held back until the
    // read settles — see below.
    setDetailLinkPending(found === null);
    setEditLinkFailed(false);
    setPendingDetailLinkId(found === null ? initialDetailEventId : null);
  }
  if (initialDetailEventId !== null && pendingDetailLinkId === initialDetailEventId) {
    const found = resolveDeepLinkEvent(initialDetailEventId);
    if (found) {
      setPendingDetailLinkId(null);
      setDetailLinkPending(false);
      setEditLinkFailed(false);
      setDetailEvent(found);
    } else if (deepLinkSettled) {
      // The read settled and the target still isn't present (deleted, or a
      // genuinely unknown id): stop the skeleton and surface the advisory.
      setPendingDetailLinkId(null);
      setDetailLinkPending(false);
      setEditLinkFailed(true);
    }
  }
  // Same-route `?edit=` deep link (the search modal's "Edit" action opened
  // while the dashboard is already mounted): the mount-time `formState`
  // initializer above never re-runs, so re-open the edit form per new id,
  // mirroring the detail link handling above.
  const [prevEditLinkId, setPrevEditLinkId] = useState<string | null>(initialEditEventId);
  const [pendingEditLinkId, setPendingEditLinkId] = useState<string | null>(
    initialEditEventId !== null && initialEditEvent === null ? initialEditEventId : null,
  );
  // Re-arm the same-id guard when the one-shot `edit` param is stripped, so the
  // same event can be opened for editing again (mirrors the detail link).
  if (initialEditEventId === null && prevEditLinkId !== null) {
    setPrevEditLinkId(null);
    setPendingEditLinkId(null);
  }
  if (initialEditEventId !== null && initialEditEventId !== prevEditLinkId) {
    setPrevEditLinkId(initialEditEventId);
    const found = resolveDeepLinkEvent(initialEditEventId);
    if (found) {
      applyDeepLinkEdit(found);
    }
    setEditLinkFailed(false);
    setPendingEditLinkId(found === null ? initialEditEventId : null);
  }
  if (initialEditEventId !== null && pendingEditLinkId === initialEditEventId) {
    const found = resolveDeepLinkEvent(initialEditEventId);
    if (found) {
      setPendingEditLinkId(null);
      setEditLinkFailed(false);
      applyDeepLinkEdit(found);
    } else if (deepLinkSettled) {
      // The read settled and the target still isn't present: stop waiting and
      // surface the advisory.
      setPendingEditLinkId(null);
      setEditLinkFailed(true);
    }
  }
  const [filterEverOpened, setFilterEverOpened] = useState(false);
  const [filterOpened, { open: openFilterBase, close: closeFilter }] = useDisclosure(false);
  // The data on screen must belong to the tab the chrome names. A tab switch
  // whose data hasn't landed yet still renders the previous tab's
  // events/filters, so opening the dialog then would show (and then persist) the
  // wrong tab's selections — hold the dialog until the read has caught up.
  const filterDataReady = dataViewId === activeView.id;
  const openFilter = useCallback(() => {
    if (!filterDataReady) return;
    setFilterEverOpened(true);
    preloadFilterModal();
    openFilterBase();
  }, [filterDataReady, openFilterBase]);
  // Where the filter trigger sat on screen; the dialog grows out of / shrinks
  // back into it (see src/lib/motion/origin.ts).
  const [filterOriginRect, setFilterOriginRect] = useState<Rect | null>(null);
  // One-shot intent: after the Manage-views modal's per-row Filters action
  // switches tabs, open that tab's filter dialog once it is the active view
  // (its resolved filter values arrive with the tab's data).
  const [pendingFilterViewId, setPendingFilterViewId] = useState<string | null>(null);
  const [pickerOpened, { open: openPicker, close: closePicker }] = useDisclosure(false);
  // Where the date trigger sat on screen; the picker grows out of / shrinks
  // back into it (see src/lib/motion/origin.ts).
  const [pickerOriginRect, setPickerOriginRect] = useState<Rect | null>(null);
  // Lazy-mount the picker: no chunk download until the target screen needs it.
  const [pickerEverOpened, setPickerEverOpened] = useState(false);
  if (pickerOpened && !pickerEverOpened) {
    setPickerEverOpened(true);
  }

  // "Add view" dialog draft (kind picker + name).
  const [createOpened, { open: openCreateView, close: closeCreateView }] = useDisclosure(false);
  const [createKind, setCreateKind] = useState<DashboardViewKind>("month");
  const [createName, setCreateName] = useState(DASHBOARD_VIEW_KIND_LABELS.month);
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Shared-view deep link (`?share=<token>`): open the import dialog until the
  // user closes it, then strip the one-shot param. A newly arrived token (or
  // the same link after a reload) opens afresh.
  const shareParam = searchParams.get("share")?.trim();
  const shareToken = shareParam && shareParam.length > 0 ? shareParam : null;
  const [dismissedShareToken, setDismissedShareToken] = useState<string | null>(null);
  if (shareToken === null && dismissedShareToken !== null) {
    setDismissedShareToken(null);
  }
  const shareImportOpen = shareToken !== null && shareToken !== dismissedShareToken;
  // Lazy-mount the import dialog on the first share link (it stays mounted so
  // its close animation survives), never on an ordinary dashboard load.
  const [shareEverOpened, setShareEverOpened] = useState(false);
  if (shareImportOpen && !shareEverOpened) {
    setShareEverOpened(true);
  }

  // Optimistic active-tab highlight (`shownTabId`): leads the server-resolved
  // `activeView` so a tab tap highlights instantly (even between two tabs of
  // the same kind) while the grid waits behind its skeleton. Render-phase
  // sync follows external prop changes — back/forward, deep links, server
  // re-renders after create/delete — and re-snaps to the committed props
  // whenever our navigation transition has ended.
  const [shownTabId, setShownTabId] = useState(activeView.id);

  // Optimistic date-nav chrome (`shown*`): leads the server-resolved props so
  // tab taps, chevrons and Today answer instantly while the grid waits behind
  // its skeleton for real data. Taps write these directly (shift*/switchTab/
  // goToday/pickDate); the render-phase sync below follows external prop
  // changes (back/forward, deep links, cold starts) and — whenever our
  // navigation transition has ended — re-snaps to the committed props,
  // healing a failed or offline navigation instead of stranding the chrome on
  // an intent that never landed. Same "adjust state during render" pattern as
  // `shownTabId` above.
  const [shownView, setShownView] = useState(view);
  const [shownMonth, setShownMonth] = useState(month);
  const [shownDate, setShownDate] = useState(date);
  const [prevNavSync, setPrevNavSync] = useState({
    tabId: activeView.id,
    view,
    month,
    date,
    isPending,
  });
  if (
    prevNavSync.tabId !== activeView.id ||
    prevNavSync.view !== view ||
    prevNavSync.month !== month ||
    prevNavSync.date !== date ||
    prevNavSync.isPending !== isPending
  ) {
    setPrevNavSync({ tabId: activeView.id, view, month, date, isPending });
    // While our transition is in flight the optimistic values stand; once it
    // ends, keep them until the held data actually answers the context
    // (`isNavigating`) — the committed month/view can still be the previous one
    // while a new month's data is read, and re-snapping would strand the chrome
    // there and drop the grid skeleton mid-load. A failed read (`isNavigating`
    // false, failed context) still heals back to the committed props.
    if (!isPending && !isNavigating) {
      setShownTabId(activeView.id);
      setShownView(view);
      setShownMonth(month);
      setShownDate(date);
    }
  }
  const shownIsAgenda = shownView === "agenda";
  const shownIsWeekV2 = shownView === "weekv2";
  const shownIsGridWeek = shownView === "weekgrid";
  const shownIsWeek = shownView === "week" || shownIsWeekV2 || shownIsGridWeek;
  // Day/week-anchored chrome flag mirroring `isAnchoredView`, which stays bound
  // to the committed props because it drives data rendering below.
  const shownIsAnchored = shownView === "schedule" || shownIsWeek || shownIsAgenda;

  // Reclaim the shell's left/right gutters when the shown view is zoomed in:
  // the --app-shell-padding sides are bare chrome at rest (the grids fill the
  // padded width at fit), but once a zoom level pushes the grid past the
  // viewport it overflows into a horizontal pan — so the gutters become ~16px
  // of dead space per side. Bleeding the inner canvas wrapper (below) gives that
  // width back to the grid while the padded chrome and the floating controls
  // stay put. Keyed on the shown (optimistic) view like the Stack's own
  // className below, and on the horizontal axis only — Week (Grid)'s row zoom
  // never widens the grid. Follows the `shownIs*` flags because the zoom states
  // (see above) are all in scope; Agenda has no zoom and keeps the padding.
  const reclaimGutter =
    (shownView === "month" && monthZoom > 1) ||
    ((shownView === "schedule" || shownView === "week") && zoom > 1) ||
    (shownIsWeekV2 && weekMatrixZoom > 1) ||
    (shownIsGridWeek && gridWeekColZoom > 1);

  // Schedule strips (Week (H) day labels + the Day/Week hour rulers) follow
  // the grid's horizontal scroll via a direct DOM transform on a small
  // viewport-width wrapper; cells are only rendered for an advance-by-window
  // (WeekDayLabelStrip / TimeRulerStrip) — never a full-height week of cells,
  // which re-rasters while panning and lags. The strips own their window state;
  // the scroll/geometry handlers push position + slot px through these registered
  // callbacks (refs, so a scroll frame triggers no DashboardView render — only
  // the small strip re-renders when its window advances a batch).
  const rulerSlotPxRef = useRef(60);
  const advanceWeekLabelRef = useRef<((x: number, slot: number) => void) | null>(null);
  const advanceWeekRulerRef = useRef<((x: number, slot: number) => void) | null>(null);
  const advanceDayRulerRef = useRef<((x: number, slot: number) => void) | null>(null);
  const weekBoxRef = useRef<HTMLDivElement | null>(null);
  // The mobile floating chrome (bottom control pill + FAB row) hides while the
  // user is touching or scrolling the calendar pane and slides back when the
  // interaction stops — the pane is `weekBoxRef`; the pill/FAB are portaled
  // and the pan/zoom clusters are siblings, so they can't self-trigger.
  // Mobile only (`enabled` detaches at `lg`+); a tab switch forces it back.
  const chromeHidden = useChromeHide({
    enabled: !isDesktop,
    paneRef: weekBoxRef,
    // A view/tab switch or a fresh minimize puts the chrome back: the user just
    // worked with the modal, not the grid, so the docked draft chip must not be
    // left faded out behind a stale "touching the pane" state.
    resetKey: `${shownTabId}:${formMinimized}`,
  });
  // The grid/skeleton wrapper that plays the directional swipe on a view (tab)
  // switch. It stays mounted (a keyed remount would lose scroll state), so the
  // animation is restarted by toggling a class (see the layout effect below).
  const gridSlideRef = useRef<HTMLDivElement | null>(null);
  // Cached realized geometry for the schedule grids: the hour-slot width in px
  // at zoom 1 and the sticky label-column width in px. Probed once per geometry
  // change (mount / view switch / breakpoint / group presence) — never on a
  // zoom, where the slot width derives from the zoom ratio instead (re-probing
  // on zoom forced several synchronous reflows of the grid and delayed the
  // visible zoom — see the consolidated measurement effect below).
  const scheduleGeometryRef = useRef<{
    key: string;
    baseSlotPx: number;
    labelPx: number;
  } | null>(null);
  // Inner tracks of the pinned rulers follow horizontal scroll via direct DOM
  // transforms (see TimeRulerStrip); their cell width rides the --ruler-slot
  // var set on the content box by the measurement effect below. Viewport refs
  // sync the tracks on mount/load, when the views' start-scroll effects have
  // already positioned the grids.
  const weekRulerRef = useRef<HTMLDivElement | null>(null);
  const dayRulerRef = useRef<HTMLDivElement | null>(null);
  const weekDayLabelRef = useRef<HTMLDivElement | null>(null);
  const weekViewportRef = useRef<HTMLDivElement | null>(null);
  const dayViewportRef = useRef<HTMLDivElement | null>(null);
  const handleWeekScroll = useCallback((pos: { x: number }) => {
    if (weekDayLabelRef.current) {
      weekDayLabelRef.current.style.transform = `translateX(${-pos.x}px)`;
      weekDayLabelRef.current.style.setProperty("--c2-scroll-x", `${pos.x}px`);
    }
    if (weekRulerRef.current) {
      weekRulerRef.current.style.transform = `translateX(${-pos.x}px)`;
    }
    const slot = rulerSlotPxRef.current;
    advanceWeekLabelRef.current?.(pos.x, slot);
    advanceWeekRulerRef.current?.(pos.x, slot);
  }, []);
  const handleDayScroll = useCallback((pos: { x: number }) => {
    if (dayRulerRef.current) {
      dayRulerRef.current.style.transform = `translateX(${-pos.x}px)`;
    }
    advanceDayRulerRef.current?.(pos.x, rulerSlotPxRef.current);
  }, []);
  // Pinch-to-zoom (touch): a two-finger spread drives the active grid's zoom
  // level(s), snapped onto the same discrete levels the buttons step through
  // (the clamps do the snapping), so persistence and the re-anchor effects below
  // need no special casing. `pinchFocalRef` carries the gesture midpoint to
  // those effects (viewport-relative) so the content stays under the fingers
  // instead of jumping to the viewport centre; button zooms leave it unset.
  const pinchFocalRef = useRef<{ x?: number; y?: number }>({});
  const schedulePinchBaseRef = useRef<SlotZoom>(zoom);
  const monthPinchBaseRef = useRef<MonthZoom>(monthZoom);
  const gridWeekPinchBaseRef = useRef<{ col: SlotZoom; row: SlotZoom }>({
    col: gridWeekColZoom,
    row: gridWeekRowZoom,
  });
  const gridWeekPinchAxisRef = useRef<"x" | "y">("x");

  const schedulePinch = usePinchZoom({
    onStart: () => {
      schedulePinchBaseRef.current = zoom;
    },
    onPinch: ({ scale, focalX }) => {
      const next = clampZoom(schedulePinchBaseRef.current * scale);
      if (next === null || next === zoom) return;
      pinchFocalRef.current.x = focalX;
      setZoom(next);
    },
    onEnd: () => announce(`Zoom ${Math.round(zoom * 100)}%`),
  });

  const monthPinch = usePinchZoom({
    onStart: () => {
      monthPinchBaseRef.current = monthZoom;
    },
    onPinch: ({ scale, focalX }) => {
      const next = clampMonthZoom(monthPinchBaseRef.current * scale);
      if (next === null || next === monthZoom) return;
      pinchFocalRef.current.x = focalX;
      setMonthZoom(next);
    },
    onEnd: () => announce(`Zoom ${Math.round(monthZoom * 100)}%`),
  });

  // Week (Grid) has two axes: the gesture's initial spread picks one (side by
  // side → columns, stacked → rows) and it stays locked for the gesture.
  const gridWeekPinch = usePinchZoom({
    onStart: () => {
      gridWeekPinchBaseRef.current = { col: gridWeekColZoom, row: gridWeekRowZoom };
    },
    onPinch: ({ scale, axis, focalX, focalY }) => {
      gridWeekPinchAxisRef.current = axis;
      if (axis === "x") {
        const next = clampGridWeekColZoom(gridWeekPinchBaseRef.current.col * scale);
        if (next === null || next === gridWeekColZoom) return;
        pinchFocalRef.current.x = focalX;
        setGridWeekColZoom(next);
        return;
      }
      const next = clampZoom(gridWeekPinchBaseRef.current.row * scale);
      if (next === null || next === gridWeekRowZoom) return;
      pinchFocalRef.current.y = focalY;
      setGridWeekRowZoom(next);
    },
    onEnd: () => {
      if (gridWeekPinchAxisRef.current === "x") {
        announce(`Columns ${Math.round(gridWeekColZoom * 100)}%`);
      } else {
        announce(`Rows ${Math.round(gridWeekRowZoom * 100)}%`);
      }
    },
  });

  // Drag-to-pan + edge pan buttons for the schedule grids (see useGridPan):
  // Mantine hides the native scrollbar and its 4px bar sits at the bottom of
  // a full-height table, so without this there is no discoverable horizontal
  // affordance. Always enabled — overflow exists on both desktop and mobile.
  // `pan-x pan-y` keeps native panning but stops the browser page-pinching
  // over the grid, so the pinch handlers above own the two-finger gesture.
  const schedulePan = useGridPan({ touchAction: "pan-x pan-y" });
  const weekGridViewportRef = useMergedRef(
    weekViewportRef,
    schedulePan.viewportRef,
    schedulePinch.ref,
  );
  const dayGridViewportRef = useMergedRef(
    dayViewportRef,
    schedulePan.viewportRef,
    schedulePinch.ref,
  );
  // Stable identity: the schedule views must not receive fresh
  // `scrollAreaProps` objects on every scroll frame (schedulePan.viewportProps
  // is memoized and only changes at a drag/scroll-edge boundary).
  const weekScrollAreaProps = useMemo(
    () => ({
      viewportRef: weekGridViewportRef,
      onScrollPositionChange: handleWeekScroll,
      viewportProps: schedulePan.viewportProps,
    }),
    [handleWeekScroll, weekGridViewportRef, schedulePan.viewportProps],
  );
  const dayScrollAreaProps = useMemo(
    () => ({
      viewportRef: dayGridViewportRef,
      onScrollPositionChange: handleDayScroll,
      viewportProps: schedulePan.viewportProps,
    }),
    [handleDayScroll, dayGridViewportRef, schedulePan.viewportProps],
  );
  // Month view horizontal tracking: the pinned weekday-initials strip follows
  // the MonthView's ScrollArea scroll. The grid fits the viewport width at
  // zoom 1; zooming in widens it past the viewport (overflowing the same way
  // narrow screens always did), which is when this pan applies. The strip's
  // own pan/drag + edge buttons are the month instance of useGridPan — the
  // same affordances the schedule grids get.
  const monthPan = useGridPan({ touchAction: "pan-x pan-y" });
  const monthViewportRef = useRef<HTMLDivElement | null>(null);
  const monthGridViewportRef = useMergedRef(monthViewportRef, monthPan.viewportRef, monthPinch.ref);
  const monthWeekdayTrackRef = useRef<HTMLDivElement | null>(null);
  const handleMonthScroll = useCallback((pos: { x: number }) => {
    if (monthWeekdayTrackRef.current) {
      monthWeekdayTrackRef.current.style.transform = `translateX(${-pos.x}px)`;
    }
  }, []);
  // Stable identity (see weekScrollAreaProps above): the MonthView must not
  // receive fresh `scrollAreaProps` objects on every scroll frame.
  const monthScrollAreaProps = useMemo(
    () => ({
      viewportRef: monthGridViewportRef,
      onScrollPositionChange: handleMonthScroll,
      viewportProps: monthPan.viewportProps,
    }),
    [handleMonthScroll, monthGridViewportRef, monthPan.viewportProps],
  );
  // Week (Grid) horizontal pan: the grid fits the viewport width at zoom <= 1;
  // zooming in widens the day columns past it, which is when this pan applies.
  // The viewport ref is merged with the vertical re-anchor ref above.
  const gridWeekPan = useGridPan({ touchAction: "pan-x pan-y" });
  const { remeasure: remeasureGridWeekPan } = gridWeekPan;
  const gridWeekGridViewportRef = useMergedRef(
    gridWeekViewportRef,
    gridWeekPan.viewportRef,
    gridWeekPinch.ref,
  );
  // The viewport is also the grid's **vertical** scroller: bounding it to the
  // space below the chrome turns the library's content-height ScrollArea into an
  // internal one, so its day header (sticky, top: 0) and our sticky all-day row
  // pin while the hour rows scroll — and `startScrollTime` + the row-zoom
  // re-anchor (both read the viewport's scrollTop) finally take effect.
  // `--c2-weekgrid-bottom-budget` is 0 on mobile (the grid runs flush to the
  // bottom nav; the FABs overlay it, and the page drops their clearance via
  // `.weekgrid-page-pad`) and shell-padding + xl at lg, so the page itself
  // never scrolls (a page scroll would slide the pinned chrome under the app
  // header).
  //
  // At `lg` the viewport's top is lifted **behind** the sticky chrome (the
  // `.c2-gutter-anim` negative top margin below), so the hour rows scroll under
  // the frosted chrome like every other week view. The grid's own day header /
  // all-day row are re-pinned below the chrome and the height no longer
  // subtracts that chrome; below `lg` the top chrome is just the name strip,
  // and the grid runs flush to the bottom nav again. The full-width floating
  // pill overlays the grid's bottom band (its surface passes pointer events
  // through, see `.c2-control-pill`), and the right-anchored FAB row overlays
  // its bottom-right corner.
  const gridWeekMaxHeight = isDesktop
    ? `calc(var(--app-shell-vh, 100dvh) - var(--app-shell-header-offset) - var(--app-shell-footer-offset) - var(--c2-weekgrid-bottom-budget, 0px))`
    : `calc(var(--app-shell-vh, 100dvh) - var(--app-shell-header-offset) - var(--app-shell-footer-offset) - var(--mantine-spacing-sm) - var(--c2-weekgrid-bottom-budget, 0px) - ${topChromeHeight}px)`;
  const gridWeekScrollAreaProps = useMemo(
    () => ({
      viewportRef: gridWeekGridViewportRef,
      viewportProps: gridWeekPan.viewportProps,
      style: { maxHeight: gridWeekMaxHeight },
    }),
    [gridWeekGridViewportRef, gridWeekPan.viewportProps, gridWeekMaxHeight],
  );

  // Post-mutation refresh (event create/update/delete, detail actions): the
  // shared bar reports the re-read that follows the saved state.
  const refreshAfterSave = revalidate;

  // Skeleton-only loading: the grid skeleton follows **data coverage**, not the
  // router transition — `isNavigating` is true from the instant the URL context
  // changes until the held data answers it (or the fetch fails), so it can't
  // gap around the data fetch or flash on a covered/equivalent tab switch.
  // `useMinSkeletonHold` keeps it up for a minimum hold so fast (cached) loads
  // read as a deliberate sequence instead of a flash. The reveal itself is the
  // `CrossfadeSwap` below (the outgoing skeleton dissolves over the content);
  // on a cold mount the static `content-enter` class ships in the SSR HTML and
  // fades the shell in once, then the crossfade owns every later reveal. The
  // one-shot `edit`/`event` strips are plain replaces (no transition), so they
  // never set the pending flag and never replay the reveal. (Force refresh is a
  // full page reload from the profile menu now — its wait is the route
  // loading.tsx, not this skeleton.)
  //
  // The month grid renders the committed record's month (`month`), which lags
  // the URL while a new month is read — and `isNavigating` can itself lag
  // through the router transition (its `searchParams` source updates only when
  // the RSC payload lands, so even a device-cached month would flash its
  // skeleton during that gap). Only draw the tapped month immediately when the
  // held record already read **every** month that grid renders: a partial
  // overlap would paint the tapped month with empty trailing days that then fill
  // in when the read lands, and the suppressed skeleton means that pop-in has no
  // loading signal (the tab spinner is the only one, and it is not rendered
  // below `lg`). A far jump (no usable in-memory events) keeps the skeleton.
  // Warm months still paint instantly: a warmed target month becomes the
  // displayed record, so `month` already equals the tapped month and this branch
  // never applies. Anchored views don't need this: their `date` prop is
  // URL-first, and a cross-month move is already `isNavigating`.
  const monthChanging = shownView === "month" && shownMonth !== month;
  const monthOptimistic = monthChanging && gridMonthsCovered(month, shownMonth, weekStartsOn);
  const monthPending = monthChanging && !monthOptimistic;
  // Hold the skeleton until the real renderer chunk can mount, not just until
  // the data lands: otherwise the crossfade would dissolve into
  // `next/dynamic`'s fallback skeleton and the actual grid would still
  // hard-cut in afterwards. Renderer chunks for the account's tabs warm at idle
  // and on tab intent, and a cached chunk resolves before paint, so this adds
  // no minimum-hold beat (the data hold above still owns that cadence).
  const dataLoading = useMinSkeletonHold((isNavigating && !monthOptimistic) || monthPending);
  const rendererReady = useRendererReady(view);
  const gridLoading = dataLoading || !rendererReady;

  // Fit-to-height month fill (`lg` only; the whole grid lands inside the screen —
  // docs/dashboard-views.md §1.8.1). The month column becomes a bounded flex
  // column (fixed weekday strip + the grid filling the remaining viewport
  // height), and the shared pure `monthFillEvents` math turns the natural
  // 4–6 week rows into a fractional `--month-view-max-events` so the rows land
  // exactly inside the box: no vertical scroll on any desktop viewport (chips
  // scale with the row; the per-day count follows, up to an 8-chip ceiling). Only
  // the box height is measured —
  // the vertical budget itself rides the shell CSS vars plus the measured
  // chrome, so fullscreen/immersive and resizes re-fill with no extra math.
  // Below `lg` the month stays the document-scrolling grid, so nothing applies.
  const monthFitBoxRef = useRef<HTMLDivElement | null>(null);
  const monthFitRef = useMergedRef(gridSlideRef, monthFitBoxRef);
  const monthFitActive = isDesktop && shownView === "month";
  // The viewport-bounded view at `lg` (Month fit-to-height). Its height is a
  // pure CSS flex chain (see the Stack + wrapper below), never `100dvh −
  // measured chrome`, so a resize can't leave a blank strip under the grid when
  // a chrome-tier flip coalesces its observer.
  const boundedPage = monthFitActive;
  const [monthFitHeight, setMonthFitHeight] = useState(0);
  useLayoutEffect(() => {
    const el = monthFitBoxRef.current;
    if (!monthFitActive || !el) {
      setMonthFitHeight(0);
      return;
    }
    const update = () => setMonthFitHeight(el.clientHeight);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    // A chrome tier flip changes the box height *and* can coalesce the observer
    // notification past the paint; re-read on viewport changes too, with a
    // post-fold settle pass so a late `--app-shell-vh` update still re-fills.
    let frame = 0;
    let settleTimers: number[] = [];
    const schedule = () => {
      if (frame !== 0) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = 0;
        update();
      });
      for (const timer of settleTimers) {
        window.clearTimeout(timer);
      }
      settleTimers = [250, 600, 1200].map((delay) => window.setTimeout(update, delay));
    };
    window.addEventListener("resize", schedule);
    window.addEventListener("orientationchange", schedule);
    const screenOrientation = window.screen?.orientation;
    screenOrientation?.addEventListener("change", schedule);
    const visualViewport = window.visualViewport;
    visualViewport?.addEventListener("resize", schedule);
    return () => {
      observer.disconnect();
      if (frame !== 0) cancelAnimationFrame(frame);
      for (const timer of settleTimers) {
        window.clearTimeout(timer);
      }
      window.removeEventListener("resize", schedule);
      window.removeEventListener("orientationchange", schedule);
      screenOrientation?.removeEventListener("change", schedule);
      visualViewport?.removeEventListener("resize", schedule);
    };
  }, [monthFitActive, topChromeHeight]);
  // Rows must match what the grid actually renders — the optimistic month
  // while an adjacent month is still being read.
  const monthFitRows = monthGridRows(monthOptimistic ? shownMonth : month, weekStartsOn);
  const monthFitStyle = useMemo<CSSProperties | undefined>(() => {
    if (!monthFitActive || monthFitHeight <= 0) {
      return undefined;
    }
    const events = monthFillEvents(monthFitHeight, monthFitRows);
    if (events === null) {
      return undefined;
    }
    return { "--month-view-max-events": String(events) } as CSSProperties;
  }, [monthFitActive, monthFitHeight, monthFitRows]);
  // Adaptive chip count: the fitted row shrinks the chip slot, so the per-day
  // count follows the row's room at the chip's 15px physical minimum, ceiling 8
  // (see `monthFitChipCount`) — overflow goes to the "+N more" popover, and
  // `sortMineFirst` keeps the user's events at the head of the visible set.
  const monthFitChips = useMemo(() => {
    if (!monthFitActive || monthFitHeight <= 0) {
      return undefined;
    }
    return monthFitChipCount(monthFitHeight, monthFitRows);
  }, [monthFitActive, monthFitHeight, monthFitRows]);

  // Directional swipe on the grid/skeleton wrapper, for two kinds of change:
  // - a view (tab) switch: the target's side in the strip picks the direction
  //   (a target earlier in the strip enters from the right, later from the
  //   left) — below `lg` there is no strip, so the switch instead plays a
  //   fade + 8px rise entrance (docs/dashboard-views.md §1.1);
  // - a date move within the same view (chevron/Today/picker): forward in time
  //   enters from the right, backward from the left — matching the Agenda slide.
  // Driven by the optimistic chrome (`shown*`), so the slide starts on tap while
  // the skeleton is up (a warm switch keeps `gridLoading` false, so a
  // reveal-triggered animation would never run). The Agenda tab is excluded
  // (`slidePeriodKey` null): it owns its own inner keyed slide. A tab switch
  // takes precedence, and the date branch is suppressed while a tab transition
  // is still in flight (`shownTabId` leading `activeView.id`), so a
  // Month↔anchored switch — which also resets the date — slides only once.
  const slidePeriodKey =
    shownView === "agenda" ? null : shownView === "month" ? shownMonth : shownDate;
  const prevSlideRef = useRef({ viewId: activeView.id, periodKey: slidePeriodKey });
  useLayoutEffect(() => {
    const prev = prevSlideRef.current;
    prevSlideRef.current = { viewId: activeView.id, periodKey: slidePeriodKey };
    const tabSwitch = prev.viewId !== activeView.id;
    let dir: 1 | -1 | 0 = 0;
    if (tabSwitch) {
      dir = viewSwitchDirection(prev.viewId, activeView.id, tabs);
    } else if (shownTabId === activeView.id) {
      dir = periodSwitchDirection(prev.periodKey, slidePeriodKey);
    }
    if (dir === 0) return;
    const el = gridSlideRef.current;
    if (!el) return;
    // A real View Transition already slid this exact period change: the step
    // handler keeps its direction class on the grid box for the transition's
    // whole duration, and this effect runs inside that commit — seeing the
    // class means the cross-slide owns the change, so the nudge stands down
    // (docs/loading-transitions.md §1.14.1). Tab switches and external
    // navigations never carry the class and keep the nudge.
    if (
      !tabSwitch &&
      (el.classList.contains(GRID_SLIDE_NEXT) || el.classList.contains(GRID_SLIDE_PREV))
    ) {
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Web Animations API instead of a CSS-class toggle: restarting a CSS keyframe
    // requires forcing a synchronous reflow (`void el.offsetWidth`) of the whole
    // grid, which is a layout pass over a large subtree on every tab/date change.
    // `el.animate` restarts without touching layout.
    for (const running of el.getAnimations()) {
      running.cancel();
    }
    // Below `lg` there is no tab strip, so the "side of the strip" metaphor
    // doesn't exist: a tab switch instead plays the app's reveal entrance
    // (fade + 8px rise, like `c2-page-in`). Date moves keep the horizontal
    // swipe — the chevrons carry the direction on mobile too (docs/dashboard-views.md §1.1).
    if (tabSwitch && !isDesktop) {
      el.animate(
        [
          { opacity: 0, transform: "translateY(8px)" },
          { opacity: 1, transform: "translateY(0)" },
        ],
        { duration: motion.duration.standard, easing: motion.easing.out },
      );
      return;
    }
    el.animate([{ transform: `translateX(${dir * 10}%)` }, { transform: "translateX(0)" }], {
      duration: motion.duration.standard,
      easing: motion.easing.out,
    });
  }, [activeView.id, slidePeriodKey, shownTabId, tabs, isDesktop, motion]);

  // Device-local "where you are": persist the resolved date/month anchor and
  // the Day/Week (H) + Month-grid zooms to the per-device cookie whenever the
  // rendered state changes, so a cold start (or F5) lands on the same period
  // and zooms. The date is stored when the URL pins one (day-anchored views).
  // In Month view the remembered month drives the read. The tabs + their
  // filters are server-side and need no cookie. An in-month day move no longer
  // refetches, so the committed `date` prop lags the URL — persist the
  // client-effective date instead.
  const effectiveDate = view === "agenda" ? (viewedDay ?? date) : shownDate;
  usePersistDashboardNav({
    ...(searchParams.has("date") ? { date: effectiveDate } : {}),
    month,
    zoom,
    gridWeekColZoom,
    gridWeekRowZoom,
    weekMatrixZoom,
    monthZoom,
  });

  // Post-mutation refresh reporter for the view (tab) CRUD: renames, reorder
  // and non-active deletes re-read the route so the server renders the new tab
  // list (the activity bar covers the otherwise-invisible refresh).
  const refreshAfterViewsSave = revalidate;

  // The date shown in the agenda day modal; persists through the exit
  // animation so the shrinking box still has content.
  const agendaViewDate = agendaDate ?? displayAgendaDate;

  // Viewport size for the modal grow-from-tapped-element math. Reading it
  // during render (or via Mantine's `useViewportSize`, which re-rendered this
  // whole view on every resize — address-bar show/hide, keyboard) is
  // undesirable, so it is captured once when a modal opens: the modal's origin
  // is fixed at open, and a later resize need not re-render. `modalViewport` is
  // only read while a modal is actually mounted.
  const [modalViewport, setModalViewport] = useState({ w: 0, h: 0 });
  const captureModalViewport = useCallback(() => {
    setModalViewport({ w: window.innerWidth, h: window.innerHeight });
  }, []);
  const viewport = modalViewport;
  // The agenda-day and event-form modals widen at lg (and the event form
  // again at the wide-desktop band), so each shrink-to-target scale must use
  // its own modal's matching content width.
  const agendaContentWidth = modalContentWidth(viewport, isNarrow ? 320 : isDesktop ? 440 : 380);
  const formContentWidth = modalContentWidth(viewport, formModalWidthPx);
  const agendaTransitionProps = modalZoomTransitionProps(
    motion,
    agendaOriginRect,
    viewport,
    agendaContentWidth,
  );
  const formTransitionProps = modalFormTransitionProps(
    motion,
    formOriginRect,
    viewport,
    formContentWidth,
  );

  // Nav-row labels derive from the optimistic `shown*` chrome so the period
  // text moves the instant a control is tapped. The grid/ruler branches below
  // guard on the committed `view` too, and whenever it renders (!gridLoading)
  // the sync above guarantees shown === committed, so these never feed stale
  // values into data rendering.
  const monthLabel = dayjs(`${shownMonth}-01`).format("MMMM YYYY");
  const dayLabel = dayjs(shownDate).format("ddd, MMM D, YYYY");
  const week =
    shownView === "week" || shownView === "weekv2" || shownView === "weekgrid"
      ? weekDays(shownDate, weekStartsOn)
      : null;
  const weekLabel = week ? formatWeekLabel(week[0], week[6]) : "";
  const periodLabel = shownIsAgenda
    ? dayjs(viewedDay ?? shownDate).format("ddd, MMM D, YYYY")
    : shownIsWeek
      ? weekLabel
      : shownIsAnchored
        ? dayLabel
        : monthLabel;

  // The tab currently highlighted (optimistic during a switch); its name drives
  // the sr announcement, the mobile view-menu trigger's label and the compact
  // desktop row's view trigger. `shownTab` also carries the kind icon there.
  const shownTab = tabs.find((tab) => tab.id === shownTabId) ?? null;
  const shownTabName = shownTab?.name ?? activeView.name;

  // Screen-reader announcement of view/period changes (tab taps, chevrons,
  // Today, date picker, agenda swipes all flow through the optimistic chrome,
  // so one watcher covers them). The first render only records the baseline —
  // announcing on plain page load would be noise.
  const lastAnnouncedChromeRef = useRef<string | null>(null);
  useEffect(() => {
    const message = `${shownTabName} view, ${periodLabel}`;
    if (lastAnnouncedChromeRef.current === null) {
      lastAnnouncedChromeRef.current = message;
      return;
    }
    if (lastAnnouncedChromeRef.current !== message) {
      lastAnnouncedChromeRef.current = message;
      announce(message);
    }
  }, [shownTabName, shownView, periodLabel]);
  const today = dayjs().format("YYYY-MM-DD");
  const todayMonth = dayjs().format("YYYY-MM");
  // A1: the Today jump (mobile pill + compact cluster) exists only while today
  // is outside the shown period — the same optimistic `shown*` state the period
  // label reads, so the control and the label never disagree. Agenda passes
  // its viewed day, week kinds the whole week (a week merely containing today
  // is on today).
  const offToday = isOffToday(
    shownIsAgenda
      ? { kind: "day", date: viewedDay ?? shownDate }
      : shownIsWeek
        ? { kind: "week", date: shownDate, weekStartsOn }
        : shownIsAnchored
          ? { kind: "day", date: shownDate }
          : { kind: "month", month: shownMonth },
    today,
  );
  // Start-scroll anchor for the Day/Week (H) timelines: when the shown period
  // contains today the grid opens at the current time, otherwise the 07:00
  // working-day default. Only consumed by the library's client mount effect
  // (never emitted to the DOM), so the client-computed value is hydration-safe.
  const currentScrollTime = dayjs().format("HH:mm:ss");

  // ---- Optimistic mutations -------------------------------------------------
  // The grid data is the server `events` prop; while a create/edit/delete runs
  // (serial Google writes, then a read-your-own-writes refresh) the client
  // renders a stand-in through these overlay ops so the grid reflects the
  // change immediately. All view memos below consume `viewEvents`, never the
  // raw prop. Design: docs/optimistic-mutations.md.
  const [optimisticOps, setOptimisticOps] = useState<OptimisticOp[]>([]);

  const applyOptimistic = useCallback((op: OptimisticOp) => {
    setOptimisticOps((current) => [...current, op]);
  }, []);
  const rollbackOptimistic = useCallback((opId: string) => {
    setOptimisticOps((current) => current.filter((op) => op.id !== opId));
  }, []);
  const settleOptimistic = useCallback((opId: string, result: EventActionOk) => {
    setOptimisticOps((current) =>
      current.map((op) => {
        if (op.id !== opId) {
          return op;
        }
        if (op.kind === "remove") {
          return { ...op, settled: true };
        }
        // Pin the stand-in to the server's group id and real copy ids so it
        // stays clickable-safe and reconciles by identity, not by placeholder.
        const copy = result.copies.find((c) => c.calendarId === op.event.payload.calendarId);
        const eventId = result.eventId ?? op.event.payload.eventId;
        return {
          ...op,
          settled: true,
          event: {
            ...op.event,
            id: `${op.event.payload.calendarId}:${eventId ?? copy?.googleEventId ?? op.event.payload.googleEventId}`,
            payload: {
              ...op.event.payload,
              eventId,
              googleEventId: copy?.googleEventId ?? op.event.payload.googleEventId,
            },
          },
        };
      }),
    );
  }, []);

  // Drop settled ops the moment an authoritative `events` prop arrives after
  // the mutation's refresh (read-your-own-writes guarantees that prop already
  // reflects the mutation, so the overlay can hand off without a flicker).
  // This is a guarded render-phase state adjustment (the codebase's standard
  // derived-state pattern — setState during render is allowed here, an effect
  // is not), so no commit ever shows the overlay over the fresh data.
  // The group ids of the ops that just dropped are parked in state so the
  // renderEvent hooks add `c2-chip-settle` to the incoming chips on the
  // adjusted re-render (the stand-in node is replaced, never morphed, so the
  // pop plays on the new node — docs/optimistic-mutations.md §1.3).
  const [lastEvents, setLastEvents] = useState<readonly CalendarEvent[]>(events);
  const [justSettledIds, setJustSettledIds] = useState<ReadonlySet<string>>(new Set());
  if (events !== lastEvents) {
    setLastEvents(events);
    const settledIds = new Set(
      optimisticOps.flatMap((op) =>
        op.kind !== "remove" && op.settled && op.event.payload.eventId !== null
          ? [op.event.payload.eventId]
          : [],
      ),
    );
    if (settledIds.size > 0) {
      setJustSettledIds(settledIds);
    } else if (justSettledIds.size > 0) {
      setJustSettledIds(EMPTY_SETTLED_IDS);
    }
    if (optimisticOps.some((op) => op.settled)) {
      setOptimisticOps((current) => current.filter((op) => !op.settled));
    }
  }

  const viewEvents = useMemo(
    () => applyOptimisticOps(events, optimisticOps),
    [events, optimisticOps],
  );

  // Keep an open details modal in sync with the current event data. A
  // register/deregister revalidates the grid, and the modal's roster/title
  // should update in place rather than waiting for a close/reopen. This is the
  // same render-phase derived-state pattern used for `detailEvent` above.
  if (detailEvent !== null && detailEvent.payload.eventId !== null) {
    const freshDetail =
      viewEvents.find((event) => event.id === detailEvent.id) ??
      viewEvents.find(
        (event) =>
          event.payload.eventId === detailEvent.payload.eventId &&
          (event.payload.originalStartTime ?? null) ===
            (detailEvent.payload.originalStartTime ?? null),
      );
    if (freshDetail && freshDetail !== detailEvent) {
      setDetailEvent(freshDetail);
    }
  }

  // The latest merged events, so the post-save "View event" pill resolves
  // against current data. The pill stores its `onAction` in provider state, so
  // the callback it captured at submit time still closes over the pre-mutation
  // `viewEvents` (the create's new group id is absent, the edit's is stale);
  // reading this ref at click time finds the settled stand-in / authoritative
  // event instead. (Latest-ref idiom, as in AuditLogView.)
  const viewEventsRef = useRef(viewEvents);
  useEffect(() => {
    viewEventsRef.current = viewEvents;
  }, [viewEvents]);

  // Open the details modal for a just-saved event (the toast "View event"
  // action). Resolves from the optimistic overlay so it opens instantly, even
  // while the post-save refresh is still in flight; a null origin grows from
  // center (there is no chip to originate from).
  function openSavedEventDetail(eventId: string | null) {
    const found = viewEventsRef.current.find((event) => event.payload.eventId === eventId) ?? null;
    if (!found) {
      return;
    }
    setDetailOriginRect(null);
    setDetailEvent(found);
  }

  // Leave the event wizard and open a conflicting event on the calendar (the
  // review-step advisory's "Open in calendar", confirmed in the panel because
  // it discards the draft). `closeForm` drops the draft, then the deep link
  // re-anchors the dashboard on the event.
  function openClashEventInCalendar(event: CalendarEvent) {
    closeForm();
    router.push(
      buildEventDeepLink({
        view: null,
        start: event.start,
        eventId: event.payload.eventId,
        calendarId: event.payload.calendarId,
      }),
    );
  }

  // The acting user's home department — the representative calendar a brand-new
  // optimistic event stands on until the server pins the real copy. Cosmetic:
  // the stand-in's rows come from its tagged people/departments, not this id.
  const optimisticHome = useMemo(() => {
    const user = allActiveUsers.find((row) => row.id === currentUser);
    const calendarId = user?.departmentId ?? null;
    const calendar = calendarId ? calendars.find((c) => c.id === calendarId) : null;
    return calendar ? { id: calendar.id, name: calendar.name } : null;
  }, [allActiveUsers, currentUser, calendars]);

  const filterGroups: FilterGroup[] = useMemo(() => {
    // Department picker rows: the calendars prop is already in display
    // (preorder) order; re-tree it and label each option with its full
    // ancestor chain ("HQ › Logistics"), so the hierarchy reads in the chip.
    const calendarRows = departmentTreeRows(
      calendars.map((calendar) => ({
        id: calendar.id,
        name: calendar.name,
        sortOrder: calendar.sortOrder,
        parentId: calendar.parentId,
      })),
    );
    const calendarPathLabels = departmentPathLabels(calendarRows);
    const groups: FilterGroup[] = [
      {
        label: "Calendars",
        options: calendarRows.map((row) => ({
          value: row.id,
          label: calendarPathLabels.get(row.id) ?? row.name,
        })),
      },
    ];
    const userOptions = filterUsers.map((user) => ({
      value: user.id,
      label: user.name,
      // Carries the department into the Users panel so users render as
      // per-department sections instead of one flat list; the sort order keeps
      // the sections in Settings → Departments display order and the id +
      // parent id let the sections nest under their parents.
      department: user.departmentName,
      departmentSort: user.departmentSort,
      departmentId: user.departmentId,
      departmentParentId: user.departmentParentId,
      self: user.id === currentUser,
    }));
    if (userOptions.length > 0) {
      groups.push({
        label: "Users",
        options: userOptions,
        // Semantics, not layout: an empty Users selection is *no filter*, so
        // narrowing 400 people to 3 never means unticking 397. The panel is
        // searchable by size, and its row says "All users" when nothing is
        // picked.
        variant: "search",
        action: filterUsers.some((user) => user.id === currentUser)
          ? {
              label: "Myself",
              icon: <IconUser size={16} />,
              isApplied: (selected) => selected.length === 1 && selected[0] === currentUser,
              apply: (setValues, { selected }) => {
                const isActive = selected.length === 1 && selected[0] === currentUser;
                // Search groups: empty selection means "no filter".
                setValues(isActive ? [] : [currentUser]);
              },
            }
          : undefined,
      });
    }
    if (eventTypes.length > 0) {
      // Same sections as the wizard's type step (inline groups first, then
      // Ungrouped, then folder groups; empty groups skipped). The filter dialog
      // renders every section as a header + rows — the folder/inline split only
      // decides the wizard's chips, but the section *order* is shared.
      const sections = buildEventTypePickerSections(
        eventTypes.map((type) => ({ name: type.name, groupId: type.groupId })),
        eventTypeGroups,
      ).map((section) => ({
        id: section.id,
        label: section.name,
        collapsible: section.collapsible,
        options: section.types.map((type) => ({ value: type.name, label: type.name })),
      }));
      groups.push({
        label: "Event Types",
        options: sections.flatMap((section) => section.options),
        sections,
      });
    }
    return groups;
  }, [calendars, filterUsers, currentUser, eventTypes, eventTypeGroups]);

  const filterValues: Record<string, string[]> = useMemo(
    () => ({
      Calendars: selectedCalendarIds,
      Users: selectedUserIds,
      "Event Types": selectedTypes,
    }),
    [selectedCalendarIds, selectedUserIds, selectedTypes],
  );

  const activeFilterCount =
    (selectedCalendarIds.length > 0 && selectedCalendarIds.length < calendars.length ? 1 : 0) +
    (selectedUserIds.length > 0 ? 1 : 0) +
    (selectedTypes.length > 0 ? 1 : 0) +
    (selectedText ? 1 : 0);

  const scheduleDepartments = useMemo(
    () => calendars.filter((calendar) => selectedCalendarIds.includes(calendar.id)),
    [calendars, selectedCalendarIds],
  );
  // An active Users filter narrows the rows to exactly the selected users
  // (no department rows, no other users), so the filter visibly changes the
  // grid. The row source becomes the full active roster — a selected user gets
  // a row even when their department is outside the `cal` selection — and the
  // department list must cover each selected user's own department.
  const userFilterActive = selectedUserIds.length > 0;
  const scheduleResources = useMemo(() => {
    // Only the Day / Week (H) / Week (D) grids consume this; skip the
    // O(events × users) build entirely for Month / Agenda.
    if (view !== "schedule" && view !== "week" && view !== "weekv2") {
      return EMPTY_SCHEDULE_RESOURCES;
    }
    return buildScheduleResources({
      departments: userFilterActive ? calendars : scheduleDepartments,
      users: userFilterActive ? allActiveUsers : scheduleUsers,
      events: viewEvents,
      userFilter: selectedUserIds,
    });
  }, [
    view,
    userFilterActive,
    calendars,
    scheduleDepartments,
    scheduleUsers,
    allActiveUsers,
    viewEvents,
    selectedUserIds,
  ]);
  // Active roster members grouped by department — the row expansion for
  // department-tagged events (a department-level event occupies every active
  // member, so it must also land in each member's cell, not just the
  // department row). Mirrors the clash occupancy model
  // (`activeMembershipsByDepartment`). Built for every view: the schedule
  // views consume it as rows, and the "mine" highlight consumes it as the
  // user filter's membership map.
  const departmentMemberships = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const user of allActiveUsers) {
      if (!user.departmentId) {
        continue;
      }
      const list = map.get(user.departmentId);
      if (list) {
        list.push(user.id);
      } else {
        map.set(user.departmentId, [user.id]);
      }
    }
    return map;
  }, [allActiveUsers]);
  const scheduleEvents = useMemo(
    () =>
      view === "schedule" || view === "week"
        ? expandScheduleEvents(viewEvents, departmentMemberships)
        : EMPTY_SCHEDULE_EVENTS,
    [view, viewEvents, departmentMemberships],
  );

  // "Highlight my entries": the events the current user is tagged on or that
  // are tagged on a department they are an active member of — the same
  // semantics as the Myself quick filter (the organizer counts only when
  // self-invited). Drives the per-view
  // highlights (month top rows + chip ring, agenda row tint, the resource-row
  // tint via the label marker below); see docs/dashboard-views.md §1.5.
  const myEventIds = useMemo(
    () =>
      new Set(
        viewEvents
          .filter((event) =>
            eventMatchesUserFilter(event.payload, [currentUser], departmentMemberships),
          )
          .map((event) => event.id),
      ),
    [viewEvents, currentUser, departmentMemberships],
  );
  // Active department ids of the acting user — the event detail modal uses
  // this to let a member of a tagged department edit (mirrors the server guard).
  const myActiveDepartmentIds = useMemo(
    () =>
      allActiveUsers
        .filter((user) => user.id === currentUser)
        .flatMap((user) => (user.departmentId ? [user.departmentId] : [])),
    [allActiveUsers, currentUser],
  );
  // The month grid assigns each day's rows greedily in input order, so feed
  // the user's events first (each block time-sorted) and they claim the top
  // rows of every day.
  const monthEvents = useMemo(
    () => (view === "month" ? sortMineFirst(viewEvents, myEventIds) : EMPTY_MONTH_EVENTS),
    [view, viewEvents, myEventIds],
  );

  // Below `lg` the month grid sizes its day cells from the events it renders
  // instead of reserving four slots on every day: the busiest day's chip count,
  // capped at the natural ceiling (docs/dashboard-views.md §1.8.2). The basis is
  // the month the grid actually renders — the optimistic month during an
  // adjacent-month read — so the count and the cells always describe one grid;
  // the fitted `lg` grid ignores it in favour of `monthFitChips`.
  const monthNaturalChips = useMemo(
    () =>
      naturalMonthChipCount(
        monthEvents,
        monthOptimistic ? shownMonth : month,
        weekStartsOn,
        MONTH_NATURAL_CHIP_COUNT,
      ),
    [monthEvents, monthOptimistic, shownMonth, month, weekStartsOn],
  );

  // Tags today's day cell so the mobile Month grid can find it after mount
  // (`getDayProps` is spread onto Mantine's day button, hence our own attribute
  // rather than the library's styling hook). See the centring effect below.
  const monthDayProps = useCallback(
    (day: string) => (day === today ? { "data-c2-today": "true" } : {}),
    [today],
  );

  // Below `lg` the month grid document-scrolls, so opening today's month should
  // land on today rather than the top of the month (docs/dashboard-views.md
  // §1.8.2). The document position comes from the `offsetTop` chain, not the
  // bounding rect, so a running period slide (a transform on an ancestor) cannot
  // skew the measurement; `centreOffset` clamps, so a today in the first or last
  // rendered week lands as close to centre as the page allows. Runs once per
  // visit to today's month — leaving that month clears the latch, so returning
  // ("Back to Today", or paging back) re-centres, while a revalidation, filter
  // apply or manual scroll on the same month never yanks the user.
  const todayCentredRef = useRef<string | null>(null);
  useEffect(() => {
    if (isDesktop || shownView !== "month" || shownMonth !== todayMonth) {
      todayCentredRef.current = null;
      return;
    }
    if (gridLoading) {
      return;
    }
    const key = `${activeView.id}:${shownMonth}`;
    if (todayCentredRef.current === key) {
      return;
    }
    // Three passes: the next frame, a short beat later, and once more after the
    // page's late layout (the banner/chrome measurements and fonts land a few
    // ticks after the grid mounts, which is enough to move the target). Every
    // pass re-measures, so the last one places today exactly — and a pass bails
    // out for good as soon as the page is no longer where we put it, so a user
    // scroll in that first second is never overridden. The latch stops any
    // further pass, and leaving today's month clears it for the next visit.
    let cancelled = false;
    let placed: number | null = null;
    const timers: number[] = [];
    const pass = (final: boolean) => {
      if (cancelled || todayCentredRef.current === key) {
        return;
      }
      const cell = monthFitBoxRef.current?.querySelector<HTMLElement>("[data-c2-today]");
      if (!cell) {
        if (final) {
          todayCentredRef.current = key;
        }
        return;
      }
      if (placed !== null && Math.abs(window.scrollY - placed) > 2) {
        // Moved since we placed the page — leave the user alone.
        todayCentredRef.current = key;
        return;
      }
      const scroller = document.scrollingElement ?? document.documentElement;
      let documentTop = 0;
      for (
        let node: HTMLElement | null = cell;
        node;
        node = node.offsetParent as HTMLElement | null
      ) {
        documentTop += node.offsetTop;
      }
      const maxScrollTop = scroller.scrollHeight - scroller.clientHeight;
      window.scrollTo({
        top: centreOffset(documentTop + cell.offsetHeight / 2, window.innerHeight, maxScrollTop),
        behavior: "auto",
      });
      placed = window.scrollY;
      if (final) {
        todayCentredRef.current = key;
      }
    };
    const frame = requestAnimationFrame(() => pass(false));
    timers.push(window.setTimeout(() => pass(false), 250));
    timers.push(window.setTimeout(() => pass(true), 900));
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      for (const timer of timers) {
        window.clearTimeout(timer);
      }
    };
  }, [
    isDesktop,
    shownView,
    shownMonth,
    todayMonth,
    gridLoading,
    activeView.id,
    monthNaturalChips,
  ]);

  // External flag from the underlying CalendarEvent payload (Mantine's
  // renderEvent type only knows `id`). External events get the purple
  // highlight classes (docs/dashboard-views.md §1.6); the styling lives in
  // globals.css, next to the amber "mine" rules.
  const isExternalRenderEvent = (event: { id: string | number }) =>
    (event as unknown as CalendarEvent).payload?.external === true;

  // renderEvent replacements for Month + Agenda: the same default root, plus
  // highlight classes on the user's events (amber) and external events
  // (purple). Month: c2-my-event = amber ring / c2-ext-event = purple ring
  // around the chip (also in the "+N more" popup). Agenda: c2-my-agenda-event
  // = amber bar/tint + bold title, c2-ext-agenda-event = the purple version.
  const renderMyMonthEvent: MyEventRender = useCallback(
    (event, props) => {
      const extra = [
        myEventIds.has(String(event.id)) && "c2-my-event",
        isExternalRenderEvent(event) && "c2-ext-event",
        isJustSettledRenderEvent(justSettledIds, event) && "c2-chip-settle",
      ]
        .filter(Boolean)
        .join(" ");
      const rootProps = withDetailWarm(props);
      if (!extra) {
        return <UnstyledButton {...rootProps} />;
      }
      return (
        <UnstyledButton {...rootProps} className={`${props.className ?? ""} ${extra}`.trim()} />
      );
    },
    [myEventIds, justSettledIds],
  );
  const renderMyAgendaEvent: MyEventRender = useCallback(
    (event, props) => {
      const extra = [
        myEventIds.has(String(event.id)) && "c2-my-agenda-event",
        isExternalRenderEvent(event) && "c2-ext-agenda-event",
        isJustSettledRenderEvent(justSettledIds, event) && "c2-chip-settle-agenda",
      ]
        .filter(Boolean)
        .join(" ");
      const rootProps = withDetailWarm(props);
      if (!extra) {
        return <UnstyledButton {...rootProps} />;
      }
      return (
        <UnstyledButton {...rootProps} className={`${props.className ?? ""} ${extra}`.trim()} />
      );
    },
    [myEventIds, justSettledIds],
  );

  // Day / Week (H) schedule events: the same pass-through root, plus
  // c2-ext-slot-event on external events. The purple ring styles the chip
  // element inside the root (the ScheduleEvent inner box for timed events and
  // Week (H) all-day bars; the all-day sticky-title Box in the Day view), so
  // no structural re-render is needed here.
  const renderScheduleEvent: MyEventRender = useCallback(
    (event, props) => {
      const extra = [
        isExternalRenderEvent(event) && "c2-ext-slot-event",
        isJustSettledRenderEvent(justSettledIds, event) && "c2-chip-settle",
      ]
        .filter(Boolean)
        .join(" ");
      const rootProps = withDetailWarm(props);
      if (!extra) {
        return <UnstyledButton {...rootProps} />;
      }
      return (
        <UnstyledButton {...rootProps} className={`${rootProps.className ?? ""} ${extra}`.trim()} />
      );
    },
    [justSettledIds],
  );

  const isWeekV2 = view === "weekv2";
  const isGridWeek = view === "weekgrid";
  const isWeek = view === "week" || isWeekV2 || isGridWeek;
  const isSchedule = view === "schedule";
  const isAgenda = view === "agenda";
  // Day/week-anchored views (Day, Week (H), Week (D), Week (Grid), Agenda):
  // a `?date=` anchor drives the fetch and the rendered grid (the week kinds
  // show the week-start week containing the anchor day). `isWeek` includes
  // Week (D) and Week (Grid).
  const isAnchoredView = isSchedule || isWeek || isAgenda;

  // Week (Grid) all-day overflow: the fixed-height strip renders only its first
  // two lanes (24px chips in a 48px strip), so the rest are clipped. This pure
  // layout mirrors the library's lane assignment so `hiddenIds` matches exactly
  // what it clips; those events are then surfaced behind a "+N more" popover in
  // the nav row instead of bleeding out on hover. Design:
  // docs/dashboard-views.md §1.7.1.
  const gridWeekAllDay = useMemo(
    () => (isGridWeek && week ? gridWeekAllDayLayout(viewEvents, week) : NO_GRID_WEEK_ALLDAY),
    [isGridWeek, week, viewEvents],
  );

  // Week (Grid) event root: the Month renderer's highlight classes plus the
  // all-day overflow suppression. The library clips lanes past the second but
  // still reveals them on hover/focus-within and keeps them focusable; those
  // events live in the "+N more" popover instead, so drop them from the grid
  // entirely (they stay reachable from the nav-row trigger).
  const renderGridWeekEvent: MyEventRender = useCallback(
    (event, props) => {
      const positioned = event as unknown as { position?: { allDay?: boolean } };
      if (positioned.position?.allDay && gridWeekAllDay.hiddenIds.has(String(event.id))) {
        return <span style={{ display: "none" }} aria-hidden />;
      }
      const extra = [
        myEventIds.has(String(event.id)) && "c2-my-event",
        isExternalRenderEvent(event) && "c2-ext-event",
        isJustSettledRenderEvent(justSettledIds, event) && "c2-chip-settle",
      ]
        .filter(Boolean)
        .join(" ");
      const rootProps = withDetailWarm(props);
      if (!extra) {
        return <UnstyledButton {...rootProps} />;
      }
      return (
        <UnstyledButton {...rootProps} className={`${props.className ?? ""} ${extra}`.trim()} />
      );
    },
    [myEventIds, gridWeekAllDay.hiddenIds, justSettledIds],
  );

  // Month-grid zoom knob. Mantine sizes every day column as a percentage of
  // the week row, which fills the ScrollArea content (`monthViewInner`), so
  // widening that content by the zoom multiplier widens all columns and events
  // alike (no JS geometry) and pushes the grid past the viewport into the
  // horizontal pan. 100% = all seven days fit the viewport width; the
  // `--min-day-width` floor is zeroed so columns may go below Mantine's 84px
  // on narrow screens. The width rides the shared ZOOM_VAR (`--c2-zoom` /
  // `--c2-zoom-anim`), animated by `animateZoom` in step with the scroll; the
  // same expression drives the pinned weekday strip (MonthWeekdayStrip).

  // Soft dashboard navigations should never carry one-shot params: they mint a
  // unique cache key, block tab prefetch, and can make a later action snap back
  // to the previous URL state. The modal strip effects still handle the initial
  // deep-link cleanup; this keeps every subsequent href clean.
  const buildParams = useCallback(
    (updates: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const key of ONE_SHOT_PARAMS) {
        params.delete(key);
      }
      // Preserve an optimistic tab tap when a date/month navigation is issued
      // before the tab URL has committed.
      if (updates.view === undefined && shownTabId !== activeView.id) {
        params.set("view", shownTabId);
      }
      for (const [key, value] of Object.entries(updates)) {
        if (value === null || value === "") {
          params.delete(key);
        } else {
          params.set(key, value);
        }
      }
      return params;
    },
    [searchParams, shownTabId, activeView.id],
  );

  const buildHref = useCallback(
    (updates: Record<string, string | null>) => {
      const query = buildParams(updates).toString();
      return query ? `${pathname}?${query}` : pathname;
    },
    [buildParams, pathname],
  );

  const navigate = useCallback(
    (updates: Record<string, string | null>) => {
      const query = searchParams.toString();
      const currentHref = query ? `${pathname}?${query}` : pathname;
      const plainHref = buildHref(updates);
      // A no-op navigation (e.g. tapping the already-active tab, or "Today"
      // while already there) would still run a transition, flashing the grid
      // skeleton for nothing.
      if (plainHref === currentHref) {
        return;
      }
      markNavigationPending(true);
      startTransition(() => {
        // View state, not a destination (docs/ui-ux-improvements.md A4): period
        // steps and tab switches REPLACE the current history entry, so the
        // system Back gesture leaves the calendar in one press instead of
        // walking every chevron/tab tap. The URL still carries
        // ?date=/?view=/?month=, so deep links and share links are unaffected.
        router.replace(plainHref, { scroll: false });
      });
    },
    [buildHref, router, startTransition, pathname, searchParams, markNavigationPending],
  );

  // A data-neutral URL update — an in-month day/week move. A plain replace,
  // never a transition, so `isPending` stays false and no skeleton flashes (and
  // no history entry: view state, not a destination — A4). The month
  // set is unchanged, so `DashboardScreen` performs no read; the date anchors
  // (chrome + cookie) update locally and the cross-month case still fetches and
  // shows the skeleton via `isNavigating`.
  const navigateLocal = useCallback(
    (updates: Record<string, string | null>) => {
      const query = searchParams.toString();
      const currentHref = query ? `${pathname}?${query}` : pathname;
      const plainHref = buildHref(updates);
      if (plainHref === currentHref) {
        return;
      }
      router.replace(plainHref, { scroll: false });
    },
    [buildHref, router, pathname, searchParams],
  );

  // A step's data read starts at tap time, not when its RSC navigation commits.
  // `classifyDashboardFetch` deliberately skips a *cold* optimistic preview (its
  // fetch input is built from the not-yet-committed URL), so on a slow connection
  // a step whose navigation never landed left the tapped period never read: the
  // chrome reverted and nothing had loaded underneath. Arming the read through the
  // intent-prefetch path closes that gap — it already carries the target period and
  // is deduped (held record, warm cache, in-flight read, same speculative key,
  // offline, a data-equivalent tab whose data is already on screen), and its result
  // lands in the warm cache, where `resolveDashboardNavigation` paints it the
  // moment it arrives. In the normal case this is the same single read, only
  // started a beat earlier.
  const armStepRead = useCallback(
    (updates: Record<string, string | null>) => {
      const params = buildParams(updates);
      const stepDate = params.get("date");
      const stepMonth = stepDate ? stepDate.slice(0, 7) : params.get("month");
      if (!stepMonth) return;
      prefetchContext({
        view: params.get("view") ?? shownTabId,
        month: stepMonth,
        date: stepDate,
      });
    },
    [buildParams, prefetchContext, shownTabId],
  );

  const prefetchTimerRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (prefetchTimerRef.current !== null) window.clearTimeout(prefetchTimerRef.current);
    },
    [],
  );
  const prefetchContextOnIntent = useCallback(
    (target: { view: string; month: string; date: string | null }, immediate: boolean) => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      if (prefetchTimerRef.current !== null) {
        window.clearTimeout(prefetchTimerRef.current);
        prefetchTimerRef.current = null;
      }
      if (immediate) {
        prefetchContext(target);
        return;
      }
      prefetchTimerRef.current = window.setTimeout(() => {
        prefetchTimerRef.current = null;
        prefetchContext(target);
      }, 120);
    },
    [prefetchContext],
  );

  // Warm a tab's target URL on intent (hover/focus/press); the tab's **data** is
  // fetched only when it is tapped. The old intent warm also issued a
  // `/api/dashboard/load` for the tab, which meant merely hovering a view
  // downloaded a calendar nobody asked to see; that read is gone (the active
  // tab's period intent warm below is unaffected). `buildParams` strips one-shot
  // params, so a deep-link URL still produces clean prefetch targets. Best-effort.
  const prefetchTab = useCallback(
    (tab: Pick<DashboardViewTab, "id" | "kind">) => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      const { updates } = planDashboardSwitch(
        tab,
        { view, shownDate, today },
        { activeView, tabs },
      );
      router.prefetch(buildHref(updates));
    },
    [router, buildHref, view, shownDate, today, activeView, tabs],
  );

  // Combined row intent: warm the target renderer chunk and prefetch the tab's
  // route URL. One callback for the strip tabs, the popover rows, and the
  // `ViewActions` context — the same warm-on-intent rule the old menu rows and
  // tabs each spelled out inline.
  const tabIntent = useCallback(
    (tab: Pick<DashboardViewTab, "id" | "kind">) => {
      warmViewChunk(tab.kind);
      prefetchTab(tab);
    },
    [prefetchTab],
  );

  const prefetchPeriod = useCallback(
    (dir: -1 | 1, immediate: boolean) => {
      const target = prefetchTargetForPeriod(
        { kind: shownView, month: shownMonth, date: shownDate },
        dir,
      );
      prefetchContextOnIntent({ view: shownTabId, ...target }, immediate);
    },
    [shownView, shownMonth, shownDate, shownTabId, prefetchContextOnIntent],
  );

  // Warm only what the target screen is likely to need: the event-details
  // chunk, plus the renderer kinds that this account actually has tabs for
  // (never every schedule view). Runs after the active view paints, gated on
  // the connection, and never repeats a kind across re-renders.
  const warmKinds = useMemo(() => tabWarmKinds(tabs), [tabs]);
  const warmedKindsRef = useRef<Set<DashboardViewKind>>(new Set());
  const eventDetailWarmedRef = useRef(false);
  useEffect(() => {
    if (typeof window === "undefined" || !canWarmRoutes()) {
      return;
    }
    const warm = () => {
      if (!eventDetailWarmedRef.current) {
        eventDetailWarmedRef.current = true;
        warmEventDetailChunk();
      }
      for (const kind of warmKinds) {
        if (warmedKindsRef.current.has(kind)) {
          continue;
        }
        warmedKindsRef.current.add(kind);
        warmViewChunk(kind);
      }
    };
    const hasIdle = typeof window.requestIdleCallback === "function";
    let id: number;
    if (hasIdle) {
      id = window.requestIdleCallback(warm, { timeout: 2000 });
    } else {
      id = window.setTimeout(warm, 0);
    }
    return () => {
      if (hasIdle) {
        window.cancelIdleCallback(id);
      } else {
        window.clearTimeout(id);
      }
    };
  }, [warmKinds]);

  // The wizard is the heaviest chunk; warm it only on capable devices, well
  // after the active view has painted. Intent (hover/focus) warms it earlier.
  useEffect(() => {
    if (!googleConfigured || typeof window === "undefined" || !canPreloadTabs()) {
      return;
    }
    const id = window.setTimeout(() => {
      if (document.visibilityState !== "visible") {
        return;
      }
      warmWizardChunk();
    }, WIZARD_WARM_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [googleConfigured]);

  // A `?event=`/`?edit=` deep link opens its target right away, so pull only
  // that target's chunk in immediately (not both). The idle warm above covers
  // the no-deep-link case.
  useEffect(() => {
    if (initialDetailEventId !== null) {
      preloadEventDetailChunk();
    }
    if (initialEditEventId !== null) {
      preloadEventFormChunk();
    }
  }, [initialDetailEventId, initialEditEventId]);

  // Strip the one-shot `edit` param from the URL so a refresh or Back doesn't
  // reopen the edit form. A plain replace (no transition): the grid shows no
  // skeleton and no fade for a URL-only change, and the deep link leaves no
  // history entry behind (A4).
  const editParamClearedRef = useRef(false);
  useEffect(() => {
    if (!initialEditEventId || editParamClearedRef.current) {
      return;
    }
    // Never strip before the target resolves: the form opens from the resolved
    // event, so an early strip would tear down the pending link first.
    if (!deepLinkSettled) {
      return;
    }
    editParamClearedRef.current = true;
    router.replace(buildHref({ edit: null }), { scroll: false });
  }, [buildHref, initialEditEventId, deepLinkSettled, router]);

  // Strip the one-shot `event` param (Google Calendar note / search / Pinned
  // deep link, plus the `_eventCal` that rides alongside it) so a
  // refresh/back doesn't silently re-open the details modal. Re-arms when the
  // param is gone, so clicking the same event again strips it again —
  // otherwise a leftover `?event=` would keep re-opening the details on later
  // day/month navigation.
  const detailParamClearedRef = useRef(false);
  useEffect(() => {
    if (!initialDetailEventId) {
      detailParamClearedRef.current = false;
      return;
    }
    if (detailParamClearedRef.current) {
      return;
    }
    // Never strip before the target resolves: `DashboardView` shows the details
    // skeleton while the independent target read is in flight, and the pending
    // link is keyed to this URL param. Stripping early was closing the modal
    // before `deepLinkEvent` arrived (the intermittent "pinned event doesn't
    // open" race).
    if (!deepLinkSettled) {
      return;
    }
    detailParamClearedRef.current = true;
    router.replace(buildHref({ event: null, _eventCal: null }), { scroll: false });
  }, [buildHref, initialDetailEventId, deepLinkSettled, router]);

  /**
   * Applies an optimistic period change inside a real View Transition: the
   * grid box cross-slides from the old period to the new one (or its skeleton)
   * in the direction of travel (docs/loading-transitions.md §1.14.1). While
   * the transition runs, the slide class sits on the grid box — the WAAPI
   * nudge effect below stands down when it sees it, so the two never stack;
   * tab switches and external navigations (back/forward, deep links) never
   * carry the class and keep the nudge. Unsupported browsers / reduced motion
   * fall back to the plain update + the nudge.
   */
  const slidePeriod = useCallback(
    (dir: 1 | -1, mutate: (vt: boolean) => void) => {
      // The real cross-slide forces a synchronous grid render and two full-grid
      // snapshots. Keep it off while this grid is loading and off for heavy
      // grids on touch devices / the low-end tier, falling back to the passive
      // WAAPI nudge (docs/loading-transitions.md §1.14.1).
      const allowed = shouldUsePeriodSlide({
        kind: shownView,
        loading: gridLoading,
        coarsePointer: isCoarsePointer,
        lowEnd: lowEndTierActive(),
      });
      if (!allowed || !slideViewTransition(gridSlideRef.current, dir, () => mutate(true))) {
        mutate(false);
      }
    },
    [shownView, gridLoading, isCoarsePointer],
  );

  /** `slidePeriod` keyed on the period change: no slide when nothing moves. */
  const slidePeriodTo = useCallback(
    (current: string, next: string, mutate: (vt: boolean) => void) => {
      if (next === current) {
        mutate(false);
        return;
      }
      slidePeriod(next > current ? 1 : -1, mutate);
    },
    [slidePeriod],
  );

  // Shifts compose on the optimistic chrome values (not the committed props),
  // so rapid taps during a pending navigation accumulate instead of being
  // eaten by navigate()'s no-op guard.
  function shiftMonth(delta: number) {
    const next = dayjs(`${shownMonth}-01`).add(delta, "month").format("YYYY-MM");
    slidePeriod(delta > 0 ? 1 : -1, () => {
      setShownMonth(next);
      // Paint the warm target in the same commit as the slide (no skeleton when
      // the adjacent month is preloaded).
      previewPeriodIfWarm({ month: next, date: null });
    });
    armStepRead({ month: next, date: null });
    navigate({ month: next, date: null });
  }

  function shiftDay(delta: number) {
    const next = dayjs(shownDate).add(delta, "day");
    const nextDate = next.format("YYYY-MM-DD");
    const nextMonth = next.format("YYYY-MM");
    slidePeriod(delta > 0 ? 1 : -1, () => {
      setShownDate(nextDate);
      setShownMonth(nextMonth);
    });
    armStepRead({ date: nextDate, month: nextMonth });
    navigateLocal({ date: nextDate, month: nextMonth });
  }

  function shiftWeek(delta: number) {
    const next = dayjs(shownDate).add(delta, "week");
    const nextDate = next.format("YYYY-MM-DD");
    const nextMonth = next.format("YYYY-MM");
    slidePeriod(delta > 0 ? 1 : -1, () => {
      setShownDate(nextDate);
      setShownMonth(nextMonth);
    });
    armStepRead({ date: nextDate, month: nextMonth });
    navigateLocal({ date: nextDate, month: nextMonth });
  }

  /**
   * View-aware period step, shared by the desktop top-row chevrons and the
   * mobile bottom-right cluster so both stay in lockstep: Agenda steps a day,
   * week kinds a week, the remaining anchored kinds (Day) a day, and Month a
   * month.
   */
  function navigatePeriod(dir: -1 | 1) {
    if (isAgenda) {
      applyAgendaDay(dayjs(headerDate).add(dir, "day").format("YYYY-MM-DD"));
    } else if (isWeek) {
      shiftWeek(dir);
    } else if (isAnchoredView) {
      shiftDay(dir);
    } else {
      shiftMonth(dir);
    }
  }

  /**
   * Accessible name for a period-step control, read off the optimistic chrome
   * (`shown*`) so it matches the period the label already shows. Mirrors the
   * same unit precedence as `navigatePeriod` (week kinds before the other
   * anchored kinds).
   */
  function periodStepLabel(prefix: "Previous" | "Next") {
    const unit = shownIsWeek ? "week" : shownIsAnchored ? "day" : "month";
    return `${prefix} ${unit}`;
  }

  /**
   * Tab-bar taps land here. Tabs are on-demand instances (server rows, see
   * src/lib/dashboardViews) so switching carries `?view=<tab id>`; the period
   * follows the KIND transition (each tab of a kind renders the same engine):
   * - same kind (two Month tabs, two Agenda tabs) or two day-anchored kinds
   *   (Day → Week (H) …) keeps the current date — a tab switch is a
   *   filter/context change, never a date reset;
   * - leaving Month for an anchored kind starts on today (Month has no day
   *   anchor to carry over);
   * - leaving an anchored kind for Month keeps the anchor's month.
   * The tab's own filters are read server-side on the next render, so no
   * filter params travel in the URL.
   */
  function switchTab(tab: Pick<DashboardViewTab, "id" | "kind">, options?: { force?: boolean }) {
    // Optimistic data switch: the data layer resolves the tapped tab
    // immediately, so a warm tab paints without waiting for the URL/RSC
    // round-trip (`useSearchParams` only updates when the payload lands).
    setPreviewView(tab.id);
    const mode = tab.kind;
    const plan = planDashboardSwitch(
      tab,
      { view, shownDate, today },
      { activeView, tabs, force: options?.force },
    );
    const target = plan.updates;
    if (mode === "agenda") {
      // A fresh entry re-follows the URL (the render-phase sync above
      // re-seeds viewedDay) and plays the reveal fade, not a stale slide.
      setViewedDay(null);
      setAgendaUrlBase(null);
      setAgendaSlideDir(0);
    } else if (isAgenda) {
      // Leaving the Agenda tab drops the local day so a later entry seeds it
      // cleanly instead of resurrecting a stale view or a half-committed URL.
      setViewedDay(null);
      setAgendaUrlBase(null);
    }
    setShownTabId(tab.id);
    // Force the re-read when the held tab list can't cover the target: a newly
    // created / unknown id, a CRUD navigation (`force`), or the active tab
    // re-rendered under a new kind (the request key `viewId|months` is
    // definition-blind). Without it the keyed fetch treats the target as already
    // covered and the change would not apply until a Force refresh. Use the
    // target period (not the not-yet-committed URL) so the fetch matches the
    // href the navigation is about to write.
    if (plan.needsReload) {
      const params = buildParams(target);
      // A definition reload is not a Google force-refresh.
      params.delete("refresh");
      revalidate({ params });
    } else {
      // A cold tab tap otherwise reads only once the RSC navigation commits (the
      // fetch decision can't build its input from a not-yet-committed URL), so a
      // slow tap that never landed left the tapped tab never read. The held
      // record already answers an equivalent tab, and a warm one paints from the
      // cache — `prefetchContext` skips both.
      armStepRead(target);
    }
    if (mode === "month") {
      if (view === "month") {
        // Month → Month: keep the shown month.
        navigate(target);
      } else {
        // Anchored → Month: keep the currently viewed month.
        const anchorMonth = shownDate.slice(0, 7);
        setShownView("month");
        setShownMonth(anchorMonth);
        navigate(target);
      }
      return;
    }
    if (view === "month") {
      // Month → anchored: start on today (the chrome flips before the fetch
      // resolves; the server derives the month from the date).
      setShownView(mode);
      setShownDate(today);
      setShownMonth(todayMonth);
      navigate(target);
      return;
    }
    if (mode !== view) {
      // Anchored → different anchored kind: keep the anchor day.
      setShownView(mode);
      navigate(target);
      return;
    }
    // Same kind, anchored (Day → Day, Agenda → Agenda): keep the current day.
    navigate(target);
  }

  function goToday() {
    if (isAgenda) {
      applyAgendaDay(today);
      return;
    }
    if (isAnchoredView) {
      slidePeriodTo(shownDate, today, () => {
        setShownDate(today);
        setShownMonth(todayMonth);
      });
      armStepRead({ date: today, month: todayMonth });
      navigateLocal({ date: today, month: todayMonth });
    } else {
      slidePeriodTo(shownMonth, todayMonth, () => {
        setShownMonth(todayMonth);
        previewPeriodIfWarm({ month: todayMonth, date: null });
      });
      armStepRead({ month: todayMonth, date: null });
      navigate({ month: todayMonth, date: null });
    }
  }

  function pickDate(picked: string) {
    const pickedMonth = picked.slice(0, 7);
    // Anchored kinds key the slide on the day.
    slidePeriodTo(shownDate, picked, () => {
      setShownDate(picked);
      setShownMonth(pickedMonth);
    });
    armStepRead({ date: picked, month: pickedMonth });
    navigateLocal({ date: picked, month: pickedMonth });
  }

  function pickMonth(picked: string) {
    slidePeriodTo(shownMonth, picked, () => {
      setShownMonth(picked);
      previewPeriodIfWarm({ month: picked, date: null });
    });
    armStepRead({ month: picked, date: null });
    navigate({ month: picked, date: null });
  }

  /**
   * Applies a day change in the Agenda tab. The viewed day updates locally and
   * the change plays the real cross-slide (§1.14.1) — `?date=` is kept in sync
   * with a plain no-transition replace in-month (no new fetch identity, so the
   * page re-renders silently behind the slide) or a data navigation across a
   * month edge (the optimistic period preview paints the preloaded adjacent
   * month, so no skeleton flashes either). The keyed `agenda-slide-*` CSS slide
   * remains as the fallback for unsupported browsers / reduced motion. External
   * URL changes (back/forward, deep links) reach the tab through the URL-first
   * `date` prop, which the render-phase sync above follows.
   */
  function applyAgendaDay(next: string) {
    const current = viewedDay ?? date;
    if (next === current) {
      return; // No-op (e.g. Today while already on it): no skeleton, no slide.
    }
    const nextMonth = next.slice(0, 7);
    const crossesMonth = nextMonth !== month;
    slidePeriod(next > current ? 1 : -1, (vt) => {
      setViewedDay(next);
      setAgendaUrlBase(date);
      // The keyed CSS slide is the fallback only (a month edge keeps the reveal
      // fade there, as it always did); the real transition owns the slide.
      setAgendaSlideDir(vt || crossesMonth ? 0 : next > current ? 1 : -1);
      if (crossesMonth) {
        previewPeriodIfWarm({ month: nextMonth, date: next });
      }
    });
    if (crossesMonth) {
      armStepRead({ date: next, month: nextMonth });
      navigate({ date: next, month: nextMonth });
      return;
    }
    // Plain replace outside startTransition: it never sets the pending flag
    // (same pattern as the ?edit=/?event= URL strips), so no skeleton — and no
    // history entry for an in-month day step (A4).
    router.replace(buildHref({ date: next }), { scroll: false });
  }

  function shiftAgendaDay(delta: number) {
    if (agendaDate === null) return;
    const next = dayjs(agendaDate).add(delta, "day");
    const nextDate = next.format("YYYY-MM-DD");
    setAgendaSlideDir(delta > 0 ? 1 : -1);
    setAgendaDate(nextDate);
    const nextMonth = next.format("YYYY-MM");
    if (nextMonth !== month) {
      // Both params, always. `?date=` outranks `?month=` — on the server and in
      // the request key — so a step that wrote only the month left the URL still
      // naming the previous month's day: the read resolved *that* month and the
      // grid snapped back a month after the step (docs/loading-transitions.md
      // §1.9.3). Same shape as `applyAgendaDay`'s cross-month step above.
      armStepRead({ date: nextDate, month: nextMonth });
      navigate({ date: nextDate, month: nextMonth });
    }
  }

  /**
   * Opens the agenda day modal fresh from a tapped day cell (the Month view's
   * cell tap): a fresh open animates with the modal itself, not a day slide.
   */
  function openDayModal(day: string, origin: Rect) {
    captureModalViewport();
    setAgendaOriginRect(origin);
    setAgendaSlideDir(0);
    setAgendaDate(day);
  }

  const swipedRef = useRef(false);
  // One-shot click suppression for the swipe gesture: a swipe arms `swipedRef`,
  // and the wrappers' `onClickCapture` swallows the synthesized click a mouse
  // drag emits. Touch swipes (and mouse drags released outside the wrapper)
  // emit no such click, so the flag would stay armed and eat the *next* real
  // tap. Clearing it on every new pointer-down re-arms suppression for the
  // drag's own click without ever swallowing a later tap.
  const resetSwipeSuppression = useCallback(() => {
    swipedRef.current = false;
  }, []);
  const { ref: agendaSwipeRef } = useDrag<HTMLDivElement>(
    (state) => {
      if (!state.last || state.canceled || state.tap) return;
      if (Math.abs(state.movement[0]) < DAY_SWIPE_THRESHOLD) return;
      swipedRef.current = true;
      shiftAgendaDay(state.movement[0] < 0 ? 1 : -1);
    },
    { axis: "lock", axisThreshold: 8, threshold: 10, filterTaps: true },
  );

  // Same gesture for the Agenda tab (the ref only ever attaches to the tab's
  // list, so the two instances are mutually exclusive and share the
  // swipedRef click-suppression flag safely).
  const { ref: agendaTabSwipeRef } = useDrag<HTMLDivElement>(
    (state) => {
      if (!state.last || state.canceled || state.tap) return;
      if (!isAgenda) return;
      if (Math.abs(state.movement[0]) < DAY_SWIPE_THRESHOLD) return;
      swipedRef.current = true;
      const base = viewedDay ?? date;
      applyAgendaDay(
        dayjs(base)
          .add(state.movement[0] < 0 ? 1 : -1, "day")
          .format("YYYY-MM-DD"),
      );
    },
    { axis: "lock", axisThreshold: 8, threshold: 10, filterTaps: true },
  );

  // Same group semantics as `activeFilterCount`: a partial Calendars
  // selection, any Users selection, any Event Types selection and a text filter
  // each count as one active filter group.
  function filterCountMessage(
    calCount: number,
    userCount: number,
    typeCount: number,
    textActive: boolean,
  ): string {
    const count =
      (calCount > 0 && calCount < calendars.length ? 1 : 0) +
      (userCount > 0 ? 1 : 0) +
      (typeCount > 0 ? 1 : 0) +
      (textActive ? 1 : 0);
    if (count === 0) return "Filters cleared";
    return count === 1 ? "1 filter active" : `${count} filters active`;
  }

  /**
   * Map an applied filter group onto its stored form. A selection that equals
   * the role default is stored as `null` ("role default"), so a department
   * added later automatically appears — an explicit array (incl. a genuine
   * empty one) is stored verbatim.
   */
  function overrideFor(key: "cal" | "users" | "types", selected: string[]): string[] | null {
    const def = defaultFilters[key] ?? [];
    return selected.length === def.length && selected.every((id) => def.includes(id))
      ? null
      : selected;
  }

  /**
   * Persist the ACTIVE tab's filters server-side, then re-render from the
   * server so the events refetch under the new filter set (the grid shows its
   * skeleton through the refresh transition). Filters are per-tab rows now —
   * they never travel in the URL.
   */
  async function persistFilters(overrides: DashboardTabFilters): Promise<boolean> {
    const result = await saveDashboardViewFilters(activeView.id, overrides);
    if (!result.ok) {
      notifications.show({ color: "red", message: result.error });
      return false;
    }
    // A filter apply is a view load: no global activity bar — the active tab's
    // loading bar (and the in-place event swap) carry it.
    revalidate({ report: false });
    return true;
  }

  async function handleApplyFilters(
    values: Record<string, string[]>,
    { cleared, text: rawText }: { cleared: boolean; text?: string },
  ) {
    const cals = values.Calendars ?? [];
    const users = values.Users ?? [];
    const types = values["Event Types"] ?? [];
    const text = cleared ? null : rawText?.trim() || null;
    announce(filterCountMessage(cals.length, users.length, types.length, text !== null));
    // Await the server write so the dialog's Apply button keeps its spinner up
    // through it; the follow-up read runs fire-and-forget and is carried by the
    // active tab's loading bar (docs/loading-transitions.md §1.13.2).
    // "Clear" (then Apply) restores the role defaults (NULL) — NOT an explicit
    // empty array, which the server deliberately resolves to "no events". Only
    // an explicit Deselect All reaches the empty-array case below.
    await persistFilters(
      cleared
        ? { cal: null, users: null, types: null, text: null }
        : {
            cal: overrideFor("cal", cals),
            users: overrideFor("users", users),
            types: overrideFor("types", types),
            text,
          },
    );
  }

  function clearFilters() {
    // Role-default overrides (null): non-admins fall back to their own
    // department's calendar.
    void persistFilters({ cal: null, users: null, types: null, text: null });
    announce("Filters cleared");
  }

  /**
   * The view list's per-row Filters action (⋮ → Edit → "Edit filters…"): switch
   * to that view and open its filter dialog once it is the active view. The
   * Edit dialog and the popover have already folded themselves away. Filters
   * resolve server-side per tab, so the dialog must wait for the target tab's
   * data (preloaded tabs resolve immediately) before showing its values.
   */
  function handleEditFilters(tab: DashboardViewTab) {
    if (tab.id === activeView.id) {
      setFilterOriginRect(null);
      openFilter();
      return;
    }
    setPendingFilterViewId(tab.id);
    switchTab(tab);
  }

  useEffect(() => {
    // Wait for the target tab's own data — not just its definition — so the
    // dialog opens on the filters it will actually edit (see `filterDataReady`).
    if (pendingFilterViewId !== null && activeView.id === pendingFilterViewId && filterDataReady) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPendingFilterViewId(null);
      setFilterOriginRect(null);
      openFilter();
    }
  }, [pendingFilterViewId, activeView.id, filterDataReady, openFilter]);

  // ---- On-demand view (tab) CRUD ------------------------------------------
  // The strip's "+" opens the quick "Add view" dialog below. The Manage-views
  // modal owns reorder / edit / delete (its Edit dialog also opens the per-view
  // filter flow) and reports back via `onMutated` / `onNavigateToView` /
  // `onEditFilters`; its Add-view button reuses the quick dialog. Hidden
  // entirely for accounts without stored views (canManageViews false).

  async function submitCreateView() {
    if (creating) {
      return;
    }
    setCreating(true);
    try {
      const result = await createDashboardView({ viewType: createKind, name: createName });
      if (!result.ok) {
        setCreateError(result.error);
        return;
      }
      if (!result.id) {
        setCreateError("Could not create the view");
        return;
      }
      closeCreateView();
      // Force a server re-read: the new tab's id is unknown to the held tab
      // list, so the definition-blind request key would treat it as already
      // covered and the new tab would not appear until a Force refresh.
      switchTab({ id: result.id, kind: createKind }, { force: true });
    } finally {
      setCreating(false);
    }
  }

  /** Pick a kind in the Add-view dialog; names that still equal the previous
   *  kind's default follow along, a custom name is kept. */
  function pickCreateKind(kind: DashboardViewKind) {
    if (createName === DASHBOARD_VIEW_KIND_LABELS[createKind]) {
      setCreateName(DASHBOARD_VIEW_KIND_LABELS[kind]);
    }
    setCreateKind(kind);
    setCreateError(null);
  }

  /** Open the "Add view" dialog with fresh defaults. */
  function openAddView() {
    setCreateKind("month");
    setCreateName(DASHBOARD_VIEW_KIND_LABELS.month);
    setCreateError(null);
    openCreateView();
  }

  /** Apply a form start now (the draft, if any, has already been cleared). */
  function startForm(start: PendingFormStart) {
    // Click-time fallback when no hover/focus warm-up ran (e.g. a day-cell tap).
    warmWizardChunk();
    captureModalViewport();
    setFormMinimized(false);
    setFormSubmitting(false);
    setFormOriginRect(start.originRect);
    setFormState(start.state);
  }

  /**
   * Start a wizard, but never silently replace a live draft: if one is open
   * (minimized or otherwise), stash the request behind the discard prompt.
   *
   * Offline (docs/ui-ux-improvements.md D7): refuse at the door with the
   * reason instead of after seven steps — every wizard road ends at a server
   * write. This is the single choke point for every create/edit/duplicate
   * entry (nav button, FAB, day modal, agenda button), and it never touches
   * an open draft: the draft bar stays tappable, and the amber OfflineBanner
   * is the standing signal. `navigator.onLine === false` is the conservative
   * report — a flaky connection keeps reporting online, so this can only ever
   * refuse on a genuinely interface-less device.
   */
  function requestFormStart(start: PendingFormStart) {
    if (formSubmitting) {
      notifications.show({ color: "orange", message: "Saving — please wait." });
      return;
    }
    if (offline) {
      notifications.show({
        color: "orange",
        message:
          formState !== null
            ? "You're offline — reconnect to submit. Your draft is kept."
            : "You're offline — reconnect to create or edit events.",
      });
      return;
    }
    if (formState !== null) {
      setPendingFormStart(start);
      setDiscardConfirmOpen(true);
      return;
    }
    startForm(start);
  }

  /**
   * A deep link re-opens the wizard during render. Guard it the same way, but
   * defer the viewport capture / focus work to the confirm handler.
   */
  function applyDeepLinkEdit(found: CalendarEvent) {
    if (!canOpenEditForm(found)) {
      // The link cannot open the wizard for this actor: show the event details
      // instead (where the registration action lives). Leave any open draft
      // alone — a blocked edit link must never discard it.
      setDetailLinkPending(false);
      setDetailEvent(found);
      return;
    }
    // A repeating event's `?edit=` link opens the detail scope chooser instead
    // of silently picking one slice of the series.
    if (found.payload.recurringEventId) {
      setDetailLinkPending(false);
      setDetailEvent(found);
      return;
    }
    const start: PendingFormStart = {
      state: { event: found, templateEvent: null, defaultDate: found.start.slice(0, 10) },
      originRect: null,
    };
    if (formState !== null) {
      // Keep the discard prompt the only open modal so Escape cancels just it.
      setDetailEvent(null);
      setAgendaDate(null);
      setPendingFormStart(start);
      setDiscardConfirmOpen(true);
      return;
    }
    setFormMinimized(false);
    setFormState(start.state);
  }

  function openCreate(dateValue: string, originRect: Rect | null = null) {
    requestFormStart({
      state: { event: null, templateEvent: null, defaultDate: dateValue },
      originRect,
    });
  }

  function closeForm() {
    setDiscardConfirmOpen(false);
    setFormMinimized(false);
    setFormSubmitting(false);
    setFormState(null);
  }

  function restoreForm() {
    if (!formMinimized) {
      return;
    }
    setFormMinimized(false);
    announce("Event form restored.");
  }

  function minimizeForm() {
    // Collapse into the docked draft bar (not the originating button); the
    // draft stays alive in the keepMounted modal. The header chevron, outside
    // clicks and Escape all reach this — none of them discard the draft.
    setFormOriginRect(null);
    setFormMinimized(true);
    announce("Event form minimized. Your draft is kept.");
  }

  function requestDiscard() {
    if (formSubmitting) {
      notifications.show({ color: "orange", message: "Saving — please wait." });
      return;
    }
    setPendingFormStart(null);
    setDiscardConfirmOpen(true);
  }

  function cancelDiscard() {
    setDiscardConfirmOpen(false);
    setPendingFormStart(null);
    if (formMinimized) {
      // The prompt may have been opened from a now-closed detail modal; land
      // focus back on the draft bar rather than wherever its trigger was.
      requestAnimationFrame(() => {
        resumeDraftRef.current?.focus({ preventScroll: true });
      });
    }
  }

  function confirmDiscard() {
    if (formSubmitting) {
      setDiscardConfirmOpen(false);
      notifications.show({ color: "orange", message: "Saving — please wait." });
      return;
    }
    const pending = pendingFormStart;
    setDiscardConfirmOpen(false);
    closeForm();
    announce("Event draft discarded.");
    if (pending) {
      startForm(pending);
      return;
    }
    // The discard trigger (the draft bar) unmounts with the form; move focus to
    // the dashboard's main landmark instead of leaving it on <body>.
    requestAnimationFrame(() => {
      document.getElementById("main-content")?.focus({ preventScroll: true });
    });
  }

  // Keep the Agenda tab's local day in sync with the URL (setState during
  // render, the same pattern as the modal's displayAgendaDate hold): null
  // seeds it on entry; an external `?date=` change (back/forward, deep link,
  // re-entry after leaving the tab) wins and drops any stale slide direction;
  // while one of our own writes is still in flight (the prop still holds the
  // pre-write value) the local day is kept.
  if (isAgenda) {
    if (viewedDay === null) {
      setViewedDay(date);
    } else if (viewedDay !== date) {
      if (agendaUrlBase === null || date !== agendaUrlBase) {
        setViewedDay(date);
        if (agendaSlideDir !== 0) {
          setAgendaSlideDir(0);
        }
      }
    } else if (agendaUrlBase !== null) {
      // Our write committed; clear the in-flight marker. Guarded: a
      // render-phase setState with an unchanged value still schedules a
      // re-render (no eager bail-out), so dispatching unconditionally
      // would loop until React's "Too many re-renders" limit.
      setAgendaUrlBase(null);
    }
  }

  // The day the Agenda tab shows and its navigation acts on; in the other
  // views this is identical to the `?date=` prop.
  const headerDate = isAgenda ? (viewedDay ?? date) : date;

  // Mantine's AgendaView leaks adjacent-day all-day events into the selected
  // day (its day-granularity end check lets an exclusive end land exactly on
  // the viewed midnight), so pre-filter to exactly the occupying events.
  const agendaTabEvents = useMemo(
    () => eventsOnDay(viewEvents, headerDate),
    [viewEvents, headerDate],
  );
  const agendaModalEvents = useMemo(
    () => (agendaViewDate ? eventsOnDay(viewEvents, agendaViewDate) : []),
    [viewEvents, agendaViewDate],
  );
  // Measure the schedule grids' realized geometry and keep the pinned rulers
  // and scroll position in sync, pre-paint. Mantine sizes each hour slot in
  // `rem` (`--resources-*-view-slot-width`), so a hardcoded px guess would
  // drift with a non-default root font size or `--mantine-scale`; probe the
  // CSS variable once when the geometry actually changes (mount, view switch,
  // breakpoint flip, group presence) and cache it. A timeline zoom scales the
  // slot width by exactly the zoom ratio, so its new width is derived from the
  // cached base width — never re-probed — and the grid's horizontal scroll is
  // re-anchored so the time at the viewport's center stays centered. Probing on
  // every zoom (as before) appended/removed a probe element and forced several
  // synchronous reflows of the large grid before paint, delaying the visible
  // zoom; the cached geometry keeps the zoom path pure arithmetic + one write.
  useLayoutEffect(() => {
    const zoomChanged = prevZoomRef.current !== zoom;
    const oldZoom = prevZoomRef.current;
    prevZoomRef.current = zoom;

    const isWeekGrid = view === "week";
    const isDayGrid = isSchedule;
    if ((!isWeekGrid && !isDayGrid) || gridLoading) {
      return;
    }
    const box = gridSlideRef.current;
    const viewport = isWeekGrid ? weekViewportRef.current : dayViewportRef.current;
    if (!box || !viewport) {
      return;
    }

    const hasGroups = scheduleResources.groups !== undefined;
    const geometryKey = `${isWeekGrid ? "week" : "day"}:${isDesktop}:${hasGroups}`;
    let geometry = scheduleGeometryRef.current;
    if (!geometry || geometry.key !== geometryKey) {
      const slotVar = isWeekGrid
        ? "--resources-week-view-slot-width"
        : "--resources-day-view-slot-width";
      const root = Array.from(box.children).find(
        (child) => getComputedStyle(child).getPropertyValue(slotVar).trim() !== "",
      );
      if (!root) {
        return;
      }
      // Measure the target slot width directly, not the animated
      // `--resources-*-view-slot-width` (which rides ZOOM_VAR and would be
      // mid-animation on a breakpoint flip): the cached base must reflect the
      // new breakpoint's slot, not the animating value.
      const slotPx = measuredWidth(root, isWeekGrid ? weekSlotWidthValue : daySlotWidthValue);
      if (slotPx <= 0) {
        return;
      }
      const prefix = isWeekGrid ? "week" : "day";
      const labelResource = measuredWidth(
        root,
        `var(--resources-${prefix}-view-resource-label-width)`,
      );
      const labelGroup = hasGroups
        ? measuredWidth(root, `var(--resources-${prefix}-view-group-label-width)`)
        : 0;
      geometry = {
        key: geometryKey,
        baseSlotPx: slotPx / zoom,
        labelPx: labelResource + labelGroup,
      };
      scheduleGeometryRef.current = geometry;
    }

    const slot = geometry.baseSlotPx * zoom;
    rulerSlotPxRef.current = slot;

    if (zoomChanged) {
      // A pinch anchors on its midpoint; the buttons leave this unset and
      // re-anchor on the viewport centre. One `animateZoom` drives both the slot
      // width (`--c2-zoom-anim`, read by the grid and the strips) and the
      // scroll, so they can't drift apart; the tracker re-anchors from the
      // measured content (robust to the last-step gutter morph).
      const owner = weekBoxRef.current;
      if (owner) {
        const focalX = pinchFocalRef.current.x;
        pinchFocalRef.current.x = undefined;
        const tracker = scrollAnchorTracker(viewport, {
          label: geometry.labelPx,
          focal: focalX,
        });
        animateZoom(owner, {
          from: oldZoom,
          to: zoom,
          motion,
          apply: (z) => owner.style.setProperty("--c2-zoom-anim", String(z)),
          onStart: tracker.capture,
          onScroll: () => tracker.apply(),
          onDone: () => owner.style.removeProperty("--c2-zoom-anim"),
        });
      }
    }

    // The library's start-scroll effects (startScrollTime /
    // startScrollDateTime) reposition the grid on mount/zoom without a scroll
    // event; align the ruler track and the week day-label track with the real
    // scroll offset (this also picks up the re-anchored value above, since it
    // runs after the write) and advance their rendered-cell windows to the new
    // position (a zoom changes the slot width, so the day/batch indices shift).
    const ruler = isWeekGrid ? weekRulerRef.current : dayRulerRef.current;
    if (ruler) {
      ruler.style.transform = `translateX(${-viewport.scrollLeft}px)`;
    }
    if (isWeekGrid && weekDayLabelRef.current) {
      weekDayLabelRef.current.style.transform = `translateX(${-viewport.scrollLeft}px)`;
      weekDayLabelRef.current.style.setProperty("--c2-scroll-x", `${viewport.scrollLeft}px`);
    }
    if (isWeekGrid) {
      advanceWeekLabelRef.current?.(viewport.scrollLeft, slot);
      advanceWeekRulerRef.current?.(viewport.scrollLeft, slot);
    } else {
      advanceDayRulerRef.current?.(viewport.scrollLeft, slot);
    }
  }, [
    view,
    gridLoading,
    isSchedule,
    isDesktop,
    zoom,
    scheduleResources,
    weekSlotWidthValue,
    daySlotWidthValue,
    motion,
  ]);

  // Month-grid zoom re-anchor: widening the grid (ZOOM_VAR above) would
  // otherwise keep the scroll offset fixed, so the columns visibly jump
  // away from the viewport center. Re-anchor `scrollLeft` so the column under
  // the viewport's center stays centered, mirroring the schedule timeline zoom
  // (no label column — the month grid starts at the viewport's left edge). Only
  // on a genuine zoom change — never on mount, month navigation or breakpoint
  // flips.
  useLayoutEffect(() => {
    const zoomChanged = prevMonthZoomRef.current !== monthZoom;
    const oldZoom = prevMonthZoomRef.current;
    prevMonthZoomRef.current = monthZoom;
    if (!zoomChanged || view !== "month" || gridLoading) {
      return;
    }
    const viewport = monthViewportRef.current;
    if (!viewport || viewport.clientWidth <= 0) {
      return;
    }
    const focalX = pinchFocalRef.current.x;
    pinchFocalRef.current.x = undefined;
    const owner = weekBoxRef.current;
    if (owner) {
      const tracker = scrollAnchorTracker(viewport, { label: 0, focal: focalX });
      animateZoom(owner, {
        from: oldZoom,
        to: monthZoom,
        motion,
        apply: (z) => owner.style.setProperty("--c2-zoom-anim", String(z)),
        onStart: tracker.capture,
        onScroll: () => tracker.apply(),
        onDone: () => owner.style.removeProperty("--c2-zoom-anim"),
      });
    }
  }, [view, gridLoading, monthZoom, motion]);

  // Week (Grid) row-zoom re-anchor: the zoom changes the hour-row height, so
  // the vertical scroll would otherwise keep the same pixel offset and visibly
  // jump the time. One `animateZoom` drives both the row height (ROW_ZOOM_VAR /
  // `--c2-row-zoom-anim`, read by Mantine's `--week-view-slot-height`) and the
  // scroll, so they can't drift apart; the tracker re-anchors from the measured
  // content and the current viewport (which shrinks at low row zoom) and
  // subtracts the sticky day-header + all-day row, which don't scale. Only on a
  // genuine zoom change — never on mount or view switches.
  useLayoutEffect(() => {
    const zoomChanged = prevGridWeekRowZoomRef.current !== gridWeekRowZoom;
    const oldZoom = prevGridWeekRowZoomRef.current;
    prevGridWeekRowZoomRef.current = gridWeekRowZoom;
    if (!zoomChanged || view !== "weekgrid" || gridLoading) {
      return;
    }
    const viewport = gridWeekViewportRef.current;
    const owner = weekBoxRef.current;
    if (!viewport || !owner || viewport.clientHeight <= 0) {
      return;
    }
    const focalY = pinchFocalRef.current.y;
    pinchFocalRef.current.y = undefined;
    const head = viewport.querySelector<HTMLElement>(".c2-weekgrid-head");
    const allDay = viewport.querySelector<HTMLElement>(".c2-weekgrid-allday");
    // At lg the scroller is lifted behind the chrome, so the fixed leading
    // overlay is the chrome plus the pinned day-header/all-day block; including
    // it keeps the zoom focal time from drifting.
    const headerPx =
      (isDesktop ? topChromeHeight : 0) + (head?.offsetHeight ?? 0) + (allDay?.offsetHeight ?? 0);
    const tracker = scrollAnchorTracker(viewport, { axis: "y", label: headerPx, focal: focalY });
    animateZoom(owner, {
      from: oldZoom,
      to: gridWeekRowZoom,
      motion,
      apply: (z) => owner.style.setProperty("--c2-row-zoom-anim", String(z)),
      onStart: tracker.capture,
      onScroll: () => tracker.apply(),
      overrideVar: "--c2-row-zoom-anim",
      onDone: () => owner.style.removeProperty("--c2-row-zoom-anim"),
    });
  }, [view, gridLoading, gridWeekRowZoom, isDesktop, topChromeHeight, motion]);

  // Week (Grid) column-zoom re-anchor: widening the day columns would otherwise
  // keep the same scrollLeft, so the day under the viewport's center drifts.
  // Keep it centered, scaling by the column-width ratio and accounting for the
  // fixed slot-label column the day timeline starts after (probed from the DOM
  // like the ruler effect). Only on a genuine column-zoom change.
  useLayoutEffect(() => {
    const zoomChanged = prevGridWeekColZoomRef.current !== gridWeekColZoom;
    const oldZoom = prevGridWeekColZoomRef.current;
    prevGridWeekColZoomRef.current = gridWeekColZoom;
    if (!zoomChanged || view !== "weekgrid" || gridLoading) {
      return;
    }
    const viewport = gridWeekViewportRef.current;
    const box = gridSlideRef.current;
    if (!viewport || !box || viewport.clientWidth <= 0) {
      return;
    }
    const root = Array.from(box.children).find(
      (child) =>
        getComputedStyle(child).getPropertyValue("--week-view-slots-label-width").trim() !== "",
    );
    const labelWidth = root ? measuredWidth(root, "var(--week-view-slots-label-width)") : 0;
    const focalX = pinchFocalRef.current.x;
    pinchFocalRef.current.x = undefined;
    const owner = weekBoxRef.current;
    if (owner) {
      const tracker = scrollAnchorTracker(viewport, { label: labelWidth, focal: focalX });
      animateZoom(owner, {
        from: oldZoom,
        to: gridWeekColZoom,
        motion,
        apply: (z) => owner.style.setProperty("--c2-zoom-anim", String(z)),
        onStart: tracker.capture,
        onScroll: () => tracker.apply(),
        onDone: () => owner.style.removeProperty("--c2-zoom-anim"),
      });
    }
  }, [view, gridLoading, gridWeekColZoom, motion]);

  // Week (Grid) at lg: the scroller is lifted behind the chrome, but the
  // library's mount `startScrollTime` positions the target slot at the scroller
  // top — now hidden behind the chrome. Nudge the vertical scroll up by the
  // chrome once per grid mount so the same time stays visible below the chrome
  // (the library re-runs its start-scroll on every remount; this mirrors it).
  const gridWeekChromeNudgedRef = useRef(false);
  useLayoutEffect(() => {
    if (!isDesktop || view !== "weekgrid" || gridLoading) {
      gridWeekChromeNudgedRef.current = false;
      return;
    }
    if (gridWeekChromeNudgedRef.current || topChromeHeight <= 0) {
      return;
    }
    const viewport = gridWeekViewportRef.current;
    if (!viewport) {
      return;
    }
    gridWeekChromeNudgedRef.current = true;
    viewport.scrollTop = Math.max(0, viewport.scrollTop - topChromeHeight);
  }, [isDesktop, view, gridLoading, topChromeHeight]);

  // The grid week's width zoom changes the scroll content's width, which the
  // pan hook's ResizeObserver (watching the viewport's own box) can't see — so
  // refresh the edge flags here, after the new width has committed, so the pan
  // arrows appear/disappear with the zoom. Also covers the view becoming active.
  useLayoutEffect(() => {
    if (view === "weekgrid" && !gridLoading) {
      remeasureGridWeekPan();
    }
  }, [view, gridLoading, gridWeekColZoom, remeasureGridWeekPan]);

  // Shared by the Day, Week (H) and Week (D) resource views: a department row
  // is a building icon (its name as tooltip/aria), a user row is the shortname
  // label. The current user's row carries a `data-c2-my-row` marker span
  // (amber dot + bold label): globals.css tints exactly that row's label cell
  // and whole row through structural `:has()` rules on the marker.
  function renderResourceLabel(resource: ScheduleResourceData) {
    const row = resource as ScheduleResource;
    if (isDepartmentRowId(row.id)) {
      return (
        <IconBuilding
          size={16}
          color="var(--mantine-color-accent-6)"
          aria-label={row.fullName}
          title={row.fullName}
          style={{ flexShrink: 0 }}
        />
      );
    }
    const isMine = row.id === currentUser;
    const label =
      row.label === row.fullName ? (
        <Text
          size="sm"
          fw={isMine ? 600 : undefined}
          aria-label={isMine ? `You — ${row.fullName}` : undefined}
        >
          {row.label}
        </Text>
      ) : (
        // `events` replaces the default object, so `hover` is restated explicitly;
        // `touch` lets a tap open the tooltip on phones (tap-outside dismisses it).
        <Tooltip
          label={row.fullName}
          position="right"
          events={{ hover: true, focus: false, touch: true }}
        >
          <Text size="sm" fw={isMine ? 600 : undefined} aria-label={row.fullName}>
            {row.label}
          </Text>
        </Tooltip>
      );
    if (!isMine) {
      return label;
    }
    return (
      <span
        data-c2-my-row
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "0.25rem",
          maxWidth: "100%",
          minWidth: 0,
        }}
      >
        <span
          aria-hidden
          style={{
            flexShrink: 0,
            width: 6,
            height: 6,
            borderRadius: "50%",
            background: "var(--mantine-color-accent-6)",
          }}
        />
        {label}
      </span>
    );
  }

  function renderGroupLabel(group: ScheduleResourceGroup) {
    return <span style={{ writingMode: "vertical-rl" }}>{group.label}</span>;
  }

  // The thin view-name line (below `lg` only): the active view would otherwise
  // be *announced* (the view-menu trigger's accessible name, plus the live
  // region) but never shown. It rides the top sticky strip so it stays visible
  // while the grid scrolls. It reads `shownTabName` — the account's own view
  // name (never the built-in kind label) — from the same optimistic chrome the
  // trigger and the announcement use, so it moves the instant a tab is tapped.
  // Passive: not a control, so it adds no focusable element.
  //
  // It also carries the active view's load state (docs/loading-transitions.md
  // §1.13.2): below `lg` there is no tab strip, so the per-tab spinner that
  // marks an in-place revalidation (a warm snapshot being refreshed, or a
  // month/period read that the held record doesn't cover) would be invisible —
  // the grid paints immediately with no skeleton and the newer events would land
  // silently. Same amber spinner, same `tabStatus` source as the desktop strip.
  // In the compact desktop tier (the 640-799px band, or a short wide viewport)
  // the strip is folded away too, so the
  // same spinner rides that band's view trigger in the single row instead.
  // Both consumers route through `ViewNameLine` / `CompactViewButton`, which
  // subscribe to the tab-status context themselves — this component stays out
  // of that context so a load tick can't re-render the whole grid.
  const nameLine = <ViewNameLine tabId={shownTabId} name={shownTabName} />;

  // The desktop chrome row, pinned in the top box at `lg`+. Below `lg` it is not
  // rendered: the period label + filter/date/view/fullscreen controls ride the
  // floating bottom-right pill, and the period chevrons join the FAB cluster
  // (with Quick links). Controls stay compact (36px) — the row is permanently
  // visible. It is the chrome's ONLY row at every `lg`+ width, and it comes in
  // two shapes (Settings → Feature Flags), with the rail's own two tiers:
  // - **rail** (`useRailChrome`): the view rail opens the row, a hairline divides
  //   it from the date controls — period label · Today · ‹ › · New event · Quick
  //   links · filter · date. The rail is the row's only flexible element (it
  //   pans behind edge fades); the label truncates next, and the Today pill keeps
  //   its label because the rail's row budget pays for it. While the row is under
  //   `RAIL_LABEL_ACTIONS_ROW_PX` the two primary actions give up their labels
  //   first (36px icon squares), which is what lets the rail start at a ~1271px
  //   window instead of folding the views away there; their labels return once
  //   the row can pay for them.
  // - **compact** (`isCompactRow`): **two groups** instead of a flat run of
  //   pills — a frosted navigator slab on the left (view trigger · period
  //   stepper · filter · date, divided into logical sections) and the saturated
  //   New-event / Quick-links actions on the right. Rendered whenever the rail
  //   has no room: any row narrower than `RAIL_MIN_ROW_PX`, which includes the
  //   narrow 640-799px band. In that band the actions drop to icon-only so the
  //   row fits the ~544px content width the 64px icon rail leaves; a wider row
  //   keeps their labels (docs/dashboard-views.md §1.1).
  // A1: the Today jump (docs/ui-ux-improvements.md A1) exists only while today
  // is outside the shown period (`offToday`), and it is anchored **left of the
  // period chevrons** at every tier, so it can never land on top of them. Below
  // `lg` it is a 56px circle in the FAB row left of the `[< | >]` step pill
  // (the row is right-anchored, so nothing moves); at `lg`+ the wide tier's
  // "Back to Today" pill joins the date-nav row **in flow**, immediately before
  // the chevrons — the period label is that row's only flexible child, so the
  // pill appearing truncates the label and every control to its right keeps its
  // exact place — and the compact tier, whose squircle row has no room for it,
  // docks an icon circle under the floating fullscreen button. All run the
  // existing `goToday`
  // path (real period slide + the view-state URL replace — no new loading
  // surface) and announce through the chrome watcher above; the intent
  // handlers warm today's context exactly like the chevrons warm the adjacent
  // period.
  const prefetchTodayContext = (immediate: boolean) => {
    prefetchContextOnIntent(
      { view: shownTabId, month: todayMonth, date: shownView === "month" ? null : today },
      immediate,
    );
  };
  const navPrev = (
    <ActionIcon
      size={36}
      radius={isCompactRow ? 10 : undefined}
      variant={isCompactRow ? "subtle" : "default"}
      color={isCompactRow ? "gray" : undefined}
      className={isCompactRow ? "c2-compact-control" : "c2-glass-btn"}
      aria-label={periodStepLabel("Previous")}
      onClick={() => navigatePeriod(-1)}
      onPointerEnter={() => prefetchPeriod(-1, false)}
      onFocus={() => prefetchPeriod(-1, true)}
      onPointerDown={() => prefetchPeriod(-1, true)}
      onTouchStart={() => prefetchPeriod(-1, true)}
    >
      <IconChevronLeft size={18} />
    </ActionIcon>
  );
  const navNext = (
    <ActionIcon
      size={36}
      radius={isCompactRow ? 10 : undefined}
      variant={isCompactRow ? "subtle" : "default"}
      color={isCompactRow ? "gray" : undefined}
      className={isCompactRow ? "c2-compact-control" : "c2-glass-btn"}
      aria-label={periodStepLabel("Next")}
      onClick={() => navigatePeriod(1)}
      onPointerEnter={() => prefetchPeriod(1, false)}
      onFocus={() => prefetchPeriod(1, true)}
      onPointerDown={() => prefetchPeriod(1, true)}
      onTouchStart={() => prefetchPeriod(1, true)}
    >
      <IconChevronRight size={18} />
    </ActionIcon>
  );
  const navFilter = (
    <FilterButton
      activeCount={activeFilterCount}
      onIntent={preloadFilterModal}
      onClick={(e) => {
        setFilterOriginRect(e.currentTarget.getBoundingClientRect());
        openFilter();
      }}
      size={36}
      iconSize={18}
      radius={isCompactRow ? 10 : undefined}
      className={isCompactRow ? "c2-compact-control" : "c2-glass-btn"}
    />
  );
  const navDate = (
    <ActionIcon
      size={36}
      radius={isCompactRow ? 10 : undefined}
      variant={isCompactRow ? "subtle" : "default"}
      color={isCompactRow ? "gray" : undefined}
      className={isCompactRow ? "c2-compact-control" : "c2-glass-btn"}
      aria-label="Select date"
      title="Select date"
      onClick={(e) => {
        warmDatePickerChunk();
        setPickerOriginRect(e.currentTarget.getBoundingClientRect());
        openPicker();
      }}
      {...warmOnIntent(warmDatePickerChunk)}
    >
      <IconCalendarDot size={18} />
    </ActionIcon>
  );
  // Guide entry (docs/ui-ux-improvements.md D2): the dashboard chrome carries
  // **no** "?" of its own — the profile menu (`src/components/UserMenu.tsx`) is
  // the single entry at every width, so the mobile pill keeps its room for the
  // period label and the wide toolbar's tail stays short.
  //
  // The two primary actions. They drop to icon squares (still saturated, still
  // carrying their name for a screen reader) in exactly two cases: the narrow
  // 640-799px compact band, where the row has ~544px to work with, and the rail
  // while the row cannot pay for both labels *and* keep the view strip whole
  // (`iconOnlyActions`) — giving up the labels is what lets the rail survive down
  // to a ~1271px window instead of folding the views away there. In the compact
  // band they are 40px / radius-12 squircles like the rest of that surface; in the
  // rail they match the row's 36px controls and keep the labelled button's own
  // corner radius. `aria-label` + `title` are what carry the name once the text
  // is gone, so neither tier loses it.
  const actionSquare = isCompactRow
    ? { size: 40, radius: 12, icon: 20 }
    : { size: 36, radius: undefined, icon: 18 };
  const navNewEvent = iconOnlyActions ? (
    <ActionIcon
      size={actionSquare.size}
      radius={actionSquare.radius}
      variant="default"
      className="c2-glass-btn c2-glass-fab--brand-solid"
      aria-label="New event"
      title="New event"
      disabled={!googleConfigured || offline}
      {...warmOnIntent(warmWizardChunk)}
      onClick={(e) =>
        openCreate(isAgenda ? headerDate : today, e.currentTarget.getBoundingClientRect())
      }
    >
      <IconPlus size={actionSquare.icon} />
    </ActionIcon>
  ) : (
    <Button
      visibleFrom="lg"
      radius={isCompactRow ? 12 : undefined}
      className="c2-glass-btn c2-glass-fab--brand-solid"
      __vars={{ "--button-height": isCompactRow ? "40px" : "36px" }}
      leftSection={<IconPlus size={16} />}
      disabled={!googleConfigured || offline}
      {...warmOnIntent(warmWizardChunk)}
      onClick={(e) =>
        openCreate(isAgenda ? headerDate : today, e.currentTarget.getBoundingClientRect())
      }
    >
      New event
    </Button>
  );
  const navQuickLinks =
    quickLinks.length > 0 ? (
      <QuickLinksMenu
        links={quickLinks}
        position="bottom-end"
        trigger={
          iconOnlyActions ? (
            <ActionIcon
              size={actionSquare.size}
              radius={actionSquare.radius}
              variant="default"
              className="c2-glass-btn c2-glass-fab--accent-solid"
              aria-label="Quick links"
              title="Quick links"
            >
              <IconLink size={actionSquare.icon} />
            </ActionIcon>
          ) : (
            <Button
              visibleFrom="lg"
              radius={isCompactRow ? 12 : undefined}
              variant="default"
              className="c2-glass-btn c2-glass-fab--accent-solid"
              __vars={{ "--button-height": isCompactRow ? "40px" : "36px" }}
              leftSection={<IconLink size={16} />}
              aria-label="Quick links"
            >
              Quick links
            </Button>
          )
        }
      />
    ) : null;
  // Compact tier's navigator slab: the folded-away strip's active view (the
  // view trigger), then the period stepper and the filter/date controls as
  // divided sections of one surface. Passive name when there is only one tab and
  // the account cannot manage views. The trigger opens the manageable view-list
  // popover (drag + ⋮ + Add view) — the same list the mobile pill and the
  // desktop chevron open.
  const compactViewTrigger =
    tabs.length > 1 || canManageViews ? (
      <ViewListPopover
        position="bottom-start"
        activeId={shownTabId}
        target={
          <CompactViewButton
            tabId={shownTabId}
            kind={(shownTab ?? activeView).kind}
            name={shownTabName}
          />
        }
      />
    ) : (
      <Text
        size="sm"
        fw={600}
        lineClamp={1}
        title={shownTabName}
        style={{ flex: "0 1 auto", minWidth: 0, maxWidth: 168, paddingInline: 10 }}
      >
        {shownTabName}
      </Text>
    );
  // A1: the "Back to Today" pill for the wide desktop tier — a normal in-flow
  // child of the pinned date-nav row, placed immediately before the chevrons
  // (see `navRow`). The row's period label is its only flexible child, so the
  // pill appearing shrinks the label and every control to its right keeps its
  // exact position; being in flow is also what makes an overlap with the
  // chevrons impossible at any width (the previous centred float could reach
  // them once the row got narrower than ~700px). It lives inside the sticky
  // chrome box, so it stays pinned, follows immersive mode, and never covers the
  // calendar canvas. It keeps its label at every rail width: its 146px is part
  // of `RAIL_MIN_ROW_PX`'s budget, so the row that renders a rail is always wide
  // enough to read "Back to Today" (the old 36px icon collapse is gone with the
  // old threshold). The compact desktop tier has no room in its squircle
  // row and docks an icon circle under the floating fullscreen button instead
  // (see `FullscreenToggle below`); below `lg` the jump rides the FAB row left
  // of the step pill.
  const todayPillWide = offToday ? (
    <Button
      radius={50}
      fw={600}
      className="c2-glass-btn c2-glass-btn--bordered c2-today-pill"
      classNames={{ section: "c2-today-pill-section" }}
      __vars={{ "--button-height": "36px" }}
      aria-label="Back to Today"
      title="Back to Today"
      leftSection={<IconCalendarClock size={16} />}
      onClick={() => goToday()}
      onPointerEnter={() => prefetchTodayContext(false)}
      onFocus={() => prefetchTodayContext(true)}
      onPointerDown={() => prefetchTodayContext(true)}
      onTouchStart={() => prefetchTodayContext(true)}
    >
      <span className="c2-today-pill-label">Back to Today</span>
    </Button>
  ) : null;
  const navRow = isCompactRow ? (
    <Group
      ref={attachChromeRow}
      align="center"
      gap={8}
      wrap="nowrap"
      style={{ width: "100%" }}
    >
      <Box className="c2-compact-cluster">
        {compactViewTrigger}
        <Box className="c2-compact-divider" aria-hidden />
        <Text
          fw={600}
          size="sm"
          lineClamp={1}
          title={periodLabel}
          style={{ flex: 1, minWidth: 0, textAlign: "center" }}
        >
          {periodLabel}
        </Text>
        {/* The date steppers are one grouped pair (not split around the
            label): the period reads first, the adjacent ‹ › advances it. */}
        {navPrev}
        {navNext}
        <Box className="c2-compact-divider" aria-hidden />
        {navFilter}
        {navDate}
      </Box>
      <Group align="center" gap={8} wrap="nowrap" style={{ flex: "0 0 auto" }}>
        {navNewEvent}
        {navQuickLinks}
      </Group>
    </Group>
  ) : (
    <Group
      ref={attachChromeRow}
      align="center"
      gap="xs"
      wrap="nowrap"
      className="c2-rail-row"
      style={{ width: "100%" }}
    >
      {/* The saved views, in the same row as the date they belong to. View
        management lives here at this size: each tab carries a hover-revealed
        drag handle and ⋮ menu (Share / Edit / Delete), the + opens the Add-view
        dialog, and the trailing chevron opens the same manageable popover the
        mobile pill and the compact trigger open (see `ViewTabStrip`). The rail
        is the row's only flexible element — it takes what the date controls
        leave and pans behind edge fades when there are more views than fit. */}
      <ViewTabStrip
        activeId={shownTabId}
        onSwitch={switchTab}
        onIntent={tabIntent}
        className="c2-view-rail"
      />
      <Box className="c2-compact-divider" aria-hidden />
      <Text
        className="c2-rail-label"
        fw={600}
        size="md"
        lineClamp={1}
        title={periodLabel}
      >
        {/* Label flavor follows the optimistic chrome (same contract as the
            skeleton below): the period you asked for is what reads, even while
            its data is still in flight. The Agenda branch still tracks
            `viewedDay` once the tab is live — a fresh entry has none, so it
            falls back to the optimistic date (today). */}
        {periodLabel}
      </Text>
      {/* A1: the Today jump, anchored immediately left of the chevrons (the
          rail above is the row's flexible child, so it is what gives; the label
          truncates only once the rail has reached its floor). */}
      {todayPillWide}
      {/* Period chevrons: in the chrome row at lg; below `lg` they ride the FAB
          cluster as the `[< | >]` pill (see the mobile FloatingToolbar). */}
      {navPrev}
      {navNext}
      {navNewEvent}
      {navQuickLinks}
      {navFilter}
      {navDate}
    </Group>
  );

  // The floating control pill (below `lg` only): the period label as a **static**
  // left-hand read-out that never surrenders its width, and the circular search /
  // filter / date / view-menu / fullscreen controls in their own horizontally
  // scrollable strip on the right. The strip shrinks (and pans) before the label
  // does, and only drops to a full-width second row when even its minimum width
  // cannot share the line (`.c2-pill-row` in globals.css) — so the date reads in
  // full at every phone width. Floating at the bottom with the same 16px
  // viewport-edge clearance as the FAB toolbar (thumb-zone reach), with the FAB
  // row (chevron pill + quick-links circle + create circle) above it. Frosted like
  // the top strip; the grid scrolls beneath it. Its measured height
  // (bottomChromeHeight) feeds the FAB offset and the page pads so the last
  // content row clears the whole stack — a stacked (two-row) pill included.
  const mobilePill = (
    <Affix
      hiddenFrom="lg"
      position={{ bottom: floatingBaseOffset, left: 16, right: 16 }}
      zIndex={100}
    >
      {/* `c2-chrome-hide-able` + `c2-chrome-hidden`: the pill fades/slides away
          while the user interacts with the calendar pane and returns when the
          interaction stops (useChromeHide); the CSS carries the
          pointer-events cutoff so a hidden pill never catches taps. This is the
          only surface that rides that state — every other page's pill stays put. */}
      <ControlPill
        pillRef={bottomBarRef}
        className={`c2-chrome-hide-able${chromeHidden ? " c2-chrome-hidden" : ""}`}
        actionsLabel="Calendar controls"
        leading={
          <Text className="c2-pill-label" fw={600} size="sm" truncate title={periodLabel}>
            {/* Label flavor follows the optimistic chrome (same contract as the
                skeleton below): the period you asked for is what reads, even
                while its data is still in flight. */}
            {periodLabel}
          </Text>
        }
        actions={
          <>
            {/* Search rides the pill (left of the filter circle) below `lg` —
                the shell header carries its own "Search events" button at `lg`+,
                so this circle is the mobile trigger. */}
            <ActionIcon
              radius="50%"
              size={36}
              variant="default"
              className="c2-glass-btn"
              aria-label="Search events"
              title="Search events"
              onClick={(e) => searchPanel.openSearch(e.currentTarget.getBoundingClientRect())}
            >
              <IconSearch size={18} />
            </ActionIcon>
            <FilterButton
              activeCount={activeFilterCount}
              onIntent={preloadFilterModal}
              onClick={(e) => {
                setFilterOriginRect(e.currentTarget.getBoundingClientRect());
                openFilter();
              }}
              size={36}
              iconSize={18}
              radius="50%"
              className="c2-glass-btn"
            />
            <ActionIcon
              radius="50%"
              size={36}
              variant="default"
              className="c2-glass-btn"
              aria-label="Select date"
              title="Select date"
              onClick={(e) => {
                warmDatePickerChunk();
                setPickerOriginRect(e.currentTarget.getBoundingClientRect());
                openPicker();
              }}
              {...warmOnIntent(warmDatePickerChunk)}
            >
              <IconCalendarDot size={18} />
            </ActionIcon>
            {(tabs.length > 1 || canManageViews) && (
              <ViewListPopover
                position="top-end"
                activeId={shownTabId}
                target={
                  <ActionIcon
                    radius="50%"
                    variant="default"
                    size={36}
                    className="c2-glass-btn"
                    aria-label={`Calendar view: ${shownTabName}`}
                    title={`Calendar view: ${shownTabName}`}
                  >
                    <IconLayoutGrid size={18} />
                  </ActionIcon>
                }
              />
            )}
            {/* Fullscreen (immersive-mode) toggle: inline in the pill below `lg`
                (the floating top-right `FullscreenToggle` is lg-only), styled
                like its circular peers (36px, `variant="default"`). */}
            <FullscreenButton
              active={immersiveMode.active}
              onToggle={immersiveMode.active ? immersiveMode.exit : immersiveMode.enter}
              size={36}
              variant="default"
            />
          </>
        }
      />
    </Affix>
  );

  return (
    // The view list's management surface (docs/dashboard-views.md §1.1): one
    // optimistic reorder engine + the Edit/Share/Delete dialogs, shared by the
    // desktop tab strip and every view-list popover. Mounted once here; the
    // strip and the popovers consume it through `useViewActions()`.
    <ViewActionsProvider
      tabs={tabs}
      activeView={activeView}
      canManageViews={canManageViews}
      reorderDrag={reorderDrag}
      onMutated={refreshAfterViewsSave}
      onApplyViewTab={applyViewTab}
      onNavigateToView={switchTab}
      onEditFilters={handleEditFilters}
      onAddView={openAddView}
      onTabIntent={tabIntent}
    >
      {/* Pulled up by the shell's md padding: AppShell.Main adds
          --app-shell-padding ON TOP of the 56px header offset, which showed as a
          body-background strip under the fixed header until the sticky chrome
          scrolled up to pin flush. Negative margin starts the chrome at the
          header's bottom edge (its sticky `top`), so rest and pinned states match.
          The side gutters are NOT reclaimed here: only the calendar canvas bleeds
          when zoomed in (the inner wrapper below, `reclaimGutter`), so the tabs,
          date-nav and their buttons never move. fab-page-pad replaces pb="xl"
          (inline would beat the class): it reserves clearance for the mobile
          Create/Quick-links FABs below the last grid row and restores plain xl at
          lg (globals.css). The Week (Grid) is the exception: its grid is
          viewport-bounded and scrolls internally, so it drops that clearance
          (`weekgrid-page-pad`) and runs flush to the bottom nav, letting the FABs
          overlay its bottom-right. Month fit-to-height (`month-page-pad`, `lg`
          only) is the other bounded view. Follows the optimistic view so it
          matches the skeleton during a tab switch. */}
      <Stack
        className={
          shownIsGridWeek ? "weekgrid-page-pad" : monthFitActive ? "month-page-pad" : "fab-page-pad"
        }
        gap="sm"
        style={
          {
            marginTop: "calc(-1 * var(--app-shell-padding))",
            // The pill's measured height + the gap + the right FAB row (chevron
            // pill + Quick-links / create circles, all 56px tall — and the
            // minimized-draft chip docked at its left end) floating above it,
            // minus the FAB diameter the pad formula already adds — consumed
            // by the page-pad classes (globals.css) so document-scrolling grids
            // clear the whole bottom stack. 0 at lg (no pill).
            "--c2-bottom-chrome-height": isDesktop
              ? "0px"
              : `${bottomChromeHeight + 12 + fabStackHeight - FAB_SIZE}px`,
            // Viewport-bounded views at `lg`: the page *is* the remaining
            // viewport, so the bounded column below can simply flex into it.
            // No measured chrome term in the height — a tier flip or a missed
            // ResizeObserver tick can no longer leave the grid short of the
            // bottom until a reload.
            ...(boundedPage
              ? {
                  height:
                    "calc(var(--app-shell-vh, 100dvh) - var(--app-shell-header-offset) - var(--app-shell-footer-offset))",
                  display: "flex",
                  flexDirection: "column",
                  minHeight: 0,
                }
              : null),
          } as CSSProperties
        }
      >
        {/* The top sticky chrome box. At lg it holds the desktop's SINGLE
          pinned row below the app header: the view rail beside the period
          label, the steppers and the two primary actions under the `rail`
          chrome, or the compact navigator slab under `compact`. Below `lg` it
          shrinks to just the thin view-name line, still pinned at the top with
          the frosted glass, while the date-nav controls move to the fixed bottom
          toolbar (see below). The wrapper is a direct child of the Stack, so
          its containing block spans the whole page and sticky can hold it (a
          sticky element pinned to a shorter root would scroll away with it);
          page content slides beneath its frosted background. Its measured
          height (topChromeHeight) feeds the pinned grid strips. */}
        <Box
          ref={tabsListRef}
          className="c2-glass-surface"
          style={{
            position: "sticky",
            top: "var(--app-shell-header-offset)",
            // Above everything the schedule views stack internally (their
            // sticky-left columns and scrollbars reach z-index 20) so grid
            // content sliding beneath never paints over the pinned chrome.
            zIndex: 50,
            // Bleed the frosted background to the shell's side gutters so grid
            // content scrolling beneath the pinned chrome is masked/blurred all
            // the way to the viewport edges. The matching padding-inline keeps
            // the tabs and date-nav controls at their original inset.
            marginInline: "calc(-1 * var(--app-shell-padding))",
            paddingInline: "var(--app-shell-padding)",
            // Immersive pins the chrome at the viewport top. Where the
            // Fullscreen API is unsupported (iOS) the OS status bar is still
            // up — keep the chrome clear of it (0 elsewhere). One desktop row
            // now, so the box wears the tight block padding everywhere at lg
            // (the old wide tier's extra bottom padding was the gap to a second
            // row that no longer exists). Below lg the box is the thin name
            // strip: trim its padding to tuck it against the grid edge.
            paddingTop: immersiveMode.active
              ? "env(safe-area-inset-top)"
              : isDesktop
                ? "calc(0.25rem * var(--mantine-scale))"
                : "calc(0.125rem * var(--mantine-scale))",
            paddingBottom: isDesktop
              ? "calc(0.25rem * var(--mantine-scale))"
              : "calc(0.125rem * var(--mantine-scale))",
            // Marks the chrome's bottom edge while content scrolls beneath it.
            // The row is the box's only child, so this hairline is the one edge
            // the grid sees (the rail carries no border of its own).
            borderBottom: "1px solid var(--mantine-color-default-border)",
            // The Stack is a flex column; never let the chrome be squashed when
            // a bounded view's remainder gets tight (and keep the page pad math
            // honest). The grid wrapper is the only item that shrinks.
            flexShrink: 0,
          }}
        >
          {/* The desktop row is the whole chrome: under `rail` it opens with the
            view tabs (the management surface at this size — each tab carries a
            hover-revealed drag handle and ⋮ menu, the + opens the Add-view
            dialog, and the chevron opens the same manageable popover the mobile
            pill and the compact trigger open), followed by the date controls;
            under `compact` the tabs fold into the navigator's view trigger at
            the row's left end. Below `lg` the box keeps only the thin view-name
            line and the controls move to the floating pill / FAB cluster. */}
          {isDesktop ? navRow : nameLine}
        </Box>

        {currentUserName.trim().length <= 2 && (
          <Alert color="yellow" title="Your display name is incomplete" style={{ flexShrink: 0 }}>
            Your current display name &ldquo;{currentUserName}&rdquo; is too short — you&apos;ll be
            difficult to identify in the calendar, schedule view, and event titles.
            <Text component="p" mt="xs" size="sm">
              <b>If you are an admin:</b> Go to{" "}
              <Text component="span" fw={700}>
                Settings → Users
              </Text>{" "}
              → find this user → edit and set a full display name (e.g. &ldquo;Lim Kah Hwee&rdquo;).
            </Text>
            <Text component="p" mt="xs" size="sm">
              <b>If you are not an admin:</b> Ask an admin to update your name via{" "}
              <Text component="span" fw={700}>
                Settings → Users
              </Text>
              .
            </Text>
            <Text component="p" mt="xs" size="sm" c="dimmed">
              Without a proper name, your events will show the short name to everyone, you&apos;ll
              be hard to pick in invitee lists, and KAH group emails may reference you by initials
              only.
            </Text>
          </Alert>
        )}

        {!googleConfigured && (
          <Alert color="yellow" title="Google Calendar is not configured" style={{ flexShrink: 0 }}>
            Events cannot be created or edited until Google service-account credentials are set.
          </Alert>
        )}

        {editLinkFailed && (
          <Alert
            color="yellow"
            title="Could not open that event"
            withCloseButton
            onClose={() => setEditLinkFailed(false)}
            style={{ flexShrink: 0 }}
          >
            It is not in your current view — adjust the calendar filters or check the date of the
            event.
          </Alert>
        )}

        {/* `weekBoxRef` stays the padded box: it is the fixed-position anchor for
          the floating zoom/pan controls and the fullscreen toggle, so they must
          not move when the canvas bleeds. It also publishes the shared zoom
          inputs — `--c2-zoom` (the active view's target multiplier),
          `--c2-row-zoom` (Week (Grid)'s row multiplier), `--c2-slot-base` (the
          schedule slot at zoom 1) and `--ruler-slot` — which every zoomed
          width/slot derives from (ZOOM_VAR / ROW_ZOOM_VAR). The inner
          wrapper carries the corner-to-corner bleed when zoomed in
          (`reclaimGutter`) and the slide clip; its gutter `margin-inline`
          morphs via `.c2-gutter-anim`. */}
        <Box
          ref={weekBoxRef}
          className={CONTENT_ENTER_CLASS}
          style={
            {
              "--c2-zoom": activeZoom,
              "--c2-row-zoom": gridWeekRowZoom,
              "--c2-slot-base": scheduleSlotBase,
              "--ruler-slot": `calc(var(--c2-slot-base) * ${ZOOM_VAR})`,
              // The Stack's flexible item for the bounded views: it takes the
              // remaining height and hands it to the inner gutter/slide wrapper,
              // so the grid below can flex-fill with no measured-chrome term.
              ...(boundedPage
                ? { flex: "1 1 0", minHeight: 0, display: "flex", flexDirection: "column" }
                : null),
            } as CSSProperties
          }
        >
          <Box
            className="c2-gutter-anim"
            style={{
              overflow: "clip",
              // Viewport-bounded views at `lg`: the wrapper is the Stack's flex
              // remainder (the Stack is exactly `100dvh − header − footer`), so
              // its height tracks resizes natively — the weekday strip is the
              // Month column's fixed header and the grid box below fills the rest
              // to the viewport bottom (`month-page-pad` zeroes the page padding
              // and reclaims Main's, so the column totals exactly `100dvh` with no
              // document scroll). No measured-chrome term in the height: a chrome
              // tier flip can't leave a stale blank strip.
              display: boundedPage ? "flex" : undefined,
              flexDirection: boundedPage ? "column" : undefined,
              ...(boundedPage ? { flex: "1 1 0", minHeight: 0 } : null),
              // Month view: the pinned weekday strip is the grid's header, so it
              // must dock flush under the sticky top chrome (its sticky `top`),
              // not 12px below it (the Stack's page gap). Cancelling the gap
              // makes the rest position equal the pinned one — no gap at the top
              // of the page and no jump on scroll.
              // Week (Grid) at lg: lift the whole grid behind the sticky chrome
              // (cancel the page gap AND the chrome height) so its hour rows scroll
              // under the frosted chrome like every other week view; the grid's own
              // day header / all-day row are re-pinned below the chrome (see the
              // WeekView `styles` below). Below lg it keeps the page gap.
              marginTop:
                shownView === "month"
                  ? "calc(-1 * var(--mantine-spacing-sm))"
                  : isDesktop && shownIsGridWeek
                    ? `calc(-1 * var(--mantine-spacing-sm) - ${topChromeHeight}px)`
                    : undefined,
              marginInline: reclaimGutter ? "calc(-1 * var(--app-shell-padding))" : undefined,
            }}
          >
            {view === "week" && week && !contextLoadFailed && (
              <WeekDayLabelStrip
                days={week}
                hasGroups={scheduleResources.groups !== undefined}
                resourceLabelWidth={scheduleLabelWidths.resource}
                groupLabelWidth={scheduleLabelWidths.group}
                chromeOffset={topChromeHeight}
                innerRef={weekDayLabelRef}
                windowChangeRef={advanceWeekLabelRef}
              />
            )}
            {/* Pinned hour rulers for the schedule views. Only rendered with the
            real grid (not skeleton/empty state) so the measured slot width is
            meaningful; the Week one stacks beneath its day-label strip. Never with
            the grid's failure panel either: a ruler built from the held (older)
            period's resources would dock above a panel that names a different
            period. */}
            {!gridLoading &&
              !contextLoadFailed &&
              view === "week" &&
              week &&
              scheduleResources.resources.length > 0 && (
                <TimeRulerStrip
                  hasGroups={scheduleResources.groups !== undefined}
                  resourceLabelWidth={scheduleLabelWidths.resource}
                  groupLabelWidth={scheduleLabelWidths.group}
                  chromeOffset={topChromeHeight}
                  stackBelowHeight="calc(var(--mantine-scale) * 2rem)"
                  innerRef={weekRulerRef}
                  days={7}
                  windowChangeRef={advanceWeekRulerRef}
                />
              )}
            {!gridLoading &&
              !contextLoadFailed &&
              view === "schedule" &&
              scheduleResources.resources.length > 0 && (
                <TimeRulerStrip
                  hasGroups={scheduleResources.groups !== undefined}
                  resourceLabelWidth={scheduleLabelWidths.resource}
                  groupLabelWidth={scheduleLabelWidths.group}
                  chromeOffset={topChromeHeight}
                  innerRef={dayRulerRef}
                  windowChangeRef={advanceDayRulerRef}
                />
              )}
            {/* Pinned weekday-initials strip for the Month view (replaces Mantine's
            own row, which scrolls away inside the grid's ScrollArea). Its track
            is sized to the zoomed grid so the initials stay over their columns. */}
            {/* Rendered during the month skeleton too: it is the real grid's
              header and lives outside the animated/view-transition box, so the
              header never disappears or jumps mid-step. Not rendered with the
              failure panel — there are no columns for the initials to sit over. */}
            {shownView === "month" && !contextLoadFailed && (
              <MonthWeekdayStrip
                chromeOffset={topChromeHeight}
                innerRef={monthWeekdayTrackRef}
                weekStartsOn={weekStartsOn}
                // In the fit-to-height column at `lg` the strip is the column's
                // fixed header (the box is bounded, so nothing scrolls to pin
                // against); below `lg` it stays the classic pinned strip.
                sticky={!isDesktop}
              />
            )}
            {/* Grid/skeleton swipe on a view/date change: `gridSlideRef` is
            animated via `el.animate` (Web Animations API) on the change; the
            inner bleed wrapper's overflow clip contains the transient offset.
            The pinned strips/rulers and pan controls stay outside, static. */}
            <Box
              ref={monthFitRef}
              style={{
                position: "relative",
                // Fit-to-height month (`lg`): this box is the column's flexible
                // remainder (measured for the fill math); the grid's rows land
                // exactly inside it, so it never scrolls.
                ...(monthFitActive ? { flex: "1 1 auto", minHeight: 0, overflowY: "auto" } : null),
              }}
            >
              <CrossfadeSwap
                loading={gridLoading}
                label="Loading calendar"
                fill={boundedPage}
                skeleton={
                  // Skeleton flavor follows the optimistic view: the shape you
                  // tapped is what appears to load (same contract as loading.tsx,
                  // which resolves the remembered view from the cookie).
                  <>
                    {shownView === "month" ? (
                      <MonthGridSkeleton
                        rows={monthGridRows(shownMonth, weekStartsOn)}
                        fill={monthFitActive}
                        // The pinned weekday strip below is the real header and
                        // sits outside the animated box, so the skeleton must not
                        // draw its own (that offset was the "blob" on the slide).
                        withWeekdayRow={false}
                        // Match the real grid's fitted chip/row variables.
                        style={monthFitStyle}
                      />
                    ) : shownIsWeekV2 ? (
                      <WeekMatrixSkeleton />
                    ) : shownIsGridWeek ? (
                      <WeekGridViewSkeleton chromeOffset={topChromeHeight} />
                    ) : shownIsWeek ? (
                      <WeekGridSkeleton />
                    ) : shownIsAgenda ? (
                      <AgendaListSkeleton />
                    ) : (
                      <ScheduleGridSkeleton />
                    )}
                  </>
                }
              >
                {contextLoadFailed ? (
                  // The read for this exact context failed or timed out. The URL
                  // stays authoritative, so the chrome still names the period the
                  // user asked for and the grid says what is missing instead of
                  // repainting whichever period loaded last (docs/loading-transitions.md
                  // §1.9.3). One retry, and the grid skeleton is its loading signal.
                  <EmptyState
                    icon={<IconCloudOff size={22} />}
                    description={`Couldn't load ${periodLabel}. Check your connection and try again.`}
                    actionLabel="Retry"
                    onAction={onRetryContextLoad}
                  />
                ) : view === "month" ? (
                  <MonthView
                    // While an adjacent month is loading, anchor the grid to the tapped
                    // month (`shownMonth`) so it draws immediately from the held events
                    // (which already cover it) instead of showing the previous month;
                    // the read then swaps the full event set in place.
                    date={`${monthOptimistic ? shownMonth : month}-01 00:00:00`}
                    firstDayOfWeek={firstDayOfWeek(weekStartsOn)}
                    // Pre-sorted so the user's events claim the top rows of each day
                    // (the grid assigns rows greedily in input order); their chips get
                    // the amber ring via renderEvent.
                    events={monthEvents}
                    // The page range-reads the months the natural grid spans
                    // (monthGridMonths), so the dimmed adjacent-month days render
                    // their events too.
                    withHeader={false}
                    // No consistent-weeks padding: the grid renders only the weeks
                    // that overlap the month (4–6 rows), never a full trailing week
                    // pulled in from the next month. `monthGridRows` mirrors this.
                    consistentWeeks={false}
                    // The built-in weekday row scrolls away (its ScrollArea is
                    // content-height); the pinned MonthWeekdayStrip replaces it.
                    withWeekDays={false}
                    // Zoomed scroll-content width (see ZOOM_VAR above): 100% at zoom 1
                    // (the whole week fits), wider when zoomed in. The width and the
                    // scroll re-anchor are both driven by the JS zoom animation.
                    // Fit-to-height (`lg`): the fractional fill var on the view root
                    // makes the natural rows land exactly inside the bounded box
                    // (`monthFitStyle` above); below `lg` it is undefined and the
                    // library's natural row height applies.
                    style={monthFitStyle}
                    styles={{ monthViewInner: MONTH_INNER_STYLE }}
                    // In-cell chip text needs no per-instance class: the theme's
                    // `c2-month-grid` hook marks every month root, and globals.css
                    // sizes its chips to the dense-grid token at every tier.
                    scrollAreaProps={monthScrollAreaProps}
                    // Per-day chip count. Fitted (`lg`): solved from the box height at
                    // the chip's 15px physical minimum, ceiling 8, floor 1 — the 11px
                    // line box is what the floor protects (see `monthFitChipCount`; the
                    // library's 9px auto-size tier cannot outrank the `c2-month-grid`
                    // rule in globals.css). Everywhere else it comes from the data
                    // (`monthNaturalChips`): the busiest day's chip count, 1–4, so a
                    // quiet month's cells shrink to `52px + n × 24px` instead of
                    // reserving four empty slots (§1.8.2).
                    maxEventsPerDay={
                      monthFitActive ? (monthFitChips ?? MONTH_NATURAL_CHIP_COUNT) : monthNaturalChips
                    }
                    // Tags today's cell so the opening scroll can centre it (§1.8.2).
                    getDayProps={monthDayProps}
                    moreEventsProps={{
                      // On the fit-to-width zoom the 7 columns drop to ~45-51px on
                      // narrow phones; the library's "+ more" button has no nowrap /
                      // ellipsis (unlike the event chips), so a wrapped label bleeds
                      // into the week below. Pin it to a single line via the Styles
                      // API root (never `style` — the library spreads its absolute
                      // positioning inline and that would override it).
                      styles: {
                        moreEventsButton: {
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        },
                      },
                    }}
                    renderEvent={renderMyMonthEvent}
                    onEventClick={(event, e) => {
                      // Stand-ins have no real Google id yet — ignore taps on them.
                      if (isOptimisticStandIn(event as CalendarEvent)) return;
                      setDetailOriginRect(e.currentTarget.getBoundingClientRect());
                      setDetailEvent(event as unknown as CalendarEvent);
                    }}
                    onDayClick={(d, e) => openDayModal(d, e.currentTarget.getBoundingClientRect())}
                  />
                ) : isAgenda ? (
                  <div
                    ref={agendaTabSwipeRef}
                    style={{ touchAction: "pan-y", overflow: "hidden" }}
                    onPointerDown={resetSwipeSuppression}
                    onClickCapture={(event) => {
                      if (swipedRef.current) {
                        event.preventDefault();
                        event.stopPropagation();
                        swipedRef.current = false;
                      }
                    }}
                  >
                    {/* The day key restarts the directional slide-in on every day
                change; month edges get the reveal fade instead (slide dir is
                cleared for those). */}
                    <div
                      key={headerDate}
                      className={
                        agendaSlideDir === 1
                          ? "agenda-slide-next"
                          : agendaSlideDir === -1
                            ? "agenda-slide-prev"
                            : undefined
                      }
                    >
                      <AgendaView
                        rangeStart={headerDate}
                        rangeEnd={headerDate}
                        events={agendaTabEvents}
                        // The view root is an unstyled Box, so the shared boxed look of
                        // the other views comes from here. The nav row above already
                        // shows the day, so the AgendaView's own range and per-day date
                        // headers are hidden.
                        style={{
                          border: "1px solid var(--mantine-color-default-border)",
                          borderRadius: "var(--mantine-radius-md)",
                          overflow: "hidden",
                        }}
                        styles={{
                          agendaViewHeader: { display: "none" },
                          agendaViewDateHeader: { display: "none" },
                        }}
                        // The user's entries get the amber bar/tint + bold title
                        // (c2-my-agenda-event, globals.css); time order is kept.
                        renderEvent={renderMyAgendaEvent}
                        onEventClick={(event, e) => {
                          if (isOptimisticStandIn(event as CalendarEvent)) return;
                          setDetailOriginRect(e.currentTarget.getBoundingClientRect());
                          setDetailEvent(event as unknown as CalendarEvent);
                        }}
                      />
                    </div>
                  </div>
                ) : isGridWeek && week ? (
                  // Week (Grid): Mantine's conventional 7-day week grid with time on
                  // the vertical axis. It needs no department rows, so it renders
                  // above the empty-resource guard. `withHeader={false}` drops the
                  // library's own nav controls (the app's nav row drives the period)
                  // but keeps its weekday/day-number row and all-day section. The grid
                  // is viewport-bounded (`scrollAreaProps` below) so it scrolls
                  // internally with its day header + all-day row pinned at the top —
                  // unlike the other views, whose grids page-scroll with pinned strips
                  // rendered outside their scrollers. Its
                  // zoom is two-axis: the slot height always scales, and the day
                  // columns widen past the fit level (styles below) so events grow
                  // both ways and the grid pans horizontally.
                  <WeekView
                    date={date}
                    firstDayOfWeek={firstDayOfWeek(weekStartsOn)}
                    events={viewEvents}
                    startTime="00:00:00"
                    endTime="23:59:59"
                    intervalMinutes={60}
                    slotHeight={gridWeekSlotHeightValue}
                    withHeader={false}
                    withCurrentTimeIndicator
                    // Week containing today opens at the current time, other weeks at
                    // the week's first day 07:00 (mount-only, re-applied after each
                    // tab switch / date navigation remounts the grid via the skeleton).
                    startScrollTime={
                      week.includes(today) ? `${today} ${currentScrollTime}` : `${week[0]} 07:00:00`
                    }
                    // Stable hooks for the scrolled-only separation rule in
                    // globals.css (the library flags the day header with
                    // `data-scrolled` once the grid scrolls).
                    classNames={{
                      weekViewHeader: "c2-weekgrid-head",
                      weekViewAllDaySlots: "c2-weekgrid-allday",
                    }}
                    // Horizontal zoom: the day-header, all-day and column rows all
                    // take the same width multiplier (WEEK_GRID_COLUMN_WIDTH, driven
                    // by the shared ZOOM_VAR and animated by `animateZoom`), so they
                    // stay aligned while the grid overflows into the pan. At the fit
                    // level the width is 100% (the library's own layout), so nothing
                    // changes until zoomed in.
                    styles={{
                      // Sticky chrome ladder: regular events (3) < highlighted events
                      // (4 — the app's c2-my-event / c2-ext-event classes in
                      // globals.css) < hour labels (5) < all-day row (6) < day header
                      // (7). Everything above 3 exists because the library's
                      // timed-event root is 3 and the highlight classes are 4: the
                      // all-day row must clear the in-day chips (else they paint over
                      // it once the grid scrolls — it opens at the current time), and
                      // the pinned hour column must clear the highlighted chips.
                      weekViewHeader: {
                        width: WEEK_GRID_COLUMN_WIDTH,
                        zIndex: 7,
                        // At lg the scroller is lifted behind the chrome, so pin the
                        // day header just below it (the scroller's top is now the
                        // header offset, so `top: topChromeHeight` = chrome bottom).
                        // Below lg the library's `top: 0` stands.
                        top: isDesktop ? `${topChromeHeight}px` : undefined,
                      },
                      // Left label column pinned while panning (the columns overflow
                      // by default at the 2× fit zoom): the week-number corner, the
                      // "All day" label and the hour labels each stick to the
                      // scroller's left edge, opaque so the day columns scroll under.
                      weekViewCorner: {
                        position: "sticky",
                        left: 0,
                        zIndex: 1,
                        backgroundColor: "var(--mantine-color-body)",
                      },
                      // Pin the all-day row under the day header so both stay
                      // visible while the hour rows scroll. The header is
                      // `--week-view-week-day-height` tall with a -1px bottom margin.
                      // At lg both are offset below the lifted chrome (`top:
                      // topChromeHeight`).
                      weekViewAllDaySlots: {
                        width: WEEK_GRID_COLUMN_WIDTH,
                        position: "sticky",
                        top: isDesktop
                          ? `calc(${topChromeHeight}px + var(--week-view-week-day-height) - 1px)`
                          : "calc(var(--week-view-week-day-height) - 1px)",
                        zIndex: 6,
                        backgroundColor: "var(--mantine-color-body)",
                      },
                      // Above the all-day event chips (the library gives those
                      // z-index 2 inside the row's stacking context).
                      weekViewAllDaySlotsLabel: {
                        position: "sticky",
                        left: 0,
                        zIndex: 3,
                        backgroundColor: "var(--mantine-color-body)",
                        // When all-day events overflow the strip's two lanes the label
                        // is replaced by the inline "+N more" trigger overlay below;
                        // zero the font so the stock "All day" text can't show through.
                        fontSize: gridWeekAllDay.hidden.length > 0 ? 0 : undefined,
                      },
                      weekViewSlotLabels: {
                        position: "sticky",
                        left: 0,
                        // Above the highlighted event chips (the app's c2-my-event /
                        // c2-ext-event set z-index 4 in globals.css).
                        zIndex: 5,
                      },
                      // The library clips the inner (overflow: hidden), which traps
                      // the hour labels' sticky-left in a scrollport that never
                      // scrolls; releasing it lets them pin to the scroller.
                      weekViewInner: { width: WEEK_GRID_COLUMN_WIDTH, overflow: "visible" },
                    }}
                    // The merged viewport serves both the slot-height zoom re-anchor
                    // (layout effect above) and the drag/edge pan.
                    scrollAreaProps={gridWeekScrollAreaProps}
                    // External events get the purple ring (c2-ext-event), the user's
                    // own get the amber one (c2-my-event) — same pass-through root as
                    // the Month grid, plus the all-day overflow suppression (§1.7.1).
                    renderEvent={renderGridWeekEvent}
                    onEventClick={(event, e) => {
                      if (isOptimisticStandIn(event as CalendarEvent)) return;
                      setDetailOriginRect(e.currentTarget.getBoundingClientRect());
                      setDetailEvent(event as unknown as CalendarEvent);
                    }}
                  />
                ) : scheduleResources.resources.length === 0 ? (
                  <Paper withBorder radius="md">
                    {userFilterActive ? (
                      <EmptyState
                        icon={<IconUserOff size={18} />}
                        description="No active users match the Users filter."
                        actionLabel="Clear filters"
                        onAction={clearFilters}
                      />
                    ) : (
                      <EmptyState
                        icon={<IconUserOff size={18} />}
                        description="No users in the selected calendars yet. Assign users to a department (Admin Settings) or adjust the filters."
                        actionLabel="Adjust filters"
                        onAction={openFilter}
                      />
                    )}
                  </Paper>
                ) : isWeekV2 && week ? (
                  <WeekMatrixView
                    days={week}
                    resources={scheduleResources.resources}
                    groups={scheduleResources.groups}
                    events={viewEvents}
                    memberships={departmentMemberships}
                    today={today}
                    myRowId={currentUser}
                    renderResourceLabel={renderResourceLabel}
                    settledIds={justSettledIds}
                    // The matrix bleeds with the canvas, so its floating controls
                    // anchor to the padded `weekBoxRef` (not the matrix root) to stay
                    // fixed when zoomed in.
                    controlsAnchorRef={weekBoxRef}
                    onEventClick={(event, e) => {
                      if (isOptimisticStandIn(event)) return;
                      setDetailOriginRect(e.currentTarget.getBoundingClientRect());
                      setDetailEvent(event);
                    }}
                    onCellClick={(day, e) => {
                      if (!googleConfigured) {
                        return; // Same guard as the "New event" FAB.
                      }
                      openCreate(day, e.currentTarget.getBoundingClientRect());
                    }}
                    zoom={weekMatrixZoom}
                    onZoomIn={() => {
                      const next = stepZoom(weekMatrixZoom, 1);
                      setWeekMatrixZoom(next);
                      announce(`Zoom ${Math.round(next * 100)}%`);
                    }}
                    onZoomOut={() => {
                      const next = stepZoom(weekMatrixZoom, -1);
                      setWeekMatrixZoom(next);
                      announce(`Zoom ${Math.round(next * 100)}%`);
                    }}
                    onZoomChange={setWeekMatrixZoom}
                    chromeOffset={topChromeHeight}
                    bottomBarrierRef={isDesktop ? null : fabStackRef}
                  />
                ) : isWeek ? (
                  <ResourcesWeekView
                    date={date}
                    firstDayOfWeek={firstDayOfWeek(weekStartsOn)}
                    resources={scheduleResources.resources}
                    groups={scheduleResources.groups}
                    events={scheduleEvents}
                    startTime="00:00:00"
                    endTime="23:59:59"
                    intervalMinutes={60}
                    rowHeight={56}
                    withHeader={false}
                    withCurrentTimeIndicator
                    // Week containing today opens at the current time, other weeks at
                    // the week's first day 07:00 (mount-only effect, re-applied after
                    // each tab switch / date navigation remounts the grid via the
                    // skeleton).
                    startScrollDateTime={
                      week
                        ? week.includes(today)
                          ? `${today} ${currentScrollTime}`
                          : `${week[0]} 07:00:00`
                        : undefined
                    }
                    onEventClick={(event, e) => {
                      if (isOptimisticStandIn(event as CalendarEvent)) return;
                      setDetailOriginRect(e.currentTarget.getBoundingClientRect());
                      setDetailEvent(event as unknown as CalendarEvent);
                    }}
                    // The resource-label column width is not a typed ResourcesWeekView
                    // var, so it is set as a CSS variable on the root (cascades to the
                    // all-day sticky labels and the time-indicator offset the same way
                    // the Day view's typed var does). The hour-slot width is derived
                    // from the shared ZOOM_VAR (`--c2-zoom` / `--c2-zoom-anim`) and the
                    // `--c2-slot-base` published on the canvas wrapper, so it animates
                    // in step with the scroll; the pinned day-label strip + hour ruler
                    // re-measure it on change.
                    style={
                      {
                        "--resources-week-view-resource-label-width": scheduleLabelWidths.resource,
                        "--resources-week-view-slot-width": `calc(var(--c2-slot-base) * ${ZOOM_VAR})`,
                      } as CSSProperties
                    }
                    vars={() => ({
                      resourcesWeekView: {
                        "--resources-week-view-group-label-width": scheduleLabelWidths.group,
                      },
                    })}
                    styles={{
                      // Replaced by the pinned WeekDayLabelStrip above (Mantine's own
                      // labels center in each 1440px-wide day column, so they are
                      // effectively invisible on a phone). The strip must sit directly
                      // above the grid, so it lives outside the scroll area. The time
                      // labels are replaced the same way by the pinned TimeRulerStrip.
                      resourcesWeekViewDayLabelsRow: { display: "none" },
                      resourcesWeekViewTimeLabelsRow: { display: "none" },
                      resourcesWeekViewResourceLabel: {
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        paddingInline: 0,
                      },
                    }}
                    labels={{ resources: "" }}
                    // onScrollPositionChange feeds the pinned day-label strip and the
                    // ruler's translateX tracking; viewportRef syncs the ruler after
                    // mount/loads (see the layout effect above).
                    scrollAreaProps={weekScrollAreaProps}
                    // External events get the purple chip ring (pass-through otherwise,
                    // so timed and all-day bars keep their default rendering).
                    renderEvent={renderScheduleEvent}
                    renderResourceLabel={renderResourceLabel}
                    renderGroupLabel={renderGroupLabel}
                  />
                ) : (
                  <ResourcesDayView
                    date={date}
                    resources={scheduleResources.resources}
                    groups={scheduleResources.groups}
                    events={scheduleEvents}
                    startTime="00:00:00"
                    endTime="23:59:59"
                    intervalMinutes={60}
                    // Today opens at the current time; other days at the 07:00
                    // working-day default (re-applied on every mount, i.e. after each
                    // tab switch / date navigation remounts the grid via the skeleton).
                    startScrollTime={date === today ? currentScrollTime : "07:00:00"}
                    rowHeight={56}
                    withHeader={false}
                    withCurrentTimeIndicator
                    onEventClick={(event, e) => {
                      if (isOptimisticStandIn(event as CalendarEvent)) return;
                      setDetailOriginRect(e.currentTarget.getBoundingClientRect());
                      setDetailEvent(event as unknown as CalendarEvent);
                    }}
                    // Zoomed hour-slot width: derives from the shared ZOOM_VAR and the
                    // `--c2-slot-base` published on the canvas wrapper (default 80px at
                    // zoom 1); the pinned hour ruler re-measures it on change (layout
                    // effect below).
                    style={
                      {
                        "--resources-day-view-slot-width": `calc(var(--c2-slot-base) * ${ZOOM_VAR})`,
                      } as CSSProperties
                    }
                    vars={() => ({
                      resourcesDayView: {
                        "--resources-day-view-resource-label-width": scheduleLabelWidths.resource,
                        "--resources-day-view-group-label-width": scheduleLabelWidths.group,
                      },
                    })}
                    styles={{
                      // Replaced by the pinned TimeRulerStrip above (the library's own
                      // row is sticky only inside its ScrollArea viewport, which never
                      // scrolls vertically — the page does).
                      resourcesDayViewTimeLabelsRow: { display: "none" },
                      resourcesDayViewResourceLabel: {
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        paddingInline: 0,
                      },
                    }}
                    labels={{ resources: "" }}
                    // onScrollPositionChange feeds the ruler's translateX tracking;
                    // viewportRef syncs it after mount/loads (layout effect above).
                    scrollAreaProps={dayScrollAreaProps}
                    // All-day events render as full-width bars whose label would scroll
                    // out of view; the renderEvent hook re-renders only those and pins the
                    // title with position: sticky beside the sticky resource column.
                    // External events get c2-ext-slot-event on the root either way: the
                    // single root child is the chip in both shapes (the ScheduleEvent
                    // inner box for timed events, the all-day Box above), so the purple
                    // ring from globals.css lands on it.
                    renderEvent={(event, rootProps) => {
                      const payload = (event as unknown as CalendarEvent).payload;
                      const extra = [
                        payload.external === true && "c2-ext-slot-event",
                        isJustSettledRenderEvent(justSettledIds, event) && "c2-chip-settle",
                      ]
                        .filter(Boolean)
                        .join(" ");
                      const extClass =
                        extra.length > 0
                          ? `${rootProps.className ?? ""} ${extra}`.trim()
                          : rootProps.className;
                      const warmedRootProps = withDetailWarm(rootProps);
                      const isAllDay = Boolean(payload.allDay);
                      if (!isAllDay) {
                        return <UnstyledButton {...warmedRootProps} className={extClass} />;
                      }
                      const stickyLeft =
                        scheduleResources.groups !== undefined
                          ? "calc(var(--resources-day-view-group-label-width) + var(--resources-day-view-resource-label-width) + 4px)"
                          : "calc(var(--resources-day-view-resource-label-width) + 4px)";
                      return (
                        <UnstyledButton {...warmedRootProps} className={extClass}>
                          <Box
                            style={{
                              display: "flex",
                              alignItems: "center",
                              width: "100%",
                              height: "100%",
                              paddingInline: "4px",
                              backgroundColor: "var(--event-bg)",
                              color: "var(--event-color)",
                              borderRadius: "min(var(--event-radius), 50%)",
                              pointerEvents: "all",
                              userSelect: "none",
                            }}
                          >
                            <span
                              style={{
                                position: "sticky",
                                left: stickyLeft,
                                minWidth: 0,
                                maxWidth: "min(70vw, 100%)",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                                fontSize: "calc(0.75rem * var(--mantine-scale))",
                                fontWeight: "var(--mantine-font-weight-medium)",
                                lineHeight: 1,
                              }}
                            >
                              {event.title}
                            </span>
                          </Box>
                        </UnstyledButton>
                      );
                    }}
                    renderResourceLabel={renderResourceLabel}
                    renderGroupLabel={renderGroupLabel}
                  />
                )}
              </CrossfadeSwap>

              {/* Week (Grid) all-day overflow: the strip clips lanes past the
              second, so the rest are surfaced behind a "+N more" trigger that
              replaces the stock "All day" label in the sticky-left cell
              (docs/dashboard-views.md §1.7.1). The overlay sits outside the
              WeekView subtree, so its geometry mirrors the library defaults
              (--week-view-week-day-height / -slots-label-width /
              -all-day-slots-height) instead of inheriting those vars. */}
              {!gridLoading && isGridWeek && week && gridWeekAllDay.hidden.length > 0 && (
                <Box
                  style={{
                    position: "absolute",
                    top: "calc(3.625rem * var(--mantine-scale))",
                    left: 0,
                    width: "calc(5rem * var(--mantine-scale))",
                    height: "calc(3rem * var(--mantine-scale))",
                    display: "flex",
                    zIndex: 7,
                    pointerEvents: "none",
                  }}
                >
                  <MoreEvents
                    events={gridWeekAllDay.hidden}
                    moreEventsCount={gridWeekAllDay.hidden.length}
                    aria-label={`Show ${gridWeekAllDay.hidden.length} more all-day events`}
                    renderEvent={renderMyMonthEvent}
                    renderEventBody={(event) =>
                      `${dayjs(event.start).format("ddd, MMM D")} · ${event.title}`
                    }
                    popoverProps={{ position: "bottom-start", offset: 4 }}
                    styles={{
                      moreEventsButton: {
                        flex: "1 1 auto",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        whiteSpace: "nowrap",
                        fontSize: "calc(0.75rem * var(--mantine-scale))",
                        lineHeight: 1,
                        pointerEvents: "all",
                      },
                    }}
                    onEventClick={(event, e) => {
                      if (isOptimisticStandIn(event as CalendarEvent)) return;
                      setDetailOriginRect(e.currentTarget.getBoundingClientRect());
                      setDetailEvent(event as unknown as CalendarEvent);
                    }}
                  />
                </Box>
              )}
            </Box>
          </Box>
        </Box>

        {/* The floating control pill (below `lg` only): period label + circular
          filter/date/view/fullscreen buttons, bottom-right below the FAB
          cluster. See `mobilePill` above. */}
        {mobilePill}

        {/* Timeline navigation for the Day/Week (H) grids: the zoom in/out pair
          and the right pan arrow share one right-edge control cluster, with the
          left pan arrow edge-anchored on the left (see GridNavControls). Gated
          on the real grid, so a stale scroll state can't linger over the
          skeleton; the zoom pair renders even when the grid fits without
          overflowing. */}
        {!gridLoading &&
          scheduleResources.resources.length > 0 &&
          (isSchedule || (view === "week" && week !== null)) && (
            <GridNavControls
              anchorRef={weekBoxRef}
              layoutKey={`${isDesktop}:${topChromeHeight}:${bottomChromeHeight}`}
              bottomBarrierRef={isDesktop ? null : fabStackRef}
              canScrollLeft={schedulePan.canScrollLeft}
              canScrollRight={schedulePan.canScrollRight}
              onPan={schedulePan.panTo}
              zoom={zoom}
              onZoomIn={() => {
                const next = stepZoom(zoom, 1);
                setZoom(next);
                announce(`Zoom ${Math.round(next * 100)}%`);
              }}
              onZoomOut={() => {
                const next = stepZoom(zoom, -1);
                setZoom(next);
                announce(`Zoom ${Math.round(next * 100)}%`);
              }}
            />
          )}

        {/* Week (Grid) zoom: two independent pairs in the right-edge cluster —
          columns on top (floor at fit; pan arrows appear when it overflows),
          hour rows below. Its own remembered levels; the row pair is the
          `secondaryZoom` group. */}
        {!gridLoading && isGridWeek && week !== null && (
          <GridNavControls
            anchorRef={weekBoxRef}
            layoutKey={`${isDesktop}:${topChromeHeight}:${bottomChromeHeight}`}
            bottomBarrierRef={isDesktop ? null : fabStackRef}
            canScrollLeft={gridWeekPan.canScrollLeft}
            canScrollRight={gridWeekPan.canScrollRight}
            onPan={gridWeekPan.panTo}
            zoom={gridWeekColZoom}
            zoomMin={MIN_COLUMN_ZOOM}
            label="Columns"
            secondaryZoom={{
              value: gridWeekRowZoom,
              label: "Rows",
              onIn: () => {
                const next = stepZoom(gridWeekRowZoom, 1);
                setGridWeekRowZoom(next);
                announce(`Rows ${Math.round(next * 100)}%`);
              },
              onOut: () => {
                const next = stepZoom(gridWeekRowZoom, -1);
                setGridWeekRowZoom(next);
                announce(`Rows ${Math.round(next * 100)}%`);
              },
            }}
            onZoomIn={() => {
              const next = stepZoom(gridWeekColZoom, 1);
              setGridWeekColZoom(next);
              announce(`Columns ${Math.round(next * 100)}%`);
            }}
            onZoomOut={() => {
              const next = stepZoom(gridWeekColZoom, -1);
              setGridWeekColZoom(next);
              announce(`Columns ${Math.round(next * 100)}%`);
            }}
          />
        )}

        {/* Month-grid navigation: the same right-edge cluster (zoom in/out over
          the right pan arrow) plus the left pan arrow, driven by the month
          grid's own pan state (monthPan). The zoom pair always shows; the pan
          arrows appear only once a zoom level makes the grid overflow the
          viewport. Zooming out stops at 100% — the fit-to-width floor. */}
        {!gridLoading && view === "month" && (
          <GridNavControls
            anchorRef={weekBoxRef}
            layoutKey={`${isDesktop}:${topChromeHeight}:${bottomChromeHeight}`}
            bottomBarrierRef={isDesktop ? null : fabStackRef}
            canScrollLeft={monthPan.canScrollLeft}
            canScrollRight={monthPan.canScrollRight}
            onPan={monthPan.panTo}
            zoom={monthZoom}
            zoomMin={MIN_MONTH_ZOOM}
            zoomMax={MAX_MONTH_ZOOM}
            onZoomIn={() => {
              const next = stepMonthZoom(monthZoom, 1);
              setMonthZoom(next);
              announce(`Zoom ${Math.round(next * 100)}%`);
            }}
            onZoomOut={() => {
              const next = stepMonthZoom(monthZoom, -1);
              setMonthZoom(next);
              announce(`Zoom ${Math.round(next * 100)}%`);
            }}
          />
        )}

        {/* Floating fullscreen (immersive) toggle — anchored to the top-right of
          the calendar at lg+, beside the zoom/pan cluster. Below `lg` the
          control pill's inline FullscreenButton takes over (visibleFrom="lg"),
          so it is not gated on grid content like GridNavControls. In the
          compact desktop tier it also carries the A1 "Back to Today" circle
          stacked below it (that tier's nav row is full — the squircle fills it
          — so the jump docks into this top-right cluster; the wide tier anchors
          its pill immediately left of the date-nav chevrons instead). */}
        <FullscreenToggle
          anchorRef={weekBoxRef}
          chromeRef={tabsListRef}
          layoutKey={`${isDesktop}:${topChromeHeight}:${bottomChromeHeight}`}
          visibleFrom="lg"
          active={immersiveMode.active}
          onToggle={immersiveMode.active ? immersiveMode.exit : immersiveMode.enter}
          below={
            isCompactRow && offToday ? (
              <ActionIcon
                size={40}
                radius="50%"
                variant="default"
                className="c2-glass-btn c2-glass-btn--bordered"
                aria-label="Back to Today"
                title="Back to Today"
                onClick={() => goToday()}
                onPointerEnter={() => prefetchTodayContext(false)}
                onFocus={() => prefetchTodayContext(true)}
                onPointerDown={() => prefetchTodayContext(true)}
                onTouchStart={() => prefetchTodayContext(true)}
              >
                <IconCalendarClock size={18} />
              </ActionIcon>
            ) : null
          }
        />

        <MotionModal
          opened={agendaDate !== null}
          onClose={() => setAgendaDate(null)}
          title={
            agendaViewDate ? (
              <Group gap="xs" justify="center" w="100%">
                <Text fw={600} size="sm" style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                  {dayjs(agendaViewDate).format("dddd, MMMM D, YYYY")}
                </Text>
                <ActionIcon
                  variant="subtle"
                  size="sm"
                  aria-label="Previous day"
                  onClick={() => shiftAgendaDay(-1)}
                >
                  <IconChevronLeft size={16} />
                </ActionIcon>
                <ActionIcon
                  variant="subtle"
                  size="sm"
                  aria-label="Next day"
                  onClick={() => shiftAgendaDay(1)}
                >
                  <IconChevronRight size={16} />
                </ActionIcon>
              </Group>
            ) : (
              ""
            )
          }
          centered
          size={isNarrow ? "xs" : isDesktop ? "md" : "sm"}
          transitionProps={agendaTransitionProps}
          // One scrollport, not two. Mantine makes the dialog's content
          // (`[data-modal-content]`) an `overflow-y: auto` box capped at 90dvh;
          // the day list inside it is a second scroller. Capping that inner list
          // at 84dvh left header + button + padding overflowing the outer box on
          // virtually every desktop height, so both boxes scrolled and chained
          // into each other. Instead the dialog is a fixed flex column: the
          // header and the "New event" footer keep their height, the body takes
          // the remainder, and only the list scrolls. `minHeight: 0` on the body
          // and list is what lets the flex column shrink below their content
          // instead of overflowing.
          styles={{
            content: { display: "flex", flexDirection: "column", overflow: "hidden" },
            header: { flexShrink: 0 },
            body: {
              display: "flex",
              flexDirection: "column",
              flex: "1 1 auto",
              minHeight: 0,
              overflow: "hidden",
            },
          }}
        >
          {agendaViewDate && (
            <>
              <div
                ref={agendaSwipeRef}
                style={{
                  touchAction: "pan-y",
                  overflowY: "auto",
                  // The only scroller: desktop fills the dialog (the flex math
                  // above bounds it), phones keep the 56dvh cap because the
                  // floating chrome owns the bottom. On a very short viewport the
                  // flex column shrinks it below the cap rather than scrolling
                  // the dialog.
                  flex: "1 1 auto",
                  minHeight: 0,
                  maxHeight: isDesktop ? undefined : "56dvh",
                  overscrollBehavior: "contain",
                }}
                onPointerDown={resetSwipeSuppression}
                onClickCapture={(event) => {
                  if (swipedRef.current) {
                    event.preventDefault();
                    event.stopPropagation();
                    swipedRef.current = false;
                  }
                }}
              >
                {/* The day key restarts the directional slide-in animation on
                  every day change; on close the key stays put via
                  displayAgendaDate, so the shrink-out never replays it. */}
                <div
                  key={agendaViewDate}
                  className={
                    agendaSlideDir === 1
                      ? "agenda-slide-next"
                      : agendaSlideDir === -1
                        ? "agenda-slide-prev"
                        : undefined
                  }
                >
                  <AgendaView
                    rangeStart={agendaViewDate}
                    rangeEnd={agendaViewDate}
                    events={agendaModalEvents}
                    styles={{
                      agendaViewHeader: { display: "none" },
                      agendaViewDateHeader: { display: "none" },
                    }}
                    renderEvent={renderMyAgendaEvent}
                    onEventClick={(event, e) => {
                      if (isOptimisticStandIn(event as CalendarEvent)) return;
                      setDetailOriginRect(e.currentTarget.getBoundingClientRect());
                      setDetailEvent(event as unknown as CalendarEvent);
                    }}
                  />
                </div>
              </div>
              <Button
                w="100%"
                mt="sm"
                leftSection={<IconPlus size={20} />}
                disabled={!googleConfigured || offline}
                // Never squeezed by the scrolling list above it.
                style={{ flexShrink: 0 }}
                onClick={(e) => {
                  // Close the agenda and grow the event form out of the button,
                  // prefilled with the day being viewed.
                  const targetDate = agendaViewDate;
                  setAgendaDate(null);
                  openCreate(targetDate, e.currentTarget.getBoundingClientRect());
                }}
              >
                New event
              </Button>
            </>
          )}
        </MotionModal>

        {(detailEvent !== null || detailLinkPending || detailEverOpened) && (
          <EventDetail
            event={detailEvent}
            // A deep link opens the modal before its target resolves, so the skeleton
            // (EventDetail's `loading` body) is the first paint — the app's standard
            // "open now, fetch underneath" pattern.
            loading={detailLinkPending && detailEvent === null}
            onClose={() => {
              setDetailEvent(null);
              setDetailLinkPending(false);
              setPendingDetailLinkId(null);
              // Closing while the independent target read is still in flight must
              // not leave the one-shot param behind (it would reopen on a later
              // navigation). The settled-path strip normally handles this.
              if (initialDetailEventId) {
                detailParamClearedRef.current = true;
                router.replace(buildHref({ event: null, _eventCal: null }), { scroll: false });
              }
            }}
            onEdit={(event, originRect, editScope) => {
              setDetailEvent(null);
              requestFormStart({
                state: {
                  event,
                  templateEvent: null,
                  defaultDate: event.start.slice(0, 10),
                  scope: editScope ?? null,
                },
                originRect,
              });
            }}
            onDuplicate={(event, originRect) => {
              setDetailEvent(null);
              requestFormStart({
                state: {
                  event: null,
                  templateEvent: event,
                  defaultDate: event.start.slice(0, 10),
                },
                originRect,
              });
            }}
            onDeleted={() => {
              setDetailEvent(null);
              setAgendaDate(null);
              window.dispatchEvent(new CustomEvent(PINNED_EVENTS_CHANGED_EVENT));
              notifyEventsChanged();
              refreshAfterSave();
            }}
            onRegistrationChanged={() => {
              notifyEventsChanged();
              refreshAfterSave();
            }}
            onViewDeletedHistory={setDeletedHistory}
            onOptimistic={applyOptimistic}
            onOptimisticSettled={settleOptimistic}
            onOptimisticRollback={rollbackOptimistic}
            peopleNames={peopleNames}
            calendarNames={calendarNames}
            originRect={detailOriginRect}
            currentUserId={currentUser}
            isAdmin={isAdmin}
            myActiveDepartmentIds={myActiveDepartmentIds}
          />
        )}

        {/* Post-delete history trail (docs/ui-ux-improvements.md D6): the pill's
          "History" action arrives seconds after the details modal closed, so
          the trail modal is hosted at the view level. No `detailLink` — the
          copies are gone, so there is nothing to open in the calendar. */}
        <EventHistoryModal
          eventId={deletedHistory?.eventId ?? null}
          title={deletedHistory?.title}
          originRect={null}
          onClose={() => setDeletedHistory(null)}
        />

        <Modal.Root
          opened={formModalOpened}
          onClose={minimizeForm}
          closeOnEscape={!discardConfirmOpen}
          keepMounted
          keepMountedMode="display-none"
          centered
          // A fixed vertical gutter keeps the centered wizard's top/bottom gaps
          // equal (Mantine centers inside a `100dvh - 2*gutter` box). The wizard
          // body fills the box (WIZARD_BODY_HEIGHT_MOBILE) and caps at the same
          // `100dvh - 108px` ceiling on desktop (WIZARD_BODY_HEIGHT_DESKTOP), so
          // the gaps stay equal instead of collapsing to the bottom edge.
          yOffset="16px"
          size={
            isNarrow ? "xs" : isDesktopWide ? WIZARD_MODAL_WIDTH_PX.wide : isDesktop ? "md" : "sm"
          }
          // While minimized, the mounted modal root must drop out of the floating
          // control layer so the docked draft bar remains visible with the month
          // chevrons / Create / Quick-links FABs.
          zIndex={formMinimized ? 1 : 250}
          transitionProps={formTransitionProps}
        >
          <Modal.Overlay />
          <Modal.Content>
            <Modal.Header py={8}>
              <Modal.Title>
                {formState?.event
                  ? "Edit event"
                  : formState?.templateEvent
                    ? "Duplicate event"
                    : "New event"}
              </Modal.Title>
              <Group gap="xs" ml="auto">
                <Tooltip label="Minimize (Esc)" position="bottom">
                  <ActionIcon
                    variant="subtle"
                    color="gray"
                    size="xl"
                    aria-label="Minimize event form"
                    aria-keyshortcuts="Escape"
                    onClick={minimizeForm}
                  >
                    <IconChevronDown size={20} />
                  </ActionIcon>
                </Tooltip>
                {/* Custom X: Modal.CloseButton would route through onClose (which
                  minimizes), but this control must discard the draft — after
                  the shared confirmation. */}
                <Tooltip label="Discard draft" position="bottom">
                  <ActionIcon
                    variant="subtle"
                    color="gray"
                    size="xl"
                    aria-label="Discard draft"
                    onClick={requestDiscard}
                  >
                    <IconX size={20} />
                  </ActionIcon>
                </Tooltip>
              </Group>
            </Modal.Header>
            <Modal.Body>
              <CrossfadeSwap
                loading={formIsOpen && !eventFormReady}
                minHoldMs={MIN_SKELETON_HOLD_MS}
                mode="overlay"
                animateHeight
                skeleton={<EventFormSkeleton />}
              >
                {formState ? (
                  <EventForm
                    key={
                      formState.event
                        ? `${formState.event.id}-${formState.scope ?? "none"}`
                        : formState.templateEvent
                          ? `dup-${formState.templateEvent.id}`
                          : `new-${formState.defaultDate}`
                    }
                    event={formState.event}
                    templateEvent={formState.templateEvent}
                    defaultDate={formState.defaultDate}
                    scope={formState.scope ?? null}
                    onSubmittingChange={setFormSubmitting}
                    hidden={formMinimized}
                    eventTypes={eventTypes}
                    eventTypeGroups={eventTypeGroups}
                    eventTitleRecipe={eventTitleRecipe}
                    viewEventTitleRecipe={viewEventTitleRecipe}
                    viewLabel={activeView.name}
                    wizardStepIndicator={wizardStepIndicator}
                    currentUser={currentUser}
                    isAdmin={isAdmin}
                    inviteeDepartments={inviteeDepartments}
                    inviteeUsers={inviteeUsers}
                    onOptimistic={applyOptimistic}
                    onOptimisticSettled={settleOptimistic}
                    onOptimisticRollback={rollbackOptimistic}
                    onViewSaved={openSavedEventDetail}
                    onOpenInCalendar={openClashEventInCalendar}
                    optimisticHome={optimisticHome}
                    onDone={() => {
                      closeForm();
                      window.dispatchEvent(new CustomEvent(PINNED_EVENTS_CHANGED_EVENT));
                      notifyEventsChanged();
                      refreshAfterSave();
                    }}
                  />
                ) : null}
              </CrossfadeSwap>
            </Modal.Body>
          </Modal.Content>
        </Modal.Root>

        {/* The standalone minimized-draft bar is the desktop (`lg`+) dock — there is
          no mobile FAB row there to dock the chip into. Below `lg` the draft always
          docks inside the FAB row (see the chip below). */}
        {formState && formMinimized && isDesktop && (
          <EventDraftBar
            kind={draftKind}
            title={draftTitle}
            bottomOffset={floatingBaseOffset}
            onResume={restoreForm}
            onDiscard={requestDiscard}
            resumeRef={resumeDraftRef}
          />
        )}

        <MotionModal
          opened={discardConfirmOpen}
          onClose={cancelDiscard}
          title={pendingFormStart ? "Discard draft and continue?" : "Discard draft?"}
          centered
          size="sm"
          withCloseButton={false}
          zIndex={400}
        >
          <Text size="sm">
            {pendingFormStart
              ? "Starting another event will discard your current draft. This cannot be undone."
              : "Your unsaved event details will be lost. This cannot be undone."}
          </Text>
          <Group justify="flex-end" mt="md">
            <Button variant="default" onClick={cancelDiscard}>
              Keep editing
            </Button>
            <Button color="red" onClick={confirmDiscard}>
              {pendingFormStart ? "Discard and continue" : "Discard draft"}
            </Button>
          </Group>
        </MotionModal>

        {(pickerOpened || pickerEverOpened) && (
          <DateSelectorModal
            opened={pickerOpened}
            kind={view === "month" ? "month" : isWeek ? "week" : "day"}
            date={view === "month" ? month : isAgenda ? headerDate : date}
            onPick={view === "month" ? pickMonth : isAgenda ? applyAgendaDay : pickDate}
            onToday={goToday}
            onClose={closePicker}
            originRect={pickerOriginRect}
            weekStartsOn={weekStartsOn}
          />
        )}

        {filterEverOpened && (
          <FilterModal
            opened={filterOpened}
            onClose={closeFilter}
            title="Filters"
            groups={filterGroups}
            values={filterValues}
            textFilter={{
              label: "Event name",
              value: selectedText ?? "",
              placeholder: "Filter by event name…",
            }}
            onApply={handleApplyFilters}
            originRect={filterOriginRect}
          />
        )}

        {/* Shared-view link: the recipient reviews the decoded definition and
          adds an independent copy. Closing strips the one-shot `?share=`
          param; adding navigates to the new tab (which strips it too). */}
        {shareEverOpened && (
          <ShareImportDialog
            opened={shareImportOpen}
            token={shareToken}
            onClose={() => {
              setDismissedShareToken(shareToken);
              router.replace(buildHref({ share: null }), { scroll: false });
            }}
            onAdded={(tab) => {
              setDismissedShareToken(shareToken);
              switchTab(tab, { force: true });
            }}
          />
        )}

        {/* Quick "Add view" dialog: opened by the strip's + and by the
          Manage-views modal's Add-view button (kind picker + name). Only shown
          when the account owns stored views (canManageViews). */}
        {canManageViews && (
          <MotionModal
            opened={createOpened}
            onClose={closeCreateView}
            title="Add view"
            centered
            transitionProps={{
              transition: "pop",
              duration: motion.duration.popover,
              timingFunction: motion.easing.out,
            }}
          >
            <Stack>
              <FocusTrap.InitialFocus />
              <div>
                <Text fw={600} size="sm" mb={6}>
                  View type
                </Text>
                <ViewTypePicker value={createKind} onSelect={pickCreateKind} variant="thumbnail" />
              </div>
              <TextInput
                label="Name"
                value={createName}
                maxLength={40}
                error={createError ?? undefined}
                onChange={(event) => {
                  setCreateName(event.currentTarget.value);
                  setCreateError(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void submitCreateView();
                  }
                }}
              />
              <Group justify="flex-end">
                <Button variant="default" onClick={closeCreateView}>
                  Cancel
                </Button>
                <Button
                  onClick={() => void submitCreateView()}
                  loading={creating}
                  loaderProps={BUTTON_LOADER_PROPS}
                  disabled={createName.trim().length === 0}
                >
                  Add view
                </Button>
              </Group>
            </Stack>
          </MotionModal>
        )}

        {/* Mobile-only: at lg the "New event" / "Quick links" buttons in the nav
          row replace these FABs, and the row is always mounted below `lg` (the
          Affix carries `hiddenFrom="lg"`) so its measured width never goes stale
          while the wizard modal is open — it just sits behind the modal overlay.
          The row floats right-anchored above the control pill: the **Today** circle (A1 —
          rendered only while today is off-screen; the row's right anchor means
          adding it never shifts the other controls), then the period-step
          chevrons `[< | >]` pill left, then the fully saturated amber
          Quick-links **circle** (`c2-glass-fab--accent-solid`) when the org has
          links, and the fully saturated New-event **circle**
          (`c2-glass-fab--brand-solid` — the same solid brand blue as the lg
          nav-row button) parked on the right. Every control is a 56px circle
          (the chevron pill hugs its 56px circles, so the whole row is one height).
          When the wizard is minimized the draft docks as a chip on the row's left,
          flexing into whatever space the fixed controls leave — the chevrons,
          Quick links and New-event circle stay reachable, and on phones too narrow
          for even the 44px icon chip the New-event circle gives way to it. The row
          is pinned edge-to-edge so that leftover space is measurable, and the
          wrapper itself is tap-through (`pointer-events: none`) with the controls
          re-enabling it, so the empty stretch of the row never swallows taps on the
          grid beneath. */}
        {!isDesktop && (
          <FloatingToolbar hiddenFrom="lg" bottomOffset={fabBottomOffset} leftOffset={16}>
            <Box
              ref={fabStackRef}
              className={`c2-chrome-hide-able${chromeHidden ? " c2-chrome-hidden" : ""}`}
              style={{
                display: "flex",
                flex: 1,
                minWidth: 0,
                gap: "var(--mantine-spacing-xs)",
                alignItems: "center",
                justifyContent: "flex-end",
                pointerEvents: "none",
              }}
            >
              {formState && formMinimized && (
                <EventDraftChip
                  kind={draftKind}
                  title={draftTitle}
                  compact={chipCompact}
                  detail={chipDetail}
                  discard={chipDiscard}
                  onResume={restoreForm}
                  onDiscard={requestDiscard}
                  resumeRef={resumeDraftRef}
                />
              )}
              <Box
                ref={fabControlsRef}
                style={{
                  display: "flex",
                  gap: "var(--mantine-spacing-xs)",
                  alignItems: "center",
                  flexShrink: 0,
                  pointerEvents: "auto",
                }}
              >
                {offToday && (
                  <ActionIcon
                    size={56}
                    radius="50%"
                    variant="default"
                    className="c2-glass-btn c2-glass-btn--bordered"
                    aria-label="Back to Today"
                    title="Back to Today"
                    onClick={() => goToday()}
                    onPointerEnter={() => prefetchTodayContext(false)}
                    onFocus={() => prefetchTodayContext(true)}
                    onPointerDown={() => prefetchTodayContext(true)}
                    onTouchStart={() => prefetchTodayContext(true)}
                  >
                    <IconCalendarClock size={24} />
                  </ActionIcon>
                )}
                <Box
                  className="c2-glass-surface c2-period-pill"
                  style={{ display: "flex", alignItems: "center" }}
                >
                  <Group align="center" gap={0} wrap="nowrap">
                    <ActionIcon
                      size={56}
                      radius="50%"
                      variant="transparent"
                      aria-label={periodStepLabel("Previous")}
                      onClick={() => navigatePeriod(-1)}
                      onPointerEnter={() => prefetchPeriod(-1, false)}
                      onFocus={() => prefetchPeriod(-1, true)}
                      onPointerDown={() => prefetchPeriod(-1, true)}
                      onTouchStart={() => prefetchPeriod(-1, true)}
                    >
                      <IconChevronLeft size={24} />
                    </ActionIcon>
                    <Box
                      aria-hidden
                      style={{
                        width: 1,
                        height: 18,
                        background: "var(--mantine-color-default-border)",
                      }}
                    />
                    <ActionIcon
                      size={56}
                      radius="50%"
                      variant="transparent"
                      aria-label={periodStepLabel("Next")}
                      onClick={() => navigatePeriod(1)}
                      onPointerEnter={() => prefetchPeriod(1, false)}
                      onFocus={() => prefetchPeriod(1, true)}
                      onPointerDown={() => prefetchPeriod(1, true)}
                      onTouchStart={() => prefetchPeriod(1, true)}
                    >
                      <IconChevronRight size={24} />
                    </ActionIcon>
                  </Group>
                </Box>
                {/* Quick links: the same menu the lg nav row launches, moved here
                  as an amber circle beside the New-event circle (the pill it used
                  to occupy now carries the fullscreen toggle). */}
                {quickLinks.length > 0 && (
                  <QuickLinksMenu
                    links={quickLinks}
                    position="top-end"
                    trigger={
                      <Button
                        className="c2-fab-link c2-glass-btn c2-glass-fab--accent-solid"
                        aria-label="Quick links"
                        radius="50%"
                        w={56}
                        h={56}
                      >
                        <IconLink size={24} />
                      </Button>
                    }
                  />
                )}
              </Box>
              {/* The New-event circle is a sibling of the measured controls box so the
                swap decision never measures the row mid-swap. On very narrow phones it
                yields its slot to the docked draft chip, which already carries the
                create/resume affordance. */}
              {!createYielded && (
                <Button
                  className="c2-fab-create c2-glass-btn c2-glass-fab--brand-solid"
                  aria-label="New event"
                  radius="50%"
                  w={56}
                  h={56}
                  {...warmOnIntent(warmWizardChunk)}
                  onClick={(e) =>
                    openCreate(
                      isAgenda ? headerDate : today,
                      e.currentTarget.getBoundingClientRect(),
                    )
                  }
                  disabled={!googleConfigured || offline}
                  style={{ flexShrink: 0, pointerEvents: "auto" }}
                >
                  <IconPlus size={24} />
                </Button>
              )}
            </Box>
          </FloatingToolbar>
        )}
      </Stack>
    </ViewActionsProvider>
  );
}

/**
 * Memoized so `DashboardScreen` re-renders that don't change the view's props
 * (warm-cache bookkeeping, background flags) don't reconcile this large tree.
 * Live fields the view needs that change without props (`isNavigating`) flow
 * through `DashboardDataContext` and still update it.
 */
export const DashboardView = memo(DashboardViewImpl);
