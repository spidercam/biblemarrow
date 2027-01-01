// Keep only successfully visited same-origin content, with network updates on each visit.
const CACHE_PREFIX = "bible-marrow-";
const CACHE_NAME = "bible-marrow-v3";
const MAX_ENTRIES = 480;
const PRECACHE = [
  "./",
  "./offline/",
  "./resources.js",
  "./daily.js",
  "./plan.js",
  "./plan/",
  "./data/plan-2027.json",
  "./assets/style.css",
  "./assets/app.js",
  "./assets/theme.js",
  "./assets/study-panel.js",
  "./assets/lexicon.js",
  "./reader.js",
  "./search.js",
  "./data/search-index.json",
  "./data/authors.json",
  "./data/lexicon.json",
  "./data/dictionary.gz",
];

async function trimCache(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAX_ENTRIES) return;
  const pinned = new Set(PRECACHE.map((p) => new URL(p, self.registration.scope).href));
  const evictable = keys.filter((k) => !pinned.has(k.url));
  const excess = keys.length - MAX_ENTRIES;
  await Promise.all(evictable.slice(0, excess).map((k) => cache.delete(k)));
}

self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(PRECACHE);
      await self.skipWaiting();
    })(),
  ),
);

self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  ),
);

self.addEventListener("fetch", (event) => {
  const req = event.request,
    url = new URL(req.url);
  if (
    req.cache === "no-store" ||
    req.method !== "GET" ||
    url.origin !== location.origin ||
    !url.href.startsWith(self.registration.scope) ||
    url.pathname.includes("/api/") ||
    url.pathname.endsWith(".db")
  )
    return;
  event.respondWith(
    (async () => {
      const cacheKey = url.origin + url.pathname + url.search;
      try {
        const response = await fetch(req);
        if (
          response.ok &&
          response.status === 200 &&
          !url.pathname.endsWith("-notes.gz") &&
          !url.pathname.endsWith("-notes.json")
        ) {
          const copy = response.clone();
          event.waitUntil(
            (async () => {
              try {
                const cache = await caches.open(CACHE_NAME);
                await cache.put(cacheKey, copy);
                await trimCache(cache);
              } catch {}
            })(),
          );
        }
        return response;
      } catch {
        const cache = await caches.open(CACHE_NAME);
        return (
          (await cache.match(cacheKey)) ||
          (url.search ? await cache.match(url.origin + url.pathname) : undefined) ||
          (req.mode === "navigate"
            ? new Response(
                '<title>Offline</title><p>This chapter has not been saved offline. <a href="' +
                  self.registration.scope +
                  '">Return to the library</a> or <a href="' +
                  self.registration.scope +
                  'offline/">read downloaded books</a></p>',
                { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
              )
            : Response.error())
        );
      }
    })(),
  );
});
