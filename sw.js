// Keeps the site on the phone so switching pages is instant, even on a slow connection.
// - Versioned files (?v=… — code, data and audio, all carrying the number in version.txt) never change,
//   so they come from the saved copy once fetched. When a new version arrives, the older copies are dropped.
// - Everything else (pages, style, version.txt, vendor code) comes from the network when it answers
//   within 2 s, so updates show at once; otherwise, and when offline, from the saved copy.
// The saved copies are capped, so the phone's storage does not fill up with audio over time.
const CACHE = 'phonics-v2';
const MAX_ENTRIES = 2500;
const TIMEOUT_MS = 2000;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  // only this site's own caches: the voice model's cache (transformers.js) must stay
  for (const k of await caches.keys()) if (k.startsWith('phonics-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
  await trim();
})()));

const verOf = u => { const v = new URL(u).searchParams.get('v'); return v == null ? null : v; };
const num = v => (/^\d+$/.test(v) ? +v : NaN);

// drop copies of older versions, then the oldest copies beyond the cap
async function trim() {
  const c = await caches.open(CACHE);
  const keys = await c.keys();
  let newest = -Infinity;
  for (const k of keys) { const n = num(verOf(k.url)); if (n > newest) newest = n; }
  const keep = [];
  for (const k of keys) {
    const v = verOf(k.url);
    if (v != null && num(v) < newest) await c.delete(k); else keep.push(k);
  }
  for (let i = 0; i < keep.length - MAX_ENTRIES; i++) await c.delete(keep[i]);   // keys come oldest first
}
let puts = 0, trimming = null;
function save(c, req, r) {
  if (r.status !== 200) return Promise.resolve();                     // no partial (206) or error responses
  return c.put(req, r.clone()).then(() => {
    if (++puts % 100 === 0 && !trimming) return (trimming = trim().finally(() => { trimming = null; }));
  }).catch(() => {});
}

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (req.headers.has('range')) return;                               // media elements: let the browser handle it
  if (url.searchParams.has('v')) {                                    // cache first
    e.respondWith(caches.open(CACHE).then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      const r = await fetch(req);
      e.waitUntil(save(c, req, r));
      return r;
    }));
    return;
  }
  e.respondWith(caches.open(CACHE).then(async c => {                  // network first (2 s), else the saved copy
    const net = fetch(req, { cache: 'no-cache' });
    e.waitUntil(net.then(r => save(c, req, r)).catch(() => {}));      // keep saving even after the saved copy was answered
    const saved = () => c.match(req, { ignoreSearch: true });
    const slow = new Promise(res => setTimeout(res, TIMEOUT_MS)).then(saved);
    try { return (await Promise.race([net, slow])) || await net; }
    catch { return (await saved()) || Response.error(); }
  }));
});
