/* Deterministic toy Falcon / FN-DSA (FIPS 206 in development; NIST IR 8413) NTRU lattice trapdoor math.
 * Models a 2D integer NTRU toy basis (f, g; F, G) satisfying f*G - g*F = q and
 * Gram-Schmidt orthogonalization. No discrete Gaussian sampler or density is
 * evaluated; sigma only scales the heuristic anisotropy index.
 * Educational toy model only; no real-world cryptanalytic break is claimed.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

// Explicit 0 is a real value and is clamped to the lower bound. Missing values
// (undefined, null, "") and non-finite values fall back to the default.
function finiteOr(x, fallback) {
  if (x === undefined || x === null || x === "") return fallback;
  const n = Number(x);
  return Number.isFinite(n) ? n : fallback;
}

export function ntruToyBasis(skew = 0.12, q = 12289) {
  // Balanced short vector (111, 110), so |b1| = sqrt(24421) is close to |b2| and
  // the skew slider visibly changes the orthogonality defect.
  const f = 111, g = 110;
  // Find exact integer (F, G) with f*G - g*F = q. Since f - g = 1, F = G = q
  // solves it for every integer q: 111*q - 110*q = q. Then reduce (F, G) by
  // multiples of (f, g), which keeps the determinant.
  const Graw = q;
  const Fraw = q;
  const k = Math.round((Graw * g + Fraw * f) / (f * f + g * g));
  const F0 = Fraw - k * f;
  const G0 = Graw - k * g;
  const det = f * G0 - g * F0; // exact integer === q
  // Same range as the viewer slider, hash links and CLI: skew in [0, 2.2].
  const s = Math.max(0, Math.min(2.2, finiteOr(skew, 0.12)));
  // Shear b2 <- b2 + s*b1 to visualize public vs. private basis. It is an integer
  // basis change only at integer skew; between integers it is schematic geometry.
  const b1 = [f, g];
  const b2 = [F0 + s * f, G0 + s * g];
  return { f, g, F: F0, G: G0, q, det, b1, b2, skew: s };
}

export function gramSchmidtStats(b1, b2) {
  const n1Sq = b1[0] * b1[0] + b1[1] * b1[1];
  const n1 = Math.sqrt(Math.max(1e-12, n1Sq));
  const mu = (b1[0] * b2[0] + b1[1] * b2[1]) / Math.max(1e-12, n1Sq);
  const b2Orth = [b2[0] - mu * b1[0], b2[1] - mu * b1[1]];
  const n2Orth = Math.sqrt(b2Orth[0] * b2Orth[0] + b2Orth[1] * b2Orth[1]);
  const n2 = Math.sqrt(b2[0] * b2[0] + b2[1] * b2[1]);
  const area = Math.abs(b1[0] * b2[1] - b1[1] * b2[0]);
  const defect = (n1 * n2) / Math.max(1e-12, area);
  return { n1, n2, n2Orth, mu, area, defect };
}

export function falconMetrics(skew = 0.12, sigma = 1.15, q = 12289) {
  const qInt = Math.max(17, Math.round(finiteOr(q, 12289)));
  // Same range as the viewer slider, hash links and CLI: sigma in [0.35, 2.4].
  const sig = Math.max(0.35, Math.min(2.4, finiteOr(sigma, 1.15)));
  const basis = ntruToyBasis(skew, qInt);
  const gs = gramSchmidtStats(basis.b1, basis.b2);
  // Heuristic anisotropy index, not a sampled quantity: 0 for an orthogonal basis,
  // rises with the orthogonality defect and falls as sigma grows.
  const anisotropy = (gs.defect - 1) / (1 + sig * 0.65);
  return {
    q: qInt,
    det: basis.det,
    detExact: basis.det === qInt,
    skew: basis.skew,
    sigma: sig,
    gsNormMax: Math.max(gs.n1, gs.n2Orth),
    orthogonalityDefect: gs.defect,
    anisotropy,
  };
}

// Shared by the viewer preset buttons and the named snapshots.
export const VIEW_PRESETS = [
  {
    "name": "Short Private Basis",
    "skew": 0.12,
    "sigma": 1.15,
    "ortho": 0.65,
    "rings": 0.95,
    "dist": 5.6,
    "yaw": 0.64,
    "pitch": 0.34,
    "zoom": 1
  },
  {
    "name": "Skewed Public Basis",
    "skew": 1.85,
    "sigma": 0.95,
    "ortho": 0.25,
    "rings": 1.05,
    "dist": 5.9,
    "yaw": 0.85,
    "pitch": 0.26,
    "zoom": 1
  },
  {
    "name": "FFO Orthogonal Rings",
    "skew": 0,
    "sigma": 1.35,
    "ortho": 1,
    "rings": 1.2,
    "dist": 5.3,
    "yaw": 0.42,
    "pitch": 0.48,
    "zoom": 1.08
  },
  {
    "name": "Narrow Sigma Leak",
    "skew": 1.45,
    "sigma": 0.45,
    "ortho": 0.4,
    "rings": 1.1,
    "dist": 5.2,
    "yaw": 1.02,
    "pitch": 0.22,
    "zoom": 1.12
  },
  {
    "name": "Wide Spherical Cloud",
    "skew": 0.35,
    "sigma": 2.15,
    "ortho": 0.8,
    "rings": 0.75,
    "dist": 6.1,
    "yaw": 0.28,
    "pitch": 0.36,
    "zoom": 0.96
  }
];

export function viewPresetState(idx) {
  const vp = VIEW_PRESETS[idx];
  const out = { view: idx, skew: vp.skew, sigma: vp.sigma, ortho: vp.ortho, rings: vp.rings, yawOff: 0, pitchOff: 0, zoom: vp.zoom || 1.0 };
  return out;
}
