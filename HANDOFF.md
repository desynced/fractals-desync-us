# fractals.desync.us Handoff Brief

## Live Site & Deploy
- Domain: https://fractals.desync.us
- Cloudflare Pages project: `fractals-desync-us` (Account ID `af4ca94ea3ee6ac3f9e684b7a54b9261`, `desync.us` zone ID `6424a46f19d950c97a63bb2eff2b30f6`).
- NEVER touch the main `desync.us` site or the `dsync` Pages project.
- Deploy command (requires Joe's explicit approval before deploying live):
  ```bash
  CLOUDFLARE_API_TOKEN="$CF_DEPLOY_TOKEN" WRANGLER_CACHE_DIR=/workspace/.wr-cache npx wrangler pages deploy site --project-name fractals-desync-us --branch main --commit-dirty=true
  ```
- Asset version in this tree: `?v=31` (14 indexed entries, shared `site/fractals/hash-state.js`, `site/fractals/engine.js`, `site/fractals/guided-tour.js`, `site/fractals/viewer-chrome.js`, `site/fractals/math-scope.js`, and `site/fractals/invariants.js`, 0 non-ASCII characters). Do not deploy live without Joe's explicit approval. Academic and scientific upgrades: math and scope drawers, numeric slider entry, copy recipe JSON, CSV sparklines on 09/11/12/13/14, inquiry tour prompts, `?embed=1`, viewer `frame-ancestors` CSP, public `/verify`, and `CITATION.cff`.

## Standing Rules for This Project
- Use plain ASCII punctuation only (hyphens, colons, straight quotes, standard dots) in all copy, UI labels, comments, and HTML. No em-dashes or special unicode punctuation.
- Keep index cards, subtitles, and meta/OG descriptions strictly accurate to what each live shader renders.
- GitHub repo stays private (`desynced/fractals-desync-us`). Every PR targets `main` directly (never stacked PRs). Merge with merge commit (`--merge`). Never ask Joe to click Submit on a PR; open PRs directly.
- Keep verification lean and fast (avoid slow SwiftShader full-page Playwright screenshot retry loops that burn usage).
- For heavy coding updates, offload work to the Jetson (`grok` CLI via GrokPlane jobs API using `/home/box/secrets/grokplane-jobs-access.env`) or Cursor Cloud Agents, as Joe requested on Dec 19, 2026.

## Live Entries (as of ?v=31 in this tree)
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
13. `13` Genus-2 / Superspecial Richelot Isogenies & Humbert Slice (`/genus2-richelot-humbert`)
14. `14` Multivariate Quadratic Trapdoor (UOV / MAYO) (`/multivariate-quadric-trapdoor`)

Index tracks: Geometry & Dynamics (`01`, `02`, `03`, `04`, `05`, `06`, `08`, `10`) and Post-Quantum & ZK (`07`, `09`, `11`, `12`, `13`, `14`). Filter pills and grouped section headers keep original entry numbers and URL slugs. The index also has a `[ Grid | Lineage ]` view toggle; Lineage (`?view=lineage`) draws the 01-14 math threads as inline SVG.

## Convergent Gemini + ChatGPT Review Priorities (Dec 19, 2026)
### Existing 6 Shaders
- **03 Mandelbox Cathedral (top visual priority):** Add a matte-obsidian / restrained-gold material preset with reduced specular/volumetric clutter so macro recursive geometry reads clearly; add an interior nave camera preset; clamp raymarch step size conservatively when Fold Twist is non-zero (`1 / (1 + |twist| * k)` or local Jacobian bound) so thin walls do not overstep.
- **04 Quaternion Julia:** Add 4D hyperplane rotation controls (`XW`, `YW`, `ZW` Givens rotations) before slicing rather than linear `W` translation alone; adjust default framing so the sculpture does not hide behind the right-hand HUD; optionally add Beer-Lambert interior thickness absorption.
- **02 Henon-Atanh Bifolium Totem:** Add a finite-time Lyapunov exponent / Jacobian stretch visualization mode for the exterior; make the `atanh(beta*z)` branch cuts at `+/- 1/beta` an explicit visible/toggleable feature.
- **05 Apollonian Crystal Tunnel:** Swap ACES for AgX tone mapping to preserve cyan chromatic dispersion; add cone-traced roughness scaling to calm autopilot shimmer; split `Dispersion & Bloom` and `Depth of Field` (Aperture vs. Focus Distance) into independent sliders; track accumulated inversion scale.
- **07 LWE Lattice Horizon:** Upload the exact largest singular value of `B` as a uniform (tighter than Frobenius bound); expand shear lookup asymmetrically (`3x2x2` along dominant shear) to stop high-skew cell popping; add depth aerial extinction + Fresnel falloff on high `Modulus q Fold` wires; add an optional single-target toggle showing Babai rounding vs. true shortest error vector `e`; consider a true Fourier/spectral reciprocal mode.
- **01 Twin-Spiral Kleinian Column:** Analytic `fwidth` Nyquist attenuation on the hyperbolic stipple to eliminate ultrawide shimmer in motion.

### Shared UX & Engine
- Adaptive Dynamic Resolution Scaling (DRS) under Auto during drag/flight, snapping to native + progressive Halton accumulation on settle.
- Standardized ART / MATH / DEBUG modes with a toggleable 1-line monospace telemetry bar and `D` hotkey raymarch step-count heatmap.
- Standardized hotkeys across all 6 (`Space`, `R`, `H`, `F`, `M`, `D`, `C`, `S`), tiled high-res PNG export, and collapsible mobile bottom drawer with a `[H]` touch button.

### Entry 07+ Candidates
- Cut-and-Project Aperiodic Observatory (higher-dimensional quasicrystal bridging 04 and 07)
- Hofstadter Spectral Monolith (Harper's equation / Hofstadter butterfly)
