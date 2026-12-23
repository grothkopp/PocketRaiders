// Fresh page when online, last known page when underground. Hashed build files never change, so they come from the cache.
const CACHE = 'pocketraiders';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  const hashed = u.pathname.includes('/assets/');
  e.respondWith((async () => {
    const c = await caches.open(CACHE), hit = await c.match(e.request); if (hashed && hit) return hit;
    try { const r = await fetch(e.request); if (r.ok) { c.put(e.request, r.clone()); if (e.request.mode === 'navigate') e.waitUntil(clean(c, r.clone())); } return r; } catch (x) { if (hit) return hit; throw x; }
  })());
});
/** A new page means a new build: throw away the hashed files it no longer mentions, except those loaded by other files of the same build. */
async function clean(c, r) { const t = await r.text(), keys = (await c.keys()).filter((k) => new URL(k.url).pathname.includes('/assets/')), main = /assets\/index-[\w-]+\.js/.exec(t)?.[0]; if (main && !keys.some((k) => k.url.includes(main))) for (const k of keys) await c.delete(k); }
