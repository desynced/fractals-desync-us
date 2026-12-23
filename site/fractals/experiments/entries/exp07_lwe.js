/* EXP-07-001: LWE Lattice Horizon - Basis quality vs exact and approximate CVP decoding.
 *
 * Implements low-dimensional controlled integer lattice decoding research:
 *   - Exact integer unimodular basis change B = B_0 * U (|det(U)| = 1)
 *   - True ambient-noise LWE / BDD target y = B * z + e (exact rational e)
 *   - Strict 6-decimal sigma grid contract (step 1e-6, zero silent quantization)
 *   - Paired trials on identical targets and noise across 4 decoders:
 *       1. Basis-coordinate rounding on skewed basis B: round(B^{-1} y)
 *       2. Babai nearest-plane decoding on skewed basis B
 *       3. Babai nearest-plane after exact Gauss (2D) / exact LLL (d >= 3) reduction
 *       4. Proven-complete bounded exact CVP sphere enumeration on the reduced basis
 *   - Independent exhaustive CVP optimality oracle over well-conditioned base lattice B_0
 *   - Separate cpu-exact (BigInt rational) and cpu-f64 (IEEE-754 Float64) paths with
 *     explicit Float64 disagreement reason codes
 *   - Explicit separation of all 3 failure categories:
 *       (a) plantedFail:  decoder output != planted lattice point
 *       (b) cvpFail:      ||y - v_hat||^2 > ||y - v_cvp||^2 in exact arithmetic
 *       (c) f64Disagree:  cpu-f64 output != cpu-exact output
 *   - Stratified per-cell summaries (per-cell Wilson 95% CIs + directional paired
 *     discordance n00/n01/n10/n11) and descriptive pooled tallies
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
export const EXP07_ESTIMATED_BYTES_PER_SAMPLE = 1280;
export const EXP07_MAX_SAMPLES_PREFLIGHT = 20000;
export const EXP07_SIGMA_GRID_SCALE = 1000000;

export const EXP07_F64_REASON_CODES = Object.freeze([
  "NONE",
  "SINGULAR_F64_INVERSION",
  "GRAM_SCHMIDT_BREAKDOWN",
  "REDUCTION_ITERATION_LIMIT",
  "NONINTEGER_OUTPUT",
  "UNSAFE_INTEGER_OUTPUT",
  "DIFFERENT_LATTICE_POINT",
]);

export const EXP07_PARAMETER_SCHEMA = Object.freeze({
  dim: Object.freeze({ type: "integer", min: 2, max: 4 }),
  noiseDistribution: Object.freeze({ type: "enum", values: Object.freeze(["gaussian", "uniform"]) }),
  plantedBound: Object.freeze({ type: "integer", min: 0, max: 8 }),
  baseLattice: Object.freeze({ type: "enum", values: Object.freeze(["cubic", "sheared"]) }),
});

export const EXP07_SWEEP_SCHEMA = Object.freeze({
  axes: Object.freeze({
    skew: Object.freeze({ type: "integer", min: 0, max: 24 }),
    sigma: Object.freeze({ type: "number", min: 0, max: 2, decimalPlaces: 6 }),
    dim: Object.freeze({ type: "integer", min: 2, max: 4 }),
  }),
  requiredAxes: Object.freeze([]),
});

export const EXP07_METRIC_SCHEMA = Object.freeze({
  sample: Object.freeze([
    "sampleIndex", "sweepIndex", "sweepIndexTuple", "replicateIndex", "seed", "replicates",
    "dim", "skew", "sigma", "noiseDistribution", "noiseStdDev", "noiseSupport", "baseLattice",
    "detB", "detU", "kappaF", "orthogonalityDefect", "reducedKappaF",
    "noiseNorm", "plantedDist", "cvpDist",
    "roundingDist", "babaiDist", "reducedBabaiDist",
    "roundingApproxRatio", "babaiApproxRatio", "reducedBabaiApproxRatio",
    "plantedIsCvpOptimal", "cvpTieCount", "cvpUnique", "cvpOracleAgreed",
    "roundingPlantedFail", "babaiPlantedFail", "reducedBabaiPlantedFail", "exactCvpPlantedFail",
    "roundingCvpFail", "babaiCvpFail", "reducedBabaiCvpFail", "exactCvpCvpFail",
    "roundingF64Disagree", "babaiF64Disagree", "reducedBabaiF64Disagree", "anyF64Disagree",
    "roundingF64Reason", "babaiF64Reason", "reducedBabaiF64Reason",
    "roundingF64ExecutionStatus", "babaiF64ExecutionStatus", "reducedBabaiF64ExecutionStatus",
    "disagreeRoundingVsBabai", "disagreeBabaiVsReduced", "disagreeReducedVsCvp",
    "cvpNodesVisited",
  ]),
  summary: Object.freeze([
    "count", "stratified", "pooledDescriptive",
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
    budget: { ...EXP07_DEFAULT_BUDGET },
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
  let nn = typeof n === "bigint" ? n : BigInt(n);
  let dd = typeof d === "bigint" ? d : BigInt(d);
  if (dd === 0n) throw new RangeError("rational division by zero");
  if (nn === 0n) return { n: 0n, d: 1n };
  if (dd < 0n) { nn = -nn; dd = -dd; }
  const g = gcdBig(nn, dd);
  return { n: nn / g, d: dd / g };
}

const RAT_ZERO = Object.freeze({ n: 0n, d: 1n });
const RAT_ONE = Object.freeze({ n: 1n, d: 1n });
const RAT_HALF = Object.freeze({ n: 1n, d: 2n });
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
  if (r.n >= 0n) return r.n / r.d;
  const q = (-r.n) / r.d;
  const rem = (-r.n) % r.d;
  return rem === 0n ? -q : -(q + 1n);
}

/* Deterministic round-half-toward-+Infinity: floor(r + 1/2). */
export function ratRoundHalfUp(r) {
  return ratFloor(ratAdd(r, RAT_HALF));
}

export function isqrtBig(n) {
  if (n < 0n) throw new RangeError("isqrtBig requires n >= 0");
  if (n < 2n) return n;
  let x = 1n << (BigInt(n.toString(2).length + 1) >> 1n);
  while (true) {
    const nx = (x + n / x) >> 1n;
    if (nx >= x) return x;
    x = nx;
  }
}

function bitLengthBig(n) {
  const a = absBig(n);
  return a === 0n ? 0 : a.toString(2).length;
}

/* Overflow-safe conversion of an exact BigInt rational to IEEE-754 Float64. */
export function ratToNumber(r) {
  if (r.n === 0n) return 0;
  const sign = r.n < 0n ? -1 : 1;
  const an = absBig(r.n);
  const ad = r.d;
  const shift = bitLengthBig(an) - bitLengthBig(ad);
  if (shift > 1023) return sign * Infinity;
  if (shift < -1075) return sign * 0;
  const k = 64 - shift;
  const scaled = k >= 0 ? (an << BigInt(k)) / ad : an / (ad << BigInt(-k));
  return sign * Number(scaled) * Math.pow(2, -k);
}

/* Overflow-safe conversion of sqrt(r) for exact non-negative rational r >= 0. */
export function ratSqrtToNumber(r) {
  if (r.n < 0n) return NaN;
  if (r.n === 0n) return 0;
  const num = ratToNumber(r);
  if (Number.isFinite(num) && num > 0) return Math.sqrt(num);
  // Rescale by an even power of 2 when r overflows or underflows Float64.
  const shift = bitLengthBig(r.n) - bitLengthBig(r.d);
  const halfShift = Math.floor(shift / 2);
  const twoHalf = 2 * halfShift;
  const scaled = twoHalf >= 0
    ? ratToNumber(rat(r.n, r.d << BigInt(twoHalf)))
    : ratToNumber(rat(r.n << BigInt(-twoHalf), r.d));
  return Math.sqrt(scaled) * Math.pow(2, halfShift);
}

/* Strict canonical 6-decimal grid check (B24): x must be a finite Float64 that is
 * EXACTLY equal to k / 1e6 for a safe integer k (e.g. 0, 0.000001, 0.15, 0.35,
 * 1.234567, 2). No tolerance: 1e-16, 0.0000005, 0.1500000000000001, and 0.1 + 0.2
 * are rejected because they are not the canonical 6-decimal Float64 value.
 */
export function isExactSixDecimalGrid(x) {
  if (typeof x !== "number" || !Number.isFinite(x)) return false;
  const k = Math.round(x * EXP07_SIGMA_GRID_SCALE);
  return Number.isSafeInteger(k) && x === k / EXP07_SIGMA_GRID_SCALE;
}

/* Convert a strict 6-decimal parameter (e.g. sigma in [0, 2]) to an exact rational.
 * Throws RangeError if x is not on the 6-decimal grid (no silent quantization).
 */
export function ratFromDecimal(x) {
  if (!isExactSixDecimalGrid(x)) {
    throw new RangeError("parameter " + String(x) + " is not representable on the 6-decimal grid");
  }
  if (x === 0) return RAT_ZERO;
  const scaled = Math.round(x * EXP07_SIGMA_GRID_SCALE);
  return rat(BigInt(scaled), BigInt(EXP07_SIGMA_GRID_SCALE));
}

// ------------------------------------------------------------ Noise Distribution Metadata (N01)

/* Exact theoretical standard deviation and bounded support of generateNoiseExact().
 *   - "gaussian": bounded Irwin-Hall 12-sum of discrete uniform u_k in {-1023, -1021, ..., 1023},
 *     scaled by sigma / 2048. Mean 0, exact variance sigma^2 * (1 - 1 / 1048576),
 *     exact support [-sigma * 3069 / 512, +sigma * 3069 / 512].
 *   - "uniform": discrete uniform u in {-2047, -2045, ..., 2047} scaled by sigma / 2048.
 *     Mean 0, exact variance sigma^2 * (1 - 1 / 4194304) / 3,
 *     exact support [-sigma * 2047 / 2048, +sigma * 2047 / 2048].
 */
export function describeNoiseDistribution(sigma, noiseDistribution) {
  if (sigma === 0) {
    return {
      noiseStdDev: 0,
      noiseSupport: [0, 0],
    };
  }
  if (noiseDistribution === "gaussian") {
    const stdDev = sigma * Math.sqrt(1 - 1 / 1048576);
    const bound = (sigma * 3069) / 512;
    return {
      noiseStdDev: stdDev,
      noiseSupport: [-bound, bound],
    };
  }
  const stdDev = sigma * Math.sqrt((1 - 1 / 4194304) / 3);
  const bound = (sigma * 2047) / 2048;
  return {
    noiseStdDev: stdDev,
    noiseSupport: [-bound, bound],
  };
}

// ------------------------------------------------------------ Exact Integer & Rational Linear Algebra

function cloneIntMat(M) {
  return M.map((col) => col.slice());
}

function identityIntMat(d) {
  const M = [];
  for (let c = 0; c < d; c++) {
    const col = new Array(d).fill(0n);
    col[c] = 1n;
    M.push(col);
  }
  return M;
}

function isIdentityIntMat(M) {
  const d = M.length;
  for (let c = 0; c < d; c++) {
    if (!Array.isArray(M[c]) || M[c].length !== d) return false;
    for (let r = 0; r < d; r++) {
      if (M[c][r] !== (c === r ? 1n : 0n)) return false;
    }
  }
  return true;
}

/* Matrix-vector product B * z where B is an array of d integer column vectors. */
export function matVecMulInt(B, z) {
  const d = B.length;
  const out = new Array(d).fill(0n);
  for (let c = 0; c < d; c++) {
    const zc = z[c];
    if (zc === 0n) continue;
    const col = B[c];
    for (let r = 0; r < d; r++) out[r] += col[r] * zc;
  }
  return out;
}

export function matMulInt(A, C) {
  const d = A.length;
  const out = [];
  for (let c = 0; c < d; c++) out.push(matVecMulInt(A, C[c]));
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
  for (let c = 0; c < d; c++) {
    const vc = v[c];
    if (vc.n === 0n) continue;
    for (let r = 0; r < d; r++) {
      out[r] = ratAdd(out[r], ratMul(M[c][r], vc));
    }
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
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/* Exact determinant and rational inverse of an integer column-major matrix B via Gauss-Jordan. */
export function matDetAndInvExact(B) {
  const d = B.length;
  // Build augmented row-major matrix [B | I]
  const aug = [];
  for (let r = 0; r < d; r++) {
    const row = new Array(2 * d);
    for (let c = 0; c < d; c++) row[c] = rat(B[c][r], 1n);
    for (let c = 0; c < d; c++) row[d + c] = c === r ? RAT_ONE : RAT_ZERO;
    aug.push(row);
  }
  let det = RAT_ONE;
  for (let col = 0; col < d; col++) {
    let pivot = -1;
    for (let r = col; r < d; r++) {
      if (aug[r][col].n !== 0n) { pivot = r; break; }
    }
    if (pivot === -1) throw new RangeError("singular integer lattice basis");
    if (pivot !== col) {
      const tmp = aug[col]; aug[col] = aug[pivot]; aug[pivot] = tmp;
      det = { n: -det.n, d: det.d };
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
  if (det.d !== 1n) throw new Error("integer matrix determinant must be integer");
  // Convert inverse back to column-major
  const inv = [];
  for (let c = 0; c < d; c++) {
    const colVec = new Array(d);
    for (let r = 0; r < d; r++) colVec[r] = aug[r][d + c];
    inv.push(colVec);
  }
  return { det: det.n, inv };
}

/* Exact Frobenius condition number kappa_F(B) = ||B||_F * ||B^{-1}||_F. */
export function frobeniusCondExact(B, Binv) {
  const d = B.length;
  let normBSq = 0n;
  let normInvSq = RAT_ZERO;
  for (let c = 0; c < d; c++) {
    for (let r = 0; r < d; r++) {
      normBSq += B[c][r] * B[c][r];
      normInvSq = ratAdd(normInvSq, ratMul(Binv[c][r], Binv[c][r]));
    }
  }
  return ratSqrtToNumber(ratMul(rat(normBSq, 1n), normInvSq));
}

/* Orthogonality defect delta(B) = (prod_i ||b_i||_2) / |det(B)|. */
export function orthogonalityDefectExact(B, detB) {
  const d = B.length;
  let prodSq = 1n;
  for (let c = 0; c < d; c++) prodSq *= dotInt(B[c], B[c]);
  const absDet = absBig(detB);
  return ratSqrtToNumber(rat(prodSq, absDet * absDet));
}

// ------------------------------------------------------------ Basis & Shear Generation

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


// ------------------------------------------------------------ Exact Lattice Reduction (Gauss 2D & LLL)

export function gramSchmidtExact(B) {
  const d = B.length;
  const Bstar = new Array(d);
  const BstarNormSq = new Array(d);
  const mu = [];
  for (let j = 0; j < d; j++) mu.push(new Array(d).fill(RAT_ZERO));

  for (let j = 0; j < d; j++) {
    const bj = intVecToRat(B[j]);
    const v = bj.slice();
    for (let i = 0; i < j; i++) {
      const m = ratDiv(dotRat(bj, Bstar[i]), BstarNormSq[i]);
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

/* Exact 2D Gauss-Lagrange lattice basis reduction. Returns { B, T, gs }. */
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

/* Exact LLL lattice reduction (Lovasz delta = 3/4) for d >= 2. Returns { B, T, gs }. */
export function lllReduceExact(B) {
  const d = B.length;
  const R = cloneIntMat(B);
  const T = identityIntMat(d);
  let gs = gramSchmidtExact(R);
  let k = 1;
  while (k < d) {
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

// ------------------------------------------------------------ Exact Decoders & Independent CVP Oracle

/* Decoder 1 (exact): Basis-coordinate rounding round(B^{-1} y) in basis B. */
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
 * Ties in exact squared Euclidean distance are broken lexicographically on v,
 * and tieCount records the exact number of optimal lattice points at bestDistSq.
 */
export function decodeExactCvp(Bred, gs, y, initV) {
  const d = Bred.length;
  let bestV = initV.slice();
  let bestDistSq = distSqRatToInt(y, bestV);
  let tieCount = 0;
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
          if (cmp < 0) {
            bestV = v;
            bestDistSq = d2;
            tieCount = 1;
          } else if (cmp === 0) {
            tieCount += 1;
            if (lexLessIntVec(v, bestV)) bestV = v;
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
  return { v: bestV, distSq: bestDistSq, tieCount, nodesVisited };
}

/* Algorithmically independent exhaustive CVP oracle over well-conditioned base lattice B_0 (B22).
 * Uses c = B_0^{-1} y and Cauchy-Schwarz coordinate bounds:
 *   |z_i - c_i| <= R * ||(B_0^{-1})_{i,:}||_2
 * completely independent of Gauss/LLL reduction and sphere enumeration.
 */
export function decodeCvpOracleBoxB0(B0, y) {
  const d = B0.length;
  const { inv: B0inv } = matDetAndInvExact(B0);
  const c = ratMatVecMul(B0inv, y);
  const zInit = c.map(ratRoundHalfUp);
  let bestV = matVecMulInt(B0, zInit);
  let bestDistSq = distSqRatToInt(y, bestV);
  let tieCount = 0;
  let boxPointsVisited = 0;

  const zLow = new Array(d);
  const zHigh = new Array(d);
  for (let row = 0; row < d; row++) {
    let rowNormSq = RAT_ZERO;
    for (let col = 0; col < d; col++) {
      rowNormSq = ratAdd(rowNormSq, ratMul(B0inv[col][row], B0inv[col][row]));
    }
    const prod = ratMul(rowNormSq, bestDistSq);
    let m = prod.n === 0n ? 0n : isqrtBig((prod.n + prod.d - 1n) / prod.d);
    while (m * m * prod.d < prod.n) m += 1n;
    const fl = ratFloor(c[row]);
    zLow[row] = fl - m;
    zHigh[row] = fl + 1n + m;
  }

  const z = new Array(d).fill(0n);
  function scan(axis) {
    if (axis === d) {
      boxPointsVisited++;
      const v = matVecMulInt(B0, z);
      const d2 = distSqRatToInt(y, v);
      const cmp = ratCmp(d2, bestDistSq);
      if (cmp < 0) {
        bestV = v;
        bestDistSq = d2;
        tieCount = 1;
      } else if (cmp === 0) {
        tieCount += 1;
        if (lexLessIntVec(v, bestV)) bestV = v;
      }
      return;
    }
    for (let zi = zLow[axis]; zi <= zHigh[axis]; zi += 1n) {
      z[axis] = zi;
      scan(axis + 1);
    }
  }

  scan(0);
  return { v: bestV, distSq: bestDistSq, tieCount, boxPointsVisited, method: "b0-cauchy-schwarz-box" };
}

/* Fast exact componentwise nearest-integer oracle for the cubic lattice B_0 = I_d,
 * falling back to decodeCvpOracleBoxB0 for non-cubic base lattices.
 */
export function decodeCvpOracleB0(B0, y) {
  if (isIdentityIntMat(B0)) {
    const d = B0.length;
    const v = new Array(d);
    let tieCount = 1;
    for (let i = 0; i < d; i++) {
      const fl = ratFloor(y[i]);
      const frac = ratSub(y[i], rat(fl, 1n));
      const twice = frac.n * 2n;
      if (twice < frac.d) {
        v[i] = fl;
      } else if (twice > frac.d) {
        v[i] = fl + 1n;
      } else {
        // Exact half-integer tie: lexicographically smallest picks fl, doubling tie count.
        v[i] = fl;
        tieCount *= 2;
      }
    }
    return {
      v,
      distSq: distSqRatToInt(y, v),
      tieCount,
      boxPointsVisited: d,
      method: "cubic-componentwise",
    };
  }
  return decodeCvpOracleBoxB0(B0, y);
}

/* Verify a CVP solver result against the independent B_0 optimality oracle (B22). */
export function verifyCvpWithOracleB0(B0, y, candidate) {
  const oracle = decodeCvpOracleB0(B0, y);
  const candidateDistConsistent = ratCmp(distSqRatToInt(y, candidate.v), candidate.distSq) === 0;
  const vMatches = eqIntVec(candidate.v, oracle.v);
  const distSqMatches = ratCmp(candidate.distSq, oracle.distSq) === 0;
  const tieCountMatches = candidate.tieCount === undefined ? true : candidate.tieCount === oracle.tieCount;
  return {
    ok: candidateDistConsistent && vMatches && distSqMatches && tieCountMatches,
    candidateDistConsistent,
    vMatches,
    distSqMatches,
    tieCountMatches,
    oracle,
  };
}

// ------------------------------------------------------------ Float64 (cpu-f64) Diagnostic Decoders (N03)

function matVecMulF64(B, z) {
  const d = B.length;
  const out = new Array(d).fill(0);
  for (let c = 0; c < d; c++) {
    for (let r = 0; r < d; r++) out[r] += B[c][r] * z[c];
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
    const row = new Array(2 * d).fill(0);
    for (let c = 0; c < d; c++) row[c] = B[c][r];
    row[d + r] = 1;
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
  let breakdown = false;
  for (let j = 0; j < d; j++) mu.push(new Array(d).fill(0));
  for (let j = 0; j < d; j++) {
    const v = B[j].slice();
    for (let i = 0; i < j; i++) {
      const denom = BstarNormSq[i];
      if (!Number.isFinite(denom) || denom <= 0) {
        breakdown = true;
        mu[j][i] = 0;
        continue;
      }
      const m = dotF64(B[j], Bstar[i]) / denom;
      if (!Number.isFinite(m)) breakdown = true;
      mu[j][i] = m;
      for (let r = 0; r < d; r++) v[r] -= m * Bstar[i][r];
    }
    Bstar[j] = v;
    const nsq = dotF64(v, v);
    BstarNormSq[j] = nsq;
    if (!Number.isFinite(nsq) || nsq <= 0) breakdown = true;
  }
  return { Bstar, BstarNormSq, mu, breakdown };
}

function decodeRoundingF64(Bf64, yf64) {
  const inv = matInvF64(Bf64);
  if (!inv) return { v: null, failureReason: "SINGULAR_F64_INVERSION" };
  const c = matVecMulF64(inv, yf64);
  const z = c.map((x) => Math.floor(x + 0.5));
  if (z.some((x) => !Number.isFinite(x))) return { v: null, failureReason: "NONINTEGER_OUTPUT" };
  if (z.some((x) => !Number.isSafeInteger(x))) return { v: matVecMulF64(Bf64, z), failureReason: "UNSAFE_INTEGER_OUTPUT" };
  return { v: matVecMulF64(Bf64, z), failureReason: null };
}

function decodeBabaiF64(Bf64, yf64) {
  const d = Bf64.length;
  const gs = gramSchmidtF64(Bf64);
  if (gs.breakdown) return { v: null, failureReason: "GRAM_SCHMIDT_BREAKDOWN" };
  const w = yf64.slice();
  const q = new Array(d).fill(0);
  for (let j = d - 1; j >= 0; j--) {
    const denom = gs.BstarNormSq[j];
    if (!Number.isFinite(denom) || denom <= 0) return { v: null, failureReason: "GRAM_SCHMIDT_BREAKDOWN" };
    const proj = dotF64(w, gs.Bstar[j]) / denom;
    if (!Number.isFinite(proj)) return { v: null, failureReason: "GRAM_SCHMIDT_BREAKDOWN" };
    const qj = Math.floor(proj + 0.5);
    if (!Number.isFinite(qj)) return { v: null, failureReason: "NONINTEGER_OUTPUT" };
    if (!Number.isSafeInteger(qj)) return { v: null, failureReason: "UNSAFE_INTEGER_OUTPUT" };
    q[j] = qj;
    for (let r = 0; r < d; r++) w[r] -= qj * Bf64[j][r];
  }
  return { v: matVecMulF64(Bf64, q), failureReason: null };
}

function reduceBasisF64(Bf64) {
  const d = Bf64.length;
  const R = Bf64.map((c) => c.slice());
  if (d === 2) {
    let converged = false;
    let gsBreakdown = false;
    for (let iter = 0; iter < 256; iter++) {
      let n0 = dotF64(R[0], R[0]);
      let n1 = dotF64(R[1], R[1]);
      if (!Number.isFinite(n0) || !Number.isFinite(n1) || n0 <= 0 || n1 <= 0) {
        gsBreakdown = true;
        break;
      }
      if (n1 < n0) { const t = R[0]; R[0] = R[1]; R[1] = t; const tn = n0; n0 = n1; n1 = tn; }
      const q = Math.floor(dotF64(R[0], R[1]) / n0 + 0.5);
      if (!Number.isFinite(q)) {
        gsBreakdown = true;
        break;
      }
      if (q === 0) {
        converged = true;
        break;
      }
      R[1] = [R[1][0] - q * R[0][0], R[1][1] - q * R[0][1]];
    }
    return { B: R, hitIterLimit: !converged && !gsBreakdown, gsBreakdown };
  }
  let gs = gramSchmidtF64(R);
  let k = 1;
  let gsBreakdown = gs.breakdown;
  for (let iter = 0; iter < 512 && k < d && !gsBreakdown; iter++) {
    for (let j = k - 1; j >= 0; j--) {
      const m = gs.mu[k][j];
      if (!Number.isFinite(m)) { gsBreakdown = true; break; }
      if (Math.abs(m) > 0.5) {
        const q = Math.floor(m + 0.5);
        if (Number.isFinite(q) && q !== 0) {
          for (let r = 0; r < d; r++) R[k][r] -= q * R[j][r];
          gs = gramSchmidtF64(R);
          if (gs.breakdown) { gsBreakdown = true; break; }
        }
      }
    }
    if (gsBreakdown) break;
    const mkk1 = gs.mu[k][k - 1];
    if (gs.BstarNormSq[k] >= (0.75 - mkk1 * mkk1) * gs.BstarNormSq[k - 1]) {
      k++;
    } else {
      const t = R[k]; R[k] = R[k - 1]; R[k - 1] = t;
      gs = gramSchmidtF64(R);
      if (gs.breakdown) { gsBreakdown = true; break; }
      k = Math.max(k - 1, 1);
    }
  }
  return { B: R, hitIterLimit: k < d && !gsBreakdown, gsBreakdown };
}

/* N03: Float64 computational status, independent of whether the decoded output
 * disagrees with cpu-exact. Pipeline failures recorded by the Float64 decoders
 * (SINGULAR_F64_INVERSION, GRAM_SCHMIDT_BREAKDOWN, REDUCTION_ITERATION_LIMIT) are
 * kept even when the decoded vector happens to equal the exact result. Output
 * validity failures (NONINTEGER_OUTPUT, UNSAFE_INTEGER_OUTPUT) are derived from
 * the decoded Float64 vector itself.
 */
export function classifyF64ExecutionStatus(res) {
  const pre = res && res.failureReason ? res.failureReason : null;
  if (pre && pre !== "NONE") return pre;
  const v = res && res.v;
  if (!Array.isArray(v)) return "NONINTEGER_OUTPUT";
  for (let i = 0; i < v.length; i++) {
    const x = v[i];
    if (typeof x !== "number" || !Number.isFinite(x)) return "NONINTEGER_OUTPUT";
  }
  for (let i = 0; i < v.length; i++) {
    if (!Number.isSafeInteger(Math.round(v[i]))) return "UNSAFE_INTEGER_OUTPUT";
  }
  for (let i = 0; i < v.length; i++) {
    if (Math.abs(v[i] - Math.round(v[i])) > 1e-6) return "NONINTEGER_OUTPUT";
  }
  return "NONE";
}

export const EXP07_F64_EXECUTION_STATUS_CODES = Object.freeze([
  "NONE",
  "SINGULAR_F64_INVERSION",
  "GRAM_SCHMIDT_BREAKDOWN",
  "REDUCTION_ITERATION_LIMIT",
  "NONINTEGER_OUTPUT",
  "UNSAFE_INTEGER_OUTPUT",
]);

export function classifyF64Disagreement(res, vExact) {
  const vf64 = res && res.v;
  const preReason = res && res.failureReason ? res.failureReason : null;
  const executionStatus = classifyF64ExecutionStatus(res);
  if (!Array.isArray(vf64) || vf64.length !== vExact.length) {
    return { disagree: 1, executionStatus, reason: preReason || "NONINTEGER_OUTPUT" };
  }
  for (let i = 0; i < vExact.length; i++) {
    const x = vf64[i];
    if (typeof x !== "number" || !Number.isFinite(x)) {
      return { disagree: 1, executionStatus, reason: preReason || "NONINTEGER_OUTPUT" };
    }
    const rounded = Math.round(x);
    if (!Number.isSafeInteger(rounded)) {
      return { disagree: 1, executionStatus, reason: "UNSAFE_INTEGER_OUTPUT" };
    }
    if (Math.abs(x - rounded) > 1e-6) {
      return { disagree: 1, executionStatus, reason: "NONINTEGER_OUTPUT" };
    }
  }
  for (let i = 0; i < vExact.length; i++) {
    if (BigInt(Math.round(vf64[i])) !== vExact[i]) {
      return { disagree: 1, executionStatus, reason: preReason || "DIFFERENT_LATTICE_POINT" };
    }
  }
  return { disagree: 0, executionStatus, reason: "NONE" };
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
    // Bounded Irwin-Hall 12-sum centered exact rational approximation.
    for (let i = 0; i < dim; i++) {
      let sum = 0;
      for (let k = 0; k < 12; k++) sum += 2 * prng.nextInt(1024) - 1023;
      e[i] = ratMul(sigmaRat, rat(BigInt(sum), 2048n));
    }
  } else {
    // Discrete uniform in (-sigma, sigma) exact rational.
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
  const noiseMeta = describeNoiseDistribution(cfg.sigma, cfg.noiseDistribution);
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

  // 3. Exact decoders (cpu-exact) + independent B_0 optimality oracle (B22)
  const gsSkew = gramSchmidtExact(B);
  const vRounding = decodeRoundingExact(B, Binv, y);
  const vBabai = decodeBabaiExact(B, gsSkew, y);
  const red = reduceBasisExact(B);
  const { inv: BredInv } = matDetAndInvExact(red.B);
  const reducedKappaF = frobeniusCondExact(red.B, BredInv);
  const vReducedBabai = decodeBabaiExact(red.B, red.gs, y);
  const cvp = decodeExactCvp(red.B, red.gs, y, vReducedBabai);
  const vCvp = cvp.v;
  const oracleCheck = verifyCvpWithOracleB0(B0, y, cvp);
  const cvpOracleAgreed = oracleCheck.ok ? 1 : 0;

  // 4. Float64 diagnostic decoders (cpu-f64) on the exact same B and y (N03)
  const Bf64 = B.map((col) => col.map((x) => Number(x)));
  const yf64 = y.map(ratToNumber);
  const f64RoundingRes = decodeRoundingF64(Bf64, yf64);
  const f64BabaiRes = decodeBabaiF64(Bf64, yf64);
  const redF64 = reduceBasisF64(Bf64);
  let f64ReducedBabaiRes;
  if (redF64.gsBreakdown) {
    f64ReducedBabaiRes = { v: null, failureReason: "GRAM_SCHMIDT_BREAKDOWN" };
  } else {
    const dec = decodeBabaiF64(redF64.B, yf64);
    if (redF64.hitIterLimit && !dec.failureReason) {
      f64ReducedBabaiRes = { v: dec.v, failureReason: "REDUCTION_ITERATION_LIMIT" };
    } else {
      f64ReducedBabaiRes = dec;
    }
  }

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

  // 6. Voronoi tie diagnostics (N02) + all 3 failure categories + f64 reason codes (N03)
  const plantedIsCvpOptimal = ratCmp(noiseDistSq, cvpDistSq) === 0;
  const cvpTieCount = cvp.tieCount;
  const cvpUnique = cvpTieCount === 1;

  const roundingPlantedFail = eqIntVec(vRounding, vPlanted) ? 0 : 1;
  const babaiPlantedFail = eqIntVec(vBabai, vPlanted) ? 0 : 1;
  const reducedBabaiPlantedFail = eqIntVec(vReducedBabai, vPlanted) ? 0 : 1;
  const exactCvpPlantedFail = eqIntVec(vCvp, vPlanted) ? 0 : 1;

  const roundingCvpFail = ratCmp(roundingDistSq, cvpDistSq) > 0 ? 1 : 0;
  const babaiCvpFail = ratCmp(babaiDistSq, cvpDistSq) > 0 ? 1 : 0;
  const reducedBabaiCvpFail = ratCmp(reducedBabaiDistSq, cvpDistSq) > 0 ? 1 : 0;
  const exactCvpCvpFail = ratCmp(distSqRatToInt(y, vCvp), cvpDistSq) > 0 ? 1 : 0;

  const f64R = classifyF64Disagreement(f64RoundingRes, vRounding);
  const f64B = classifyF64Disagreement(f64BabaiRes, vBabai);
  const f64RB = classifyF64Disagreement(f64ReducedBabaiRes, vReducedBabai);
  const anyF64Disagree = (f64R.disagree || f64B.disagree || f64RB.disagree) ? 1 : 0;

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
    noiseStdDev: noiseMeta.noiseStdDev,
    noiseSupport: noiseMeta.noiseSupport,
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
    plantedIsCvpOptimal,
    cvpTieCount,
    cvpUnique,
    cvpOracleAgreed,
    roundingPlantedFail,
    babaiPlantedFail,
    reducedBabaiPlantedFail,
    exactCvpPlantedFail,
    roundingCvpFail,
    babaiCvpFail,
    reducedBabaiCvpFail,
    exactCvpCvpFail,
    roundingF64Disagree: f64R.disagree,
    babaiF64Disagree: f64B.disagree,
    reducedBabaiF64Disagree: f64RB.disagree,
    anyF64Disagree,
    roundingF64Reason: f64R.reason,
    babaiF64Reason: f64B.reason,
    reducedBabaiF64Reason: f64RB.reason,
    roundingF64ExecutionStatus: f64R.executionStatus,
    babaiF64ExecutionStatus: f64B.executionStatus,
    reducedBabaiF64ExecutionStatus: f64RB.executionStatus,
    disagreeRoundingVsBabai,
    disagreeBabaiVsReduced,
    disagreeReducedVsCvp,
    cvpNodesVisited: cvp.nodesVisited,
  };
}

// ------------------------------------------------------------ Summary, Status, Validation, Verification

function descriptiveRateBlock(count, n) {
  return {
    count,
    rate: n > 0 ? count / n : 0,
  };
}

function approxRatioSummary(samples, key) {
  const vals = [];
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i][key];
    if (typeof v === "number" && Number.isFinite(v)) vals.push(v);
  }
  if (vals.length === 0) {
    return { count: 0, mean: null, min: null, median: null, max: null };
  }
  const w = welfordSummary(vals);
  return {
    count: vals.length,
    mean: w.ok === false ? null : w.mean,
    min: w.ok === false ? null : w.min,
    median: quantileR7(vals, 0.5).value,
    max: w.ok === false ? null : w.max,
  };
}

function countF64ExecutionStatus(samples, statusKey) {
  const counts = {};
  for (let i = 0; i < samples.length; i++) {
    const st = samples[i][statusKey];
    if (typeof st === "string" && st !== "NONE") counts[st] = (counts[st] || 0) + 1;
  }
  const ordered = {};
  for (const k of Object.keys(counts).sort()) ordered[k] = counts[k];
  return ordered;
}

function countF64Reasons(samples, reasonKey) {
  const counts = {};
  for (let i = 0; i < samples.length; i++) {
    const r = samples[i][reasonKey];
    if (typeof r === "string" && r !== "NONE") {
      counts[r] = (counts[r] || 0) + 1;
    }
  }
  // Canonical sorted key order for deterministic hashing
  const ordered = {};
  for (const k of Object.keys(counts).sort()) ordered[k] = counts[k];
  return ordered;
}

function cellDecoderSummaryBlock(samples, plantedKey, cvpKey, f64Key, f64ReasonKey, approxKey, f64StatusKey) {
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
    out.f64ReasonCounts = countF64Reasons(samples, f64ReasonKey);
    out.f64ExecutionStatusCounts = countF64ExecutionStatus(samples, f64StatusKey);
  }
  if (approxKey) {
    out.approxRatio = approxRatioSummary(samples, approxKey);
  }
  return out;
}

function descriptiveDecoderBlock(samples, plantedKey, cvpKey, f64Key, f64ReasonKey, f64StatusKey) {
  const n = samples.length;
  let pf = 0;
  let cf = 0;
  let f64 = 0;
  for (let i = 0; i < n; i++) {
    pf += samples[i][plantedKey];
    cf += samples[i][cvpKey];
    if (f64Key) f64 += samples[i][f64Key];
  }
  const out = {
    plantedFailCount: pf,
    plantedFailRate: n > 0 ? pf / n : 0,
    cvpFailCount: cf,
    cvpFailRate: n > 0 ? cf / n : 0,
  };
  if (f64Key) {
    out.f64DisagreeCount = f64;
    out.f64DisagreeRate = n > 0 ? f64 / n : 0;
    out.f64ReasonCounts = countF64Reasons(samples, f64ReasonKey);
    out.f64ExecutionStatusCounts = countF64ExecutionStatus(samples, f64StatusKey);
  }
  return out;
}

/* Directional paired discordance table between binary failure indicators A and B (B23).
 *   n00: A=0, B=0 (both succeed)
 *   n01: A=0, B=1 (A succeeds, B fails)
 *   n10: A=1, B=0 (A fails, B succeeds)
 *   n11: A=1, B=1 (both fail)
 *   pairedFailureRateDiff = (n10 - n01) / n  (positive when B has lower failure rate than A)
 */
function pairedDiscordanceBlock(samples, keyA, keyB) {
  const n = samples.length;
  let n00 = 0;
  let n01 = 0;
  let n10 = 0;
  let n11 = 0;
  for (let i = 0; i < n; i++) {
    const a = samples[i][keyA] ? 1 : 0;
    const b = samples[i][keyB] ? 1 : 0;
    if (a === 0 && b === 0) n00++;
    else if (a === 0 && b === 1) n01++;
    else if (a === 1 && b === 0) n10++;
    else n11++;
  }
  const discordantCount = n01 + n10;
  return {
    n00,
    n01,
    n10,
    n11,
    discordantCount,
    discordanceRate: n > 0 ? discordantCount / n : 0,
    pairedFailureRateDiff: n > 0 ? (n10 - n01) / n : 0,
  };
}

function voronoiSummaryBlock(samples) {
  let plantedIsCvpOptimalCount = 0;
  let cvpUniqueCount = 0;
  let cvpTieSampleCount = 0;
  let maxCvpTieCount = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (s.plantedIsCvpOptimal) plantedIsCvpOptimalCount++;
    if (s.cvpUnique) cvpUniqueCount++;
    else cvpTieSampleCount++;
    if (s.cvpTieCount > maxCvpTieCount) maxCvpTieCount = s.cvpTieCount;
  }
  return {
    plantedIsCvpOptimalCount,
    cvpUniqueCount,
    cvpTieSampleCount,
    maxCvpTieCount,
  };
}

function buildStratifiedCells(samples) {
  const groups = new Map();
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const key = "dim=" + s.dim + "|base=" + s.baseLattice + "|noise=" + s.noiseDistribution
      + "|skew=" + s.skew + "|sigma=" + s.sigma;
    let bucket = groups.get(key);
    if (!bucket) {
      bucket = {
        key,
        dim: s.dim,
        skew: s.skew,
        sigma: s.sigma,
        baseLattice: s.baseLattice,
        noiseDistribution: s.noiseDistribution,
        noiseStdDev: s.noiseStdDev,
        noiseSupport: s.noiseSupport,
        rows: [],
      };
      groups.set(key, bucket);
    }
    bucket.rows.push(s);
  }

  const ordered = Array.from(groups.values()).sort((a, b) => {
    if (a.dim !== b.dim) return a.dim - b.dim;
    if (a.baseLattice !== b.baseLattice) return a.baseLattice < b.baseLattice ? -1 : 1;
    if (a.noiseDistribution !== b.noiseDistribution) return a.noiseDistribution < b.noiseDistribution ? -1 : 1;
    if (a.skew !== b.skew) return a.skew - b.skew;
    return a.sigma - b.sigma;
  });

  return ordered.map((g) => {
    const rows = g.rows;
    const kappas = rows.map((s) => s.kappaF);
    const redKappas = rows.map((s) => s.reducedKappaF);
    const wK = welfordSummary(kappas);
    const wRK = welfordSummary(redKappas);
    return {
      key: g.key,
      dim: g.dim,
      skew: g.skew,
      sigma: g.sigma,
      baseLattice: g.baseLattice,
      noiseDistribution: g.noiseDistribution,
      noiseStdDev: g.noiseStdDev,
      noiseSupport: g.noiseSupport,
      n: rows.length,
      decoders: {
        rounding: cellDecoderSummaryBlock(
          rows, "roundingPlantedFail", "roundingCvpFail",
          "roundingF64Disagree", "roundingF64Reason", "roundingApproxRatio", "roundingF64ExecutionStatus"
        ),
        babai: cellDecoderSummaryBlock(
          rows, "babaiPlantedFail", "babaiCvpFail",
          "babaiF64Disagree", "babaiF64Reason", "babaiApproxRatio", "babaiF64ExecutionStatus"
        ),
        reducedBabai: cellDecoderSummaryBlock(
          rows, "reducedBabaiPlantedFail", "reducedBabaiCvpFail",
          "reducedBabaiF64Disagree", "reducedBabaiF64Reason", "reducedBabaiApproxRatio", "reducedBabaiF64ExecutionStatus"
        ),
        exactCvp: cellDecoderSummaryBlock(
          rows, "exactCvpPlantedFail", "exactCvpCvpFail",
          null, null, null
        ),
      },
      pairedDiscordance: {
        cvpFail: {
          roundingVsBabai: pairedDiscordanceBlock(rows, "roundingCvpFail", "babaiCvpFail"),
          babaiVsReduced: pairedDiscordanceBlock(rows, "babaiCvpFail", "reducedBabaiCvpFail"),
          reducedVsCvp: pairedDiscordanceBlock(rows, "reducedBabaiCvpFail", "exactCvpCvpFail"),
        },
        plantedFail: {
          roundingVsBabai: pairedDiscordanceBlock(rows, "roundingPlantedFail", "babaiPlantedFail"),
          babaiVsReduced: pairedDiscordanceBlock(rows, "babaiPlantedFail", "reducedBabaiPlantedFail"),
          reducedVsCvp: pairedDiscordanceBlock(rows, "reducedBabaiPlantedFail", "exactCvpPlantedFail"),
        },
      },
      conditionNumber: {
        mean: wK.ok === false ? null : wK.mean,
        sampleStd: wK.sampleStd === undefined ? null : wK.sampleStd,
        min: wK.ok === false ? null : wK.min,
        median: quantileR7(kappas, 0.5).value,
        max: wK.ok === false ? null : wK.max,
      },
      reducedConditionNumber: {
        mean: wRK.ok === false ? null : wRK.mean,
        sampleStd: wRK.sampleStd === undefined ? null : wRK.sampleStd,
        min: wRK.ok === false ? null : wRK.min,
        median: quantileR7(redKappas, 0.5).value,
        max: wRK.ok === false ? null : wRK.max,
      },
      voronoi: voronoiSummaryBlock(rows),
    };
  });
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
  let allCvpDistancesConsistent = true;
  let allCvpOracleOptimal = true;
  let zeroNoiseExactRecovery = true;

  for (let i = 0; i < n; i++) {
    const s = samples[i];
    dRB += s.disagreeRoundingVsBabai;
    dBR += s.disagreeBabaiVsReduced;
    dRC += s.disagreeReducedVsCvp;
    dF64 += s.anyF64Disagree;
    if (s.detU !== 1 && s.detU !== -1) allUnimodular = false;
    if (s.exactCvpCvpFail !== 0) allCvpDistancesConsistent = false;
    if (s.cvpOracleAgreed !== 1) allCvpOracleOptimal = false;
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
    stratified: buildStratifiedCells(samples),
    pooledDescriptive: {
      note: "Descriptive pooled tallies across all sweep cells; not inferential across heterogeneous conditions. Use stratified[i] for per-cell Wilson 95% CIs.",
      decoders: {
        rounding: descriptiveDecoderBlock(
          samples, "roundingPlantedFail", "roundingCvpFail",
          "roundingF64Disagree", "roundingF64Reason", "roundingF64ExecutionStatus"
        ),
        babai: descriptiveDecoderBlock(
          samples, "babaiPlantedFail", "babaiCvpFail",
          "babaiF64Disagree", "babaiF64Reason", "babaiF64ExecutionStatus"
        ),
        reducedBabai: descriptiveDecoderBlock(
          samples, "reducedBabaiPlantedFail", "reducedBabaiCvpFail",
          "reducedBabaiF64Disagree", "reducedBabaiF64Reason", "reducedBabaiF64ExecutionStatus"
        ),
        exactCvp: descriptiveDecoderBlock(
          samples, "exactCvpPlantedFail", "exactCvpCvpFail",
          null, null
        ),
      },
      pairedDisagreement: {
        roundingVsBabai: descriptiveRateBlock(dRB, n),
        babaiVsReduced: descriptiveRateBlock(dBR, n),
        reducedVsCvp: descriptiveRateBlock(dRC, n),
        anyF64VsExact: descriptiveRateBlock(dF64, n),
      },
      voronoi: voronoiSummaryBlock(samples),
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
      allCvpDistancesConsistent,
      allCvpOracleOptimal,
      zeroNoiseExactRecovery,
      pass: allUnimodular && allCvpDistancesConsistent && allCvpOracleOptimal && zeroNoiseExactRecovery,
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
        } else if (desc.decimalPlaces === 6 && !isExactSixDecimalGrid(v)) {
          report(vp, "INVALID_SWEEP_VALUE",
            "EXP-07-001 sweep axis " + axis.name + " requires a value representable on the 6-decimal grid (step 1e-6)");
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

/* Registry-owned sample verifier for EXP-07-001 (B13 + B14 + B22).
 * Reconstructs the exact sample deterministically from (recipe, sweep point,
 * replicateIndex, expectedSeed) including the independent B_0 CVP oracle check.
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

/* Registry-owned summary verifier for EXP-07-001 (B13 + B14 + B23). */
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
