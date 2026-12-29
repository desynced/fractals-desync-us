/* Deterministic toy Falcon / FN-DSA (FIPS 206 in development; NIST IR 8413) NTRU lattice trapdoor math.
 * Models a 2D NTRU basis (f, g; F, G) satisfying f*G - g*F = q, Gram-Schmidt
 * orthogonalization, and discrete Gaussian vs. skewed parallelepiped sampling.
 * Educational toy model only; no real-world cryptanalytic break is claimed.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

export function ntruToyBasis(skew = 0.0, q = 12289) {
  const f = 3, g = 2;
  // Find exact integer (F, G) with f*G - g*F = q (for odd q: f*G - 2*F = q)
  // Using 3*G - 2*F = q: pick G = q, F = q -> 3q - 2q = q!
  // Better short private basis: 3*G0 - 2*F0 = 1 -> G0 = 1, F0 = 1; scale by q then reduce by (f, g).
  const Graw = q;
  const Fraw = q;
  const k = Math.round((Graw * g + Fraw * f) / (f * f + g * g));
  const F0 = Fraw - k * f;
  const G0 = Graw - k * g;
  const det = f * G0 - g * F0; // exact integer === q
  const s = Math.max(0, Math.min(2.5, Number(skew) || 0));
  // Apply unimodular shear [[1, s], [0, 1]] to visualize public vs. private basis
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

export function falconMetrics(skew = 0.25, sigma = 1.15, q = 12289) {
  const qInt = Math.max(17, Math.round(Number(q) || 12289));
  const sig = Math.max(0.25, Math.min(3.0, Number(sigma) || 1.15));
  const basis = ntruToyBasis(skew, qInt);
  const gs = gramSchmidtStats(basis.b1, basis.b2);
  // Toy anisotropy index: 0 for spherical discrete Gaussian, rises with basis skew / low sigma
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
