/* The problems card's search box: the problems whose name or LeetCode number matches, narrowed by
   the card's menus. The search is part of the address, so Back returns to it. */
import { PRACTICE } from "../core/catalog.js";
import { go, href, readAddress } from "../core/router.js";
import { $ } from "../core/utils.js";

const WAIT = 200;   // ms after the last key; browsers limit how often an address may change
const box = $("searchBox");

// "Pow(x, n)" is found by "pow x", "3Sum" by "3 sum", and problem 1863 by "18"
const words = (s) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
export function find(query) {
  const asked = words(query), joined = asked.join("");
  if (!joined) return [];
  // the exact number first, then names that start with the query, then the rest in list order
  const rank = (p) => (String(p.id) === joined ? 0 : words(p.title).join("").startsWith(joined) ? 1 : 2);
  return PRACTICE.problems.filter((p) => {
    const name = words(p.title).join("");
    return name.includes(joined) || asked.every((w) => name.includes(w)) || (/^\d+$/.test(joined) && String(p.id).startsWith(joined));
  }).map((p) => [rank(p), p]).sort((a, b) => a[0] - b[0]).map(([, p]) => p);
}

// The box shows the address's search; the problems card lists what it finds.
export function showSearch(query) { if (box.value !== query) box.value = query; }

let wait = null;
function search() {
  clearTimeout(wait);
  const { page, category, difficulty, list, status } = readAddress();
  if (page !== "code-practice") return;   // a problem was opened before the wait was over
  go(href("code-practice", { search: box.value.trim() && box.value, category, difficulty, list, status }), true);
}
box.addEventListener("input", () => { clearTimeout(wait); wait = setTimeout(search, WAIT); });
box.addEventListener("keydown", (e) => { if (e.key === "Enter") search(); });
