// LIQMAP service worker v9 — кэширует app-shell для офлайн-запуска.
// Биржевые данные (Bybit/Binance/OKX/Yahoo) всегда идут в сеть; кэшируем только shell и иконки.
// v5 (ВАЖНО): навигации — NETWORK-FIRST. В v4 был cache-first: установленная PWA навсегда
//     показывала первую закэшированную версию и обновления не доходили до пользователей.
//     Теперь при каждом запуске берём свежий файл с сети; кэш — только офлайн-фоллбэк и 404-фоллбэк.
// v4: кэшируем корень + оба имени файла (index.html / LIQMAP.html), на 404-навигации отдаём shell.
const CACHE = 'liqmap-v10';
const SHELL = [
  './',
  './index.html',
  './LIQMAP.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      // каждый файл кэшируем отдельно; 404 на каком-то имени не ломает установку
      return Promise.all(SHELL.map(function (u) {
        return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      // удаляем ВСЕ старые кэши (v2/v3/v4) — чистый старт
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   // кросс-доменные запросы к биржам — всегда в сеть
  // навигация: сеть → (404/сбой) → кэш-shell. Обновления доходят при каждом запуске.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(function (resp) {
        if (resp && resp.status === 200) {
          const copy = resp.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
          return resp;
        }
        // 404/иная ошибка → отдаём shell, не показываем 404
        return caches.match('./').then(function (sh) {
          return sh || caches.match('./index.html').then(function (s2) { return s2 || resp; });
        });
      }).catch(function () {
        // офлайн → shell
        return caches.match('./').then(function (sh) { return sh || caches.match('./index.html'); });
      })
    );
    return;
  }
  // прочие GET (активы, sw-файл, иконки) — stale-while-revalidate
  e.respondWith(
    caches.match(req).then(function (cached) {
      const network = fetch(req).then(function (resp) {
        if (resp && resp.status === 200) {
          caches.open(CACHE).then(function (c) { c.put(req, resp.clone()); });
        }
        return resp;
      }).catch(function () { return cached; });
      return cached || network;
    })
  );
});
