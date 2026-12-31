# fractals.desync.us

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25496500.svg)](https://doi.org/10.5281/zenodo.25496500)

Interactive WebGL2 directory of 18 mathematical instruments by Joseph Ball.

Live site: https://fractals.desync.us

Current release target: v3.0.3 preview (polish fixes over released v3.0.2). Released v3.0.2 (corrective fixes over released v3.0.1: Teach Beamer exports, build attribution when metadata and loaded assets differ, Entry 02 and Entry 10 presentation, Entry 18 Reset All, tour keyboard focus, directory gallery link; Zenodo Version DOI 10.5281/zenodo.25821121). Released v3.0.1 (corrective fixes over released v3.0.0: Copy Recipe and homepage citation provenance from build metadata, Entry 15-18 structured metadata and Copy Recipe / Copy Embed controls, tour and card wording aligned with the scope notes, directory theme and level kept in filter links, mobile control overlap, accessibility, print and docs fixes). Released v3.0.0 (adds Entries 15-18: SLH-DSA / SPHINCS+ Hypertree, Falcon / FN-DSA Lattice Trapdoor, FHE Noise-Budget Cliff, and Tropical Polytope and p-adic Tree, expanding the directory to 18 interactive instruments while preserving the frozen 14-entry v2.7.1 scientific baseline and historical Zenodo DOI).

## Entries

Geometry and Dynamics:

1. `01` Twin-Spiral Kleinian Column (`/twin-spiral-kleinian-column`)
2. `02` Henon-Atanh Bifolium Totem (`/henon-atanh-bifolium-totem`)
3. `03` 3D Mandelbox Cathedral (`/mandelbox-cathedral`)
4. `04` 4D Quaternion Julia (`/quaternion-julia-4d`)
5. `05` Apollonian Crystal Tunnel (`/apollonian-crystal-tunnel`)
6. `06` Hyperbolic H3 Modular Honeycomb (`/hyperbolic-modular-honeycomb`)
7. `08` Delay-Differential Silk Attractor (`/delay-differential-silk-attractor`)
8. `10` Fricke-Vogt / KKT Quasicrystal Cavity (`/fricke-vogt-quasicrystal-cavity`)
9. `18` Tropical Polytope and p-adic Tree (`/tropical-padic-tree`)

Post-Quantum and ZK:

1. `07` LWE Lattice Horizon (`/lwe-lattice-horizon`)
2. `09` Supersingular Isogeny Expander (`/supersingular-isogeny-expander`)
3. `11` HQC / Quasi-Cyclic Syndrome Decoding (`/hqc-syndrome-decoding`)
4. `12` ZK-STARK / FRI Polynomial Folding (`/fri-polynomial-folding`)
5. `13` Genus-2 / Superspecial Richelot Isogenies and Humbert Slice (`/genus2-richelot-humbert`)
6. `14` Multivariate Quadratic Trapdoor (UOV / MAYO) (`/multivariate-quadric-trapdoor`)
7. `15` SLH-DSA / SPHINCS+ Hypertree (`/slh-dsa-hypertree`)
8. `16` Falcon / FN-DSA Lattice Trapdoor (`/falcon-fndsa-lattice`)
9. `17` FHE Noise-Budget Cliff (`/fhe-noise-budget-cliff`)

URL slugs stay stable. Index cards keep the original entry numbers.

## Classroom pages

- `/teach` is the educator portal: 14 core classroom-mapped instruments from the 18-entry directory by academic subject, with demo presets, exercises, and copyable Quarto / Beamer slides.
- `/verify` runs the shared invariant suite in the browser and can download a JSON report.
- `/labs` has four printable 1-page mini-labs for entries 09, 11, 12, and 14, plus a course-alignment table.
- `/notebooks/verify_reference.ipynb` is the downloadable independent Python reference verifier.
- `/notebooks/verify_isogenies.sage` is the downloadable SageMath isogeny cross-check for entries 09 and 13.
- The research experiments on `/research` and the Custom Recipe Runner cover Entries 01 through 14; Entries 15 through 18 have the interactive viewer, the CLI, and unit tests.
- `/teach`, `/labs`, and `/verify` default to the Slate document theme. Switch with the header toggle or `?theme=slate`, `?theme=paper`, or `?theme=terminal`. Theme state is in-memory plus the query string only.

## Offline classroom mode

The site registers a zero-telemetry service worker (`site/sw.js`) that caches local assets only. For an air-gapped lab:

```bash
python3 work/build_offline_bundle.py
unzip offline-bundle.zip
python3 serve.py 8000
```

Then open `http://127.0.0.1:8000/`. Do not open `index.html` as a `file://` URL.

## Local development

```bash
python3 work/build_offline_bundle.py
python3 -m zipfile -e offline-bundle.zip .local-offline
python3 .local-offline/serve.py 8000 --dir site
```

Open `http://127.0.0.1:8000/`. Asset URLs use `?v=76` (service worker cache `desync-v79`).

Runtime floor: Node >= 20 for the headless CLI and the 66 Node test suites (`work/test_*.mjs`). Python 3 is used for the reference verifiers and bundle checks.

Headless CLI (no graphics):

```bash
node cli/fractals-cli.mjs list
node cli/fractals-cli.mjs run 11 --param t=6 --seed 3 --format json
node cli/fractals-cli.mjs sweep 07 --param skew --from 0 --to 1.2 --steps 5 --format csv
node cli/fractals-cli.mjs verify --profile quick --json
node cli/fractals-cli.mjs verify --profile extended --json
```

`node cli/fractals-cli.mjs run --recipe <file>` replays an exported viewer recipe. For Entries 07, 09 and 11-18 it computes the same model result as the viewer HUD (`resultScope: viewer`). For Entries 01-06, 08 and 10 it runs a separate diagnostic probe (`resultScope: diagnostic`). See [docs/VERIFICATION.md](docs/VERIFICATION.md) for replay scope and playback link behavior.

Invariant CI:

```bash
node work/test_invariants.mjs
python3 notebooks/verify_reference.py
python3 notebooks/fp2_isogeny_crosscheck.py
```

## License

- Code: MIT. See `LICENSE`.
- Labs worksheets, `[ math & scope ]` educational prose, and exported Paper Mode figures: CC BY 4.0. See `LICENSE-CONTENT`.

## Citation

See `CITATION.cff`.

- Concept DOI (all versions): `10.5281/zenodo.25496500` (https://doi.org/10.5281/zenodo.25496500)
- v1.0.0 Version DOI: `10.5281/zenodo.25496501` (https://doi.org/10.5281/zenodo.25496501)
- v1.1.0 Version DOI: `10.5281/zenodo.25500353` (https://doi.org/10.5281/zenodo.25500353)
- v1.3.0 Version DOI: `10.5281/zenodo.25550548` (https://doi.org/10.5281/zenodo.25550548)
- v1.3.1 Version DOI: `10.5281/zenodo.25551215` (https://doi.org/10.5281/zenodo.25551215)
- v1.5.0 Version DOI: `10.5281/zenodo.25606970` (https://doi.org/10.5281/zenodo.25606970)
- v1.7.0 Version DOI: `10.5281/zenodo.25618318` (https://doi.org/10.5281/zenodo.25618318)
- v2.0.0 Version DOI: `10.5281/zenodo.25632520` (https://doi.org/10.5281/zenodo.25632520)
- v2.5.0 Version DOI: `10.5281/zenodo.25661376` (https://doi.org/10.5281/zenodo.25661376)
- v2.7.0 Version DOI: `10.5281/zenodo.25719661` (https://doi.org/10.5281/zenodo.25719661, commit `655f85b662495ca959d46d5e906fad2ecb151b28`)
- v2.7.1 Version DOI: `10.5281/zenodo.25722441` (https://doi.org/10.5281/zenodo.25722441, commit `71ad9eabe6505813c8566317b97287a3daf5ad72`)
- v3.0.0 Version DOI: `10.5281/zenodo.25756298` (https://doi.org/10.5281/zenodo.25756298, commit `8a3d66bc3c80fcb6c666e7c708190153797ec29b`)
- v3.0.1 Version DOI: `10.5281/zenodo.25817338` (https://doi.org/10.5281/zenodo.25817338, commit `07db1fcc46a18b562567eeca150391c2c87a9eab`)

## v2.7.0 Quickstart, DOIs & Staged JOSS Manuscript

- **CLI custom replay example:** `node cli/fractals-cli.mjs run-custom <recipe.json> > bundle.json && node cli/fractals-cli.mjs verify-receipt bundle.json` (emits `{recipe, result, receipt}` and verifies canonical replay byte-for-byte).
- **DOIs:** Concept DOI `10.5281/zenodo.25496500` (general citation); archived `v3.0.1` Version DOI `10.5281/zenodo.25817338` (commit `07db1fcc46a18b562567eeca150391c2c87a9eab`, 2026-12-30); archived `v3.0.0` Version DOI `10.5281/zenodo.25756298` (commit `8a3d66bc3c80fcb6c666e7c708190153797ec29b`, 2026-12-29); archived `v2.7.1` Version DOI `10.5281/zenodo.25722441` (commit `71ad9eabe6505813c8566317b97287a3daf5ad72`, 2026-12-28); archived `v2.7.0` Version DOI `10.5281/zenodo.25719661` (commit `655f85b662495ca959d46d5e906fad2ecb151b28`, 2026-12-28); archived `v2.5.0` Version DOI `10.5281/zenodo.25661376`. `v2.6.0` was deployed untagged at `45b0222a522749d275107f9947645450b97b6d29` (2026-12-28). Historical Version DOIs remain bound to their archived commits and are never reassigned to subsequent commits.
- **Manuscript selection:** Root `paper.md` and `paper.bib` remain frozen in `work/frozen_baseline_manifest.sha256`. The updated v2.7.0 JOSS manuscript is staged at `paper/joss/paper.md` and `paper/joss/paper.bib`.
