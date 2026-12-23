/* Video studio service worker: makes the studio installable (Android, Windows/Mac Chrome and Edge) and opens fast.
   It never caches /api (every answer is live from the studio computer) and never serves a stale page: pages come
   from the network, with an offline note when the studio computer can't be reached. Built files (hashed names
   under assets/) and icons are cached on first use; a new build has new names, and old ones are dropped. */
const CACHE = 'vp-studio-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const offline = () => new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark"><title>Studio not reachable</title>
<style>body{font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;margin:0;padding:max(24px,env(safe-area-inset-top)) 24px;max-width:36rem}h1{font-size:20px}button{font:inherit;padding:8px 16px}</style>
<h1>The studio computer is not reachable</h1>
<p>The studio runs on your computer; this app only opens it. Check that:</p>
<ul><li>the computer is on and awake, with <code>vp studio --remote</code> (or <code>--lan</code>) running;</li>
<li>Tailscale is connected on this device (for <code>--remote</code>), or you are on the same Wi-Fi (for <code>--lan</code>).</li></ul>
<button onclick="location.reload()">Try again</button></html>`, {status: 503, headers: {'content-type': 'text/html; charset=utf-8'}});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/pair')) return;
  if (req.mode === 'navigate') { e.respondWith(fetch(req).catch(offline)); return; }
  if (/\/(assets|icons)\//.test(url.pathname)) {
    e.respondWith(caches.open(CACHE).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) {
        c.put(req, res.clone());
        // Keep the cache small: hashed files from older builds are not needed once a newer one is cached.
        c.keys().then((keys) => keys.length > 40 && keys.slice(0, keys.length - 40).forEach((k) => c.delete(k)));
      }
      return res;
    }));
  }
});

/* Notifications (src/studio/notify.ts sends them): one per video, a newer one replaces it. A tap opens that video. */
self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data.json(); } catch { /* shown without details */ }
  e.waitUntil(self.registration.showNotification(m.title || 'Studio', {
    body: m.body || 'A video is waiting for you.', tag: m.tag || 'studio', renotify: true, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', data: {url: m.url || '#/'}}));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '#/', self.registration.scope).href;
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({type: 'window', includeUncontrolled: true})).filter((c) => c.url.startsWith(self.registration.scope));
    const page = open.find((c) => c.url === url) || open.find((c) => c.visibilityState === 'visible') || open[0];
    if (!page) return self.clients.openWindow(url);
    if (page.url !== url) page.postMessage({open: new URL(url).hash});
    return page.focus();
  })());
});
