/* Curated camera and parameter snapshots for the 14 fractals.desync.us viewers.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

export const SNAPSHOTS = {
  "twin-spiral-kleinian-column": [
    { id: "overview", name: "Overview", state: { view: 0, zoom: 1.0, panX: 0, panY: 0 } },
    { id: "detail", name: "Giant Spiral", state: { view: 1, zoom: 2.15, panX: 0, panY: 0 } },
    { id: "edge", name: "Lower Valley", state: { view: 2, zoom: 1.85, panX: 0, panY: 0 } },
  ],
  "henon-atanh-bifolium-totem": [
    { id: "overview", name: "Overview", state: { view: 0, zoom: 1.0, panX: 0, panY: 0, viz: 0 } },
    { id: "detail", name: "Heart Core", state: { view: 1, zoom: 2.2, panX: 0, panY: 0 } },
    { id: "edge", name: "Lyapunov Warp", state: { view: 3, zoom: 1.05, warp: 0.58, viz: 1 } },
  ],
  "mandelbox-cathedral": [
    { id: "overview", name: "Cathedral Nave", state: { view: 0, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
    { id: "detail", name: "Vault Spire", state: { view: 1, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
    { id: "edge", name: "Interior Nave", state: { view: 3, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
  ],
  "quaternion-julia-4d": [
    { id: "overview", name: "Hero Sculpture", state: { view: 0, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
    { id: "detail", name: "Crystal Core", state: { view: 1, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
    { id: "edge", name: "Side Crest", state: { view: 2, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
  ],
  "apollonian-crystal-tunnel": [
    { id: "overview", name: "Infinite Nave", state: { view: 0, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
    { id: "detail", name: "Prism Vault", state: { view: 1, zoom: 1.28, yawOff: 0, pitchOff: 0 } },
    { id: "edge", name: "Deep Singularity", state: { view: 2, zoom: 0.86, yawOff: 0, pitchOff: 0 } },
  ],
  "hyperbolic-modular-honeycomb": [
    { id: "overview", name: "Arch Nave", state: { view: 0, zoom: 1.0, yawOff: 0, pitchOff: 0, group: 0 } },
    { id: "detail", name: "Cusp Floor", state: { view: 1, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
    { id: "edge", name: "Modular Slice", state: { view: 3, zoom: 1.0, yawOff: 0, pitchOff: 0, group: 1 } },
  ],
  "lwe-lattice-horizon": [
    { id: "overview", name: "Quantum Horizon", state: { preset: 0, sigma: 0.28, skew: 0.45, dualMix: 0, zoom: 1.0 } },
    { id: "detail", name: "Clean Rhythm", state: { preset: 1, sigma: 0.0, skew: 0.0, dualMix: 0, zoom: 1.04 } },
    { id: "edge", name: "Bad Basis SVP", state: { preset: 2, sigma: 0.18, skew: 1.65, dualMix: 0, zoom: 0.96 } },
  ],
  "delay-differential-silk-attractor": [
    { id: "overview", name: "Mackey-Glass Silk", state: { view: 0, tau: 1.85, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
    { id: "detail", name: "Ikeda Ribbon", state: { view: 1, tau: 1.15, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
    { id: "edge", name: "Double-Scroll", state: { view: 3, tau: 1.55, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
  ],
  "supersingular-isogeny-expander": [
    { id: "overview", name: "Constellation", state: { cam: 0, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
    { id: "detail", name: "F_p Spine Axis", state: { cam: 1, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
    { id: "edge", name: "Close Orbit", state: { cam: 3, zoom: 1.15, yawOff: 0, pitchOff: 0 } },
  ],
  "fricke-vogt-quasicrystal-cavity": [
    { id: "overview", name: "Cayley Pinch", state: { view: 0, invC: 0.0, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
    { id: "detail", name: "Closed Pillow", state: { view: 2, invC: -0.22, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
    { id: "edge", name: "Deep Throat", state: { view: 3, invC: 0.45, zoom: 1.28, yawOff: 0, pitchOff: 0 } },
  ],
  "hqc-syndrome-decoding": [
    { id: "overview", name: "Clean Decode", state: { view: 0, errT: 6, decoder: 0, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
    { id: "detail", name: "Threshold Edge", state: { view: 1, errT: 14, decoder: 0, zoom: 1.0 } },
    { id: "edge", name: "Syndrome Chaos", state: { view: 2, errT: 28, decoder: 0, zoom: 1.0 } },
  ],
  "fri-polynomial-folding": [
    { id: "overview", name: "Honest Codeword", state: { view: 0, highDegree: false, fraudOn: false, zoom: 1.0 } },
    { id: "detail", name: "Leaf Corruption", state: { view: 1, fraudOn: true, highDegree: false, zoom: 1.0 } },
    { id: "edge", name: "Degree Cheat", state: { view: 2, highDegree: true, fraudOn: false, zoom: 1.0 } },
  ],
  "genus2-richelot-humbert": [
    { id: "overview", name: "Humbert Wall", state: { view: 0, cam: 0, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
    { id: "detail", name: "Bridge Dive", state: { view: 1, cam: 1, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
    { id: "edge", name: "Compact p=11", state: { view: 3, prime: 0, cam: 0, zoom: 1.0 } },
  ],
  "multivariate-quadric-trapdoor": [
    { id: "overview", name: "Public Key", state: { view: 0, twist: 1.08, reveal: false, zoom: 1.0 } },
    { id: "detail", name: "Reveal Oil Plane", state: { view: 1, twist: 0.0, reveal: true, zoom: 1.0 } },
    { id: "edge", name: "MAYO Whipped", state: { view: 3, twist: 0.70, whip: 0.84, reveal: true, zoom: 1.0 } },
  ],
  "slh-dsa-hypertree": [
    { id: "overview", name: "Intact Hypertree", state: { view: 0, depth: 4, forsReuse: 0.0, zoom: 1.0 } },
    { id: "detail", name: "FORS Reuse Leak", state: { view: 1, depth: 4, forsReuse: 0.82, zoom: 1.05 } },
    { id: "edge", name: "Avalanche Canopy", state: { view: 3, depth: 6, forsReuse: 0.35, zoom: 0.95 } },
  ],
  "falcon-fndsa-lattice": [
    { id: "overview", name: "Short Private Basis", state: { view: 0, skew: 0.12, sigma: 1.15, zoom: 1.0 } },
    { id: "detail", name: "Skewed Public Basis", state: { view: 1, skew: 1.85, sigma: 0.95, zoom: 1.0 } },
    { id: "edge", name: "FFO Orthogonal Rings", state: { view: 2, skew: 0.0, sigma: 1.35, zoom: 1.08 } },
  ],
  "fhe-noise-budget-cliff": [
    { id: "overview", name: "Fresh Ciphertext", state: { view: 0, depth: 1.5, baseNoise: 2.4, bootstrap: 0.0, modRing: 1.0, zoom: 1.0 } },
    { id: "detail", name: "Modulus Wrap Collapse", state: { view: 3, depth: 10.8, baseNoise: 4.8, bootstrap: 0.0, modRing: 1.1, zoom: 1.0 } },
    { id: "edge", name: "Bootstrap Refresh", state: { view: 4, depth: 10.8, baseNoise: 4.8, bootstrap: 0.92, modRing: 1.0, zoom: 1.04 } },
  ],
  "tropical-padic-tree": [
    { id: "overview", name: "Balanced Dual (p=3)", state: { view: 0, primeIdx: 1, bend: 0.35, zoom: 1.0 } },
    { id: "detail", name: "Tropical Spine", state: { view: 1, primeIdx: 1, bend: 0.72, zoom: 1.05 } },
    { id: "edge", name: "p=5 Pentadic Canopy", state: { view: 3, primeIdx: 2, bend: -0.25, zoom: 0.96 } },
  ],
};

export function snapshotsFor(slug) {
  return SNAPSHOTS[slug] || [];
}
