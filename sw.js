const CACHE='ain-seen-v3-e25a7e20ef845b52';const COVERS='ain-seen-covers-b66cdd39';const FILES=["./","./assets/cairo-arabic-400-normal-CAYwymWN.woff","./assets/cairo-arabic-400-normal-DN15VWMM.woff2","./assets/cairo-arabic-600-normal-B3EOalmC.woff","./assets/cairo-arabic-600-normal-rkrvveqO.woff2","./assets/cairo-arabic-800-normal-CVTPwINa.woff","./assets/cairo-arabic-800-normal-G1qvPr6G.woff2","./assets/game-B7NxYrdM.js","./assets/game-CD3iVOPB.css","./assets/spool-DeCx55wT.png","./assets/style-BcRfJxv7.js","./assets/style-BcaXbqM2.css","./config.json","./fonts/TwemojiCountryFlags.woff2","./index.html","./redesign/brand/riyadh-banner.webp","./redesign/brand/symbol.svg","./redesign/brand/wordmark-hero.svg","./redesign/brand/wordmark-nav.svg"];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'no-cache'}))))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('ain-seen-')&&k!==CACHE&&k!==COVERS).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;e.respondWith((async()=>{
const keep=(name,r)=>{if(r.ok){const copy=r.clone();e.waitUntil(caches.open(name).then(c=>c.put(e.request,copy)).catch(()=>{}))}return r};
if(e.request.mode==='navigate'){try{return await fetch(e.request)}catch{return await caches.match(e.request)||await caches.match('./index.html')}}
const core=await(await caches.open(CACHE)).match(e.request);if(core)return core;
const cover=u.search.startsWith('?v=')&&(u.pathname.includes('/redesign/categories/')||u.pathname.includes('/redesign/lists/'));
if(cover||u.pathname.includes('/redesign/photos/')){const old=await caches.match(e.request);if(old)return old}
try{const r=await fetch(e.request);return cover?keep(COVERS,r):u.pathname.includes('/redesign/')?keep('bulbul-photos',r):r}catch(x){const old=await caches.match(e.request,{ignoreSearch:true});if(old)return old;throw x}
})())});
