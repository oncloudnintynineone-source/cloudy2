const fs = require("node:fs");
const http = require("node:http");
const PORT = 9223;
const SESSION = process.argv[2];
const SCHEME = process.argv[3] ?? "light";
const session = JSON.parse(fs.readFileSync(SESSION, "utf8").replace(/^\uFEFF/, ""));
const getJson = (url) => new Promise((res, rej) => http.get(url, (r) => { let b = ""; r.on("data", (c) => (b += c)); r.on("end", () => res(JSON.parse(b))); }).on("error", rej));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class Cdp {
  constructor(ws) { this.ws = ws; this.id = 1; this.p = new Map(); this.ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && this.p.has(m.id)) { const { res, rej } = this.p.get(m.id); this.p.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); } }); }
  send(method, params = {}, sessionId) { const id = this.id++; const payload = { id, method, params }; if (sessionId) payload.sessionId = sessionId; this.ws.send(JSON.stringify(payload)); return new Promise((res, rej) => this.p.set(id, { res, rej })); }
}
const EXPR = `(() => {
  const parse = (c) => { const m = c.match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const p = m[1].split(/[,\\s/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] === undefined ? 1 : p[3] }; };
  const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  const blend = (top, bottom) => ({ r: top.r * top.a + bottom.r * (1 - top.a), g: top.g * top.a + bottom.g * (1 - top.a), b: top.b * top.a + bottom.b * (1 - top.a), a: 1 });
  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); const hi = Math.max(l1, l2), lo = Math.min(l1, l2); return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100; };
  const bgOf = (el) => {
    let node = el, acc = null;
    while (node && node !== document.documentElement) {
      const c = parse(getComputedStyle(node).backgroundColor);
      if (c && c.a > 0) acc = acc ? blend(acc, c) : c;
      if (acc && acc.a >= 1) break;
      node = node.parentElement;
    }
    const root = parse(getComputedStyle(document.body).backgroundColor) ?? { r: 255, g: 255, b: 255, a: 1 };
    return acc ? blend({ ...acc, a: acc.a } , root) : root;
  };
  const out = {};
  const sample = (name, el) => {
    if (!el) { out[name] = null; return; }
    const cs = getComputedStyle(el);
    const fg = parse(cs.color);
    const bg = bgOf(el);
    out[name] = { color: cs.color, bg: 'rgb(' + Math.round(bg.r) + ', ' + Math.round(bg.g) + ', ' + Math.round(bg.b) + ')', ratio: ratio(fg, bg), weight: cs.fontWeight };
  };
  sample('rowActive', document.querySelector('.c2-side-item--active'));
  sample('rowIdle', document.querySelector('.c2-side-item:not(.c2-side-item--active)'));
  sample('groupLabel', document.querySelector('.c2-side__group-label'));
  sample('accountName', document.querySelector('.c2-side-account__name'));
  sample('accountRole', document.querySelector('.c2-side-account__role'));
  const bar = document.querySelector('.c2-side-item--active');
  if (bar) { const s = getComputedStyle(bar, '::before'); out.accentBar = { bg: s.backgroundColor, w: s.width, h: s.height }; out.activeFill = getComputedStyle(bar).backgroundColor; }
  return out;
})()`;
(async () => {
  const v = await getJson(`http://127.0.0.1:${PORT}/json/version`);
  const ws = new WebSocket(v.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  const cdp = new Cdp(ws);
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  await cdp.send("Page.enable", {}, sessionId);
  await cdp.send("Runtime.enable", {}, sessionId);
  await cdp.send("Network.enable", {}, sessionId);
  await cdp.send("Network.setBypassServiceWorker", { bypass: true }, sessionId);
  for (const pair of session.cookies) { const i = pair.indexOf("="); await cdp.send("Network.setCookie", { name: pair.slice(0, i), value: pair.slice(i + 1), domain: "localhost", path: "/" }, sessionId); }
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
  await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: SCHEME }] }, sessionId);
  await cdp.send("Page.navigate", { url: "http://localhost:3000/dashboard" }, sessionId);
  await sleep(7000);
  const rail = await cdp.send("Runtime.evaluate", { expression: `!!document.querySelector('.c2-side--rail')`, returnByValue: true }, sessionId);
  if (rail.result.value) {
    await cdp.send("Runtime.evaluate", { expression: `document.querySelector('.c2-side__toggle')?.click()`, returnByValue: true }, sessionId);
    await sleep(1200);
  }
  const out = await cdp.send("Runtime.evaluate", { expression: EXPR, returnByValue: true }, sessionId);
  console.log(SCHEME + " " + JSON.stringify(out.result.value, null, 1));
  ws.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
