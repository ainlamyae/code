/* A table of problems and the Type and Difficulty menus above it, for the problem lists and for search results. */
import { categoryOf, PRACTICE, problemKey, problemLinks } from "../core/catalog.js";
import { go, href, plainClick } from "../core/router.js";
import { esc } from "../core/utils.js";

// "22 problems · Easy 3 · Medium 18 · Hard 1", in the manifest's order of difficulties
export const countBy = (list) => list.length + (list.length === 1 ? " problem" : " problems") + " · " + PRACTICE.difficulties
  .map((d) => d + " " + list.filter((p) => p.difficulty === d).length).join(" · ");
// a difficulty named in an address, or null for all of them
export const knownDifficulty = (d) => (PRACTICE.difficulties.includes(d) ? d : null);
export const withDifficulty = (list, d) => (d ? list.filter((p) => p.difficulty === d) : list);

// The Type and Difficulty menus; hrefOf({ category, difficulty }) is the address a choice opens, in place of this one.
export function drawFilter(bar, category, difficulty, hrefOf) {
  const menu = (label, all, options, chosen) => `<select class="btn dropdown" aria-label="${label}"><option value="">${all}</option>` +
    options.map(([value, name]) => `<option value="${esc(value)}"${value === chosen ? " selected" : ""}>${esc(name)}</option>`).join("") + `</select>`;
  bar.innerHTML = menu("Type", "All Types", PRACTICE.categories.map((c) => [c.slug, c.name]), category) +
    menu("Difficulty", "All Difficulties", PRACTICE.difficulties.map((d) => [d, d]), difficulty);
  const [type, level] = bar.children;
  for (const select of [type, level]) select.addEventListener("change", () => {
    go(hrefOf({ category: type.value || null, difficulty: level.value || null }), true);
    bar.querySelector(`[aria-label="${select.getAttribute("aria-label")}"]`).focus();   // the menus were drawn again
  });
}

// The columns: #, Problem, Type, Difficulty, Duration and the links. The # of a search result is the LeetCode number that can be searched for. In study
// order a line shows where the next category starts; search results are in order of match.
export function drawList(table, list, isSearch) {
  const starts = (p, i) => !isSearch && i > 0 && p.category !== list[i - 1].category;
  table.innerHTML = `<thead><tr><th></th><th>Problem</th><th>Type</th><th>Difficulty</th><th>Duration</th><th></th></tr></thead><tbody>` +
    list.map((p, i) =>
      `<tr${starts(p, i) ? ' class="category-start"' : ""}><td class="number hint">${isSearch ? p.id ?? "" : i + 1}</td>` +
      `<td class="name"><a class="row-name" data-nav href="${href("code-problem", { problem: problemKey(p) })}">${esc(p.title)}</a></td>` +
      `<td class="category hint">${esc((categoryOf(p) || {}).name || "")}</td>` +
      `<td class="diff ${esc(p.difficulty)}">${esc(p.difficulty)}</td><td class="minutes">${p.minutes ? p.minutes + " min" : ""}</td>` +
      `<td><span class="links">${problemLinks(p)}</span></td></tr>`).join("") + `</tbody>`;
  if (!list.length) table.innerHTML = `<tbody><tr class="none"><td class="hint">No problem found.</td></tr></tbody>`;
  // a click anywhere else on a row opens the problem, as its name does
  table.querySelectorAll("tbody tr:not(.none)").forEach((tr) => tr.addEventListener("click", (e) => {
    if (e.target.closest("a") || !plainClick(e)) return;
    go(tr.querySelector(".row-name").getAttribute("href"));
  }));
  table.closest(".problem-list").scrollTop = 0;
}
