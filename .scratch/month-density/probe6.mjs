/** Read the temporary c2Guard / c2Centre markers the centring effect writes. */
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9350;
const ROOT = "C:\\Users\\lowzh\\Desktop\\projects\\cloudy2";
const PROFILE = path.join(process.env.TEMP, "c2-guard-" + crypto.randomUUID().slice(0, 8));
const BASE = "http://127.0.0.1:3000";
const env = Object.fromEntries(
  fs
    .readFileSync(path.join(ROOT, ".env.local"), "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFILE}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-gpu",
    "about:blank",
  ],
  { stdio: "ignore" },
);
let nextId = 1;
const pending = new Map();
let ws;
function send(method, params = {}) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}
async function ev(expression) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 300));
  return r.result.value;
}
async function waitFor(expression, label, ms = 120000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      if (await ev(`!!(${expression})`)) return;
    } catch {}
    await sleep(400);
  }
  throw new Error("timeout: " + label);
}
const READ = `(() => ({
  guard: document.documentElement.dataset.c2Guard || null,
  centre: document.documentElement.dataset.c2Centre || null,
  scrollY: window.scrollY,
  hasCell: !!document.querySelector(".c2-month-grid [data-c2-today]"),
  hasGrid: !!document.querySelector(".c2-month-grid"),
  url: location.search,
}))()`;
try {
  for (let i = 0; i < 80; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const p = list.find((t) => t.type === "page");
      if (p?.webSocketDebuggerUrl) {
        ws = new WebSocket(p.webSocketDebuggerUrl);
        break;
      }
    } catch {}
    await sleep(500);
  }
  await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)));
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    }
  };
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Network.enable");
  await send("Network.setBypassServiceWorker", { bypass: true });
  await send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 640,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await send("Page.navigate", { url: `${BASE}/login` });
  await sleep(6000);
  await ev(`(() => {
    const el = document.querySelector('input[placeholder="Enter your credentials"]');
    const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    s.call(el, ${JSON.stringify(env.ADMIN_INITIAL_PASSWORD)});
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.closest("form").requestSubmit();
  })()`);
  await waitFor(`location.pathname.startsWith("/dashboard")`, "dashboard", 300000);
  for (let i = 0; i < 6; i++) {
    await send("Page.captureScreenshot", { format: "png" });
    await sleep(1500);
    console.log("after-login-" + i, JSON.stringify(await ev(READ)));
  }
  await send("Page.navigate", { url: `${BASE}/dashboard?month=2026-12` });
  await waitFor(`document.querySelector(".c2-month-grid")`, "grid");
  for (let i = 0; i < 6; i++) {
    await send("Page.captureScreenshot", { format: "png" });
    await sleep(1500);
    console.log("month-" + i, JSON.stringify(await ev(READ)));
  }
} catch (e) {
  console.log("ERROR", String(e).slice(0, 400));
} finally {
  try {
    ws?.close();
  } catch {}
  chrome.kill();
  process.exit(0);
}
