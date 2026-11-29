import { readFileSync } from "node:fs";

const plan = JSON.parse(readFileSync(process.argv[2], "utf8")) as {
  departments: { name: string; parentId: number | null }[];
  users: { shortname: string; name: string }[];
  eventTypes: { name: string; shortname: string }[];
  eventTypeGroups: string[];
  kahGroups: string[];
};

console.log("departments:");
for (const row of plan.departments) {
  console.log(`  ${JSON.stringify(row.name)}  parent=${row.parentId}`);
}
console.log(`eventTypeGroups: ${JSON.stringify(plan.eventTypeGroups)}`);
console.log(`kahGroups: ${JSON.stringify(plan.kahGroups)}`);
console.log(`eventTypes: ${JSON.stringify(plan.eventTypes.map((t) => [t.name, t.shortname]))}`);
console.log(`users[0..3]: ${JSON.stringify(plan.users.slice(0, 4).map((u) => [u.shortname, u.name]))}`);
console.log(`users[199]: ${JSON.stringify(plan.users[199])}`);
