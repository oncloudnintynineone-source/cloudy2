/**
 * 1.465 evidence: data-driven month cell height below `lg` + the open-on-today
 * centring. Fresh Chrome profile and the service worker bypassed (the PWA
 * document cache otherwise serves a stale bundle); a couple of screenshots per
 * load force compositor frames, and the app's own timer fallback releases the
 * centring even when frames are throttled.
 */
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9351;
const ROOT = "C:\\Users\\lowzh\\Desktop\\projects\\cloudy2";
const OUT = path.join(ROOT, ".scratch", "month-density");
const PROFILE = path.join(process.env.TEMP, "c2-1465-" + crypto.randomUUID().slice(0, 8));
const BASE = "http://127.0.0.1:3000";
fs.mkdirSync(OUT, { recursive: true });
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
    "--force-device-scale-factor=1",
    "about:blank",
  ],
  { stdio: "ignore" },
);

let nextId = 1;
const pending = new Map();
const consoleLines = [];
let page = "boot";
let ws;
function send(method, params = {}) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        reject(new Error("timeout " + method));
      }
    }, 120000);
  });
}
async function ev(expression) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 300));
  return r.result.value;
}
async function waitFor(expression, label, ms = 90000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      if (await ev(`!!(${expression})`)) return;
    } catch {}
    await sleep(400);
  }
  throw new Error("timeout: " + label);
}
const MEASURE = `(() => {
  const g = document.querySelector(".c2-month-grid");
  if (!g) return { error: "no grid" };
  const cells = [...g.querySelectorAll("button[aria-label]")].filter((b) =>
    /^[A-Z][a-z]+ \\d{1,2}, \\d{4}$/.test(b.getAttribute("aria-label") || ""),
  );
  const chip = g.querySelector(".c2-schedule-event");
  const cell = g.querySelector("[data-c2-today]");
  const scroller = document.scrollingElement || document.documentElement;
  const r = cell ? cell.getBoundingClientRect() : null;
  const rowH = cells.length ? cells[0].getBoundingClientRect().height : null;
  return {
    rowHeight: rowH == null ? null : Math.round(rowH * 100) / 100,
    chipHeight: chip ? Math.round(chip.getBoundingClientRect().height * 100) / 100 : null,
    impliedCount: chip && rowH != null ? Math.round((rowH - 52) / (chip.getBoundingClientRect().height + 2)) : null,
    todayFound: !!cell,
    todayLabel: cell ? cell.getAttribute("aria-label") : null,
    todayCentre: r ? Math.round((r.top + r.height / 2) * 10) / 10 : null,
    viewportCentre: Math.round(window.innerHeight / 2),
    scrollY: Math.round(window.scrollY),
    maxScroll: Math.round((scroller.scrollHeight - scroller.clientHeight) * 10) / 10,
    moreTriggers: [...g.querySelectorAll("button")].filter((b) => /^\\+\\s*\\d+\\s*more/i.test((b.textContent || "").trim())).length,
    pageScrolls: scroller.scrollHeight > scroller.clientHeight + 1,
    vw: window.innerWidth,
  };
})()`;
const shot = async (name) => {
  const png = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(OUT, name), Buffer.from(png.data, "base64"));
};
const report = { runs: [], console: [], errors: [] };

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
    } else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
      consoleLines.push(page + " | " + msg.params.args.map((a) => a.description ?? a.value).join(" ").slice(0, 200));
    }
  };
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Network.enable");
  await send("Network.setBypassServiceWorker", { bypass: true });

  const setViewport = async (w, h, mobile) => {
    await send("Emulation.setDeviceMetricsOverride", {
      width: w,
      height: h,
      deviceScaleFactor: mobile ? 2 : 1,
      mobile,
    });
  };
  const load = async (month) => {
    page = `m-${month}`;
    await send("Page.navigate", { url: `${BASE}/dashboard?month=${month}` });
    await waitFor(`document.querySelector(".c2-month-grid")`, month + " grid");
    await sleep(3500);
    await shot("tmp.png");
    await sleep(900);
    await shot("tmp.png");
    await sleep(700);
  };

  await setViewport(390, 640, true);
  page = "login";
  await send("Page.navigate", { url: `${BASE}/login` });
  await waitFor(`document.querySelector('input[placeholder="Enter your credentials"]')`, "login", 240000);
  await ev(`(() => {
    const el = document.querySelector('input[placeholder="Enter your credentials"]');
    const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    s.call(el, ${JSON.stringify(env.ADMIN_INITIAL_PASSWORD)});
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.closest("form").requestSubmit();
  })()`);
  await waitFor(`location.pathname.startsWith("/dashboard")`, "dashboard", 300000);
  await sleep(5000);

  // 1. Today's month on a short phone: today must end up centred.
  await load("2026-12");
  report.runs.push({ step: "open-today-390x640", ...(await ev(MEASURE)) });
  await shot("phone-390x640-today-centred.png");

  // 2. The latch: a hand scroll to the top is not undone.
  await ev(`window.scrollTo({ top: 0, behavior: "auto" })`);
  await sleep(5000);
  await shot("tmp.png");
  await sleep(1200);
  report.runs.push({ step: "after-manual-scroll", ...(await ev(MEASURE)) });

  // 3. A quiet month: cells shrink to one chip slot.
  await load("2027-06");
  report.runs.push({ step: "quiet-2027-06", ...(await ev(MEASURE)) });
  await shot("phone-2027-06-quiet.png");

  // 4. Back to today's month: the latch cleared, so it re-centres.
  await load("2026-12");
  report.runs.push({ step: "returned-to-today", ...(await ev(MEASURE)) });
  await shot("phone-390x640-returned.png");

  // 5. A tall phone: today is already above centre, so the clamp keeps the top.
  await setViewport(390, 844, true);
  await load("2026-12");
  report.runs.push({ step: "tall-phone-390x844", ...(await ev(MEASURE)) });
  await shot("phone-390x844-today.png");

  // 6. Desktop regression: the fitted grid is unchanged.
  await setViewport(1440, 900, false);
  await load("2026-12");
  report.runs.push({ step: "desktop-1440", ...(await ev(MEASURE)) });
  await shot("desktop-1440-fitted.png");
} catch (err) {
  report.errors.push(String(err?.stack || err).slice(0, 600));
} finally {
  report.console = consoleLines;
  fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 2));
  try {
    fs.rmSync(path.join(OUT, "tmp.png"), { force: true });
  } catch {}
  console.log(JSON.stringify(report, null, 2).slice(0, 12000));
  try {
    ws?.close();
  } catch {}
  chrome.kill();
  process.exit(report.errors.length ? 1 : 0);
}
