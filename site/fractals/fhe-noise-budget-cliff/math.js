/* Deterministic toy FHE (BFV / CKKS) multiplicative depth and noise-budget model.
 * Tracks exponential error growth across homomorphic multiplications against
 * the decoding limit Q/(2t), separately from an observed toy modular
 * round-trip check. Toy parameters: ciphertext modulus Q = 65536, plaintext
 * modulus t = 16, Delta = Q/t = 4096, decoding limit Delta/2 = Q/(2t) = 2048. Educational toy model only; no real-world cryptanalytic
 * break is claimed.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

// Explicit 0 is a real value and is clamped to the lower bound. Missing values
// (undefined, null, "") and non-finite values fall back to the default.
function finiteOr(x, fallback) {
  if (x === undefined || x === null || x === "") return fallback;
  const n = Number(x);
  return Number.isFinite(n) ? n : fallback;
}

export function fheNoiseAtDepth(depth = 1.5, baseNoise = 2.4, growth = 2.15, q = 4096) {
  // Same ranges as the viewer sliders, hash links and CLI: depth in [0, 12],
  // base noise in [0.5, 12]. The budget modulus q = 4096 is twice the decoding
  // limit Q/(2t) = 2048 of the toy round trip (Q = 65536, t = 16).
  const L = Math.max(0, Math.min(12, finiteOr(depth, 1.5)));
  const e0 = Math.max(0.5, Math.min(12, finiteOr(baseNoise, 2.4)));
  const g = Math.max(1.05, Math.min(4.0, finiteOr(growth, 2.15)));
  const modQ = Math.max(64, finiteOr(q, 4096));
  const noise = e0 * Math.pow(g, L);
  const bound = modQ / 2;
  const ratio = noise / bound;
  const budgetBits = Math.max(0, Math.log2(Math.max(1e-12, bound / Math.max(1e-12, noise))));
  const withinBudget = noise < bound;
  return {
    depth: L,
    noise,
    bound,
    ratio,
    budgetBits,
    withinBudget,
    wrapped: !withinBudget,
  };
}

// Toy BFV-style round trip with ciphertext modulus Q = 65536 and plaintext
// modulus t = 16, so Delta = Q/t = 4096 and the decoding limit is
// Delta/2 = Q/(2t) = 2048, the same limit the noise budget uses. The noise is
// floored to an integer so a noise just under 2048 still decodes. After the
// noise wraps past whole multiples of Q the round trip can succeed again.
export const FHE_Q = 65536;
export const FHE_T = 16;
export function fheRoundTrip(msg, noise, q = FHE_Q, t = FHE_T) {
  const delta = Math.floor(q / t);
  const c = ((msg * delta + Math.floor(finiteOr(noise, 0))) % q + q) % q;
  const decoded = Math.round((c * t) / q) % t;
  return {
    msg: ((msg % t) + t) % t,
    decoded,
    ok: decoded === (((msg % t) + t) % t),
  };
}

export function fheMetrics(depth = 1.5, baseNoise = 2.4, bootstrap = 0) {
  const boot = Math.max(0, Math.min(1, finiteOr(bootstrap, 0)));
  // Direct API callers may pass a depth outside the slider range; clamp it to
  // [0, 12] before the effective depth and the returned depth are computed.
  const L = Math.max(0, Math.min(12, finiteOr(depth, 1.5)));
  const effDepth = Math.max(0, L * (1 - 0.65 * boot));
  const st = fheNoiseAtDepth(effDepth, baseNoise, 2.15, 4096);
  const rt = fheRoundTrip(5, st.noise, FHE_Q, FHE_T);
  const withinBudget = st.withinBudget;
  const budgetPositive = st.budgetBits > 0;
  const decodable = !!(withinBudget && rt.ok);
  const status = decodable ? "CLEAN" : (withinBudget ? "ROUND-TRIP FAIL" : "BUDGET_EXCEEDED");
  return {
    depth: L,
    effectiveDepth: st.depth,
    noise: st.noise,
    Q: FHE_Q,
    t: FHE_T,
    delta: FHE_Q / FHE_T,
    bound: st.bound,
    ratio: st.ratio,
    budgetBits: st.budgetBits,
    withinBudget,
    budgetPositive,
    roundTripOk: rt.ok,
    decodable,
    status,
  };
}

// Shared by the viewer preset buttons and the named snapshots.
export const VIEW_PRESETS = [
  {
    "name": "Fresh Ciphertext",
    "depth": 1.5,
    "baseNoise": 2.4,
    "bootstrap": 0,
    "modRing": 1,
    "dist": 5.5,
    "yaw": 0.55,
    "pitch": 0.35,
    "zoom": 1
  },
  {
    "name": "Mid-Depth Drift",
    "depth": 5.5,
    "baseNoise": 3.2,
    "bootstrap": 0,
    "modRing": 1,
    "dist": 5.6,
    "yaw": 0.78,
    "pitch": 0.3,
    "zoom": 1
  },
  {
    "name": "Near the Decoding Limit",
    "depth": 8.2,
    "baseNoise": 3.5,
    "bootstrap": 0,
    "modRing": 1.05,
    "dist": 5.4,
    "yaw": 0.95,
    "pitch": 0.28,
    "zoom": 1.05
  },
  {
    "name": "Past the Decoding Limit",
    "depth": 10.8,
    "baseNoise": 4.8,
    "bootstrap": 0,
    "modRing": 1.1,
    "dist": 5.7,
    "yaw": 1.15,
    "pitch": 0.4,
    "zoom": 1
  },
  {
    "name": "Bootstrap Refresh",
    "depth": 10.8,
    "baseNoise": 4.8,
    "bootstrap": 0.92,
    "modRing": 1,
    "dist": 5.5,
    "yaw": 0.4,
    "pitch": 0.32,
    "zoom": 1.04
  }
];

export function viewPresetState(idx) {
  const vp = VIEW_PRESETS[idx];
  const out = { view: idx, depth: vp.depth, baseNoise: vp.baseNoise, bootstrap: vp.bootstrap, modRing: vp.modRing, yawOff: 0, pitchOff: 0, zoom: vp.zoom || 1.0 };
  return out;
}
