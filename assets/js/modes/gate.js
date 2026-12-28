/* The gate: the layer with every page before the coding page, one shown at a time. */
import { Board } from "../coding/board.js";
import { backTo, href, plainClick, replaceAddress } from "../core/router.js";
import { $ } from "../core/utils.js";
import { placeAccount } from "../google/account.js";

export const TITLE = "Coding Interview Sandbox";
const HOME_TITLE = document.title;
// page -> its screen in the gate, its title, and the page its ‹ Back opens
const PAGES = {
  mode:     { box: "modeBox",     title: () => HOME_TITLE },
  "code-rules":     { box: "rules",       title: () => "Code Assessment Rules – " + TITLE,     up: () => href("mode") },
  "code-selection": { box: "wheelBox",    title: () => "Challenge Selection – " + TITLE,       up: () => href("code-rules") },
  "code-report":    { box: "reportBox",   title: () => "Assessment Report – " + TITLE,         up: () => href("mode") },
  "code-practice":  { box: "practiceBox", title: () => "Roadmap – Code Practice – " + TITLE,   up: () => href("mode") },
  "code-category":  { box: "categoryBox", title: (c) => c + " – Code Practice – " + TITLE,     up: () => href("code-practice") },
};

// The canonical address (and og:url): a practice page's own address, as sitemap.xml lists it;
// every other page, the mode dial and the assessment's steps, the site's home. A challenge in
// the assessment pool is also a practice problem, but its page is never indexed (noindex).
const SITE = document.querySelector('link[rel="canonical"]').href;
const ROBOTS = document.querySelector('meta[name="robots"]').content;
export function setCanonical(indexed, hidden) {
  const q = new URLSearchParams(location.search);
  if (q.get("page") === "code-practice") q.delete("category");   // the search's Type
  q.delete("search"); q.delete("difficulty");   // the same page, showing less of it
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
addEventListener("resize", () => {
  const box = $("gate") && !$("gate").hidden && Object.values(PAGES).map((p) => $(p.box)).find((b) => !b.hidden);
  if (box) placeAccount(topRightBar(box));
});

let shownPage = null;
// Shows one screen of the gate, with its address, title and ‹ Back, and moves the focus to its title.
export function showGate(page, params, titleArg) {
  Board.close();
  replaceAddress(href(page, params));
  const box = $(PAGES[page].box);
  $("gate").hidden = false;
  for (const k in PAGES) $(PAGES[k].box).hidden = k !== page;
  placeAccount(topRightBar(box));
  document.title = PAGES[page].title(titleArg);
  setCanonical(page === "code-practice" || (page === "code-category" && !!params.category));   // the list of all is not in sitemap.xml
  const back = box.querySelector(".back");
  if (back) back.setAttribute("href", PAGES[page].up());
  const name = page + ((page === "code-category" && params.category) || "");   // not the search, so typing keeps the focus
  if (shownPage !== null && shownPage !== name) {
    const h = box.querySelector("h2");
    h.tabIndex = -1;
    h.focus({ preventScroll: true });
  }
  shownPage = name;
}
// The coding page takes over: in practice the gate is kept for ‹ Back, in an assessment it is removed.
export function hideGate() {
  $("gate").hidden = true;
  placeAccount($("editorBar"));
  shownPage = "code-problem";
}
export function hideGatePages() { for (const k in PAGES) $(PAGES[k].box).hidden = true; }
export function removeGate() { placeAccount($("editorBar")); $("gate").remove(); }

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
