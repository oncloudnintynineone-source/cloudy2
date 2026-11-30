const fs = require("node:fs");
const http = require("node:http");
const PORT = 9223;
const SESSION = process.argv[2];
const URL_ = process.argv[3] ?? "http://localhost:3000/dashboard";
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
    const id = this.id++; const payload = { id, method, params }; if (sessionId) payload.sessionId = sessionId;
    this.ws.send(JSON.stringify(payload));
    return new Promise((res, rej) => this.p.set(id, { res, rej }));
  }
}
(async () => {
  const v = await getJson(`http://127.0.0.1:${PORT}/json/version`);
  const ws = new WebSocket(v.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  const cdp = new Cdp(ws);
  const errors = [];
  cdp.fns.push((m) => {
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") {
      errors.push(m.params.args.map((a) => a.description ?? a.value ?? a.type).join(" | "));
    }
    if (m.method === "Log.entryAdded" && m.params.entry.level === "error") errors.push(`[${m.params.entry.source}] ${m.params.entry.text}`);
  });
  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  await cdp.send("Page.enable", {}, sessionId);
  await cdp.send("Runtime.enable", {}, sessionId);
  await cdp.send("Log.enable", {}, sessionId);
  await cdp.send("Network.enable", {}, sessionId);
  for (const pair of session.cookies) {
    const i = pair.indexOf("=");
    await cdp.send("Network.setCookie", { name: pair.slice(0, i), value: pair.slice(i + 1), domain: "localhost", path: "/" }, sessionId);
  }
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
  await cdp.send("Page.navigate", { url: URL_ }, sessionId);
  await sleep(6000);
  fs.writeFileSync(".scratch/sidebar/console.txt", errors.join("\n\n=====\n\n"));
  console.log("ERRORS:", errors.length);
  errors.forEach((e, i) => console.log(`--- ${i} ---\n${e.slice(0, 2500)}`));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
