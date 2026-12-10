const CACHE='mazraa-v3';
const CORE=['./1-index.html','./1-manifest.webmanifest','./2-three.module.min.js','./10-icon-192.png','./11-icon-512.png'];
const TEX=['./12-corn.webp','./13-cow.webp','./14-dirt.webp','./15-grass.webp','./16-hen.webp','./17-palm.webp','./18-stone.webp','./19-tiles.webp','./20-tomato.webp','./21-tree.webp','./22-wheat.webp','./23-wood.webp'];
self.addEventListener('install',e=>{
  e.waitUntil(caches.open(CACHE).then(async c=>{
    await Promise.all(CORE.map(u=>c.add(new Request(u,{cache:'reload'})).catch(()=>{})));
    await Promise.all(TEX.map(u=>c.add(u).catch(()=>{})));
    await self.skipWaiting();
  }));
});
self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request).then(res=>{
    const c=res.clone();caches.open(CACHE).then(x=>x.put(e.request,c)).catch(()=>{});return res;
  }).catch(()=>caches.match('./1-index.html'))));
});
