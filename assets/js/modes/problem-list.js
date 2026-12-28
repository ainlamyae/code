/* A table of problems and the Type, Difficulty and List menus above it, for the practice page's problems card. */
import { categoryOf, PRACTICE, problemKey, problemLinks } from "../core/catalog.js";
import { go, href, plainClick } from "../core/router.js";
import { $, esc } from "../core/utils.js";
import { deleteLeetcodeLog, logAt, openLeetcodeForm } from "../google/leetcode-form.js";
import { formatLeetcodeHours, leetcodeMinutes, leetcodeSolves, solvedSummary, tracking } from "../google/leetcode.js";
import { isoFromDate, shortYearDate } from "../google/ui.js";

// What a list adds up to: "22 problems · Easy 3 · Medium 18 · Hard 1", in the manifest's order of
// difficulties; once the solves are loaded, how many are solved, or left, and their video time
export const countBy = (list, status) => tracking() ? solvedSummary(list, status) : [list.length + (list.length === 1 ? " problem" : " problems"),
  ...PRACTICE.difficulties.map((d) => [d, list.filter((p) => p.difficulty === d).length]).filter(([, n]) => n).map(([d, n]) => d + " " + n)].join(" · ");
// a difficulty named in an address, or null for all of them
export const knownDifficulty = (d) => (PRACTICE.difficulties.includes(d) ? d : null);
// the same for solved or not, which only a signed-in reader can choose
const STATUSES = ["Solved", "Unsolved"];
export const knownStatus = (s) => (tracking() && STATUSES.includes(s) ? s : null);
export const withStatus = (list, status) => {
  const solves = leetcodeSolves();
  return status ? list.filter((p) => solves.has(p.slug) === (status === "Solved")) : list;
};
// the list named in an address: "All" of them, one of the manifest's, or its first
export const knownList = (name) => (name === "All" || PRACTICE.lists.includes(name) ? name : PRACTICE.lists[0]);
export const onList = (list, name) => (name === "All" ? list : list.filter((p) => p.list === name));
export const withDifficulty = (list, d) => (d ? list.filter((p) => p.difficulty === d) : list);

// The Status and Type menus before the bar's search box, Difficulty and List after it; hrefOf({ category, difficulty, list, status }) is the address a choice opens, in place of this one.
export function drawFilter(bar, { category, difficulty, list, status }, hrefOf) {
  const menu = (label, all, options, chosen) => `<select class="btn dropdown" aria-label="${label}"><option value="">${all}</option>` +
    options.map(([value, name]) => `<option value="${esc(value)}"${value === chosen ? " selected" : ""}>${esc(name)}</option>`).join("") + `</select>`;
  // the box itself stays, with its focus, while it is typed in
  const box = bar.querySelector("input");
  bar.querySelectorAll("select").forEach((s) => s.remove());
  box.insertAdjacentHTML("beforebegin", (tracking() ? menu("Status", "All", STATUSES.map((s) => [s, s]), status) : "") +
    menu("Type", "All Types", PRACTICE.categories.map((c) => [c.slug, c.name]), category));
  box.insertAdjacentHTML("afterend", menu("Difficulty", "All Difficulties", PRACTICE.difficulties.map((d) => [d, d]), difficulty) +
    menu("List", "All", PRACTICE.lists.map((l) => [l, l]), list));
  const [solved, type, level, from] = ["Status", "Type", "Difficulty", "List"].map((label) => bar.querySelector(`[aria-label="${label}"]`));
  for (const select of bar.querySelectorAll("select")) select.addEventListener("change", () => {
    go(hrefOf({ category: type.value || null, difficulty: level.value || null, list: from.value === PRACTICE.lists[0] ? null : from.value || "All", status: solved?.value || null }), true);
    bar.querySelector(`[aria-label="${select.getAttribute("aria-label")}"]`).focus();   // the menus were drawn again
  });
}

const attr = (s) => esc(s).replace(/"/g, "&quot;");
// The columns: #, Type, Problem, Difficulty, List, Duration and the links.
// The # of a search result is the LeetCode number that can be searched for. In study
// order a line shows where the next category starts; search results are in order of match.
// Once the solves are loaded: ✅ or the count of those left, the date first solved, and the row's Log, or Edit and Delete.
// `elsewhere` { count, href }: what an empty list would show with all the lists.
export function drawList(table, list, isSearch, elsewhere) {
  const starts = (p, i) => !isSearch && i > 0 && p.category !== list[i - 1].category;
  const tracked = tracking(), solves = leetcodeSolves(), today = isoFromDate(new Date());
  let left = 0;
  const number = (p, i, logs) => (logs.length ? "✅" : isSearch ? p.id ?? "" : tracked ? ++left : i + 1);
  const solvedCell = (logs) => {
    const notes = logs.map((l) => l.notes).filter(Boolean).join(" · ");
    const title = logs.map((l) => shortYearDate(l.date)).join(", ") + (notes ? ` — ${notes}` : "");
    return `<td class="solved" title="${attr(title)}">${logs.length ? esc(shortYearDate(logs[0].date)) + (logs.length > 1 ? ` ×${logs.length}` : "") : ""}</td>`;
  };
  const action = (icon, title, data) => `<button class="row-link" title="${title}" aria-label="${title}" ${data}>${icon}</button>`;
  const actions = (p, logs) => (!tracked ? "" : !logs.length ? action("📝", "Log", `data-log="${esc(p.slug)}"`)
    : action("✏️", "Edit", `data-edit="${logs.at(-1).row}"`) + action("🗑️", "Delete", `data-delete="${logs.at(-1).row}"`));
  // a long name is cut by the styles; a numeral at its end stays, so that I and II are told apart
  const shortName = (title) => { const [, name, numeral = ""] = title.match(/^(.*?)( [IVX]+)?$/); return `<span>${esc(name)}</span><span>${numeral}</span>`; };
  // the widths are in the styles, shared with the menus above the table
  $("problemsCard").classList.toggle("tracked", tracked);
  table.innerHTML = `<colgroup><col class="col-number">${tracked ? `<col class="col-solved">` : ""}<col class="col-type"><col><col class="col-difficulty"><col class="col-list"><col class="col-duration"><col class="col-links"></colgroup><thead><tr><th></th>${tracked ? "<th>Solved</th>" : ""}<th>Type</th><th>Problem</th><th>Difficulty</th><th>List</th><th>Duration</th><th></th></tr></thead><tbody>` +
    list.map((p, i) => {
      const logs = solves.get(p.slug) || [];
      const classes = [starts(p, i) && "category-start", logs.at(-1)?.date === today && "today-row"].filter(Boolean).join(" ");
      return `<tr${classes ? ` class="${classes}"` : ""}><td class="number hint">${number(p, i, logs)}</td>` + (tracked ? solvedCell(logs) : "") +
      `<td class="category hint">${esc((categoryOf(p) || {}).name || "")}</td>` +
      `<td class="name"><a class="row-name" data-nav href="${href("code-problem", { problem: problemKey(p) })}" title="${attr(p.title)}">${shortName(p.title)}</a></td>` +
      `<td class="diff ${esc(p.difficulty)}">${esc(p.difficulty)}</td><td class="hint from">${esc(p.list)}</td><td class="minutes">${tracked ? formatLeetcodeHours(leetcodeMinutes(p, solves)) : p.minutes ? p.minutes + " min" : ""}</td>` +
      `<td><span class="links">${problemLinks(p)}${actions(p, logs)}</span></td></tr>`;
    }).join("") + `</tbody>`;
  if (!list.length) table.innerHTML = `<tbody><tr class="none"><td class="hint">No problem found.${elsewhere?.count ? ` <a data-nav href="${attr(elsewhere.href)}">Show ${elsewhere.count} from the other list</a>` : ""}</td></tr></tbody>`;
  // a click anywhere else on a row opens the problem, as its name does
  table.querySelectorAll("tbody tr:not(.none)").forEach((tr) => tr.addEventListener("click", (e) => {
    if (e.target.closest("a, button") || !plainClick(e)) return;
    go(tr.querySelector(".row-name").getAttribute("href"));
  }));
  table.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
    const { log, edit, delete: remove } = b.dataset;
    if (log) return openLeetcodeForm(null, list.find((p) => p.slug === log));
    const solve = logAt(Number(edit || remove));
    if (solve) (edit ? openLeetcodeForm : deleteLeetcodeLog)(solve);
  }));
}
