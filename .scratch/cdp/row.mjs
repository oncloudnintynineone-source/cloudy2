/**
 * Dump every child of the rail row: width, computed flex/min-width.
 *   BREAK_GLASS=... node .scratch/cdp/row.mjs
 */
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9700 + Math.floor(Math.random() * 90);
const BASE = "http://localhost:3000";
const PW = process.env.STAFF || process.env.BREAK_GLASS;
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

const profile = `${tmpdir()}\\cdp-row-${Date.now()}`;
const chrome = spawn(
  CHROME,
  ["--headless=new", `--remote-debugging-port=${PORT}`, "--remote-allow-origins=*", `--user-data-dir=${profile}`, "--no-first-run", "--hide-scrollbars", "about:blank"],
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
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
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

await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await goto(`${BASE}/login`, 1200);
await waitFor('document.querySelector(\'input[aria-label="Password or phone number plus login keyword"]\')');
await evalJs(`(() => {
  const el = document.querySelector('input[aria-label="Password or phone number plus login keyword"]');
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(el, ${JSON.stringify(PW)});
  el.dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector('button[type="submit"]').click();
  return true;
})()`);
await sleep(4000);
await evalJs(`(async () => {
  const regs = await (navigator.serviceWorker?.getRegistrations?.() ?? Promise.resolve([]));
  await Promise.all(regs.map((r) => r.unregister()));
  const keys = await caches.keys();
  await Promise.all(keys.map((k) => caches.delete(k)));
})()`);
await goto(`${BASE}/dashboard`, 3000);
await waitFor('document.querySelector(".c2-rail-row")', 120000);
await sleep(2000);
const dump = await evalJs(`(() => {
  const row = document.querySelector(".c2-rail-row");
  const px = (v) => Math.round(Number(v.replace("px", "")) * 10) / 10;
  const kids = [...row.children].map((el) => {
    const cs = getComputedStyle(el);
    return {
      cls: (el.className || "").split(" ").filter((c) => c.startsWith("c2-"))[0] ?? el.tagName,
      text: (el.textContent || "").trim().slice(0, 18),
      w: Math.round(el.getBoundingClientRect().width),
      flex: cs.flex,
      minW: cs.minWidth,
      display: cs.display,
      overflow: cs.overflow,
    };
  });
  const label = document.querySelector(".c2-rail-label");
  // Natural (max-content) width of the period label, measured off-flow.
  const clone = label.cloneNode(true);
  clone.style.cssText =
    "position:absolute;left:-9999px;top:0;width:auto;min-width:0;max-width:none;flex:0 0 auto;display:inline-block;overflow:visible;text-overflow:clip;white-space:nowrap";
  label.parentElement.appendChild(clone);
  const natural = Math.round(clone.getBoundingClientRect().width);
  clone.remove();
  const edges = [...row.querySelectorAll(".c2-rail-edge")].map((el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return { x: Math.round(r.x), w: Math.round(r.width), opacity: cs.opacity, bg: cs.backgroundImage.slice(0, 55) };
  });
  return { rowW: row.clientWidth, kids, edges, labelScroll: label.scrollWidth, labelClient: label.clientWidth, labelNatural: natural, labelFont: getComputedStyle(label).font };
})()`);
console.log(JSON.stringify(dump, null, 1));
ws.close();
chrome.kill();
