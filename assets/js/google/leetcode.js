/* The solved problems: one row per solve on the LeetCode tab of the Ledger spreadsheet. */
import { categoryOf, PRACTICE } from '../core/catalog.js';
import { CONFIG } from './config.js';
import { getActiveSpreadsheetId } from './drive.js';
import { dropOfflineSolves, keepSolveOffline, offlineNow, offlineSolves, usingOfflineCopy } from './offline.js';
import {
  appendedRow, appendValues, batchUpdate, batchUpdateValues, ensureSheetTab, getSpreadsheetMetadata, getValues,
  sheetColumnLetter, sheetRange, VALUE_PARAMS,
} from './sheets.js';
import { isoFromDate } from './ui.js';

// Sheet columns, found by header name so a moved column can't shift values.
const LEETCODE_COLUMNS = [
  ['date', 'Date'], ['name', 'Problem'], ['category', 'Category'], ['difficulty', 'Difficulty'],
  ['link', 'LeetCode'], ['neetcode', 'NeetCode Page'], ['youtube', 'YouTube Video'], ['minutes', 'Duration'],
  ['notes', 'Notes'],
  // The accepted code, to open again from the My Code menu.
  ['code', 'My Code'],
];
export const LEETCODE_FIELDS = LEETCODE_COLUMNS.map(([key]) => key);
// Old headers still read, renamed on the next save.
const LEETCODE_OLD_HEADERS = { neetcode: 'neetcode video', minutes: 'video minutes' };
let leetcodeOldHeaders = []; // keys found under an old header
const LEETCODE_HEADERS = LEETCODE_COLUMNS.map(([, header]) => header);
// To ZZ, so a header past Z is still found (not re-added on every save).
export const LEETCODE_RANGE = () => sheetRange(CONFIG.SHEETS.LEETCODE, 'A1:ZZ');
let leetcodeColumnIndex = {}; // key -> 0-based column, from the header row
let leetcodeWidth = 0; // columns in use, those without a header included: a new one goes to their right
// A Sheets cell holds no more characters.
const CELL_MAX = 50000;

const leetcodeLink = (p) => `https://leetcode.com/problems/${p.slug}/`;
const neetcodePageLink = (p) => `https://neetcode.io/solutions/${p.slug}`;
const youtubeLink = (p) => `https://www.youtube.com/watch?v=${p.youtube}`;
// A problem's outside links: its row buttons and form fields. `generated` spots a
// link the form filled itself, so a pasted one is kept.
export const LEETCODE_LINKS = [
  { key: 'youtube', href: youtubeLink, generated: /youtube\.com\/watch\?v=/ },
  { key: 'neetcode', href: neetcodePageLink, generated: /neetcode\.io\/solutions\// },
  { key: 'link', href: leetcodeLink },
];
export const categoryName = (p) => categoryOf(p)?.name || '';
// The problem's name as the sheet has it.
export const sheetName = (p) => p.title.replace(/ ?- ?/g, ' ').replace(/[()]/g, '');

let sheetLogs = null; // null until the sheet was read
let leetcodeSheetId = null;
let onChange = () => {};
export function onSolvesChange(listener) { onChange = listener; }

// A roadmap problem from its name, LeetCode slug or LeetCode/NeetCode link.
export function findProblem(text) {
  const raw = text.trim().toLowerCase();
  if (!raw) return null;
  const slug = /\/problems\/([a-z0-9-]+)/.exec(raw)?.[1] || raw;
  const plain = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
  return PRACTICE.problems.find((p) => p.slug === slug) || PRACTICE.problems.find((p) => plain(p.title) === plain(raw)) || null;
}

// Maps each key to its header's column, noting keys still under an old header.
function readLeetcodeHeader(header) {
  const names = header.map((h) => String(h ?? '').trim().toLowerCase());
  leetcodeColumnIndex = {};
  leetcodeOldHeaders = [];
  LEETCODE_COLUMNS.forEach(([key, h]) => {
    let i = names.indexOf(h.toLowerCase());
    if (i === -1 && LEETCODE_OLD_HEADERS[key]) {
      i = names.indexOf(LEETCODE_OLD_HEADERS[key]);
      if (i !== -1) leetcodeOldHeaders.push(key);
    }
    if (i !== -1) leetcodeColumnIndex[key] = i;
  });
}

export async function refreshLeetcode() {
  const spreadsheetId = getActiveSpreadsheetId();
  // The id is re-read each time, so a spreadsheet switch can't leave a stale one.
  const sheet = (await getSpreadsheetMetadata()).sheets.find((s) => s.properties.title === CONFIG.SHEETS.LEETCODE);
  const values = sheet ? (await getValues(LEETCODE_RANGE(), VALUE_PARAMS)).values || [] : [];
  // Switched or signed out while this was on its way.
  if (spreadsheetId !== getActiveSpreadsheetId()) return;
  leetcodeSheetId = sheet ? sheet.properties.sheetId : null;
  const [header = [], ...rows] = values;
  readLeetcodeHeader(header);
  leetcodeWidth = Math.max(0, ...values.map((row) => row.length));
  const cell = (row, key) => String(row[leetcodeColumnIndex[key]] ?? '').trim();
  sheetLogs = rows.map((row, i) => {
    const p = findProblem(cell(row, 'link')) || findProblem(cell(row, 'name'));
    return p && {
      row: i + 2,
      date: cell(row, 'date').slice(0, 10),
      name: cell(row, 'name') || p.title,
      slug: p.slug,
      category: cell(row, 'category') || categoryName(p),
      difficulty: cell(row, 'difficulty') || p.difficulty,
      link: cell(row, 'link'),
      neetcode: cell(row, 'neetcode'),
      youtube: cell(row, 'youtube'),
      minutes: Number(cell(row, 'minutes')) || 0,
      notes: cell(row, 'notes'),
      code: String(row[leetcodeColumnIndex.code] ?? ''), // as saved: its spaces count
    };
  }).filter(Boolean);
  onChange();
}

// Signed out: nothing of the sheet stays on the page.
export function clearSolves() {
  sheetLogs = null;
  leetcodeSheetId = null;
  leetcodeColumnIndex = {};
  onChange();
}
// Another file: its rows and columns are read before anything is shown or written.
export function forgetSheet() {
  sheetLogs = null;
  leetcodeSheetId = null;
  leetcodeColumnIndex = {};
}

export const tracking = () => sheetLogs !== null;
// The sheet's solves, and those still waiting on this device (a negative `row`).
export const allLogs = () => [...(sheetLogs || []), ...(sheetLogs ? offlineSolves() : [])];

// Slug -> its solves, oldest first.
export function leetcodeSolves() {
  const solves = new Map();
  allLogs().sort((a, b) => a.date.localeCompare(b.date)).forEach((l) => {
    if (!solves.has(l.slug)) solves.set(l.slug, []);
    solves.get(l.slug).push(l);
  });
  return solves;
}

// A solve's logged minutes, else its video's.
export const leetcodeMinutes = (p, solves) => solves.get(p.slug)?.at(-1).minutes || p.minutes || 0;
export const sumLeetcodeMinutes = (problems, solves) => problems.reduce((sum, p) => sum + leetcodeMinutes(p, solves), 0);
export const formatLeetcodeHours = (m) => `${Math.floor(m / 60)}:${String(Math.round(m % 60)).padStart(2, '0')}`;

// "solved/total (time watched/total time)", on the summary line, roadmap nodes and lists.
export function leetcodeCount(problems, solves) {
  const solved = problems.filter((p) => solves.has(p.slug));
  const [watched, total] = [solved, problems].map((list) => formatLeetcodeHours(sumLeetcodeMinutes(list, solves)));
  return `${solved.length}/${problems.length} (${watched}/${total})`;
}
// "Solved 9/13 (1:53/2:45) · Easy … · Medium … · Hard …", with the difficulties `problems` has.
// When they are all of one `status`, their number and time: "Unsolved 4 (0:52) · Easy …".
export function solvedSummary(problems, status) {
  const solves = leetcodeSolves();
  const count = (list) => (status ? `${list.length} (${formatLeetcodeHours(sumLeetcodeMinutes(list, solves))})` : leetcodeCount(list, solves));
  const byDifficulty = PRACTICE.difficulties.map((d) => [d, problems.filter((p) => p.difficulty === d)])
    .filter(([, list]) => list.length).map(([d, list]) => `${d} ${count(list)}`);
  return [`${status || 'Solved'} ${count(problems)}`, ...byDifficulty].join(' · ');
}

// Saves a solve; `row` null adds one, which waits on this device without a connection.
// Returns the row.
export async function saveSolve(log, row = null) {
  if (row < 0 || (!row && (offlineNow() || usingOfflineCopy()))) {
    const kept = keepSolveOffline(log, row);
    onChange();
    return kept;
  }
  const saved = await writeLeetcodeLog(log, row);
  await refreshLeetcode();
  return saved;
}

// Writes a solve cell by cell under its headers (a missing header is added at
// the end, an old one renamed); `row` null appends. Returns the sheet row.
export async function writeLeetcodeLog(log, row = null) {
  const tab = CONFIG.SHEETS.LEETCODE;
  const cellRange = (key, r) => sheetRange(tab, `${sheetColumnLetter(leetcodeColumnIndex[key])}${r}`);
  leetcodeSheetId = await ensureSheetTab(tab, LEETCODE_HEADERS);
  if (!Object.keys(leetcodeColumnIndex).length) await refreshLeetcode();
  const header = [];
  LEETCODE_COLUMNS.forEach(([key, h]) => {
    if (leetcodeColumnIndex[key] !== undefined && !leetcodeOldHeaders.includes(key)) return;
    if (leetcodeColumnIndex[key] === undefined) leetcodeColumnIndex[key] = Math.max(leetcodeWidth, ...Object.values(leetcodeColumnIndex).map((i) => i + 1));
    header.push({ range: cellRange(key, 1), values: [[h]] });
  });
  const columns = Math.max(...Object.values(leetcodeColumnIndex)) + 1;
  const { gridProperties } = (await getSpreadsheetMetadata()).sheets.find((s) => s.properties.title === tab)?.properties || {};
  if (gridProperties?.columnCount < columns) {
    await batchUpdate([{ appendDimension: { sheetId: leetcodeSheetId, dimension: 'COLUMNS', length: columns - gridProperties.columnCount } }]);
  }
  if (header.length) await batchUpdateValues(header, 'RAW');
  leetcodeOldHeaders = [];
  if (!row) {
    const width = Math.max(...Object.values(leetcodeColumnIndex)) + 1;
    const values = Array(width).fill('');
    LEETCODE_COLUMNS.forEach(([key]) => { values[leetcodeColumnIndex[key]] = log[key] ?? ''; });
    const added = appendedRow(await appendValues(sheetRange(tab, `A2:${sheetColumnLetter(width - 1)}`), [values], 'RAW'));
    if (log.code) await keepRowHeight(added);
    return added;
  }
  await batchUpdateValues(LEETCODE_COLUMNS.map(([key]) => ({ range: cellRange(key, row), values: [[log[key] ?? '']] })), 'RAW');
  if (log.code) await keepRowHeight(row);
  return row;
}

// Sheets makes a row as tall as its lines of code; this keeps it one line, as the others.
const ROW_HEIGHT = 21;
async function keepRowHeight(row) {
  if (!row) return;
  try {
    await batchUpdate([{ updateDimensionProperties: {
      range: { sheetId: leetcodeSheetId, dimension: 'ROWS', startIndex: row - 1, endIndex: row },
      properties: { pixelSize: ROW_HEIGHT }, fields: 'pixelSize',
    } }]);
  } catch (err) {
    console.warn('The row keeps its height:', err);   // the solve itself is saved
  }
}

// Accepted code, saved as today's solve of its problem: today's row if it has one, else a new one.
// One at a time, so two quick submits never add two rows. Returns the row.
let savingAccepted = Promise.resolve();
export function saveAccepted(p, code) {
  const save = async () => {
    if (code.length > CELL_MAX) throw new Error('the code is too long for a cell');
    // The rows as they are now: another app or device may have changed them.
    if (!offlineNow()) await refreshLeetcode();
    const date = isoFromDate(new Date());
    const log = leetcodeSolves().get(p.slug)?.findLast((l) => l.date === date);
    if (log?.code === code) return log.row;
    if (log) return saveSolve({ ...log, code }, log.row);
    const solve = { date, name: sheetName(p), slug: p.slug, category: categoryName(p), difficulty: p.difficulty, minutes: p.minutes, notes: '', code };
    LEETCODE_LINKS.forEach(({ key, href }) => { solve[key] = href(p); });
    return saveSolve(solve);
  };
  savingAccepted = savingAccepted.catch(() => {}).then(save);
  return savingAccepted;
}

export async function removeSolve(log) {
  if (log.row < 0) {
    dropOfflineSolves([log.row]);
    onChange();
    return;
  }
  if (leetcodeSheetId === null) leetcodeSheetId = await ensureSheetTab(CONFIG.SHEETS.LEETCODE, LEETCODE_HEADERS);
  await batchUpdate([{ deleteDimension: { range: { sheetId: leetcodeSheetId, dimension: 'ROWS', startIndex: log.row - 1, endIndex: log.row } } }]);
  await refreshLeetcode();
}
