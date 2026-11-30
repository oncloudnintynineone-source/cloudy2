/**
 * Per-tab geometry + hover-overlay + wheel-pan probe for the dashboard rail.
 *   STAFF=<phone><keyword> node .scratch/cdp/tabs.mjs
 * Writes .scratch/shots/tabs-*.png and prints a JSON report.
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9800 + Math.floor(Math.random() * 90);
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

const profile = `${tmpdir()}\\cdp-tabs-${Date.now()}`;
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
cdp.listeners.add((m) => {
  if (m.method === "Page.loadEventFired" && m.sessionId === sessionId) {
    for (const w of waiters) clearTimeout(w.timer);
    for (const w of waiters) w.resolve();
    waiters.clear();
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
    const el = document.querySelector(".c2-rail-row") ?? document.querySelector(".c2-compact-cluster").parentElement;
    const b = el.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  })()`);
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

/** Geometry of every rail tab + its two overlay chips + the list. */
const MEASURE = `(() => {
  const row = document.querySelector(".c2-rail-row");
  const list = document.querySelector(".c2-view-rail-list");
  const px = (v) => Math.round(v * 10) / 10;
  const rectOf = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
  const overlap = (a, b) =>
    Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) > 0.5 &&
    Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)) > 0.5;
  const tabs = [...document.querySelectorAll(".c2-view-tab")].map((item) => {
    const tab = item.querySelector('[role="tab"]');
    const icon = tab.querySelector("svg");
    const label = [...tab.querySelectorAll("*")].find((el) => el.childElementCount === 0 && (el.textContent || "").trim());
    const itemRect = rectOf(item);
    const tabRect = rectOf(tab);
    const labelRect = label ? rectOf(label) : null;
    const iconRect = icon ? rectOf(icon) : null;
    const chips = [...item.querySelectorAll(".c2-tab-affordance")].map((chip) => {
      const cs = getComputedStyle(chip);
      const r = rectOf(chip);
      const btn = chip.querySelector("button");
      const centre = { x: Math.round(r.x + r.w / 2), y: Math.round(r.y + r.h / 2) };
      const hit = document.elementFromPoint(centre.x, centre.y);
      return {
        side: chip.className.includes("--start") ? "start" : "end",
        w: px(r.w),
        xFromItemLeft: px(r.x - itemRect.x),
        opacity: Number(cs.opacity),
        pe: cs.pointerEvents,
        position: cs.position,
        overLabel: labelRect ? overlap(r, labelRect) : null,
        overIcon: iconRect ? overlap(r, iconRect) : null,
        hitIsChip: !!(btn && hit && (hit === btn || btn.contains(hit))),
        hitTag: hit ? hit.tagName + (hit.getAttribute("role") ? "[" + hit.getAttribute("role") + "]" : "") : null,
      };
    });
    return {
      name: (tab.textContent || "").trim().slice(0, 24),
      itemW: px(itemRect.w),
      tabW: px(tabRect.w),
      labelW: labelRect ? px(labelRect.w) : null,
      padX: getComputedStyle(tab).paddingLeft + " / " + getComputedStyle(tab).paddingRight,
      chips,
    };
  });
  return {
    rowW: row.clientWidth,
    listClient: list.clientWidth,
    listScroll: list.scrollWidth,
    listPad: getComputedStyle(list).paddingLeft + " / " + getComputedStyle(list).paddingRight,
    contentSum: Math.round(tabs.reduce((n, t) => n + t.itemW, 0)),
    tabs,
  };
})()`;

const REPORT = {};

// ── sign in ────────────────────────────────────────────────────────────────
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
await goto(`${BASE}/dashboard`, 3000);
await waitFor('document.querySelector(".c2-view-rail-list")', 120000);
await sleep(2500);

// ── rest + hover states ────────────────────────────────────────────────────
REPORT.rest = await evalJs(MEASURE);
await shot("tabs-1440-rest");

const centreOf = (index) =>
  evalJs(`(() => {
    const item = document.querySelectorAll(".c2-view-tab")[${index}];
    const r = item.getBoundingClientRect();
    return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
  })()`);
const hover = async (index) => {
  const p = await centreOf(index);
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y, buttons: 0 });
  await sleep(400);
  return p;
};

for (const [label, index] of [
  ["first", 0],
  ["middle", 1],
]) {
  await hover(index);
  REPORT[`hover_${label}`] = await evalJs(MEASURE);
  await shot(`tabs-1440-hover-${label}`);
}

// The last tab is off-screen at scrollLeft 0, so pan to the end first — that is
// also the pass that checks the end-of-strip parking space (its ⋮ spills into
// the Add-view gap rather than over the button).
await evalJs(`(() => {
  const l = document.querySelector(".c2-view-rail-list");
  l.scrollLeft = l.scrollWidth;
})()`);
await sleep(500);
await hover(4);
REPORT.hover_last = await evalJs(MEASURE);
await shot("tabs-1440-hover-last");
await evalJs(`document.querySelector(".c2-view-rail-list").scrollLeft = 0`);
await sleep(400);

// pointer off the rail: chips must go back to pointer-events: none
await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 20, y: 400, buttons: 0 });
await sleep(400);
REPORT.afterUnhover = await evalJs(MEASURE);

// ── wheel ─────────────────────────────────────────────────────────────────
const railCentre = await evalJs(`(() => {
  const r = document.querySelector(".c2-view-rail-list").getBoundingClientRect();
  return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
})()`);
const scrollState = () =>
  evalJs(`({
    scrollLeft: Math.round(document.querySelector(".c2-view-rail-list").scrollLeft),
    max: Math.round(document.querySelector(".c2-view-rail-list").scrollWidth - document.querySelector(".c2-view-rail-list").clientWidth),
    pageY: Math.round(window.scrollY),
  })`);
const wheel = async (extra) => {
  await send("Input.dispatchMouseEvent", {
    type: "mouseWheel",
    x: railCentre.x,
    y: railCentre.y,
    deltaX: 0,
    deltaY: 0,
    ...extra,
  });
  await sleep(350);
  return scrollState();
};

await send("Input.dispatchMouseEvent", { ...railCentre, type: "mouseMoved", buttons: 0 });
REPORT.wheel = { before: await scrollState() };
REPORT.wheel.vertical = await wheel({ deltaY: 120 });
REPORT.wheel.verticalAgain = await wheel({ deltaY: 120 });
REPORT.wheel.ctrl = await wheel({ deltaY: 120, modifiers: 2 });
// park at the end, then wheel: scrollLeft must not move (event handed back)
await evalJs(`(() => {
  const l = document.querySelector(".c2-view-rail-list");
  l.scrollLeft = l.scrollWidth;
  return l.scrollLeft;
})()`);
await sleep(300);
REPORT.wheel.atEnd = { before: await scrollState() };
REPORT.wheel.atEnd.after = await wheel({ deltaY: 120 });
await shot("tabs-1440-wheel-end");

// back to the start for the remaining passes
await evalJs(`document.querySelector(".c2-view-rail-list").scrollLeft = 0`);
await sleep(300);

// ── dark ──────────────────────────────────────────────────────────────────
await send("Emulation.setEmulatedMedia", {
  features: [{ name: "prefers-color-scheme", value: "dark" }],
});
await sleep(900);
await hover(1);
REPORT.dark = await evalJs(MEASURE);
await shot("tabs-1440-dark-hover");
await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
await sleep(600);

// ── coarse pointer (touch) ────────────────────────────────────────────────
await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
await goto(`${BASE}/dashboard`, 3000);
await waitFor('document.querySelector(".c2-view-rail-list")', 120000);
await sleep(2500);
REPORT.coarse = await evalJs(MEASURE);
REPORT.coarseMedia = await evalJs(
  `({ coarse: matchMedia("(pointer: coarse)").matches, fine: matchMedia("(pointer: fine)").matches, hoverNone: matchMedia("(hover: none)").matches })`,
);
await shot("tabs-1440-coarse");
await send("Emulation.setTouchEmulationEnabled", { enabled: false });

// ── 1280 ──────────────────────────────────────────────────────────────────
await send("Emulation.setDeviceMetricsOverride", {
  width: 1280,
  height: 900,
  deviceScaleFactor: 1,
  mobile: false,
});
await sleep(1200);
await hover(1);
REPORT.w1280 = await evalJs(MEASURE);
await shot("tabs-1280-hover");

console.log(JSON.stringify(REPORT, null, 1));
ws.close();
chrome.kill();
