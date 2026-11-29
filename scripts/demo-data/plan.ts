/**
 * The fake-data **plan** — pure, seeded, and I/O-free.
 *
 * Everything the seed run will create is decided here, as plain objects, before
 * a single request leaves the process. That split is the whole reason the
 * generator is trustworthy: `--dry-run` costs nothing because building the plan
 * touches no network, and a fixed seed makes the same run produce the same
 * dataset, so a failure at event 743 is reproducible rather than folklore.
 *
 * Ids do not appear anywhere in here. A create over `/api/v1` answers
 * `{ok: true}` without echoing an id, so rows are addressed by the **identity
 * this file invents** — the department name, the user's phone, the type's name —
 * and the seed resolves those tokens to uuids from the list endpoints after each
 * phase. It also means a re-run matches its own rows instead of duplicating them.
 *
 * The constraints encoded below are the ones the write path enforces and a
 * generator otherwise learns about from 900 rejected requests:
 *
 * - an event type's `timeOptions` and `allowedLocations` **clamp** what an event
 *   may be (`resolveEventTime` / `clampOutOfCamp`), so every flavour names a type
 *   that actually allows it;
 * - a weekly series must start on one of its own `byWeekday` days, or
 *   `validateRecurrence` refuses it;
 * - the organizer's home calendar is not a copy target unless the organizer is
 *   tagged as an invitee, so `inviteeShortnames` always includes the organizer;
 * - `full` and `half` events carry `00:00:00` as their time part and an
 *   **inclusive** end date, while `range` events carry real times.
 */

// ---------------------------------------------------------------------------
// Scale
// ---------------------------------------------------------------------------

export type Scale = "small" | "medium" | "stress";

export interface ScaleSpec {
  departments: number;
  users: number;
  eventTypeGroups: number;
  eventTypes: number;
  kahGroups: number;
  /** Relative event counts; see {@link FLAVOUR_COUNTS}. */
  eventFactor: number;
}

export const SCALES: Record<Scale, ScaleSpec> = {
  // A quick look at every shape, cheap enough to run against a live preview.
  small: {
    departments: 8,
    users: 24,
    eventTypeGroups: 2,
    eventTypes: 6,
    kahGroups: 1,
    eventFactor: 0.045,
  },
  medium: {
    departments: 14,
    users: 60,
    eventTypeGroups: 3,
    eventTypes: 10,
    kahGroups: 2,
    eventFactor: 0.25,
  },
  stress: {
    departments: 25,
    users: 200,
    eventTypeGroups: 4,
    eventTypes: 14,
    kahGroups: 3,
    eventFactor: 1,
  },
};

/** The fixed palette of `src/lib/events/eventColors.ts`, in that order. */
const EVENT_COLORS = [
  "blue",
  "green",
  "red",
  "violet",
  "orange",
  "cyan",
  "grape",
  "teal",
  "yellow",
  "pink",
] as const;

// ---------------------------------------------------------------------------
// Seeded randomness
// ---------------------------------------------------------------------------

/** mulberry32 — 32-bit, deterministic, and good enough for fake people. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rng = () => number;

function int(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

function pick<T>(rng: Rng, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)];
}

// ---------------------------------------------------------------------------
// Civil dates, in UTC day numbers so no local timezone can shift one
// ---------------------------------------------------------------------------

const DAY_MS = 86_400_000;

function toDay(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function toIso(day: number): string {
  const date = new Date(day * DAY_MS);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** 0 = Sunday … 6 = Saturday, matching `RecurrenceRule.byWeekday`. */
function weekdayOf(day: number): number {
  return new Date(day * DAY_MS).getUTCDay();
}

function isWeekday(day: number): boolean {
  const w = weekdayOf(day);
  return w >= 1 && w <= 5;
}

// ---------------------------------------------------------------------------
// Plan shapes
// ---------------------------------------------------------------------------

export interface DepartmentPlan {
  name: string;
  color: string;
  /** Parent's name, or null for a top-level department. */
  parentName: string | null;
  depth: number;
}

export interface UserPlan {
  shortname: string;
  name: string;
  phone: string;
  email: string;
  birthday: string;
  role: "user" | "admin";
  status: "active" | "inactive";
  departmentName: string;
  /** Extra cross-department grants, by department name. */
  accessDepartmentNames: string[];
}

export interface EventTypeGroupPlan {
  name: string;
  collapsible: boolean;
}

export interface EventTypePlan {
  name: string;
  shortname: string;
  groupName: string;
  timeOptions: ("range" | "full" | "half")[];
  allowedLocations: ("in" | "out" | "overseas")[];
  showRemarks: boolean;
  showInvitees: boolean;
  showLocation: boolean;
  excludeFromClash: boolean;
  color: string;
}

export interface KahGroupPlan {
  name: string;
  minPercentage: number;
  memberShortnames: string[];
}

export interface RecurrencePlan {
  freq: "daily" | "weekly" | "monthly" | "yearly";
  interval: number;
  byWeekday?: number[];
  count?: number;
}

export type Flavour =
  | "timed"
  | "full-day"
  | "half-day"
  | "multi-day"
  | "overseas"
  | "recurring-weekly"
  | "recurring-other"
  | "registration"
  | "cross-department"
  | "clash"
  | "pinned";

export interface EventPlan {
  /** Stable manifest key — never reused, so `--resume` can skip it. */
  key: string;
  flavour: Flavour;
  /** Shortname of the user who creates it, and therefore its organizer. */
  organizer: string;
  title: string;
  remarks: string;
  eventType: string;
  timeOption: "range" | "full" | "half";
  startAmPm: "" | "AM" | "PM";
  endAmPm: "" | "AM" | "PM";
  start: string;
  end: string;
  inviteeShortnames: string[];
  inviteeDepartmentNames: string[];
  ownerOnlyEdits: boolean;
  outOfCamp: boolean;
  overseas: boolean;
  pinned: boolean;
  pinnedDepartmentNames: string[];
  location: string;
  registrationEnabled: boolean;
  registrationCap: number | null;
  recurrence: RecurrencePlan | null;
  /** For a registration event: who registers themselves afterwards. */
  registrantShortnames: string[];
  /** What the canary read-back checks, in words a human reads. */
  expect: string;
}

export interface DemoPlan {
  scale: Scale;
  seed: number;
  today: string;
  windowFrom: string;
  windowTo: string;
  departments: DepartmentPlan[];
  users: UserPlan[];
  eventTypeGroups: EventTypeGroupPlan[];
  eventTypes: EventTypePlan[];
  kahGroups: KahGroupPlan[];
  events: EventPlan[];
}

// ---------------------------------------------------------------------------
// Reference data
// ---------------------------------------------------------------------------

/**
 * The organisation this dataset belongs to: **Marina Formation HQ**, a combined-
 * arms formation headquarters. Everything else in this file is vocabulary that
 * has to agree with it — the event types are the ones such a formation keeps, the
 * titles are the ones its people type, the locations are its camps.
 *
 * Departments are named the way the formation names them: a staff-function code
 * at the top (`J3`, `PERS`), a numbered sub-unit below it (`Ops 1`), a troop at
 * the leaf (`1 Tp`). Five characters is not an arbitrary cap — it is what fits on
 * a door plaque, and it is what keeps the filter dialog's
 * `Parent (Department)` labels on one line.
 */
const DEPARTMENT_ROOTS = ["J3", "J4", "J6", "MED", "TRN", "TC", "QM", "PERS"];

/** The two sub-units under each of the first six roots, in root order. */
const DEPARTMENT_CHILDREN: [string, string][] = [
  ["Ops 1", "Ops 2"], // J3 — operations
  ["Log 1", "Log 2"], // J4 — logistics
  ["Sig 1", "Sig 2"], // J6 — signals
  ["Med 1", "Med 2"], // MED — medical
  ["Mot 1", "Mot 2"], // TRN — transport
  ["Coy 1", "Coy 2"], // TC — training establishment
];

/** The troop under the first five sub-units, in sub-unit order. */
const DEPARTMENT_GRANDCHILDREN = ["1 Tp", "2 Tp", "1 Mot", "2 Mot", "Tp A"];

const SURNAMES = [
  "Tan",
  "Lim",
  "Lee",
  "Ng",
  "Wong",
  "Goh",
  "Chua",
  "Ong",
  "Koh",
  "Teo",
  "Chong",
  "Yeo",
  "Poh",
  "Lam",
  "Seah",
  "Soh",
  "Fong",
  "Tay",
  "Sim",
  "Chan",
];

const GIVEN_NAMES = [
  "Wei Ming",
  "Jia Hui",
  "Zhi Hao",
  "Xiu Ying",
  "Jun Jie",
  "Mei Ling",
  "Kai Weng",
  "Chin Han",
  "Li Jun",
  "Siu Fong",
  "Wai Keat",
  "Peng Seng",
  "Ai Lin",
  "Boon Chye",
  "Hui Min",
  "Teck Choon",
  "Yee Ping",
  "Kok Wai",
  "Swee Lian",
  "Chee Keong",
];

const GROUP_NAMES = ["Leave", "Duty", "Training", "Admin"];

/** Key Appointment Holder groups, named for the echelon they sit at. */
const KAH_GROUP_NAMES = ["Fdn KAH", "Bde KAH", "Coy KAH"];

/**
 * Fourteen types chosen so every event flavour has a type that legally allows
 * it, and so the settings page exercises the policy knobs the UI offers: a type
 * with remarks off, one with invitees off, one whose Location step is hidden,
 * and one informational type excluded from clash detection.
 */
const TYPE_BLUEPRINTS: {
  name: string;
  shortname: string;
  group: number;
  timeOptions: ("range" | "full" | "half")[];
  allowedLocations: ("in" | "out" | "overseas")[];
  showRemarks?: boolean;
  showInvitees?: boolean;
  showLocation?: boolean;
  excludeFromClash?: boolean;
}[] = [
  {
    name: "Annual Leave",
    shortname: "AL",
    group: 0,
    timeOptions: ["range", "full", "half"],
    allowedLocations: ["in", "out", "overseas"],
  },
  {
    name: "In-Camp Duty",
    shortname: "ICD",
    group: 1,
    timeOptions: ["range", "full"],
    allowedLocations: ["in"],
  },
  {
    name: "Course",
    shortname: "CRS",
    group: 2,
    timeOptions: ["full", "range"],
    allowedLocations: ["in", "out"],
  },
  {
    name: "Half-Day Pass",
    shortname: "HDP",
    group: 0,
    timeOptions: ["half"],
    allowedLocations: ["in", "out"],
  },
  {
    name: "Overseas Attachment",
    shortname: "OA",
    group: 2,
    timeOptions: ["range", "full"],
    allowedLocations: ["out", "overseas"],
  },
  {
    name: "Field Camp",
    shortname: "FC",
    group: 1,
    timeOptions: ["range", "full", "half"],
    allowedLocations: ["out", "in"],
  },
  {
    // Location step hidden and one allowed category: the write path pins the
    // category and drops any specific location.
    name: "Parade",
    shortname: "PRD",
    group: 1,
    timeOptions: ["range"],
    allowedLocations: ["in"],
    showLocation: false,
  },
  {
    // Remarks off: the server clears the title and renders it from the recipe.
    name: "Standing Notice",
    shortname: "SN",
    group: 3,
    timeOptions: ["range", "full"],
    allowedLocations: ["in"],
    showRemarks: false,
  },
  {
    // Invitees off: attendees beyond the organizer are dropped on save.
    name: "Broadcast",
    shortname: "BC",
    group: 3,
    timeOptions: ["range"],
    allowedLocations: ["in", "out"],
    showInvitees: false,
  },
  {
    name: "Public Notice",
    shortname: "PN",
    group: 3,
    timeOptions: ["range"],
    allowedLocations: ["in"],
    excludeFromClash: true,
  },
  {
    name: "Movement Order",
    shortname: "MO",
    group: 1,
    timeOptions: ["range"],
    allowedLocations: ["in", "out"],
  },
  {
    name: "Residential Course",
    shortname: "RC",
    group: 2,
    timeOptions: ["full", "range"],
    allowedLocations: ["out", "overseas"],
  },
  {
    name: "Sports & Games",
    shortname: "SG",
    group: 1,
    timeOptions: ["half"],
    allowedLocations: ["in"],
  },
  {
    name: "Registration",
    shortname: "REG",
    group: 3,
    timeOptions: ["range", "full"],
    allowedLocations: ["in", "out"],
  },
];

// ---------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------

function buildDepartments(count: number): DepartmentPlan[] {
  const rows: DepartmentPlan[] = [];
  const roots = DEPARTMENT_ROOTS.slice(0, Math.min(DEPARTMENT_ROOTS.length, count));
  roots.forEach((name, index) => {
    rows.push({
      name,
      color: EVENT_COLORS[index % EVENT_COLORS.length],
      parentName: null,
      depth: 0,
    });
  });
  // Two children under each of the first six roots.
  for (let i = 0; rows.length < count && i < Math.min(6, roots.length); i += 1) {
    for (const name of DEPARTMENT_CHILDREN[i]) {
      if (rows.length >= count) {
        break;
      }
      rows.push({
        name,
        color: EVENT_COLORS[(i + rows.length) % EVENT_COLORS.length],
        parentName: roots[i],
        depth: 1,
      });
    }
  }
  // One grandchild under the first child of the first five roots.
  const firstChildren = rows.filter((row) => row.depth === 1);
  for (let i = 0; rows.length < count && i < Math.min(5, firstChildren.length); i += 1) {
    rows.push({
      name: DEPARTMENT_GRANDCHILDREN[i],
      color: EVENT_COLORS[(i + 3) % EVENT_COLORS.length],
      parentName: firstChildren[i].name,
      depth: 2,
    });
  }
  return rows;
}

/**
 * `Tan Wei Ming` → `TANWM`: the surname, then the initial of each given word —
 * how a roster of this kind actually abbreviates a name. A digit is appended on
 * a collision because `users.shortname` is unique-indexed, and with these pools
 * it does fire exactly once (`YEO` + `KW` twice in two hundred people), which is
 * the whole reason the guard is there: widening the pools cannot break the run.
 */
function shortnameFor(name: string, used: Set<string>): string {
  const [surname, ...given] = name.split(" ");
  const base = (surname.slice(0, 3) + given.map((word) => word[0]).join("")).toUpperCase();
  let candidate = base;
  for (let n = 2; used.has(candidate); n += 1) {
    candidate = `${base}${n}`;
  }
  used.add(candidate);
  return candidate;
}

/**
 * A plausible mobile number, derived arithmetically from the row index.
 *
 * It must not draw from the PRNG: the whole plan is one seeded stream, and a
 * draw here would shift every date and participant that comes after it, so the
 * events already written would no longer line up with their manifest keys.
 * 104729 is coprime with 10⁷, so the low eight digits are distinct per index.
 */
function phoneFor(index: number): string {
  return String(80_000_000 + ((index * 104_729 + 3_182_811) % 10_000_000));
}

/**
 * Users, deliberately including the rows that make a test honest: one with no
 * email at all, a few inactive, a handful with cross-department grants, and the
 * five admins parked at the end of the list so the event phase — which signs in
 * as staff, and a staff login refuses an admin — can never pick one.
 */
function buildUsers(count: number, departments: DepartmentPlan[]): UserPlan[] {
  // Weighted pool: leaves hold the most people, a top-level department a few.
  const pool: string[] = [];
  for (const department of departments) {
    const weight = department.depth === 2 ? 3 : department.depth === 1 ? 2 : 1;
    for (let i = 0; i < weight; i += 1) {
      pool.push(department.name);
    }
  }

  const adminFrom = count - 5;
  const inactiveFrom = adminFrom - 5;

  const rows: UserPlan[] = [];
  const usedShortnames = new Set<string>();
  for (let i = 0; i < count; i += 1) {
    // A stride across the given names, not a slow walk: pairing the surname
    // cycle with `7i` (coprime with the pool size) makes every one of the 200
    // rows a distinct person instead of ten copies of the same name.
    const given = GIVEN_NAMES[(i * 7 + Math.floor(i / SURNAMES.length)) % GIVEN_NAMES.length];
    const name = `${SURNAMES[i % SURNAMES.length]} ${given}`;
    const shortname = shortnameFor(name, usedShortnames);
    rows.push({
      shortname,
      name,
      phone: phoneFor(i),
      // The reserved `.test` TLD: an ACL grant can never reach a real mailbox.
      email: i === 0 ? "" : `${shortname.toLowerCase()}@demo.test`,
      birthday: toIso(toDay("1980-01-01") + ((i * 37) % 3_650)),
      role: i >= adminFrom ? "admin" : "user",
      status: i >= inactiveFrom && i < adminFrom ? "inactive" : "active",
      departmentName: pool[i % pool.length],
      accessDepartmentNames:
        i < 20 && departments.length > 1 ? [departments[(i + 7) % departments.length].name] : [],
    });
  }
  return rows;
}

function buildEventTypes(count: number, groupCount: number): EventTypePlan[] {
  return TYPE_BLUEPRINTS.slice(0, count).map((blueprint, index) => ({
    name: blueprint.name,
    shortname: blueprint.shortname,
    groupName: GROUP_NAMES[blueprint.group % groupCount],
    timeOptions: [...blueprint.timeOptions],
    allowedLocations: [...blueprint.allowedLocations],
    showRemarks: blueprint.showRemarks ?? true,
    showInvitees: blueprint.showInvitees ?? true,
    showLocation: blueprint.showLocation ?? true,
    excludeFromClash: blueprint.excludeFromClash ?? false,
    color: EVENT_COLORS[index % EVENT_COLORS.length],
  }));
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

/** Notes that read like something a person typed, on the events that keep one. */
const REMARKS = [
  "Coordinated with the section duty officer.",
  "Full kit; muster at the main gate.",
  "Cover arranged with the second shift.",
  "Transport booked through the movement cell.",
  "Report to the training cell on arrival.",
  "Contingent on the weather at the range.",
];

/** How many of each flavour a full stress run writes. */
const FLAVOUR_COUNTS: { flavour: Flavour; count: number }[] = [
  { flavour: "timed", count: 380 },
  { flavour: "full-day", count: 120 },
  { flavour: "half-day", count: 80 },
  { flavour: "multi-day", count: 90 },
  { flavour: "overseas", count: 70 },
  { flavour: "recurring-weekly", count: 24 },
  { flavour: "recurring-other", count: 36 },
  { flavour: "registration", count: 30 },
  { flavour: "cross-department", count: 120 },
  { flavour: "clash", count: 30 },
  { flavour: "pinned", count: 10 },
];

interface EventContext {
  rng: Rng;
  fromDay: number;
  toDay: number;
  todayDay: number;
  types: EventTypePlan[];
  departments: DepartmentPlan[];
  /** Users that may organize or attend: active, and not admin-role. */
  roster: UserPlan[];
  /** Shortnames tagged in KAH groups, so overseas events drive a breach. */
  kahMembers: string[];
}

/** The fields every flavour shares, so each branch only states its own. */
function baseBody(organizer: UserPlan) {
  return {
    organizer: organizer.shortname,
    remarks: "",
    ownerOnlyEdits: false,
    outOfCamp: false,
    overseas: false,
    pinned: false,
    pinnedDepartmentNames: [] as string[],
    location: "",
    registrationEnabled: false,
    registrationCap: null as number | null,
    recurrence: null as RecurrencePlan | null,
    registrantShortnames: [] as string[],
  };
}

/** A weekday inside the window, so the calendar does not look machine-made. */
function weekdayInWindow(context: EventContext): number {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const day = int(context.rng, context.fromDay, context.toDay);
    if (isWeekday(day)) {
      return day;
    }
  }
  return context.todayDay;
}

/**
 * The types a flavour may legally use.
 *
 * Both halves of the pair matter: the type's `timeOptions` clamp the datetime
 * option, and its `allowedLocations` clamp the category the flags imply — so a
 * flavour that sets `outOfCamp` must name a type that allows `out`, or the write
 * path quietly clamps it back to in-camp and the dataset says something the plan
 * never asked for. Every flavour therefore pins the **category it will send**,
 * and {@link validatePlan} re-checks exactly that pairing.
 */
function typesAllowing(context: EventContext, flavour: Flavour): EventTypePlan[] {
  const wanted = (option: "range" | "full" | "half", category: "in" | "out" | "overseas") =>
    context.types.filter(
      (type) => type.timeOptions.includes(option) && type.allowedLocations.includes(category),
    );
  switch (flavour) {
    case "timed":
    case "cross-department":
    case "pinned":
      return wanted("range", "in");
    case "clash":
      // A clash group needs a type that is neither excluded from clash
      // detection nor stripped of its attendees.
      return wanted("range", "in").filter((type) => !type.excludeFromClash && type.showInvitees);
    case "recurring-weekly":
    case "recurring-other":
      return wanted("range", "in").filter((type) => !type.excludeFromClash);
    case "registration":
      return wanted("range", "in").filter((type) => type.showInvitees);
    case "full-day":
      return wanted("full", "in");
    case "half-day":
      return wanted("half", "in");
    case "multi-day":
      return wanted("full", "out");
    case "overseas":
      return wanted("full", "overseas");
  }
}

function inviteesFor(context: EventContext, organizer: UserPlan, extra: number): string[] {
  const ids = new Set<string>([organizer.shortname]);
  let guard = 0;
  while (ids.size < extra + 1 && guard < 40) {
    ids.add(pick(context.rng, context.roster).shortname);
    guard += 1;
  }
  return [...ids];
}

/** The first date on or after `day` whose weekday is in `weekdays`. */
function nextWeekday(day: number, weekdays: number[]): number {
  for (let offset = 0; offset < 7; offset += 1) {
    if (weekdays.includes(weekdayOf(day + offset))) {
      return day + offset;
    }
  }
  return day;
}

/**
 * The canary events — one per flavour, plus the second half of the clash pair —
 * built first so they are also the first writes, and so the bulk pass, which
 * numbers its own keys, can never repeat one.
 */
function buildCanary(context: EventContext): EventPlan[] {
  const rows: EventPlan[] = [];
  const at = (
    flavour: Flavour,
    organizer: UserPlan,
    rest: Partial<EventPlan>,
  ): EventPlan => ({
    key: `canary:${flavour}:${rows.length}`,
    flavour,
    title: titleFor(flavour, 0, organizer.departmentName, 0),
    eventType: "",
    timeOption: "range",
    startAmPm: "",
    endAmPm: "",
    start: "",
    end: "",
    inviteeShortnames: [organizer.shortname],
    inviteeDepartmentNames: [organizer.departmentName],
    expect: "",
    ...baseBody(organizer),
    ...rest,
  });

  const roster = context.roster;
  const person = (index: number): UserPlan => roster[index % roster.length];
  // Each canary names the type it belongs on, so the twelve events also prove
  // the type→event policy holds across types rather than down one happy path.
  // A scale too small to include a name falls back to the first legal type.
  const typeFor = (flavour: Flavour, preferred: string): EventTypePlan => {
    const legal = typesAllowing(context, flavour);
    return legal.find((type) => type.name === preferred) ?? legal[0];
  };
  const rangeType = typeFor("timed", "Annual Leave");
  const fullType = typeFor("full-day", "Course");
  const halfType = typeFor("half-day", "Half-Day Pass");
  const multiType = typeFor("multi-day", "Field Camp");
  const overseasType = typeFor("overseas", "Overseas Attachment");
  const registrationType = typeFor("registration", "Registration");
  const seriesType = typeFor("recurring-other", "Movement Order");
  const clashType = typeFor("clash", "In-Camp Duty");
  const day = context.todayDay + 3;

  rows.push(
    at("timed", person(0), {
      title: "Coordination Meeting",
      eventType: rangeType.name,
      start: `${toIso(day)} 09:00:00`,
      end: `${toIso(day)} 11:00:00`,
      location: "Block A, Room 1",
      expect: "timed 09:00–11:00 on the organizer's department calendar",
    }),
    at("full-day", person(1), {
      title: "Range Day",
      eventType: fullType.name,
      timeOption: "full",
      start: `${toIso(day + 1)} 00:00:00`,
      end: `${toIso(day + 1)} 00:00:00`,
      expect: "all-day, one day, inclusive end date",
    }),
    at("half-day", person(2), {
      title: "AM Sports",
      eventType: halfType.name,
      timeOption: "half",
      startAmPm: "AM",
      endAmPm: "AM",
      start: `${toIso(day + 2)} 00:00:00`,
      end: `${toIso(day + 2)} 00:00:00`,
      expect: "half-day, morning half",
    }),
    at("multi-day", person(3), {
      title: "Field Camp",
      eventType: multiType.name,
      timeOption: "full",
      start: `${toIso(day + 3)} 00:00:00`,
      end: `${toIso(day + 6)} 00:00:00`,
      outOfCamp: true,
      location: "Sembawang Camp",
      expect: "four all-day days, out of camp",
    }),
    at("overseas", person(4), {
      title: "Overseas Train 1",
      eventType: overseasType.name,
      timeOption: "full",
      start: `${toIso(day + 7)} 00:00:00`,
      end: `${toIso(day + 11)} 00:00:00`,
      outOfCamp: true,
      overseas: true,
      location: "Overseas Range",
      inviteeShortnames: [
        person(4).shortname,
        ...(context.kahMembers.length > 0 ? [context.kahMembers[0]] : []),
      ],
      expect: "overseas flag on a KAH member — feeds the KAH breach badge",
    }),
    at("recurring-weekly", person(5), {
      title: "Weekly Commanders' Brief",
      eventType: seriesType.name,
      start: `${toIso(nextWeekday(day, [1, 3, 5]))} 14:00:00`,
      end: `${toIso(nextWeekday(day, [1, 3, 5]))} 15:00:00`,
      recurrence: { freq: "weekly", interval: 1, byWeekday: [1, 3, 5], count: 6 },
      expect: "a weekly series starting on a Mon/Wed/Fri",
    }),
    at("recurring-other", person(6), {
      title: "Monthly Maintenance",
      eventType: seriesType.name,
      start: `${toIso(day + 14)} 08:30:00`,
      end: `${toIso(day + 14)} 09:30:00`,
      recurrence: { freq: "monthly", interval: 1, count: 4 },
      expect: "a monthly series of four occurrences",
    }),
    at("registration", person(7), {
      title: "Family Day",
      eventType: registrationType.name,
      start: `${toIso(day + 15)} 10:00:00`,
      end: `${toIso(day + 15)} 12:00:00`,
      registrationEnabled: true,
      registrationCap: 2,
      ownerOnlyEdits: true,
      // Department tags are stripped on a registration event by design.
      inviteeDepartmentNames: [],
      registrantShortnames: [person(8).shortname, person(9).shortname],
      expect: "registration on, cap 2, organizer-only lock forced on, no department tags",
    }),
    at("cross-department", person(10), {
      title: "Joint Range Coordination",
      eventType: rangeType.name,
      start: `${toIso(day + 16)} 13:00:00`,
      end: `${toIso(day + 16)} 14:00:00`,
      inviteeDepartmentNames: [
        person(10).departmentName,
        ...(context.departments.length > 1 ? [context.departments[1].name] : []),
      ],
      expect: "one logical event, a copy on each tagged department's calendar",
    }),
    at("clash", person(11), {
      title: "Ops Sync",
      eventType: clashType.name,
      start: `${toIso(context.todayDay + 1)} 10:00:00`,
      end: `${toIso(context.todayDay + 1)} 12:00:00`,
      inviteeShortnames: inviteesFor(context, person(11), 1),
      expect: "overlaps the second clash event for the same people",
    }),
    at("clash", person(11), {
      key: "canary:clash:second",
      title: "Range Coord",
      eventType: clashType.name,
      start: `${toIso(context.todayDay + 1)} 11:00:00`,
      end: `${toIso(context.todayDay + 1)} 13:00:00`,
      inviteeShortnames: inviteesFor(context, person(11), 1),
      expect: "the second half of the deliberate clash",
    }),
    at("pinned", person(12), {
      title: "KAH Muster",
      eventType: rangeType.name,
      start: `${toIso(context.todayDay + 2)} 16:00:00`,
      end: `${toIso(context.todayDay + 2)} 17:00:00`,
      pinned: true,
      expect: "global pin — the header ticker rotates it",
    }),
  );

  return rows;
}

function buildBulk(
  context: EventContext,
  counts: { flavour: Flavour; count: number }[],
): EventPlan[] {
  const rows: EventPlan[] = [];
  for (const { flavour, count } of counts) {
    const types = typesAllowing(context, flavour);
    if (types.length === 0) {
      continue;
    }
    for (let i = 0; i < count; i += 1) {
      // Bias to the first legal type so the dashboard is not confetti.
      const type = context.rng() < 0.3 ? types[0] : pick(context.rng, types);
      const organizer = pick(context.rng, context.roster);
      const row: EventPlan = {
        key: `${flavour}:${String(i).padStart(4, "0")}`,
        flavour,
        title: titleFor(flavour, i, organizer.departmentName, deptIndexOf(context, organizer.departmentName)),
        eventType: type.name,
        timeOption: "range",
        startAmPm: "",
        endAmPm: "",
        start: "",
        end: "",
        inviteeShortnames: [organizer.shortname],
        inviteeDepartmentNames: [organizer.departmentName],
        expect: "",
        ...baseBody(organizer),
      };

      if (flavour === "timed") {
        const day = weekdayInWindow(context);
        const hour = int(context.rng, 8, 16);
        row.start = `${toIso(day)} ${pad(hour)}:00:00`;
        row.end = `${toIso(day)} ${pad(Math.min(hour + int(context.rng, 1, 3), 22))}:00:00`;
        row.inviteeShortnames = inviteesFor(context, organizer, int(context.rng, 0, 3));
      } else if (flavour === "full-day") {
        const day = weekdayInWindow(context);
        row.timeOption = "full";
        row.start = `${toIso(day)} 00:00:00`;
        row.end = `${toIso(day)} 00:00:00`;
        row.inviteeShortnames = inviteesFor(context, organizer, int(context.rng, 0, 2));
      } else if (flavour === "half-day") {
        const day = weekdayInWindow(context);
        const half = context.rng() < 0.5 ? ("AM" as const) : ("PM" as const);
        row.timeOption = "half";
        row.startAmPm = half;
        row.endAmPm = half;
        row.start = `${toIso(day)} 00:00:00`;
        row.end = `${toIso(day)} 00:00:00`;
      } else if (flavour === "multi-day") {
        const day = weekdayInWindow(context);
        const span = int(context.rng, 2, 5);
        row.timeOption = "full";
        row.start = `${toIso(day)} 00:00:00`;
        row.end = `${toIso(day + span - 1)} 00:00:00`;
        row.outOfCamp = true;
        row.location = pick(context.rng, ["Sembawang Camp", "Tekong Field", "Changi Camp"]);
      } else if (flavour === "overseas") {
        const day = weekdayInWindow(context);
        const span = int(context.rng, 3, 10);
        const member = context.kahMembers.length > 0 ? pick(context.rng, context.kahMembers) : null;
        row.timeOption = "full";
        row.start = `${toIso(day)} 00:00:00`;
        row.end = `${toIso(day + span - 1)} 00:00:00`;
        row.outOfCamp = true;
        row.overseas = true;
        row.location = pick(context.rng, [
          "Overseas Range",
          "Regional Exercise",
          "Attachment Cell",
        ]);
        row.inviteeShortnames = member ? [organizer.shortname, member] : [organizer.shortname];
      } else if (flavour === "recurring-weekly") {
        const byWeekday = pick(context.rng, [
          [1, 3, 5],
          [2, 4],
          [1, 2, 3, 4, 5],
          [4],
        ]);
        // `validateRecurrence` refuses a weekly series that does not start on
        // one of its own weekdays, so the start is chosen from the rule.
        const day = nextWeekday(weekdayInWindow(context), byWeekday);
        row.start = `${toIso(day)} 09:00:00`;
        row.end = `${toIso(day)} 10:00:00`;
        row.recurrence = { freq: "weekly", interval: 1, byWeekday, count: int(context.rng, 4, 12) };
      } else if (flavour === "recurring-other") {
        const day = weekdayInWindow(context);
        const freq = pick(context.rng, ["monthly", "daily", "yearly"] as const);
        row.start = `${toIso(day)} 11:00:00`;
        row.end = `${toIso(day)} 12:00:00`;
        row.recurrence =
          freq === "daily"
            ? { freq: "daily", interval: 7, count: int(context.rng, 3, 8) }
            : freq === "monthly"
              ? { freq: "monthly", interval: 1, count: int(context.rng, 3, 6) }
              : { freq: "yearly", interval: 1, count: 3 };
      } else if (flavour === "registration") {
        const day = weekdayInWindow(context);
        // The first few are sized to their cap so Register renders disabled.
        const cap = i < 3 ? int(context.rng, 2, 4) : null;
        row.start = `${toIso(day)} 15:00:00`;
        row.end = `${toIso(day)} 17:00:00`;
        row.registrationEnabled = true;
        row.registrationCap = cap;
        row.ownerOnlyEdits = true;
        row.inviteeDepartmentNames = [];
        const others = context.roster.filter((user) => user.shortname !== organizer.shortname);
        const offset = (i * 5) % Math.max(1, others.length - 4);
        row.registrantShortnames = others
          .slice(offset, offset + (cap ?? int(context.rng, 3, 8)))
          .map((user) => user.shortname);
      } else if (flavour === "cross-department") {
        const day = weekdayInWindow(context);
        const departments = new Set<string>([organizer.departmentName]);
        while (departments.size < Math.min(4, context.departments.length) && context.rng() < 0.6) {
          departments.add(pick(context.rng, context.departments).name);
        }
        row.start = `${toIso(day)} 13:00:00`;
        row.end = `${toIso(day)} 15:00:00`;
        row.inviteeDepartmentNames = [...departments];
        row.inviteeShortnames = inviteesFor(context, organizer, int(context.rng, 1, 3));
      } else if (flavour === "clash") {
        // Four overlapping events on one day for the same two people, so the
        // Double Booking page has something honest to report.
        const group = Math.floor(i / 4);
        const slot = i % 4;
        const pair = context.roster[(group * 2) % context.roster.length];
        const pairTwo = context.roster[(group * 2 + 1) % context.roster.length];
        const day = context.todayDay + 1 + (group % 12);
        const startHour = 9 + slot * 2;
        row.organizer = pair.shortname;
        // The clash pool is exactly four titles, so the row's own title from
        // {@link titleFor} already is the `slot`th one — four overlapping events
        // with four different names, which is what makes the clash look real.
        row.start = `${toIso(day)} ${pad(startHour)}:00:00`;
        row.end = `${toIso(day)} ${pad(Math.min(startHour + 3, 21))}:00:00`;
        row.inviteeShortnames = [pair.shortname, pairTwo.shortname];
        row.inviteeDepartmentNames = [...new Set([pair.departmentName, pairTwo.departmentName])];
      } else if (flavour === "pinned") {
        const day = context.todayDay + int(context.rng, 1, 20);
        row.start = `${toIso(day)} 16:00:00`;
        row.end = `${toIso(day)} 17:30:00`;
        row.pinned = true;
        row.pinnedDepartmentNames = i < 5 ? [] : [organizer.departmentName];
      }

      // A type with the Location step hidden keeps no location string.
      if (!type.showLocation) {
        row.location = "";
      }
      // Most events carry a note; a type with remarks off keeps none, because
      // the write path clears it anyway.
      if (type.showRemarks && context.rng() < 0.6) {
        row.remarks = pick(context.rng, REMARKS);
      }
      rows.push(row);
    }
  }
  return rows;
}

/**
 * Event titles, per flavour.
 *
 * {@link titleFor} picks one from the row's own position rather than from the
 * PRNG, and that is load-bearing rather than stylistic: a draw here would move
 * every date, participant and cap that comes after it in the seeded stream, and
 * the events a previous run already wrote would no longer line up with their
 * manifest keys. `{d}` is the organizer's department, which is what stops three
 * hundred range events reading as one repeated string; `{n}` numbers an exercise
 * series the way a real one is numbered.
 */
const TITLE_POOLS: Record<Flavour, string[]> = {
  timed: [
    "{d} Weekly Brief",
    "{d} Commanders' Brief",
    "{d} Coordination Meeting",
    "{d} Planning Session",
    "{d} After Action Review",
    "{d} Safety Brief",
    "Range Coordination",
    "Convoy Brief",
    "Security Duty Handover",
    "Medical Board Review",
    "SA60 Test",
    "IPPT Training",
    "Manning Returns",
    "Duty Handover",
    "Exercise Planning",
    "Risk Assessment Board",
  ],
  "full-day": [
    "Range Day",
    "Annual IPPT Test",
    "Field Camp Day",
    "Community Engagement",
    "Blood Drive",
    "Open House Prep",
    "Safety Course",
    "Drivers' Course",
    "Marksmanship Day",
    "{d} Service Day",
  ],
  "half-day": [
    "AM Sports",
    "PM Admin Block",
    "Cohesion Activity",
    "Physical Training",
    "Equipment Servicing",
    "{d} Half-Day Train",
  ],
  "multi-day": [
    "Ex LION SHIELD {n}",
    "Ex SINGA LION {n}",
    "Ex BUKIT PERANG {n}",
    "Field Camp",
    "Battalion Train",
    "Company Battle Camp",
    "Recce Train",
    "Live Fire Exercise",
    "Support Base Move",
    "{d} Field Camp",
  ],
  overseas: [
    "Ex KERIS SHIELD {n}",
    "Overseas Train {n}",
    "Attachment Australia",
    "Attachment Brunei",
    "Attachment India",
    "Attachment Thailand",
    "Overseas Course",
    "Regional Staff Attach",
  ],
  "recurring-weekly": [
    "Monday Parade",
    "Weekly Commanders' Brief",
    "Wednesday PT",
    "Weekly Returns Meeting",
    "Friday Safety Brief",
    "{d} Weekly Stand-Up",
  ],
  "recurring-other": [
    "Monthly Maintenance",
    "Quarterly KAH Review",
    "Monthly Muster",
    "Quarterly Safety Board",
    "Annual Inventory",
    "Monthly Signals Check",
  ],
  registration: [
    "Family Day",
    "Bowling @ City Bowl",
    "Movie Night",
    "Cohesion @ East Coast",
    "Kayaking @ Marina",
    "Hiking @ MacRitchie",
    "Kopitiam Meetup",
    "Football @ Bedok",
  ],
  "cross-department": [
    "Joint Range Coordination",
    "Combined Arms Sync",
    "Joint Logistics Board",
    "Joint Comms Plan",
    "Joint Medical Support",
    "{d} Inter-Branch Sync",
  ],
  clash: ["Ops Sync", "Range Coord", "Manning Board", "Safety Inspection"],
  pinned: [
    "Ex LION SHIELD Prep",
    "NDP Rehearsal",
    "Division Command Change",
    "Annual Inspection",
    "National Day Observance",
    "Farewell Parade",
    "Passing Out Parade",
    "Joint Training Committee",
    "Open House Dry Run",
    "Safety Week Launch",
    // The canary pins this one, so it sits past the ten bulk pins — the header
    // ticker would otherwise show the same title twice.
    "KAH Muster",
    "Formation Standards Check",
  ],
};

/**
 * The title for the `index`th event of a flavour, given its organizer's
 * department. Pure arithmetic on the row's position — see {@link TITLE_POOLS}.
 */
export function titleFor(
  flavour: Flavour,
  index: number,
  department: string,
  deptIndex: number,
): string {
  const pool = TITLE_POOLS[flavour];
  // Two flavours are curated lists rather than a rotating pool. A clash group
  // is four overlapping events for the same two people, so its titles have to
  // stay one-to-one with the slots — offsetting by department would let two of
  // them collide and the Double Booking page would read as a bug. The pins are
  // the ten rows the header ticker rotates, so they walk the pool instead.
  const curated = flavour === "clash" || flavour === "pinned";
  const offset = curated ? 0 : deptIndex;
  const template = pool[(index + offset) % pool.length];
  const edition = 1 + (Math.floor(index / pool.length) % 4);
  return template.replace("{d}", department).replace("{n}", String(edition));
}

/** Where a department sits in the plan, for {@link titleFor}'s offset. */
function deptIndexOf(context: EventContext, name: string): number {
  const index = context.departments.findIndex((department) => department.name === name);
  return index < 0 ? 0 : index;
}

// ---------------------------------------------------------------------------
// Assembly
// ---------------------------------------------------------------------------

export interface PlanOptions {
  scale: Scale;
  /** `YYYY-MM-DD`, the day the run is anchored on. */
  today: string;
  seed?: number;
}

export function buildPlan(options: PlanOptions): DemoPlan {
  const spec = SCALES[options.scale];
  const seed = options.seed ?? 20_261_129;
  const rng = mulberry32(seed);
  const todayDay = toDay(options.today);

  const departments = buildDepartments(spec.departments);
  const users = buildUsers(spec.users, departments);
  const eventTypeGroups = GROUP_NAMES.slice(0, spec.eventTypeGroups).map((name, index) => ({
    name,
    collapsible: index < spec.eventTypeGroups - 1,
  }));
  const eventTypes = buildEventTypes(spec.eventTypes, spec.eventTypeGroups);

  const eligible = users.filter((user) => user.role === "user" && user.status === "active");
  const kahGroups: KahGroupPlan[] = [];
  for (let i = 0; i < spec.kahGroups; i += 1) {
    const size = Math.min(6, Math.max(3, Math.floor(eligible.length / 2)));
    const members = new Set<string>();
    for (let m = 0; m < size; m += 1) {
      members.add(eligible[(i * 3 + m * 2) % eligible.length].shortname);
    }
    kahGroups.push({
      name: KAH_GROUP_NAMES[i % KAH_GROUP_NAMES.length],
      minPercentage: [100, 90, 75][i % 3],
      memberShortnames: [...members],
    });
  }

  const context: EventContext = {
    rng,
    fromDay: todayDay - 182,
    toDay: todayDay + 150,
    todayDay,
    types: eventTypes,
    departments,
    roster: eligible,
    kahMembers: kahGroups.flatMap((group) => group.memberShortnames),
  };

  const counts = FLAVOUR_COUNTS.map((entry) => ({
    flavour: entry.flavour,
    count: Math.max(1, Math.round(entry.count * spec.eventFactor)),
  }));

  const plan: DemoPlan = {
    scale: options.scale,
    seed,
    today: options.today,
    windowFrom: toIso(context.fromDay),
    windowTo: toIso(context.toDay),
    departments,
    users,
    eventTypeGroups,
    eventTypes,
    kahGroups,
    events: [...buildCanary(context), ...buildBulk(context, counts)],
  };

  // A plan the app would refuse is a bug in this file, and it is far cheaper to
  // learn that here than 700 Google writes into a run that cannot finish.
  const problems = validatePlan(plan);
  if (problems.length > 0) {
    throw new Error(
      `The generated plan breaks the app's own rules:\n  ${problems.join("\n  ")}\n` +
        `(seed ${seed}, scale ${options.scale})`,
    );
  }
  return plan;
}

/**
 * Re-check the plan against the rules the write path enforces.
 *
 * This is the generator's own test, and it runs on every invocation: the
 * constraints in `validateEventForm`, `resolveEventTime`, `clampOutOfCamp` and
 * `validateRecurrence` are asserted here rather than discovered by a 422 partway
 * through a forty-minute run. It reports every problem up to a ceiling, because
 * a systemic mistake shows up thousands of times and the first twenty say it all.
 */
export function validatePlan(plan: DemoPlan): string[] {
  const problems: string[] = [];
  const CEILING = 20;
  const fail = (key: string, message: string): void => {
    if (problems.length < CEILING) {
      problems.push(`${key}: ${message}`);
    }
  };

  const departmentNames = new Set<string>();
  const orderedDepartments = new Set<string>();
  for (const department of plan.departments) {
    if (departmentNames.has(department.name)) {
      fail(department.name, "duplicate department name");
    }
    departmentNames.add(department.name);
    if (department.parentName !== null && !orderedDepartments.has(department.parentName)) {
      fail(department.name, `parent "${department.parentName}" is not created before it`);
    }
    orderedDepartments.add(department.name);
  }

  const phones = new Set<string>();
  const shortnames = new Set<string>();
  for (const user of plan.users) {
    if (phones.has(user.phone)) {
      fail(user.shortname, `duplicate phone ${user.phone}`);
    }
    if (shortnames.has(user.shortname)) {
      fail(user.shortname, "duplicate shortname");
    }
    phones.add(user.phone);
    shortnames.add(user.shortname);
    if (!departmentNames.has(user.departmentName)) {
      fail(user.shortname, `department "${user.departmentName}" does not exist`);
    }
    for (const name of user.accessDepartmentNames) {
      if (!departmentNames.has(name)) {
        fail(user.shortname, `access grant to "${name}" which does not exist`);
      }
    }
  }

  const groupNames = new Set(plan.eventTypeGroups.map((group) => group.name));
  const types = new Map<string, EventTypePlan>();
  for (const type of plan.eventTypes) {
    if (!groupNames.has(type.groupName)) {
      fail(type.name, `group "${type.groupName}" is not created`);
    }
    types.set(type.name, type);
  }

  // The naming gate. This dataset is meant to read as an organisation rather
  // than as a fixture, so the strings that gave it away are refused here instead
  // of eyeballed: a department name over five characters, the ` · ` the
  // generator once joined names with, and the `Demo` / `Canary` / `D042`
  // vocabulary it was built from. Emails are deliberately **not** scanned —
  // `@demo.test` is the reserved TLD that keeps a calendar grant from ever
  // reaching a real mailbox, and it is the one remaining tell by design.
  const TRACE = /demo|canary|\bslot\b|D\d{3}/i;
  const checkName = (label: string, value: string, maxLength = 0): void => {
    if (value.includes("·")) {
      fail(label, `"${value}" joins its words with the generator's separator`);
    }
    const trace = TRACE.exec(value);
    if (trace) {
      fail(label, `"${value}" still says "${trace[0]}"`);
    }
    if (maxLength > 0 && value.length > maxLength) {
      fail(label, `"${value}" is ${value.length} characters; departments are ${maxLength} at most`);
    }
  };
  for (const department of plan.departments) {
    checkName(department.name, department.name, 5);
  }
  for (const group of plan.eventTypeGroups) {
    checkName(group.name, group.name);
  }
  for (const group of plan.kahGroups) {
    checkName(group.name, group.name);
  }
  const typeShortnames = new Set<string>();
  for (const type of plan.eventTypes) {
    checkName(type.name, type.name);
    checkName(type.name, type.shortname);
    if (typeShortnames.has(type.shortname)) {
      fail(type.name, `duplicate type shortname ${type.shortname}`);
    }
    typeShortnames.add(type.shortname);
  }
  for (const user of plan.users) {
    checkName(user.shortname, user.shortname);
  }

  const keys = new Set<string>();
  for (const event of plan.events) {
    const key = event.key;
    if (keys.has(key)) {
      fail(key, "duplicate event key — --resume would skip two rows as one");
    }
    keys.add(key);

    if (event.title.trim() === "") {
      fail(key, "an event carries no title");
    }
    checkName(key, event.title);

    const type = types.get(event.eventType);
    if (!type) {
      fail(key, `event type "${event.eventType}" is not created`);
      continue;
    }
    if (!type.timeOptions.includes(event.timeOption)) {
      fail(key, `${type.name} does not allow timeOption "${event.timeOption}"`);
    }
    const category = event.overseas ? "overseas" : event.outOfCamp ? "out" : "in";
    if (!type.allowedLocations.includes(category)) {
      fail(key, `${type.name} does not allow location "${category}"`);
    }

    const startDate = event.start.slice(0, 10);
    const endDate = event.end.slice(0, 10);
    if (event.timeOption === "range") {
      if (event.start.endsWith("00:00:00") || event.end.endsWith("00:00:00")) {
        fail(key, "a range event carries no time part");
      }
      if (event.startAmPm !== "" || event.endAmPm !== "") {
        fail(key, "only a half-day event carries AM/PM");
      }
      if (event.end < event.start) {
        fail(key, `${event.end} is before ${event.start}`);
      }
    } else {
      if (!event.start.endsWith("00:00:00") || !event.end.endsWith("00:00:00")) {
        fail(key, `a ${event.timeOption} event must carry 00:00:00 as its time part`);
      }
      if (endDate < startDate) {
        fail(key, `end date ${endDate} before start ${startDate}`);
      }
      if (event.timeOption === "half") {
        if (event.startAmPm === "" || event.endAmPm === "") {
          fail(key, "a half-day event needs both AM/PM indicators");
        }
        const startKey = `${startDate} ${event.startAmPm}`;
        const endKey = `${endDate} ${event.endAmPm}`;
        if (endKey < startKey) {
          fail(key, `half-day ${endKey} sorts before ${startKey}`);
        }
      } else if (event.startAmPm !== "" || event.endAmPm !== "") {
        fail(key, "a full-day event carries no AM/PM");
      }
    }

    if (startDate < plan.windowFrom || startDate > plan.windowTo) {
      fail(key, `${startDate} is outside the planned window`);
    }

    if (event.recurrence) {
      const rule = event.recurrence;
      if (rule.count !== undefined && (rule.count < 2 || rule.count > 999)) {
        fail(key, `recurrence count ${rule.count} outside 2…999`);
      }
      if (rule.freq === "weekly") {
        if (!rule.byWeekday || rule.byWeekday.length === 0) {
          fail(key, "a weekly series needs at least one weekday");
        } else if (!rule.byWeekday.includes(weekdayOf(toDay(startDate)))) {
          fail(key, `a weekly series must start on one of its own days (${rule.byWeekday})`);
        }
      }
    }

    if (event.registrationEnabled) {
      if (!event.ownerOnlyEdits) {
        fail(key, "registration forces the organizer-only lock; the plan should agree");
      }
      if (event.inviteeDepartmentNames.length > 0) {
        fail(key, "a registration event carries no department tags");
      }
    }

    const targets = new Set([...event.inviteeShortnames, ...event.inviteeDepartmentNames]);
    if (targets.size === 0) {
      fail(key, "no participants — the write path derives no target calendar");
    }
    for (const shortname of event.inviteeShortnames) {
      if (!shortnames.has(shortname)) {
        fail(key, `invitee ${shortname} is not a planned user`);
      }
    }
    for (const name of event.inviteeDepartmentNames) {
      if (!departmentNames.has(name)) {
        fail(key, `tagged department "${name}" does not exist`);
      }
    }
    // The organizer's home calendar is only a copy target while they are one of
    // the tagged people, so an event that does not tag them lands somewhere the
    // plan did not choose.
    if (!event.registrationEnabled && !event.inviteeShortnames.includes(event.organizer)) {
      fail(key, `organizer ${event.organizer} is not tagged, so their calendar is not a target`);
    }
    if (!shortnames.has(event.organizer)) {
      fail(key, `organizer ${event.organizer} is not a planned user`);
    }
  }

  return problems;
}

/** A short summary for `--dry-run` and the pre-run banner. */
export function describePlan(plan: DemoPlan): string {
  const byFlavour = new Map<Flavour, number>();
  for (const event of plan.events) {
    byFlavour.set(event.flavour, (byFlavour.get(event.flavour) ?? 0) + 1);
  }
  const flavours = [...byFlavour.entries()]
    .map(([flavour, count]) => `${flavour} ${count}`)
    .join(", ");
  return [
    `scale ${plan.scale} (seed ${plan.seed})`,
    `${plan.departments.length} departments, ${plan.users.length} users, ` +
      `${plan.eventTypeGroups.length} groups, ${plan.eventTypes.length} event types, ` +
      `${plan.kahGroups.length} KAH groups`,
    `${plan.events.length} events across ${plan.windowFrom} … ${plan.windowTo}`,
    `flavours: ${flavours}`,
  ].join("\n");
}
