# System and Verification Architecture

Top-level map of the fractals.desync.us repository: the static site, the WebGL2 viewer engine, the headless experiment engine, the Node CLI, the offline classroom bundle, and the verification tiers. Paths are relative to the repository root. Companion documents: [VERIFICATION.md](VERIFICATION.md), [EXPERIMENTS.md](EXPERIMENTS.md), [EXPERIMENT-METHODS.md](EXPERIMENT-METHODS.md), [ROADMAP.md](ROADMAP.md), and [../SECURITY.md](../SECURITY.md).

Status note: the latest released version is v1.4.0 (live at https://fractals.desync.us). The reproducible experiment engine, bit-exact cross-runtime parity, and independent verification stack described here are part of the v1.4.0 release on main. See CHANGELOG.md for the release notes.

All text is plain ASCII.

## 1. Repository layout

| Path | Role |
|---|---|
| `site/` | Static site deployed to Cloudflare Pages: `index.html`, 18 viewer pages, `/verify`, `/benchmarks`, `/labs`, `/teach`, `/research`, service worker `sw.js`, `_headers`, `_redirects`, `build-meta.json` |
| `site/fractals/` | Shared viewer and math modules, plus one folder per directory entry |
| `site/fractals/experiments/` | Headless experiment engine (v1.4) and the `[ experiment ]` drawer |
| `cli/fractals-cli.mjs`, `cli/kernels.mjs` | Graphics-free Node CLI |
| `work/` | Test suites, offline bundle builder, build-meta stamping, release DOI manifest |
| `notebooks/` | Jupyter notebooks and independent Python / SageMath reference verifiers |
| `lean/` | Lean 4 formal proofs (`FractalsProofs.lean`, `AxiomAudit.lean`) |
| `.github/workflows/` | `ci.yml`, `verify-lean.yml`, `verify-sagemath.yml` |
| `docs/` | Reference documentation |

There is no application backend, database, or build step for the site: `site/` is served as static files. `site/_redirects` keeps only the `/methods` and `/methods/` 301 redirects to `/verify`. There is no catch-all rewrite, and the top-level `site/404.html` makes Cloudflare Pages answer missing files and unknown paths with HTTP 404 and `Cache-Control: no-store` instead of the homepage with HTTP 200. `site/_headers` sets security headers including a Content-Security-Policy with `default-src 'self'` and `connect-src 'self'`.

## 2. Static site and WebGL2 viewer engine

- `site/app.js` drives the directory index and client-side navigation between the 18 entries listed in `site/fractals/registry.js`.
- `site/fractals/engine.js`: shared viewer engine (dynamic resolution scaling, settle accumulation helpers, chrome, hotkeys, tiled PNG export, mobile drawer, projector mode, guided tours, loop recorder).
- `site/fractals/viewer-tools.js`: shared in-viewer tools (preset switcher, snapshots, paired numeric inputs, Recipe JSON import and export shared with the CLI, numerical reliability reporting, performance HUD). It also mounts the `[ experiment ]` drawer.
- `site/fractals/benchmarks.js`: benchmark presets, timing statistics, GPU timer-query filtering, and P29 sub-resolution timing censoring with the B11 structured frame clock resolution (see [VERIFICATION.md](VERIFICATION.md)).
- `site/fractals/gpu-verify.js`: production CPU-to-GLSL differential verification on `/verify`. It compiles the shared production GLSL kernels from `site/fractals/glsl-kernels.js` (Entries 03, 04, 05, 07, and 10) into WebGL2 float render targets and compares readback values with the CPU reference; it also runs the GPU fault-injection mutations.
- Other shared modules include `site/fractals/invariants.js`, `site/fractals/recipe.js`, `site/fractals/compare-mode.js`, `site/fractals/citation-export.js`, `site/fractals/numerical.js`, and `site/fractals/property-sweeps.js`.

## 3. Headless experiment engine (v1.4)

`site/fractals/experiments/` separates **runtime-independent modules** (pure ES modules with bare relative imports that run identically in Node, the browser main thread, and a module Web Worker) from **browser-only modules** (DOM or Web Worker host APIs):

| Module | Runtime scope | Role |
|---|---|---|
| `registry.js` | Runtime-independent (Node + browser + Worker) | 14 research experiments (`EXP-01-001` .. `EXP-14-001`) plus `EXP-00-SMOKE`; registry-owned `parameterSchema`, `sweepSchema`, `metricSchema`, `estimateWorkload`, `verifySample`, `verifySummary`, and default recipes |
| `schema.js` | Runtime-independent (Node + browser + Worker) | Recipe validation, structural report validation, and deterministic report integrity verification delegating math semantics to the registry |
| `prng.js` | Runtime-independent (Node + browser + Worker) | Deterministic PCG32 PRNG and domain-separated per-sample seeds |
| `provenance.js` | Runtime-independent (Node + browser + Worker) | Canonical JSON, pure-JS SHA-256, `recipeHash`, versioned scientific `resultHash` payload, run manifest with `incompleteReason` and trust labels |
| `stats.js` | Runtime-independent (Node + browser + Worker) | Overflow-safe and underflow-aware descriptive statistics (`welfordSummary`, `varianceUnderflow`) and unscaled-when-finite residual comparison |
| `runner.js` | Runtime-independent (Node + browser + Worker) | Headless batch runner with null-prototype lazy sweep indexing, fail-closed workload preflight, time-bounded slicing, and full-lifecycle deadline/cancellation enforcement |
| `export.js` | Runtime-independent (Node + browser + Worker) | JSON, RFC 4180 CSV, and LaTeX / PGFPlots exporters |
| `worker.js` | Hybrid (Worker client works with mock factory in Node; real Worker runtime is browser-only) | Module Worker entrypoint, main-thread client with worker-identity/generation guards, pre-aborted signal settlement, and supervisory Worker timeout |
| `drawer.js` | Browser-only (DOM) | Collapsible `[ experiment ]` viewer drawer with synchronous run-scoped `AbortController` |

`site/research.html`, `site/research.js`, and `site/research.css` provide the directly routable `/research` scaffold. Full details are in [EXPERIMENTS.md](EXPERIMENTS.md).

## 4. Node CLI

`cli/fractals-cli.mjs` is graphics-free. Commands include `list`, `run`, `recipe`, `sweep`, `verify`, and the experiment subcommands:

```text
node cli/fractals-cli.mjs experiments list [--include-smoke]
node cli/fractals-cli.mjs experiments describe <id>
node cli/fractals-cli.mjs experiment run --recipe <file> [--out <file>]
node cli/fractals-cli.mjs experiment validate <report.json>
node cli/fractals-cli.mjs experiment export <report.json> --format csv|tex [--out <file>]
```

CLI experiment runs import the same engine modules as the browser, record `executionMode: "cli"`, and attach the real git commit SHA and dirty state.

## 5. Offline classroom bundle

`work/build_offline_bundle.py` packages `site/` into a self-contained `offline-bundle.zip` for air-gapped labs. `python3 work/build_offline_bundle.py --check` verifies that the committed bundle matches the current `site/` contents; `ci` runs this check. `site/sw.js` precaches the site for offline use.

## 6. Verification tiers

| Tier | What runs | Where |
|---|---|---|
| Tier 1: JS / Python CPU | Node suites `work/test_*.mjs`; CLI `verify --profile quick`; independent Python reference `notebooks/verify_reference.py`; F_p^2 isogeny cross-check `notebooks/fp2_isogeny_crosscheck.py`; notebook execution `work/run_notebooks.py`; SEO and ASCII checks `work/test_seo.py`; offline bundle check | `.github/workflows/ci.yml` |
| Tier 2: Playwright WebGL2 GPU | `work/test_browser_acceptance.py` (live GPU differential verification, GPU fault-injection mutations, directed navigation transitions, recipe round-trip), lifecycle stress tests, and experiment browser suite | `.github/workflows/ci.yml` (software WebGL) |
| Tier 3: formal and independent algebra | Lean 4 core proofs in `lean/` (Entries 07, 10, 11, 14) and the SageMath isogeny cross-check `notebooks/verify_isogenies.sage` (Entries 09 and 13) | `.github/workflows/verify-lean.yml`, `.github/workflows/verify-sagemath.yml` |

See [VERIFICATION.md](VERIFICATION.md) for scope, caveats, and reproduction commands.

## 7. Zero storage, zero telemetry, and parity boundaries

- Zero user-data storage: a source search of `site/` finds `localStorage`, `sessionStorage`, `document.cookie`, and `indexedDB` only inside comments and displayed explanatory text, never as API calls. Build metadata from `/build-meta.json` is cached in memory only. Static site assets are cached by the browser-managed Cache Storage API in `site/sw.js` for offline classroom use.
- Zero telemetry: the only `fetch` calls in `site/` load the same-origin `/build-meta.json` (plus the service worker's own request handling). There are no analytics, beacons, or third-party requests; the CSP `connect-src 'self'` restricts connections to the same origin. Exports are local downloads.
- Browser-vs-CLI parity: browser and CLI experiment runs share the same engine modules, recipe normalization, PRNG, and hash functions. Provenance differs by design: `executionMode` records where a run happened, CLI runs record the git commit and dirty state, and browser runs record the deployed `build-meta.json` values.
- Reproducibility and integrity boundaries: bit-identical reproducibility is conditional on using the same implementation and PRNG version for deterministic completed computations. `recipeHash` and `resultHash` provide hash integrity (detecting corruption and inconsistency), not cryptographic authenticity or signatures.
