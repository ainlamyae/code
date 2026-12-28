/* Draws the map into `svg`: a box per category with its name and problem count, and a curve
   from each category to the ones that follow it. Each box is a link to hrefOf(category), so it
   opens with a click or Enter, and in a new tab with Ctrl or the middle button.
   Once the solves are loaded, a box shows its count and video time instead, and a progress
   bar for each list, with a green rim when all of the first list are solved. Sizes are in the map's own units. */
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
  const solvedOf = (list) => list.filter((p) => solves.has(p.slug)).length;
  svg.innerHTML = "";
  if (!cats.length) return;
  const W = 210, W_LONG = 254, H = tracking() ? 74 : 56, SQUASH = 0.55, PAD = 10, RX = 12;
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
    const done = solvedOf(problems);
    const count = tracking() ? leetcodeCount(problems, solves) : `${n} problems`, up = tracking() ? 6 : 0;
    const bars = tracking() ? PRACTICE.lists.map((name) => [name, problemsIn(c, name)]).filter(([, list]) => list.length) : [];
    const says = bars.map(([name, list]) => `${name}: ${leetcodeCount(list, solves)}`).join("\n");
    const a = make("a", { href: hrefOf(c), "data-nav": "", "aria-label": `${c.name}: ${says || count}`, class: tracking() && done === n ? "done" : "" }, svg);
    if (says) make("title", {}, a).textContent = says;
    make("rect", { class: "roadmap-box", x: x - w / 2, y: y - H / 2, width: w, height: H, rx: RX }, a);
    make("text", { x, y: y - 4 - up }, a).textContent = c.name;
    make("text", { class: "count", x, y: y + (tracking() ? 10 : 18) }, a).textContent = count;
    bars.forEach(([name, list], i) => {
      const barW = w - 32, bar = { x: x - barW / 2, y: y + 17 + i * 8, height: 5, rx: 2.5 }, solved = solvedOf(list);
      make("rect", { class: "roadmap-track", ...bar, width: barW }, a);
      if (solved) make("rect", { class: `roadmap-fill ${name}`, ...bar, width: (barW * solved) / list.length }, a);
    });
  }
}
