/* The gate: the layer with every page before the coding page, one shown at a time. */
import { Board } from "../coding/board.js";
import { pauseTutorial } from "../coding/tutorial.js";
import { backTo, href, plainClick, replaceAddress } from "../core/router.js";
import { $ } from "../core/utils.js";
import { placeAccount } from "../google/account.js";

export const TITLE = "Code";
const HOME_TITLE = document.title;
// page -> its screen in the gate, its title, the page its ‹ Back opens, and whether it has no account icon
const PAGES = {
  mode:     { box: "modeBox",     title: () => HOME_TITLE, noAccount: true },
  "code-rules":     { box: "rules",       title: () => "Code Assessment Rules – " + TITLE,     up: () => href("mode"), noAccount: true },
  "code-report":    { box: "reportBox",   title: () => "Assessment Report – " + TITLE,         up: () => href("mode") },
  license:  { box: "licenseBox",  title: () => "License – " + TITLE, up: () => (history.state && history.state.prev) || href("mode") },
  privacy:  { box: "privacyBox",  title: () => "Privacy – " + TITLE, up: () => (history.state && history.state.prev) || href("mode") },
  "code-practice":  { box: "practiceBox", title: (c) => (c || "Roadmap") + " – Code Practice – " + TITLE, up: () => href("mode") },
};

// The canonical address (and og:url): a practice page's own address, as sitemap.xml lists it;
// every other page, the mode dial and the assessment's steps, the site's home. A challenge in
// the assessment pool is also a practice problem, but its page is never indexed (noindex).
const SITE = document.querySelector('link[rel="canonical"]').href;
const ROBOTS = document.querySelector('meta[name="robots"]').content;
export function setCanonical(indexed, hidden) {
  const q = new URLSearchParams(location.search);
  if (q.has("search")) q.delete("category");   // the search's Type
  for (const k of ["search", "difficulty", "list", "status"]) q.delete(k);   // the same page, showing less of it
  const url = indexed && !hidden ? SITE + "?" + q : SITE;
  document.querySelector('link[rel="canonical"]').href = url;
  document.querySelector('meta[property="og:url"]').content = url;
  document.querySelector('meta[name="robots"]').content = hidden ? "noindex, follow" : ROBOTS;
}

// The bar at the top right: of two windows side by side the right one's, of two stacked the first's.
function topRightBar(box) {
  const bars = [...box.querySelectorAll(".box-head")].map((bar) => [bar, bar.getBoundingClientRect()]).filter(([, r]) => r.height);
  return bars.sort(([, a], [, b]) => a.top - b.top || b.right - a.right)[0][0];
}
// The coding page's: on a phone the tabs at its top, as the editor's bar is at the bottom there.
const codingBar = () => $(getComputedStyle($("phoneTabs")).display === "none" ? "editorBar" : "phoneTabs");
addEventListener("resize", () => {
  if (!$("gate") || $("gate").hidden) return placeAccount(codingBar());
  const page = Object.values(PAGES).find((p) => !$(p.box).hidden);
  if (page) placeAccount(topRightBar($(page.box)), page.noAccount);
});

let shownPage = null;
// Shows one screen of the gate, with its address, title and ‹ Back, and moves the focus to its title.
export function showGate(page, params, titleArg) {
  Board.close();
  pauseTutorial();
  replaceAddress(href(page, params));
  const box = $(PAGES[page].box);
  $("gate").hidden = false;
  for (const k in PAGES) $(PAGES[k].box).hidden = k !== page;
  placeAccount(topRightBar(box), PAGES[page].noAccount);
  document.title = PAGES[page].title(titleArg);
  setCanonical(page === "code-practice" || page === "privacy" || page === "license");
  const back = box.querySelector(".back");
  if (back) back.setAttribute("href", PAGES[page].up());
  if (shownPage !== null && shownPage !== page) {   // not at a search or another category, so the focus stays
    const h = box.querySelector("h2");
    h.tabIndex = -1;
    h.focus({ preventScroll: true });
  }
  shownPage = page;
}
// The coding page takes over: in practice the gate is kept for ‹ Back, in an assessment it is removed.
export function hideGate() {
  $("gate").hidden = true;
  placeAccount(codingBar());
  shownPage = "code-problem";
}
export function hideGatePages() { for (const k in PAGES) $(PAGES[k].box).hidden = true; }
export function removeGate() { $("privacyLink").hidden = true; for (const id of ["licenseLink", "homeLink"]) $(id).removeAttribute("href"); placeAccount(codingBar()); $("gate").remove(); }

// Every page's ‹ Back: a link to the page before, so it can also open in a new tab.
document.querySelectorAll(".gatebox .back").forEach((a) => a.addEventListener("click", (e) => {
  if (!plainClick(e)) return;
  e.preventDefault();
  backTo(a.getAttribute("href"));
}));
$("problemBack").addEventListener("click", (e) => {
  if (!plainClick(e)) return;
  e.preventDefault();
  backTo($("problemBack").getAttribute("href"));
});
