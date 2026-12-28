# Changelog

## [2.6.0] - (preview)

Preview on branch v2.6.0-audit-remediation (Draft PR; not merged, deployed, or tagged).

### Fixed (Audit Remediation + v2.5.0 Carryover)

- Single-recipe sharing on /research: imported encodeRecipeToUrlParam, decodeRecipeFromUrlParam, and MAX_RECIPE_BYTES in site/fractals/research/custom-runner-ui.js, failed visibly on malformed links (preventing silent default execution), and added full copy-open-rerun E2E coverage.
- Draft vs. immutable lastRun separation: Export Recipe and Copy Share Link now always validate and serialize the current form draft; editing any parameter, label, timeout, preset, import, or kernel marks prior outputs STALE with an explicit run ID, disables stale downloads/chart exports, and cancels late worker messages.
- Entry 04 incomplete trajectory aggregation: separated worker completion, requested-depth completion, and SVD resolution in custom-runner-core.js, custom-runner-compare.js, and svd-lyapunov.js; primary boundHolds requires complete resolved rows at requested depth (null when 0 completed) and reports prefix diagnostics separately.
- Custom Entry 06 Picard membership: applied the full PSL(2, Z[i]) fundamental domain predicate (t > 0, |x| <= 0.5, |y| <= 0.5, r^2 >= 1, half-domain cut) matching frozen EXP-06, reported iterationExhausted separately, and exposed finalX, finalY, finalT in rows.
- Custom kernel math labels and method cards (runnerVersion 1.1.0, frozen v1.4.0 records unchanged): renamed Entry 02 as a real Henon companion exercise, removed Phi_2/supersingular labels from Entry 09 modular affine-graph walk, documented Entry 08 lag in samples ((tau - 1) * dt) and frozen-delay RK4 substages with a nonconstant-history test, and added a method card per custom kernel.
- CLI verify-receipt: when a wrapped {receipt, result} bundle is supplied, compares the canonical submitted result byte-for-byte against the canonical replay, prints separate receiptReplay and suppliedData outcomes, and fails with exit code 1 on any mutated row, count, or order.
- Entry 04 Lean proof scope unified across investigations-data.js, entry-04/index.html, research.html, verify.html, docs/investigations/entry-04/proof.md, and test_entry04_discovery.mjs while keeping FINDING-04-001 separate.
- Share payloads (recipe=, recipeA=&recipeB=, challenge=) moved to URL #hash fragments with legacy ?query read compatibility; site/sw.js caches canonical static pages without user parameters while preserving versioned asset query strings; privacy copy notes browser history and pasted links.
- Per-kernel chart specifications in custom-runner-compare.js define y-variable, unit, valid-row mask, and limitations, handling interrupted trajectories honestly.
- Mobile UX and 320px overflow: interior hub goal cards collapse into a native drawer, /research adds a sticky jump nav to published runs / Custom Recipe Runner / Compare Two Recipes, and /teach and /benchmarks wrap cleanly at 320px.
- v2.5.0 PQC Decryption Workbench carryover: fixed Honest LWE noise bound copy (18 -> 26), auto-opened #dwResearchDrawer on Verify Solution, passed nBits directly for out-of-order LWE ASCII reveal, removed unused lx and added Honest HQC BCH [15, 7] auto-correction subtitle, and recorded Zenodo v2.5.0 Version DOI 10.5281/zenodo.25661376.
- Synced release documentation and test counts in README.md, HANDOFF.md, CHANGELOG.md, and lean/FractalsProofs.lean header.
- Single preview stamp: 2.6.0 / ?v=68 / desync-v70 (releaseStatus preview).

## [2.5.0] - 2026-12-26

Released live on main (commit 3bcae6e, Zenodo Version DOI 10.5281/zenodo.25661376).

### Added

- Interactive PQC Decryption Workbench on /labs: Honest Toy ML-KEM / LWE step-through decryption with a modular number-line plot, noise injection, and FO re-encrypt check; Honest Toy HQC [15, 7] syndrome decoding with clickable 15-bit tiles.
- Three flawed-implementation recovery challenges with no secret key shown: Challenge 1 (zero-noise LWE, Gauss-Jordan pivot steps mod 3329), Challenge 2 (leaky decryption-failure oracle without the FO check, basis probes and the xr = 833 boundary), and Challenge 3 (HQC early-exit syndrome timing side-channel with a deterministic toy cycle-count chart).
- Pure deterministic core site/fractals/research/pqc-decrypt-core.js and UI site/labs-decrypt.js; shareable ?challenge= links carry custom plaintext only in Mode A, while Mode B links carry only { mode, seed } and pick the hidden word from a fixed 32-word list.
- Progressive disclosure for the workbench: pipeline, oracle log, and Custom Challenge Builder at Practitioner; matrices, noise bounds, and the canonical JSON + SHA-256 receipt at Research. Print-only cheat sheets hide the workbench.
- Unit tests work/test_v25_decrypt_workbench.mjs and browser acceptance work/test_v25_browser.py.
- Single stamp: 2.5.0 / ?v=67 / desync-v69.

## [2.4.1] - 2026-12-26

### Fixed

- L1: printing cheat sheets on /labs hides the hub opener and knowledge-level toggle bar.
- L2: clicking Generate vectors on /labs opens the enclosing drawer to show the JSON and SHA-256 receipt.
- L3: CLI verify-receipt checks the file size before reading and rejects oversized or unreadable files with exit code 2.
- Added regression checks for all three fixes. Single stamp: 2.4.1 / ?v=66 / desync-v68.

## [2.4.0] - 2026-12-25 (preview)

Preview on branch v2.4.0-hub-console (Draft PR; not merged, deployed, or tagged).

### Progressive-disclosure console layout (status pill, KPI cards, collapsible drawers)

- Plain-English "What this page does" opener and four goal cards (Explore, Learn, Audit & Practice, Reproduce & Verify) at the top of /, /learn/pqc, /labs, /research, /verify, and /findings.
- Knowledge level toggle (Intuitive | Practitioner | Research) on every hub, driven by ?level= with zero storage. site/doc-level.js now loads on /, /learn/pqc, /findings, /research, /teach, /labs, /verify, and /benchmarks, and ?level= travels with ?theme= on hub links.
- Surface density follows the level through native <details class="advanced-drawer"> drawers toggled by el.open: Intuitive keeps status pills, the Safe/Flaw toggle, and the live visual up front with sliders, checklists, and tables one click away; Practitioner opens sliders, metrics, and auditor checklists; Research also opens Lean 4 tables, SHA-256 receipts, and formal references. Existing controls are moved into drawers, never duplicated.
- At-a-glance status pills and KPI chips with the (Toy) guardrail, for example "Spec-Compliant (Toy)" and "Flaw Active (Toy)", plus a visible "Reduced-parameter toy model" line in all three modes.
- Guided Next Step trail at the bottom of each hub: /learn/pqc -> /labs -> /research -> /verify -> /.
- Booth Mode (/learn/pqc#demo) takes precedence over html[data-level]: hub console chrome and drawer summaries are hidden and drawers stay open, so the demo canvas stays above the fold.
- The / console is injected by app.js only on the directory route, so the 14 synced viewer index shells change only by the ?v=65 stamp. The 14 WebGL2 viewers and the frozen baseline are untouched.
- Single stamp: 2.4.0 / ?v=65 / desync-v67, releaseStatus preview.

## [2.3.0] - 2026-12-25 (preview)

Preview on branch v2.3.0-pqc-audit-prep-kit (Draft PR; not merged, deployed, or tagged).

### v2.2.0 polish, CLI verify-receipt, offline bundle checksums

- L1: the inline [data-recipe-link] href on /learn/pqc now follows the live slider and flaw state, the same as the Share and Copy Handoff Snippet buttons.
- L2: Lab 1 and Lab 4 Engineer proof lines separate clicking Inject Known Flaw on /learn/pqc from opening the live ?recipe= link on /research to verify the Entry 07 or Entry 13 SHA-256 receipt.
- L3: the Hybrid Wire-Budget bar adds "(in MTU band)" for values from 1,200 B to 1,460 B, and keeps "(over MTU)" above 1,460 B.
- New CLI command node cli/fractals-cli.mjs verify-receipt <receipt.json> (alias --verify-receipt) re-runs the embedded recipe with the deterministic Custom Recipe Runner core and compares recipeHash, resultHash, recipeId, and kernel byte-for-byte. Exit 0 on match, 1 on mismatch, 2 on invalid schema. The downloaded receipt JSON now embeds its recipe so it can be re-run.
- work/build_offline_bundle.py writes SHA256SUMS.txt and AIRGAPPED-README.txt beside offline-bundle.zip, and puts AIRGAPPED-README.txt inside the zip, with the sha256sum -c SHA256SUMS.txt check and the python3 -m http.server launch command.

### /research Custom Recipe Runner upgrades

- Compare Two Recipes mode from ?recipeA=...&recipeB=...: both recipes use the same size and validation guards as ?recipe=, run deterministically, and show side-by-side summaries with deltas (B minus A), including Delta Recovery, Delta Max Residual, and Delta Stretch Ratio, plus a Copy Diff Link button with Copied! feedback.
- "Explain what just happened" takeaway after each run, one sentence built from the actual numeric output and adapted to ?level= (intuitive, practitioner, research). /research loads doc-level.js.
- Export SVG and Export PNG buttons for the run chart. Exports are clean and unwatermarked by default. The opt-in "Include receipt stamp in bottom margin" checkbox is unchecked by default; only when checked does the export stamp recipeId, the short resultHash, and fractals.desync.us in the bottom margin.

### /verify and /learn/pqc

- /verify Trust-Boundary Card, "What Formal Verification Proves vs. What It Doesn't": switchable Lean 4 theorems gf2_syndrome_linear and uov_oil_vanishes beside the modeled code, flagging Proved (exact algebraic invariant) vs. Outside the proof (constant-time execution, memory safety, PRNG entropy, float32 rendering).
- /learn/pqc Labs 1, 2, and 3 gain a Constant-Time vs. Leaky Execution Trace Overlay, labeled as a deterministic toy timing model.
- /learn/pqc "Known PQC Failure Classes" table maps each failure class to its lab tab, entry, and Lean 4 theorem.
- /learn/pqc inline <details> term cards: Voronoi cell, syndrome, implicit rejection, Jacobian, Oil subspace, Barrett reduction.
- Booth Mode hides these additions so the lab canvas stays above the fold.

### /labs PQC Audit Prep Kit

- Printable 1-page code-review cheat sheets for ML-KEM (FIPS 203), ML-DSA (FIPS 204), SLH-DSA (FIPS 205), and HQC, with print buttons and @media print layout.
- Five "Spot the PQC Bug" PR-review diff cards (ML-KEM Compress_d float rounding, ML-DSA skipped rejection loop, HQC early-exit syndrome loop, SIDH torsion exposure, UOV non-invertible mixing) linked to live ?recipe= or #demo-labN reproductions, each with a collapsible instructor key.
- Client-side Wycheproof-style boundary vector generator (ML-KEM q/2 rounding edges and out-of-range coefficients, ML-DSA norm boundary edges, HQC threshold error-weight edges, UOV rank-deficient mixing edges) with deterministic SHA-256 receipts, framed as complementary to NIST ACVP, not a replacement for official ACVP validation.
- Tests: work/test_v23_audit_prep.mjs (static and unit) and work/test_v23_browser.py (browser, run from work/test_browser_acceptance.py).

- Single stamp 2.3.0 / ?v=64 / desync-v66 (releaseStatus preview).

## [2.2.0] - 2026-12-25 (preview)

Preview on branch v2.2.0-pqc-handoff-and-levels (Draft PR; not merged, deployed, or tagged).

### Knowledge levels and Predict-Before-Run on /learn/pqc

- Knowledge-level toggle (Intuitive | Practitioner | Research) driven by ?level= and data-level on <html>, default practitioner. Level copy for all 5 PQC Failure Labs follows the v2.2.0 copy matrix and is shown or hidden with pure CSS. New site/doc-level.js (zero storage, precached by sw.js) sets aria-pressed, updates the URL with history.replaceState while keeping ?theme= and the hash, and carries ?level= alongside ?theme= on internal hub links.
- Each lab card has a 1-click Predict-Before-Run check with instant inline feedback. It never disables lab controls.

### Admin-engineer handoff on /learn/pqc

- 3-line Hybrid Rollout strip above the lab tabs: blend key exchange first (X25519 + ML-KEM-768, HQC as code-based backup), then signatures (Ed25519/ECDSA + ML-DSA-65, UOV/MAYO as research backup), and why SIDH shows hybrid combiners and crypto-agility are required.
- Hybrid Wire-Budget and MTU bar comparing Classical, Hybrid, and Pure PQC byte sizes for public key, ciphertext/signature, and a 3-cert TLS chain model (3 x (public key + signature); KEM rows show public key + ciphertext). ECDSA P-256 uses the 64 B raw public key and 64 B raw signature. A shaded band marks the ~1,200-1,460 B single-packet MTU line.
- Each Auditor's Checklist gains an Admin gate line, an Engineer proof line, and a Copy Handoff Snippet button that copies a plain-ASCII Markdown block (Failure Mode, Admin Gate, Engineer Proof with the live ?recipe= link or #demo-lab2, Hybrid Rollback) with the same Copied! feedback as the share button.
- Booth Mode (/learn/pqc#demo) hides the new extras so the lab canvas stays above the fold.
- Tests: work/test_v22_pqc_handoff.mjs (static and unit) and work/test_v22_pqc_browser.py (browser, run from work/test_browser_acceptance.py).

- Single stamp 2.2.0 / ?v=63 / desync-v65 (releaseStatus preview).

## [2.1.1] - 2026-12-25 (preview)

Preview on branch v2.1.1-gemini-audit-fixes (Draft PR; not merged, deployed, or tagged).

### Gemini audit fixes

- H1: work/frozen_baseline_manifest.sha256 updates only the .github/workflows/ci.yml digest to match the CI timeout bump from 15 to 20 minutes (commit 4f6bd0c). work/test_v16_svd_hardening.mjs gates ci.yml by that digest; its supplementary git diff against 728ff73 no longer lists ci.yml, and its ASCII scan skips binary assets such as paper/figure1-overview.png.
- H2: Lab 5 lab5OilBlockEntry(theta) returns the Oil y^2 block lab5PublicQ(0, 1, theta) instead of the Vinegar x^2 block. It is 0 when the Oil line is exposed (theta = 0).
- M1: Lab 1 lab1Boundaries() reports implEmpty: true when the planted coefficient fails on the compressed path (d = 2 with the off-by-one bug), and the renderer skips the cleared interior and the dashed implementation box. exactLo is -q/4 + 1, the true exact safe range [-15, 15], and the exact oracle wireframe follows it.
- M2: #demo-lab1 .. #demo-lab5 open the matching lab tab on load and on hashchange. Lab 2's button is labeled Copy Lab Link and copies /learn/pqc#demo-lab2. Labs 1, 3, 4, and 5 encode the live slider and flaw state into the copied ?recipe= URL.
- L1: moving the slider in Labs 3, 4, and 5 updates the Spec-Compliant / Inject Known Flaw switch (w >= 4, guess === 62, mix === 0).
- L2: docs and comments say five PQC Failure Lab models including Entry 14 and UOV / MAYO; Lab 5 markup puts the canvas before the controls like Labs 1-4; the Entry 14 Whip 0 preset is marked broken (exposed Oil basis).

### Navigation fixes

- All 14 viewer pages (/slug) shipped an older copy of the index shell. Opening a viewer directly and then using <- index, Escape, or the breadcrumb changed the URL to / inside that document, so the index appeared without the silo nav (Explore, Research, Learn, Verify), the Start Here row, the flagship Failure Atlas link, the theme toggle, the skip link, and the PQC Academy footer link. The 14 viewer shells now match site/index.html exactly, including silo-nav.css.
- The genus-2 viewer (/genus2-richelot-humbert) bound the <- index button twice. When the viewer was opened from an index card, one click called history.back() twice and landed on whatever page came before the index, such as /supersingular-isogeny-expander or the previous browser page. The duplicate handler is removed.
- New work/test_index_return.mjs checks that every viewer shell matches the index shell and that each viewer binds the back button once. New work/test_nav_return_browser.py, run from work/test_browser_acceptance.py, opens every viewer directly and returns to / with the <- index button and checks the home elements, and checks index -> viewer -> browser Back and the genus-2 history case.

- Single stamp 2.1.1 / ?v=62 / desync-v64 (releaseStatus preview).

## [2.1.0] - 2026-12-25 (preview)

Preview on branch v2.1.0-pqc-failure-labs (Draft PR; not merged, deployed, or tagged).

### Commit 1: JOSS housekeeping and PQC Failure Labs 1 and 2

- `work/release-dois.json` records v2.0.0 (`10.5281/zenodo.25632520`, commit `117aba739b88621337d2257e6c77b165c0b550ee`).
- `paper.md` adds an inline `(Figure \ref{fig:overview})` reference in Software description. Only the `paper.md` hash changes in `work/frozen_baseline_manifest.sha256`.
- Lab 1, ML-KEM (FIPS 203) compression and rounding boundary: toy q = 64 model with exact Voronoi safe cell wireframe, compressed implementation grid, red/amber divergence band, raining noisy ciphertext dots, live decryption-failure percentage, Compression Bit-Depth (d) slider, Off-by-One Bug toggle, and an Entry 07 `?recipe=` link.
- Lab 2, ML-DSA (FIPS 204) rejection-sampling leakage: centered safe box, hidden secret s, live signature cloud, centroid drift arrow, Rejection Loop ON/OFF toggle, and Signature Count (N = 10..500) slider.
- `/labs?recipe=<param>` forwards to `/research?recipe=<param>#customRunnerSection`, where the Custom Recipe Runner validates and loads the shared recipe.

### Commit 2: PQC Failure Labs 3 and 4 and Booth Mode

- Lab 3, HQC (Entry 11) syndrome decoding cliff: circular bit ring of 2n = 30 bits with error sparks, parity-check chords, Gallager bit-flipper step playback, and a live error weight versus decoding failure rate waterfall curve with a glowing cursor. Includes an Entry 11 `?recipe=` link.
- Lab 4, SIDH / Castryck-Decru genus-2 splitting (Entry 13): projected morphing genus-2 double torus. Wrong guesses stay tangled in muted blue; the matching guess pinches the waist and flashes gold into two split rings E_1 x E_2. Includes an Entry 13 `?recipe=` link.
- Booth Mode at `/learn/pqc#demo`: accessible tablist across all 4 labs, links to the Failure Atlas and the Custom Recipe Runner, and a compact layout so the lab is above the fold at 360px and 1440px. Handles page load and `hashchange`.
- New `work/test_v21_pqc_labs.mjs`.

### Commit 3: UX and workflow upgrades, and v2.1.0 stamp

- Each of the 14 viewers gets "Open in Custom Runner" (the entry default recipe encoded as `?recipe=` for `/research#customRunnerSection`) and "Failure Atlas Entry" (`/findings#DATA-ATLAS-001`). Lab 1, 3, and 4 recipe links point directly at `/research?recipe=...#customRunnerSection`.
- Custom Recipe Runner preset chips: 2-3 one-click Safe vs. Broken presets per kernel, directly above the parameter form. A chip fills the form and runs the worker.
- KPI strip of up to 4 summary metrics and a compact preview table of the first 5 sample rows, above the raw summary JSON and SHA-256 hashes. The share button shows inline "Copied!" feedback.
- Default themes: terminal on `/` and the 14 viewers; slate on `/findings`, `/research`, `/teach`, `/learn/pqc`, `/learn/investigate/entry-04`, `/labs`, `/verify`, and `/benchmarks`. `?theme=` propagation and paper mode stay available.
- Compact Start Here row on `/`: PQC & Security, Flagship Proof (Entry 04), Verify & Proofs.
- Booth Mode at `/learn/pqc#demo` upgraded to the 5-Lab PQC Flaw & Mitigation Simulator. Tabs: ML-KEM Rounding, ML-DSA Rejection, HQC Cliff, SIDH Splitting, UOV/MAYO Oil.
- Lab 5, UOV / MAYO Oil-subspace rank and polar-form leaks (Entry 14): Spec-Compliant full invertible whipped mixing versus Inject Known Flaw weak mixing that exposes the Oil basis. The vanishing region on the Oil line follows the Lean theorems `uov_oil_vanishes` and `uov_oil_linear_in_oil`. Includes an Entry 14 `?recipe=` link to the Custom Recipe Runner.
- Unified 3-column layout on all 5 labs: segmented Spec-Compliant / Inject Known Flaw switch and sliders on the left, live Canvas 2D divergence visual in the center, and an Auditor's Checklist on the right (What broke, Attack class, Code-review mitigation) with a Share This Failure (?recipe=) button and inline Copied! feedback. Three columns on desktop; stacked on narrower screens with the visual first in Booth Mode so the lab stays above the fold.
- The Start Here PQC & Security button on `/` points to `/learn/pqc#demo`.
- `work/test_v21_pqc_labs.mjs` expanded to all 5 lab models, including Lab 5 and the Entry 14 `?recipe=` round-trip.
- Single stamp `2.1.0` / `?v=61` / `desync-v63` (`releaseStatus: "preview"`). The service worker keeps `cleanResponse` and the install concurrency pool of 10.
- All lab parameters are toy educational values. No real-world cryptanalytic break or side-channel-hardened implementation is claimed.

## [2.0.0] - 2026-12-25 (preview)

Preview on branch v2.0.0-lean-finding-04-002 (Draft PR; not merged, deployed, or tagged).

### Commit 1: Lean 4 formalization of FINDING-04-002

- Added `lean/FractalsProofs/Finding04002.lean` and exposed 6 principal Entry 04 theorems in `lean/FractalsProofs.lean` (`finding04_sandwich_upper`, `finding04_volSq_eq`, `finding04_sandwich_lower`, `finding04_step2_full_stretch`, `finding04_step3_onset`, `finding04_step3_strict_witness`), audited in `lean/AxiomAudit.lean` with zero `sorry`, zero warnings, plain ASCII, and standard Lean core axioms only (18 principal theorems total).
- Updated pinned Lean theorem references in `site/verify.html`, `site/learn/investigate/entry-04/index.html`, and `docs/VERIFICATION.md`.

### Commit 2: All-14 Custom Recipe Runner, ?recipe= URL sharing, and Gemini v1.8.0 audit fixes

- Expanded Web Worker Custom Recipe Runner (`site/fractals/research/custom-runner-core.js`, `custom-runner-ui.js`, `site/research.html`) from 3 kernels to all 14 entries (`entry-01` through `entry-14`), preserving strict schema validation, hard caps, worker termination on timeout/Cancel, `origin: "custom-user-recipe"` SHA-256 receipts, and CSV formula neutralization.
- Added zero-storage `?recipe=` URL sharing (`encodeRecipeToUrlParam`, `decodeRecipeFromUrlParam`, Copy Share Link button) routed through `MAX_RECIPE_BYTES` and `validateCustomRecipe`.
- Fixed H1-new (Entry 11 bit-flipping oscillation -> 100% weight-1 recovery across both e_0 and e_1), M1-new (`site/sw.js` cacheable check before `cleanResponse` + bounded install concurrency pool of 10), M3-new (UI `file.size > MAX_RECIPE_BYTES` guard before `file.text()` and raw-text validation), L1-new (strict `runnerVersion` validation), and the CI frozen-path check for `.github/workflows/verify-extended.yml`.
- Added Node parity regression suite `work/test_v20_custom_runner_all14.mjs`.

### Commit 3: JOSS paper.md/paper.bib overhaul, L1 cleanup, and v2.0.0 stamp

- Updated `paper.md` and `paper.bib` from v1.4.0 to v2.0.0 with verified primary literature (Nakane 2002/2005, Benettin et al. 1980, Dieci et al. 1997, NIST FIPS 203/204/205, de Moura & Ullrich 2021) and updated `work/frozen_baseline_manifest.sha256` only for `paper.md` and `paper.bib` (keeping all 15 frozen v1.4.0 experiment hashes and `site/fractals/experiments/` 0-diff).
- Added root `package.json` with `"engines": { "node": ">=20" }`.
- Single release stamp: `2.0.0` / `?v=60` / `desync-v62` (`releaseStatus: "preview"`), synced across `site/build-meta.json`, `site/fractals/engine.js`, `site/sw.js`, `CITATION.cff`, `README.md`, `docs/ROADMAP.md`, `docs/VERIFICATION.md`, and `work/stamp_build_meta.mjs`.

## [1.8.0] - 2026-12-24 (preview)

Preview on branch v1.8.0-hardening-and-custom-runner (Draft PR; not merged, deployed, or tagged).

### v1.7.1 hardening and audit fixes (commit 1)

- H1: `svd4x4` scales each column by its own largest entry, so a tiny column beside an O(1) column is no longer flushed to zero, and column exponent gaps above 53 are orthogonalized in the small column's own units, never multiplying the small column by an underflowed `pow2(-gap)`. Regression matrices: `[[1e200, 1e-150, 0, 0], [1e200, 2e-150, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]` and `[[1e100, 1e-230, 0, 0], [1e100, -1e-230, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]`.
- H1: `log2SingularValues` is the primary scale-safe output. Finite matrices whose singular values exceed Number.MAX_VALUE (for example 1e308 blocks) keep finite `log2SingularValues` and status OK; `singularValues` reports Infinity for those entries. `rotated = true` moved inside `if (gB !== 0)`.
- H2: `work/run_extended_checks.sh` runs the frozen baseline manifest, the DATA-ATLAS-001 checksums, all 14 Python cross-checks, and the 3 Entry 04 investigation checks.
- M2: `/labs` moves from the Verify silo to the Learn silo; Learn subtabs list Classroom & Worksheets, Entry 04 Investigation, PQC Academy, and Interactive Labs; Verify subtabs list Proof & GPU Verify and Benchmarks.
- M3: Entry 04 BreadcrumbList parent is Learn (`/teach`); skip-to-main-content links on all hub pages; zero-storage `?theme=` propagation across internal hub links, including terminal; fixed-header overlap checked at 360px.
- iOS Safari service worker fix: `site/sw.js` no longer uses `cache.addAll`. Install fetches each PRECACHE entry, rejects non-OK responses, and stores a rebuilt copy whenever `redirected` is true, because Cloudflare Pages answers `.html` paths with a 308 to the clean route. Fetch handling and the `/build-meta.json` network-first path also rebuild redirected cache hits and network responses before `cache.put` and before responding, so navigations such as `/findings` are never served a `redirected: true` response. Regression test: `work/test_sw_redirects.mjs`.
- M4: `work/release-dois.json` records v1.4.0 (10.5281/zenodo.25588503), v1.5.0 (10.5281/zenodo.25606970), and v1.7.0 (10.5281/zenodo.25618318). v1.7.0 wording now says it shipped.

### v1.8.0 Custom Recipe Runner (commit 2)

- New Custom Recipe Runner section on `/research` for Entry 04 (quaternion Julia 4D SVD Lyapunov, SVD-LYAP-04-v2), Entry 07 (LWE Lattice Horizon, 2D decoding), and Entry 11 (HQC syndrome decoding, GF(2) bit flipping).
- Runs in a dedicated module Web Worker (`worker-src 'self'`, no eval). Hard caps on samples, steps, and size; default timeout 5000 ms, maximum 15000 ms; the worker is terminated on timeout (TIMED_OUT) or Cancel (CANCELED).
- Strict schema validation rejects NaN, Infinity, strings where numbers are expected, out-of-bounds values, unknown kernels, unknown fields, and oversized payloads with field errors.
- Deterministic SHA-256 `recipeHash` and `resultHash` over canonical sorted-key JSON. Receipts are tagged `origin: "custom-user-recipe"` with recipe IDs `CUSTOM-04-...`, `CUSTOM-07-...`, `CUSTOM-11-...`, never frozen `EXP-*-001` IDs.
- JSON recipe import (paste or file) and export; result JSON, receipt JSON, and CSV downloads. CSV string cells starting with =, +, -, @, tab, or CR are prefixed with a single quote (formula injection neutralization).
- Node parity and unit tests in `work/test_v18_custom_runner.mjs`.
- Asset query strings `?v=60`, service worker cache `desync-v62`, `releaseStatus: "preview"`. `site/fractals/experiments/` unchanged; frozen manifest 30/30; 15/15 frozen v1.4.0 hashes unchanged.

## [1.7.0] - 2026-12-24

- Concept DOI: 10.5281/zenodo.25496500
- Version DOI: pending Zenodo archival

Four-silo information architecture and declutter pass. v1.7.0 shipped live to https://fractals.desync.us (merged to main as 2243930, PR #41) and was published as GitHub Release v1.7.0.

- Shared static, zero-JS 4-silo top navigation on every non-entry page: Explore (/), Research (/findings), Learn (/teach), and Verify (/verify), with aria-current="page" on the active silo.
- Slim silo sub-tabs: Research (Failure Atlas, Experiments & Provenance), Learn (Classroom & Worksheets, Entry 04 Investigation, PQC Academy), and Verify (Proof & GPU Verify, Interactive Labs, Benchmarks). There is no /glossary route in this tree; the third Learn page is /learn/pqc.
- Removed duplicate cross-site link rows from the home toolbar and from /findings, /research, /teach, /labs, /verify, /benchmarks, and /learn/pqc.
- Standardized the document theme control to one Terminal / Slate / Paper segmented control, including the Explore index, with zero-storage ?theme= behavior preserved.
- Explore home now opens with one intro line, the track filters, the Grid/Lineage toggle, and a single "Flagship: Mathematical Failure Atlas ->" link before the 14 entry cards. Directory notes remain below the gallery.
- /findings keeps the canonical DATA-ATLAS-001 dataset block and atlas graph. /research is titled "Research Experiments & Provenance" and links to /findings#DATA-ATLAS-001 instead of repeating those blocks. Stable fragment ids DATA-ATLAS-001 and atlasGraphSection remain on /research as cross-link targets.
- /labs no longer re-runs the /verify CPU invariant suite; it links to /verify and keeps the four printable labs and the course-alignment table.
- Mobile fixes: separated overlapping desync.us and fractals.desync.us header links at 390px, wrapped the /verify Lean table in a horizontal scroller, and constrained the /benchmarks preset select so the page does not overflow.
- Asset query strings bumped to ?v=58. Service worker cache key desync-v60. releaseStatus stays preview.
- Refreshed title, meta description, Open Graph, and Twitter Card copy on /, /findings, /research, /teach, /labs, /verify, /benchmarks, /learn/pqc, and /learn/investigate/entry-04 so link previews describe the current platform. Canonical and og:url values are unchanged.
- Frozen v1.4.0 baseline preserved: site/fractals/experiments/ unchanged, 15/15 frozen hashes byte-identical. All 23 sitemap URLs unchanged.


## [1.6.0] - 2026-12-24

- Concept DOI: `10.5281/zenodo.25496500`
- Version DOI: pending Zenodo archival

Phase 1: Versioned SVD Lyapunov Hardening on top of v1.5.1 (branch `v1.6.0-svd-hardening`, Draft PR; not merged, deployed, or tagged).

- New additive module `site/fractals/research/svd-lyapunov.js`: pure-JS, zero-dependency 4x4 SVD Lyapunov estimator (repeatable within one JavaScript engine and environment; cross-engine comparisons are tolerance-based and outside the frozen exact-hash contract) under the new versioned method ID `SVD-LYAP-04-v2` (`methodVersion: "2.0.0"`, `baselineMethodId: "EXP-04-001"`, `baselineMethodVersion: "1.0.0"`). Uses a scale-safe one-sided Jacobi SVD (no Gram matrix; input scaled by its largest absolute entry, columns carry binary exponents) and log-scale rescaling of the cumulative derivative product with Kahan compensated log sums, so `log ||J_n||_2` is tracked without overflow or underflow across a wide range of scales. Float64 arithmetic is used throughout; orbit execution, SVD convergence, max-stretch reliability, and per-exponent resolution are reported as separate statuses.
- Side-by-side comparison panel "Versioned SVD Comparison (v1.4.0 Frozen vs v1.6.0 SVD)" on `/learn/investigate/entry-04` (`svd-compare.js`): frozen v1.4.0 scalar surrogate `(1/n) log d_n` versus the Float64 SVD estimate of `(1/n) log ||J_n||_2`, singular values `sigma_1..sigma_4`, the finite-time SVD spectrum, numerical evaluation of the analytically derived `FINDING-04-002` sandwich bound `(d_n^2 e_n)^(1/3) <= ||J_n||_2 <= d_n`, the ratio `R_n = d_n / ||J_n||_2`, and presets including the `Q(sqrt(2))` two-cycle witness (`R_3 > 1`).
- New Node suite `work/test_v16_svd_hardening.mjs` (40 Node test suites total).
- Frozen v1.4.0 baseline preserved: `site/fractals/experiments/` unchanged, 15/15 frozen hashes byte-identical. `FINDING-04-002` remains a derived proposition awaiting review.
- Asset query strings bumped to `?v=57`. Service worker cache key `desync-v59`.
- CSS fix in `site/research.css`: `/research` experiment cards now wrap the 64-character `resultHash` and long file paths / claim identifiers inside the card (grid tracks use `minmax(min(260px, 100%), 1fr)` and the card meta grid uses `minmax(0, 1fr)`, cards and `dl`/`dt`/`dd`/hash elements get `min-width: 0` with `overflow-wrap: anywhere` and `word-break: break-all` on mono hash values), so nothing overflows across card borders at desktop, tablet, or mobile widths.
- Audit remediation (B47-B49, H01-H05, M01-M05, L01-L03): atomic SVD iteration prefix commits, scale-safe 4x4 Jacobi SVD and Frobenius scaling, separate orbit/SVD/max-stretch/per-exponent resolution gating with Kahan log sums and `sigma_4 = e_n` consistency checks, retained `EXP-04-001` `verified`/`maxErr` reporting, constrained two-cycle residual validation, specialized quaternion squaring, fail-closed frozen-hash and ASCII checks in `work/test_v16_svd_hardening.mjs`, restored truncated `site/teach.html` (all 14 primary cards, copy buttons, and `/teach.js?v=57`), fixed `/learn/investigate/entry-04/` vertical scrolling and in-place SVD button focus/arrow-key isolation, responsive `/research` mobile header (320-390px) and `.research-card code` wrapping, shared service worker registration across direct-entry pages, Nakane (2002) prior-art attribution, and metadata/doc hygiene sync.

## [1.5.1] - 2026-12-24

- Concept DOI: `10.5281/zenodo.25496500`
- Version DOI: pending Zenodo archival

Entry 04 Guided Discovery pilot on top of v1.5.0 (PR #39, branch `v1.5.1-entry04-discovery`). Merged to `main` as `728ff73` and deployed to https://fractals.desync.us on 2026-12-24. No git tag, GitHub Release, or Zenodo archive was created for v1.5.1.

- Entry 04 Guided Discovery at `/learn/investigate/entry-04`: a 6-stage investigation (01 Probe, 02 Explain, 03 Orbit, 04 Inspect, 05 Bailout and Drift, 06 Explore) with predict -> manipulate -> check structure, 3-level progressive hints, keyboard navigation, URL-hash sharing, and an in-memory Research Notebook with JSON / CSV export.
- Reusable lesson layer under `site/fractals/lessons/` (`lesson-engine.js` and `lessons-data.js`), kept separate from the viewer tour modules `tour-engine.js` and `tours-data.js`.
- Investigation `INV-04-002` (`methodVersion: "1.0.0"`) with its own identity, never reusing `EXP-04-001` report hashes. Finding `FINDING-04-002` is tagged as a derived proposition awaiting review (paper proof plus SymPy / exact rational arithmetic checks; no Lean verification claimed).
- Reproducible verification scripts and the tightened proof note under `work/investigations/entry-04/` and `docs/investigations/entry-04/`.
- Documentation hygiene sync: `CHANGELOG.md`, `docs/ROADMAP.md`, `README.md`, `HANDOFF.md`, and `docs/VERIFICATION.md` updated for v1.5.0 and v1.5.1. Stage 03 relabeled "03 / DERIVED BOUND"; `pilot.csv` normalized to LF line endings.
- Asset query strings bumped to `?v=56`. Service worker cache key `desync-v58`.

## [1.5.0] - 2026-12-24

- Concept DOI: `10.5281/zenodo.25496500`
- Version DOI: `10.5281/zenodo.25606970` (https://doi.org/10.5281/zenodo.25606970)
- Merged to `main` as `d2f3094` (PR #38).

Research Platform, Mathematical Failure Atlas, and PQC Academy release on top of v1.4.0.

- Research platform: versioned research artifact catalog and registries (`research-index.json`, `finding-registry.json`, `relationship-graph.json`), the `/findings` Research Library with 5 flagship finding briefs, local in-browser Verification Receipts, and InvenioRDM / DataCite metadata exports.
- Mathematical Failure Atlas: 3-style SVG atlas graph on `/research` and the versioned 14-entry dataset package `DATA-ATLAS-001` v1.0.0 with JSON / CSV files, a SHA-256 checksum manifest, and a dataset metadata sidecar.
- `/learn/pqc` Post-Quantum Cryptography Academy: a 6-stage teaching curriculum linking the verified crypto and ZK instruments (07, 09, 11, 12, 13, 14).
- H2 offline fix: `site/sw.js` precaches the full ES module import graph so cold offline navigation works, and fetches `/build-meta.json` network-first with a fallback tied to the cached build.
- Astra 6.3 pre-release audit fixes (atlas control labels and cell keys, Lean theorem inventory, graph exports, receipt validation, event separation, curriculum accuracy, finding briefs, registry join, worker races, privacy wording, theme links, atlas node layout).
- Asset query strings bumped to `?v=55`. Service worker cache key `desync-v57`.

## [1.4.0] - 2026-12-23

- Concept DOI: `10.5281/zenodo.25496500`
- Version DOI: pending Zenodo archival (will be recorded in `work/release-dois.json` once minted)

Reproducible Experiment Engine (14/14) release on top of v1.3.1.

- 14-entry Reproducible Experiment Engine (`EXP-01-001`..`EXP-14-001` plus `EXP-00-SMOKE`): unified recipe schema, deterministic PRNG, Web Worker and headless CLI execution, structured validation, and JSON / CSV / LaTeX exports across `/research` and all 14 viewer drawers.
- Bit-exact cross-runtime parity: zero transcendental `Math.*` calls in experiment math kernels, verified 15/15 `recipeHash` and `resultHash` parity across Node CLI, Chromium, and WebKit.
- Independent verification: 14/14 independent Python provenance and algorithm cross-checks alongside Lean 4 formal proofs and SageMath CI verification, with 15/15 frozen reference hashes documented in `docs/EXPERIMENT-METHODS.md` (`dcfdbeb`).
- Audit and provenance hardening (Gate A + Gate B): concrete executor dispatch with explicit unavailable-backend rejection, canonical sorted-key interchange, strict positional `sampleIndex` validation, separated unresolved-reference denominators in `EXP-03` and `EXP-04`, anchored sample variance in `site/fractals/experiments/stats.js`, CLI entry/recipe conflict checks, measured TeX plots and manifest-preserving CSV exports, and 14/14 registry-driven portal metadata.
- Offline classroom bundle: `work/build_offline_bundle.py` packages a stdlib `serve.py` clean-route server (`/research`, `/labs`, `/teach`, `/verify`, and all 14 viewers) with verified `site/sw.js` precache coverage.
- Entry 02 (`Henon-Atanh Bifolium Totem`) shader symmetry tightening: removed artificial quadrant mirroring so the default view renders the unmirrored full complex plane.
- Asset query strings bumped to `?v=54`. Service worker cache key `desync-v56`.

## [1.3.1] - 2026-12-22

- Concept DOI: `10.5281/zenodo.25496500`
- Version DOI: `10.5281/zenodo.25551215` (`https://doi.org/10.5281/zenodo.25551215`)

WebGL2 lifecycle hardening, sub-resolution timing censoring, and provenance metadata consistency patch on top of v1.3.0.

- WebGL2 context teardown and recovery (P30): audited every WebGL2 context across `site/fractals/invariants.js`, `site/fractals/gpu-verify.js`, `site/fractals/benchmarks.js`, `site/benchmarks.js`, `site/fractals/engine.js`, `site/fractals/a11y.js`, `site/app.js`, and all 14 entry renderers. Added explicit `try ... finally` GPU resource deletion, safe `WEBGL_lose_context?.loseContext()` release (guarded by `!gl.isContextLost()`), canvas backing-store zeroing, `pagehide` / `AbortSignal` cleanup, and rAF pause + remount recovery on `webglcontextlost` / `webglcontextrestored`. Added Playwright regression stress test `work/test_webgl_lifecycle.py`.
- Sub-resolution percentile censoring (P29): added `estimateFrameClockResolutionMs()` and unified `isSubResolutionTiming()` / `formatFrameMsUi()` / `formatFrameMsLatex()` helpers so both exact zero and interpolated quantiles below effective clock resolution (e.g. `0.005 ms` from a 0/1-tick sample mix) are censored consistently across the `/benchmarks` UI table (`< timer res`), LaTeX table (`\textless{} timer res`), and PGFPlots coordinate omission while preserving raw values and `frameClockResMs` / `frameClockTimingQuality` metadata in JSON.
- Version-specific DOI provenance (P31): recorded v1.3.0 Zenodo Version DOI `10.5281/zenodo.25550548` in `CHANGELOG.md`; added validated `--version-doi` support to `work/stamp_build_meta.mjs` while keeping `versionDoi: null` at v1.3.1 build time so BibTeX falls back cleanly to Concept DOI `10.5281/zenodo.25496500` until v1.3.1 mints on Zenodo.
- Author and licensing metadata consistency (P32): standardized author metadata to `Joseph Daniel Ball` (ORCID `0009-0007-3980-6895`) across `CITATION.cff`, `site/fractals/citation-export.js`, `site/app.js`, and release notes, and documented dual licensing (`MIT` for code in `LICENSE`, `CC BY 4.0` for educational and documentation content in `LICENSE-CONTENT`).
- Asset query strings bumped to `?v=53`. Service worker cache key `desync-v54`.

## [1.3.0] - 2026-12-22

- Concept DOI: `10.5281/zenodo.25496500`
- Version DOI: `10.5281/zenodo.25550548` (`https://doi.org/10.5281/zenodo.25550548`)

Scientific Verification & Reproducibility Engine release on top of v1.2.0.

- Formal verification (Lean 4): 12 principal displayed theorems, comprising 18 theorem declarations including supporting lemmas, covering Entries 07, 10, 11, and 14. These establish exact integer unimodular shear determinant identities, Fricke-Vogt invariant preservation under Vieta involution and trace-map iteration, GF(2) Boolean and syndrome linearity identities, and UOV Oil-subspace vanishing and fixed-Vinegar affine structure. An automated `#print axioms` audit enforces an explicit core-axiom allowlist.
- Production CPU/GLSL GPU differential verification: 5 shared production GLSL math kernels in `site/fractals/glsl-kernels.js` (Entries 03, 04, 05, 07, 10) executed into WebGL2 `RGBA32F` render targets (`EXT_color_buffer_float`), compared against Float64 CPU references with strict dimension checks, Kahan-summed RMSE, `maxNormalizedRatio <= 1.0`, and 5 live GPU fault-injection mutation tests in CI.
- Numerical accuracy and conditioning: exact Frobenius condition number `kappa_F(B)` on Entry 07, explicit heuristic sensitivity labeling elsewhere, strict Kahan summation (`kahanSum`), and `Math.sign`-safe bisection.
- Strict scientific recipe import/export: versioned JSON recipes with strict schema validation and verified Browser -> CLI -> Browser round-trip reproducibility.
- Executable Jupyter notebooks verified in CI: `notebooks/01_cli_sweeps_and_residuals.ipynb`, `notebooks/02_post_quantum_verification.ipynb`, and `notebooks/verify_reference.ipynb` executed end-to-end in `ci.yml`.
- Hardware benchmark lab (`/benchmarks`): Quick (10 warmup / 30 measured) and Scientific (30 warmup / 200 measured) presets, asynchronous `EXT_disjoint_timer_query_webgl2` collection with disjoint filtering and frame-clock fallback, adaptive CPU workload calibration (`BELOW_TIMER_RESOLUTION` guard), P50/P95/P99 frame metrics, separate workload completion vs GPU verification summary, and JSON + LaTeX/PGFPlots export.
- Snapshot A / Live B Compare Mode: frozen 2D Snapshot A paired with live WebGL2 Side B across 14 curated scientific A/B comparison presets.
- Scientific citation and publication exports: commit-pinned BibTeX (Concept DOI `10.5281/zenodo.25496500` + deployed commit provenance) and single-pass escaped LaTeX/PGFPlots tables and figures.
- Acceptance gates: 182-transition Playwright navigation suite and deployed-artifact browser acceptance gate (`work/test_deployed_acceptance.py`) verifying `/build-meta.json`, `/benchmarks` (Quick and Scientific), `/verify` (7/7 CPU invariants, 5/5 GPU differential kernels, commit-pinned Lean links), and Viewer + Compare Mode with zero console/page errors.
- Known limitations: WebGL2 shaders run in IEEE-754 Float32 (bounded against Float64 references via combined abs/rel tolerances); software WebGL renderers lack hardware GPU timer queries and may hit coarse frame-clock resolution (`< timer res`); Entry 14 visualizes an R^3/R^4 fixed-Vinegar affine slice rather than finite-field F_q UOV/MAYO signing.
- Asset query strings bumped to `?v=52`. Service worker cache key `desync-v53`.

## v1.2.0 - 2026-12-22

Interactive engine, viewer, CLI, and verification release on top of v1.1.1.

- Engine: Auto dynamic resolution scaling during interaction, true 1/n progressive accumulation, and idle GPU halt after a converged static frame.
- Unified viewer GUI: in-viewer preset switcher, curated snapshots, Reset, camera inertia, and optional performance HUD reporting renders/s.
- Headless math CLI at `cli/fractals-cli.mjs` with `list`, `run`, `sweep`, and `verify --profile quick|extended --json`.
- Measured invariant residuals, tolerances, and margins on `/verify` and `/labs`, plus structured CLI verification reports.
- Seeded property sweeps and targeted fault-injection / negative-control checks (`7 / 7 caught`).
- Automated deploy provenance via `work/stamp_build_meta.mjs` and committed `stamped-at-deploy` build metadata.
- Asset query strings bumped to `?v=44`. Service worker cache key `desync-v45`.

## v1.1.1 - 2026-12-21

Classroom CSV and readout bugfix on top of v1.1.0.

- Entry 12 FRI CSV export emits exactly one row per folding round from the tower state, with seed / mode / domain / degree / blowup / version metadata.
- Entry 09 isogeny CSV export emits exactly one row per walk iteration t = 0..k and notes the automorphism-weighted stationary distribution pi. Lab 1 presets keep Auto-Impulse Loop off and show step / TV telemetry.
- Entry 14 HUD and CSV report ||U^T M_pub U|| beside fixed-coordinate public |M_OO|. CSV export is a CPU snapshot and does not depend on GPU frames.
- `/labs` intro and Lab 2 LOCKED wording match the worksheets. `/verify` links the SageMath GitHub Actions workflow.
- Asset query strings bumped to `?v=37`. Service worker cache key `desync-v37`.

## v1.1.0 - 2026-12-21

Interactive classroom and verification polish on top of the v1.0.0 archival release.

- Interactive tours: Presenter Mode (`P`), clicker `PageDown` / `PageUp`, Return to Step, and Predict -> Manipulate -> Check checkpoints.
- Slate / Paper / Terminal document themes on `/teach`, `/labs`, and `/verify`, with zero storage and optional `?theme=` query state.
- Educator Quick-Start card on `/teach`.
- Independent SageMath script `notebooks/verify_isogenies.sage` for Entry 09 directed Phi_2 multiplicities and Entry 13 Richelot fixtures, with a pinned `sagemath/sagemath:10.10` CI workflow.
- Independent Python `F_p^2` cross-check for Entries 09 and 13 in `notebooks/fp2_isogeny_crosscheck.py`.
- Mathematical issue template and public contributor docs: `CONTRIBUTING.md`, `CHANGELOG.md`, and `AI_USAGE.md`.
- Asset query strings bumped to `?v=36`. Service worker cache key `desync-v36`.

## v1.0.0 - 2026-12-21

Initial archival release of the 14-instrument WebGL2 directory, classroom pages `/teach`, `/labs`, and `/verify`, and the independent Python reference verifier.

- Concept DOI: `10.5281/zenodo.25496500`
- Version DOI: `10.5281/zenodo.25496501`
