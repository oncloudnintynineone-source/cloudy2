/** 1.464 regressions: 6-row month count, "+N more" popup, zoom keeps the count. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9341;
const ROOT = "C:\\Users\\lowzh\\Desktop\\projects\\cloudy2";
const OUT = path.join(ROOT, ".scratch", "month-chip-density");
const PROFILE = path.join(process.env.TEMP, "c2-diag5-profile");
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
    "--force-device-scale-factor=1",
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
const COUNT = `(() => {
  const g = document.querySelector(".c2-month-grid");
  if (!g) return { error: "no grid" };
  const cell = [...g.querySelectorAll("button[aria-label]")].find((b) => /^[A-Z][a-z]+ \\d{1,2}, \\d{4}$/.test(b.getAttribute("aria-label") || ""));
  const chip = g.querySelector(".c2-schedule-event");
  if (!cell || !chip) return { error: "no cell/chip" };
  const rowH = cell.getBoundingClientRect().height;
  const chipH = chip.getBoundingClientRect().height;
  return {
    rowHeight: Math.round(rowH * 100) / 100,
    chipHeight: Math.round(chipH * 100) / 100,
    impliedCount: Math.round((rowH - 52) / (chipH + 2)),
  };
})()`;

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
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.closest("form").requestSubmit();
  })()`);
  for (let i = 0; i < 90; i++) {
    await sleep(2000);
    if (String(await ev("location.pathname")).startsWith("/dashboard")) break;
  }

  // 1. A six-row month (Nov 2026, Monday-first) must gain a chip too.
  await send("Page.navigate", { url: `${BASE}/dashboard?month=2026-11` });
  for (let i = 0; i < 120; i++) {
    await sleep(1500);
    if (await ev(`!!document.querySelector(".c2-month-grid .c2-schedule-event")`)) break;
  }
  await sleep(5000);
  const sixRow = await ev(COUNT);
  await shot("gap-6row-month-1440x900.png");

  // 2. Dec 2026: open "+N more", then zoom to 1.25 and re-read the count.
  await send("Page.navigate", { url: `${BASE}/dashboard?month=2026-12` });
  for (let i = 0; i < 120; i++) {
    await sleep(1500);
    if (await ev(`!!document.querySelector(".c2-month-grid .c2-schedule-event")`)) break;
  }
  await sleep(5000);
  const before = await ev(COUNT);
  const more = await ev(`(() => {
    const g = document.querySelector(".c2-month-grid");
    const btn = [...g.querySelectorAll("button")].find((b) => /^\\+\\s*\\d+\\s*more/i.test((b.textContent || "").trim()));
    if (!btn) return null;
    const label = btn.textContent.trim();
    btn.click();
    return label;
  })()`);
  await sleep(2500);
  const popupRows = await ev(`(() => {
    const menus = [...document.querySelectorAll("[role='menu'], [data-menu-dropdown], .mantine-Menu-dropdown, [data-mantine-popover-dropdown]")];
    const box = menus.map((m) => ({ rows: m.querySelectorAll("button").length, text: m.innerText.replace(/\\s+/g, " ").slice(0, 260) })).filter((m) => m.rows > 0);
    return box;
  })()`);
  await shot("gap-1440x900-more-popup.png");
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(1200);
  const zoom = await ev(`(() => {
    const plus = [...document.querySelectorAll("button")].find((b) => /zoom in/i.test(b.getAttribute("aria-label") || b.title || ""));
    if (!plus) return false;
    plus.click();
    return true;
  })()`);
  await sleep(2500);
  const after = await ev(COUNT);
  await shot("gap-1440x900-zoom125.png");

  console.log(JSON.stringify({ sixRow, more, popupRows, zoom, before, after }, null, 2).slice(0, 5000));
} catch (e) {
  console.log("ERROR", String(e).slice(0, 500));
} finally {
  try {
    ws?.close();
  } catch {}
  chrome.kill();
  process.exit(0);
}
