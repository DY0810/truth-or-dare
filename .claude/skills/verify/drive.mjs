// Drives index.html in headless Chrome through the DevTools protocol, with Supabase faked. See SKILL.md.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";
import {pathToFileURL} from "node:url";

const out = resolve(process.argv[2] ?? join(tmpdir(), "td-shots"));
mkdirSync(out, {recursive: true});
const page = pathToFileURL(resolve(import.meta.dirname, "../../../index.html")).href;
const chrome = [process.env.CHROME, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/chromium"].find(p => p && existsSync(p));
assert(chrome, "Chrome not found: set CHROME to its path");

const profile = mkdtempSync(join(tmpdir(), "td-chrome-"));
const proc = spawn(chrome, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`,
  "--no-first-run", ...(process.getuid?.() === 0 ? ["--no-sandbox"] : []), "about:blank"],
  {stdio: ["ignore", "ignore", "pipe"]});
const sleep = ms => new Promise(r => setTimeout(r, ms));
let step = "start Chrome", failed = false;

try {
  const port = await new Promise((ok, no) => {
    let log = "";
    proc.stderr.on("data", d => { const m = (log += d).match(/ws:\/\/[^:]+:(\d+)/); if (m) ok(m[1]); });
    proc.on("exit", () => no(new Error("Chrome quit: " + log.slice(-300))));
    setTimeout(() => no(new Error("Chrome didn't start in 15 s")), 15000).unref();
  });
  const tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === "page");
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let n = 0;
  const waiting = new Map(), errors = [], deck = new Map();
  const send = (method, params = {}) => new Promise((ok, no) => {
    waiting.set(++n, [ok, no]);
    ws.send(JSON.stringify({id: n, method, params}));
  });
  ws.onmessage = ({data}) => {
    const {id, method, params, result, error} = JSON.parse(data);
    if (id) { const [ok, no] = waiting.get(id); waiting.delete(id); return error ? no(new Error(error.message)) : ok(result); }
    if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    if (method === "Page.javascriptDialogOpening") {
      if (params.type === "alert") errors.push("alert: " + params.message);
      send("Page.handleJavaScriptDialog", {accept: true});
    }
    if (method === "Fetch.requestPaused") supabase(params);
  };
  // The fake shared deck: what PostgREST does for the four calls the page makes.
  function supabase({requestId, request: {method, url, postData}}) {
    const id = new URL(url).searchParams.get("id")?.replace(/^eq\./, ""), body = postData && JSON.parse(postData);
    if (method === "POST") for (const row of body) deck.set(row.id, {...row});
    if (method === "PATCH") Object.assign(deck.get(id) ?? {}, body);
    if (method === "DELETE") deck.delete(id);
    send("Fetch.fulfillRequest", {requestId, responseCode: 200, responseHeaders: [
      {name: "Access-Control-Allow-Origin", value: "*"}, {name: "Access-Control-Allow-Headers", value: "*"},
      {name: "Access-Control-Allow-Methods", value: "*"}, {name: "Content-Type", value: "application/json"}],
      body: Buffer.from(method === "GET" ? JSON.stringify([...deck.values()]) : "").toString("base64")});
  }
  const js = async expression => {
    const r = await send("Runtime.evaluate", {expression, awaitPromise: true, returnByValue: true});
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const click = sel => js(`document.querySelector(${JSON.stringify(sel)}).click()`);
  const until = async (expression, ms = 8000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (await js(expression)) return;
    throw new Error("never became true: " + expression);
  };
  let shots = 0;
  const shot = async name => writeFileSync(join(out, `${++shots}-${name}.png`),
    Buffer.from((await send("Page.captureScreenshot")).data, "base64"));
  const inDeck = text => [...deck.values()].find(r => r.text === text);

  for (const domain of ["Page", "Runtime"]) await send(domain + ".enable");
  await send("Fetch.enable", {patterns: [{urlPattern: "*supabase.co*"}]});
  await send("Emulation.setDeviceMetricsOverride", {width: 390, height: 844, deviceScaleFactor: 2, mobile: true});

  step = "open the page";
  await send("Page.navigate", {url: page});
  await until(`document.readyState === "complete" && document.querySelectorAll("#wheel path").length > 1`);
  for (let i = 0; i < 50 && !deck.size; i++) await sleep(100);
  assert(deck.size > 50, "the first sync didn't upload the built-in deck");
  await shot("truth");

  step = "spin";
  await click("#go");
  await until(`document.getElementById("result").classList.contains("tagged")`);
  const spun = await js(`document.getElementById("resultText").textContent`);
  assert.equal(inDeck(spun)?.cat, "truth", `"${spun}" isn't a truth from the deck`);
  await shot("result");

  step = "archive from the result card";
  await click("#resultArch");
  await sleep(300);
  assert.equal(inDeck(spun).archived, true);

  step = "switch to Dare";
  await click('.toggle [data-cat="dare"]');
  assert(await js(`document.getElementById("go").classList.contains("dare")`));
  await shot("dare");

  step = "add two questions";
  await click("#btnAdd");
  await click('.pick[data-cat="dare"]');
  await js(`document.getElementById("addText").value = "Verify one <b>bold</b>\\nVerify two"`);
  await shot("add");
  await click("#addSave");
  await sleep(300);
  assert.equal(inDeck("Verify one <b>bold</b>")?.cat, "dare");
  assert(inDeck("Verify two"));

  step = "archive, restore and delete in the list";
  await click("#btnOrg");
  await click('[data-orgcat="dare"]');
  const {id} = inDeck("Verify one <b>bold</b>");
  assert(await js(`document.getElementById("orgList").textContent.includes("Verify one <b>bold</b>")`), "HTML in a question isn't shown as text");
  await shot("list");
  await click(`[data-arch="${id}"]`);
  await click("#viewToggle");
  await shot("archived");
  await click(`[data-rest="${id}"]`);
  await sleep(200);
  assert.equal(deck.get(id).archived, false);
  await click("#viewToggle");
  await click(`[data-arch="${id}"]`);
  await click("#viewToggle");
  await click(`[data-delete="${id}"]`);
  await sleep(200);
  assert(!deck.has(id));

  step = "see someone else's question";
  deck.set("u1-0", {id: "u1-0", cat: "dare", text: "From another phone", archived: false});
  await until(`document.getElementById("orgList") && localStorage.getItem("td-questions-v1").includes("From another phone")`);

  step = "finish without page errors";
  assert.deepEqual(errors, []);
  console.log(`All steps passed. Screenshots: ${out}`);
} catch (e) {
  failed = true;
  console.error(`Failed at "${step}": ${e.message}`);
} finally {
  proc.removeAllListeners("exit");
  const gone = new Promise(r => proc.once("exit", r));
  proc.kill();
  await Promise.race([gone, sleep(3000)]);
  await sleep(500); // its helper processes write for a moment longer
  try { rmSync(profile, {recursive: true, force: true}); } catch {} // the system clears its temp folder anyway
}
process.exit(failed ? 1 : 0);
