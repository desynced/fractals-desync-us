# Verification, Reproducibility, and Audit Guide

Inventory of the automated verification in this repository, the scope and limits of each check, and clean-checkout reproduction commands. Companion documents: [ARCHITECTURE.md](ARCHITECTURE.md), [EXPERIMENTS.md](EXPERIMENTS.md), [EXPERIMENT-METHODS.md](EXPERIMENT-METHODS.md), and [ROADMAP.md](ROADMAP.md).

A passing check means the stated property held for the tested inputs. It is not a proof of correctness outside that scope, and a green aggregate does not cover a skipped check.

All text is plain ASCII.

## 1. Automated suites

### 1.1 Node suites (`work/test_*.mjs`, 40 files)

`.github/workflows/ci.yml` runs every `work/test_*.mjs` file with Node 20. Node >= 20 is the runtime floor.

| Suite | Scope |
|---|---|
| `work/test_benchmarks.mjs` | `site/fractals/benchmarks.js`: recipe schemas, presets, timing statistics, timer-query filtering, structured frame clock resolution (B11) |
| `work/test_build_meta.mjs` | Build-meta, asset version, and commit-bound exact-version DOI manifest (B12) |
| `work/test_camera_inertia.mjs` | Camera inertia across display rates |
| `work/test_citation_export.mjs` | Single-pass LaTeX escaping, commit-pinned URLs, honest BibTeX DOI handling |
| `work/test_cli.mjs` | Graphics-free CLI behavior |
| `work/test_compare_mode.mjs` | Compare Mode wipe, A/B snapshot pairs for all 14 entries, teardown |
| `work/test_experiment_core.mjs` | Experiment registry, schema, PRNG, provenance, stats, and core hardening acceptance tests |
| `work/test_experiment_runner.mjs` | Experiment runner, worker client, exporters, CLI experiment subcommands, and runner hardening acceptance tests |
| `work/test_fri_folding.mjs` | Entry 12 FRI polynomial folding math |
| `work/test_genus2_richelot.mjs` | Entry 13 genus-2 Richelot / Humbert math |
| `work/test_gpu_verify.mjs` | GPU verification module checks that do not need a browser |
| `work/test_hqc_syndrome.mjs` | Entry 11 syndrome decoding math |
| `work/test_invariants.mjs` | Shared invariant suite from `site/fractals/invariants.js` |
| `work/test_js_syntax.mjs` | JS syntax gate across every `.js` file under `site/` |
| `work/test_lab_csv.mjs` | Deterministic lab CSV exports (Entries 09, 12, 14) |
| `work/test_mutations.mjs` | Dependency-injected mutation tests against the production `runInvariant()` runner (7 / 7 caught) |
| `work/test_notebooks.mjs` | Notebook files are plain ASCII, valid JSON, nbformat >= 4 |
| `work/test_perf_hud.mjs` | Performance HUD idle snap regression |
| `work/test_property_sweeps.mjs` | Seeded property and edge-case sweeps |
| `work/test_recipe_tour.mjs` | Settled tour recipes keep math parameters and drop tour metadata |
| `work/test_uov_mayo_quadric.mjs` | Entry 14 UOV / MAYO quadric math |
| `work/test_v13_scientific.mjs` | v1.3 scientific engine features (Kahan summation, safeguarded bisection, double-float emulation) |
| `work/test_entry04_discovery.mjs` | Entry 04 Guided Discovery pilot (`/learn/investigate/entry-04`, `INV-04-002`): lesson engine, 6 stages, hints, notebook export, CSP and offline wiring |
| `work/test_v16_svd_hardening.mjs` | v1.6.0 Phase 1 Versioned SVD Lyapunov Hardening (`SVD-LYAP-04-v2`): one-sided Jacobi 4x4 SVD accuracy, quaternion Jacobian spectrum, stepwise log-scaled products, FINDING-04-002 sandwich bound, Q(sqrt(2)) witness, frozen-hash drift, SW precache, stamps, ASCII |
| `work/test_exp01_kleinian.mjs` | Entry 01 experiment math and fixtures |
| `work/test_exp02_henon_atanh.mjs` | Entry 02 experiment math and fixtures |
| `work/test_exp03_mandelbox.mjs` | Entry 03 experiment math and fixtures |
| `work/test_exp04_quat_julia.mjs` | Entry 04 experiment math and fixtures |
| `work/test_exp05_apollonian.mjs` | Entry 05 experiment math and fixtures |
| `work/test_exp06_picard_h3.mjs` | Entry 06 experiment math and fixtures |
| `work/test_exp07_lwe.mjs` | Entry 07 experiment math and fixtures |
| `work/test_exp08_dde_silk.mjs` | Entry 08 experiment math and fixtures |
| `work/test_exp09_isogeny.mjs` | Entry 09 experiment math and fixtures |
| `work/test_exp10_fricke_vogt.mjs` | Entry 10 experiment math and fixtures |
| `work/test_exp11_hqc.mjs` | Entry 11 experiment math and fixtures |
| `work/test_exp12_fri.mjs` | Entry 12 experiment math and fixtures |
| `work/test_exp13_richelot.mjs` | Entry 13 experiment math and fixtures |
| `work/test_exp14_uov_mayo.mjs` | Entry 14 experiment math and fixtures |
| `work/test_research_platform.mjs` | v1.5.0 research platform: registries, `/findings`, Verification Receipts, `DATA-ATLAS-001`, `/learn/pqc` |
| `work/test_v15_audit_fixes.mjs` | v1.5.0 Astra audit fixes, including the B4 release stamp and cache consistency check |

### 1.2 Python suites and reference verifiers

| Suite | Scope |
|---|---|
| `work/test_browser_acceptance.py` | Playwright software-WebGL acceptance: live GPU differential verification (5/5 kernels), 5/5 GPU fault-injection mutations, all 182 directed navigation transitions, recipe round-trip; also runs the three suites below |
| `work/test_deployed_acceptance.py` | Deployed-artifact gate: `/build-meta.json`, `/benchmarks`, `/verify`, commit-pinned Lean links; runs against a local server or a preview URL |
| `work/test_webgl_lifecycle.py` | 8-step WebGL2 lifecycle stress test (Section 4) |
| `work/test_experiment_browser.py` | Experiment UI: `/research`, drawer vs CLI `resultHash` equality, cancel to `INCOMPLETE`, B16 pre-aborted signal and cancel-during-provenance-fetch, exports, no worker leaks, browser provenance, all 14 viewers' research presets returning `NOT_IMPLEMENTED` with 0 samples, and portal Paper/Terminal/Slate theme-toggle clicks on `/teach`, `/labs`, `/verify`, `/benchmarks`, `/research` |
| `work/test_seo.py` | Technical SEO checks and 0 non-ASCII bytes in `site/`, `work/`, `notebooks/`, `cli/`, `README.md`, `CITATION.cff`, and `ADDING-FRACTALS.md` (it does not scan `docs/` or root `SECURITY.md`, which are checked separately) |
| `notebooks/verify_reference.py` | Independent Python reference (NumPy when installed, pure-Python fallback) cross-checking Entries 07, 09, 10, 11, 12, 13, and 14 without importing browser JS |
| `notebooks/fp2_isogeny_crosscheck.py` | Independent F_p^2 cross-check for Entries 09 and 13 |
| `work/run_notebooks.py` | Executes every code cell of every notebook in `notebooks/` |
| `work/build_offline_bundle.py --check` | Offline classroom bundle matches `site/` |

## 2. Lean 4 formal proof scope

- Files: `lean/FractalsProofs.lean`, `lean/FractalsProofs/Finding04002.lean`, `lean/AxiomAudit.lean`, `lean/lakefile.toml`, `lean/lean-toolchain` (Lean `leanprover/lean4:v4.14.0`). Pure Lean 4 core, no Mathlib.
- Scope: 18 principal theorems (24 theorem declarations in `lean/FractalsProofs.lean`: 22 public, 2 private, plus supporting lemmas in `lean/FractalsProofs/Finding04002.lean`), covering Entries 04 (FINDING-04-002 quaternion Julia finite-step sandwich upper/lower bounds, 3D volume-squared identity, step-2 saturation, step-3 onset lemma, and explicit step-3 strict witness over `Int` quaternions), 07 (unimodular shear determinants over `Int`), 10 (Vieta involution and Fricke polynomial preservation over `Int`), 11 (GF(2) XOR and syndrome linearity over `Bool` / `List Bool`), and 14 (UOV Oil-space vanishing and linearity over `Int`).
- `.github/workflows/verify-lean.yml` fails if any `.lean` file contains `sorry`, `admit`, or a custom `axiom`, checks plain ASCII in `lean/`, builds with `lake build` and fails on warnings, and runs the `#print axioms` audit. Every audited theorem must depend only on `propext`, `Quot.sound`, `Classical.choice`, or no axioms.
- Limits: the proofs establish the stated algebraic identities over their declared domains. They do not prove shader correctness, floating-point behavior, graph completeness, or any cryptographic security claim.

## 3. SageMath cross-check scope and caveats

- `.github/workflows/verify-sagemath.yml` runs `sage notebooks/verify_isogenies.sage` in the pinned container `sagemath/sagemath:10.10`.
- Entry 09: regenerates the directed supersingular 2-isogeny multigraph over F_p^2 for the live primes, counting Phi_2 roots with multiplicity.
- Entry 13: checks selected discrete Richelot (2,2) kernel fixtures, codomain classifications, and delta = 0 splitting. It does not regenerate the full live Richelot graph, and the 3D Humbert embedding remains schematic.
- `notebooks/verify_isogenies_output.txt` records a previous run's output; CI reruns the script itself.

## 4. GPU verification, mutation testing, and lifecycle

- GPU differential verification (`site/fractals/gpu-verify.js`, `/verify`): the production GLSL kernels for Entries 03, 04, 05, 07, and 10 are compiled into WebGL2 float render targets and their readback is compared with the CPU reference. `work/test_browser_acceptance.py` requires 5/5 kernels to pass with none skipped.
- GPU fault injection: 5 targeted mutations are injected into the GPU verification path in real WebGL2; each mutant must fail while the baseline passes (5/5 killed).
- CPU mutation testing: `work/test_mutations.mjs` injects faults into the production `runInvariant()` runner (7 / 7 caught).
- 8-step WebGL2 lifecycle stress test (`work/test_webgl_lifecycle.py`):
  1. Repeated `/verify` GPU differential and readback runs.
  2. `/benchmarks` Quick and Scientific runs.
  3. Navigate to Entry 07 (`/lwe-lattice-horizon`).
  4. Switch across heavy 3D viewers (03, 04, 05, 07, 10).
  5. Open and exit Snapshot A / Live B Compare Mode.
  6. Synthetic `WEBGL_lose_context` loss and restore recovery.
  7. Mid-benchmark route navigation and abort cleanup.
  8. Repeated Compare Mode (2x) and rapid viewer switches.

## 5. Timing resolution and censoring (P29, B11)

`estimateFrameClockResolution(samples, opts)` in `site/fractals/benchmarks.js` returns `{ resolutionMs, source, observedTicks, discardedObservations }` with one of four sources (`CLOCK_RESOLUTION_SOURCES`):

| Source | Meaning |
|---|---|
| `MEASURED` | Smallest positive observed clock tick or sample, with the count of observed ticks |
| `EXPLICIT_OVERRIDE` | A caller supplied `explicitResolutionMs` (or `frameClockResMs`) |
| `ASSUMED_FALLBACK` | Nothing measurable; the assumed default 0.005 ms (or a supplied fallback) is used |
| `UNRESOLVED` | Nothing measurable and fallback disabled (`allowFallback: false`); `resolutionMs` is null |

Benchmark rows preserve separate suite-level and row-level resolution fields (`suiteResolutionEstimateMs`, `suiteResolutionStatus`, `observedMinimumPositiveDurationMs`, `effectiveCensoringThresholdMs`, `effectiveThresholdSource`) so an assumed 0.005 ms suite floor selected via `Math.min()` over a larger row duration is never labeled `MEASURED`. Invalid or discarded timing observations (non-finite, negative, or clock going backwards) are counted in `discardedObservations`. Timing values below the effective resolution are censored as `< timer res` in the UI and `\textless{} timer res` in LaTeX, and omitted from PGFPlots coordinates; raw values stay in JSON. A valid resolved value below 0.005 ms is shown with more decimals (or `<0.0001`) instead of being rounded to `0.00`.

## 6. Commit-bound DOI manifest (P31, B12)

- `work/release-dois.json` lists the concept DOI `10.5281/zenodo.25496500` and confirmed archived versions with their version DOI and archived commit (v1.3.0 and v1.3.1).
- `work/stamp_build_meta.mjs` stamps `site/build-meta.json` at deploy. With `--version-doi manifest`, a version DOI is attached only for a release build whose current commit equals the manifest record's commit; on mismatch it returns null (citations fall back to the concept DOI), or fails with `--strict-doi`. Explicit `--version-doi <doi>` overrides are checked against the same manifest version, DOI, and commit consistency rules. Preview builds always keep `versionDoi` null.
- `--check` verifies the committed build-meta: placeholder commit `stamped-at-deploy`, preview builds without a version DOI, and any version DOI matching the manifest DOI with commit agreement.

## 7. Experiment engine verification

The experiment engine adds recipe validation, report integrity verification (`verifyExperimentReportIntegrity`, eight invariants), versioned result hashing, and hardening acceptance tests. See [EXPERIMENTS.md](EXPERIMENTS.md) Sections 3.2.1, 5.3, and 10. Integrity checks detect corruption and inconsistency; they are not signatures.

## 8. Clean-checkout reproduction

```bash
git clone https://github.com/desynced/fractals-desync-us.git
cd fractals-desync-us
# Pin to an exact release or review commit (detached HEAD), for example v1.3.1:
git checkout --detach ba2ec9b6cd28ba417e722370ceaef58c1b2487c5

# Tier 1: Node suites and Python reference checks
for f in work/test_*.mjs; do node "$f"; done
node cli/fractals-cli.mjs verify --profile quick --json
python3 -m pip install numpy matplotlib playwright
python3 notebooks/verify_reference.py
python3 notebooks/fp2_isogeny_crosscheck.py
MPLBACKEND=Agg python3 work/run_notebooks.py
python3 work/test_seo.py
python3 work/build_offline_bundle.py --check

# Tier 2: Playwright WebGL2 (installs Chromium)
python3 -m playwright install --with-deps chromium
python3 -u work/test_browser_acceptance.py

# Tier 3: Lean 4 (requires elan) and SageMath
cd lean && lake build && lake env lean AxiomAudit.lean && cd ..
sage notebooks/verify_isogenies.sage

```

The v1.3.1 release commit pinned above (`ba2ec9b`) predates the v1.4 experiment suite, so `work/test_experiment_core.mjs` and `work/test_experiment_runner.mjs` do not exist there. To run the v1.4 experiment tests, use a separate commit-pinned detached checkout of a `v1.4-instrumentation` commit (replace `<v1.4-commit>` with the full 40-character commit SHA under review):

```bash
git clone https://github.com/desynced/fractals-desync-us.git fractals-v1.4
cd fractals-v1.4
git fetch origin v1.4-instrumentation
git checkout --detach <v1.4-commit>

# Experiment engine (v1.4)
node work/test_experiment_core.mjs
node work/test_experiment_runner.mjs
python3 work/test_experiment_browser.py
```

The repository `desynced/fractals-desync-us` is public. Reproducibility of deterministic experiment hashes is conditional on checking out the exact pinned commit (same implementation and PRNG version) for completed computations. Experiment commands apply to branches that contain `site/fractals/experiments/` (currently `v1.4-instrumentation`).

## v1.7.0 four-silo IA preview

v1.7.0 on branch v1.7.0-four-silo-ia is a preview. Asset query strings are ?v=58 and the service worker cache is desync-v60. The 40 Node suites remain the CI set. site/fractals/experiments/ stays unchanged and the 15 frozen v1.4.0 hashes stay byte-identical.

## v1.8.0 hardening and Custom Recipe Runner preview

- `bash work/run_extended_checks.sh`: frozen baseline manifest (30/30), DATA-ATLAS-001 SHA256SUMS, 14 Python cross-checks, 3 Entry 04 investigation checks.
- `node work/test_v16_svd_hardening.mjs`: includes the three H1 adversarial SVD matrices.
- `node work/test_v18_custom_runner.mjs` and `node work/test_v20_custom_runner_all14.mjs`: deterministic receipts across all 14 entries (`entry-01` through `entry-14`), schema rejection, `runnerVersion` validation, Entry 11 weight-1 recovery, zero-storage `?recipe=` URL sharing, origin tagging, JSON round-trip, and CSV formula neutralization.
- Asset query strings ?v=64, service worker cache desync-v66, releaseStatus preview. v2.3.0 adds knowledge levels, Predict-Before-Run checks, and the admin-engineer handoff on /learn/pqc. v2.1.0 adds `node work/test_v21_pqc_labs.mjs` for the five PQC Failure Lab models, including Entry 14, and the Entry 07, 11, 13, and 14 `?recipe=` links.
