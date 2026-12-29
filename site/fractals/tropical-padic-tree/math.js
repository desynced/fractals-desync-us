/* Deterministic tropical max-plus geometry and p-adic ultrametric math.
 * Evaluates a piecewise-linear tropical polynomial (ReLU decision ridges) and
 * exact p-adic valuation / ultrametric strong triangle inequality on Z.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

export const TROPICAL_COEFFS = Object.freeze({
  b0: 0.25,
  b3: -0.2,
  b4: 0.35,
});

export function tropicalPoly(x, y, bend = 0.0) {
  const b = Number(bend) || 0;
  const terms = [
    x + y + b * TROPICAL_COEFFS.b0,
    -x + 0.5 * y - 0.3,
    0.4 * x - y + 0.2,
    -0.8 * x - 0.7 * y + 0.45 + b * TROPICAL_COEFFS.b3,
    0.15 + b * TROPICAL_COEFFS.b4,
  ];
  let best = -Infinity;
  let second = -Infinity;
  let idx = 0;
  for (let i = 0; i < terms.length; i++) {
    const v = terms[i];
    if (v > best) {
      second = best;
      best = v;
      idx = i;
    } else if (v > second) {
      second = v;
    }
  }
  return { value: best, ridgeGap: best - second, activeFace: idx };
}

export function padicValuation(n, p = 3) {
  const prime = p === 2 || p === 3 || p === 5 ? p : 3;
  let k = Math.abs(Math.round(Number(n) || 0));
  if (k === 0) return Infinity;
  let v = 0;
  while (k % prime === 0) {
    k = Math.floor(k / prime);
    v++;
  }
  return v;
}

export function padicNorm(n, p = 3) {
  const prime = p === 2 || p === 3 || p === 5 ? p : 3;
  const v = padicValuation(n, prime);
  return v === Infinity ? 0 : Math.pow(prime, -v);
}

export function checkUltrametric(a, b, p = 3) {
  const na = padicNorm(a, p);
  const nb = padicNorm(b, p);
  const nab = padicNorm(a + b, p);
  return {
    na,
    nb,
    nab,
    strongTriangleOk: nab <= Math.max(na, nb) + 1e-15,
  };
}

export function tropicalPadicMetrics(prime = 3, bend = 0.35, depth = 4) {
  const p = prime === 2 || prime === 5 ? prime : 3;
  const d = Math.max(2, Math.min(6, Math.round(Number(depth) || 4)));
  const tp = tropicalPoly(0.42, -0.31, bend);
  const um = checkUltrametric(p * p * 7, p * 5, p);
  return {
    prime: p,
    branchDegree: p + 1,
    treeNodes: 1 + (p + 1) * Math.floor((Math.pow(p, d) - 1) / Math.max(1, p - 1)),
    tropicalValue: tp.value,
    ridgeGap: tp.ridgeGap,
    ultrametricOk: um.strongTriangleOk,
    padicSumNorm: um.nab,
  };
}

// Shared by the viewer preset buttons and the named snapshots.
export const VIEW_PRESETS = [
  {
    "name": "Balanced Dual (p=3)",
    "primeIdx": 1,
    "bend": 0.35,
    "depth": 4,
    "blend": 0.52,
    "dist": 5.8,
    "yaw": 0.62,
    "pitch": 0.44,
    "zoom": 1
  },
  {
    "name": "Tropical Spine",
    "primeIdx": 1,
    "bend": 0.72,
    "depth": 3,
    "blend": 0.12,
    "dist": 5.4,
    "yaw": 0.4,
    "pitch": 0.58,
    "zoom": 1.05
  },
  {
    "name": "p=2 Dyadic Tree",
    "primeIdx": 0,
    "bend": 0.1,
    "depth": 5,
    "blend": 0.88,
    "dist": 5.9,
    "yaw": 0.85,
    "pitch": 0.32,
    "zoom": 1
  },
  {
    "name": "p=5 Pentadic Canopy",
    "primeIdx": 2,
    "bend": -0.25,
    "depth": 4,
    "blend": 0.82,
    "dist": 6.1,
    "yaw": 1.05,
    "pitch": 0.4,
    "zoom": 0.96
  },
  {
    "name": "ReLU Polytope Cut",
    "primeIdx": 1,
    "bend": -0.78,
    "depth": 3,
    "blend": 0.22,
    "dist": 5.2,
    "yaw": 0.22,
    "pitch": 0.65,
    "zoom": 1.12
  }
];

export function viewPresetState(idx) {
  const vp = VIEW_PRESETS[idx];
  const out = { view: idx, primeIdx: vp.primeIdx, bend: vp.bend, depth: vp.depth, blend: vp.blend, yawOff: 0, pitchOff: 0, zoom: vp.zoom || 1.0 };
  return out;
}
