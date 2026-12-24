# Experiment Method Card and Reference Dataset Specification

Specification for how v1.4 research experiments are described, evidenced, plotted, and archived. It is grounded in Sections 4, 5.2, and 6 of the v1.4.0 implementation plan, with forward-compatibility notes from the v1.4 to v2.0 roadmap.

Companion documents: [EXPERIMENTS.md](EXPERIMENTS.md) (engine, schema, hashes, CLI, drawer, and `/research` reference), [ARCHITECTURE.md](ARCHITECTURE.md), [VERIFICATION.md](VERIFICATION.md), and [ROADMAP.md](ROADMAP.md).

Current status: the engine (Packet P1, frozen after H6 on `v1.4-instrumentation`) and the first production research experiment `EXP-07-001` (Entry 07, LWE Lattice Horizon, Packet P2) are `IMPLEMENTED`. The remaining 13 research experiments (`EXP-01-001` .. `EXP-06-001`, `EXP-08-001` .. `EXP-14-001`) remain strictly `NOT_IMPLEMENTED` in `site/fractals/experiments/registry.js`.

All text is plain ASCII.

## 1. Method card: required fields

Each experiment gets a compact method page under `/research` or an expandable detail card. The eight required fields (implementation plan, Section 6):

| # | Field | Required content |
|---|---|---|
| 1 | What is being measured? | Exact question, variables, and domain |
| 2 | Model equation and scope | Model equation; scope tags (exact algebra, numerical model, schematic geometry, artistic composition); known theorem versus conjecture |
| 3 | Independent baseline and reference | Independent reference algorithm; the reference must not import the production computation it validates |
| 4 | Recipe and stopping rule | Recipe, deterministic seed, sample or iteration budget, and stopping rule |
| 5 | Result plot or table | Units, uncertainty, and raw data link; no illustrative or fabricated data in measured result panels |
| 6 | Controls and limitations | Negative controls, limitations, convergence, and unresolved results |
| 7 | Artifacts and provenance | Download artifact, notebook or script, exact commit-pinned source, citation, and issue-report link |
| 8 | Reproduce this experiment | CLI command that works from a documented clean checkout |

Until an experiment is implemented, fields 5, 7 (artifacts), and 8 have no content, and the card must show `NOT_IMPLEMENTED` rather than a placeholder result.

Each experiment adapter must also declare its ID, formula, parameter ranges, reference, output schema, positive controls, negative controls, and acceptance assertions (implementation plan, Section 4). Numerical tolerance suggestions are starting proposals and must be justified from error and precision behavior, not a global epsilon.

## 2. Evidence manifest contract

Proposed `/research/manifest.json`, or one generated per experiment (implementation plan, Section 5.2). No manifest file exists in this build.

Required content:

- Deployed SHA, source and algorithm versions, experiment IDs, equation and model scope, input domain, oracle version, fixture hash, declared completeness, run status, reproducibility verdict, maximum residual if meaningful, statistical method and trial count, reference link, and artifact hashes.
- Build stamp and CI report from the actual run only. No hardcoded `PASS`, and no claim of source pinning from a fallback `main`. Missing metadata is shown explicitly and the citation is marked unpinned.
- CI evidence and visitor-run evidence are displayed separately.
- Release version and DOI are kept separate from mutable experiment revisions. A release may cite the concept DOI until an exact version archive is minted; once known, the version DOI is supplied through an explicit mapping without modifying archived bytes.

Contract rules for this repository:

| Rule | Requirement |
|---|---|
| Stable IDs | `EXP-01-001` .. `EXP-14-001`, one per directory entry, matching the entry number and slug in `site/fractals/registry.js`. `EXP-00-SMOKE` is an engine fixture and never a research dataset |
| Commit pinning | Every artifact and source link names a full commit SHA. Links to a branch name are not acceptable provenance |
| Checksums | SHA-256 for every recipe (`recipeHash`), deterministic result (`resultHash`, computed over the versioned scientific payload `scientificHashPayload` with `hashSchemaVersion` 1), fixture, and external artifact. Reproducibility is conditional on the same implementation and PRNG version for deterministic completed computations; hash integrity detects corruption or inconsistency and is not cryptographic authenticity. See [EXPERIMENTS.md](EXPERIMENTS.md) Section 5 for the canonical JSON rules |
| Report integrity | A report is evidence only after `verifyExperimentReportIntegrity` passes: matching `recipeHash` and `resultHash`, consistent sample counts, valid unique sample identities, `PASS` only for complete runs of implemented experiments, `NOT_IMPLEMENTED` only with zero samples, and experiment-specific invariants. The CLI enforces this in `experiment validate` and before `experiment export` |
| Status honesty of inputs | Recipes cannot request unimplemented behavior: `adaptive.enabled: true` is rejected with `ADAPTIVE_NOT_IMPLEMENTED`, and unknown parameters are rejected |
| Budgets | Each entry's `defaultBudget` is its operational ceiling; imported recipes may lower but not raise it without explicit authorized configuration, and dedicated per-field hard limits always apply |
| License | Dual license alignment: code under MIT (`LICENSE`); content, prose, method card text, and figures under CC BY 4.0 (`LICENSE-CONTENT`). Each dataset records which license applies |
| Algorithm versioning | Version any algorithm change that alters mathematical semantics. Record the algorithm version and reference version in the manifest |
| Recipe migration | Preserve old recipes, or migrate them explicitly with a versioned converter and tests. Never silently reinterpret a v1.3 viewer recipe as an experiment recipe |
| No giant blobs | Keep a small reviewed reference dataset per entry, plus a reference notebook that regenerates it. Large sweeps go in separate datasets or releases with manifest, license, checksum, and exact provenance, not committed generated blobs |
| Status honesty | `NOT_IMPLEMENTED`, `INCOMPLETE`, `UNSUPPORTED`, and `INCONCLUSIVE` are recorded as such. Cancellation or a missing reference is never counted as success |

Runtime provenance available from the engine (B10): each report carries `recipeHash`, `resultHash`, and a separate `manifest` object with execution facts: `engineVersion`, `experimentImplementationVersion`, `commit`, `dirty`, `build`, `assetVersion`, `releaseStatus`, `backend`, `precision`, `executionMode`, `prngVersion`, `hashSchemaVersion`, `cancelled`, `incompleteReason` (`cancelled`, `timeout`, `resource_limit`, or `interrupted`, never conflating every `INCOMPLETE` report with `cancelled`), `commitSource`, `provenanceTrust` (`authoritative`, `self-reported`, or `unknown`), `authoritative`, plus `startedAt`, `finishedAt`, `elapsedMs`, nullable `runId`, and separate caller `annotations`. Caller-supplied fallback `commit`/`dirty` values are explicitly labeled `self-reported` (`authoritative: false`). CLI runs record the real full git commit SHA and dirty state; browser runs record `commit`, `assetVersion`, `releaseStatus`, and `build` from `/build-meta.json` (a committed, unstamped checkout carries the placeholder `stamped-at-deploy`). Since B12, `work/stamp_build_meta.mjs` enforces manifest version, DOI, and commit agreement for both automatic `--version-doi manifest` lookup and explicit `--version-doi <doi>` overrides.

## 3. Plotting, reporting, and uncertainty rules

- Axes carry clear units and labels, and uncertainty is shown.
- No missing residual is clamped to a fake tiny positive value. Missing, failed, or non-finite values are shown as missing with a reason.
- Log axes reject or annotate zero and nonpositive values.
- P29 censored timing values (below the frame-clock resolution) are excluded or visibly indicated. The LaTeX exporter prints them as `\textless{} timer res`.
- LaTeX and PGFPlots text is escaped once.
- Numeric heatmaps display the value or reference difference in defined units and mark non-comparable pixels and NaN. A 2D RGB pixel difference is visual, not a mathematical residual.
- Confidence intervals: use Wilson or exact binomial intervals only for justified independent Bernoulli trials. Dependent or correlated trials need appropriate block or cluster methods.
- Zero failures: report the one-sided upper confidence bound (about 3/N at 95 percent for zero independent failures), never a zero true probability.
- Tolerances: compare with componentwise `atol + rtol * |ref|`, report the maximum normalized ratio and the worst offender, and never compare huge relative errors near zero without an absolute tolerance.
- Separate finite-size effects, estimator error, and numerical rounding. Report multiple-comparison and selection caveats for broad exploratory searches.
- Analytic identities, exact arithmetic, numerical regression, and empirical hypotheses each have their own pass criteria. A null research finding is not a test failure.
- Negative controls must run through the same production acceptance path as a legitimate baseline, not a separate mock verifier.
- Exact field arithmetic reports exact residuals; it never reports a floating-point residual such as about 1e-16.

Evidence taxonomy from the roadmap (Section 2.1), kept separate from run status: `IDENTITY`, `EXACT_INSTANCE`, `CERTIFIED_ENCLOSURE`, `NUMERICAL_REFERENCE`, `EMPIRICAL_ESTIMATE`, `SCHEMATIC`, and `UNRESOLVED` / `UNSUPPORTED` / `INVALID`.

## 4. Forward compatibility with v1.5 to v2.0

- The schema accepts and preserves optional `extensions`, `adaptive`, and `manifest` slots on recipes and reports for v1.5+ work (exact algebra, adaptive sweeps, resumable run manifests). `adaptive.enabled: true` is rejected with `ADAPTIVE_NOT_IMPLEMENTED` until adaptive execution exists. Note that `recipe.extensions` is included in the canonical normalized recipe, so modifying it changes `recipeHash`, derived sample seeds, PRNG outputs, and `resultHash`; top-level `report.extensions` is outside `SCIENTIFIC_HASH_FIELDS` and does not change `resultHash`.
- `hashSchemaVersion` identifies the scientific hash payload layout. Any change to which fields are hashed must bump it, and old reports must remain verifiable under their recorded version or be migrated explicitly.
- The roadmap (Section 2.1) keeps IDs and schema migration explicit: preserve v1.3 recipe import and v1.4 experiment IDs, or provide tested migrations. Do not rely on object serialization order, implicit float coercion, or a mutable URL as identity.
- Exact values use canonical decimal integers, reduced rational numerator and denominator, finite-field basis and irreducible polynomial IDs, and normalized projective representatives with an explicit isomorphism convention.
- Hash the canonical recipe, model, policy, and data separately. Raw outputs stay separate from machine-dependent timing metadata and creation time.
- Before v1.5 work begins, the roadmap requires one model contract and one minimal verified experiment for each ID `EXP-01-001` through `EXP-14-001`, as the baseline for later changes.

## 5. Reference index of the 14 planned experiments

All 14 research experiments (`EXP-01-001` through `EXP-14-001`) plus the deterministic smoke fixture (`EXP-00-SMOKE`) are `IMPLEMENTED` and verified with bit-exact CLI == Chromium == WebKit `resultHash` parity and independent Python provenance cross-checks (`work/py_recipe_provenance.py`). Zero transcendental `Math.*` calls are used in any experiment module (only IEEE-754 `+`, `-`, `*`, `/`, `Math.sqrt`, `Math.abs`, `Math.fround`, and `BigInt` exact arithmetic); in particular, `EXP-02-001` evaluates complex `atanh` via a deterministic fixed-order algebraic/rational/series algorithm cross-checked against BigInt `2^80` fixed-point and Python `cmath.atanh`.

| ID | Entry | Slug | Scope tag (registry) | Planned packet | Status |
|---|---|---|---|---|---|
| `EXP-01-001` | 01 Twin-Spiral Kleinian Column | `twin-spiral-kleinian-column` | `limit-set-geometry` | P2 | `IMPLEMENTED` |
| `EXP-02-001` | 02 Henon-Atanh Bifolium Totem | `henon-atanh-bifolium-totem` | `orbit-dynamics` | P2 | `IMPLEMENTED` |
| `EXP-03-001` | 03 3D Mandelbox Cathedral | `mandelbox-cathedral` | `escape-time-distance` | P2 | `IMPLEMENTED` |
| `EXP-04-001` | 04 4D Quaternion Julia | `quaternion-julia-4d` | `escape-time-distance` | P2 | `IMPLEMENTED` |
| `EXP-05-001` | 05 Apollonian Crystal Tunnel | `apollonian-crystal-tunnel` | `sphere-inversion-geometry` | P4 | `IMPLEMENTED` |
| `EXP-06-001` | 06 Hyperbolic H3 Modular Honeycomb | `hyperbolic-modular-honeycomb` | `modular-group-geometry` | P4 | `IMPLEMENTED` |
| `EXP-07-001` | 07 LWE Lattice Horizon | `lwe-lattice-horizon` | `lattice-decoding` | P2 | `IMPLEMENTED` |
| `EXP-08-001` | 08 Delay-Differential Silk Attractor | `delay-differential-silk-attractor` | `delay-embedding-dynamics` | P4 | `IMPLEMENTED` |
| `EXP-09-001` | 09 Supersingular Isogeny Expander | `supersingular-isogeny-expander` | `isogeny-graph` | P3 | `IMPLEMENTED` |
| `EXP-10-001` | 10 Fricke-Vogt / KKT Quasicrystal Cavity | `fricke-vogt-quasicrystal-cavity` | `trace-map-surface` | P2 | `IMPLEMENTED` |
| `EXP-11-001` | 11 HQC / Quasi-Cyclic Syndrome Decoding | `hqc-syndrome-decoding` | `syndrome-decoding` | P3 | `IMPLEMENTED` |
| `EXP-12-001` | 12 ZK-STARK / FRI Polynomial Folding | `fri-polynomial-folding` | `polynomial-folding` | P2 | `IMPLEMENTED` |
| `EXP-13-001` | 13 Genus-2 / Superspecial Richelot Isogenies and Humbert Slice | `genus2-richelot-humbert` | `genus2-isogeny-graph` | P3 | `IMPLEMENTED` |
| `EXP-14-001` | 14 Multivariate Quadratic Trapdoor (UOV / MAYO) | `multivariate-quadric-trapdoor` | `multivariate-quadric` | P3 | `IMPLEMENTED` |

Questions below are quoted from the implementation plan where Section 4 states a "Question". Where it does not, the question is phrased from the experiment title and marked "(phrased from title)". Scope tags are the registry values. References and negative controls are the planned ones from Sections 4 and 5 of the plan.

### EXP-01-001: Limit-set deformation and dimension convergence (Mobius word equivalence)

- Status: `IMPLEMENTED` (P2, `site/fractals/experiments/entries/exp01_kleinian.js`). Exact BigInt `SL(2, Z[i])` / `PSL(2, Z[i])` Mobius word ground truth vs IEEE-754 Float64 and Float32 (`Math.fround`) matrix multiplication; verified by `work/test_exp01_kleinian.mjs` and `work/test_exp01_cross_check.py`.
- Question: how does a specified family's numerical dimension estimate change under deformation? The current hybrid shader is not automatically an exact group limit set.
- Scope tag: `limit-set-geometry`.
- Planned independent reference: independent Python complex / mpmath reference for generator action, determinant and projective normalization, composition inverse, and fixed points; known elementary fixtures (finite orbit dimension 0, straight line about 1, filled grid about 2).
- Negative controls: wrong inverse or denominator, omitted inverse exclusion, viewport cropping.

### EXP-02-001: Bifurcation and stability atlas (Complex branch-cut discontinuity)

- Status: `IMPLEMENTED` (P2, `site/fractals/experiments/entries/exp02_henon_atanh.js`). Zero-transcendental algebraic/series complex `atanh` (using only `+, -, *, /, Math.sqrt, Math.abs`) plus independent BigInt `2^80` fixed-point reference and Python `cmath.atanh` cross-check (`work/test_exp02_cross_check.py`) distinguishing intrinsic principal-branch discontinuities on `(-inf, -1]` and `[1, +inf)` from Float64/Float32 precision artifacts.
- Question: which dynamical regimes occur in actual recurrence and which are branch/sampling artifacts?
- Scope tag: `orbit-dynamics`.
- Planned independent reference: independent high-precision complex evaluation and finite differences away from cuts; analytic `g = 0` fixture reducing to `-z^2 + c`; stable fixed point `c = 0`, `z0 = 0`.
- Negative controls: incorrect derivative mutation, missed branch masking, branch-cut approach and near `beta * z = +/-1` cases.

### EXP-03-001: Distance-estimator boundary sensitivity (Mandelbox DE reliability atlas)

- Status: `IMPLEMENTED` (P2, `site/fractals/experiments/entries/exp03_mandelbox.js`). Compares raw and fudge-factored Float64/Float32 sphere-tracing distance estimators against an independent refined Float64 finite-iteration ray comparison at two resolutions (`h` and `h/2`) with explicit `RayStatus` taxonomy (`HIT`, `NO_HIT_DETECTED`, `UNRESOLVED`, `STEP_BUDGET_EXHAUSTED`, `NONFINITE`) and origin classification (explicitly a refined Float64 finite-iteration ray comparison, not high-precision ground truth or a rigorous interval enclosure); verified by `work/test_exp03_mandelbox.mjs` and `work/test_exp03_cross_check.py` (including independent 60-digit `decimal.Decimal` boundary orbit checks).
- Question (phrased from title): how sensitive is the Mandelbox distance estimator and its derivative near fold boundaries, across Float32, Float64, and high-precision references?
- Scope tag: `escape-time-distance`.
- Planned independent reference: independently coded Float64 / 60-digit `decimal.Decimal` component functions with analytic single-fold fixtures; the refined Float64 finite-iteration ray comparison is not high-precision ground truth or an exact distance-to-fractal oracle.
- Negative controls: mutated twist sign or radius branch.

### EXP-04-001: Full real Jacobian versus scalar derivative bound (Quaternion Julia)

- Status: `IMPLEMENTED` (P2, `site/fractals/experiments/entries/exp04_quat_julia.js`). Propagates the exact 4x4 real Jacobian `J_{n+1} = (L(q_n) + R(q_n)) J_n` vs the scalar derivative bound `d_{n+1} = 2 |q_n| d_n`, computes true 4x4 singular values via zero-transcendental symmetric `J^T J` Jacobi eigenvalues (cross-checked against NumPy `np.linalg.svd`) alongside `columnStretchRatio`, exposes scalar DE fallback explicitly, labels directional Jacobian DE as a heuristic (not guaranteed conservative), and uses a decoupled refined Float64 finite-iteration ray comparison at two resolutions (`h` and `h/2`) with explicit `RayStatus` taxonomy (`work/test_exp04_quat_julia.mjs`, `work/test_exp04_cross_check.py`, including 60-digit `decimal.Decimal` boundary orbit checks).
- Question (phrased from title): how does the propagated full real 4x4 Jacobian compare with the existing scalar derivative bound and DE proxy?
- Scope tag: `escape-time-distance`.
- Planned independent reference: independent Python quaternion / matrix implementation with SVD and central differences; literature reference Hart, Sandin, Kauffman, Ray Tracing Deterministic 3-D Fractals (1989).
- Negative controls: chain-rule mutation replacing `qh + hq` by `2qh`, which must fail on a noncommuting fixture.

### EXP-05-001: Exact oriented sphere packing curvature enumeration (Inversive packing invariant drift)

- Status: `IMPLEMENTED` (P4, `site/fractals/experiments/entries/exp05_apollonian.js`). Compares exact BigInt 3D Soddy-Gossett bend identities `(sum b_i)^2 = 3 * sum b_i^2` and exact replacement involutions `b_k' = (sum_{j!=k} b_j) - b_k` against finite-precision IEEE-754 Float64 and Float32 (`Math.fround`) geometric 3D dual-sphere inversions, measuring curvature and tangency invariant drift across non-backtracking inversion depth; verified by `work/test_exp05_apollonian.mjs` and `work/test_exp05_cross_check.py`. Exact BigInt identities govern the curvature ground truth, while geometric Float64/Float32 inversions model finite-precision viewer approximations.
- Question (phrased from title): what exact curvature counts and configuration multiplicities does the 3D oriented sphere packing produce under bounded enumeration?
- Scope tag: `sphere-inversion-geometry`.
- Planned independent reference: independent exact arithmetic checking the Soddy-Gossett relation, replacement involution, and signed tangency; independent small-depth enumeration. Literature reference Kontorovich (2017).
- Negative controls: wrong 2D Descartes formula mutation, dropped enclosing sphere.

### EXP-06-001: Exact Picard actions, orbit growth and cusp stability (PSL(2, Z[i]) group action)

- Status: `IMPLEMENTED` (P4, `site/fractals/experiments/entries/exp06_picard_h3.js`). Compares exact BigInt `SL(2, Z[i])` / `PSL(2, Z[i])` matrix composition (`det = 1`, conjugated relator `W * R * W^-1 = +-I`) and exact BigInt rational Poincare upper-half-space action / fundamental-domain membership (`|x|<=1/2, |y|<=1/2, x^2+y^2+t^2>=1`) against sequential IEEE-754 Float64 and Float32 (`Math.fround`) group actions to map modular drift and boundary misclassification; verified by `work/test_exp06_picard_h3.mjs` and `work/test_exp06_cross_check.py`.
- Question (phrased from title): how do exact Picard group actions behave in orbit growth, isometry residual, and cusp sensitivity?
- Scope tag: `modular-group-geometry`.
- Planned independent reference: independent exact Gaussian integer composition (Python / Sage), determinant exactly 1, `M` / `-M` equivalence, and high-precision hyperbolic distance comparison.
- Negative controls: wrong complex conjugation or sign mutation.

### EXP-07-001: Basis quality versus exact and approximate CVP decoding

- Status: `IMPLEMENTED` (Packet P2, `site/fractals/experiments/entries/exp07_lwe.js`, version `1.0.0`).
- **1. What is being measured:** Paired decoding accuracy, exact closest-vector (CVP) suboptimality, and IEEE-754 Float64 vs exact BigInt rational numerical disagreement across 4 decoders on controlled low-dimensional integer lattices (`dim in {2, 3, 4}`, `skew in 0..24`, `sigma in [0, 2]` on the strict 6-decimal grid with step `1e-6`, `baseLattice in {"cubic", "sheared"}`, `noiseDistribution in {"gaussian", "uniform"}`). Explicitly separates all 3 failure categories: (a) `plantedFail` (recovered lattice point != planted point), (b) `cvpFail` (`||y - v_hat||^2 > ||y - v_cvp||^2` in exact rational arithmetic), and (c) `f64Disagree` (`cpu-f64` output != `cpu-exact` output, classified with diagnostic reason codes `SINGULAR_F64_INVERSION`, `GRAM_SCHMIDT_BREAKDOWN`, `REDUCTION_ITERATION_LIMIT`, `NONINTEGER_OUTPUT`, `UNSAFE_INTEGER_OUTPUT`, `DIFFERENT_LATTICE_POINT`, or `NONE`). Each decoder also records an independent Float64 computational status (`roundingF64ExecutionStatus`, `babaiF64ExecutionStatus`, `reducedBabaiF64ExecutionStatus`: `NONE`, `SINGULAR_F64_INVERSION`, `GRAM_SCHMIDT_BREAKDOWN`, `REDUCTION_ITERATION_LIMIT`, `NONINTEGER_OUTPUT`, or `UNSAFE_INTEGER_OUTPUT`), so a Float64 pipeline failure such as `REDUCTION_ITERATION_LIMIT` is preserved even when the decoded vector happens to equal the `cpu-exact` result; `*F64Disagree` / `*F64Reason` report only whether the output disagrees. Summaries tally `f64ExecutionStatusCounts` separately from `f64ReasonCounts` per cell and in `pooledDescriptive`. Exact arithmetic (`cpu-exact` BigInt rationals) governs all ground-truth lattice algebra, decoding, and distance comparisons, while Float64 (`cpu-f64`) is reported separately as a numerical diagnostic alongside Float64 summary projections (`kappaF`, `reducedKappaF`, `orthogonalityDefect`, distances, and approximation ratios). Summaries separate **stratified per-cell statistics** (`summary.stratified` indexed by `(dim, skew, sigma, baseLattice, noiseDistribution)`, reporting per-cell Wilson 95% confidence intervals, condition-number and approx-ratio distributions, Voronoi tie tallies, and directional paired discordance `n00, n01, n10, n11` with `pairedFailureRateDiff = (n10 - n01) / n`) from **descriptive pooled tallies** (`summary.pooledDescriptive`, explicitly non-inferential with no pooled Wilson CIs across heterogeneous conditions).
- **2. Model equation and scope:** Integer unimodular basis change `B = B_0 * U` with `U in GL_d(Z)`, `|det(U)| = 1`, and true ambient-noise LWE / Bounded Distance Decoding target `y = B * z + e` where `e in Q^d` is exact rational noise. Noise model metadata (`noiseStdDev`, `noiseSupport`) is reported per sample and per cell: `"gaussian"` uses a bounded sum-of-12 discrete uniforms Irwin-Hall approximation (mean 0, exact `noiseStdDev = sigma * sqrt(1 - 1/1048576)`, exact support `[-3069*sigma/512, +3069*sigma/512]`); `"uniform"` uses discrete uniform steps in `(-sigma, sigma)` (exact `noiseStdDev = sigma * sqrt((1 - 1/4194304)/3)`, exact support `[-2047*sigma/2048, +2047*sigma/2048]`). `sigma` enforces a strict 6-decimal grid contract (validation is strict and canonical: `k = Math.round(sigma * 1e6)` must be a safe integer and `sigma` must be exactly equal to `k / 1e6`, so `0.15` and `0.000001` are accepted while `0.0000005`, `1e-16`, `0.1500000000000001`, and `0.1 + 0.2` are rejected at recipe validation and in `ratFromDecimal`, eliminating silent quantization and JS-vs-Python rounding mismatches). Paired decoders on identical `(B, y)`: (1) basis-coordinate rounding `round(B^-1 y)` (round half toward `+Infinity`), (2) Babai nearest-plane on `B`, (3) Babai nearest-plane after exact Gauss (2D) or exact LLL (`delta = 3/4`, `d >= 3`) reduction, and (4) proven-complete bounded exact CVP sphere enumeration on the reduced basis (lexicographic tie-break, exact squared-distance comparison, exact `cvpTieCount`). Per-sample Voronoi fields `plantedIsCvpOptimal`, `cvpTieCount`, and `cvpUnique` cleanly separate strict Voronoi-cell boundary crossings (`plantedIsCvpOptimal === false`) from exact Voronoi-boundary ties (`plantedIsCvpOptimal === true` with `cvpTieCount > 1`). Scope tags: `EXACT ALGEBRA` (`cpu-exact`), `NUMERICAL MODEL` (`cpu-f64`). Entry 07 shader notes: the cubic fast path is used only when `uSigma == 0.0 && uSkew == 0.0`, with second-nearest distance `LAT_A * sqrt(max(0, |f|^2 + 1 - 2 * max(f)))`; the 27-neighbor GPU nearest-site search is a local nearest-site approximation, distinct from the CPU exact CVP solvers in `EXP-07-001`. Alignment with Entry 07 visual shader: both the live WebGL2 shader (`site/fractals/lwe-lattice-horizon/lwe.js`) and `EXP-07-001` use true ambient-noise LWE `y = B * z + e` (the shader uses a continuous real `det(B) = 1` shear in `R^3` with bounded float32 hashed error for interactive 3D raymarching, while `EXP-07-001` uses exact integer unimodular shears `U in GL_d(Z)` and exact rational noise `e in Q^d`). Low-dimensional controlled decoding research only; makes no claim to attack ML-KEM or infer production cryptographic security.
- **3. Independent baseline and reference:** Two distinct verification layers are enforced: (a) **algorithmically independent CVP optimality oracle over `B_0`** (`decodeCvpOracleB0`: componentwise exact nearest-integer with lexicographic tie-break for `B_0 = I`, and exhaustive Cauchy-Schwarz coordinate box enumeration `|z_i - c_i| <= R * ||(B_0^-1)_{i,:}||_2` for non-cubic `B_0`) verifies global optimality and `tieCount` on every sample (`invariants.allCvpOracleOptimal`, distinct from the self-referential distance consistency check `invariants.allCvpDistancesConsistent`); and (b) **cross-language reproduction** in `work/test_exp07_cross_check.py` re-implements SplitMix64/PCG32, exact unimodular shear generation, Gauss-Jordan determinant/inverse, Frobenius condition number, 2D Gauss and 3D/4D LLL (`delta = 3/4`) reduction, rounding/Babai/reduced-Babai, bounded exact CVP sphere enumeration, the independent `B_0` oracle, stratified per-cell Wilson 95% CIs, and directional paired discordance from first principles in Python stdlib `fractions.Fraction` plus paired `numpy` float64 diagnostics without importing any JavaScript code. Verified: 99 samples across 5 recipes (2D Gauss reference, 3D LLL sheared, 4D LLL sheared + `B_0` oracle, 3D uniform + near-zero `sigma = 0.000001`, max `skew = 24` Float64 breakdown) plus 2D/3D/4D exact Voronoi ties, 5474 independent Python+NumPy assertions passing.
- **4. Recipe and stopping rule:** Default reviewed recipe `work/fixtures/exp07-reference-recipe.json`: `backend: "cpu-exact"`, `precision: "exact"`, `seed: 12345`, `replicates: 4`, `sweep: [{name: "skew", values: [0, 1, 2, 4]}, {name: "sigma", values: [0, 0.15, 0.35]}]`, `parameters: {dim: 2, noiseDistribution: "gaussian", plantedBound: 3, baseLattice: "cubic"}` (48 samples across 12 stratified cells; preflight limit 20,000 samples, `maxWallMs: 120000`). Deterministic stopping rule: complete all 48 paired samples or terminate `INCOMPLETE` on abort/deadline.
- **5. Verified reference result (48 samples, 12 stratified cells, default recipe):** `status: PASS`, `recipeHash: fcdfd6af9c756b79145a749eb22280ce2cc52bc31574a033ee254c9a34c2f109`, `resultHash: 34a2e782dc022437036c96e4e2cd6aa3452f22f47a57d6be7743ee0778b1746a` (browser Web Worker == Node CLI bit-for-bit). `kappa_F` range `[2, 2207]`, `reducedKappaF` range `[2, 2]`. Descriptive pooled tallies (`pooledDescriptive.decoders`, non-inferential): rounding `plantedFail: 18/48`, `cvpFail: 15/48`; Babai `plantedFail: 18/48`, `cvpFail: 15/48`; reduced-Babai `plantedFail: 8/48`, `cvpFail: 0/48`; exact CVP `plantedFail: 8/48`, `cvpFail: 0/48` (all 8 planted failures have `plantedIsCvpOptimal === false`, confirming strict Voronoi-cell boundary crossings rather than boundary ties; per-cell Wilson 95% CIs and directional paired discordance are reported in `summary.stratified`). On the controlled max-skew recipe (`skew: [16, 24]`), `anyF64VsExact > 0` isolates Category (c) Float64 numerical disagreement with explicit reason codes while `cpu-exact` remains exact.
- **6. Controls and limitations:** Positive controls: `sigma = 0` exact recovery across all 4 decoders (`approxRatio: null` when `cvpDist = 0`), near-zero `sigma = 0.000001`, exact `kappa_F(I_d) = d`, classic upper-triangular skew fixture where Babai strictly beats basis-coordinate rounding, exact 2D/3D/4D Voronoi tie fixtures `y = (1/2, ..., 1/2)` on `Z^d` (`cvpTieCount = 2^d`, `cvpUnique = false`), and independent `B_0` oracle verification across 2D/3D/4D cubic and sheared lattices. Negative controls / fault injection and oracle mutation tests in `work/test_exp07_lwe.mjs`: 4 explicit CVP sphere-search mutation tests caught by the `B_0` oracle (premature termination, one-sided interval, `>=` pruning comparator on ties, suboptimal internally consistent candidate), tampered failure count, tampered `kappaF`, forged sample seed, tampered stratified Wilson CI, tampered directional paired discordance `n10`, off-grid 6-decimal `sigma` (`0.0000001`, `0.0000005`), out-of-range `dim`/`skew`, unknown sweep axis, and excessive workload rejection. Limitations: bounded to `dim in 2..4` and exact rational noise; not a high-dimensional cryptographic benchmark.
- **7. Artifacts and provenance:** Source `site/fractals/experiments/entries/exp07_lwe.js`, fixture `work/fixtures/exp07-reference-recipe.json`, Node tests `work/test_exp07_lwe.mjs`, Python/NumPy cross-check `work/test_exp07_cross_check.py`. Reports export as JSON, RFC 4180 CRLF CSV, and LaTeX + PGFPlots (`kappaF`) from CLI, Entry 07's `[ experiment ]` drawer, and `/research`.
- **8. Reproduce this experiment:**
  ```bash
  node cli/fractals-cli.mjs experiment run --recipe work/fixtures/exp07-reference-recipe.json --out exp07-report.json
  node cli/fractals-cli.mjs experiment validate exp07-report.json
  node cli/fractals-cli.mjs experiment export exp07-report.json --format tex --out exp07-report.tex
  node work/test_exp07_lwe.mjs
  python3 work/test_exp07_cross_check.py
  ```

### EXP-08-001: Delay history and numerical convergence (Delay-Differential Silk Attractor)

- Status: `IMPLEMENTED` (P4, `site/fractals/experiments/entries/exp08_dde_silk.js`). Evaluates numerical bifurcation reproducibility of the algebraic-rational Mackey-Glass DDE (`beta=0.2, gamma=0.1, n=10`, exact positive equilibrium `x*=1`, linear Hopf threshold `tau_c ~ 4.708`) under coarse Forward Euler and coarse RK4 step-size discretization compared against a refined RK4 reference integrator (`dtRef = 0.05`, explicitly a high-resolution numerical reference comparison rather than a rigorous enclosure); verified by `work/test_exp08_dde_silk.mjs` and `work/test_exp08_cross_check.py`.
- Question (phrased from title): how do delay history handling and step refinement affect numerical convergence of the delay-differential model?
- Scope tag: `delay-embedding-dynamics`.
- Planned independent reference: independent Python DDE solver (version documented) at increased precision and resolution; analytic constant or linear fixtures. Literature reference Breda et al. on Lyapunov exponents of delay equations.
- Negative controls: mutated delay index or history interpolation.

### EXP-09-001: Weighted spectral and random-walk atlas

- Status: `IMPLEMENTED` (Packet P3, `site/fractals/experiments/entries/exp09_isogeny.js`, version `1.0.0`).
- **1. What is being measured:** Exact supersingular 2-isogeny graph structure `G_2(F_{p^2})`, Eichler-Deuring mass formula, exact automorphism-weighted stationary law `pi(j)`, exact `t`-step Markov mixing (`tvAutExact`, `tvUnifExact`, `l2PiExact`), empirical Monte Carlo walk mixing (`empTvAut`, `empTvUnif`), and symmetric spectral gap `1 - lambda*` versus the Ramanujan bound `2*sqrt(2)/3` for primes `p = 3 (mod 4)` in `[11, 503]` and walk horizons `walkSteps in [1, 32]`. Separates exact rational arithmetic (`cpu-exact`) from Float64 diagnostics (`cpu-f64`), recording independent `f64WalkExecutionStatus` (`OK`, `NONFINITE_VALUE`, `MASS_DRIFT`, `REVERSIBILITY_DRIFT`) and `f64SpectralExecutionStatus` (`OK`, `JACOBI_ITERATION_LIMIT`, `NONFINITE_EIGENVALUE`, `RESIDUAL_EXCEEDED`) independently of `f64WalkDisagrees` / `f64WalkDisagreeReason`. Summaries separate **stratified per-cell statistics** (`summary.stratified` indexed by `(prime, walkSteps, startMode, tvThreshold, empiricalWalks)` with per-cell Wilson 95% confidence intervals and directional paired discordance `autVsUnifThreshold` and `exactVsEmpThreshold`) from **descriptive pooled tallies** (`summary.pooledDescriptive`, explicitly non-inferential with no pooled Wilson CIs).
- **2. Model equation and scope:** Exact `BigInt` finite-field arithmetic over `F_{p^2} = F_p[i]/(i^2 + 1)` for `p = 3 (mod 4)`. Vertices are supersingular `j`-invariants with exact count `floor(p/12) + (p%4==3 ? 1 : 0) + (p%3==2 ? 1 : 0)`, built via BFS from `j = 1728 mod p` using the classical modular polynomial `Phi_2(X, Y) = 0` with Vieta verification and exact multiplicity. Automorphism weights `w(j) = 1 / |Aut(E_j)/{+-1}|` (`1/3` at `j = 0`, `1/2` at `j = 1728`, `1` otherwise) satisfy the exact Eichler-Deuring mass formula `sum_j w(j) = (p - 1)/12` and exact rational detailed balance `pi_u P_{u,v} = pi_v P_{v,u}` for `P = A / 3`. Similarity-transformed symmetric matrix `S_{u,v} = sqrt(pi_u) P_{u,v} / sqrt(pi_v)` is diagonalized via cyclic Jacobi rotations and checked against `lambda* <= 2*sqrt(2)/3` and the exact Cauchy-Schwarz mixing bound `TV_aut(t) <= 0.5 * (2*sqrt(2)/3)^t * sqrt(1/pi(start) - 1)`. `tvThreshold` enforces the strict canonical 6-decimal grid (`k = Math.round(x * 1e6); Number.isSafeInteger(k) && x === k / 1e6`). Scope tags: `EXACT ALGEBRA` (`cpu-exact`), `NUMERICAL MODEL` (`cpu-f64`).
- **3. Independent baseline and reference:** Two independent verification layers: (a) **algorithmically independent in-engine oracles** with zero `Phi_2` circularity: (i) Hasse invariant `H_p(lambda) = sum_{k=0}^{(p-1)/2} C((p-1)/2, k)^2 lambda^k = 0` in Legendre form `y^2 = x(x-1)(x-lambda)` mapped via `j(lambda) = 256 (lambda^2 - lambda + 1)^3 / (lambda^2 (lambda - 1)^2)` independently enumerates all supersingular vertices (`invariants.allHasseOracleMatch`); and (ii) Velu's explicit 2-isogeny formulas on short Weierstrass curves `E_j / <(r, 0)>` independently verify all 3 outgoing neighbors with exact multiplicity (`invariants.allVeluOracleMatch`); and (b) **cross-language reproduction** in `work/test_exp09_cross_check.py` independently re-implements `F_{p^2}`, Hasse invariant, Velu 2-isogenies, `Phi_2` cross-check, `fractions.Fraction` mass/reversibility/`P^t`, NumPy `eigvalsh`, and stratified Wilson 95% CIs / directional paired discordance across 6 primes `[11, 19, 43, 47, 83, 131]` (both `p = 11 mod 12` and `p = 7 mod 12`).
- **4. Recipe and stopping rule:** Default reviewed recipe `work/fixtures/exp09-reference-recipe.json`: `backend: "cpu-exact"`, `precision: "exact"`, `seed: 12345`, `replicates: 4`, `sweep: [{name: "prime", values: [47, 83, 131]}, {name: "walkSteps", values: [2, 4, 8]}]`, `parameters: {startMode: "uniform", tvThreshold: 0.15, empiricalWalks: 64}` (36 samples across 9 stratified cells).
- **5. Verified reference result (36 samples, 9 stratified cells, default recipe):** `status: PASS`, `recipeHash: 2695f8d006215c7a7cfb558afd39f07ef6e5f116ef663f1f1805d5f81c088ae2`, `resultHash: 97d254d069700dc66a275bed69fb77a6eb5885af363681a2e017a7451da7d042` (browser Web Worker == Node CLI bit-for-bit). `|V| = 5, 8, 12`; `lambda* = 0.7696, 0.8745, 0.9253 <= 0.9428` (`minRamanujanMargin = 0.0175`); `maxEigenResidual = 9.52e-15`, `maxOrthoResidual = 5.79e-15`, `maxF64TvDiff = 1.11e-16`, `maxF64CoordProbResidual = 1.11e-16`, `allJacobiConverged: true` (exact rational TV threshold comparison against canonical 6-decimal `tvThreshold`). Descriptive pooled tallies: `autWithinThresholdCount: 9/36`, `unifWithinThresholdCount: 3/36`, `empWithinThresholdCount: 9/36`, `empBeatsUnifCount: 24/36`, `f64WalkDisagreeCount: 0`.
- **6. Controls and limitations:** Positive controls: `p = 11 mod 12` (both `j = 0` and `j = 1728` exceptional), `p = 7 mod 12` (`p = 19, 43`, only `j = 1728` exceptional), tiny `p = 11` (`|V| = 2`), `startMode: "exceptional"`. Negative controls / adversarial mutation tests in `work/test_exp09_isogeny.mjs`: (a) corrupted `Phi_2` edge multiplicity caught by Velu oracle, (b) forced uniform stationary weights breaking detailed balance on exceptional vertices, (c) dropped supersingular vertex caught by Hasse oracle, (d) injected Ramanujan violation caught by `evaluateExp09Status`, plus N03 independent `MASS_DRIFT` / `JACOBI_ITERATION_LIMIT` tests, B24 off-grid `tvThreshold` rejections, non-prime and `p = 1 mod 4` rejections, tampered sample/summary integrity rejection, and workload budget rejection. Limitations: bounded to `p <= 503` for fast exact `BigInt` + dense Jacobi spectral computation; not a cryptanalytic benchmark against large-prime isogeny schemes.
- **7. Artifacts and provenance:** Source `site/fractals/experiments/entries/exp09_isogeny.js`, fixture `work/fixtures/exp09-reference-recipe.json`, Node tests `work/test_exp09_isogeny.mjs`, Python/NumPy cross-check `work/test_exp09_cross_check.py`. Reports export as JSON, RFC 4180 CRLF CSV, and LaTeX + PGFPlots from CLI, Entry 09's `[ experiment ]` drawer, and `/research`.
- **8. Reproduce this experiment:**
  ```bash
  node cli/fractals-cli.mjs experiment run --recipe work/fixtures/exp09-reference-recipe.json --out exp09-report.json
  node cli/fractals-cli.mjs experiment validate exp09-report.json
  node cli/fractals-cli.mjs experiment export exp09-report.json --format tex --out exp09-report.tex
  node work/test_exp09_isogeny.mjs
  python3 work/test_exp09_cross_check.py
  ```

### EXP-10-001: Independent Fibonacci spectral approximants and trace convergence (Fricke-Vogt Surface)

- Status: `IMPLEMENTED` (P2, `site/fractals/experiments/entries/exp10_fricke_vogt.js`). Verifies exact BigInt rational Fricke-Vogt invariant `I(x,y,z) = x^2 + y^2 + z^2 - x*y*z - 2 = lambda^2 + 2` conservation and exact equality between trace-map iterates and independently computed `2x2` rational transfer-matrix products over the Fibonacci substitution word `W_7` (length 21), comparing exact periodic-approximant spectral membership `|Tr(M_7(E))| <= 2` against finite-time IEEE-754 Float64 and Float32 trace-map escape classifications and invariant drift; verified by `work/test_exp10_fricke_vogt.mjs` and `work/test_exp10_cross_check.py`.
- Question (phrased from title): do independent Fibonacci spectral approximants and trace computations agree on finite band edges as the order grows?
- Scope tag: `trace-map-surface`.
- Planned independent reference: high-precision transfer matrices and independent NumPy eigenvalue / band-edge fixtures; free spectrum `[-2, 2]` for `V = 0`. Literature references Damanik / Gorodetski.
- Negative controls: reversed word convention, wrong factor of two, mismatched boundary condition.

### EXP-11-001: Controlled decoding-failure distributions

- Status: `IMPLEMENTED` (Packet P3, `site/fractals/experiments/entries/exp11_hqc.js`, version `1.0.0`).
- **1. What is being measured:** Paired syndrome decoding outcomes (`plantedFail`, `mlFail`, `syndromeFail`) and independent decoder execution status (`gallagerExecutionStatus`, `bpExecutionStatus`) across exact integer Gallager bit-flipping, Float64 normalized min-sum belief propagation (BP), and an algorithmically independent exact bounded-weight ML syndrome oracle on rate-1/2 quasi-cyclic `GF(2)` codes `H = [rot(h) | I_n]` (`n in [9, 25]`, `errorWeight in [1, 4]`, odd `hWeight in [3, 7]`). Separates stratified per-cell statistics (`summary.stratified` with per-cell Wilson 95% CIs and directional paired discordance `gallagerVsBp`, `gallagerVsMl`, `bpVsMl` for both `mlFail` and `plantedFail`) from descriptive-only `summary.pooledDescriptive` counts.
- **2. Model equation and scope:** Exact `BigInt` bit-vector `GF(2)` arithmetic for `H = [rot(h) | I_n]` of size `n x 2n` in `F_2[X]/(X^n - 1)`, planted error `e in GF(2)^{2n}` of exact Hamming weight `w`, and exact syndrome `s = H e^T mod 2` (cross-verified row-by-row). Gallager bit-flipping maximizes exact integer syndrome-weight reduction `2*upc(v) - deg(v) > 0`. Normalized min-sum BP uses real syndrome signs `(-1)^{s_c}` with strict canonical 6-decimal `bpAlpha` and `llrScale`, preserving `bpExecutionStatus` (`OK`, `MAX_ITERATIONS`, `NONFINITE_LLR`, `SYNDROME_MISMATCH`) independently of `bpOutputDisagreesWithMl`. Scope tags: `EXACT ALGEBRA` (`cpu-exact`), `NUMERICAL MODEL` (Float64 BP diagnostics). Controlled toy-parameter research only; makes no claim to attack NIST HQC parameter sets.
- **3. Independent baseline and reference:** Two independent layers: (a) algorithmically independent exact bounded-weight ML syndrome oracle (`decodeBoundedMlOracle`) exhaustively enumerating all column combinations of weight `<= w` with exact `mlTieCount`, `mlUnique`, and `plantedIsMlOptimal`; and (b) first-principles Python cross-check in `work/test_exp11_cross_check.py` independently reconstructing SplitMix64/PCG32, `H = [rot(h) | I_n]`, `itertools.combinations` ML oracle, Gallager bit-flipping, stratified Wilson 95% CIs, and directional paired discordance.
- **4. Recipe and stopping rule:** Default reviewed recipe `work/fixtures/exp11-reference-recipe.json`: `backend: "cpu-exact"`, `precision: "exact"`, `seed: 12345`, `replicates: 4`, `sweep: [{name: "n", values: [13, 19]}, {name: "errorWeight", values: [1, 2, 3]}]`, `parameters: {hWeight: 5, bpAlpha: 0.75, llrScale: 2, maxIter: 24}` (24 samples across 6 stratified cells).
- **5. Verified reference result (24 samples, 6 stratified cells, default recipe):** `status: PASS`, `recipeHash: a28949df17ad39a106eb23782b62741137cf35886abdbb76aa18d4fc8fbe1c5c`, `resultHash: 756119bcd00c6825324a0c136eab3916c2af14e7a7e001a10fc9e53b2edd499d` (browser Web Worker == Node CLI bit-for-bit). Descriptive pooled tallies: Gallager `plantedFail: 3/24`, `mlFail: 2/24`, `syndromeFail: 0/24` (clean syndrome, suboptimal weight); min-sum BP `plantedFail: 3/24`, `mlFail: 3/24`, `syndromeFail: 3/24` (`MAX_ITERATIONS: 3`); exact ML `plantedFail: 1/24`, `mlFail: 0/24` (`mlTieSampleCount: 1`).
- **6. Controls and limitations:** Positive controls: clean low-weight recovery, exact row-by-row syndrome parity, exact ML optimality bound `weight >= minWeightFound` for all syndrome-valid outputs. Negative controls / adversarial mutation tests in `work/test_exp11_hqc.mjs`: (a) zeroing/skipping column 0 in ML oracle, (b) corrupting a circulant column in `rot(h)`, (c) flipping a bit in target syndrome, (d) tampering with ML optimality summary invariant, plus N03 independent `MAX_ITERATIONS` with matching output, B24 strict 6-decimal `bpAlpha`/`llrScale` rejections, even `hWeight` rejection, and workload budget rejection.
- **7. Artifacts and provenance:** Source `site/fractals/experiments/entries/exp11_hqc.js`, fixture `work/fixtures/exp11-reference-recipe.json`, Node tests `work/test_exp11_hqc.mjs`, Python cross-check `work/test_exp11_cross_check.py`.
- **8. Reproduce this experiment:**
  ```bash
  node cli/fractals-cli.mjs experiment run --recipe work/fixtures/exp11-reference-recipe.json --out exp11-report.json
  node cli/fractals-cli.mjs experiment validate exp11-report.json
  node cli/fractals-cli.mjs experiment export exp11-report.json --format tex --out exp11-report.tex
  node work/test_exp11_hqc.mjs
  python3 work/test_exp11_cross_check.py
  ```

### EXP-12-001: Exact finite-field folds and RS proximity

- Status: `IMPLEMENTED` (Packet P2, `site/fractals/experiments/entries/exp12_fri.js`, version `1.0.0`).
- **1. What is being measured:** Exact finite-field `F_p` Reed-Solomon FRI 2-to-1 butterfly folding, terminal constant-layer verification, low-degree membership, and single-query (`Q = 1`) vs multi-query (`Q = queryCount`) proximity rejection rates across valid codewords (`corruptionCount = 0`), sparse point-corrupted vectors, and high-degree (`deg >= d`) perturbations. Explicitly contrasts with Entry 12's WebGL2 viewer, which evaluates the exact algebraic folding identity over complex roots of unity in `C` numerically using approximate IEEE-754 complex arithmetic for 3D visual intuition, whereas `EXP-12-001` executes exact `BigInt` modular arithmetic over a 2-adic prime field `F_p`. Separates stratified per-cell statistics (`summary.stratified` with per-cell Wilson 95% CIs and directional paired discordance `singleQueryVsMultiQuery` and `exactDegreeVsMultiQuery`) from descriptive-only `summary.pooledDescriptive` counts.
- **2. Model equation and scope:** Multiplicative 2-adic subgroup `D_0 = {1, omega, ..., omega^{N-1}}` in `F_p^*` (`p = 65537` default, `N in {16, 32, 64, 128}`, `N | (p - 1)`, blowup `rateDenom in {4, 8}`, degree bound `d = N / rateDenom`, `R = log2(d)` rounds). Exact `F_p` butterfly fold `f_{r+1}(x^2) = (f_r(x) + f_r(-x))/2 + beta_r * (f_r(x) - f_r(-x))/(2x) mod p`. Uses reproducible simulated random challenges (PRNG, not Fiat-Shamir) and computes the exact rational conditional first-fold query acceptance/rejection probabilities `((H - M) / H)^Q` and `1 - ((H - M) / H)^Q` for `M = firstFoldMismatchCount` out of `H = N/2` coset pairs (explicitly distinct from theoretical worst-case FRI proximity soundness across all rounds), compared against Float64 `conditionalAcceptanceF64` with `f64BoundExecutionStatus` preserved independently of `f64BoundDisagrees`. Full Cartesian sweep validation enforces `domainSize | (prime - 1)`, `corruptionCount < domainSize`, and explicit `mode: "high-degree"` (`corruptionCount = 0`). Corrupted vectors landing on an alternate valid RS codeword (`distance >= d_min = N - d + 1`) are recorded as observed outcomes (`landedOnAlternateCodeword`), not invariant failures. Scope tags: `EXACT ALGEBRA` (`cpu-exact`), `NUMERICAL MODEL` (Float64 bound diagnostic).
- **3. Independent baseline and reference:** Two independent layers: (a) algorithmically independent in-engine oracles: (i) **coefficient-domain polynomial folding** `c_{r+1}[j] = c_r[2j] + beta_r * c_r[2j+1] mod p` evaluated via Horner's method on `D_r` (zero butterfly `2x` division), verified bit-exact against evaluation-domain butterfly folding (`allCoeffOracleMatch`), and (ii) **exact inverse DFT** over `F_p` independently recovering all `N` coefficients to verify `deg < d` (`allInverseNttConsistent`); and (b) first-principles Python cross-check in `work/test_exp12_cross_check.py` independently verifying primitive root order, coefficient vs butterfly folding, inverse DFT, query rejections, `fractions.Fraction` soundness bounds, and stratified Wilson 95% CIs across `p = 65537` and `p = 257`.
- **4. Recipe and stopping rule:** Default reviewed recipe `work/fixtures/exp12-reference-recipe.json`: `backend: "cpu-exact"`, `precision: "exact"`, `seed: 12345`, `replicates: 4`, `sweep: [{name: "domainSize", values: [32, 64]}, {name: "corruptionCount", values: [0, 4, 12]}]`, `parameters: {prime: 65537, rateDenom: 4, queryCount: 4, mode: "point-corrupt"}` (24 samples across 6 stratified cells).
- **5. Verified reference result (24 samples, 6 stratified cells, default recipe):** `status: PASS`, `recipeHash: 776890ae63d2491ce54d6bdd05d527c2efd66f3eb12886a627d9ef40c427da3e`, `resultHash: 54ac12410d5044c3f98ac35637dcee3e75144b47d6ab6fd477b904ee670cb105` (browser Web Worker == Node CLI bit-for-bit). Zero false rejects on valid codewords (`k = 0`). Descriptive pooled tallies: `singleQueryRejectCount: 6/24`, `multiQueryRejectCount: 13/24`, `exactDegreeRejectCount: 16/24`, `f64BoundDisagreeCount: 0`.
- **6. Controls and limitations:** Positive controls: `k = 0` valid RS codewords accepted by all verifiers, `p = 257` and `mode: "high-degree"` secondary recipe. Negative controls / adversarial mutation tests in `work/test_exp12_fri.mjs`: (a) omitting `x^{-1}` in butterfly `2x` denominator caught by coefficient oracle, (b) single-point leaf corruption caught by inverse DFT and terminal constant check, (c) order-`N/2` fake root rejected by primitive root order check, (d) tampered summary invariant returning `FAIL`, plus N03 `OUT_OF_UNIT_INTERVAL` / `NONFINITE_VALUE` checks and strict prime / power-of-2 / rateDenom rejections.
- **7. Artifacts and provenance:** Source `site/fractals/experiments/entries/exp12_fri.js`, fixture `work/fixtures/exp12-reference-recipe.json`, Node tests `work/test_exp12_fri.mjs`, Python cross-check `work/test_exp12_cross_check.py`.
- **8. Reproduce this experiment:**
  ```bash
  node cli/fractals-cli.mjs experiment run --recipe work/fixtures/exp12-reference-recipe.json --out exp12-report.json
  node cli/fractals-cli.mjs experiment validate exp12-report.json
  node cli/fractals-cli.mjs experiment export exp12-report.json --format tex --out exp12-report.tex
  node work/test_exp12_fri.mjs
  python3 work/test_exp12_cross_check.py
  ```

### EXP-13-001: Exact small-graph topology and decomposable-locus probability flow

- Status: `IMPLEMENTED` (Packet P3, `site/fractals/experiments/entries/exp13_richelot.js`, version `1.0.0`).
- **1. What is being measured:** Exact `F_{p^2}` superspecial genus-2 Richelot `(2,2)`-isogeny partition structure (all 15 unordered partitions of the 6 Weierstrass points), exact Humbert split-Jacobian (`H_1: E_1 x E_2`) detection via vanishing Richelot determinant `delta == 0`, Cartier-Manin superspeciality preservation `M_p(C') == 0`, and absorbing Humbert-hitting rates comparing paired `uniform15` vs `nonBacktracking14` walks across primes `p in {11, 19, 23, 31, 47, 59, 71}` and horizons `walkSteps in [1, 12]`. Explicitly contrasts with Entry 13's WebGL2 viewer, whose translucent Humbert membrane is a schematic 3D embedding rather than a Euclidean realization of the genus-2 moduli space. Separates stratified per-cell statistics (`summary.stratified` with per-cell Wilson 95% CIs and directional paired discordance `uniformVsNonBacktracking` and `step1VsWalk`) from descriptive-only `summary.pooledDescriptive` counts.
- **2. Model equation and scope:** Exact `BigInt` arithmetic over `F_{p^2} = F_p[i]/(i^2 + 1)` (`p = 3 mod 4`). Seed superspecial curves (`y^2 = x^6 + 1`, `y^2 = x^5 - x`, `y^2 = x^5 + 1`) are verified algebraically via exact Cartier-Manin matrix `M_p(f) = 0` from `f(x)^{(p-1)/2}`. Each of the 15 `(2,2)`-partitions `{G_1, G_2, G_3}` computes `delta = det([G_1, G_2, G_3])`; `delta == 0` lands on `H_1`, while `delta != 0` yields smooth codomain `y^2 = H_1 H_2 H_3` with `H_k = delta^{-1}(G'_{k+1} G_{k+2} - G_{k+1} G'_{k+2})`. `splitThreshold` enforces strict canonical 6-decimal validation and is wired into exact BigInt comparison `BigInt(seedSplitCount) * 1000000n >= thresholdInt * 15n` (`seedExceedsThreshold`, reported as a deterministic per-`(prime, seedCurve)` quantity without a replicate Wilson 95% CI). Non-backtracking walks strictly enforce mandatory filtering on every step >= 2 via a transition certificate that independently verifies Richelot duality back to the source curve, requiring `matchCount === 1`, `filtered.length === 14`, and completed-walk invariant `dualPartitionMatchCount === nonBacktrackingStepsTaken - 1` (handling degree-1 linear factors with point at infinity `INF`) without silent fallback. Split branches (`delta == 0`, elliptic products `E_1 x E_2`) explicitly record `"N/A"` for dual-Richelot structural consistency and codomain superspeciality, counted separately (`verifiedSmoothBranchCount` vs `naSplitBranchCount`). Float64 probability diagnostic preserves `f64ProbExecutionStatus` independently of `f64ProbDisagrees`. Scope tags: `EXACT ALGEBRA` (`cpu-exact`), `NUMERICAL MODEL` (Float64 diagnostic).
- **3. Independent baseline and reference:** Two independent layers: (a) in-engine verification: (i) **algorithmically independent exact `F_{p^2}` Gaussian elimination linear-dependence oracle** on `{G_1, G_2, G_3}` independently confirming `rank < 3` iff `delta == 0` (`allLinDepOracleMatch`), and (ii) **exact algebraic round-trip consistency check `Phi_hat(Phi(C))`** verifying that applying Richelot to `{H_1, H_2, H_3}` recovers `C`'s exact 6 Weierstrass points while preserving `M_p(C') == 0` (`allDualRoundTripMatch`, `allCodomainsSuperspecial`); and (b) first-principles Python cross-check in `work/test_exp13_cross_check.py` independently verifying `F_{p^2}`, Cartier-Manin, all 15 partitions, dual round-trips, and stratified Wilson 95% CIs across `p in {11, 19, 23, 31}`.
- **4. Recipe and stopping rule:** Default reviewed recipe `work/fixtures/exp13-reference-recipe.json`: `backend: "cpu-exact"`, `precision: "exact"`, `seed: 12345`, `replicates: 4`, `sweep: [{name: "prime", values: [11, 19, 23]}, {name: "walkSteps", values: [1, 3, 6]}]`, `parameters: {splitThreshold: 0.25}` (36 samples across 9 stratified cells).
- **5. Verified reference result (36 samples, 9 stratified cells, default recipe):** `status: PASS`, `recipeHash: f16b4a9175ae91da094c447f6bd1e965229a0594c62ffad3e352692c063be564`, `resultHash: 13ae96237e645b9cf1b4cb20f707e29f7a310999538c2d6dbc9e60e3d4c248d5` (browser Web Worker == Node CLI bit-for-bit). Seed split counts: `p=11: 4/15`, `p=19: 0/15` (splits reached at multi-step neighbors), `p=23: 4/15`. Descriptive pooled tallies: `uniformStep1HitCount: 9/36`, `uniformHitCount: 11/36`, `nonBacktrackingHitCount: 14/36`, `f64ProbDisagreeCount: 0`.
- **6. Controls and limitations:** Positive controls: `p = 11, 19, 23, 31` covering all 3 superspecial seed families. Negative controls / adversarial mutation tests in `work/test_exp13_richelot.mjs`: (a) corrupted dual quadratic `H_3` rejected by dual round-trip oracle, (b) linear-dependence oracle confirming `rank < 3` on Humbert splits, (c) ordinary curve `y^2 = x^6 + x + 1` over `F_{11^2}` rejected by Cartier-Manin `M_p != 0`, (d) tampered partition-count invariant returning `FAIL`, plus N03 `OUT_OF_UNIT_INTERVAL` / `NONFINITE_VALUE` checks and B24 strict 6-decimal `splitThreshold` / prime rejections.
- **7. Artifacts and provenance:** Source `site/fractals/experiments/entries/exp13_richelot.js`, fixture `work/fixtures/exp13-reference-recipe.json`, Node tests `work/test_exp13_richelot.mjs`, Python cross-check `work/test_exp13_cross_check.py`.
- **8. Reproduce this experiment:**
  ```bash
  node cli/fractals-cli.mjs experiment run --recipe work/fixtures/exp13-reference-recipe.json --out exp13-report.json
  node cli/fractals-cli.mjs experiment validate exp13-report.json
  node cli/fractals-cli.mjs experiment export exp13-report.json --format tex --out exp13-report.tex
  node work/test_exp13_richelot.mjs
  python3 work/test_exp13_cross_check.py
  ```

### EXP-14-001: Finite-field Oil-system rank and solvability (UOV and MAYO)

- Status: `IMPLEMENTED` (Packet P3, `site/fractals/experiments/entries/exp14_uov_mayo.js`, version `1.0.0`).
- **1. What is being measured:** Exact finite-field `F_q` (`q in {17, 31, 61, 127}`) UOV (`v=5, o=4, m=4, k=1`) and MAYO (`v=5, o=2, m=4, k=2`) trapdoor signing rank, solvability, vinegar-retry recovery, oil-subspace vanishing `U^T P_i U = 0`, and real-slice `U_R^T P_{R,i} U_R = 0` exact-rational vs Float64 Frobenius residual. Explicitly contrasts with Entry 14's WebGL2 viewer, which renders a real-valued `R^3 / R^4` slice of `U^T P_i U = 0` rather than finite-field `F_q` signing. Separates stratified per-cell statistics (`summary.stratified` with per-cell Wilson 95% CIs and directional paired discordance `firstTryVsRetry` and `unwhippedVsWhipped`) from descriptive-only `summary.pooledDescriptive` counts.
- **2. Model equation and scope:** Exact `BigInt` modular arithmetic over odd primes `q in {17, 31, 61, 127}`. Secret central forms `F_i` have strictly vanishing Oil-Oil block `M_OO = 0`; secret invertible twist `T in GL_n(F_q)` hides the oil basis `U = T^{-1}[0; I_o]` inside public forms `P_i = T^T F_i T`. In UOV (`k=1, o=m`), fixing vinegar `v_vec` yields an `m x o` linear system `L(v_vec) o_vec = t - F(v_vec, 0)`. In MAYO (`k=2, o < m, k*o = m`), unwhipped `k=1` has `rank <= o < m`, while whipped `P^*(x_1, x_2) = E_{11} P(x_1) + E_{12} P'(x_1, x_2) + E_{22} P(x_2)` makes a full-rank `m x (k*o)` linear system attainable (not unconditionally guaranteed for every random oil-vinegar draw). These are small odd-prime-field (`F_q`, `q in {17, 31, 61, 127}`) algebraic models rather than production binary-field (`GF(16)`) NIST parameters. On UOV (`k=1`) cells, `unwhippedVsWhipped` is explicitly marked `applicable: false, role: "positive-control"` (N/A positive control). Nonfinite Float64 intermediate entries propagate strictly to `f64ExecutionStatus: "NONFINITE_VALUE"` without masking. Real-slice counterpart uses exact unimodular integer `T_R = L R` (`det = 1`) over `Q` vs Float64 with strict canonical 6-decimal `f64ResidualTol` and N03 independent `f64ExecutionStatus` vs `f64Disagrees`. Scope tags: `EXACT ALGEBRA` (`cpu-exact`), `NUMERICAL MODEL` (Float64 real-slice residual).
- **3. Independent baseline and reference:** Three independent layers: (a) expanded public quadratic evaluation oracle `P(s) == t` (UOV) and whipped `P^*(s_1, s_2) == t` (MAYO) using ONLY `P_i` and `E` (zero access to `T, F, U`), (b) polar & Kipnis-Shamir differential oracle verifying `P_i(u_a) == 0`, `P_i(u_a + u_b) == 0`, and `U^T (P_i + P_i^T) U == 0 (mod q)`, and (c) first-principles Python cross-check (`work/test_exp14_cross_check.py`) using `pow(a, -1, q)` and `fractions.Fraction` across `q in {17, 31, 61, 127}`.
- **4. Recipe and stopping rule:** Default reviewed recipe `work/fixtures/exp14-reference-recipe.json`: `backend: "cpu-exact"`, `precision: "exact"`, `seed: 12345`, `replicates: 6`, `sweep: [{name: "schemeMode", values: ["uov", "mayo"]}, {name: "q", values: [17, 31]}]`, `parameters: {maxVinegarRetries: 6, f64ResidualTol: 0.0001}` (24 samples across 4 stratified cells).
- **5. Verified reference result (24 samples, 4 stratified cells, default recipe):** `status: PASS`, `recipeHash: 104ba2176f128f33cfeea7dbf39967b4373a636f775b71329510ba8c5410e469`, `resultHash: e086cd06c38782edea3450bb6fc121b7c148a29fb391145025e49e65bed294c0` (browser Web Worker == Node CLI bit-for-bit). In MAYO cells, `unwhippedVsWhipped` shows `n01 = 6/6, pairedRateDiff = -1.0` (unwhipped `k=1` never reaches full rank, whipped `k=2` reaches 6/6 full rank and 6/6 public verification). In UOV `q=17`, `firstTrySolved = 5/6`, `retrySolved = 6/6`, `publicVerifyPass = 6/6`. Real-slice exact rational vanishes identically (`24/24`), while `maxF64RealOilResidual = 1.630156e-7 < 0.0001`.
- **6. Controls and limitations:** Positive controls: `uov` and `mayo` across `q in {17, 31, 61, 127}`. Negative controls / adversarial mutation tests in `work/test_exp14_uov_mayo.mjs`: (a) injecting nonzero Oil-Oil entry `F[0][v][v] = 1n` caught by independent oil oracle, (b) corrupting `T^{-1}` caught by independent public `P(s) == t` oracle, (c) zeroing MAYO emulator `E_{12}` caught by whipped public oracle, (d) tampering with `publicVerifyPass` caught by `evaluateExp14Status` (`FAIL`) and `verifyExperimentReportIntegrity`, plus N03 `NONFINITE_VALUE`/`NEGATIVE_VALUE` checks and 5 strict CLI rejections.
- **7. Artifacts and provenance:** Source `site/fractals/experiments/entries/exp14_uov_mayo.js`, fixture `work/fixtures/exp14-reference-recipe.json`, Node tests `work/test_exp14_uov_mayo.mjs`, Python cross-check `work/test_exp14_cross_check.py`.
- **8. Reproduce this experiment:**
  ```bash
  node cli/fractals-cli.mjs experiment run --recipe work/fixtures/exp14-reference-recipe.json --out exp14-report.json
  node cli/fractals-cli.mjs experiment validate exp14-report.json
  node cli/fractals-cli.mjs experiment export exp14-report.json --format tex --out exp14-report.tex
  node work/test_exp14_uov_mayo.mjs
  python3 work/test_exp14_cross_check.py
  ```

### Verified Reference Hashes (all 15 active experiments)

All 15 active experiments (`EXP-00-SMOKE` plus `EXP-01-001` through `EXP-14-001`) produce bit-exact `recipeHash` and `resultHash` values across Node CLI, Chromium, and WebKit (zero transcendental `Math.*` calls).

| Experiment ID | Samples | `recipeHash` | `resultHash` |
|---|---:|---|---|
| `EXP-00-SMOKE` | 20 | `4d922f0c058a661ff0ebc58c26d8b6ea44c6d79af857b3f35276d9a5b0e48889` | `d3050a92c6da3ce00e478c50c86334e5b7cf492055d4ab9100887dee69cd6b5b` |
| `EXP-01-001` | 24 | `ca25a267fe76d6a3468d39825908e24e0760c724ba0c2b61fc607812fd4a535a` | `8a3a29a905d78ce308be590673799200c6412c7f33eec9cff3b2a865af01dad5` |
| `EXP-02-001` | 24 | `1d1077b11fcba61751602120e7a8298b80663684378b222daf18533f81893bd0` | `c8be1dcef7d3ae955f66a141bb8077daf8a1f7c7c76479d07f1b856f851548d7` |
| `EXP-03-001` | 24 | `70004fa5e25d105ae6b490eaa1ebc54d33db118765b6bbd84475eb069fc916d5` | `c3b696e3c10d7025d35fc4ce3ab8c64bd731e4e55960e0a1d8bf24a233f132bf` |
| `EXP-04-001` | 24 | `8026931e58baa2291f2ab73e8ab306557d5b54e6b4874b2f1c0b74f64f3e4db0` | `459e5c9abc6487b34b66e7b1a738b69ffbf19aaebac2a5cbd5b68a43aeefbc74` |
| `EXP-05-001` | 24 | `4d727fcd3a336fcee1d73463aeb64f4412222640b7fbf398b81b879cb0af4b93` | `dcad40f5e7d29d3fa1a3ed76ce26d6cead700bc12192fc0303040e692887928c` |
| `EXP-06-001` | 24 | `01118847f42b72c3df5b2d9e117158db793b9b4caee5f1dcc9d821d14301b0df` | `ca3e0557767127cb0dadc067b90857ef7ae08db82611e887b8fb429390dd7014` |
| `EXP-07-001` | 48 | `fcdfd6af9c756b79145a749eb22280ce2cc52bc31574a033ee254c9a34c2f109` | `34a2e782dc022437036c96e4e2cd6aa3452f22f47a57d6be7743ee0778b1746a` |
| `EXP-08-001` | 24 | `33adc62b1e4f42004069689b2caf1a6a302513a99014580fa2d3d8fcb6e86788` | `2f6f18c48cd7da8eaf69974465259c361a58d24f7d9d8516ea582027ee7c7a88` |
| `EXP-09-001` | 36 | `2695f8d006215c7a7cfb558afd39f07ef6e5f116ef663f1f1805d5f81c088ae2` | `97d254d069700dc66a275bed69fb77a6eb5885af363681a2e017a7451da7d042` |
| `EXP-10-001` | 24 | `b948fd903f02c718cbaad8b6fc05818c86710060a93da428cf4780a2024dffbc` | `2b6629258e3488deebb454688afe1249340087d1b22dfb24a49574d15fe67bd6` |
| `EXP-11-001` | 24 | `a28949df17ad39a106eb23782b62741137cf35886abdbb76aa18d4fc8fbe1c5c` | `756119bcd00c6825324a0c136eab3916c2af14e7a7e001a10fc9e53b2edd499d` |
| `EXP-12-001` | 24 | `776890ae63d2491ce54d6bdd05d527c2efd66f3eb12886a627d9ef40c427da3e` | `54ac12410d5044c3f98ac35637dcee3e75144b47d6ab6fd477b904ee670cb105` |
| `EXP-13-001` | 36 | `f16b4a9175ae91da094c447f6bd1e965229a0594c62ffad3e352692c063be564` | `13ae96237e645b9cf1b4cb20f707e29f7a310999538c2d6dbc9e60e3d4c248d5` |
| `EXP-14-001` | 24 | `104ba2176f128f33cfeea7dbf39967b4373a636f775b71329510ba8c5410e469` | `e086cd06c38782edea3450bb6fc121b7c148a29fb391145025e49e65bed294c0` |

## 6. Baseline dataset catalogue (planned)

The roadmap (Section 3.1) lists the planned baseline artifact per instrument. None of these datasets exists yet.

| Instrument | Planned baseline artifact |
|---|---|
| 01 Kleinian | Validated generator family, reduced-word samples, multiscale box-count table |
| 02 Henon-Atanh | Branch-aware parameter atlas, orbit traces, periodic and finite-time stability residuals |
| 03 Mandelbox | Stratified fold-boundary vectors, DE and derivative errors |
| 04 Quaternion | Full Frechet Jacobian vs scalar bound, directional derivative fixtures |
| 05 Apollonian | Exact oriented bend / configuration enumeration with explicit multiplicity definition |
| 06 Picard H3 | Exact Gaussian matrix words, isometry residual and orbit counts |
| 07 LWE | Paired coordinate rounding / Babai / reduced basis / exact CVP instances |
| 08 DDE | Documented history, step refinement, early-time and long-run measures |
| 09 Isogeny | Weighted exact adjacency, eigenvalue residual, TV(t) curves |
| 10 Fricke-Vogt | Independent finite periodic spectral bands and trace approximants |
| 11 QC / HQC | Exact toy binary syndromes, decoder outcomes and empirical uncertainty |
| 12 FRI | Exact finite-field fold, enumerated small RS codebook and proximity distances |
| 13 Richelot | Verified kernel / class fixtures; local or complete graph status; mass accounting |
| 14 UOV / MAYO | Exact toy quadratic forms, Oil linear-system rank and solvability |

If exact local structure is the only defensible scope (especially 13), that is released rather than a false claim of a complete graph.






