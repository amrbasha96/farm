const CACHE = 'mazraa-v5';
const ASSETS = [
  './', './index.html', './1-index.html', './3-style.css', './9-manifest.webmanifest',
  './4-main.js', './5-world.js', './6-game.js', './7-util.js', './8-audio.js',
  './2-three.module.min.js',
  './16-grass.webp', './15-dirt.webp', './24-wood.webp', './20-tiles.webp',
  './19-stone.webp', './18-palm.webp', './22-tree.webp', './23-wheat.webp',
  './13-corn.webp', './21-tomato.webp', './17-hen.webp', './27-tuft.webp',
  './25-cow-body.webp', './26-cow-head.webp',
  './11-icon-192.png', './12-icon-512.png',
  './28-music.ogg', './29-sfx-rooster.ogg', './30-sfx-cow.ogg',
  './31-sfx-harvest.ogg', './32-sfx-egg.ogg',
  './33-sfx-water-fill.ogg', './34-sfx-water-pour.ogg'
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
