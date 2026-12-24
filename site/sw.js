/* Zero-telemetry offline cache for fractals.desync.us.
 * Cache key is tied to the asset build. Old desync-* caches are purged on activate.
 * Every PRECACHE path resolves to an actual static file in site/; clean routes
 * (e.g. /teach -> /teach.html) fall back to their .html file on fetch.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
const CACHE_NAME = "desync-v56";
const PRECACHE = [
  "/",
  "/index.html",
  "/verify.html",
  "/benchmarks.html",
  "/research.html",
  "/findings.html",
  "/learn/pqc.html",
  "/labs.html",
  "/teach.html",
  "/styles.css?v=54",
  "/fractals/viewer-shared.css?v=54",
  "/app.js?v=54",
  "/verify.js?v=54",
  "/benchmarks.js?v=54",
  "/labs.js?v=54",
  "/teach.js?v=54",
  "/fractals/registry.js?v=54",
  "/fractals/hash-state.js?v=54",
  "/fractals/engine.js?v=54",
  "/fractals/guided-tour.js?v=54",
  "/fractals/tour-engine.js?v=54",
  "/fractals/tours-data.js?v=54",
  "/fractals/viewer-chrome.js?v=54",
  "/fractals/viewer-tools.js?v=54",
  "/fractals/compare-mode.js?v=54",
  "/fractals/numerical.js?v=54",
  "/fractals/recipe.js?v=54",
  "/fractals/snapshots.js?v=54",
  "/fractals/math-scope.js?v=54",
  "/fractals/invariants.js?v=54",
  "/fractals/glsl-kernels.js?v=54",
  "/fractals/gpu-verify.js?v=54",
  "/fractals/benchmarks.js?v=54",
  "/fractals/citation-export.js?v=54",
  "/fractals/nearly.js",
  "/fractals/property-sweeps.js",
  "/fractals/a11y.js?v=54",
  "/fractals/lineage.js?v=54",
  "/notebooks/verify_reference.ipynb",
  "/notebooks/verify_isogenies.sage",
  "/notebooks/verify_isogenies_output.txt",
  "/doc-theme.js?v=54",
  "/research.js?v=54",
  "/research.css?v=54",
  "/findings.js?v=54",
  "/findings.css?v=54",
  "/fractals/research/artifact-schema.js",
  "/fractals/research/catalog-data.js",
  "/fractals/research/invenio-adapter.js",
  "/fractals/research/reproduce.js",
  "/fractals/research/atlas-graph.js",
  "/research-data/research-index.json",
  "/research-data/finding-registry.json",
  "/research-data/relationship-graph.json",
  "/research-data/data-atlas-001/atlas-v1.0.0.json",
  "/research-data/data-atlas-001/atlas-v1.0.0.csv",
  "/research-data/data-atlas-001/SHA256SUMS.txt",
  "/research-data/data-atlas-001/zenodo-dataset-metadata.json",
  "/learn/pqc.js?v=54",
  "/learn/pqc-curriculum.js",
  "/learn/pqc.css?v=54",
  "/fractals/experiments/registry.js",
  "/fractals/experiments/schema.js",
  "/fractals/experiments/prng.js",
  "/fractals/experiments/provenance.js",
  "/fractals/experiments/stats.js",
  "/fractals/experiments/canonical_grid.js",
  "/fractals/experiments/format.js",
  "/fractals/experiments/runner.js",
  "/fractals/experiments/worker.js",
  "/fractals/experiments/export.js",
  "/fractals/experiments/drawer.js",
  "/fractals/experiments/entries/exp01_kleinian.js",
  "/fractals/experiments/entries/exp02_henon_atanh.js",
  "/fractals/experiments/entries/exp03_mandelbox.js",
  "/fractals/experiments/entries/exp04_quat_julia.js",
  "/fractals/experiments/entries/exp05_apollonian.js",
  "/fractals/experiments/entries/exp06_picard_h3.js",
  "/fractals/experiments/entries/exp07_lwe.js",
  "/fractals/experiments/entries/exp08_dde_silk.js",
  "/fractals/experiments/entries/exp09_isogeny.js",
  "/fractals/experiments/entries/exp10_fricke_vogt.js",
  "/fractals/experiments/entries/exp11_hqc.js",
  "/fractals/experiments/entries/exp12_fri.js",
  "/fractals/experiments/entries/exp13_richelot.js",
  "/fractals/experiments/entries/exp14_uov_mayo.js",
  "/doc-theme.css?v=54",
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

function cleanHtmlFallbackPath(url) {
  const path = url.pathname.replace(/\/+$/, "");
  if (!path) return "/index.html";
  const leaf = path.slice(path.lastIndexOf("/") + 1);
  if (leaf.indexOf(".") >= 0) return null;
  return path + ".html";
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  let url;
  try { url = new URL(req.url); } catch (_) { return; }
  if (!isLocalAsset(url)) return;
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) => cache.match(req).then((directHit) => {
      const lookup = directHit
        ? Promise.resolve(directHit)
        : (() => {
            const alt = cleanHtmlFallbackPath(url);
            return alt ? cache.match(alt) : Promise.resolve(undefined);
          })();
      return lookup.then((hit) => {
        const fetched = fetch(req).then((res) => {
          if (res && res.ok && res.type === "basic") {
            cache.put(req, res.clone());
          }
          return res;
        }).catch(() => hit);
        return hit || fetched;
      });
    }))
  );
});
