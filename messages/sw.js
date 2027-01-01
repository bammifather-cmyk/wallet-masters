/* Bammi, 2027-01-01: the app loads this page from the server, so with no network the WebView had nothing
   to show at all, not even the last inbox. This keeps one copy of the page on the phone and serves it
   when the network is gone. The page itself still saves the messages (localStorage), and every request
   for fresh data goes straight to the network first, so a stale copy is never preferred while online. */
const CACHE = 'oat-messages-page-v1';
const PAGE = '/messages';
const NET_TIMEOUT = 4000;

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.add(new Request(PAGE, { cache: 'reload' }))).catch(() => {}));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

function isPage(req, url) {
  if (req.mode === 'navigate') return true;
  return url.pathname === '/messages' || url.pathname === '/messages/' || url.pathname === '/sms';
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (!isPage(req, url)) return;   // data calls are handled by the page, never served stale

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const fresh = await Promise.race([
        fetch(req, { cache: 'no-store' }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), NET_TIMEOUT))
      ]);
      if (fresh && fresh.ok) { cache.put(PAGE, fresh.clone()).catch(() => {}); return fresh; }
      throw new Error('bad response');
    } catch (err) {
      const hit = await cache.match(PAGE);
      if (hit) return hit;
      return new Response('<meta name="viewport" content="width=device-width,initial-scale=1"><body style="background:#0d1117;color:#cfd6e4;font-family:system-ui;padding:40px;text-align:center">No connection and no saved copy yet. Open Messages once with internet, then it works offline.</body>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }
  })());
});
