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
  const hits = [];
  for (const sheet of document.styleSheets) {
    let rules;
    try { rules = sheet.cssRules; } catch { continue; }
    for (const r of rules) {
      if (r.selectorText && /c2-side-(brand__mark|search__kbd)/.test(r.selectorText)) {
        hits.push((sheet.href ? sheet.href.split('/').pop() : 'inline') + ' :: ' + r.cssText);
      }
    }
  }
  const mark = document.querySelector('.c2-side-brand__mark');
  if (!mark) return { missing: true, hits };
  const cs = getComputedStyle(mark);
  return {
    hits,
    rect: [Math.round(mark.getBoundingClientRect().width), Math.round(mark.getBoundingClientRect().height)],
    width: cs.width,
    height: cs.height,
    kbdText: document.querySelector('.c2-side-search__kbd')?.textContent,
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
  await cdp.send("Network.enable", {}, sessionId);
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true }, sessionId);
  // The app is a PWA (Serwist): without this the service worker serves the
  // precached shell + document cache and every edit looks "stale".
  await cdp.send("Network.setBypassServiceWorker", { bypass: true }, sessionId);
  for (const pair of session.cookies) { const i = pair.indexOf("="); await cdp.send("Network.setCookie", { name: pair.slice(0, i), value: pair.slice(i + 1), domain: "localhost", path: "/" }, sessionId); }
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
  await cdp.send("Page.navigate", { url: "http://localhost:3000/dashboard" }, sessionId);
  await sleep(6000);
  const out = await cdp.send("Runtime.evaluate", { expression: EXPR, returnByValue: true }, sessionId);
  console.log(JSON.stringify(out.result.value, null, 2));
  ws.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
