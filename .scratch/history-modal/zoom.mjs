/**
 * Samples the history dialog's transform during the open transition, to check the
 * zoom-from-row animation still runs now that the dialog is a centered box at every
 * width (it used to fade when full-screen). Raw CDP, same plumbing as drive.mjs.
 *
 *   node .scratch/history-modal/zoom.mjs
 */
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9346;
const BASE = "http://localhost:3000";
const HOST = new URL(BASE).host;
const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z0-9_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
);

const csrfRes = await fetch(`${BASE}/api/auth/csrf`);
const csrfCookies = csrfRes.headers.getSetCookie().map((s) => s.split(";")[0]).join("; ");
const { csrfToken } = await csrfRes.json();
const login = await fetch(`${BASE}/api/auth/callback/credentials`, {
  method: "POST",
  redirect: "manual",
  headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: csrfCookies },
  body: new URLSearchParams({
    csrfToken,
    callbackUrl: `${BASE}/my-events`,
    json: "true",
    mode: "admin",
    phone: process.env.API_ADMIN_PHONE ?? "88939928",
    secret: env.ADMIN_PIN ?? "1234",
  }).toString(),
});
const raw = (await login.headers.getSetCookie())
  .map((s) => s.split(";")[0])
  .find((s) => s.includes("session-token"));
if (!raw) throw new Error("login failed");
const cookie = { name: raw.slice(0, raw.indexOf("=")), value: raw.slice(raw.indexOf("=") + 1) };

const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    `--remote-debugging-port=${PORT}`,
    "--remote-allow-origins=*",
    `--user-data-dir=${join(tmpdir(), "c2-hist-zoom-profile")}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-gpu",
    "about:blank",
  ],
  { stdio: "ignore" },
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wsUrl = null;
for (let i = 0; i < 60 && !wsUrl; i += 1) {
  try {
    const t = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    wsUrl = t.find((x) => x.type === "page")?.webSocketDebuggerUrl ?? null;
  } catch {
    /* wait */
  }
  if (!wsUrl) await sleep(500);
}
const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => {
  ws.onopen = res;
  ws.onerror = rej;
});
let nextId = 1;
const pending = new Map();
const waiters = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    pending.get(m.id).resolve(m.result ?? null);
    pending.delete(m.id);
  } else if (m.method) {
    for (let i = waiters.length - 1; i >= 0; i -= 1) {
      if (waiters[i].method === m.method) {
        waiters[i].resolve(m.params);
        waiters.splice(i, 1);
      }
    }
  }
};
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const id = nextId++;
    pending.set(id, { resolve });
    ws.send(JSON.stringify({ id, method, params }));
  });
const waitEvent = (method, ms = 90000) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout ${method}`)), ms);
    waiters.push({ method, resolve: (p) => (clearTimeout(t), resolve(p)) });
  });
const evaluate = async (expression) => {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true });
  return r.result?.value;
};

await send("Page.enable");
await send("Runtime.enable");
await send("Network.enable");
await send("Network.setCookie", {
  name: cookie.name,
  value: cookie.value,
  domain: HOST,
  path: "/",
  secure: false,
  sameSite: "Lax",
});
await send("Emulation.setDeviceMetricsOverride", {
  width: 390,
  height: 844,
  deviceScaleFactor: 2,
  mobile: true,
});
await send("Page.navigate", { url: `${BASE}/my-events` });
await waitEvent("Page.loadEventFired");
for (let i = 0; i < 60; i += 1) {
  if (
    await evaluate(
      `(() => { const b = [...document.querySelectorAll("button.mantine-UnstyledButton-root")].find((x) => [...x.querySelectorAll("div")].some((d) => { const c = getComputedStyle(d); return c.height === "30px" && c.width === "4px"; })); return !!b; })()`,
    )
  )
    break;
  await sleep(1000);
}
await sleep(1500);

// Record the tapped row's rect, then click and sample the dialog's transform.
await evaluate(
  `(() => {
  const row = [...document.querySelectorAll("button.mantine-UnstyledButton-root")].find((x) =>
    [...x.querySelectorAll("div")].some((d) => {
      const c = getComputedStyle(d);
      return c.height === "30px" && c.width === "4px";
    }),
  );
  const r = row.getBoundingClientRect();
  window.__row = { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) };
  window.__samples = [];
  window.__tick = () => {
    const c = document.querySelector(".c2-hist-title")?.closest('[class*="Modal-content"]');
    if (c) {
      const m = new DOMMatrix(getComputedStyle(c).transform);
      window.__samples.push({ s: +m.a.toFixed(3), tx: +m.e.toFixed(1), ty: +m.f.toFixed(1) });
    }
    if (window.__samples.length < 40) requestAnimationFrame(window.__tick);
  };
  row.click();
  requestAnimationFrame(window.__tick);
  return true;
})()`,
);
await sleep(2500);
console.log(
  JSON.stringify(
    await evaluate(
      `({ row: window.__row, n: window.__samples.length, samples: window.__samples.filter((s, i) => i < 3 || i % 5 === 0) })`,
    ),
  ),
);
ws.close();
chrome.kill();
process.exit(0);
