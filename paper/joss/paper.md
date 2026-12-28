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
date: 28 December 2026
bibliography: paper.bib
---

# Summary

fractals.desync is an offline-first, zero-backend interactive WebGL2 laboratory for computational mathematics, dynamical systems, and post-quantum cryptography (PQC). Its core scientific methodology is reproducible numerical-versus-exact divergence cartography: pairing exact algebraic, rational, or high-precision reference oracles against floating-point, iterative, or discretized numerical methods to isolate where and why approximations diverge. Version 2.7.0 consolidates 14 interactive WebGL2 instruments, an immutable v1.4.0 baseline of 15 deterministic experiments, a versioned Web Worker Custom Recipe Runner with offline CLI replay, two guided discovery investigations (Entry 04 quaternion Julia SVD Lyapunov bounds and Entry 08 Mackey-Glass cubic Hermite delay-differential history interpolation), interactive PQC failure and decryption workbenches, and narrow machine-checked Lean 4 proofs [@moura2021lean4].

# Statement of Need

Numerical visualizations in dynamical systems and cryptography often conflate artistic rendering with quantitative verification, hiding step-size artifacts, delayed-history approximations, or broken cryptographic assumptions behind unversioned parameters. Researchers and instructors need tools that keep the interactive visual instrument tightly coupled to deterministic, inspectable, and independently replayable numerical experiments. In post-quantum migration teaching, practitioners likewise need concrete, safe toy models that show why noise omission, decryption-oracle leaks, or non-constant-time decoding break lattice and code-based schemes without exposing production secrets or requiring server infrastructure.

The platform operates as a static website with zero application telemetry, zero persistent user-data storage, and no application backend. Offline caching is restricted to allowlisted static assets. Every custom run emits a canonical SHA-256 recipe and result digest that can be reproduced locally in a headless Node CLI, cross-checked against independent Python and SageMath reference implementations, and separated cleanly from frozen historical baselines.

# State of the Field

General-purpose computer algebra and numerical environments such as SageMath [@sagemath], SymPy [@meurer2017sympy], NumPy [@harris2020array], and MATLAB's DDE solvers [@shampine2001solving] provide mature back-end computation, while interactive web tools like Shadertoy and Desmos excel at accessible visualization. Dedicated dynamical-systems packages rarely package browser-native WebGL2 rendering alongside deterministic SHA-256 receipt replay, zero-storage URL fragment sharing, and formal algebraic identity checks in one self-contained artifact.

In delay-differential equations, Mackey and Glass [@mackey1977oscillation] introduced the scalar physiological feedback model now standard across nonlinear dynamics benchmarks, and Shampine and Thompson [@shampine2001solving] established continuous cubic Hermite history interpolation for fixed- and variable-step DDE integration. fractals.desync complements rather than replaces general-purpose solvers: it pairs a scalar cubic Hermite DDE companion (`MG-HERMITE-08-v2`) directly against a legacy frozen-delay substage method (`MG-FROZEN-08-v1`) so learners and researchers can isolate one numerical choice, predict when it matters, and verify exact discrepancies offline.

# Software Design and Architecture

The platform is organized into four static navigation silos: Explore (14 WebGL2 instruments), Research (frozen experiment catalog, Custom Recipe Runner, and A/B diff comparator), Learn (classroom worksheets, PQC Academy, PQC Failure Labs, Booth Mode, Decryption Workbench, and Guided Investigations), and Verify (browser/CLI/Lean/SageMath provenance and trust boundaries).

A strict immutability contract separates frozen baseline science from new numerical methods. Thirty baseline artifacts tracked in `work/frozen_baseline_manifest.sha256` and 15 bit-exact experiment hashes in `site/fractals/experiments/` remain untouched across releases. In v2.7.0, the Custom Recipe Runner uses a closed dispatch table over `(kernel, runnerVersion, methodId)`. Legacy `1.1.0` recipes (including unversioned historical links) replay byte-identically, while new Entry 08 recipes explicitly construct `runnerVersion: "1.2.0"` and `methodId: "MG-HERMITE-08-v2"`. Unknown fields, mismatched tuples, and implicit upgrades fail closed.

The Entry 08 cubic Hermite solver (`site/fractals/research/mackey-glass-v2.js`) fixes physical delay `D = (tau - 1) * H` (`H = 0.025`) and horizon `T = steps * H` across refinement levels `r in {1, 2, 4}` (`h = H / r`, `L = (tau - 1) * r`). It enforces constant prehistory `x(t) = x0` for `t <= 0` without interpolating across the initial derivative jump at `t = 0`, stores accepted `(x_i, F(x_i, d1))` pairs in an integer-tagged ring buffer, evaluates the cubic Hermite midpoint for RK4 stages `k2` and `k3`, and accumulates oscillation span on the common observation grid `i = 0, r, ..., steps * r`. Independent 60-digit `Decimal` cross-checks (`work/check_dde08.py`) verify node-by-node agreement within `1e-11 * (1 + |ref|)`, analytical first-interval `O(h^4)` step-halving on `[0, D]`, and fine `r = 32, 64` reference consistency.

Formal verification in `lean/FractalsProofs/` uses Lean 4 core only (no Mathlib, zero `sorry`, core axioms only). The historical proof suite contains 18 principal theorems, including six exact integer-quaternion statements for FINDING-04-002. Version 2.7.0 adds four audited statements covering integer-scaled cubic Hermite identities and delayed history index causality (`FractalsProofs.Hermite08`: left and right endpoint evaluation, the midpoint formula `P(2, 1) = 4*(a+b) + u - v`, and delayed-history causality `n - L + 1 <= n`). Scope copy across `/verify` and `/research` explicitly states that these algebraic identities do not certify JavaScript floating-point error bounds or attractor convergence.

The CLI (`cli/fractals-cli.mjs`) provides `run-custom <recipe.json>` and `verify-receipt <bundle.json>`, validating both receipt replay and canonical submitted result integrity with strict pre-parse byte caps. The application collects zero application telemetry and writes zero persistent user data: share payloads use URL `#hash` fragments only (with legacy `?` read compatibility), and the service worker restricts Cache Storage writes to allowlisted static paths and recognized asset versions without user parameters (independent of hosting-provider transport headers).

# Research Impact and Teaching

Across v2.1 through v2.7, the Learn silo expanded with PQC Failure Labs, Booth Mode, and the PQC Decryption Workbench (`/labs`) covering toy ML-KEM/LWE (referencing NIST FIPS 203 [@nist2024fips203] context) and toy HQC `[15, 7]` BCH syndrome decoding. These interactive labs teach structural failure boundaries (noise omission, leaky decryption oracles, and non-constant-time early exits) while explicitly labeling toy parameters and restricting share links to allowlisted `{mode, seed}` fragments so user text never leaks into URLs.

The two Guided Investigations (`/learn/investigate/entry-04` and `/learn/investigate/entry-08`) share a reusable Predict-Manipulate-Check lesson engine with progressive hints, accessible no-canvas tables, in-memory notebooks (cleared on reload and formula-neutralized on CSV export), paired `/research` A/B handoff, and offline CLI replay. All claims are backed by measured discrepancies and deterministic artifacts rather than inferred usage; external clean-room reproduction and six-month public history milestones are tracked transparently in `docs/ROADMAP.md` and `docs/VERIFICATION.md`.

# AI Usage Disclosure

AI coding and review assistants were used during development for drafting shaders, test suites, documentation synchronization, and adversarial code audits. Every mathematical contract, numerical cross-check, Lean 4 proof, and release gate was validated locally by the human author through deterministic Node test suites, 60-digit Python `Decimal` references, SageMath scripts, Lean 4 kernel compilation with axiom audits, and Playwright browser acceptance tests. Full tool-by-task disclosure is maintained in `AI_USAGE.md`.

# Acknowledgements

The author thanks open-source contributors behind Lean 4, SageMath, NumPy, SymPy, and Playwright, and acknowledges the prior-art authors whose mathematical formulations underpin the 14 instruments and guided investigations.
