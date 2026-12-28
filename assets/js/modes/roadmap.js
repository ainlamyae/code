/* Draws the map into `svg`: a box per category with its name and problem count, and a curve
   from each category to the ones that follow it. Each box is a link to hrefOf(category), so it
   opens with a click or Enter, and in a new tab with Ctrl or the middle button.
   Once the solves are loaded, a box shows its count, video time and progress bar instead, with a
   green rim when all are solved. Sizes are in the map's own units. */
import { PRACTICE, problemsIn } from "../core/catalog.js";
import { leetcodeCount, leetcodeSolves, tracking } from "../google/leetcode.js";

export function drawRoadmap(svg, hrefOf) {
  const ns = "http://www.w3.org/2000/svg";
  const make = (tag, attrs, parent) => {
    const el = document.createElementNS(ns, tag);
    for (const k in attrs) el.setAttribute(k, attrs[k]);
    parent.appendChild(el);
    return el;
  };
  const cats = PRACTICE.categories, solves = leetcodeSolves();
  svg.innerHTML = "";
  if (!cats.length) return;
  const W = 210, W_LONG = 254, H = tracking() ? 66 : 56, SQUASH = 0.55, PAD = 10, RX = 12;
  const width = (c) => (c.name.length > 21 ? W_LONG : W);
  const bySlug = Object.fromEntries(cats.map((c) => [c.slug, c]));
  const at = (c) => ({ x: c.x, y: c.y * SQUASH });
  const pts = cats.map(at);
  const minX = Math.min(...pts.map((p) => p.x)) - W_LONG / 2 - PAD;
  const minY = Math.min(...pts.map((p) => p.y)) - H / 2 - PAD;
  const maxX = Math.max(...pts.map((p) => p.x)) + W_LONG / 2 + PAD;
  const maxY = Math.max(...pts.map((p) => p.y)) + H / 2 + PAD;
  svg.setAttribute("viewBox", `${minX} ${minY} ${maxX - minX} ${maxY - minY}`);

  for (const c of cats) {
    const to = at(c);
    for (const slug of c.after || []) {
      if (!bySlug[slug]) continue;
      const from = at(bySlug[slug]), y1 = from.y + H / 2, y2 = to.y - H / 2, mid = (y1 + y2) / 2;
      make("path", { d: `M${from.x} ${y1} C${from.x} ${mid} ${to.x} ${mid} ${to.x} ${y2}` }, svg);
    }
  }
  for (const c of cats) {
    const { x, y } = at(c), w = width(c), problems = problemsIn(c), n = problems.length;
    const done = problems.filter((p) => solves.has(p.slug)).length;
    const count = tracking() ? leetcodeCount(problems, solves) : `${n} problems`, up = tracking() ? 2 : 0;
    const a = make("a", { href: hrefOf(c), "data-nav": "", "aria-label": `${c.name}: ${count}`, class: tracking() && done === n ? "done" : "" }, svg);
    make("rect", { class: "roadmap-box", x: x - w / 2, y: y - H / 2, width: w, height: H, rx: RX }, a);
    make("text", { x, y: y - 4 - up }, a).textContent = c.name;
    make("text", { class: "count", x, y: y + (tracking() ? 14 : 18) }, a).textContent = count;
    if (!tracking()) continue;
    const barW = w - 32, bar = { x: x - barW / 2, y: y + 21, height: 5, rx: 2.5 };
    make("rect", { class: "roadmap-track", ...bar, width: barW }, a);
    if (done) make("rect", { class: "roadmap-fill", ...bar, width: (barW * done) / n }, a);
  }
}
