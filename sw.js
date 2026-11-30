// Keeps the site on the phone so switching pages is instant, even on a slow connection.
// version.txt always comes from the network (it decides which app code loads);
// pages are shown from the cache at once and refreshed in the background;
// versioned files (?v=…), data and audio are cached the first time they are fetched.
const CACHE = 'phonics-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.endsWith('/version.txt')) return;                 // network only
  if (req.mode === 'navigate' || /\.(html|css)$|\/$/.test(url.pathname)) {   // stale-while-revalidate
    e.respondWith(caches.open(CACHE).then(async c => {
      const hit = await c.match(req, { ignoreSearch: true });
      const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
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
    }
    return r;
  }));
});
