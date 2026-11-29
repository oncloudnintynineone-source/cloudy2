/**
 * Throwaway: prove the re-theme moved nothing but names.
 *
 * The 300 events already written are only reconcilable with their plan keys
 * while the seeded stream is unchanged, so every structural field must be
 * identical between the snapshot taken before the change and the plan built
 * after it. Name-bearing fields must map through the old→new tables the two
 * plans imply positionally.
 *
 *   pnpm tsx .scratch/demo-data/compare-plan.ts .scratch/demo-data/plan-before.json
 */
import { readFileSync } from "node:fs";
import { buildPlan, validatePlan, type DemoPlan } from "../../scripts/demo-data/plan";

const before = JSON.parse(readFileSync(process.argv[2], "utf8")) as DemoPlan;
const after = buildPlan({ scale: "stress", today: "2026-11-29", seed: 20_261_129 });

const problems: string[] = [];
const fail = (message: string): void => {
  if (problems.length < 40) {
    problems.push(message);
  }
};

/** Positional old→new maps — the builders emit rows in a fixed order. */
function mapBy<T>(oldRows: T[], newRows: T[], key: (row: T) => string): Map<string, string> {
  const map = new Map<string, string>();
  oldRows.forEach((row, index) => {
    const from = key(row);
    const to = key(newRows[index]);
    if (to === undefined) {
      fail(`${from}: has no counterpart at index ${index}`);
      return;
    }
    map.set(from, to);
  });
  return map;
}

if (before.departments.length !== after.departments.length) {
  fail(`departments ${before.departments.length} → ${after.departments.length}`);
}
if (before.users.length !== after.users.length) {
  fail(`users ${before.users.length} → ${after.users.length}`);
}
if (before.eventTypes.length !== after.eventTypes.length) {
  fail(`event types ${before.eventTypes.length} → ${after.eventTypes.length}`);
}
if (before.events.length !== after.events.length) {
  fail(`events ${before.events.length} → ${after.events.length}`);
}

const dept = mapBy(before.departments, after.departments, (row) => row.name);
const user = mapBy(before.users, after.users, (row) => row.shortname);
const type = mapBy(before.eventTypes, after.eventTypes, (row) => row.name);
const group = mapBy(before.eventTypeGroups, after.eventTypeGroups, (row) => row.name);
const kah = mapBy(before.kahGroups, after.kahGroups, (row) => row.name);

const same = (label: string, a: unknown, b: unknown): void => {
  if (JSON.stringify(a) !== JSON.stringify(b)) {
    fail(`${label}: ${JSON.stringify(a)} → ${JSON.stringify(b)}`);
  }
};

// Departments: the tree, the colours and the depth are structural.
before.departments.forEach((row, index) => {
  const next = after.departments[index];
  if (!next) {
    return;
  }
  const label = `dept[${index}] ${row.name}`;
  same(`${label} color`, row.color, next.color);
  same(`${label} depth`, row.depth, next.depth);
  same(
    `${label} parent`,
    row.parentName === null ? null : dept.get(row.parentName),
    next.parentName,
  );
  if (next.name.length > 5) {
    fail(`${label}: "${next.name}" is ${next.name.length} characters`);
  }
});

// Users: identity fields other than name, shortname and phone are structural.
const distinctNames = new Set<string>();
before.users.forEach((row, index) => {
  const next = after.users[index];
  if (!next) {
    return;
  }
  const label = `user[${index}] ${row.shortname}`;
  if (distinctNames.has(next.name)) {
    fail(`${label}: "${next.name}" is a second person with the same name`);
  }
  distinctNames.add(next.name);
  same(`${label} role`, row.role, next.role);
  same(`${label} status`, row.status, next.status);
  same(`${label} department`, dept.get(row.departmentName), next.departmentName);
  same(
    `${label} access`,
    row.accessDepartmentNames.map((name) => dept.get(name)),
    next.accessDepartmentNames,
  );
  if (row.phone === next.phone) {
    fail(`${label}: phone ${row.phone} was not naturalised`);
  }
  if (!/^[89]\d{7}$/.test(next.phone)) {
    fail(`${label}: phone ${next.phone} is not an SG mobile`);
  }
});

// Event types: only the two name fields may move.
before.eventTypes.forEach((row, index) => {
  const next = after.eventTypes[index];
  if (!next) {
    return;
  }
  const label = `type[${index}] ${row.name}`;
  same(`${label} timeOptions`, row.timeOptions, next.timeOptions);
  same(`${label} allowedLocations`, row.allowedLocations, next.allowedLocations);
  same(`${label} showRemarks`, row.showRemarks, next.showRemarks);
  same(`${label} showInvitees`, row.showInvitees, next.showInvitees);
  same(`${label} showLocation`, row.showLocation, next.showLocation);
  same(`${label} excludeFromClash`, row.excludeFromClash, next.excludeFromClash);
  same(`${label} color`, row.color, next.color);
  same(`${label} group`, group.get(row.groupName), next.groupName);
});

// Groups and KAH: nothing but the name.
before.kahGroups.forEach((row, index) => {
  const next = after.kahGroups[index];
  if (!next) {
    return;
  }
  const label = `kah[${index}] ${row.name}`;
  same(`${label} minPercentage`, row.minPercentage, next.minPercentage);
  same(
    `${label} members`,
    row.memberShortnames.map((shortname) => user.get(shortname)),
    next.memberShortnames,
  );
});

// Events: the whole point.
const STRUCTURAL = [
  "flavour",
  "timeOption",
  "startAmPm",
  "endAmPm",
  "start",
  "end",
  "location",
  "ownerOnlyEdits",
  "outOfCamp",
  "overseas",
  "pinned",
  "registrationEnabled",
  "registrationCap",
  "recurrence",
] as const;

before.events.forEach((row, index) => {
  const next = after.events[index];
  if (!next) {
    return;
  }
  const label = `event[${index}] ${row.key}`;
  same(`${label} key`, row.key, next.key);
  for (const field of STRUCTURAL) {
    same(`${label} ${field}`, row[field], next[field]);
  }
  same(`${label} organizer`, user.get(row.organizer), next.organizer);
  same(`${label} eventType`, type.get(row.eventType), next.eventType);
  same(
    `${label} inviteeShortnames`,
    row.inviteeShortnames.map((shortname) => user.get(shortname)),
    next.inviteeShortnames,
  );
  same(
    `${label} inviteeDepartmentNames`,
    row.inviteeDepartmentNames.map((name) => dept.get(name)),
    next.inviteeDepartmentNames,
  );
  same(
    `${label} pinnedDepartmentNames`,
    row.pinnedDepartmentNames.map((name) => dept.get(name)),
    next.pinnedDepartmentNames,
  );
  same(
    `${label} registrantShortnames`,
    row.registrantShortnames.map((shortname) => user.get(shortname)),
    next.registrantShortnames,
  );
  if (next.title.trim() === "") {
    fail(`${label}: empty title`);
  }
  if (row.title === next.title) {
    fail(`${label}: title "${row.title}" was not re-themed`);
  }
});

const renamed = [...dept].filter(([from, to]) => from !== to).length;
const retitled = before.events.filter(
  (row, index) => row.title !== after.events[index]?.title,
).length;

console.log(
  `departments ${dept.size} (${renamed} renamed), users ${user.size}, ` +
    `types ${type.size}, groups ${group.size}, KAH ${kah.size}`,
);
console.log(`events ${before.events.length}, ${retitled} titles changed`);
console.log(`validatePlan: ${validatePlan(after).length} problems`);
if (problems.length > 0) {
  console.log(`\n${problems.length} PROBLEMS:\n  ${problems.join("\n  ")}`);
  process.exitCode = 1;
} else {
  console.log("\nstructural equality: OK");
}
