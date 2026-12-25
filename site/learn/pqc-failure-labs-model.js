/* v2.1.0 Interactive PQC Failure Labs: pure model module.
 * Deterministic, seeded toy/educational models for four post-quantum failure
 * modes. Importable by the browser page (/learn/pqc) and by Node tests
 * (work/test_v21_pqc_labs.mjs). No DOM, no storage, no network.
 * These are reduced-parameter teaching models. They are not ML-KEM, ML-DSA,
 * HQC, or SIDH implementations, not security proofs, and not cryptanalytic
 * attacks or side-channel-hardened code. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { createPrng } from "../fractals/experiments/prng.js";

export const PQC_LABS_MODEL_VERSION = "2.1.0";

function clampInt(v, lo, hi, dflt) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return dflt;
  return Math.min(hi, Math.max(lo, n));
}

/* ------------------------------------------------------------------ */
/* Lab 1: ML-KEM (FIPS 203) style compression and rounding boundary.    */
/* Toy modulus q = 64. A coefficient is encoded as round(q/2) * m for   */
/* message bit m. Compression keeps d bits: c = round(2^d x / q) mod    */
/* 2^d, decompression returns round(q c / 2^d). Decryption reads bit 1  */
/* when the (decompressed) value is closer to q/2 than to 0.            */
/* ------------------------------------------------------------------ */

export const LAB1_Q = 64;
export const LAB1_D_MIN = 1;
export const LAB1_D_MAX = 6;
export const LAB1_NOISE_BOUND = 15;

export function compressToy(x, d, q, offByOne) {
  const levels = Math.pow(2, d);
  let c = Math.round((levels * x) / q) % levels;
  if (offByOne) c = (c + 1) % levels;
  return c;
}

export function decompressToy(c, d, q) {
  return Math.round((q * c) / Math.pow(2, d)) % q;
}

function centered(x, q) {
  let v = ((x % q) + q) % q;
  if (v > q / 2) v -= q;
  return v;
}

export function decodeBitToy(v, q) {
  const distToZero = Math.abs(centered(v, q));
  const distToHalf = Math.abs(centered(v - q / 2, q));
  return distToHalf < distToZero ? 1 : 0;
}

/* Exact oracle: nearest-lattice (Voronoi) decoding of the noisy value. */
export function lab1ExactDecode(v, q) {
  return decodeBitToy(v, q);
}

/* Implementation path: decompress the compressed ciphertext, then decode. */
export function lab1CompressedDecode(v, d, q, offByOne) {
  return decodeBitToy(decompressToy(compressToy(v, d, q, offByOne), d, q), q);
}

/* Maps of the 2D coefficient plane (two independent coefficients), each
 * entry is 0 when the decoded pair equals the planted message bits. */
export function lab1SampleCloud(opts) {
  const o = opts || {};
  const q = LAB1_Q;
  const d = clampInt(o.d, LAB1_D_MIN, LAB1_D_MAX, 4);
  const offByOne = o.offByOne === true;
  const count = clampInt(o.count, 1, 4000, 240);
  const seed = clampInt(o.seed, 0, 4294967295, 7);
  const m1 = o.m1 === 0 ? 0 : 1;
  const m2 = o.m2 === 0 ? 0 : 1;
  const rng = createPrng(seed, 2101);
  const points = [];
  let failures = 0;
  let exactFailures = 0;
  const span = 2 * LAB1_NOISE_BOUND + 1;
  for (let i = 0; i < count; i++) {
    const e1 = rng.nextInt(span) - LAB1_NOISE_BOUND;
    const e2 = rng.nextInt(span) - LAB1_NOISE_BOUND;
    const v1 = (((m1 * q) / 2 + e1) % q + q) % q;
    const v2 = (((m2 * q) / 2 + e2) % q + q) % q;
    const exactOk = lab1ExactDecode(v1, q) === m1 && lab1ExactDecode(v2, q) === m2;
    const implOk = lab1CompressedDecode(v1, d, q, offByOne) === m1 && lab1CompressedDecode(v2, d, q, offByOne) === m2;
    if (!exactOk) exactFailures++;
    const mismatch = exactOk !== implOk;
    if (mismatch) failures++;
    points.push({ v1, v2, e1, e2, exactOk, implOk, mismatch });
  }
  return {
    q, d, offByOne, count, seed, m1, m2, points,
    failures,
    exactFailures,
    failureRate: failures / count,
    step: q / Math.pow(2, d),
  };
}

/* Boundary offsets (in noise units from the planted value) at which the
 * compressed path stops agreeing with the exact oracle, for drawing. */
export function lab1Boundaries(d, offByOne) {
  const q = LAB1_Q;
  const dd = clampInt(d, LAB1_D_MIN, LAB1_D_MAX, 4);
  const m = 1;
  let lo = 0;
  let hi = 0;
  for (let e = 0; e > -q / 2; e--) {
    const v = (((m * q) / 2 + e) % q + q) % q;
    if (lab1CompressedDecode(v, dd, q, offByOne === true) !== m) break;
    lo = e;
  }
  for (let e = 0; e < q / 2; e++) {
    const v = (((m * q) / 2 + e) % q + q) % q;
    if (lab1CompressedDecode(v, dd, q, offByOne === true) !== m) break;
    hi = e;
  }
  return { exactLo: -q / 4, exactHi: q / 4 - 1, implLo: lo, implHi: hi, q };
}

/* ------------------------------------------------------------------ */
/* Lab 2: ML-DSA (FIPS 204) style rejection-sampling leakage.           */
/* Toy: y uniform in [-gamma, gamma]^2, challenge c in {-1, +1},        */
/* z = y + c s. Rejection ON keeps z only if z lies in the safe box     */
/* [-(gamma - beta), gamma - beta]^2 with beta >= |s|_inf, and reports  */
/* the masked value u = c z, which is then uniform on the safe box.     */
/* Rejection OFF publishes every z; the aligned view u = c z has mean s.*/
/* ------------------------------------------------------------------ */

export const LAB2_GAMMA = 1;
export const LAB2_SECRET = Object.freeze([0.42, 0.24]);
export const LAB2_BETA = 0.5;
export const LAB2_N_MIN = 10;
export const LAB2_N_MAX = 500;

export function lab2SignatureCloud(opts) {
  const o = opts || {};
  const rejection = o.rejection !== false;
  const n = clampInt(o.n, LAB2_N_MIN, LAB2_N_MAX, 200);
  const seed = clampInt(o.seed, 0, 4294967295, 7);
  const gamma = LAB2_GAMMA;
  const beta = LAB2_BETA;
  const s = LAB2_SECRET;
  const bound = gamma - beta;
  const rng = createPrng(seed, 2102);
  const points = [];
  let attempts = 0;
  let rejected = 0;
  let sumX = 0;
  let sumY = 0;
  while (points.length < n && attempts < n * 200) {
    attempts++;
    const yx = (rng.nextFloat() * 2 - 1) * gamma;
    const yy = (rng.nextFloat() * 2 - 1) * gamma;
    const c = rng.nextInt(2) === 0 ? -1 : 1;
    const zx = yx + c * s[0];
    const zy = yy + c * s[1];
    if (rejection && (Math.abs(zx) > bound || Math.abs(zy) > bound)) {
      rejected++;
      continue;
    }
    // Challenge-aligned view u = c z = c y + s: groups both challenge signs
    // together so a secret-dependent shift is visible in one cloud.
    const ux = c * zx;
    const uy = c * zy;
    sumX += ux;
    sumY += uy;
    points.push({ x: ux, y: uy, c });
  }
  const cx = sumX / points.length;
  const cy = sumY / points.length;
  const drift = Math.sqrt(cx * cx + cy * cy);
  const sNorm = Math.sqrt(s[0] * s[0] + s[1] * s[1]);
  const towardSecret = (cx * s[0] + cy * s[1]) / sNorm;
  return {
    rejection, n, seed, gamma, beta, bound, secret: [s[0], s[1]],
    points, attempts, rejected,
    acceptanceRate: points.length / attempts,
    centroid: [cx, cy],
    drift,
    towardSecret,
  };
}
