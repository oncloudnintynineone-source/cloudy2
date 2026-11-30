// Measures WHERE the one-flip lag comes from: the /api/dashboard/load payload
// the server sends after a flip, versus the row the client renders.
const fs = require("node:fs");
const http = require("node:http");
const PORT = 9223;
const SESSION = process.argv[2];
const WANT = process.argv[3] ?? "Single-row rail";
const session = JSON.parse(fs.readFileSync(SESSION, "utf8").replace(/^\uFEFF/, ""));
const getJson = (url) =>
  new Promise((res, rej) =>
    http.get(url, (r) => { let b = ""; r.on("data", (c) => (b += c)); r.on("end", () => res(JSON.parse(b))); }).on("error", rej),
  );
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Cdp {
  constructor(ws) {
    this.ws = ws; this.id = 1; this.p = new Map(); this.fns = [];
    this.ws.addEventListener("message", (e) => {
      const m = JSON.parse(e.data);
      if (m.id && this.p.has(m.id)) { const { res, rej } = this.p.get(m.id); this.p.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
      else if (m.method) this.fns.forEach((f) => f(m));
    });
  }
  send(method, params = {}, sessionId) {
    const id = this.id++; const o = { id, method, params }; if (sessionId) o.sessionId = sessionId;
    this.ws.send(JSON.stringify(o));
    return new Promise((res, rej) => this.p.set(id, { res, rej }));
  }
}

const evaluate = async (cdp, sid, expression) => {
  const out = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sid);
  if (out.exceptionDetails) throw new Error(String(out.exceptionDetails.exception?.description ?? out.exceptionDetails));
  return out.result.value;
};
const SHAPE = `JSON.stringify({ compact: !!document.querySelector('.c2-compact-cluster'), rail: !!document.querySelector('.c2-rail-row') })`;

(async () => {
  const v = await getJson(`http://127.0.0.1:${PORT}/json/version`);
  const ws = new WebSocket(v.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  const cdp = new Cdp(ws);
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  for (const m of ["Page.enable", "Runtime.enable", "Network.enable"]) await cdp.send(m, {}, sessionId);
  await cdp.send("Network.setBypassServiceWorker", { bypass: true }, sessionId);
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true }, sessionId);
  for (const pair of session.cookies) {
    const i = pair.indexOf("=");
    await cdp.send("Network.setCookie", { name: pair.slice(0, i), value: pair.slice(i + 1), domain: "localhost", path: "/" }, sessionId);
  }
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);

  // Capture every dashboard-load response body so we can read the flag the server sent.
  const bodies = [];
  cdp.fns.push(async (m) => {
    if (m.method === "Network.responseReceived" && m.params.response.url.includes("/api/dashboard/load")) {
      bodies.push({ requestId: m.params.requestId, status: m.params.response.status, at: Date.now() });
    }
  });

  await cdp.send("Page.navigate", { url: "http://localhost:3000/settings/feature-flags" }, sessionId);
  await sleep(6000);
  const picked = await evaluate(cdp, sessionId, `(() => { const el = [...document.querySelectorAll('.mantine-SegmentedControl-label')].find((n) => n.textContent.trim() === ${JSON.stringify(WANT)}); if (!el) return 'no-label'; el.click(); return 'ok'; })()`);
  await sleep(300);
  const saved = await evaluate(cdp, sessionId, `(() => { const b = [...document.querySelectorAll('button')].find((n) => n.textContent.trim() === 'Save'); if (!b) return 'no-save'; b.click(); return 'ok'; })()`);
  await sleep(3000);
  const walked = await evaluate(cdp, sessionId, `(() => { const l = [...document.querySelectorAll('.c2-side-item')].find((n) => n.getAttribute('aria-label') === 'Calendar'); if (!l) return 'no-link'; l.click(); return 'ok'; })()`);
  await sleep(7000);
  const shape = await evaluate(cdp, sessionId, SHAPE);

  const payloads = [];
  for (const b of bodies) {
    try {
      const body = await cdp.send("Network.getResponseBody", { requestId: b.requestId }, sessionId);
      const json = JSON.parse(body.body);
      payloads.push({
        status: b.status,
        ok: json.ok,
        desktopChrome: json?.record?.data?.desktopChrome ?? null,
        savedAt: json?.record?.savedAt ?? null,
      });
    } catch (e) {
      payloads.push({ status: b.status, error: String(e).slice(0, 80) });
    }
  }
  console.log(JSON.stringify({ want: WANT, picked, saved, walked, rendered: JSON.parse(shape), loads: payloads }, null, 1));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
