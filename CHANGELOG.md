# Changelog

## [3.0.5] - 2027-01-01

Post-release maintenance: recorded the archived v3.0.5 Zenodo Version DOI `10.5281/zenodo.25874519` (commit `62620d107670348b03fc96813a05fb5cb69c1ccf`) in `README.md`, `CITATION.cff`, `HANDOFF.md`, `docs/ROADMAP.md` and `work/release-dois.json`.

- **Ordered shader fades:** 20 descending fades in Entries 01, 04, 10, and 14 called `smoothstep` with the first edge greater than the second, which is undefined in GLSL ES. Each is now written `1.0 - smoothstep(low, high, x)`.
- **CLI reliability inputs:** the reliability heuristic for Entries 10, 11, 13, and 17 now uses the effective kernel inputs (Entry 10 C, Entry 11 t, Entry 13 lazy, Entry 17 depth). These scores are heuristic labels, not measured accuracy.
- **Entry 08 curvature:** the Mackey-Glass and sine-delay presets now color by the discrete curvature of three successive plotted positions on each strand. The previous value was identically zero.
- **Entry 14 oil solve:** the oil solve is a square UOV-style solve of 2 oil variables from the first 2 equations. The viewer readout and the CLI `linearSolvable` field report ok only when that 2x2 system is nonsingular and the residual of all 3 equations, even when contour 3 is hidden, is at most 1e-9. At the default view the third equation excludes the candidate, so the solve is not ok. The candidate oil values are unchanged.
- **Entry 07 Frobenius norm:** removed the undocumented `1 + 1e-12` factor from the Frobenius norms. At skew 0 the norm is sqrt(3).
- **Exactness wording:** the scope notes for Entries 09, 11, and 13 separate exact finite-field relations from real-valued float64 walk probabilities and decoder messages stored in float32. The Entry 13 panel describes the display graph.
- **Entry 10 convention:** the scope and Teach notes state C = V^2 with V >= 0, and lambda = 2 V where a source writes the level as lambda^2 / 4.
- **Corrections log:** added `CORRECTIONS.md` and the `/corrections` page, linked from Teach, Verify, and Benchmarks.
- **Frozen Entry 14 subtitle correction:** the research index and directory card now describe a 3D affine slice of a toy UOV-style quadric system with a hidden Oil subspace and a secret twist T. The page descriptions and social image use the same toy UOV-style wording. This is a label-only change. The kernels and data results are unchanged. Earlier archives (v3.0.4 and before) keep the old text.
- **Follow-up corrections:** Entries 01, 02, 06 and 18 guard sensitive shader paths. Entry 08 stops sampling escaped strands and rejects model delays below 0.05 in the CLI. Entry 12 scores the active amplitude. Entry 14 restricts its overlays to the displayed slice and uses the actual quadratic block for mixed public norms. See the Corrections table for replay differences.
- Named snapshots in Entries 07, 08 and 11 restore the model settings used in the lesson. The Entry 12 comparison clears previous edits before selecting one leaf. Teach links and speaker notes for 07, 13 and 14 match the examples.
- Entry 11 counts a min-sum stall once per completed iteration. Manual edits respect the weight limit. Canceled canvas gestures no longer trigger picks in Entries 09, 11, 12 and 13.
- A nonfinite Entry 02 CLI orbit reports at least caution, with null coordinates in JSON and empty fields in CSV. The gain score and default inputs are unchanged.
- Release stamp `3.0.5` / `v80` / `desync-v83`. Committed build metadata stays preview with `versionDoi: null`.

## [3.0.4] - 2026-12-31

- **Offline release bundle stamping:** `work/build_offline_bundle.py --release` stamps `build-meta.json` inside the generated ZIP as `release` with the version, asset version, branch, and 40-character commit SHA without modifying the committed preview template in `site/build-meta.json`, and verifies those fields in `check_zip`.
- **Custom runner chart legibility:** `site/fractals/research/custom-runner-compare.js` splits SVG chart titles onto two lines (recipe ID and metric with units), widens the left margin for tick labels, keeps the full accessible `<title>`, and includes zero in the upper domain bound so negative-only series stay inside the viewport.
- **Entry 08 deterministic still refinement:** `site/fractals/delay-differential-silk-attractor/silk.js` replaces wall-clock `now` Halton jitter during paused refinement with a deterministic bounded counter (16 samples, reset on clear). Entries 05 and 07 use deterministic 32-sample progressive AA/DoF accumulation that converges once all 32 samples complete; recipes capture parameter state rather than an intermediate framebuffer.
- **Homepage lazy thumbnails & keyboard focus:** `site/app.js` sets `loading="lazy"` on gallery thumbnails before assigning `src`, and restores focus to a card only when returning from a viewer so initial keyboard Tab starts at the skip link.
- **Hub mobile orientation & tour clarity:** `Jump to gallery` moves first in the directory nav row, secondary goal cards collapse on viewports up to 700px with a 44px summary target, numbered tour buttons expose `aria-label="Tour step X of N"`, and tour prompts on Entries 01, 03, 06, and 12 are tightened.
- **Entry 08 measurement prompt & Entry 15 scope:** Entry 08 shows a Mackey-Glass `9 + 6.4u` delay prediction prompt beside `#lagReadout`. Entry 15 card subtitle and social image name the toy Merkle/XMSS model.
- **Classroom quick checks:** `site/teach.html` adds five verified predict-measure-verify classroom activities for Entries 02, 06, 08, 10, and 12.
- **Release record:** records archived v3.0.3 Zenodo Version DOI `10.5281/zenodo.25846711` (commit `63dcb49772710ab80401f2d7e01b8988d61e5964`) in `CITATION.cff`, `work/release-dois.json`, `README.md`, `HANDOFF.md`, and `docs/ROADMAP.md`.
- **Frozen Entry 13 subtitle correction:** the research index and directory card now describe a superspecial Richelot (2,2)-isogeny graph with splitting edges leading to elliptic products on a schematic Humbert surface. The page descriptions and social image use the same graph wording. This is a label-only change. The kernels and data results are unchanged. Earlier archives (v3.0.3 and before) keep the old text.
- Preview stamp `3.0.4` / `v77` / `desync-v80`. Committed build metadata stays preview with `versionDoi: null`.

## [3.0.3] - 2026-12-31

- Entry 10 Teach, tour step 3, the Quasicrystal Cavity preset, and the exported recipe agree on V = 0.45, C = 0.2025, and clip radius 2.55.
- On narrow screens, the telemetry strip hides while the controls drawer is open and returns when the drawer closes.
- Slider steps on Entries 05, 07, 14, and 15, plus Entry 10 tour hashes, keep tour values from snapping away from the paired numeric fields.
- Research Published Runs jumps to the registered experiment heading. Jump to gallery switches from Lineage to the grid and keeps the current filters.
- Entry 06 Quarto speaker notes escape carets so the hyperbolic metric stays intact. Quarto iframe snippets include titles.
- Copy embed offers iframe or Jupyter, each for the current view or the default view.
- Research local reproduction notes that the browser may fetch the worker and its modules, while the computation and export run locally.
- Entry 03 teaching text starts in Vault Spire with Matte Obsidian.
- Entry 18 adds a Find a ridge exercise at Bend 0 and X 0.30, with a tie at Y 0.01.
- Entry 08 distinguishes the slider from the delay, the Ikeda depth lag and the Chua coefficient. Entry 04 sets W before rotating the seed.
- CLI diagnostics 03 and 05 now follow the viewer fold rules. Their results change. Keep the original software version with previous diagnostic output.
- On phones the tour scrolls above the expanded drawer. Background refreshes bypass the HTTP cache.
- Asset URLs use `?v=76` and the service worker cache is `desync-v79`. The new worker refreshes cached responses, but an open tab can still run older code until reloaded.
- **Frozen experiment drawer correction:** the experiment drawer in site/fractals/experiments/drawer.js records build provenance only when the build metadata asset version matches the loaded bundle, and the viewer passes that asset version. The frozen manifest hash for drawer.js is updated. This is a provenance-guard change only.
- **Frozen Entry 12 subtitle correction:** the research index now describes an illustrative visual model of FRI folding through a 3D spectral cascade to a numerical constant-check apex. This is a label change only.
- **Frozen Entry 06 subtitle correction:** the research index now describes reflections and inversions inspired by the Picard group PSL(2, Z[i]) and the modular group PSL(2, Z). This is a label change only.
- These three changes are label or provenance-guard changes only. The kernels and data results are unchanged. Earlier archives (v3.0.2 and before) keep the old text and behavior.
- Release `63dcb49`, Version DOI `10.5281/zenodo.25846711`, stamp `3.0.3` / `v76` / `desync-v79`. Committed build metadata stays preview with `versionDoi: null`.

## [3.0.2] - 2026-12-30

- Teach Copy LaTeX Beamer exports use fragile frames, escape speaker-note text, and match the static examples. Paper image instructions name the [paper] and [print png] controls.
- Build metadata is used for citations, recipes, and page stamps only when its asset version matches the loaded bundle.
- Entry 10 reports no real V when C is negative, and the invariant slider step includes the 0.2025 preset.
- Entry 02 card, tour, scope notes, and social image describe the complex step as atanh minus z^2, and the branch-cut guides as x coordinates.
- Entry 18 Reset All restores the default probe. Tour choices keep keyboard focus and expose pressed state.
- The directory keeps the Entries 15-18 shortcuts and adds a Jump to gallery link.
- **Research index label correction:** Label-only correction to one line of the frozen `site/research-data/research-index.json`: the Entry 02 subtitle now uses "-" instead of "+" before z^2, matching the shader and the Entry 02 card. The shader formula, kernels and data results are unchanged. The v3.0.0 and v3.0.1 archives keep the old "+" text.
- Preview stamp `3.0.2` / `v74` / `desync-v77`. Committed build metadata stays preview with `versionDoi: null`.


## [3.0.1] - 2026-12-30

Post-release maintenance: recorded the archived v3.0.1 Zenodo Version DOI `10.5281/zenodo.25817338` (commit `07db1fcc46a18b562567eeca150391c2c87a9eab`) in `README.md`, `CITATION.cff`, `HANDOFF.md`, `docs/ROADMAP.md` and `work/release-dois.json`.

- **Recipe and citation provenance:** Copy Recipe now uses the same builder as Export Recipe, so both carry the live asset version and commit from `/build-meta.json` (previously Copy Recipe reported `v45` with no commit). If the metadata request fails, the asset version falls back to the version in the service worker URL and the commit stays unknown. The homepage Cite action now builds its BibTeX from the shared citation builder and build metadata instead of a fixed v2.5.0 string, and matches Verify.
- **Entry pages 15-18:** the JSON-LD `name` and `teaches` fields now describe each entry instead of repeating Entry 14, and the metadata generator and SEO check compare each JSON-LD name with the registry title. Entries 15-18 now show the Copy Recipe and Copy Embed controls; the Custom Runner and Failure Atlas links stay limited to Entries 01-14.
- **Copy consistency:** Entry 17 tour text now matches `fhe-noise-budget-cliff/math.js` (Q = 65536, t = 16, Delta = 4096, decoding limit Q/(2t) = 2048, effective depth from the clamped depth and the refresh slider), describes the refresh scene as a run with an earlier refresh, and names the integer round trip as BFV-style. Entry 17 presets are renamed Near the Decoding Limit and Past the Decoding Limit, with preset indices unchanged. Entry 16 card, tour and meta descriptions describe the 3D rings as schematic and the determinant and defect readouts as a separate 2D integer example, where fractional skew interpolates shapes. Entry 18 describes its ridges as related to, not identical with, ReLU decision boundaries, and its meta description no longer calls the folded canopy recursive or (p+1)-valent. The directory practitioner introduction now says five viewers export CSV. Entry 15 labels its FORS percentage as a modeled estimate.
- **Directory and mobile:** directory track and view changes keep `theme` and `level` in the URL, and the Entry 08 investigation is included in the theme link list. On screens up to 1023 px wide the floating [H] button appears only while the controls are hidden, so it no longer covers the drawer [x] button. A row of direct links to Entries 15-18 sits under Start Here on the directory.
- **Accessibility and print:** the Lineage and Failure Atlas graphs use `role=group` so their focusable nodes are exposed, and graph node labels are included in their accessible names. The [x], [H] and [P] viewer buttons include their visible text in the accessible name. Scrollable tables on Labs, Verify and the Entry 08 investigation are keyboard focusable and named. Labs spot-the-bug links have more vertical space. Print styles reduce padding on the Labs lab cards so Lab 1 fits on one Letter page.
- **Docs and URLs:** the README local development steps use the clean-route server so direct links such as `/verify` resolve, and the verification inventory lists all 64 Node suites. The canonical URLs, sitemap entries and internal links for the Entry 04 and Entry 08 investigations use the trailing-slash form that the host serves with HTTP 200.
- **Entry 18 probe:** Probe X and Probe Y sliders move the sample point used for the Entry 18 readout of the tropical value and ridge gap. The probe stays in memory only and is not written to links or recipes; the default point (0.42, -0.31) is unchanged.
- Single release stamp `3.0.1` / `v73` / `desync-v76`.

## [3.0.0] - 2026-12-29

Post-release maintenance: recorded the archived v3.0.0 Zenodo Version DOI `10.5281/zenodo.25756298` (commit `8a3d66bc3c80fcb6c666e7c708190153797ec29b`) in `README.md`, `CITATION.cff` and `work/release-dois.json`; wrapped the bottom readout strip on phone and tablet widths so Entries 16 and 17 show the whole line instead of an ellipsis; and tightened direct API inputs in the Entries 15-18 math modules: Entry 17 `fheMetrics` clamps depth to [0, 12], Entries 15 and 16 use the documented defaults (avalanche 0.65, skew 0.12) for null, empty or NaN input while a real 0 stays 0, and Entry 18 `padicValuation` and `padicNorm` reject inputs outside the safe integer range like `checkUltrametric`. Asset query `?v=72`, service worker cache `desync-v75`.

Complete 18-entry directory (9 Geometry and Dynamics + 9 Post-Quantum and ZK) covering every NIST post-quantum standard family alongside FHE and tropical/p-adic geometry, with single stamp `3.0.0` / `v71` / `desync-v73`:

- **Entries 15-18 Math and Shader Review Fixes:** Entry 16 now uses the 2D integer toy basis f = 111, g = 110 (F = -32, G = 79 for q = 12289), so the basis skew slider visibly raises the orthogonality defect (1.084, 1.196, 1.497, 4.215 and 4.893 at skew 0, 0.12, 0.35, 1.85 and 2.2 for the default q = 12289), and the HUD prints defect-1 and the heuristic anisotropy index in fixed notation. Entry 17 uses one decoding limit for the budget and the toy round trip: ciphertext modulus Q = 65536, plaintext modulus t = 16, Delta = Q/t = 4096, limit Q/(2t) = 2048, with the earlier hidden 0.12 noise scale removed; the preset "At The q/2 Cliff" is now "At The Decoding Limit", the reported effective depth is the clamped depth used for the noise, and startup now matches the "Fresh Ciphertext" preset (depth 1.5, base noise 2.4), including the CLI defaults. Entry 15 describes the FORS formula as the chance a target leaf was revealed by the s - 1 earlier signatures, writes the toy WOTS+ chain as F(c_k, k+1), highlights branches with the same FORS exposure formula as the readout, and labels the root bit-flip rate "rootFlip". Entry 18 checks the ultrametric inequality with exact integer valuations, rejects primes other than 2, 3 and 5, uses a p = 5 sample pair with distinct valuations, and its badges are EXACT ULTRAMETRIC, NUMERICAL MODEL, SCHEMATIC GEOMETRY and ARTISTIC COMPOSITION. Explicit 0 inputs now clamp to the lower bound instead of falling back to the default, math.js ranges match the sliders, hash links and CLI, the Entry 16 shader shell follows sigma up to 2.4, the Entry 18 bend is clamped to [-1, 1], the CLI result scope lists viewer-only display fields for Entries 09 and 11-18, and the math scope notes state the schematic differences between the shaders and the CPU models. The Lean header comment now names Entry 08 and the 26 audited theorems, and a Node test checks that the axiom audit covers all of them.
- **Entry 15 - SLH-DSA / SPHINCS+ Hypertree (`/slh-dsa-hypertree`, NIST FIPS 205):** 3D raymarched recursive stateless Merkle/XMSS hypertree with WOTS+ hash chains, FORS few-time signature reuse leakage visualization, deterministic CPU reference kernel (`slh-dsa-merkle`), exact uint32 Merkle auth-path invariant (`15-slh-dsa-merkle-auth`), and NIST FIPS 205 / NIST SP 800-208 citations.
- **Entry 16 - Falcon / FN-DSA Lattice Trapdoor (`/falcon-fndsa-lattice`, FIPS 206 in development; selected in NIST IR 8413):** 3D raymarched NTRU lattice trapdoor and discrete Gaussian concentric shells vs. skewed public basis parallelepiped leakage, deterministic CPU kernel (`falcon-ntru`), exact integer `f*G - g*F = q` determinant invariant (`16-falcon-ntru-det`), and NIST FIPS 206 / NIST IR 8413 citations.
- **Entry 17 - FHE Noise-Budget Cliff (`/fhe-noise-budget-cliff`, BFV / CKKS):** 3D raymarched homomorphic multiplicative depth vs. the decoding limit `Q/(2t)` and bootstrapping refresh, deterministic CPU kernel (`fhe-cliff`), cliff monotonicity invariant (`17-fhe-noise-cliff`), and NIST IR 8214C (Class S / Category S5) / NIST PEC FHE citations.
- **Entry 18 - Tropical Polytope and p-adic Tree (`/tropical-padic-tree`):** 3D raymarched tropical max-plus polyhedral ReLU ridges paired with a recursive `(p+1)`-valent ultrametric p-adic Bruhat-Tits tree (`p in {2, 3, 5}`), deterministic CPU kernel (`tropical-padic`), and exact strong triangle inequality invariant (`18-tropical-padic-ultrametric`).
- **State Replay and Sharing:** Lossless URL hash numbers, numeric controls that only commit edited values, multi-turn camera yaw wrapping, one shared viewer and CLI recipe contract across all 18 entries, and strict CLI parameter names. Covered by `work/test_state_replay.mjs` and `work/test_state_replay_browser.py`.
- **Result Agreement Between Viewers and the CLI:** Replaying an exported recipe now gives the same model result in the CLI for Entries 07, 09 and 11-18, including Entry 11 and 12 seeds, the Entry 12 high-degree and fraud modes, zero Entry 11 errors, an exact Entry 07 spectral norm and the measured Entry 13 walk mass. Entries 01-06, 08 and 10 run a separate diagnostic probe in the CLI; every result row states its `resultScope` and the viewer fields the CLI does not model, and the export button names that difference. Out-of-domain discrete inputs, conflicting seeds, invalid sweeps and unsupported command flags are rejected. Covered by `work/test_result_replay.mjs`.
- **Playback and Numeric Input:** Paused links keep their paused state and time-driven camera angle, a playing link opens paused on a reduced-motion device, Play resumes motion there, typed, pasted and scripted numeric entries give the same result, Escape reverts an edit, and paired numeric controls follow preset changes.
- **Review Fixes:** Clicking an inline readout to edit it now pre-fills the value the readout shows and applies the same parsing, limits and rejection messages as the paired numeric box, including the Entry 18 prime (2, 3 or 5), percent, radian and log-scaled zoom readouts. An Entry 12 fraud index outside N is rejected by the CLI and by recipe import when fraud is on and no fraud list is given, and the viewer normalizes such an index from an old link or after N shrinks, so every exported recipe replays. CLI `sweep --values` accepts at most 10,000 values, and `run --recipe`, `experiment run --recipe` and browser recipe import reject recipe files over 16,384 bytes before parsing. Every recipe size check counts UTF-8 bytes through one shared helper, so pasted recipes with multi-byte characters are measured in bytes, and the Custom Recipe Runner size messages say bytes. Entry 11 playback and the Step button stop when a run ends at LOCKED or 48 iterations, matching the CLI replay. Covered by `work/test_cli.mjs`, `work/replay_browser_checks.py`, `work/test_uov_mayo_quadric.mjs` and `work/test_v30_entries.mjs`. The research page, README and verification guide state that the research experiments and the Custom Recipe Runner cover Entries 01 through 14. `work/test_notebooks.mjs` checks that files shared by `notebooks/` and `site/notebooks/` are byte-identical. `work/test_offline_bundle_serve.py` compares the sitemap with the site page set instead of a fixed route count and runs from `work/test_browser_acceptance.py`, and `work/test_ci_python_coverage.mjs` checks that CI reaches every `work/test_*.py` file.
- **Directory Coverage:** The lineage map, directory preview card, citation title and metadata shells now cover all 18 entries, and `work/make_meta.py` regenerates every viewer shell.
- **Frozen Baselines Preserved:** 0-diff on `site/fractals/experiments/`, `site/research-data/`, root `paper.md`/`paper.bib`, `.github/workflows/`, and `work/frozen_baseline_manifest.sha256` (30/30).

## [2.7.1] - 2026-12-28

Released on `main` at `71ad9eabe6505813c8566317b97287a3daf5ad72`, tagged `v2.7.1`, deployed live (`v70` / `desync-v72`), and archived on Zenodo (Version DOI `10.5281/zenodo.25722441`). Post-release maintenance follow-up preserves keyboard focus on `/labs` Mode B quiz controls, synchronizes the archived `v2.7.1` DOI and release metadata, and aligns the `paper/joss/paper.md` static-cache privacy statement.

- **Scientific Workflow (P1-01, P1-02):** Replaced silent default substitution in `/learn/investigate/entry-08` with strict integer input validation, field-level `aria-invalid`/alert feedback, STALE banners, disabled exports/compare until valid, and a single validated snapshot. Preserved shared Entry 08 draft parameters (`beta`, `gamma`, `tau`, `steps`, `samples`, `seed`, and label) when switching between `MG-HERMITE-08-v2` and `MG-FROZEN-08-v1` on `/research` without mutating `lastRun` or adding `refinement`/`methodId` to legacy `1.1.0` recipes.
- **Reproducibility & Short Horizon (P2-01, P2-02, P3-02, P3-03):** Added additive `refinementStudy` (with replayable `r1`, `r2`, `r4` bundles, `sampleIndex: 0`, `diff12`, `diff24`, `ratio`, `ratioSuppressed`) to `#refine` notebook JSON exports. Distinguished first eligible transition step `L = tau - 1` from observed steps (`steps >= L + 1`), rendering available prehistory rows and dynamic horizon guidance when `steps <= L`. Labeled multi-sample refinement KPIs as `sample 0` and updated `#replay` CLI commands to extract and verify bundles directly from the downloaded `entry-08-investigation-notebook.json`.
- **Service Worker & Privacy (P2-03):** Restricted `site/sw.js` runtime Cache Storage writes strictly to allowlisted static paths and recognized asset versions (`v70` / `desync-v72`), preventing unrecognized paths or arbitrary query parameters from persisting in Cache Storage. Clarified zero application telemetry and zero persistent user data scope in `paper/joss/paper.md`.
- **Interactive Labs & Accessibility (P2-04, P2-08, P3-01):** Added explicit pass/fail prediction choices and per-frame expected vs. reconstructed output (`projectHonestReplayFrames`) to `/labs` honest LWE/HQC replay, fixed restored copy-link button label to `[ Copy #challenge= Seed Link ]`, and preserved keyboard focus across rerenders on `/learn/investigate/entry-08` and `/labs`.
- **JOSS Manuscript & Release Metadata (P2-05, P2-06, P2-07):** Added `harris2020array` and `meurer2017sympy` to `paper/joss/paper.bib`, removed duplicate `nist2024fips203`, fixed historical Lean theorem count wording in `paper/joss/paper.md` (18 principal theorems including 6 `FINDING-04-002` + 4 new `Hermite08`), and synced `README.md`, `CHANGELOG.md`, `HANDOFF.md`, `docs/ROADMAP.md`, and `CITATION.cff` with released `v2.7.0` (commit `655f85b`, Version DOI `10.5281/zenodo.25719661`). Single release stamp `2.7.1` / `v70` / `desync-v72`.

## [2.7.0] - 2026-12-28

Released on `main` at `655f85b662495ca959d46d5e906fad2ecb151b28`, tagged `v2.7.0`, deployed live (`v69` / `desync-v71`), and archived on Zenodo (Version DOI `10.5281/zenodo.25719661`).

- **Track 1 (Numerical & Lean 4):** Added Entry 08 Cubic Hermite DDE solver (`site/fractals/research/mackey-glass-v2.js`, `MG-HERMITE-08-v2`, `runnerVersion: "1.2.0"`) with fixed physical lag `D = (tau - 1) * H`, refinement `r in {1, 2, 4}`, constant prehistory `x(t) = x0` for `t <= 0`, integer-tagged ring buffer, and 60-digit Python `Decimal` cross-check (`work/check_dde08.py`). Added closed version/method dispatch preserving legacy `1.1.0` receipts byte-identically, "Copy as Hermite" UI control, paired Entry 08 A/B discrepancy view, and CLI `run-custom` + extended `verify-receipt`. Added `lean/FractalsProofs/Hermite08.lean` (4 universal integer-scaled theorems, `Init`-only, zero `sorry`, core axioms only) and synchronized exact Entry 08 Lean scope copy across `/verify` and `/research`.
- **Track 4 (Guided Investigation 02 & /labs Polish):** Added `/learn/investigate/entry-08` (`INV-08-002`, 4 stages `#history`, `#stages`, `#refine`, `#replay`, `samples=1` default, no-canvas tables, 3 progressive hints, in-memory notebook JSON/CSV export, paired Research A/B + CLI replay). Added `/labs` honest replay projection (`Predict round trip`, `Step`, `Reset`, `Compare with expected`), presentation-only classification quiz, and strict allowlisted `{mode, seed}` `#challenge=` sharing with 4096-byte cap and duplicate payload rejection.
- **Track 2 & 3 (G0 Audit & JOSS Staging):** Recorded 11/11 live `v2.6.0` production re-audit evidence in `docs/audits/v2.6.0-live.md` (marking `v2.6.0` deployed/untagged at `45b0222`). Staged updated JOSS manuscript at `paper/joss/paper.md` and `paper/joss/paper.bib` without touching frozen root `paper.md` or `paper.bib`. Added `work/test_v27_ascii.mjs` repo-wide ASCII/brand guard. Single preview stamp `2.7.0` / `v69` / `desync-v71`.

## [2.6.0] - 2026-12-28

Deployed live untagged at `45b0222a522749d275107f9947645450b97b6d29` (`v68` / `desync-v70`; verified 11/11 in `docs/audits/v2.6.0-live.md`).

### Fixed (Audit Remediation + v2.5.0 Carryover)

- Single-recipe sharing on /research: imported encodeRecipeToUrlParam, decodeRecipeFromUrlParam, and MAX_RECIPE_BYTES in site/fractals/research/custom-runner-ui.js, failed visibly on malformed links (preventing silent default execution), and added full copy-open-rerun E2E coverage.
- Draft vs. immutable lastRun separation: Export Recipe and Copy Share Link now always validate and serialize the current form draft; editing any parameter, label, timeout, preset, import, or kernel marks prior outputs STALE with an explicit run ID, disables stale downloads/chart exports, and cancels late worker messages.
- Entry 04 incomplete trajectory aggregation: separated worker completion, requested-depth completion, and SVD resolution in custom-runner-core.js, custom-runner-compare.js, and svd-lyapunov.js; primary boundHolds requires complete resolved rows at requested depth (null when 0 completed) and reports prefix diagnostics separately.
- Custom Entry 06 Picard membership: applied the full PSL(2, Z[i]) fundamental domain predicate (t > 0, |x| <= 0.5, |y| <= 0.5, r^2 >= 1, half-domain cut) matching frozen EXP-06, reported iterationExhausted separately, and exposed finalX, finalY, finalT in rows.
- Custom kernel math labels and method cards (runnerVersion 1.1.0, frozen v1.4.0 records unchanged): renamed Entry 02 as a real Henon companion exercise, removed Phi_2/supersingular labels from Entry 09 modular affine-graph walk, documented Entry 08 lag in samples ((tau - 1) * dt) and frozen-delay RK4 substages with a nonconstant-history test, and added a method card per custom kernel.
- CLI verify-receipt: when a wrapped {receipt, result} bundle is supplied, compares the canonical submitted result byte-for-byte against the canonical replay, prints separate receiptReplay and suppliedData outcomes, and fails with exit code 1 on any mutated row, count, or order.
- Entry 04 Lean proof scope unified across investigations-data.js, entry-04/index.html, research.html, verify.html, docs/investigations/entry-04/proof.md, and test_entry04_discovery.mjs while keeping FINDING-04-001 separate.
- Share payloads (recipe=, recipeA=&recipeB=, challenge=) moved to URL #hash fragments with legacy ?query read compatibility; site/sw.js caches canonical static pages without user parameters while preserving versioned asset query strings; privacy copy notes browser history and pasted links.
- Per-kernel chart specifications in custom-runner-compare.js define y-variable, unit, valid-row mask, and limitations, handling interrupted trajectories honestly.
- Mobile UX and 320px overflow: interior hub goal cards collapse into a native drawer, /research adds a sticky jump nav to published runs / Custom Recipe Runner / Compare Two Recipes, and /teach and /benchmarks wrap cleanly at 320px.
- v2.5.0 PQC Decryption Workbench carryover: fixed Honest LWE noise bound copy (18 -> 26), auto-opened #dwResearchDrawer on Verify Solution, passed nBits directly for out-of-order LWE ASCII reveal, removed unused lx and added Honest HQC BCH [15, 7] auto-correction subtitle, and recorded Zenodo v2.5.0 Version DOI 10.5281/zenodo.25661376.
- Synced release documentation and test counts in README.md, HANDOFF.md, CHANGELOG.md, and lean/FractalsProofs.lean header.
- Single preview stamp: 2.6.0 / ?v=68 / desync-v70 (releaseStatus preview).

## [2.5.0] - 2026-12-26

Released live on main (commit 3bcae6e, Zenodo Version DOI 10.5281/zenodo.25661376).

### Added

- Interactive PQC Decryption Workbench on /labs: Honest Toy ML-KEM / LWE step-through decryption with a modular number-line plot, noise injection, and FO re-encrypt check; Honest Toy HQC [15, 7] syndrome decoding with clickable 15-bit tiles.
- Three flawed-implementation recovery challenges with no secret key shown: Challenge 1 (zero-noise LWE, Gauss-Jordan pivot steps mod 3329), Challenge 2 (leaky decryption-failure oracle without the FO check, basis probes and the xr = 833 boundary), and Challenge 3 (HQC early-exit syndrome timing side-channel with a deterministic toy cycle-count chart).
- Pure deterministic core site/fractals/research/pqc-decrypt-core.js and UI site/labs-decrypt.js; shareable ?challenge= links carry custom plaintext only in Mode A, while Mode B links carry only { mode, seed } and pick the hidden word from a fixed 32-word list.
- Progressive disclosure for the workbench: pipeline, oracle log, and Custom Challenge Builder at Practitioner; matrices, noise bounds, and the canonical JSON + SHA-256 receipt at Research. Print-only cheat sheets hide the workbench.
- Unit tests work/test_v25_decrypt_workbench.mjs and browser acceptance work/test_v25_browser.py.
- Single stamp: 2.5.0 / ?v=67 / desync-v69.

## [2.4.1] - 2026-12-26

### Fixed

- L1: printing cheat sheets on /labs hides the hub opener and knowledge-level toggle bar.
- L2: clicking Generate vectors on /labs opens the enclosing drawer to show the JSON and SHA-256 receipt.
- L3: CLI verify-receipt checks the file size before reading and rejects oversized or unreadable files with exit code 2.
- Added regression checks for all three fixes. Single stamp: 2.4.1 / ?v=66 / desync-v68.

## [2.4.0] - 2026-12-25 (preview)

Preview on branch v2.4.0-hub-console (Draft PR; not merged, deployed, or tagged).

### Progressive-disclosure console layout (status pill, KPI cards, collapsible drawers)

- Plain-English "What this page does" opener and four goal cards (Explore, Learn, Audit & Practice, Reproduce & Verify) at the top of /, /learn/pqc, /labs, /research, /verify, and /findings.
- Knowledge level toggle (Intuitive | Practitioner | Research) on every hub, driven by ?level= with zero storage. site/doc-level.js now loads on /, /learn/pqc, /findings, /research, /teach, /labs, /verify, and /benchmarks, and ?level= travels with ?theme= on hub links.
- Surface density follows the level through native <details class="advanced-drawer"> drawers toggled by el.open: Intuitive keeps status pills, the Safe/Flaw toggle, and the live visual up front with sliders, checklists, and tables one click away; Practitioner opens sliders, metrics, and auditor checklists; Research also opens Lean 4 tables, SHA-256 receipts, and formal references. Existing controls are moved into drawers, never duplicated.
- At-a-glance status pills and KPI chips with the (Toy) guardrail, for example "Spec-Compliant (Toy)" and "Flaw Active (Toy)", plus a visible "Reduced-parameter toy model" line in all three modes.
- Guided Next Step trail at the bottom of each hub: /learn/pqc -> /labs -> /research -> /verify -> /.
- Booth Mode (/learn/pqc#demo) takes precedence over html[data-level]: hub console chrome and drawer summaries are hidden and drawers stay open, so the demo canvas stays above the fold.
- The / console is injected by app.js only on the directory route, so the 14 synced viewer index shells change only by the ?v=65 stamp. The 14 WebGL2 viewers and the frozen baseline are untouched.
- Single stamp: 2.4.0 / ?v=65 / desync-v67, releaseStatus preview.

## [2.3.0] - 2026-12-25 (preview)

Preview on branch v2.3.0-pqc-audit-prep-kit (Draft PR; not merged, deployed, or tagged).

### v2.2.0 polish, CLI verify-receipt, offline bundle checksums

- L1: the inline [data-recipe-link] href on /learn/pqc now follows the live slider and flaw state, the same as the Share and Copy Handoff Snippet buttons.
- L2: Lab 1 and Lab 4 Engineer proof lines separate clicking Inject Known Flaw on /learn/pqc from opening the live ?recipe= link on /research to verify the Entry 07 or Entry 13 SHA-256 receipt.
- L3: the Hybrid Wire-Budget bar adds "(in MTU band)" for values from 1,200 B to 1,460 B, and keeps "(over MTU)" above 1,460 B.
- New CLI command node cli/fractals-cli.mjs verify-receipt <receipt.json> (alias --verify-receipt) re-runs the embedded recipe with the deterministic Custom Recipe Runner core and compares recipeHash, resultHash, recipeId, and kernel byte-for-byte. Exit 0 on match, 1 on mismatch, 2 on invalid schema. The downloaded receipt JSON now embeds its recipe so it can be re-run.
- work/build_offline_bundle.py writes SHA256SUMS.txt and AIRGAPPED-README.txt beside offline-bundle.zip, and puts AIRGAPPED-README.txt inside the zip, with the sha256sum -c SHA256SUMS.txt check and the python3 -m http.server launch command.

### /research Custom Recipe Runner upgrades

- Compare Two Recipes mode from ?recipeA=...&recipeB=...: both recipes use the same size and validation guards as ?recipe=, run deterministically, and show side-by-side summaries with deltas (B minus A), including Delta Recovery, Delta Max Residual, and Delta Stretch Ratio, plus a Copy Diff Link button with Copied! feedback.
- "Explain what just happened" takeaway after each run, one sentence built from the actual numeric output and adapted to ?level= (intuitive, practitioner, research). /research loads doc-level.js.
- Export SVG and Export PNG buttons for the run chart. Exports are clean and unwatermarked by default. The opt-in "Include receipt stamp in bottom margin" checkbox is unchecked by default; only when checked does the export stamp recipeId, the short resultHash, and fractals.desync.us in the bottom margin.

### /verify and /learn/pqc

- /verify Trust-Boundary Card, "What Formal Verification Proves vs. What It Doesn't": switchable Lean 4 theorems gf2_syndrome_linear and uov_oil_vanishes beside the modeled code, flagging Proved (exact algebraic invariant) vs. Outside the proof (constant-time execution, memory safety, PRNG entropy, float32 rendering).
- /learn/pqc Labs 1, 2, and 3 gain a Constant-Time vs. Leaky Execution Trace Overlay, labeled as a deterministic toy timing model.
- /learn/pqc "Known PQC Failure Classes" table maps each failure class to its lab tab, entry, and Lean 4 theorem.
- /learn/pqc inline <details> term cards: Voronoi cell, syndrome, implicit rejection, Jacobian, Oil subspace, Barrett reduction.
- Booth Mode hides these additions so the lab canvas stays above the fold.

### /labs PQC Audit Prep Kit

- Printable 1-page code-review cheat sheets for ML-KEM (FIPS 203), ML-DSA (FIPS 204), SLH-DSA (FIPS 205), and HQC, with print buttons and @media print layout.
- Five "Spot the PQC Bug" PR-review diff cards (ML-KEM Compress_d float rounding, ML-DSA skipped rejection loop, HQC early-exit syndrome loop, SIDH torsion exposure, UOV non-invertible mixing) linked to live ?recipe= or #demo-labN reproductions, each with a collapsible instructor key.
- Client-side Wycheproof-style boundary vector generator (ML-KEM q/2 rounding edges and out-of-range coefficients, ML-DSA norm boundary edges, HQC threshold error-weight edges, UOV rank-deficient mixing edges) with deterministic SHA-256 receipts, framed as complementary to NIST ACVP, not a replacement for official ACVP validation.
- Tests: work/test_v23_audit_prep.mjs (static and unit) and work/test_v23_browser.py (browser, run from work/test_browser_acceptance.py).

- Single stamp 2.3.0 / ?v=64 / desync-v66 (releaseStatus preview).

## [2.2.0] - 2026-12-25 (preview)

Preview on branch v2.2.0-pqc-handoff-and-levels (Draft PR; not merged, deployed, or tagged).

### Knowledge levels and Predict-Before-Run on /learn/pqc

- Knowledge-level toggle (Intuitive | Practitioner | Research) driven by ?level= and data-level on <html>, default practitioner. Level copy for all 5 PQC Failure Labs follows the v2.2.0 copy matrix and is shown or hidden with pure CSS. New site/doc-level.js (zero storage, precached by sw.js) sets aria-pressed, updates the URL with history.replaceState while keeping ?theme= and the hash, and carries ?level= alongside ?theme= on internal hub links.
- Each lab card has a 1-click Predict-Before-Run check with instant inline feedback. It never disables lab controls.

### Admin-engineer handoff on /learn/pqc

- 3-line Hybrid Rollout strip above the lab tabs: blend key exchange first (X25519 + ML-KEM-768, HQC as code-based backup), then signatures (Ed25519/ECDSA + ML-DSA-65, UOV/MAYO as research backup), and why SIDH shows hybrid combiners and crypto-agility are required.
- Hybrid Wire-Budget and MTU bar comparing Classical, Hybrid, and Pure PQC byte sizes for public key, ciphertext/signature, and a 3-cert TLS chain model (3 x (public key + signature); KEM rows show public key + ciphertext). ECDSA P-256 uses the 64 B raw public key and 64 B raw signature. A shaded band marks the ~1,200-1,460 B single-packet MTU line.
- Each Auditor's Checklist gains an Admin gate line, an Engineer proof line, and a Copy Handoff Snippet button that copies a plain-ASCII Markdown block (Failure Mode, Admin Gate, Engineer Proof with the live ?recipe= link or #demo-lab2, Hybrid Rollback) with the same Copied! feedback as the share button.
- Booth Mode (/learn/pqc#demo) hides the new extras so the lab canvas stays above the fold.
- Tests: work/test_v22_pqc_handoff.mjs (static and unit) and work/test_v22_pqc_browser.py (browser, run from work/test_browser_acceptance.py).

- Single stamp 2.2.0 / ?v=63 / desync-v65 (releaseStatus preview).

## [2.1.1] - 2026-12-25 (preview)

Preview on branch v2.1.1-audit-fixes (Draft PR; not merged, deployed, or tagged).

### External audit fixes

- H1: work/frozen_baseline_manifest.sha256 updates only the .github/workflows/ci.yml digest to match the CI timeout bump from 15 to 20 minutes (commit 4f6bd0c). work/test_v16_svd_hardening.mjs gates ci.yml by that digest; its supplementary git diff against 728ff73 no longer lists ci.yml, and its ASCII scan skips binary assets such as paper/figure1-overview.png.