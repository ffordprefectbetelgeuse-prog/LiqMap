// LIQMAP service worker v4 — кэширует app-shell для офлайн-запуска.
// Биржевые данные (Bybit/Binance/OKX/Yahoo) всегда идут в сеть; кэшируем только shell и иконки.
// v4: кэшируем корень "./" + оба имени файла (index.html / LIQMAP.html),
//     чтобы при ЛЮБОМ start_url / любом разрешении iOS навигация попадала в кэш.
//     На любой 404-навигации отдаём кэшированный shell вместо 404.
const CACHE = 'liqmap-v4';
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
      // удаляем ВСЕ старые кэши (v2/v3) — чистый старт
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   // кросс-доменные запросы к биржам — всегда в сеть
  // навигация: сначала кэш (точное совпадение), затем сеть, на 404/сбое — shell
  if (req.mode === 'navigate') {
    e.respondWith(
      caches.match(req).then(function (cached) {
        if (cached) return cached;
        return fetch(req).then(function (resp) {
          if (resp && resp.status === 200) {
            caches.open(CACHE).then(function (c) { c.put(req, resp.clone()); });
            return resp;
          }
          // 404/иная ошибка → отдаём shell (корень), не показываем 404
          return caches.match('./').then(function (sh) {
            return sh || caches.match('./index.html').then(function (s2) { return s2 || resp; });
          });
        }).catch(function () {
          // офлайн → shell
          return caches.match('./').then(function (sh) { return sh || caches.match('./index.html'); });
        });
      })
    );
    return;
  }
  // прочие GET (активы, иконки) — stale-while-revalidate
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
