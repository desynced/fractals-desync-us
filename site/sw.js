/* Zero-telemetry offline cache for fractals.desync.us.
 * Cache key is tied to the asset build. Old desync-* caches are purged on activate.
 * Every PRECACHE path resolves to an actual static file in site/; clean routes
 * (e.g. /teach -> /teach.html) fall back to their .html file on fetch.
 * H2: PRECACHE covers the full ES module import graph reachable from every HTML
 * page (bare imports such as /fractals/registry.js and versioned ?v= imports).
 * /build-meta.json is network-first with a bounded timeout; the offline fallback
 * is read only from this build's own CACHE_NAME cache.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
const CACHE_NAME = "desync-v81";
const PRECACHE = [
  "/",
  "/index.html",
  "/verify.html",
  "/benchmarks.html",
  "/research.html",
  "/findings.html",
  "/corrections.html",
  "/learn/pqc.html",
  "/labs.html",
  "/teach.html",
  "/styles.css?v=78",
  "/fractals/viewer-shared.css?v=78",
  "/app.js?v=78",
  "/verify.js?v=78",
  "/verify-trust.js?v=78",
  "/verify-trust.js",
  "/benchmarks.js?v=78",
  "/labs.js?v=78",
  "/labs-audit-kit.js?v=78",
  "/labs-audit-kit.js",
  "/labs-decrypt.js?v=78",
  "/labs-decrypt.js",
  "/fractals/research/pqc-decrypt-core.js?v=78",
  "/fractals/research/pqc-decrypt-core.js",
  "/teach.js?v=78",
  "/fractals/registry.js?v=78",
  "/fractals/hash-state.js?v=78",
  "/fractals/engine.js?v=78",
  "/fractals/guided-tour.js?v=78",
  "/fractals/tour-engine.js?v=78",
  "/fractals/tours-data.js?v=78",
  "/fractals/viewer-chrome.js?v=78",
  "/fractals/viewer-tools.js?v=78",
  "/fractals/compare-mode.js?v=78",
  "/fractals/numerical.js?v=78",
  "/fractals/recipe.js?v=78",
  "/fractals/snapshots.js?v=78",
  "/fractals/math-scope.js?v=78",
  "/fractals/invariants.js?v=78",
  "/fractals/glsl-kernels.js?v=78",
  "/fractals/gpu-verify.js?v=78",
  "/fractals/benchmarks.js?v=78",
  "/fractals/citation-export.js?v=78",
  "/fractals/nearly.js",
  "/fractals/property-sweeps.js",
  "/fractals/a11y.js?v=78",
  "/fractals/lineage.js?v=78",
  "/notebooks/verify_reference.ipynb",
  "/notebooks/verify_isogenies.sage",
  "/notebooks/verify_isogenies_output.txt",
  "/doc-theme.js?v=78",
  "/research.js?v=78",
  "/research.css?v=78",
  "/findings.js?v=78",
  "/findings.css?v=78",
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
  "/learn/pqc.js?v=78",
  "/learn/pqc-curriculum.js",
  "/learn/pqc.css?v=78",
  "/learn/pqc-failure-labs.js?v=78",
  "/learn/pqc-failure-labs-model.js",
  "/doc-level.js?v=78",
  "/hub-console.js?v=78",
  "/hub-console.js",
  "/hub-console.css?v=78",
  "/hub-console.css",
  "/doc-level.js",
  // v1.5.x Entry 04 Guided Discovery pilot (INV-04-002): directory route plus
  // its index.html, page modules, and the reusable lesson layer.
  "/learn/investigate/entry-04",
  "/learn/investigate/entry-04/index.html",
  "/learn/investigate/entry-04/entry-04.js?v=78",
  "/learn/investigate/entry-04/entry-04.css?v=78",
  "/learn/investigate/entry-04/svd-compare.js?v=78",
  "/fractals/research/svd-lyapunov.js",
  "/fractals/research/custom-runner-core.js",
  "/fractals/research/mackey-glass-v2.js",
  "/fractals/lessons/entry08-calc.js",
  "/learn/investigate/entry-08/index.html",
  "/learn/investigate/entry-08/entry-08.js",
  "/learn/investigate/entry-08/entry-08.js?v=78",
  "/learn/investigate/entry-08/entry-08.css",
  "/learn/investigate/entry-08/entry-08.css?v=78",
  "/fractals/research/custom-runner-worker.js",
  "/fractals/research/custom-runner-worker.js?v=78",
  "/fractals/research/custom-runner-ui.js?v=78",
  "/fractals/research/custom-runner-compare.js?v=78",
  "/fractals/research/custom-runner-compare.js",
  "/fractals/lessons/lesson-engine.js",
  "/fractals/lessons/lessons-data.js",
  "/fractals/lessons/entry04-calc.js",
  "/fractals/research/investigations-data.js",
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
  "/doc-theme.css?v=78",
  "/silo-nav.css?v=78",
  // H2: full ES module import graph (bare and versioned module URLs) plus all 18 viewer pages,
  // so cold offline navigation works before any route has been visited online.
  "/apollonian-crystal-tunnel.html",
  "/delay-differential-silk-attractor.html",
  "/doc-theme.js",
  "/fractals/apollonian-crystal-tunnel/apollonian.js?v=78",
  "/fractals/apollonian-crystal-tunnel/index.js?v=78",
  "/fractals/apollonian-crystal-tunnel/panel.js?v=78",
  "/fractals/apollonian-crystal-tunnel/viewer.css?v=78",
  "/fractals/benchmarks.js",
  "/fractals/citation-export.js",
  "/fractals/delay-differential-silk-attractor/index.js?v=78",
  "/fractals/delay-differential-silk-attractor/panel.js?v=78",
  "/fractals/delay-differential-silk-attractor/silk.js?v=78",
  "/fractals/delay-differential-silk-attractor/viewer.css?v=78",
  "/fractals/engine.js",
  "/fractals/fri-polynomial-folding/folding.js?v=78",
  "/fractals/fri-polynomial-folding/fri.js",
  "/fractals/fri-polynomial-folding/fri.js?v=78",
  "/fractals/fri-polynomial-folding/index.js?v=78",
  "/fractals/fri-polynomial-folding/panel.js?v=78",
  "/fractals/fri-polynomial-folding/viewer.css?v=78",
  "/fractals/fricke-vogt-quasicrystal-cavity/cavity.js?v=78",
  "/fractals/fricke-vogt-quasicrystal-cavity/index.js?v=78",
  "/fractals/fricke-vogt-quasicrystal-cavity/panel.js?v=78",
  "/fractals/fricke-vogt-quasicrystal-cavity/viewer.css?v=78",
  "/fractals/genus2-richelot-humbert/humbert.js?v=78",
  "/fractals/genus2-richelot-humbert/index.js?v=78",
  "/fractals/genus2-richelot-humbert/panel.js?v=78",
  "/fractals/genus2-richelot-humbert/richelot.js",
  "/fractals/genus2-richelot-humbert/richelot.js?v=78",
  "/fractals/genus2-richelot-humbert/viewer.css?v=78",
  "/fractals/henon-atanh-bifolium-totem/henon.js?v=78",
  "/fractals/henon-atanh-bifolium-totem/index.js?v=78",
  "/fractals/henon-atanh-bifolium-totem/panel.js?v=78",
  "/fractals/henon-atanh-bifolium-totem/viewer.css?v=78",
  "/fractals/hqc-syndrome-decoding/code.js",
  "/fractals/hqc-syndrome-decoding/code.js?v=78",
  "/fractals/hqc-syndrome-decoding/index.js?v=78",
  "/fractals/hqc-syndrome-decoding/panel.js?v=78",
  "/fractals/hqc-syndrome-decoding/syndrome.js?v=78",
  "/fractals/hqc-syndrome-decoding/viewer.css?v=78",
  "/fractals/hyperbolic-modular-honeycomb/honeycomb.js?v=78",
  "/fractals/hyperbolic-modular-honeycomb/index.js?v=78",
  "/fractals/hyperbolic-modular-honeycomb/panel.js?v=78",
  "/fractals/hyperbolic-modular-honeycomb/viewer.css?v=78",
  "/fractals/lwe-lattice-horizon/index.js?v=78",
  "/fractals/lwe-lattice-horizon/lwe.js?v=78",
  "/fractals/lwe-lattice-horizon/panel.js?v=78",
  "/fractals/lwe-lattice-horizon/viewer.css?v=78",
  "/fractals/mandelbox-cathedral/index.js?v=78",
  "/fractals/mandelbox-cathedral/mandelbox.js?v=78",
  "/fractals/mandelbox-cathedral/panel.js?v=78",
  "/fractals/mandelbox-cathedral/viewer.css?v=78",
  "/fractals/multivariate-quadric-trapdoor/index.js?v=78",
  "/fractals/multivariate-quadric-trapdoor/math.js",
  "/fractals/multivariate-quadric-trapdoor/math.js?v=78",
  "/fractals/multivariate-quadric-trapdoor/panel.js?v=78",
  "/fractals/multivariate-quadric-trapdoor/quadric.js?v=78",
  "/fractals/multivariate-quadric-trapdoor/viewer.css?v=78",
  "/fractals/slh-dsa-hypertree/index.js?v=78",
  "/fractals/slh-dsa-hypertree/math.js",
  "/fractals/slh-dsa-hypertree/math.js?v=78",
  "/fractals/slh-dsa-hypertree/panel.js?v=78",
  "/fractals/slh-dsa-hypertree/hypertree.js?v=78",
  "/fractals/slh-dsa-hypertree/viewer.css?v=78",
  "/fractals/falcon-fndsa-lattice/index.js?v=78",
  "/fractals/falcon-fndsa-lattice/math.js",
  "/fractals/falcon-fndsa-lattice/math.js?v=78",
  "/fractals/falcon-fndsa-lattice/panel.js?v=78",
  "/fractals/falcon-fndsa-lattice/falcon.js?v=78",
  "/fractals/falcon-fndsa-lattice/viewer.css?v=78",
  "/fractals/fhe-noise-budget-cliff/index.js?v=78",
  "/fractals/fhe-noise-budget-cliff/math.js",
  "/fractals/fhe-noise-budget-cliff/math.js?v=78",
  "/fractals/fhe-noise-budget-cliff/panel.js?v=78",
  "/fractals/fhe-noise-budget-cliff/fhe.js?v=78",
  "/fractals/fhe-noise-budget-cliff/viewer.css?v=78",
  "/fractals/tropical-padic-tree/index.js?v=78",
  "/fractals/tropical-padic-tree/math.js",
  "/fractals/tropical-padic-tree/math.js?v=78",
  "/fractals/tropical-padic-tree/panel.js?v=78",
  "/fractals/tropical-padic-tree/tropical.js?v=78",
  "/fractals/tropical-padic-tree/viewer.css?v=78",
  "/fractals/numerical.js",
  "/fractals/quaternion-julia-4d/index.js?v=78",
  "/fractals/quaternion-julia-4d/panel.js?v=78",
  "/fractals/quaternion-julia-4d/quaternion.js?v=78",
  "/fractals/quaternion-julia-4d/viewer.css?v=78",
  "/fractals/registry.js",
  "/fractals/supersingular-isogeny-expander/expander.js?v=78",
  "/fractals/supersingular-isogeny-expander/graph.js",
  "/fractals/supersingular-isogeny-expander/graph.js?v=78",
  "/fractals/supersingular-isogeny-expander/index.js?v=78",
  "/fractals/supersingular-isogeny-expander/panel.js?v=78",
  "/fractals/supersingular-isogeny-expander/viewer.css?v=78",
  "/fractals/twin-spiral-kleinian-column/index.js?v=78",
  "/fractals/twin-spiral-kleinian-column/kleinian.js?v=78",
  "/fractals/twin-spiral-kleinian-column/panel.js?v=78",
  "/fractals/twin-spiral-kleinian-column/viewer.css?v=78",
  "/fri-polynomial-folding.html",
  "/fricke-vogt-quasicrystal-cavity.html",
  "/genus2-richelot-humbert.html",
  "/henon-atanh-bifolium-totem.html",
  "/hqc-syndrome-decoding.html",
  "/hyperbolic-modular-honeycomb.html",
  "/lwe-lattice-horizon.html",
  "/mandelbox-cathedral.html",
  "/multivariate-quadric-trapdoor.html",
  "/slh-dsa-hypertree.html",
  "/falcon-fndsa-lattice.html",
  "/fhe-noise-budget-cliff.html",
  "/tropical-padic-tree.html",
  "/quaternion-julia-4d.html",
  "/supersingular-isogeny-expander.html",
  "/twin-spiral-kleinian-column.html",
  // H2: index and viewer-drawer thumbnails referenced from fractals/registry.js.
  "/fractals/apollonian-crystal-tunnel/thumb.webp",
  "/fractals/delay-differential-silk-attractor/thumb.webp",
  "/fractals/fri-polynomial-folding/thumb.webp",
  "/fractals/fricke-vogt-quasicrystal-cavity/thumb.webp",
  "/fractals/genus2-richelot-humbert/thumb.webp",
  "/fractals/henon-atanh-bifolium-totem/thumb.webp",
  "/fractals/hqc-syndrome-decoding/thumb.webp",
  "/fractals/hyperbolic-modular-honeycomb/thumb.webp",
  "/fractals/lwe-lattice-horizon/thumb.webp",
  "/fractals/mandelbox-cathedral/thumb.webp",
  "/fractals/multivariate-quadric-trapdoor/thumb.webp",
  "/fractals/slh-dsa-hypertree/thumb.webp",
  "/fractals/falcon-fndsa-lattice/thumb.webp",
  "/fractals/fhe-noise-budget-cliff/thumb.webp",
  "/fractals/tropical-padic-tree/thumb.webp",
  "/fractals/quaternion-julia-4d/thumb.webp",
  "/fractals/supersingular-isogeny-expander/thumb.webp",
  "/fractals/twin-spiral-kleinian-column/thumb.webp",
  "/build-meta.json",
  "/favicon.svg",
  "/favicon.png",
  "/apple-touch-icon.png",
  "/og/index.png",
  "/404.html",
];

/* iOS Safari rejects a navigation response whose redirected flag is true
 * ("Response served by service worker has redirections"). Cloudflare Pages
 * answers every .html path with a 308 to its clean route, so cache.addAll and
 * plain fetch results can carry redirected === true. Rebuild such responses
 * from their bytes so the flag is cleared before caching or serving. The
 * rebuilt Response can be cloned for cache.put and returned independently. */
function cleanResponse(res) {
  if (!res || !res.redirected) return Promise.resolve(res);
  return res.arrayBuffer().then((buf) => new Response(buf, {
    status: res.status,
    statusText: res.statusText,
    headers: new Headers(res.headers),
  }));
}

/* A missing file must never be stored or served as a script, style, or data
 * asset. If a response for a non-HTML cache key carries an HTML content type
 * (for example a host fallback page answered with HTTP 200), treat it as a
 * failure: never cache it, never serve it, and answer with a plain 404. */
function isHtmlCacheKey(cacheKey) {
  // "/" and directory routes such as "/learn/investigate/entry-04" are HTML pages.
  const leaf = cacheKey.slice(cacheKey.lastIndexOf("/") + 1);
  return leaf === "" || leaf.indexOf(".") < 0 || /\.html$/.test(leaf);
}

function isHtmlResponse(res) {
  if (!res || !res.headers || typeof res.headers.get !== "function") return false;
  const type = String(res.headers.get("content-type") || "").toLowerCase();
  return type.indexOf("text/html") !== -1 || type.indexOf("application/xhtml+xml") !== -1;
}

function htmlForAsset(res, cacheKey) {
  return Boolean(res) && !isHtmlCacheKey(cacheKey) && isHtmlResponse(res);
}

function assetNotFound() {
  return new Response("Not found\n", {
    status: 404,
    statusText: "Not Found",
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}

const INSTALL_CONCURRENCY = 10;

function precacheWithPool(cache, paths, limit) {
  let index = 0;
  function worker() {
    if (index >= paths.length) return Promise.resolve();
    const path = paths[index++];
    return fetch(path, { cache: "no-store" }).then((res) => {
      if (!res || !res.ok) throw new Error("precache failed for " + path + ": " + (res ? res.status : "no response"));
      if (htmlForAsset(res, path)) throw new Error("precache got HTML for asset " + path);
      return cleanResponse(res).then((cleaned) => cache.put(path, cleaned));
    }).then(worker);
  }
  const workers = [];
  const count = Math.min(limit, paths.length);
  for (let i = 0; i < count; i++) workers.push(worker());
  return Promise.all(workers);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => precacheWithPool(cache, PRECACHE, INSTALL_CONCURRENCY))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key.indexOf("desync-") === 0 && key !== CACHE_NAME).map((key) => caches.delete(key))
    )).then(() => self.clients.claim())
  );
});

const PRECACHE_SET = new Set(PRECACHE);
const ALLOWED_HTML_ROUTES = new Map();
for (const entry of PRECACHE) {
  if (entry === "/" || entry === "/index.html") {
    ALLOWED_HTML_ROUTES.set("/", "/index.html");
    ALLOWED_HTML_ROUTES.set("/index.html", "/index.html");
  } else if (entry.endsWith("/index.html")) {
    const dirNoSlash = entry.slice(0, -"/index.html".length);
    ALLOWED_HTML_ROUTES.set(entry, entry);
    ALLOWED_HTML_ROUTES.set(dirNoSlash, entry);
    ALLOWED_HTML_ROUTES.set(dirNoSlash + "/", entry);
  } else if (entry.endsWith(".html")) {
    const clean = entry.slice(0, -".html".length);
    ALLOWED_HTML_ROUTES.set(entry, entry);
    ALLOWED_HTML_ROUTES.set(clean, entry);
    ALLOWED_HTML_ROUTES.set(clean + "/", entry);
  }
}

function isLocalAsset(url) {
  return url.origin === self.location.origin;
}

function cleanHtmlFallbackPaths(url) {
  const path = url.pathname.replace(/\/+$/, "");
  if (!path) return ["/index.html"];
  const leaf = path.slice(path.lastIndexOf("/") + 1);
  if (leaf.indexOf(".") >= 0) return [];
  return [path + ".html", path + "/index.html"];
}

const BUILD_META_PATH = "/build-meta.json";
const BUILD_META_TIMEOUT_MS = 4000;

function fetchWithTimeout(req, ms) {
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const init = { cache: "no-store" };
  if (controller) init.signal = controller.signal;
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      if (controller) controller.abort();
      reject(new Error("build-meta timeout"));
    }, ms);
  });
  return Promise.race([fetch(req, init), timeout]).then(
    (res) => { clearTimeout(timer); return res; },
    (err) => { clearTimeout(timer); throw err; }
  );
}

// H2: network-first so online clients never receive stale provenance, even when
// the page asks with cache: "no-store". Offline (or after the bounded timeout),
// fall back only to the copy precached in this build's CACHE_NAME cache.
function buildMetaNetworkFirst(req, cache) {
  return fetchWithTimeout(req, BUILD_META_TIMEOUT_MS).then((res) => {
    if (res && res.ok && res.type === "basic") {
      return cleanResponse(res).then((cleaned) =>
        cache.put(BUILD_META_PATH, cleaned.clone()).then(() => cleaned, () => cleaned));
    }
    return cache.match(BUILD_META_PATH).then((hit) => cleanResponse(hit || res));
  }).catch(() => cache.match(BUILD_META_PATH).then((hit) => hit ? cleanResponse(hit) : Response.error()));
}

/* v2.7.1 P2-03: Strict static allowlist cache key resolution.
 * - Known HTML pages and clean route aliases map to their canonical precached
 *   path with all query parameters stripped (?recipe=, ?challenge=, ?level=, etc.).
 * - Non-HTML static assets are cache-eligible ONLY when pathname + search
 *   matches an exact PRECACHE entry (recognized asset version, zero extra params).
 * - Unrecognized paths or requests with extra query parameters return null and
 *   are NEVER written to Cache Storage. */
function isHtmlPagePath(url) {
  const path = url.pathname.replace(/\/+$/, "");
  if (!path) return true;
  const leaf = path.slice(path.lastIndexOf("/") + 1);
  return leaf.indexOf(".") < 0 || leaf.endsWith(".html");
}

function canonicalCacheKey(url) {
  if (isHtmlPagePath(url)) {
    const direct = ALLOWED_HTML_ROUTES.get(url.pathname);
    if (direct) return direct;
    const trimmed = url.pathname.replace(/\/+$/, "") || "/";
    return ALLOWED_HTML_ROUTES.get(trimmed) || null;
  }
  const exact = url.pathname + url.search;
  if (PRECACHE_SET.has(exact)) return exact;
  return null;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  let url;
  try { url = new URL(req.url); } catch (_) { return; }
  if (!isLocalAsset(url)) return;
  if (url.pathname === BUILD_META_PATH) {
    if (url.search) return; // Never cache build-meta with arbitrary query strings
    event.respondWith(caches.open(CACHE_NAME).then((cache) => buildMetaNetworkFirst(req, cache)));
    return;
  }
  const cacheKey = canonicalCacheKey(url);
  if (!cacheKey) return; // Unrecognized path or extra query params: never persist in Cache Storage
  const canonicalUrl = url.origin + cacheKey;
  const netReq = typeof Request === "function" ? new Request(canonicalUrl, { credentials: "same-origin", cache: "no-store" }) : canonicalUrl;
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) => cache.match(cacheKey).then((directHit) => {
      const lookup = directHit
        ? Promise.resolve(directHit)
        : (() => {
            const alts = cleanHtmlFallbackPaths(url);
            return alts.reduce(
              (chain, alt) => chain.then((hit) => hit || cache.match(alt)),
              Promise.resolve(undefined)
            );
          })();
      return lookup.then((cached) => {
        // Drop a cached HTML page stored under a script/style/data key.
        const hit = htmlForAsset(cached, cacheKey) ? undefined : cached;
        const fetched = fetch(netReq).then((res) => {
          const badHtml = htmlForAsset(res, cacheKey);
          const cacheable = Boolean(res && res.ok && res.type === "basic") && !badHtml;
          return cleanResponse(res).then((cleaned) => {
            if (cacheable) {
              cache.put(cacheKey, cleaned.clone());
            }
            if (badHtml) return hit ? cleanResponse(hit) : assetNotFound();
            return cleaned;
          });
        }).catch(() => hit ? cleanResponse(hit) : Response.error());
        return hit ? cleanResponse(hit) : fetched;
      });
    }))
  );
});
