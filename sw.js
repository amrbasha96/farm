const CACHE = 'mazraa-v23';
const ASSETS = [
  './', './index.html', './style.css?v=23', './manifest.webmanifest',
  './main.js?v=23', './world.js?v=23', './game.js?v=23', './util.js?v=23', './audio.js?v=23',
  './three.module.min.js?v=23',
  './grass.webp', './dirt.webp', './wood.webp', './tiles.webp',
  './stone.webp', './palm.webp', './tree.webp', './wheat.webp',
  './corn.webp', './tomato.webp', './hen.webp', './tuft.webp',
  './cow-full.webp',
  './icon-192.png', './icon-512.png',
  './music1.mp3', './music2.mp3', './music3.mp3', './sfx-rooster.ogg', './sfx-cow.ogg',
  './sfx-harvest.ogg', './sfx-egg.ogg',
  './sfx-water-fill.ogg', './sfx-water-pour.ogg', './sfx-milk.ogg',
  './sfx-hen.ogg'
];
self.addEventListener('install', (e) => {
  // one missing file must never stop the app installing, and cache:'reload' means
  // the browser's own http cache cannot hand us yesterday's files
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(ASSETS.map((u) =>
    fetch(u, { cache: 'reload' }).then((r) => (r && r.ok ? c.put(u, r) : null)).catch(() => {})
  ))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
const CODE = /\.(js|css|html|webmanifest)$/;
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const fresh = e.request.mode === 'navigate' || CODE.test(url.pathname) || url.pathname.endsWith('/');
  // cache:'reload' makes the browser and the CDN hand us the file as it is now, not the
  // copy they kept for ten minutes after the last deploy
  const fromNet = () => fetch(e.request, { cache: 'reload' }).then((res) => {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
    return res;
  });
  if (fresh) {
    // code and pages: try the network first, so a new build lands on the next open
    e.respondWith(fromNet().catch(() => caches.match(e.request).then((r) => r || caches.match('./index.html'))));
  } else {
    // art and sound never change without a version bump: cache first
    e.respondWith(caches.match(e.request).then((r) => r || fromNet().catch(() => caches.match('./index.html'))));
  }
});
