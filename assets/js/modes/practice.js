/* Practice: roadmap and problem list, two windows of one page -> coding. Everything shown here comes from data/manifest.json
   and data/categories.json (see core/catalog.js), and, signed in, the solves of the account's
   Ledger spreadsheet (see google/leetcode.js). */
import { focusEditor } from "../coding/editor.js";
import { loadProblem, loadStub, showLoadError } from "../coding/problem.js";
import { onSubmit } from "../coding/runner.js";
import { renderSolutions } from "../coding/solutions.js";
import { startTimer } from "../coding/timer.js";
import { categoryBySlug, categoryOf, listChallenges, PRACTICE, problemByKey, problemKey, problemsIn } from "../core/catalog.js";
import { addRoutes, go, href, readAddress, render, replaceAddress } from "../core/router.js";
import { practising, state } from "../core/state.js";
import { $, esc } from "../core/utils.js";
import { logAt, openLeetcodeForm } from "../google/leetcode-form.js";
import { ensureAccessToken, isSignedIn } from "../google/auth.js";
import { getActiveSpreadsheetId } from "../google/drive.js";
import { leetcodeCount, leetcodeSolves, onSolvesChange, saveAccepted, tracking } from "../google/leetcode.js";
import { shortYearDate, showToast, showUndoToast } from "../google/ui.js";
import { hideGate, setCanonical, showGate, TITLE } from "./gate.js";
import { countBy, drawFilter, drawList, knownDifficulty, knownList, knownStatus, onList, withDifficulty, withStatus } from "./problem-list.js";
import { drawProgress } from "./progress.js";
import { drawRoadmap } from "./roadmap.js";
import { find, showSearch } from "./search.js";

export function drawPractice() {
  const hrefOf = (c) => href("code-practice", { category: c.slug });
  const solves = leetcodeSolves();
  drawProgress();
  drawRoadmap($("roadmap"), hrefOf);
  // the same categories as a list, which a phone shows instead of the map
  $("roadmapList").innerHTML = PRACTICE.categories.map((c) =>
    `<a data-nav href="${esc(hrefOf(c))}">${esc(c.name)}<span class="hint">${tracking() ? leetcodeCount(problemsIn(c), solves) : problemsIn(c).length + " problems"}</span></a>`).join("");
}

// The solves were loaded, changed or cleared: what is on the page is drawn again, where it was scrolled.
onSolvesChange(() => {
  // in a narrow window the list is below the cards: it stays where it is though they come, go or change
  const view = $("practiceBox"), listTop = () => $("problemsCard").getBoundingClientRect().top;
  const before = view.scrollTop > 0 ? listTop() : null, untouched = view.scrollTop === openedAt;   // not scrolled since a list was opened
  drawPractice();
  shownList = null;
  listSavedCodes();
  if (practising() && state.problem) renderSolutions();
  if (state.assessing || readAddress().page !== "code-practice") return;
  render();
  if (untouched && opened !== null) openCard("problemsCard");
  else if (before !== null) view.scrollTop += listTop() - before;
});

/* ---------- saving a solve from the coding page ---------- */
// Signed in, your own accepted code is saved as today's solve; a solution opened from the menu is not one.
async function saveSubmitted(p, code) {
  try {
    const row = await saveAccepted(p, code);
    showUndoToast(row < 0 ? "Accepted. Saved on this device until you are online." : "Accepted. Saved to your spreadsheet.",
      () => { const log = logAt(row); if (log) openLeetcodeForm(log); }, false, "✏️ Edit");
  } catch (err) {
    // From this click the sign-in window may open, if the token has ended.
    showUndoToast(`Accepted, but not saved: ${err.message}`, async () => {
      if (await ensureAccessToken()) saveSubmitted(p, code); else showToast("Not signed in", true);
    }, true, "🔁 Try again");
  }
}
onSubmit((out) => {
  const signedIn = tracking() || (isSignedIn() && getActiveSpreadsheetId());
  if (out.status === "Accepted" && out.own && signedIn && practising()) saveSubmitted(state.practiceProblem, out.code);
});
// The open problem's saved code, newest first, for the My Code menu.
function listSavedCodes() {
  const logs = (state.practiceProblem && leetcodeSolves().get(state.practiceProblem.slug)) || [];
  const saved = logs.filter((l) => l.code).reverse().map((l) => ({ name: "My Code " + shortYearDate(l.date), code: l.code, slug: l.slug, mine: true }));
  // the one now open stays the same choice when the sheet is read again
  const open = state.solution?.mine && state.solution.slug === state.practiceProblem?.slug ? state.solution : null, i = open ? saved.findIndex((s) => s.name === open.name && s.code === open.code) : -1;
  if (open) saved.splice(Math.max(i, 0), i < 0 ? 0 : 1, open);
  state.savedCodes = saved;
}

let shownList = null, scrolledList = null;
let opened = null;     // the category, or "" for a search in all of them, that the list was opened for
let openedAt = null;   // where openCard scrolled the page to
function openCard(id) {
  $(id).scrollIntoView();
  openedAt = $("practiceBox").scrollTop;
}
// The problems window: one category's problems, or all of them when c is null, that match the search.
function showProblems(c, search, difficulty, list, status) {
  const category = c && c.slug, now = category ?? (search ? "" : null);
  // A category or search opened from the roadmap or by its address: in a narrow window, where the
  // list is below the roadmap, it is scrolled to, and Back scrolls to the roadmap again. A choice in the list itself scrolls nothing.
  const chosenHere = $("problemsCard").contains(document.activeElement);
  const moved = opened !== now && !chosenHere;
  opened = now;
  drawProblems(c, category, search, difficulty, list, status);
  if (!moved) return;
  if (now !== null) $("categoryTitle").focus({ preventScroll: true });
  const stacked = getComputedStyle($("practiceBox")).flexDirection === "column";
  if (now !== null || stacked) openCard(now !== null ? "problemsCard" : "roadmapCard");
}
function drawProblems(c, category, search, difficulty, list, status) {
  const key = [category, search, difficulty, list, status].map((v) => v || "").join("\n");
  if (shownList === key) return;   // coming back to it keeps its scroll position
  shownList = key;
  const found = (search ? find(search) : PRACTICE.problems).filter((p) => !c || p.category === category);
  $("categoryTitle").textContent = c ? c.name : "Problems";
  drawFilter($("categoryFilter"), { category, difficulty, list, status: knownStatus(status) }, (chosen) => href("code-practice", { search, ...chosen }));
  const matching = withStatus(withDifficulty(found, difficulty), knownStatus(status)), shown = onList(matching, list);
  drawList($("problemList"), shown, !!search, { count: matching.length, href: href("code-practice", { search, category, difficulty, list: "All", status }) });
  if (scrolledList !== key) $("problemsView").scrollTop = 0;   // another list, not the same one with new solves
  scrolledList = key;
  $("categorySummary").textContent = countBy(shown, knownStatus(status));   // of what is shown: with Unsolved, what is left to do
}

async function showPracticeProblem(p) {
  replaceAddress(href("code-problem", { problem: problemKey(p) }));
  document.title = p.title + " – Code Practice – " + TITLE;
  setCanonical(true);
  listChallenges().then((pool) => { if (state.practiceProblem === p && pool.includes(p.slug)) setCanonical(true, true); }, () => {});
  hideGate();
  // ‹ Back: the list or search results it was opened from; after a direct link, its category
  const from = history.state && history.state.prev;
  const up = /^\?page=code-practice\b/.test(from || "") ? from
    : categoryOf(p) ? href("code-practice", { category: categoryOf(p).slug, list: p.list === PRACTICE.lists[0] ? null : p.list }) : href("code-practice");
  $("problemBack").hidden = false;
  $("problemBack").setAttribute("href", up);
  // the count-up timer, per problem; it keeps running across Back, Forward and reloads
  startTimer("practice-start:" + p.slug);
  if (state.practiceProblem === p) return;   // Back then Forward to the same problem keeps its results
  state.practiceProblem = p;
  state.preloaded = null;
  listSavedCodes();
  // data/challenges/<slug>.json; a problem without one yet shows its name and links only
  try { await loadProblem(p.slug); }
  catch (e) { if (state.practiceProblem !== p) return; if (e.notFound) loadStub(p); else showLoadError(e); }
  if (state.practiceProblem !== p) return;   // another problem was opened meanwhile
  focusEditor();
}

addRoutes({
  "code-practice"({ search, category, difficulty, list, status }) {
    const c = categoryBySlug(category) || null;
    category = c && c.slug;
    difficulty = knownDifficulty(difficulty);
    list = knownList(list);
    // Before the solves are loaded the address keeps the status it asks for.
    search = search?.trim() ? search : null;
    showGate("code-practice", { search, category, difficulty, list: list === PRACTICE.lists[0] ? null : list, status }, !search && c ? c.name : null);
    showSearch(search || "");
    drawProgress();   // the heatmap scrolls to today only while it is shown
    showProblems(c, search, difficulty, list, status);
  },
  // the category page's address before it became a card of the roadmap page
  "code-category"({ category, difficulty, list, status }) {
    go(href("code-practice", { category, difficulty, list, status }), true);
  },
  "code-problem"({ problem }) {
    const p = problemByKey(problem);
    return p ? showPracticeProblem(p) : go(href("code-practice"), true);
  },
});
