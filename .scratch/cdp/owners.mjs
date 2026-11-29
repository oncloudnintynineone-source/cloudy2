import { readFileSync } from "node:fs";
import postgres from "postgres";
const line = readFileSync(".env.local","utf8").split(/\r?\n/).find(l=>l.startsWith("DATABASE_URL="));
const sql = postgres(line.slice(13).trim(), { max: 1 });
const rows = await sql`select v.user_id, count(*)::int n, bool_or(u.id is not null) is_real_user from user_dashboard_views v left join users u on u.id = v.user_id group by 1 order by n desc`;
console.log(JSON.stringify(rows));
const orphans = await sql`select distinct v.user_id from user_dashboard_views v left join users u on u.id = v.user_id where u.id is null`;
console.log("orphans:", JSON.stringify(orphans));
await sql.end();
