// One headless Chrome, used by print.js
const CHROME = Deno.env.get("CHROME") || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
export const PAGE = new URL("index.html", import.meta.url).href;
export async function start() {
  const profile = await Deno.makeTempDir({prefix: "pay-prove-cut-"});
  const chrome = new Deno.Command(CHROME, {args: ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], stderr: "piped", stdout: "null"}).spawn();
  let log = "", address;
  const reader = chrome.stderr.pipeThrough(new TextDecoderStream()).getReader();
  while (!(address = log.match(/ws:\/\/\S+/)?.[0])) { const {value, done} = await reader.read(); if (done) throw new Error("Chrome did not start"); log += value; }
  const ws = new WebSocket(address), waiting = new Map(), errors = [], requests = []; let id = 0;
  await new Promise(r => ws.onopen = r);
  ws.onmessage = e => { const m = JSON.parse(e.data);
    if (m.method === "Network.requestWillBeSent") requests.push(m.params.request.url);
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (waiting.has(m.id)) { const [ok, bad] = waiting.get(m.id); waiting.delete(m.id); m.error ? bad(new Error(m.error.message)) : ok(m.result); } };
  const send = (method, params = {}, sessionId) => new Promise((ok, bad) => { waiting.set(++id, [ok, bad]); const mine = id, late = setTimeout(() => { if (waiting.delete(mine)) bad(new Error(`${method} had no answer in 20 seconds: ${JSON.stringify(params).slice(0, 200)}`)); }, 20000); Deno.unrefTimer(late); ws.send(JSON.stringify({id, method, params, sessionId})); });
  const run = async (page, expression) => { const {result, exceptionDetails} = await send("Runtime.evaluate", {expression, returnByValue: true, awaitPromise: true}, page);
    if (exceptionDetails) throw new Error([...errors, exceptionDetails.exception?.description ?? exceptionDetails.text].join("\n")); return result.value; };
  async function open(width, height, screen = "", touch = false) {
    const {targetId} = await send("Target.createTarget", {url: "about:blank"}), {sessionId} = await send("Target.attachToTarget", {targetId, flatten: true});
    await send("Runtime.enable", {}, sessionId); await send("Network.enable", {}, sessionId); await send("Page.enable", {}, sessionId); await send("Emulation.setFocusEmulationEnabled", {enabled: true}, sessionId);
    await send("Emulation.setDeviceMetricsOverride", {width, height, deviceScaleFactor: 1, mobile: false}, sessionId);
    await send("Page.navigate", {url: PAGE + (screen ? `#${screen}` : "")}, sessionId);
    if (touch) await send("Emulation.setTouchEmulationEnabled", {enabled: true, maxTouchPoints: 5}, sessionId);
    for (let i = 0; i < 100 && !await run(sessionId, `document.readyState === "complete" && document.fonts.status === "loaded" && !!document.querySelector("#bars .row, #story-plot svg")`).catch(() => false); i++) await new Promise(r => setTimeout(r, 60));
    await run(sessionId, HELP);
    return sessionId;
  }
  const shot = async (page, file) => { const {data} = await send("Page.captureScreenshot", {format: "png", captureBeyondViewport: true}, page); await Deno.writeFile(file, Uint8Array.from(atob(data), c => c.charCodeAt(0))); };
  const key = async (page, name, shift = false) => { for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", {type, key: name, code: name, modifiers: shift ? 8 : 0, windowsVirtualKeyCode: {Tab: 9, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Enter: 13, End: 35, Home: 36}[name], ...(name === "Enter" && type === "keyDown" ? {text: "\r"} : {})}, page); };
  const mouse = (page, type, x, y) => send("Input.dispatchMouseEvent", {type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1}, page);
  const stop = async () => { ws.close(); chrome.kill(); await chrome.status; await reader.cancel().catch(() => {}); await Deno.remove(profile, {recursive: true}).catch(() => {}); };
  return {open, run, send, shot, key, mouse, stop, errors, requests};
}
const HELP = `window.el = id => document.getElementById(id);
  window.type = (id, v) => { el(id).focus(); el(id).value = v; el(id).dispatchEvent(new Event("input", {bubbles: true})); el(id).blur(); return new Promise(r => setTimeout(r, 5)); };
  window.pick = (id, v) => { el(id).value = v; el(id).dispatchEvent(new Event("change", {bubbles: true})); };
  window.tap = id => el(id).click();
  window.own = async (f, route, t) => { pick("plant", "own"); await type("figure", f); pick("route", route); await type("tonnes", t); };
  window.cutOf = async (a, c, o, r = "same") => { tap("add-cut"); await type("cut-amount", a); await type("cut-cost", c); if (o) await type("output", o); pick("cut-route", r); };1`;
