// Keep only successfully visited same-origin content, with network updates on each visit.
const name = 'bible-marrow-v1';
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(name);
  await cache.addAll(['./','./offline/','./resources.js','./assets/style.css','./assets/app.js','./reader.js','./search.js',
    './data/search-index.json','./data/authors.json','./assets/hills.webp']);
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  const req=event.request, url=new URL(req.url);
  if (req.cache==='no-store' || req.method!=='GET' || url.origin!==location.origin || !url.href.startsWith(self.registration.scope)
      || url.pathname.includes('/api/') || url.pathname.endsWith('.db')) return;
  event.respondWith((async()=>{
    const cache=await caches.open(name);
    try {
      const response=await fetch(req);
      if (response.ok && response.status===200 && !url.pathname.endsWith('-notes.gz') && !url.pathname.endsWith('-notes.json')) {
        try {await cache.put(url.origin+url.pathname,response.clone());} catch {}
      }
      return response;
    } catch {
      return await cache.match(url.origin+url.pathname) || (req.mode==='navigate'
        ? new Response('<title>Offline</title><p>This chapter has not been saved offline. <a href="'+self.registration.scope+'">Return to the library</a> or <a href="'+self.registration.scope+'offline/">read downloaded books</a></p>',{headers:{'Content-Type':'text/html'}})
        : Response.error());
    }
  })());
});
