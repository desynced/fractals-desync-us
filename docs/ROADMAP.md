# Public Research Roadmap: v1.4 to v2.0

Concise public summary of the research roadmap for fractals.desync.us. It separates what is shipped and verified, what is implemented and verified on the development branch (not yet merged or deployed), and what is planned. Roadmap items are targets, not commitments or completed results.

Companion documents: [ARCHITECTURE.md](ARCHITECTURE.md), [VERIFICATION.md](VERIFICATION.md), [EXPERIMENTS.md](EXPERIMENTS.md), and [EXPERIMENT-METHODS.md](EXPERIMENT-METHODS.md).

All text is plain ASCII.

## 1. Shipped and verified: v1.4.0

- Live at https://fractals.desync.us: 14 interactive WebGL2 instruments across geometry, dynamics, post-quantum lattices, coding, isogenies, and multivariate trapdoors, with `/verify`, `/benchmarks`, `/labs`, `/teach`, `/research`, and classroom materials.
- Reproducible Experiment Engine covering all 14 entries plus the smoke fixture: unified recipe schema, deterministic PRNG, Web Worker and headless CLI execution, structured validation, and JSON / CSV / LaTeX exports.
- Bit-exact cross-runtime parity (zero transcendental Math.* calls in experiment math kernels) and independent verification stack (Python provenance and algorithm cross-checks, Lean 4, SageMath).
- Released 2026-12-23. See [../CHANGELOG.md](../CHANGELOG.md).
- Concept DOI: `10.5281/zenodo.25496500`.
- Citation metadata: [../CITATION.cff](../CITATION.cff).

## 2. Implemented on branch (not yet merged or deployed): v1.5.0 Research Platform

v1.5.0 is developed on the `v1.5-research-platform` branch (Draft PR #38). It is not merged, released, or deployed. The v1.4.0 scientific baseline stays frozen: all 15 frozen `recipeHash` / `resultHash` pairs are unchanged.

- Research platform: versioned research artifact catalog and registries (`research-index.json`, `finding-registry.json`, `relationship-graph.json`), the `/findings` library with 5 flagship finding briefs that reproduce live against the frozen v1.4.0 experiments, local in-browser Verification Receipts, and InvenioRDM / DataCite metadata exports staged for future deposits (nothing uploaded to Zenodo).
- Mathematical Failure Atlas: the 3-style SVG atlas graph on `/research` and the versioned 14-entry dataset package `DATA-ATLAS-001` v1.0.0, publishing positive, negative, and unresolved failure coordinates with JSON / CSV files and a SHA-256 checksum manifest.
- `/learn/pqc` Post-Quantum Cryptography Academy: a 6-stage teaching curriculum linking the verified crypto and ZK instruments (07 LWE, 09 Isogenies, 11 HQC, 12 ZK-STARK/FRI, 13 Genus-2 Richelot, 14 UOV/MAYO) with local in-browser reproduction exercises and explicit verification-scope framing.

## 3. Planned: v1.5.x to v2.0

| Release | Core capability | Planned outcome |
|---|---|---|
| v1.5.x | Numerical hardening and exact algebra | Scaled one-sided Jacobi SVD under a new versioned method ID, cubic Hermite DDE history, isolation of Math.expm1/log from hashed payloads, Weyl residual bound, expanded /labs and /teach, JOSS publication prep |
| v1.5.x / v1.6.0 | Entry 04 guided discovery pilot | Guided discovery walkthrough for Entry 04 (Quaternion Julia) built on finding `FINDING-04-002` |
| v1.6.0 | Coupled systems and adaptive exploration | Streaming accumulators, continuation/hysteresis protocols, Monte Carlo ensembles, additional Lean 4 theorems, offline client-side student receipt verifier |
| v1.7 | Shared empirical-artifact schema | Zenodo-archived raw data plus deterministic classical analysis hashes supporting STUDY-001 and Q-07 |
| v1.8 | Scalable reproducible research workflows | Resumable headless execution, artifact manifests, portable run bundles, research notebooks, resource controls |
| v1.9 | Claims, certificates, and publication readiness | Claim registry, proof and certificate checks, counterexample suite, manuscript-grade datasets |
| v2.0 | Integrated computational research environment | Versioned contracts, full coverage ledger, independently reviewed release evidence, stable APIs, teaching compatibility |

Any numerical-hardening change that alters computed values ships under a new versioned method ID, so the frozen v1.4.0 baseline hashes and datasets remain reproducible as archived.

Across all releases, evidence types stay distinct (identity, exact instance, certified enclosure, numerical reference, empirical estimate, schematic, unresolved), and success is measured by useful, reusable evidence rather than feature count. No roadmap item claims cryptographic security.
