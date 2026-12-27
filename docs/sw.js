// Adapted from PRE-PUMP SCANNER docs/sw.js; scope-specific independent caches.
const SCOPE=new URL(self.registration.scope).pathname;
const CACHE="etf-scanner-v0591-green-"+SCOPE;
const SHELL=["./","index.html","style.css","app.js","engine.js","boost-filters.js","virtual.js","vault.js","real-portfolio.js","real-portfolio-ui.js","catalog.json","catalog-status.json","repair-validation.json","feed-policy.json","sparcero-status.json","manifest.json","icon192.png","icon512.png"];
self.addEventListener("install",e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener("activate",e=>e.waitUntil((async()=>{
 for(const key of await caches.keys())if(key!==CACHE&&/^etf-scanner-v\d+(?:-green)?-/.test(key)&&key.replace(/^etf-scanner-v\d+(?:-green)?-/,"")===SCOPE)await caches.delete(key);
 await self.clients.claim();
})()));
self.addEventListener("fetch",e=>{
 if(e.request.method!=="GET"||!e.request.url.startsWith(self.registration.scope))return;
 e.respondWith((async()=>{
 const c=await caches.open(CACHE);const key=e.request.mode==="navigate"?new URL("./",self.registration.scope).href:e.request;
 try{
  const r=await fetch(e.request);
  if(!r.ok)throw Error();
  if(new URL(e.request.url).pathname.endsWith("/market.json")){
   const d=await r.clone().json();if(d.schema!==1||d.project!=="etf-scanner"||!Array.isArray(d.funds))throw Error();
  }
  await c.put(key,r.clone());return r;
 }catch{
  const cached=await c.match(key);if(!cached)return Response.error();const h=new Headers(cached.headers);h.set("X-Offline","1");return new Response(cached.body,{headers:h,status:cached.status});
 }
 })());
});

