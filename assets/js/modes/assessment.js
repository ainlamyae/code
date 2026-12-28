/* Assessment: the rules and the wheel, two cards of one page, and the coding page in full screen. */
import { focusEditor } from "../coding/editor.js";
import { loadProblem, renderDescription, renderMenus, showLoadError } from "../coding/problem.js";
import { openSolution } from "../coding/solutions.js";
import { startTimer } from "../coding/timer.js";
import { listChallenges, prettyName } from "../core/catalog.js";
import { enterFullscreen } from "../core/fullscreen.js";
import { addRoutes, go, href, pushAddress, readAddress, replaceAddress } from "../core/router.js";
import { state } from "../core/state.js";
import { $, session } from "../core/utils.js";
import { startCheatWatch } from "./cheat-watch.js";
import { hideGatePages, removeGate, showGate, TITLE } from "./gate.js";
import { startReport } from "./report.js";
import { spinWheel } from "./wheel.js";

let challengeReady = null;   // resolves when the assessment's challenge is loaded and shown

// The wheel's pick is kept for this tab, so neither Back nor a reload re-rolls the challenge;
// a new tab spins again.
const keptPick = () => session.get("assessment-pick");
// Loads an assessment's challenge behind the rules, once.
function preload(name) {
  if (state.preloaded === name) return;
  state.preloaded = name;
  challengeReady = loadProblem(name);
  challengeReady.catch(() => {});
}

/* The wheel, beside the rules. It has no names until the rules are agreed to, so nobody reads them
   knowing the challenges. It spins once per tab; after that, and whenever the page is reached again
   with Back, Forward or a reload, it is at rest on the pick, which the address then names. "Begin"
   opens the coding page: full screen needs that click. */
async function pickWithWheel() {
  const names = await listChallenges();
  const buf = new Uint32Array(1); crypto.getRandomValues(buf);
  const target = buf[0] % names.length;
  $("wheelCard").classList.remove("waiting");
  $("wheelCard").scrollIntoView({ block: "nearest" });   // on a phone it is below the rules
  await spinWheel($("wheel"), names.map(prettyName), target, 4200);
  session.set("assessment-pick", names[target]);
  replaceAddress(href("code-rules", { challenge: names[target] }));
  wheelStopped(names[target]);
}
function wheelStopped(name) {
  $("wheelResult").textContent = prettyName(name);
  $("beginBtn").disabled = false;
  $("beginBtn").focus();
  preload(name);
}
// Before the rules are agreed to: a "?" in place of every name.
async function hideWheelNames() {
  $("wheelResult").textContent = "";
  $("wheelCard").classList.add("waiting");
  const names = await listChallenges();
  if (!$("confirmBtn").disabled) await spinWheel($("wheel"), names.map(() => "?"), 0, 0);
}
// This tab's pick again: agreed to already, and at rest without spinning.
async function showWheelAt(name) {
  const names = await listChallenges(), target = names.indexOf(name);
  if (target < 0) return;
  await spinWheel($("wheel"), names.map(prettyName), target, 0);
  wheelStopped(name);
}

// The coding page, in full screen. Called from a click, so full screen is allowed.
async function beginAssessment() {
  state.assessing = true;   // from here, Back and Forward reload the page (see the popstate listener)
  state.practiceProblem = null;   // practice may have run in this tab first
  // ‹ Back opens the page before: the rules, with the wheel at rest unless the link named the challenge
  const up = href("code-rules", { challenge: state.preloaded });
  $("problemBack").hidden = false;
  $("problemBack").setAttribute("href", up);
  enterFullscreen();
  hideGatePages();
  $("logBtn").hidden = true;
  try { await challengeReady; } catch (e) { showLoadError(e); }
  removeGate();
  pushAddress(href("code-assessment", { challenge: state.preloaded }));
  // practice may have left this same problem open with a solution in the editor: back to the own code
  if (state.problem) {
    openSolution(null); renderMenus(); renderDescription();
    document.title = state.problem.title + " – Code Assessment – " + TITLE;
    const start = startTimer("start:" + state.challengeName);
    startCheatWatch(start);
    startReport(start);
  }
  focusEditor();
}

$("confirmBtn").onclick = async () => {
  $("confirmBtn").disabled = true;
  state.assessing = true;   // full screen waits for the coding page: "Begin", or below for a named challenge
  // a challenge the interviewer put in the link: no wheel
  const named = readAddress().challenge;
  if (named) { preload(named); return beginAssessment(); }
  try { await pickWithWheel(); }
  catch (e) { challengeReady = Promise.reject(e); beginAssessment(); }
};
$("beginBtn").onclick = () => { $("beginBtn").disabled = true; beginAssessment(); };

addRoutes({
  "code-rules"({ challenge }) {
    // the address names a challenge when the link did, or once the wheel has picked it in this tab
    const picked = !!challenge && challenge === keptPick();
    if (challenge) preload(challenge);
    $("wheelCard").hidden = !!challenge && !picked;
    $("wheelCard").classList.remove("waiting");
    $("confirmBtn").disabled = picked;
    $("confirmBtn").textContent = challenge && !picked ? "I Agree and Begin" : "I Agree and Spin";
    $("beginBtn").disabled = true;
    showGate("code-rules", { challenge });
    if (picked) showWheelAt(challenge).catch(() => {});
    else if (!challenge) hideWheelNames().catch(() => {});
  },
  // the wheel's address before it joined the rules
  "code-selection"({ challenge }) { go(href("code-rules", { challenge }), true); },
  // An assessment's coding page needs a click (full screen). Reached by Forward or a reload,
  // it steps back to the page before it, where "Begin" continues; otherwise the rules.
  "code-assessment"({ challenge }) {
    const rules = href("code-rules", { challenge });
    if (challenge && challenge === keptPick() && history.state && history.state.prev === rules) return history.back();
    return go(rules, true);
  },
});
