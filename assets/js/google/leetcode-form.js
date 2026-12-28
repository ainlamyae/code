/* The form that logs a solve, and Edit and Delete. */
import { categoryBySlug, PRACTICE } from '../core/catalog.js';
import { $, esc } from '../core/utils.js';
import { ensureAccessToken } from './auth.js';
import {
  allLogs, categoryName, findProblem, LEETCODE_LINKS, removeSolve, saveSolve, sheetName,
} from './leetcode.js';
import { offlineNow } from './offline.js';
import { confirmAndDelete, isoFromDate, shortYearDate, showToast, showUndoToast, withButtonBusy } from './ui.js';

let editingLeetcodeRow = null;
const leetcodeField = (key) => $(`leetcode-${key}`);

// A form or a delete that writes to the sheet signs in first, if the token has ended.
const canWrite = async () => offlineNow() || Boolean(await ensureAccessToken());

export function setupLeetcodeForm() {
  const options = (list) => list.map((o) => `<option>${esc(o)}</option>`).join('');
  leetcodeField('category').innerHTML = options(PRACTICE.categories.map((c) => c.name));
  leetcodeField('difficulty').innerHTML = options(PRACTICE.difficulties);
  leetcodeField('problem-options').innerHTML = PRACTICE.problems.map((p) => `<option value="${esc(p.title)}">`).join('');
  $('leetcode-cancel-btn').addEventListener('click', closeLeetcodeForm);
  leetcodeField('problem').addEventListener('change', () => fillLeetcodeLinks());
  $('leetcode-form').addEventListener('submit', (event) => {
    event.preventDefault();
    withButtonBusy($('leetcode-form').querySelector('button[type="submit"]'), submitLeetcodeForm);
  });
  $('leetcode-modal').addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeLeetcodeForm();
  });
}

export async function openLeetcodeForm(log = null, problem = null) {
  if (!await canWrite()) return;
  editingLeetcodeRow = log?.row ?? null;
  const p = log ? findProblem(log.link) || findProblem(log.name) : problem;
  leetcodeField('date').value = log?.date || isoFromDate(new Date());
  leetcodeField('problem').value = p?.title || '';
  leetcodeField('category').value = log?.category || (p ? categoryBySlug(p.category)?.name : '');
  leetcodeField('difficulty').value = log?.difficulty || p?.difficulty || '';
  ['link', 'neetcode', 'youtube', 'minutes'].forEach((key) => { leetcodeField(key).value = log?.[key] || ''; });
  fillLeetcodeLinks(Boolean(log));
  leetcodeField('notes').value = log?.notes || '';
  $('leetcode-modal').hidden = false;
  leetcodeField('date').focus();
}

export function closeLeetcodeForm() {
  $('leetcode-modal').hidden = true;
  editingLeetcodeRow = null;
}

// Category, difficulty and links follow the problem picked; saved ones or a pasted link are kept.
function fillLeetcodeLinks(keepDifficulty = false) {
  const problem = findProblem(leetcodeField('problem').value);
  if (!problem) return;
  if (!keepDifficulty) {
    leetcodeField('category').value = categoryName(problem);
    leetcodeField('difficulty').value = problem.difficulty;
  }
  LEETCODE_LINKS.forEach(({ key, href, generated }) => {
    const field = leetcodeField(key);
    const keep = generated ? field.value && !generated.test(field.value) : findProblem(field.value) === problem;
    if (!keep) field.value = href(problem);
  });
  const minutes = leetcodeField('minutes');
  if (!keepDifficulty || !minutes.value) minutes.value = problem.minutes;
}

async function submitLeetcodeForm() {
  const problem = findProblem(leetcodeField('problem').value);
  const date = leetcodeField('date').value;
  if (!problem) return showToast('Pick a problem from the NeetCode 250 list.', true);
  if (!date) return showToast('Pick the date you solved it.', true);

  const log = {
    date,
    name: sheetName(problem),
    slug: problem.slug,
    category: leetcodeField('category').value || categoryName(problem),
    difficulty: leetcodeField('difficulty').value || problem.difficulty,
    minutes: Number(leetcodeField('minutes').value) || problem.minutes,
    notes: leetcodeField('notes').value.trim(),
    code: logAt(editingLeetcodeRow)?.code || '',
  };
  LEETCODE_LINKS.forEach(({ key, href }) => { log[key] = leetcodeField(key).value.trim() || href(problem); });
  try {
    const row = await saveSolve(log, editingLeetcodeRow);
    closeLeetcodeForm();
    showToast(row < 0 ? 'Saved on this device. It will be sent when you are online.' : 'Saved.');
  } catch (err) {
    showToast(err.message, true);
  }
}

export async function deleteLeetcodeLog(log) {
  if (!await canWrite()) return;
  await confirmAndDelete(`Delete the ${shortYearDate(log.date)} solve of ${log.name}?`, async () => {
    await removeSolve(log);
    showUndoToast(`${log.name} solve deleted.`, async () => {
      try {
        await saveSolve(log);
      } catch (err) {
        showToast(`Couldn't restore the solve: ${err.message}`, true);
      }
    });
  }, "Couldn't delete the solve");
}

// The solve now on `row`, or undefined when it has moved.
export const logAt = (row) => allLogs().find((l) => l.row === row);
