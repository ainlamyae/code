/* The Tutorial pane, in practice only: the problem's video under its description, played in the
   page by YouTube's own player (youtube-nocookie.com). It takes no quality from a page, only from
   its ⚙ menu, and remembers the one chosen there. The video's id is the manifest's `youtube`.
   Served by tools/offline.py, the manifest also has `videos`, the address of the downloaded ones,
   which play first; one that is not downloaded plays from YouTube. */
import { PRACTICE } from "../core/catalog.js";
import { practising, state } from "../core/state.js";
import { $ } from "../core/utils.js";

const PLAYER = "https://www.youtube-nocookie.com";
const SPEED = 1.25;
const body = $("tutorial");
const player = () => body.querySelector("iframe");
const send = (message) => player()?.contentWindow.postMessage(JSON.stringify(message), PLAYER);
const command = (func, ...args) => send({ event: "command", func, args });

// For the problem now shown: its video, or no pane in an assessment or when it has none.
export function renderTutorial() {
  const p = practising() ? state.practiceProblem : null, has = !!(p && p.youtube);
  $("tutorialPane").hidden = $("gt").hidden = $("tutorialPhoneTab").hidden = !has;
  body.innerHTML = "";
  if (has) (PRACTICE.videos ? showFile : showYouTube)(p);
}
function showFile(p) {
  const video = document.createElement("video");
  Object.assign(video, { controls: true, playsInline: true, preload: "metadata", title: "Tutorial: " + p.title });
  video.defaultPlaybackRate = SPEED;   // what loading the file sets the speed to
  video.addEventListener("error", () => { if (video.isConnected) showYouTube(p); });
  video.src = PRACTICE.videos.replace("{slug}", encodeURIComponent(p.slug));
  body.replaceChildren(video);
}
function showYouTube(p) {
  if (!navigator.onLine) {
    body.innerHTML = `<p class="hint">This video needs Internet.</p>`;
    addEventListener("online", () => { if (state.practiceProblem === p && body.querySelector(".hint")) showYouTube(p); }, { once: true });
    return;
  }
  // the player refuses to start (error 153) when it is not told which site it is on
  body.innerHTML = `<iframe src="${PLAYER}/embed/${encodeURIComponent(p.youtube)}?rel=0&amp;playsinline=1&amp;enablejsapi=1"
    title="Tutorial video" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"
    allow="encrypted-media; fullscreen; picture-in-picture" allowfullscreen></iframe>`;
  player().title = "Tutorial: " + p.title;
  greet(player());
}
// Asks the player to report to this page, again until it is ready: it misses what is sent too early.
let ready = false;
function greet(frame) {
  ready = false;
  let tries = 0;
  frame.addEventListener("load", () => {
    const timer = setInterval(() => {
      if (ready || frame !== player() || ++tries > 100) return clearInterval(timer);
      send({ event: "listening" });
    }, 300);
  });
}
// The speed is set once, when the player is ready, so another one chosen in its menu stays.
addEventListener("message", (e) => {
  if (e.origin !== PLAYER || e.source !== player()?.contentWindow) return;
  let m;
  try { m = JSON.parse(e.data); } catch (err) { return; }
  if (!ready && (m.event === "onReady" || m.event === "initialDelivery")) {
    ready = true;
    command("setPlaybackRate", SPEED);
  }
});
// The coding page stays loaded behind the others, where the video must not play on.
export function pauseTutorial() {
  body.querySelector("video")?.pause();
  command("pauseVideo");
}
