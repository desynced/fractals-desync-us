/* Deterministic toy SLH-DSA / SPHINCS+ (NIST FIPS 205) reference math.
 * Models a binary Merkle/XMSS hypertree, WOTS+ hash chains, and FORS
 * few-time signature reuse leakage. Educational toy model only; not a
 * production cryptographic implementation and makes no cryptanalytic claim.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

// Explicit 0 is a real value and is clamped to the lower bound. Missing values
// (undefined, null, "") and non-finite values fall back to the default.
function finiteOr(x, fallback) {
  if (x === undefined || x === null || x === "") return fallback;
  const n = Number(x);
  return Number.isFinite(n) ? n : fallback;
}

export function toyMix32(a, b) {
  let x = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + 0x7f4a7c15, 0x85ebca6b)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

export function wotsChain(seed, steps) {
  let v = (seed >>> 0);
  const n = Math.max(0, Math.min(64, Math.round(steps)));
  for (let i = 0; i < n; i++) v = toyMix32(v, i + 1);
  return v >>> 0;
}

export function merkleRoot(leaves) {
  if (!leaves || leaves.length === 0) return 0;
  let layer = leaves.map((v) => v >>> 0);
  while (layer.length > 1) {
    const next = [];
    for (let i = 0; i < layer.length; i += 2) {
      const left = layer[i];
      const right = i + 1 < layer.length ? layer[i + 1] : left;
      next.push(toyMix32(left, right));
    }
    layer = next;
  }
  return layer[0] >>> 0;
}

export function merkleAuthPath(leaves, index) {
  const path = [];
  let layer = leaves.map((v) => v >>> 0);
  let idx = Math.max(0, Math.min(layer.length - 1, index | 0));
  while (layer.length > 1) {
    const isRight = (idx & 1) === 1;
    const sibIdx = isRight ? idx - 1 : Math.min(layer.length - 1, idx + 1);
    path.push({ sibling: layer[sibIdx], isRight });
    const next = [];
    for (let i = 0; i < layer.length; i += 2) {
      const left = layer[i];
      const right = i + 1 < layer.length ? layer[i + 1] : left;
      next.push(toyMix32(left, right));
    }
    layer = next;
    idx = idx >> 1;
  }
  return path;
}

export function verifyMerklePath(leaf, path, expectedRoot) {
  let h = leaf >>> 0;
  for (const step of path) {
    h = step.isRight ? toyMix32(step.sibling, h) : toyMix32(h, step.sibling);
  }
  return (h >>> 0) === (expectedRoot >>> 0);
}

export function avalancheBitDiff(seed) {
  const a = toyMix32(seed >>> 0, 0x12345678);
  const b = toyMix32((seed ^ 1) >>> 0, 0x12345678);
  let diff = (a ^ b) >>> 0;
  let bits = 0;
  while (diff) {
    bits += diff & 1;
    diff >>>= 1;
  }
  return bits / 32;
}

export function forsExposure(reuse, depth) {
  const r = Math.max(0, Math.min(1, finiteOr(reuse, 0)));
  const d = Math.max(2, Math.min(6, Math.round(finiteOr(depth, 4))));
  const leaves = 1 << d;
  const sigCount = 1 + Math.round(r * 12);
  // Toy FORS subset-resilience leakage: probability a random target leaf was already
  // revealed by one of the sigCount - 1 earlier signatures, out of sigCount total
  // signatures including the current one, over a tree of size leaves.
  const exposedFrac = 1 - Math.pow(1 - 1 / leaves, Math.max(0, sigCount - 1));
  return {
    leaves,
    sigCount,
    exposedFrac,
    intactFrac: 1 - exposedFrac,
  };
}

export function slhMetrics(depth = 4, forsReuse = 0, avalanche = 0.65) {
  const d = Math.max(2, Math.min(6, Math.round(finiteOr(depth, 4))));
  const nLeaves = 1 << d;
  const leaves = [];
  for (let i = 0; i < nLeaves; i++) leaves.push(wotsChain(0x51a70000 + i * 17, 4));
  const root = merkleRoot(leaves);
  const path0 = merkleAuthPath(leaves, 0);
  const authOk = verifyMerklePath(leaves[0], path0, root);
  const flipped = leaves.slice();
  flipped[0] = (flipped[0] ^ 1) >>> 0;
  const flippedRoot = merkleRoot(flipped);
  let xor = (root ^ flippedRoot) >>> 0;
  let rootFlipBits = 0;
  while (xor) { rootFlipBits += xor & 1; xor >>>= 1; }
  const fors = forsExposure(forsReuse, d);
  return {
    depth: d,
    leaves: nLeaves,
    rootHex: root.toString(16).padStart(8, "0"),
    authOk,
    rootAvalanche: rootFlipBits / 32,
    bitAvalanche: avalancheBitDiff(0x205 + d),
    forsExposed: fors.exposedFrac,
    forsSigCount: fors.sigCount,
    avalancheParam: Math.max(0, Math.min(1, finiteOr(avalanche, 0.65))),
  };
}

// Shared by the viewer preset buttons and the named snapshots.
export const VIEW_PRESETS = [
  {
    "name": "Intact Hypertree",
    "depth": 4,
    "forsReuse": 0,
    "avalanche": 0.65,
    "spread": 0.95,
    "dist": 5.8,
    "yaw": 0.52,
    "pitch": 0.28,
    "zoom": 1
  },
  {
    "name": "FORS Reuse Leak",
    "depth": 4,
    "forsReuse": 0.82,
    "avalanche": 0.72,
    "spread": 1.05,
    "dist": 5.6,
    "yaw": 0.88,
    "pitch": 0.24,
    "zoom": 1.05
  },
  {
    "name": "WOTS+ Hash Chains",
    "depth": 5,
    "forsReuse": 0.18,
    "avalanche": 0.92,
    "spread": 0.82,
    "dist": 5.4,
    "yaw": 0.32,
    "pitch": 0.42,
    "zoom": 1.1
  },
  {
    "name": "Avalanche Canopy",
    "depth": 6,
    "forsReuse": 0.35,
    "avalanche": 1,
    "spread": 1.28,
    "dist": 6.2,
    "yaw": 1.1,
    "pitch": 0.55,
    "zoom": 0.95
  },
  {
    "name": "Root Auth Path",
    "depth": 4,
    "forsReuse": 0.45,
    "avalanche": 0.5,
    "spread": 0.9,
    "dist": 5,
    "yaw": 0.15,
    "pitch": 0.12,
    "zoom": 1.15
  }
];

export function viewPresetState(idx) {
  const vp = VIEW_PRESETS[idx];
  const out = { view: idx, depth: vp.depth, forsReuse: vp.forsReuse, avalanche: vp.avalanche, spread: vp.spread, yawOff: 0, pitchOff: 0, zoom: vp.zoom || 1.0 };
  return out;
}
