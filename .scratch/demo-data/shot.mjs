/**
 * Headless-Edge screenshots of the **live preview** through raw CDP (no MCP
 * configured): signs in over the same credentials endpoint the API tests use,
 * injects the session cookie, then captures the surfaces where the dataset is
 * actually legible — the month grid, the department tree, the event-type list.
 *
 *   pnpm tsx is not needed; this is plain node:
 *   node .scratch/demo-data/shot.mjs
 *
 * Cookie and profile live in the OS temp dir, never in the workspace.
 */
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const PORT = 9334;
const BASE = process.env.API_BASE_URL ?? "https://cloudy2-git-dev-clearer-skies.vercel.app";
const PHONE = process.env.API_ADMIN_PHONE ?? "88939928";
const PIN = process.env.API_ADMIN_PIN ?? "1234";
const HOST = new URL(BASE).host;
const PROFILE = join(tmpdir(), "c2-relabel-edge-profile");
const OUT = ".scratch/demo-data";

// ---- sign in ---------------------------------------------------------------
const csrfRes = await fetch(`${BASE}/api/auth/csrf`);
const csrfCookies = csrfRes.headers
  .getSetCookie()
  .map((line) => line.split(";")[0])
  .join("; ");
const { csrfToken } = await csrfRes.json();

const callback = await fetch(`${BASE}/api/auth/callback/credentials`, {
  method: "POST",
  redirect: "manual",
  headers: {
    "Content-Type": "application/x-www-form-urlencoded",
    Cookie: csrfCookies,
  },
  body: new URLSearchParams({
    csrfToken,
    callbackUrl: `${BASE}/dashboard`,
    json: "true",
    mode: "admin",
    phone: PHONE,
    secret: PIN,
  }).toString(),
});
const session = (await callback.headers.getSetCookie())
  .map((line) => line.split(";")[0])
  .find((pair) => pair.includes("session-token"));
if (!session) {
  throw new Error(`No session cookie from ${BASE} (HTTP ${callback.status}).`);
}
const [cookieName, ...cookieRest] = session.split("=");
const cookieValue = cookieRest.join("=");
console.log(`signed in to ${HOST}`);

// ---- drive the browser -----------------------------------------------------
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    `--remote-debugging-port=${PORT}`,
    "--remote-allow-origins=*",
    `--user-data-dir=${PROFILE}`,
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
    const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    wsUrl = targets.find((t) => t.type === "page")?.webSocketDebuggerUrl ?? null;
  } catch {
    // not up yet
  }
  if (!wsUrl) {
    await sleep(500);
  }
}
if (!wsUrl) {
  throw new Error("browser devtools endpoint never came up");
}

const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => {
  ws.onopen = res;
  ws.onerror = rej;
});

let nextId = 1;
const pending = new Map();
const eventWaiters = [];
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(JSON.stringify(msg.error)));
    else resolve(msg.result);
  } else if (msg.method) {
    for (let i = eventWaiters.length - 1; i >= 0; i -= 1) {
      if (eventWaiters[i].method === msg.method) {
        eventWaiters[i].resolve(msg.params);
        eventWaiters.splice(i, 1);
      }
    }
  }
};
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
const waitEvent = (method, timeoutMs = 45000) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout waiting ${method}`)), timeoutMs);
    eventWaiters.push({ method, resolve: (p) => (clearTimeout(t), resolve(p)) });
  });

await send("Network.enable");
await send("Network.setCookie", {
  name: cookieName,
  value: cookieValue,
  domain: HOST,
  path: "/",
  secure: true,
  sameSite: "None",
});
await send("Page.enable");
await send("Runtime.enable");

async function shot(name, path, width, height, mobile, settleMs = 4000) {
  await send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 2,
    mobile,
  });
  await send("Page.navigate", { url: `${BASE}${path}` });
  await waitEvent("Page.loadEventFired");
  await sleep(settleMs);
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(OUT, `${name}.png`), Buffer.from(data, "base64"), "base64");
  const probe = await send("Runtime.evaluate", {
    expression: "document.body.innerText.length",
    returnByValue: true,
  });
  console.log(`  ${name}.png (${width}x${height}, ${probe.result?.value} chars of text)`);
}

console.log("capturing");
await shot("shot-dashboard-desktop", "/dashboard", 1280, 900, false);
await shot("shot-dashboard-mobile", "/dashboard", 390, 844, true);
await shot("shot-departments", "/settings/departments", 1280, 1000, false);
await shot("shot-event-types", "/settings/event-types", 1280, 1100, false);
await shot("shot-users", "/settings/users", 1280, 1000, false);

ws.close();
chrome.kill();
process.exit(0);
