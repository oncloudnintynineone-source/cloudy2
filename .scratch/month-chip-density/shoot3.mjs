/**
 * Evidence pass for 1.464 (2px chip gaps, 15px slot minimum, 8-chip ceiling).
 * Headless Chrome over raw CDP â€” no Chrome DevTools MCP is configured here.
 * Logs in with the break-glass credential from .env.local, then for each config
 * measures the month grid (per-day chips, the VISIBLE gap between adjacent chip
 * boxes, chip/bar heights, clipping, "+N more" collisions, page scroll) and
 * writes a PNG + one JSON report next to this file.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9339;
const ROOT = "C:\\Users\\lowzh\\Desktop\\projects\\cloudy2";
const OUT = path.join(ROOT, ".scratch", "month-chip-density");
const PROFILE = path.join(process.env.TEMP, "c2-shot-gaps");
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

async function connect() {
  for (let i = 0; i < 80; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find((t) => t.type === "page");
      if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(500);
  }
  throw new Error("chrome devtools endpoint never came up");
}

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
    }, 180000);
  });
}

async function evaluate(expression) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error("eval: " + JSON.stringify(r.exceptionDetails).slice(0, 400));
  return r.result.value;
}

async function waitFor(expression, label, ms = 240000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      if (await evaluate(`!!(${expression})`)) return;
    } catch {}
    await sleep(400);
  }
  throw new Error("timeout: " + label);
}

const MEASURE = `(() => {
  const g = document.querySelector(".c2-month-grid");
  if (!g) return { error: "no month grid" };
  const cells = [...g.querySelectorAll("button[aria-label]")].filter((b) =>
    /^[A-Z][a-z]+ \\d{1,2}, \\d{4}$/.test(b.getAttribute("aria-label") || ""),
  );
  const rects = cells.map((c) => {
    const r = c.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height, label: c.getAttribute("aria-label") };
  });
  const chipEls = [...g.querySelectorAll(".c2-schedule-event")];
  const chips = chipEls.map((root) => {
    const inner = root.querySelector(".c2-event-inner");
    const r = root.getBoundingClientRect();
    const cs = inner ? getComputedStyle(inner) : null;
    const rcs = getComputedStyle(root);
    return {
      top: r.top,
      bottom: r.bottom,
      cx: r.left + r.width / 2,
      cy: r.top + r.height / 2,
      h: Math.round(r.height * 100) / 100,
      innerH: inner ? Math.round(inner.getBoundingClientRect().height * 100) / 100 : null,
      scrollH: inner ? inner.scrollHeight : null,
      clientH: inner ? inner.clientHeight : null,
      fz: cs ? cs.fontSize : null,
      lh: cs ? cs.lineHeight : null,
      pbInner: cs ? cs.paddingBlock : null,
      padRoot: rcs.padding,
      title: (inner ? inner.textContent : "").trim().slice(0, 60),
    };
  });
  const perDay = new Map();
  const gaps = [];
  const byDay = new Map();
  for (const chip of chips) {
    const hit = rects.find(
      (r) => chip.cx >= r.x && chip.cx <= r.x + r.w && chip.cy >= r.y && chip.cy <= r.y + r.h,
    );
    if (!hit) continue;
    perDay.set(hit.label, (perDay.get(hit.label) || 0) + 1);
    if (!byDay.has(hit.label)) byDay.set(hit.label, []);
    byDay.get(hit.label).push(chip);
  }
  for (const [, list] of byDay) {
    const sorted = [...list].sort((a, b) => a.top - b.top);
    for (let i = 1; i < sorted.length; i++) {
      const gap = Math.round((sorted[i].top - sorted[i - 1].bottom) * 100) / 100;
      if (gap >= -0.5 && gap < 40) gaps.push(gap);
    }
  }
  const counts = [...perDay.values()];
  const more = [...g.querySelectorAll("*")].filter((el) => {
    const t = (el.textContent || "").trim();
    return el.children.length <= 1 && /^\\+\\s*\\d+|^\\d+\\s*more/i.test(t) && t.length < 24;
  });
  const moreBoxes = more.map((el) => {
    const r = el.getBoundingClientRect();
    return { text: el.textContent.trim().slice(0, 20), x: r.left, y: r.top, w: r.width, h: r.height };
  });
  let collisions = 0;
  for (const m of moreBoxes) {
    for (const c of chips) {
      if (c.cy >= m.y - 1 && c.cy <= m.y + m.h + 1 && c.cx >= m.x && c.cx <= m.x + m.w) collisions++;
    }
  }
  return {
    dayCellCount: rects.length,
    rowHeights: [...new Set(rects.map((r) => Math.round(r.h)))],
    rowHeightExact: Math.round(rects[0].h * 100) / 100,
    // The applied per-day count, read off the DOM: Mantine sizes each chip box as
    // slot - 2, so slot = chipH + 2 and count = chip area / slot. This is exact
    // even when multi-day spanning bars cross a day boundary.
    impliedCount: Math.round((rects[0].h - 52) / (chips[0].h + 2)),
    perDayCounts: counts,
    maxPerDay: counts.length ? Math.max(...counts) : 0,
    minPerDay: counts.length ? Math.min(...counts) : 0,
    daysWithChips: counts.length,
    gaps: [...new Set(gaps)].sort((a, b) => a - b),
    chipHeights: [...new Set(chips.map((c) => c.h))].slice(0, 8),
    chipInnerHeights: [...new Set(chips.map((c) => c.innerH))].slice(0, 8),
    chipFz: [...new Set(chips.map((c) => c.fz))],
    chipLh: [...new Set(chips.map((c) => c.lh))],
    innerPaddingBlock: [...new Set(chips.map((c) => c.pbInner))],
    rootPadding: [...new Set(chips.map((c) => c.padRoot))],
    clippedText: chips.filter((c) => c.scrollH != null && c.scrollH > c.clientH + 1).length,
    moreTriggers: moreBoxes.map((m) => m.text),
    moreCollisions: collisions,
    scrollHeight: document.documentElement.scrollHeight,
    innerHeight: window.innerHeight,
    pageScrolls: document.documentElement.scrollHeight > window.innerHeight + 1,
    scheme: document.documentElement.getAttribute("data-mantine-color-scheme"),
    vw: window.innerWidth,
  };
})()`;

const report = { runs: [], console: [], errors: [] };

try {
  ws = new WebSocket(await connect());
  await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)));
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    } else if (
      msg.method === "Runtime.consoleAPICalled" &&
      ["error", "warning"].includes(msg.params.type)
    ) {
      consoleLines.push(
        page +
          " | " +
          msg.params.type +
          " | " +
          msg.params.args.map((a) => a.description ?? a.value).join(" ").slice(0, 300),
      );
    } else if (msg.method === "Runtime.exceptionThrown") {
      consoleLines.push(
        page + " | exception | " + JSON.stringify(msg.params.exceptionDetails).slice(0, 300),
      );
    }
  };
  await send("Runtime.enable");
  await send("Page.enable");

  page = "login";
  await send("Page.navigate", { url: `${BASE}/login` });
  await waitFor(`document.querySelector('input[placeholder="Enter your credentials"]')`, "login");
  await evaluate(`(() => {
    const el = document.querySelector('input[placeholder="Enter your credentials"]');
    const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    s.call(el, ${JSON.stringify(env.ADMIN_INITIAL_PASSWORD)});
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.closest("form").requestSubmit();
  })()`);
  await waitFor(`location.pathname.startsWith("/dashboard")`, "dashboard", 300000);
  await sleep(8000);

  const configs = [
    { name: "gap-1280x800-light", w: 1280, h: 800, mobile: false, scheme: "light" },
    { name: "gap-1920x1080-light", w: 1920, h: 1080, mobile: false, scheme: "light" },
  ];

  for (const c of configs) {
    page = c.name;
    const run = { name: c.name, w: c.w, h: c.h, scheme: c.scheme };
    try {
      await send("Emulation.setDeviceMetricsOverride", {
        width: c.w,
        height: c.h,
        deviceScaleFactor: c.mobile ? 2 : 1,
        mobile: c.mobile,
      });
      await send("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-color-scheme", value: c.scheme }],
      });
      await send("Page.navigate", { url: `${BASE}/dashboard?month=2026-12` });
      await waitFor(`document.querySelector(".c2-month-grid")`, c.name + " grid");
      await sleep(7000);
      Object.assign(run, await evaluate(MEASURE));
      const png = await send("Page.captureScreenshot", { format: "png" });
      run.file = path.join(OUT, `${c.name}.png`);
      fs.writeFileSync(run.file, Buffer.from(png.data, "base64"));
    } catch (e) {
      run.error = String(e).slice(0, 200);
    }
    report.runs.push(run);
  }
} catch (err) {
  report.errors.push(String(err?.stack || err).slice(0, 800));
} finally {
  report.console = consoleLines;
  fs.writeFileSync(path.join(OUT, "report-gaps.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2).slice(0, 14000));
  try {
    ws?.close();
  } catch {}
  chrome.kill();
  process.exit(report.errors.length ? 1 : 0);
}

