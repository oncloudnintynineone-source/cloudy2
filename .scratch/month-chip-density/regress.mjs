/** Overflow + zoom regression: open a "+N more" day popup, then zoom the grid. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9338;
const ROOT = "C:\\Users\\lowzh\\Desktop\\projects\\cloudy2";
const OUT = path.join(ROOT, ".scratch", "month-chip-density");
const PROFILE = path.join(process.env.TEMP, "c2-diag3-profile");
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
async function shot(name) {
  const png = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(OUT, name), Buffer.from(png.data, "base64"));
}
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
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send("Page.navigate", { url: `${BASE}/login` });
  await sleep(5000);
  await ev(`(() => {
    const el = document.querySelector('input[placeholder="Enter your credentials"]');
    const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    s.call(el, ${JSON.stringify(env.ADMIN_INITIAL_PASSWORD)});
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.closest("form").requestSubmit();
  })()`);
  for (let i = 0; i < 60; i++) {
    await sleep(2000);
    if (String(await ev("location.pathname")).startsWith("/dashboard")) break;
  }
  await send("Page.navigate", { url: `${BASE}/dashboard?month=2026-12` });
  for (let i = 0; i < 90; i++) {
    await sleep(1500);
    if (await ev(`!!document.querySelector(".c2-month-grid .c2-schedule-event")`)) break;
  }
  await sleep(4000);

  // 1. overflow popup
  const opened = await ev(`(() => {
    const g = document.querySelector(".c2-month-grid");
    const btn = [...g.querySelectorAll("button")].find((b) => /^\\+\\s*\\d+\\s*more/i.test((b.textContent || "").trim()));
    if (!btn) return { found: false };
    btn.click();
    return { found: true, label: btn.textContent.trim() };
  })()`);
  await sleep(2500);
  const popup = await ev(`(() => {
    const rows = [...document.querySelectorAll('[role="dialog"] button, [role="dialog"] [data-event], .mantine-Popover-dropdown button')];
    const visibleChips = document.querySelectorAll(".c2-month-grid .c2-schedule-event").length;
    const dialog = document.querySelector('[role="dialog"]');
    return {
      chipCountOnGrid: visibleChips,
      dialogText: dialog ? dialog.innerText.replace(/\\s+/g, " ").slice(0, 300) : null,
      popupRowCount: rows.length,
    };
  })()`);
  await shot("1440x900-more-popup.png");
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(1200);

  // 2. zoom in one level: the columns widen, the chip count must not change.
  const before = await ev(`(() => {
    const inner = document.querySelector(".c2-month-grid [class*='m_']");
    return {
      contentW: Math.round((document.querySelector(".c2-month-grid")?.querySelector("div div")?.scrollWidth) || 0),
    };
  })()`);
  const zoom = await ev(`(() => {
    const btns = [...document.querySelectorAll("button")].filter((b) => b.getAttribute("aria-label") || b.title);
    const plus = btns.find((b) => /zoom in/i.test((b.getAttribute("aria-label") || b.title || "")));
    if (!plus) return { found: false, labels: btns.slice(0, 6).map((b) => b.getAttribute("aria-label") || b.title) };
    plus.click();
    return { found: true };
  })()`);
  await sleep(2500);
  const after = await ev(`(() => {
    const g = document.querySelector(".c2-month-grid");
    const cells = [...g.querySelectorAll("button[aria-label]")].filter((b) => /^[A-Z][a-z]+ \\d{1,2}, \\d{4}$/.test(b.getAttribute("aria-label") || ""));
    const rects = cells.map((c) => { const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, label: c.getAttribute("aria-label") }; });
    const chips = [...g.querySelectorAll(".c2-schedule-event")].map((root) => { const r = root.getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, h: Math.round(r.height * 10) / 10 }; });
    const per = new Map();
    for (const chip of chips) {
      const hit = rects.find((r) => chip.cx >= r.x && chip.cx <= r.x + r.w && chip.cy >= r.y && chip.cy <= r.y + r.h);
      if (hit) per.set(hit.label, (per.get(hit.label) || 0) + 1);
    }
    return {
      rowHeights: [...new Set(rects.map((r) => Math.round(r.h)))],
      maxPerDay: Math.max(...[...per.values()], 0),
      chipHeights: [...new Set(chips.map((c) => c.h))],
      dayWidth: Math.round(rects[0].w * 10) / 10,
      scrollable: (() => { const g = document.querySelector(".c2-month-grid"); const sc = g.closest("[data-scrollarea-viewport]") || g.querySelector("div"); return sc ? sc.scrollWidth > sc.clientWidth : null; })(),
    };
  })()`);
  await shot("1440x900-zoom15.png");
  console.log(JSON.stringify({ opened, popup, zoom, before, after }, null, 2).slice(0, 4000));
} catch (e) {
  console.log("ERROR", String(e).slice(0, 500));
} finally {
  fs.writeFileSync(
    path.join(OUT, "regression.json"),
    JSON.stringify({ done: true }, null, 2),
  );
  try {
    ws?.close();
  } catch {}
  chrome.kill();
  process.exit(0);
}
