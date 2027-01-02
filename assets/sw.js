// Keep only successfully visited same-origin content, with network updates on each visit.
const STATIC_PREFIX = "bible-marrow-static-";
const LEGACY_PREFIX = "bible-marrow-";
const STATIC_CACHE = "bible-marrow-static-v3";
const RUNTIME_CACHE = "bible-marrow-runtime-v1";
const DOWNLOADS_CACHE = "marrow-downloads-v1";
const MAX_RUNTIME_ENTRIES = 480;
const CORE_PRECACHE = [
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
];
const OPTIONAL_PRECACHE = ["./data/search-index.json", "./data/authors.json", "./data/lexicon.json"];

async function trimRuntimeCache(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAX_RUNTIME_ENTRIES) return;
  const excess = keys.length - MAX_RUNTIME_ENTRIES;
  await Promise.all(keys.slice(0, excess).map((k) => cache.delete(k)));
}

self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(STATIC_CACHE);
      await cache.addAll(CORE_PRECACHE);
      await Promise.allSettled(OPTIONAL_PRECACHE.map((url) => cache.add(url)));
      await self.skipWaiting();
    })(),
  ),
);

self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(
            (k) =>
              (k.startsWith(STATIC_PREFIX) && k !== STATIC_CACHE) ||
              (k.startsWith(LEGACY_PREFIX) && k !== STATIC_CACHE && k !== RUNTIME_CACHE),
          )
          .map((k) => caches.delete(k)),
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
      // Strip query strings on HTML navigations so private params (e.g. ?sync=...) are never persisted
      // in Cache Storage and query variations (?version=KJV, ?resume=1) do not duplicate cached chapters.
      const cacheKey = req.mode === "navigate" ? url.origin + url.pathname : url.origin + url.pathname + url.search;
      if (IMMUTABLE_ASSET_RE.test(url.pathname)) {
        const staticCache = await caches.open(STATIC_CACHE);
        const cached = await staticCache.match(cacheKey);
        if (cached) return cached;
        const response = await fetch(req);
        if (response.ok && response.status === 200) {
          const copy = response.clone();
          event.waitUntil(
            (async () => {
              try {
                await staticCache.put(cacheKey, copy);
              } catch {}
            })(),
          );
        }
        return response;
      }

      async function cachedFallback() {
        const staticCache = await caches.open(STATIC_CACHE);
        const runtimeCache = await caches.open(RUNTIME_CACHE);
        const downloadsCache = await caches.open(DOWNLOADS_CACHE);
        return (
          (await runtimeCache.match(cacheKey)) ||
          (await staticCache.match(cacheKey)) ||
          (await downloadsCache.match(cacheKey)) ||
          (url.search
            ? (await runtimeCache.match(url.origin + url.pathname)) ||
              (await staticCache.match(url.origin + url.pathname)) ||
              (await downloadsCache.match(url.origin + url.pathname))
            : undefined)
        );
      }

      try {
        const response = await fetch(req);
        if (response.status >= 500) {
          const fallback = await cachedFallback();
          if (fallback) return fallback;
        }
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
                const runtimeCache = await caches.open(RUNTIME_CACHE);
                await runtimeCache.put(cacheKey, copy);
                await trimRuntimeCache(runtimeCache);
              } catch {}
            })(),
          );
        }
        return response;
      } catch {
        return (
          (await cachedFallback()) ||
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
