/**
 * Probe 2: replicate the sweep's exact sequence (login at 1440 -> dashboard ->
 * setViewport 1920) and dump the chrome shape at every stage, so the compact
 * render seen in the sweep can be pinned to a stage.
 *   BREAK_GLASS=... node .scratch/cdp/probe2.mjs
 */
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9335;
const BASE = "http://localhost:3000";
const PW = process.env.BREAK_GLASS;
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

const profile = `${tmpdir()}\\cdp-probe2-${Date.now()}`;
const chrome = spawn(
  CHROME,
  ["--headless=new", `--remote-debugging-port=${PORT}`, "--remote-allow-origins=*", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "about:blank"],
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
    const w = { resolve, timer: setTimeout(resolve, 30000) };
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
async function setViewport(width, height, dark) {
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }],
  });
  await sleep(900);
}
const STATE = `(() => {
  const cluster = document.querySelector(".c2-compact-cluster");
  const railRow = document.querySelector(".c2-rail-row");
  const row = railRow ?? (cluster ? cluster.parentElement : null);
  return {
    shape: railRow ? "rail" : cluster ? "compact" : "none",
    innerWidth: window.innerWidth,
    rowWidth: row ? row.offsetWidth : null,
  };
})()`;
const log = async (tag) => console.log(tag.padEnd(28), JSON.stringify(await evalJs(STATE)));

await setViewport(1440, 900, false);
await goto(`${BASE}/login`, 1200);
await waitFor('document.querySelector(\'input[aria-label="Password or phone number plus login keyword"]\')');
await evalJs(`(() => {
  const el = document.querySelector('input[aria-label="Password or phone number plus login keyword"]');
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(el, ${JSON.stringify(PW)});
  el.dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector('button[type="submit"]').click();
  return true;
})()`);
await sleep(3500);
await goto(`${BASE}/dashboard`, 3000);
await waitFor('document.querySelector(".c2-compact-cluster") || document.querySelector(".c2-rail-row")');
await log("after dashboard load");
await sleep(1500);
await log("+1.5s");
await setViewport(1920, 1080, false);
await log("after setViewport 1920");
await sleep(2000);
await log("+2s at 1920");
await setViewport(1440, 900, false);
await sleep(1500);
await log("back to 1440");
await setViewport(1024, 768, false);
await sleep(1500);
await log("1024");
await setViewport(1440, 900, false);
await sleep(1500);
await log("1440 again");

ws.close();
chrome.kill();
