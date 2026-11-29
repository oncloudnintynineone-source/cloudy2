/**
 * Headless-Chrome verification of the event-history dialog's form factor, over raw
 * CDP (no Chrome DevTools MCP is configured on this machine).
 *
 *   node .scratch/history-modal/drive.mjs
 *
 * Signs in over the same credentials endpoint the API tests use, injects the session
 * cookie for http://localhost, opens /my-events, taps a row (the row is the tap
 * target that wraps the 4px colour bar — the header's pinned ticker is also an
 * UnstyledButton), and measures the dialog that owns `.c2-hist-title`. Scheme is
 * forced through Mantine's own storage key (a bare "light"/"dark" string in v9).
 * Credentials come from .env.local and are never printed.
 */
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 9345;
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const HOST = new URL(BASE).host;
const OUT = ".scratch/history-modal";
const PROFILE = join(tmpdir(), "c2-hist-modal-profile");

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z0-9_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
);
const ADMIN_PHONE = process.env.API_ADMIN_PHONE ?? "88939928";
const ADMIN_PIN = process.env.API_ADMIN_PIN ?? env.ADMIN_PIN ?? "1234";

// ---- sign in ---------------------------------------------------------------
async function signIn(body) {
  const csrfRes = await fetch(`${BASE}/api/auth/csrf`);
  const csrfCookies = csrfRes.headers.getSetCookie().map((s) => s.split(";")[0]).join("; ");
  const { csrfToken } = await csrfRes.json();
  const res = await fetch(`${BASE}/api/auth/callback/credentials`, {
    method: "POST",
    redirect: "manual",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: csrfCookies },
    body: new URLSearchParams({
      csrfToken,
      callbackUrl: `${BASE}/my-events`,
      json: "true",
      ...body,
    }).toString(),
  });
  const raw = (await res.headers.getSetCookie())
    .map((s) => s.split(";")[0])
    .find((s) => s.includes("session-token"));
  if (!raw) return null;
  const i = raw.indexOf("=");
  return { name: raw.slice(0, i), value: raw.slice(i + 1) };
}

const session = await signIn({ mode: "admin", phone: ADMIN_PHONE, secret: ADMIN_PIN });
if (!session) throw new Error("no session cookie from the admin login");
console.log("session cookie acquired");

// ---- browser ---------------------------------------------------------------
mkdirSync(OUT, { recursive: true });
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
    /* not up yet */
  }
  if (!wsUrl) await sleep(500);
}
if (!wsUrl) throw new Error("devtools endpoint never came up");

const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => {
  ws.onopen = res;
  ws.onerror = rej;
});
let nextId = 1;
const pending = new Map();
const consoleErrors = [];
const eventWaiters = [];
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(JSON.stringify(msg.error)));
    else resolve(msg.result);
  } else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
    consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
  } else if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error") {
    consoleErrors.push(`${msg.params.entry.text} [${msg.params.entry.url ?? "no url"}]`);
  } else if (msg.method === "Network.responseReceived" && msg.params.response.status >= 400) {
    consoleErrors.push(`HTTP ${msg.params.response.status} ${msg.params.response.url}`);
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
const waitEvent = (method, timeoutMs = 90000) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout waiting ${method}`)), timeoutMs);
    eventWaiters.push({ method, resolve: (p) => (clearTimeout(t), resolve(p)) });
  });
const evaluate = async (expression) => {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
  return r.result?.value;
};
async function waitFor(expression, tries = 60, ms = 1000) {
  for (let i = 0; i < tries; i += 1) {
    if (await evaluate(`!!(${expression})`)) return true;
    await sleep(ms);
  }
  return false;
}

await send("Page.enable");
await send("Runtime.enable");
await send("Log.enable");
await send("Network.enable");
await send("Network.setCookie", {
  name: session.name,
  value: session.value,
  domain: HOST,
  path: "/",
  secure: false,
  sameSite: "Lax",
});

let schemeScript = null;
async function setScheme(scheme) {
  if (schemeScript) {
    await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: schemeScript });
  }
  const v = await send("Page.addScriptToEvaluateOnNewDocument", {
    // Mantine v9 stores the bare string, not JSON.
    source: `try{localStorage.setItem("mantine-color-scheme-value", ${JSON.stringify(scheme)})}catch(e){}`,
  });
  schemeScript = v.identifier;
}

// The history dialog is the one that owns the sticky title row.
const MEASURE = `(() => {
  const title = document.querySelector(".c2-hist-title");
  const content = title ? title.closest('[class*="Modal-content"]') : null;
  const all = [...document.querySelectorAll('[class*="Modal-content"]')].map((el) => ({
    text: (el.innerText || "").slice(0, 40).replace(/\\s+/g, " "),
    h: Math.round(el.getBoundingClientRect().height),
  }));
  if (!content) return { error: "history dialog not found", modals: all };
  const r = content.getBoundingClientRect();
  const sticky = [...content.querySelectorAll("*")].find(
    (el) => getComputedStyle(el).position === "sticky",
  );
  const nested = [...content.querySelectorAll("*")]
    .filter((el) => {
      const cs = getComputedStyle(el);
      return /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1;
    })
    .map((el) => (el.className || el.tagName).toString().slice(0, 50));
  return {
    x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
    innerW: innerWidth, innerH: innerHeight,
    gutterLeft: Math.round(r.x), gutterRight: Math.round(innerWidth - r.right),
    gutterTop: Math.round(r.y), gutterBottom: Math.round(innerHeight - r.bottom),
    widthPct: +((100 * r.width) / innerWidth).toFixed(1),
    heightPct: +((100 * r.height) / innerHeight).toFixed(1),
    maxHeight: getComputedStyle(content).maxHeight,
    overflowY: getComputedStyle(content).overflowY,
    radius: getComputedStyle(content).borderTopLeftRadius,
    zIndex: (() => {
      for (let el = content; el && el !== document.body; el = el.parentElement) {
        const z = getComputedStyle(el).zIndex;
        if (z && z !== "auto") return z + " (" + el.className.toString().slice(0, 24) + ")";
      }
      return "auto";
    })(),
    contentScroll: { scrollHeight: content.scrollHeight, clientHeight: content.clientHeight },
    stickyClass: sticky ? (sticky.className || sticky.tagName).toString().slice(0, 60) : null,
    fullScreenAttr: !!document.querySelector("[data-full-screen]"),
    nestedScrollers: nested,
    title: title.innerText.slice(0, 40).replace(/\\s+/g, " "),
    scheme: document.documentElement.getAttribute("data-mantine-color-scheme"),
    modals: all,
  };
})()`;

// The row's 4px colour bar is the stable hook — matched through computed style,
// because React serialises SSR inline styles without the space the CSSOM adds.
const BAR_FN = `const isBar = (el) => { const cs = getComputedStyle(el); return cs.height === "30px" && cs.width === "4px" && cs.borderRadius === "2px"; };`;
const ROW = `(() => { ${BAR_FN} return [...document.querySelectorAll("button.mantine-UnstyledButton-root")].some((b) => [...b.querySelectorAll("div")].some(isBar)); })()`;
const ROW_CLICK = `(() => {
  ${BAR_FN}
  const row = [...document.querySelectorAll("button.mantine-UnstyledButton-root")].find((b) =>
    [...b.querySelectorAll("div")].some(isBar),
  );
  if (!row) return false;
  row.click();
  return true;
})()`;

const ALL_CASES = [
  { name: "compact-360-light", w: 360, h: 800, mobile: true, scheme: "light" },
  { name: "mobile-390-light", w: 390, h: 844, mobile: true, scheme: "light" },
  { name: "tablet-500-light", w: 500, h: 800, mobile: false, scheme: "light" },
  { name: "lg-640-light", w: 640, h: 900, mobile: false, scheme: "light" },
  { name: "desktop-1280-light", w: 1280, h: 900, mobile: false, scheme: "light" },
  { name: "landscape-800x360-light", w: 800, h: 360, mobile: false, scheme: "light" },
  { name: "mobile-390-dark", w: 390, h: 844, mobile: true, scheme: "dark" },
  { name: "desktop-1280-dark", w: 1280, h: 900, mobile: false, scheme: "dark" },
];
// ONLY=a,b re-runs a subset (the dev server is already warm, so a targeted pass is fast).
const CASES = process.env.ONLY
  ? ALL_CASES.filter((c) => process.env.ONLY.split(",").includes(c.name))
  : ALL_CASES;

const results = [];
for (const c of CASES) {
  await setScheme(c.scheme);
  await send("Emulation.setDeviceMetricsOverride", {
    width: c.w,
    height: c.h,
    deviceScaleFactor: 2,
    mobile: c.mobile,
  });
  await send("Page.navigate", { url: `${BASE}/my-events` });
  await waitEvent("Page.loadEventFired");
  const failShot = async (tag, extra) => {
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(OUT, `${c.name}-FAILED.png`), Buffer.from(data, "base64"), "base64");
    const diag = await evaluate(
      `({ url: location.href, text: document.body.innerText.slice(0, 160).replace(/\\s+/g, " "), buttons: document.querySelectorAll("button.mantine-UnstyledButton-root").length, bars: [...document.querySelectorAll("div")].filter((el) => { const cs = getComputedStyle(el); return cs.height === "30px" && cs.width === "4px"; }).length, rowTexts: [...document.querySelectorAll("button.mantine-UnstyledButton-root")].map((b) => (b.innerText || "").slice(0, 24).replace(/\\s+/g, " ")).join(" | ").slice(0, 220), rowHtml: [...document.querySelectorAll("button.mantine-UnstyledButton-root")].find((b) => /Briefing|Commanders|Untitled|Weekly|Ggjhh/.test(b.innerText))?.outerHTML.slice(0, 400) ?? null })`,
    );
    results.push({ ...c, error: tag, diag, ...extra });
    console.log(`${c.name}: FAILED ${tag} ${JSON.stringify(diag)}`);
  };
  if (!(await waitFor(ROW))) {
    await failShot("no My Events row");
    continue;
  }
  await sleep(1500);
  if (!(await evaluate(ROW_CLICK))) {
    await failShot("row tap target not found");
    continue;
  }
  const opened = await waitFor(`document.querySelector('.c2-hist-title')`, 25, 400);
  await sleep(1500);
  if (!opened) {
    await failShot("history dialog did not open");
    continue;
  }
  const m = await evaluate(MEASURE);
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(OUT, `${c.name}.png`), Buffer.from(data, "base64"), "base64");
  results.push({ ...c, measure: m });
  console.log(`${c.name}: ${JSON.stringify(m)}`);
}

// ---- nested case: detail modal (z 200) + history pill (z 300) --------------
let nested = null;
// Skipped on a targeted (ONLY=…) pass.
if (!process.env.ONLY) try {
  await setScheme("light");
  await send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await send("Page.navigate", { url: `${BASE}/my-events` });
  await waitEvent("Page.loadEventFired");
  await waitFor(ROW);
  await sleep(1200);
  // Row -> history -> "Open in calendar" -> dashboard detail modal.
  await evaluate(ROW_CLICK);
  await waitFor(`document.querySelector('.c2-hist-title')`, 25, 400);
  await sleep(1200);
  await evaluate(
    `(() => { const b = [...document.querySelectorAll('button[aria-label="Open in calendar"]')].find(x => !x.disabled); if (!b) return false; b.click(); return true; })()`,
  );
  const pill = await waitFor(
    `document.querySelector('button[aria-label="View event history"]')`,
    40,
    1000,
  );
  await sleep(2000);
  await evaluate(
    `document.querySelector('button[aria-label="View event history"]').click()`,
  );
  const stacked = await waitFor(`document.querySelector('.c2-hist-title')`, 25, 400);
  await sleep(1500);
  const DIALOGS = `[...document.querySelectorAll('[class*="Modal-content"]')]
    .filter((el) => el.getBoundingClientRect().width)
    .map((el) => {
      const r = el.getBoundingClientRect();
      let z = "auto";
      for (let n = el; n && n !== document.body; n = n.parentElement) {
        const v = getComputedStyle(n).zIndex;
        if (v && v !== "auto") { z = v; break; }
      }
      return {
        z,
        w: Math.round(r.width),
        h: Math.round(r.height),
        sticky: !![...el.querySelectorAll("*")].find((x) => getComputedStyle(x).position === "sticky"),
        text: (el.innerText || "").slice(0, 34).replace(/\\s+/g, " "),
      };
    })`;
  nested = { pillFound: pill, historyOpened: stacked, dialogs: await evaluate(DIALOGS) };
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(
    join(OUT, "nested-history-on-detail-390-light.png"),
    Buffer.from(data, "base64"),
    "base64",
  );
  // Escape order: first Escape closes history, second closes the detail modal.
  const pressEscape = async () => {
    await send("Input.dispatchKeyEvent", {
      type: "rawKeyDown",
      key: "Escape",
      code: "Escape",
      windowsVirtualKeyCode: 27,
      nativeVirtualKeyCode: 27,
    });
    await send("Input.dispatchKeyEvent", {
      type: "keyUp",
      key: "Escape",
      code: "Escape",
      windowsVirtualKeyCode: 27,
      nativeVirtualKeyCode: 27,
    });
  };
  const visible = `[...document.querySelectorAll('[class*="Modal-content"]')].filter((el) => el.getBoundingClientRect().width).map((el) => (el.innerText || "").slice(0, 18).replace(/\\s+/g, " "))`;
  await pressEscape();
  await sleep(1500);
  const afterOne = await evaluate(visible);
  await pressEscape();
  await sleep(1500);
  const afterTwo = await evaluate(visible);
  nested.escapeOrder = { afterFirstEscape: afterOne, afterSecond: afterTwo };
  console.log(`nested: ${JSON.stringify(nested)}`);
} catch (err) {
  nested = { error: String(err?.message ?? err) };
  console.log(`nested case failed: ${nested.error}`);
}

writeFileSync(join(OUT, "measure.json"), JSON.stringify({ results, nested, consoleErrors }, null, 2));
console.log(`console errors: ${consoleErrors.length}`);
if (consoleErrors.length) console.log(consoleErrors.slice(0, 5).join("\n---\n"));

ws.close();
chrome.kill();
process.exit(0);
