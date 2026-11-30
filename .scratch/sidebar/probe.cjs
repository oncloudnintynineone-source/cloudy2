const fs = require("node:fs");
const http = require("node:http");
const PORT = 9223;
const BASE = "http://localhost:3000";
const SESSION = process.argv[2];
const session = JSON.parse(fs.readFileSync(SESSION, "utf8").replace(/^\uFEFF/, ""));

const getJson = (url) =>
  new Promise((res, rej) =>
    http.get(url, (r) => {
      let b = "";
      r.on("data", (c) => (b += c));
      r.on("end", () => res(JSON.parse(b)));
    }).on("error", rej),
  );
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 1;
    this.p = new Map();
    this.ws.addEventListener("message", (e) => {
      const m = JSON.parse(e.data);
      if (m.id && this.p.has(m.id)) {
        const { res, rej } = this.p.get(m.id);
        this.p.delete(m.id);
        m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
      }
    });
  }
  send(method, params = {}, sessionId) {
    const id = this.id++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    this.ws.send(JSON.stringify(payload));
    return new Promise((res, rej) => this.p.set(id, { res, rej }));
  }
}

const EXPR = `(() => {
  const nav = document.querySelector(".app-shell-root > nav");
  const cs = getComputedStyle(nav);
  return {
    innerWidth: window.innerWidth,
    clientWidth: document.documentElement.clientWidth,
    devicePixelRatio: window.devicePixelRatio,
    rootFontSize: getComputedStyle(document.documentElement).fontSize,
    mq640: window.matchMedia("(min-width: 40em)").matches,
    mq800: window.matchMedia("(min-width: 50em)").matches,
    navPosition: cs.position,
    navTransform: cs.transform,
    navWidth: cs.width,
    footerDisplay: getComputedStyle(document.querySelector(".app-shell-root > footer")).display,
    footerTransform: getComputedStyle(document.querySelector(".app-shell-root > footer")).transform,
    accountRow: !!nav.querySelector(".c2-side-account"),
    cookie: document.cookie,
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
  for (const pair of session.cookies) {
    const i = pair.indexOf("=");
    await cdp.send("Network.setCookie", { name: pair.slice(0, i), value: pair.slice(i + 1), domain: "localhost", path: "/" }, sessionId);
  }
  for (const width of [1280, 800, 700, 640, 390]) {
    await cdp.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
    await cdp.send("Page.navigate", { url: `${BASE}/dashboard` }, sessionId);
    await sleep(3500);
    const out = await cdp.send("Runtime.evaluate", { expression: EXPR, returnByValue: true }, sessionId);
    console.log(width, JSON.stringify(out.result.value));
  }
  ws.close();
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
