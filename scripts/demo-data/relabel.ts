/**
 * The relabel pass — renames what the seeder wrote, in place, over `/api/v1`.
 *
 * The dataset was generated before anyone looked at it through the app, and it
 * read like a fixture: departments called `Demo Ops · North · Shift A`, people
 * called `D042`, and events titled `Range · D042` — the generator's own word
 * separator wearing a name. This pass rewrites those rows into the vocabulary
 * `plan.ts` produces now (a Singapore combined-arms formation HQ: `J3`, `TANWM`,
 * `Range Coord`) without deleting anything, because the whole point of the run
 * was a dataset that stays.
 *
 * **Nothing here deletes.** Every write is the settings page's own save — the
 * same `PUT` the admin dialog sends, with the rest of the row echoed back,
 * because none of these endpoints has a partial update. A rename that went wrong
 * is corrected by renaming again: the journal keys each row by id and stores the
 * name it was given, which is what makes a rerun a no-op. It does **not** keep
 * the old name — the pre-rename vocabulary survives only in `plan.ts`'s history
 * and in the printed log of the run that made them.
 *
 * The order of the phases is load-bearing, in five places:
 *
 * 1. Departments before users — a user row carries its department id, and the
 *    manifest is keyed by name.
 * 2. Event-type **groups** before event types, so a type's `groupId` still
 *    resolves when the type is re-saved.
 * 3. Event types, then a wait, then the migration. `runMigrationChunk` resolves
 *    the target type through `cachedConfig`, whose invalidation clears only the
 *    instance that served the rename; a chunk landing on a warm neighbour would
 *    resolve the **old** name and write it back into every note it touched.
 * 4. The migration before the event titles, so a summary the migration
 *    re-renders is built from notes it has already rewritten.
 * 5. Users before events — the events phase signs in as the organizer, and finds
 *    the phone through the manifest's (renamed) shortnames.
 * 6. Orphans last. They are the copies the inventory never recorded — a create
 *    that retried a Google write which had in fact landed — so they are found by
 *    walking the calendars and subtracting everything the events phase just
 *    handled. Run before it, they would include rows that phase was about to fix.
 *
 * ```
 * pnpm demo:relabel                    # dry run: prints every rename, sends nothing
 * pnpm demo:relabel -- --yes           # apply
 * pnpm demo:relabel -- --yes --limit 3 # apply, but only three event copies
 * pnpm demo:relabel -- --yes --only orphans
 * ```
 *
 * A rerun is safe and needs no flag: the journal is keyed by row id, so a row this
 * pass already wrote is skipped, and a row whose intended name has changed since is
 * written again.
 */

// First, and not by taste: it puts API_BASE_URL in the environment before the
// harness reads it. See scripts/demo-data/target.ts.
import "./target";

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { BASE_URL } from "../../tests/api/helpers";
import {
  ApiFailure,
  DemoApi,
  describeTarget,
  loadManifest,
  mapPool,
  saveManifest,
  type Manifest,
  type ManifestEvent,
} from "./api";
import {
  DEFAULTS,
  formatError,
  heading,
  localVersion,
  log,
  retryUntil,
  servedVersion,
  sleep,
  todayInSingapore,
} from "./cli";
import { buildPlan, type DemoPlan, type EventPlan, type Scale } from "./plan";

// ---------------------------------------------------------------------------
// What the previous generator wrote
// ---------------------------------------------------------------------------

/**
 * The names `plan.ts` emitted before the re-theme, in the order it emitted them.
 *
 * They are a fact about the **environment**, not about the code: the rows below
 * are what is sitting in the target's database, and the only way to find them is
 * to know what the old generator called things. Each list is index-aligned with
 * the matching part of the rebuilt plan, so the new half of every pair is read
 * from `plan.ts` rather than typed twice — if the generator's vocabulary moves
 * again, this file follows it instead of drifting.
 *
 * A live row whose name is in neither half is reported and left alone; guessing
 * at a name is how a rename pass turns one odd row into a wrong one.
 */
const OLD_DEPARTMENTS = [
  "Demo Ops",
  "Demo Logistics",
  "Demo Signals",
  "Demo Medical",
  "Demo Transport",
  "Demo Training",
  "Demo Quartermaster",
  "Demo Records",
  "Demo Ops · North",
  "Demo Ops · South",
  "Demo Logistics · North",
  "Demo Logistics · South",
  "Demo Signals · North",
  "Demo Signals · South",
  "Demo Medical · North",
  "Demo Medical · South",
  "Demo Transport · North",
  "Demo Transport · South",
  "Demo Training · North",
  "Demo Training · South",
  "Demo Ops · North · Shift A",
  "Demo Ops · South · Shift B",
  "Demo Logistics · North · Shift C",
  "Demo Logistics · South · Shift D",
  "Demo Signals · North · Shift E",
];

const OLD_EVENT_TYPES: [string, string][] = [
  ["Demo Annual Leave", "DAL"],
  ["Demo In-Camp Duty", "DICD"],
  ["Demo Course", "DCRS"],
  ["Demo Half-Day Pass", "DHDP"],
  ["Demo Overseas Attachment", "DOA"],
  ["Demo Field Work", "DFW"],
  ["Demo Parade Square", "DPS"],
  ["Demo Standing Notice", "DSN"],
  ["Demo Broadcast", "DBCA"],
  ["Demo Public Notice", "DPN"],
  ["Demo Movement Order", "DMO"],
  ["Demo Residential Course", "DRC"],
  ["Demo Sports Half-Day", "DSHD"],
  ["Demo Open Registration", "DREG"],
];

const OLD_EVENT_TYPE_GROUPS = ["Demo · Leave", "Demo · Duty", "Demo · Training", "Demo · Admin"];

const OLD_KAH_GROUPS = ["Demo KAH A", "Demo KAH B", "Demo KAH C"];

/** The old shortname for the Nth generated user. */
function oldUserShortname(index: number): string {
  return `D${String(index + 1).padStart(3, "0")}`;
}

/**
 * Rows that predate the seeder — hand-made during earlier browser passes, and
 * folded into the same theme rather than left as the five obvious leftovers.
 * `HR` is deliberately absent: it is already a plausible department code.
 */
const LEGACY_DEPARTMENTS: [string, string][] = [
  ["Dep1", "J2"],
  ["Dep2", "J5"],
  ["Engineering", "ENG"],
];
const LEGACY_EVENT_TYPE_GROUPS: [string, string][] = [["Group 1", "Notices"]];
const LEGACY_KAH_GROUPS: [string, string][] = [["Test", "HQ KAH"]];
/**
 * shortname → [new shortname, new name]. Phones and emails are never touched.
 *
 * `User 1` … `User 5` are the rows the first browser passes clicked around
 * with. They are folded into the theme rather than left as the obvious five, and
 * their surnames are deliberately outside the twenty `plan.ts` draws from, so
 * these shortnames cannot collide with a generated one.
 */
const LEGACY_USERS: [string, [string, string]][] = [
  ["U1", ["HOCCY", "Ho Cheong Yew"]],
  ["U2", ["WEEBC", "Wee Beng Chuan"]],
  ["U3", ["LOHMF", "Loh Mei Foong"]],
  ["U4", ["FOOKS", "Foo Kim Seng"]],
  ["U5", ["QUEKL", "Quek Li Na"]],
];

/**
 * The window the event-type migration scans. The manifest's copies run
 * 2026-06-01 → 2027-04-27; this is the settings modal's own default span, and it
 * is wide on purpose — a migration that stops short leaves notes that name a
 * type nobody has renamed.
 */
const MIGRATION_FROM = "2026-06-01";
const MIGRATION_TO = "2027-12-31";

/** How long the reference caches are allowed to stay stale before the migration. */
const CACHE_TTL_MS = 65_000;

// ---------------------------------------------------------------------------
// Live rows, as the surface projects them
// ---------------------------------------------------------------------------

interface LiveDepartment {
  id: string;
  name: string;
  color: string | null;
  parentId: string | null;
  sortOrder: number;
}

interface LiveUser {
  id: string;
  name: string;
  shortname: string | null;
  phone: string;
  email: string | null;
  birthday: string | null;
  role: string;
  status: string;
  department: { id: string } | null;
  access: { calendarId: string; role: string; name: string }[];
}

interface LiveEventType {
  id: string;
  name: string;
  shortname: string | null;
  groupId: string | null;
  timeOptions: string[];
  allowedLocations: string[];
  showRemarks: boolean;
  showInvitees: boolean;
  showLocation: boolean;
  excludeFromClash: boolean;
  color: string | null;
}

interface LiveEventTypeGroup {
  id: string;
  name: string;
}

interface LiveKahGroup {
  id: string;
  name: string;
  minPercentage: number;
  members: { id: string; name: string }[];
}

/** Everything the pass reads once up front, so a phase never races a read. */
interface Live {
  departments: LiveDepartment[];
  users: LiveUser[];
  eventTypes: LiveEventType[];
  eventTypeGroups: LiveEventTypeGroup[];
  kahGroups: LiveKahGroup[];
}

// ---------------------------------------------------------------------------
// Journal
// ---------------------------------------------------------------------------

/**
 * What this pass has already written, keyed by `phase:{row id}`.
 *
 * Row ids, not names: an id survives the rename, so a re-run skips work it has
 * done instead of renaming a renamed row. The value is the name the pass wrote,
 * so `done[key] !== intended` also catches a row whose intended name changed
 * since — the reason a rerun needs no `--resume` flag. The **old** name is not
 * kept anywhere: a rename is only ever undone by naming it back by hand.
 */
interface Journal {
  base: string;
  seed: number;
  scale: string;
  today: string;
  done: Record<string, string>;
  failures: { phase: string; key: string; message: string }[];
}

function loadJournal(path: string, seed: number, scale: string, today: string): Journal {
  const fresh: Journal = { base: BASE_URL, seed, scale, today, done: {}, failures: [] };
  if (!existsSync(path)) {
    return fresh;
  }
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as Journal;
    // A journal from another target would mark rows done that this target has
    // never touched, and the pass would report a rename it never made.
    if (parsed.base !== BASE_URL || parsed.seed !== seed || parsed.scale !== scale) {
      throw new Error(
        `${path} was written for ${parsed.base} seed ${parsed.seed} (${parsed.scale}), ` +
          `not ${BASE_URL} seed ${seed} (${scale}). Use a different --journal.`,
      );
    }
    return parsed;
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`${path} is not readable JSON. Fix or move it before resuming.`);
    }
    throw error;
  }
}

function saveJournal(path: string, journal: Journal): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(journal, null, 2)}\n`, "utf8");
}

// ---------------------------------------------------------------------------
// Arguments
// ---------------------------------------------------------------------------

const PHASES = ["departments", "groups", "types", "kah", "users", "events", "orphans"] as const;
type Phase = (typeof PHASES)[number];

interface Options {
  scale: Scale;
  seed: number;
  today: string;
  manifest: string;
  journal: string;
  only: Phase[];
  concurrency: number;
  limit: number;
  yes: boolean;
}

function parseArgs(argv: string[]): Options {
  const options: Options = {
    scale: "stress",
    seed: 20_261_129,
    today: todayInSingapore(),
    manifest: DEFAULTS.manifest,
    journal: DEFAULTS.journal,
    only: [...PHASES],
    concurrency: 2,
    limit: 0,
    yes: false,
  };
  /** The value after a flag, or `undefined` when the flag was not passed. */
  const flag = (name: string): string | undefined => {
    const index = argv.indexOf(`--${name}`);
    return index >= 0 ? argv[index + 1] : undefined;
  };

  const scale = flag("scale");
  if (scale !== undefined) {
    options.scale = scale as Scale;
  }
  const seed = flag("seed");
  if (seed !== undefined) {
    options.seed = Number(seed);
  }
  const today = flag("today");
  if (today !== undefined) {
    options.today = today;
  }
  const manifest = flag("manifest");
  if (manifest !== undefined) {
    options.manifest = manifest;
  }
  const journal = flag("journal");
  if (journal !== undefined) {
    options.journal = journal;
  }
  const concurrency = flag("concurrency");
  if (concurrency !== undefined) {
    options.concurrency = Number(concurrency);
  }
  const limit = flag("limit");
  if (limit !== undefined) {
    options.limit = Number(limit);
  }

  const only = flag("only");
  if (only) {
    // Quote it in PowerShell: `--only "types,events"`.
    const wanted = only.split(",").map((part) => part.trim()) as Phase[];
    const unknown = wanted.filter((phase) => !PHASES.includes(phase));
    if (unknown.length > 0) {
      throw new Error(
        `--only: unknown phase(s) ${unknown.join(", ")}. Known: ${PHASES.join(", ")}`,
      );
    }
    options.only = wanted;
  }
  if (argv.includes("--yes") || argv.includes("--apply")) {
    options.yes = true;
  }
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(
      [
        "Rename the seeded dataset in place. Nothing is deleted.",
        "",
        "  --yes                 actually send the writes (default: dry run)",
        "  --only a,b,c          run only these phases: " + PHASES.join(", "),
        "  --scale NAME          must match the seeding run (default stress)",
        "  --seed N              must match the seeding run (default 20261129)",
        "  --today YYYY-MM-DD    the seeding run's anchor (titles do not depend on it)",
        "  --manifest PATH       the seeding run's inventory (default " + DEFAULTS.manifest + ")",
        "  --journal PATH        this pass's journal (default " + DEFAULTS.journal + ")",
        "  --concurrency N       organizer streams for the events phase (default 2)",
        "  --limit N             events phase only: rewrite N copies, as a canary",
        "",
        "Target and credentials: API_BASE_URL, API_ADMIN_PHONE, API_ADMIN_PIN,",
        "DEMO_STAFF_KEYWORD — the same variables `pnpm demo:seed` reads.",
      ].join("\n"),
    );
    process.exit(0);
  }
  return options;
}

// ---------------------------------------------------------------------------
// Rename tables
// ---------------------------------------------------------------------------

/** Old name → new name, for one entity, from the tables above and the plan. */
function pair(oldNames: string[], newNames: string[], legacy: [string, string][]): Map<string, string> {
  const map = new Map<string, string>();
  oldNames.forEach((old, index) => {
    const next = newNames[index];
    if (!next) {
      throw new Error(
        `plan.ts produces ${newNames.length} of these but the pass expects ${oldNames.length} — ` +
          `the generator's vocabulary changed shape, not just its words.`,
      );
    }
    map.set(old, next);
  });
  for (const [old, next] of legacy) {
    map.set(old, next);
  }
  return map;
}

interface Plan {
  plan: DemoPlan;
  departments: Map<string, string>;
  eventTypes: Map<string, string>;
  /** old type name → its new shortname, for the collision check. */
  typeShortnames: Map<string, string>;
  eventTypeGroups: Map<string, string>;
  kahGroups: Map<string, string>;
  users: Map<string, string>;
  /** old shortname → [new shortname, new name]. */
  userNames: Map<string, [string, string]>;
  events: Map<string, EventPlan>;
}

function buildTables(plan: DemoPlan): Plan {
  const users = new Map<string, string>();
  const userNames = new Map<string, [string, string]>();
  plan.users.forEach((user, index) => {
    const old = oldUserShortname(index);
    users.set(old, user.shortname);
    userNames.set(old, [user.shortname, user.name]);
  });
  for (const [old, [next, name]] of LEGACY_USERS) {
    users.set(old, next);
    userNames.set(old, [next, name]);
  }

  const typeShortnames = new Map<string, string>();
  OLD_EVENT_TYPES.forEach(([, oldShort], index) => {
    typeShortnames.set(oldShort, plan.eventTypes[index]?.shortname ?? "");
  });

  return {
    plan,
    departments: pair(OLD_DEPARTMENTS, plan.departments.map((row) => row.name), LEGACY_DEPARTMENTS),
    eventTypes: pair(
      OLD_EVENT_TYPES.map(([name]) => name),
      plan.eventTypes.map((row) => row.name),
      [],
    ),
    typeShortnames,
    eventTypeGroups: pair(
      OLD_EVENT_TYPE_GROUPS,
      plan.eventTypeGroups.map((row) => row.name),
      LEGACY_EVENT_TYPE_GROUPS,
    ),
    kahGroups: pair(OLD_KAH_GROUPS, plan.kahGroups.map((row) => row.name), LEGACY_KAH_GROUPS),
    users,
    userNames,
    events: new Map(plan.events.map((event) => [event.key, event])),
  };
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

interface Run {
  options: Options;
  tables: Plan;
  api: DemoApi;
  live: Live;
  manifest: Manifest;
  manifestPath: string;
  journal: Journal;
  journalPath: string;
  /** Shortname (old or new) → login phone. */
  phones: Map<string, string>;
  warnings: number;
  failures: number;
  /** Set once a phase refuses enough times that repeating it would be noise. */
  stopped: boolean;
}

const MAX_FAILURES = 25;

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const plan = buildPlan({ scale: options.scale, today: options.today, seed: options.seed });
  const tables = buildTables(plan);

  log(
    `Relabel pass — ${plan.departments.length} departments, ${plan.users.length} users, ` +
      `${plan.eventTypes.length} event types, ${plan.events.length} planned events\n` +
      `target ${BASE_URL}  scale ${options.scale}  seed ${options.seed}  today ${options.today}`,
  );

  const manifestPath = resolve(process.cwd(), options.manifest);
  const journalPath = resolve(process.cwd(), options.journal);
  const manifest = loadManifest(manifestPath, options.seed, options.scale);
  if (!existsSync(manifestPath)) {
    throw new Error(
      `${manifestPath} not found — this pass renames what the seeder wrote, so it needs its ` +
        `inventory. Point --manifest at the run, or seed it first.`,
    );
  }
  const journal = loadJournal(journalPath, options.seed, options.scale, options.today);
  // What was *written* is durable — that is the point of the file. What was
  // *refused* is not: a refused row is not journalled, so the next run retries
  // it anyway, and carrying the old refusals into a new summary would only make
  // this run look worse than it was.
  journal.failures = [];

  log(
    `  inventory: ${Object.keys(manifest.departments).length} departments, ` +
      `${Object.keys(manifest.users).length} users, ${Object.keys(manifest.events).length} events, ` +
      `${Object.values(manifest.events).reduce((sum, row) => sum + row.calendars.length, 0)} copies`,
  );
  if (Object.keys(journal.done).length > 0) {
    log(`  journal:   ${Object.keys(journal.done).length} renames already recorded`);
  }

  const api = new DemoApi({
    staffKeyword: process.env.DEMO_STAFF_KEYWORD ?? DEFAULTS.keyword,
    onRetry: (info) => log(`  ↻ ${info.method} ${info.path} attempt ${info.attempt + 1} — ${info.reason}`),
  });

  // -------------------------------------------------------------------------
  // Preflight — read the target before deciding anything
  // -------------------------------------------------------------------------
  process.env.API_ADMIN_PHONE ??= DEFAULTS.adminPhone;
  process.env.API_ADMIN_PIN ??= DEFAULTS.adminPin;

  heading("preflight");
  // Probed **without** a session: a 404 is the surface saying it is switched off,
  // and a 401 is the surface alive and asking for the admin session the rest of
  // this pass signs in with. Anything else is a network problem.
  const gate = await api
    .get("/api/v1/departments", undefined, "")
    .then(() => "answered without a session")
    .catch((error: unknown) => {
      const status = error instanceof ApiFailure ? error.status : 0;
      if (status === 401) {
        return "live (401 without a session, as it should be)";
      }
      if (status === 404) {
        return "GATED OFF (404) — set ENABLE_TEST_API=1 on the target";
      }
      return `unreachable (${formatError(error)})`;
    });
  if (gate.startsWith("GATED OFF") || gate.startsWith("unreachable")) {
    throw new Error(`Cannot relabel ${BASE_URL}: ${gate}.`);
  }
  log(`  surface:   ${gate} — ${describeTarget()}`);
  log(`  version:   ${localVersion()} local, ${await servedVersion(fetchText)} served`);

  const live: Live = {
    departments: (await api.get<{ departments: LiveDepartment[] }>("/api/v1/departments"))
      .departments,
    eventTypeGroups: (await api.get<{ groups: LiveEventTypeGroup[] }>("/api/v1/event-type-groups"))
      .groups,
    eventTypes: (await api.get<{ eventTypes: LiveEventType[] }>("/api/v1/event-types")).eventTypes,
    kahGroups: (await api.get<{ groups: LiveKahGroup[] }>("/api/v1/kah-groups")).groups,
    users: (await api.get<{ users: LiveUser[] }>("/api/v1/users")).users,
  };
  log(
    `  live:      ${live.departments.length} departments, ${live.users.length} users, ` +
      `${live.eventTypes.length} event types, ${live.eventTypeGroups.length} groups, ` +
      `${live.kahGroups.length} KAH groups`,
  );

  const run: Run = {
    options,
    tables,
    api,
    live,
    manifest,
    manifestPath,
    journal,
    journalPath,
    phones: new Map(),
    warnings: 0,
    failures: 0,
    stopped: false,
  };
  // The login is the phone, and the phone on the row is the only one that works:
  // the re-theme changed how numbers are generated, so the rebuilt plan's phone
  // for `D042` is not the number the seeder actually wrote for them. Index the
  // live rows, under both the shortname they carry now and the one they are
  // about to carry — the users phase rewrites the manifest's organizer column,
  // and a `--only events` rerun reads the far side of that.
  for (const user of live.users) {
    if (!user.shortname) {
      continue;
    }
    run.phones.set(user.shortname, user.phone);
    const next = tables.userNames.get(user.shortname)?.[0];
    if (next) {
      run.phones.set(next, user.phone);
    }
  }

  const missing = Object.keys(manifest.events).filter((key) => !tables.events.has(key));
  log(
    `  plan keys: ${Object.keys(manifest.events).length - missing.length}/` +
      `${Object.keys(manifest.events).length} found in the rebuilt plan`,
  );
  if (missing.length > 0) {
    log(
      `  ⚠ ${missing.length} not found (${missing.slice(0, 3).join(", ")}) — ` +
        `check --scale/--seed; those events keep their current titles.`,
    );
  }

  const unknown = unrecognised(run);
  if (unknown.length > 0) {
    heading("left alone");
    for (const line of unknown) {
      log(`  ${line}`);
    }
    log("  (not in the tables above — add them to relabel.ts if they belong to the theme)");
  }

  const work = planWork(run);
  heading("plan");
  for (const line of work) {
    log(`  ${line}`);
  }

  if (!options.yes) {
    // The one phase worth running read-only: its renames come off the live
    // calendars, not the plan, so a dry run is the only way to see them.
    heading("leftovers");
    await relabelOrphans(run);
    heading("dry run");
    log("  nothing sent. Re-run with --yes to apply.");
    sampleTitles(plan);
    return;
  }

  // -------------------------------------------------------------------------
  // Phases
  // -------------------------------------------------------------------------
  const phases: [Phase, (run: Run) => Promise<void>][] = [
    ["departments", relabelDepartments],
    ["groups", relabelEventTypeGroups],
    ["types", relabelEventTypes],
    ["kah", relabelKahGroups],
    ["users", relabelUsers],
    ["events", relabelEvents],
    ["orphans", relabelOrphans],
  ];

  for (const [phase, fn] of phases) {
    if (!options.only.includes(phase)) {
      continue;
    }
    if (run.stopped) {
      log(`\n${phase}: skipped — an earlier phase stopped.`);
      continue;
    }
    heading(phase);
    await fn(run);
    saveJournal(journalPath, journal);
    saveManifest(manifestPath, manifest);
  }

  heading("summary");
  log(`  ${Object.keys(journal.done).length} renames recorded in ${journalPath}`);
  log(`  ${run.warnings} warnings, ${journal.failures.length} failures`);
  if (journal.failures.length > 0) {
    for (const failure of journal.failures.slice(0, 10)) {
      log(`  ✗ ${failure.phase} ${failure.key}: ${failure.message}`);
    }
  }
  if (run.warnings > 0 || journal.failures.length > 0) {
    process.exitCode = 1;
  }
}

async function fetchText(path: string): Promise<string> {
  const response = await fetch(`${BASE_URL}${path}`);
  return response.text();
}

/** Live rows the tables do not name and the theme does not already explain. */
function unrecognised(run: Run): string[] {
  const lines: string[] = [];
  const themed = new Set<string>([...run.tables.departments.values()]);
  for (const row of run.live.departments) {
    if (!run.tables.departments.has(row.name) && !themed.has(row.name)) {
      lines.push(`department ${JSON.stringify(row.name)} (${row.id.slice(0, 8)})`);
    }
  }
  const typeNames = new Set([...run.tables.eventTypes.values()]);
  for (const row of run.live.eventTypes) {
    if (!run.tables.eventTypes.has(row.name) && !typeNames.has(row.name)) {
      lines.push(`event type ${JSON.stringify(row.name)} (${row.id.slice(0, 8)})`);
    }
  }
  const groupNames = new Set([...run.tables.eventTypeGroups.values()]);
  for (const row of run.live.eventTypeGroups) {
    if (!run.tables.eventTypeGroups.has(row.name) && !groupNames.has(row.name)) {
      lines.push(`event type group ${JSON.stringify(row.name)} (${row.id.slice(0, 8)})`);
    }
  }
  const kahNames = new Set([...run.tables.kahGroups.values()]);
  for (const row of run.live.kahGroups) {
    if (!run.tables.kahGroups.has(row.name) && !kahNames.has(row.name)) {
      lines.push(`KAH group ${JSON.stringify(row.name)} (${row.id.slice(0, 8)})`);
    }
  }
  // A shortname this pass generated, or renamed a hand-made row to, is themed —
  // which is what a rerun sees, and the whole list would otherwise come back
  // looking like leftovers once the pass has done its work.
  const themedShortnames = new Set(run.tables.plan.users.map((user) => user.shortname));
  for (const [, [shortname]] of run.tables.userNames) {
    themedShortnames.add(shortname);
  }
  for (const row of run.live.users) {
    if (
      !row.shortname ||
      run.tables.userNames.has(row.shortname) ||
      themedShortnames.has(row.shortname)
    ) {
      continue;
    }
    lines.push(`user ${JSON.stringify(row.shortname)} — ${row.name} (${row.id.slice(0, 8)})`);
  }
  return lines;
}

/** What the pass is about to write, counted before it writes it. */
function planWork(run: Run): string[] {
  const count = (phase: Phase, rows: { id: string; name: string }[], table: Map<string, string>) => {
    const pending = rows.filter((row) => {
      const next = table.get(row.name);
      return next !== undefined && run.journal.done[`${phase}:${row.id}`] !== next;
    });
    return `${pending.length} of ${rows.length}`;
  };
  const titles = Object.values(run.manifest.events).filter((entry) =>
    run.tables.events.has(entry.key),
  );
  return [
    `departments   ${count("departments", run.live.departments, run.tables.departments)}`,
    `type groups   ${count("groups", run.live.eventTypeGroups, run.tables.eventTypeGroups)}`,
    `event types   ${count("types", run.live.eventTypes, run.tables.eventTypes)}`,
    `KAH groups    ${count("kah", run.live.kahGroups, run.tables.kahGroups)}`,
    `users         ${run.live.users.filter((row) => row.shortname && run.tables.userNames.has(row.shortname)).length} of ${run.live.users.length}`,
    `event titles  ${titles.length} written events, ${titles.reduce((sum, entry) => sum + entry.calendars.length, 0)} Google copies`,
    "leftovers     renamed by walking every calendar — the inventory misses a few",
    `migration     ${run.tables.eventTypes.size} renamed types, ${MIGRATION_FROM} → ${MIGRATION_TO}`,
  ];
}

function sampleTitles(plan: DemoPlan): void {
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const event of plan.events) {
    if (seen.has(event.flavour)) {
      continue;
    }
    seen.add(event.flavour);
    lines.push(`  ${event.flavour.padEnd(19)} ${event.title}`);
  }
  log(`  one title per flavour:`);
  for (const line of lines) {
    log(line);
  }
}

// ---------------------------------------------------------------------------
// Reference-data phases
// ---------------------------------------------------------------------------

/**
 * One rename, journalled by row id.
 *
 * `body` is built from the **live** row so the PUT carries every field the
 * settings form would carry; only `name` (and whatever the caller adds) differs.
 */
async function rename(
  run: Run,
  phase: Phase,
  row: { id: string; name: string },
  next: string,
  path: string,
  body: Record<string, unknown>,
): Promise<boolean> {
  const key = `${phase}:${row.id}`;
  if (run.journal.done[key] === next) {
    return true;
  }
  try {
    await run.api.put(path, body);
  } catch (error) {
    run.failures += 1;
    run.journal.failures.push({ phase, key: `${row.name} → ${next}`, message: formatError(error) });
    log(`  ✗ ${row.name} → ${next}: ${formatError(error)}`);
    if (run.failures >= MAX_FAILURES) {
      run.stopped = true;
      log(`  ${run.failures} refusals — stopping rather than repeating the same one.`);
    }
    return false;
  }
  run.journal.done[key] = next;
  log(`  ${row.name} → ${next}`);
  return true;
}

async function relabelDepartments(run: Run): Promise<void> {
  let done = 0;
  for (const row of run.live.departments) {
    const next = run.tables.departments.get(row.name);
    if (!next) {
      continue;
    }
    if (await rename(run, "departments", row, next, `/api/v1/departments/${row.id}`, {
      name: next,
      // `toCalendarForm` omits an absent color/parentId rather than clearing it,
      // so the tree and the swatch survive a rename untouched.
      ...(row.color === null ? {} : { color: row.color }),
      ...(row.parentId === null ? {} : { parentId: row.parentId }),
    })) {
      done += 1;
    }
    if (run.stopped) {
      return;
    }
  }
  log(`  ${done} department name(s) written`);
  renameManifestKeys(run.manifest.departments, run.tables.departments);
}

async function relabelEventTypeGroups(run: Run): Promise<void> {
  for (const row of run.live.eventTypeGroups) {
    const next = run.tables.eventTypeGroups.get(row.name);
    if (!next) {
      continue;
    }
    // The group's only editable field is its name; `collapsible` lives behind its
    // own PATCH, so a PUT that left it out would not clear it.
    await rename(run, "groups", row, next, `/api/v1/event-type-groups/${row.id}`, { name: next });
    if (run.stopped) {
      return;
    }
  }
  renameManifestKeys(run.manifest.eventTypeGroups, run.tables.eventTypeGroups);
}

async function relabelEventTypes(run: Run): Promise<void> {
  // Shortnames are unique-indexed, and five types in this target predate the
  // seeder. Anything already taken gets a digit, and the journal says so — the
  // alternative is refusing a rename over a three-letter clash.
  const renaming = run.live.eventTypes.filter((row) => run.tables.eventTypes.has(row.name));
  const taken = new Set(
    run.live.eventTypes
      .filter((row) => !run.tables.eventTypes.has(row.name) && row.shortname)
      .map((row) => String(row.shortname)),
  );
  const byId = new Map(renaming.map((row) => [row.id, row]));

  for (const row of renaming) {
    const next = run.tables.eventTypes.get(row.name) as string;
    const wanted = run.tables.typeShortnames.get(String(row.shortname)) ?? next;
    let shortname = wanted;
    for (let n = 2; taken.has(shortname); n += 1) {
      shortname = `${wanted}${n}`;
    }
    taken.add(shortname);

    // Every policy field is echoed from the live row. An omitted `show*` flag
    // silently re-enables a wizard step, and an omitted `groupId` ungroups the
    // type — both are edits the settings page would never make by accident.
    const body = {
      name: next,
      shortname,
      timeOptions: row.timeOptions,
      allowedLocations: row.allowedLocations,
      showRemarks: row.showRemarks,
      showInvitees: row.showInvitees,
      showLocation: row.showLocation,
      ...(row.excludeFromClash ? { excludeFromClash: true } : {}),
      ...(row.color === null ? {} : { color: row.color }),
      ...(row.groupId === null ? {} : { groupId: row.groupId }),
    };
    if (await rename(run, "types", row, next, `/api/v1/event-types/${row.id}`, body)) {
      if (shortname !== row.shortname) {
        run.journal.done[`types:${row.id}:shortname`] = shortname;
        log(`    shortname ${row.shortname} → ${shortname}`);
      }
    }
    if (run.stopped) {
      return;
    }
  }

  renameManifestKeys(run.manifest.eventTypes, run.tables.eventTypes);

  // The migration resolves the target type through the same per-instance cache
  // the settings page reads, so it must not start until that cache has expired.
  if (renaming.length > 0) {
    heading("migration");
    log(`  waiting ${CACHE_TTL_MS / 1000}s for the event-type cache to expire on every instance`);
    await sleep(CACHE_TTL_MS);
    const wanted = new Set(renaming.map((row) => run.tables.eventTypes.get(row.name)));
    const fresh = await retryUntil(
      () => run.api.get<{ eventTypes: LiveEventType[] }>("/api/v1/event-types"),
      (value) => value.eventTypes.every((row) => wanted.has(row.name) || !byId.has(row.id)),
      120_000,
    );
    const stale = fresh.eventTypes.filter((row) => byId.has(row.id) && !wanted.has(row.name));
    if (stale.length > 0) {
      log(`  ⚠ still serving ${stale.map((row) => row.name).join(", ")} — continuing anyway`);
    }
    for (const row of renaming) {
      await migrate(run, row.name, run.tables.eventTypes.get(row.name) as string, row.id);
      if (run.stopped) {
        return;
      }
    }
  }
}

/**
 * Rewrite the notes of every copy that still names the old type.
 *
 * This is the settings modal's own run: one POST per bounded chunk with the
 * previous cursor echoed back, then the finalize call that writes the audit
 * row. It is idempotent — a migrated copy no longer matches the source name —
 * so running the pass again after a stop is always safe.
 */
interface MigrationChunk {
  scanned: number;
  matched: number;
  updated: number;
  failed: number;
  errors?: string[];
  cursor: unknown;
  done: boolean;
}

async function migrate(run: Run, fromName: string, toName: string, toTypeId: string): Promise<void> {
  const key = `migrate:${fromName}`;
  if (run.journal.done[key]) {
    return;
  }
  let cursor: unknown = null;
  let scanned = 0;
  let updated = 0;
  let failed = 0;
  for (let chunk = 0; chunk < 200; chunk += 1) {
    let result: MigrationChunk;
    try {
      result = await run.api.post<MigrationChunk>("/api/v1/event-type-migrations", {
        fromName,
        toTypeId,
        fromDate: MIGRATION_FROM,
        toDate: MIGRATION_TO,
        // The summary is re-rendered from the notes block, so this is the knob
        // that keeps a Google calendar showing the type the app now calls it.
        updateTitles: true,
        cursor,
      });
    } catch (error) {
      run.failures += 1;
      run.journal.failures.push({ phase: "migration", key: fromName, message: formatError(error) });
      log(`  ✗ ${fromName}: ${formatError(error)}`);
      return;
    }
    scanned += result.scanned;
    updated += result.updated;
    failed += result.failed;
    for (const message of result.errors ?? []) {
      log(`    ! ${message}`);
    }
    if (result.done) {
      break;
    }
    cursor = result.cursor;
    if (chunk === 199) {
      log(`  ✗ ${fromName}: still not done after 200 chunks — run this pass again to continue`);
      return;
    }
  }
  try {
    await run.api.post("/api/v1/event-type-migrations/finalize", {
      fromName,
      toName,
      toTypeId,
      fromDate: MIGRATION_FROM,
      toDate: MIGRATION_TO,
      updateTitles: true,
      eventsScanned: scanned,
      eventsUpdated: updated,
      failed,
      cancelled: false,
    });
  } catch (error) {
    run.warnings += 1;
    log(`  ! ${fromName}: finalize refused — ${formatError(error)}`);
  }
  run.journal.done[key] = toName;
  log(`  ${fromName} → ${toName}: scanned ${scanned}, updated ${updated}, failed ${failed}`);
}

async function relabelKahGroups(run: Run): Promise<void> {
  for (const row of run.live.kahGroups) {
    const next = run.tables.kahGroups.get(row.name);
    if (!next) {
      continue;
    }
    // `minPercentage` and `memberIds` are required on the PUT, so the group is
    // written back with the roster it already has.
    await rename(run, "kah", row, next, `/api/v1/kah-groups/${row.id}`, {
      name: next,
      minPercentage: row.minPercentage,
      memberIds: row.members.map((member) => member.id),
    });
    if (run.stopped) {
      return;
    }
  }
  renameManifestKeys(run.manifest.kahGroups, run.tables.kahGroups);
}

async function relabelUsers(run: Run): Promise<void> {
  let done = 0;
  for (const row of run.live.users) {
    const mapping = row.shortname ? run.tables.userNames.get(row.shortname) : undefined;
    if (!mapping) {
      continue;
    }
    const [shortname, name] = mapping;
    // Phone and email are echoed **verbatim**. The login is the phone, and the
    // department ACLs are keyed to the address — rewriting either would be a
    // change to how a person signs in, not to what they are called. The
    // `@demo.test` domain stays for that reason; it is a fixture address, and a
    // real-looking one would point at a mailbox that does not exist.
    const body = {
      name,
      shortname,
      phone: row.phone,
      ...(row.email === null ? {} : { email: row.email }),
      ...(row.birthday === null ? {} : { birthday: row.birthday }),
      role: row.role,
      status: row.status,
      ...(row.department === null ? {} : { departmentId: row.department.id }),
      access: row.access.map((grant) => ({ calendarId: grant.calendarId, role: grant.role })),
    };
    if (await rename(run, "users", { id: row.id, name: row.shortname ?? "" }, shortname, `/api/v1/users/${row.id}`, body)) {
      done += 1;
    }
    if (run.stopped) {
      return;
    }
  }
  log(`  ${done} roster row(s) written`);
  renameManifestKeys(run.manifest.users, run.tables.users);
  // The events phase looks an organizer up by shortname to find their phone, so
  // the inventory has to speak the new names before it runs.
  for (const entry of Object.values(run.manifest.events)) {
    const next = run.tables.users.get(entry.organizer);
    if (next) {
      entry.organizer = next;
    }
  }
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

/**
 * One event copy, as `GET /events/{eventId}` projects it — the fields the PUT
 * takes back, and nothing else. `date` and `calendarId` are the copy's address,
 * echoed straight back into the write.
 */
interface LiveEvent {
  calendarId: string;
  date: string;
  title: string;
  remarks: string;
  timeOption: string;
  startAmPm: string | null;
  endAmPm: string | null;
  start: string;
  end: string;
  eventType: string;
  inviteeUserIds: string[];
  inviteeDepartmentIds: string[];
  ownerOnlyEdits: boolean;
  outOfCamp: boolean;
  overseas: boolean;
  pinned: boolean;
  pinnedDepartments: string[];
  location: string | null;
  registrationEnabled: boolean;
  registrationCap: number | null;
  recurrence: unknown;
}

/**
 * Read one Google copy and write it back with a different summary.
 *
 * The read is not a nicety: `PUT /events/{id}` is the settings wizard's save, so
 * every field it does not carry is a field it clears — and a person who
 * registered themselves lives in the same `inviteeUserIds` list the wizard edits,
 * so replaying an old body would unregister them. `"no-roster"` is the copy the
 * write path will not accept at all: an event that tags nobody cannot be
 * re-saved, because the wizard insists an event include someone.
 */
async function retitleCopy(
  run: Run,
  cookie: string,
  address: { eventId: string; calendarId: string; date: string },
  title: string,
): Promise<"written" | "unchanged" | "no-roster"> {
  const found = await run.api.get<{ event: LiveEvent }>(
    `/api/v1/events/${address.eventId}`,
    { calendarId: address.calendarId, date: address.date },
    cookie,
  );
  const stored = found.event;
  if (stored.title === title) {
    return "unchanged";
  }
  if (stored.inviteeUserIds.length === 0 && stored.inviteeDepartmentIds.length === 0) {
    return "no-roster";
  }
  await run.api.put(
    `/api/v1/events/${address.eventId}`,
    {
      title,
      remarks: stored.remarks,
      timeOption: stored.timeOption,
      // `AMPM` admits `""`, which is what the wizard sends when the event is not
      // a half-day one — and `null` is how the read spells that.
      startAmPm: stored.startAmPm ?? "",
      endAmPm: stored.endAmPm ?? "",
      start: stored.start,
      end: stored.end,
      // The migration rewrote the notes block, so this is normally the new name
      // already; the lookup covers a run that skipped that phase.
      eventType: run.tables.eventTypes.get(stored.eventType) ?? stored.eventType,
      inviteeUserIds: stored.inviteeUserIds,
      inviteeDepartments: stored.inviteeDepartmentIds,
      ownerOnlyEdits: stored.ownerOnlyEdits,
      outOfCamp: stored.outOfCamp,
      overseas: stored.overseas,
      pinned: stored.pinned,
      pinnedDepartments: stored.pinnedDepartments,
      location: stored.location ?? "",
      registrationEnabled: stored.registrationEnabled,
      registrationCap: stored.registrationCap,
      recurrence: stored.recurrence,
      // No push: the fake users have no subscriptions, and the dispatch is
      // best-effort anyway — sending nothing keeps the run honest and quiet.
      notify: false,
      // The copy's own address, straight from the read.
      calendarId: stored.calendarId,
      date: stored.date,
      // A repeating group is one Google parent; without `series` the write path
      // would build an exception for this occurrence only.
      ...(stored.recurrence ? { scope: "series" } : {}),
    },
    cookie,
  );
  return "written";
}

/**
 * Re-save every written copy with its new title, **as its organizer**.
 *
 * Read-modify-write, via `retitleCopy`. Replaying the plan instead looks
 * equivalent and is not: the roster the create was made with does not contain
 * anyone who registered themselves afterwards, and nothing in this pass may
 * remove a person.
 *
 * A group event is one row in the manifest and N Google copies — one per tagged
 * department calendar — and every copy carries its own summary, so the loop runs
 * over copies, not events.
 *
 * The organizer is fixed to the acting session user and `modifyGuard` lets an
 * admin through regardless, so an admin cookie would work — but signing in as
 * the organizer is what the dashboard does, and that is the difference between
 * testing the write path and testing the admin override. A staff sign-in that
 * fails (an organizer with the admin role cannot use the org keyword) falls back
 * to the admin session and says so.
 */
async function relabelEvents(run: Run): Promise<void> {
  interface Job {
    organizer: string;
    key: string;
    calendarId: string;
    entry: ManifestEvent;
    row: EventPlan;
  }
  interface Stream {
    organizer: string;
    phone: string | null;
    jobs: Job[];
  }
  const jobs: Job[] = [];
  let skipped = 0;
  for (const entry of Object.values(run.manifest.events)) {
    const row = run.tables.events.get(entry.key);
    if (!row) {
      skipped += 1;
      continue;
    }
    if (entry.calendars.length === 0 || !entry.eventId) {
      skipped += 1;
      run.warnings += 1;
      log(`  ! ${entry.key}: no calendar id in the manifest — cannot address the copy`);
      continue;
    }
    for (const calendarId of entry.calendars) {
      jobs.push({
        organizer: entry.organizer,
        key: `${entry.eventId}:${calendarId}`,
        calendarId,
        entry,
        row,
      });
    }
  }
  // A canary before the bulk run: `--limit 3` rewrites three copies and stops,
  // which is how this phase was checked against a live calendar.
  const wanted = run.options.limit > 0 ? jobs.slice(0, run.options.limit) : jobs;
  if (wanted.length < jobs.length) {
    log(`  --limit ${run.options.limit}: ${wanted.length} of ${jobs.length} copies`);
  }
  const byOrganizer = new Map<string, Stream>();
  for (const job of wanted) {
    const stream = byOrganizer.get(job.organizer) ?? {
      organizer: job.organizer,
      phone: run.phones.get(job.organizer) ?? null,
      jobs: [],
    };
    stream.jobs.push(job);
    byOrganizer.set(job.organizer, stream);
  }
  const streams = [...byOrganizer.values()];
  const total = streams.reduce((sum, stream) => sum + stream.jobs.length, 0);
  log(
    `  ${total} copies across ${streams.length} organizers, ${run.options.concurrency} stream(s) at a time` +
      (skipped > 0 ? `, ${skipped} events skipped` : ""),
  );

  let done = 0;
  const started = Date.now();
  await mapPool(streams, run.options.concurrency, async (stream) => {
    if (run.stopped) {
      return;
    }
    let cookie: string;
    try {
      cookie = stream.phone ? await run.api.staff(stream.phone) : await run.api.admin();
    } catch (error) {
      log(`  ${stream.organizer}: staff sign-in refused (${formatError(error)}) — using the admin session`);
      cookie = await run.api.admin();
    }
    for (const job of stream.jobs) {
      if (run.stopped) {
        return;
      }
      const { entry, row, calendarId } = job;
      const key = `events:${job.key}`;
      if (run.journal.done[key] === row.title) {
        done += 1;
        continue;
      }
      // Read the copy first: the PUT has no partial form behind it, so every
      // field it does not carry is a field it clears.
      try {
        const result = await retitleCopy(
          run,
          cookie,
          { eventId: entry.eventId!, calendarId, date: entry.date },
          row.title,
        );
        if (result === "no-roster") {
          // Renaming it would mean inventing a participant, which is a different
          // edit than the one this pass was asked for. Left as it is.
          run.warnings += 1;
          log(`  · ${entry.key}: tags nobody — the write path will not re-save it`);
          continue;
        }
      } catch (error) {
        run.failures += 1;
        run.journal.failures.push({ phase: "events", key: job.key, message: formatError(error) });
        log(`  ✗ ${entry.key} on ${calendarId.slice(0, 8)}: ${formatError(error)}`);
        if (run.failures >= MAX_FAILURES) {
          run.stopped = true;
          log(`  ${run.failures} refusals — stopping. Fix the cause and run this pass again.`);
          return;
        }
        continue;
      }
      run.journal.done[key] = row.title;
      done += 1;
      if (done % 25 === 0) {
        const seconds = Math.max(1, Math.round((Date.now() - started) / 1000));
        const rate = done / seconds;
        log(
          `  … ${done}/${total} (${rate.toFixed(2)}/s, ` +
            `~${Math.round(((total - done) / Math.max(rate, 0.01)) / 60)} min left)`,
        );
        saveJournal(run.journalPath, run.journal);
        saveManifest(run.manifestPath, run.manifest);
      }
    }
  });
  log(`  ${done}/${total} copies carry the new title`);
}

/**
 * Titles for Google copies the manifest never recorded.
 *
 * These are the copies a create wrote and a retry duplicated, so the only thing
 * they carry is the old generator's own words. Two properties matter:
 *
 * - **Derived, never drawn.** The copy's own address is the only identity it has,
 *   so the same copy must get the same name on every run.
 * - **A fixed point.** Nothing a pool contains matches `FINGERPRINTS`, so a title
 *   this pass wrote is never a title it would rewrite. The first version of this
 *   table mapped `Range · D016` to `Range Recce`, which still began with `Range`,
 *   and the next run renamed it again — `Dry Packing` to `Orderly Room Duty` to
 *   `Guard Mounting` — shuffling the same rows on every pass.
 */
const RANGE_POOL = ["Live Fire Preparation", "Dry Packing", "Live Fire Coordination", "Recce Visit", "Safety Brief"];
const MEETING_POOL = ["Coordination Meeting", "Planning Meeting", "Admin Meeting"];

/** What a leave-shaped event is called when nobody typed a name for it. */
const ORPHAN_BY_TYPE: Record<string, string[]> = {
  "Annual Leave": ["Annual Leave"],
  "Local Leave": ["Local Leave"],
  "Half-Day Pass": ["AM Sports", "PM Sports"],
  "Overseas Attachment": ["Overseas Training"],
  Course: ["Attachment Course"],
  "Residential Course": ["Residential Course"],
  "Sports & Games": ["Inter-Unit Sports", "Unit Games Morning"],
  Parade: ["Parade Rehearsal", "State Parade"],
  "In-Camp Duty": ["Orderly Room Duty", "Guard Mounting"],
};

const ORPHAN_GENERAL = [
  "Commanders' Brief",
  "Coordination Meeting",
  "Admin Parade",
  "Weapons Inspection",
  "Physical Training",
  "Signals Check",
  "Convoy Brief",
  "Maintenance Parade",
  "Safety Brief",
  "Planning Meeting",
  "Welfare Parade",
  "Stores Check",
];

/** The hand-made rows, spelled the way the theme says them. */
const ORPHAN_NAMED: Record<string, string> = {
  "(no title)": "Commanders' Brief",
  "Meeting X": "Coordination Meeting",
  Qwe: "Briefing",
  "XYX Trial Run": "Systems Trial",
  "Organization wide meeting": "Formation All Hands",
  "Forum Discussion": "Leadership Forum",
  "Ranking Discussion with External Parties": "Joint Planning Meeting",
};

/** The shapes that say a title came out of a fixture rather than a person. */
const FINGERPRINTS = [/^range\b/i, /^meeting\b/i, /^\(/];

function pick(pool: string[], seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return pool[hash % pool.length];
}

/** `null` means "a person could have typed this — leave it alone". */
function titleForOrphan(title: string, eventType: string, key: string): string | null {
  const named = ORPHAN_NAMED[title];
  if (named) {
    return named;
  }
  if (title.trim() !== "" && !FINGERPRINTS.some((pattern) => pattern.test(title))) {
    return null;
  }
  if (/^range\b/i.test(title)) {
    return pick(RANGE_POOL, key);
  }
  if (/^meeting\b/i.test(title)) {
    return pick(MEETING_POOL, key);
  }
  // `(U1)`, `(U2, U1)`: the old roster ids, and an empty summary besides.
  return pick(ORPHAN_BY_TYPE[eventType] ?? ORPHAN_GENERAL, key);
}

/**
 * The copies the inventory does not know about.
 *
 * `demo:seed` retried Google writes that had in fact landed, so the calendar holds
 * a few dozen events the manifest never recorded — invisible to the events phase,
 * and still wearing the generator's old `Range · D016` format. They are found by
 * walking the calendars, which is the only list that does know them, and written
 * through the admin session: their organizers are unknown, and an admin passes
 * `modifyGuard` unconditionally.
 */
async function relabelOrphans(run: Run): Promise<void> {
  const known = new Set<string>();
  for (const entry of Object.values(run.manifest.events)) {
    if (!entry.eventId) {
      continue;
    }
    for (const calendarId of entry.calendars) {
      known.add(`${entry.eventId}:${calendarId}`);
    }
  }

  // `events.list` refuses a window longer than 31 days, so the seeded span is
  // walked month by month.
  const days = Object.values(run.manifest.events)
    .map((entry) => entry.date)
    .filter((date): date is string => typeof date === "string" && date.length === 10)
    .sort();
  const from = days[0] ?? MIGRATION_FROM;
  const to = days[days.length - 1] ?? MIGRATION_TO;
  const windows: [string, string][] = [];
  const cursor = new Date(`${from.slice(0, 7)}-01T00:00:00Z`);
  const last = new Date(`${to.slice(0, 10)}T00:00:00Z`);
  while (cursor <= last && windows.length < 40) {
    windows.push([
      cursor.toISOString().slice(0, 10),
      new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0)).toISOString().slice(0, 10),
    ]);
    cursor.setUTCMonth(cursor.getUTCMonth() + 1, 1);
  }

  const cookie = await run.api.admin();
  interface Orphan {
    key: string;
    eventId: string;
    calendarId: string;
    date: string;
  }
  const found: Orphan[] = [];
  const seen = new Set<string>();
  const left = new Set<string>();
  let scanned = 0;
  for (const dept of run.live.departments) {
    for (const [start, end] of windows) {
      const page = await run.api.get<{ events: { eventId: string; date: string }[] }>(
        "/api/v1/events",
        { calendarId: dept.id, from: start, to: end },
        cookie,
      );
      for (const copy of page.events ?? []) {
        scanned += 1;
        const key = `${copy.eventId}:${dept.id}`;
        // A repeating group arrives once per occurrence and one `series` write
        // renames all of them, so the first occurrence is the whole job.
        if (known.has(key) || seen.has(key)) {
          continue;
        }
        seen.add(key);
        found.push({ key, eventId: copy.eventId, calendarId: dept.id, date: copy.date });
      }
    }
  }
  const wanted = run.options.limit > 0 ? found.slice(0, run.options.limit) : found;
  log(
    `  ${scanned} copies in ${from} → ${to}, ${found.length} not in the manifest` +
      (wanted.length < found.length ? `, ${wanted.length} this run (--limit)` : ""),
  );

  let done = 0;
  let already = 0;
  for (const orphan of wanted) {
    if (run.stopped) {
      return;
    }
    const journalKey = `orphans:${orphan.key}`;
    if (run.journal.done[journalKey] !== undefined) {
      already += 1;
      continue;
    }
    try {
      const read = await run.api.get<{ event: LiveEvent }>(
        `/api/v1/events/${orphan.eventId}`,
        { calendarId: orphan.calendarId, date: orphan.date },
        cookie,
      );
      const next = titleForOrphan(read.event.title, read.event.eventType, orphan.key);
      if (next === null) {
        left.add(read.event.title);
        continue;
      }
      if (!run.options.yes) {
        // The dry run reads the live titles, because these are the only renames
        // that cannot be predicted from the plan.
        done += 1;
        log(`  ${JSON.stringify(read.event.title)} → ${JSON.stringify(next)}`);
        continue;
      }
      const result = await retitleCopy(run, cookie, orphan, next);
      if (result === "no-roster") {
        run.warnings += 1;
        log(`  · ${JSON.stringify(read.event.title)}: tags nobody — cannot be re-saved`);
        continue;
      }
      run.journal.done[journalKey] = next;
      done += 1;
      log(`  ${JSON.stringify(read.event.title)} → ${JSON.stringify(next)}`);    } catch (error) {
      run.failures += 1;
      run.journal.failures.push({ phase: "orphans", key: orphan.key, message: formatError(error) });
      log(`  ✗ ${orphan.key.slice(0, 8)}: ${formatError(error)}`);
      if (run.failures >= MAX_FAILURES) {
        run.stopped = true;
        log(`  ${run.failures} refusals — stopping. Fix the cause and run this pass again.`);
        return;
      }
    }
  }
  if (run.options.yes) {
    saveJournal(run.journalPath, run.journal);
  }
  if (left.size > 0) {
    log(`  left alone (no fixture fingerprint): ${[...left].map((t) => JSON.stringify(t)).join(", ")}`);
  }
  log(
    `  ${done}/${wanted.length - already} leftover copies ${run.options.yes ? "named" : "would be named"}` +
      (already > 0 ? `, ${already} already carried a themed name` : ""),
  );
}

// ---------------------------------------------------------------------------
// Manifest
// ---------------------------------------------------------------------------

/**
 * Rename the inventory's keys in place, so it keeps naming the rows it created.
 *
 * The manifest is keyed **by name**, and the next pass — this one on a rerun,
 * or `demo:seed --resume` writing the remaining events — resolves a plan row to
 * an id through it. Leaving `Demo Ops` in the file after the row is called `J3`
 * would make the next run create a second department rather than find the first.
 */
function renameManifestKeys(table: Record<string, string>, renames: Map<string, string>): void {
  for (const [old, next] of renames) {
    const id = table[old];
    if (id !== undefined && table[next] === undefined) {
      table[next] = id;
      delete table[old];
    }
  }
}

// ---------------------------------------------------------------------------
// Entry
// ---------------------------------------------------------------------------

void (async () => {
  try {
    await main();
  } catch (error) {
    console.error(`\nRelabel stopped: ${formatError(error)}`);
    process.exitCode = 1;
  }
})();
