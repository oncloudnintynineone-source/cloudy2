/**
 * Scope proof, measured in the live page:
 *  - a real month chip  -> 11px (the app rule)
 *  - the same two classes OUTSIDE .c2-month-grid -> the library's own size
 *  - the "+N more" line stays the library's size and on one line
 *  - dump every live CSS rule that mentions the chip classes
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9335;
const ROOT = "C:\\Users\\lowzh\\Desktop\\projects\\cloudy2";
const OUT = path.join(ROOT, ".scratch", "month-chip-11px");
const PROFILE = path.join(process.env.TEMP, "c2-shot-profile3");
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
const report = { console: [] };
let ws;

async function connect() {
  for (let i = 0; i < 80; i++) {
    try {
      const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const p = l.find((t) => t.type === "page");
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
    setTimeout(() => pending.has(id) && (pending.delete(id), reject(new Error("timeout " + method))), 240000);
  });
}
async function evaluate(expression) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error("eval: " + JSON.stringify(r.exceptionDetails).slice(0, 300));
  return r.result.value;
}
async function waitFor(expression, label, ms = 240000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      if (await evaluate(`!!(${expression})`)) return;
    } catch {}
    await sleep(500);
  }
  throw new Error("timeout: " + label);
}

try {
  ws = new WebSocket(await connect());
  await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)));
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    } else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
      report.console.push(String(msg.params.args.map((a) => a.description ?? a.value).join(" ")).slice(0, 200));
    }
  };
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  await send("Page.navigate", { url: `${BASE}/login` });
  await waitFor(`document.querySelector('input[placeholder="Enter your credentials"]')`, "login field");
  await evaluate(`(() => {
    const el = document.querySelector('input[placeholder="Enter your credentials"]');
    const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    s.call(el, ${JSON.stringify(env.ADMIN_INITIAL_PASSWORD)});
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.closest("form").requestSubmit();
  })()`);
  await waitFor(`document.querySelector(".c2-month-grid .c2-event-inner")`, "month chips");
  await sleep(5000);

  report.scope = await evaluate(`(() => {
    const grid = document.querySelector(".c2-month-grid");
    const chip = grid.querySelector(".c2-event-inner");
    // Same two classes, mounted outside the month root: the app rule cannot match.
    const host = document.createElement("div");
    host.className = "c2-schedule-event";
    const probe = document.createElement("div");
    probe.className = "c2-event-inner";
    probe.textContent = "cascade probe";
    host.appendChild(probe);
    document.body.appendChild(host);
    const outsideFz = getComputedStyle(probe).fontSize;
    const outsidePad = getComputedStyle(probe).paddingBlockStart;
    host.remove();
    const more = [...grid.querySelectorAll("button,div,span")].find((e) => /^\\+\\d+ more$/.test(e.textContent.trim()));
    const moreRect = more?.getBoundingClientRect();
    return {
      monthChipFz: getComputedStyle(chip).fontSize,
      monthChipPadBlock: getComputedStyle(chip).paddingBlockStart,
      sameClassesOutsideMonthFz: outsideFz,
      sameClassesOutsideMonthPadBlock: outsidePad,
      moreText: more?.textContent.trim() ?? null,
      moreFz: more ? getComputedStyle(more).fontSize : null,
      moreSingleLine: moreRect ? Math.round(moreRect.height) <= 24 : null,
      sheets: document.styleSheets.length,
    };
  })()`);

  report.cssRules = await evaluate(`(() => {
    const out = [];
    const walk = (list, media, href) => {
      for (const r of list) {
        if (r.selectorText && /c2-event-inner|c2-month-grid/.test(r.selectorText)) {
          out.push({ sel: r.selectorText, fz: r.style?.getPropertyValue("font-size") || null, media: media, sheet: href });
        }
        if (r.cssRules) walk(r.cssRules, r.conditionText ?? media, href);
      }
    };
    let blocked = 0;
    for (const s of document.styleSheets) {
      try { walk(s.cssRules, null, (s.href || "inline").split("/").pop()); } catch { blocked++; }
    }
    return { rules: out, blockedSheets: blocked };
  })()`);

  const png = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(OUT, "scope-1440.png"), Buffer.from(png.data, "base64"));
} catch (err) {
  report.error = String(err?.stack || err).slice(0, 400);
} finally {
  fs.writeFileSync(path.join(OUT, "report3.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2).slice(0, 5000));
  try { ws?.close(); } catch {}
  chrome.kill();
  process.exit(report.error ? 1 : 0);
}
