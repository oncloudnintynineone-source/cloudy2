/**
 * Second visual pass: (a) the `compact` chrome + the Feature Flags control, and
 * (b) the `rail` chrome with FIVE saved views (the staff account), which is what
 * makes the rail pan behind its edge fades.
 *
 *   BREAK_GLASS=... STAFF=... node .scratch/cdp/shots2.mjs compact
 *   BREAK_GLASS=... STAFF=... node .scratch/cdp/shots2.mjs staff
 *
 * The flag itself is flipped in the database between runs (views.mjs flag), so
 * this script only reads it.
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9500 + Math.floor(Math.random() * 150);
const BASE = "http://localhost:3000";
const OUT = ".scratch/shots";
const MODE = process.argv[2];
const PW = process.env.BREAK_GLASS;
const STAFF = process.env.STAFF;
if (!PW || !STAFF) throw new Error("BREAK_GLASS and STAFF env vars are required");
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Client {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Set();
    ws.onmessage = (ev) => {
      const msg = JSON.parse(typeof ev.data === "string" ? ev.data : String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else for (const fn of this.listeners) fn(msg);
    };
  }
  send(method, params = {}, sessionId) {
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    this.ws.send(JSON.stringify(payload));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
}

const profile = `${tmpdir()}\\cdp-${MODE}-${Date.now()}`;
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    `--remote-debugging-port=${PORT}`,
    "--remote-allow-origins=*",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--hide-scrollbars",
    "--force-device-scale-factor=1",
    "about:blank",
  ],
  { stdio: "ignore" },
);
let info;
for (let i = 0; i < 120 && !info; i++) {
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
    if (r.ok) info = await r.json();
  } catch {}
  if (!info) await sleep(250);
}
if (!info) throw new Error("chrome devtools endpoint never came up");
const ws = new WebSocket(info.webSocketDebuggerUrl);
await new Promise((res, rej) => {
  ws.onopen = res;
  ws.onerror = rej;
});
const cdp = new Client(ws);
const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
const send = (m, p) => cdp.send(m, p, sessionId);
const consoleErrors = [];
const waiters = new Set();
cdp.listeners.add((msg) => {
  if (msg.method === "Page.loadEventFired" && msg.sessionId === sessionId) {
    for (const w of waiters) clearTimeout(w.timer);
    for (const w of waiters) w.resolve();
    waiters.clear();
  }
  if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
    consoleErrors.push(msg.params.args.map((a) => a.description ?? a.value ?? a.type).join(" "));
  }
  if (msg.method === "Runtime.exceptionThrown") {
    consoleErrors.push(msg.params.exceptionDetails.exception?.description ?? "exception");
  }
  if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error") {
    consoleErrors.push(`${msg.params.entry.source}: ${msg.params.entry.text}`);
  }
});
await send("Page.enable");
await send("Runtime.enable");
await send("Log.enable");

const evalJs = async (expression) => {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) {
    throw new Error("JS: " + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text));
  }
  return r.result.value;
};
async function goto(url, settle = 1800) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const loaded = new Promise((resolve, reject) => {
      const w = { resolve, timer: setTimeout(() => reject(new Error("load timeout")), 40000) };
      waiters.add(w);
    });
    await send("Page.navigate", { url });
    try {
      await loaded;
    } catch (e) {
      console.log(`  (load wait ${attempt}: ${e.message})`);
    }
    await sleep(settle);
    const href = await evalJs("location.href");
    if (href.startsWith(url)) return;
    console.log(`  (attempt ${attempt} landed on ${href}; retrying)`);
  }
}
async function waitFor(expr, ms = 90000) {
  const t0 = Date.now();
  for (;;) {
    if (await evalJs(`!!(${expr})`)) return true;
    if (Date.now() - t0 > ms) return false;
    await sleep(400);
  }
}
async function setViewport(width, height, dark) {
  await send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }],
  });
  await sleep(1100);
}
async function shot(name) {
  const r = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(`${OUT}\\${name}.png`, Buffer.from(r.data, "base64"));
}

const MEASURE = `(() => {
  const q = (s) => document.querySelector(s);
  const railRow = q(".c2-rail-row");
  const cluster = q(".c2-compact-cluster");
  const row = railRow ?? (cluster ? cluster.parentElement : null);
  const box = row ? row.closest(".c2-glass-surface") : null;
  const list = q(".c2-view-rail-list");
  const label = q(".c2-rail-label");
  const today = [...document.querySelectorAll("button")].find((b) =>
    (b.getAttribute("aria-label") || "").includes("Today"),
  );
  const edges = [...document.querySelectorAll(".c2-rail-edge")].map((e) =>
    e.className.includes("--hidden") ? "hidden" : "shown",
  );
  const tabs = [...document.querySelectorAll(".c2-view-rail-list [role='tab']")].map((t) =>
    t.textContent.trim(),
  );
  return {
    innerWidth: window.innerWidth,
    scheme: document.documentElement.getAttribute("data-mantine-color-scheme"),
    shape: railRow ? "rail" : cluster ? "compact" : q(".c2-pill-row") ? "mobile" : "none",
    boxHeight: box ? Math.round(box.getBoundingClientRect().height) : null,
    rowWidth: row ? Math.round(row.getBoundingClientRect().width) : null,
    railScrollWidth: list ? list.scrollWidth : null,
    railClientWidth: list ? list.clientWidth : null,
    railScrollLeft: list ? Math.round(list.scrollLeft) : null,
    edges,
    allViewsChevron: !!q('button[aria-label="All views"]'),
    addViewButton: !!q('button[aria-label="Add view"]'),
    label: label ? label.textContent.trim() : null,
    labelClipped: label ? label.scrollWidth > label.clientWidth + 1 : null,
    todayLabel: today ? today.getAttribute("aria-label") : null,
    todayWidth: today ? Math.round(today.getBoundingClientRect().width) : null,
    tabs,
    clusterWidth: cluster ? Math.round(cluster.getBoundingClientRect().width) : null,
  };
})()`;

const report = [];
async function step(name, { width, height, dark, offToday, pan }) {
  await setViewport(width, height, dark);
  if (offToday) {
    await evalJs(
      `(() => { const b = [...document.querySelectorAll("button")].find(x => (x.getAttribute("aria-label")||"").startsWith("Next")); if (b) b.click(); return !!b; })()`,
    );
    await sleep(1600);
  }
  if (pan) {
    await evalJs(
      `(() => { const l = document.querySelector(".c2-view-rail-list"); if (!l) return false; l.scrollLeft = 9999; return true; })()`,
    );
    await sleep(900);
  }
  const m = await evalJs(MEASURE);
  if (m.shape === "none") {
    console.log("  body:", String(await evalJs("document.body.innerText.slice(0,200)")).replace(/\n/g, " / "));
  }
  await shot(name);
  report.push({ name, width, height, dark: !!dark, offToday: !!offToday, pan: !!pan, ...m });
  console.log(`${name}  ${JSON.stringify(m)}`);
}

// ------------------------------------------------------------------ sign in
const LOGIN_INPUT = 'input[aria-label="Password or phone number plus login keyword"]';
await setViewport(1440, 900, false);
await goto(`${BASE}/login`, 1400);
await waitFor(`document.querySelector(${JSON.stringify(LOGIN_INPUT)})`, 30000);
await evalJs(`(() => {
  const el = document.querySelector(${JSON.stringify(LOGIN_INPUT)});
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(
    el,
    ${JSON.stringify(MODE === "staff" ? STAFF : PW)},
  );
  el.dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector('button[type="submit"]').click();
  return true;
})()`);
await sleep(4000);
console.log("signed in:", await evalJs("location.href"));
// The PWA service worker serves a cached /api/dashboard/load, which pins the
// chrome flag to whatever the cached payload carried — and the flag under test is
// flipped straight in the database. Unregister + clear so every run reads the
// server truth (and the document is never the SW's stamped copy).
console.log(
  "service worker:",
  await evalJs(`(async () => {
    const regs = await (navigator.serviceWorker?.getRegistrations?.() ?? Promise.resolve([]));
    await Promise.all(regs.map((r) => r.unregister()));
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
    return "unregistered " + regs.length + ", caches " + keys.length;
  })()`),
);

if (MODE === "compact") {
  await goto(`${BASE}/dashboard`, 3000);
  if (!(await waitFor('document.querySelector(".c2-compact-cluster") || document.querySelector(".c2-rail-row")'))) {
    console.log("chrome never appeared:", await evalJs("location.href"));
  }
  const STEPS = [
    ["compact-1920-light", 1920, 1080, false, {}],
    ["compact-1440-light", 1440, 900, false, {}],
    ["compact-1440-dark", 1440, 900, true, {}],
    ["compact-1024-light", 1024, 768, false, {}],
    ["compact-1440-offtoday", 1440, 900, false, { offToday: true }],
  ];
  for (const [name, w, h, dark, extra] of STEPS) {
    await step(name, { width: w, height: h, dark, ...extra });
  }
  await goto(`${BASE}/settings/feature-flags`, 2500);
  await shot("flags-page-compact");
} else if (MODE === "root") {
  await goto(`${BASE}/dashboard`, 3000);
  if (!(await waitFor('document.querySelector(".c2-rail-row")'))) {
    console.log("rail never appeared:", await evalJs("location.href"));
  }
  const STEPS = [
    ["rail-1920-light", 1920, 1080, false, {}],
    ["rail-1440-light", 1440, 900, false, {}],
    ["rail-1440-dark", 1440, 900, true, {}],
    ["rail-1366-light", 1366, 768, false, {}],
    ["rail-1280-light", 1280, 800, false, {}],
    ["rail-1024-light", 1024, 768, false, {}],
    ["rail-800-light", 800, 600, false, {}],
    ["rail-640-light", 640, 800, false, {}],
    ["rail-390-light", 390, 844, false, {}],
    ["rail-1440-offtoday", 1440, 900, false, { offToday: true }],
  ];
  for (const [name, w, h, dark, extra] of STEPS) {
    await step(name, { width: w, height: h, dark, ...extra });
  }
  await goto(`${BASE}/settings/feature-flags`, 2500);
  await shot("flags-page-rail");
} else {
  await goto(`${BASE}/dashboard`, 3000);
  if (!(await waitFor('document.querySelector(".c2-rail-row")'))) {
    console.log("rail never appeared:", await evalJs("location.href"));
  }
  const STEPS = [
    ["rail5-1920-light", 1920, 1080, false, {}],
    ["rail5-1440-light", 1440, 900, false, {}],
    ["rail5-1440-dark", 1440, 900, true, {}],
    ["rail5-1440-panned", 1440, 900, false, { pan: true }],
    ["rail5-1280-light", 1280, 800, false, {}],
    ["rail5-1440-offtoday", 1440, 900, false, { offToday: true }],
  ];
  for (const [name, w, h, dark, extra] of STEPS) {
    await step(name, { width: w, height: h, dark, ...extra });
  }
  // No Settings pass here: a staff session is not an admin, so /settings
  // redirects straight back to /dashboard.
}

writeFileSync(`${OUT}\\report-${MODE}.json`, JSON.stringify({ report, consoleErrors }, null, 2));
console.log("CONSOLE ERRORS:", consoleErrors.length);
for (const e of consoleErrors.slice(0, 10)) console.log("  -", e.slice(0, 200));
ws.close();
chrome.kill();
