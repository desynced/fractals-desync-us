# Public Research Roadmap: v1.4 to v3.0.5

Concise public summary of the research roadmap for fractals.desync.us. It separates what is shipped and verified, what is deployed untagged, what is on the active preview branch, and what is deferred. All text is plain ASCII.

## Release Status Matrix

| Version | Status | Archive / Provenance | Key Capabilities |
|---|---|---|---|
| v1.4.0 | Tagged & frozen | 30/30 `work/frozen_baseline_manifest.sha256`, 15/15 frozen hashes | Immutable experiment baseline (14 entries + 1 smoke) |
| v2.1.0 - v2.3.0 | Merged & deployed | Earlier PQC & Academy milestones | PQC Failure Labs, Booth Mode, progressive-disclosure console layout, CLI `verify-receipt` |
| v2.4.x | Merged & deployed | Audit & offline bundle hardening | Print hygiene, offline bundle checksums, receipt size caps |
| v2.5.0 | Tagged & Zenodo archived | Version DOI `10.5281/zenodo.25661376` (Concept DOI `10.5281/zenodo.25496500`) | Interactive PQC Decryption Workbench (`/labs`) |
| v2.6.0 | Deployed, untagged | Live SHA `45b0222a522749d275107f9947645450b97b6d29` (2026-12-28); `main` `9748e6c` | All 11 external audit remediations, URL `#hash` sharing, immutable `lastRun` |
| v2.7.0 | Tagged, live & Zenodo archived | `655f85b` (`v69`, `desync-v71`), Version DOI `10.5281/zenodo.25719661` | Entry 08 Cubic Hermite DDE (`MG-HERMITE-08-v2`), closed `1.1.0`/`1.2.0` dispatch, CLI `run-custom`, 4 Lean 4 `Hermite08` theorems, Guided Investigation 02 (`/learn/investigate/entry-08`), `/labs` honest replay + strict `{mode, seed}` privacy, staged `paper/joss/` manuscript |
| v2.7.1 | Tagged, live & Zenodo archived | `71ad9ea` (`v70`, `desync-v72`), Version DOI `10.5281/zenodo.25722441` | Strict Entry 08 input validation + stale guards, preserved shared params on `/research` method switch, complete `refinementStudy` notebook export, short-horizon clarity, allowlisted SW cache writes, `/labs` per-frame honest replay, full keyboard focus retention (including Mode B quiz), JOSS bib/count/privacy/metadata fixes |
| v3.0.0 | Tagged, live & Zenodo archived | `8a3d66b` (`v71`, `desync-v73`), Version DOI `10.5281/zenodo.25756298`; Complete 18-entry directory (9 Geometry & Dynamics + 9 Post-Quantum & ZK) | Entry 15 (SLH-DSA / SPHINCS+ Hypertree, FIPS 205), Entry 16 (Falcon / FN-DSA Lattice Trapdoor, FIPS 206 in development / NIST IR 8413), Entry 17 (FHE Noise-Budget Cliff, BFV/CKKS), Entry 18 (Tropical Polytope and p-adic Tree), CLI kernels, exact invariants, OG cards, and verified NIST PQC citations |
| v3.0.1 | Tagged, live & Zenodo archived | `07db1fc` (`v73`, `desync-v76`), Version DOI `10.5281/zenodo.25817338`; Corrective fixes over `v3.0.0` | Copy Recipe and homepage citation from build metadata, Entry 15-18 JSON-LD and Copy Recipe / Copy Embed controls, tour and card wording aligned with scope notes, directory theme and level kept in filter links, mobile [H] overlap, accessibility, print, canonical URL and docs fixes, Entry 18 probe |
| v3.0.2 | Tagged, live & Zenodo archived | `dc4381e` (`v74`, `desync-v77`), Version DOI `10.5281/zenodo.25821121`; Corrective fixes over `v3.0.1` | Teach Beamer exports, build attribution when metadata and loaded assets differ, Entry 02 and Entry 10 presentation, Entry 18 Reset All, tour keyboard focus, directory gallery link |
| v3.0.3 | Tagged, live & Zenodo archived | `63dcb49` (`v76`, `desync-v79`), Version DOI `10.5281/zenodo.25846711`; Polish fixes over `v3.0.2` | Entry 10 lesson numbers, mobile telemetry over open controls, tour slider precision, Research and gallery navigation, Entry 06 Quarto metric carets, embed format and view choice, Entry 03 opening scene, Entry 18 ridge exercise, drawer provenance guard, Entry 06 and 12 subtitle corrections |
| v3.0.4 | Tagged and live | `2827b0c` (`v77`, `desync-v80`); Polish fixes over `v3.0.3` | Release-stamped offline bundle option, two-line custom chart titles and negative-series domain fix, Entry 08 deterministic still refinement, lazy gallery thumbnails, keyboard focus on return, mobile hub orientation, tour step labels and clarity, Entry 08 delay prompt, Entry 15 toy scope, five verified classroom checks |
| v3.0.5 | Tagged, live & Zenodo archived | `62620d1` (`v80`, `desync-v83`), Version DOI `10.5281/zenodo.25874519`; Formula and readout corrections over `v3.0.4` | Ordered smoothstep fades in Entries 01, 04, 10 and 14, CLI reliability inputs for Entries 10, 11, 13 and 17, Entry 08 discrete curvature, Entry 14 square oil solve status, Entry 07 Frobenius norm, exactness wording, and a corrections log |

## Deferred Beyond v2.7.0 (Post-JOSS)

- Weyl residual certification for Entry 04 (requires explicit reference matrix, norm, reconstruction, and orthogonality error accounting).
- Coupled DDE / multi-system streaming accumulators.
- JOSS submission gate: verify > 6 months of sustained public development history (earliest realistic window June 2027 if December 2026 marks first public release), independent clean-room reproduction, and explicit editorial manuscript path selection for `paper/joss/paper.md`.
