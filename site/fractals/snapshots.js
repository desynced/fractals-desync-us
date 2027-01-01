/* Curated camera and parameter snapshots for every fractals.desync.us viewer.
 * Entries 15-18 reuse the complete viewer preset, including the orbit reset.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

import { VIEW_PRESETS as P15, viewPresetState as S15 } from "./slh-dsa-hypertree/math.js?v=80";
import { VIEW_PRESETS as P16, viewPresetState as S16 } from "./falcon-fndsa-lattice/math.js?v=80";
import { VIEW_PRESETS as P17, viewPresetState as S17 } from "./fhe-noise-budget-cliff/math.js?v=80";
import { VIEW_PRESETS as P18, viewPresetState as S18 } from "./tropical-padic-tree/math.js?v=80";

function fromPreset(id, presets, stateFor, idx) {
  return { id: id, name: presets[idx].name, state: stateFor(idx) };
}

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
    { id: "overview", name: "Quantum Horizon", state: { preset: 0, sigma: 0.28, skew: 0.45, dualMix: 0, modQ: 0.65, bloom: 1.05, yawOff: 0, pitchOff: 0, zFree: 0, zoom: 1.0 } },
    { id: "detail", name: "Clean Rhythm", state: { preset: 1, sigma: 0.0, skew: 0.0, dualMix: 0, modQ: 0.35, bloom: 0.95, yawOff: 0, pitchOff: 0, zFree: 0, zoom: 1.04 } },
    { id: "edge", name: "Bad Basis SVP", state: { preset: 2, sigma: 0.18, skew: 1.65, dualMix: 0, modQ: 0.55, bloom: 1.15, yawOff: 0, pitchOff: 0, zFree: 0, zoom: 0.96 } },
  ],
  "delay-differential-silk-attractor": [
    { id: "overview", name: "Mackey-Glass Silk", state: { view: 0, tau: 1.85, gain: 1.00, damp: 1.00, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
    { id: "detail", name: "Ikeda Ribbon", state: { view: 1, tau: 1.15, gain: 1.00, damp: 0.88, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
    { id: "edge", name: "Double-Scroll", state: { view: 3, tau: 1.55, gain: 1.10, damp: 0.92, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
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
    { id: "overview", name: "Clean Decode", state: { view: 0, errT: 6, decoder: 0, nIdx: 1, seed: 3, alpha: 0.80, cam: 0, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
    { id: "detail", name: "Threshold Edge", state: { view: 1, errT: 14, decoder: 0, nIdx: 1, seed: 1, alpha: 0.80, cam: 0, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
    { id: "edge", name: "Syndrome Chaos", state: { view: 2, errT: 28, decoder: 0, nIdx: 1, seed: 4, alpha: 0.80, cam: 0, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
  ],
  "fri-polynomial-folding": [
    { id: "overview", name: "Honest Codeword", state: { view: 0, nIdx: 1, bIdx: 1, cam: 0, foldFocus: 0, highDegree: false, fraudOn: false, fraudList: "", fraudIdx: 11, fraudAmp: 0.85, alphaPhase: 0.70, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
    { id: "detail", name: "Leaf Corruption", state: { view: 1, nIdx: 1, bIdx: 1, cam: 0, foldFocus: 0, highDegree: false, fraudOn: true, fraudList: "", fraudIdx: 11, fraudAmp: 0.85, alphaPhase: 0.70, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
    { id: "edge", name: "Degree Cheat", state: { view: 2, nIdx: 1, bIdx: 1, cam: 0, foldFocus: 0, highDegree: true, fraudOn: false, fraudList: "", fraudIdx: 11, fraudAmp: 0.85, alphaPhase: 0.70, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
  ],
  "genus2-richelot-humbert": [
    { id: "overview", name: "Humbert Wall", state: { view: 0, cam: 0, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
    { id: "detail", name: "Bridge Dive", state: { view: 1, cam: 1, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
    { id: "edge", name: "Compact p=11", state: { view: 3, prime: 0, cam: 0, zoom: 1.0 } },
  ],
  "multivariate-quadric-trapdoor": [
    { id: "overview", name: "Public Key", state: { view: 0, twist: 1.08, vinegar: 0.46, vAnchor: 0.18, whip: 0, reveal: false, q3: true, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
    { id: "detail", name: "Reveal Oil Plane", state: { view: 1, twist: 0, vinegar: 0, vAnchor: 0, whip: 0, reveal: true, q3: true, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
    { id: "edge", name: "Toy Oil Mix", state: { view: 3, twist: 0.7, vinegar: 0.3, vAnchor: 0.12, whip: 0.84, reveal: true, q3: true, zoom: 1.0, yawOff: 0, pitchOff: 0 } },
  ],
  "slh-dsa-hypertree": [
    fromPreset("overview", P15, S15, 0),
    fromPreset("detail", P15, S15, 1),
    fromPreset("edge", P15, S15, 3),
  ],
  "falcon-fndsa-lattice": [
    fromPreset("overview", P16, S16, 0),
    fromPreset("detail", P16, S16, 1),
    fromPreset("edge", P16, S16, 2),
  ],
  "fhe-noise-budget-cliff": [
    fromPreset("overview", P17, S17, 0),
    fromPreset("detail", P17, S17, 3),
    fromPreset("edge", P17, S17, 4),
  ],
  "tropical-padic-tree": [
    fromPreset("overview", P18, S18, 0),
    fromPreset("detail", P18, S18, 1),
    fromPreset("edge", P18, S18, 3),
  ],
};

export function snapshotsFor(slug) {
  return SNAPSHOTS[slug] || [];
}
