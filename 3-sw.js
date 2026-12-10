const CACHE='mazraa-v2';
const ASSETS=['./','./index.html','./1-sw.js','./1-manifest.webmanifest','./2-three.module.min.js',
'./3-style.css','./10-icon-192.png','./11-icon-512.png','./12-corn.webp','./13-cow.webp','./14-dirt.webp','./15-grass.webp',
'./16-hen.webp','./17-palm.webp','./18-stone.webp','./19-tiles.webp','./20-tomato.webp','./21-tree.webp','./22-wheat.webp','./23-wood.webp'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()).catch(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).then(res=>{const c=res.clone();caches.open(CACHE).then(x=>x.put(e.request,c)).catch(()=>{});return res;}).catch(()=>caches.match('./index.html'))));});
