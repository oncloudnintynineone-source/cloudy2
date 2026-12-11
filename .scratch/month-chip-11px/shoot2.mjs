/**
 * Follow-up evidence pass:
 *  1. console baseline on a page with no month grid (is the hydration error mine?)
 *  2. the 800px shot that timed out on a cold dev read
 *  3. a NON-month renderer's chips must still be the library's 12px
 *  4. the live CSSOM: every rule that sets a font-size on .c2-event-inner
 *  5. row counts for a 5-row and a 6-row month
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9334;
const ROOT = "C:\\Users\\lowzh\\Desktop\\projects\\cloudy2";
const OUT = path.join(ROOT, ".scratch", "month-chip-11px");
const PROFILE = path.join(process.env.TEMP, "c2-shot-profile2");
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
  ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, "--no-first-run", "--no-default-browser-check", "--disable-gpu", "about:blank"],
  { stdio: "ignore" },
);

let nextId = 1;
const pending = new Map();
const report = { consoleByPage: {}, runs: [], cssRules: [], tabs: [] };
let page = "boot";
const consoleLines = [];

async function connect() {
  for (let i = 0; i < 80; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const p = list.find((t) => t.type === "page");
      if (p?.webSocketDebuggerUrl) return p.webSocketDebuggerUrl;
    } catch {}
    await sleep(500);
  }
  throw new Error("no devtools endpoint");
}

function send(method, params = {}) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    setTimeout(() => pending.has(id) && (pending.delete(id), reject(new Error("timeout " + method))), 150000);
  });
}
async function evaluate(expression) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error("eval: " + JSON.stringify(r.exceptionDetails).slice(0, 400));
  return r.result.value;
}
async function waitFor(expression, label, ms = 150000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      if (await evaluate(`!!(${expression})`)) return;
    } catch {}
    await sleep(400);
  }
  throw new Error("timeout: " + label);
}

let ws;
try {
  ws = new WebSocket(await connect());
  await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)));
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    } else if (msg.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(msg.params.type)) {
      consoleLines.push(
        page + " | " + msg.params.type + " | " + msg.params.args.map((a) => a.description ?? a.value).join(" ").slice(0, 400),
      );
    } else if (msg.method === "Runtime.exceptionThrown") {
      consoleLines.push(page + " | exception | " + JSON.stringify(msg.params.exceptionDetails).slice(0, 400));
    }
  };
  await send("Runtime.enable");
  await send("Page.enable");

  // 1 + login
  page = "login";
  await send("Page.navigate", { url: `${BASE}/login` });
  await waitFor(`document.querySelector('input[placeholder="Enter your credentials"]')`, "login field");
  await evaluate(`(() => {
    const el = document.querySelector('input[placeholder="Enter your credentials"]');
    const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    s.call(el, ${JSON.stringify(env.ADMIN_INITIAL_PASSWORD)});
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.closest("form").requestSubmit();
  })()`);
  await sleep(4000);
  // Break-glass normally skips the PIN modal; fill it if one is up anyway.
  await evaluate(`(() => {
    if (location.pathname.startsWith("/dashboard")) return false;
    const el = [...document.querySelectorAll("input")].find((i) => !i.value);
    if (!el) return false;
    const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    s.call(el, ${JSON.stringify(env.ADMIN_PIN)});
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.closest("form")?.requestSubmit();
    return true;
  })()`);
  await waitFor(`location.pathname.startsWith("/dashboard")`, "dashboard", 180000);
  await sleep(6000);

  // 4. live CSSOM: every rule that sets a font-size on a chip inner
  report.cssRules = await evaluate(`(() => {
    const out = [];
    for (const sheet of document.styleSheets) {
      let rules;
      try { rules = sheet.cssRules; } catch { continue; }
      const walk = (list, media) => {
        for (const r of list) {
          if (r.cssRules) { walk(r.cssRules, r.conditionText ?? media); continue; }
          if (!r.selectorText || !/c2-event-inner|schedule-event/.test(r.selectorText)) continue;
          const fz = r.style?.getPropertyValue("font-size");
          if (!fz) continue;
          out.push({ sel: r.selectorText, fz, media: media ?? null, sheet: (sheet.href || "inline").split("/").pop() });
        }
      };
      walk(rules, null);
    }
    return out;
  })()`);

  // 1b. console baseline on a route with no month grid
  page = "my-events";
  await send("Page.navigate", { url: `${BASE}/my-events` });
  await sleep(9000);
  report.consoleByPage.myEvents = [...consoleLines];

  // 2. the 800px shot
  const shots = [
    { name: "800-light-nov", w: 800, h: 900, mobile: false, scheme: "light", month: "2026-11" },
    { name: "1440-light-feb", w: 1440, h: 900, mobile: false, scheme: "light", month: "2026-02" },
  ];
  for (const c of shots) {
    page = c.name;
    const run = { name: c.name };
    await send("Emulation.setDeviceMetricsOverride", { width: c.w, height: c.h, deviceScaleFactor: 2, mobile: c.mobile });
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: c.scheme }] });
    await send("Page.navigate", { url: `${BASE}/dashboard?month=${c.month}` });
    try {
      await waitFor(`document.querySelector(".c2-month-grid .c2-event-inner")`, c.name);
      await sleep(5000);
      Object.assign(
        run,
        await evaluate(`(() => {
          const g = document.querySelector(".c2-month-grid");
          const chips = [...g.querySelectorAll(".c2-event-inner")];
          const rows = new Set(chips.map((c) => Math.round(c.getBoundingClientRect().top)));
          const cellRows = g.querySelectorAll('[class*="month-view-week"], [data-mantine-schedule-part="row"]').length;
          return {
            chipCount: chips.length,
            chipFonts: [...new Set(chips.map((c) => getComputedStyle(c).fontSize))],
            chipBoxPx: Math.round(chips[0].getBoundingClientRect().height * 10) / 10,
            dayFont: (() => {
              const d = [...g.querySelectorAll("div,span,button,time,p")].filter((e) => e.children.length === 0 && /^\\d{1,2}$/.test(e.textContent.trim()))[0];
              return d ? getComputedStyle(d).fontSize : null;
            })(),
            cellRows,
            ellipsised: chips.filter((c) => c.scrollWidth > c.clientWidth + 1).length,
            scheme: document.documentElement.getAttribute("data-mantine-color-scheme"),
          };
        })()`),
      );
      const png = await send("Page.captureScreenshot", { format: "png" });
      run.file = path.join(OUT, `${c.name}.png`);
      fs.writeFileSync(run.file, Buffer.from(png.data, "base64"));
    } catch (e) {
      run.error = String(e).slice(0, 160);
    }
    report.runs.push(run);
  }

  // 3. walk the view rail until a NON-month renderer shows up
  page = "rail-walk";
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `${BASE}/dashboard?month=2026-11` });
  await waitFor(`document.querySelector(".c2-month-grid")`, "rail dashboard");
  await sleep(6000);
  const tabInfo = await evaluate(`(() => {
    const btns = [...document.querySelectorAll("button")].filter((b) => b.querySelector("svg") && b.textContent.trim() && b.textContent.trim().length < 30);
    return btns.slice(0, 40).map((b, i) => ({ i, text: b.textContent.trim().slice(0, 26), cls: (b.className || "").toString().slice(0, 60), sel: b.getAttribute("aria-selected") ?? b.getAttribute("aria-current") ?? null }));
  })()`);
  report.tabs = tabInfo;
  for (const t of tabInfo.slice(0, 12)) {
    const clicked = await evaluate(`(() => {
      const btns = [...document.querySelectorAll("button")].filter((b) => b.querySelector("svg") && b.textContent.trim() && b.textContent.trim().length < 30);
      const b = btns[${t.i}];
      if (!b) return null;
      b.click();
      return ${JSON.stringify(t.text)};
    })()`);
    await sleep(7000);
    const m = await evaluate(`(() => {
      const month = document.querySelector(".c2-month-grid");
      const outside = [...document.querySelectorAll(".c2-schedule-event .c2-event-inner")].filter((e) => !e.closest(".c2-month-grid"));
      return {
        hasMonthGrid: !!month,
        outsideCount: outside.length,
        outsideFonts: [...new Set(outside.map((e) => getComputedStyle(e).fontSize))],
        anyScheduleChips: document.querySelectorAll(".c2-schedule-event").length,
        url: location.search.slice(0, 40),
      };
    })()`);
    report.runs.push({ railTab: clicked, ...m });
    if (!m.hasMonthGrid && m.outsideCount > 0) {
      const png = await send("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(OUT, "non-month-chips.png"), Buffer.from(png.data, "base64"));
      break;
    }
  }
  report.consoleByPage.railWalk = consoleLines.filter((l) => l.startsWith("rail-walk"));
} catch (err) {
  report.error = String(err?.stack || err).slice(0, 600);
} finally {
  fs.writeFileSync(path.join(OUT, "report2.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2).slice(0, 7000));
  try {
    ws?.close();
  } catch {}
  chrome.kill();
  process.exit(report.error ? 1 : 0);
}
