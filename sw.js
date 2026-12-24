// Service worker: makes the app installable and playable offline.
// Online every request goes to the network first, so a deploy shows up on the next launch; the cache is the
// offline fallback. On install it precaches every file listed in precache.json (written by the deploy workflow;
// absent locally, then only visited files are cached). BUILD is stamped by the deploy, so each deploy installs
// a fresh worker and drops the old cache.
const BUILD = '786199f4949a';
const CACHE = `brain-evolution-${BUILD}`;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    // All or nothing (3.12.23): when one file does not come, the install fails, the worker before and its full cache stay, and
    // the browser tries again at the next start. Until then a failed file left an empty cache in place of the full one,
    // and the app did not open offline. `reload` goes past the HTTP cache, which may hold a file of the deploy before.
    const resp = await fetch('precache.json', {cache: 'no-store'});
    if (resp.ok) await (await caches.open(CACHE)).addAll((await resp.json()).map(url => new Request(url, {cache: 'reload'})));
    else if (resp.status !== 404) throw new Error(`precache.json: HTTP ${resp.status}`);   // 404 — a local run
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // only our own caches: other sites of the same address (github.io) keep theirs
    for (const key of await caches.keys()) if (key.startsWith('brain-evolution-') && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin || req.headers.has('range')) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    let resp = null, failed = null;
    try { resp = await fetch(req); } catch (e) { failed = e; }
    if (resp?.ok || (resp && resp.status < 400)) {
      if (resp.status === 200) cache.put(req, resp.clone());
      return resp;
    }
    // No network, or the server answers with an error (3.12.23): the kept copy is better. Precached files are stored
    // without ?v=, so match ignoring the query.
    const hit = await cache.match(req) || await cache.match(req, {ignoreSearch: true})
      || (req.mode === 'navigate' ? await cache.match('./', {ignoreSearch: true}) : undefined);
    if (hit || resp) return hit || resp;
    throw failed;
  })());
});
