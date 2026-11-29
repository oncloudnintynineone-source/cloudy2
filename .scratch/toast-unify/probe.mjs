/**
 * Toast Notification probe — headless Edge over raw CDP (Chrome DevTools MCP is
 * not configured in this session).
 *
 * Renders the real surface (real component, real globals.css, real provider) at
 * four viewports in both schemes across the inert / actionable / warning /
 * persist states, measures its geometry against the bottom nav + the floating
 * chrome, checks the two-tone copy layers, the live-region hand-off, Escape
 * dismissal and the reduced-motion / c2-low-end tiers, and records console
 * errors.
 *
 * Two states come from real call sites:
 *   - flags:    /settings/feature-flags -> Save -> "Feature flags updated"
 *   - swupdate: /api/version intercepted with a foreign version -> SWUpdateNotice
 *               (warning tone + persist sweep + Reload button)
 * The rest drive the same provider `show()` through the React context value.
 *
 * Usage: node .scratch/toast-unify/probe.mjs [--only a,b] [--keep-open]
 */
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = "http://localhost:3000";
const PORT = 9344;
const CHROME = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const OUT = ".scratch/toast-unify";

const onlyArg = process.argv.indexOf("--only");
const ONLY = onlyArg >= 0 ? process.argv[onlyArg + 1].split(",") : null;

const env = readFileSync(".env.local", "utf8");
const get = (k) =>
  env
    .split(/\r?\n/)
    .find((l) => l.startsWith(k + "="))
    ?.slice(k.length + 1)
    .trim()
    .replace(/^["']|["']$/g, "");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- 1. Session cookie (HTTP login with the break-glass admin secret) ----
const jar = new Map();
const eat = (res) => {
  for (const c of res.headers.getSetCookie?.() ?? []) {
    const [pair] = c.split(";");
    const i = pair.indexOf("=");
    jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
  }
};
const cookieHeader = () => [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");

const csrfRes = await fetch(`${BASE}/api/auth/csrf`);
eat(csrfRes);
const { csrfToken } = await csrfRes.json();
const loginRes = await fetch(`${BASE}/api/auth/callback/credentials`, {
  method: "POST",
  redirect: "manual",
  headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookieHeader() },
  body: new URLSearchParams({
    csrfToken,
    json: "true",
    callbackUrl: `${BASE}/dashboard`,
    mode: "admin",
    phone: "",
    secret: get("ADMIN_INITIAL_PASSWORD"),
  }),
});
eat(loginRes);
const sessionRes = await fetch(`${BASE}/api/auth/session`, { headers: { cookie: cookieHeader() } });
if (!(await sessionRes.json())?.user) {
  console.error("login failed — check ADMIN_INITIAL_PASSWORD in .env.local");
  process.exit(1);
}
const cookies = [...jar.entries()].map(([name, value]) => ({ name, value }));

// ---- 2. Headless browser + CDP ----
const PROFILE = join(tmpdir(), "c2-toast-unify-profile");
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
    "--hide-scrollbars",
    "about:blank",
  ],
  { stdio: "ignore" },
);

async function waitForTarget() {
  for (let i = 0; i < 80; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = targets.find((t) => t.type === "page");
      if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(500);
  }
  throw new Error("devtools endpoint never came up");
}

const ws = new WebSocket(await waitForTarget());
await new Promise((res, rej) => {
  ws.onopen = res;
  ws.onerror = rej;
});

let nextId = 1;
const pending = new Map();
const eventWaiters = [];
const eventHandlers = new Map();
const consoleErrors = [];
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(JSON.stringify(msg.error)));
    else resolve(msg.result);
    return;
  }
  if (!msg.method) return;
  eventHandlers.get(msg.method)?.forEach((fn) => fn(msg.params));
  for (let i = eventWaiters.length - 1; i >= 0; i--) {
    if (eventWaiters[i].method === msg.method) {
      eventWaiters[i].resolve(msg.params);
      eventWaiters.splice(i, 1);
    }
  }
};
const on = (method, fn) => {
  if (!eventHandlers.has(method)) eventHandlers.set(method, []);
  eventHandlers.get(method).push(fn);
};
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
const waitEvent = (method, timeoutMs = 60000) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout waiting ${method}`)), timeoutMs);
    eventWaiters.push({ method, resolve: (p) => (clearTimeout(t), resolve(p)) });
  });
const evaluate = async (expression, awaitPromise = true) => {
  const r = await send("Runtime.evaluate", { expression, awaitPromise, returnByValue: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
  return r.result?.value;
};
const waitFor = async (expression, timeoutMs = 40000, intervalMs = 300) => {
  const t0 = Date.now();
  for (;;) {
    try {
      if (await evaluate(`(${expression})`, false)) return true;
    } catch {}
    if (Date.now() - t0 > timeoutMs) return false;
    await sleep(intervalMs);
  }
};
// The app shell is hydrated once the rendered <main> carries a React fiber.
const waitHydrated = () =>
  waitFor(
    `(() => { const m = document.querySelector("main"); return !!m && Object.keys(m).some((k) => k.startsWith("__reactFiber$")); })()`,
    90000,
  );
const shot = async (name) => {
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(data, "base64"), "base64");
};

// Intercept /api/version so SWUpdateNotice believes the page is stale — the
// real actionable + warning + persist state, with no data mutation. The stub is
// installed as a document-start script (a CDP Fetch interception never sees the
// request: the registered service worker answers it in its own context).
let stubIdentifier = null;
async function setVersionStub(enabled) {
  if (enabled && !stubIdentifier) {
    const { identifier } = await send("Page.addScriptToEvaluateOnNewDocument", {
      source: `(() => {
        const orig = window.fetch.bind(window);
        window.fetch = (input, init) => {
          const url = typeof input === "string" ? input : (input && input.url) || "";
          if (url.indexOf("/api/version") >= 0) {
            return Promise.resolve(new Response(JSON.stringify({ version: "0.0.0-probe" }), {
              status: 200,
              headers: { "content-type": "application/json" },
            }));
          }
          return orig(input, init);
        };
      })()`,
    });
    stubIdentifier = identifier;
  } else if (!enabled && stubIdentifier) {
    await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: stubIdentifier });
    stubIdentifier = null;
  }
}

await send("Network.enable");
await send("Log.enable");
on("Log.entryAdded", (p) => {
  if (p.entry.level === "error") consoleErrors.push(`log: ${p.entry.text?.slice(0, 200)}`);
});
on("Runtime.consoleAPICalled", (p) => {
  if (p.type === "error" || p.type === "warning") {
    const text = (p.args || []).map((a) => String(a.value ?? a.description ?? "")).join(" ");
    if (!/script tag while rendering|Download the React DevTools/.test(text)) {
      consoleErrors.push(`${p.type}: ${text.slice(0, 900)}`);
    }
  }
});
for (const c of cookies) {
  await send("Network.setCookie", { name: c.name, value: c.value, domain: "localhost", path: "/" });
}
await send("Page.enable");
await send("Runtime.enable");
await send("Network.setCacheDisabled", { cacheDisabled: true });
// The registered Serwist worker answers navigations and asset requests from its
// own caches, so a CSS edit never reaches the page (the first probe runs proved
// exactly that: stale geometry, old pointer rules). Bypass it — the probe must
// measure what the dev server serves right now.
await send("Network.setBypassServiceWorker", { bypass: true });
await evaluate(
  `(async () => {
    try {
      for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
      for (const k of await caches.keys()) await caches.delete(k);
    } catch {}
  })()`,
);

// ---- 3. Page-side helpers ----
const HELPERS = `(() => {
  const rect = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
  window.__t = {
    show(payload) {
      // Reach the ToastNotificationProvider context value through the fiber
      // chain of a node inside the provider subtree, then call the real show().
      const start = document.querySelector("main") || document.body.firstElementChild;
      const key = Object.keys(start).find((k) => k.startsWith("__reactFiber$"));
      let f = start[key];
      const tried = [];
      while (f) {
        const v = f.memoizedProps && f.memoizedProps.value;
        if (v && typeof v.show === "function" && typeof v.dismiss === "function" && !tried.includes(v)) {
          tried.push(v);
          // React commits after this call returns, so the DOM is not checked
          // here — the caller polls for .c2-toast instead.
          v.show(payload);
          return true;
        }
        f = f.return;
      }
      return false;
    },
    dismiss() {
      const start = document.querySelector("main") || document.body.firstElementChild;
      const key = Object.keys(start).find((k) => k.startsWith("__reactFiber$"));
      let f = start[key];
      while (f) {
        const v = f.memoizedProps && f.memoizedProps.value;
        if (v && typeof v.show === "function" && typeof v.dismiss === "function") { v.dismiss(); return true; }
        f = f.return;
      }
      return false;
    },
    report() {
      const host = document.querySelector(".c2-toast-host");
      const el = document.querySelector(".c2-toast");
      if (!host || !el) return null;
      const cs = getComputedStyle(el);
      const hostCs = getComputedStyle(host);
      const r = el.getBoundingClientRect();
      const fill = el.querySelector(".c2-toast-fill");
      const title = el.querySelector(".c2-toast-title");
      const detail = el.querySelector(".c2-toast-detail");
      const action = el.querySelector(".c2-toast-action");
      const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      const chrome = [...document.querySelectorAll(".c2-glass-fab, .c2-pill-row, .c2-chrome-hide-able, footer, nav")]
        .filter((n) => n.offsetHeight > 0 && !n.closest(".c2-toast-host"))
        .map((n) => ({ tag: n.className.split(" ")[0] || n.tagName.toLowerCase(), ...rect(n) }))
        .filter((n) => n.w > 0 && n.h > 0);
      return {
        tag: el.tagName,
        cls: el.className,
        role: el.getAttribute("role"),
        ariaLabel: el.getAttribute("aria-label"),
        insideLiveRegion: !!el.closest('[role="status"]'),
        liveRegions: document.querySelectorAll('[role="status"]').length,
        announcer: document.querySelector('[role="status"].c2-sr-only')?.textContent ?? null,
        title: title?.textContent ?? null,
        detail: detail?.textContent ?? null,
        action: action?.textContent ?? null,
        titleLines: title ? Math.round(title.getBoundingClientRect().height / parseFloat(getComputedStyle(title).lineHeight)) : null,
        detailLines: detail ? Math.round(detail.getBoundingClientRect().height / parseFloat(getComputedStyle(detail).lineHeight)) : null,
        truncated: [...el.querySelectorAll(".c2-toast-title, .c2-toast-detail")]
          .some((n) => n.scrollHeight > n.clientHeight + 1),
        rect: rect(el),
        viewport: { w: innerWidth, h: innerHeight },
        bottomGap: Math.round(innerHeight - r.bottom),
        leftGap: Math.round(r.left),
        rightGap: Math.round(innerWidth - r.right),
        position: hostCs.position,
        hostBottom: hostCs.bottom,
        hostParent: host.parentElement ? host.parentElement.tagName + "." + host.parentElement.className : null,
        visualViewportDelta: window.visualViewport ? Math.round(innerHeight - window.visualViewport.height) : null,
        zIndex: hostCs.zIndex,
        radius: cs.borderTopLeftRadius,
        background: cs.backgroundColor,
        color: cs.color,
        boxShadow: cs.boxShadow.slice(0, 60),
        fill: fill ? { background: getComputedStyle(fill).backgroundColor, clip: getComputedStyle(fill).clipPath, copyColor: getComputedStyle(fill.firstElementChild).color } : null,
        copyLayers: el.querySelectorAll(".c2-toast-copy").length,
        pointerEvents: cs.pointerEvents,
        scheme: getComputedStyle(document.body).backgroundColor,
        storedScheme: localStorage.getItem("mantine-color-scheme-value"),
        scrollbarPx: Math.round(innerHeight - document.documentElement.clientHeight),
        // What actually receives a tap at the surface's own centre — with
        // pointer-events: none this is the element underneath, not the pill.
        hitTest: (() => {
          const p = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return p ? String(p.tagName + "." + (p.className || p.id)).slice(0, 70) : null;
        })(),
        overlapsChrome: chrome.filter((n) => overlaps(rect(el), n)),
      };
    },
  };
  return "installed";
})()`;

// Colour scheme, forced before any app script runs: writing localStorage after
// hydration races Mantine's own storage sync, which lands on the resolved
// ("auto" → system) scheme and overwrites the probe's value.
let schemeIdentifier = null;
async function setScheme(scheme) {
  if (schemeIdentifier) {
    await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: schemeIdentifier });
    schemeIdentifier = null;
  }
  if (!scheme) return;
  const { identifier } = await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `try { localStorage.setItem("mantine-color-scheme-value", ${JSON.stringify(scheme)}); } catch {}`,
  });
  schemeIdentifier = identifier;
}

// ---- 4. Scenarios ----
const FLAGS = "/settings/feature-flags";
const SCENARIOS = [
  { name: "d1280-inert", w: 1280, h: 900, scheme: "light", path: FLAGS,
    payload: { title: "Event saved", detail: "Copied to 3 department calendars" } },
  { name: "d1280-action", w: 1280, h: 900, scheme: "light", path: "/dashboard", real: "swupdate" },
  { name: "d1280-dark-inert", w: 1280, h: 900, scheme: "dark", path: FLAGS,
    payload: { title: "Event saved", detail: "Copied to 3 department calendars" } },
  { name: "d1280-dark-warning", w: 1280, h: 900, scheme: "dark", path: FLAGS,
    payload: { title: "Saved with warnings", detail: "Could not share with: first.last@x.com, second.person@y.com", tone: "warning" } },
  { name: "m640-inert", w: 640, h: 900, scheme: "light", path: FLAGS, payload: { title: "Quick link saved" } },
  { name: "m390-warning", w: 390, h: 844, scheme: "light", mobile: true, path: FLAGS,
    payload: { title: "Saved with warnings", detail: "Could not share with: first.last@x.com, second.person@y.com, third.person@z.com", tone: "warning" } },
  { name: "m360-dark-action", w: 360, h: 800, scheme: "dark", mobile: true, path: "/dashboard", real: "swupdate" },
  { name: "d1280-flags-save", w: 1280, h: 900, scheme: "light", path: FLAGS, real: "flags" },
  { name: "d1280-reduced", w: 1280, h: 900, scheme: "light", path: FLAGS, reducedMotion: true,
    payload: { title: "Event saved", detail: "Copied to 3 department calendars" } },
  { name: "d1280-lowend", w: 1280, h: 900, scheme: "light", path: FLAGS, lowEnd: true,
    payload: { title: "Event saved", detail: "Copied to 3 department calendars" } },
];

const results = [];
for (const s of SCENARIOS) {
  if (ONLY && !ONLY.includes(s.name)) continue;
  const row = { name: s.name, viewport: `${s.w}x${s.h}`, scheme: s.scheme };
  try {
  await send("Emulation.setDeviceMetricsOverride", {
    width: s.w, height: s.h, deviceScaleFactor: 1, mobile: !!s.mobile,
  });
  await send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: s.reducedMotion ? "reduce" : "no-preference" }],
  });
  await setVersionStub(s.real === "swupdate");
  await setScheme(s.scheme);

  await send("Page.navigate", { url: `${BASE}${s.path}` });
  await waitEvent("Page.loadEventFired");
  row.hydrated = await waitHydrated();
  await evaluate(HELPERS, false);
  if (s.lowEnd) await evaluate(`document.documentElement.classList.add("c2-low-end")`, false);
  if (s.real === "swupdate") {
    // Dev StrictMode double-invokes SWUpdateNotice's effect: the first mount's
    // version check is still in flight when the second mount runs, so the
    // in-flight guard skips it and the first result is discarded as cancelled.
    // Any later trigger (focus / visibilitychange / online) runs the check on
    // the live mount — which is exactly what a real tab does when it regains
    // focus. Fire it so the probe sees the same path.
    await evaluate(`window.dispatchEvent(new Event("focus"))`, false);
  }

  if (s.real === "flags") {
    await waitFor(
      `[...document.querySelectorAll('button[type="submit"]')].some((n) => n.textContent.trim() === "Save")`,
    );
    const clicked = await evaluate(`(() => {
      const b = [...document.querySelectorAll('button[type="submit"]')].find((n) => n.textContent.trim() === "Save");
      if (!b) return false; b.click(); return true;
    })()`, false);
    row.clickedSave = clicked;
  }
  if (!s.real) row.shown = await evaluate(`window.__t.show(${JSON.stringify(s.payload)})`, false);

  // Wait for the surface, then let the entrance animation settle.
  let report = null;
  for (let i = 0; i < 70; i++) {
    report = await evaluate(`window.__t.report()`, false);
    if (report) break;
    await sleep(300);
  }
  await sleep(400);
  report = await evaluate(`window.__t.report()`, false);
  row.report = report;
  await shot(s.name);
  } catch (err) {
    row.error = String(err).slice(0, 300);
  }
  results.push(row);
  await setVersionStub(false);
}

// ---- 5. Sweep progress (does the fill actually animate?) ----
// Fresh, unmodified page: the last scenario may have left `c2-low-end` on
// <html> and a reduced-motion override in place.
await send("Emulation.setEmulatedMedia", {
  features: [{ name: "prefers-reduced-motion", value: "no-preference" }],
});
await send("Page.navigate", { url: `${BASE}${FLAGS}` });
await waitEvent("Page.loadEventFired");
await waitHydrated();
await evaluate(`document.documentElement.classList.remove("c2-low-end")`, false);
await evaluate(HELPERS, false);

const SWEEP_PROBE = `(async (payload, ms) => {
  window.__t.show(payload);
  await new Promise((r) => setTimeout(r, 250));
  const el = document.querySelector(".c2-toast-fill");
  if (!el) return { error: "no fill layer on an actionable toast" };
  const a = getComputedStyle(el).clipPath;
  await new Promise((r) => setTimeout(r, ms));
  const b = getComputedStyle(el).clipPath;
  return { a, b, changed: a !== b, duration: getComputedStyle(el).transitionDuration };
})`;
const ACTIONABLE = { title: "Event saved", action: { label: "View event", onClick() {} } };
const PERSIST = {
  title: "New version available",
  tone: "warning",
  persist: true,
  duration: 30000,
  action: { label: "Reload", onClick() {} },
};

let sweep = null;
let sweepPersist = null;
let sweepReduced = null;
let dismissal = null;
let autoDismiss = null;
try {
  sweep = await evaluate(`${SWEEP_PROBE}(${JSON.stringify(ACTIONABLE)}, 900)`);
  sweepPersist = await evaluate(`${SWEEP_PROBE}(${JSON.stringify(PERSIST)}, 900)`);

  await send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  sweepReduced = await evaluate(`${SWEEP_PROBE}(${JSON.stringify(ACTIONABLE)}, 300)`);
  await send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "no-preference" }],
  });

  // ---- 6. Escape dismissal ----
  await evaluate(`window.__t.show({ title: "Event saved", detail: "Copied to 3 department calendars" })`, false);
  await sleep(400);
  const beforeEscape = await evaluate(`!!document.querySelector(".c2-toast")`, false);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(120);
  const closingClass = await evaluate(`document.querySelector(".c2-toast")?.className ?? null`, false);
  await sleep(400);
  const afterEscape = await evaluate(`!!document.querySelector(".c2-toast")`, false);
  dismissal = { beforeEscape, closingClass, afterEscape };

  // ---- 7. Auto-dismiss (5 s success cadence) ----
  await evaluate(`window.__t.show({ title: "Auto dismiss" })`, false);
  await sleep(5600);
  autoDismiss = { afterAuto: await evaluate(`!!document.querySelector(".c2-toast")`, false) };
} catch (err) {
  consoleErrors.push(`probe tail: ${String(err).slice(0, 200)}`);
}

const summary = {
  scenarios: results.map((r) => ({
    name: r.name,
    viewport: r.viewport,
    scheme: r.scheme,
    clickedSave: r.clickedSave,
    shown: r.shown,
    error: r.error,
    hydrated: r.hydrated,
    tag: r.report?.tag,
    cls: r.report?.cls,
    role: r.report?.role,
    ariaLabel: r.report?.ariaLabel,
    announcer: r.report?.announcer,
    insideLiveRegion: r.report?.insideLiveRegion,
    liveRegions: r.report?.liveRegions,
    rect: r.report?.rect,
    bottomGap: r.report?.bottomGap,
    leftGap: r.report?.leftGap,
    rightGap: r.report?.rightGap,
    zIndex: r.report?.zIndex,
    hostBottom: r.report?.hostBottom,
    hostParent: r.report?.hostParent,
    visualViewportDelta: r.report?.visualViewportDelta,
    radius: r.report?.radius,
    background: r.report?.background,
    color: r.report?.color,
    fill: r.report?.fill,
    copyLayers: r.report?.copyLayers,
    pointerEvents: r.report?.pointerEvents,
    schemeApplied: r.report?.scheme,
    storedScheme: r.report?.storedScheme,
    scrollbarPx: r.report?.scrollbarPx,
    hitTest: r.report?.hitTest,
    titleLines: r.report?.titleLines,
    detailLines: r.report?.detailLines,
    truncated: r.report?.truncated,
    overlapsChrome: r.report?.overlapsChrome,
  })),
  sweep,
  sweepPersist,
  sweepReduced,
  dismissal,
  autoDismiss,
  consoleErrors,
};
writeFileSync(`${OUT}/report.json`, JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));

ws.close();
chrome.kill();
process.exit(0);
