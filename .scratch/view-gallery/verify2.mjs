/**
 * Visual + interaction verification for the improved view gallery.
 * Temporary /preview harness; headless Edge over raw CDP.
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const PORT = 9600 + Math.floor(Math.random() * 120);
const BASE = "http://localhost:3000";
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

const profile = `${process.env.TEMP}\\edge-gallery2-${Date.now()}`;
const browser = spawn(
  EDGE,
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

async function connect() {
  for (let i = 0; i < 120; i += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (response.ok) return await response.json();
    } catch {
      // waiting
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
    const text = msg.params.args.map((a) => a.description ?? a.value ?? a.type).join(" ");
    const stack = (msg.params.stackTrace?.callFrames ?? [])
      .slice(0, 8)
      .map((frame) => `${frame.functionName}@${frame.url}:${frame.lineNumber}`)
      .join(" | ");
    consoleErrors.push(`${text} :: ${stack}`);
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

async function goto(url, settle = 1500) {
  const loaded = waitLoad();
  await send("Page.navigate", { url });
  try {
    await loaded;
  } catch {
    // dev overlay
  }
  await sleep(settle);
}

async function waitForJs(expression, timeoutMs = 60000) {
  const start = Date.now();
  for (;;) {
    if (await evalJs(`!!(${expression})`)) return true;
    if (Date.now() - start > timeoutMs) return false;
    await sleep(200);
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
  await sleep(450);
}

async function shot(name) {
  const result = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(`${OUT}\\${name}.png`, Buffer.from(result.data, "base64"));
}

async function key(key, code, virtualKeyCode) {
  await send("Input.dispatchKeyEvent", {
    type: "keyDown",
    key,
    code,
    windowsVirtualKeyCode: virtualKeyCode,
  });
  await send("Input.dispatchKeyEvent", {
    type: "keyUp",
    key,
    code,
    windowsVirtualKeyCode: virtualKeyCode,
  });
  await sleep(180);
}

const MEASURE = `(() => {
  const grid = document.querySelector(".c2-view-gallery-grid");
  const cards = [...document.querySelectorAll(".c2-view-card")];
  const dialog = document.querySelector('[role="dialog"]');
  const body = dialog?.querySelector(".mantine-Modal-body") ?? dialog?.querySelector('[class*="Modal-body"]');
  const active = document.querySelector(".c2-view-card[data-active]");
  const activeBody = active?.querySelector(".c2-view-card-body");
  const headerAdd = dialog?.querySelector('button[aria-label="Add view"]');
  const trigger = document.querySelector("#gallery-trigger");
  const activeRect = active?.getBoundingClientRect();
  const bodyRect = body?.getBoundingClientRect();
  const activeElement = document.activeElement;
  const columns = grid ? getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length : 0;
  const statuses = cards.map((card) => card.querySelector(".c2-view-card-status")?.textContent?.trim());
  return {
    scheme: document.documentElement.getAttribute("data-mantine-color-scheme"),
    cards: cards.length,
    columns,
    hydratedStatuses: statuses.filter((s) => s === "Loading preview").length,
    neverOpened: statuses.filter((s) => s === "Not opened yet").length,
    activeCard: active?.querySelector(".c2-view-card-name")?.textContent?.trim(),
    activeStatus: active?.querySelector(".c2-view-card-status")?.textContent?.trim(),
    activeVisible:
      activeRect && bodyRect
        ? activeRect.top >= bodyRect.top - 2 && activeRect.bottom <= bodyRect.bottom + 2
        : null,
    activeTopVisible:
      activeRect && bodyRect
        ? activeRect.top >= bodyRect.top - 2 && activeRect.top < bodyRect.bottom
        : null,
    activeInBodyScroll: activeRect && bodyRect ? Math.round(activeRect.top - bodyRect.top) : null,
    panel: dialog ? { width: Math.round(dialog.getBoundingClientRect().width), height: Math.round(dialog.getBoundingClientRect().height) } : null,
    headerAdd: headerAdd ? Math.round(headerAdd.getBoundingClientRect().width) : null,
    triggerPopup: trigger?.getAttribute("aria-haspopup"),
    activeElement: activeElement
      ? {
          tag: activeElement.tagName,
          className: String(activeElement.className).slice(0, 80),
          label: activeElement.getAttribute("aria-label"),
          text: (activeElement.textContent ?? "").trim().slice(0, 40),
        }
      : null,
    activeBodyTabIndex: activeBody?.getAttribute("tabindex"),
    otherBodyTabIndex: cards.find((card) => !card.hasAttribute("data-active"))?.querySelector(".c2-view-card-body")?.getAttribute("tabindex"),
    firstBodyTabIndex: cards[0]?.querySelector(".c2-view-card-body")?.getAttribute("tabindex"),
    focusedCardBody: document.activeElement?.classList?.contains("c2-view-card-body")
      ? Number(document.activeElement.closest("[data-card-index]")?.dataset.cardIndex)
      : null,
    modalOpen: !!dialog,
    fly: !!document.querySelector(".c2-view-fly"),
  };
})()`;

async function openGallery() {
  await evalJs(`document.querySelector("#gallery-trigger").click()`);
  return waitForJs(`document.querySelector(".c2-view-gallery-grid")`);
}

async function closeGallery() {
  await key("Escape", "Escape", 27);
  await waitForJs(`!document.querySelector('[role="dialog"]')`);
}

const report = [];
await goto(`${BASE}/preview`, 2500);
console.log("preview:", await evalJs("location.href"));
if (!(await waitForJs('document.querySelector("#gallery-trigger")'))) {
  console.log("trigger missing:", String(await evalJs("document.body.innerText.slice(0,400)")));
}

const steps = [
  ["1440 light", 1440, 900, false, false],
  ["1440 dark", 1440, 900, true, false],
  ["1024 light", 1024, 768, false, false],
  ["768 light", 768, 1024, false, false],
  ["390 light", 390, 844, false, true],
  ["360 light", 360, 800, false, true],
  ["320 light", 320, 568, false, true],
  ["844 landscape", 844, 390, false, false],
];

for (const [label, width, height, dark, mobile] of steps) {
  await setViewport(width, height, dark, mobile);
  if (await evalJs('!!document.querySelector(\'[role="dialog"]\')')) {
    await closeGallery();
  }
  await openGallery();
  await sleep(650);
  const measure = await evalJs(MEASURE);
  const name = `gallery2-${width}${height === 390 ? "-landscape" : ""}${dark ? "-dark" : ""}`;
  await shot(name);
  report.push({ label, name, width, height, dark, mobile, ...measure });
  console.log(name, JSON.stringify(measure));
  writeFileSync(`${OUT}\\report2.json`, JSON.stringify({ report, consoleErrors }, null, 2));
}

// ---- hydration state (gallery closed, toggle to loading, reopen) -----------
await setViewport(1440, 900, false, false);
if (await evalJs('!!document.querySelector(\'[role="dialog"]\')')) {
  await closeGallery();
}
await evalJs(`document.querySelector("#toggle-hydrated").click()`);
await openGallery();
await sleep(300);
const loading = await evalJs(MEASURE);
await shot("gallery2-loading");
report.push({ label: "loading", ...loading });
console.log("loading:", JSON.stringify(loading));
await closeGallery();
await evalJs(`document.querySelector("#toggle-hydrated").click()`);

// ---- keyboard: initial focus, roving tabindex, Home/End/Arrow -------------
await openGallery();
await sleep(300);
const initial = await evalJs(MEASURE);
await shot("gallery2-focus");
report.push({ label: "initial-focus", ...initial });
console.log("initial:", JSON.stringify(initial));
await key("Home", "Home", 36);
const home = await evalJs(MEASURE);
console.log("home:", JSON.stringify({ focused: home.focusedCardBody, first: home.firstBodyTabIndex, activeBody: home.activeBodyTabIndex }));
await key("ArrowRight", "ArrowRight", 39);
const right = await evalJs(MEASURE);
console.log("right:", JSON.stringify({ focused: right.focusedCardBody, first: right.firstBodyTabIndex }));
await key("End", "End", 35);
const end = await evalJs(MEASURE);
console.log("end:", JSON.stringify({ focused: end.focusedCardBody, first: end.firstBodyTabIndex }));
report.push({ label: "keyboard", initial, home, right, end });

// ---- focus return after an Edit dialog ------------------------------------
await key("Home", "Home", 36);
const beforeMenu = await evalJs(MEASURE);
await evalJs(`document.querySelector('.c2-view-card[data-card-index="0"] .c2-view-card-control--end button').click()`);
await sleep(300);
const menuOpen = await evalJs(`!!document.querySelector('[role="menu"]')`);
await evalJs(`(() => {
  const item = [...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent.trim() === "Edit");
  item?.click();
  return !!item;
})()`);
await sleep(500);
const editOpen = await evalJs(`!!document.querySelector('button[aria-label="Close"]') || !!document.querySelector('[role="dialog"]')`);
await evalJs(`(() => {
  const button = [...document.querySelectorAll('[role="dialog"] button')].find((el) => el.textContent.trim() === "Cancel");
  button?.click();
  return !!button;
})()`);
await sleep(700);
const afterDialog = await evalJs(MEASURE);
report.push({ label: "focus-return", menuOpen, editOpen, afterDialog });
console.log("focus return:", JSON.stringify({ menuOpen, editOpen, active: afterDialog.activeElement }));

// ---- fly -----------------------------------------------------------------
await closeGallery();
await openGallery();
await evalJs(`(() => {
  const cards = [...document.querySelectorAll(".c2-view-card")];
  const target = cards.find((card) => !card.hasAttribute("data-active"));
  target?.querySelector(".c2-view-card-body")?.click();
  return !!target;
})()`);
const flyImmediately = await evalJs(MEASURE);
await shot("gallery2-fly-start");
await sleep(160);
await shot("gallery2-fly-mid");
await sleep(450);
const flyAfter = await evalJs(MEASURE);
report.push({ label: "fly", flyImmediately, flyAfter });
console.log("fly:", JSON.stringify({ immediate: flyImmediately.fly, after: flyAfter.fly, modal: flyAfter.modalOpen }));

// ---- reduced motion: no fly ----------------------------------------------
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
report.push({ label: "reduced", reduced });
console.log("reduced:", JSON.stringify({ fly: reduced.fly, modal: reduced.modalOpen }));

// ---- drag -----------------------------------------------------------------
await send("Emulation.setEmulatedMedia", {
  features: [
    { name: "prefers-color-scheme", value: "light" },
    { name: "prefers-reduced-motion", value: "no-preference" },
  ],
});
await openGallery();
await evalJs(`(() => {
  const body = document.querySelector(".mantine-Modal-body");
  if (body) body.scrollTop = 0;
  return true;
})()`);
await sleep(250);
const handle = await evalJs(`(() => {
  const body = document.querySelector(".mantine-Modal-body");
  const bounds = body?.getBoundingClientRect();
  const handles = [...document.querySelectorAll(".c2-view-card-control--start button")];
  const el = handles.find((candidate) => {
    const r = candidate.getBoundingClientRect();
    return !!bounds && r.top > bounds.top + 4 && r.bottom < bounds.bottom - 4;
  });
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
})()`);
if (handle) {
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: handle.x, y: handle.y, button: "left", buttons: 1, clickCount: 1 });
  for (let step = 1; step <= 6; step += 1) {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: handle.x + step * 30, y: handle.y + step * 12, button: "left", buttons: 1 });
    await sleep(40);
  }
  await shot("gallery2-drag-mid");
  const drag = await evalJs(MEASURE);
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: handle.x + 180, y: handle.y + 72, button: "left", buttons: 0, clickCount: 1 });
  await sleep(600);
  report.push({ label: "drag", drag, after: await evalJs(MEASURE) });
  console.log("drag:", JSON.stringify({ cards: drag.cards, modal: drag.modalOpen, columns: drag.columns }));
}

writeFileSync(`${OUT}\\report2.json`, JSON.stringify({ report, consoleErrors }, null, 2));
console.log("CONSOLE ERRORS:", consoleErrors.length);
for (const error of consoleErrors.slice(0, 10)) console.log("-", error.slice(0, 220));

ws.close();
browser.kill();
