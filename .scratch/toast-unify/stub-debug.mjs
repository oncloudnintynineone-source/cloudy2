/**
 * Why doesn't the stubbed /api/version produce the update toast?
 * Loads /dashboard with a document-start fetch stub and prints what the page
 * actually sees. Headless Edge over raw CDP.
 */
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = "http://localhost:3000";
const PORT = 9346;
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
eat(await fetch(`${BASE}/api/auth/callback/credentials`, {
  method: "POST",
  redirect: "manual",
  headers: { "content-type": "application/x-www-form-urlencoded", cookie: header() },
  body: new URLSearchParams({ csrfToken: csrf.csrfToken, json: "true", callbackUrl: `${BASE}/dashboard`, mode: "admin", phone: "", secret: get("ADMIN_INITIAL_PASSWORD") }),
}));
const cookies = [...jar.entries()];

const chrome = spawn(
  CHROME,
  ["--headless=new", `--remote-debugging-port=${PORT}`, "--remote-allow-origins=*",
    `--user-data-dir=${join(tmpdir(), "c2-toast-stub-profile")}`, "--no-first-run", "--no-default-browser-check", "--disable-gpu", "about:blank"],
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
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(JSON.stringify(msg.error)));
    else resolve(msg.result);
    return;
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
const waitEvent = (m) => new Promise((r) => waiters.push({ method: m, resolve: r }));
const evaluate = async (expression) => {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) return { error: JSON.stringify(r.exceptionDetails).slice(0, 300) };
  return r.result?.value;
};

await send("Network.enable");
for (const [name, value] of cookies) await send("Network.setCookie", { name, value, domain: "localhost", path: "/" });
await send("Page.enable");
await send("Runtime.enable");
await send("Page.addScriptToEvaluateOnNewDocument", {
  source: `(() => {
    window.__stubbed = true;
    window.__versionCalls = [];
    const orig = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : (input && input.url) || "";
      if (url.indexOf("/api/version") >= 0) {
        window.__versionCalls.push({ at: Date.now(), url });
        return Promise.resolve(new Response(JSON.stringify({ version: "0.0.0-probe" }), { status: 200, headers: { "content-type": "application/json" } }));
      }
      return orig(input, init);
    };
  })()`,
});
await send("Page.navigate", { url: `${BASE}/dashboard` });
await waitEvent("Page.loadEventFired");
await sleep(9000);
console.log(JSON.stringify(await evaluate(`(async () => ({
  stubbed: window.__stubbed ?? false,
  versionCalls: (window.__versionCalls || []).length,
  online: navigator.onLine,
  visibility: document.visibilityState,
  version: await fetch("/api/version", { cache: "no-store" }).then((r) => r.json()).catch((e) => String(e)),
  toast: !!document.querySelector(".c2-toast"),
  toastText: document.querySelector(".c2-toast")?.textContent ?? null,
  swUpdateInTree: (() => {
    // Downward search from the root fiber for the component's own fiber.
    const key = Object.keys(document).find((k) => k.startsWith("__reactContainer$"));
    const root = key ? document[key] : null;
    if (!root) return "no root fiber";
    const stack = [root];
    const names = [];
    while (stack.length) {
      const f = stack.pop();
      if (!f) continue;
      const n = typeof f.type === "function" ? f.type.name : null;
      if (n) names.push(n);
      stack.push(f.child, f.sibling);
    }
    return names.filter((n) => /SWUpdate|ToastNotification|AppProviders|Providers/.test(n));
  })(),
  regs: navigator.serviceWorker ? (await navigator.serviceWorker.getRegistrations()).map((r) => r.scope) : null,
  sessionStorage: Object.keys(sessionStorage),
}))()`), null, 2));
ws.close();
chrome.kill();
process.exit(0);
