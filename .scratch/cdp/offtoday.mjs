/**
 * Off-today pass (Back to Today pill visible) at the three rail widths that
 * matter: the narrowest rail, the label-restore step, and a wide row.
 *   STAFF=<phone><keyword> node .scratch/cdp/offtoday.mjs
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9930 + Math.floor(Math.random() * 25);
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

const profile = `${tmpdir()}\\cdp-offtoday-${Date.now()}`;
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
async function shot(name, pad = 8) {
  const r = await evalJs(`(() => {
    const el = document.querySelector(".c2-rail-row") ?? document.querySelector(".c2-compact-cluster")?.parentElement;
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  })()`);
  if (!r) return;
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
  const list = document.querySelector(".c2-view-rail-list");
  const pill = document.querySelector(".c2-today-pill");
  const px = (n) => Math.round(n * 10) / 10;
  const act = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { w: px(r.width), h: px(r.height), text: (el.textContent || "").trim() };
  };
  return {
    viewport: window.innerWidth,
    shape: railRow ? "rail" : "compact",
    rowW: railRow ? Math.round(railRow.getBoundingClientRect().width) : null,
    strip: list ? Math.round(list.clientWidth) : null,
    pill: pill ? { w: px(pill.getBoundingClientRect().width), text: (pill.textContent || "").trim() } : null,
    newEvent: act(".c2-glass-fab--brand-solid"),
    quickLinks: act(".c2-glass-fab--accent-solid"),
  };
})()`;

const REPORT = { rows: {}, problems: PROBLEMS };

await send("Emulation.setDeviceMetricsOverride", {
  width: 1440,
  height: 900,
  deviceScaleFactor: 1,
  mobile: false,
});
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

for (const width of [1272, 1452, 1600]) {
  await send("Emulation.setDeviceMetricsOverride", {
    width,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await goto(`${BASE}/dashboard?date=2026-12-15`, 3500);
  const ok = await waitFor(
    'document.querySelector(".c2-today-pill") && document.querySelector(".c2-rail-row")',
    90000,
  );
  await sleep(1500);
  REPORT.rows[width] = { ready: ok, ...(await evalJs(MEASURE)) };
  await shot(`tier-${width}-offtoday`);
}

console.log(JSON.stringify(REPORT, null, 1));
ws.close();
chrome.kill();
