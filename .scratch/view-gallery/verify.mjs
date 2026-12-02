/**
 * Visual verification for the view gallery (temporary harness at /preview).
 * Headless Edge over raw CDP — Chrome DevTools MCP is not configured and the
 * checkout has no .env.local, so the full dashboard cannot be exercised here.
 * Writes PNGs + report.json under .scratch/view-gallery/.
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const PORT = 9500 + Math.floor(Math.random() * 150);
const BASE = "http://localhost:3100";
const OUT = ".scratch/view-gallery";
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Client {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Set();
    ws.onmessage = (event) => {
      const msg = JSON.parse(typeof event.data === "string" ? event.data : String(event.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else {
        for (const fn of this.listeners) fn(msg);
      }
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

const profile = `${process.env.TEMP}\\edge-gallery-${Date.now()}`;
const browser = spawn(
  EDGE,
  [
    "--headless=new",
    `--remote-debugging-port=${PORT}`,
    "--remote-allow-origins=*",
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
  for (let i = 0; i < 120; i += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (response.ok) return await response.json();
    } catch {
      // keep waiting
    }
    await sleep(250);
  }
  throw new Error("edge devtools endpoint never came up");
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
const send = (method, params) => cdp.send(method, params, sessionId);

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
await send("Network.enable");

async function evalJs(expression) {
  const result = await send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  }
  return result.result.value;
}

const loadWaiters = new Set();
cdp.listeners.add((msg) => {
  if (msg.method === "Page.loadEventFired" && msg.sessionId === sessionId) {
    for (const waiter of loadWaiters) {
      clearTimeout(waiter.timer);
      waiter.resolve();
    }
    loadWaiters.clear();
  }
});

function waitLoad(timeoutMs = 90000) {
  return new Promise((resolve, reject) => {
    const waiter = { resolve, reject, timer: null };
    waiter.timer = setTimeout(() => {
      loadWaiters.delete(waiter);
      reject(new Error("page load timeout"));
    }, timeoutMs);
    loadWaiters.add(waiter);
  });
}

async function goto(url, settle = 1200) {
  const loaded = waitLoad();
  await send("Page.navigate", { url });
  try {
    await loaded;
  } catch {
    // dev overlay can swallow the load event; settle anyway
  }
  await sleep(settle);
}

async function waitForJs(expression, timeoutMs = 60000) {
  const start = Date.now();
  for (;;) {
    if (await evalJs(`!!(${expression})`)) return true;
    if (Date.now() - start > timeoutMs) return false;
    await sleep(250);
  }
}

async function setViewport(width, height, dark, mobile = false) {
  await send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile,
  });
  await send("Emulation.setTouchEmulationEnabled", { enabled: mobile, maxTouchPoints: 5 });
  await send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-color-scheme", value: dark ? "dark" : "light" },
      { name: "prefers-reduced-motion", value: "no-preference" },
    ],
  });
  await sleep(500);
}

async function shot(name) {
  const result = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(`${OUT}\\${name}.png`, Buffer.from(result.data, "base64"));
}

const MEASURE = `(() => {
  const grid = document.querySelector(".c2-view-gallery-grid");
  const cards = [...document.querySelectorAll(".c2-view-card")];
  const dialog = document.querySelector('[role="dialog"]');
  const active = document.querySelector(".c2-view-card[data-active]");
  const columns = grid ? getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length : 0;
  const names = cards.map((card) => card.querySelector(".c2-view-card-name")?.textContent?.trim());
  const statuses = cards.map((card) => card.querySelector(".c2-view-card-status")?.textContent?.trim());
  const rect = dialog ? dialog.getBoundingClientRect() : null;
  return {
    scheme: document.documentElement.getAttribute("data-mantine-color-scheme"),
    cards: cards.length,
    columns,
    livePreviews: cards.filter((card) => {
      const status = card.querySelector(".c2-view-card-status")?.textContent ?? "";
      return !status.includes("Not opened yet");
    }).length,
    neverOpened: cards.filter((card) => (card.querySelector(".c2-view-card-status")?.textContent ?? "").includes("Not opened yet")).length,
    activeCard: active ? active.querySelector(".c2-view-card-name")?.textContent?.trim() : null,
    activeStatus: active ? active.querySelector(".c2-view-card-status")?.textContent?.trim() : null,
    names,
    statuses,
    panel: rect ? { width: Math.round(rect.width), height: Math.round(rect.height), left: Math.round(rect.left), top: Math.round(rect.top) } : null,
    fly: !!document.querySelector(".c2-view-fly"),
    modalOpen: !!dialog,
  };
})()`;

async function openGallery() {
  await evalJs(`document.querySelector("#gallery-trigger").click()`);
  return waitForJs(`document.querySelector(".c2-view-gallery-grid")`);
}

async function closeGallery() {
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(400);
}

const steps = [
  ["1440 light", 1440, 900, false, false],
  ["1440 dark", 1440, 900, true, false],
  ["1024 light", 1024, 768, false, false],
  ["768 light", 768, 1024, false, false],
  ["390 light", 390, 844, false, true],
  ["390 dark", 390, 844, true, true],
  ["360 light", 360, 800, false, true],
];

await goto(`${BASE}/preview`, 2000);
console.log("preview:", await evalJs("location.href"));
if (!(await waitForJs('document.querySelector("#gallery-trigger")'))) {
  console.log("trigger missing; body:", String(await evalJs("document.body.innerText.slice(0,600)")));
}

const report = [];
for (const [label, width, height, dark, mobile] of steps) {
  await setViewport(width, height, dark, mobile);
  if (!(await evalJs('!!document.querySelector(".c2-view-gallery-grid")'))) {
    await openGallery();
  }
  await sleep(450);
  const measure = await evalJs(MEASURE);
  const name = `gallery-${width}${dark ? "-dark" : ""}`;
  await shot(name);
  report.push({ label, name, width, height, dark, mobile, ...measure });
  console.log(name, JSON.stringify(measure));
  if (width === 1440 && !dark) {
    const fills = await evalJs(`(() => {
      const svg = document.querySelector('.c2-view-card[data-active] svg');
      if (!svg) return null;
      const rects = [...svg.querySelectorAll('rect')].map((rect) => ({
        fill: rect.getAttribute('fill'),
        fillOpacity: rect.getAttribute('fill-opacity'),
        computed: getComputedStyle(rect).fill,
        opacity: getComputedStyle(rect).fillOpacity,
      }));
      const root = getComputedStyle(document.documentElement);
      return {
        purples: [0,1,2,3,4,5,6,7,8,9].map((i) => root.getPropertyValue('--mantine-color-purple-' + i).trim()),
        red5: root.getPropertyValue('--mantine-color-red-5').trim(),
        blue5: root.getPropertyValue('--mantine-color-blue-5').trim(),
        accent5: root.getPropertyValue('--mantine-color-accent-5').trim(),
        gray6: root.getPropertyValue('--mantine-color-gray-6').trim(),
        rects: rects.slice(0, 10),
      };
    })()`);
    console.log("fills", JSON.stringify(fills));
    report.push({ label: "fills", fills });
  }
  writeFileSync(`${OUT}\\report.json`, JSON.stringify({ report, consoleErrors }, null, 2));
}

// ---- the fly (desktop light) -------------------------------------------------
await setViewport(1440, 900, false, false);
if (!(await evalJs('!!document.querySelector(".c2-view-gallery-grid")'))) {
  await openGallery();
}
await evalJs(`(() => {
  const cards = [...document.querySelectorAll(".c2-view-card")];
  const target = cards.find((card) => !card.hasAttribute("data-active"));
  target?.querySelector(".c2-view-card-body")?.click();
  return !!target;
})()`);
const flyImmediately = await evalJs(MEASURE);
await shot("fly-start");
await sleep(120);
await shot("fly-mid");
await sleep(400);
const flyAfter = await evalJs(MEASURE);
await shot("fly-after");
report.push({ label: "fly", flyImmediately, flyAfter });
console.log("fly immediately:", JSON.stringify(flyImmediately));
console.log("fly after:", JSON.stringify(flyAfter));

// ---- reduced motion: no fly ---------------------------------------------------
await send("Emulation.setEmulatedMedia", {
  features: [
    { name: "prefers-color-scheme", value: "light" },
    { name: "prefers-reduced-motion", value: "reduce" },
  ],
});
await openGallery();
await evalJs(`(() => {
  const cards = [...document.querySelectorAll(".c2-view-card")];
  const target = cards.find((card) => !card.hasAttribute("data-active"));
  target?.querySelector(".c2-view-card-body")?.click();
  return !!target;
})()`);
const reduced = await evalJs(MEASURE);
await sleep(300);
report.push({ label: "reduced-motion", reduced });
console.log("reduced motion:", JSON.stringify(reduced));

// ---- mid-drag frame -----------------------------------------------------------
await send("Emulation.setEmulatedMedia", {
  features: [
    { name: "prefers-color-scheme", value: "light" },
    { name: "prefers-reduced-motion", value: "no-preference" },
  ],
});
await openGallery();
const handle = await evalJs(`(() => {
  const el = document.querySelector(".c2-view-card-control--start button");
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
})()`);
let drag = null;
if (handle) {
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: handle.x, y: handle.y, button: "left", buttons: 1, clickCount: 1 });
  for (let step = 1; step <= 6; step += 1) {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: handle.x + step * 30, y: handle.y + step * 12, button: "left", buttons: 1 });
    await sleep(40);
  }
  await shot("drag-mid");
  drag = await evalJs(MEASURE);
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: handle.x + 180, y: handle.y + 72, button: "left", buttons: 0, clickCount: 1 });
  await sleep(700);
}
report.push({ label: "drag", drag, afterDrop: await evalJs(MEASURE) });
console.log("drag:", JSON.stringify(drag));
writeFileSync(`${OUT}\\report.json`, JSON.stringify({ report, consoleErrors }, null, 2));
console.log("CONSOLE ERRORS:", consoleErrors.length);
for (const error of consoleErrors.slice(0, 12)) console.log("-", error.slice(0, 220));

ws.close();
browser.kill();
