/* Deterministic tropical max-plus geometry and p-adic ultrametric math.
 * Evaluates a piecewise-linear tropical polynomial (ReLU decision ridges) and
 * exact p-adic valuation / ultrametric strong triangle inequality on Z.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

// Explicit 0 is a real value and is clamped to the lower bound. Missing values
// (undefined, null, "") and non-finite values fall back to the default.
function finiteOr(x, fallback) {
  if (x === undefined || x === null || x === "") return fallback;
  const n = Number(x);
  return Number.isFinite(n) ? n : fallback;
}

export const TROPICAL_COEFFS = Object.freeze({
  b0: 0.25,
  b3: -0.2,
  b4: 0.35,
});

export function tropicalPoly(x, y, bend = 0.0) {
  // Same range as the viewer slider, hash links and CLI: bend in [-1, 1].
  const b = Math.max(-1, Math.min(1, finiteOr(bend, 0)));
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

// Only the supported primes 2, 3 and 5 are accepted; anything else is rejected
// instead of silently using 3. Callers that take user input map it to 2, 3 or 5 first.
function supportedPrime(p) {
  if (p === undefined) return 3;
  if (p === 2 || p === 3 || p === 5) return p;
  throw new RangeError("unsupported prime " + String(p) + " (expected 2, 3 or 5)");
}

// Sums must stay exact, so a and b must be safe integers.
function exactInt(n) {
  const k = Math.round(finiteOr(n, 0));
  if (!Number.isSafeInteger(k)) throw new RangeError("p-adic input must be a safe integer");
  return k;
}

function valuationOfInt(k, prime) {
  k = Math.abs(k);
  if (k === 0) return Infinity;
  let v = 0;
  while (k % prime === 0) {
    k = k / prime;
    v++;
  }
  return v;
}

export function padicValuation(n, p = 3) {
  const prime = supportedPrime(p);
  // Same safe-integer rule as checkUltrametric: round, then reject values
  // outside the safe integer range instead of returning an inexact valuation.
  return valuationOfInt(exactInt(n), prime);
}

export function padicNorm(n, p = 3) {
  const prime = supportedPrime(p);
  const v = padicValuation(n, prime);
  return v === Infinity ? 0 : Math.pow(prime, -v);
}

// Exact integer check of v_p(a + b) >= min(v_p(a), v_p(b)), with no Float64
// norms or tolerance. a, b and a + b must be safe integers.
export function checkUltrametric(a, b, p = 3) {
  const prime = supportedPrime(p);
  const ia = exactInt(a), ib = exactInt(b);
  const isum = ia + ib;
  if (!Number.isSafeInteger(isum)) throw new RangeError("p-adic sum must be a safe integer");
  const va = valuationOfInt(ia, prime), vb = valuationOfInt(ib, prime);
  const vab = valuationOfInt(isum, prime);
  const na = va === Infinity ? 0 : Math.pow(prime, -va);
  const nb = vb === Infinity ? 0 : Math.pow(prime, -vb);
  const nab = vab === Infinity ? 0 : Math.pow(prime, -vab);
  return {
    na,
    nb,
    nab,
    strongTriangleOk: vab >= Math.min(va, vb),
  };
}

// Default sample point shared by the CLI and the viewer readout.
export const TROPICAL_SAMPLE = Object.freeze({ x: 0.42, y: -0.31 });

// Optional sampleX / sampleY move the viewer's probe. Omitted values keep the
// default point, so existing CLI and viewer results are unchanged.
export function tropicalPadicMetrics(prime = 3, bend = 0.35, depth = 4, sampleX = TROPICAL_SAMPLE.x, sampleY = TROPICAL_SAMPLE.y) {
  const p = prime === undefined ? 3 : supportedPrime(prime);
  const d = Math.max(2, Math.min(6, Math.round(finiteOr(depth, 4))));
  const sx = Math.max(-2, Math.min(2, finiteOr(sampleX, TROPICAL_SAMPLE.x)));
  const sy = Math.max(-2, Math.min(2, finiteOr(sampleY, TROPICAL_SAMPLE.y)));
  const tp = tropicalPoly(sx, sy, bend);
  // Sample pair with distinct valuations: v_p(p^2 * 7) = 2 and v_p(p * 7) = 1.
  const um = checkUltrametric(p * p * 7, p * 7, p);
  return {
    prime: p,
    branchDegree: p + 1,
    treeNodes: 1 + (p + 1) * Math.floor((Math.pow(p, d) - 1) / Math.max(1, p - 1)),
    tropicalValue: tp.value,
    ridgeGap: tp.ridgeGap,
    sampleX: sx,
    sampleY: sy,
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
