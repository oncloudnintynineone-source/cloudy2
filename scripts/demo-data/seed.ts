/**
 * Seed the app with a realistic fake dataset — **over `/api/v1` only, and by
 * creating only**.
 *
 * Nothing in here deletes anything, and that is not an oversight: the surface
 * has no delete-user capability (the UI has none either), the department create
 * provisions a Google calendar before its transaction, and the point of the run
 * is a dataset that stays put. So the tool is built the way a one-way door is
 * built — the handle is on the other side. What it does instead:
 *
 * 1. **Preflight** — prove the surface is reachable and gated on, sign in, and
 *    print what already exists, before a single write.
 * 2. **Reference data** — departments, users, event-type groups + types, KAH
 *    groups. Idempotent by identity: a row whose name/phone already exists is
 *    matched, not duplicated.
 * 3. **Canary** — twelve events, one per flavour, each **read back** from
 *    `GET /api/v1/events` and checked. Then it stops and shows you the table.
 * 4. **Bulk** — the rest, only after you say so (`--yes` or the prompt).
 *
 * Run it:
 *
 * ```
 * pnpm demo:seed -- --scale stress --dry-run     # plan only, no requests
 * pnpm demo:seed -- --scale small                # a whole small dataset
 * pnpm demo:seed -- --scale stress --yes         # the stress run
 * pnpm demo:seed -- --resume                     # continue after a failure
 * ```
 *
 * Every id it creates lands in `.scratch/demo-data/manifest.json` as it arrives
 * — the inventory of what this run made, and what `--resume` skips.
 */

// First, and not by taste: it puts API_BASE_URL in the environment before the
// harness reads it. See scripts/demo-data/target.ts.
import "./target";

import { existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { resolve } from "node:path";

import { BASE_URL } from "../../tests/api/helpers";
import {
  ApiFailure,
  DemoApi,
  describeTarget,
  loadManifest,
  mapPool,
  saveManifest,
  type Manifest,
} from "./api";
import { buildPlan, describePlan, type DemoPlan, type EventPlan, type Scale } from "./plan";

// ---------------------------------------------------------------------------
// Arguments
// ---------------------------------------------------------------------------

const DEFAULTS = {
  adminPhone: "88939928",
  adminPin: "1234",
  keyword: "leave",
  manifest: ".scratch/demo-data/manifest.json",
};

const PHASES = ["departments", "users", "event-types", "kah", "events"] as const;
type Phase = (typeof PHASES)[number];

interface Options {
  scale: Scale;
  phases: Phase[];
  concurrency: number;
  eventLimit: number | null;
  manifest: string;
  seed: number;
  today: string;
  dryRun: boolean;
  resume: boolean;
  yes: boolean;
}

function todayInSingapore(): string {
  // The app's own fixed UTC+8 civil calendar, whatever machine this runs on.
  const now = new Date(Date.now() + 8 * 3_600_000);
  return now.toISOString().slice(0, 10);
}

function parseArgs(argv: string[]): Options {
  const options: Options = {
    scale: "stress",
    phases: [...PHASES],
    concurrency: 2,
    eventLimit: null,
    manifest: DEFAULTS.manifest,
    seed: 20_261_129,
    today: todayInSingapore(),
    dryRun: false,
    resume: false,
    yes: false,
  };
  const flag = (name: string): string | undefined => {
    const index = argv.indexOf(`--${name}`);
    return index >= 0 ? argv[index + 1] : undefined;
  };
  const has = (name: string): boolean => argv.includes(`--${name}`);

  if (has("help") || argv.includes("-h")) {
    console.log(
      [
        "pnpm demo:seed -- [options]",
        "",
        `  --scale small|medium|stress   dataset size (default stress)`,
        "  --only a,b            phases to run: " + PHASES.join(","),
        "  --concurrency N       parallel organizer streams for events (default 2)",
        "  --events N            cap the number of events written",
        "  --seed N              PRNG seed (default fixed, so runs are reproducible)",
        "  --today YYYY-MM-DD    anchor day (default today, Asia/Singapore)",
        "  --manifest PATH       inventory file (default " + DEFAULTS.manifest + ")",
        "  --admin-phone N  --admin-pin S  --keyword S   credentials",
        "  --dry-run             print the plan, send nothing",
        "  --resume              skip what the manifest already records",
        "  --yes                 skip the confirmation before the bulk pass",
        "",
        "  Target app: API_BASE_URL (default the Vercel dev preview), same as test:api.",
      ].join("\n"),
    );
    process.exit(0);
  }

  const scale = flag("scale");
  if (scale) {
    if (scale !== "small" && scale !== "medium" && scale !== "stress") {
      throw new Error(`--scale must be small, medium or stress (got "${scale}")`);
    }
    options.scale = scale;
  }
  const only = flag("only");
  if (only) {
    const wanted = only.split(",").map((part) => part.trim());
    for (const phase of wanted) {
      if (!PHASES.includes(phase as Phase)) {
        throw new Error(`--only: unknown phase "${phase}" (want ${PHASES.join(", ")})`);
      }
    }
    options.phases = wanted as Phase[];
  }
  const concurrency = flag("concurrency");
  if (concurrency) {
    options.concurrency = Math.max(1, Math.min(6, Number(concurrency) || 1));
  }
  const events = flag("events");
  if (events) {
    options.eventLimit = Math.max(1, Number(events) || 1);
  }
  const seed = flag("seed");
  if (seed) {
    options.seed = Number(seed) || options.seed;
  }
  const today = flag("today");
  if (today) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) {
      throw new Error(`--today must be YYYY-MM-DD (got "${today}")`);
    }
    options.today = today;
  }
  const manifest = flag("manifest");
  if (manifest) {
    options.manifest = manifest;
  }
  const adminPhone = flag("admin-phone");
  if (adminPhone) {
    process.env.API_ADMIN_PHONE = adminPhone;
  }
  const adminPin = flag("admin-pin");
  if (adminPin) {
    process.env.API_ADMIN_PIN = adminPin;
  }
  const keyword = flag("keyword");
  if (keyword) {
    process.env.DEMO_STAFF_KEYWORD = keyword;
  }
  options.dryRun = has("dry-run");
  options.resume = has("resume");
  options.yes = has("yes");
  return options;
}

// ---------------------------------------------------------------------------
// Small output helpers
// ---------------------------------------------------------------------------

function log(message: string): void {
  console.log(message);
}

function heading(message: string): void {
  log(`\n${"─".repeat(4)} ${message}`);
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

/**
 * Poll a read until it says what a just-finished write already promised.
 *
 * The reference reads — calendars, users, event types and groups — ride
 * `cachedConfig` (`src/lib/configCache.ts`): a 60-second, **per-instance** cache
 * whose invalidation clears only the instance that served the write. On a
 * serverless deployment the next request routinely lands on a warm neighbour,
 * which answers honestly with the list from before the create. Waiting out the
 * TTL is the correct response; treating the stale read as a failed write would be
 * the tool mistaking a documented property of the system for a defect — and
 * retrying the create would be worse, because a department create that "failed"
 * this way has already provisioned a real Google calendar.
 */
async function retryUntil<T>(
  probe: () => Promise<T>,
  done: (value: T) => boolean,
  budgetMs: number,
  pollMs = 2_500,
): Promise<T> {
  const deadline = Date.now() + budgetMs;
  let value = await probe();
  while (!done(value)) {
    if (Date.now() >= deadline) {
      return value;
    }
    await sleep(pollMs);
    value = await probe();
  }
  return value;
}

/** How long a created row is allowed to take to show up in a list read. */
const READ_AFTER_WRITE_MS = 90_000;

/** The version the target is serving, for the banner. Never fatal. */
async function servedVersion(read: (path: string) => Promise<string>): Promise<string> {
  try {
    return (await read("/api/version")).slice(0, 120);
  } catch {
    return "unavailable";
  }
}

function localVersion(): string {
  try {
    const source = readFileSync(resolve(process.cwd(), "src/lib/appVersion.ts"), "utf8");
    return source.match(/APP_VERSION\s*=\s*"([^"]+)"/)?.[1] ?? "unknown";
  } catch {
    return "unknown";
  }
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

interface Run {
  options: Options;
  plan: DemoPlan;
  api: DemoApi;
  manifest: Manifest;
  manifestPath: string;
  /** Plan shortname → login phone, for signing in as an organizer. */
  phones: Map<string, string>;
  warnings: number;
  failures: number;
}

/**
 * A systemic mismatch (a renamed field, a missing phase) shows up as the same
 * refusal over and over; ninety-nine repeats of it are noise, not data.
 */
const MAX_FAILURES = 25;

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const plan = buildPlan({ scale: options.scale, today: options.today, seed: options.seed });

  log(`Demo data generator\n${describePlan(plan)}`);
  if (options.dryRun) {
    heading("dry run — no requests sent");
    const sample = plan.events.slice(0, 8);
    for (const event of sample) {
      log(
        `  ${event.flavour.padEnd(19)} ${event.eventType.padEnd(26)} ${event.start} → ${event.end}` +
          `${event.recurrence ? `  repeats ${event.recurrence.freq}` : ""}`,
      );
    }
    log(`  … ${Math.max(0, plan.events.length - sample.length)} more`);
    return;
  }

  // The admin the harness signs in as: a named admin-role user plus the shared
  // PIN, which is what the login modal sends.
  process.env.API_ADMIN_PHONE ??= DEFAULTS.adminPhone;
  process.env.API_ADMIN_PIN ??= DEFAULTS.adminPin;
  const keyword = process.env.DEMO_STAFF_KEYWORD ?? DEFAULTS.keyword;

  const manifestPath = resolve(process.cwd(), options.manifest);
  // Absent file → an empty manifest; a file from another target or seed is an
  // error, because `--resume` would skip rows it never wrote.
  const manifest = loadManifest(manifestPath, options.seed, options.scale);
  if (existsSync(manifestPath)) {
    log(
      `\n${options.resume ? "resuming" : "continuing"} ${manifestPath}: ` +
        `${Object.keys(manifest.departments).length} departments, ` +
        `${Object.keys(manifest.users).length} users, ` +
        `${Object.keys(manifest.events).length} events already recorded`,
    );
  }

  const api = new DemoApi({
    staffKeyword: keyword,
    onRetry: (info) =>
      log(`  ↻ ${info.method} ${info.path} attempt ${info.attempt + 1} — ${info.reason}`),
  });

  const run: Run = {
    options,
    plan,
    api,
    manifest,
    manifestPath,
    phones: new Map(plan.users.map((user) => [user.shortname, user.phone])),
    warnings: 0,
    failures: 0,
  };

  // -------------------------------------------------------------------------
  // Preflight
  // -------------------------------------------------------------------------
  heading("preflight");
  const gate = await api
    .get<Record<string, unknown>>("/api/v1/event-type-groups", undefined, "")
    .then(() => "unexpectedly open")
    .catch((error: unknown) => {
      const status = error instanceof ApiFailure ? error.status : 0;
      if (status === 401) {
        return "gated on (401 unauthenticated — ENABLE_TEST_API is live)";
      }
      if (status === 404) {
        return "GATED OFF (404) — set ENABLE_TEST_API=1 on the target";
      }
      return `unreachable (${formatError(error)})`;
    });
  log(`  surface: ${gate}`);
  if (gate.startsWith("GATED OFF") || gate.startsWith("unreachable")) {
    throw new Error(`Cannot seed ${BASE_URL}: ${gate}.`);
  }

  const version = await servedVersion(async (path) => {
    const response = await fetch(`${BASE_URL}${path}`);
    return response.text();
  });
  log(`  target:  ${describeTarget()}`);
  log(`  version: served ${version} · local ${localVersion()}`);

  const existing = {
    departments: (await api.get<{ departments: unknown[] }>("/api/v1/departments", undefined)).departments,
    users: (await api.get<{ users: unknown[] }>("/api/v1/users", undefined)).users,
    eventTypes: (await api.get<{ eventTypes: unknown[] }>("/api/v1/event-types", undefined)).eventTypes,
    groups: (await api.get<{ groups: unknown[] }>("/api/v1/event-type-groups", undefined)).groups,
    kah: (await api.get<{ groups: unknown[] }>("/api/v1/kah-groups", undefined)).groups,
  };
  log(
    `  already there: ${existing.departments.length} departments · ${existing.users.length} users · ` +
      `${existing.eventTypes.length} event types · ${existing.groups.length} groups · ` +
      `${existing.kah.length} KAH groups`,
  );
  log(
    `  this run adds: ${plan.departments.length} departments · ${plan.users.length} users · ` +
      `${plan.eventTypes.length} event types · ${plan.eventTypeGroups.length} groups · ` +
      `${plan.kahGroups.length} KAH groups · ${plan.events.length} events`,
  );
  log(
    "  note: nothing here deletes. Users in particular cannot be removed again —\n" +
      "        the surface has no delete-user capability, by design.",
  );

  // -------------------------------------------------------------------------
  // Reference data
  // -------------------------------------------------------------------------
  const departmentId = new Map<string, string>();
  const userId = new Map<string, string>();
  const userPhone = new Map<string, string>();
  const groupId = new Map<string, string>();
  const typeId = new Map<string, string>();

  for (const [name, id] of Object.entries(manifest.departments)) {
    departmentId.set(name, id);
  }
  for (const [name, id] of Object.entries(manifest.users)) {
    userId.set(name, id);
  }
  for (const [name, id] of Object.entries(manifest.eventTypeGroups)) {
    groupId.set(name, id);
  }
  for (const [name, id] of Object.entries(manifest.eventTypes)) {
    typeId.set(name, id);
  }

  if (options.phases.includes("departments")) {
    await seedDepartments(run, departmentId);
  } else {
    for (const row of existing.departments as { id: string; name: string }[]) {
      departmentId.set(row.name, row.id);
    }
  }

  if (options.phases.includes("users")) {
    await seedUsers(run, departmentId, userId, userPhone);
  } else {
    for (const row of existing.users as { id: string; shortname: string; phone: string }[]) {
      userId.set(row.shortname, row.id);
      userPhone.set(row.shortname, row.phone);
    }
  }

  if (options.phases.includes("event-types")) {
    await seedEventTypes(run, groupId, typeId);
  } else {
    for (const row of existing.groups as { id: string; name: string }[]) {
      groupId.set(row.name, row.id);
    }
    for (const row of existing.eventTypes as { id: string; name: string }[]) {
      typeId.set(row.name, row.id);
    }
  }

  if (options.phases.includes("kah")) {
    await seedKahGroups(run, userId);
  }

  // The event phase resolves plan tokens (shortname, department name) through
  // the manifest, so every id the phases just reconciled goes into it first.
  for (const [name, id] of departmentId) {
    run.manifest.departments[name] = id;
  }
  for (const [name, id] of userId) {
    run.manifest.users[name] = id;
  }
  for (const [name, id] of groupId) {
    run.manifest.eventTypeGroups[name] = id;
  }
  for (const [name, id] of typeId) {
    run.manifest.eventTypes[name] = id;
  }
  saveManifest(manifestPath, run.manifest);

  // -------------------------------------------------------------------------
  // Events — canary first, then the gate, then the bulk
  // -------------------------------------------------------------------------
  if (!options.phases.includes("events")) {
    finish(run);
    return;
  }

  const planned =
    options.eventLimit === null
      ? plan.events
      : plan.events.slice(0, Math.max(options.eventLimit, 12));
  const canary = planned.filter((event) => event.key.startsWith("canary:"));
  const bulk = planned.filter((event) => !event.key.startsWith("canary:"));

  heading(`canary — ${canary.length} events, one per flavour, each read back`);
  const canaryResults = await writeEvents(run, canary, { verify: true });

  heading("canary results");
  for (const result of canaryResults) {
    const mark = result.verified ? "✓" : result.created ? "!" : "✗";
    log(
      `  ${mark} ${result.event.flavour.padEnd(19)} ${(result.event.title ?? "").padEnd(30)} ` +
        `${result.copies} cop${result.copies === 1 ? "y" : "ies"}  ${result.detail}`,
    );
  }
  const canaryFailed = canaryResults.filter((result) => !result.created);
  if (canaryFailed.length > 0) {
    log(
      `\n${canaryFailed.length} canary event(s) were refused. Nothing further was written — ` +
        `fix the body or the reference data, then re-run with --resume.`,
    );
    saveManifest(manifestPath, run.manifest);
    process.exitCode = 1;
    return;
  }

  heading("bulk pass");
  if (bulk.length === 0) {
    log("  nothing left to write.");
  } else if (!(await confirm(run, bulk.length))) {
    log("  declined — the canary dataset stands on its own. Re-run with --resume to continue.");
    saveManifest(manifestPath, run.manifest);
    return;
  } else {
    await writeEvents(run, bulk, { verify: false });
  }

  finish(run);
}

// ---------------------------------------------------------------------------
// Reference-data phases
// ---------------------------------------------------------------------------

async function seedDepartments(
  run: Run,
  departmentId: Map<string, string>,
): Promise<void> {
  heading(`departments — ${run.plan.departments.length} rows, parents first`);
  const readDepartments = () =>
    run.api.get<{ departments: { id: string; name: string }[] }>("/api/v1/departments", undefined);
  const absorb = (rows: { id: string; name: string }[]): void => {
    for (const row of rows) {
      departmentId.set(row.name, row.id);
    }
  };
  for (const department of run.plan.departments) {
    if (departmentId.has(department.name)) {
      continue;
    }
    // Re-read before every create: a create that timed out after the row
    // landed must not become a second calendar, and a department cannot be
    // removed again.
    absorb((await readDepartments()).departments);
    if (departmentId.has(department.name)) {
      log(`  · ${department.name} — already there`);
      continue;
    }
    const parentId = department.parentName ? departmentId.get(department.parentName) : undefined;
    if (department.parentName && !parentId) {
      throw new Error(`Parent "${department.parentName}" was never created for ${department.name}`);
    }
    await run.api.post("/api/v1/departments", {
      name: department.name,
      color: department.color,
      parentId: parentId ?? null,
    });
    absorb(
      (await retryUntil(
        readDepartments,
        (value) => value.departments.some((row) => row.name === department.name),
        READ_AFTER_WRITE_MS,
      )).departments,
    );
    const id = departmentId.get(department.name);
    if (!id) {
      throw new Error(
        `Created "${department.name}" but it never appeared in the list — check for an orphan calendar`,
      );
    }
    run.manifest.departments[department.name] = id;
    log(`  + ${department.name}${parentId ? ` (under ${department.parentName})` : ""}`);
  }
  saveManifest(run.manifestPath, run.manifest);
}

async function seedUsers(
  run: Run,
  departmentId: Map<string, string>,
  userId: Map<string, string>,
  userPhone: Map<string, string>,
): Promise<void> {
  heading(`users — ${run.plan.users.length} rows`);
  const missing = run.plan.users.filter((user) => !userId.has(user.shortname));
  log(`  ${run.plan.users.length - missing.length} already recorded, ${missing.length} to create`);

  const createOne = async (index: number): Promise<void> => {
    const user = missing[index];
    const departmentIds = [user.departmentName, ...user.accessDepartmentNames];
    if (departmentIds.some((name) => !departmentId.has(name))) {
      throw new Error(`${user.shortname}: department not resolved`);
    }
    const body: Record<string, unknown> = {
      name: user.name,
      shortname: user.shortname,
      phone: user.phone,
      email: user.email,
      birthday: user.birthday,
      role: user.role,
      status: user.status,
      departmentId: departmentId.get(user.departmentName),
      access: user.accessDepartmentNames.map((name) => ({
        calendarId: departmentId.get(name),
        role: "writer",
      })),
    };
    const response = await run.api.post<{ warnings?: string[] }>("/api/v1/users", body);
    for (const warning of response.warnings ?? []) {
      run.warnings += 1;
      run.manifest.warnings.push({ phase: "users", key: user.shortname, message: warning });
    }
    if ((index + 1) % 25 === 0) {
      log(`  … ${index + 1}/${missing.length} created`);
      saveManifest(run.manifestPath, run.manifest);
    }
  };

  await mapPool(missing, 4, (_user, index) => createOne(index), (error, user) => {
    run.failures += 1;
    run.manifest.failures.push({
      key: user.shortname,
      status: error instanceof ApiFailure ? error.status : 0,
      message: formatError(error),
    });
  });

  // One read reconciles ids (creates return none) and proves the count. It
  // waits, because `config:users` is cached per instance — see retryUntil.
  const list = await retryUntil(
    () =>
      run.api.get<{ users: { id: string; shortname: string; phone: string }[] }>(
        "/api/v1/users",
        undefined,
      ),
    (value) => missing.every((user) => value.users.some((row) => row.shortname === user.shortname)),
    READ_AFTER_WRITE_MS,
  );
  for (const row of list.users) {
    userId.set(row.shortname, row.id);
    userPhone.set(row.shortname, row.phone);
  }
  for (const user of run.plan.users) {
    const id = userId.get(user.shortname);
    if (id) {
      run.manifest.users[user.shortname] = id;
      userPhone.set(user.shortname, user.phone);
    }
  }
  saveManifest(run.manifestPath, run.manifest);
  const stillMissing = run.plan.users.filter((user) => !userId.has(user.shortname));
  log(`  ${run.plan.users.length - stillMissing.length}/${run.plan.users.length} present`);
  if (stillMissing.length > 0) {
    log(
      `  ${stillMissing.length} missing (${stillMissing
        .slice(0, 5)
        .map((user) => user.shortname)
        .join(", ")}…) — see the manifest's failures list`,
    );
  }
}

async function seedEventTypes(
  run: Run,
  groupId: Map<string, string>,
  typeId: Map<string, string>,
): Promise<void> {
  heading(`event types — ${run.plan.eventTypeGroups.length} groups, ${run.plan.eventTypes.length} types`);

  const readGroups = () =>
    run.api.get<{ groups: { id: string; name: string; collapsible: boolean }[] }>(
      "/api/v1/event-type-groups",
      undefined,
    );
  const absorbGroups = (rows: { id: string; name: string }[]): void => {
    for (const row of rows) {
      groupId.set(row.name, row.id);
    }
  };
  absorbGroups((await readGroups()).groups);
  for (const group of run.plan.eventTypeGroups) {
    if (groupId.has(group.name)) {
      continue;
    }
    await run.api.post("/api/v1/event-type-groups", { name: group.name });
    absorbGroups(
      (
        await retryUntil(
          readGroups,
          (value) => value.groups.some((row) => row.name === group.name),
          READ_AFTER_WRITE_MS,
        )
      ).groups,
    );
    const id = groupId.get(group.name);
    if (!id) {
      throw new Error(`Created group "${group.name}" but it never appeared in the list`);
    }
    run.manifest.eventTypeGroups[group.name] = id;
    log(`  + group ${group.name}`);
  }
  // Collapsible is its own narrow PATCH, exactly as the settings UI sends it.
  const groupFlags = await readGroups();
  absorbGroups(groupFlags.groups);
  for (const group of run.plan.eventTypeGroups) {
    const id = groupId.get(group.name);
    const current = groupFlags.groups.find((row) => row.id === id);
    if (id && current && current.collapsible !== group.collapsible) {
      await run.api.patch(`/api/v1/event-type-groups/${id}`, { collapsible: group.collapsible });
      log(`  ~ ${group.name} collapsible := ${group.collapsible}`);
    }
  }

  const readTypes = () =>
    run.api.get<{ eventTypes: { id: string; name: string }[] }>("/api/v1/event-types", undefined);
  const absorbTypes = (rows: { id: string; name: string }[]): void => {
    for (const row of rows) {
      typeId.set(row.name, row.id);
    }
  };
  absorbTypes((await readTypes()).eventTypes);
  for (const type of run.plan.eventTypes) {
    if (typeId.has(type.name)) {
      continue;
    }
    const groupIdValue = groupId.get(type.groupName);
    if (!groupIdValue) {
      throw new Error(`Group "${type.groupName}" for type "${type.name}" was never created`);
    }
    await run.api.post("/api/v1/event-types", {
      name: type.name,
      shortname: type.shortname,
      timeOptions: type.timeOptions,
      allowedLocations: type.allowedLocations,
      showRemarks: type.showRemarks,
      showInvitees: type.showInvitees,
      showLocation: type.showLocation,
      excludeFromClash: type.excludeFromClash,
      color: type.color,
      groupId: groupIdValue,
    });
    absorbTypes(
      (
        await retryUntil(
          readTypes,
          (value) => value.eventTypes.some((row) => row.name === type.name),
          READ_AFTER_WRITE_MS,
        )
      ).eventTypes,
    );
    const id = typeId.get(type.name);
    if (!id) {
      throw new Error(`Created type "${type.name}" but it never appeared in the list`);
    }
    run.manifest.eventTypes[type.name] = id;
    log(`  + ${type.name} (${type.timeOptions.join("/")})`);
  }
  saveManifest(run.manifestPath, run.manifest);
}

async function seedKahGroups(run: Run, userId: Map<string, string>): Promise<void> {
  heading(`KAH groups — ${run.plan.kahGroups.length} groups`);
  const existing = await run.api.get<{ groups: { id: string; name: string }[] }>(
    "/api/v1/kah-groups",
    undefined,
  );
  const names = new Set(existing.groups.map((group) => group.name));
  for (const group of run.plan.kahGroups) {
    if (names.has(group.name)) {
      log(`  · ${group.name} — already there`);
      continue;
    }
    const memberIds = group.memberShortnames
      .map((shortname) => userId.get(shortname))
      .filter((id): id is string => Boolean(id));
    if (memberIds.length < 2) {
      log(`  ! ${group.name} — fewer than two members resolved, skipped`);
      continue;
    }
    await run.api.post("/api/v1/kah-groups", {
      name: group.name,
      minPercentage: group.minPercentage,
      memberIds,
    });
    const after = await retryUntil(
      () => run.api.get<{ groups: { id: string; name: string }[] }>("/api/v1/kah-groups", undefined),
      (value) => value.groups.some((row) => row.name === group.name),
      READ_AFTER_WRITE_MS,
    );
    for (const row of after.groups) {
      names.add(row.name);
      run.manifest.kahGroups[row.name] = row.id;
    }
    log(`  + ${group.name} (min ${group.minPercentage}%, ${memberIds.length} members)`);
  }
  saveManifest(run.manifestPath, run.manifest);
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

interface EventResult {
  event: EventPlan;
  created: boolean;
  verified: boolean;
  copies: number;
  detail: string;
}

/**
 * Write a batch of events, two organizer streams at a time.
 *
 * Pooling over **organizers** rather than events keeps the number of live
 * sessions equal to the concurrency, and each stream reuses its own login. The
 * organizer is the acting session user, so this is what makes the dataset look
 * like it was written by many people rather than by one admin.
 */
async function writeEvents(
  run: Run,
  events: EventPlan[],
  options: { verify: boolean },
): Promise<EventResult[]> {
  const pending = events.filter((event) => !run.manifest.events[event.key]);
  const skipped = events.length - pending.length;
  if (skipped > 0) {
    log(`  ${skipped} already in the manifest, skipped`);
  }
  if (pending.length === 0) {
    return events.map((event) => ({
      event,
      created: true,
      verified: false,
      copies: run.manifest.events[event.key]?.calendars.length ?? 0,
      detail: "from manifest",
    }));
  }

  const byOrganizer = new Map<string, EventPlan[]>();
  const queue: EventPlan[] = [];
  for (const event of pending) {
    if (!run.phones.has(event.organizer)) {
      run.failures += 1;
      run.manifest.failures.push({
        key: event.key,
        status: 0,
        message: `organizer ${event.organizer} has no phone — was the users phase run?`,
      });
      continue;
    }
    queue.push(event);
  }
  for (const event of queue) {
    const list = byOrganizer.get(event.organizer) ?? [];
    list.push(event);
    byOrganizer.set(event.organizer, list);
  }
  const streams = [...byOrganizer.entries()].map(
    ([shortname, list]) => [run.phones.get(shortname) as string, list] as const,
  );
  log(
    `  ${queue.length} events across ${streams.length} organizers, ` +
      `${run.options.concurrency} stream(s) at a time`,
  );

  const results: EventResult[] = [];
  let done = 0;
  let stopped = false;
  const started = Date.now();

  await mapPool(streams, run.options.concurrency, async ([phone, list]) => {
    if (stopped) {
      return false;
    }
    const cookie = await run.api.staff(phone);
    for (const event of list) {
      if (stopped) {
        return false;
      }
      const result = await writeOne(run, event, cookie, options.verify);
      results.push(result);
      done += 1;
      if (!result.created) {
        log(`  ✗ ${event.key} — ${result.detail}`);
      }
      if (done % 25 === 0) {
        const seconds = Math.max(1, Math.round((Date.now() - started) / 1000));
        const rate = done / seconds;
        const eta = Math.round(((queue.length - done) / Math.max(rate, 0.01)) / 60);
        log(`  … ${done}/${queue.length} (${rate.toFixed(2)}/s, ~${eta} min left)`);
        saveManifest(run.manifestPath, run.manifest);
      }
      if (run.failures >= MAX_FAILURES) {
        stopped = true;
        log(
          `  ${run.failures} events refused — stopping rather than repeating the same ` +
            `failure ${queue.length - done} more times. See ${run.manifestPath}.`,
        );
        return false;
      }
    }
    return true;
  });

  saveManifest(run.manifestPath, run.manifest);
  return results;
}

async function writeOne(
  run: Run,
  event: EventPlan,
  cookie: string,
  verify: boolean,
): Promise<EventResult> {
  const body = buildEventBody(run, event);
  if (typeof body === "string") {
    run.failures += 1;
    run.manifest.failures.push({ key: event.key, status: 0, message: body });
    return { event, created: false, verified: false, copies: 0, detail: body };
  }

  let response: { eventId?: string; copies?: { calendarId: string; googleEventId: string }[] };
  try {
    response = await run.api.post<{ eventId?: string; copies?: { calendarId: string; googleEventId: string }[] }>(
      "/api/v1/events",
      body,
      cookie,
    );
  } catch (error) {
    run.failures += 1;
    const message = formatError(error);
    run.manifest.failures.push({
      key: event.key,
      status: error instanceof ApiFailure ? error.status : 0,
      message,
    });
    return { event, created: false, verified: false, copies: 0, detail: message };
  }

  const eventId = response.eventId ?? "";
  const copies = response.copies ?? [];
  run.manifest.events[event.key] = {
    key: event.key,
    flavour: event.flavour,
    organizer: event.organizer,
    eventId,
    date: event.start.slice(0, 10),
    calendars: copies.map((copy) => copy.calendarId),
    googleEventIds: copies.map((copy) => copy.googleEventId),
  };

  // A registration event is only honest once people are in it: the toggle is a
  // separate call made *as each registrant*, which is how the UI does it.
  let registered = 0;
  if (event.registrationEnabled) {
    registered = await registerPeople(run, event, eventId, copies);
  }

  if (!verify) {
    return {
      event,
      created: true,
      verified: false,
      copies: copies.length,
      detail: registered > 0 ? `${registered} registered` : "",
    };
  }

  const check = await readBack(run, event, cookie, eventId, copies);
  return {
    event,
    created: true,
    verified: check.ok,
    copies: copies.length,
    detail: check.detail + (registered > 0 ? ` · ${registered} registered` : ""),
  };
}

/** Turn a plan row into the wizard's save payload, resolving tokens to ids. */
function buildEventBody(run: Run, event: EventPlan): Record<string, unknown> | string {
  const { manifest } = run;
  const inviteeUserIds: string[] = [];
  for (const shortname of event.inviteeShortnames) {
    const id = manifest.users[shortname];
    if (!id) {
      return `invitee ${shortname} has no id — was the users phase run?`;
    }
    inviteeUserIds.push(id);
  }
  const inviteeDepartments: string[] = [];
  for (const name of event.inviteeDepartmentNames) {
    const id = manifest.departments[name];
    if (id) {
      inviteeDepartments.push(id);
    }
  }
  const pinnedDepartments = event.pinnedDepartmentNames
    .map((name) => manifest.departments[name])
    .filter((id): id is string => Boolean(id));

  if (inviteeDepartments.length === 0 && inviteeUserIds.length === 0) {
    return "no participants — the write path derives no target calendar";
  }

  return {
    title: event.title,
    remarks: event.remarks,
    timeOption: event.timeOption,
    startAmPm: event.startAmPm,
    endAmPm: event.endAmPm,
    start: event.start,
    end: event.end,
    eventType: event.eventType,
    inviteeUserIds,
    inviteeDepartments,
    ownerOnlyEdits: event.ownerOnlyEdits,
    outOfCamp: event.outOfCamp,
    overseas: event.overseas,
    pinned: event.pinned,
    pinnedDepartments,
    location: event.location,
    registrationEnabled: event.registrationEnabled,
    registrationCap: event.registrationCap,
    recurrence: event.recurrence,
    // No push: the fake users have no subscriptions, and the dispatch is
    // best-effort anyway — sending nothing keeps the run honest and quiet.
    notify: false,
  };
}

/**
 * Register people on a registration event, each as themselves.
 *
 * The registrants are picked from the **same department** as one of the event's
 * copies, so the self-toggle is a call that user's own dashboard could make, and
 * so a capped event actually reaches its cap and Register renders disabled.
 */
async function registerPeople(
  run: Run,
  event: EventPlan,
  eventId: string,
  copies: { calendarId: string }[],
): Promise<number> {
  if (!eventId || copies.length === 0) {
    return 0;
  }
  const calendarId = copies[0].calendarId;
  const departmentName =
    Object.keys(run.manifest.departments).find((name) => run.manifest.departments[name] === calendarId) ??
    "";
  const pool = run.plan.users
    .filter(
      (user) =>
        user.status === "active" &&
        user.role === "user" &&
        user.shortname !== event.organizer &&
        (departmentName === "" || user.departmentName === departmentName),
    )
    // One fewer than the cap, because the organizer is already an explicit
    // participant on the event they created: the canary proved the cap counts
    // that seat, so filling the remaining ones is what lands the modal on
    // `2 / 2` with Register rendered disabled — the state worth testing.
    .slice(0, Math.max(0, (event.registrationCap ?? 6) - 1));

  let registered = 0;
  for (const user of pool) {
    let cookie: string;
    try {
      cookie = await run.api.staff(user.phone);
    } catch (error) {
      run.warnings += 1;
      run.manifest.warnings.push({
        phase: "registration",
        key: event.key,
        message: `${user.shortname}: sign-in failed — ${formatError(error)}`,
      });
      continue;
    }
    // A 404 here is almost always the same cache, not a missing event: the
    // target resolver reads through it, and the instance that has not seen the
    // write yet says "no such event". Give it the same chance the read-back gets.
    let lastError: unknown;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        await run.api.post(`/api/v1/events/${eventId}/registration`, undefined, cookie, {
          calendarId,
          date: event.start.slice(0, 10),
        });
        registered += 1;
        lastError = undefined;
        break;
      } catch (error) {
        const status = error instanceof ApiFailure ? error.status : 0;
        if (/is full/i.test(formatError(error))) {
          // The cap is the whole point of a capped event: arriving at it is the
          // outcome being tested, not a failure to report.
          lastError = undefined;
          break;
        }
        lastError = error;
        if (status !== 404) {
          break;
        }
        await sleep(3_000);
      }
    }
    if (lastError) {
      // A refused registration is a finding, not a failed run: the event exists.
      run.warnings += 1;
      run.manifest.warnings.push({
        phase: "registration",
        key: event.key,
        message: `${user.shortname}: ${formatError(lastError)}`,
      });
    }
  }
  return registered;
}

/**
 * Read a canary event back through the grid's own read, and check the fields the
 * write path is supposed to have honoured. A create that answers 201 and then
 * does not appear on the calendar is the failure this whole stage exists to
 * catch before it is repeated nine hundred more times.
 */
async function readBack(
  run: Run,
  event: EventPlan,
  cookie: string,
  eventId: string,
  copies: { calendarId: string }[],
): Promise<{ ok: boolean; detail: string }> {
  if (!eventId || copies.length === 0) {
    return { ok: false, detail: "no eventId or copies came back" };
  }
  const date = event.start.slice(0, 10);
  const from = shiftDate(date, -3);
  const to = shiftDate(date, 27);
  const problems: string[] = [];

  // The grid read is cache-backed, and that cache is per instance too — the
  // invalidation that follows the write clears the instance that served it. So
  // the read-back waits out the fresh window rather than concluding the event
  // was never written.
  const list = await retryUntil(
    () =>
      run.api.get<{ events: Record<string, unknown>[] }>("/api/v1/events", {
        calendarId: copies[0].calendarId,
        from,
        to,
      }, cookie),
    (value) => value.events.some((row) => row.eventId === eventId),
    READ_AFTER_WRITE_MS,
  );
  const found = list.events.find((row) => row.eventId === eventId);
  if (!found) {
    return { ok: false, detail: `not on ${copies[0].calendarId} in ${from}…${to}` };
  }

  if (found.timeOption !== event.timeOption) {
    problems.push(`timeOption ${String(found.timeOption)} ≠ ${event.timeOption}`);
  }
  if (found.overseas !== event.overseas) {
    problems.push(`overseas ${String(found.overseas)} ≠ ${String(event.overseas)}`);
  }
  if (found.outOfCamp !== event.outOfCamp) {
    problems.push(`outOfCamp ${String(found.outOfCamp)} ≠ ${String(event.outOfCamp)}`);
  }
  if (found.pinned !== event.pinned) {
    problems.push(`pinned ${String(found.pinned)} ≠ ${String(event.pinned)}`);
  }
  if (found.external === true) {
    problems.push("marked external — the notes block did not round-trip");
  }
  if (event.recurrence && !found.recurrenceSummary) {
    problems.push("no recurrenceSummary on a repeating event");
  }
  if (event.registrationEnabled && found.registrationEnabled !== true) {
    problems.push("registration flag not stored");
  }
  if (event.registrationEnabled && found.ownerOnlyEdits !== true) {
    problems.push("registration did not force the organizer-only lock");
  }
  if (event.timeOption === "half" && found.startAmPm !== event.startAmPm) {
    problems.push(`half-day indicator ${String(found.startAmPm)} ≠ ${event.startAmPm}`);
  }

  return {
    ok: problems.length === 0,
    detail: problems.length === 0 ? event.expect : problems.join("; "),
  };
}

function shiftDate(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d) + days * 86_400_000);
  return date.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Confirmation + summary
// ---------------------------------------------------------------------------

function confirm(run: Run, remaining: number): Promise<boolean> {
  if (run.options.yes) {
    log(`  --yes: writing the remaining ${remaining} events.`);
    return Promise.resolve(true);
  }
  log(
    `  The canary looks right. Next: ${remaining} more events, each a real Google write\n` +
      "  across one or more department calendars. Expect 20–45 minutes, and remember that\n" +
      "  none of it can be undone by this tool.\n" +
      `  Manifest: ${run.manifestPath}`,
  );
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolveConfirm) => {
    rl.question("  Write them? Type yes to continue: ", (answer) => {
      rl.close();
      resolveConfirm(answer.trim().toLowerCase() === "yes");
    });
  });
}

function finish(run: Run): void {
  saveManifest(run.manifestPath, run.manifest);
  const events = Object.keys(run.manifest.events).length;
  // The manifest is a permanent inventory, so it still holds refusals from
  // earlier runs that this run may well have written round. Reporting those as
  // this run's would make a clean --resume look like a failure; the entries this
  // run appended are the last `run.failures`, since nothing else writes here.
  const thisRun = run.failures > 0 ? run.manifest.failures.slice(-run.failures) : [];
  const earlier = run.manifest.failures.length - thisRun.length;
  heading("done");
  log(`  events recorded: ${events}`);
  log(`  warnings:        ${run.manifest.warnings.length}`);
  log(`  refusals:        ${thisRun.length}`);
  if (earlier > 0) {
    log(`  earlier runs:    ${earlier} refusal(s) on file — a later run retries them`);
  }
  log(`  manifest:        ${run.manifestPath}`);
  if (thisRun.length > 0) {
    log("\n  refusals:");
    for (const failure of thisRun.slice(0, 10)) {
      log(`    ${failure.key} (${failure.status}) ${failure.message}`);
    }
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(`\nDemo seeding stopped: ${formatError(error)}`);
  process.exitCode = 1;
});
