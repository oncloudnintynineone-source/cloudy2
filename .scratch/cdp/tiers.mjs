/**
 * Tier sweep for the desktop chrome: rail vs compact by row width, and the
 * icon-square → labelled step for the two primary actions.
 *   STAFF=<phone><keyword> node .scratch/cdp/tiers.mjs
 * Writes .scratch/shots/tier-*.png and prints a JSON report.
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9950 + Math.floor(Math.random() * 45);
const BASE = "http://localhost:3000";
const PW = process.env.STAFF;
const SHOTS = ".scratch/shots";
mkdirSync(SHOTS, { recursive: true });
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

const profile = `${tmpdir()}\\cdp-tiers-${Date.now()}`;
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    `--remote-debugging-port=${PORT}`,
    "--remote-allow-origins=*",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--hide-scrollbars",
    "about:blank",
  ],
  { stdio: "ignore" },
);
let info;
for (let i = 0; i < 80 && !info; i++) {
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
    if (r.ok) info = await r.json();
  } catch {}
  if (!info) await sleep(250);
}
const ws = new WebSocket(info.webSocketDebuggerUrl);
await new Promise((res, rej) => {
  ws.onopen = res;
  ws.onerror = rej;
});
const cdp = new Client(ws);
const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
const send = (m, p) => cdp.send(m, p, sessionId);
const waiters = new Set();
const PROBLEMS = [];
cdp.listeners.add((m) => {
  if (m.method === "Page.loadEventFired" && m.sessionId === sessionId) {
    for (const w of waiters) clearTimeout(w.timer);
    for (const w of waiters) w.resolve();
    waiters.clear();
  }
  if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") {
    PROBLEMS.push(`console.error: ${m.params.args.map((a) => a.value ?? a.description).join(" ")}`);
  }
  if (m.method === "Runtime.exceptionThrown") {
    PROBLEMS.push(`exception: ${m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text}`);
  }
});
await send("Page.enable");
await send("Runtime.enable");
const evalJs = async (expression) => {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) {
    throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  }
  return r.result.value;
};
async function goto(url, settle = 1500) {
  const loaded = new Promise((resolve) => {
    const w = { resolve, timer: setTimeout(resolve, 40000) };
    waiters.add(w);
  });
  await send("Page.navigate", { url });
  await loaded;
  await sleep(settle);
}
async function waitFor(expr, ms = 90000) {
  const t0 = Date.now();
  for (;;) {
    if (await evalJs(`!!(${expr})`)) return true;
    if (Date.now() - t0 > ms) return false;
    await sleep(400);
  }
}
const setWidth = async (width, settle = 1000) => {
  await send("Emulation.setDeviceMetricsOverride", {
    width,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await sleep(settle);
};
async function shot(name, pad = 8) {
  const r = await evalJs(`(() => {
    const el = document.querySelector(".c2-rail-row") ?? document.querySelector(".c2-compact-cluster")?.parentElement;
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  })()`);
  if (!r) {
    console.log(`shot skipped (no chrome row): ${name}`);
    return;
  }
  const { data } = await send("Page.captureScreenshot", {
    format: "png",
    clip: {
      x: Math.max(0, r.x - pad),
      y: Math.max(0, r.y - pad),
      width: r.w + pad * 2,
      height: r.h + pad * 2,
      scale: 2,
    },
  });
  writeFileSync(`${SHOTS}/${name}.png`, Buffer.from(data, "base64"));
}

const MEASURE = `(() => {
  const railRow = document.querySelector(".c2-rail-row");
  const cluster = document.querySelector(".c2-compact-cluster");
  const row = railRow ?? (cluster ? cluster.parentElement : null);
  const list = document.querySelector(".c2-view-rail-list");
  const pill = document.querySelector(".c2-today-pill");
  const px = (n) => Math.round(n * 10) / 10;
  const action = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      tag: el.tagName,
      w: px(r.width),
      h: px(r.height),
      text: (el.textContent || "").trim(),
      aria: el.getAttribute("aria-label"),
      title: el.getAttribute("title"),
      iconOnly: el.tagName === "BUTTON" && !(el.textContent || "").trim(),
    };
  };
  return {
    viewport: window.innerWidth,
    shape: railRow ? "rail" : "compact",
    rowW: row ? Math.round(row.getBoundingClientRect().width) : null,
    strip: list ? Math.round(list.clientWidth) : null,
    cluster: cluster ? Math.round(cluster.getBoundingClientRect().width) : null,
    newEvent: action(".c2-glass-fab--brand-solid"),
    quickLinks: action(".c2-glass-fab--accent-solid"),
    todayPill: pill
      ? { w: px(pill.getBoundingClientRect().width), text: (pill.textContent || "").trim() }
      : null,
  };
})()`;

const REPORT = { sweep: {}, offToday: {}, collapsed: {}, problems: PROBLEMS };

// ── sign in ────────────────────────────────────────────────────────────────
await setWidth(1440, 300);
await send("Emulation.setEmulatedMedia", {
  features: [{ name: "prefers-color-scheme", value: "light" }],
});
await goto(`${BASE}/login`, 1200);
await waitFor(
  'document.querySelector(\'input[aria-label="Password or phone number plus login keyword"]\')',
);
await evalJs(`(() => {
  const el = document.querySelector('input[aria-label="Password or phone number plus login keyword"]');
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(el, ${JSON.stringify(PW)});
  el.dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector('button[type="submit"]').click();
  return true;
})()`);
await sleep(4500);
await evalJs(`(async () => {
  const regs = await (navigator.serviceWorker?.getRegistrations?.() ?? Promise.resolve([]));
  await Promise.all(regs.map((r) => r.unregister()));
  const keys = await caches.keys();
  await Promise.all(keys.map((k) => caches.delete(k)));
})()`);
await goto(`${BASE}/dashboard`, 3000);
if (!(await waitFor('document.querySelector(".c2-rail-row, .c2-compact-cluster")', 120000))) {
  // a cold Turbopack compile can outlast the wait — one reload is enough
  await goto(`${BASE}/dashboard`, 4000);
  await waitFor('document.querySelector(".c2-rail-row, .c2-compact-cluster")', 120000);
}
await sleep(2000);

// ── the sweep (today on screen, so no Back-to-Today pill) ─────────────────
for (const width of [1024, 1264, 1272, 1280, 1366, 1440, 1452, 1600, 1920]) {
  await setWidth(width);
  REPORT.sweep[width] = await evalJs(MEASURE);
  if ([1272, 1280, 1440, 1452, 1920].includes(width)) {
    await shot(`tier-${width}`);
  }
}
await setWidth(1024);
await shot("tier-1024");

// ── off-today: the Back-to-Today pill is labelled and budgeted ─────────────
for (const width of [1272, 1452]) {
  await setWidth(width);
  await goto(`${BASE}/dashboard?date=2026-12-15`, 2500);
  await waitFor('document.querySelector(".c2-today-pill")', 60000);
  await sleep(1200);
  REPORT.offToday[width] = await evalJs(MEASURE);
  await shot(`tier-${width}-offtoday`);
}

// ── sidebar collapsed: the row is what is measured ────────────────────────
await goto(`${BASE}/dashboard`, 2500);
await waitFor('document.querySelector(".c2-rail-row, .c2-compact-cluster")', 60000);
for (const width of [1280, 1440]) {
  await setWidth(width);
  const clicked = await evalJs(`(() => {
    const el = document.querySelector('[aria-label^="Collapse sidebar"]');
    if (!el) return false;
    el.click();
    return true;
  })()`);
  await sleep(1200);
  REPORT.collapsed[width] = { clicked, ...(await evalJs(MEASURE)) };
  await shot(`tier-${width}-collapsed`);
  // put the sidebar back for the next width
  await evalJs(`(() => {
    const el = document.querySelector('[aria-label^="Expand sidebar"]');
    if (el) el.click();
    return true;
  })()`);
  await sleep(1000);
}

// ── dark scheme at the narrowest rail ─────────────────────────────────────
await setWidth(1272);
await send("Emulation.setEmulatedMedia", {
  features: [{ name: "prefers-color-scheme", value: "dark" }],
});
await sleep(900);
REPORT.dark1272 = await evalJs(MEASURE);
await shot("tier-1272-dark");
await send("Emulation.setEmulatedMedia", {
  features: [{ name: "prefers-color-scheme", value: "light" }],
});

console.log(JSON.stringify(REPORT, null, 1));
ws.close();
chrome.kill();
