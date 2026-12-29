/* The account icon at the top right, its menu and the sign-in.
   Signed out it is the glowing 🔑; signed in, the account's picture. */
import { state } from '../core/state.js';
import { $ } from '../core/utils.js';
import { ACCOUNT_HINT_STORAGE_KEY, fetchUserInfo, getAccessToken, initAuth, signIn, signOut } from './auth.js';
import { getActiveSpreadsheetId, getActiveSpreadsheetName, openTemplateCopyLink, pickSpreadsheet, renameActiveSpreadsheet } from './drive.js';
import { clearSolves, forgetSheet, refreshLeetcode, tracking } from './leetcode.js';
import { setupLeetcodeForm } from './leetcode-form.js';
import {
  afterOfflineLoad, copyTime, initOffline, offlineModeOn, offlineNow, removeOwnServiceWorker, sendOfflineSolves,
  siteReachable, usingOfflineCopy,
} from './offline.js';
import { resetSheetReads } from './sheets.js';
import { localTimestamp, showToast } from './ui.js';

// Never away from a problem being solved, nor from an assessment.
const mayLeave = () => !state.assessing && !!$('gate') && !$('gate').hidden;

// The one icon, at the right end of the bar now on the page; an assessment has none, as
// signing in opens another window, nor has a page that asks for none.
export function placeAccount(bar, none = false) {
  // Redrawn in place, as when the solves arrive, it stays as it is, its menu open.
  if ($('header-actions').parentElement !== bar) {
    closeMenu();
    bar.append($('header-actions'));
  }
  $('header-actions').hidden = none || state.assessing;
}

function setUIState(uiState) {
  $('file-gate').hidden = uiState !== 'needsFile';
  $('signin-btn').hidden = uiState !== 'signedOut';
  $('account-menu').hidden = uiState === 'signedOut';
  $('refresh-btn').hidden = uiState !== 'dashboard';
}

function handleAuthChange(token, error) {
  if (!token) {
    // A failed sign-in leaves the 🔑 icon to try again; no banner.
    if (error && !error.silent) console.warn('Sign-in failed:', error.type || error.error || 'unknown error', error.message || '');
    // Works offline: the device's copy of the sheet needs no sign-in.
    if (offlineNow() && getActiveSpreadsheetId()) {
      setUIState('dashboard');
      showAccountInitial(localStorage.getItem(ACCOUNT_HINT_STORAGE_KEY));
      if (!tracking()) loadSolves();
      return;
    }
    setUIState('signedOut');
    return;
  }

  populateAccountMenu().catch((err) => console.warn("The account's name couldn't be read:", err));

  if (getActiveSpreadsheetId()) {
    setUIState('dashboard');
    loadSolves();
  } else {
    setUIState('needsFile');
  }
}

// Reads the solves; Refresh re-reads everything, the tab list included.
async function loadSolves(forceRefresh = false) {
  if (forceRefresh) resetSheetReads();
  try {
    await refreshLeetcode();
    $('last-updated').textContent = usingOfflineCopy()
      ? `Offline copy of ${localTimestamp(new Date(copyTime()))}`
      : `Updated ${new Date().toLocaleTimeString('en-GB', { hour12: false })}`;
    await afterOfflineLoad();
  } catch (err) {
    showToast(`Couldn't load your solves: ${err.message}`, true);
  }
}

function showAccountInitial(name) {
  $('account-avatar-img').hidden = true;
  $('account-avatar-fallback').hidden = false;
  $('account-avatar-fallback').textContent = (name || '?').trim().charAt(0).toUpperCase();
}

// The account's picture (or its initial) and name/email in the menu.
async function populateAccountMenu() {
  if (!$('account-avatar-img').src) showAccountInitial(localStorage.getItem(ACCOUNT_HINT_STORAGE_KEY));
  const info = await fetchUserInfo();
  if (!info) return;
  if (info.picture) {
    $('account-avatar-img').src = info.picture;
    $('account-avatar-img').hidden = false;
    $('account-avatar-fallback').hidden = true;
  } else {
    showAccountInitial(info.name || info.email);
  }
  $('account-menu-name').textContent = info.name || '';
  $('account-menu-email').textContent = info.email || '';
}

// Shared by the file gate and the menu's Switch spreadsheet; rejects with 'cancelled' on a closed picker.
async function pickAndLoadSpreadsheet() {
  await pickSpreadsheet();
  setUIState('dashboard');
  forgetSheet();
  loadSolves(true);
}

// Drops Cache Storage, this app's service worker and the HTTP cache's copy of its own scripts and
// styles, then reloads, so old scripts can't outlive an update. Sign-in and unsent solves are kept.
async function clearCacheAndReload() {
  if (offlineModeOn() && !await siteReachable()) {
    showToast('Clear cache needs a connection.', true);
    return;
  }
  try {
    if ('caches' in window) {
      const keys = (await caches.keys()).filter((key) => key.startsWith('code-'));
      await Promise.all(keys.map((key) => caches.delete(key)));
    }
    await removeOwnServiceWorker();
    const modules = Object.values(JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports);
    const ownFiles = [
      location.href.split('#')[0],
      ...[...document.querySelectorAll('script[src], link[rel="stylesheet"][href]')].map((el) => el.src || el.href),
      ...modules.map((path) => new URL(path, document.baseURI).href),
    ].filter((url) => new URL(url).origin === location.origin);
    await Promise.all([...new Set(ownFiles)].map((url) => fetch(url, { cache: 'reload' }).catch(() => {})));
  } catch (err) {
    console.warn('Clear cache: some steps failed, reloading anyway —', err);
  }
  location.reload();
}

function closeMenu() {
  $('account-menu-dropdown').hidden = true;
  $('account-menu-btn').setAttribute('aria-expanded', 'false');
}

function openMenu() {
  const menu = $('account-menu-dropdown');
  menu.hidden = false;
  $('account-menu-btn').setAttribute('aria-expanded', 'true');
  // Fixed, because the bar's panel cuts off what overflows it.
  const r = $('account-menu-btn').getBoundingClientRect();
  const below = r.bottom + 8 + menu.offsetHeight <= innerHeight;
  menu.style.top = `${below ? r.bottom + 8 : Math.max(8, r.top - 8 - menu.offsetHeight)}px`;
  menu.style.left = `${Math.max(8, r.right - menu.offsetWidth)}px`;
}

function setupAccountMenu() {
  // A menu item closes the menu, then does its job.
  const onMenuItem = (id, action) => $(id).addEventListener('click', () => { closeMenu(); action(); });
  $('account-menu-btn').addEventListener('click', () => ($('account-menu-dropdown').hidden ? openMenu() : closeMenu()));
  document.addEventListener('pointerdown', (e) => { if (!$('account-menu').contains(e.target)) closeMenu(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
  window.addEventListener('resize', closeMenu);

  onMenuItem('refresh-btn', () => loadSolves(true));
  onMenuItem('clear-cache-btn', clearCacheAndReload);
  onMenuItem('offline-send-btn', () => {
    if (offlineNow() || usingOfflineCopy()) showToast('Will be sent when you are online.');
    else sendOfflineSolves();
  });
  onMenuItem('open-sheet-btn', () => {
    if (getActiveSpreadsheetId()) window.open(`https://docs.google.com/spreadsheets/d/${getActiveSpreadsheetId()}/edit`, '_blank');
    else setUIState('needsFile');
  });
  onMenuItem('switch-sheet-btn', async () => {
    try {
      await pickAndLoadSpreadsheet();
    } catch (err) {
      if (err.message !== 'cancelled') showToast(`Couldn't switch spreadsheet: ${err.message}`, true);
    }
  });
  onMenuItem('rename-sheet-btn', async () => {
    try {
      const currentName = await getActiveSpreadsheetName();
      const newName = prompt('Rename your spreadsheet', currentName);
      if (!newName || newName === currentName) return;
      await renameActiveSpreadsheet(newName);
    } catch (err) {
      showToast(`Couldn't rename the spreadsheet: ${err.message}`, true);
    }
  });
  onMenuItem('signout-btn', () => {
    signOut();
    if (getAccessToken()) return;   // kept, for solves not sent yet
    $('account-avatar-img').removeAttribute('src');
    ['account-menu-name', 'account-menu-email', 'last-updated'].forEach((id) => { $(id).textContent = ''; });
    clearSolves();
  });
}

function setupFileGate() {
  $('get-template-btn').addEventListener('click', openTemplateCopyLink);
  $('file-gate-close-btn').addEventListener('click', () => { $('file-gate').hidden = true; });
  $('select-sheet-btn').addEventListener('click', async () => {
    try {
      await pickAndLoadSpreadsheet();
    } catch (err) {
      if (err.message !== 'cancelled') showToast(`Couldn't select that file: ${err.message}`, true);
    }
  });
}

// Called once the problems are known: the sheet's rows are matched to them.
export function initAccount() {
  setupLeetcodeForm();
  setupAccountMenu();
  setupFileGate();
  $('signin-btn').addEventListener('click', signIn);
  initOffline({ mayLeave, reload: () => loadSolves(true), signedOut: () => handleAuthChange(null) });
  initAuth(handleAuthChange, { mayLeave, noGoogle: () => showToast("Couldn't reach Google. Check your connection and reload.", true) });
}
