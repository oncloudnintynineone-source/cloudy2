/**
 * Visual verification for the single-row desktop chrome (desktopChrome flag).
 *
 * Drives headless Chrome over raw CDP (no Chrome DevTools MCP configured in this
 * session, and no puppeteer in node_modules â€” Node 24's global WebSocket is the
 * whole client). Logs in through the real /login form, sweeps viewports, flips
 * the feature flag through the real Settings UI, measures the pinned chrome box
 * and writes PNGs + a JSON report under .scratch/shots/.
 *
 *   BREAK_GLASS=... node .scratch/cdp/shot.mjs
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9300 + Math.floor(Math.random() * 150);
const BASE = "http://localhost:3000";
const OUT = ".scratch/shots";
const PW = process.env.BREAK_GLASS;
if (!PW) throw new Error("BREAK_GLASS env var is required");

mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- CDP client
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
        if (msg.error) reject(new Error(`${msg.error.message} ${JSON.stringify(msg.error.data ?? "")}`));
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

const profile = `${tmpdir()}\\cdp-profile-${Date.now()}`;
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    `--remote-debugging-port=${PORT}`,
    `--remote-allow-origins=*`,
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-features=TranslateUI",
    "--hide-scrollbars",
    "--force-device-scale-factor=1",
    "about:blank",
  ],
  { stdio: "ignore" },
);

async function connect() {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (r.ok) return await r.json();
    } catch {}
    await sleep(250);
  }
  throw new Error("chrome devtools endpoint never came up");
}

const version = await connect();
const ws = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.onopen = resolve;
  ws.onerror = () => reject(new Error("websocket failed"));
});
const cdp = new Client(ws);

const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });

const send = (m, p) => cdp.send(m, p, sessionId);
const consoleErrors = [];
cdp.listeners.add((msg) => {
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
await send("Page.setLifecycleEventsEnabled", { enabled: true });

async function evalJs(expression) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) {
    throw new Error("JS: " + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text));
  }
  return r.result.value;
}

const loadWaiters = new Set();
cdp.listeners.add((msg) => {
  if (msg.method === "Page.loadEventFired" && msg.sessionId === sessionId) {
    for (const w of loadWaiters) clearTimeout(w.timer);
    for (const w of loadWaiters) w.resolve();
    loadWaiters.clear();
  }
});

function waitLoad(timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const w = { resolve, reject, timer: null };
    w.timer = setTimeout(() => {
      loadWaiters.delete(w);
      reject(new Error("page load timeout"));
    }, timeoutMs);
    loadWaiters.add(w);
  });
}

async function waitForJs(expression, timeoutMs = 25000) {
  const t0 = Date.now();
  for (;;) {
    if (await evalJs(`!!(${expression})`)) return true;
    if (Date.now() - t0 > timeoutMs) return false;
    await sleep(300);
  }
}

async function goto(url, settle = 1500) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const loaded = waitLoad();
    await send("Page.navigate", { url });
    try {
      await loaded;
    } catch (e) {
      console.log(`  (load wait, attempt ${attempt}: ${e.message})`);
    }
    await sleep(settle);
    const href = await evalJs("location.href");
    if (href.startsWith(url)) return;
    console.log(`  (navigation attempt ${attempt} landed on ${href}; retrying)`);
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
  await sleep(900);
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
  const edges = [...document.querySelectorAll(".c2-rail-edge")].map(
    (e) => (e.className.includes("--hidden") ? "hidden" : "shown"),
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
    railWidth: railRow && list ? Math.round(railRow.querySelector(".c2-view-rail").getBoundingClientRect().width) : null,
    railScrollWidth: list ? list.scrollWidth : null,
    railClientWidth: list ? list.clientWidth : null,
    edges,
    label: label ? label.textContent.trim() : null,
    labelClipped: label ? label.scrollWidth > label.clientWidth + 1 : null,
    todayLabel: today ? today.getAttribute("aria-label") : null,
    todayWidth: today ? Math.round(today.getBoundingClientRect().width) : null,
    tabs,
    clusterWidth: cluster ? Math.round(cluster.getBoundingClientRect().width) : null,
  };
})()`;

const report = [];
async function waitForChrome(timeoutMs = 120000) {
  const t0 = Date.now();
  for (;;) {
    const ready = await evalJs(
      `!!(document.querySelector(".c2-nav-row") || document.querySelector(".c2-compact-cluster") || document.querySelector(".c2-pill-row"))`,
    );
    if (ready) return true;
    if (Date.now() - t0 > timeoutMs) return false;
    await sleep(1000);
  }
}
async function step(label, { width, height, dark, name, offToday }) {
  await setViewport(width, height, dark);
  if (offToday) {
    await evalJs(
      `(() => { const b = [...document.querySelectorAll("button")].find(x => (x.getAttribute("aria-label")||"").startsWith("Next")); if (b) b.click(); return !!b; })()`,
    );
    await sleep(1400);
  } else {
    await evalJs(
      `(() => { const b = [...document.querySelectorAll("button")].find(x => (x.getAttribute("aria-label")||"") === "Back to Today"); if (b) b.click(); return !!b; })()`,
    );
    await sleep(1400);
  }
  const m = await evalJs(MEASURE);
  const errorsBefore = consoleErrors.length;
  await shot(name);
  report.push({ label, name, width, height, dark: !!dark, offToday: !!offToday, errors: consoleErrors.length - errorsBefore, ...m });
  console.log(`${name}  ${JSON.stringify(m)}`);
}

// ------------------------------------------------------------------- login
await setViewport(1440, 900, false);
await goto(`${BASE}/login`, 1200);
const LOGIN_INPUT = 'input[aria-label="Password or phone number plus login keyword"]';
if (!(await waitForJs(`document.querySelector(${JSON.stringify(LOGIN_INPUT)})`))) {
  console.log("login input never appeared; href =", await evalJs("location.href"));
}
await evalJs(`(() => {
  const el = document.querySelector(${JSON.stringify(LOGIN_INPUT)});
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  set.call(el, ${JSON.stringify(PW)});
  el.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
})()`);
await evalJs(`document.querySelector('button[type="submit"]').click()`);
await sleep(3500);
console.log("after login:", await evalJs("location.href"));

// ----------------------------------------------------- flag state (rail first)
await goto(`${BASE}/dashboard`, 3000);
await waitForChrome();
console.log("dashboard:", await evalJs("location.href"));
console.log("body text head:", String(await evalJs("document.body.innerText.slice(0, 400)")).replace(/\n/g, " / "));

if (process.env.SMOKE) {
  await setViewport(1440, 900, false);
  const m = await evalJs(MEASURE);
  await shot("smoke-1440");
  report.push({ label: "smoke", name: "smoke-1440", width: 1440, height: 900, ...m });
  console.log("smoke:", JSON.stringify(m));
  writeFileSync(`${OUT}\\report.json`, JSON.stringify({ report, consoleErrors }, null, 2));
  console.log("CONSOLE ERRORS:", consoleErrors.length, consoleErrors.slice(0, 5));
  ws.close();
  chrome.kill();
  process.exit(0);
}

const RAIL_STEPS = [
  ["1920 rail light", 1920, 1080, false, "rail-1920-light"],
  ["1440 rail light", 1440, 900, false, "rail-1440-light"],
  ["1440 rail dark", 1440, 900, true, "rail-1440-dark"],
  ["1366 rail light", 1366, 768, false, "rail-1366-light"],
  ["1280 rail light", 1280, 800, false, "rail-1280-light"],
  ["1024 rail light", 1024, 768, false, "rail-1024-light"],
  ["800 rail light", 800, 600, false, "rail-800-light"],
  ["768 rail light", 768, 1024, false, "rail-768-light"],
  ["640 rail light", 640, 800, false, "rail-640-light"],
  ["390 mobile light", 390, 844, false, "rail-390-light"],
  ["1440 rail off-today", 1440, 900, false, "rail-1440-offtoday"],
  ["1280 rail off-today", 1280, 800, false, "rail-1280-offtoday"],
];
for (const [label, w, h, dark, name] of RAIL_STEPS) {
  try {
    await step(label, { width: w, height: h, dark, name, offToday: name.includes("offtoday") });
  } catch (e) {
    console.log(`${name} FAILED: ${e.message}`);
  }
  writeFileSync(`${OUT}\\report.json`, JSON.stringify({ report, consoleErrors }, null, 2));
}

// ------------------------------------------------------- flip flag via Settings
const SEGMENTS = ["Single-row rail", "Compact navigator"];
// Mantine's SegmentedControl keeps the value on the hidden radio, so the checked
// radio's value IS the flag value ("rail" / "compact") — no label matching needed.
const readFlag = () =>
  evalJs(
    `[...document.querySelectorAll('input[type="radio"]')].filter((i) => i.checked).map((i) => i.value).join(",")`,
  );
const flipTo = (wanted) =>
  evalJs(`(async () => {
    const labels = [...document.querySelectorAll("label")].filter((l) =>
      ${JSON.stringify(SEGMENTS)}.includes(l.textContent.trim()),
    );
    const target = labels.find((l) => l.textContent.trim() === ${JSON.stringify(wanted)});
    if (!target) return "no-segment:" + labels.map((l) => l.textContent.trim()).join("|");
    (target.querySelector("input") ?? target).click();
    await new Promise((r) => setTimeout(r, 500));
    const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "Save");
    if (!b) return "no-save";
    b.click();
    await new Promise((r) => setTimeout(r, 2200));
    return "saved";
  })()`);

await setViewport(1440, 900, false);
await goto(`${BASE}/settings/feature-flags`, 2200);
console.log("flag before:", await readFlag());
await shot("flags-rail-before");
console.log("flip:", await flipTo("Compact navigator"));
await sleep(1200);
await shot("flags-compact-saved");
await goto(`${BASE}/settings/feature-flags`, 2000);
const flagNow = await readFlag();
console.log("flag now:", flagNow);
await shot("flags-compact-after");

// ------------------------------------------------------------- compact passes
const COMPACT_STEPS = [
  ["1920 compact light", 1920, 1080, false, "compact-1920-light"],
  ["1440 compact light", 1440, 900, false, "compact-1440-light"],
  ["1440 compact dark", 1440, 900, true, "compact-1440-dark"],
  ["1024 compact light", 1024, 768, false, "compact-1024-light"],
  ["1440 compact off-today", 1440, 900, false, "compact-1440-offtoday"],
];
if (/compact/i.test(flagNow ?? "")) {
  await goto(`${BASE}/dashboard`, 3000);
  await waitForChrome();
  for (const [label, w, h, dark, name] of COMPACT_STEPS) {
    try {
      await step(label, { width: w, height: h, dark, name, offToday: name.includes("offtoday") });
    } catch (e) {
      console.log(`${name} FAILED: ${e.message}`);
    }
    writeFileSync(`${OUT}\\report.json`, JSON.stringify({ report, consoleErrors }, null, 2));
  }
} else {
  console.log("COMPACT FLIP FAILED — skipping the compact pass");
}

// ------------------------------------------------------------- flip back to rail
await goto(`${BASE}/settings/feature-flags`, 2000);
console.log("flip back:", await flipTo("Single-row rail"));
await goto(`${BASE}/settings/feature-flags`, 2000);
console.log("flag final:", await readFlag());
await goto(`${BASE}/dashboard`, 2500);
await waitForChrome();
await setViewport(1440, 900, false);
report.push({ label: "final flag", name: "final", ...(await evalJs(MEASURE)) });

writeFileSync(`${OUT}\\report.json`, JSON.stringify({ report, consoleErrors }, null, 2));
console.log("\nCONSOLE ERRORS:", consoleErrors.length);
for (const e of consoleErrors.slice(0, 12)) console.log("  -", e.slice(0, 220));

ws.close();
chrome.kill();
rmSync(profile, { recursive: true, force: true });
