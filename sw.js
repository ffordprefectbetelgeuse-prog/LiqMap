// LIQMAP service worker — кэширует app-shell для офлайн-запуска.
// Биржевые данные (Bybit/Binance/OKX/Yahoo) всегда идут в сеть; кэшируем только саму страницу и иконки.
const CACHE = 'liqmap-v3';
const SHELL = [
  './',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return Promise.all(SHELL.map(function (u) {
        return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   // кросс-доменные запросы к биржам — всегда в сеть
  e.respondWith(
    caches.match(req).then(function (cached) {
      const network = fetch(req).then(function (resp) {
        if (resp && resp.status === 200) {
          caches.open(CACHE).then(function (c) { c.put(req, resp.clone()); });
          return resp;
        }
        // навигация вернула ошибку (404 и пр.) — отдаём кэшированный app-shell
        if (req.mode === 'navigate') {
          return caches.match('./').then(function (sh) { return sh || resp; });
        }
        return resp;
      }).catch(function () {
        if (req.mode === 'navigate') return caches.match('./');
        return cached;
      });
      return cached || network;
    })
  );
});
