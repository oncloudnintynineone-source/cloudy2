// One-shot mechanical migration: green Mantine confirmations -> showToastNotification.
// Rewrites `notifications.show({ color: "green", message: X })` into
// `showToastNotification({ title: X })`, then fixes the imports. Prettier runs after.
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SKIP = new Set([
  path.join(ROOT, "src/app/(protected)/kah-status/KahGroupCard.tsx"),
]);
const NEW_IMPORT = 'import { showToastNotification } from "@/components/ToastNotification";';

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      walk(p, out);
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".test.ts")) {
      out.push(p);
    }
  }
  return out;
}

function scanCall(src, openIdx) {
  // src[openIdx] starts "notifications.show(" — return index just past the matching ")".
  let i = openIdx + "notifications.show(".length;
  let depth = 1;
  while (i < src.length && depth > 0) {
    const ch = src[i];
    if (ch === "(") depth += 1;
    else if (ch === ")") depth -= 1;
    else if (ch === '"' || ch === "'" || ch === "`") {
      const quote = ch;
      i += 1;
      while (i < src.length && src[i] !== quote) {
        if (src[i] === "\\") i += 1;
        i += 1;
      }
    }
    i += 1;
  }
  return i;
}

function rewrite(src) {
  let out = "";
  let i = 0;
  let count = 0;
  while (i < src.length) {
    const idx = src.indexOf("notifications.show(", i);
    if (idx === -1) {
      out += src.slice(i);
      break;
    }
    const end = scanCall(src, idx);
    const args = src.slice(idx + "notifications.show(".length, end - 1);
    if (!/color:\s*"green"/.test(args)) {
      out += src.slice(i, end);
      i = end;
      continue;
    }
    const msgMatch = args.match(/(^|[\s,{])message:\s*/);
    if (!msgMatch) {
      out += src.slice(i, end);
      i = end;
      continue;
    }
    const exprStart = args.indexOf(msgMatch[0]) + msgMatch[0].length;
    const expr = args.slice(exprStart).trim().replace(/,$/, "").trim();
    out += src.slice(i, idx) + `showToastNotification({ title: ${expr} })`;
    i = end;
    count += 1;
  }
  return { src: out, count };
}

function fixImports(src) {
  const lines = src.split("\n");
  const stillUsesNotifications = lines.some(
    (line) => /\bnotifications\.(show|hide|update|clean|push|remove)\b/.test(line),
  );
  let next = lines;
  if (!stillUsesNotifications) {
    next = next.filter((line) => !/^import \{ notifications \} from "@mantine\/notifications";$/.test(line));
  }
  if (next.some((line) => line.includes("@/components/ToastNotification"))) {
    return next.join("\n");
  }
  const firstInternal = next.findIndex((line) => /^import .* from "@\//.test(line));
  if (firstInternal === -1) {
    const lastImport = next.reduce((acc, line, idx) => (/^import /.test(line) ? idx : acc), 0);
    next.splice(lastImport + 1, 0, NEW_IMPORT);
  } else {
    next.splice(firstInternal, 0, NEW_IMPORT);
  }
  return next.join("\n");
}

const files = walk(path.join(ROOT, "src")).filter((p) => !SKIP.has(p));
const touched = [];
for (const file of files) {
  const original = fs.readFileSync(file, "utf8");
  if (!original.includes('color: "green"')) continue;
  const { src, count } = rewrite(original);
  if (count === 0) continue;
  const final = fixImports(src);
  if (final !== original) {
    fs.writeFileSync(file, final);
    touched.push(`${path.relative(ROOT, file)} (${count})`);
  }
}
console.log(touched.join("\n") || "no changes");
console.log(`files: ${touched.length}`);
