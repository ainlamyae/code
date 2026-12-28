/* The solutions menu in the editor's bar, in practice only, and Reset.
   The challenge file's "solutions" can be opened in the editor, to read, change and run. Your own
   code is kept apart: it is not saved over while a solution is open, and "My Code" brings it back. */
import { practising, state } from "../core/state.js";
import { $, confirmTwice, esc } from "../core/utils.js";
import { closeAskAi } from "./ask-ai.js";
import { getCode, setCode, startAtTop } from "./editor.js";
import { showPane } from "./panes.js";
import { restartTimer } from "./timer.js";

// The challenge's solutions, then your code saved in the spreadsheet; a menu value is a place in it.
const choices = () => practising() ? [...(state.problem.solutions || []), ...state.savedCodes] : [];
let myCode = "";       // your own code, while a solution is open
const complexity = (s) => [s.time && "Time: " + s.time, s.space && "Space: " + s.space].filter(Boolean).join("\n");
export function renderSolutions() {
  const el = $("solutionSelect");
  const list = choices(), option = (s) => `<option value="${list.indexOf(s)}">`;
  const solutions = list.filter((s) => !s.mine), saved = list.filter((s) => s.mine);
  el.hidden = !list.length;
  el.innerHTML = `<option value="">My Code</option>` +
    (saved.length ? `<optgroup label="My Code in the spreadsheet">` + saved.map((s) => option(s) + esc(s.name) + `</option>`).join("") + `</optgroup>` : "") +
    (solutions.length ? `<optgroup label="Solutions">` : "") + solutions.map((s, i) =>
    `${option(s)}${i + 1}. ${esc(s.name)}${s.note ? ` (${esc(s.note)})` : ""}</option>`).join("") + (solutions.length ? `</optgroup>` : "");
  for (const o of el.options) if (o.value) o.title = complexity(list[o.value]);
  el.value = state.solution ? String(list.indexOf(state.solution)) : "";
  el.title = state.solution ? state.solution.name + "\n" + complexity(state.solution) : "Show a solution in the editor; your own code is kept";
}
export function openSolution(next) {
  if (next === state.solution) return;
  if (!state.solution) myCode = getCode();
  state.solution = next;   // before setCode, so a solution is never saved as your code
  setCode(next ? next.code : myCode);
  startAtTop();
  disarmReset();
  closeAskAi();   // its question was about the code before
  renderSolutions();
}
$("solutionSelect").onchange = (e) => {
  openSolution(e.target.value === "" ? null : choices()[+e.target.value]);
  showPane("code");
};

const disarmReset = confirmTwice($("resetBtn"), "Click again to reset", () => {
  setCode(state.solution ? state.solution.code : state.problem.starterCode);
  if (practising()) restartTimer();   // an assessment's time goes on
  showPane("code");
});
