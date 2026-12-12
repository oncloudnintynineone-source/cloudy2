/** Full console dump for one route (hydration-warning triage). */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9337;
const ROOT = "C:\\Users\\lowzh\\Desktop\\projects\\cloudy2";
const PROFILE = path.join(process.env.TEMP, "c2-diag4-profile");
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
const logs = [];
let ws;
function send(method, params = {}) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}
async function ev(expression) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  return r.result?.value;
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
    } else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
      logs.push(msg.params.args.map((a) => a.description ?? a.value).join(" "));
    } else if (msg.method === "Runtime.exceptionThrown") {
      logs.push("EXC " + JSON.stringify(msg.params.exceptionDetails).slice(0, 300));
    }
  };
  await send("Runtime.enable");
  await send("Page.enable");
  // sign in
  await send("Page.navigate", { url: `${BASE}/login` });
  await sleep(5000);
  await ev(`(() => {
    const el = document.querySelector('input[placeholder="Enter your credentials"]');
    const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    s.call(el, ${JSON.stringify(env.ADMIN_INITIAL_PASSWORD)});
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.closest("form").requestSubmit();
  })()`);
  for (let i = 0; i < 40; i++) {
    await sleep(2000);
    if (String(await ev("location.pathname")).startsWith("/dashboard")) break;
  }
  for (const route of ["/contacts", "/parade-state", "/dashboard?month=2026-12"]) {
    logs.length = 0;
    await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 2, mobile: true });
    await send("Page.navigate", { url: BASE + route });
    await sleep(12000);
    console.log("\n=== " + route + " ===");
    console.log(logs.map((l) => l.replace(/\s+/g, " ").slice(0, 1500)).join("\n---\n") || "(no console errors)");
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

