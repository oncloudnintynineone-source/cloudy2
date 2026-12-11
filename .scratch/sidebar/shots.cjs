// Raw-CDP screenshot harness (no deps): Chrome DevTools MCP is not configured
// in this session, so this talks the protocol directly over Node's built-in
// WebSocket. Screenshots + measurable DOM facts + console errors.
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");

const PORT = 9223;
const OUT = process.argv[2];
const SESSION = process.argv[3];
const BASE = process.env.C2_BASE ?? "http://localhost:3000";

const session = JSON.parse(fs.readFileSync(SESSION, "utf8").replace(/^\uFEFF/, ""));

function getJson(url) {
  return new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        let body = "";
        res.on("data", (c) => (body += c));
        res.on("end", () => {
          try {
            resolve(JSON.parse(body));
          } catch (err) {
            reject(err);
          }
        });
      })
      .on("error", reject);
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = [];
    this.ws.addEventListener("message", (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method) {
        for (const fn of this.listeners) fn(msg);
      }
    });
  }
  send(method, params = {}, sessionId) {
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    this.ws.send(JSON.stringify(payload));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  on(fn) {
    this.listeners.push(fn);
  }
}

const shots = [
  { name: "1280-light-expanded", url: "/dashboard", w: 1280, h: 900, scheme: "light", collapsed: false },
  { name: "1280-dark-expanded", url: "/dashboard", w: 1280, h: 900, scheme: "dark", collapsed: false },
  { name: "1440-light-expanded", url: "/contacts", w: 1440, h: 820, scheme: "light", collapsed: false },
  { name: "700-light-rail", url: "/dashboard", w: 700, h: 900, scheme: "light", collapsed: true },
  { name: "700-dark-rail", url: "/dashboard", w: 700, h: 900, scheme: "dark", collapsed: true },
  { name: "640-light-rail", url: "/contacts", w: 640, h: 800, scheme: "light", collapsed: true },
  { name: "1280-light-account-menu", url: "/dashboard", w: 1280, h: 900, scheme: "light", collapsed: false, act: "account" },
  { name: "1280-light-focus", url: "/dashboard", w: 1280, h: 900, scheme: "light", collapsed: false, act: "tab5" },
  { name: "1280-light-short-window", url: "/dashboard", w: 1280, h: 560, scheme: "light", collapsed: false },
  { name: "390-mobile-footer", url: "/dashboard", w: 390, h: 844, scheme: "light", mobile: true },
];

const FACTS = `(() => {
  const nav = document.querySelector(".app-shell-root > nav");
  if (!nav) return { nav: null };
  const q = (sel) => nav.querySelector(sel);
  const cs = (el, prop) => (el ? getComputedStyle(el).getPropertyValue(prop) : null);
  const active = nav.querySelector(".c2-side-item--active");
  const idle = nav.querySelector(".c2-side-item:not(.c2-side-item--active)");
  const bar = active ? getComputedStyle(active, "::before") : null;
  const scroll = q(".c2-side__scroll");
  const footer = q(".c2-side__footer");
  const navRect = nav.getBoundingClientRect();
  const footRect = footer ? footer.getBoundingClientRect() : null;
  return {
    navAria: nav.getAttribute("aria-label"),
    navCount: document.querySelectorAll(".app-shell-root > nav").length,
    navWidth: Math.round(navRect.width),
    navHeight: Math.round(navRect.height),
    lists: [...nav.querySelectorAll("ul[aria-label]")].map((u) => u.getAttribute("aria-label")),
    groupLabels: [...nav.querySelectorAll(".c2-side__group-label")].map((e) => e.textContent),
    rows: [...nav.querySelectorAll(".c2-side-item")].map((e) => ({
      label: e.getAttribute("aria-label"),
      active: e.classList.contains("c2-side-item--active"),
      href: e.getAttribute("href"),
      current: e.getAttribute("aria-current"),
      h: Math.round(e.getBoundingClientRect().height),
      weight: cs(e, "font-weight"),
      bg: cs(e, "background-color"),
      color: cs(e, "color"),
      wrapped: e.getBoundingClientRect().height > 44,
    })),
    activeBar: bar ? { width: bar.width, height: bar.height, bg: bar.backgroundColor, opacity: bar.opacity } : null,
    idleColor: cs(idle, "color"),
    scrollOverflowY: cs(scroll, "overflow-y"),
    scrollClips: scroll ? scroll.scrollHeight > scroll.clientHeight + 1 : null,
    footerInsideNav: footRect ? Math.round(navRect.bottom - footRect.bottom) : null,
    footerText: footer ? footer.textContent.replace(/\\s+/g, " ").trim().slice(0, 60) : null,
    toggleAria: q(".c2-side__toggle")?.getAttribute("aria-label"),
    toggleExpanded: q(".c2-side__toggle")?.getAttribute("aria-expanded"),
    toggle: (() => {
      const t = q(".c2-side__toggle");
      if (!t) return null;
      const r = t.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      return {
        w: Math.round(r.width),
        h: Math.round(r.height),
        // Distance of the handle's centre from the navbar's right edge (the
        // divider) — the ±1px "centred on the seam" success criterion (1.459) —
        // and from its vertical centre.
        dxEdge: Math.round(cx - navRect.right),
        dy: Math.round(cy - (navRect.top + navRect.height / 2)),
        bg: cs(t, "background-color"),
        radius: cs(t, "border-radius"),
        hasBorder: cs(t, "border-width") !== "0px",
        hasShadow: cs(t, "box-shadow") !== "none",
        // Does the disc's centre land on top of a nav row? (expected true only
        // on the short-window shot — the accepted float-over-rows trade-off)
        coversRow: [...nav.querySelectorAll(".c2-side-item")].some((e) => {
          const b = e.getBoundingClientRect();
          return cx > b.left && cx < b.right && cy > b.top && cy < b.bottom;
        }),
      };
    })(),
    footerNavPresent: !!document.querySelector(".app-shell-root > footer"),
    footerTransform: getComputedStyle(document.querySelector(".app-shell-root > footer")).transform,
    headerUserMenu: !!document.querySelector("header [aria-label='Profile']"),
    mq640: window.matchMedia("(min-width: 40em)").matches,
    innerWidth: window.innerWidth,
    accountRow: !!nav.querySelector(".c2-side-account"),
    railClass: nav.querySelector(".c2-side")?.className ?? null,
  };
})()`;

(async () => {
  const version = await getJson(`http://127.0.0.1:${PORT}/json/version`);
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener("open", res, { once: true });
    ws.addEventListener("error", rej, { once: true });
  });
  const cdp = new Cdp(ws);

  const consoleErrors = [];
  cdp.on((msg) => {
    if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
      consoleErrors.push(
        msg.params.args.map((a) => a.description ?? a.value ?? a.type).join(" ").slice(0, 300),
      );
    }
    if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error") {
      consoleErrors.push(`[${msg.params.entry.source}] ${msg.params.entry.text}`.slice(0, 300));
    }
  });

  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });

  await cdp.send("Page.enable", {}, sessionId);
  await cdp.send("Runtime.enable", {}, sessionId);
  await cdp.send("Log.enable", {}, sessionId);
  await cdp.send("Network.enable", {}, sessionId);
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true }, sessionId);
  // The app is a PWA (Serwist): the service worker serves the precached shell
  // and document cache, so every fresh edit would otherwise look "stale".
  await cdp.send("Network.setBypassServiceWorker", { bypass: true }, sessionId);

  for (const pair of session.cookies) {
    const idx = pair.indexOf("=");
    await cdp.send(
      "Network.setCookie",
      { name: pair.slice(0, idx), value: pair.slice(idx + 1), domain: "localhost", path: "/" },
      sessionId,
    );
  }

  const waitHydrated = async (expr, timeoutMs = 25000) => {
    const start = Date.now();
    for (;;) {
      const r = await cdp.send("Runtime.evaluate", { expression: expr, returnByValue: true }, sessionId);
      if (r.result?.value) return true;
      if (Date.now() - start > timeoutMs) return false;
      await sleep(500);
    }
  };

  // Read the app's own UI-state cookie once (from the app origin) so each shot
  // can force its remembered rail state instead of inheriting whatever the
  // previous shot's auto-collapse wrote.
  await cdp.send("Page.navigate", { url: `${BASE}/dashboard` }, sessionId);
  await sleep(3000);
  const cookieProbe = await cdp.send("Runtime.evaluate", { expression: "document.cookie", returnByValue: true }, sessionId);
  const cookieMatch = /(?:^|;\s*)cloudy2\.ui=([^;]*)/.exec(cookieProbe.result.value ?? "");
  const baseUi = cookieMatch ? decodeURIComponent(cookieMatch[1]) : '{"v":[3,7],"sidebarCollapsed":false}';

  const report = { sessionUser: session.name, shots: [], consoleErrors: [] };

  for (const shot of shots) {
    // Reset the document so each shot is a cold load at the target viewport
    // (re-navigating in place can leave the previous width's media state).
    await cdp.send("Page.navigate", { url: "about:blank" }, sessionId);
    await sleep(400);

    // Force the intended rail state by driving the sidebar's own toggle (the
    // remembered cookie is rewritten on mount, so setting it out of band races).
    const forceRail = async () => {
      if (typeof shot.collapsed !== "boolean") return;
      const isRail = await cdp.send(
        "Runtime.evaluate",
        { expression: `!!document.querySelector('.c2-side--rail')`, returnByValue: true },
        sessionId,
      );
      if (!!isRail.result.value !== shot.collapsed) {
        await cdp.send(
          "Runtime.evaluate",
          { expression: `document.querySelector('.c2-side__toggle')?.click()`, returnByValue: true },
          sessionId,
        );
        await sleep(700);
      }
    };

    await cdp.send(
      "Emulation.setDeviceMetricsOverride",
      { width: shot.w, height: shot.h, deviceScaleFactor: 1, mobile: !!shot.mobile },
      sessionId,
    );
    await cdp.send(
      "Emulation.setEmulatedMedia",
      {
        features: [
          { name: "prefers-color-scheme", value: shot.scheme },
          { name: "prefers-reduced-motion", value: "no-preference" },
        ],
      },
      sessionId,
    );
    await cdp.send("Page.navigate", { url: BASE + shot.url }, sessionId);
    // A dev-mode route can take seconds to compile on a cold hit: wait for the
    // shell to be *hydrated* (the account row only exists once the client's
    // matchMedia says desktop), not just for the HTML to have arrived.
    await sleep(1200);
    const hydrated = await waitHydrated(
      shot.mobile
        ? `(() => { const f = document.querySelector('.app-shell-root > footer'); return !!f && getComputedStyle(f).transform === 'none'; })()`
        : `!!document.querySelector('.c2-side-account')`,
    );

    await forceRail();
    // Let the grid finish its first load: the sidebar can hydrate before the
    // dashboard's data lands, and a skeleton grid is not evidence of anything.
    await sleep(2500);

    if (shot.act === "account") {
      await cdp.send(
        "Runtime.evaluate",
        { expression: `document.querySelector('.c2-side-account')?.click()` },
        sessionId,
      );
      await sleep(900);
    }
    if (shot.act === "tab5") {
      for (let i = 0; i < 5; i++) {
        await cdp.send(
          "Input.dispatchKeyEvent",
          { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 },
          sessionId,
        );
        await cdp.send(
          "Input.dispatchKeyEvent",
          { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 },
          sessionId,
        );
        await sleep(120);
      }
      await sleep(400);
    }

    const facts = await cdp.send("Runtime.evaluate", { expression: FACTS, returnByValue: true }, sessionId);
    const shot2 = await cdp.send("Page.captureScreenshot", { format: "png" }, sessionId);
    const file = path.join(OUT, `${shot.name}.png`);
    fs.writeFileSync(file, Buffer.from(shot2.data, "base64"));
    report.shots.push({ name: shot.name, hydrated, facts: facts.result?.value ?? null });
  }

  report.consoleErrors = [...new Set(consoleErrors)];
  fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2).slice(0, 6000));
  ws.close();
  process.exit(0);
})().catch((err) => {
  console.error("FAILED", err);
  process.exit(1);
});
