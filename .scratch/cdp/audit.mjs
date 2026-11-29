import { readFileSync } from "node:fs";
import postgres from "postgres";
const line = readFileSync(".env.local", "utf8").split(/\r?\n/).find((l) => l.startsWith("DATABASE_URL="));
const sql = postgres(line.slice(13).trim().replace(/^"|"$/g, ""), { max: 1 });
const rows = await sql`select created_at, action, details from audit_logs where details::text ilike ${"%motionProfile%"} or details::text ilike ${"%motion_profile%"} order by created_at desc limit 8`;
console.log(JSON.stringify(rows, null, 1));
await sql.end();
