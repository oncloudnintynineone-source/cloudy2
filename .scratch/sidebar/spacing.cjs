const fs = require("node:fs");
const http = require("node:http");
const PORT = 9223;
const SESSION = process.argv[2];
const session = JSON.parse(fs.readFileSync(SESSION, "utf8").replace(/^\uFEFF/, ""));
const getJson = (url) => new Promise((res, rej) => http.get(url, (r) => { let b = ""; r.on("data", (c) => (b += c)); r.on("end", () => res(JSON.parse(b))); }).on("error", rej));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class Cdp {
  constructor(ws) { this.ws = ws; this.id = 1; this.p = new Map(); this.ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && this.p.has(m.id)) { const { res, rej } = this.p.get(m.id); this.p.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); } }); }
  send(method, params = {}, sessionId) { const id = this.id++; const payload = { id, method, params }; if (sessionId) payload.sessionId = sessionId; this.ws.send(JSON.stringify(payload)); return new Promise((res, rej) => this.p.set(id, { res, rej })); }
}
const EXPR = `(() => {
  const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), h: Math.round(b.height) }; };
  const rows = [...document.querySelectorAll('.c2-side-item')];
  const search = document.querySelector('.c2-side-search');
  const top = document.querySelector('.c2-side__top');
  const scroll = document.querySelector('.c2-side__scroll');
  const brand = document.querySelector('.c2-side-brand');
  const gaps = [];
  for (let i = 1; i < Math.min(rows.length, 4); i++) gaps.push(Math.round(rows[i].getBoundingClientRect().top - rows[i-1].getBoundingClientRect().bottom));
  const cs = getComputedStyle(scroll);
  return {
    brand: r(brand), search: r(search), top: r(top), scroll: r(scroll),
    firstRow: r(rows[0]),
    brandToSearch: search && brand ? Math.round(search.getBoundingClientRect().top - brand.getBoundingClientRect().bottom) : null,
    searchToFirstRow: rows[0] && search ? Math.round(rows[0].getBoundingClientRect().top - search.getBoundingClientRect().bottom) : null,
    topToScroll: scroll && top ? Math.round(scroll.getBoundingClientRect().top - top.getBoundingClientRect().bottom) : null,
    rowGaps: gaps,
    scrollPaddingTop: cs.paddingTop,
    scrollMarginTop: cs.marginTop,
    topGap: getComputedStyle(top).gap,
    rail: !!document.querySelector('.c2-side--rail'),
  };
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
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 700, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
  await cdp.send("Page.navigate", { url: "http://localhost:3000/dashboard" }, sessionId);
  await sleep(6000);
  const rail = await cdp.send("Runtime.evaluate", { expression: `!!document.querySelector('.c2-side--rail')`, returnByValue: true }, sessionId);
  if (!rail.result.value) {
    await cdp.send("Runtime.evaluate", { expression: `document.querySelector('.c2-side__toggle')?.click()`, returnByValue: true }, sessionId);
    await sleep(1200);
  }
  const out = await cdp.send("Runtime.evaluate", { expression: EXPR, returnByValue: true }, sessionId);
  console.log("RAIL " + JSON.stringify(out.result.value, null, 1));
  if (!rail.result.value) {
    await cdp.send("Runtime.evaluate", { expression: `document.querySelector('.c2-side__toggle')?.click()`, returnByValue: true }, sessionId);
    await sleep(1200);
    const out2 = await cdp.send("Runtime.evaluate", { expression: EXPR, returnByValue: true }, sessionId);
    console.log("EXPANDED " + JSON.stringify(out2.result.value, null, 1));
  }
  ws.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
