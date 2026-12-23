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

All 14 are `NOT_IMPLEMENTED`. The status column uses the registry status. The planned packet is `extensions.plannedPacket` as stored in `registry.js`, which matches Section 1.2 of the v1.4.0 implementation plan: P2 covers 07, 12, 10, 03, and 04; P3 covers 09, 13, 11, and 14; P4 covers 01, 02, 05, 06, and 08. Each entry also has a versioned default recipe (`createDefaultRecipe`) that runs to an honest `NOT_IMPLEMENTED` report with zero samples.

| ID | Entry | Slug | Scope tag (registry) | Planned packet | Status |
|---|---|---|---|---|---|
| `EXP-01-001` | 01 Twin-Spiral Kleinian Column | `twin-spiral-kleinian-column` | `limit-set-geometry` | P4 | `NOT_IMPLEMENTED` |
| `EXP-02-001` | 02 Henon-Atanh Bifolium Totem | `henon-atanh-bifolium-totem` | `orbit-dynamics` | P4 | `NOT_IMPLEMENTED` |
| `EXP-03-001` | 03 3D Mandelbox Cathedral | `mandelbox-cathedral` | `escape-time-distance` | P2 | `NOT_IMPLEMENTED` |
| `EXP-04-001` | 04 4D Quaternion Julia | `quaternion-julia-4d` | `escape-time-distance` | P2 | `NOT_IMPLEMENTED` |
| `EXP-05-001` | 05 Apollonian Crystal Tunnel | `apollonian-crystal-tunnel` | `sphere-inversion-geometry` | P4 | `NOT_IMPLEMENTED` |
| `EXP-06-001` | 06 Hyperbolic H3 Modular Honeycomb | `hyperbolic-modular-honeycomb` | `modular-group-geometry` | P4 | `NOT_IMPLEMENTED` |
| `EXP-07-001` | 07 LWE Lattice Horizon | `lwe-lattice-horizon` | `lattice-decoding` | P2 | `IMPLEMENTED` |
| `EXP-08-001` | 08 Delay-Differential Silk Attractor | `delay-differential-silk-attractor` | `delay-embedding-dynamics` | P4 | `NOT_IMPLEMENTED` |
| `EXP-09-001` | 09 Supersingular Isogeny Expander | `supersingular-isogeny-expander` | `isogeny-graph` | P3 | `NOT_IMPLEMENTED` |
| `EXP-10-001` | 10 Fricke-Vogt / KKT Quasicrystal Cavity | `fricke-vogt-quasicrystal-cavity` | `trace-map-surface` | P2 | `NOT_IMPLEMENTED` |
| `EXP-11-001` | 11 HQC / Quasi-Cyclic Syndrome Decoding | `hqc-syndrome-decoding` | `syndrome-decoding` | P3 | `NOT_IMPLEMENTED` |
| `EXP-12-001` | 12 ZK-STARK / FRI Polynomial Folding | `fri-polynomial-folding` | `polynomial-folding` | P2 | `NOT_IMPLEMENTED` |
| `EXP-13-001` | 13 Genus-2 / Superspecial Richelot Isogenies and Humbert Slice | `genus2-richelot-humbert` | `genus2-isogeny-graph` | P3 | `NOT_IMPLEMENTED` |
| `EXP-14-001` | 14 Multivariate Quadratic Trapdoor (UOV / MAYO) | `multivariate-quadric-trapdoor` | `multivariate-quadric` | P3 | `NOT_IMPLEMENTED` |

Questions below are quoted from the implementation plan where Section 4 states a "Question". Where it does not, the question is phrased from the experiment title and marked "(phrased from title)". Scope tags are the registry values. References and negative controls are the planned ones from Sections 4 and 5 of the plan.

### EXP-01-001: Limit-set deformation and dimension convergence

- Status: `NOT_IMPLEMENTED` (planned in P4).
- Question: how does a specified family's numerical dimension estimate change under deformation? The current hybrid shader is not automatically an exact group limit set.
- Scope tag: `limit-set-geometry`.
- Planned independent reference: independent Python complex / mpmath reference for generator action, determinant and projective normalization, composition inverse, and fixed points; known elementary fixtures (finite orbit dimension 0, straight line about 1, filled grid about 2).
- Negative controls: wrong inverse or denominator, omitted inverse exclusion, viewport cropping.

### EXP-02-001: Bifurcation and stability atlas

- Status: `NOT_IMPLEMENTED` (planned in P4).
- Question: which dynamical regimes occur in actual recurrence and which are branch/sampling artifacts?
- Scope tag: `orbit-dynamics`.
- Planned independent reference: independent high-precision complex evaluation and finite differences away from cuts; analytic `g = 0` fixture reducing to `-z^2 + c`; stable fixed point `c = 0`, `z0 = 0`.
- Negative controls: incorrect derivative mutation, missed branch masking, branch-cut approach and near `beta * z = +/-1` cases.

### EXP-03-001: Distance-estimator boundary sensitivity

- Status: `NOT_IMPLEMENTED` (planned in P2).
- Question (phrased from title): how sensitive is the Mandelbox distance estimator and its derivative near fold boundaries, across Float32, Float64, and high-precision references?
- Scope tag: `escape-time-distance`.
- Planned independent reference: independently coded Float64 / mpmath component functions with analytic single-fold fixtures; the high-precision finite-iteration ray reference is not an exact distance-to-fractal oracle.
- Negative controls: mutated twist sign or radius branch.

### EXP-04-001: Full real Jacobian versus scalar derivative bound

- Status: `NOT_IMPLEMENTED` (planned in P2).
- Question (phrased from title): how does the propagated full real 4x4 Jacobian compare with the existing scalar derivative bound and DE proxy?
- Scope tag: `escape-time-distance`.
- Planned independent reference: independent Python quaternion / matrix implementation with SVD and central differences; literature reference Hart, Sandin, Kauffman, Ray Tracing Deterministic 3-D Fractals (1989).
- Negative controls: chain-rule mutation replacing `qh + hq` by `2qh`, which must fail on a noncommuting fixture.

### EXP-05-001: Exact oriented sphere packing curvature enumeration

- Status: `NOT_IMPLEMENTED` (planned in P4).
- Question (phrased from title): what exact curvature counts and configuration multiplicities does the 3D oriented sphere packing produce under bounded enumeration?
- Scope tag: `sphere-inversion-geometry`.
- Planned independent reference: independent exact arithmetic checking the Soddy-Gossett relation, replacement involution, and signed tangency; independent small-depth enumeration. Literature reference Kontorovich (2017).
- Negative controls: wrong 2D Descartes formula mutation, dropped enclosing sphere.

### EXP-06-001: Exact Picard actions, orbit growth and cusp stability

- Status: `NOT_IMPLEMENTED` (planned in P4).
- Question (phrased from title): how do exact Picard group actions behave in orbit growth, isometry residual, and cusp sensitivity?
- Scope tag: `modular-group-geometry`.
- Planned independent reference: independent exact Gaussian integer composition (Python / Sage), determinant exactly 1, `M` / `-M` equivalence, and high-precision hyperbolic distance comparison.
- Negative controls: wrong complex conjugation or sign mutation.

### EXP-07-001: Basis quality versus exact and approximate CVP decoding

- Status: `IMPLEMENTED` (Packet P2, `site/fractals/experiments/entries/exp07_lwe.js`, version `1.0.0`).
- **1. What is being measured:** Paired decoding accuracy, exact closest-vector (CVP) suboptimality, and IEEE-754 Float64 vs exact BigInt rational numerical disagreement across 4 decoders on controlled low-dimensional integer lattices (`dim in {2, 3, 4}`, `skew in 0..24`, `sigma in [0, 2]`, `baseLattice in {"cubic", "sheared"}`, `noiseDistribution in {"gaussian", "uniform"}`). Explicitly separates all 3 failure categories: (a) `plantedFail` (recovered lattice point != planted point), (b) `cvpFail` (`||y - v_hat||^2 > ||y - v_cvp||^2` in exact rational arithmetic), and (c) `f64Disagree` (`cpu-f64` output != `cpu-exact` output), alongside actual Frobenius condition number `kappa_F(B) = ||B||_F * ||B^-1||_F`, reduced condition number, orthogonality defect, paired algorithm disagreement, and Wilson 95% confidence intervals.
- **2. Model equation and scope:** Integer unimodular basis change `B = B_0 * U` with `U in GL_d(Z)`, `|det(U)| = 1`, and true ambient-noise LWE / Bounded Distance Decoding target `y = B * z + e` where `e in Q^d` is exact rational noise (Irwin-Hall 12-sum centered Gaussian approximation or uniform). Paired decoders on identical `(B, y)`: (1) basis-coordinate rounding `round(B^-1 y)` (round half toward `+Infinity`), (2) Babai nearest-plane on `B`, (3) Babai nearest-plane after exact Gauss (2D) or exact LLL (`delta = 3/4`, `d >= 3`) reduction, and (4) proven-complete bounded exact CVP sphere enumeration on the reduced basis (lexicographic tie-break, exact squared-distance comparison). Scope tags: `EXACT ALGEBRA` (`cpu-exact`), `NUMERICAL MODEL` (`cpu-f64`). Alignment with Entry 07 visual shader: both the live WebGL2 shader (`site/fractals/lwe-lattice-horizon/lwe.js`) and `EXP-07-001` use true ambient-noise LWE `y = B * z + e` (the shader uses a continuous real `det(B) = 1` shear in `R^3` with bounded float32 hashed error for interactive 3D raymarching, while `EXP-07-001` uses exact integer unimodular shears `U in GL_d(Z)` and exact rational noise `e in Q^d`). Low-dimensional controlled decoding research only; makes no claim to attack ML-KEM or infer production cryptographic security.
- **3. Independent baseline and reference:** `work/test_exp07_cross_check.py` re-implements SplitMix64/PCG32, exact unimodular shear generation, Gauss-Jordan determinant/inverse, Frobenius condition number, 2D Gauss and 3D LLL (`delta = 3/4`) reduction, rounding/Babai/reduced-Babai, and bounded exact CVP sphere enumeration from first principles in Python stdlib `fractions.Fraction` plus paired `numpy` float64 diagnostics without importing any JavaScript code. Verified: 81 samples across 3 recipes (2D Gauss reference, 3D LLL sheared, high-skew Float64 breakdown), 1853 assertions passing.
- **4. Recipe and stopping rule:** Default reviewed recipe `work/fixtures/exp07-reference-recipe.json`: `backend: "cpu-exact"`, `precision: "exact"`, `seed: 12345`, `replicates: 4`, `sweep: [{name: "skew", values: [0, 1, 2, 4]}, {name: "sigma", values: [0, 0.15, 0.35]}]`, `parameters: {dim: 2, noiseDistribution: "gaussian", plantedBound: 3, baseLattice: "cubic"}` (48 samples; preflight limit 20,000 samples, `maxWallMs: 120000`). Deterministic stopping rule: complete all 48 paired samples or terminate `INCOMPLETE` on abort/deadline.
- **5. Verified reference result (48 samples, default recipe):** `status: PASS`, `recipeHash: fcdfd6af9c756b79145a749eb22280ce2cc52bc31574a033ee254c9a34c2f109`, `resultHash: 23fef3afd3479223fa6dfd62584a3067f3d9c1e0d9d925179d907b59b460aca7` (browser Web Worker == Node CLI bit-for-bit). `kappa_F` range `[2, 2207]`, `reducedKappaF` range `[2, 2]`. Failure counts: rounding `plantedFail: 18/48`, `cvpFail: 15/48`; Babai `plantedFail: 18/48`, `cvpFail: 15/48`; reduced-Babai `plantedFail: 8/48`, `cvpFail: 0/48`; exact CVP `plantedFail: 8/48`, `cvpFail: 0/48` (all 8 planted failures are Voronoi boundary crossings under noise). On the controlled high-skew recipe (`skew: [16, 20]`, `kappa_F` up to `5.24e16`), `anyF64VsExact > 0` isolates Category (c) Float64 numerical disagreement while `cpu-exact` remains exact.
- **6. Controls and limitations:** Positive controls: `sigma = 0` exact recovery across all 4 decoders (`approxRatio: null` when `cvpDist = 0`), exact `kappa_F(I_d) = d`, classic upper-triangular skew fixture where Babai strictly beats coordinate rounding, exact tie-break fixture `y = (1/2, 1/2)` on `Z^2`, and brute-force box search verification of exact CVP on 2D/3D non-cubic lattices. Negative controls / fault injection in `work/test_exp07_lwe.mjs`: tampered failure count, tampered `kappaF`, forged sample seed, tampered Wilson CI, out-of-range `dim`/`skew`, unknown sweep axis, and excessive workload rejection. Limitations: bounded to `dim in 2..4` and exact rational noise; not a high-dimensional cryptographic benchmark.
- **7. Artifacts and provenance:** Source `site/fractals/experiments/entries/exp07_lwe.js`, fixture `work/fixtures/exp07-reference-recipe.json`, Node tests `work/test_exp07_lwe.mjs`, Python/NumPy cross-check `work/test_exp07_cross_check.py`. Reports export as JSON, RFC 4180 CRLF CSV, and LaTeX + PGFPlots (`kappaF`) from CLI, Entry 07's `[ experiment ]` drawer, and `/research`.
- **8. Reproduce this experiment:**
  ```bash
  node cli/fractals-cli.mjs experiment run --recipe work/fixtures/exp07-reference-recipe.json --out exp07-report.json
  node cli/fractals-cli.mjs experiment validate exp07-report.json
  node cli/fractals-cli.mjs experiment export exp07-report.json --format tex --out exp07-report.tex
  node work/test_exp07_lwe.mjs
  python3 work/test_exp07_cross_check.py
  ```

### EXP-08-001: Delay history and numerical convergence

- Status: `NOT_IMPLEMENTED` (planned in P4).
- Question (phrased from title): how do delay history handling and step refinement affect numerical convergence of the delay-differential model?
- Scope tag: `delay-embedding-dynamics`.
- Planned independent reference: independent Python DDE solver (version documented) at increased precision and resolution; analytic constant or linear fixtures. Literature reference Breda et al. on Lyapunov exponents of delay equations.
- Negative controls: mutated delay index or history interpolation.

### EXP-09-001: Weighted spectral and random-walk atlas

- Status: `NOT_IMPLEMENTED` (planned in P3).
- Question (phrased from title): what weighted spectral gap and random-walk mixing behavior does the supersingular isogeny graph show under its reversible stationary weights?
- Scope tag: `isogeny-graph`.
- Planned independent reference: independent Sage supersingular j enumeration and multiplicity checks; NumPy symmetric eigensolver with residual; analytic two-state / weighted loop fixture.
- Negative controls: wrong uniform stationary weights on exceptional vertices, deleted multiplicity mutation.

### EXP-10-001: Independent Fibonacci spectral approximants and trace convergence

- Status: `NOT_IMPLEMENTED` (planned in P2).
- Question (phrased from title): do independent Fibonacci spectral approximants and trace computations agree on finite band edges as the order grows?
- Scope tag: `trace-map-surface`.
- Planned independent reference: high-precision transfer matrices and independent NumPy eigenvalue / band-edge fixtures; free spectrum `[-2, 2]` for `V = 0`. Literature references Damanik / Gorodetski.
- Negative controls: reversed word convention, wrong factor of two, mismatched boundary condition.

### EXP-11-001: Controlled decoding-failure distributions

- Status: `NOT_IMPLEMENTED` (planned in P3).
- Question (phrased from title): how are decoding outcomes distributed for the toy quasi-cyclic syndrome model under controlled error distributions?
- Scope tag: `syndrome-decoding`.
- Planned independent reference: independent naive polynomial / GF(2) matrix implementation, exact enumeration for tiny codes, brute minimum-distance decoder allowing ties.
- Negative controls: bit-order flip, wrap omission, wrong residual definition, decoder that outputs a clean syndrome but the wrong codeword.

### EXP-12-001: Exact finite-field folds and RS proximity

- Status: `NOT_IMPLEMENTED` (planned in P2).
- Question (phrased from title): how do exact finite-field FRI folds change Reed-Solomon proximity distances on small enumerated codebooks?
- Scope tag: `polynomial-folding`.
- Planned independent reference: independent Python / Sage polynomial evaluation and division, and brute codebook enumeration. Literature references Ben-Sasson et al. (FRI) and later proximity analyses.
- Negative controls: wrong `2x` normalization, wrong pair, wrong root, inconsistent terminal or out-of-field value.

### EXP-13-001: Exact small-graph topology and decomposable-locus probability flow

- Status: `NOT_IMPLEMENTED` (planned in P3).
- Question (phrased from title): what exact small-graph topology and decomposable-locus probability flow do genus-2 Richelot isogenies produce?
- Scope tag: `genus2-isogeny-graph`.
- Planned independent reference: independent SageMath (pinned tested version) checks of kernel partitions, Richelot target type, canonical classes, and outgoing mass; analytic absorbing chain fixture separating first-hit from endpoint.
- Negative controls: missing edge, duplicate class, forced uniform stationary weights, absorbing-accounting mutation.

### EXP-14-001: Finite-field Oil-system rank and solvability

- Status: `NOT_IMPLEMENTED` (planned in P3).
- Question (phrased from title): what rank and solvability distributions do the finite-field Oil linear systems of a toy UOV model show?
- Scope tag: `multivariate-quadric`.
- Planned independent reference: independent Sage finite-field multiplication, inversion, irreducibility, rank / solve, and polynomial composition; exhaustive small-field rank distribution fixture.
- Negative controls: nonzero Oil-Oil coefficient, wrong `T` inverse, symmetric cancellation in characteristic 2, incompatible right-hand side.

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
