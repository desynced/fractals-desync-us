# Changelog

## [1.3.0] - 2026-12-22

Scientific Verification & Reproducibility Engine release on top of v1.2.0.

- Formal verification (Lean 4): 12 principal theorems (18 theorem declarations total: 16 public + 2 private) in `lean/FractalsProofs.lean`, all over exact `Int` (Entries 07, 10, 14) or `Bool` / `List Bool` (Entry 11):
  - Entry 07 (LWE Lattice Horizon, `Int`): `unimodular_shear2_det_one`, `unimodular_shear2_preserves_det`, and `unimodular_shear3_preserves_det` (the 2x2 shear has det = 1; adding a multiple of one row to another row preserves the 2x2 and 3x3 determinants), with private helper `det3_dup_rows`.
  - Entry 10 (Fricke-Vogt / KKT Quasicrystal Cavity, `Int`): `vieta_involution`, `vieta_preserves_fricke`, and `trace_map_preserves_fricke` (the Vieta involution `(x, y, z) -> (2*y*z - x, y, z)` is self-inverse, and both it and the cyclic trace map preserve `x^2 + y^2 + z^2 - 2*x*y*z`), with private helper `quad_vieta_identity`.
  - Entry 11 (HQC / Binary Linear Codes, `Bool` / `List Bool`): `gf2_xor_involution`, `vecXor_involution`, `gf2_dot_xor_linear`, and `gf2_syndrome_linear` (XOR is an involution on bits and on equal-length bit vectors; the GF(2) dot product and the syndrome `H e` are linear in the error vector), plus 4 public GF(2) helper theorems `gf2_xor_comm`, `gf2_xor_assoc`, `gf2_xor_self`, and `gf2_and_xor_distrib`.
  - Entry 14 (UOV / MAYO Multivariate Quadric Trapdoor, `Int`): `uov_oil_vanishes` and `uov_oil_linear_in_oil` (the quadratic form with zero Oil-Oil block vanishes on the Oil subspace `v = 0`, and the centered map `o -> Q(v, o) - Q(v, 0)` is additive in the Oil variables).
  - Scope: no other entry has a Lean proof in this file. Pure Lean 4 core only (no Mathlib), 0 `sorry`, 0 `admit`, 0 custom axioms; the automated `#print axioms` audit in `lean/AxiomAudit.lean` (`verify-lean.yml`) confirms all 16 public theorems depend only on `[propext, Quot.sound]`, `[propext]`, or no axioms.
- Production CPU/GLSL GPU differential verification: 5 shared production GLSL math kernels in `site/fractals/glsl-kernels.js` (Entries 03, 04, 05, 07, 10) executed into WebGL2 `RGBA32F` render targets (`EXT_color_buffer_float`), compared against Float64 CPU references with strict dimension checks, Kahan-summed RMSE, `maxNormalizedRatio <= 1.0`, and 5 live GPU fault-injection mutation tests in CI.
- Numerical accuracy and conditioning: exact Frobenius condition number `kappa_F(B)` on Entry 07, explicit heuristic sensitivity labeling elsewhere, strict Kahan summation (`kahanSum`), and `Math.sign`-safe bisection.
- Strict scientific recipe import/export: versioned JSON recipes with strict schema validation and verified Browser -> CLI -> Browser round-trip reproducibility.
- Executable Jupyter notebooks verified in CI: `notebooks/01_cli_sweeps_and_residuals.ipynb`, `notebooks/02_post_quantum_verification.ipynb`, and `notebooks/verify_reference.ipynb` executed end-to-end in `ci.yml`.
- Hardware benchmark lab (`/benchmarks`): Quick (10 warmup / 30 measured) and Scientific (30 warmup / 200 measured) presets, asynchronous `EXT_disjoint_timer_query_webgl2` collection with disjoint filtering and frame-clock fallback, adaptive CPU workload calibration (`BELOW_TIMER_RESOLUTION` guard), P50/P95/P99 frame metrics, separate workload completion vs GPU verification summary, and JSON + LaTeX/PGFPlots export.
- Snapshot A / Live B Compare Mode: frozen 2D Snapshot A paired with live WebGL2 Side B across 14 curated scientific A/B comparison presets.
- Scientific citation and publication exports: commit-pinned BibTeX (Concept DOI `10.5281/zenodo.25496500` + deployed commit provenance) and single-pass escaped LaTeX/PGFPlots tables and figures.
- Acceptance gates: 182-transition Playwright navigation suite and deployed-artifact browser acceptance gate (`work/test_deployed_acceptance.py`) verifying `/build-meta.json`, `/benchmarks` (Quick and Scientific), `/verify` (7/7 CPU invariants, 5/5 GPU differential kernels, commit-pinned Lean links), and Viewer + Compare Mode with zero console/page errors.
- Known limitations: WebGL2 shaders run in IEEE-754 Float32 (bounded against Float64 references via combined abs/rel tolerances); software WebGL renderers lack hardware GPU timer queries and may hit coarse frame-clock resolution (`< timer res`); Entry 14 visualizes an R^3/R^4 fixed-Vinegar affine slice rather than finite-field F_q UOV/MAYO signing.
- Asset query strings bumped to `?v=51`. Service worker cache key `desync-v52`.

## v1.2.0 - 2026-12-22

Interactive engine, viewer, CLI, and verification release on top of v1.1.1.

- Engine: Auto dynamic resolution scaling during interaction, true 1/n progressive accumulation, and idle GPU halt after a converged static frame.
- Unified viewer GUI: in-viewer preset switcher, curated snapshots, Reset, camera inertia, and optional performance HUD reporting renders/s.
- Headless math CLI at `cli/fractals-cli.mjs` with `list`, `run`, `sweep`, and `verify --profile quick|extended --json`.
- Measured invariant residuals, tolerances, and margins on `/verify` and `/labs`, plus structured CLI verification reports.
- Seeded property sweeps and targeted fault-injection / negative-control checks (`7 / 7 caught`).
- Automated deploy provenance via `work/stamp_build_meta.mjs` and committed `stamped-at-deploy` build metadata.
- Asset query strings bumped to `?v=44`. Service worker cache key `desync-v45`.

## v1.1.1 - 2026-12-21

Classroom CSV and readout bugfix on top of v1.1.0.

- Entry 12 FRI CSV export emits exactly one row per folding round from the tower state, with seed / mode / domain / degree / blowup / version metadata.
- Entry 09 isogeny CSV export emits exactly one row per walk iteration t = 0..k and notes the automorphism-weighted stationary distribution pi. Lab 1 presets keep Auto-Impulse Loop off and show step / TV telemetry.
- Entry 14 HUD and CSV report ||U^T M_pub U|| beside fixed-coordinate public |M_OO|. CSV export is a CPU snapshot and does not depend on GPU frames.
- `/labs` intro and Lab 2 LOCKED wording match the worksheets. `/verify` links the SageMath GitHub Actions workflow.
- Asset query strings bumped to `?v=37`. Service worker cache key `desync-v37`.

## v1.1.0 - 2026-12-21

Interactive classroom and verification polish on top of the v1.0.0 archival release.

- Interactive tours: Presenter Mode (`P`), clicker `PageDown` / `PageUp`, Return to Step, and Predict -> Manipulate -> Check checkpoints.
- Slate / Paper / Terminal document themes on `/teach`, `/labs`, and `/verify`, with zero storage and optional `?theme=` query state.
- Educator Quick-Start card on `/teach`.
- Independent SageMath script `notebooks/verify_isogenies.sage` for Entry 09 directed Phi_2 multiplicities and Entry 13 Richelot fixtures, with a pinned `sagemath/sagemath:10.10` CI workflow.
- Independent Python `F_p^2` cross-check for Entries 09 and 13 in `notebooks/fp2_isogeny_crosscheck.py`.
- Mathematical issue template and public contributor docs: `CONTRIBUTING.md`, `CHANGELOG.md`, and `AI_USAGE.md`.
- Asset query strings bumped to `?v=36`. Service worker cache key `desync-v36`.

## v1.0.0 - 2026-12-21

Initial archival release of the 14-instrument WebGL2 directory, classroom pages `/teach`, `/labs`, and `/verify`, and the independent Python reference verifier.

- Concept DOI: `10.5281/zenodo.25496500`
- Version DOI: `10.5281/zenodo.25496501`
