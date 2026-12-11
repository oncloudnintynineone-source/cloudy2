// Ad-hoc CDP driver (no browser MCP configured): raw Chrome DevTools Protocol over
// the browser WebSocket. Reads a JSON spec, runs each step, writes screenshots and
// prints the evaluated expressions as JSON.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const spec = JSON.parse(readFileSync(process.argv[2], "utf8"));
const version = await (await fetch("http://127.0.0.1:9333/json/version")).json();
const ws = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((ok, bad) => {
  ws.onopen = ok;
  ws.onerror = bad;
});

let id = 0;
const pending = new Map();
const events = [];
ws.onmessage = (e) => {
  const msg = JSON.parse(e.data);
  if (msg.id && pending.has(msg.id)) {
    const { ok, bad } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? bad(new Error(JSON.stringify(msg.error))) : ok(msg.result);
  } else if (msg.method) {
    events.push(msg);
  }
};

function send(method, params = {}, sessionId) {
  const n = ++id;
  const payload = { id: n, method, params };
  if (sessionId) payload.sessionId = sessionId;
  return new Promise((ok, bad) => {
    pending.set(n, { ok, bad });
    ws.send(JSON.stringify(payload));
  });
}
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function waitForLoad(timeoutMs = 45000) {
  const start = Date.now();
  for (;;) {
    if (events.some((e) => e.method === "Page.loadEventFired")) return;
    if (Date.now() - start > timeoutMs) throw new Error("load event timed out");
    await sleep(100);
  }
}

const { targetId } = await send("Target.createTarget", { url: "about:blank" });
const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
await send("Page.enable", {}, sessionId);
await send("Network.enable", {}, sessionId);
// Always measure the dev server's current code, never a precached chunk from an
// earlier run of this profile.
await send("Network.setBypassServiceWorker", { bypass: true }, sessionId);
await send("ServiceWorker.enable", {}, sessionId).catch(() => {});
await send("Runtime.enable", {}, sessionId);
await send("Log.enable", {}, sessionId);

const results = [];
for (const step of spec.steps) {
  events.length = 0;
  if (step.cookie) {
    await send(
      "Network.setCookie",
      { name: "cloudy2.ui", value: step.cookie, url: step.url, path: "/" },
      sessionId,
    );
  } else if (step.clearCookie) {
    await send("Network.deleteCookies", { name: "cloudy2.ui", url: step.url }, sessionId);
  }
  await send(
    "Emulation.setDeviceMetricsOverride",
    {
      width: step.width ?? 390,
      height: step.height ?? 844,
      deviceScaleFactor: step.deviceScaleFactor ?? 2,
      mobile: step.mobile ?? true,
    },
    sessionId,
  );
  if (step.mobile ?? true) {
    await send("Emulation.setTouchEmulationEnabled", { enabled: true }, sessionId);
  }
  if (step.scheme) {
    await send(
      "Emulation.setEmulatedMedia",
      { features: [{ name: "prefers-color-scheme", value: step.scheme }] },
      sessionId,
    );
  }
  if (step.script) {
    await send("Page.addScriptToEvaluateOnNewDocument", { source: step.script }, sessionId);
  }
  await send("Page.navigate", { url: step.url }, sessionId);
  if (step.stopAfterMs) {
    await sleep(step.stopAfterMs);
    await send("Page.stopLoading", {}, sessionId);
    await sleep(step.waitMs ?? 300);
  } else {
    await waitForLoad();
    await sleep(step.waitMs ?? 500);
  }
  if (step.before) {
    for (const js of step.before) {
      await send("Runtime.evaluate", { expression: js }, sessionId);
    }
    await sleep(step.afterScriptMs ?? 400);
  }
  const out = { label: step.label };
  out.consoleErrors = events
    .filter((e) => !e.sessionId || e.sessionId === sessionId)
    .filter(
      (e) =>
        (e.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(e.params.type)) ||
        (e.method === "Log.entryAdded" && e.params.entry.level === "error"),
    )
    .map((e) =>
      e.method === "Log.entryAdded"
        ? `log(${e.params.entry.source}): ${e.params.entry.text}`
        : `${e.params.type}: ${(e.params.args || []).map((a) => a.value ?? a.description ?? a.type).join(" ")}`,
    );
  for (const [name, expr] of Object.entries(step.evaluate ?? {})) {
    const r = await send(
      "Runtime.evaluate",
      { expression: `(() => { ${expr} })()`, returnByValue: true, awaitPromise: true },
      sessionId,
    );
    out[name] = r.exceptionDetails
      ? `ERROR: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`
      : r.result.value;
  }
  if (step.screenshot) {
    const shot = await send(
      "Page.captureScreenshot",
      { format: "png", captureBeyondViewport: step.fullPage ?? false },
      sessionId,
    );
    const file = resolve(process.cwd(), step.screenshot);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, Buffer.from(shot.data, "base64"));
    out.screenshot = step.screenshot;
  }
  results.push(out);
}
await send("Target.closeTarget", { targetId });
ws.close();
console.log(JSON.stringify(results, null, 2));
