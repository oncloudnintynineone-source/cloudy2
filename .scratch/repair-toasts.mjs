// Repair pass for migrate-toasts.mjs: the rewrite left the source object's
// closing brace inside the new call — `showToastNotification({ title: X, } })`.
// Drop that stray brace, then let Prettier re-flow.
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      walk(p, out);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(p);
    }
  }
  return out;
}

const MARK = "showToastNotification({ title: ";
const touched = [];
for (const file of walk(path.join(ROOT, "src"))) {
  const src = fs.readFileSync(file, "utf8");
  if (!src.includes(MARK)) continue;
  let out = "";
  let i = 0;
  let fixes = 0;
  while (true) {
    const idx = src.indexOf(MARK, i);
    if (idx === -1) {
      out += src.slice(i);
      break;
    }
    const close = src.indexOf("} })", idx);
    if (close === -1) {
      out += src.slice(i, idx + MARK.length);
      i = idx + MARK.length;
      continue;
    }
    // Keep everything up to the stray brace, drop it (and the whitespace that
    // only existed because of the old object literal), then close the call.
    const head = src.slice(i, close).replace(/[,\s]+$/, "");
    out += head + " })";
    i = close + "} })".length;
    fixes += 1;
  }
  if (fixes > 0) {
    fs.writeFileSync(file, out);
    touched.push(`${path.relative(ROOT, file)} (${fixes})`);
  }
}
console.log(touched.join("\n") || "no changes");
console.log(`files: ${touched.length}`);
