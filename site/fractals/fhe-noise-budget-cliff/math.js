/* Deterministic toy FHE (BFV / CKKS) multiplicative depth and noise-budget model.
 * Tracks exponential error growth across homomorphic multiplications against
 * the modulus decoding boundary q/2, separately from an observed toy modular
 * round-trip check. Educational toy model only; no real-world cryptanalytic
 * break is claimed.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

export function fheNoiseAtDepth(depth = 4, baseNoise = 3.2, growth = 2.15, q = 4096) {
  const L = Math.max(0, Math.min(16, Number(depth) || 0));
  const e0 = Math.max(0.5, Number(baseNoise) || 3.2);
  const g = Math.max(1.05, Math.min(4.0, Number(growth) || 2.15));
  const modQ = Math.max(64, Number(q) || 4096);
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

export function fheRoundTrip(msg, noise, q = 4096, t = 16) {
  const delta = Math.floor(q / t);
  const c = ((msg * delta + Math.round(noise)) % q + q) % q;
  const decoded = Math.round((c * t) / q) % t;
  return {
    msg: ((msg % t) + t) % t,
    decoded,
    ok: decoded === (((msg % t) + t) % t),
  };
}

export function fheMetrics(depth = 4, baseNoise = 3.2, bootstrap = 0) {
  const boot = Math.max(0, Math.min(1, Number(bootstrap) || 0));
  const effDepth = Math.max(0, (Number(depth) || 0) * (1 - 0.65 * boot));
  const st = fheNoiseAtDepth(effDepth, baseNoise, 2.15, 4096);
  const rt = fheRoundTrip(5, st.noise * 0.12, 4096, 16);
  const withinBudget = st.withinBudget;
  const budgetPositive = st.budgetBits > 0;
  const decodable = !!(withinBudget && rt.ok);
  const status = decodable ? "CLEAN" : (withinBudget ? "ROUND-TRIP FAIL" : "BUDGET_EXCEEDED");
  return {
    depth: Number(depth) || 0,
    effectiveDepth: effDepth,
    noise: st.noise,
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
    "name": "At The q/2 Cliff",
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
    "name": "Modulus Wrap Collapse",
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
