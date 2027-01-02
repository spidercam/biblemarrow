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

const IMMUTABLE_ASSET_RE = /\/assets\/(?:fonts\/[^/]+\.woff2|[^/]+\.[0-9a-f]{8,}\.(?:css|js))$/;

function offlinePage(scope) {
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    "<title>Offline · Bible Marrow</title>" +
    "<style>" +
    ":root{color-scheme:light dark;--bg:#fbf9f4;--card:#fff;--bd:#ded8cb;--fg:#272822;--muted:#69665e;--accent:#9e1e2f}" +
    "@media(prefers-color-scheme:dark){:root{--bg:#191815;--card:#23211d;--bd:#38342d;--fg:#efece4;--muted:#aba496;--accent:#e07a85}}" +
    "*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:var(--bg);color:var(--fg);font:16px/1.6 system-ui,-apple-system,sans-serif}" +
    "main{max-width:440px;width:100%;padding:28px;border:1px solid var(--bd);border-radius:12px;background:var(--card)}" +
    "h1{margin:0 0 10px;font:600 1.45rem/1.25 Georgia,serif}p{margin:0 0 18px;color:var(--muted)}" +
    ".actions{display:flex;flex-wrap:wrap;gap:10px}a{display:inline-block;padding:10px 14px;border-radius:8px;text-decoration:none;font-weight:600;font-size:.92rem}" +
    ".primary{background:var(--accent);color:#fff}.secondary{border:1px solid var(--bd);color:var(--fg)}" +
    "</style></head><body><main>" +
    "<h1>You’re offline</h1>" +
    "<p>This chapter hasn’t been saved offline yet. Return to the library or open books you’ve already downloaded.</p>" +
    '<div class="actions">' +
    '<a class="primary" href="' +
    scope +
    '">Return to library</a>' +
    '<a class="secondary" href="' +
    scope +
    'offline/">Downloaded books</a>' +
    "</div></main></body></html>"
  );
}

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
      if (IMMUTABLE_ASSET_RE.test(url.pathname)) {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(cacheKey);
        if (cached) return cached;
        const response = await fetch(req);
        if (response.ok && response.status === 200) {
          const copy = response.clone();
          event.waitUntil(
            (async () => {
              try {
                await cache.put(cacheKey, copy);
                await trimCache(cache);
              } catch {}
            })(),
          );
        }
        return response;
      }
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
            ? new Response(offlinePage(self.registration.scope), {
                status: 503,
                headers: { "Content-Type": "text/html; charset=utf-8" },
              })
            : Response.error())
        );
      }
    })(),
  );
});
