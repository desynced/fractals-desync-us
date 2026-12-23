/* Zero-telemetry offline cache for fractals.desync.us.
 * Cache key is tied to the asset build. Old desync-* caches are purged on activate.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
const CACHE_NAME = "desync-v53";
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
  "/styles.css?v=52",
  "/fractals/viewer-shared.css?v=52",
  "/app.js?v=52",
  "/verify.js?v=52",
  "/benchmarks.js?v=52",
  "/labs.js?v=52",
  "/teach.js?v=52",
  "/fractals/registry.js?v=52",
  "/fractals/hash-state.js?v=52",
  "/fractals/engine.js?v=52",
  "/fractals/guided-tour.js?v=52",
  "/fractals/tour-engine.js?v=52",
  "/fractals/tours-data.js?v=52",
  "/fractals/viewer-chrome.js?v=52",
  "/fractals/viewer-tools.js?v=52",
  "/fractals/compare-mode.js?v=52",
  "/fractals/numerical.js?v=52",
  "/fractals/recipe.js?v=52",
  "/fractals/snapshots.js?v=52",
  "/fractals/math-scope.js?v=52",
  "/fractals/invariants.js?v=52",
  "/fractals/glsl-kernels.js?v=52",
  "/fractals/gpu-verify.js?v=52",
  "/fractals/benchmarks.js?v=52",
  "/fractals/citation-export.js?v=52",
  "/fractals/nearly.js",
  "/fractals/property-sweeps.js",
  "/fractals/a11y.js?v=52",
  "/fractals/lineage.js?v=52",
  "/notebooks/verify_reference.ipynb",
  "/notebooks/verify_isogenies.sage",
  "/notebooks/verify_isogenies_output.txt",
  "/doc-theme.js?v=52",
  "/doc-theme.css?v=52",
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
