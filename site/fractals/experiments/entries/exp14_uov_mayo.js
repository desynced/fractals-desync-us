/* EXP-14-001: Multivariate Quadratic Trapdoor (UOV and MAYO) over exact F_q
 * plus real-slice U^T P_i U = 0 rational-vs-Float64 diagnostic.
 *
 * Exact BigInt modular arithmetic over odd primes q in {17, 31, 61, 127}.
 * - UOV (schemeMode = "uov"): v = 5, o = 4, m = 4, k = 1 (n = 9).
 * - MAYO (schemeMode = "mayo"): v = 5, o = 2, m = 4, k = 2 (n = 7, o < m, k*o = 4 = m).
 *
 * Algorithmically independent truth oracles (no circular self-checks):
 *   1. Expanded public polynomial evaluation P(s) == t (UOV) and whipped
 *      P*(s_1, s_2) == t (MAYO) using ONLY the public forms P_i and emulators E.
 *   2. Polar / Kipnis-Shamir differential oracle verifying P_i(u_a) == 0,
 *      P_i(u_a + u_b) - P_i(u_a) - P_i(u_b) == 0, and U^T (P_i + P_i^T) U == 0 (mod q)
 *      directly from public P_i without touching T or F.
 *   3. Real-slice exact integer unimodular U_R^T P_{R,i} U_R == 0 (BigInt) vs
 *      Float64 Frobenius norm residual with independent N03 executionStatus vs disagrees.
 *
 * Pure ES module (Node + browser). Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { createPrng } from "../prng.js";
import { wilsonInterval, welfordSummary, quantileR7 } from "../stats.js";

export const EXP14_ID = "EXP-14-001";
export const EXP14_IMPLEMENTATION_VERSION = "1.0.0";
export const EXP14_ALLOWED_MODES = Object.freeze(["uov", "mayo"]);
export const EXP14_ALLOWED_PRIMES = Object.freeze([17, 31, 61, 127]);
export const EXP14_PROFILES = Object.freeze({
  uov: Object.freeze({ schemeMode: "uov", v: 5, o: 4, m: 4, k: 1, n: 9 }),
  mayo: Object.freeze({ schemeMode: "mayo", v: 5, o: 2, m: 4, k: 2, n: 7 }),
});
export const EXP14_DEFAULT_MAX_RETRIES = 6;
export const EXP14_DEFAULT_F64_TOL = 0.0001;
export const EXP14_MIN_F64_TOL = 0.000001;
export const EXP14_MAX_F64_TOL = 0.01;
export const EXP14_F64_STATUS_CODES = Object.freeze(["OK", "NONFINITE_VALUE", "NEGATIVE_VALUE"]);

export const EXP14_DEFAULT_BUDGET = Object.freeze({
  maxSweepPoints: 10000,
  maxSamples: 20000,
  maxReplicates: 1000,
  maxWallMs: 120000,
});

export const EXP14_PARAMETER_SCHEMA = Object.freeze({
  maxVinegarRetries: Object.freeze({ type: "integer", min: 1, max: 16 }),
  f64ResidualTol: Object.freeze({ type: "number", min: EXP14_MIN_F64_TOL, max: EXP14_MAX_F64_TOL }),
});

export const EXP14_SWEEP_SCHEMA = Object.freeze({
  requiredAxes: Object.freeze(["schemeMode", "q"]),
  allowedAxes: Object.freeze(["schemeMode", "q"]),
});

const SAMPLE_KEYS = Object.freeze([
  "sampleIndex", "sweepIndex", "sweepIndexTuple", "replicateIndex", "replicates", "seed",
  "schemeMode", "q", "v", "o", "m", "k", "n",
  "maxVinegarRetries", "f64ResidualTol",
  "directOilZero", "oilOraclePass",
  "unwhippedRank", "unwhippedFullRank",
  "firstTryRank", "firstTryFullRank", "firstTrySolved",
  "retrySolved", "attemptsUsed", "publicVerifyPass",
  "exactRealOilVanishes", "f64RealOilResidual", "f64ExecutionStatus", "f64Disagrees",
]);

const SUMMARY_KEYS = Object.freeze([
  "count", "schemeModes", "primes", "cellCount", "stratified", "pooledDescriptive", "invariants",
]);

export const EXP14_METRIC_SCHEMA = Object.freeze({
  sampleFields: Object.freeze(Object.fromEntries(SAMPLE_KEYS.map((k) => [k, true]))),
  summaryFields: Object.freeze(Object.fromEntries(SUMMARY_KEYS.map((k) => [k, true]))),
});

function isPlainObject(v) {
  if (v === null || typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

export function isCanonicalTol(v) {
  if (typeof v !== "number" || !Number.isFinite(v)) return false;
  if (v < EXP14_MIN_F64_TOL || v > EXP14_MAX_F64_TOL) return false;
  return Math.round(v * 1e6) / 1e6 === v;
}

export function buildDefaultExp14Recipe() {
  return {
    experimentSchemaVersion: 1,
    experimentId: EXP14_ID,
    backend: "cpu-exact",
    precision: "exact",
    seed: 12345,
    replicates: 6,
    sweep: [
      { name: "schemeMode", values: ["uov", "mayo"] },
      { name: "q", values: [17, 31] },
    ],
    parameters: {
      maxVinegarRetries: EXP14_DEFAULT_MAX_RETRIES,
      f64ResidualTol: EXP14_DEFAULT_F64_TOL,
    },
    budget: Object.assign({}, EXP14_DEFAULT_BUDGET),
  };
}

/* ---------- Exact F_q (BigInt) arithmetic ---------- */

export function fqMod(a, q) {
  const r = a % q;
  return r < 0n ? r + q : r;
}

export function fqInv(a, q) {
  let t = 0n, newT = 1n;
  let r = q, newR = fqMod(a, q);
  if (newR === 0n) throw new Error("Division by zero in F_q");
  while (newR !== 0n) {
    const quot = r / newR;
    const tmpT = t - quot * newT;
    t = newT; newT = tmpT;
    const tmpR = r - quot * newR;
    r = newR; newR = tmpR;
  }
  if (r !== 1n) throw new Error("Element not invertible mod q");
  return t < 0n ? t + q : t;
}

export function fqMatMul(A, B, q) {
  const rows = A.length;
  const inner = B.length;
  const cols = B[0].length;
  const C = Array.from({ length: rows }, () => new Array(cols).fill(0n));
  for (let i = 0; i < rows; i++) {
    for (let k = 0; k < inner; k++) {
      const aik = A[i][k];
      if (aik === 0n) continue;
      for (let j = 0; j < cols; j++) {
        C[i][j] = (C[i][j] + aik * B[k][j]) % q;
      }
    }
  }
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) C[i][j] = fqMod(C[i][j], q);
  }
  return C;
}

export function fqMatTranspose(A) {
  const rows = A.length;
  const cols = A[0].length;
  const T = Array.from({ length: cols }, () => new Array(rows).fill(0n));
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) T[j][i] = A[i][j];
  }
  return T;
}

export function fqMatVec(A, x, q) {
  const rows = A.length;
  const cols = x.length;
  const y = new Array(rows).fill(0n);
  for (let i = 0; i < rows; i++) {
    let acc = 0n;
    for (let j = 0; j < cols; j++) acc += A[i][j] * x[j];
    y[i] = fqMod(acc, q);
  }
  return y;
}

export function fqMatInv(M, q) {
  const n = M.length;
  const aug = Array.from({ length: n }, (_, i) => {
    const row = new Array(2 * n).fill(0n);
    for (let j = 0; j < n; j++) row[j] = fqMod(M[i][j], q);
    row[n + i] = 1n;
    return row;
  });
  for (let col = 0; col < n; col++) {
    let piv = -1;
    for (let r = col; r < n; r++) {
      if (aug[r][col] !== 0n) { piv = r; break; }
    }
    if (piv < 0) return null;
    if (piv !== col) {
      const tmp = aug[col]; aug[col] = aug[piv]; aug[piv] = tmp;
    }
    const invP = fqInv(aug[col][col], q);
    for (let j = col; j < 2 * n; j++) aug[col][j] = fqMod(aug[col][j] * invP, q);
    for (let r = 0; r < n; r++) {
      if (r === col || aug[r][col] === 0n) continue;
      const f = aug[r][col];
      for (let j = col; j < 2 * n; j++) {
        aug[r][j] = fqMod(aug[r][j] - f * aug[col][j], q);
      }
    }
  }
  return aug.map((row) => row.slice(n));
}

/* Exact F_q Gaussian elimination for A * x = b (A is m x c). */
export function fqSolveLinear(A, b, q) {
  const m = A.length;
  const c = A[0].length;
  const aug = Array.from({ length: m }, (_, i) => {
    const row = new Array(c + 1);
    for (let j = 0; j < c; j++) row[j] = fqMod(A[i][j], q);
    row[c] = fqMod(b[i], q);
    return row;
  });
  const pivCols = [];
  let row = 0;
  for (let col = 0; col < c && row < m; col++) {
    let piv = -1;
    for (let r = row; r < m; r++) {
      if (aug[r][col] !== 0n) { piv = r; break; }
    }
    if (piv < 0) continue;
    if (piv !== row) {
      const tmp = aug[row]; aug[row] = aug[piv]; aug[piv] = tmp;
    }
    const invP = fqInv(aug[row][col], q);
    for (let j = col; j <= c; j++) aug[row][j] = fqMod(aug[row][j] * invP, q);
    for (let r = 0; r < m; r++) {
      if (r === row || aug[r][col] === 0n) continue;
      const f = aug[r][col];
      for (let j = col; j <= c; j++) {
        aug[r][j] = fqMod(aug[r][j] - f * aug[row][j], q);
      }
    }
    pivCols.push(col);
    row++;
  }
  const rank = pivCols.length;
  for (let r = rank; r < m; r++) {
    if (aug[r][c] !== 0n) {
      return { rank, solvable: false, solution: null };
    }
  }
  const sol = new Array(c).fill(0n);
  for (let i = 0; i < rank; i++) {
    sol[pivCols[i]] = aug[i][c];
  }
  return { rank, solvable: true, solution: sol };
}

/* ---------- Public quadratic form evaluation (oracle) ---------- */

export function fqEvalQuadForm(M, x, q) {
  const n = x.length;
  let acc = 0n;
  for (let i = 0; i < n; i++) {
    const xi = x[i];
    if (xi === 0n) continue;
    let rowSum = 0n;
    for (let j = 0; j < n; j++) rowSum += M[i][j] * x[j];
    acc += xi * rowSum;
  }
  return fqMod(acc, q);
}

export function fqEvalPolarForm(M, x, y, q) {
  const n = x.length;
  let acc = 0n;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const sym = M[i][j] + M[j][i];
      if (sym !== 0n) acc += x[i] * sym * y[j];
    }
  }
  return fqMod(acc, q);
}

/* Deterministic invertible MAYO emulator matrices E_{11}, E_{12}, E_{22} in GL_m(F_q). */
export function buildMayoEmulators(m, q) {
  const E11 = Array.from({ length: m }, (_, i) =>
    Array.from({ length: m }, (_, j) => (i === j ? 1n : 0n))
  );
  const C = Array.from({ length: m }, () => new Array(m).fill(0n));
  for (let i = 1; i < m; i++) C[i][i - 1] = 1n;
  C[0][m - 1] = 1n;
  C[1][m - 1] = 1n;
  const E12 = C;
  const E22 = fqMatMul(C, C, q);
  return { E11, E12, E22 };
}

/* Independent public evaluation of whipped MAYO map P*(s_1, s_2) using ONLY P and E. */
export function evalPublicWhippedMayo(P, E, s1, s2, q) {
  const m = P.length;
  const p1 = new Array(m);
  const p2 = new Array(m);
  const p12 = new Array(m);
  for (let i = 0; i < m; i++) {
    p1[i] = fqEvalQuadForm(P[i], s1, q);
    p2[i] = fqEvalQuadForm(P[i], s2, q);
    p12[i] = fqEvalPolarForm(P[i], s1, s2, q);
  }
  const t1 = fqMatVec(E.E11, p1, q);
  const t12 = fqMatVec(E.E12, p12, q);
  const t2 = fqMatVec(E.E22, p2, q);
  return Array.from({ length: m }, (_, i) => fqMod(t1[i] + t12[i] + t2[i], q));
}

/* Independent polar & Kipnis-Shamir differential oracle on public P_i and basis U. */
export function verifyOilSubspaceOracle(P, U, q) {
  const m = P.length;
  const n = U.length;
  const o = U[0].length;
  const cols = Array.from({ length: o }, (_, c) => Array.from({ length: n }, (_, r) => U[r][c]));
  const Ut = fqMatTranspose(U);
  for (let i = 0; i < m; i++) {
    const Pi = P[i];
    for (let a = 0; a < o; a++) {
      const qa = fqEvalQuadForm(Pi, cols[a], q);
      if (qa !== 0n) return { pass: false, reason: "P_i(u_a) != 0", formIndex: i };
      for (let b = a + 1; b < o; b++) {
        const sumVec = cols[a].map((val, idx) => fqMod(val + cols[b][idx], q));
        const qab = fqEvalQuadForm(Pi, sumVec, q);
        if (qab !== 0n) return { pass: false, reason: "P_i(u_a + u_b) != 0", formIndex: i };
      }
    }
    const PiSym = Array.from({ length: n }, (_, r) =>
      Array.from({ length: n }, (_, c) => fqMod(Pi[r][c] + Pi[c][r], q))
    );
    const diffBlock = fqMatMul(fqMatMul(Ut, PiSym, q), U, q);
    for (let a = 0; a < o; a++) {
      for (let b = 0; b < o; b++) {
        if (diffBlock[a][b] !== 0n) {
          return { pass: false, reason: "U^T (P_i + P_i^T) U != 0", formIndex: i };
        }
      }
    }
  }
  return { pass: true, reason: "OK", formIndex: -1 };
}

/* ---------- Exact F_q UOV / MAYO keygen and signing ---------- */

function randFq(prng, qNum) {
  return BigInt(prng.nextInt(qNum));
}

export function generateTrapdoorKeypair(profile, qNum, prng) {
  const q = BigInt(qNum);
  const { v, o, m, n } = profile;
  const F = [];
  for (let i = 0; i < m; i++) {
    const Fi = Array.from({ length: n }, () => new Array(n).fill(0n));
    for (let r = 0; r < v; r++) {
      for (let c = 0; c < n; c++) Fi[r][c] = randFq(prng, qNum);
    }
    for (let r = v; r < n; r++) {
      for (let c = 0; c < v; c++) Fi[r][c] = randFq(prng, qNum);
    }
    F.push(Fi);
  }
  let T = null;
  let Tinv = null;
  for (let tries = 0; tries < 64; tries++) {
    const cand = Array.from({ length: n }, () =>
      Array.from({ length: n }, () => randFq(prng, qNum))
    );
    const inv = fqMatInv(cand, q);
    if (inv !== null) {
      T = cand;
      Tinv = inv;
      break;
    }
  }
  if (!T || !Tinv) throw new Error("Failed to sample invertible twist T in GL_n(F_q)");

  const U = Array.from({ length: n }, (_, r) =>
    Array.from({ length: o }, (_, c) => Tinv[r][v + c])
  );
  const Tt = fqMatTranspose(T);
  const P = F.map((Fi) => fqMatMul(fqMatMul(Tt, Fi, q), T, q));
  return { F, T, Tinv, U, P, q };
}

export function buildUnwhippedLinearSystem(F, vVec, target, profile, q) {
  const { v, o, m } = profile;
  const L = Array.from({ length: m }, () => new Array(o).fill(0n));
  const rhs = new Array(m).fill(0n);
  for (let i = 0; i < m; i++) {
    const Fi = F[i];
    let cVal = 0n;
    for (let r = 0; r < v; r++) {
      for (let c = 0; c < v; c++) cVal += vVec[r] * Fi[r][c] * vVec[c];
    }
    rhs[i] = fqMod(target[i] - cVal, q);
    for (let j = 0; j < o; j++) {
      let coeff = 0n;
      for (let r = 0; r < v; r++) {
        coeff += vVec[r] * (Fi[r][v + j] + Fi[v + j][r]);
      }
      L[i][j] = fqMod(coeff, q);
    }
  }
  return { L, rhs };
}

export function buildWhippedMayoLinearSystem(F, E, v1, v2, target, profile, q) {
  const { v, o, m } = profile;
  const L = Array.from({ length: m }, () => new Array(2 * o).fill(0n));
  const c1 = new Array(m).fill(0n);
  const c2 = new Array(m).fill(0n);
  const c12 = new Array(m).fill(0n);
  const a1 = Array.from({ length: m }, () => new Array(o).fill(0n));
  const a2 = Array.from({ length: m }, () => new Array(o).fill(0n));
  const b1 = Array.from({ length: m }, () => new Array(o).fill(0n));
  const b2 = Array.from({ length: m }, () => new Array(o).fill(0n));

  for (let i = 0; i < m; i++) {
    const Fi = F[i];
    let s1 = 0n, s2 = 0n, s12 = 0n;
    for (let r = 0; r < v; r++) {
      for (let c = 0; c < v; c++) {
        s1 += v1[r] * Fi[r][c] * v1[c];
        s2 += v2[r] * Fi[r][c] * v2[c];
        s12 += v1[r] * (Fi[r][c] + Fi[c][r]) * v2[c];
      }
    }
    c1[i] = fqMod(s1, q);
    c2[i] = fqMod(s2, q);
    c12[i] = fqMod(s12, q);
    for (let j = 0; j < o; j++) {
      let l1 = 0n, l2 = 0n;
      for (let r = 0; r < v; r++) {
        const sym = Fi[r][v + j] + Fi[v + j][r];
        l1 += v1[r] * sym;
        l2 += v2[r] * sym;
      }
      a1[i][j] = fqMod(l1, q);
      a2[i][j] = fqMod(l2, q);
      b1[i][j] = fqMod(l2, q);
      b2[i][j] = fqMod(l1, q);
    }
  }

  const e11c1 = fqMatVec(E.E11, c1, q);
  const e12c12 = fqMatVec(E.E12, c12, q);
  const e22c2 = fqMatVec(E.E22, c2, q);
  const rhs = new Array(m).fill(0n);
  for (let row = 0; row < m; row++) {
    const ct = fqMod(e11c1[row] + e12c12[row] + e22c2[row], q);
    rhs[row] = fqMod(target[row] - ct, q);
    for (let j = 0; j < o; j++) {
      let coeffO1 = 0n;
      let coeffO2 = 0n;
      for (let i = 0; i < m; i++) {
        coeffO1 += E.E11[row][i] * a1[i][j] + E.E12[row][i] * b1[i][j];
        coeffO2 += E.E12[row][i] * b2[i][j] + E.E22[row][i] * a2[i][j];
      }
      L[row][j] = fqMod(coeffO1, q);
      L[row][o + j] = fqMod(coeffO2, q);
    }
  }
  return { L, rhs };
}

/* ---------- Real-slice U^T P_i U = 0 (exact BigInt unimodular vs Float64, N03) ---------- */

export function evaluateRealSliceF64Diagnostic(residual, tol) {
  if (typeof residual !== "number" || !Number.isFinite(residual)) {
    return { executionStatus: "NONFINITE_VALUE", disagrees: true };
  }
  if (residual < 0) {
    return { executionStatus: "NEGATIVE_VALUE", disagrees: true };
  }
  return { executionStatus: "OK", disagrees: residual > tol };
}

function intMatMul(A, B) {
  const rows = A.length, inner = B.length, cols = B[0].length;
  const C = Array.from({ length: rows }, () => new Array(cols).fill(0n));
  for (let i = 0; i < rows; i++) {
    for (let k = 0; k < inner; k++) {
      const aik = A[i][k];
      if (aik === 0n) continue;
      for (let j = 0; j < cols; j++) C[i][j] += aik * B[k][j];
    }
  }
  return C;
}

function f64MatMul(A, B) {
  const rows = A.length, inner = B.length, cols = B[0].length;
  const C = Array.from({ length: rows }, () => new Array(cols).fill(0));
  for (let i = 0; i < rows; i++) {
    for (let k = 0; k < inner; k++) {
      const aik = A[i][k];
      for (let j = 0; j < cols; j++) C[i][j] += aik * B[k][j];
    }
  }
  return C;
}

function f64MatTranspose(A) {
  const rows = A.length, cols = A[0].length;
  const T = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) T[j][i] = A[i][j];
  }
  return T;
}

export function computeRealSliceF64Frobenius(f64Matrices, TRf, URf, o) {
  const TRft = f64MatTranspose(TRf);
  const URft = f64MatTranspose(URf);
  let maxF64Frob = 0;
  let nonFinite = false;
  for (let i = 0; i < f64Matrices.length; i++) {
    const FRf = f64Matrices[i];
    const PRf = f64MatMul(f64MatMul(TRft, FRf), TRf);
    const blk = f64MatMul(f64MatMul(URft, PRf), URf);
    let sq = 0;
    for (let a = 0; a < o; a++) {
      for (let b = 0; b < o; b++) {
        const val = blk[a][b];
        if (!Number.isFinite(val)) {
          nonFinite = true;
          break;
        }
        sq += val * val;
      }
      if (nonFinite) break;
    }
    if (nonFinite || !Number.isFinite(sq)) {
      nonFinite = true;
      break;
    }
    const frob = Math.sqrt(sq);
    if (!Number.isFinite(frob)) {
      nonFinite = true;
      break;
    }
    if (frob > maxF64Frob) maxF64Frob = frob;
  }
  return nonFinite ? Number.NaN : maxF64Frob;
}

export function runRealSliceOilCheck(F, profile, prng, f64Tol, options = {}) {
  const { v, o, m, n } = profile;
  const L = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (i === j ? 1n : i > j ? BigInt(prng.nextInt(5) - 2) : 0n))
  );
  const R = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (i === j ? 1n : i < j ? BigInt(prng.nextInt(5) - 2) : 0n))
  );
  const TR = intMatMul(L, R);
  const Linv = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (i === j ? 1n : 0n))
  );
  for (let i = 1; i < n; i++) {
    for (let j = 0; j < i; j++) {
      let s = 0n;
      for (let k = j; k < i; k++) s += L[i][k] * Linv[k][j];
      Linv[i][j] = -s;
    }
  }
  const Rinv = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (i === j ? 1n : 0n))
  );
  for (let i = n - 2; i >= 0; i--) {
    for (let j = i + 1; j < n; j++) {
      let s = 0n;
      for (let k = i + 1; k <= j; k++) s += R[i][k] * Rinv[k][j];
      Rinv[i][j] = -s;
    }
  }
  const TRinv = intMatMul(Rinv, Linv);
  const UR = Array.from({ length: n }, (_, r) =>
    Array.from({ length: o }, (_, c) => TRinv[r][v + c])
  );
  const TRt = fqMatTranspose(TR);
  const URt = fqMatTranspose(UR);

  let exactNormSq = 0n;
  for (let i = 0; i < m; i++) {
    const PRi = intMatMul(intMatMul(TRt, F[i]), TR);
    const block = intMatMul(intMatMul(URt, PRi), UR);
    for (let a = 0; a < o; a++) {
      for (let b = 0; b < o; b++) exactNormSq += block[a][b] * block[a][b];
    }
  }

  const alpha = 1 / 7;
  const TRf = TR.map((row) => row.map((x) => Number(x) * alpha));
  const URf = UR.map((row) => row.map((x) => Number(x) / alpha));
  const f64Matrices = options.f64Matrices || F.map((Fi) => Fi.map((row) => row.map((x) => Number(x))));
  const maxF64Frob = computeRealSliceF64Frobenius(f64Matrices, TRf, URf, o);
  const diag = evaluateRealSliceF64Diagnostic(maxF64Frob, f64Tol);
  return {
    exactRealOilVanishes: exactNormSq === 0n,
    f64RealOilResidual: maxF64Frob,
    f64ExecutionStatus: diag.executionStatus,
    f64Disagrees: diag.disagrees,
  };
}

/* ---------- Validation & workload ---------- */

export function validateExp14Params(params, path, report) {
  let n = 0;
  if (!isPlainObject(params)) return 0;
  if (params.f64ResidualTol !== undefined && !isCanonicalTol(params.f64ResidualTol)) {
    n++;
    report(path + ".f64ResidualTol", "INVALID_PARAMETER",
      "f64ResidualTol must be a canonical 6-decimal number in [0.000001, 0.01]");
  }
  return n;
}

export function validateExp14Sweep(sweep, path, report) {
  let n = 0;
  const fail = (p, code, msg) => { n++; report(p, code, msg); };
  if (!Array.isArray(sweep)) {
    fail(path, "NOT_ARRAY", "sweep must be an array");
    return n;
  }
  for (let i = 0; i < sweep.length; i++) {
    const ax = sweep[i];
    if (!isPlainObject(ax) || typeof ax.name !== "string") continue;
    if (ax.name !== "schemeMode" && ax.name !== "q") {
      fail(path + "[" + i + "].name", "UNKNOWN_SWEEP_AXIS", "EXP-14-001 allows only schemeMode and q sweep axes");
      continue;
    }
    if (!Array.isArray(ax.values)) continue;
    for (let j = 0; j < ax.values.length; j++) {
      const val = ax.values[j];
      if (ax.name === "schemeMode") {
        if (typeof val !== "string" || !EXP14_ALLOWED_MODES.includes(val)) {
          fail(path + "[" + i + "].values[" + j + "]", "INVALID_SWEEP_VALUE",
            "schemeMode must be one of " + EXP14_ALLOWED_MODES.join(", "));
        }
      } else if (ax.name === "q") {
        if (typeof val !== "number" || !Number.isInteger(val) || !EXP14_ALLOWED_PRIMES.includes(val)) {
          fail(path + "[" + i + "].values[" + j + "]", "INVALID_SWEEP_VALUE",
            "q must be an allowed odd prime in {" + EXP14_ALLOWED_PRIMES.join(", ") + "}");
        }
      }
    }
  }
  return n;
}

export function estimateExp14Workload(recipe) {
  const sweep = Array.isArray(recipe && recipe.sweep) ? recipe.sweep : [];
  let sweepPoints = 1;
  for (let i = 0; i < sweep.length; i++) {
    const ax = sweep[i];
    if (ax && Array.isArray(ax.values) && ax.values.length > 0) sweepPoints *= ax.values.length;
  }
  const replicates = (recipe && Number.isSafeInteger(recipe.replicates) && recipe.replicates > 0)
    ? recipe.replicates : 1;
  const samples = sweepPoints * replicates;
  return {
    sweepPoints,
    replicates,
    samples,
    estimatedBytes: samples * 1024,
    estimatedWorkUnits: samples * 2500,
  };
}

/* ---------- Sample execution ---------- */

export function executeExp14Sample(ctx) {
  const { recipe, point, replicateIndex, sampleIndex, replicates, sampleSeed } = ctx;
  const prng = createPrng(sampleSeed);
  const schemeMode = point.values.schemeMode !== undefined ? point.values.schemeMode : "uov";
  const qNum = point.values.q !== undefined ? point.values.q : 17;
  const profile = EXP14_PROFILES[schemeMode];
  const params = (recipe && recipe.parameters) || {};
  const maxVinegarRetries = params.maxVinegarRetries !== undefined
    ? params.maxVinegarRetries : EXP14_DEFAULT_MAX_RETRIES;
  const f64ResidualTol = params.f64ResidualTol !== undefined
    ? params.f64ResidualTol : EXP14_DEFAULT_F64_TOL;

  const q = BigInt(qNum);
  const { F, Tinv, U, P } = generateTrapdoorKeypair(profile, qNum, prng);

  // Direct U^T P_i U == 0 (mod q) check
  const Ut = fqMatTranspose(U);
  let directOilZero = true;
  for (let i = 0; i < profile.m; i++) {
    const blk = fqMatMul(fqMatMul(Ut, P[i], q), U, q);
    for (let a = 0; a < profile.o; a++) {
      for (let b = 0; b < profile.o; b++) {
        if (blk[a][b] !== 0n) directOilZero = false;
      }
    }
  }

  // Independent polar + Kipnis-Shamir differential oracle
  const oilOracle = verifyOilSubspaceOracle(P, U, q);

  // Target digest t in F_q^m
  const target = Array.from({ length: profile.m }, () => randFq(prng, qNum));

  // Unwhipped (k=1) check on first vinegar vector v1
  const v1First = Array.from({ length: profile.v }, () => randFq(prng, qNum));
  const unwhippedSys = buildUnwhippedLinearSystem(F, v1First, target, profile, q);
  const unwhippedRes = fqSolveLinear(unwhippedSys.L, unwhippedSys.rhs, q);
  const unwhippedRank = unwhippedRes.rank;
  const unwhippedFullRank = unwhippedRank === profile.m;

  let firstTryRank = 0;
  let firstTryFullRank = false;
  let firstTrySolved = false;
  let retrySolved = false;
  let attemptsUsed = 0;
  let publicVerifyPass = false;

  if (schemeMode === "uov") {
    for (let att = 1; att <= maxVinegarRetries; att++) {
      const vVec = att === 1 ? v1First : Array.from({ length: profile.v }, () => randFq(prng, qNum));
      const sys = att === 1 ? unwhippedSys : buildUnwhippedLinearSystem(F, vVec, target, profile, q);
      const res = att === 1 ? unwhippedRes : fqSolveLinear(sys.L, sys.rhs, q);
      if (att === 1) {
        firstTryRank = res.rank;
        firstTryFullRank = res.rank === profile.m;
        firstTrySolved = res.solvable;
      }
      if (res.solvable) {
        attemptsUsed = att;
        retrySolved = true;
        const y = vVec.concat(res.solution);
        const s = fqMatVec(Tinv, y, q);
        let ok = true;
        for (let i = 0; i < profile.m; i++) {
          if (fqEvalQuadForm(P[i], s, q) !== target[i]) ok = false;
        }
        publicVerifyPass = ok;
        break;
      }
    }
    if (!retrySolved) attemptsUsed = maxVinegarRetries;
  } else {
    const E = buildMayoEmulators(profile.m, q);
    for (let att = 1; att <= maxVinegarRetries; att++) {
      const v1 = att === 1 ? v1First : Array.from({ length: profile.v }, () => randFq(prng, qNum));
      const v2 = Array.from({ length: profile.v }, () => randFq(prng, qNum));
      const sys = buildWhippedMayoLinearSystem(F, E, v1, v2, target, profile, q);
      const res = fqSolveLinear(sys.L, sys.rhs, q);
      if (att === 1) {
        firstTryRank = res.rank;
        firstTryFullRank = res.rank === profile.m;
        firstTrySolved = res.solvable;
      }
      if (res.solvable) {
        attemptsUsed = att;
        retrySolved = true;
        const o1 = res.solution.slice(0, profile.o);
        const o2 = res.solution.slice(profile.o, 2 * profile.o);
        const s1 = fqMatVec(Tinv, v1.concat(o1), q);
        const s2 = fqMatVec(Tinv, v2.concat(o2), q);
        const pubOut = evalPublicWhippedMayo(P, E, s1, s2, q);
        let ok = true;
        for (let i = 0; i < profile.m; i++) {
          if (pubOut[i] !== target[i]) ok = false;
        }
        publicVerifyPass = ok;
        break;
      }
    }
    if (!retrySolved) attemptsUsed = maxVinegarRetries;
  }

  const realDiag = runRealSliceOilCheck(F, profile, prng, f64ResidualTol);

  return {
    sampleIndex,
    sweepIndex: point.sweepIndex,
    sweepIndexTuple: point.indexTuple.slice(),
    replicateIndex,
    replicates,
    seed: sampleSeed,
    schemeMode,
    q: qNum,
    v: profile.v,
    o: profile.o,
    m: profile.m,
    k: profile.k,
    n: profile.n,
    maxVinegarRetries,
    f64ResidualTol,
    directOilZero,
    oilOraclePass: oilOracle.pass,
    unwhippedRank,
    unwhippedFullRank,
    firstTryRank,
    firstTryFullRank,
    firstTrySolved,
    retrySolved,
    attemptsUsed,
    publicVerifyPass,
    exactRealOilVanishes: realDiag.exactRealOilVanishes,
    f64RealOilResidual: realDiag.f64RealOilResidual,
    f64ExecutionStatus: realDiag.f64ExecutionStatus,
    f64Disagrees: realDiag.f64Disagrees,
  };
}

/* ---------- Stratified summary & directional paired discordance (B23) ---------- */

function rateWilsonBlock(rows, field) {
  let count = 0;
  for (let i = 0; i < rows.length; i++) if (rows[i][field]) count++;
  const n = rows.length;
  const w = wilsonInterval(count, n);
  return { count, rate: n > 0 ? count / n : 0, wilson95: { low: w.low, high: w.high } };
}

function distBlock(values) {
  const w = welfordSummary(values);
  return {
    mean: w.ok === false ? null : w.mean,
    sampleStd: w.sampleStd === undefined ? null : w.sampleStd,
    min: w.ok === false ? null : w.min,
    median: quantileR7(values, 0.5).value,
    max: w.ok === false ? null : w.max,
  };
}

function pairedDiscordanceBlock(rows, keyA, keyB) {
  let n00 = 0, n01 = 0, n10 = 0, n11 = 0;
  const n = rows.length;
  for (let i = 0; i < n; i++) {
    const a = rows[i][keyA] ? 1 : 0;
    const b = rows[i][keyB] ? 1 : 0;
    if (a === 0 && b === 0) n00++;
    else if (a === 0 && b === 1) n01++;
    else if (a === 1 && b === 0) n10++;
    else n11++;
  }
  const discordantCount = n01 + n10;
  return {
    n00, n01, n10, n11,
    discordantCount,
    discordanceRate: n > 0 ? discordantCount / n : 0,
    pairedRateDiff: n > 0 ? (n10 - n01) / n : 0,
  };
}

export function summarizeExp14(samples, _recipe) {
  const groups = new Map();
  const modeSet = new Set();
  const qSet = new Set();

  let allOilZero = true;
  let allOilOraclePass = true;
  let allSolvedVerifyPublic = true;
  let allExactRealOilVanish = true;
  let maxF64RealOilResidual = 0;

  let firstTryFullRankCount = 0;
  let firstTrySolvedCount = 0;
  let retrySolvedCount = 0;
  let publicVerifyPassCount = 0;
  let f64DisagreeCount = 0;
  let f64ExecutionFailureCount = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    modeSet.add(s.schemeMode);
    qSet.add(s.q);

    if (!s.directOilZero) allOilZero = false;
    if (!s.oilOraclePass) allOilOraclePass = false;
    if (s.retrySolved && !s.publicVerifyPass) allSolvedVerifyPublic = false;
    if (!s.exactRealOilVanishes) allExactRealOilVanish = false;
    if (s.f64RealOilResidual > maxF64RealOilResidual) maxF64RealOilResidual = s.f64RealOilResidual;

    if (s.firstTryFullRank) firstTryFullRankCount++;
    if (s.firstTrySolved) firstTrySolvedCount++;
    if (s.retrySolved) retrySolvedCount++;
    if (s.publicVerifyPass) publicVerifyPassCount++;
    if (s.f64Disagrees) f64DisagreeCount++;
    if (s.f64ExecutionStatus !== "OK") f64ExecutionFailureCount++;

    const key = "mode=" + s.schemeMode + "|q=" + s.q + "|v=" + s.v + "|o=" + s.o + "|m=" + s.m;
    let bucket = groups.get(key);
    if (!bucket) {
      bucket = { key, schemeMode: s.schemeMode, q: s.q, v: s.v, o: s.o, m: s.m, k: s.k, rows: [] };
      groups.set(key, bucket);
    }
    bucket.rows.push(s);
  }

  const ordered = Array.from(groups.values()).sort((a, b) => {
    if (a.schemeMode !== b.schemeMode) return a.schemeMode < b.schemeMode ? -1 : 1;
    return a.q - b.q;
  });

  const stratified = ordered.map((g) => {
    const rows = g.rows;
    return {
      key: g.key,
      schemeMode: g.schemeMode,
      q: g.q,
      v: g.v,
      o: g.o,
      m: g.m,
      k: g.k,
      n: rows.length,
      attemptsUsed: distBlock(rows.map((r) => r.attemptsUsed)),
      f64RealOilResidual: distBlock(rows.map((r) => r.f64RealOilResidual)),
      firstTryFullRank: rateWilsonBlock(rows, "firstTryFullRank"),
      firstTrySolved: rateWilsonBlock(rows, "firstTrySolved"),
      retrySolved: rateWilsonBlock(rows, "retrySolved"),
      publicVerifyPass: rateWilsonBlock(rows, "publicVerifyPass"),
      pairedDiscordance: {
        firstTryVsRetry: pairedDiscordanceBlock(rows, "firstTrySolved", "retrySolved"),
        unwhippedVsWhipped: Object.assign(
          pairedDiscordanceBlock(rows, "unwhippedFullRank", "firstTryFullRank"),
          g.k === 1
            ? {
                applicable: false,
                role: "positive-control",
                note: "N/A (UOV k=1 positive control: unwhipped and first-try systems are identical)",
              }
            : {
                applicable: true,
                role: "whipping-test",
                note: "MAYO k=2 whipping makes full rank attainable (not unconditionally guaranteed for every random draw).",
              }
        ),
      },
    };
  });

  return {
    count: samples.length,
    schemeModes: Array.from(modeSet).sort(),
    primes: Array.from(qSet).sort((a, b) => a - b),
    cellCount: stratified.length,
    stratified,
    pooledDescriptive: {
      note: "Descriptive pooled counts across heterogeneous (schemeMode, q, v, o, m) cells; use stratified[].* wilson95 for per-cell inference.",
      firstTryFullRankCount,
      firstTrySolvedCount,
      retrySolvedCount,
      publicVerifyPassCount,
      f64DisagreeCount,
      f64ExecutionFailureCount,
    },
    invariants: {
      allOilZero,
      allOilOraclePass,
      allSolvedVerifyPublic,
      allExactRealOilVanish,
      maxF64RealOilResidual,
    },
  };
}

export function evaluateExp14Status(summary) {
  if (!summary || summary.count === 0) {
    return { status: "INCOMPLETE", errors: ["EXP-14-001 computed zero samples"], warnings: [] };
  }
  const inv = summary.invariants;
  if (
    !inv ||
    !inv.allOilZero ||
    !inv.allOilOraclePass ||
    !inv.allSolvedVerifyPublic ||
    !inv.allExactRealOilVanish
  ) {
    return { status: "FAIL", errors: ["EXP-14-001 mandatory UOV/MAYO trapdoor invariants failed"], warnings: [] };
  }
  return { status: "PASS", errors: [], warnings: [] };
}

/* ---------- Strict schema / integrity verifiers ---------- */

export function verifyExp14Sample(s, ctx, reportError) {
  const sp = "$.results[" + (ctx && ctx.expectedSampleIndex !== undefined ? ctx.expectedSampleIndex : 0) + "]";
  if (!isPlainObject(s)) {
    reportError(sp, "NOT_OBJECT", "sample must be a plain object");
    return;
  }
  for (const k of SAMPLE_KEYS) {
    if (!Object.hasOwn(s, k)) reportError(sp + "." + k, "MISSING_SAMPLE_FIELD", "missing sample field " + k);
  }
  for (const k of Object.keys(s)) {
    if (!SAMPLE_KEYS.includes(k)) reportError(sp + "." + k, "UNKNOWN_SAMPLE_FIELD", "unexpected sample field " + k);
  }
  if (!EXP14_F64_STATUS_CODES.includes(s.f64ExecutionStatus)) {
    reportError(sp + ".f64ExecutionStatus", "INVALID_STATUS_CODE", "unknown f64ExecutionStatus");
  }
  if (ctx && ctx.identityValid && ctx.recipe && ctx.expectedSweepValues && ctx.expectedSeed) {
    const expected = executeExp14Sample({
      recipe: ctx.recipe,
      point: {
        sweepIndex: ctx.expectedSweepIndex,
        indexTuple: ctx.expectedSweepTuple,
        values: ctx.expectedSweepValues,
      },
      replicateIndex: ctx.expectedReplicateIndex,
      sampleIndex: ctx.expectedSampleIndex,
      replicates: ctx.recipe.replicates,
      sampleSeed: ctx.expectedSeed,
    });
    for (const k of SAMPLE_KEYS) {
      if (k === "sweepIndexTuple") continue;
      if (s[k] !== expected[k]) {
        reportError(sp + "." + k, "SAMPLE_INCONSISTENT",
          "EXP-14-001 sample field " + k + " differs from deterministic recomputation");
      }
    }
  }
}

export function verifyExp14Summary(r, _ctx, reportError) {
  const results = Array.isArray(r && r.results) ? r.results : [];
  const s = r && r.summary === undefined ? {} : (r && r.summary);
  if (results.length === 0) {
    if (isPlainObject(s) && Object.keys(s).length !== 0) {
      reportError("$.summary", "SUMMARY_INCONSISTENT", "summary must be empty when no samples were computed");
    }
    return;
  }
  if (!isPlainObject(s)) {
    reportError("$.summary", "NOT_OBJECT", "summary must be a plain object");
    return;
  }
  for (const k of SUMMARY_KEYS) {
    if (!Object.hasOwn(s, k)) reportError("$.summary." + k, "MISSING_SUMMARY_FIELD", "missing summary field " + k);
  }
  for (const k of Object.keys(s)) {
    if (!SUMMARY_KEYS.includes(k)) reportError("$.summary." + k, "UNKNOWN_SUMMARY_FIELD", "unexpected summary field " + k);
  }
  const recomputed = summarizeExp14(results, r.recipe);
  if (JSON.stringify(s) !== JSON.stringify(recomputed)) {
    reportError("$.summary", "SUMMARY_INCONSISTENT", "EXP-14-001 summary does not match recomputed samples");
  }
  const expectedEval = evaluateExp14Status(recomputed);
  if (r.status === "PASS" && expectedEval.status !== "PASS") {
    reportError("$.status", "STATUS_MISMATCH", "EXP-14-001 reports PASS while invariants evaluate to " + expectedEval.status);
  }
}

