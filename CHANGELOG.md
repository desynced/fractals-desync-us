# Changelog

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
