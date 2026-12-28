/* Only while Works offline is on (assets/js/google/offline.js): opens the
   app without internet, from the files offline.js keeps. The network always comes first, so
   online it never serves an older file. Google's addresses never pass through here. */
const APP_CACHE = 'code-app';
// A connection that hangs counts as none, where there is a kept copy.
const NETWORK_WAIT_MS = 4000;
const ROOT = new URL('./', self.location.href);
const LIBRARIES = ['https://cdn.jsdelivr.net', 'https://cdnjs.cloudflare.com'];

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  const own = url.origin === ROOT.origin && url.pathname.startsWith(ROOT.pathname);
  // `ping` is offline.js asking whether there really is a connection.
  if (request.method !== 'GET' || url.searchParams.has('ping')) return;
  if (own || LIBRARIES.includes(url.origin)) event.respondWith(networkFirst(request));
});

async function networkFirst(request) {
  const kept = await keptCopy(request);
  if (!kept) return fetch(request);
  let timer;
  const wait = new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error('timeout')), NETWORK_WAIT_MS); });
  try {
    return await Promise.race([fetch(request), wait]);
  } catch {
    return kept;
  } finally {
    clearTimeout(timer);
  }
}

// Every page of the app is the same file, whatever its address asks for.
async function keptCopy(request) {
  const cache = await caches.open(APP_CACHE);
  return cache.match(request.mode === 'navigate' ? ROOT.href : request, { ignoreVary: true });
}
