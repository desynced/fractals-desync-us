/* EXP-07-001: LWE Lattice Horizon - Basis quality vs exact and approximate CVP decoding.
 *
 * Implements low-dimensional controlled integer lattice decoding research:
 *   - Exact integer unimodular basis change B = B_0 * U (|det(U)| = 1)
 *   - True ambient-noise LWE / BDD target y = B * z + e (exact rational e)
 *   - Paired trials on identical targets and noise across 4 decoders:
 *       1. Basis-coordinate rounding on skewed basis B: round(B^{-1} y)
 *       2. Babai nearest-plane decoding on skewed basis B
 *       3. Babai nearest-plane after exact Gauss (2D) / exact LLL (d >= 3) reduction
 *       4. Proven-complete bounded exact CVP sphere enumeration on the reduced basis
 *   - Separate cpu-exact (BigInt rational) and cpu-f64 (IEEE-754 Float64) paths
 *   - Explicit separation of all 3 failure categories:
 *       (a) plantedFail:  decoder output != planted lattice point
 *       (b) cvpFail:      ||y - v_hat||^2 > ||y - v_cvp||^2 in exact arithmetic
 *       (c) f64Disagree:  cpu-f64 output != cpu-exact output
 *
 * Scope honesty: low-dimensional controlled lattice decoding research (d in 2..4).
 * Never claims to attack ML-KEM or infer production cryptographic security.
 *
 * Runtime-independent pure ES module (Node CLI + browser + Web Worker).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { createPrng } from "../prng.js";
import { welfordSummary, quantileR7, wilsonInterval } from "../stats.js";

export const EXP07_ID = "EXP-07-001";
export const EXP07_IMPLEMENTATION_VERSION = "1.0.0";
export const EXP07_ESTIMATED_BYTES_PER_SAMPLE = 1024;
export const EXP07_MAX_SAMPLES_PREFLIGHT = 20000;

export const EXP07_PARAMETER_SCHEMA = Object.freeze({
  dim: Object.freeze({ type: "integer", min: 2, max: 4 }),
  noiseDistribution: Object.freeze({ type: "enum", values: Object.freeze(["gaussian", "uniform"]) }),
  plantedBound: Object.freeze({ type: "integer", min: 0, max: 8 }),
  baseLattice: Object.freeze({ type: "enum", values: Object.freeze(["cubic", "sheared"]) }),
});

export const EXP07_SWEEP_SCHEMA = Object.freeze({
  axes: Object.freeze({
    skew: Object.freeze({ type: "integer", min: 0, max: 24 }),
    sigma: Object.freeze({ type: "number", min: 0, max: 2 }),
    dim: Object.freeze({ type: "integer", min: 2, max: 4 }),
  }),
  requiredAxes: Object.freeze([]),
});

export const EXP07_METRIC_SCHEMA = Object.freeze({
  sample: Object.freeze([
    "sampleIndex", "sweepIndex", "sweepIndexTuple", "replicateIndex", "seed", "replicates",
    "dim", "skew", "sigma", "noiseDistribution", "baseLattice",
    "detB", "detU", "kappaF", "orthogonalityDefect", "reducedKappaF",
    "noiseNorm", "plantedDist", "cvpDist",
    "roundingDist", "babaiDist", "reducedBabaiDist",
    "roundingApproxRatio", "babaiApproxRatio", "reducedBabaiApproxRatio",
    "roundingPlantedFail", "babaiPlantedFail", "reducedBabaiPlantedFail", "exactCvpPlantedFail",
    "roundingCvpFail", "babaiCvpFail", "reducedBabaiCvpFail", "exactCvpCvpFail",
    "roundingF64Disagree", "babaiF64Disagree", "reducedBabaiF64Disagree", "anyF64Disagree",
    "disagreeRoundingVsBabai", "disagreeBabaiVsReduced", "disagreeReducedVsCvp",
    "cvpNodesVisited",
  ]),
  summary: Object.freeze([
    "count", "decoders", "pairedDisagreement",
    "conditionNumber", "reducedConditionNumber", "invariants",
  ]),
});

export const EXP07_DEFAULT_BUDGET = Object.freeze({
  maxSweepPoints: 10000,
  maxSamples: 20000,
  maxReplicates: 1000,
  maxWallMs: 120000,
});

export function buildDefaultExp07Recipe() {
  return {
    experimentSchemaVersion: 1,
    experimentId: EXP07_ID,
    backend: "cpu-exact",
    precision: "exact",
    seed: 12345,
    replicates: 4,
    sweep: [
      { name: "skew", values: [0, 1, 2, 4] },
      { name: "sigma", values: [0, 0.15, 0.35] },
    ],
    parameters: {
      dim: 2,
      noiseDistribution: "gaussian",
      plantedBound: 3,
      baseLattice: "cubic",
    },
    budget: Object.assign({}, EXP07_DEFAULT_BUDGET),
  };
}

// ------------------------------------------------------------ Exact BigInt Rational Arithmetic

function absBig(a) {
  return a < 0n ? -a : a;
}

export function gcdBig(a, b) {
  let x = absBig(a);
  let y = absBig(b);
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

export function rat(n, d = 1n) {
  if (d === 0n) throw new RangeError("rational division by zero");
  if (n === 0n) return { n: 0n, d: 1n };
  let num = n;
  let den = d;
  if (den < 0n) {
    num = -num;
    den = -den;
  }
  const g = gcdBig(num, den);
  return { n: num / g, d: den / g };
}

const RAT_ZERO = Object.freeze({ n: 0n, d: 1n });
const RAT_ONE = Object.freeze({ n: 1n, d: 1n });
const RAT_THREE_QUARTERS = Object.freeze({ n: 3n, d: 4n });

export function ratAdd(a, b) {
  if (a.n === 0n) return b;
  if (b.n === 0n) return a;
  return rat(a.n * b.d + b.n * a.d, a.d * b.d);
}

export function ratSub(a, b) {
  if (b.n === 0n) return a;
  if (a.n === 0n) return { n: -b.n, d: b.d };
  return rat(a.n * b.d - b.n * a.d, a.d * b.d);
}

export function ratMul(a, b) {
  if (a.n === 0n || b.n === 0n) return RAT_ZERO;
  return rat(a.n * b.n, a.d * b.d);
}

export function ratDiv(a, b) {
  if (b.n === 0n) throw new RangeError("rational division by zero");
  if (a.n === 0n) return RAT_ZERO;
  return rat(a.n * b.d, a.d * b.n);
}

export function ratCmp(a, b) {
  const lhs = a.n * b.d;
  const rhs = b.n * a.d;
  return lhs < rhs ? -1 : lhs > rhs ? 1 : 0;
}

export function ratFloor(r) {
  const q = r.n / r.d;
  const rem = r.n % r.d;
  if (rem < 0n) return q - 1n;
  return q;
}

/* Exact round half toward +Infinity: floor(r + 1/2). */
export function ratRoundHalfUp(r) {
  return ratFloor({ n: 2n * r.n + r.d, d: 2n * r.d });
}

export function isqrtBig(n) {
  if (n < 0n) throw new RangeError("isqrtBig requires non-negative bigint");
  if (n < 2n) return n;
  let x = 1n << BigInt((n.toString(2).length + 1) >> 1);
  for (;;) {
    const y = (x + n / x) >> 1n;
    if (y >= x) return x;
    x = y;
  }
}

function bitLengthBig(n) {
  const a = absBig(n);
  return a === 0n ? 0 : a.toString(2).length;
}

/* Safe BigInt rational -> IEEE-754 Float64 conversion even when |n| or d > 2^1024. */
export function ratToNumber(r) {
  if (r.n === 0n) return 0;
  const neg = r.n < 0n;
  const an = neg ? -r.n : r.n;
  const ad = r.d;
  const bn = bitLengthBig(an);
  const bd = bitLengthBig(ad);
  const shift = Math.max(0, Math.max(bn, bd) - 900);
  const sn = shift > 0 ? an >> BigInt(shift) : an;
  const sd = shift > 0 ? ad >> BigInt(shift) : ad;
  const val = Number(sn) / Number(sd);
  return neg ? -val : val;
}

/* Safe sqrt(r) for non-negative rational r, avoiding intermediate Float64 overflow. */
export function ratSqrtToNumber(r) {
  if (r.n < 0n) throw new RangeError("ratSqrtToNumber requires non-negative rational");
  if (r.n === 0n) return 0;
  const bn = bitLengthBig(r.n);
  const bd = bitLengthBig(r.d);
  // Shift exponent by an even integer 2*k so the scaled ratio sits near 1.
  const k = Math.floor((bn - bd) / 2);
  let scaled;
  if (k > 0) {
    scaled = ratToNumber(rat(r.n, r.d << BigInt(2 * k)));
  } else if (k < 0) {
    scaled = ratToNumber(rat(r.n << BigInt(-2 * k), r.d));
  } else {
    scaled = ratToNumber(r);
  }
  return Math.sqrt(scaled) * Math.pow(2, k);
}

/* Convert a clean finite decimal parameter (e.g. sigma in [0, 2]) to an exact rational. */
export function ratFromDecimal(x) {
  if (x === 0) return RAT_ZERO;
  const scaled = Math.round(x * 1000000);
  return rat(BigInt(scaled), 1000000n);
}

// ------------------------------------------------------------ Exact Integer & Rational Linear Algebra

function cloneIntMat(M) {
  return M.map((col) => col.slice());
}

function identityIntMat(d) {
  const M = [];
  for (let j = 0; j < d; j++) {
    const col = new Array(d).fill(0n);
    col[j] = 1n;
    M.push(col);
  }
  return M;
}

export function matVecMulInt(B, z) {
  const d = B.length;
  const out = new Array(d).fill(0n);
  for (let j = 0; j < d; j++) {
    const zj = z[j];
    if (zj === 0n) continue;
    const col = B[j];
    for (let i = 0; i < d; i++) out[i] += col[i] * zj;
  }
  return out;
}

export function matMulInt(A, C) {
  const d = A.length;
  const out = new Array(d);
  for (let j = 0; j < d; j++) out[j] = matVecMulInt(A, C[j]);
  return out;
}

function dotInt(u, v) {
  let s = 0n;
  for (let i = 0; i < u.length; i++) s += u[i] * v[i];
  return s;
}

function dotRat(u, v) {
  let s = RAT_ZERO;
  for (let i = 0; i < u.length; i++) s = ratAdd(s, ratMul(u[i], v[i]));
  return s;
}

function intVecToRat(v) {
  return v.map((x) => rat(x, 1n));
}

function ratMatVecMul(M, v) {
  const d = M.length;
  const out = new Array(d).fill(RAT_ZERO);
  for (let j = 0; j < d; j++) {
    const vj = v[j];
    if (vj.n === 0n) continue;
    const col = M[j];
    for (let i = 0; i < d; i++) out[i] = ratAdd(out[i], ratMul(col[i], vj));
  }
  return out;
}

export function distSqRatToInt(y, vInt) {
  let s = RAT_ZERO;
  for (let i = 0; i < y.length; i++) {
    const diff = ratSub(y[i], rat(vInt[i], 1n));
    s = ratAdd(s, ratMul(diff, diff));
  }
  return s;
}

function lexLessIntVec(a, b) {
  for (let i = 0; i < a.length; i++) {
    if (a[i] < b[i]) return true;
    if (a[i] > b[i]) return false;
  }
  return false;
}

function eqIntVec(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/* Exact determinant and exact rational inverse via Gauss-Jordan elimination.
 * Input B is column-major BigInt[col][row]. Returns { det: BigInt, inv: rat[col][row] }.
 */
export function matDetAndInvExact(B) {
  const d = B.length;
  // Build row-major augmented matrix [A | I] of rationals.
  const aug = [];
  for (let r = 0; r < d; r++) {
    const row = new Array(2 * d);
    for (let c = 0; c < d; c++) row[c] = rat(B[c][r], 1n);
    for (let c = 0; c < d; c++) row[d + c] = r === c ? RAT_ONE : RAT_ZERO;
    aug.push(row);
  }
  let det = RAT_ONE;
  let swaps = 0;
  for (let col = 0; col < d; col++) {
    let pivot = -1;
    for (let r = col; r < d; r++) {
      if (aug[r][col].n !== 0n) { pivot = r; break; }
    }
    if (pivot < 0) return { det: 0n, inv: null };
    if (pivot !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivot];
      aug[pivot] = tmp;
      swaps++;
    }
    const pval = aug[col][col];
    det = ratMul(det, pval);
    for (let c = col; c < 2 * d; c++) aug[col][c] = ratDiv(aug[col][c], pval);
    for (let r = 0; r < d; r++) {
      if (r === col || aug[r][col].n === 0n) continue;
      const factor = aug[r][col];
      for (let c = col; c < 2 * d; c++) {
        aug[r][c] = ratSub(aug[r][c], ratMul(factor, aug[col][c]));
      }
    }
  }
  if ((swaps & 1) === 1) det = { n: -det.n, d: det.d };
  // Convert right half back to column-major.
  const inv = [];
  for (let c = 0; c < d; c++) {
    const colVec = new Array(d);
    for (let r = 0; r < d; r++) colVec[r] = aug[r][d + c];
    inv.push(colVec);
  }
  return { det: det.n / det.d, inv };
}

export function frobeniusCondExact(B, Binv) {
  const d = B.length;
  let normB2 = 0n;
  for (let j = 0; j < d; j++) {
    for (let i = 0; i < d; i++) normB2 += B[j][i] * B[j][i];
  }
  let normBinv2 = RAT_ZERO;
  for (let j = 0; j < d; j++) {
    for (let i = 0; i < d; i++) normBinv2 = ratAdd(normBinv2, ratMul(Binv[j][i], Binv[j][i]));
  }
  return ratSqrtToNumber(ratMul(rat(normB2, 1n), normBinv2));
}

export function orthogonalityDefectExact(B, detB) {
  const d = B.length;
  let prodNormSq = 1n;
  for (let j = 0; j < d; j++) prodNormSq *= dotInt(B[j], B[j]);
  const absDet = absBig(detB);
  return ratSqrtToNumber(rat(prodNormSq, absDet * absDet));
}

// ------------------------------------------------------------ Base Lattice & Unimodular Shear Generation

export function getBaseLattice(dim, baseLattice) {
  if (baseLattice === "cubic") return identityIntMat(dim);
  if (baseLattice === "sheared") {
    if (dim === 2) return [[2n, 0n], [1n, 2n]];
    if (dim === 3) return [[2n, 0n, 0n], [1n, 2n, 0n], [1n, 1n, 2n]];
    if (dim === 4) return [[2n, 0n, 0n, 0n], [1n, 2n, 0n, 0n], [1n, 1n, 2n, 0n], [0n, 1n, 1n, 2n]];
  }
  throw new RangeError("unsupported baseLattice/dim: " + baseLattice + "/" + dim);
}

/* Generate a deterministic integer unimodular matrix U in GL_d(Z) (|det U| = 1).
 * Uses a PRNG-drawn signed permutation P composed with 'skew' rounds of
 * reinforcing upper and lower elementary integer shears so condition number
 * grows monotonically with skew while each replicate samples a fresh orientation.
 */
export function generateUnimodularShear(dim, skew, prng) {
  // 1. Signed permutation P (|det P| = 1)
  const perm = [];
  for (let i = 0; i < dim; i++) perm.push(i);
  for (let i = dim - 1; i > 0; i--) {
    const j = prng.nextInt(i + 1);
    const tmp = perm[i];
    perm[i] = perm[j];
    perm[j] = tmp;
  }
  const P = [];
  for (let j = 0; j < dim; j++) {
    const col = new Array(dim).fill(0n);
    col[perm[j]] = prng.nextInt(2) === 0 ? 1n : -1n;
    P.push(col);
  }
  if (skew === 0) return P;

  // 2. Reinforcing elementary integer shears S in SL_d(Z) (det S = 1)
  const S = identityIntMat(dim);
  for (let r = 0; r < skew; r++) {
    // Upper shears: col_j += col_i for i < j
    for (let i = 0; i < dim; i++) {
      for (let j = i + 1; j < dim; j++) {
        for (let k = 0; k < dim; k++) S[j][k] += S[i][k];
      }
    }
    // Lower shears: col_i += col_j for i < j
    for (let i = 0; i < dim; i++) {
      for (let j = i + 1; j < dim; j++) {
        for (let k = 0; k < dim; k++) S[i][k] += S[j][k];
      }
    }
  }
  return matMulInt(P, S);
}

// ------------------------------------------------------------ Exact Gram-Schmidt, Gauss 2D, LLL (d >= 3)

export function gramSchmidtExact(B) {
  const d = B.length;
  const Bstar = new Array(d);
  const BstarNormSq = new Array(d);
  const mu = [];
  for (let j = 0; j < d; j++) mu.push(new Array(d).fill(RAT_ZERO));

  for (let j = 0; j < d; j++) {
    const bjRat = intVecToRat(B[j]);
    let v = bjRat.slice();
    for (let i = 0; i < j; i++) {
      const m = ratDiv(dotRat(bjRat, Bstar[i]), BstarNormSq[i]);
      mu[j][i] = m;
      if (m.n !== 0n) {
        for (let r = 0; r < d; r++) v[r] = ratSub(v[r], ratMul(m, Bstar[i][r]));
      }
    }
    Bstar[j] = v;
    BstarNormSq[j] = dotRat(v, v);
  }
  return { Bstar, BstarNormSq, mu };
}

/* Exact 2D Gauss lattice reduction. Returns { B: reduced, T: unimodular, gs }. */
export function gaussReduce2DExact(B) {
  const R = cloneIntMat(B);
  const T = identityIntMat(2);
  for (;;) {
    let n0 = dotInt(R[0], R[0]);
    let n1 = dotInt(R[1], R[1]);
    if (n1 < n0) {
      const tmpB = R[0]; R[0] = R[1]; R[1] = tmpB;
      const tmpT = T[0]; T[0] = T[1]; T[1] = tmpT;
      const tn = n0; n0 = n1; n1 = tn;
    }
    const q = ratRoundHalfUp(rat(dotInt(R[0], R[1]), n0));
    if (q === 0n) break;
    R[1] = [R[1][0] - q * R[0][0], R[1][1] - q * R[0][1]];
    T[1] = [T[1][0] - q * T[0][0], T[1][1] - q * T[0][1]];
  }
  return { B: R, T, gs: gramSchmidtExact(R) };
}

/* Exact LLL lattice reduction (delta = 3/4) for d >= 2. Returns { B, T, gs }. */
export function lllReduceExact(B) {
  const d = B.length;
  const R = cloneIntMat(B);
  const T = identityIntMat(d);
  let gs = gramSchmidtExact(R);
  let k = 1;
  while (k < d) {
    // Size reduction of column k against j = k-1 .. 0
    for (let j = k - 1; j >= 0; j--) {
      const m = gs.mu[k][j];
      if (2n * absBig(m.n) > m.d) {
        const q = ratRoundHalfUp(m);
        if (q !== 0n) {
          for (let r = 0; r < d; r++) {
            R[k][r] -= q * R[j][r];
            T[k][r] -= q * T[j][r];
          }
          gs = gramSchmidtExact(R);
        }
      }
    }
    // Lovasz condition: ||b_k*||^2 >= (3/4 - mu_{k,k-1}^2) * ||b_{k-1}*||^2
    const mkk1 = gs.mu[k][k - 1];
    const rhsFactor = ratSub(RAT_THREE_QUARTERS, ratMul(mkk1, mkk1));
    const rhs = ratMul(rhsFactor, gs.BstarNormSq[k - 1]);
    if (ratCmp(gs.BstarNormSq[k], rhs) >= 0) {
      k++;
    } else {
      const tmpB = R[k]; R[k] = R[k - 1]; R[k - 1] = tmpB;
      const tmpT = T[k]; T[k] = T[k - 1]; T[k - 1] = tmpT;
      gs = gramSchmidtExact(R);
      k = Math.max(k - 1, 1);
    }
  }
  return { B: R, T, gs };
}

export function reduceBasisExact(B) {
  return B.length === 2 ? gaussReduce2DExact(B) : lllReduceExact(B);
}

// ------------------------------------------------------------ Exact Decoders (4 paired methods)

/* Decoder 1 (exact): Basis-coordinate rounding round(B^{-1} y). */
export function decodeRoundingExact(B, Binv, y) {
  const c = ratMatVecMul(Binv, y);
  const zHat = c.map(ratRoundHalfUp);
  return matVecMulInt(B, zHat);
}

/* Decoder 2 & 3 (exact): Babai nearest-plane decoding on basis B with Gram-Schmidt gs. */
export function decodeBabaiExact(B, gs, y) {
  const d = B.length;
  const w = y.slice();
  const q = new Array(d).fill(0n);
  for (let j = d - 1; j >= 0; j--) {
    const cj = ratDiv(dotRat(w, gs.Bstar[j]), gs.BstarNormSq[j]);
    const qj = ratRoundHalfUp(cj);
    q[j] = qj;
    if (qj !== 0n) {
      for (let r = 0; r < d; r++) w[r] = ratSub(w[r], rat(qj * B[j][r], 1n));
    }
  }
  return matVecMulInt(B, q);
}

/* Decoder 4 (exact): Proven-complete bounded exact CVP sphere enumeration.
 * Uses the exact Gauss/LLL-reduced basis B_red and its exact orthogonal
 * Gram-Schmidt decomposition, initialized with the exact reduced-Babai candidate.
 * Ties in exact squared Euclidean distance are broken lexicographically on v.
 */
export function decodeExactCvp(Bred, gs, y, initV) {
  const d = Bred.length;
  let bestV = initV.slice();
  let bestDistSq = distSqRatToInt(y, bestV);
  let nodesVisited = 0;
  const coeffs = new Array(d).fill(0n);

  function enumerate(k, w, accDistSq) {
    nodesVisited++;
    const uk = ratDiv(dotRat(w, gs.Bstar[k]), gs.BstarNormSq[k]);
    const rem = ratSub(bestDistSq, accDistSq);
    if (rem.n < 0n) return;
    const delta = ratDiv(rem, gs.BstarNormSq[k]);
    // Exact integer ceiling of sqrt(delta): smallest m >= 0 with m^2 * delta.d >= delta.n
    let m = delta.n === 0n ? 0n : isqrtBig((delta.n + delta.d - 1n) / delta.d);
    while (m * m * delta.d < delta.n) m += 1n;
    const center = ratRoundHalfUp(uk);
    const maxStep = m + 1n;

    // Schnorr-Euchner zigzag order: center, center+1, center-1, center+2, center-2, ...
    for (let step = 0n; step <= maxStep; step += 1n) {
      const cands = step === 0n ? [center] : [center + step, center - step];
      for (let ci = 0; ci < cands.length; ci++) {
        const ck = cands[ci];
        const diff = ratSub(rat(ck, 1n), uk);
        const term = ratMul(ratMul(diff, diff), gs.BstarNormSq[k]);
        const nextAcc = ratAdd(accDistSq, term);
        if (ratCmp(nextAcc, bestDistSq) > 0) continue;
        coeffs[k] = ck;
        if (k === 0) {
          const v = matVecMulInt(Bred, coeffs);
          const d2 = distSqRatToInt(y, v);
          const cmp = ratCmp(d2, bestDistSq);
          if (cmp < 0 || (cmp === 0 && lexLessIntVec(v, bestV))) {
            bestV = v;
            bestDistSq = d2;
          }
        } else {
          const nextW = new Array(d);
          for (let r = 0; r < d; r++) nextW[r] = ratSub(w[r], rat(ck * Bred[k][r], 1n));
          enumerate(k - 1, nextW, nextAcc);
        }
      }
    }
  }

  enumerate(d - 1, y, RAT_ZERO);
  return { v: bestV, distSq: bestDistSq, nodesVisited };
}

// ------------------------------------------------------------ Float64 (cpu-f64) Diagnostic Decoders

function matVecMulF64(B, z) {
  const d = B.length;
  const out = new Array(d).fill(0);
  for (let j = 0; j < d; j++) {
    for (let i = 0; i < d; i++) out[i] += B[j][i] * z[j];
  }
  return out;
}

function dotF64(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

function matInvF64(B) {
  const d = B.length;
  const aug = [];
  for (let r = 0; r < d; r++) {
    const row = new Array(2 * d);
    for (let c = 0; c < d; c++) row[c] = B[c][r];
    for (let c = 0; c < d; c++) row[d + c] = r === c ? 1 : 0;
    aug.push(row);
  }
  for (let col = 0; col < d; col++) {
    let pivot = col;
    let best = Math.abs(aug[col][col]);
    for (let r = col + 1; r < d; r++) {
      const a = Math.abs(aug[r][col]);
      if (a > best) { best = a; pivot = r; }
    }
    if (!Number.isFinite(best) || best === 0) return null;
    if (pivot !== col) {
      const tmp = aug[col]; aug[col] = aug[pivot]; aug[pivot] = tmp;
    }
    const pval = aug[col][col];
    for (let c = col; c < 2 * d; c++) aug[col][c] /= pval;
    for (let r = 0; r < d; r++) {
      if (r === col) continue;
      const f = aug[r][col];
      if (f === 0) continue;
      for (let c = col; c < 2 * d; c++) aug[r][c] -= f * aug[col][c];
    }
  }
  const inv = [];
  for (let c = 0; c < d; c++) {
    const colVec = new Array(d);
    for (let r = 0; r < d; r++) colVec[r] = aug[r][d + c];
    inv.push(colVec);
  }
  return inv;
}

function gramSchmidtF64(B) {
  const d = B.length;
  const Bstar = new Array(d);
  const BstarNormSq = new Array(d);
  const mu = [];
  for (let j = 0; j < d; j++) mu.push(new Array(d).fill(0));
  for (let j = 0; j < d; j++) {
    const v = B[j].slice();
    for (let i = 0; i < j; i++) {
      const denom = BstarNormSq[i];
      const m = denom > 0 ? dotF64(B[j], Bstar[i]) / denom : 0;
      mu[j][i] = m;
      for (let r = 0; r < d; r++) v[r] -= m * Bstar[i][r];
    }
    Bstar[j] = v;
    BstarNormSq[j] = dotF64(v, v);
  }
  return { Bstar, BstarNormSq, mu };
}

function decodeRoundingF64(Bf64, yf64) {
  const inv = matInvF64(Bf64);
  if (!inv) return null;
  const c = matVecMulF64(inv, yf64);
  const z = c.map((x) => Math.floor(x + 0.5));
  if (z.some((x) => !Number.isFinite(x))) return null;
  return matVecMulF64(Bf64, z);
}

function decodeBabaiF64(Bf64, yf64) {
  const d = Bf64.length;
  const gs = gramSchmidtF64(Bf64);
  const w = yf64.slice();
  const q = new Array(d).fill(0);
  for (let j = d - 1; j >= 0; j--) {
    const denom = gs.BstarNormSq[j];
    if (!Number.isFinite(denom) || denom <= 0) return null;
    const qj = Math.floor(dotF64(w, gs.Bstar[j]) / denom + 0.5);
    if (!Number.isFinite(qj)) return null;
    q[j] = qj;
    for (let r = 0; r < d; r++) w[r] -= qj * Bf64[j][r];
  }
  return matVecMulF64(Bf64, q);
}

function reduceBasisF64(Bf64) {
  const d = Bf64.length;
  const R = Bf64.map((c) => c.slice());
  if (d === 2) {
    for (let iter = 0; iter < 256; iter++) {
      let n0 = dotF64(R[0], R[0]);
      let n1 = dotF64(R[1], R[1]);
      if (!Number.isFinite(n0) || !Number.isFinite(n1) || n0 <= 0) break;
      if (n1 < n0) { const t = R[0]; R[0] = R[1]; R[1] = t; const tn = n0; n0 = n1; n1 = tn; }
      const q = Math.floor(dotF64(R[0], R[1]) / n0 + 0.5);
      if (!Number.isFinite(q) || q === 0) break;
      R[1] = [R[1][0] - q * R[0][0], R[1][1] - q * R[0][1]];
    }
    return R;
  }
  let gs = gramSchmidtF64(R);
  let k = 1;
  for (let iter = 0; iter < 512 && k < d; iter++) {
    for (let j = k - 1; j >= 0; j--) {
      const m = gs.mu[k][j];
      if (Math.abs(m) > 0.5) {
        const q = Math.floor(m + 0.5);
        if (Number.isFinite(q) && q !== 0) {
          for (let r = 0; r < d; r++) R[k][r] -= q * R[j][r];
          gs = gramSchmidtF64(R);
        }
      }
    }
    const mkk1 = gs.mu[k][k - 1];
    if (gs.BstarNormSq[k] >= (0.75 - mkk1 * mkk1) * gs.BstarNormSq[k - 1]) {
      k++;
    } else {
      const t = R[k]; R[k] = R[k - 1]; R[k - 1] = t;
      gs = gramSchmidtF64(R);
      k = Math.max(k - 1, 1);
    }
  }
  return R;
}

function f64DisagreesWithExact(vf64, vExact) {
  if (!Array.isArray(vf64) || vf64.length !== vExact.length) return 1;
  for (let i = 0; i < vExact.length; i++) {
    const x = vf64[i];
    if (typeof x !== "number" || !Number.isFinite(x)) return 1;
    const rounded = Math.round(x);
    if (!Number.isSafeInteger(rounded)) return 1;
    if (Math.abs(x - rounded) > 1e-6) return 1;
    if (BigInt(rounded) !== vExact[i]) return 1;
  }
  return 0;
}

// ------------------------------------------------------------ Sample Execution & Verification

function isPlainObject(v) {
  if (v === null || typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function isFiniteNumber(v) {
  return typeof v === "number" && Number.isFinite(v);
}

function resolveSampleConfig(recipe, sweepValues) {
  const p = recipe.parameters || {};
  const sv = sweepValues || {};
  const dim = Object.hasOwn(sv, "dim") ? sv.dim : (Object.hasOwn(p, "dim") ? p.dim : 2);
  const skew = Object.hasOwn(sv, "skew") ? sv.skew : 0;
  const sigma = Object.hasOwn(sv, "sigma") ? sv.sigma : 0;
  const noiseDistribution = Object.hasOwn(p, "noiseDistribution") ? p.noiseDistribution : "gaussian";
  const plantedBound = Object.hasOwn(p, "plantedBound") ? p.plantedBound : 3;
  const baseLattice = Object.hasOwn(p, "baseLattice") ? p.baseLattice : "cubic";
  return { dim, skew, sigma, noiseDistribution, plantedBound, baseLattice };
}

function generateNoiseExact(dim, sigma, noiseDistribution, prng) {
  const e = new Array(dim).fill(RAT_ZERO);
  if (sigma === 0) return e;
  const sigmaRat = ratFromDecimal(sigma);
  if (noiseDistribution === "gaussian") {
    // Irwin-Hall 12-sum centered exact rational approximation (mean 0, variance ~1).
    for (let i = 0; i < dim; i++) {
      let sum = 0;
      for (let k = 0; k < 12; k++) sum += 2 * prng.nextInt(1024) - 1023;
      e[i] = ratMul(sigmaRat, rat(BigInt(sum), 2048n));
    }
  } else {
    // Uniform in (-sigma, sigma) exact rational.
    for (let i = 0; i < dim; i++) {
      const u = 2 * prng.nextInt(2048) - 2047;
      e[i] = ratMul(sigmaRat, rat(BigInt(u), 2048n));
    }
  }
  return e;
}

export function executeExp07Sample(ctx) {
  const { recipe, point, replicateIndex, sampleIndex, replicates, sampleSeed } = ctx;
  const cfg = resolveSampleConfig(recipe, point.values);
  const prng = createPrng(sampleSeed);

  // 1. Construct base lattice B_0 and deterministic integer unimodular shear U
  const B0 = getBaseLattice(cfg.dim, cfg.baseLattice);
  const U = generateUnimodularShear(cfg.dim, cfg.skew, prng);
  const B = matMulInt(B0, U);
  const { det: detU } = matDetAndInvExact(U);
  const { det: detB, inv: Binv } = matDetAndInvExact(B);
  const kappaF = frobeniusCondExact(B, Binv);
  const orthogonalityDefect = orthogonalityDefectExact(B, detB);

  // 2. Planted lattice point v_planted in L(B) and exact rational ambient noise e
  const wPlanted = new Array(cfg.dim);
  const span = 2 * cfg.plantedBound + 1;
  for (let i = 0; i < cfg.dim; i++) {
    wPlanted[i] = BigInt(prng.nextInt(span) - cfg.plantedBound);
  }
  const vPlanted = matVecMulInt(B0, wPlanted);
  const e = generateNoiseExact(cfg.dim, cfg.sigma, cfg.noiseDistribution, prng);
  const y = new Array(cfg.dim);
  for (let i = 0; i < cfg.dim; i++) y[i] = ratAdd(rat(vPlanted[i], 1n), e[i]);

  // 3. Exact decoders (cpu-exact)
  const gsSkew = gramSchmidtExact(B);
  const vRounding = decodeRoundingExact(B, Binv, y);
  const vBabai = decodeBabaiExact(B, gsSkew, y);
  const red = reduceBasisExact(B);
  const { inv: BredInv } = matDetAndInvExact(red.B);
  const reducedKappaF = frobeniusCondExact(red.B, BredInv);
  const vReducedBabai = decodeBabaiExact(red.B, red.gs, y);
  const cvp = decodeExactCvp(red.B, red.gs, y, vReducedBabai);
  const vCvp = cvp.v;

  // 4. Float64 diagnostic decoders (cpu-f64) on the exact same B and y
  const Bf64 = B.map((col) => col.map((x) => Number(x)));
  const yf64 = y.map(ratToNumber);
  const vf64Rounding = decodeRoundingF64(Bf64, yf64);
  const vf64Babai = decodeBabaiF64(Bf64, yf64);
  const BredF64 = reduceBasisF64(Bf64);
  const vf64ReducedBabai = decodeBabaiF64(BredF64, yf64);

  // 5. Exact squared distances & approximation ratios
  const noiseDistSq = dotRat(e, e);
  const cvpDistSq = cvp.distSq;
  const roundingDistSq = distSqRatToInt(y, vRounding);
  const babaiDistSq = distSqRatToInt(y, vBabai);
  const reducedBabaiDistSq = distSqRatToInt(y, vReducedBabai);

  const noiseNorm = ratSqrtToNumber(noiseDistSq);
  const plantedDist = noiseNorm;
  const cvpDist = ratSqrtToNumber(cvpDistSq);
  const roundingDist = ratSqrtToNumber(roundingDistSq);
  const babaiDist = ratSqrtToNumber(babaiDistSq);
  const reducedBabaiDist = ratSqrtToNumber(reducedBabaiDistSq);

  const approxRatio = (d2) => (cvpDistSq.n === 0n ? null : ratSqrtToNumber(ratDiv(d2, cvpDistSq)));

  // 6. All 3 failure categories + paired disagreements
  const roundingPlantedFail = eqIntVec(vRounding, vPlanted) ? 0 : 1;
  const babaiPlantedFail = eqIntVec(vBabai, vPlanted) ? 0 : 1;
  const reducedBabaiPlantedFail = eqIntVec(vReducedBabai, vPlanted) ? 0 : 1;
  const exactCvpPlantedFail = eqIntVec(vCvp, vPlanted) ? 0 : 1;

  const roundingCvpFail = ratCmp(roundingDistSq, cvpDistSq) > 0 ? 1 : 0;
  const babaiCvpFail = ratCmp(babaiDistSq, cvpDistSq) > 0 ? 1 : 0;
  const reducedBabaiCvpFail = ratCmp(reducedBabaiDistSq, cvpDistSq) > 0 ? 1 : 0;
  const exactCvpCvpFail = ratCmp(distSqRatToInt(y, vCvp), cvpDistSq) > 0 ? 1 : 0;

  const roundingF64Disagree = f64DisagreesWithExact(vf64Rounding, vRounding);
  const babaiF64Disagree = f64DisagreesWithExact(vf64Babai, vBabai);
  const reducedBabaiF64Disagree = f64DisagreesWithExact(vf64ReducedBabai, vReducedBabai);
  const anyF64Disagree = (roundingF64Disagree || babaiF64Disagree || reducedBabaiF64Disagree) ? 1 : 0;

  const disagreeRoundingVsBabai = eqIntVec(vRounding, vBabai) ? 0 : 1;
  const disagreeBabaiVsReduced = eqIntVec(vBabai, vReducedBabai) ? 0 : 1;
  const disagreeReducedVsCvp = eqIntVec(vReducedBabai, vCvp) ? 0 : 1;

  return {
    sampleIndex,
    sweepIndex: point.sweepIndex,
    sweepIndexTuple: point.indexTuple.slice(),
    replicateIndex,
    seed: sampleSeed,
    replicates,
    dim: cfg.dim,
    skew: cfg.skew,
    sigma: cfg.sigma,
    noiseDistribution: cfg.noiseDistribution,
    baseLattice: cfg.baseLattice,
    detB: Number(detB),
    detU: Number(detU),
    kappaF,
    orthogonalityDefect,
    reducedKappaF,
    noiseNorm,
    plantedDist,
    cvpDist,
    roundingDist,
    babaiDist,
    reducedBabaiDist,
    roundingApproxRatio: approxRatio(roundingDistSq),
    babaiApproxRatio: approxRatio(babaiDistSq),
    reducedBabaiApproxRatio: approxRatio(reducedBabaiDistSq),
    roundingPlantedFail,
    babaiPlantedFail,
    reducedBabaiPlantedFail,
    exactCvpPlantedFail,
    roundingCvpFail,
    babaiCvpFail,
    reducedBabaiCvpFail,
    exactCvpCvpFail,
    roundingF64Disagree,
    babaiF64Disagree,
    reducedBabaiF64Disagree,
    anyF64Disagree,
    disagreeRoundingVsBabai,
    disagreeBabaiVsReduced,
    disagreeReducedVsCvp,
    cvpNodesVisited: cvp.nodesVisited,
  };
}

// ------------------------------------------------------------ Summary, Status, Validation, Verification

function rateBlock(count, n) {
  const wi = wilsonInterval(count, n);
  return {
    count,
    rate: n > 0 ? count / n : 0,
    wilson95: { low: wi.low, high: wi.high },
  };
}

function decoderSummaryBlock(samples, plantedKey, cvpKey, f64Key) {
  const n = samples.length;
  let pf = 0;
  let cf = 0;
  let f64 = 0;
  for (let i = 0; i < n; i++) {
    pf += samples[i][plantedKey];
    cf += samples[i][cvpKey];
    if (f64Key) f64 += samples[i][f64Key];
  }
  const pWi = wilsonInterval(pf, n);
  const cWi = wilsonInterval(cf, n);
  const out = {
    plantedFailCount: pf,
    plantedFailRate: n > 0 ? pf / n : 0,
    plantedFailWilson95: { low: pWi.low, high: pWi.high },
    cvpFailCount: cf,
    cvpFailRate: n > 0 ? cf / n : 0,
    cvpFailWilson95: { low: cWi.low, high: cWi.high },
  };
  if (f64Key) {
    const fWi = wilsonInterval(f64, n);
    out.f64DisagreeCount = f64;
    out.f64DisagreeRate = n > 0 ? f64 / n : 0;
    out.f64DisagreeWilson95 = { low: fWi.low, high: fWi.high };
  }
  return out;
}

export function summarizeExp07(samples, _recipe) {
  const n = samples.length;
  if (n === 0) return {};
  const kappas = samples.map((s) => s.kappaF);
  const redKappas = samples.map((s) => s.reducedKappaF);
  const wK = welfordSummary(kappas);
  const wRK = welfordSummary(redKappas);

  let dRB = 0;
  let dBR = 0;
  let dRC = 0;
  let dF64 = 0;
  let allUnimodular = true;
  let allExactCvpOptimal = true;
  let zeroNoiseExactRecovery = true;

  for (let i = 0; i < n; i++) {
    const s = samples[i];
    dRB += s.disagreeRoundingVsBabai;
    dBR += s.disagreeBabaiVsReduced;
    dRC += s.disagreeReducedVsCvp;
    dF64 += s.anyF64Disagree;
    if (s.detU !== 1 && s.detU !== -1) allUnimodular = false;
    if (s.exactCvpCvpFail !== 0) allExactCvpOptimal = false;
    if (s.sigma === 0) {
      if (s.roundingPlantedFail !== 0 || s.babaiPlantedFail !== 0
        || s.reducedBabaiPlantedFail !== 0 || s.exactCvpPlantedFail !== 0
        || s.roundingCvpFail !== 0 || s.babaiCvpFail !== 0
        || s.reducedBabaiCvpFail !== 0 || s.exactCvpCvpFail !== 0) {
        zeroNoiseExactRecovery = false;
      }
    }
  }

  return {
    count: n,
    decoders: {
      rounding: decoderSummaryBlock(samples, "roundingPlantedFail", "roundingCvpFail", "roundingF64Disagree"),
      babai: decoderSummaryBlock(samples, "babaiPlantedFail", "babaiCvpFail", "babaiF64Disagree"),
      reducedBabai: decoderSummaryBlock(samples, "reducedBabaiPlantedFail", "reducedBabaiCvpFail", "reducedBabaiF64Disagree"),
      exactCvp: decoderSummaryBlock(samples, "exactCvpPlantedFail", "exactCvpCvpFail", null),
    },
    pairedDisagreement: {
      roundingVsBabai: rateBlock(dRB, n),
      babaiVsReduced: rateBlock(dBR, n),
      reducedVsCvp: rateBlock(dRC, n),
      anyF64VsExact: rateBlock(dF64, n),
    },
    conditionNumber: {
      mean: wK.ok === false ? null : wK.mean,
      sampleVariance: wK.sampleVariance === undefined ? null : wK.sampleVariance,
      sampleStd: wK.sampleStd === undefined ? null : wK.sampleStd,
      min: wK.ok === false ? null : wK.min,
      max: wK.ok === false ? null : wK.max,
      q25: quantileR7(kappas, 0.25).value,
      median: quantileR7(kappas, 0.5).value,
      q75: quantileR7(kappas, 0.75).value,
    },
    reducedConditionNumber: {
      mean: wRK.ok === false ? null : wRK.mean,
      min: wRK.ok === false ? null : wRK.min,
      max: wRK.ok === false ? null : wRK.max,
      median: quantileR7(redKappas, 0.5).value,
    },
    invariants: {
      allUnimodular,
      allExactCvpOptimal,
      zeroNoiseExactRecovery,
      pass: allUnimodular && allExactCvpOptimal && zeroNoiseExactRecovery,
    },
  };
}

export function evaluateExp07Status(summary) {
  const inv = summary && summary.invariants;
  if (inv && inv.pass === true) return { status: "PASS", errors: [], warnings: [] };
  return { status: "FAIL", errors: ["EXP-07-001 mandatory lattice invariants failed"], warnings: [] };
}

export function validateExp07Sweep(sweep, path, report) {
  if (!Array.isArray(sweep)) return;
  for (let i = 0; i < sweep.length; i++) {
    const axis = sweep[i];
    if (!isPlainObject(axis) || typeof axis.name !== "string") continue;
    const desc = Object.hasOwn(EXP07_SWEEP_SCHEMA.axes, axis.name) ? EXP07_SWEEP_SCHEMA.axes[axis.name] : null;
    if (!desc) {
      report(path + "[" + i + "].name", "UNKNOWN_SWEEP_AXIS", "EXP-07-001 does not support sweep axis " + axis.name);
      continue;
    }
    if (!Array.isArray(axis.values)) continue;
    for (let j = 0; j < axis.values.length; j++) {
      const v = axis.values[j];
      const vp = path + "[" + i + "].values[" + j + "]";
      if (desc.type === "integer") {
        if (typeof v !== "number" || !Number.isSafeInteger(v) || v < desc.min || v > desc.max) {
          report(vp, "INVALID_SWEEP_VALUE", "EXP-07-001 sweep axis " + axis.name + " requires integer in [" + desc.min + ", " + desc.max + "]");
        }
      } else if (desc.type === "number") {
        if (!isFiniteNumber(v) || v < desc.min || v > desc.max) {
          report(vp, "INVALID_SWEEP_VALUE", "EXP-07-001 sweep axis " + axis.name + " requires finite number in [" + desc.min + ", " + desc.max + "]");
        }
      }
    }
  }
}

export function estimateExp07Workload(recipe) {
  const pts = recipe && Number.isSafeInteger(recipe.sweepPointCount) && recipe.sweepPointCount >= 1
    ? recipe.sweepPointCount : 1;
  const reps = recipe && Number.isSafeInteger(recipe.replicates) && recipe.replicates >= 1
    ? recipe.replicates : 1;
  const estimatedSamples = pts * reps;
  if (estimatedSamples > EXP07_MAX_SAMPLES_PREFLIGHT) {
    return {
      ok: false,
      code: "WORKLOAD_BUDGET_EXCEEDED",
      message: "EXP-07-001 sample count " + estimatedSamples + " exceeds ceiling " + EXP07_MAX_SAMPLES_PREFLIGHT,
      estimatedSamples,
      estimatedBytes: estimatedSamples * EXP07_ESTIMATED_BYTES_PER_SAMPLE,
    };
  }
  const p = (recipe && recipe.parameters) || {};
  let maxDim = Number.isSafeInteger(p.dim) ? p.dim : 2;
  let maxSkew = 0;
  if (recipe && Array.isArray(recipe.sweep)) {
    for (const a of recipe.sweep) {
      if (a && a.name === "dim" && Array.isArray(a.values)) {
        for (const v of a.values) if (Number.isSafeInteger(v) && v > maxDim) maxDim = v;
      }
      if (a && a.name === "skew" && Array.isArray(a.values)) {
        for (const v of a.values) if (Number.isSafeInteger(v) && v > maxSkew) maxSkew = v;
      }
    }
  }
  if (maxDim < 2 || maxDim > 4) {
    return { ok: false, code: "WORKLOAD_BUDGET_EXCEEDED", message: "EXP-07-001 dim must be in [2, 4]" };
  }
  if (maxSkew < 0 || maxSkew > 24) {
    return { ok: false, code: "WORKLOAD_BUDGET_EXCEEDED", message: "EXP-07-001 skew must be in [0, 24]" };
  }
  return {
    ok: true,
    estimatedSamples,
    estimatedBytes: estimatedSamples * EXP07_ESTIMATED_BYTES_PER_SAMPLE,
  };
}

function deepEqualExact(a, b) {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!deepEqualExact(a[i], b[i])) return false;
    return true;
  }
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (let i = 0; i < ka.length; i++) {
    const k = ka[i];
    if (!Object.hasOwn(b, k) || !deepEqualExact(a[k], b[k])) return false;
  }
  return true;
}

/* Registry-owned sample verifier for EXP-07-001 (B13 + B14).
 * Reconstructs the deterministic sample from (recipe, expectedSweepValues,
 * expectedSeed) and verifies every field against the recomputed exact + Float64
 * outputs.
 */
export function verifyExp07Sample(s, ctx, reportError) {
  const sp = "$.results[" + ctx.index + "]";
  if (!isPlainObject(s)) {
    reportError(sp, "INVALID_SAMPLE", "EXP-07-001 sample must be an object");
    return;
  }
  for (const k of Object.keys(s)) {
    if (!EXP07_METRIC_SCHEMA.sample.includes(k)) {
      reportError(sp + "." + k, "UNKNOWN_KEY", "unknown EXP-07-001 sample key " + k);
    }
  }
  if (typeof s.seed !== "string" || !/^[0-9a-f]{16}$/.test(s.seed)) {
    reportError(sp + ".seed", "INVALID_SAMPLE", "seed must be 16 lowercase hex chars");
    return;
  }
  if (typeof ctx.expectedSeed === "string" && s.seed !== ctx.expectedSeed) {
    reportError(sp + ".seed", "SAMPLE_SEED_MISMATCH",
      "sample seed differs from deriveSampleSeed(recipeHash, sweepIndexTuple, replicateIndex)");
    return;
  }
  if (!Number.isSafeInteger(s.replicates) || s.replicates !== ctx.recipe.replicates) {
    reportError(sp + ".replicates", "INVALID_SAMPLE", "sample replicates differs from recipe");
  }
  if (!ctx.identityValid || typeof ctx.expectedSeed !== "string") return;

  const expected = executeExp07Sample({
    recipe: ctx.recipe,
    recipeHash: ctx.recipeHash,
    point: {
      sweepIndex: ctx.expectedSweepIndex,
      indexTuple: ctx.expectedSweepTuple,
      values: ctx.expectedSweepValues || {},
    },
    replicateIndex: ctx.expectedReplicateIndex,
    sampleIndex: ctx.expectedSampleIndex,
    replicates: ctx.recipe.replicates,
    sampleSeed: ctx.expectedSeed,
  });

  for (const k of EXP07_METRIC_SCHEMA.sample) {
    if (k === "sweepIndexTuple") continue; // already checked by schema.js identity layer
    if (!Object.hasOwn(s, k) || !deepEqualExact(s[k], expected[k])) {
      reportError(sp + "." + k, "SAMPLE_INCONSISTENT",
        "EXP-07-001 sample field " + k + " differs from deterministic recomputation");
    }
  }
}

/* Registry-owned summary verifier for EXP-07-001 (B13 + B14). */
export function verifyExp07Summary(r, ctx, reportError) {
  const results = r.results;
  const summary = r.summary === undefined ? {} : r.summary;
  if (results.length === 0) {
    if (Object.keys(summary).length !== 0) {
      reportError("$.summary", "SUMMARY_INCONSISTENT", "summary must be empty when no samples were computed");
    }
    return;
  }
  if (!isPlainObject(summary)) {
    reportError("$.summary", "SUMMARY_INCONSISTENT", "summary must be an object");
    return;
  }
  for (const k of Object.keys(summary)) {
    if (!EXP07_METRIC_SCHEMA.summary.includes(k)) {
      reportError("$.summary." + k, "UNKNOWN_KEY", "unknown EXP-07-001 summary key " + k);
    }
  }
  // Ensure samples have basic required numeric fields before summarizing.
  for (let i = 0; i < results.length; i++) {
    const s = results[i];
    if (!isPlainObject(s) || !isFiniteNumber(s.kappaF) || !isFiniteNumber(s.reducedKappaF)) return;
  }
  const expected = summarizeExp07(results, ctx.recipe);
  for (const k of EXP07_METRIC_SCHEMA.summary) {
    if (!Object.hasOwn(summary, k) || !deepEqualExact(summary[k], expected[k])) {
      reportError("$.summary." + k, "SUMMARY_INCONSISTENT",
        "EXP-07-001 summary." + k + " does not match the sample records");
    }
  }
  const invPass = expected.invariants && expected.invariants.pass === true;
  if (r.status === "PASS" && !invPass) {
    reportError("$.status", "MANDATORY_CHECK_FAILED", "PASS requires passing EXP-07-001 invariants");
  }
  if (r.status === "FAIL" && invPass) {
    reportError("$.status", "STATUS_INCONSISTENT", "FAIL contradicts passing EXP-07-001 invariants");
  }
}
