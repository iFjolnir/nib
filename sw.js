// Service worker (web app only, not the Android app): makes Nib installable and lets it open offline.
//
// Network first, like vd: when online, every request goes to the server (so a new deploy shows up
// on the next load) and the fresh copy is stored; when offline, or the network takes too long, the
// stored copy is used. Your notes themselves come from Supabase and aren't cached here.
// Only bump CACHE_NAME when this file's own caching rules change.
var CACHE_NAME = 'nib-v1';
var NETWORK_TIMEOUT_MS = 4000;

var APP_SHELL = ['./', 'index.html', 'note.html', 'note-tab.html', 'styles.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) { return cache.addAll(APP_SHELL); }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE_NAME; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   // Supabase etc.: straight to the network

  // A note page is the same page whichever note it shows (?id=…): one cache entry per page.
  var cacheKey = req.mode === 'navigate' ? url.origin + url.pathname : req;

  event.respondWith(caches.open(CACHE_NAME).then(function (cache) {
    var fromNetwork = fetch(req, { cache: 'no-cache' }).then(function (res) {
      if (res && res.ok) cache.put(cacheKey, res.clone());
      return res;
    });
    fromNetwork.catch(function () {});   // a late failure after the cache already answered isn't an error
    var timeout = new Promise(function (resolve) { setTimeout(resolve, NETWORK_TIMEOUT_MS); });
    var fromCache = function () { return cache.match(cacheKey, { ignoreSearch: true }); };

    return Promise.race([fromNetwork, timeout]).then(function (res) {
      return res || fromCache().then(function (hit) { return hit || fromNetwork; });
    }).catch(function () {
      return fromCache().then(function (hit) { return hit || Response.error(); });
    });
  }));
});
