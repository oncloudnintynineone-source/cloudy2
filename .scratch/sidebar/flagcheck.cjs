// Proves the desktopChrome flag reaches the calendar on the path a user takes:
// flip it in Settings, then click Calendar in the sidebar (client-side nav, so
// the dashboard mounts with whatever the device-local snapshot knows).
const fs = require("node:fs");
const http = require("node:http");
const PORT = 9223;
const SESSION = process.argv[2];
const session = JSON.parse(fs.readFileSync(SESSION, "utf8").replace(/^\uFEFF/, ""));
const getJson = (url) =>
  new Promise((res, rej) =>
    http.get(url, (r) => { let b = ""; r.on("data", (c) => (b += c)); r.on("end", () => res(JSON.parse(b))); }).on("error", rej),
  );
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Cdp {
  constructor(ws) {
    this.ws = ws; this.id = 1; this.p = new Map();
    this.ws.addEventListener("message", (e) => {
      const m = JSON.parse(e.data);
      if (m.id && this.p.has(m.id)) { const { res, rej } = this.p.get(m.id); this.p.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
    });
  }
  send(method, params = {}, sessionId) {
    const id = this.id++; const o = { id, method, params }; if (sessionId) o.sessionId = sessionId;
    this.ws.send(JSON.stringify(o));
    return new Promise((res, rej) => this.p.set(id, { res, rej }));
  }
}

const SHAPE = `JSON.stringify({
  compact: !!document.querySelector('.c2-compact-cluster'),
  rail: !!document.querySelector('.c2-rail-row'),
  rowWidth: (document.querySelector('.c2-compact-cluster') || document.querySelector('.c2-rail-row'))?.getBoundingClientRect().width ?? null,
  path: location.pathname,
})`;

const evaluate = async (cdp, sid, expression) => {
  const out = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sid);
  if (out.exceptionDetails) throw new Error(String(out.exceptionDetails.exception?.description ?? out.exceptionDetails));
  return out.result.value;
};

/** Pick a segment, save, then walk to the calendar through the sidebar. */
async function flip(cdp, sid, label) {
  await evaluate(cdp, sid, `document.querySelector('.c2-side__toggle') && document.querySelector('.c2-side--rail') ? (document.querySelector('.c2-side__toggle').click(), 'expanded') : 'already'`);
  await sleep(600);
  const segmented = await evaluate(
    cdp,
    sid,
    `(() => {
      const el = [...document.querySelectorAll('.mantine-SegmentedControl-label')].find((n) => n.textContent.trim() === ${JSON.stringify(label)});
      if (!el) return 'no-label';
      el.click();
      return 'picked:' + el.textContent.trim();
    })()`,
  );
  await sleep(300);
  const saved = await evaluate(
    cdp,
    sid,
    `(() => {
      const b = [...document.querySelectorAll('button')].find((n) => n.textContent.trim() === 'Save');
      if (!b) return 'no-save';
      b.click();
      return 'saved';
    })()`,
  );
  await sleep(3000);
  // Sidebar → Calendar: a client-side navigation, the same path a user takes.
  const walked = await evaluate(
    cdp,
    sid,
    `(() => {
      const link = [...document.querySelectorAll('.c2-side-item')].find((n) => n.getAttribute('aria-label') === 'Calendar');
      if (!link) return 'no-calendar-link';
      link.click();
      return 'clicked-calendar';
    })()`,
  );
  await sleep(7000);
  return { segmented, saved, walked };
}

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

  for (const label of ["Single-row rail", "Compact navigator"]) {
    await cdp.send("Page.navigate", { url: "http://localhost:3000/settings/feature-flags" }, sessionId);
    await sleep(6000);
    const steps = await flip(cdp, sessionId, label);
    const shape = await evaluate(cdp, sessionId, SHAPE);
    console.log(label + " -> " + JSON.stringify(steps) + " " + shape);
  }
  ws.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
