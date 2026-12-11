/**
 * Visual + computed-style evidence for the 11px month-chip change.
 * Drives a headless Chrome over raw CDP (no DevTools MCP configured): logs in
 * with the break-glass credential from .env.local, then measures the month grid
 * at several viewports/schemes and writes PNGs + a JSON report next to this file.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9333;
const ROOT = "C:\\Users\\lowzh\\Desktop\\projects\\cloudy2";
const OUT = path.join(ROOT, ".scratch", "month-chip-11px");
const PROFILE = path.join(process.env.TEMP, "c2-shot-profile");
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
    "--hide-scrollbars",
    "about:blank",
  ],
  { stdio: "ignore" },
);

async function connect() {
  for (let i = 0; i < 60; i++) {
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
const events = [];
let ws;

function send(method, params = {}) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        reject(new Error(`timeout: ${method}`));
      }
    }, 120000);
  });
}

async function evaluate(expression) {
  const r = await send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (r.exceptionDetails) throw new Error("page eval: " + JSON.stringify(r.exceptionDetails));
  return r.result.value;
}

async function waitFor(expression, label, ms = 45000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      if (await evaluate(`!!(${expression})`)) return true;
    } catch {}
    await sleep(400);
  }
  throw new Error(`timed out waiting for ${label}`);
}

const report = { runs: [], tabs: [], console: [] };

try {
  ws = new WebSocket(await connect());
  await new Promise((r, j) => {
    ws.onopen = r;
    ws.onerror = j;
  });
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    } else if (msg.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(msg.params.type)) {
      report.console.push(
        msg.params.type + ": " + msg.params.args.map((a) => a.description ?? a.value).join(" ").slice(0, 300),
      );
    } else if (msg.method === "Runtime.exceptionThrown") {
      report.console.push("exception: " + JSON.stringify(msg.params.exceptionDetails).slice(0, 300));
    }
  };

  await send("Runtime.enable");
  await send("Page.enable");
  await send("Log.enable");
  await send("Network.enable");

  // ---- login (break-glass: phone-less password in the single credential field)
  await send("Page.navigate", { url: `${BASE}/login` });
  await waitFor(
    `document.querySelector('input[placeholder="Enter your credentials"]')`,
    "login field",
  );
  const filled = await evaluate(`(() => {
    const el = document.querySelector('input[placeholder="Enter your credentials"]');
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    set.call(el, ${JSON.stringify(env.ADMIN_INITIAL_PASSWORD)});
    el.dispatchEvent(new Event("input", { bubbles: true }));
    const f = el.closest("form");
    if (f) { f.requestSubmit(); return "form"; }
    const b = [...document.querySelectorAll("button")].find((x) => x.type === "submit");
    if (b) { b.click(); return "button"; }
    return "no-submit";
  })()`);
  await sleep(3000);
  let after = await evaluate(`({href: location.href, ph: [...document.querySelectorAll("input")].map(i => i.placeholder || i.type), text: document.body.innerText.slice(0, 200)})`);
  // Break-glass should skip the PIN modal; handle it if one is up anyway.
  if (!after.href.includes("/dashboard")) {
    await evaluate(`(() => {
      const el = [...document.querySelectorAll("input")].find((i) => !i.value);
      if (!el) return false;
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      set.call(el, ${JSON.stringify(env.ADMIN_PIN)});
      el.dispatchEvent(new Event("input", { bubbles: true }));
      const f = el.closest("form");
      if (f) f.requestSubmit();
      return true;
    })()`);
    await sleep(3000);
    after = await evaluate(`({href: location.href, text: document.body.innerText.slice(0, 200)})`);
  }
  report.login = { filled, href: after.href };
  if (!after.href.includes("/dashboard")) throw new Error("login did not reach /dashboard: " + JSON.stringify(after));

  // The PWA serves a cached document at any age; drop it so every measurement
  // below reads the freshly compiled CSS, not a warm shell.
  report.sw = await evaluate(`(async () => {
    const rs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(rs.map((r) => r.unregister()));
    const ks = await caches.keys();
    await Promise.all(ks.map((k) => caches.delete(k)));
    return "sw:" + rs.length + " caches:" + ks.length;
  })()`);

  const MEASURE = `(() => {
    const fs_ = (el) => (el ? getComputedStyle(el).fontSize : null);
    const grid = document.querySelector(".c2-month-grid");
    const chips = grid ? [...grid.querySelectorAll(".c2-event-inner")] : [];
    let day = null;
    if (grid) {
      day = [...grid.querySelectorAll("div,span,button,time,p")]
        .filter((e) => e.children.length === 0 && /^\\d{1,2}$/.test(e.textContent.trim()))
        .sort((a, b) => b.textContent.length - a.textContent.length)[0] ?? null;
    }
    const outside = [...document.querySelectorAll(".c2-schedule-event .c2-event-inner")]
      .filter((e) => !e.closest(".c2-month-grid"));
    return {
      innerWidth: window.innerWidth,
      scheme: document.documentElement.getAttribute("data-mantine-color-scheme"),
      ls: Object.entries(localStorage).map(([k, v]) => k + "=" + String(v).slice(0, 24)),
      chipCount: chips.length,
      chipFonts: [...new Set(chips.map(fs_))],
      chipSample: chips[0] ? chips[0].textContent.trim().slice(0, 44) : null,
      chipBoxPx: chips[0] ? Math.round(chips[0].getBoundingClientRect().height * 10) / 10 : null,
      dayFont: fs_(day),
      daySample: day ? day.textContent.trim() : null,
      outsideMonthChipFonts: [...new Set(outside.map(fs_))],
      outsideMonthChipCount: outside.length,
    };
  })()`;

  // Which key does this Mantine build persist the scheme under?
  const probe = await evaluate(MEASURE);
  report.probe = probe;
  const schemeKey =
    (probe.ls || []).map((e) => e.split("=")[0]).find((k) => /color.?scheme/i.test(k)) ??
    "mantine-color-scheme";

  const configs = [
    { name: "1440-light-nov", w: 1440, h: 900, mobile: false, scheme: "light", month: "2026-11" },
    { name: "1440-dark-nov", w: 1440, h: 900, mobile: false, scheme: "dark", month: "2026-11" },
    { name: "800-light-nov", w: 800, h: 900, mobile: false, scheme: "light", month: "2026-11" },
    { name: "640-light-nov", w: 640, h: 900, mobile: false, scheme: "light", month: "2026-11" },
    { name: "390-light-nov", w: 390, h: 844, mobile: true, scheme: "light", month: "2026-11" },
    { name: "390-dark-nov", w: 390, h: 844, mobile: true, scheme: "dark", month: "2026-11" },
    { name: "360-light-nov", w: 360, h: 780, mobile: true, scheme: "light", month: "2026-11" },
  ];

  for (const c of configs) {
    const run = { name: c.name };
    try {
      await send("Emulation.setDeviceMetricsOverride", {
        width: c.w,
        height: c.h,
        deviceScaleFactor: 2,
        mobile: c.mobile,
      });
      await send("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-color-scheme", value: c.scheme }],
      });
      await evaluate(`localStorage.setItem(${JSON.stringify(schemeKey)}, "auto"); true`);
      await send("Page.navigate", { url: `${BASE}/dashboard?month=${c.month}` });
      await waitFor(`document.querySelector(".c2-month-grid")`, `month grid @${c.name}`, 150000);
      await sleep(4500);
      Object.assign(run, await evaluate(MEASURE));
      run.requested = c.scheme;
      const png = await send("Page.captureScreenshot", { format: "png" });
      run.file = path.join(OUT, `${c.name}.png`);
      fs.writeFileSync(run.file, Buffer.from(png.data, "base64"));
    } catch (err) {
      run.error = String(err).slice(0, 200);
      try {
        run.diag = await evaluate(`({href: location.href, text: document.body.innerText.slice(0, 260)})`);
      } catch {}
    }
    report.runs.push(run);
  }

  // Scope check: a non-month tab's chips must stay at the library's 12px.
  const other = await evaluate(`(() => {
    const cands = [...document.querySelectorAll("button, a")];
    const t = cands.find((b) => /week|agenda|day/i.test(b.getAttribute("aria-label") || b.textContent || ""));
    if (!t) return null;
    const label = (t.getAttribute("aria-label") || t.textContent || "").trim().slice(0, 40);
    t.click();
    return label;
  })()`);
  report.tabsClicked = other;
  if (other) {
    await sleep(9000);
    report.otherTab = await evaluate(MEASURE);
    const png = await send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(OUT, "other-tab.png"), Buffer.from(png.data, "base64"));
  }
} catch (err) {
  report.error = String(err?.stack || err);
} finally {
  fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2).slice(0, 6000));
  try {
    ws?.close();
  } catch {}
  chrome.kill();
  process.exit(report.error ? 1 : 0);
}
