/* The license page: the LICENSE file, each of its sections a card. */
import { addRoutes } from "../core/router.js";
import { $, esc, versioned } from "../core/utils.js";
import { showGate } from "./gate.js";

const links = (s) => esc(s).replace(/https:\/\/[^\s,]*[^\s,.]/g, (url) => `<a href="${url}" target="_blank" rel="noopener">${url}</a>`);
const oneLine = (s) => links(s.trim().replace(/\s*\n\s*/g, " "));
// Paragraphs are apart by an empty line; "- " starts an item of a list.
const paragraph = (s) => s.startsWith("- ")
  ? "<ul>" + s.slice(2).split("\n- ").map((item) => `<li>${oneLine(item)}</li>`).join("") + "</ul>"
  : `<p>${/^Copyright/.test(s) ? s.trim().split("\n").map(links).join("<br>") : oneLine(s)}</p>`;
const card = (title, body) => `<div class="card"><h3>${esc(title)}</h3>${body.trim().split(/\n{2,}/).map(paragraph).join("")}</div>`;

let shown = false;
async function drawLicense() {
  if (shown) return;
  try {
    const res = await fetch(versioned("LICENSE"));
    if (!res.ok) throw new Error(res.status);
    const [license, notices = ""] = (await res.text()).replace(/\r/g, "").split(/^-{20,}$/m);
    const [title, ...rest] = license.trim().split("\n");
    // "1. Purpose", then the text up to the next number
    const sections = notices.split(/^(?=\d+\. )/m).slice(1).map((s) => [s.slice(0, s.indexOf("\n")), s.slice(s.indexOf("\n"))]);
    $("licenseView").innerHTML = card(title, rest.join("\n")) + sections.map(([name, body]) => card(name, body)).join("");
    shown = true;
  } catch (e) { $("licenseView").innerHTML = `<p>The license did not load. <a href="LICENSE">Open the file</a></p>`; }
}
addRoutes({ license() { showGate("license"); drawLicense(); } });
