/* The panes: resized by dragging the gaps between them; on a phone, shown one at a time. */
import { $ } from "../core/utils.js";
import { refreshEditor } from "./editor.js";

function drag(handle, onMove) {
  handle.addEventListener("pointerdown", (e) => {
    e.preventDefault(); handle.setPointerCapture(e.pointerId); handle.classList.add("drag");
    const move = (ev) => onMove(ev);
    const up = () => { handle.classList.remove("drag"); handle.removeEventListener("pointermove", move); handle.removeEventListener("pointerup", up); refreshEditor(); };
    handle.addEventListener("pointermove", move); handle.addEventListener("pointerup", up);
  });
}
drag($("gv"), (e) => {
  const r = $("main").getBoundingClientRect();
  $("left").style.width = Math.max(240, Math.min(r.width - 340, e.clientX - r.left - 8)) + "px";
});
for (const [handle, column, upper] of [["gh", "right", "editorPane"], ["gt", "left", "problemPane"]]) drag($(handle), (e) => {
  // either pane can be closed to its bar, which it snaps to
  const r = $(column).getBoundingClientRect(), most = r.height - 48, y = e.clientY - r.top;
  $(upper).style.height = (y > most - 40 ? most : y < 80 ? 40 : y) + "px";
});

// A phone shows one pane, "problem", "tutorial", "code" or "result", which the tabs at its top choose; a wide
// screen shows them all and ignores this (see "phone" in styles.css).
export function showPane(name) {
  $("main").dataset.pane = name;
  document.querySelectorAll("#phoneTabs .tab").forEach((b) => {
    b.classList.toggle("active", b.dataset.pane === name);
    b.setAttribute("aria-pressed", b.dataset.pane === name);
  });
  if (name === "code") refreshEditor();   // it could not measure itself while hidden
}
document.querySelectorAll("#phoneTabs .tab").forEach((b) => b.addEventListener("click", () => showPane(b.dataset.pane)));
