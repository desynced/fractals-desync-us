# Public Research Roadmap: v1.4 to v2.0

Concise public summary of the research roadmap for fractals.desync.us. It separates what is shipped, what is in progress, and what is planned. Roadmap items are targets, not commitments or completed results.

Companion documents: [ARCHITECTURE.md](ARCHITECTURE.md), [VERIFICATION.md](VERIFICATION.md), [EXPERIMENTS.md](EXPERIMENTS.md), and [EXPERIMENT-METHODS.md](EXPERIMENT-METHODS.md).

All text is plain ASCII.

## 1. Shipped: v1.3.1

- Live at https://fractals.desync.us: 14 interactive WebGL2 instruments across geometry, dynamics, post-quantum lattices, coding, isogenies, and multivariate trapdoors, with `/verify`, `/benchmarks`, `/labs`, `/teach`, and classroom materials.
- Released 2026-12-22 from commit `ba2ec9b`. See [../CHANGELOG.md](../CHANGELOG.md).
- Concept DOI: `10.5281/zenodo.25496500`.
- Version DOI: `10.5281/zenodo.25551215` (recorded in `work/release-dois.json` with the archived commit).
- Citation metadata: [../CITATION.cff](../CITATION.cff).

## 2. In progress: v1.4.0 experimental mathematics and research instrumentation

v1.4.0 is developed on the `v1.4-instrumentation` branch (Draft PR #37). It is not merged, released, or deployed.

- Shared instrumentation engine: experiment registry, strict recipe and report schema, deterministic PRNG, canonical hashing and provenance, descriptive statistics, headless runner, Worker client, JSON / CSV / LaTeX exports, additive CLI `experiments` / `experiment` subcommands, a collapsible `[ experiment ]` viewer drawer, and a directly routable `/research` scaffold.
- Hardening (Packet P1-Hardening): report integrity verification, versioned scientific hash payload, prototype-safe normalization, budget ceilings, workload preflight, time-bounded slicing, settle-once worker runs, per-entry default recipes, authoritative provenance, structured clock resolution, and commit-bound version DOI.
- The only executable experiment is the engine fixture `EXP-00-SMOKE`, which verifies the engine and is never a research result.
- The 14 research experiments `EXP-01-001` .. `EXP-14-001` are registered as `NOT_IMPLEMENTED`. Running any of them returns `NOT_IMPLEMENTED` with zero samples. None has results or a baseline dataset yet.

Planned packets (Section 1.2 of the v1.4.0 implementation plan, matching `extensions.plannedPacket` in `site/fractals/experiments/registry.js`):

| Packet | Planned experiments |
|---|---|
| P2 | 07 LWE lattice decoder; 12 exact FRI fold; 10 trace / spectrum; 03 Mandelbox and 04 Quaternion precision fixtures |
| P3 | 09 isogeny spectral graph; 13 Richelot exact fixtures; 11 decoding; 14 rank (09 before 13) |
| P4 | 01 limit-set deformation; 02 bifurcation; 05 sphere packing; 06 Picard; 08 DDE convergence |
| P5 | Cross-entry research portal, publication exports, notebooks, performance and acceptance |
| P6 | Freeze, hostile review, release candidate, explicit sign-off |

The v1.4 exit criterion is one scoped, verified experiment for every entry, or a transparent deferral. See [EXPERIMENT-METHODS.md](EXPERIMENT-METHODS.md) for the method card and dataset requirements.

## 3. Planned: v1.5 to v2.0

| Release | Core capability | Planned outcome |
|---|---|---|
| v1.5 | Exact algebra and verified numerics | Exact core arithmetic (integers, rationals, finite fields, polynomials, Gaussian integers), precision ladders, and enclosure backends on selected domains; exact models separated from visual analogs |
| v1.6 | Adaptive exploration, sensitivity, and anomaly investigation | Deterministic bounded adaptive runner, candidate ledger, held-out validation, anomaly replay |
| v1.7 | Computational topology, spectra, and structural dynamics | Qualified topology and spectral adapters plus cross-entry studies with compatible quantities |
| v1.8 | Scalable reproducible research workflows | Resumable headless execution, artifact manifests, portable run bundles, research notebooks, resource controls |
| v1.9 | Claims, certificates, and publication readiness | Claim registry, proof and certificate checks, counterexample suite, manuscript-grade datasets |
| v2.0 | Integrated computational research environment | Versioned contracts, full coverage ledger, independently reviewed release evidence, stable APIs, teaching compatibility |

Across all releases, evidence types stay distinct (identity, exact instance, certified enclosure, numerical reference, empirical estimate, schematic, unresolved), and success is measured by useful, reusable evidence rather than feature count. No roadmap item claims cryptographic security.
