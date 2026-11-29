import { readFileSync } from "node:fs";
import postgres from "postgres";
const line = readFileSync(".env.local","utf8").split(/\r?\n/).find(l=>l.startsWith("DATABASE_URL="));
const sql = postgres(line.slice(13).trim(), { max: 1 });
const s = await sql`select user_keyword from settings limit 1`;
const rows = await sql`select u.id, u.name, u.phone, u.role, (select count(*) from user_dashboard_views v where v.user_id = u.id)::int views from users u where u.id in ('511bf5ae-a34e-49d1-89be-41396da3b2be','c004bd60-cd64-4459-a95b-9954ca535b84','17715098-1dc6-4625-89e6-fb171f7a88fc')`;
console.log("keyword set:", Boolean(s[0].user_keyword), "len", (s[0].user_keyword ?? "").length);
console.log(JSON.stringify(rows));
await sql.end();
