/* The practice page's progress cards: Solved Problems, Progress
   and Daily Progress.
   Shown once the solves are loaded from the account's spreadsheet (google/leetcode.js). */
import { PRACTICE } from "../core/catalog.js";
import { $, esc } from "../core/utils.js";
import { allLogs, formatLeetcodeHours, leetcodeSolves, sumLeetcodeMinutes, tracking } from "../google/leetcode.js";
import { dateFromIso, isoFromDate, MS_PER_DAY, parseIsoDateUTC, shortYearDate, today as leetcodeToday, wordMonth } from "../google/ui.js";

const LEETCODE_PACE_DAYS = 7; // the ETA's look-back
// Meter marks: every 25 problems, 10 hours of video and 4 weeks.
const LEETCODE_MARK_EVERY = { problems: 25, minutes: 600, days: 28 };

export function drawProgress() {
  $("progressCards").hidden = !tracking();
  if (!tracking()) return;
  renderSolvedRing(leetcodeSolves());
  renderLeetcodeProgress(leetcodeSolves());
  renderLeetcodeHeatmap();
}

/* ---------- Solved Problems ---------- */
// The ring is three quarters of a circle from its lower left, in units of its 100 x 100 drawing: a
// part per difficulty, as long as its share of the problems, colored as far as they are solved.
// Pointing at a difficulty's box turns the ring into that difficulty; at the ring, the count into a percentage.
const RING_R = 42, RING_FULL = 2 * Math.PI * RING_R, RING_ARC = RING_FULL * 0.75, RING_GAP = 5.9, RING_START = 135;
let ringLevels = [];      // [{ name, total, done }], in the manifest's order
let ringShows = null;     // a difficulty's name, "%" or null for all
function renderSolvedRing(solves) {
  ringLevels = PRACTICE.difficulties.map((name) => {
    const list = PRACTICE.problems.filter((p) => p.difficulty === name);
    return { name, total: list.length, done: list.filter((p) => solves.has(p.slug)).length };
  });
  const svg = $("solvedRing").querySelector("svg"), boxes = $("solvedLevels");
  if (!svg.children.length) {
    svg.innerHTML = ringLevels.map((l) => ["track", "fill"].map((part) => `<circle class="ring-${part} ${esc(l.name)}" cx="50" cy="50" r="${RING_R}"/>`).join("")).join("");
    boxes.innerHTML = ringLevels.map((l) => `<div class="solved-level ${esc(l.name)}"><div>${esc(l.name)}</div><b></b></div>`).join("");
    const show = (el, what) => {
      el.addEventListener("pointerenter", () => { ringShows = what; drawSolvedRing(); });
      el.addEventListener("pointerleave", () => { ringShows = null; drawSolvedRing(); });
    };
    show($("solvedRing"), "%");
    ringLevels.forEach((l, i) => show(boxes.children[i], l.name));
    svg.getBoundingClientRect();   // drawn empty first, so it fills from there
  }
  ringLevels.forEach((l, i) => { boxes.children[i].querySelector("b").textContent = `${l.done}/${l.total}`; });
  drawSolvedRing();
}
function drawSolvedRing() {
  const sum = (key) => ringLevels.reduce((n, l) => n + l[key], 0);
  const one = ringLevels.find((l) => l.name === ringShows);
  const { done, total } = one || { done: sum("done"), total: sum("total") };
  const room = RING_ARC - RING_GAP * (ringLevels.length - 1);
  const [tracks, fills] = ["track", "fill"].map((part) => $("solvedRing").querySelectorAll(".ring-" + part));
  let from = 0;
  ringLevels.forEach((l, i) => {
    const length = one ? (l === one ? RING_ARC : 0) : total ? (room * l.total) / total : 0;
    const turn = `rotate(${RING_START + ((one ? 0 : from) / RING_FULL) * 360}deg)`;
    [[tracks[i], length], [fills[i], l.total ? (length * l.done) / l.total : 0]].forEach(([circle, n]) => {
      circle.style.transform = turn;
      circle.style.strokeDasharray = `${n}px ${RING_FULL}px`;
      circle.style.opacity = n > 0 ? 1 : 0;   // a line of no length would still show its round ends
    });
    from += length + RING_GAP;
  });
  $("solvedRing").classList.toggle("one", !!one);
  const [whole, part] = (total ? (done / total) * 100 : 0).toFixed(2).split(".");
  $("solvedCount").textContent = ringShows === "%" ? whole : done;
  $("solvedOf").textContent = ringShows === "%" ? `.${part}%` : `/${total}`;
  $("solvedLeft").innerHTML = `<b>${total - done}</b> left`;
}

// Fills a Progress meter to `pct`; with `markStep`, its track gets a mark every that many percent.
function setLeetcodeMeter(meter, pct, markStep) {
  meter.style.setProperty("--meter-pct", `${pct}`);
  meter.style.setProperty("--fill-pct", `${Math.round(pct)}`);
  if (markStep !== undefined) meter.querySelector(".progress-meter-track").style.setProperty("--mark-step", `${markStep}`);
}

// Progress over the NeetCode 250, then video minutes, then time:
// days since the first solve against days to go at last week's pace.
function renderLeetcodeProgress(solves) {
  const problems = PRACTICE.problems, solved = problems.filter((p) => solves.has(p.slug));
  const total = problems.length, done = solved.length;
  setLeetcodeMeter($("leetcode-progress-meter"), total ? (done / total) * 100 : 0, (LEETCODE_MARK_EVERY.problems / total) * 100);
  $("leetcode-progress-meter-callout").textContent = `${done}/${total}`;
  $("leetcode-progress-meter-done").textContent = String(done);
  $("leetcode-progress-meter-remaining").textContent = String(total - done);

  const allMinutes = sumLeetcodeMinutes(problems, solves), doneMinutes = sumLeetcodeMinutes(solved, solves);
  setLeetcodeMeter($("leetcode-minutes-meter"), allMinutes ? (doneMinutes / allMinutes) * 100 : 0, (LEETCODE_MARK_EVERY.minutes / allMinutes) * 100);
  $("leetcode-minutes-meter-done").textContent = formatLeetcodeHours(doneMinutes);
  $("leetcode-minutes-meter-remaining").textContent = formatLeetcodeHours(allMinutes - doneMinutes);

  const time = $("leetcode-time-meter"), elapsedEl = $("leetcode-time-meter-elapsed");
  const remainingEl = $("leetcode-time-meter-remaining"), etaEl = $("leetcode-time-meter-eta");
  time.style.setProperty("--meter-pct", "0");
  time.style.removeProperty("--fill-pct");
  time.querySelector(".progress-meter-track").style.removeProperty("--mark-step");
  elapsedEl.textContent = "—";
  remainingEl.textContent = "—";
  etaEl.textContent = "";
  const firstDates = [...solves.values()].map((s) => s[0].date).filter(Boolean).sort();
  if (!firstDates.length) return;

  const today = leetcodeToday(), todayIso = isoFromDate(today);
  const daysAgoIso = (n) => { const d = new Date(today); d.setDate(d.getDate() - n); return isoFromDate(d); };
  // New problems a day: the faster of the last 7 days with today and the 7 before it,
  // so an unfinished today can't drag the ETA out but today's solves still count.
  const newSince = (fromIso, beforeIso) => firstDates.filter((d) => d >= fromIso && (!beforeIso || d < beforeIso)).length;
  const rate = Math.max(newSince(daysAgoIso(LEETCODE_PACE_DAYS - 1)), newSince(daysAgoIso(LEETCODE_PACE_DAYS), todayIso)) / LEETCODE_PACE_DAYS;
  const daysElapsed = Math.max(0, Math.round((parseIsoDateUTC(todayIso) - parseIsoDateUTC(firstDates[0])) / MS_PER_DAY));
  const days = (n) => `${n} ${n === 1 ? "day" : "days"}`;
  elapsedEl.textContent = days(daysElapsed);
  if (done < total && !rate) return;

  const daysToGo = Math.ceil((total - done) / (rate || 1)), totalDays = daysElapsed + daysToGo;
  setLeetcodeMeter(time, totalDays ? (daysElapsed / totalDays) * 100 : 100,
    totalDays ? (LEETCODE_MARK_EVERY.days / totalDays) * 100 : undefined);
  remainingEl.textContent = days(daysToGo);
  const eta = new Date(today);
  eta.setDate(eta.getDate() + daysToGo);
  etaEl.textContent = `→ ${shortYearDate(isoFromDate(eta))}`;
}

// Solves per day from the first solve's month to today. Each day shows its count, shaded by its
// video minutes up to the longest day's. Rows are
// weekdays (Monday first), columns weeks, each month its own block starting in the next column, so
// a week spanning two months splits.
function renderLeetcodeHeatmap() {
  const logs = allLogs(), minutesOf = new Map(PRACTICE.problems.map((p) => [p.slug, p.minutes]));
  const today = leetcodeToday();
  const first = logs.map((l) => l.date).filter(Boolean).sort()[0];
  const start = first ? dateFromIso(first) : new Date(today);
  start.setDate(1);

  const perDay = new Map(); // date -> {count, minutes}
  logs.forEach((l) => {
    const day = perDay.get(l.date) || { count: 0, minutes: 0 };
    day.count += 1;
    day.minutes += l.minutes || minutesOf.get(l.slug) || 0;
    perDay.set(l.date, day);
  });
  const maxMinutes = Math.max(1, ...[...perDay.values()].map((day) => day.minutes));

  const grid = $("leetcode-heatmap"), months = $("leetcode-heatmap-months");
  grid.innerHTML = "";
  months.innerHTML = "";
  let col = 0, monthLabel = null, monthStart = 0;
  for (const d = new Date(start); d <= today; d.setDate(d.getDate() + 1)) {
    const row = (d.getDay() + 6) % 7;
    // New month: the next column, then its own label.
    if (d.getDate() === 1) {
      col += 1;
      monthStart = col;
      monthLabel = document.createElement("span");
      monthLabel.textContent = wordMonth(d);
      monthLabel.style.textAlign = "center";
      months.appendChild(monthLabel);
    } else if (row === 0) {
      col += 1;
    }
    monthLabel.style.gridColumn = `${monthStart} / ${col + 1}`;
    const iso = isoFromDate(d);
    const { count = 0, minutes = 0 } = perDay.get(iso) || {};
    const cell = document.createElement("span");
    cell.style.gridColumn = String(col);
    cell.style.gridRow = String(row + 1);
    if (count) {
      const pct = Math.round((minutes / maxMinutes) * 100);
      cell.className = "heat-graded";
      cell.style.background = `color-mix(in srgb, color-mix(in srgb, var(--color-income) 45%, black) ${pct}%, transparent)`;
      if (pct >= 50) cell.style.color = "#fff";
      cell.textContent = String(count);
    }
    cell.title = `${shortYearDate(iso)}: ${count} solve${count === 1 ? "" : "s"} · ${formatLeetcodeHours(minutes)}`;
    grid.appendChild(cell);
  }
  const weeks = Math.max(1, col);
  grid.style.setProperty("--weeks", String(weeks));
  months.style.setProperty("--weeks", String(weeks));
  const scroll = $("leetcode-heatmap-scroll");
  scroll.scrollLeft = scroll.scrollWidth;
}
