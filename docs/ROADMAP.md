# Public Research Roadmap: v1.4 to v2.0

Concise public summary of the research roadmap for fractals.desync.us. It separates what is shipped and verified, what is implemented and verified on a development branch (not yet merged or deployed), and what is planned. Roadmap items are targets, not commitments or completed results.

Companion documents: [ARCHITECTURE.md](ARCHITECTURE.md), [VERIFICATION.md](VERIFICATION.md), [EXPERIMENTS.md](EXPERIMENTS.md), and [EXPERIMENT-METHODS.md](EXPERIMENT-METHODS.md).

All text is plain ASCII.

## 0. Current Draft PR: v2.3.0 (preview, ?v=64, desync-v66)

- /learn/pqc knowledge-level toggle (?level=intuitive|practitioner|research, default practitioner) with pure-CSS [data-for-level] copy and 1-click Predict-Before-Run checks on all 5 PQC Failure Labs.
- /learn/pqc admin-engineer handoff: 3-line Hybrid Rollout strip, Hybrid Wire-Budget and MTU bar with exact FIPS 203/204/205 byte sizes, and Admin gate / Engineer proof lines plus Copy Handoff Snippet on each lab checklist.
- Single stamp 2.3.0 / ?v=64 / desync-v66, releaseStatus preview while on the Draft PR.

## v2.1.1 (merged and deployed, no tag)

- Gemini audit fixes for the v2.1.0 PQC Failure Labs: Lab 5 Oil-block entry reads the Oil y^2 block, Lab 1 draws no implementation safe box when the planted coefficient fails and reports the exact safe range [-15, 15], lab share links carry the live slider and flaw state, Lab 2 shares a #demo-lab2 link, #demo-lab1 .. #demo-lab5 open a tab directly, and the Labs 3-5 sliders keep the Spec-Compliant / Inject Known Flaw switch in sync.
- Navigation fixes: all 14 viewer pages carried an older copy of the index shell, so returning to / from a directly opened viewer showed the index without the silo nav, Start Here row, flagship link, theme toggle, and PQC Academy link. The viewer shells now match site/index.html. The genus-2 viewer bound its <- index button twice, so one click ran history.back() twice and landed on an earlier page; the duplicate handler is removed.
- work/frozen_baseline_manifest.sha256 records the .github/workflows/ci.yml digest after the CI timeout bump from 15 to 20 minutes.
- Single stamp 2.1.1 / ?v=62 / desync-v64, releaseStatus preview while on the Draft PR.

## v2.1.0 (merged and deployed, no tag)


- Interactive PQC Failure Labs on `/learn/pqc#demo`: Lab 1 ML-KEM compression and rounding boundary, Lab 2 ML-DSA rejection-sampling leakage, Lab 3 HQC syndrome decoding cliff, Lab 4 SIDH / Castryck-Decru genus-2 splitting, and Lab 5 UOV / MAYO Oil-subspace rank and polar-form leaks (Entry 14). All five are toy educational models with a shared visual grammar (exact oracle wireframe, implementation cloud, red/amber divergence zone).
- Booth Mode at `/learn/pqc#demo` is a 5-Lab PQC Flaw & Mitigation Simulator with a 3-column layout (segmented Spec-Compliant / Inject Known Flaw switch, live divergence visual, Auditor's Checklist with Share This Failure (?recipe=)) and an accessible tab switcher and links to the Failure Atlas and the Custom Recipe Runner. Lab links open the Custom Recipe Runner at `/research?recipe=...#customRunnerSection`; `/labs?recipe=...` forwards there.
- Each of the 14 viewers links to "Open in Custom Runner" (default recipe via `?recipe=`) and "Failure Atlas Entry".
- Custom Recipe Runner: one-click preset chips per kernel, a KPI strip and 5-row preview above the raw summary JSON and hashes, and inline "Copied!" feedback on the share button.
- Default themes: terminal on `/` and the 14 viewers; slate on the reading and portal hubs. `?theme=` propagation and paper mode are unchanged.
- Compact Start Here row on `/`; PQC & Security points to `/learn/pqc#demo`.
- `work/test_v21_pqc_labs.mjs` checks all five lab models, including the Entry 14 `?recipe=` round-trip, seeded determinism, finite outputs, and regime changes.
- JOSS housekeeping: `work/release-dois.json` records v2.0.0 (`10.5281/zenodo.25632520`), and `paper.md` gains an inline Figure reference.
- Single stamp `2.1.0` / `?v=61` / `desync-v63`, `releaseStatus: "preview"` while on the Draft PR.

## v2.0.0 (released)

- Lean 4 formalization of FINDING-04-002, 14-entry Custom Recipe Runner, JOSS paper overhaul. Version DOI `10.5281/zenodo.25632520`.

- Lean 4 formalization of FINDING-04-002 (`lean/FractalsProofs/Finding04002.lean` + 6 principal theorems in `lean/FractalsProofs.lean`, zero sorry, core axioms only).
- 14-entry Web Worker Custom Recipe Runner (`entry-01` through `entry-14`) with zero-storage `?recipe=` URL sharing and Gemini v1.8.0 re-audit fixes (H1-new, M1-new, M3-new, L1-new).
- JOSS `paper.md` and `paper.bib` v2.0.0 overhaul with verified primary literature, root `package.json` (`node >=20`), and 4-workflow CI (`ci`, `verify-lean`, `verify-sagemath`, `verify-extended`).

## 1. Shipped and verified: v1.4.0 and v1.5.0

### v1.4.0

- Live at https://fractals.desync.us (at the v1.4.0 release): 14 interactive WebGL2 instruments across geometry, dynamics, post-quantum lattices, coding, isogenies, and multivariate trapdoors, with `/verify`, `/benchmarks`, `/labs`, `/teach`, `/research`, and classroom materials.
- Reproducible Experiment Engine covering all 14 entries plus the smoke fixture: unified recipe schema, deterministic PRNG, Web Worker and headless CLI execution, structured validation, and JSON / CSV / LaTeX exports.
- Bit-exact cross-runtime parity (zero transcendental Math.* calls in experiment math kernels) and independent verification stack (Python provenance and algorithm cross-checks, Lean 4, SageMath).
- Released 2026-12-23. See [../CHANGELOG.md](../CHANGELOG.md).
- Concept DOI: `10.5281/zenodo.25496500`.
- Citation metadata: [../CITATION.cff](../CITATION.cff).

### v1.5.0 Research Platform (shipped)

v1.5.0 is shipped: merged to `main` as `d2f3094` (PR #38), released 2026-12-24, Zenodo Version DOI `10.5281/zenodo.25606970`. The v1.4.0 scientific baseline stays frozen: all 15 frozen `recipeHash` / `resultHash` pairs are unchanged.

- Research platform: versioned research artifact catalog and registries (`research-index.json`, `finding-registry.json`, `relationship-graph.json`), the `/findings` library with 5 flagship finding briefs that reproduce live against the frozen v1.4.0 experiments, local in-browser Verification Receipts, and InvenioRDM / DataCite metadata exports staged for future deposits.
- Mathematical Failure Atlas: the 3-style SVG atlas graph on `/research` and the versioned 14-entry dataset package `DATA-ATLAS-001` v1.0.0, publishing positive, negative, and unresolved failure coordinates with JSON / CSV files and a SHA-256 checksum manifest.
- `/learn/pqc` Post-Quantum Cryptography Academy: a 6-stage teaching curriculum linking the verified crypto and ZK instruments (07 LWE, 09 Isogenies, 11 HQC, 12 ZK-STARK/FRI, 13 Genus-2 Richelot, 14 UOV/MAYO) with local in-browser reproduction exercises and explicit verification-scope framing.

## 1a. Shipped: v1.5.1 Entry 04 Guided Discovery

v1.5.1 is shipped: merged to `main` as `728ff73` (PR #39) and deployed to https://fractals.desync.us on 2026-12-24. No git tag, GitHub Release, or Zenodo archive was created for v1.5.1. The frozen v1.4.0 baseline and `site/fractals/experiments/` are unchanged.

- Entry 04 guided discovery pilot: a 6-stage investigation at `/learn/investigate/entry-04` built on a reusable lesson layer under `site/fractals/lessons/`.
- Investigation `INV-04-002` with finding `FINDING-04-002`, tagged as a derived proposition awaiting review (no new theorem or Lean verification claimed).

## 1b. Shipped: v1.6.0 Versioned SVD Lyapunov Hardening

v1.6.0 is shipped: merged to `main` as `156cb6b` (PR #40) and deployed to https://fractals.desync.us on 2026-12-24. No git tag, GitHub Release, or Zenodo archive was created for v1.6.0. The frozen v1.4.0 baseline and `site/fractals/experiments/` are unchanged.

- Additive pure-JS 4x4 SVD Lyapunov estimator `SVD-LYAP-04-v2` (`methodVersion: "2.0.0"`) in `site/fractals/research/svd-lyapunov.js`, using a one-sided Jacobi SVD and log-scale rescaling.
- Side-by-side comparison of the frozen v1.4.0 `EXP-04-001` scalar surrogate and `SVD-LYAP-04-v2` on `/learn/investigate/entry-04`, with live checks of the `FINDING-04-002` sandwich bound and the `Q(sqrt(2))` two-cycle witness.
- Asset query strings `?v=57`, service worker cache `desync-v59`, 40 Node test suites.

## 2. Shipped: v1.7.0 Four-Silo Information Architecture

v1.7.0 is shipped: merged to main as 2243930 (PR #41), deployed live, and published as GitHub Release v1.7.0 with Zenodo Version DOI 10.5281/zenodo.25618318. The frozen v1.4.0 baseline and site/fractals/experiments/ are unchanged. All 23 sitemap URLs stay in place.

- One static 4-silo top navigation (Explore, Research, Learn, Verify) plus slim silo sub-tabs on the multi-page silos.
- Explore home decluttered so the 14-entry gallery sits up front, with one flagship link to /findings.
- /findings owns DATA-ATLAS-001 and the atlas graph. /research is the experiments and provenance page. /labs links to the /verify CPU suite instead of re-running it.
- Asset query strings ?v=58, service worker cache desync-v60, 40 Node test suites.

## 3. Planned: v1.5.x to v2.0

| Release | Core capability | Planned outcome |
|---|---|---|
| v1.6.0 | Phase 1 SVD Lyapunov hardening (shipped) and Phase 2 numerical hardening | Scale-safe one-sided Jacobi SVD under versioned method ID `SVD-LYAP-04-v2` (implemented on `v1.6.0-svd-hardening`), plus planned cubic Hermite DDE history, Weyl residual bound, coupled systems, streaming accumulators, additional Lean 4 theorems, and JOSS publication prep |
| v1.7.0 | Four-silo information architecture (shipped) | Static Explore / Research / Learn / Verify navigation, decluttered home gallery, and hub deduplication, with all 23 URLs unchanged |
| v1.7 | Shared empirical-artifact schema | Zenodo-archived raw data plus deterministic classical analysis hashes supporting STUDY-001 and Q-07 |
| v1.8 | Scalable reproducible research workflows | Resumable headless execution, artifact manifests, portable run bundles, research notebooks, resource controls |
| v1.9 | Claims, certificates, and publication readiness | Claim registry, proof and certificate checks, counterexample suite, manuscript-grade datasets |
| v2.0 | Integrated computational research environment | Versioned contracts, full coverage ledger, independently reviewed release evidence, stable APIs, teaching compatibility |

Any numerical-hardening change that alters computed values ships under a new versioned method ID, so the frozen v1.4.0 baseline hashes and datasets remain reproducible as archived.

Across all releases, evidence types stay distinct (identity, exact instance, certified enclosure, numerical reference, empirical estimate, schematic, unresolved), and success is measured by useful, reusable evidence rather than feature count. No roadmap item claims cryptographic security.

## v1.8.0 preview: hardening and Custom Recipe Runner

v1.8.0 on branch v1.8.0-hardening-and-custom-runner is a preview Draft PR. It is not merged, deployed, or tagged. Commit 1 applies the v1.7.1 hardening fixes (SVD large column exponent gap and overflow handling, extended check script, /labs under Learn, skip links, breadcrumb, zero-storage theme propagation, DOI manifest sync). Commit 2 adds the Web Worker Custom Recipe Runner on /research for Entry 04, Entry 07, and Entry 11, with schema validation, hard caps and timeout termination, and receipts tagged origin "custom-user-recipe". Asset query strings are ?v=61 and the service worker cache is desync-v63. site/fractals/experiments/ stays unchanged and the 15 frozen v1.4.0 hashes stay byte-identical.
