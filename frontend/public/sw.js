const cacheName = 'escapism-brand-v1';
const icons = ['/pwa/192.png', '/pwa/512.png', '/pwa/maskable.png'];
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(icons)));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('escapism-brand-') && key !== cacheName)
            .map((key) => caches.delete(key)),
        ),
      ),
  );
});
self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (!url.search && icons.includes(url.pathname)) {
    event.respondWith(caches.match(req, { cacheName }).then((hit) => hit || fetch(req)));
  } else if (req.mode === 'navigate' && !/^\/(api|media|health)(\/|$)/.test(url.pathname)) {
    event.respondWith(
      fetch(req).catch(
        () =>
          new Response(
            '<!doctype html><html lang="uk"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Escapism</title><body style="background:#f8f5ef;color:#852638;text-align:center;padding:12vh 1rem"><h1>Escapism</h1><p>Немає зв’язку із сайтом. Перевір інтернет і спробуй ще раз.</p><a href="" style="color:inherit">Спробувати ще раз</a></body></html>',
            {
              status: 503,
              headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
            },
          ),
      ),
    );
  }
});
