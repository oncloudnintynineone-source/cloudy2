const fs = require("node:fs");
const http = require("node:http");
const PORT = 9223;
const SESSION = process.argv[2];
const SCHEME = process.argv[3] ?? "dark";
const OUT = process.argv[4] ?? ".scratch/sidebar/rail-zoom.png";
const session = JSON.parse(fs.readFileSync(SESSION, "utf8").replace(/^\uFEFF/, ""));
const getJson = (url) => new Promise((res, rej) => http.get(url, (r) => { let b = ""; r.on("data", (c) => (b += c)); r.on("end", () => res(JSON.parse(b))); }).on("error", rej));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class Cdp {
  constructor(ws) { this.ws = ws; this.id = 1; this.p = new Map(); this.ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && this.p.has(m.id)) { const { res, rej } = this.p.get(m.id); this.p.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); } }); }
  send(method, params = {}, sessionId) { const id = this.id++; const payload = { id, method, params }; if (sessionId) payload.sessionId = sessionId; this.ws.send(JSON.stringify(payload)); return new Promise((res, rej) => this.p.set(id, { res, rej })); }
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
  for (const pair of session.cookies) { const i = pair.indexOf("="); await cdp.send("Network.setCookie", { name: pair.slice(0, i), value: pair.slice(i + 1), domain: "localhost", path: "/" }, sessionId); }
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 700, height: 900, deviceScaleFactor: 2, mobile: false }, sessionId);
  await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: SCHEME }] }, sessionId);
  await cdp.send("Page.navigate", { url: "http://localhost:3000/dashboard" }, sessionId);
  await sleep(7000);
  const rail = await cdp.send("Runtime.evaluate", { expression: `!!document.querySelector('.c2-side--rail')`, returnByValue: true }, sessionId);
  if (!rail.result.value) {
    await cdp.send("Runtime.evaluate", { expression: `document.querySelector('.c2-side__toggle')?.click()`, returnByValue: true }, sessionId);
    await sleep(1200);
  }
  const shot = await cdp.send("Page.captureScreenshot", {
    format: "png",
    clip: { x: 0, y: 75, width: 90, height: 300, scale: 2 },
    captureBeyondViewport: false,
  }, sessionId);
  fs.writeFileSync(OUT, Buffer.from(shot.data, "base64"));
  console.log("wrote " + OUT + " (" + SCHEME + ")");
  ws.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
