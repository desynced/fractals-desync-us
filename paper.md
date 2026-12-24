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
date: 24 December 2026
bibliography: paper.bib
---

# Summary

fractals.desync is an offline-first interactive WebGL2 computational mathematics, dynamical systems, and post-quantum cryptography laboratory. Its core scientific identity is reproducible numerical-versus-exact divergence cartography: pairing exact algebraic or rational oracles against floating-point, iterative, or physical approximations and mapping precisely where models and solvers fail. The current release (v1.4.0) ships 14 instruments, a deterministic headless experiment engine, a graphics-free Node CLI, independent Python and SageMath cross-checks, Lean 4 formal proofs (zero Mathlib, axiom-audited), production CPU/GLSL GPU differential verification, classroom portals, and air-gapped offline bundles. The site is a static Cloudflare Pages deployment with a strict Content-Security-Policy, zero runtime third-party requests, zero cookies or localStorage, and plain-ASCII source.

# Statement of need

Interactive visualizations of fractal geometry, dynamical systems, and post-quantum primitives are common. Systematic, reproducible tools that treat numerical divergence as the primary object of study are not. Most classroom or research demos either hide floating-point failure modes, claim cryptographic security from schematic visualizations, or require network access and external dependencies. fractals.desync supplies a single offline-first environment in which exact identities, certified enclosures, numerical references, empirical estimates, and schematic views remain distinct. The deterministic experiment engine (shared modules, BigInt splitmix64-pcg32-v1 PRNG, canonical JSON + pure-JS SHA-256 recipe and result hashes, cooperative runner, Web Worker and CLI backends) makes the same numerical-versus-exact comparison reproducible across Node, Chromium, and WebKit. Formal and independent verification tiers (Lean 4, SageMath, Python provenance cross-checks, GPU differential tests) bound the claims that can be made. The result is a teaching and research instrument whose epistemic scope is explicit and whose computational forensics are checkable without trusting the visual output.

# Software description

The repository is organized around a static site (`site/`), a shared experiment engine (`site/fractals/experiments/`), a headless CLI (`cli/`), verification suites (`work/`, `notebooks/`, `lean/`), and reference documentation (`docs/`). All 14 instruments are available as interactive WebGL2 viewers and as registered experiments that share the same recipe schema, PRNG, and hash functions. Classroom pages (`/teach`, `/labs`, `/verify`, `/research`, `/benchmarks`) and an offline bundle builder support air-gapped use. The verification stack comprises Node regression suites, independent Python and SageMath cross-checks, Playwright WebGL2 acceptance and GPU differential tests, and Lean 4 proofs currently covering entries 07, 10, 11, and 14. No experiment math kernel uses transcendental `Math.*` calls, preserving bit-exact parity across engines. Detailed method cards, architecture maps, and reproduction commands appear in `docs/EXPERIMENT-METHODS.md`, `docs/ARCHITECTURE.md`, and `docs/VERIFICATION.md`.

# References
