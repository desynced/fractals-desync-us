/* Zero-telemetry offline cache for fractals.desync.us.
 * Cache key is tied to the asset build. Old desync-* caches are purged on activate.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
const CACHE_NAME = "desync-v51";
const PRECACHE = [
  "/",
  "/index.html",
  "/verify",
  "/verify.html",
  "/benchmarks",
  "/benchmarks.html",
  "/labs",
  "/labs.html",
  "/teach",
  "/teach.html",
  "/styles.css?v=50",
  "/fractals/viewer-shared.css?v=50",
  "/app.js?v=50",
  "/verify.js?v=50",
  "/benchmarks.js?v=50",
  "/labs.js?v=50",
  "/teach.js?v=50",
  "/fractals/registry.js?v=50",
  "/fractals/hash-state.js?v=50",
  "/fractals/engine.js?v=50",
  "/fractals/guided-tour.js?v=50",
  "/fractals/tour-engine.js?v=50",
  "/fractals/tours-data.js?v=50",
  "/fractals/viewer-chrome.js?v=50",
  "/fractals/viewer-tools.js?v=50",
  "/fractals/compare-mode.js?v=50",
  "/fractals/numerical.js?v=50",
  "/fractals/recipe.js?v=50",
  "/fractals/snapshots.js?v=50",
  "/fractals/math-scope.js?v=50",
  "/fractals/invariants.js?v=50",
  "/fractals/glsl-kernels.js?v=50",
  "/fractals/gpu-verify.js?v=50",
  "/fractals/benchmarks.js?v=50",
  "/fractals/citation-export.js?v=50",
  "/fractals/nearly.js",
  "/fractals/property-sweeps.js",
  "/fractals/a11y.js?v=50",
  "/fractals/lineage.js?v=50",
  "/notebooks/verify_reference.ipynb",
  "/notebooks/verify_isogenies.sage",
  "/notebooks/verify_isogenies_output.txt",
  "/doc-theme.js?v=50",
  "/doc-theme.css?v=50",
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
