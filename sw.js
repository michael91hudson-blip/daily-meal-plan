/* Offline copy. Saves every file on the first visit. With a signal the newest
   files load (each open checks with the server first); with no signal the saved files open.
   Change VERSION on each update. */
var VERSION = 'meals-20261208';
var FILES = [
  './', 'index.html', 'styles.css?v=20261208', 'content.js?v=20261208', 'foods.js?v=20261208', 'app.js?v=20261208',
  'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'fonts/nunito-latin-wght-normal.woff2'
];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) {
    return Promise.all(FILES.map(function (u) {
      return fetch(u, { cache: 'reload' }).then(function (res) { if (!res.ok) throw new Error(u); return c.put(u, res); });
    }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(r, { cache: 'no-cache' }).then(function (res) {
      if (res && res.ok) { var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(r, copy); }); }
      return res;
    }).catch(function () {
      return caches.match(r, { ignoreSearch: true }).then(function (m) { return m || caches.match('index.html'); });
    })
  );
});
