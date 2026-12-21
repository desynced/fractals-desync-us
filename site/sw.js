/* Zero-telemetry offline cache for fractals.desync.us.
 * Cache key is tied to the asset build. Old desync-* caches are purged on activate.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
const CACHE_NAME = "desync-v34";
const PRECACHE = [
  "/",
  "/index.html",
  "/verify",
  "/verify.html",
  "/labs",
  "/labs.html",
  "/teach",
  "/teach.html",
  "/styles.css?v=34",
  "/fractals/viewer-shared.css?v=34",
  "/app.js?v=34",
  "/verify.js?v=34",
  "/labs.js?v=34",
  "/teach.js?v=34",
  "/fractals/registry.js?v=34",
  "/fractals/hash-state.js?v=34",
  "/fractals/engine.js?v=34",
  "/fractals/guided-tour.js?v=34",
  "/fractals/viewer-chrome.js?v=34",
  "/fractals/math-scope.js?v=34",
  "/fractals/invariants.js?v=34",
  "/fractals/a11y.js?v=34",
  "/fractals/lineage.js?v=34",
  "/notebooks/verify_reference.ipynb",
  "/build-meta.json",
  "/favicon.svg",
  "/favicon.png",
  "/apple-touch-icon.png",
  "/og/index.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key.indexOf("desync-") === 0 && key !== CACHE_NAME).map((key) => caches.delete(key))
    )).then(() => self.clients.claim())
  );
});

function isLocalAsset(url) {
  return url.origin === self.location.origin;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  let url;
  try { url = new URL(req.url); } catch (_) { return; }
  if (!isLocalAsset(url)) return;
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) => cache.match(req).then((hit) => {
      const fetched = fetch(req).then((res) => {
        if (res && res.ok && res.type === "basic") {
          cache.put(req, res.clone());
        }
        return res;
      }).catch(() => hit);
      return hit || fetched;
    }))
  );
});
