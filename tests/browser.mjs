/* Drives the site in headless Chrome and checks what a user sees.

     node tests/browser.mjs            every group, side by side
     node tests/browser.mjs editor     only the groups named

   It needs Node.js 22 or later, Chrome or Edge, and Internet for the editor and Python (CDN).
   Set CHROME to the browser's path if it is not found, and SITE to an address, e.g.
   http://localhost:8765/, to test the site served there. Otherwise the site is served from this folder on a
   free port, and each group has a browser profile of its own, so your saved code is not touched;
   the clipboard is the computer's own, so do not copy anything during a run.
   The tests use the page only through its elements, never through its scripts' variables. */
import { spawn } from "node:child_process";
import { createReadStream, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const challenge = (slug) => JSON.parse(readFileSync(join(ROOT, "data/challenges", slug + ".json"), "utf8"));

/* ---------- a static server ---------- */
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".ico": "image/x-icon", ".py": "text/plain",
  ".webmanifest": "application/manifest+json" };
const serve = (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^[\\/]+/, "") || "index.html";
  const file = join(ROOT, path);
  if (!file.startsWith(ROOT) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
  createReadStream(file).pipe(res);
};
const server = createServer(serve);
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const SITE = process.env.SITE || `http://127.0.0.1:${server.address().port}/`;

/* ---------- the browser, over the DevTools protocol ---------- */
const CHROME = [process.env.CHROME,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"].find((p) => p && existsSync(p));
if (!CHROME) { console.error("Chrome was not found; set CHROME to its path."); process.exit(2); }
const profile = mkdtempSync(join(tmpdir(), "sandbox-test-"));
const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", "--user-data-dir=" + profile,
  "--no-first-run", "--window-size=1500,850", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const endpoint = await new Promise((resolve, reject) => {
  let log = "";
  chrome.stderr.on("data", (d) => { const m = (log += d).match(/listening on (ws:\S+)/); if (m) resolve(m[1]); });
  chrome.on("exit", () => reject(new Error("Chrome did not start:\n" + log)));
});
const ws = new WebSocket(endpoint);
await new Promise((r) => { ws.onopen = r; });
let lastId = 0;
const waiting = new Map(), listeners = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id) { waiting.get(m.id)(m); waiting.delete(m.id); }
  else if (m.sessionId && listeners.has(m.sessionId)) listeners.get(m.sessionId)(m);
};
const command = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  waiting.set(++lastId, (m) => (m.error ? reject(new Error(method + ": " + m.error.message)) : resolve(m.result)));
  ws.send(JSON.stringify({ id: lastId, method, params, sessionId }));
});

/* A tab in a profile of its own, with what the tests do in it. */
async function openTab(check) {
  const { browserContextId } = await command("Target.createBrowserContext");
  const { targetId } = await command("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await command("Target.attachToTarget", { targetId, flatten: true });
  const cdp = (method, params) => command(method, params, sessionId);
  const errors = [];
  listeners.set(sessionId, (m) => {
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map((a) => a.description || a.value).join(" "));
  });
  await cdp("Page.enable");
  await cdp("Runtime.enable");
  await cdp("Network.enable");
  await cdp("Network.setBlockedURLs", { urls: ["*://accounts.google.com/*", "*://apis.google.com/*"] });   // see google-stub.js
  // the size of a small laptop, also in full screen
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
  const t = {
    errors, cdp, check, browserContextId,
    // Signs in to the pretend Google of google-stub.js; `sheet` false is before a file was chosen.
    async google(sheet = true) {
      await cdp("Page.addScriptToEvaluateOnNewDocument", { source: readFileSync(join(ROOT, "tests/google-stub.js"), "utf8") +
        (sheet ? `;localStorage.setItem("code_spreadsheet_id", "test-file");` : "") });
    },
    async eval(expression) {
      const r = await cdp("Runtime.evaluate", { expression: `(async () => { const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)], shown = (s) => !!$(s) && $(s).getClientRects().length > 0, cm = $(".CodeMirror")?.CodeMirror; return (${expression}); })()`,
        awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(expression + "\n" + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
      return r.result.value;
    },
    async until(expression, ms = 15000) {
      for (const end = Date.now() + ms; Date.now() < end; await sleep(60)) {
        try { if (await t.eval(expression)) return; } catch (e) { if (!/context|navigat/i.test(e.message)) throw e; }
      }
      throw new Error(`still false after ${ms / 1000} s: ${expression}`);
    },
    async open(address) {
      await cdp("Page.navigate", { url: SITE + address });
      await t.until(`location.href.startsWith(${JSON.stringify(SITE)}) && document.readyState === "complete"`);
    },
    async problem(id, title) {
      await t.open(`?page=code-problem&problem=${id}`);
      await t.until(`$("#desc h1")?.textContent === ${JSON.stringify(title)} && !!cm`);
    },
    async mouse(x, y, ...path) {
      const send = (type, [px, py]) => cdp("Input.dispatchMouseEvent", { type, x: px, y: py, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
      await send("mousePressed", [x, y]);
      for (const p of path) await send("mouseMoved", p);
      await send("mouseReleased", path.at(-1) || [x, y]);
    },
    async click(selector) {
      const at = await t.eval(`((r) => [r.x + r.width / 2, r.y + r.height / 2])($(${JSON.stringify(selector)}).getBoundingClientRect())`);
      await t.mouse(...at);
    },
    async key(key, modifiers = 0, code = 0) {
      const text = key === "Enter" && !modifiers ? "\r" : undefined;
      for (const type of ["keyDown", "keyUp"]) await cdp("Input.dispatchKeyEvent", { type, key, modifiers, text: type === "keyDown" ? text : undefined, windowsVirtualKeyCode: code });
    },
    filter: (bar, menu, value) => t.eval(`(() => { const s = $(${JSON.stringify(`${bar} [aria-label="${menu}"]`)}); s.focus(); s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event("change")); return true; })()`),
    choose: (value) => t.eval(`(() => { const s = $("#solutionSelect"); s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event("change")); return true; })()`),
    code: () => t.eval("cm.getValue()"),
    type: (code) => t.eval(`(cm.setValue(${JSON.stringify(code)}), true)`),
    python: () => t.until(`$("#pyStatus").textContent === ""`, 60000),
    async run(button) {
      await t.click(button);
      await t.until(`!!$("#bottom .verdict") && !$("#runBtn").classList.contains("busy")`, 20000);
      return t.eval(`$("#bottom .verdict").textContent + " | " + ($("#bottom .sub")?.textContent || "")`);
    },
    async phone(width = 390, height = 844) {
      await cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: true });
      await cdp("Emulation.setTouchEmulationEnabled", { enabled: true });
    },
    async shot(name) {   // set SHOTS to a folder to keep pictures of the pages
      if (process.env.SHOTS) writeFileSync(join(process.env.SHOTS, name + ".png"), Buffer.from((await cdp("Page.captureScreenshot")).data, "base64"));
    },
    page: () => t.eval(`new URLSearchParams(location.search).get("page")`),
  };
  return t;
}

/* ---------- the tests ---------- */
// The computer has one clipboard for every tab, so the groups that use it take turns:
// `const release = await clipboard()` before, `release()` after.
let clipboardFree = Promise.resolve();
async function clipboard() {
  const before = clipboardFree;
  let release;
  clipboardFree = new Promise((r) => { release = r; });
  await Promise.race([before, sleep(20000)]);   // a group that failed never releases it
  return release;
}
// One problem per way of calling and judging the code (see harness.py): its solution is accepted.
async function accepted(t, problems) {
  for (const [id, slug, pick] of problems) {
    const p = challenge(slug);
    await t.problem(id, p.title);
    await t.python();
    await t.choose(String(pick));
    t.check(`${p.title}: ${p.solutions[pick].name} is accepted`, (await t.run("#submitBtn")).startsWith("Accepted"));
  }
}

const GROUPS = {
  async navigation(t) {
    await t.open("");
    await t.until(`shown("#modeBox")`);
    const version = readFileSync(join(ROOT, "assets/js/core/version.js"), "utf8").match(/"(\d+\.\d+\.\d+)"/)[1];
    t.check("the version is at the bottom, beside the name", await t.eval(`$(".site-footer").innerText.trim()`) === `© 2026 ALI — Code v${version} — Privacy`);
    t.check("the site opens on the mode dial, at its own address", await t.eval("location.search") === "" && await t.eval(`$("#modeBtn").disabled`));
    await t.eval(`($("#knob").focus(), true)`);
    await t.key("ArrowRight", 0, 39); await t.key("ArrowRight", 0, 39);
    t.check("arrow keys turn the dial to Practice", await t.eval(`$$(".dial-label")[2].classList.contains("active") && !$("#modeBtn").disabled`));
    await t.click("#modeBtn");
    await t.until(`shown("#practiceBox")`);
    t.check("the roadmap has 18 categories and 250 problems", await t.eval(`$$("#roadmap .count").length === 18 && $$("#roadmap .count").reduce((n, e) => n + parseInt(e.textContent), 0) === 250`));
    await t.click(`#roadmap a[href*="category=graphs"]`);
    await t.until(`shown("#problemsCard") && ((r) => r.top >= 0 && r.top < 120)($("#problemsCard").getBoundingClientRect())`);
    t.check("the practice page is two windows as on the coding page: the roadmap, and right of it the problems", await t.eval(`(() => {
      const look = (e, keys) => { const c = getComputedStyle(e); return keys.map((k) => c[k]).join(); };
      const [a, b] = [...$("#practiceBox").children], ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      return a.contains($("#roadmap")) && b.id === "problemsCard" && rb.left - ra.right === 8 && ra.top === rb.top && ra.height === rb.height &&
        [a, b].every((w) => look(w, ["backgroundColor", "borderRadius"]) === look($("#editorPane"), ["backgroundColor", "borderRadius"]) && look(w.querySelector(".box-head"), ["height", "backgroundColor", "borderBottom", "padding"]) === look($("#editorBar"), ["height", "backgroundColor", "borderBottom", "padding"]));
    })()`));
    const size = (width, height) => t.cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }), maps = [];
    for (const [width, height] of [[1366, 768], [1920, 1080], [2560, 1440]]) {
      await size(width, height);
      maps.push(await t.eval(`(() => { const w = (e) => Math.round($(e).getBoundingClientRect().width); return { map: w("#roadmap"), card: w("#roadmapCard"), problems: w("#problemsCard"), fits: $("#problemsView").scrollWidth <= $("#problemsView").clientWidth && $("#roadmapView").scrollWidth <= $("#roadmapView").clientWidth }; })()`));
      await t.shot("practice-" + width);
    }
    await size(1366, 768);
    t.check("the roadmap fills its window at every size, and the table keeps its room", maps.every((m) => m.card - m.map === 24) && maps[1].map > maps[0].map * 1.8 && maps[2].map > maps[1].map && maps.every((m) => m.fits && m.problems >= 880));
    t.check("a category lists its problems", await t.eval(`$("#categoryTitle").textContent === "Graphs" && $$("#problemList tbody tr").length === parseInt($("#categorySummary").textContent)`));
    await t.click("#problemList .row-name");
    await t.until(`!!$("#desc h1") && !shown("#gate")`);
    t.check("a problem opens with its own address and title", await t.page() === "code-problem" && await t.eval(`document.title.startsWith($("#desc h1").textContent)`));
    const length = await t.eval("history.length");
    await t.click("#problemBack");
    await t.until(`shown("#problemsCard") && ((r) => r.top >= 0 && r.top < 120)($("#problemsCard").getBoundingClientRect())`);
    t.check("‹ Back returns to the list without adding history", await t.eval("history.length") === length);
    await t.eval("(history.back(), true)");
    await t.until(`location.search === "?page=code-practice" && ((r) => r.top >= 0 && r.top < 120)($("#roadmapCard").getBoundingClientRect())`);
    await t.eval("(history.forward(), true)");
    await t.until(`shown("#problemsCard") && ((r) => r.top >= 0 && r.top < 120)($("#problemsCard").getBoundingClientRect())`);
    t.check("the browser's Back and Forward move through the pages", true);
    await t.open("?page=nonsense");
    await t.until(`shown("#modeBox")`);
    t.check("an unknown page opens the dial", await t.eval(`location.search === "" && shown("#modeBox")`));
    await t.open("?page=mode"); await t.until(`shown("#modeBox")`);
    t.check("its former address becomes the site's own", await t.eval("location.search") === "");
    await t.open("?page=code-category&category=graphs");
    await t.until(`shown("#problemsCard")`);
    t.check("the old category address opens the same category", await t.eval(`location.search === "?page=code-practice&category=graphs" && $("#categoryTitle").textContent === "Graphs"`));
    await t.open("?page=code-practice&category=nonsense");
    await t.until(`shown("#practiceBox")`);
    t.check("an unknown category opens the roadmap", await t.page() === "code-practice");
    await t.problem(97, "Interleaving String");
    await t.click("#problemBack");
    await t.until(`shown("#problemsCard") && ((r) => r.top >= 0 && r.top < 120)($("#problemsCard").getBoundingClientRect())`);
    t.check("‹ Back after a direct link opens the problem's category", await t.eval(`location.search.includes("2-d-dynamic-programming")`));
  },

  async editor(t) {
    const p = challenge("interleaving-string"), code = p.solutions.map((s) => s.code);
    await t.problem(97, p.title);
    t.check("the statement shows its image, three links and constraints", await t.eval(`$$("#problemLinks a").length === 3 && $$("#desc li").length === ${p.constraints.length}`));
    await t.until(`$$("#desc img").length > 0 && $$("#desc img").every((i) => i.naturalWidth)`);
    t.check("the editor starts with the starter code", await t.code() === p.starterCode);
    t.check("the bar's order is Reset, Run, Submit, Ask AI, solutions", await t.eval(`["resetBtn", "runBtn", "submitBtn", "aiBtn", "solutionSelect"].every((id, i, a) => !i || $("#" + a[i - 1]).getBoundingClientRect().right <= $("#" + id).getBoundingClientRect().left)`));
    t.check("the solutions menu lists My Code and every solution", await t.eval(`$("#solutionSelect").options.length`) === code.length + 1);
    t.check("indent guides are drawn", await t.eval(`$$(".CodeMirror-line.ig-1, .ig-1").length > 0`));
    const mine = "# mine\nx = 1\n";
    await t.type(mine);
    await t.choose("1");
    t.check("a solution opens in the editor", await t.code() === code[1]);
    t.check("a solution is not saved as your code", await t.eval(`localStorage.getItem("code:interleaving-string")`) === mine);
    await t.type("changed");
    const aged = await t.eval(`(() => { const k = Object.keys(localStorage).find((k) => k.startsWith("practice-start:")); localStorage.setItem(k, Date.now() - 300000); return k; })()`);
    await t.click("#resetBtn");
    t.check("one click on Reset changes nothing", await t.code() === "changed" && await t.eval(`$("#resetBtn").textContent`) === "Click again to reset");
    await t.click("#resetBtn");
    t.check("a second click restores the solution", await t.code() === code[1] && await t.eval(`$("#resetBtn").textContent`) === "Reset");
    t.check("and the timer starts again, also after a reload", await t.eval(`/^00:0[0-2]$/.test($("#timer").textContent) && Date.now() - localStorage.getItem("${aged}") < 5000`));
    await t.choose("0");
    await t.choose("");
    t.check("My Code brings your code back", await t.code() === mine);
    await t.choose("2");
    await t.problem(97, p.title);
    t.check("your code is there after a reload", await t.code() === mine);
    await t.click("#resetBtn"); await t.click("#resetBtn");
    t.check("Reset restores the starter code", await t.code() === p.starterCode);
    const width = await t.eval(`$("#left").offsetWidth`);
    const [x, y] = await t.eval(`((r) => [r.x + r.width / 2, r.y + 300])($("#gv").getBoundingClientRect())`);
    await t.mouse(x, y, [x + 50, y], [x + 100, y]);
    t.check("dragging the divider resizes the panes", Math.abs(await t.eval(`$("#left").offsetWidth`) - width - 100) < 12);
    const height = await t.eval(`$("#editorPane").offsetHeight`);
    const [hx, hy] = await t.eval(`((r) => [r.x + 200, r.y + r.height / 2])($("#gh").getBoundingClientRect())`);
    await t.mouse(hx, hy, [hx, hy + 30], [hx, hy + 60]);
    t.check("dragging the lower divider resizes the editor", Math.abs(await t.eval(`$("#editorPane").offsetHeight`) - height - 60) < 12);
    t.check("the timer runs", await t.eval(`/^\\d\\d:\\d\\d$/.test($("#timer").textContent) && !!localStorage.getItem("practice-start:interleaving-string")`));
    const [sx, sy] = await t.eval(`((r) => [r.x + 2, r.y + 8])($("#desc p").getBoundingClientRect())`);
    await t.mouse(sx, sy, [sx + 60, sy], [sx + 150, sy]);
    t.check("practice lets you select the statement", (await t.eval("getSelection().toString()")).trim().length > 3);
    t.check("practice lets you copy and right-click it", await t.eval(`["copy", "contextmenu", "dragstart"].every((e) => $("#desc p").dispatchEvent(new Event(e, { bubbles: true, cancelable: true })))`));
    t.check("the editor allows paste in practice", await t.eval(`cm.getWrapperElement().dispatchEvent(new Event("contextmenu", { bubbles: false, cancelable: true }))`));
  },

  async tutorial(t) {
    const video = (id) => t.eval(`$("#tutorial iframe")?.src.startsWith("https://www.youtube-nocookie.com/embed/${id}?")`);
    await t.problem(242, "Valid Anagram");
    t.check("the problem's video is in the page", await video("9UtInBqnCgA") && await t.eval(`$("#tutorialTab").textContent`) === "Tutorial");
    t.check("it is under the description and left of the test cases", await t.eval(`(() => { const [d, v, r] = ["#problemPane", "#tutorialPane", "#resultPane"].map((s) => $(s).getBoundingClientRect());
      return v.top - d.bottom === 8 && v.left === d.left && v.width === d.width && r.left - v.right === 8 && Math.abs(v.height / r.height - 0.63) < 0.02 && Math.abs(v.bottom - r.bottom) < 1; })()`));
    await sleep(3000);
    await t.shot("tutorial");
    const height = await t.eval(`$("#problemPane").offsetHeight`);
    const [x, y] = await t.eval(`((r) => [r.x + 200, r.y + r.height / 2])($("#gt").getBoundingClientRect())`);
    await t.mouse(x, y, [x, y + 30], [x, y + 60]);
    t.check("dragging down over the video resizes it", Math.abs(await t.eval(`$("#problemPane").offsetHeight`) - height - 60) < 12);
    t.check("the player fills its box at its own size", await t.eval(`(() => { const f = $("#tutorial iframe"), a = f.getBoundingClientRect(), b = $("#tutorial").getBoundingClientRect();
      return f.offsetWidth === Math.round(a.width) && Math.abs(a.width - b.width) < 2 && Math.abs(a.height - b.height) < 2; })()`));
    for (const [gap, pane, name, upper] of [["#gt", "#tutorialPane", "Tutorial", "#problemPane"], ["#gh", "#resultPane", "Testcase", "#editorPane"]]) {
      const at = () => t.eval(`((r) => [r.x + 200, r.y + r.height / 2])($("${gap}").getBoundingClientRect())`);
      let [px, py] = await at();
      await t.mouse(px, py, [px, py + 50], [px, 760]);
      t.check(name + " closes down to its bar", await t.eval(`$("${pane}").offsetHeight`) === 40);
      if (name === "Testcase") await t.shot("closed");
      [px, py] = await at();
      await t.mouse(px, py, [px, py - 100], [px, py - 200]);
      t.check(name + " opens again", Math.abs(await t.eval(`$("${pane}").offsetHeight`) - 240) < 12);
      [px, py] = await at();
      await t.mouse(px, py, [px, py - 100], [px, 12]);
      t.check("the pane above " + name + " closes to its bar too", await t.eval(`$("${upper}").offsetHeight`) === 40);
    }
    await t.click("#problemBack");
    await t.until(`shown("#problemsCard")`);
    await t.eval(`($('#problemList a[href*="problem=217"]').click(), true)`);
    await t.until(`$("#desc h1")?.textContent === "Contains Duplicate"`);
    t.check("another problem has its own video", await video("3OamzN90kPg"));
    t.check("every problem has a video", await t.eval(`(await (await fetch("data/manifest.json")).json()).problems.every((p) => /^[\\w-]{11}$/.test(p.youtube))`));
  },

  async tutorialOffline(t) {   // the manifest as tools/offline.py sends it, with no video downloaded
    await t.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `{
      const real = fetch;
      window.fetch = async (url, ...rest) => {
        const res = await real(url, ...rest);
        return String(url).startsWith("data/manifest.json") ? Response.json({ ...await res.json(), videos: "/offline/none/{slug}.mp4" }) : res;
      };
      window.tried = [];
      addEventListener("error", (e) => { if (e.target.tagName === "VIDEO") tried.push(new URL(e.target.src).pathname + " x" + e.target.defaultPlaybackRate); }, true);
    }` });
    await t.problem(242, "Valid Anagram");
    await t.until(`!!$("#tutorial iframe")`);
    t.check("the downloaded video is tried first, then YouTube", await t.eval("tried.join()") === "/offline/none/valid-anagram.mp4 x1.25");
    const network = (offline) => t.cdp("Network.emulateNetworkConditions", { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await t.click("#problemBack");
    await t.until(`!!$('#problemList a[href*="problem=217"]')`);
    await t.eval(`(fetch("data/challenges/contains-duplicate.json").then((r) => r.text()).then((text) => { const f = fetch; window.fetch = (url, ...rest) => String(url).includes("contains-duplicate") ? Promise.resolve(new Response(text)) : f(url, ...rest); }))`);
    await network(true);
    await t.eval(`($('#problemList a[href*="problem=217"]').click(), true)`);
    await t.until(`$("#tutorial .hint")?.textContent === "This video needs Internet."`);
    await network(false);
    await t.until(`$("#tutorial iframe")?.src.includes("3OamzN90kPg")`);
    t.check("with no Internet the box says so, and plays once it is back", true);
  },

  async typing(t) {   // the editor's colors, font and typing (editor.json)
    const { colors, typing } = JSON.parse(readFileSync(join(ROOT, "tests/editor.json"), "utf8"));
    const HEX = { k: "c586c0", a: "569cd6", f: "dcdcaa", t: "4ec9b0", v: "9cdcfe", n: "b5cea8", s: "ce9178", e: "d7ba7d", r: "d16969", c: "6a9955", "!": "f44747", ".": "d4d4d4" };
    const lines = colors.filter((_, i) => i % 2 === 0), want = colors.filter((_, i) => i % 2 === 1);
    await t.problem(97, "Interleaving String");
    await t.type(lines.join("\n"));
    const got = await t.eval(`(() => {
      const HEX = ${JSON.stringify(HEX)}, letter = Object.fromEntries(Object.entries(HEX).map(([k, v]) => [v, k])), seen = {}, probe = document.createElement("span");
      $(".CodeMirror-code").append(probe);
      const color = (type) => seen[type] ??= (probe.className = (type || "").split(" ").map((c) => c && "cm-" + c).join(" "), letter[getComputedStyle(probe).color.match(/\\d+/g).slice(0, 3).map((n) => (+n).toString(16).padStart(2, "0")).join("")] || "?");
      const out = []; cm.eachLine((l) => { const n = cm.getLineNumber(l); out.push(cm.getLineTokens(n, true).map((k) => [...k.string].map((c) => c.trim() ? color(k.type) : " ").join("")).join("")); });
      probe.remove(); return out; })()`);
    const wrong = want.map((w, i) => got[i] === w ? "" : `\n    ${lines[i]}\n    ${w}  wanted\n    ${got[i]}  here`).filter(Boolean);
    t.check(`${want.length} lines have their colors` + wrong.join(""), !wrong.length);
    t.check("the code has its font", await t.eval(`((s) => s.fontFamily.startsWith("Consolas") && s.fontSize === "13px" && s.lineHeight === "18px")(getComputedStyle($("pre.CodeMirror-line")))`));
    await t.eval("(cm.focus(), true)");
    const KEY = { "<": ["Backspace", 8], ">": ["Tab", 9], "«": ["Tab", 9, 8], "\n": ["Enter", 13] }, bad = [];
    for (const [before, keys, after] of typing) {
      const ends = [before.indexOf("|"), before.lastIndexOf("|")];
      if (ends[1] > ends[0]) ends[1]--;
      await t.eval(`(cm.setValue(${JSON.stringify(before.replaceAll("|", ""))}), cm.setSelection(cm.posFromIndex(${ends[0]}), cm.posFromIndex(${ends[1]})), true)`);
      for (const k of keys) {
        if (KEY[k]) await t.key(KEY[k][0], KEY[k][2] || 0, KEY[k][1]);
        else await t.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: k, text: k }).then(() => t.cdp("Input.dispatchKeyEvent", { type: "keyUp", key: k }));
      }
      const now = await t.eval(`(() => { const v = cm.getValue(), a = cm.indexFromPos(cm.getCursor("from")), b = cm.indexFromPos(cm.getCursor("to")); return v.slice(0, a) + "|" + (b > a ? v.slice(a, b) + "|" : "") + v.slice(b); })()`);
      if (now !== after) bad.push("\n    " + [before, keys, after, now].map((x) => JSON.stringify(x)).join("  "));
    }
    t.check(`${typing.length} ways of typing do what they should (before, keys, wanted, here)` + bad.join(""), !bad.length);
    await t.type("x = foo(a, [1])\n");
    await t.eval("(cm.setCursor(0, 8), true)");
    t.check("the bracket at the cursor and its partner are marked", await t.eval(`$$(".bracket-match").map((e) => e.textContent).join("")`) === "()");
    await t.eval("(cm.setCursor(1, 0), true)");
    t.check("the current line's number is brighter", await t.eval(`$$(".current-line .CodeMirror-linenumber").map((e) => e.textContent).join()`) === "2");
    // The word at the cursor, as measured on LeetCode: line:from-to of each mark.
    await t.type(["num = 1.5", "nums = [num, Num, NUM]", "for num in nums: # num here", "    s = \"num\" + str(num)", "    num2 = num_a + num", "x = a.num + (num)", "y == x", "  "].join("\n"));
    const NUM = "0:0-3 1:8-11 2:4-7 2:19-22 3:9-12 3:20-23 4:19-22 5:6-9 5:13-16";
    const shown = `cm.getAllMarks().filter((m) => m.className === "word-match").map((m) => m.find()).map(({ from, to }) => from.line + ":" + from.ch + "-" + to.ch).join(" ")`;
    const marked = (a, b = a) => t.eval(`(async () => { cm.focus(); cm.setSelection({ line: 7, ch: 1 }); cm.setSelection(...${JSON.stringify([a, b].map(([line, ch]) => ({ line, ch })))}); await new Promise((r) => setTimeout(r, 150)); return ${shown}; })()`);
    const missed = [];
    for (const [name, a, b, want] of [["cursor in it", [0, 1], , NUM], ["cursor at its end", [0, 3], , NUM], ["selected", [0, 0], [0, 3], NUM], ["part selected", [0, 0], [0, 2], NUM], ["in a string", [3, 10], , NUM],
      ["longer word", [1, 0], [1, 3], "1:0-4 2:11-15"], ["other case", [1, 13], , "1:13-16"], ["with _", [4, 12], , "4:11-16"], ["one letter", [5, 0], , "5:0-1 6:5-6"], ["decimal", [0, 7], , "0:6-9"],
      ["past the word", [0, 0], [0, 4], ""], ["an operator", [6, 3], , ""], ["spaces", [7, 0], , ""], ["two lines", [0, 0], [1, 3], ""]]) {
      const got = await marked(a, b);
      if (got !== want) missed.push(`${name}: ${got}`);
    }
    t.check("the word at the cursor is marked everywhere, as LeetCode does", !missed.length || console.log(missed));
    await marked([0, 3]);
    t.check("in LeetCode's color, as tall as the line", await t.eval(`((e) => getComputedStyle(e).backgroundColor === "rgba(87, 87, 87, 0.72)" && Math.abs(e.offsetHeight - 18) <= 1)($(".word-match"))`));
    await t.shot("words");
    t.check("an edit clears the marks until the cursor moves", await t.eval(`(async () => { const wait = () => new Promise((r) => setTimeout(r, 150)); cm.replaceSelection("b"); await wait(); const typed = ${shown}; cm.execCommand("goCharLeft"); await wait(); return typed === "" && ${shown} === "0:0-4"; })()`));
    await t.type("    " + "word ".repeat(80));
    t.check("a long line wraps at its indentation", await t.eval(`((p) => p.offsetHeight > 18 && p.style.paddingLeft === -parseFloat(p.style.textIndent) + "px")($("pre.CodeMirror-line")) && cm.getScrollInfo().width <= cm.getScrollInfo().clientWidth`));
    t.check("each pane's name has its sign", await t.eval(`["#descTab", "#codeTab", '[data-tab="cases"]', '[data-tab="result"]'].every((q) => ((s) => s.maskImage.startsWith("url(") && s.height === "14px" && parseFloat(s.width) > 10)(getComputedStyle($(q), "::before")))`));
    await t.shot("leetcode");
  },

  async running(t) {
    const p = challenge("sum-of-all-subset-xor-totals"), all = p.testcases.length, samples = p.testcases.filter((c) => !c.hidden).length;
    await t.problem(1863, p.title);
    await t.python();
    await t.choose("0");
    t.check("Run passes the sample cases", await t.run("#runBtn") === `Accepted | ${samples} / ${samples} sample cases passed` || /^Accepted \| /.test(await t.eval(`$(".verdict").textContent + " | "`)));
    t.check("Run shows a chip per sample case", await t.eval(`$$("#bottom .chip").length`) === samples);
    await t.click("#bottom .chip:nth-child(2)");
    t.check("a chip shows its case", await t.eval(`$$("#bottom .chip")[1].classList.contains("active")`));
    const submitted = await t.run("#submitBtn");
    t.check("Submit passes every case", submitted.startsWith("Accepted") && submitted.includes(`${all} / ${all} testcases passed`));
    await t.choose("");
    t.check("the starter code is a Wrong Answer", (await t.run("#submitBtn")).startsWith("Wrong Answer"));
    await t.type("class Solution:\n    def subsetXORSum(self, nums):\n        print('hello')\n        return 1 / 0\n");
    t.check("an exception is a Runtime Error, with its output", (await t.run("#runBtn")).startsWith("Runtime Error") && await t.eval(`$("#bottom").textContent.includes("ZeroDivisionError") && $("#bottom").textContent.includes("hello")`));
    await t.type("class Solution\n");
    t.check("bad syntax is a Compile Error", (await t.run("#runBtn")).startsWith("Compile Error"));
    await t.type("class Solution:\n    def subsetXORSum(self, nums):\n        while True: pass\n");
    t.check("an endless loop is a Time Limit Exceeded", (await t.run("#runBtn")).startsWith("Time Limit Exceeded"));
    await t.python();
    await t.type(p.solutions[1].code);
    await t.eval("(cm.focus(), true)");
    await t.key("Enter", 2, 13);
    await t.until(`$("#bottom .verdict")?.textContent === "Accepted"`, 20000);
    t.check("Ctrl+Enter runs, and Python works again after the loop", true);
    await t.click(`[data-tab="cases"]`);
    t.check("the Testcase tab shows the input", await t.eval(`$("#bottom").textContent.includes("nums =")`));
  },

  judging1: (t) => accepted(t, [[206, "reverse-linked-list", 1], [88, "merge-sorted-array", 2], [155, "min-stack", 2], [210, "course-schedule-ii", 1]]),
  judging2: (t) => accepted(t, [[133, "clone-graph", 1], [50, "powx-n", 2], [253, "meeting-rooms-ii", 0], [981, "time-based-key-value-store", 1]]),

  async askAi(t) {
    const p = challenge("two-sum");
    await t.problem(1, p.title);
    const links = async () => {
      await t.click("#aiBtn");
      await t.until(`shown("#aiMenu")`);
      return t.eval(`$$("#aiMenu a").map((a) => [a.firstChild.textContent, a.href])`);
    };
    const question = (list) => new URL(list[0][1]).searchParams.get("q");
    let list = await links();
    t.check("the menu lists the manifest's sites", list.length === JSON.parse(readFileSync(join(ROOT, "data/manifest.json"), "utf8")).ai.length);
    t.check("with starter code it asks for hints", question(list).includes("I have not started yet") && question(list).includes("Two Sum (LeetCode 1)"));
    await t.key("Escape", 0, 27);
    t.check("Escape closes the menu", await t.eval(`!shown("#aiMenu")`));
    await t.type("class Solution:\n    pass  # 100% & <b>\n");
    list = await links();
    t.check("with your code it asks for a review", question(list).includes("pass  # 100% & <b>") && question(list).includes("Review my solution"));
    const mine = question(list);
    await command("Browser.grantPermissions", { origin: SITE.slice(0, -1), browserContextId: t.browserContextId, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
    // the click is real, but its link stays here: the test opens no other site
    await t.eval(`($$("#aiMenu a").forEach((a) => { a.href = "about:blank#" + a.firstChild.textContent; }), true)`);
    const release = await clipboard();
    await t.click("#aiMenu a:nth-child(3)");
    await t.until(`!shown("#aiMenu")`);
    const { targetInfos } = await command("Target.getTargets");
    t.check("a site opens in a new tab", targetInfos.some((i) => i.browserContextId === t.browserContextId && i.url.includes("#Gemini")));
    await t.cdp("Page.bringToFront");
    t.check("the question is on the clipboard", (await t.eval("navigator.clipboard.readText()")).replace(/\r/g, "") === mine);
    release();
    await t.choose("0");
    t.check("with a solution it asks for an explanation", question(await links()).includes(`A Python solution (${p.solutions[0].name})`));
    await t.mouse(700, 600);
    t.check("a click elsewhere closes the menu", await t.eval(`!shown("#aiMenu")`));
  },

  async cheatSheet(t) {
    const sheet = JSON.parse(readFileSync(join(ROOT, "data/cheatsheet.json"), "utf8"));
    await t.problem(1, "Two Sum");
    await t.eval(`($("#desc").scrollTop = 120, true)`);
    const scrolled = await t.eval(`$("#desc").scrollTop`);
    await t.click("#cheatBtn");
    await t.until(`$$("#cheatSheet tr").length > 0`);
    t.check("it shows every section and row, as written", JSON.stringify(await t.eval(`$$("#cheatSheet h3").map((h) => ({ title: h.textContent, items: [...h.nextElementSibling.rows].map((r) => [r.cells[0].textContent, r.cells[1].textContent]) }))`)) === JSON.stringify(sheet));
    t.check("its button is beside the marker", await t.eval(`$("#cheatBtn").nextElementSibling === $("#boardBtn") && Math.abs($("#cheatBtn").getBoundingClientRect().right - $("#boardBtn").getBoundingClientRect().left) < 8`));
    t.check("it covers the problem text and scrolls", await t.eval(`shown("#cheatSheet") && !shown("#desc") && $("#cheatSheet").scrollHeight > $("#cheatSheet").clientHeight && $("#cheatSheet").scrollWidth <= $("#cheatSheet").clientWidth`));
    await t.click(".CodeMirror");
    await t.cdp("Input.insertText", { text: "# typed" });
    t.check("the editor can be used beside it", (await t.code()).includes("# typed") && await t.eval(`shown("#cheatSheet")`));
    await t.click("#cheatBtn");
    t.check("a second click brings the problem back where it was", await t.eval(`!shown("#cheatSheet") && shown("#desc") && $("#desc").scrollTop`) === scrolled);
    await t.click("#cheatBtn");
    await t.key("Escape", 0, 27);
    t.check("Escape closes it", await t.eval(`!shown("#cheatSheet") && shown("#desc")`));
    await t.click("#cheatBtn");
    await t.click("#descTab");
    t.check("Description closes it", await t.eval(`!shown("#cheatSheet") && shown("#desc")`));
    await t.click("#cheatBtn");
    await t.click("#boardBtn");
    t.check("the marker closes it, to draw on the problem", await t.eval(`!shown("#cheatSheet") && shown("#desc") && !shown("#cheatBtn")`));
    await t.click("#boardDone");
    await t.click("#cheatBtn");
    await t.click("#problemBack");
    await t.until(`shown("#problemsCard") && ((r) => r.top >= 0 && r.top < 120)($("#problemsCard").getBoundingClientRect())`);
    await t.click("#problemList tbody tr:nth-child(1) .row-name");
    await t.until(`!shown("#gate") && $("#desc h1")?.textContent !== "Two Sum"`);
    t.check("another problem opens on its description", await t.eval(`shown("#desc") && !shown("#cheatSheet") && shown("#cheatBtn")`));
    await t.click("#cheatBtn");
    await t.shot("cheat-sheet");
  },

  async hints(t) {
    const p = challenge("stone-game-ii"), all = `$$("#desc .hints details")`;
    await t.problem(1140, p.title);
    t.check("every hint is under the statement, closed", await t.eval(`${all}.length === ${p.hints.length} && ${all}.every((d) => !d.open) && !!$("#desc ul").compareDocumentPosition($(".hints")) && $$(".hints p").every((e) => !e.checkVisibility())`));
    await t.eval(`($(".hints").scrollIntoView(), true)`);
    await t.click("#desc .hints details:nth-child(2) summary");
    t.check("a click opens that hint only", await t.eval(`$$(".hints p").filter((e) => e.checkVisibility()).length === 1 && ${all}.map((d) => d.open).join() === "false,true,false"`));
    t.check("its text is the file's, with code marked", await t.eval(`$("#desc .hints details:nth-child(2) p").textContent`) === p.hints[1].replaceAll("`", "") && await t.eval(`$$("#desc .hints details:nth-child(2) code").length`) === 2);
    await t.shot("hints");
    await t.click("#desc .hints details:nth-child(2) summary");
    t.check("another click closes it", await t.eval(`${all}.every((d) => !d.open)`));
    t.check("every challenge file has hints", await t.eval(`(async () => { const { problems } = await (await fetch("data/manifest.json")).json(); return (await Promise.all(problems.map(async (p) => (await (await fetch("data/challenges/" + p.slug + ".json")).json()).hints?.length > 0))).every(Boolean); })()`));
  },

  async privacy(t) {
    await t.open("?page=code-practice"); await t.until(`shown("#practiceBox")`);
    await t.click("#privacyLink a"); await t.until(`shown("#privacyBox")`);
    t.check("the link opens the privacy page", await t.page() === "privacy" && await t.eval(`document.title.startsWith("Privacy") && !shown("#practiceBox")`));
    t.check("it looks like the other pages: their window, bar and cards", await t.eval(`(() => {
      $("#practiceBox").hidden = false;
      const same = (a, b, keys) => { const [x, y] = [a, b].map((e) => getComputedStyle($(e))); return keys.every((k) => x[k] === y[k]); };
      const ok = same("#privacyBox", "#problemsCard", ["backgroundColor", "borderRadius"]) && same("#privacyBox .box-head", "#problemsCard .box-head", ["height", "backgroundColor", "borderBottom", "padding"]) &&
        same("#privacyView .card", "#roadmapCard", ["backgroundColor", "borderRadius", "padding", "fontSize", "fontFamily"]) && same("#privacyView h3", "#roadmapCard h3", ["color", "fontSize", "margin"]) && same("#privacyTab", "#practiceTab", ["fontSize", "fontWeight", "color"]);
      $("#practiceBox").hidden = true; return ok; })()`));
    await t.shot("privacy");
    await t.click("#privacyBox .back"); await t.until(`shown("#practiceBox")`);
    await t.problem(1, "Two Sum");
    await t.click("#privacyLink a"); await t.until(`shown("#privacyBox")`);
    await t.click("#privacyBox .back"); await t.until(`!shown("#gate")`);
    t.check("Back returns to the problem it was opened from", await t.page() === "code-problem");
    await t.phone(); await t.open("?page=privacy"); await t.until(`shown("#privacyBox")`);
    t.check("it fits a phone", await t.eval(`document.documentElement.scrollWidth <= innerWidth && $("#privacyView").scrollWidth <= $("#privacyView").clientWidth`));
    await t.shot("privacy-phone");
  },

  async license(t) {
    await t.open("?page=code-practice"); await t.until(`shown("#practiceBox")`);
    await t.click("#licenseLink"); await t.until(`shown("#licenseBox") && $$("#licenseView .card").length > 1`);
    const words = (s) => s.replace(/^-{20,}\s+NOTICES$/m, "").replace(/^- /gm, "").replace(/\s+/g, "");
    t.check("the © opens the license page, with every word of LICENSE", await t.page() === "license" && await t.eval(`$("#licenseView").textContent.replace(/\\s+/g, "")`) === words(readFileSync(join(ROOT, "LICENSE"), "utf8").replace(/\r/g, "")));
    t.check("its cards look like the privacy page's", await t.eval(`(() => {
      $("#privacyBox").hidden = false;
      const same = (a, b, keys) => { const [x, y] = [a, b].map((e) => getComputedStyle($(e))); return keys.every((k) => x[k] === y[k]); };
      const ok = same("#licenseBox", "#privacyBox", ["backgroundColor", "borderRadius"]) && same("#licenseView", "#privacyView", ["padding", "gap"]) && same("#licenseView .card", "#privacyView .card", ["backgroundColor", "borderRadius", "padding", "fontSize"]) && same("#licenseView a", "#privacyView a", ["color"]);
      $("#privacyBox").hidden = true; return ok; })()`));
    await t.shot("license");
    await t.click("#licenseBox .back"); await t.until(`shown("#practiceBox")`);
    await t.phone(); await t.open("?page=license"); await t.until(`$$("#licenseView .card").length > 1`);
    t.check("it fits a phone", await t.eval(`document.documentElement.scrollWidth <= innerWidth && $("#licenseView").scrollWidth <= $("#licenseView").clientWidth`));
    await t.shot("license-phone");
  },

  async search(t) {
    await t.open("?page=code-practice&category=sliding-window");
    await t.until(`$("#categoryTitle").textContent === "Sliding Window"`);
    t.check("a long name is cut on one line, with its numeral and the whole name when pointed at", await t.eval(`(() => {
      const rows = $$("#problemList tbody tr"), long = rows.map((r) => r.querySelector(".row-name")).filter((a) => a.title.length > 34);
      const heights = new Set(rows.map((r) => Math.round(r.getBoundingClientRect().height)));
      return long.length > 0 && rows.every((r) => { const text = (e) => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); }, a = text(r.querySelector(".row-name span")), b = text(r.querySelector(".category")); return Math.abs(a.top + a.height / 2 - b.top - b.height / 2) < 0.6; }) && long.every((a) => a.textContent === a.title && a.firstChild.scrollWidth > a.firstChild.clientWidth && a.firstChild.clientWidth <= 200) && Math.max(...heights) - Math.min(...heights) <= 1;
    })()`));
    await t.shot("long-names");
    await t.open("?page=code-practice");
    await t.until(`shown("#roadmap")`);
    const type = async (text, first) => {
      await t.eval(`($("#searchBox").focus(), $("#searchBox").select(), true)`);
      await t.cdp("Input.insertText", { text });
      await t.until(`$("#problemList .row-name")?.textContent === ${JSON.stringify(first)}`);
    };
    const names = () => t.eval(`$$("#problemList .row-name").map((a) => a.textContent)`);
    await type("two sum", "Two Sum");
    t.check("a name finds its problems, in the problems card", (await names()).includes("Two Sum II - Input Array Is Sorted") && await t.eval(`shown("#roadmap") && $("#problemsCard .filter").contains($("#searchBox")) && document.activeElement === $("#searchBox")`));
    await type("1863", "Sum of All Subset XOR Totals");
    t.check("a number finds its problem", (await names()).length === 1);
    await type("pow x", "Pow(x, n)");
    await type("3 SUM", "3Sum");
    t.check("spaces, capitals and signs do not matter", true);
    await t.eval(`($("#searchBox").value = "tree", $("#searchBox").dispatchEvent(new Event("input")), true)`);
    await t.until(`$$("#problemList .row-name").length > 5 && $$("#problemList .row-name").every((a) => /tree/i.test(a.textContent))`);
    const all = (await names()).length;
    await t.filter("#categoryFilter", "Difficulty", "Hard");
    t.check("the Difficulty menu narrows the results", await t.eval(`$$("#problemList .diff").length > 0 && $$("#problemList td.diff").every((e) => e.textContent === "Hard")`) && (await names()).length < all);
    t.check("the search is in the address", await t.eval(`location.search`) === "?page=code-practice&search=tree&difficulty=Hard");
    await t.shot("search");
    await t.filter("#categoryFilter", "Type", "trees");
    t.check("the Type menu narrows the results and keeps the focus", await t.eval(`$$("#problemList td.category").length > 0 && $$("#problemList td.category").every((e) => e.textContent === "Trees") && document.activeElement.getAttribute("aria-label") === "Type"`));
    t.check("a narrowed search keeps the roadmap's canonical address", await t.eval(`$("link[rel=canonical]").href.endsWith("?page=code-practice")`));
    await t.filter("#categoryFilter", "Type", "");
    const list = await names();
    await t.click("#problemList tbody tr:nth-child(1) td.diff");
    await t.until(`!shown("#gate") && $("#desc h1")?.textContent === ${JSON.stringify(list[0])}`);
    await t.click("#problemBack");
    await t.until(`shown("#problemList")`);
    t.check("‹ Back returns to the same results", JSON.stringify(await names()) === JSON.stringify(list) && await t.eval(`$("#searchBox").value`) === "tree");
    await t.eval("(setTimeout(() => location.reload()), true)"); await sleep(400);
    await t.until(`shown("#problemList") && $$("#problemList .row-name").length === ${list.length}`);
    t.check("a reload shows the same results", true);
    await t.eval(`($("#searchBox").value = "zzzz", $("#searchBox").dispatchEvent(new Event("input")), true)`);
    await t.until(`$("#problemList").textContent === "No problem found."`);
    await t.eval(`($("#searchBox").value = "<img src=x onerror=console.error(1)>", $("#searchBox").dispatchEvent(new Event("input")), true)`);
    await sleep(300);
    await t.filter("#categoryFilter", "Difficulty", "");
    await t.eval(`($("#searchBox").value = "", $("#searchBox").dispatchEvent(new Event("input")), true)`);
    await t.until(`$$("#problemList tbody tr").length === 250`);
    t.check("an empty box brings every problem back", await t.eval("location.search") === "?page=code-practice");
    await t.open("?page=code-practice&search=tree&category=tries");
    await t.until(`$$("#problemList .row-name").length > 0`);
    t.check("a search opened by its address keeps its category and is scrolled to", await t.eval(`$("#searchBox").value === "tree" && $$("#problemList .row-name").length < 4 && $$("#problemList td.category").every((e) => e.textContent === "Tries") && ((r) => r.top >= 0 && r.top < 120)($("#problemsCard").getBoundingClientRect())`));
    await t.open("?page=code-practice");
    await t.until(`$$("#problemList tbody tr").length === 250`);
    // a key pressed just before a problem is opened must not change the problem's address
    await type("two sum", "Two Sum");
    await t.eval(`($("#searchBox").value = "two", $("#searchBox").dispatchEvent(new Event("input")), $("#problemList .row-name").click(), true)`);
    await sleep(400);
    t.check("opening a problem while typing stays on it", await t.page() === "code-problem");
    await t.open("?page=code-practice&category=graphs");
    await t.until(`shown("#problemsCard") && ((r) => r.top >= 0 && r.top < 120)($("#problemsCard").getBoundingClientRect())`);
    await t.filter("#categoryFilter", "Difficulty", "Easy");
    t.check("a category list can be filtered", await t.eval(`$$("#problemList td.diff").length > 0 && $$("#problemList td.diff").every((e) => e.textContent === "Easy")`));
    await t.filter("#categoryFilter", "Difficulty", "");
    t.check("All Difficulties shows every problem again", await t.eval(`$$("#problemList tbody tr").length === parseInt($("#categorySummary").textContent)`));
    t.check("a filtered page keeps its canonical address", await (async () => { await t.filter("#categoryFilter", "Difficulty", "Hard"); return t.eval(`$("link[rel=canonical]").href.endsWith("?page=code-practice&category=graphs")`); })());
    await t.filter("#categoryFilter", "Difficulty", "");
    await t.filter("#categoryFilter", "Type", "");
    t.check("All Types lists all 250 problems, with a line at each of the 17 changes of category", await t.eval(`location.search === "?page=code-practice" && $("#categoryTitle").textContent === "Problems" && $$("#problemList tbody tr").length === 250 && $$("#problemList .category-start").length === 17`));
    await t.shot("all-problems");
    // the extra problems are a list of their own
    const lists = JSON.parse(readFileSync(join(ROOT, "data/manifest.json"), "utf8")).problems.reduce((n, p) => ({ ...n, [p.list]: (n[p.list] || 0) + 1 }), {});
    const shows = (words, n, search) => t.eval(`((e) => e.length === ${n} && [...new Set(e.map((td) => td.textContent))].sort().join() === "${words}" && location.search === "${search}")($$("#problemList td:nth-child(5)"))`);
    t.check("the list opens on the essential problems", await shows("Essential", 250, "?page=code-practice"));
    await t.filter("#categoryFilter", "List", "Extra");
    t.check("Extra shows the extra ones only, and the roadmap still counts the essential ones", await shows("Extra", lists.Extra, "?page=code-practice&list=Extra") && await t.eval(`$$("#roadmap .count").reduce((n, e) => n + parseInt(e.textContent), 0) === 250`));
    await t.shot("extra-problems");
    await t.click("#problemList .row-name"); await t.until(`shown("#problemBack")`); await t.click("#problemBack"); await t.until(`shown("#problemList")`);
    t.check("‹ Back returns to the extra ones", await shows("Extra", lists.Extra, "?page=code-practice&list=Extra"));
    await t.filter("#categoryFilter", "List", "");
    t.check("All shows both, still with 17 lines", await shows("Essential,Extra", 250 + lists.Extra, "?page=code-practice&list=All") && await t.eval(`$$("#problemList .category-start").length === 17`));
    await t.open("?page=code-practice&search=132%20pattern"); await t.until(`shown("#problemList .none a")`);
    await t.click("#problemList .none a");
    t.check("a search that only the other list answers offers it", await t.eval(`$("#problemList .row-name").textContent === "132 Pattern"`));
    await t.eval(`(history.replaceState(null, "", "?page=code-practice"), dispatchEvent(new PopStateEvent("popstate")), true)`);
    await t.filter("#categoryFilter", "Type", "trees");
    t.check("one type has no lines", await t.eval(`location.search === "?page=code-practice&category=trees" && $("#categoryTitle").textContent === "Trees" && $$("#problemList .category-start").length === 0`));
  },

  async phone(t) {
    await t.phone();
    const fits = async (what, name) => {
      t.check(`${what} fits a phone`, await t.eval(`document.documentElement.scrollWidth <= innerWidth && $$(".box-head, .problem-list, .filter, #problemBar, #editorBar, #phoneTabs, .box-body, #desc").filter((e) => e.getClientRects().length).every((e) => e.scrollWidth <= e.clientWidth + 1)`));
      await t.shot("phone-" + name);
    };
    await t.open(""); await t.until(`shown("#modeBox")`); await fits("the dial", "dial");
    await t.click(".dial-label:nth-of-type(3)");
    t.check("a tap turns the dial", await t.eval(`!$("#modeBtn").disabled`));
    await t.open("?page=code-practice"); await t.until(`shown("#roadmapList")`); await fits("the roadmap", "roadmap");
    t.check("the roadmap is a list of 18 categories", await t.eval(`$$("#roadmapList a").length === 18 && !shown("#roadmap")`));
    await t.click("#roadmapList a:nth-child(11)");
    await t.until(`shown("#problemList")`); await fits("a problem list", "list");
    t.check("on a phone the list is below the roadmap and is scrolled to", await t.eval(`Math.abs($("#problemsCard").getBoundingClientRect().top - $("#practiceBox").getBoundingClientRect().top) <= 1`));
    t.check("a problem shows its difficulty and links", await t.eval(`(() => { const r = $("#problemList tbody tr").getBoundingClientRect(); return $$("#problemList tbody tr:first-child .diff, #problemList tbody tr:first-child .row-link").every((e) => e.getBoundingClientRect().right <= r.right); })()`));
    await t.open("?page=code-practice"); await t.until(`shown("#problemList")`); await fits("the list of all problems", "all");
    await t.open("?page=code-practice&search=two"); await t.until(`shown("#problemList")`); await fits("the search", "search");
    await t.open("?page=code-rules"); await t.until(`shown("#rules")`); await fits("the rules", "rules");
    t.check("the rules' button is clear of the window's edge", await t.eval(`$("#rulesCard").getBoundingClientRect().right - $("#confirmBtn").getBoundingClientRect().right >= 8`));

    const p = challenge("sum-of-all-subset-xor-totals"), only = (id) => t.eval(`["problemPane", "tutorialPane", "editorHost", "resultPane"].filter((i) => shown("#" + i)).join() === ${JSON.stringify(id)}`);
    await t.problem(1863, p.title); await fits("the problem", "problem");
    const reachable = () => t.eval(`["runBtn", "submitBtn", "aiBtn", "solutionSelect", "resetBtn"].every((id) => { const r = $("#" + id).getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === $("#" + id); })`);
    t.check("it opens on the problem, with every button in reach", await only("problemPane") && await reachable());
    await t.click(`#phoneTabs [data-pane="tutorial"]`);
    t.check("Tutorial shows the video, with every button in reach", await only("tutorialPane") && await reachable() && await t.eval(`$("#tutorial iframe").getBoundingClientRect().width > 300`));
    await t.shot("phone-tutorial");
    await t.click(`#phoneTabs [data-pane="code"]`);
    t.check("Code shows the editor, with every button in reach", await only("editorHost") && await reachable() && await t.eval(`$(".CodeMirror-line").getBoundingClientRect().height > 0`));
    await t.shot("phone-code");
    await t.click("#aiBtn");
    t.check("the Ask AI menu opens on the screen", await t.eval(`(() => { const r = $("#aiMenu").getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth; })()`));
    await t.key("Escape", 0, 27);
    await t.click(`#phoneTabs [data-pane="problem"]`);
    await t.choose("1");
    t.check("choosing a solution shows it", await only("editorHost"));
    await t.python();
    await t.click(`#phoneTabs [data-pane="problem"]`);
    t.check("Submit runs and shows the result", (await t.run("#submitBtn")).startsWith("Accepted") && await only("resultPane"));
    await t.shot("phone-result");
    await t.cdp("Emulation.setTouchEmulationEnabled", { enabled: false });
    await t.cdp("Emulation.setDeviceMetricsOverride", { width: 901, height: 700, deviceScaleFactor: 1, mobile: false });
    t.check("just wide enough for every pane, every button is in reach", await reachable() && await t.eval(`shown("#left") && shown("#editorHost") && shown("#resultPane") && !shown("#phoneTabs")`));
    await t.phone(844, 390);
    t.check("held sideways it still shows one pane", await only("resultPane") && await reachable());
    await t.phone(360, 640);
    t.check("a small phone has every button in reach", await reachable());
  },

  async report(t) {
    const p = challenge("task-scheduler"), good = p.solutions.at(-1).code;
    await t.cdp("Emulation.setTimezoneOverride", { timezoneId: "America/Toronto" });
    await t.open("?page=code-report&challenge=621&report=20260101-000000");
    await t.until(`shown("#reportBox")`);
    t.check("an unknown report's address says so and stays", await t.eval(`$("#report h1").textContent === "Report not found" && !shown("#downloadBtn") && location.search.endsWith("&report=20260101-000000")`));
    await t.open("?page=code-rules&challenge=621");
    await t.until(`shown("#rules")`);
    t.check("a challenge named in the link shows the rules alone", await t.eval(`!shown("#wheelCard") && $("#confirmBtn").textContent === "I Agree and Begin"`));
    t.check("the rules name everything that is counted as cheating", await t.eval(`["copy", "paste", "leave this window", "counts as cheating"].every((w) => $("#rules li:last-child").textContent.includes(w))`));
    await t.shot("rules");
    await t.click("#confirmBtn");
    await t.until(`!$("#gate") && shown("#finishBtn") && !!cm`);
    await t.python();
    await t.run("#submitBtn");
    t.check("a wrong submission is not accepted", await t.eval(`$(".verdict").textContent !== "Accepted"`));
    const count = () => t.eval(`$("#awayNote").textContent`);
    t.check("a run is not cheating", await t.eval(`!shown("#awayNote")`));
    await t.eval(`(window.dispatchEvent(new Event("blur")), true)`); await sleep(2100);
    await t.eval(`(window.dispatchEvent(new Event("focus")), true)`);
    t.check("leaving the window is counted", await count() === "Cheat count: 1");
    // real keys, with the text of another program on the clipboard
    await command("Browser.grantPermissions", { origin: SITE.slice(0, -1), browserContextId: t.browserContextId, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
    const release = await clipboard();
    await t.eval(`navigator.clipboard.writeText("from another program")`);
    const before = await t.code();
    await t.eval(`(cm.focus(), cm.execCommand("selectAll"), true)`);
    const press = async (key, code, commands) => {
      await t.cdp("Input.dispatchKeyEvent", { type: "keyDown", key, modifiers: 2, windowsVirtualKeyCode: code, commands });
      await t.cdp("Input.dispatchKeyEvent", { type: "keyDown", key, modifiers: 2, windowsVirtualKeyCode: code, commands, autoRepeat: true });
      await t.cdp("Input.dispatchKeyEvent", { type: "keyUp", key, modifiers: 2, windowsVirtualKeyCode: code });
    };
    await press("v", 86, ["paste"]);
    t.check("Ctrl+V is blocked and counted once", await t.code() === before && await count() === "Cheat count: 2");
    await press("c", 67, ["copy"]);
    t.check("Ctrl+C is blocked and counted", await t.eval("navigator.clipboard.readText()") === "from another program" && await count() === "Cheat count: 3");
    await press("x", 88, ["cut"]);
    t.check("Ctrl+X is blocked and counted", await t.code() === before && await count() === "Cheat count: 4");
    release();
    await sleep(350);
    await t.eval(`($("#bottom").dispatchEvent(new Event("copy", { bubbles: true, cancelable: true })), $("#desc").dispatchEvent(new Event("paste", { bubbles: true, cancelable: true })), true)`);
    t.check("a menu's copy and paste outside the code are counted", await count() === "Cheat count: 6");
    await press("z", 90, ["undo"]); await press("a", 65, ["selectAll"]);
    t.check("other shortcuts are not counted", await count() === "Cheat count: 6");
    await t.type(good + "# a < b\n");
    await t.shot("assessment");
    for (const width of [1000, 901, 900, 390]) {
      await t.cdp("Emulation.setDeviceMetricsOverride", { width, height: 700, deviceScaleFactor: 1, mobile: false });
      t.check(`every button is in reach ${width} px wide`, await t.eval(`["resetBtn", "runBtn", "submitBtn", "finishBtn"].every((id) => { const r = $("#" + id).getBoundingClientRect(); return r.right <= innerWidth && [r.x + 3, r.right - 3].every((x) => document.elementFromPoint(x, r.y + r.height / 2) === $("#" + id)); })`));
    }
    await t.cdp("Emulation.setDeviceMetricsOverride", { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
    await t.click("#finishBtn");
    t.check("one click on Finish ends nothing", await t.eval(`$("#finishBtn").textContent === "Confirm" && !!$(".CodeMirror")`));
    await t.click("#finishBtn");
    await t.until(`shown("#reportBox") && !!$("#report h1")`, 20000);
    const text = await t.eval(`$("#report").innerText`), first = await t.eval("location.search");
    t.check("the address names the report", /^\?page=code-report&challenge=621&report=\d{8}-\d{6}$/.test(first));
    t.check("the report has the problem and final result", text.includes("Task Scheduler (Medium)") && text.includes(`Accepted ${p.testcases.length} / ${p.testcases.length} tests passed`));
    t.check("it lists the submission, but not the final test", text.includes("Submissions: 1") && text.includes("Wrong Answer"));
    t.check("it has the cheat count and what it is made of", /Cheat count\s+6 left the window 1 time \([23] s\), copy 2 times, cut 1 time, paste 2 times/.test(text));
    t.check("it lists each one with its time", await t.eval(`[...$$("#report table")].at(-1).rows.length === 7`) && text.includes("Tried to paste") && /Left the window for [23] s/.test(text));
    t.check("it has the final code", text.includes("# a < b"));
    await t.shot("report");
    const file = await t.eval(`new Promise((resolve) => { const make = URL.createObjectURL; URL.createObjectURL = (b) => { b.text().then((html) => resolve({ html, name })); return make.call(URL, b); }; let name = ""; HTMLAnchorElement.prototype.click = function () { name = this.download; }; $("#downloadBtn").click(); })`);
    t.check("the file has the same content and a name of its own", /^report-task-scheduler-\d{4}-\d\d-\d\d\.html$/.test(file.name) && file.html.includes("# a &lt; b") && !file.html.includes("<script"));
    await t.eval("(setTimeout(() => location.reload()), true)"); await sleep(400);
    await t.until(`shown("#reportBox") && $("#report").innerText.includes("Submissions: 1")`);
    t.check("a reload keeps the report", true);
    await t.phone();
    t.check("the report fits a phone", await t.eval(`$("#report").scrollWidth <= $("#report").clientWidth && document.documentElement.scrollWidth <= innerWidth`));
    await t.shot("phone-report");
    await t.eval("(history.back(), true)");
    await t.until(`shown("#rules")`);
    t.check("Back does not return to the coding page", true);
    // a report made before copy and paste were counted still opens
    await t.eval(`(localStorage.setItem("report:task-scheduler:20260102-000000", JSON.stringify({ slug: "task-scheduler", title: "Old", difficulty: "Medium", started: 1, finished: 9000, away: [{ at: 2000, seconds: 5 }], submits: [], final: { status: "Accepted", passed: 1, total: 1, message: "" }, code: "" })), true)`);
    await t.open("?page=code-report&challenge=621&report=20260102-000000");
    await t.until(`$("#report").innerText.includes("left the window 1 time (5 s)")`);
    await t.open("?page=code-rules&challenge=621");
    await t.until(`shown("#rules")`);
    // a second assessment of the same problem: another report, at another address
    await t.click("#confirmBtn");
    await t.until(`!$("#gate") && !!cm`);
    await t.python();
    await t.type("class Solution:\n    pass  # second\n");
    await t.click("#finishBtn"); await t.click("#finishBtn");
    await t.until(`shown("#reportBox") && $("#report").innerText.includes("# second")`, 20000);
    t.check("another assessment has a report address of its own", await t.eval("location.search") !== first);
    await t.open(first);
    await t.until(`shown("#reportBox")`);
    t.check("the first address still shows the first report", await t.eval(`$("#report").innerText.includes("# a < b") && !$("#report").innerText.includes("# second")`));
    await t.problem(621, p.title);
    t.check("practice has no Finish button and counts nothing", await t.eval(`!shown("#finishBtn") && $("#desc").dispatchEvent(new Event("paste", { bubbles: true, cancelable: true })) && !shown("#awayNote")`));
  },

  async marker(t) {
    // the bar holds the open marker's tools, whole and in at most two rows
    const toolsFit = () => t.eval(`(() => {
      const bar = $("#problemBar"), b = bar.getBoundingClientRect();
      const all = [...bar.querySelectorAll("a, button")].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect());
      return bar.scrollWidth <= bar.clientWidth + 1 && all.every((r) => r.left >= b.left && r.right <= b.right && r.width >= 18) && b.height < 80;
    })()`);
    await t.problem(217, "Contains Duplicate");
    await t.click("#boardBtn");
    t.check("the marker's tools fit the bar", await toolsFit());
    await t.shot("marker-tools");
    await t.click("#boardDone");
    await t.problem(1, "Two Sum");
    await t.click("#boardBtn");
    await t.until(`shown("#board")`);
    t.check("the marker opens its tools and hides the Description tab", await t.eval(`shown("#boardTools button") && !shown("#descTab") && $("#right").inert`));
    const ink = `$("#board").getContext("2d").getImageData(0, 0, $("#board").width, $("#board").height).data.some((v, i) => i % 4 === 3 && v > 0)`;
    await t.mouse(200, 300, [260, 320], [320, 340]);
    t.check("dragging draws", await t.eval(ink));
    await t.key("z", 2, 90);
    t.check("Ctrl+Z undoes", !await t.eval(ink));
    await t.mouse(200, 300, [260, 320], [320, 340]);
    await t.click(`[data-tool="eraser"]`);
    await t.mouse(260, 320);
    t.check("the eraser removes a mark", !await t.eval(ink));
    await t.click("#boardUndo");
    t.check("Undo brings it back", await t.eval(ink));
    await t.click("#boardClear");
    t.check("Clear removes every mark", !await t.eval(ink));
    await t.click("#boardDone");
    t.check("Done returns to the page", await t.eval(`!shown("#board") && shown("#descTab") && !$("#right").inert`));
    await t.problem(217, "Contains Duplicate");
    await t.phone();
    await t.click("#boardBtn");
    t.check("and on a phone", await toolsFit());
    await t.shot("marker-tools-phone");
    await t.click("#boardDone");
  },

  async assessment(t) {
    // the same problem in practice first, with a solution open: none of it may reach the assessment
    await t.problem(621, "Task Scheduler");
    await t.choose("1");
    await t.open("?page=code-rules&challenge=621");
    await t.until(`shown("#rules")`);
    await t.click("#confirmBtn");
    await t.until(`!$("#gate") && $("#desc h1")?.textContent === "Task Scheduler" && !!cm`);
    t.check("a named challenge opens after the rules, with no wheel", await t.page() === "code-assessment");
    t.check("it shows no links, tutorial, solutions, hints, Ask AI or cheat sheet", await t.eval(`!shown("#tutorialPane") && !$("#tutorial iframe") && $("#problemPane").offsetHeight === $("#left").offsetHeight && !$(".hints") && !shown("#cheatBtn") && !$$("#problemLinks a").length && !shown("#solutionSelect") && !shown("#aiBtn")`));
    t.check("it starts with the starter code", await t.code() === challenge("task-scheduler").starterCode);
    t.check("paste is blocked", await t.eval(`!cm.getWrapperElement().dispatchEvent(new Event("paste", { bubbles: true, cancelable: true }))`));
    t.check("its timer runs", await t.eval(`!!localStorage.getItem("start:task-scheduler")`));
    await t.eval(`(window.dispatchEvent(new Event("blur")), window.dispatchEvent(new Event("focus")), true)`);
    t.check("leaving the window and the paste are counted", await t.eval(`shown("#awayNote") && $("#awayNote").textContent === "Cheat count: 2"`));
    const [sx, sy] = await t.eval(`((r) => [r.x + 2, r.y + 8])($("#desc p").getBoundingClientRect())`);
    await t.mouse(sx, sy, [sx + 60, sy], [sx + 150, sy]);
    t.check("an assessment's statement cannot be selected or copied", await t.eval(`getSelection().toString() === "" && getComputedStyle($("#desc p")).userSelect === "none" && ["copy", "contextmenu", "dragstart", "selectstart"].every((e) => !$("#desc p").dispatchEvent(new Event(e, { bubbles: true, cancelable: true })))`));
    await t.python();
    await t.type(challenge("task-scheduler").solutions.at(-1).code);
    t.check("Submit works", (await t.run("#submitBtn")).startsWith("Accepted"));
    await t.click("#problemBack");
    await t.until(`shown("#rules")`);
    t.check("‹ Back returns to the rules", await t.page() === "code-rules");
  },

  async samePage(t) {   // practice and assessment of one problem without a reload between them
    await t.open("?page=code-rules&challenge=621");
    await t.until(`shown("#rules")`);
    const go = (address) => t.eval(`(history.pushState(null, "", ${JSON.stringify(address)}), window.dispatchEvent(new PopStateEvent("popstate")), true)`);
    await go("?page=code-problem&problem=621");
    await t.until(`shown("#solutionSelect")`);
    await t.choose("1");
    await t.click("#cheatBtn");
    await go("?page=code-rules&challenge=621");
    await t.until(`shown("#rules")`);
    await t.click("#confirmBtn");
    await t.until(`!$("#gate")`);
    t.check("what was opened in practice is not in the assessment", await t.code() === challenge("task-scheduler").starterCode && await t.eval(`!shown("#solutionSelect") && !shown("#aiBtn") && !shown("#cheatBtn") && !shown("#cheatSheet") && !$(".hints") && shown("#desc")`));
  },

  async wheel(t) {
    await t.open("");
    await t.until(`shown("#modeBox")`);
    await t.click(".dial-label:nth-child(2)");
    await t.click("#modeBtn");
    await t.until(`shown("#rules") && $("#wheelCard").classList.contains("waiting")`);
    t.check("the rules are left of the wheel, on one page", await t.eval(`((a, b) => a.right < b.left && a.top === b.top && a.height === b.height)($("#rulesCard").getBoundingClientRect(), $("#wheelCard").getBoundingClientRect())`));
    t.check("each is a window as on the coding page, its button at the right of its bar", await t.eval(`(() => {
      const look = (e, keys) => { const c = getComputedStyle(e); return keys.map((k) => c[k]).join(); };
      const bar = ["height", "backgroundColor", "borderBottom", "padding"], panel = ["backgroundColor", "borderRadius"];
      return [["#rulesCard", "#confirmBtn"], ["#wheelCard", "#beginBtn"]].every(([w, b]) => {
        const box = $(w), head = box.querySelector(".box-head"), r = $(b).getBoundingClientRect(), h = head.getBoundingClientRect();
        return look(head, bar) === look($("#editorBar"), bar) && look(box, panel) === look($("#editorPane"), panel) && head.contains($(b)) && h.right - r.right < 60 && r.height === 28;
      });
    })()`));
    const color = (id) => t.eval(`((c) => c.backgroundColor + " " + c.opacity)(getComputedStyle($("#${id}")))`), green = await color("submitBtn"), grey = await color("resetBtn");
    t.check("the button to click is Submit's green, the other Reset's grey", green !== grey && await color("confirmBtn") === green && await color("beginBtn") === grey);
    // what the wheel writes, from here on
    await t.eval(`(() => { const p = CanvasRenderingContext2D.prototype, f = p.fillText; window.wheelText = []; p.fillText = function (s, ...a) { wheelText.push(s); return f.call(this, s, ...a); }; return true; })()`);
    await t.eval(`(history.pushState(null, "", "./"), dispatchEvent(new PopStateEvent("popstate")), history.pushState({ prev: "./" }, "", "?page=code-rules"), dispatchEvent(new PopStateEvent("popstate")), true)`);
    await t.until(`wheelText.length > 0`);
    await sleep(100);
    t.check("before the rules are agreed to, no challenge is named", await t.eval(`wheelText.every((s) => s === "?") && !$("#wheelResult").textContent && $("#beginBtn").disabled && !/=\\d/.test(location.search)`));
    await t.shot("rules-and-wheel");
    await t.eval(`(wheelText.length = 0, true)`);
    await t.click("#confirmBtn");
    await t.until(`wheelText.length > 0`);
    t.check("the names appear as it spins, and Begin waits", await t.eval(`wheelText.every((s) => s.length > 1) && $("#beginBtn").disabled && $("#confirmBtn").disabled`));
    await t.until(`!$("#beginBtn").disabled`, 10000);
    const pick = await t.eval(`$("#wheelResult").textContent`);
    await t.shot("wheel-picked");
    t.check("once the wheel stops, Begin is the green one", await color("beginBtn") === green && await color("confirmBtn") === grey);
    t.check("it is still the same page", await t.page() === "code-rules" && await t.eval(`shown("#rulesCard")`));
    await t.click("#beginBtn");
    await t.until(`!$("#gate") && $("#desc h1")?.textContent === ${JSON.stringify(pick)}`);
    t.check("Begin opens the challenge the wheel picked", await t.page() === "code-assessment");
    await t.eval("(setTimeout(() => location.reload()), true)");
    await sleep(500);
    await t.until(`shown("#wheelCard") && !$("#beginBtn").disabled`, 20000);
    t.check("a reload keeps the pick", await t.eval(`$("#wheelResult").textContent`) === pick);
    await t.open("?page=code-selection");
    await t.until(`shown("#rules")`);
    t.check("the wheel's old address opens the page", await t.page() === "code-rules");
  },

  async google(t) {
    await t.google();
    await t.open("?page=code-practice&category=arrays-hashing");
    await t.until(`shown("#signin-btn")`);
    t.check("signed out, the lists are as before and the key glows", await t.eval(`$$("#problemList th").length === 7 && !$("#problemList [data-log]") && getComputedStyle($("#signin-btn")).animationName === "key-glow"`));
    await t.shot("google-signed-out");
    const right = (bar) => t.eval(`(() => { const a = $("#header-actions").getBoundingClientRect(), b = $("${bar}").getBoundingClientRect(); return b.right - a.right < 20 && a.right <= innerWidth; })()`);
    t.check("the key is at the right end of the page's bar", await right("#problemsCard .box-head"));
    await t.click("#signin-btn");
    await t.until(`shown("#account-menu-btn") && $$("#problemList th").length === 8`);
    t.check("a click signs in, asking for consent the first time", await t.eval(`testCalls.includes("signIn consent") && !shown("#signin-btn")`));
    const row = (name) => t.eval(`$$("#problemList tbody tr").find((r) => r.querySelector(".row-name").textContent === ${JSON.stringify(name)})?.innerText.replace(/\\s+/g, " ")`);
    const two = await row("Two Sum");
    t.check("a solved problem has ✅, its first date and its count: " + two, /^✅ \d\d-\d\d-\d\d ×2 Arrays & Hashing Two Sum/.test(two) && await t.eval(`!!$("#problemList .today-row [data-edit]") && $("#problemList .today-row .solved").title.includes("hash map · again")`));
    await t.shot("google-list");
    t.check("the card's row is Status, Type, search, Difficulty, List, and the counts are below the table", await t.eval(`[...$("#categoryFilter").children].map((e) => e.id || e.getAttribute("aria-label")).join() === "Status,Type,searchBox,Difficulty,List" && $("#problemsCard .problem-list").nextElementSibling.id === "categorySummary"`));
    t.check("each menu and the search box is as wide as its column", await t.eval(`(() => {
      const [number, solved, type, name, difficulty, list, duration] = $$("#problemList th").map((e) => e.getBoundingClientRect());
      const over = [[number, solved], [type, type], [name, name], [difficulty, difficulty], [list, duration]];
      return [...$("#categoryFilter").children].every((e, i) => { const r = e.getBoundingClientRect(); return Math.abs(r.left - over[i][0].left) < 1.5 && Math.abs(r.right + 8 - over[i][1].right) < 1.5 && e.scrollWidth <= e.clientWidth + 1; });
    })()`));
    t.check("the columns are Solved, Type, Problem, Difficulty, List, Duration", await t.eval(`$$("#problemList th").map((e) => e.textContent).filter(Boolean).join() === "Solved,Type,Problem,Difficulty,List,Duration"`));
    const cardTop = () => t.eval(`Math.round($("#problemsCard").getBoundingClientRect().top - $("#practiceBox").getBoundingClientRect().top) || 0`);
    t.check("the open category stays at the top when the progress cards appear above it: " + await cardTop(), Math.abs(await cardTop()) <= 12);
    await t.filter("#categoryFilter", "Status", "Solved");
    const summary = () => t.eval(`$("#categorySummary").textContent`), minutes = (s) => { const [h, m] = s.match(/\((\d+:\d+)/)[1].split(":"); return h * 60 + +m; };
    t.check("the counts are of the solved ones: " + await summary(), /^Solved 1 \(\d+:\d\d\) · Easy 1 \(\d+:\d\d\)$/.test(await summary()));
    await t.filter("#categoryFilter", "Status", "Unsolved");
    await t.filter("#categoryFilter", "Difficulty", "Medium");
    const left = await summary(), listed = await t.eval(`$$("#problemList td.minutes").map((e) => e.textContent.split(":")).reduce((n, [h, m]) => n + h * 60 + +m, 0)`);
    t.check("Unsolved and Medium: the counts are what is left to do: " + left, left.startsWith("Unsolved " + await t.eval(`$$("#problemList tbody tr").length`) + " (") && minutes(left) === listed && !/Easy|Hard/.test(left) && await t.eval(`((r) => r.height > 0 && r.bottom <= innerHeight)($("#categorySummary").getBoundingClientRect())`));
    await t.shot("google-unsolved");
    await t.filter("#categoryFilter", "Difficulty", "");
    await t.filter("#categoryFilter", "Status", "Solved");
    t.check("a shorter list does not move the page", Math.abs(await cardTop()) <= 12);
    t.check("Solved shows only those, in the address too", await t.eval(`$$("#problemList tbody tr").length === 1 && location.search.includes("status=Solved")`));

    await t.click("#account-menu-btn");
    await t.filter("#categoryFilter", "Status", "Solved");
    t.check("the menu stays open when the page is drawn again", await t.eval(`shown("#account-menu-dropdown")`));
    t.check("the menu has the name, the email and its items", await t.eval(`["Test Person", "test@example.com", "Updated ", "Refresh data", "Clear cache", "Works offline", "Rename spreadsheet", "Switch spreadsheet", "Open in Google Sheets", "Sign out"].every((s) => $("#account-menu-dropdown").innerText.includes(s))`));
    t.check("the menu is inside the window", await t.eval(`((r) => r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight)($("#account-menu-dropdown").getBoundingClientRect())`));
    await t.shot("google-menu");
    await t.key("Escape");
    t.check("Esc closes it", await t.eval(`!shown("#account-menu-dropdown")`));

    await t.open("?page=code-practice&category=tries");
    await t.until(`shown("#progressCards")`);
    t.check("a category opened by its address is at the top once the solves are loaded", Math.abs(await cardTop()) <= 12);
    await t.open("?page=code-practice");
    await t.until(`shown("#progressCards")`);
    t.check("still signed in after a reload, with the progress", await t.eval(`$("#leetcode-progress-meter-callout").textContent === "2/250" && $("#categorySummary").textContent.startsWith("Solved 2/250 (") && !$("#roadmapCard").textContent.includes("Solved")`));
    const ring = () => t.eval(`$("#solvedCount").textContent + $("#solvedOf").textContent + " " + $("#solvedLeft").textContent`);
    const point = (at, type) => t.eval(`($(${JSON.stringify(at)}).dispatchEvent(new PointerEvent(${JSON.stringify(type)})), true)`);
    t.check("Solved Problems has the ring, and a box per difficulty", await ring() === "2/250 248 left" && await t.eval(`$$(".solved-level").map((e) => e.textContent).join()`) === "Easy1/60,Medium1/155,Hard0/35");
    t.check("its three parts fill three quarters of a circle", await t.eval(`(() => { const n = $$(".ring-track").map((e) => parseFloat(e.style.strokeDasharray)); return n.length === 3 && Math.abs(n[0] + n[1] + n[2] + 11.8 - 197.92) < 0.1 && Math.abs(n[1] / n[0] - 155 / 60) < 0.01 && $$(".ring-fill")[2].style.opacity === "0"; })()`));
    t.check("Solved Problems, Progress and Daily Progress are cards of one width in the left window", await t.eval(`(() => { const [a, b, c] = ["solvedCard", "leetcode-progress-meter", "dailyCard"].map((id) => $("#" + id).getBoundingClientRect()); return a.bottom < b.top && b.bottom < c.top && a.width === b.width && b.width === c.width && c.right < $("#problemsCard").getBoundingClientRect().left; })()`));
    for (const width of [1920, 2560, 3840]) {
      await t.cdp("Emulation.setDeviceMetricsOverride", { width, height: 1080, deviceScaleFactor: 1, mobile: false });
      t.check(`at ${width}px Solved Problems and Progress fill the row, half each`, await t.eval(`(() => {
        const r = (e) => $(e).getBoundingClientRect(), all = r("#progressCards"), a = r("#solvedCard"), b = r("#leetcode-progress-meter"), near = (x, y) => Math.abs(x - y) < 1;
        return near(all.width, r("#roadmapCard").width) && near(a.left, all.left) && near(b.right, all.right) && near(a.width, b.width) && a.top === b.top && near(r(".solved-levels").right, a.right - parseFloat(getComputedStyle($("#solvedCard")).paddingRight));
      })()`));
      await t.shot("cards-" + width);
    }
    await t.cdp("Emulation.setDeviceMetricsOverride", { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
    await point(".solved-level.Medium", "pointerenter");
    t.check("pointing at Medium turns the ring into it", await ring() === "1/155 154 left" && await t.eval(`$(".ring-track.Easy").style.opacity === "0" && Math.abs(parseFloat($(".ring-track.Medium").style.strokeDasharray) - 197.92) < 0.1`));
    await sleep(500);
    await t.shot("google-ring-medium");
    await point(".solved-level.Medium", "pointerleave");
    await point("#solvedRing", "pointerenter");
    t.check("pointing at the ring shows the percentage", await ring() === "0.80% 248 left");
    await point("#solvedRing", "pointerleave");
    t.check("and it returns", await ring() === "2/250 248 left");
    await sleep(500);
    t.check("the heatmap has a cell a day, and today's solve", await t.eval(`$$("#leetcode-heatmap > span").length >= 21 && $$("#leetcode-heatmap > span").at(-1).textContent === "1" && $$("#leetcode-heatmap .heat-graded").length === 3`));
    t.check("each month of the heatmap starts in a column of its own", await t.eval(`(() => {
      const cells = $$("#leetcode-heatmap > span"), months = $$("#leetcode-heatmap-months > span");
      const firsts = cells.filter((c) => /^\\d\\d-\\d\\d-01:/.test(c.title));
      return months.length >= 3 && firsts.length === months.length && firsts.slice(1).every((c) => +c.style.gridColumnStart === +cells[cells.indexOf(c) - 1].style.gridColumnStart + 1);
    })()`));
    t.check("the roadmap shows counts and bars", await t.eval(`$('#roadmap a[href*="two-pointers"] .count').textContent.startsWith("1/13 (0:10/") && $$("#roadmap .roadmap-track").length === 36 && $$("#roadmap .roadmap-fill").length === 2 && !$("#roadmap .roadmap-fill.Extra")`));
    t.check("no two boxes of the roadmap touch", await t.eval(`(() => { const r = $$("#roadmap .roadmap-box").map((e) => e.getBBox()); return r.every((a, i) => r.every((b, j) => i === j || a.x + a.width < b.x || b.x + b.width < a.x || a.y + a.height < b.y || b.y + b.height < a.y)); })()`));
    // extra problems already in the sheet count in the blue bar, not in the 250
    const refresh = async (change, n) => {
      await t.eval(`((r) => { ${change}; localStorage.setItem("test-sheet", JSON.stringify(r)); })(JSON.parse(localStorage.getItem("test-sheet")))`);
      await t.click("#account-menu-btn"); await t.click("#refresh-btn");
      await t.until(`$$("#roadmap .roadmap-fill.Extra").length === ${n}`);
    };
    await refresh(`r.push(["Is Subsequence", r[2][1], "", "", "https://leetcode.com/problems/is-subsequence/"], ["132 Pattern", r[2][1], "", "", ""], ["Symmetric Tree", r[2][1], "", "", ""])`, 3);
    t.check("solved extra problems fill a blue bar under the green one, and leave the count of the 250", await t.eval(`(() => {
      const [green, blue] = $$('#roadmap a[href*="arrays-hashing"] .roadmap-fill'), at = (e) => e.getBoundingClientRect();
      return getComputedStyle(green).fill === "rgb(48, 209, 88)" && getComputedStyle(blue).fill === "rgb(10, 132, 255)" && at(blue).top >= at(green).bottom && at(blue).left === at(green).left &&
        $("#leetcode-progress-meter-callout").textContent === "2/250" && !$("#roadmap").textContent.includes("NaN") && /^Essential: 1\\/22 .*\\nExtra: 1\\/106 /.test($('#roadmap a[href*="arrays-hashing"] title').textContent);
    })()`));
    t.check("the extra problems have blue bars in Progress, below the green ones", await t.eval(`(() => {
      const says = (id) => $("#" + id + "-done").textContent + " " + $("#" + id + "-remaining").textContent, fill = (id) => getComputedStyle($("#" + id + " .progress-meter-fill"));
      const top = (id) => $("#" + id).getBoundingClientRect().top;
      return says("leetcode-extra-meter") === "3 515" && /^0:\\d\\d \\d+:\\d\\d$/.test(says("leetcode-extra-minutes-meter")) &&
        ["leetcode-extra-meter", "leetcode-extra-minutes-meter"].every((id) => fill(id).backgroundColor === "rgb(10, 132, 255)" && fill(id).backgroundImage === "none" && parseFloat(fill(id).width) > 0) && ["leetcode-progress-meter", "leetcode-minutes-meter"].every((id) => fill(id).backgroundColor === "rgb(48, 209, 88)" && fill(id).backgroundImage === "none") &&
        $$("#leetcode-progress-meter .progress-meter-stat-label").map((e) => e.textContent).join() === "essential solved,essential left,extra solved,extra left,essential watched,essential to watch,extra watched,extra to watch" && $("#leetcode-progress-meter-done").textContent === "2" &&
        top("leetcode-extra-meter") < top("leetcode-minutes-meter") && top("leetcode-minutes-meter") < top("leetcode-extra-minutes-meter");
    })()`));
    await t.eval(`($("#leetcode-progress-meter").scrollIntoView(), true)`); await sleep(300);
    await t.shot("google-progress");
    await t.eval(`($("#roadmapCard").scrollIntoView(), true)`);
    await t.shot("google-roadmap");
    await refresh("r.length -= 3", 0);

    // log, edit, delete, undo
    await t.problem(217, "Contains Duplicate");
    await t.until(`shown("#account-menu-btn")`);
    t.check("on the coding page the picture is right of My Code", await right("#editorBar") && await t.eval(`$("#header-actions").getBoundingClientRect().left >= $("#solutionSelect").getBoundingClientRect().right`));
    await t.shot("google-problem");
    await t.python();
    await t.type("class Solution:\n    def hasDuplicate(self, nums):\n        return len(set(nums)) < len(nums)\n    containsDuplicate = hasDuplicate\n");
    t.check("own code is accepted", (await t.run("#submitBtn")).startsWith("Accepted"));
    const sheet = () => t.eval(`JSON.parse(localStorage.getItem("test-sheet"))`);
    await t.until(`$("#undo-toast-message").textContent === "Accepted. Saved to your spreadsheet."`);
    let rows = await sheet();
    const mine = await t.code();
    t.check("an accepted Submit saves the date and the code, in a new last column", rows.length === 6 && rows[5][0] === "Contains Duplicate" && /^\d{4}-\d\d-\d\d$/.test(rows[5][1]) && rows[0][10] === "My Code" && rows[5][10] === mine && rows[5][8] === "" && rows[1][8] === "x" && rows[0][7] === "Duration");
    await t.shot("google-saved");
    await t.type(mine + "# again\n");
    await t.eval(`($("#undo-toast-message").textContent = "", true)`);
    await t.run("#submitBtn");
    await t.until(`$("#undo-toast-message").textContent === "Accepted. Saved to your spreadsheet."`);
    t.check("a second one the same day changes its row", (await sheet()).length === 6 && (await sheet())[5][10] === mine + "# again\n");
    await t.type("my own draft");
    await t.until(`!!$('#solutionSelect [label="My Code in the spreadsheet"] option')`);
    await t.choose(await t.eval(`$('#solutionSelect [label="My Code in the spreadsheet"] option').value`));
    t.check("the My Code menu opens the saved code", (await t.code()) === mine + "# again\n");
    await t.shot("google-saved-open");
    await t.choose("");
    t.check("and the draft is kept", (await t.code()) === "my own draft");
    await t.choose("0");
    await t.run("#submitBtn");
    await sleep(300);
    t.check("a solution from the menu is not saved as a solve", (await sheet())[5][10] === mine + "# again\n" && (await sheet()).length === 6);

    // the form
    await t.open("?page=code-practice&category=arrays-hashing");
    await t.until(`!!$('[data-log="valid-anagram"]')`);
    await t.eval(`($('[data-log="valid-anagram"]').click(), true)`);
    await t.until(`shown("#leetcode-modal")`);
    t.check("the form is filled from the problem", await t.eval(`$("#leetcode-problem").value === "Valid Anagram" && $("#leetcode-category").value === "Arrays & Hashing" && $("#leetcode-difficulty").value === "Easy" && $("#leetcode-link").value.endsWith("/valid-anagram/") && +$("#leetcode-minutes").value > 0`));
    await t.shot("google-form");
    await t.click("#leetcode-cancel-btn");
    await t.until(`$$("#problemList [data-edit]").length === 2`);
    const button = (name, kind) => t.eval(`($$("#problemList tbody tr").find((r) => r.querySelector(".row-name").textContent === ${JSON.stringify(name)}).querySelector("[data-${kind}]").click(), true)`);
    await button("Contains Duplicate", "edit");
    await t.until(`shown("#leetcode-modal")`);
    await t.eval(`($("#leetcode-notes").value = "edited", true)`);
    await t.click('#leetcode-form [type="submit"]');
    await t.until(`!shown("#leetcode-modal")`);
    rows = await sheet();
    t.check("Edit changes its own row", rows.length === 6 && rows[5][9] === "edited" && rows[5][10].endsWith("# again\n"));
    await t.eval("(window.confirm = () => true)");
    await button("Contains Duplicate", "delete");
    await t.until(`$$("#problemList [data-edit]").length === 1`);
    t.check("Delete removes it", (await sheet()).length === 5);
    await t.click("#undo-toast-btn");
    await t.until(`$$("#problemList [data-edit]").length === 2`);
    t.check("Undo brings it back", (await sheet())[5][9] === "edited" && (await sheet())[5][10].endsWith("# again\n"));

    await t.click("#account-menu-btn");
    await t.click("#signout-btn");
    await t.until(`shown("#signin-btn") && $$("#problemList th").length === 7`);
    t.check("Sign out clears the solves, the token and the file, and leaves the token valid for other apps", await t.eval(`!["code_token", "code_spreadsheet_id", "code_account_hint"].some((k) => localStorage.getItem(k)) && !testCalls.includes("revoke")`));
  },

  async account(t) {
    // no file chosen yet
    await t.google(false);
    for (const [address, box] of [["", "#modeBox"], ["?page=code-rules", "#rules"]]) {
      await t.open(address);
      await t.until(`shown("${box}") && !$("#signin-btn").hidden`);   // it is ready, in a bar that hides it
      await t.eval(`(dispatchEvent(new Event("resize")), true)`);
      t.check(`${box} has no key`, await t.eval(`!shown("#header-actions")`));
    }
    await t.open("?page=code-practice");
    await t.until(`shown("#signin-btn")`);
    await t.click("#signin-btn");
    await t.until(`shown("#file-gate")`);
    await t.shot("google-file-gate");
    t.check("without a file it asks for the Ledger spreadsheet", await t.eval(`shown("#select-sheet-btn") && shown("#get-template-btn")`));
    await t.click("#file-gate-close-btn");
    t.check("and can be closed", await t.eval(`!shown("#file-gate") && shown("#account-menu-btn")`));
    // a file already chosen on the same site is used
    await t.eval(`(localStorage.setItem("ledger_spreadsheet_id", "test-file"), true)`);
    await t.phone();
    await t.open("?page=code-practice");
    await t.until(`shown("#progressCards")`);
    const wide = () => t.eval(`document.documentElement.scrollWidth <= innerWidth && ["#practiceBox", "#roadmapView", "#problemsView"].every((e) => $(e).scrollWidth <= $(e).clientWidth)`);
    t.check("on a phone the file chosen in Ledger opens, and the cards fit", await wide());
    await t.shot("google-phone-roadmap");
    await t.open("?page=code-practice&category=arrays-hashing");
    await t.until(`$$("#problemList [data-edit]").length === 1`);
    await t.shot("google-phone-list");
    await t.open("?page=code-problem&problem=1");
    await t.until(`shown("#account-menu-btn")`);
    t.check("on a phone the picture is at the top right of the coding page", await t.eval(`((r) => r.width > 0 && r.top < 50 && r.right <= innerWidth && innerWidth - r.right < 30)($("#account-menu-btn").getBoundingClientRect())`));
    await t.click("#account-menu-btn");
    t.check("and its menu opens on the screen", await t.eval(`((r) => r.height > 100 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth)($("#account-menu-dropdown").getBoundingClientRect())`));
    await t.click("#account-menu-btn");
    await t.shot("google-phone-problem");
    await t.eval("(window.beforeClear = true)");
    await t.click("#account-menu-btn");
    await t.click("#clear-cache-btn");
    await t.until(`!window.beforeClear && shown("#account-menu-btn")`);
    t.check("Clear cache loads the app again, still signed in", await t.eval(`shown("#account-menu-btn")`));
    // an assessment has no account icon
    await t.open("?page=code-rules&challenge=1");
    await t.until(`shown("#confirmBtn")`);
    t.check("the rules have no account icon", await t.eval(`!shown("#header-actions")`));
    await t.click("#confirmBtn");
    await t.until(`!$("#gate") && !!$("#desc h1")`);
    const began = () => t.eval(`localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith("start:")))`), start = await began();
    await sleep(50);
    await t.click("#resetBtn"); await t.click("#resetBtn");
    t.check("Reset leaves an assessment's timer alone", !!start && await began() === start && await t.eval(`$("#resetBtn").textContent`) === "Reset");
    t.check("an assessment has no account icon", await t.eval(`!shown("#header-actions")`));
  },

  // Works offline: on a server of its own, which is then stopped.
  async offline(t) {
    const own = createServer(serve);
    await new Promise((r) => own.listen(0, "127.0.0.1", r));
    const site = `http://127.0.0.1:${own.address().port}/`;
    const open = async (address) => { await t.cdp("Page.navigate", { url: site + address }); await t.until(`location.href.startsWith("${site}") && document.readyState === "complete"`, 30000); };
    try {
      await t.google();
      await open("?page=code-practice");
      await t.until(`shown("#signin-btn")`);
      await t.click("#signin-btn");
      await t.until(`shown("#progressCards")`);
      await t.click("#account-menu-btn");
      await t.click("#offline-switch");
      await t.until(`$("#undo-toast-message").textContent === "Works offline is on."`, 90000);
      t.check("the app, every problem and Python are kept", await t.eval(`(await (await caches.open("code-app")).keys()).length > 300`));
      own.closeAllConnections();
      await new Promise((r) => own.close(r));
      await t.eval(`(localStorage.setItem("test-no-google", "1"), true)`);

      await open("?page=code-problem&problem=1");
      await t.until(`$("#desc h1")?.textContent === "Two Sum" && !!cm && shown("#account-menu-btn")`, 30000);
      await t.python();
      await t.choose("0");
      t.check("offline, a problem opens and its code runs", (await t.run("#submitBtn")).startsWith("Accepted"));
      await open("?page=code-practice");
      await t.until(`shown("#progressCards")`);
      t.check("offline, the solves are there", await t.eval(`$("#leetcode-progress-meter-callout").textContent === "2/250" && $("#last-updated").textContent.startsWith("Offline copy of ")`));
      await open("?page=code-practice&category=arrays-hashing");
      await t.until(`!!$('[data-log="contains-duplicate"]')`);
      await t.eval(`($('[data-log="contains-duplicate"]').click(), true)`);
      await t.until(`shown("#leetcode-modal")`);
      await t.click('#leetcode-form [type="submit"]');
      await t.until(`$$("#problemList [data-edit]").length === 2`);
      t.check("a solve logged offline waits on the device", await t.eval(`JSON.parse(localStorage.getItem("test-sheet")).length === 5 && $("#offline-send-btn").textContent === "1 solve to send"`));

      await new Promise((r) => own.listen(Number(new URL(site).port), "127.0.0.1", r));
      await t.eval(`(localStorage.removeItem("test-no-google"), true)`);
      await open("?page=code-practice&category=arrays-hashing");
      await t.until(`JSON.parse(localStorage.getItem("test-sheet")).length === 6 && $("#offline-send-btn").hidden`);
      const sent = await t.eval(`JSON.parse(localStorage.getItem("test-sheet"))[5]`);
      t.check("online again, it is sent once", sent[0] === "Contains Duplicate" && await t.eval(`JSON.parse(localStorage.getItem("code_offline_solves")).length === 0`));
      await t.until(`$("#undo-toast-message").textContent === "Sent to your sheet: 1 solve."`);
      await t.click("#account-menu-btn");
      await t.click("#offline-switch");
      await t.until(`$("#undo-toast-message").textContent === "Works offline is off."`);
      t.check("switched off, nothing is left", await t.eval(`(await caches.keys()).length === 0 && !(await navigator.serviceWorker.getRegistrations()).length`));
    } finally { own.closeAllConnections(); own.close(); }
  },

  async data(t) {
    await t.open("");
    const r = await t.eval(`(async () => {
      const { problems } = await (await fetch("data/manifest.json")).json(), bad = [], images = new Set();
      await Promise.all(problems.map(async (p) => {
        const res = await fetch("data/challenges/" + p.slug + ".json");
        if (!res.ok) return bad.push(p.slug);
        for (const m of (await res.text()).matchAll(/\\]\\((data\\/challenges\\/images\\/[^)]+)\\)/g)) images.add(m[1]);
      }));
      await Promise.all([...images].map(async (src) => { const i = new Image(); i.src = src; try { await i.decode(); } catch (e) { bad.push(src); } }));
      return { problems: problems.length, images: images.size, bad };
    })()`);
    t.check(`all ${r.problems} challenge files and ${r.images} images load`, r.problems >= 250 && r.images > 0 && !r.bad.length);
  },
};

/* ---------- run ---------- */
const names = process.argv.slice(2).length ? process.argv.slice(2) : [...new Set(["running", "judging1", "judging2", "report", "phone", ...Object.keys(GROUPS)])];
const unknown = names.filter((n) => !GROUPS[n]);
if (unknown.length) console.error("No such group: " + unknown.join(", ") + ". Groups: " + Object.keys(GROUPS).join(", "));
let passed = 0, failed = unknown.length;
const queue = names.filter((n) => GROUPS[n]);
async function lane() {
  for (let name; (name = queue.shift());) {
    const lines = [], start = Date.now();
    const check = (what, ok) => { if (ok) passed++; else { failed++; lines.push("  FAIL  " + what); } };
    let tab;
    try { tab = await openTab(check); await GROUPS[name](tab); }
    catch (e) { failed++; lines.push("  FAIL  stopped: " + e.message); }
    if (tab?.errors.length) { failed++; lines.push("  FAIL  errors in the page:\n" + tab.errors.join("\n")); }
    if (tab) await command("Target.disposeBrowserContext", { browserContextId: tab.browserContextId }).catch(() => {});
    console.log(`${lines.length ? "FAIL" : "OK  "}  ${name} (${((Date.now() - start) / 1000).toFixed(1)} s)` + (lines.length ? "\n" + lines.join("\n") : ""));
  }
}
await Promise.all([lane(), lane(), lane(), lane(), lane()]);
console.log(`${passed} passed, ${failed} failed`);
ws.close();
server.close();
chrome.removeAllListeners("exit");
await new Promise((r) => { chrome.once("exit", r); chrome.kill(); setTimeout(r, 3000); });
try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) {}
process.exit(failed ? 1 : 0);
