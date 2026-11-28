/**
 * The decisions half of the `/api/v1` parity registry: every `"use server"`
 * export that is **not** a capability, and why.
 *
 * `capabilities.ts` says what the surface offers. This file says what it
 * deliberately does not, which is the other half of the same guarantee: the
 * parity test can only be strict about the action someone adds next week if
 * every action that exists today has been given a status. Three statuses, and
 * they mean genuinely different things:
 *
 * - {@link DEFERRED_ACTION} — the UI can do it; a later slice will expose it.
 * - {@link EXCLUDED_ACTION} — the UI can do it; `/api/v1` never will. The
 *   reason is recorded so the decision is not re-litigated by the next reader.
 * - {@link NOT_AN_ACTION} — not a capability at all, just a helper that
 *   happens to live in a `"use server"` module.
 *
 * Data only, exactly like the registry it was split from: no imports, no
 * functions, no `Response`, so the parity test can read this file with the same
 * compiler-API walk it applies to the action modules.
 */

/**
 * An action the UI can perform that `/api/v1` does **not** expose yet, with the
 * slice that will cover it.
 *
 * This list is not a TODO list someone is meant to feel bad about — it is the
 * reason the drift test can be strict. Every action in the app is accounted
 * for, so a newly added one forces a decision instead of quietly becoming a
 * gap in the guarantee.
 */
export interface DeferredAction {
  module: string;
  export: string;
  uiRoute: string;
  /** The later slice that covers it, e.g. `"2 — settings"`. */
  slice: string;
  note: string;
}

/** Slice 2: settings, templates, dashboard views, quick links, webhooks, parade email, user prefs, audit purge, metrics. */
export const DEFERRED_ACTION = [
  {
    module: "src/lib/audit/actions.ts",
    export: "purgeAuditLogs",
    uiRoute: "/settings/audit-log",
    slice: "2 — audit log",
    note: "A destructive retention control; exposing it invites a test run to erase the evidence it just produced.",
  },
  {
    module: "src/lib/dashboardViews/actions.ts",
    export: "createDashboardView",
    uiRoute: "/dashboard",
    slice: "2 — dashboard views",
    note: "Per-account tab CRUD; no fixture reset exists yet, so scripted tab churn would leak between runs.",
  },
  {
    module: "src/lib/dashboardViews/actions.ts",
    export: "renameDashboardView",
    uiRoute: "/dashboard",
    slice: "2 — dashboard views",
    note: "See createDashboardView.",
  },
  {
    module: "src/lib/dashboardViews/actions.ts",
    export: "changeDashboardViewKind",
    uiRoute: "/dashboard",
    slice: "2 — dashboard views",
    note: "See createDashboardView.",
  },
  {
    module: "src/lib/dashboardViews/actions.ts",
    export: "saveDashboardViewFilters",
    uiRoute: "/dashboard",
    slice: "2 — dashboard views",
    note: "Filter sets are per-account; a test needs its own tab first.",
  },
  {
    module: "src/lib/dashboardViews/actions.ts",
    export: "deleteDashboardView",
    uiRoute: "/dashboard",
    slice: "2 — dashboard views",
    note: "See createDashboardView.",
  },
  {
    module: "src/lib/dashboardViews/actions.ts",
    export: "reorderDashboardViews",
    uiRoute: "/dashboard",
    slice: "2 — dashboard views",
    note: "See createDashboardView.",
  },
  {
    module: "src/lib/dashboardViews/shareActions.ts",
    export: "createDashboardViewShareLink",
    uiRoute: "/dashboard",
    slice: "2 — dashboard views",
    note: "Mints an HMAC-signed link; the share surface is a slice-2 design question, not an omission.",
  },
  {
    module: "src/lib/dashboardViews/shareActions.ts",
    export: "inspectSharedDashboardView",
    uiRoute: "/dashboard",
    slice: "2 — dashboard views",
    note: "See createDashboardViewShareLink.",
  },
  {
    module: "src/lib/dashboardViews/shareActions.ts",
    export: "addSharedDashboardView",
    uiRoute: "/dashboard",
    slice: "2 — dashboard views",
    note: "See createDashboardViewShareLink.",
  },
  {
    module: "src/lib/events/clashActions.ts",
    export: "checkEventClashes",
    uiRoute: "/dashboard",
    slice: "2 — clashes",
    note: "Advisory pre-submit read; it re-resolves the candidate through the wizard's own write context.",
  },
  {
    module: "src/lib/events/clashActions.ts",
    export: "checkUserClashes",
    uiRoute: "/double-booking",
    slice: "2 — clashes",
    note: "The Double Booking page's scan.",
  },
  {
    module: "src/lib/events/clashActions.ts",
    export: "getClashEventDetail",
    uiRoute: "/double-booking",
    slice: "2 — clashes",
    note: "Detail read for a clash row.",
  },
  {
    module: "src/lib/events/clashActions.ts",
    export: "getWizardClashEventDetail",
    uiRoute: "/dashboard",
    slice: "2 — clashes",
    note: "Detail read for a not-yet-saved wizard candidate.",
  },
  {
    module: "src/lib/events/historyActions.ts",
    export: "getEventHistory",
    uiRoute: "/my-events",
    slice: "2 — event history",
    note: "Reads the audit rows, so its window is bounded by the retention setting a test may itself change.",
  },
  {
    module: "src/lib/events/myEventsActions.ts",
    export: "getMyEventsPage",
    uiRoute: "/my-events",
    slice: "2 — event history",
    note: "Paged, filtered union read; wants its own slice with the history surface.",
  },
  {
    module: "src/lib/events/pinned.ts",
    export: "fetchPinnedEvents",
    uiRoute: "/dashboard",
    slice: "2 — pinned events",
    note: "Already served by the perf-tuned internal `/api/pinned`; promoting it means deciding whether that route becomes a contract.",
  },
  {
    module: "src/lib/events/recentLocations.ts",
    export: "fetchRecentLocations",
    uiRoute: "/dashboard",
    slice: "2 — wizard helpers",
    note: "Wizard autocomplete convenience, not a capability a test asserts on.",
  },
  {
    module: "src/lib/events/search.ts",
    export: "searchEvents",
    uiRoute: "/dashboard",
    slice: "2 — event search",
    note: "Reads every department calendar over several months; needs the same bounded-window discipline the events list got.",
  },
  {
    module: "src/lib/events/searchHistoryActions.ts",
    export: "getSearchHistory",
    uiRoute: "/dashboard",
    slice: "2 — event search",
    note: "Per-account device-ish preference; slice 2.",
  },
  {
    module: "src/lib/events/searchHistoryActions.ts",
    export: "recordSearchHistory",
    uiRoute: "/dashboard",
    slice: "2 — event search",
    note: "See getSearchHistory.",
  },
  {
    module: "src/lib/events/searchHistoryActions.ts",
    export: "removeSearchHistory",
    uiRoute: "/dashboard",
    slice: "2 — event search",
    note: "See getSearchHistory.",
  },
  {
    module: "src/lib/events/participantNotify/actions.ts",
    export: "getParticipantPushSettings",
    uiRoute: "/dashboard",
    slice: "2 — notifications",
    note: "Web Push registration is browser-bound; an HTTP route could not exercise it meaningfully.",
  },
  {
    module: "src/lib/events/participantNotify/actions.ts",
    export: "setEventInvitePush",
    uiRoute: "/dashboard",
    slice: "2 — notifications",
    note: "See getParticipantPushSettings.",
  },
  {
    module: "src/lib/events/participantNotify/actions.ts",
    export: "syncPushSubscription",
    uiRoute: "/dashboard",
    slice: "2 — notifications",
    note: "See getParticipantPushSettings.",
  },
  {
    module: "src/lib/events/participantNotify/actions.ts",
    export: "unsyncPushSubscription",
    uiRoute: "/dashboard",
    slice: "2 — notifications",
    note: "See getParticipantPushSettings.",
  },
  {
    module: "src/lib/events/participantNotify/actions.ts",
    export: "sendTestPush",
    uiRoute: "/dashboard",
    slice: "2 — notifications",
    note: "Sends to a real device; a test suite must not.",
  },
  {
    module: "src/lib/kah/statusActions.ts",
    export: "checkKahBreaches",
    uiRoute: "/kah-status",
    slice: "2 — KAH status",
    note: "The nav badge's derived scan over a 6-month window; a read of a computation, not a capability.",
  },
  {
    module: "src/lib/kah/statusActions.ts",
    export: "getKahStatusView",
    uiRoute: "/kah-status",
    slice: "2 — KAH status",
    note: "The page's own view model. Slice 1 exposes the group data it is built from.",
  },
  {
    module: "src/lib/kah/statusActions.ts",
    export: "getKahBreachEventDetail",
    uiRoute: "/kah-status",
    slice: "2 — KAH status",
    note: "Detail read for a breach row.",
  },
  {
    module: "src/lib/parade-email/actions.ts",
    export: "saveParadeEmailSettings",
    uiRoute: "/settings/parade-email",
    slice: "2 — parade email",
    note: "Settings surface; slice 2.",
  },
  {
    module: "src/lib/parade-email/actions.ts",
    export: "sendParadeStateEmailTest",
    uiRoute: "/settings/parade-email",
    slice: "2 — parade email",
    note: "Sends a real email. Exposing it needs a guard against a test suite mailing the org.",
  },
  {
    module: "src/lib/quickLinks/actions.ts",
    export: "createQuickLink",
    uiRoute: "/settings/quick-links",
    slice: "2 — quick links",
    note: "Settings surface; slice 2.",
  },
  {
    module: "src/lib/quickLinks/actions.ts",
    export: "updateQuickLink",
    uiRoute: "/settings/quick-links",
    slice: "2 — quick links",
    note: "See createQuickLink.",
  },
  {
    module: "src/lib/quickLinks/actions.ts",
    export: "deleteQuickLink",
    uiRoute: "/settings/quick-links",
    slice: "2 — quick links",
    note: "See createQuickLink.",
  },
  {
    module: "src/lib/quickLinks/actions.ts",
    export: "moveQuickLink",
    uiRoute: "/settings/quick-links",
    slice: "2 — quick links",
    note: "See createQuickLink.",
  },
  {
    module: "src/lib/quickLinks/actions.ts",
    export: "reorderQuickLinks",
    uiRoute: "/settings/quick-links",
    slice: "2 — quick links",
    note: "See createQuickLink.",
  },
  {
    module: "src/lib/settings/actions.ts",
    export: "updateKeyword",
    uiRoute: "/settings/security",
    slice: "2 — settings",
    note: "Changes how staff log in; a test that writes it can lock out the run that wrote it.",
  },
  {
    module: "src/lib/settings/actions.ts",
    export: "updateNameTemplate",
    uiRoute: "/settings/templates",
    slice: "2 — settings",
    note: "Settings surface; slice 2.",
  },
  {
    module: "src/lib/settings/actions.ts",
    export: "updateEventTitleRecipe",
    uiRoute: "/settings/templates",
    slice: "2 — settings",
    note: "Settings surface; slice 2.",
  },
  {
    module: "src/lib/settings/actions.ts",
    export: "updateEventTitleTemplateAssignments",
    uiRoute: "/settings/templates",
    slice: "2 — settings",
    note: "Settings surface; slice 2.",
  },
  {
    module: "src/lib/settings/actions.ts",
    export: "updateAuditLogRetention",
    uiRoute: "/settings/general",
    slice: "2 — settings",
    note: "Retention drives what My Events and the history modal can still show.",
  },
  {
    module: "src/lib/settings/actions.ts",
    export: "updateBanner",
    uiRoute: "/settings/banner",
    slice: "2 — settings",
    note: "Settings surface; slice 2.",
  },
  {
    module: "src/lib/settings/actions.ts",
    export: "updateFeatureFlags",
    uiRoute: "/settings/feature-flags",
    slice: "2 — settings",
    note: "Org-wide presentation switches; a test flipping one changes every other test's UI.",
  },
  {
    module: "src/lib/settings/actions.ts",
    export: "updateKahNotifications",
    uiRoute: "/settings/kah-groups",
    slice: "2 — settings",
    note: "KAH email templates; slice 2.",
  },
  {
    module: "src/lib/settings/actions.ts",
    export: "createEventTitleTemplate",
    uiRoute: "/settings/templates",
    slice: "2 — settings",
    note: "Settings surface; slice 2.",
  },
  {
    module: "src/lib/settings/actions.ts",
    export: "updateEventTitleTemplateById",
    uiRoute: "/settings/templates",
    slice: "2 — settings",
    note: "Settings surface; slice 2.",
  },
  {
    module: "src/lib/settings/actions.ts",
    export: "deleteEventTitleTemplate",
    uiRoute: "/settings/templates",
    slice: "2 — settings",
    note: "Settings surface; slice 2.",
  },
  {
    module: "src/lib/settings/actions.ts",
    export: "duplicateEventTitleTemplate",
    uiRoute: "/settings/templates",
    slice: "2 — settings",
    note: "Settings surface; slice 2.",
  },
  {
    module: "src/lib/settings/actions.ts",
    export: "purgeCalendarCache",
    uiRoute: "/settings/general",
    slice: "2 — settings",
    note: "Purging the events cache is a manual recovery control; automating it would hide cache bugs from the tests meant to catch them.",
  },
  {
    module: "src/lib/userPrefs/actions.ts",
    export: "saveParadeFilters",
    uiRoute: "/parade-state",
    slice: "2 — user preferences",
    note: "Per-account preference; slice 2.",
  },
  {
    module: "src/lib/userPrefs/actions.ts",
    export: "getWeekStart",
    uiRoute: "/dashboard",
    slice: "2 — user preferences",
    note: "Per-account preference; slice 2.",
  },
  {
    module: "src/lib/userPrefs/actions.ts",
    export: "setWeekStart",
    uiRoute: "/dashboard",
    slice: "2 — user preferences",
    note: "Per-account preference; slice 2.",
  },
  {
    module: "src/lib/webhooks/actions.ts",
    export: "createWebhook",
    uiRoute: "/settings/webhooks",
    slice: "2 — webhooks",
    note: "Registering a webhook makes the app POST to an arbitrary URL on every event write; a test suite needs a sink before this is safe.",
  },
  {
    module: "src/lib/webhooks/actions.ts",
    export: "updateWebhook",
    uiRoute: "/settings/webhooks",
    slice: "2 — webhooks",
    note: "See createWebhook.",
  },
  {
    module: "src/lib/webhooks/actions.ts",
    export: "deleteWebhook",
    uiRoute: "/settings/webhooks",
    slice: "2 — webhooks",
    note: "See createWebhook.",
  },
  {
    module: "src/app/(protected)/settings/metrics/actions.ts",
    export: "runSnapshotNowAction",
    uiRoute: "/settings/metrics",
    slice: "2 — metrics",
    note: "Resource ledger maintenance; slice 2.",
  },
  {
    module: "src/app/(protected)/settings/metrics/actions.ts",
    export: "saveMetricsSettings",
    uiRoute: "/settings/metrics",
    slice: "2 — metrics",
    note: "Resource ledger maintenance; slice 2.",
  },
] as const satisfies readonly DeferredAction[];

/**
 * An action the UI can perform that `/api/v1` will **never** expose, with the
 * reason. Different from {@link DEFERRED_ACTION}: this is a decision, not a
 * queue position.
 */
export interface ExcludedAction {
  module: string;
  export: string;
  uiRoute: string;
  reason: string;
}

export const EXCLUDED_ACTION = [
  {
    module: "src/lib/loginActions.ts",
    export: "resolveLogin",
    uiRoute: "/login",
    reason:
      "A client hint that decides which login flow to show. Authentication already has an HTTP surface — NextAuth's own `/api/auth/*` — which the test harness drives directly; a second route to the same probe would be a second thing to keep honest.",
  },
  {
    module: "src/lib/parade-email/actions.ts",
    export: "maybeDispatchParadeEmail",
    uiRoute: "/parade-state",
    reason:
      "The lazy in-app tick the protected shell fires on activity. It is not something a user does, and a route that forces a send would let one test claim the day's unique row and silently suppress the real one.",
  },
] as const satisfies readonly ExcludedAction[];

/**
 * An export of a `"use server"` module that is not a user-facing action at all:
 * a cache helper or an internal read another route handler happens to call. The
 * precedent for a route handler importing one is `src/app/api/pinned/route.ts`.
 */
export interface NonActionExport {
  module: string;
  export: string;
  reason: string;
}

export const NOT_AN_ACTION = [
  {
    module: "src/lib/events/pinned.ts",
    export: "invalidatePinnedCache",
    reason: "Cache invalidation helper, called by the event mutations.",
  },
] as const satisfies readonly NonActionExport[];
