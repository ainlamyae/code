/* Messages, dates and buttons of the Google features. */
import { $ } from '../core/utils.js';

// ---- Toasts ----
const UNDO_TOAST_MS = 6000;
// A toast's time on screen, by its length: about 20 characters a second to read.
const TOAST_BASE_MS = 2000;
const TOAST_MS_PER_CHAR = 50;
const TOAST_MIN_MS = 3000;
const ERROR_TOAST_MIN_MS = 6000;
const TOAST_MAX_MS = 12000;

let undoToastTimer = null;

// A new toast clears the old timer so it can't dismiss the new one early. `actionLabel`
// replaces ↩️ for an action that isn't an undo.
export function showUndoToast(message, onUndo, error = false, actionLabel = null) {
  clearTimeout(undoToastTimer);

  const toast = $('undo-toast');
  toast.classList.toggle('toast-error', error);
  $('undo-toast-message').textContent = message;

  const btn = $('undo-toast-btn');
  btn.textContent = actionLabel ?? '↩️';
  btn.title = actionLabel ?? 'Undo';
  btn.setAttribute('aria-label', actionLabel ?? 'Undo');
  btn.hidden = !onUndo;
  btn.onclick = () => {
    clearTimeout(undoToastTimer);
    toast.hidden = true;
    onUndo();
  };

  toast.hidden = false;
  // Longer messages stay longer: 3s to 12s without Undo, errors 6s or more.
  const minMs = error ? ERROR_TOAST_MIN_MS : TOAST_MIN_MS;
  const ms = onUndo
    ? UNDO_TOAST_MS
    : Math.min(Math.max(TOAST_BASE_MS + message.length * TOAST_MS_PER_CHAR, minMs), TOAST_MAX_MS);
  undoToastTimer = setTimeout(() => { toast.hidden = true; }, ms);
}

// The same box with no Undo: results, progress and (red) errors.
export function showToast(message, error = false) {
  showUndoToast(message, null, error);
}

// ---- Buttons ----
// No second click on a slow save.
export async function withButtonBusy(btn, run) {
  if (btn.dataset.busy) return undefined;
  btn.dataset.busy = '1';
  btn.setAttribute('aria-busy', 'true');
  try {
    return await run();
  } finally {
    delete btn.dataset.busy;
    btn.removeAttribute('aria-busy');
  }
}

export async function confirmAndDelete(message, deleteFn, errorPrefix = 'Failed to delete') {
  if (!confirm(message)) return;
  try {
    await deleteFn();
  } catch (err) {
    showToast(`${errorPrefix}: ${err.message}`, true);
  }
}

// ---- Dates ----
export const MS_PER_DAY = 24 * 60 * 60 * 1000;

// A Date at the local midnight of a yyyy-mm-dd string.
export function dateFromIso(dateStr) {
  return new Date(`${dateStr}T00:00:00`);
}

// The Date's local calendar date; toISOString() would go through UTC.
export function isoFromDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function localTimestamp(date) {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${isoFromDate(date)} ${hh}:${mm}`;
}

// Display only: "2026-11-21" -> "26-11-21", "2026-11" -> "26-11".
export function shortYearDate(text) {
  return String(text ?? '').replace(/^20(\d{2}-)/, '$1');
}

// Display only, where a word month fits better: "Aug 26".
export function wordMonth(d) {
  return `${d.toLocaleString('en', { month: 'short' })} ${String(d.getFullYear()).slice(2)}`;
}

export function parseIsoDateUTC(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function today() {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return now;
}
