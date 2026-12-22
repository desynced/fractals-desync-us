/* Zero-telemetry offline cache for fractals.desync.us.
 * Cache key is tied to the asset build. Old desync-* caches are purged on activate.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
const CACHE_NAME = "desync-v42";
const PRECACHE = [
  "/",
  "/index.html",
  "/verify",
  "/verify.html",
  "/labs",
  "/labs.html",
  "/teach",
  "/teach.html",
  "/styles.css?v=41",
  "/fractals/viewer-shared.css?v=41",
  "/app.js?v=41",
  "/verify.js?v=41",
  "/labs.js?v=41",
  "/teach.js?v=41",
  "/fractals/registry.js?v=41",
  "/fractals/hash-state.js?v=41",
  "/fractals/engine.js?v=41",
  "/fractals/guided-tour.js?v=41",
  "/fractals/tour-engine.js?v=41",
  "/fractals/tours-data.js?v=41",
  "/fractals/viewer-chrome.js?v=41",
  "/fractals/viewer-tools.js?v=41",
  "/fractals/snapshots.js?v=41",
  "/fractals/math-scope.js?v=41",
  "/fractals/invariants.js?v=41",
  "/fractals/nearly.js",
  "/fractals/property-sweeps.js",
  "/fractals/a11y.js?v=41",
  "/fractals/lineage.js?v=41",
  "/notebooks/verify_reference.ipynb",
  "/notebooks/verify_isogenies.sage",
  "/notebooks/verify_isogenies_output.txt",
  "/doc-theme.js?v=41",
  "/doc-theme.css?v=41",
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
