/* v2.1.1 Interactive PQC Failure Labs: pure model module.
 * Deterministic, seeded toy/educational models for five post-quantum failure
 * modes. Importable by the browser page (/learn/pqc) and by Node tests
 * (work/test_v21_pqc_labs.mjs). No DOM, no storage, no network.
 * These are reduced-parameter teaching models. They are not ML-KEM, ML-DSA,
 * HQC, SIDH, or UOV / MAYO implementations, not security proofs, and not cryptanalytic
 * attacks or side-channel-hardened code. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { createPrng } from "../fractals/experiments/prng.js";

export const PQC_LABS_MODEL_VERSION = "2.1.1";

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
  // The planted coefficient (e = 0) itself can fail on the compressed path
  // (for example d = 2 with the off-by-one bug). Then the implementation has
  // no safe range around the planted value: report implEmpty so the renderer
  // does not draw a false safe box at the planted point.
  const v0 = (m * q) / 2;
  const implEmpty = lab1CompressedDecode(v0, dd, q, offByOne === true) !== m;
  // Exact oracle safe range for m = 1 is [-15, 15]: the tie at distance q/4
  // (lab1ExactDecode(16, 64)) decodes to 0, so the lower edge is -q/4 + 1.
  return { exactLo: -q / 4 + 1, exactHi: q / 4 - 1, implLo: lo, implHi: hi, implEmpty, q };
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

/* ------------------------------------------------------------------ */
/* Lab 3: HQC (Entry 11) syndrome decoding cliff.                       */
/* Toy quasi-cyclic code of length 2n, same parity-check polynomial and */
/* Gallager bit-flipping schedule as the Entry 11 Custom Recipe Runner: */
/* flip e_0 bits whose unsatisfied-check count exceeds half the degree; */
/* only when none do, flip the residual e_1 syndrome bits.             */
/* ------------------------------------------------------------------ */

export const LAB3_N = 15;
export const LAB3_W_MIN = 1;
export const LAB3_W_MAX = 8;
export const LAB3_MAX_ITER = 10;

function gf2Rot(h, shift, n) {
  const out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = h[(i - shift + n) % n];
  return out;
}

export function lab3ParityPoly(n) {
  const h = new Array(n).fill(0);
  const positions = n >= 21 ? [0, 1, 4, 9, 15] : [0, 1, 4];
  for (const q of positions) h[q % n] = 1;
  return h;
}

export function lab3Syndrome(h, e, n) {
  const s = new Array(n).fill(0);
  for (let j = 0; j < n; j++) {
    if (e[j]) {
      const r = gf2Rot(h, j, n);
      for (let i = 0; i < n; i++) s[i] ^= r[i];
    }
    s[j] ^= e[n + j];
  }
  return s;
}

function bitWeight(v) {
  let w = 0;
  for (const x of v) w += x;
  return w;
}

function placeErrors(rng, len, w) {
  const e = new Array(len).fill(0);
  let placed = 0;
  while (placed < w) {
    const j = rng.nextInt(len);
    if (!e[j]) {
      e[j] = 1;
      placed++;
    }
  }
  return e;
}

/* Decodes one error vector and records every iteration for playback. */
export function lab3DecodeTrace(e, n, maxIterations) {
  const h = lab3ParityPoly(n);
  const syn = lab3Syndrome(h, e, n);
  const est = new Array(2 * n).fill(0);
  let cur = syn.slice();
  const frames = [{ iteration: 0, estimate: est.slice(), syndrome: cur.slice(), flipped: [], syndromeWeight: bitWeight(cur) }];
  let iters = 0;
  const seen = new Set();
  let cycle = false;
  while (bitWeight(cur) > 0 && iters < maxIterations) {
    iters++;
    const flip = [];
    for (let j = 0; j < n; j++) {
      const r = gf2Rot(h, j, n);
      let unsat = 0;
      let deg = 0;
      for (let i = 0; i < n; i++) {
        if (r[i]) {
          deg++;
          unsat += cur[i];
        }
      }
      if (unsat * 2 > deg) flip.push(j);
    }
    if (flip.length === 0) {
      for (let i = 0; i < n; i++) if (cur[i]) flip.push(n + i);
    }
    if (flip.length === 0) break;
    for (const j of flip) est[j] ^= 1;
    cur = lab3Syndrome(h, est, n);
    for (let i = 0; i < n; i++) cur[i] ^= syn[i];
    const key = est.join("");
    if (seen.has(key)) cycle = true;
    seen.add(key);
    frames.push({ iteration: iters, estimate: est.slice(), syndrome: cur.slice(), flipped: flip.slice(), syndromeWeight: bitWeight(cur) });
  }
  const recovered = bitWeight(cur) === 0 && est.every((x, i) => x === e[i]);
  return { frames, iterations: iters, recovered, cycle, error: e.slice() };
}

export function lab3SampleError(w, seed, sampleIndex, n) {
  const nn = n || LAB3_N;
  const rng = createPrng(seed, 2103 + sampleIndex);
  return placeErrors(rng, 2 * nn, w);
}

export function lab3FailureCurve(opts) {
  const o = opts || {};
  const n = LAB3_N;
  const samples = clampInt(o.samples, 1, 400, 60);
  const seed = clampInt(o.seed, 0, 4294967295, 7);
  const curve = [];
  for (let w = LAB3_W_MIN; w <= LAB3_W_MAX; w++) {
    let fail = 0;
    for (let s = 0; s < samples; s++) {
      const e = lab3SampleError(w, seed, s, n);
      if (!lab3DecodeTrace(e, n, LAB3_MAX_ITER).recovered) fail++;
    }
    curve.push({ w, failures: fail, samples, failureRate: fail / samples });
  }
  return { n, codeLength: 2 * n, samples, seed, curve };
}

export function lab3Demo(opts) {
  const o = opts || {};
  const w = clampInt(o.w, LAB3_W_MIN, LAB3_W_MAX, 2);
  const seed = clampInt(o.seed, 0, 4294967295, 7);
  const n = LAB3_N;
  const e = lab3SampleError(w, seed, 0, n);
  const trace = lab3DecodeTrace(e, n, LAB3_MAX_ITER);
  return { w, seed, n, codeLength: 2 * n, h: lab3ParityPoly(n), error: e, trace };
}

/* ------------------------------------------------------------------ */
/* Lab 4: SIDH / Castryck-Decru genus-2 splitting (Entry 13).           */
/* Toy picture of a genus-2 curve degenerating to a product of two      */
/* elliptic curves E_1 x E_2 when the candidate torsion coupling        */
/* matches the hidden coupling. Wrong guesses leave the two halves     */
/* joined by a neck (muted blue); the matching guess pinches the waist */
/* to zero (gold split). The Entry 13 toy measures splitting through a */
/* Gram-determinant delta; here the neck width plays that role.        */
/* ------------------------------------------------------------------ */

export const LAB4_GUESS_MIN = 0;
export const LAB4_GUESS_MAX = 100;
export const LAB4_SECRET_GUESS = 62;
export const LAB4_SPLIT_TOLERANCE = 0;

export function lab4State(guess) {
  const g = clampInt(guess, LAB4_GUESS_MIN, LAB4_GUESS_MAX, 20);
  const mismatch = Math.abs(g - LAB4_SECRET_GUESS);
  const coupling = mismatch / Math.max(LAB4_SECRET_GUESS, LAB4_GUESS_MAX - LAB4_SECRET_GUESS);
  const split = mismatch <= LAB4_SPLIT_TOLERANCE;
  // Neck half-width in normalized units: 0 exactly at the match.
  const neck = split ? 0 : 0.12 + 0.88 * Math.pow(coupling, 0.8);
  return {
    guess: g,
    secretGuess: LAB4_SECRET_GUESS,
    mismatch,
    coupling,
    neck,
    split,
    regime: split ? "split: genus-2 curve degenerates to E_1 x E_2" : "tangled: irreducible genus-2 curve",
  };
}

export function lab4Curve(steps) {
  const n = clampInt(steps, 2, 200, 101);
  const out = [];
  for (let i = 0; i < n; i++) {
    const g = Math.round(LAB4_GUESS_MIN + ((LAB4_GUESS_MAX - LAB4_GUESS_MIN) * i) / (n - 1));
    out.push(lab4State(g));
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Lab 5: UOV / MAYO oil-subspace rank and polar-form leaks (Entry 14). */
/* Toy quadratic in secret coordinates (v, o):                         */
/*   Q(v, o) = a v^2 + b v o        (no o^2 term)                      */
/* so Q(0, o) = 0 on the Oil line, matching uov_oil_vanishes, and the  */
/* polar form B((v,o),(0,p)) is linear in the oil variable p, matching */
/* uov_oil_linear_in_oil. The secret invertible mixing T(whip) rotates  */
/* secret coordinates into public coordinates. At whip = 1 the Oil     */
/* line is hidden at an angle; as whip -> 0 the mixing degenerates and */
/* the Oil line lines up with the public y axis (exposed basis).       */
/* ------------------------------------------------------------------ */

export const LAB5_A = 1.0;
export const LAB5_B = 0.8;
export const LAB5_MAX_ANGLE = 0.9;

export function lab5SecretQ(v, o) {
  return LAB5_A * v * v + LAB5_B * v * o;
}

/* Secret -> public rotation by angle theta. */
export function lab5PublicQ(x, y, theta) {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const v = c * x + s * y;
  const o = -s * x + c * y;
  return lab5SecretQ(v, o);
}

/* Coefficient of y^2 in public coordinates: the public-axis Oil-block
 * entry. Zero exactly when the Oil line is exposed along y. */
export function lab5OilBlockEntry(theta) {
  return lab5PublicQ(0, 1, theta);
}

export function lab5State(opts) {
  const o = opts || {};
  const flaw = o.flaw === true;
  const mix = clampInt(o.mix, 0, 100, flaw ? 0 : 100);
  const samples = clampInt(o.samples, 20, 400, 160);
  const seed = clampInt(o.seed, 0, 4294967295, 7);
  const whip = flaw ? 0 : mix / 100;
  const theta = LAB5_MAX_ANGLE * whip;
  const oilBlock = lab5OilBlockEntry(theta);
  // The Oil line is exposed when it is aligned with a public axis (theta = 0).
  const exposed = Math.abs(theta) < 1e-9;
  // Oil line direction in public coordinates: secret (0, 1) mapped by T.
  const dir = [-Math.sin(theta), Math.cos(theta)];
  // The leak reported here is alignment of the Oil line with public axes.
  const rng = createPrng(seed, 2105);
  const points = [];
  for (let i = 0; i < samples; i++) {
    const v = (rng.nextFloat() * 2 - 1) * 0.9;
    const oo = (rng.nextFloat() * 2 - 1) * 1.4;
    const onOil = Math.abs(v) < 0.08;
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    const x = c * v - s * oo;
    const y = s * v + c * oo;
    points.push({ x, y, q: lab5SecretQ(v, oo), onOil });
  }
  let maxOilResidual = 0;
  for (let k = -5; k <= 5; k++) {
    const t = k / 5;
    maxOilResidual = Math.max(maxOilResidual, Math.abs(lab5SecretQ(0, t)));
  }
  return {
    flaw, mix, whip, theta, samples, seed, points,
    oilBlock,
    exposed,
    oilDirection: dir,
    oilAngleDeg: (Math.atan2(dir[0], dir[1]) * 180) / Math.PI,
    maxOilResidual,
    regime: exposed
      ? "exposed: Oil basis aligned with public axis"
      : "hidden: Oil line mixed by invertible transform",
  };
}
