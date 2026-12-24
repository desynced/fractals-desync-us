# Public Research Roadmap: v1.4 to v2.0

Concise public summary of the research roadmap for fractals.desync.us. It separates what is shipped and verified, what is implemented and verified, and what is planned. Roadmap items are targets, not commitments or completed results.

Companion documents: [ARCHITECTURE.md](ARCHITECTURE.md), [VERIFICATION.md](VERIFICATION.md), [EXPERIMENTS.md](EXPERIMENTS.md), and [EXPERIMENT-METHODS.md](EXPERIMENT-METHODS.md).

All text is plain ASCII.

## 1. Shipped and verified: v1.4.0

- Live at https://fractals.desync.us: 14 interactive WebGL2 instruments across geometry, dynamics, post-quantum lattices, coding, isogenies, and multivariate trapdoors, with `/verify`, `/benchmarks`, `/labs`, `/teach`, `/research`, and classroom materials.
- Reproducible Experiment Engine covering all 14 entries plus the smoke fixture: unified recipe schema, deterministic PRNG, Web Worker and headless CLI execution, structured validation, and JSON / CSV / LaTeX exports.
- Bit-exact cross-runtime parity (zero transcendental Math.* calls in experiment math kernels) and independent verification stack (Python provenance and algorithm cross-checks, Lean 4, SageMath).
- Released 2026-12-23. See [../CHANGELOG.md](../CHANGELOG.md).
- Concept DOI: `10.5281/zenodo.25496500`.
- Citation metadata: [../CITATION.cff](../CITATION.cff).

## 2. Planned: v1.5 to v2.0

| Release | Core capability | Planned outcome |
|---|---|---|
| v1.5 | Numerical hardening and exact algebra | Scaled one-sided Jacobi SVD, cubic Hermite DDE history, isolation of Math.expm1/log from hashed payloads, Weyl residual bound, expanded /labs and /teach, JOSS publication prep |
| v1.6 | Coupled systems and adaptive exploration | Streaming accumulators, continuation/hysteresis protocols, Monte Carlo ensembles, additional Lean 4 theorems, offline client-side student receipt verifier |
| v1.7 | Shared empirical-artifact schema | Zenodo-archived raw data plus deterministic classical analysis hashes supporting STUDY-001 and Q-07 |
| v1.8 | Scalable reproducible research workflows | Resumable headless execution, artifact manifests, portable run bundles, research notebooks, resource controls |
| v1.9 | Claims, certificates, and publication readiness | Claim registry, proof and certificate checks, counterexample suite, manuscript-grade datasets |
| v2.0 | Integrated computational research environment | Versioned contracts, full coverage ledger, independently reviewed release evidence, stable APIs, teaching compatibility |

Across all releases, evidence types stay distinct (identity, exact instance, certified enclosure, numerical reference, empirical estimate, schematic, unresolved), and success is measured by useful, reusable evidence rather than feature count. No roadmap item claims cryptographic security.
