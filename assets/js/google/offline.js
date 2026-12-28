/* Works offline (the account menu's switch). While it is on, this
   device keeps the app's files (sw.js serves them) and a copy of the LeetCode tab. A solve logged
   without internet waits here and is sent once there is a connection; other changes need one. */
import { $, VERSION, versioned } from '../core/utils.js';
import { APP_ROOT_URL, isFormOpen, isSignedIn, loadStoredToken, readStoredJson, removeStoredKey, renewSilently, writeStoredJson } from './auth.js';
import { getActiveSpreadsheetId } from './drive.js';
import { allLogs, LEETCODE_FIELDS, LEETCODE_RANGE, refreshLeetcode, writeLeetcodeLog } from './leetcode.js';
import { getSpreadsheetMetadata, getValues, resetSheetReads, VALUE_PARAMS } from './sheets.js';
import { localTimestamp, showToast } from './ui.js';

const OFFLINE_KEY = 'code_offline';
// Solves not in the sheet yet: [{ spreadsheetId, row, slug, ...LEETCODE_FIELDS, sameBefore }].
const OFFLINE_SOLVES_KEY = 'code_offline_solves';
const OFFLINE_FILES_KEY = 'code_offline_files'; // { version, at } of the kept app files
const APP_CACHE = 'code-app'; // sw.js's too
const SHEET_CACHE = 'code-sheet';
const OFFLINE_RENEW_MS = 24 * 60 * 60 * 1000;
const RESUME_CHECK_MS = 10 * 1000;
// Never reloads by itself more often, whatever the connection does.
const RESUME_RELOAD_GAP_MS = 60 * 1000;
const RESUME_RELOAD_KEY = 'code_offline_reload_at';
const DOWNLOADS_AT_ONCE = 8;

// This page began without Google, so it can't sign in until it reloads.
let startedOffline = false;
// The connection was lost since the last full load.
let resumeWanted = false;
// Ranges whose latest read came from the copy, and when that copy was taken.
const rangesFromCopy = new Set();
let copyTakenAt = null;
// What account.js does at each of these.
let page = { mayLeave: () => true, reload: async () => {}, signedOut: () => {} };

export function offlineModeOn() {
  try {
    return localStorage.getItem(OFFLINE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setStartedOffline() {
  startedOffline = true;
}

export function offlineNow() {
  return offlineModeOn() && (startedOffline || navigator.onLine === false);
}

// What is on screen may be older than the sheet, its row numbers included.
export function usingOfflineCopy() {
  return rangesFromCopy.size > 0;
}

export const copyTime = () => copyTakenAt;

// Asks the site itself: navigator.onLine is also true on a network without internet.
export function siteReachable() {
  return fetch(`favicon.ico?ping=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(5000) })
    .then((res) => res.ok, () => false);
}

// --- The sheet's copy --------------------------------------------------------

// The tab list, kept beside the tab's own range.
export const TAB_LIST = 'tabs';

function copyUrl(range) {
  return new URL(`offline-copy/${getActiveSpreadsheetId()}/${encodeURIComponent(range)}`, document.baseURI).href;
}

// `live()`'s answer, kept on the device while Works offline is on; without a connection,
// the one kept last.
export async function liveOrCopied(range, live) {
  if (!offlineModeOn()) return live();
  if (offlineNow()) return copiedValues(range);
  try {
    const response = await live();
    await keepValues(range, response);
    return response;
  } catch (err) {
    if (!err.unreachable) throw err;
    return copiedValues(range);
  }
}

async function keepValues(range, response) {
  rangesFromCopy.delete(range);
  try {
    const cache = await caches.open(SHEET_CACHE);
    await cache.put(copyUrl(range), new Response(JSON.stringify({ at: Date.now(), response })));
  } catch (err) {
    console.warn('Keeping the offline copy failed:', err);
  }
}

async function copiedValues(range) {
  resumeWanted = true;
  watchForConnection();
  const kept = await (await caches.open(SHEET_CACHE)).match(copyUrl(range));
  if (!kept) throw new Error("You're offline, and your solves aren't on this device yet.");
  const { at, response } = await kept.json();
  // Not used for a row number, so nothing is written wrongly by it.
  if (range !== TAB_LIST) rangesFromCopy.add(range);
  copyTakenAt = at;
  return response;
}

// --- The app's copy ----------------------------------------------------------

// The files index.html names, then those the app loads on first use: the lists, every
// problem with its images, and Python. Older ones go last. Again only after an update, or a day.
async function keepAppFiles() {
  const cache = await caches.open(APP_CACHE);
  const at = (path) => new URL(path, document.baseURI).href;
  const kept = readStoredJson(localStorage, OFFLINE_FILES_KEY);
  if (kept?.version === VERSION && Date.now() - kept.at < OFFLINE_RENEW_MS && await cache.match(at('.'))) return;

  const text = async (url) => {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`${url} returned ${res.status}`);
    return res.text();
  };
  const html = await text('index.html');
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const worker = versioned('assets/js/workers/pyodide-worker.js');
  const python = /PYODIDE = "([^"]+)"/.exec(await text(worker))[1];
  const manifest = versioned('data/manifest.json');
  const { problems } = JSON.parse(await text(manifest));
  const files = new Set([
    ...[...doc.querySelectorAll('script[src], link[rel="stylesheet"], link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]')]
      .map((el) => el.getAttribute('src') || el.getAttribute('href')),
    ...Object.values(JSON.parse(doc.querySelector('script[type="importmap"]').textContent).imports),
    worker, manifest, ...['data/categories.json', 'data/assessment.json', 'data/cheatsheet.json', 'assets/python/harness.py', 'LICENSE'].map(versioned),
    ...['pyodide.js', 'pyodide.asm.js', 'pyodide.asm.wasm', 'pyodide-lock.json', 'python_stdlib.zip'].map((name) => python + name),
  ].filter((url) => !url.startsWith('https://accounts.google.com/')).map(at));

  const keep = async (url) => {
    // An address with a release in it always names the same file.
    const had = /[?&]v=|@|\/v?\d+\.\d+\.\d+\//.test(url) && await cache.match(url);
    if (had) return had;
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`${url} returned ${res.status}`);
    await cache.put(url, res.clone());
    return res;
  };
  await eachOf([...files], keep);
  // A problem with no file of its own yet shows its links only.
  await eachOf(problems.map((p) => at(versioned(`data/challenges/${p.slug}.json`))), async (url) => {
    const res = await keep(url).catch((err) => { if (/returned 404$/.test(err.message)) return null; throw err; });
    if (!res) return;
    files.add(url);
    for (const [image] of (await res.text()).matchAll(/data\/challenges\/images\/[\w.-]+/g)) {
      files.add(at(versioned(image)));
      await keep(at(versioned(image)));
    }
  });
  await cache.put(at('.'), new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
  files.add(at('.'));
  await Promise.all((await cache.keys()).filter(({ url }) => !files.has(url)).map((request) => cache.delete(request)));
  writeStoredJson(localStorage, OFFLINE_FILES_KEY, { version: VERSION, at: Date.now() });
}

async function eachOf(list, work) {
  const left = [...list];
  await Promise.all(Array.from({ length: DOWNLOADS_AT_ONCE }, async () => { while (left.length) await work(left.shift()); }));
}

// --- Solves waiting to be sent -----------------------------------------------
// Each has a negative `row` until the sheet gives it a real one.

const everyOfflineSolve = () => readStoredJson(localStorage, OFFLINE_SOLVES_KEY) ?? [];

export function offlineSolves() {
  const spreadsheetId = getActiveSpreadsheetId();
  return everyOfflineSolve().filter((l) => l.spreadsheetId === spreadsheetId);
}

function writeOfflineSolves(list) {
  if (!writeStoredJson(localStorage, OFFLINE_SOLVES_KEY, list)) throw new Error("This browser's storage is full or blocked.");
  updateOfflineMenu();
}

// A new one, or the waiting `row` changed. Returns its row.
export function keepSolveOffline(log, row = null) {
  const list = everyOfflineSolve();
  if (row === null) {
    const kept = { ...log, spreadsheetId: getActiveSpreadsheetId(), row: Math.min(-Date.now(), ...list.map((l) => l.row - 1)) };
    delete kept.sameBefore;
    writeOfflineSolves([...list, kept]);
    return kept.row;
  }
  if (!list.some((l) => l.row === row)) throw new Error('This one is already in your sheet. Close it and open it from the list.');
  writeOfflineSolves(list.map((l) => (l.row === row ? { ...l, ...log, row } : l)));
  return row;
}

export function dropOfflineSolves(rows) {
  writeOfflineSolves(everyOfflineSolve().filter((l) => !rows.includes(l.row)));
}

const sameSolve = (a, b) => LEETCODE_FIELDS.every((key) => String(a[key] ?? '').trim() === String(b[key] ?? '').trim());
// How many rows of the sheet read exactly like `log`.
const countInSheet = (log) => allLogs().filter((l) => l.row > 0 && sameSolve(l, log)).length;

const solveCountText = (n) => `${n} solve${n === 1 ? '' : 's'}`;

let sendingOffline = null;

// One run at a time, over every open tab, so none is added twice.
export function sendOfflineSolves() {
  if (!offlineSolves().length || offlineNow()) return Promise.resolve();
  sendingOffline ??= (navigator.locks
    ? navigator.locks.request('code-offline-solves', { ifAvailable: true }, (lock) => (lock ? sendEachOfflineSolve() : undefined))
    : sendEachOfflineSolve()
  ).finally(() => { sendingOffline = null; });
  return sendingOffline;
}

async function sendEachOfflineSolve() {
  let sent = 0;
  let problem = '';
  try {
    for (const { row } of offlineSolves()) {
      await refreshLeetcode();
      if (usingOfflineCopy()) throw new Error('the connection was lost');
      const log = offlineSolves().find((kept) => kept.row === row);
      if (!log) continue;
      // An earlier try whose answer was lost may have arrived: then there is one more like it.
      const same = countInSheet(log);
      if (log.sameBefore === undefined || same <= log.sameBefore) {
        keepSolveOffline({ sameBefore: same }, row);
        await writeLeetcodeLog(log);
      }
      dropOfflineSolves([row]);
      sent += 1;
    }
  } catch (err) {
    problem = `Couldn't send ${solveCountText(offlineSolves().length)}: ${err.message}. Will try again.`;
  }
  if (sent) await refreshLeetcode().catch(() => {});
  const text = [sent ? `Sent to your sheet: ${solveCountText(sent)}.` : '', problem].filter(Boolean).join(' ');
  if (text) showToast(text, Boolean(problem));
}

// --- The switch --------------------------------------------------------------

function updateOfflineMenu() {
  $('offline-switch').checked = offlineModeOn();
  const waiting = offlineSolves().length;
  $('offline-send-btn').hidden = !waiting;
  $('offline-send-btn').textContent = `${solveCountText(waiting)} to send`;
}

async function turnOfflineModeOn() {
  if (!('serviceWorker' in navigator) || !('caches' in window)) throw new Error("this browser doesn't support it");
  if (!isSignedIn() || !getActiveSpreadsheetId()) throw new Error('sign in first');
  if (!await siteReachable()) throw new Error('connect to the internet first');
  localStorage.setItem(OFFLINE_KEY, '1');
  await navigator.serviceWorker.register('sw.js');
  await keepAppFiles();
  // The tab afresh, whatever an earlier use left.
  await caches.delete(SHEET_CACHE);
  resetSheetReads();
  const { sheets } = await getSpreadsheetMetadata();
  if (sheets.some((s) => LEETCODE_RANGE().startsWith(`'${s.properties.title}'!`))) await getValues(LEETCODE_RANGE(), VALUE_PARAMS);
  // Asks the browser not to clear it when space runs low; a no changes nothing here.
  navigator.storage?.persist?.().catch(() => {});
}

// This app's own only: other apps share this site.
export async function removeOwnServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(registrations.filter((reg) => reg.scope === APP_ROOT_URL).map((reg) => reg.unregister()));
}

// Also on sign-out: nothing of the sheet stays on the device.
export async function turnOfflineModeOff() {
  [OFFLINE_KEY, OFFLINE_SOLVES_KEY, OFFLINE_FILES_KEY].forEach((key) => removeStoredKey(localStorage, key));
  rangesFromCopy.clear();
  startedOffline = false;
  resumeWanted = false;
  updateOfflineMenu();
  await removeOwnServiceWorker();
  if ('caches' in window) await Promise.all([APP_CACHE, SHEET_CACHE].map((name) => caches.delete(name)));
}

async function onOfflineSwitch({ target }) {
  target.disabled = true;
  try {
    if (target.checked) {
      showToast('Getting ready to work offline…');
      await turnOfflineModeOn();
      showToast('Works offline is on.');
    } else if (everyOfflineSolve().length) {
      showToast(`${solveCountText(everyOfflineSolve().length)} must be sent first.`, true);
    } else {
      await turnOfflineModeOff();
      showToast('Works offline is off.');
    }
  } catch (err) {
    await turnOfflineModeOff().catch(() => {});
    showToast(`Couldn't turn on Works offline: ${err.message}.`, true);
  } finally {
    target.disabled = false;
    updateOfflineMenu();
  }
}

// False when the user would rather keep solves that haven't been sent.
export function confirmLosingOfflineSolves() {
  const waiting = everyOfflineSolve().length;
  return !waiting || confirm(`Sign out and lose ${solveCountText(waiting)} not sent yet?`);
}

// --- Back online -------------------------------------------------------------

// After every load: from the sheet, sends what waits and renews both copies.
export async function afterOfflineLoad() {
  updateOfflineMenu();
  if (!offlineModeOn()) return;
  if (offlineNow() || usingOfflineCopy()) {
    showToast(copyTakenAt ? `You're offline. Sheet from ${localTimestamp(new Date(copyTakenAt))}.` : "You're offline.");
    return;
  }
  resumeWanted = false;
  await sendOfflineSolves();
  keepAppFiles().catch((err) => console.warn('Renewing the offline copy failed:', err));
}

let resuming = false;

async function resumeOnline() {
  if (!resumeWanted || resuming || !offlineModeOn() || document.hidden || navigator.onLine === false) return;
  // An open form is finished first: signing in again leaves the page, and its row may move.
  if (isFormOpen()) return;
  resuming = true;
  try {
    if (!await siteReachable()) return;
    if (startedOffline) {
      if (!page.mayLeave()) return;
      if (Date.now() - (Number(readStoredJson(sessionStorage, RESUME_RELOAD_KEY)) || 0) < RESUME_RELOAD_GAP_MS) return;
      if (writeStoredJson(sessionStorage, RESUME_RELOAD_KEY, Date.now())) location.reload();
      return;
    }
    if (loadStoredToken()) {
      await page.reload();
      return;
    }
    if (renewSilently()) return;
    resumeWanted = false;
    page.signedOut();
    if (offlineSolves().length) showToast(`Sign in to send ${solveCountText(offlineSolves().length)}.`);
  } finally {
    resuming = false;
  }
}

// The check runs only while a connection is awaited.
let resumeTimer = null;

function watchForConnection() {
  resumeTimer ??= setInterval(() => {
    if (resumeWanted) {
      resumeOnline();
      return;
    }
    clearInterval(resumeTimer);
    resumeTimer = null;
  }, RESUME_CHECK_MS);
}

export function initOffline(actions) {
  page = actions;
  updateOfflineMenu();
  // Again after Clear cache, which takes it away.
  if (offlineModeOn()) navigator.serviceWorker?.register('sw.js').catch((err) => console.warn('Works offline:', err));
  $('offline-switch').addEventListener('change', onOfflineSwitch);
  window.addEventListener('offline', () => {
    if (!offlineModeOn()) return;
    resumeWanted = true;
    watchForConnection();
    showToast("You're offline. New solves save on this device.");
  });
  window.addEventListener('online', resumeOnline);
  document.addEventListener('visibilitychange', resumeOnline);
}
