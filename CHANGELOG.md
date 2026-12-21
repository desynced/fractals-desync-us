# Changelog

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
