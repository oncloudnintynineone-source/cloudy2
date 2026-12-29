/**
 * Server-side builder for the dashboard snapshot.
 *
 * This is the resolution the Calendar page used to run inline in `page.tsx`:
 * session + remembered device state + stored tabs/filters + the month/range
 * event read, reduced to a serializable snapshot. The route now renders a thin
 * client shell and this builder is invoked by the `/api/dashboard/load` route
 * handler so the client can revalidate in the background while showing the last
 * on-device snapshot (docs/pwa-offline.md).
 *
 * The resolution is split into a shared config pass (`resolveDashboardConfig` —
 * calendars, event types, users, settings, tabs, filter validators) and a
 * per-tab projection (`projectTab` / the preload builder). `buildDashboardData`
 * resolves one tab (the active read); `buildDashboardPreload` warms the active
 * tab's adjacent months, and only resolves every tab when an explicit
 * `scope: "all"` rollback is requested.
 */

import { cookies } from "next/headers";
import type { Session } from "next-auth";

import { listEventTypes, listEventTypeGroups } from "@/lib/eventTypes/queries";
import { formatInstantToNaive } from "@/lib/events/datetime";
import {
  listCalendars,
  projectRangeEvents,
  readCalendarRange,
  type CalendarRangeData,
} from "@/lib/events/queries";
import {
  displayTitleOptions,
  resolveDisplayTitles,
  type DisplayTitleEventType,
  type DisplayTitleUser,
} from "@/lib/events/eventTitleDisplay";
import { filterEventsByText } from "@/lib/events/textFilter";
import { filterUserOptionIds } from "@/lib/filters/filterUserOptions";
import { googleCalendarConfigured } from "@/lib/google";
import { listQuickLinks } from "@/lib/quickLinks/queries";
import { listUsers } from "@/lib/roster/queries";
import { formatFullName } from "@/lib/settings/formatName";
import {
  getSettings,
  listEventTitleTemplates,
  type EventTitleTemplateView,
  type SettingsView,
} from "@/lib/settings/queries";
import { desktopChromeFlag, LOCKED_VARIANTS, resolveFlagValue } from "@/lib/settings/featureFlags";
import { UI_STATE_COOKIE, decodeUiState } from "@/lib/ui/uiState";
import { getUserPreferences } from "@/lib/userPrefs/queries";
import { getDashboardViews } from "@/lib/dashboardViews/queries";
import {
  emptyTabFilters,
  resolveActiveTab,
  resolveTabFilters,
  type DashboardTabFilters,
  type DashboardViewKind,
  type DashboardViewTab,
  type ResolvedTabFilters,
} from "@/lib/dashboardViews/views";
import {
  dashboardRequestKey,
  preloadAnchors,
  requiredMonths,
  type DashboardSharedConfig,
  type DashboardSnapshot,
  type DashboardSnapshotContext,
  type DashboardTabDelta,
} from "./snapshot";

const MONTH_PATTERN = /^\d{4}-\d{2}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// The break-glass admin session has no `users` row (id "admin"), so it has no
// stored views; it renders this static single Month view, and the UI hides all
// view management. Same fallback for any account whose stored views somehow
// failed to seed.
const STATIC_DEFAULT_TAB: DashboardViewTab = {
  id: "default",
  kind: "month",
  name: "Month",
  sortOrder: 0,
  filters: emptyTabFilters(),
};

export interface BuildDashboardDataInput {
  view: string | null;
  month: string | null;
  date: string | null;
  /** Bypass the events cache freshness window and block on fresh Google reads. */
  force: boolean;
  /**
   * Preload mode: return only the active tab's adjacent-anchor contexts
   * (previous month + `PRELOAD_MONTHS_AHEAD` forward). Sent after a tab switch,
   * when the mount warm ran for the previously active tab and its neighbours
   * (docs/pwa-offline.md §1.18).
   */
  adjacentOnly?: boolean;
}

export interface BuiltDashboardData {
  /** The shared config half; the caller assembles it with `delta` (or
   *  suppresses it when the client already holds this exact shared config). */
  shared: DashboardSharedConfig;
  delta: DashboardTabDelta;
  month: string;
  date: string;
  viewId: string;
  requestKey: string;
}

/** The resolved anchor period (URL-first, then cookie, then today). */
interface DashboardPeriod {
  month: string;
  date: string;
}

type NavState = NonNullable<ReturnType<typeof decodeUiState>>["dashboard"];
type DisplayOptions = Parameters<typeof resolveDisplayTitles>[1];

/**
 * The filter-independent resolution shared by every tab: the snapshot fields
 * all tabs render identically, plus the lookups/validators needed to project
 * any one tab. Built once per request so the per-tab work is pure projection.
 */
interface DashboardConfig {
  /** The snapshot fields every tab shares. */
  shared: DashboardSharedConfig;
  /** The user's tabs in strip order (also the preload target set). */
  tabs: DashboardViewTab[];
  nav: NavState;
  calendarIds: string[];
  defaultCalendars: string[];
  typeNames: string[];
  settings: SettingsView;
  eventTitleTemplates: EventTitleTemplateView[];
  templateMapForDisplay: Map<string, DashboardSnapshot["viewEventTitleRecipe"]>;
  assignments: Record<string, string>;
  usersById: Map<string, DisplayTitleUser>;
  eventTypesByName: Map<string, DisplayTitleEventType>;
  calendarsById: Map<string, string>;
  /** Active roster grouped by department id — the user filter's membership map. */
  membershipsByDepartment: ReadonlyMap<string, string[]>;
  /** Resolve a tab's stored filter overrides against live data. */
  resolveSelectedFilters: (tab: DashboardViewTab) => ResolvedTabFilters;
  /** The resource rows a tab's selected calendars produce. */
  scheduleUsersFor: (selectedCalendars: string[]) => DashboardSnapshot["scheduleUsers"];
  /**
   * The Users-filter options: the active roster (independent of the tab's
   * Calendars filter) + self + the tab's currently applied picks.
   */
  filterUsersFor: (selectedUserIds: string[]) => DashboardSnapshot["filterUsers"];
  /** The title recipe assigned to a tab's kind (falls back to the master). */
  viewRecipeFor: (kind: DashboardViewKind) => DashboardSnapshot["viewEventTitleRecipe"];
  /** The display-title options for a tab's kind. */
  displayOptionsFor: (kind: DashboardViewKind) => DisplayOptions;
}

function currentMonth(): string {
  return formatInstantToNaive(new Date()).slice(0, 7);
}

/**
 * Read every filter-independent piece a dashboard render needs. The
 * user-independent reads (calendars, event types/groups, users, settings,
 * templates, quick links) are React-`cache()`d per request **and** served from a
 * shared 60s in-memory TTL (`src/lib/configCache.ts`), so the config pass and
 * the range read reuse one DB read each — and the separate
 * `/api/dashboard/preload` read (which can't share React's per-request cache)
 * doesn't re-query them.
 */
async function resolveDashboardConfig(session: Session): Promise<DashboardConfig> {
  const isAdmin = session.user.role === "admin";

  // One batched pass: the tab/cookie reads run alongside the
  // calendars/types/users/settings reads instead of before them, so the small
  // connection pool (max 3) is never left idle between round trips. The
  // signed-in user's own department is derived from the already-fetched user
  // list (a separate `getUserDepartmentId` query would be a redundant round
  // trip on every config pass).
  const [
    storedTabs,
    userPrefs,
    cookieStore,
    calendars,
    eventTypes,
    eventTypeGroups,
    allUsers,
    settings,
    quickLinks,
    eventTitleTemplates,
  ] = await Promise.all([
    getDashboardViews(session.user.id),
    getUserPreferences(session.user.id),
    cookies(),
    listCalendars(),
    listEventTypes(),
    listEventTypeGroups(),
    listUsers(),
    getSettings(),
    listQuickLinks(),
    listEventTitleTemplates(),
  ]);

  // Admins default to every calendar; a regular user defaults to their own
  // department (null when unassigned).
  const ownDepartmentId = isAdmin
    ? null
    : (allUsers.find((user) => user.id === session.user.id)?.department?.id ?? null);

  const canManageViews = storedTabs.length > 0;
  const tabs = storedTabs.length > 0 ? storedTabs : [STATIC_DEFAULT_TAB];

  // Per-device "where you are" state: where the URL is silent, the last
  // rendered date/month anchor applies, so a cold open (or F5) lands where the
  // user left off. URL params always win.
  const cookieState = decodeUiState(cookieStore.get(UI_STATE_COOKIE)?.value);
  const nav = cookieState?.dashboard;

  const calendarIds = calendars.map((calendar) => calendar.id);
  const departmentParentById = new Map(
    calendars.map((calendar) => [calendar.id, calendar.parentId ?? null]),
  );

  const defaultCalendars = isAdmin ? calendarIds : ownDepartmentId ? [ownDepartmentId] : [];

  const typeNames = eventTypes.map((type) => type.name);
  const eventTypeOptions = eventTypes.map((type) => ({
    name: type.name,
    shortname: type.shortname,
    groupId: type.groupId,
    timeOptions: type.timeOptions,
    allowedLocations: type.allowedLocations,
    showRemarks: type.showRemarks,
    showInvitees: type.showInvitees,
    showLocation: type.showLocation,
    color: type.color,
  }));
  const eventTypeGroupOptions = eventTypeGroups.map((group) => ({
    id: group.id,
    name: group.name,
    sortOrder: group.sortOrder,
    collapsible: group.collapsible,
  }));
  const allUserIds = allUsers.map((user) => user.id);
  const filterContext = {
    calendarIds,
    userIds: allUserIds,
    typeNames,
    defaultCalendars,
  };

  const defaultFilters: DashboardTabFilters = {
    cal: defaultCalendars,
    users: [],
    types: [],
    text: null,
  };

  const activeUsers = allUsers.filter((user) => user.status === "active");
  const pickerUsers = activeUsers;

  const scheduleUsersFor = (selectedCalendars: string[]) =>
    activeUsers
      .filter((user) => user.department && selectedCalendars.includes(user.department.id))
      .map((user) => ({
        id: user.id,
        name: user.name,
        shortname: user.shortname,
        departmentId: user.department ? user.department.id : null,
      }));

  const allActiveUsers = activeUsers.map((user) => ({
    id: user.id,
    name: user.name,
    shortname: user.shortname,
    departmentId: user.department ? user.department.id : null,
  }));

  // Active roster grouped by department — lets the Users filter match an event
  // tagged on a department against every active member (the same occupancy
  // model the schedule rows and clash check use).
  const membershipsByDepartment = new Map<string, string[]>();
  for (const user of allActiveUsers) {
    if (!user.departmentId) {
      continue;
    }
    const list = membershipsByDepartment.get(user.departmentId);
    if (list) {
      list.push(user.id);
    } else {
      membershipsByDepartment.set(user.departmentId, [user.id]);
    }
  }

  const inviteeUsers = pickerUsers.map((user) => ({
    id: user.id,
    name: user.name,
    shortname: user.shortname,
    departmentName: user.department?.name ?? null,
    departmentSort: user.department?.sortOrder ?? null,
    departmentId: user.department?.id ?? null,
    departmentParentId: user.department?.id
      ? (departmentParentById.get(user.department.id) ?? null)
      : null,
    displayName: formatFullName(
      { name: user.name, departmentName: user.department?.name ?? null },
      settings.nameTemplate,
    ),
  }));

  // Filter-dialog user options. Deliberately the whole active roster, not just
  // the selected calendars' users: an option list that shrinks with the
  // Calendars filter silently changes what the Users filter means (a pick drops
  // out of the list, or "all listed users selected" is normalised to no filter),
  // which read as the filter turning itself off. The applied picks are kept so a
  // stored pick can never become an invisible, unremovable option.
  const filterUsersFor = (selectedUserIds: string[]) => {
    const filterUserIds = filterUserOptionIds({
      users: allUsers,
      rowUserIds: activeUsers.map((user) => user.id),
      currentUserId: session.user.id,
      keepUserIds: selectedUserIds,
    });
    return allUsers
      .filter((user) => filterUserIds.includes(user.id))
      .map((user) => ({
        id: user.id,
        name: user.name,
        departmentName: user.department?.name ?? null,
        departmentSort: user.department?.sortOrder ?? null,
        departmentId: user.department?.id ?? null,
        departmentParentId: user.department?.id
          ? (departmentParentById.get(user.department.id) ?? null)
          : null,
      }));
  };

  const inviteeDepartments = calendars.map((calendar) => ({
    id: calendar.id,
    name: calendar.name,
    sortOrder: calendar.sortOrder,
    parentId: calendar.parentId,
  }));

  const peopleNames: Record<string, string> = Object.fromEntries(
    pickerUsers.map((user) => [
      user.id,
      formatFullName(
        { name: user.name, departmentName: user.department?.name ?? null },
        settings.nameTemplate,
      ),
    ]),
  );
  const calendarNames: Record<string, string> = Object.fromEntries(
    calendars.map((calendar) => [calendar.id, calendar.name]),
  );

  const templateMapForDisplay = new Map(eventTitleTemplates.map((t) => [t.id, t.recipe] as const));
  const assignments = settings.eventTitleTemplateAssignments as Record<string, string>;
  const viewRecipeFor = (kind: DashboardViewKind) => {
    const assignedRecipe = assignments[kind]
      ? templateMapForDisplay.get(assignments[kind])
      : undefined;
    return assignedRecipe ?? settings.eventTitleRecipe;
  };

  const usersById = new Map(
    allUsers.map((u) => [
      u.id,
      {
        id: u.id,
        name: u.name,
        shortname: u.shortname,
        departmentName: u.department?.name ?? null,
      },
    ]),
  );
  const eventTypesByName = new Map(
    eventTypes.map((t) => [t.name, { name: t.name, shortname: t.shortname }]),
  );
  const calendarsById = new Map(calendars.map((c) => [c.id, c.name]));
  const displayOptionsFor = (kind: DashboardViewKind): DisplayOptions =>
    displayTitleOptions(kind, {
      nameTemplate: settings.nameTemplate,
      masterRecipe: settings.eventTitleRecipe,
      assignments,
      templates: eventTitleTemplates.map((t) => ({ id: t.id, label: t.label, recipe: t.recipe })),
      usersById,
      eventTypesByName,
      calendarsById,
    });

  const shared: DashboardSharedConfig = {
    tabs,
    canManageViews,
    calendars: calendars.map((calendar) => ({
      id: calendar.id,
      name: calendar.name,
      sortOrder: calendar.sortOrder,
      parentId: calendar.parentId,
    })),
    eventTypes: eventTypeOptions,
    eventTypeGroups: eventTypeGroupOptions,
    eventTitleRecipe: settings.eventTitleRecipe,
    googleConfigured: googleCalendarConfigured(),
    reorderDrag: LOCKED_VARIANTS.reorderDrag,
    wizardStepIndicator: LOCKED_VARIANTS.wizardStepIndicator,
    // Resolved here (not in the client) so the desktop row shape is decided
    // server-side with the rest of the shared config and paints with it.
    desktopChrome: resolveFlagValue(desktopChromeFlag, settings.featureFlags.desktopChrome),
    weekStartsOn: userPrefs?.weekStart ?? "monday",
    quickLinks: quickLinks
      .filter((link) => link.enabled)
      .map((link) => ({
        id: link.id,
        label: link.label,
        url: link.url,
        icon: link.icon,
        color: link.color,
      })),
    defaultFilters,
    currentUser: session.user.id,
    isAdmin,
    allActiveUsers,
    inviteeDepartments,
    inviteeUsers,
    peopleNames,
    calendarNames,
    currentUserName: session.user.name ?? "",
  };

  const resolveSelectedFilters = (tab: DashboardViewTab): ResolvedTabFilters =>
    resolveTabFilters(tab.filters, filterContext);

  return {
    shared,
    tabs,
    nav,
    calendarIds,
    defaultCalendars,
    typeNames,
    settings,
    eventTitleTemplates,
    templateMapForDisplay,
    assignments,
    usersById,
    eventTypesByName,
    calendarsById,
    membershipsByDepartment,
    resolveSelectedFilters,
    scheduleUsersFor,
    filterUsersFor,
    viewRecipeFor,
    displayOptionsFor,
  };
}

/** Resolve the anchor month/date (URL-first, then cookie, then today). */
function resolvePeriod(
  config: DashboardConfig,
  activeKind: DashboardViewKind,
  input: BuildDashboardDataInput,
): DashboardPeriod {
  const nav = config.nav;
  const urlDate = input.date && DATE_PATTERN.test(input.date) ? input.date : null;
  const cookieDate = typeof nav?.date === "string" && DATE_PATTERN.test(nav.date) ? nav.date : null;
  const dateParam = urlDate ?? (activeKind === "month" ? null : cookieDate);

  const urlMonth = input.month && MONTH_PATTERN.test(input.month) ? input.month : null;
  const cookieMonth =
    typeof nav?.month === "string" && MONTH_PATTERN.test(nav.month) ? nav.month : null;
  const month =
    dateParam !== null ? dateParam.slice(0, 7) : (urlMonth ?? cookieMonth ?? currentMonth());
  const date = dateParam ?? formatInstantToNaive(new Date()).slice(0, 10);
  return { month, date };
}

/** Project one tab's events + variable snapshot fields from a shared range read. */
function projectTab(
  config: DashboardConfig,
  tab: DashboardViewTab,
  period: DashboardPeriod,
  rangeData: CalendarRangeData,
): { delta: DashboardTabDelta; context: DashboardSnapshotContext } {
  const filters = config.resolveSelectedFilters(tab);
  const projected = projectRangeEvents(
    rangeData,
    { typeFilter: filters.types, userFilter: filters.users },
    filters.cal,
    config.membershipsByDepartment,
  );
  const titled = resolveDisplayTitles(projected, config.displayOptionsFor(tab.kind));
  // Name filtering runs after the title recipe so it matches what the user
  // sees, falling back to the original typed name (payload.rawTitle).
  const events = filterEventsByText(titled, filters.text);
  const months = requiredMonths(tab.kind, period.month, period.date, config.shared.weekStartsOn);

  const delta: DashboardTabDelta = {
    activeView: tab,
    events,
    selectedCalendarIds: filters.cal,
    selectedTypes: filters.types,
    selectedUserIds: filters.users,
    selectedText: filters.text,
    viewEventTitleRecipe: config.viewRecipeFor(tab.kind),
    scheduleUsers: config.scheduleUsersFor(filters.cal),
    filterUsers: config.filterUsersFor(filters.users),
  };
  const context: DashboardSnapshotContext = {
    month: period.month,
    date: period.date,
    viewId: tab.id,
    requestKey: dashboardRequestKey({ viewId: tab.id, months }),
  };
  return { delta, context };
}

/** Resolve the URL `?view=` to a tab, falling back to the first tab in order. */
function resolveRequestedTab(config: DashboardConfig, input: BuildDashboardDataInput) {
  const urlView = input.view && input.view.length > 0 ? input.view : null;
  return resolveActiveTab(urlView, null, config.tabs) ?? STATIC_DEFAULT_TAB;
}

export async function buildDashboardData(
  input: BuildDashboardDataInput,
  session: Session,
): Promise<BuiltDashboardData> {
  const config = await resolveDashboardConfig(session);
  const activeTab = resolveRequestedTab(config, input);
  const period = resolvePeriod(config, activeTab.kind, input);
  const selectedCalendars = config.resolveSelectedFilters(activeTab).cal;

  // The months this view actually needs (Month grid: 2-3; Week: 1-2 at a
  // boundary; Day/Agenda: one). Shared with the client's fetch signature so an
  // in-month day move never triggers a server read.
  const rangeMonths = requiredMonths(
    activeTab.kind,
    period.month,
    period.date,
    config.shared.weekStartsOn,
  );
  const rangeData = await readCalendarRange({
    months: rangeMonths,
    calendarIds: selectedCalendars,
    force: input.force,
  });
  const { delta, context } = projectTab(config, activeTab, period, rangeData);

  return {
    shared: config.shared,
    delta,
    month: period.month,
    date: period.date,
    viewId: activeTab.id,
    requestKey: context.requestKey,
  };
}

export interface BuiltDashboardPreload {
  /** The snapshot fields every preloaded record shares. */
  shared: DashboardSharedConfig;
  /**
   * One entry per warmed context: the active tab for each adjacent anchor
   * (`"active"` scope), or the current anchor for every tab plus the active
   * tab's neighbours (`"all"` scope). Each entry carries its own context
   * (month/date/requestKey) and variable snapshot fields.
   */
  records: { context: DashboardSnapshotContext; delta: DashboardTabDelta }[];
}

/**
 * Which contexts a preload pass warms:
 *
 * - `"active"` (default): only the **active tab's** adjacent anchors — one
 *   month back and `PRELOAD_MONTHS_AHEAD` forward — so a month step paints
 *   from the warm cache. Every other tab is loaded on demand (tap) or on
 *   intent (hover/focus/press, `prefetchContextOnIntent`), so a tab the user
 *   never reaches for ships no payload at all. This is the Neon-egress default
 *   (docs/neon-usage.md).
 * - `"all"`: the legacy eager pass — every tab at the current anchor plus the
 *   active tab's neighbours. It ships the union of every tab's calendars ×
 *   months on every launch, so it is only reachable by an explicit request
 *   (a one-line client rollback if the lazy default ever misbehaves).
 */
export type DashboardPreloadScope = "active" | "all";

/**
 * Resolve the warmed contexts off a single cache read per anchor set, so the
 * client can paint a month navigation (and, in `"all"` scope, a tab switch)
 * with no server round-trip (docs/pwa-offline.md). The config pass is shared,
 * the calendars/months are unioned per read, and each record's events are
 * projected from the raw read. Never forces a Google refresh — it warms what
 * the active context already read plus the genuinely cold future months for
 * the active tab.
 */
export async function buildDashboardPreload(
  input: BuildDashboardDataInput,
  session: Session,
  scope: DashboardPreloadScope = "active",
): Promise<BuiltDashboardPreload> {
  const config = await resolveDashboardConfig(session);
  const activeTab = resolveRequestedTab(config, input);
  const period = resolvePeriod(config, activeTab.kind, input);

  // Adjacent anchors (one month back, `PRELOAD_MONTHS_AHEAD` forward) warm only
  // the active tab, so their read is scoped to that tab's calendars — not every
  // tab's — keeping the extra Google/DB work bounded to what the user is
  // actually looking at. The previous month is included so stepping back paints
  // from the warm cache (the directional cross-slide,
  // docs/loading-transitions.md §1.14.1).
  const adjacentAnchors = preloadAnchors(period).filter((anchor) => anchor.month !== period.month);
  const activeCalendars = config.resolveSelectedFilters(activeTab).cal;
  const adjacentMonths = [
    ...new Set(
      adjacentAnchors.flatMap((anchor) =>
        requiredMonths(activeTab.kind, anchor.month, anchor.date, config.shared.weekStartsOn),
      ),
    ),
  ];

  // Active scope (docs/pwa-offline.md §1.18): warm the active tab's neighbours
  // only. The same branch serves an `adjacentOnly` request, which the client
  // sends after a tab switch (the previously active tab's neighbours no longer
  // matter — the newly active tab's do).
  if (input.adjacentOnly || scope === "active") {
    const adjacentRange =
      adjacentMonths.length > 0 && activeCalendars.length > 0
        ? await readCalendarRange({ months: adjacentMonths, calendarIds: activeCalendars })
        : null;
    const records: BuiltDashboardPreload["records"] = [];
    if (adjacentRange) {
      for (const anchor of adjacentAnchors) {
        const months = requiredMonths(
          activeTab.kind,
          anchor.month,
          anchor.date,
          config.shared.weekStartsOn,
        );
        const { delta, context } = projectTab(config, activeTab, anchor, {
          ...adjacentRange,
          months,
        });
        records.push({ context, delta });
      }
    }
    return { shared: config.shared, records };
  }

  const resolved = config.tabs.map((tab) => ({
    tab,
    filters: config.resolveSelectedFilters(tab),
  }));
  const unionCalendars = [...new Set(resolved.flatMap((entry) => entry.filters.cal))];
  const unionMonths = [
    ...new Set(
      resolved.flatMap((entry) =>
        requiredMonths(entry.tab.kind, period.month, period.date, config.shared.weekStartsOn),
      ),
    ),
  ];

  const [currentRange, adjacentRange] = await Promise.all([
    readCalendarRange({ months: unionMonths, calendarIds: unionCalendars }),
    adjacentMonths.length > 0 && activeCalendars.length > 0
      ? readCalendarRange({ months: adjacentMonths, calendarIds: activeCalendars })
      : Promise.resolve(null),
  ]);

  const records = resolved.map((entry) => {
    const { delta, context } = projectTab(config, entry.tab, period, currentRange);
    return { context, delta };
  });

  if (adjacentRange) {
    for (const anchor of adjacentAnchors) {
      const months = requiredMonths(
        activeTab.kind,
        anchor.month,
        anchor.date,
        config.shared.weekStartsOn,
      );
      // Restrict the projection to this anchor's own months so an adjacent-month
      // snapshot carries only the events its grid renders, not the whole union.
      const { delta, context } = projectTab(config, activeTab, anchor, {
        ...adjacentRange,
        months,
      });
      records.push({ context, delta });
    }
  }

  return { shared: config.shared, records };
}
