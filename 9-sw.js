const CACHE = 'mazraa-v1';
const ASSETS = [
  './', './index.html', './style.css',
  './main.js', './world.js', './game.js', './util.js',
  './three.module.min.js', './manifest.webmanifest',
  './grass.webp', './dirt.webp', './wood.webp', './tiles.webp',
  './stone.webp', './palm.webp', './tree.webp', './wheat.webp',
  './corn.webp', './tomato.webp', './cow.webp', './hen.webp',
  './icon-192.png', './icon-512.png'
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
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
