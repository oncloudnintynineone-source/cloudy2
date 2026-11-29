import { readFileSync } from "node:fs";
import postgres from "postgres";
const line = readFileSync(".env.local","utf8").split(/\r?\n/).find(l=>l.startsWith("DATABASE_URL="));
const sql = postgres(line.slice(13).trim(), { max: 1 });
const owner = "17715098-1dc6-4625-89e6-fb171f7a88fc";
const map = { IPPT: "IPPT Training Pool", Leave: "Annual Leave Board", Ops: "Ops 2 Coordination", Roster: "Roster Readiness" };
for (const [from, to] of Object.entries(map)) {
  await sql`update user_dashboard_views set name = ${to} where user_id = ${owner} and name = ${from}`;
}
const rows = await sql`select name, view_type, sort_order from user_dashboard_views where user_id = ${owner} order by sort_order`;
console.log(JSON.stringify(rows));
await sql.end();
