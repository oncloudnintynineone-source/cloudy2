import { readFileSync } from "node:fs";
import postgres from "postgres";

const line = readFileSync(".env.local", "utf8")
  .split(/\r?\n/)
  .find((l) => l.startsWith("DATABASE_URL="));
const url = line.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
const sql = postgres(url, { max: 1 });
const mode = process.argv[2] ?? "peek";

const KINDS = ["week", "weekv2", "weekgrid", "schedule", "agenda"];
const NAMES = ["IPPT", "Leave", "Ops", "Roster", "Agenda"];

if (mode === "peek") {
  const users = await sql`select id, name, role from users order by id limit 10`;
  console.log("users:", JSON.stringify(users, null, 1));
  const views = await sql`select id, user_id, view_type, name, sort_order from user_dashboard_views order by sort_order`;
  console.log("views:", JSON.stringify(views, null, 1));
  const flags = await sql`select motion_profile, desktop_chrome from settings limit 1`;
  console.log("flags:", JSON.stringify(flags));
} else if (mode === "add") {
  const owner = process.argv[3];
  if (!owner) throw new Error("owner id required");
  let n = 0;
  for (let i = 0; i < KINDS.length; i++) {
    const exists =
      await sql`select 1 from user_dashboard_views where user_id = ${owner} and name = ${NAMES[i]}`;
    if (exists.length) continue;
    const max = await sql`select coalesce(max(sort_order), 0) as m from user_dashboard_views where user_id = ${owner}`;
    await sql`insert into user_dashboard_views (user_id, view_type, name, sort_order) values (${owner}, ${KINDS[i]}, ${NAMES[i]}, ${Number(max[0].m) + 1})`;
    n++;
  }
  console.log("inserted", n);
} else if (mode === "prune") {
  const owner = process.argv[3];
  const names = [...NAMES, "IPPT Training Pool", "Annual Leave Board", "Ops 2 Coordination", "Roster Readiness"];
  let del = [];
  for (const name of names) {
    const rows =
      await sql`delete from user_dashboard_views where user_id = ${owner} and name = ${name} returning id, name`;
    del = del.concat(rows);
  }
  console.log("deleted", del.length, JSON.stringify(del));
} else if (mode === "del") {
  const owner = process.argv[3];
  const names = process.argv.slice(4);
  let del = [];
  for (const name of names) {
    const rows =
      await sql`delete from user_dashboard_views where user_id = ${owner} and name = ${name} returning id, name`;
    del = del.concat(rows);
  }
  console.log("deleted", del.length, JSON.stringify(del));
} else if (mode === "flag") {
  const value = process.argv[3];
  const r = await sql`update settings set desktop_chrome = ${value} returning desktop_chrome`;
  console.log("flag:", JSON.stringify(r));
}
await sql.end();
