import { readFileSync } from "node:fs";
import postgres from "postgres";
const line = readFileSync(".env.local","utf8").split(/\r?\n/).find(l=>l.startsWith("DATABASE_URL="));
const sql = postgres(line.slice(13).trim(), { max: 1 });
const mode = process.argv[2];
if (mode === "kw") {
  const s = await sql`select user_keyword from settings limit 1`;
  process.stdout.write(s[0].user_keyword ?? "");
} else {
  await sql`update settings set desktop_chrome = ${mode}`;
  const s = await sql`select desktop_chrome from settings`;
  console.log("flag:", s[0].desktop_chrome);
}
await sql.end();
