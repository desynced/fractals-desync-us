# HANDOFF (Updated for v3.0.5)

- **v3.0.5 live release (tagged & archived):** `62620d107670348b03fc96813a05fb5cb69c1ccf` (2027-01-01), `v80`, `desync-v83`, Zenodo Version DOI `10.5281/zenodo.25874519`, Concept DOI `10.5281/zenodo.25496500`. Committed build metadata remains `releaseStatus: "preview"` with `versionDoi: null`; the live deployment was stamped `release`.
- **v3.0.5 preview branch:** `fb108-v3.0.5` (`version: "3.0.5"`, `assetVersion: "v80"`, `CACHE_NAME: "desync-v83"`, `releaseStatus: "preview"`, `versionDoi: null`). Offline release bundle `--release` stamping, two-line custom chart titles and negative-series domain fix, Entry 08 deterministic still refinement, lazy gallery thumbnails, keyboard focus on return only, hub mobile first action, tour step labels and prompt clarity, Entry 08 delay prompt, Entry 15 toy scope, and five verified classroom checks on `/teach`.
- **v3.0.3 live release (tagged & archived):** `63dcb49772710ab80401f2d7e01b8988d61e5964` (2026-12-31), `v76`, `desync-v79`, Zenodo Version DOI `10.5281/zenodo.25846711`, Concept DOI `10.5281/zenodo.25496500`. Committed build metadata remains `releaseStatus: "preview"` with `versionDoi: null`; the live deployment was stamped `release`. The originally published v3.0.3 offline ZIP contained the committed preview template. On Dec 31, 2026, the GitHub offline ZIP and SHA256SUMS.txt were replaced with a rebuild that stamps release build metadata; the Zenodo archived copy is unchanged.
- **Offline release packaging:** From a clean checkout of the release commit/tag, run `python3 work/build_offline_bundle.py --release --out <path>` to stamp `build-meta.json` as `release` inside the ZIP without modifying `site/build-meta.json`, and verify the ZIP's `build-meta.json` against the tag commit and asset version before distributing.
- **Upgrade caveat for open tabs:** After an upgrade, reload any viewer tab left open on an older asset version (such as `v74` or `v75`) before collecting experiment results; a new service worker cannot replace JavaScript already running in memory.
- **v3.0.2 live release (tagged & archived):** `dc4381e633e1d60cf99bc87b2a683ef37fe36004` (2026-12-30), `v74`, `desync-v77`, Zenodo Version DOI `10.5281/zenodo.25821121`, Concept DOI `10.5281/zenodo.25496500`. Committed build metadata remains `releaseStatus: "preview"` with `versionDoi: null`; the live deployment was stamped `release`.
- **v3.0.1 live release (tagged & archived):** `07db1fcc46a18b562567eeca150391c2c87a9eab` (2026-12-30), `v73`, `desync-v76`, Zenodo Version DOI `10.5281/zenodo.25817338`, Concept DOI `10.5281/zenodo.25496500`. Committed build metadata remains `releaseStatus: "preview"` with `versionDoi: null`; the live deployment was stamped `release`.
- **v3.0.0 live release (tagged & archived):** `8a3d66bc3c80fcb6c666e7c708190153797ec29b` (2026-12-29), `v71`, `desync-v73`, Zenodo Version DOI `10.5281/zenodo.25756298`, Concept DOI `10.5281/zenodo.25496500`.
- **v2.7.0 live release (tagged & archived):** `655f85b662495ca959d46d5e906fad2ecb151b28` (2026-12-28), `v69`, `desync-v71`, Zenodo Version DOI `10.5281/zenodo.25719661`, Concept DOI `10.5281/zenodo.25496500`.
- **v2.6.0 historical deployment (untagged):** `45b0222a522749d275107f9947645450b97b6d29` (2026-12-28), `v68`, `desync-v70`, verified 11/11 in `docs/audits/v2.6.0-live.md`.
- **v2.7.1 live release (tagged & archived):** `71ad9eabe6505813c8566317b97287a3daf5ad72` (2026-12-28), `v70`, `desync-v72`, Zenodo Version DOI `10.5281/zenodo.25722441`, Concept DOI `10.5281/zenodo.25496500`.
- **Rollback:** Cloudflare Pages keeps immutable deployment URLs; re-promote the `655f85b` (`1ef0763a`) deployment if a cache rollover issue occurs.

# fractals.desync.us contributor notes

Public architecture and development notes for the static WebGL2 directory.

## Site layout

- Domain: https://fractals.desync.us
- Static files live in `site/`.
- Shared viewer modules: `site/fractals/engine.js`, `site/fractals/hash-state.js`, `site/fractals/guided-tour.js`, `site/fractals/tour-engine.js`, `site/fractals/tours-data.js`, `site/fractals/viewer-chrome.js`, `site/fractals/viewer-tools.js`, `site/fractals/snapshots.js`, `site/fractals/math-scope.js`, `site/fractals/invariants.js`, `site/fractals/nearly.js`, `site/fractals/property-sweeps.js`, and `site/fractals/a11y.js`.
- Headless CLI: `cli/fractals-cli.mjs` with kernels in `cli/kernels.mjs`.
- Asset version in this tree: `?v=76`.
- Classroom pages: `/teach`, `/verify`, and `/labs`. Document themes Slate / Paper / Terminal live in `site/doc-theme.js` and `site/doc-theme.css`, with zero storage and optional `?theme=` query state.
- Independent Python verifier: `notebooks/verify_reference.py` and `notebooks/verify_reference.ipynb`, also served at `/notebooks/verify_reference.ipynb`.
- Independent isogeny cross-check: `notebooks/fp2_isogeny_crosscheck.py` and `notebooks/verify_isogenies.sage`.
- Offline cache: `site/sw.js` with cache name `desync-v83`.
- Runtime floor: Node >= 20. CI runs all 71 Node test suites (`work/test_*.mjs`).
- Interactive tours: Presenter Mode (`P` while a tour is open), clicker `PageDown` / `PageUp`, Return to Step, and non-blocking Predict -> Manipulate -> Check checkpoints. Tour presentation state never enters recipe JSON or URL hashes.
- Viewer tools: `[` and `]` jump between entries, named snapshots glide unless reduced motion is on, and `P` toggles the optional performance HUD when no tour is open.

## Standing rules

- Use plain ASCII punctuation only (hyphens, colons, straight quotes, standard dots) in copy, UI labels, comments, and HTML.
- Keep all 18 entries and URL slugs intact.
- Keep index cards, subtitles, and meta/OG descriptions accurate to what each live shader renders.
- Every PR targets `main` directly.
- Keep verification lean.

## Live entries

1. `01` Twin-Spiral Kleinian Column (`/twin-spiral-kleinian-column`)
2. `02` Henon-Atanh Bifolium Totem (`/henon-atanh-bifolium-totem`)
3. `03` 3D Mandelbox Cathedral (`/mandelbox-cathedral`)
4. `04` 4D Quaternion Julia (`/quaternion-julia-4d`)
5. `05` Apollonian Crystal Tunnel (`/apollonian-crystal-tunnel`)
6. `06` Hyperbolic H3 Modular Honeycomb (`/hyperbolic-modular-honeycomb`)
7. `07` LWE Lattice Horizon (`/lwe-lattice-horizon`)
8. `08` Delay-Differential Silk Attractor (`/delay-differential-silk-attractor`)
9. `09` Supersingular Isogeny Expander (`/supersingular-isogeny-expander`)
10. `10` Fricke-Vogt / KKT Quasicrystal Cavity (`/fricke-vogt-quasicrystal-cavity`)
11. `11` HQC / Quasi-Cyclic Syndrome Decoding (`/hqc-syndrome-decoding`)
12. `12` ZK-STARK / FRI Polynomial Folding (`/fri-polynomial-folding`)
13. `13` Genus-2 / Superspecial Richelot Isogenies and Humbert Slice (`/genus2-richelot-humbert`)
14. `14` Multivariate Quadratic Trapdoor (UOV / MAYO) (`/multivariate-quadric-trapdoor`)
15. `15` SLH-DSA / SPHINCS+ Hypertree (`/slh-dsa-hypertree`)
16. `16` Falcon / FN-DSA Lattice Trapdoor (`/falcon-fndsa-lattice`)
17. `17` FHE Noise-Budget Cliff (`/fhe-noise-budget-cliff`)
18. `18` Tropical Polytope and p-adic Tree (`/tropical-padic-tree`)

Index tracks: Geometry and Dynamics (`01`, `02`, `03`, `04`, `05`, `06`, `08`, `10`, `18`) and Post-Quantum and ZK (`07`, `09`, `11`, `12`, `13`, `14`, `15`, `16`, `17`). The index also has a `[ Grid | Lineage ]` view toggle.

## Local development

```bash
python3 -m http.server 8000 --directory site
node work/test_invariants.mjs
python3 work/build_offline_bundle.py --check
python3 notebooks/verify_reference.py
python3 notebooks/fp2_isogeny_crosscheck.py
node work/test_recipe_tour.mjs
node work/test_cli.mjs
node cli/fractals-cli.mjs list
node cli/fractals-cli.mjs run 11 --param t=6 --seed 3 --format json
node cli/fractals-cli.mjs sweep 07 --param skew --from 0 --to 1.2 --steps 5 --format csv
node work/test_mutations.mjs
node work/test_camera_inertia.mjs
node work/stamp_build_meta.mjs --check
node work/test_property_sweeps.mjs
node cli/fractals-cli.mjs verify --profile quick --json
node cli/fractals-cli.mjs verify --profile extended --json
```

When adding a fractal, follow `ADDING-FRACTALS.md` and bump the `?v=` asset query strings together, including `site/sw.js`.

## License

Code is MIT (`LICENSE`). Labs worksheets, math and scope prose, and Paper Mode figures are CC BY 4.0 (`LICENSE-CONTENT`).
