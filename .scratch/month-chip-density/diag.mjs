/** Login diagnostic: break-glass submit, then report URL + visible error text. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9336;
const ROOT = "C:\\Users\\lowzh\\Desktop\\projects\\cloudy2";
const PROFILE = path.join(process.env.TEMP, "c2-diag-profile");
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
  if (r.exceptionDetails) return { evalError: JSON.stringify(r.exceptionDetails).slice(0, 300) };
  return r.result.value;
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
    } else if (msg.method === "Runtime.consoleAPICalled") {
      logs.push(
        msg.params.type + " | " + msg.params.args.map((a) => a.description ?? a.value).join(" ").slice(0, 240),
      );
    }
  };
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Page.navigate", { url: `${BASE}/login` });
  await sleep(6000);
  const before = await ev(`(() => {
    const i = document.querySelector("input");
    return { url: location.href, inputs: [...document.querySelectorAll("input")].map((x) => ({ type: x.type, ph: x.placeholder })), body: document.body.innerText.slice(0, 400) };
  })()`);
  console.log("BEFORE", JSON.stringify(before).slice(0, 1200));

  const submit = await ev(`(() => {
    const el = document.querySelector('input[placeholder="Enter your credentials"]') || document.querySelector("input");
    if (!el) return "no input";
    const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    s.call(el, ${JSON.stringify(env.ADMIN_INITIAL_PASSWORD)});
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.closest("form")?.requestSubmit();
    return "submitted";
  })()`);
  console.log("SUBMIT", JSON.stringify(submit));

  for (let i = 0; i < 24; i++) {
    await sleep(2500);
    const st = await ev(`(() => ({
      url: location.href,
      text: document.body.innerText.replace(/\\s+/g, " ").slice(0, 500),
      toast: [...document.querySelectorAll('[role="alert"], .mantine-Notification-root, [data-notification]')].map((n) => n.innerText.slice(0, 160)),
    }))()`);
    console.log(i, JSON.stringify(st).slice(0, 900));
    if (String(st.url).includes("/dashboard")) break;
  }
  console.log("LOGS", JSON.stringify(logs.slice(-12), null, 1));
} catch (e) {
  console.log("ERROR", String(e).slice(0, 500));
} finally {
  try {
    ws?.close();
  } catch {}
  chrome.kill();
  process.exit(0);
}
