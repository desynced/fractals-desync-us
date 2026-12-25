---
title: 'fractals.desync: An Offline-First WebGL2 Laboratory for Numerical-vs-Exact Divergence Cartography'
tags:
  - WebGL2
  - computational mathematics
  - post-quantum cryptography
  - reproducibility
  - dynamical systems
  - formal verification
authors:
  - name: Joseph Daniel Ball
    orcid: 0009-0007-3980-6895
    affiliation: 1
affiliations:
  - name: Independent, Gulfport, Mississippi, USA
    index: 1
date: 25 December 2026
bibliography: paper.bib
---

# Summary

fractals.desync is an offline-first interactive WebGL2 computational mathematics, dynamical systems, and post-quantum cryptography laboratory. Its core scientific identity is reproducible numerical-versus-exact divergence cartography: pairing exact algebraic or rational oracles against floating-point, iterative, or physical approximations and mapping precisely where models and solvers fail. Version 2.0.0 organizes the laboratory into a four-silo information architecture (Explore, Research, Learn, and Verify) spanning 14 interactive instruments, a frozen v1.4.0 deterministic experiment baseline, a hardened singular-value Lyapunov estimator (`SVD-LYAP-04-v2`), a 14-entry Web Worker Custom Recipe Runner with zero-storage URL sharing, machine-checked Lean 4 formal proofs [@moura2021lean4] (pure core, zero Mathlib, zero `sorry`, core axioms only), independent SageMath and Python cross-checks, and production CPU/GLSL GPU differential verification. The site deploys statically to Cloudflare Pages with a strict Content-Security-Policy, zero runtime third-party requests, zero cookies or client storage, and plain-ASCII source.

# Statement of need

Interactive visualizations of fractal geometry, dynamical systems, and post-quantum cryptographic primitives [@nist2024fips203; @nist2024fips204; @nist2024fips205] are widespread, yet reproducible tools that treat numerical divergence as a first-class object of study remain rare. Educational and research demos frequently conceal floating-point instability, conflate schematic drawings with cryptographic security proofs, or depend on external cloud backends. fractals.desync provides a single offline-first workbench in which exact algebraic identities, certified bounds, numerical references, empirical estimates, and schematic views remain explicitly separated.

The frozen v1.4.0 experiment engine (`site/fractals/experiments/`) uses shared pure-JS modules, a deterministic BigInt `splitmix64-pcg32-v1` PRNG, canonical sorted-key JSON, and pure-JS SHA-256 recipe and result hashes so identical experiments reproduce bit-for-bit across Node, Chromium, and WebKit. On top of that immutable baseline, v2.0.0 adds a versioned, scale-safe 4x4 SVD Lyapunov instrument (`SVD-LYAP-04-v2`) grounded in classical Lyapunov exponent computation [@benettin1980lyapunov; @dieci1997lyapunov], a Lean 4 formalization of the Entry 04 quaternion Julia finite-step sandwich inequality and step-3 onset lemma (`FINDING-04-002`, building on quaternionic quadratic dynamics [@nakane2002quaternion; @nakane2005quaternion]), and an isolated 14-entry Web Worker Custom Recipe Runner for user-defined exploration without contaminating frozen baseline records.

# Software description

The repository is structured into four functional silos backed by a static site (`site/`), a frozen experiment baseline (`site/fractals/experiments/`), a research module layer (`site/fractals/research/`), a headless Node CLI (`cli/`), formal proofs (`lean/`), and verification suites (`work/`, `notebooks/`) (Figure \ref{fig:overview}):

- **Four-silo architecture:** Explore (`/`), Research (`/findings`, `/research`), Learn (`/teach`, `/learn/pqc`, `/learn/investigate/entry-04`, `/labs`), and Verify (`/verify`, `/benchmarks`).
- **Hardened `SVD-LYAP-04-v2`:** Computes 4x4 quaternion Julia derivative products in Float64 with log-scale rescaling and a one-sided Jacobi SVD using per-column scaling and exponent-gap orthogonalization so extreme singular-value ratios remain finite and unresolved singular values are reported explicitly rather than silently flushed to zero.
- **Lean 4 formalization (`lean/FractalsProofs.lean`, `lean/FractalsProofs/Finding04002.lean`):** 18 principal displayed theorems (24 declarations in `FractalsProofs.lean` plus supporting lemmas in `Finding04002.lean`) covering Entry 04 (`FINDING-04-002` finite-step sandwich upper and lower bounds, 3D invariant-subspace volume-squared identity, step-2 exact saturation, step-3 onset lemma, and an explicit step-3 strict witness over exact `Int` quaternions) together with Entries 07, 10, 11, and 14. All proofs compile on pure Lean 4 core with zero `sorry` and an automated `#print axioms` allowlist audit.
- **14-entry Web Worker Custom Recipe Runner:** Runs user-defined recipes for all 14 entries (`entry-01` through `entry-14`) inside a dedicated module Web Worker with strict schema validation, hard sample/step/wall-clock caps, worker termination on Cancel or timeout, `origin: "custom-user-recipe"` SHA-256 receipts, CSV formula-injection neutralization, JSON import/export, and zero-storage `?recipe=` URL sharing.
- **Four-workflow continuous verification:** GitHub Actions runs `ci` (Node regression, SEO, and build-stamp checks), `verify-lean` (Lean 4 build, plain-ASCII, zero-sorry, and axiom audit), `verify-sagemath` (Entries 09 and 13 isogeny cross-validation in pinned SageMath), and `verify-extended` (frozen SHA-256 baseline manifest, DATA-ATLAS-001 checksums, all 14 independent Python cross-checks, and the 3 Entry 04 SymPy/NumPy verification scripts).

![Overview of divergence cartography in fractals.desync.us v2.0.0. Panel A shows DATA-ATLAS-001 classification rows for Entries 01 through 14, labeled negative, positive, or unresolved. Positive is an entry-specific event label and is not a pooled error rate. Panel B shows the Entry 04 scalar overestimation ratio from work/investigations/entry-04/pilot.csv for the dyadic orbit, the sharp orbit, and the reference classic orbit. The ratio is 1 at steps 1 and 2 and rises from step 3, matching the finite-step sandwich and the step-3 onset of FINDING-04-002.\label{fig:overview}](paper/figure1-overview.png)

# State of the field

General computer-algebra and dynamics packages already cover much of the surrounding mathematics. SageMath [@sagemath] supplies exact algebra, number theory, and arbitrary-precision arithmetic, but it is a general system rather than a browser laboratory that maps where a numerical method departs from an exact oracle. DynamicalSystems.jl [@datseris2018dynamicalsystems] provides Julia tools for chaos and nonlinear dynamics, including Lyapunov exponents, yet it assumes a local Julia environment and does not publish frozen, hash-checked experiment receipts. The Open Quantum Safe project and liboqs [@stebila2017oqs] implement post-quantum algorithms for deployment and benchmarking, not for separating schematic cryptographic drawings from exact checks. fractals.desync fills a distinct gap: a zero-backend, offline-first divergence-cartography lab that pairs those exact and numerical views in the browser, keeps the v1.4.0 baseline frozen, and records machine-checked and independent cross-checks beside the interactive instruments.

# AI usage disclosure

Joseph Daniel Ball is the author of record and set the mathematical scope, the 14 instrument definitions, and the verification standards. Implementation, tests, and documentation were produced with AI coding assistance and treated as draft material. Drafts were reviewed against the live shaders, the shared invariant suite, and the independent verifiers before inclusion. Passing those checks is reproducible verification of stated identities and fixtures, not a formal proof of complete algorithmic correctness.

# References
