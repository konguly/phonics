// Keeps the site on the phone so switching pages is instant, even on a slow connection.
// version.txt always comes from the network (it decides which app code loads);
// pages come from the network when it answers within 2 s (so updates show at once), else from the saved copy;
// code (.js) the same way, so a module whose ?v= was not bumped still updates;
// data and audio are cached the first time they are fetched (their ?v= changes when they do).
const CACHE = 'phonics-v1';   // sw.js v2
self.addEventListener('install', () => self.skipWaiting());
// keep the saved copy from growing without end: past 2,500 files, drop the oldest 500
// (recordings are ~5 KB; word-list parts up to ~1 MB, so this stays well within a phone's limits)
let trimming = false;
async function trim(c) {
  if (trimming) return; trimming = true;
  try { const keys = await c.keys(); if (keys.length > 2500) for (const k of keys.slice(0, 500)) await c.delete(k); }
  finally { trimming = false; }
}
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.endsWith('/version.txt')) return;                 // network only
  if (req.mode === 'navigate' || /\.(html|css|js|mjs)$|\/$/.test(url.pathname)) {   // pages and code: network first (2 s), else the saved copy
    e.respondWith(caches.open(CACHE).then(async c => {
      const net = fetch(req, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(req, r.clone()); return r; });
      const slow = new Promise(res => setTimeout(res, 2000)).then(() => c.match(req, { ignoreSearch: true }));
      try { return (await Promise.race([net, slow])) || await net; }
      catch { return (await c.match(req, { ignoreSearch: true })) || Response.error(); }
    }));
    return;
  }
  e.respondWith(caches.open(CACHE).then(async c => {                  // cache first
    const hit = await c.match(req);
    if (hit) return hit;
    const r = await fetch(req);
    if (r.ok && r.status === 200) {
      c.put(req, r.clone());
      if (url.search) for (const k of await c.keys()) {                // drop older versions of the same file
        const ku = new URL(k.url); if (ku.pathname === url.pathname && ku.search !== url.search) c.delete(k);
      }
      trim(c);
    }
    return r;
  }));
});
