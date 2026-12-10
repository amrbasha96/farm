const CACHE = 'mazraa-v8';
const ASSETS = [
  './', './index.html', './style.css', './manifest.webmanifest',
  './main.js', './world.js', './game.js', './util.js', './audio.js',
  './three.module.min.js',
  './grass.webp', './dirt.webp', './wood.webp', './tiles.webp',
  './stone.webp', './palm.webp', './tree.webp', './wheat.webp',
  './corn.webp', './tomato.webp', './hen.webp', './tuft.webp',
  './cow-body.webp', './cow-head.webp',
  './icon-192.png', './icon-512.png',
  './music.ogg', './sfx-rooster.ogg', './sfx-cow.ogg',
  './sfx-harvest.ogg', './sfx-egg.ogg',
  './sfx-water-fill.ogg', './sfx-water-pour.ogg', './sfx-milk.ogg'
];
self.addEventListener('install', (e) => {
  // one missing file must never stop the app installing
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(ASSETS.map((u) => c.add(u).catch(() => {}))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request).then((res) => {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
    return res;
  }).catch(() => caches.match('./index.html'))));
});
