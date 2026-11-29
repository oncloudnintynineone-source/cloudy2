/**
 * Console-error baseline: loads routes with no Toast Notification involved and
 * prints what the dev-mode console reports, so the toast probe's single
 * hydration warning can be attributed. Headless Edge over raw CDP.
 *
 * Usage: node .scratch/toast-unify/console.mjs
 */
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = "http://localhost:3000";
const PORT = 9345;
const CHROME = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

const env = readFileSync(".env.local", "utf8");
const get = (k) =>
  env.split(/\r?\n/).find((l) => l.startsWith(k + "="))?.slice(k.length + 1).trim().replace(/^["']|["']$/g, "");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const jar = new Map();
const eat = (res) => {
  for (const c of res.headers.getSetCookie?.() ?? []) {
    const [pair] = c.split(";");
    const i = pair.indexOf("=");
    jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
  }
};
const header = () => [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
const csrfRes = await fetch(`${BASE}/api/auth/csrf`);
eat(csrfRes);
const csrf = await csrfRes.json();
const login = await fetch(`${BASE}/api/auth/callback/credentials`, {
  method: "POST",
  redirect: "manual",
  headers: { "content-type": "application/x-www-form-urlencoded", cookie: header() },
  body: new URLSearchParams({
    csrfToken: csrf.csrfToken,
    json: "true",
    callbackUrl: `${BASE}/dashboard`,
    mode: "admin",
    phone: "",
    secret: get("ADMIN_INITIAL_PASSWORD"),
  }),
});
eat(login);
const cookies = [...jar.entries()];

const chrome = spawn(
  CHROME,
  ["--headless=new", `--remote-debugging-port=${PORT}`, "--remote-allow-origins=*",
    `--user-data-dir=${join(tmpdir(), "c2-toast-console-profile")}`, "--no-first-run",
    "--no-default-browser-check", "--disable-gpu", "about:blank"],
  { stdio: "ignore" },
);

let wsUrl = null;
for (let i = 0; i < 80 && !wsUrl; i++) {
  try {
    const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    wsUrl = targets.find((t) => t.type === "page")?.webSocketDebuggerUrl;
  } catch {}
  if (!wsUrl) await sleep(500);
}
const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let nextId = 1;
const pending = new Map();
const waiters = [];
const errors = [];
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(JSON.stringify(msg.error)));
    else resolve(msg.result);
    return;
  }
  if (msg.method === "Runtime.consoleAPICalled" && (msg.params.type === "error" || msg.params.type === "warning")) {
    const text = (msg.params.args || []).map((a) => String(a.value ?? a.description ?? "")).join(" ");
    if (!/script tag while rendering|Download the React DevTools/.test(text)) errors.push(text.slice(0, 260));
  }
  for (let i = waiters.length - 1; i >= 0; i--) {
    if (waiters[i].method === msg.method) { waiters[i].resolve(msg.params); waiters.splice(i, 1); }
  }
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
const waitEvent = (method) => new Promise((resolve) => waiters.push({ method, resolve }));

await send("Network.enable");
for (const [name, value] of cookies) {
  await send("Network.setCookie", { name, value, domain: "localhost", path: "/" });
}
await send("Runtime.enable");
await send("Page.enable");

const seen = new Map();
for (const path of ["/contacts", "/parade-state", "/settings/feature-flags", "/dashboard"]) {
  errors.length = 0;
  await send("Page.navigate", { url: `${BASE}${path}` });
  await waitEvent("Page.loadEventFired");
  await sleep(5000);
  seen.set(path, [...new Set(errors)]);
}
console.log(JSON.stringify(Object.fromEntries(seen), null, 2));
ws.close();
chrome.kill();
process.exit(0);
