/* Deterministic toy FHE (BFV / CKKS) multiplicative depth & noise-budget model.
 * Tracks exponential error growth across homomorphic multiplications against
 * the modulus decoding boundary q/2, with optional bootstrapping reset.
 * Educational toy model only; no real-world cryptanalytic break is claimed.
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
  const decodable = noise < bound;
  return {
    depth: L,
    noise,
    bound,
    ratio,
    budgetBits,
    decodable,
    wrapped: !decodable,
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
  return {
    depth: Number(depth) || 0,
    effectiveDepth: effDepth,
    noise: st.noise,
    bound: st.bound,
    ratio: st.ratio,
    budgetBits: st.budgetBits,
    decodable: st.decodable,
    roundTripOk: rt.ok,
  };
}
