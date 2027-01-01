# Verification, Reproducibility, and Audit Guide

Inventory of the automated verification in this repository, the scope and limits of each check, and clean-checkout reproduction commands. Companion documents: [ARCHITECTURE.md](ARCHITECTURE.md), [EXPERIMENTS.md](EXPERIMENTS.md), [EXPERIMENT-METHODS.md](EXPERIMENT-METHODS.md), and [ROADMAP.md](ROADMAP.md).

A passing check means the stated property held for the tested inputs. It is not a proof of correctness outside that scope, and a green aggregate does not cover a skipped check.

All text is plain ASCII.

## 1. Automated suites

### 1.1 Node suites (`work/test_*.mjs`, 64 files)

`.github/workflows/ci.yml` runs every `work/test_*.mjs` file with Node 20. Node >= 20 is the runtime floor.

| Suite | Scope |
|---|---|
| `work/test_benchmarks.mjs` | `site/fractals/benchmarks.js`: recipe schemas, presets, timing statistics, timer-query filtering, structured frame clock resolution (B11) |
| `work/test_build_meta.mjs` | Build-meta, asset version, and commit-bound exact-version DOI manifest (B12) |
| `work/test_camera_inertia.mjs` | Camera inertia across display rates |
| `work/test_ci_python_coverage.mjs` | Checks that the Python suites are covered by the CI entry points |
| `work/test_citation_export.mjs` | Single-pass LaTeX escaping, commit-pinned URLs, honest BibTeX DOI handling |
| `work/test_cli.mjs` | Graphics-free CLI behavior |
| `work/test_compare_mode.mjs` | Compare Mode wipe, A/B snapshot pairs for all 18 entries, teardown |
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
| `work/test_notebooks.mjs` | Notebook files are plain ASCII, valid JSON, nbformat >= 4; files shared by `notebooks/` and `site/notebooks/` are byte-identical |
| `work/test_perf_hud.mjs` | Performance HUD idle snap regression |
| `work/test_property_sweeps.mjs` | Seeded property and edge-case sweeps |
| `work/test_recipe_tour.mjs` | Settled tour recipes keep math parameters and drop tour metadata |
| `work/test_state_replay.mjs` | Registry-driven recipe, URL hash, camera yaw and CLI replay contract for every entry |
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
| `work/test_v15_audit_fixes.mjs` | v1.5.0 audit fixes, including the B4 release stamp and cache consistency check |
| `work/test_index_return.mjs` | v2.1.1 viewer page shells match the index and bind the back button once for all 18 entries |
| `work/test_result_replay.mjs` | Browser and CLI result agreement for every entry, seeded differential replay (`REPLAY_SEED`, `REPLAY_BUDGET`), CLI input and sweep validation, playback links |
| `work/test_sw_redirects.mjs` | Service worker never caches or serves redirected responses |
| `work/test_missing_asset_404.mjs` | `site/_redirects` has no 200 catch-all rewrite, `site/404.html` exists, and `/methods` redirects stay; when `wrangler` is available (`WRANGLER_BIN` or `npx wrangler`), serves `site/` with `wrangler pages dev` and checks that every sitemap route, clean URL, trailing-slash form and `/methods` redirect still resolves, while missing scripts, styles and unknown paths return HTTP 404 with an HTML content type that is not cached (`no-store`) |
| `work/test_v18_custom_runner.mjs` | v1.8.0 Custom Recipe Runner determinism and schema rejection |
| `work/test_v20_custom_runner_all14.mjs` | v2.0.0 Custom Recipe Runner parity and hardening for the frozen 14-experiment set |
| `work/test_v21_pqc_labs.mjs` | v2.1.0 PQC Failure Labs toy models and seeded checks |
| `work/test_v22_pqc_handoff.mjs` | v2.2.0 PQC handoff and knowledge-level wiring |
| `work/test_v23_audit_prep.mjs` | v2.3.0 CLI receipt verification, offline bundle checksums and `/research` comparison |
| `work/test_v24_hub_console.mjs` | v2.4.0 progressive-disclosure hub console layout |
| `work/test_v25_decrypt_workbench.mjs` | v2.5.0 Interactive PQC Decryption Workbench |
| `work/test_v26_audit_remediation.mjs` | v2.6.0 audit remediation and carryover regressions |
| `work/test_v27_ascii.mjs` | Tracked text files are plain ASCII and free of excluded brand names |
| `work/test_v27_dde.mjs` | v2.7.0 Entry 08 Cubic Hermite DDE solver |
| `work/test_v27_entry08_investigation.mjs` | v2.7.1 Entry 08 Guided Investigation (`INV-08-002`) |
| `work/test_v27_joss_bib.mjs` | v2.7.1 JOSS bibliography, Lean accounting and release metadata |
| `work/test_v27_labs.mjs` | Checks replay fields and share link handling |
| `work/test_v27_lean_scope.mjs` | v2.7.0 Entry 08 Lean 4 Hermite proofs and scope copy |
| `work/test_v27_receipts.mjs` | v2.7.0 versioned dispatch, receipts and `run-custom` |
| `work/test_v30_entries.mjs` | v3.0.0 Entries 15-18 mathematical integrity, exports and CLI formatting |
| `work/test_v30_math_review.mjs` | Checks model definitions, input handling and scope labels |
| `work/test_v30_shader_parity.mjs` | Checks shader formulas and the stated differences between rendered geometry and numerical readouts |

### 1.2 Python suites and reference verifiers

| Suite | Scope |
|---|---|
| `work/test_browser_acceptance.py` | Playwright software-WebGL acceptance: live GPU differential verification (5/5 kernels), 5/5 GPU fault-injection mutations, all 306 directed navigation transitions, recipe round-trip; also runs the three suites below |
| `work/test_deployed_acceptance.py` | Deployed-artifact gate: `/build-meta.json`, `/benchmarks`, `/verify`, commit-pinned Lean links; runs against a local server or a preview URL |
| `work/test_webgl_lifecycle.py` | 8-step WebGL2 lifecycle stress test (Section 4) |
| `work/test_experiment_browser.py` | Experiment UI: `/research`, drawer vs CLI `resultHash` equality, cancel to `INCOMPLETE`, B16 pre-aborted signal and cancel-during-provenance-fetch, exports, no worker leaks, browser provenance, all 14 viewers' research presets returning `NOT_IMPLEMENTED` with 0 samples, and portal Paper/Terminal/Slate theme-toggle clicks on `/teach`, `/labs`, `/verify`, `/benchmarks`, `/research` |
| `work/test_state_replay_browser.py` | Browser state replay and result agreement for every entry: viewer, HUD and CLI results, numeric input, playback links, seeded interaction sequences (`REPLAY_SEED`, `REPLAY_BROWSER_BUDGET`) and shader readback |
| `work/test_nav_return_browser.py` | Returning to the index from all 18 viewers and the hubs |
| `work/test_seo.py` | Technical SEO checks and 0 non-ASCII bytes in `site/`, `work/`, `notebooks/`, `cli/`, `README.md`, `CITATION.cff`, and `ADDING-FRACTALS.md` (it does not scan `docs/` or root `SECURITY.md`, which are checked separately) |
| `notebooks/verify_reference.py` | Independent Python reference (NumPy when installed, pure-Python fallback) cross-checking Entries 07, 09, 10, 11, 12, 13, and 14 without importing browser JS |
| `notebooks/fp2_isogeny_crosscheck.py` | Independent F_p^2 cross-check for Entries 09 and 13 |
| `work/run_notebooks.py` | Executes every code cell of every notebook in `notebooks/` |
| `work/build_offline_bundle.py --check` | Offline classroom bundle matches `site/` |
| `work/test_offline_bundle_serve.py` | Offline bundle `serve.py` serves every `sitemap.xml` route (the sitemap is compared with the site page set), viewer links and every SW precache URL; run from `work/test_browser_acceptance.py` |

### 1.3 Replay scope and playback links

- Every CLI result row carries `resultScope`, `resultNote` and `unmodeledViewerFields`. With `resultScope` set to `viewer` (Entries 07, 09 and 11-18) the CLI runs the same model math the viewer HUD reports for that recipe. With `diagnostic` (Entries 01-06, 08 and 10) the CLI runs a separate single-point or single-orbit probe, which is not a viewer readout.
- Entries 09 and 13 report the walk after 24 steps from the canonical impulse. Manual impulses, auto-impulse and manual error flips on Entry 11 are not stored in recipes. Entry 11 reports the decoder run until it locks or reaches its iteration limit. Changing the decoder or alpha (Entry 11) or laziness (Entries 09 and 13) restarts the run.
- Entry 14 reports `linearResidual: null` with `linearSolvable: false` when the two-row solve fails its determinant guard (absolute determinant below 1e-12 or nonfinite). Entry 13 reports the measured total walk mass.
- Seeds: Entries 11 and 12 use the viewer seed (1 to 4294967295) at both places in an export. For older viewer exports that kept the placeholder top-level seed 1, the CLI uses the seed in `params`. Other conflicting seeds are rejected, and `--seed` overrides a replayed recipe.
- Entry 02 keeps its canonical scalar diagnostic. When an orbit becomes nonfinite, `diverged` is true. Nonfinite components are null in JSON and empty in CSV. The input sensitivity score stays unchanged and the status is at least caution. A divergent diagnostic does not imply a viewer failure.
- Entry 10 uses a piecewise heuristic that switches at abs(C) = 0.04. Its jump is a scoring convention. The level surface has its Cayley singularities at C = 0.
- Entry 08 restores the paused camera clock and rebuilds the initial trail. Time steps per frame depend on elapsed time, density and quality. A recipe does not store the trajectory history. When replaying a viewer recipe the diagnostic reads the numeric tau field as model time. To match the Mackey-Glass delay, pass tau = 9 + 6.4*u (20.84 at u = 1.85).
- Diagnostic kernels can accept finite inputs beyond viewer slider ranges, subject to per-kernel limits. Entry 08 CLI tau is model time in [0.05, Number.MAX_SAFE_INTEGER / 40]. The viewer uses a preset-specific control u. The CLI delay field rounds tau to tenths. Their iteration budgets are CLI-only integers from the stated minimum up to 100000.
- Sweeps take either `--values` or all of `--from`, `--to` and `--steps`. Every swept value is validated before any run starts.
- Playback: a paused view always records its paused state, and entries with a time-driven camera also record the view clock (`clk` in links, `clock` in recipes). A playing link or recipe opened on a device that prefers reduced motion starts paused; its other settings are kept. A playing link with every value at its default has no hash, so it opens as a fresh page on the receiving device. Pressing Play on a reduced-motion device restores the default speed.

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

The research experiments and the Custom Recipe Runner cover Entries 01 through 14; Entries 15 through 18 have the interactive viewer, the CLI, and unit tests.
## v2.7.0 Verification Additions

- **Numerical reference:** `work/check_dde08.py` (60-digit `Decimal` node-by-node comparison within `1e-11*(1+|ref|)`, analytical first-interval `O(h^4)` check, fine `r=32, 64` reference) wired into `work/run_extended_checks.sh`.
- **Formal proofs:** `lean/FractalsProofs/Hermite08.lean` adds 4 audited integer-scaled identities (`left_scaled`, `right_scaled`, `midpoint_scaled`, `history_causal`) without altering the 18 historical principal theorem count.
- **Hygiene & privacy:** `work/test_v27_ascii.mjs` scans all tracked text files (0 non-ASCII, 0 brand hits); `work/test_v27_labs.mjs` enforces strict `{mode, seed}` `#challenge=` privacy.

### Post-deploy module and page check

`python3 work/check_deployed_modules.py --base-url https://fractals.desync.us` fetches every `.js`, `.mjs`, `.css` and `.json` file under `site/` (bare and with the current `?v=` query) with an `Origin: https://fractals.desync.us` request header, and fails if any response is not HTTP 200, has an HTML content type, or starts with `<`. It also requests a missing script under `/fractals/` and an unknown path and requires HTTP 404. It then loads every `sitemap.xml` page in Chrome through Playwright and fails on any non-200 document, failed or HTML-typed script or stylesheet response, missing canvas on a viewer page, or console error. Use `--skip-browser` for the fetch checks only.
