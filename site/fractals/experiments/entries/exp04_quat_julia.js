/* EXP-04-001: Quaternion Julia -- Noncommutative Jacobian comparison.
 * Propagates the exact 4x4 real Jacobian J_{n+1} = (L(q_n) + R(q_n)) J_n versus the
 * scalar derivative bound d_{n+1} = 2 |q_n| d_n for q_{n+1} = q_n^2 + c over H = R^4,
 * verified against an algorithmically independent central finite-difference 4x4 Jacobian,
 * true 4x4 singular values via symmetric J^T J cyclic Jacobi eigenvalues, and a decoupled
 * refined Float64 finite-iteration ray comparison at two resolutions (h and h/2).
 * Note: directional Jacobian DE is labeled as a heuristic (not guaranteed conservative).
 * Note (N17): f32 mode evaluates the quaternion Julia point DE in Float32 (Math.fround)
 * inside a Float64 ray-marching loop (mixed-precision).
 * Zero transcendental Math.* calls (+, -, *, /, Math.sqrt, Math.abs, Math.fround only).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { createPrng } from "../prng.js";
import { welfordSummary, quantileR7, wilsonInterval } from "../stats.js";
import { canonicalEqual } from "../provenance.js";
import { isCanonicalNumber } from "../canonical_grid.js";

export const EXP04_ID = "EXP-04-001";
export const EXP04_IMPLEMENTATION_VERSION = "1.4.0-exp04-v1";

export const EXP04_C_PRESETS = Object.freeze({
  classic: Object.freeze([-0.2, 0.6, 0.2, 0.0]),
  spiral: Object.freeze([-0.4, 0.5, -0.2, 0.3]),
  dust: Object.freeze([0.28, 0.52, -0.15, 0.25]),
});
export const EXP04_ALLOWED_PRESETS = Object.freeze(["classic", "spiral", "dust"]);
export const EXP04_MIN_SLICE_Z = -0.5;
export const EXP04_MAX_SLICE_Z = 0.5;
export const EXP04_MIN_MAX_ITER = 6;
export const EXP04_MAX_MAX_ITER = 28;
export const EXP04_DEFAULT_MAX_ITER = 14;
export const EXP04_DEFAULT_HIT_TOL = 0.02;
export const EXP04_MIN_HIT_TOL = 0.0001;
export const EXP04_MAX_HIT_TOL = 0.1;
export const EXP04_RAY_STATUS_CODES = Object.freeze([
  "HIT",
  "NO_HIT_DETECTED",
  "UNRESOLVED",
  "STEP_BUDGET_EXHAUSTED",
  "NONFINITE",
]);
export const EXP04_EXEC_STATUS_CODES = Object.freeze([
  "OK",
  "STEP_BUDGET_EXHAUSTED",
  "SCALAR_FALLBACK_SINGULAR_JV",
  "NONFINITE_VALUE",
]);
export const EXP04_DE_JAC_STATUS_CODES = Object.freeze([
  "OK",
  "SCALAR_FALLBACK_SINGULAR_JV",
  "NONFINITE_VALUE",
]);

export const EXP04_DEFAULT_BUDGET = Object.freeze({
  maxSweepPoints: 10000,
  maxSamples: 20000,
  maxReplicates: 1000,
  maxWallMs: 120000,
});

export const EXP04_PARAMETER_SCHEMA = Object.freeze({
  maxIter: Object.freeze({ type: "integer", min: EXP04_MIN_MAX_ITER, max: EXP04_MAX_MAX_ITER }),
  hitTol: Object.freeze({ type: "number", min: EXP04_MIN_HIT_TOL, max: EXP04_MAX_HIT_TOL }),
});

export const EXP04_SWEEP_SCHEMA = Object.freeze({
  cPreset: Object.freeze({ type: "enum", values: EXP04_ALLOWED_PRESETS }),
  sliceZ: Object.freeze({ type: "number", min: EXP04_MIN_SLICE_Z, max: EXP04_MAX_SLICE_Z }),
});

export const EXP04_METRIC_SCHEMA = Object.freeze({
  fdJacobianVerified: Object.freeze({ type: "boolean" }),
  scalarBoundHolds: Object.freeze({ type: "boolean" }),
  columnStretchRatio: Object.freeze({ type: "number", nullable: true }),
  sigmaMax: Object.freeze({ type: "number", nullable: true }),
  sigmaMin: Object.freeze({ type: "number", nullable: true }),
  singularConditionNumber: Object.freeze({ type: "number", nullable: true }),
  scalarOverestRatio: Object.freeze({ type: "number", nullable: true }),
  refRayStatus: Object.freeze({ type: "string" }),
  refResolutionDisagrees: Object.freeze({ type: "boolean" }),
  refHit: Object.freeze({ type: "boolean" }),
  jacMarchRayStatus: Object.freeze({ type: "string" }),
  scalarMarchRayStatus: Object.freeze({ type: "string" }),
  f32MarchRayStatus: Object.freeze({ type: "string" }),
  jacDeStatus: Object.freeze({ type: "string" }),
  jacScalarFallbackCount: Object.freeze({ type: "integer" }),
  jacMarchDisagrees: Object.freeze({ type: "boolean" }),
  scalarMarchDisagrees: Object.freeze({ type: "boolean" }),
  f32MarchDisagrees: Object.freeze({ type: "boolean" }),
  f64ExecutionStatus: Object.freeze({ type: "string" }),
  f32ExecutionStatus: Object.freeze({ type: "string" }),
});

const SAMPLE_KEYS = Object.freeze([
  "sampleIndex",
  "sweepIndex",
  "sweepIndexTuple",
  "replicateIndex",
  "replicates",
  "seed",
  "cPreset",
  "sliceZ",
  "maxIter",
  "hitTol",
  "fdJacobianMaxErr",
  "fdJacobianVerified",
  "scalarBoundHolds",
  "columnStretchRatio",
  "sigmaMax",
  "sigmaMin",
  "singularConditionNumber",
  "scalarOverestRatio",
  "refRayStatus",
  "refResolutionDisagrees",
  "refHit",
  "refDist",
  "jacMarchRayStatus",
  "scalarMarchRayStatus",
  "f32MarchRayStatus",
  "jacDeStatus",
  "jacScalarFallbackCount",
  "jacMarchDist",
  "scalarMarchDist",
  "f32MarchDist",
  "jacMarchError",
  "scalarMarchError",
  "f32MarchError",
  "jacMarchDisagrees",
  "scalarMarchDisagrees",
  "f32MarchDisagrees",
  "f64ExecutionStatus",
  "f32ExecutionStatus",
]);

const SUMMARY_KEYS = Object.freeze([
  "count",
  "cPresets",
  "sliceZs",
  "cellCount",
  "referenceMethod",
  "directionalDeNote",
  "stratified",
  "pooledDescriptive",
  "invariants",
]);

export function buildDefaultExp04Recipe() {
  return {
    experimentSchemaVersion: 1,
    experimentId: EXP04_ID,
    backend: "cpu-f64",
    precision: "float64",
    seed: 20260401,
    replicates: 4,
    sweep: [
      { name: "cPreset", values: ["classic", "spiral", "dust"] },
      { name: "sliceZ", values: [-0.25, 0.25] },
    ],
    parameters: {
      maxIter: EXP04_DEFAULT_MAX_ITER,
      hitTol: EXP04_DEFAULT_HIT_TOL,
    },
    budget: Object.assign({}, EXP04_DEFAULT_BUDGET),
  };
}

function isPlainObject(x) {
  return x !== null && typeof x === "object" && !Array.isArray(x);
}

function isCanonicalNum(x, minV, maxV, scaleFactor) {
  return isCanonicalNumber(x, minV, maxV, scaleFactor);
}

export function checkVec4Dim(v, label = "vec4") {
  if (!Array.isArray(v) || v.length !== 4) {
    throw new RangeError("DIMENSION_MISMATCH: " + label + " must be a 4-component [w, x, y, z] quaternion");
  }
}

export function checkMat4Dim(M, label = "mat4") {
  if (!Array.isArray(M) || M.length !== 4 || !M.every((r) => Array.isArray(r) && r.length === 4)) {
    throw new RangeError("DIMENSION_MISMATCH: " + label + " must be a 4x4 matrix");
  }
}

/* ---------- Pure algebraic IEEE-754 ln (ZERO transcendental Math.*) ---------- */

const LN2_F64 = 0.6931471805599453;

function algLnF64(r) {
  if (typeof r !== "number" || !Number.isFinite(r) || r <= 0) return Number.NaN;
  let m = r;
  let k = 0;
  while (m >= 2) { m *= 0.5; k++; }
  while (m < 1) { m *= 2; k--; }
  const s = Math.sqrt(m);
  const u = (s - 1) / (s + 1);
  const u2 = u * u;
  let term = u;
  let sum = term;
  for (let d = 3; d <= 15; d += 2) {
    term *= u2;
    sum += term / d;
  }
  return 4 * sum + k * LN2_F64;
}

/* ---------- Quaternion & 4x4 real Jacobian L(q) + R(q) ---------- */

const BAIL_R2 = 16.0;

export function quatStepF64(q, c) {
  checkVec4Dim(q, "q");
  checkVec4Dim(c, "c");
  const w = q[0], x = q[1], y = q[2], z = q[3];
  return [
    w * w - x * x - y * y - z * z + c[0],
    2 * w * x + c[1],
    2 * w * y + c[2],
    2 * w * z + c[3],
  ];
}

export function quatDiffMatrix(q) {
  // Exact L(q) + R(q) for f(q) = q^2
  checkVec4Dim(q, "q");
  const w = 2 * q[0], x = 2 * q[1], y = 2 * q[2], z = 2 * q[3];
  return [
    [w, -x, -y, -z],
    [x, w, 0, 0],
    [y, 0, w, 0],
    [z, 0, 0, w],
  ];
}

export function mat4MulF64(A, B) {
  checkMat4Dim(A, "A");
  checkMat4Dim(B, "B");
  const C = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ];
  for (let i = 0; i < 4; i++) {
    for (let k = 0; k < 4; k++) {
      const aik = A[i][k];
      for (let j = 0; j < 4; j++) C[i][j] += aik * B[k][j];
    }
  }
  return C;
}

function mat4VecF64(M, v) {
  checkMat4Dim(M, "M");
  checkVec4Dim(v, "v");
  return [
    M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2] + M[0][3] * v[3],
    M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2] + M[1][3] * v[3],
    M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2] + M[2][3] * v[3],
    M[3][0] * v[0] + M[3][1] * v[1] + M[3][2] * v[2] + M[3][3] * v[3],
  ];
}

/* ---------- True 4x4 Singular Values via Symmetric J^T J Cyclic Jacobi (ZERO Math.sin/cos/atan) ---------- */

const JACOBI_PAIRS = Object.freeze([
  Object.freeze([0, 1]),
  Object.freeze([0, 2]),
  Object.freeze([0, 3]),
  Object.freeze([1, 2]),
  Object.freeze([1, 3]),
  Object.freeze([2, 3]),
]);

export function singularValues4x4(J) {
  checkMat4Dim(J, "J");
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      if (typeof J[i][j] !== "number" || !Number.isFinite(J[i][j])) {
        return {
          status: "NONFINITE_VALUE",
          singularValues: null,
          sigmaMax: null,
          sigmaMin: null,
          conditionNumber: null,
        };
      }
    }
  }
  // Form symmetric Gram matrix G = J^T J
  const G = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ];
  for (let i = 0; i < 4; i++) {
    for (let j = i; j < 4; j++) {
      const s = J[0][i] * J[0][j] + J[1][i] * J[1][j] + J[2][i] * J[2][j] + J[3][i] * J[3][j];
      if (!Number.isFinite(s)) {
        return {
          status: "NONFINITE_VALUE",
          singularValues: null,
          sigmaMax: null,
          sigmaMin: null,
          conditionNumber: null,
        };
      }
      G[i][j] = s;
      G[j][i] = s;
    }
  }

  // Fixed-order cyclic Jacobi sweeps using ONLY +, -, *, /, Math.sqrt
  for (let sweep = 0; sweep < 16; sweep++) {
    for (let idx = 0; idx < JACOBI_PAIRS.length; idx++) {
      const p = JACOBI_PAIRS[idx][0];
      const q = JACOBI_PAIRS[idx][1];
      const gpq = G[p][q];
      if (gpq === 0) continue;
      const gpp = G[p][p];
      const gqq = G[q][q];
      const tau = (gqq - gpp) / (2.0 * gpq);
      if (!Number.isFinite(tau)) continue;
      const root = Math.sqrt(1.0 + tau * tau);
      const t = tau >= 0 ? (1.0 / (tau + root)) : (-1.0 / (-tau + root));
      const c = 1.0 / Math.sqrt(1.0 + t * t);
      const s = t * c;
      if (!Number.isFinite(c) || !Number.isFinite(s)) {
        return {
          status: "NONFINITE_VALUE",
          singularValues: null,
          sigmaMax: null,
          sigmaMin: null,
          conditionNumber: null,
        };
      }

      // Similarity update G <- R^T G R
      const newGpp = gpp - t * gpq;
      const newGqq = gqq + t * gpq;
      G[p][p] = newGpp;
      G[q][q] = newGqq;
      G[p][q] = 0.0;
      G[q][p] = 0.0;
      for (let r = 0; r < 4; r++) {
        if (r === p || r === q) continue;
        const grp = G[r][p];
        const grq = G[r][q];
        const nrp = c * grp - s * grq;
        const nrq = s * grp + c * grq;
        if (!Number.isFinite(nrp) || !Number.isFinite(nrq)) {
          return {
            status: "NONFINITE_VALUE",
            singularValues: null,
            sigmaMax: null,
            sigmaMin: null,
            conditionNumber: null,
          };
        }
        G[r][p] = nrp;
        G[p][r] = nrp;
        G[r][q] = nrq;
        G[q][r] = nrq;
      }
    }
  }

  // B46: Check Jacobi off-diagonal convergence residual
  let maxOffDiag = 0.0;
  let diagScale = 0.0;
  for (let i = 0; i < 4; i++) {
    const dAbs = Math.abs(G[i][i]);
    if (!Number.isFinite(dAbs)) {
      return {
        status: "NONFINITE_VALUE",
        singularValues: null,
        sigmaMax: null,
        sigmaMin: null,
        conditionNumber: null,
        maxOffDiagResidual: null,
        gramResolutionFloor: null,
      };
    }
    if (dAbs > diagScale) diagScale = dAbs;
    for (let j = i + 1; j < 4; j++) {
      const oAbs = Math.abs(G[i][j]);
      if (!Number.isFinite(oAbs)) {
        return {
          status: "NONFINITE_VALUE",
          singularValues: null,
          sigmaMax: null,
          sigmaMin: null,
          conditionNumber: null,
          maxOffDiagResidual: null,
          gramResolutionFloor: null,
        };
      }
      if (oAbs > maxOffDiag) maxOffDiag = oAbs;
    }
  }
  if (diagScale > 0.0 && maxOffDiag > 1e-12 * diagScale) {
    return {
      status: "JACOBI_NOT_CONVERGED",
      singularValues: null,
      sigmaMax: null,
      sigmaMin: null,
      conditionNumber: null,
      maxOffDiagResidual: maxOffDiag,
      gramResolutionFloor: null,
    };
  }

  const sv = [0, 0, 0, 0];
  let lamMin = Number.POSITIVE_INFINITY;
  for (let i = 0; i < 4; i++) {
    const lam = G[i][i];
    if (!Number.isFinite(lam)) {
      return {
        status: "NONFINITE_VALUE",
        singularValues: null,
        sigmaMax: null,
        sigmaMin: null,
        conditionNumber: null,
        maxOffDiagResidual: maxOffDiag,
        gramResolutionFloor: null,
      };
    }
    if (lam < lamMin) lamMin = lam;
    sv[i] = lam > 0 ? Math.sqrt(lam) : 0.0;
  }
  sv.sort((a, b) => b - a);
  const sigmaMax = sv[0];
  const sigmaMin = sv[3];

  // B46: Gram-matrix J^T J Float64 resolution floor: forming G = J^T J incurs O(eps * sigma_max^2)
  // rounding error, so eigenvalues lamMin <= 16 * Number.EPSILON * sigmaMax^2 (sigma_min <= 4*sqrt(eps)*sigma_max)
  // cannot be reliably distinguished from zero or accurately inverted for conditionNumber.
  const gramResolutionFloor = 16.0 * Number.EPSILON * sigmaMax * sigmaMax;
  if (sigmaMax > 0.0 && lamMin <= gramResolutionFloor) {
    return {
      status: "SIGMA_MIN_UNRESOLVED",
      singularValues: sv,
      sigmaMax,
      sigmaMin: null,
      conditionNumber: null,
      maxOffDiagResidual: maxOffDiag,
      gramResolutionFloor,
    };
  }

  const conditionNumber = sigmaMin > 0 ? sigmaMax / sigmaMin : null;
  if (conditionNumber !== null && !Number.isFinite(conditionNumber)) {
    return {
      status: "NONFINITE_VALUE",
      singularValues: null,
      sigmaMax: null,
      sigmaMin: null,
      conditionNumber: null,
      maxOffDiagResidual: maxOffDiag,
      gramResolutionFloor,
    };
  }
  return {
    status: "OK",
    singularValues: sv,
    sigmaMax,
    sigmaMin,
    conditionNumber,
    maxOffDiagResidual: maxOffDiag,
    gramResolutionFloor,
  };
}

/* ---------- Pure Decoupled Quaternion Membership Evaluator (B37) ---------- */

export function evalQuatJuliaMembershipF64(q0, c, maxIter) {
  checkVec4Dim(q0, "q0");
  checkVec4Dim(c, "c");
  if (!q0.every(Number.isFinite) || !c.every(Number.isFinite)) {
    return { status: "NONFINITE_VALUE", escaped: false, steps: 0 };
  }
  let q = q0.slice();
  let escaped = false;
  let steps = 0;
  for (let k = 0; k < maxIter; k++) {
    const r2 = q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3];
    if (!Number.isFinite(r2)) {
      return { status: "NONFINITE_VALUE", escaped: false, steps: k };
    }
    if (r2 > BAIL_R2) {
      escaped = true;
      break;
    }
    q = quatStepF64(q, c);
    steps = k + 1;
    if (!q.every(Number.isFinite)) {
      return { status: "NONFINITE_VALUE", escaped: false, steps };
    }
  }
  const r2Final = q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3];
  if (!Number.isFinite(r2Final)) {
    return { status: "NONFINITE_VALUE", escaped: false, steps };
  }
  if (r2Final > BAIL_R2) escaped = true;
  return { status: "OK", escaped, steps };
}

/* ---------- Full 4x4 Jacobian + Directional DE Heuristic Evaluator (B39) ---------- */

export function evalQuatJuliaFullF64(q0, c, maxIter, dir4) {
  checkVec4Dim(q0, "q0");
  checkVec4Dim(c, "c");
  checkVec4Dim(dir4, "dir4");
  if (!q0.every(Number.isFinite) || !c.every(Number.isFinite) || !dir4.every(Number.isFinite)) {
    return {
      status: "NONFINITE_VALUE",
      deJacStatus: "NONFINITE_VALUE",
      escaped: false,
      steps: 0,
      deJac: Number.NaN,
      deScalar: Number.NaN,
      J: null,
      dScalar: Number.NaN,
      jvNorm: Number.NaN,
    };
  }
  const dirNorm2 = dir4[0] * dir4[0] + dir4[1] * dir4[1] + dir4[2] * dir4[2] + dir4[3] * dir4[3];
  if (!Number.isFinite(dirNorm2) || dirNorm2 <= 0) {
    return {
      status: "NONFINITE_VALUE",
      deJacStatus: "NONFINITE_VALUE",
      escaped: false,
      steps: 0,
      deJac: Number.NaN,
      deScalar: Number.NaN,
      J: null,
      dScalar: Number.NaN,
      jvNorm: Number.NaN,
    };
  }
  let q = q0.slice();
  let J = [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
  ];
  let dScalar = 1.0;
  let escaped = false;
  let steps = 0;
  for (let k = 0; k < maxIter; k++) {
    const r2 = q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3];
    if (!Number.isFinite(r2)) {
      return { status: "NONFINITE_VALUE", deJacStatus: "NONFINITE_VALUE", escaped: false, steps: k, deJac: Number.NaN, deScalar: Number.NaN, J: null, dScalar: Number.NaN, jvNorm: Number.NaN };
    }
    if (r2 > BAIL_R2) { escaped = true; break; }
    const D = quatDiffMatrix(q);
    J = mat4MulF64(D, J);
    dScalar = 2.0 * Math.sqrt(r2) * dScalar;
    q = quatStepF64(q, c);
    steps = k + 1;
    if (!q.every(Number.isFinite) || !Number.isFinite(dScalar) || !J.every((row) => row.every(Number.isFinite))) {
      return { status: "NONFINITE_VALUE", deJacStatus: "NONFINITE_VALUE", escaped: false, steps, deJac: Number.NaN, deScalar: Number.NaN, J: null, dScalar: Number.NaN, jvNorm: Number.NaN };
    }
  }
  const r2Final = q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3];
  if (!Number.isFinite(r2Final)) {
    return { status: "NONFINITE_VALUE", deJacStatus: "NONFINITE_VALUE", escaped, steps, deJac: Number.NaN, deScalar: Number.NaN, J, dScalar, jvNorm: Number.NaN };
  }
  if (r2Final > BAIL_R2) escaped = true;
  const r = Math.sqrt(r2Final);
  if (!escaped) {
    return { status: "OK", deJacStatus: "OK", escaped: false, steps, deJac: 0.0, deScalar: 0.0, J, dScalar, jvNorm: 0.0, qFinal: q };
  }
  const lnr = algLnF64(r);
  const deScalar = dScalar > 0 ? (0.5 * r * lnr) / dScalar : Number.NaN;
  const jv = mat4VecF64(J, dir4);
  if (!jv.every(Number.isFinite)) {
    return { status: "NONFINITE_VALUE", deJacStatus: "NONFINITE_VALUE", escaped, steps, deJac: Number.NaN, deScalar: Number.NaN, J, dScalar, jvNorm: Number.NaN, qFinal: q };
  }
  const jvNorm2 = jv[0] * jv[0] + jv[1] * jv[1] + jv[2] * jv[2] + jv[3] * jv[3];
  if (!Number.isFinite(jvNorm2)) {
    return { status: "NONFINITE_VALUE", deJacStatus: "NONFINITE_VALUE", escaped, steps, deJac: Number.NaN, deScalar: Number.NaN, J, dScalar, jvNorm: Number.NaN, qFinal: q };
  }
  const jvNorm = Math.sqrt(jvNorm2);
  if (!Number.isFinite(jvNorm) || !Number.isFinite(deScalar)) {
    return { status: "NONFINITE_VALUE", deJacStatus: "NONFINITE_VALUE", escaped, steps, deJac: Number.NaN, deScalar: Number.NaN, J, dScalar, jvNorm, qFinal: q };
  }
  // Directional Jacobian DE is a heuristic (not guaranteed conservative); expose scalar fallback explicitly
  if (jvNorm <= 0) {
    return {
      status: "OK",
      deJacStatus: "SCALAR_FALLBACK_SINGULAR_JV",
      escaped: true,
      steps,
      deJac: deScalar,
      deScalar,
      J,
      dScalar,
      jvNorm: 0.0,
      qFinal: q,
    };
  }
  const deJac = (0.5 * r * lnr) / jvNorm;
  if (!Number.isFinite(deJac)) {
    return { status: "NONFINITE_VALUE", deJacStatus: "NONFINITE_VALUE", escaped, steps, deJac: Number.NaN, deScalar: Number.NaN, J, dScalar, jvNorm, qFinal: q };
  }
  return { status: "OK", deJacStatus: "OK", escaped: true, steps, deJac, deScalar, J, dScalar, jvNorm, qFinal: q };
}

export function evalQuatJuliaScalarF32(q0, c, maxIter) {
  checkVec4Dim(q0, "q0");
  checkVec4Dim(c, "c");
  let w = Math.fround(q0[0]), x = Math.fround(q0[1]), y = Math.fround(q0[2]), z = Math.fround(q0[3]);
  const cw = Math.fround(c[0]), cx = Math.fround(c[1]), cy = Math.fround(c[2]), cz = Math.fround(c[3]);
  if (!Number.isFinite(w) || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
    return { status: "NONFINITE_VALUE", escaped: false, de: Number.NaN };
  }
  let d = Math.fround(1.0);
  let escaped = false;
  for (let k = 0; k < maxIter; k++) {
    const r2 = Math.fround(Math.fround(Math.fround(w * w) + Math.fround(x * x)) + Math.fround(Math.fround(y * y) + Math.fround(z * z)));
    if (!Number.isFinite(r2)) return { status: "NONFINITE_VALUE", escaped: false, de: Number.NaN };
    if (r2 > BAIL_R2) { escaped = true; break; }
    d = Math.fround(Math.fround(2.0 * Math.fround(Math.sqrt(r2))) * d);
    const nw = Math.fround(Math.fround(Math.fround(Math.fround(w * w) - Math.fround(x * x)) - Math.fround(Math.fround(y * y) + Math.fround(z * z))) + cw);
    const nx = Math.fround(Math.fround(2.0 * Math.fround(w * x)) + cx);
    const ny = Math.fround(Math.fround(2.0 * Math.fround(w * y)) + cy);
    const nz = Math.fround(Math.fround(2.0 * Math.fround(w * z)) + cz);
    if (!Number.isFinite(nw) || !Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz) || !Number.isFinite(d)) {
      return { status: "NONFINITE_VALUE", escaped: false, de: Number.NaN };
    }
    w = nw; x = nx; y = ny; z = nz;
  }
  const r2 = Math.fround(Math.fround(Math.fround(w * w) + Math.fround(x * x)) + Math.fround(Math.fround(y * y) + Math.fround(z * z)));
  if (!Number.isFinite(r2)) return { status: "NONFINITE_VALUE", escaped, de: Number.NaN };
  if (r2 > BAIL_R2) escaped = true;
  if (!escaped) return { status: "OK", escaped: false, de: 0.0 };
  const r = Math.fround(Math.sqrt(r2));
  const de = d > 0 ? Math.fround(Math.fround(0.5 * Math.fround(r * Math.fround(algLnF64(r)))) / d) : Number.NaN;
  if (!Number.isFinite(de)) return { status: "NONFINITE_VALUE", escaped, de: Number.NaN };
  return { status: "OK", escaped: true, de };
}

/* ---------- Independent Finite-Difference 4x4 Jacobian Verification + SVD (B39) ---------- */

export function finiteDiffJacobianCheck(q0, c, steps) {
  checkVec4Dim(q0, "q0");
  checkVec4Dim(c, "c");
  const failResult = {
    status: "NONFINITE_VALUE",
    maxErr: Number.NaN,
    verified: false,
    columnStretchRatio: null,
    singularValues: null,
    sigmaMax: null,
    sigmaMin: null,
    singularConditionNumber: null,
    scalarOverestRatio: null,
    scalarBoundHolds: false,
  };
  if (!q0.every(Number.isFinite) || !c.every(Number.isFinite)) return failResult;
  const h = 1e-6;
  function iterN(p) {
    let cur = p.slice();
    for (let k = 0; k < steps; k++) cur = quatStepF64(cur, c);
    return cur;
  }
  // Analytic J at exact depth steps
  let q = q0.slice();
  let J = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  let dScalar = 1.0;
  for (let k = 0; k < steps; k++) {
    const r2 = q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3];
    if (!Number.isFinite(r2)) return failResult;
    J = mat4MulF64(quatDiffMatrix(q), J);
    dScalar = 2.0 * Math.sqrt(r2) * dScalar;
    q = quatStepF64(q, c);
    if (!q.every(Number.isFinite) || !Number.isFinite(dScalar) || !J.every((row) => row.every(Number.isFinite))) {
      return failResult;
    }
  }
  let maxErr = 0;
  for (let col = 0; col < 4; col++) {
    const qp = q0.slice(); qp[col] += h;
    const qm = q0.slice(); qm[col] -= h;
    const fp = iterN(qp);
    const fm = iterN(qm);
    for (let row = 0; row < 4; row++) {
      const fd = (fp[row] - fm[row]) / (2 * h);
      const err = Math.abs(fd - J[row][col]);
      if (!Number.isFinite(err)) return failResult;
      if (err > maxErr) maxErr = err;
    }
  }
  // Compute column stretch ratio (renamed from anisotropyRatio)
  let minColNorm = Number.POSITIVE_INFINITY;
  let maxColNorm = 0;
  for (let col = 0; col < 4; col++) {
    const norm2 = J[0][col] * J[0][col] + J[1][col] * J[1][col] + J[2][col] * J[2][col] + J[3][col] * J[3][col];
    if (!Number.isFinite(norm2)) return failResult;
    const norm = Math.sqrt(norm2);
    if (!Number.isFinite(norm)) return failResult;
    if (norm < minColNorm) minColNorm = norm;
    if (norm > maxColNorm) maxColNorm = norm;
  }
  const columnStretchRatio = minColNorm > 0 ? maxColNorm / minColNorm : null;

  // Compute true 4x4 singular values via symmetric J^T J cyclic Jacobi (B39, B46)
  const svd = singularValues4x4(J);
  if (svd.status !== "OK" && svd.status !== "SIGMA_MIN_UNRESOLVED") return failResult;
  const sigmaMax = svd.sigmaMax;
  const sigmaMin = svd.sigmaMin;
  const singularConditionNumber = svd.conditionNumber;
  const scalarOverestRatio = sigmaMax > 0 ? dScalar / sigmaMax : null;
  const scalarBoundHolds = sigmaMax <= dScalar * (1.0 + 1e-11);
  return {
    status: "OK",
    maxErr,
    verified: maxErr <= 1e-4 * (1.0 + sigmaMax),
    columnStretchRatio,
    singularValues: svd.singularValues,
    sigmaMax,
    sigmaMin,
    singularConditionNumber,
    scalarOverestRatio,
    scalarBoundHolds,
  };
}

/* ---------- Refined Float64 Finite-Iteration Ray Comparison (Decoupled, h and h/2) ---------- */

const RAY_MAX_T = 6.0;
const RAY_SCAN_STEPS = 400;
const RAY_BISECT_STEPS = 24;
const MARCH_MAX_STEPS = 80;
const MARCH_HIT_EPS = 0.001;

function raySubdivisionSinglePass4D(orig, dir, c, refMaxIter, scanSteps) {
  if (!orig.every(Number.isFinite) || !dir.every(Number.isFinite) || !c.every(Number.isFinite)) {
    return { rayStatus: "NONFINITE", hit: false, dist: null, status: "NONFINITE_VALUE" };
  }
  // Explicitly classify ray origin t = 0 using decoupled pure quaternion membership
  const ev0 = evalQuatJuliaMembershipF64(orig, c, refMaxIter);
  if (ev0.status !== "OK") {
    return { rayStatus: "NONFINITE", hit: false, dist: null, status: "NONFINITE_VALUE" };
  }
  if (!ev0.escaped) {
    return { rayStatus: "HIT", hit: true, dist: 0.0, status: "OK" };
  }
  const dt = RAY_MAX_T / scanSteps;
  let prevT = 0.0;
  for (let i = 1; i <= scanSteps; i++) {
    const t = i * dt;
    const pt = [orig[0] + t * dir[0], orig[1] + t * dir[1], orig[2] + t * dir[2], orig[3] + t * dir[3]];
    const ev = evalQuatJuliaMembershipF64(pt, c, refMaxIter);
    if (ev.status !== "OK") {
      return { rayStatus: "NONFINITE", hit: false, dist: null, status: "NONFINITE_VALUE" };
    }
    if (!ev.escaped) {
      let lo = prevT, hi = t;
      for (let b = 0; b < RAY_BISECT_STEPS; b++) {
        const mid = 0.5 * (lo + hi);
        const mp = [orig[0] + mid * dir[0], orig[1] + mid * dir[1], orig[2] + mid * dir[2], orig[3] + mid * dir[3]];
        const mev = evalQuatJuliaMembershipF64(mp, c, refMaxIter);
        if (mev.status !== "OK") {
          return { rayStatus: "NONFINITE", hit: false, dist: null, status: "NONFINITE_VALUE" };
        }
        if (mev.escaped) lo = mid; else hi = mid;
      }
      return { rayStatus: "HIT", hit: true, dist: 0.5 * (lo + hi), status: "OK" };
    }
    prevT = t;
  }
  return { rayStatus: "NO_HIT_DETECTED", hit: false, dist: null, status: "OK" };
}

export function raySubdivisionRef4D(orig, dir, c, refMaxIter, scanSteps = RAY_SCAN_STEPS) {
  checkVec4Dim(orig, "orig");
  checkVec4Dim(dir, "dir");
  checkVec4Dim(c, "c");
  const coarse = raySubdivisionSinglePass4D(orig, dir, c, refMaxIter, scanSteps);
  const fine = raySubdivisionSinglePass4D(orig, dir, c, refMaxIter, scanSteps * 2);
  if (coarse.rayStatus === "NONFINITE" || fine.rayStatus === "NONFINITE") {
    return {
      rayStatus: "NONFINITE",
      hit: false,
      dist: null,
      status: "NONFINITE_VALUE",
      coarseRayStatus: coarse.rayStatus,
      fineRayStatus: fine.rayStatus,
      resolutionDisagrees: false,
    };
  }
  const dtCoarse = RAY_MAX_T / scanSteps;
  const distDisagrees = coarse.rayStatus === "HIT" && fine.rayStatus === "HIT" && Math.abs(coarse.dist - fine.dist) > dtCoarse;
  if (coarse.rayStatus !== fine.rayStatus || distDisagrees) {
    return {
      rayStatus: "UNRESOLVED",
      hit: false,
      dist: null,
      status: "OK",
      coarseRayStatus: coarse.rayStatus,
      fineRayStatus: fine.rayStatus,
      resolutionDisagrees: true,
    };
  }
  return {
    rayStatus: fine.rayStatus,
    hit: fine.hit,
    dist: fine.dist,
    status: "OK",
    coarseRayStatus: coarse.rayStatus,
    fineRayStatus: fine.rayStatus,
    resolutionDisagrees: false,
  };
}

export function marchQuatRay(orig, dir, c, maxIter, mode, maxSteps = MARCH_MAX_STEPS) {
  checkVec4Dim(orig, "orig");
  checkVec4Dim(dir, "dir");
  checkVec4Dim(c, "c");
  if (!orig.every(Number.isFinite) || !dir.every(Number.isFinite) || !c.every(Number.isFinite)) {
    return { rayStatus: "NONFINITE", status: "NONFINITE_VALUE", deJacStatus: "NONFINITE_VALUE", scalarFallbackCount: 0, hit: false, dist: null, steps: 0 };
  }
  let t = 0.0;
  let scalarFallbackCount = 0;
  let deJacStatus = "OK";
  for (let step = 0; step < maxSteps; step++) {
    const pt = [orig[0] + t * dir[0], orig[1] + t * dir[1], orig[2] + t * dir[2], orig[3] + t * dir[3]];
    let de, escaped, status;
    if (mode === "f32") {
      const ev = evalQuatJuliaScalarF32(pt, c, maxIter);
      status = ev.status; escaped = ev.escaped; de = ev.de;
    } else {
      const ev = evalQuatJuliaFullF64(pt, c, maxIter, dir);
      status = ev.status; escaped = ev.escaped;
      if (mode === "jac" && ev.deJacStatus === "SCALAR_FALLBACK_SINGULAR_JV") {
        scalarFallbackCount++;
        deJacStatus = "SCALAR_FALLBACK_SINGULAR_JV";
      }
      de = mode === "jac" ? ev.deJac : ev.deScalar;
    }
    if (status !== "OK") {
      return { rayStatus: "NONFINITE", status: "NONFINITE_VALUE", deJacStatus: "NONFINITE_VALUE", scalarFallbackCount, hit: false, dist: null, steps: step };
    }
    if (!escaped || de <= MARCH_HIT_EPS) {
      return { rayStatus: "HIT", status: "OK", deJacStatus, scalarFallbackCount, hit: true, dist: t, steps: step + 1 };
    }
    t += de;
    if (!Number.isFinite(t)) {
      return { rayStatus: "NONFINITE", status: "NONFINITE_VALUE", deJacStatus: "NONFINITE_VALUE", scalarFallbackCount, hit: false, dist: null, steps: step };
    }
    if (t > RAY_MAX_T) {
      return { rayStatus: "NO_HIT_DETECTED", status: "OK", deJacStatus, scalarFallbackCount, hit: false, dist: null, steps: step + 1 };
    }
  }
  return { rayStatus: "STEP_BUDGET_EXHAUSTED", status: "STEP_BUDGET_EXHAUSTED", deJacStatus, scalarFallbackCount, hit: false, dist: null, steps: maxSteps };
}

/* ---------- Validation & workload ---------- */

export function validateExp04Params(params, path, report) {
  let n = 0;
  if (!isPlainObject(params)) return 0;
  if (params.hitTol !== undefined && !isCanonicalNum(params.hitTol, EXP04_MIN_HIT_TOL, EXP04_MAX_HIT_TOL, 1e6)) {
    n++;
    report(path + ".hitTol", "INVALID_PARAMETER",
      "hitTol must be a canonical 6-decimal number in [0.0001, 0.1]");
  }
  return n;
}

export function validateExp04Sweep(sweep, path, report) {
  let n = 0;
  const fail = (p, code, msg) => { n++; report(p, code, msg); };
  if (!Array.isArray(sweep)) {
    fail(path, "NOT_ARRAY", "sweep must be an array");
    return n;
  }
  const seen = new Set();
  for (let i = 0; i < sweep.length; i++) {
    const ax = sweep[i];
    if (!isPlainObject(ax) || typeof ax.name !== "string") continue;
    if (ax.name !== "cPreset" && ax.name !== "sliceZ") {
      fail(path + "[" + i + "].name", "UNKNOWN_SWEEP_AXIS",
        "EXP-04-001 allows only cPreset and sliceZ sweep axes");
      continue;
    }
    if (seen.has(ax.name)) {
      fail(path + "[" + i + "].name", "DUPLICATE_SWEEP_AXIS", "duplicate sweep axis " + ax.name);
      continue;
    }
    seen.add(ax.name);
    if (!Array.isArray(ax.values) || ax.values.length === 0) continue;
    for (let j = 0; j < ax.values.length; j++) {
      const val = ax.values[j];
      if (ax.name === "cPreset") {
        if (typeof val !== "string" || !EXP04_ALLOWED_PRESETS.includes(val)) {
          fail(path + "[" + i + "].values[" + j + "]", "INVALID_SWEEP_VALUE",
            "cPreset must be one of " + EXP04_ALLOWED_PRESETS.join(", "));
        }
      } else if (ax.name === "sliceZ") {
        if (!isCanonicalNum(val, EXP04_MIN_SLICE_Z, EXP04_MAX_SLICE_Z, 100)) {
          fail(path + "[" + i + "].values[" + j + "]", "INVALID_SWEEP_VALUE",
            "sliceZ must be a canonical 2-decimal number in [-0.5, 0.5]");
        }
      }
    }
  }
  return n;
}

export function estimateExp04Workload(recipe) {
  const sweep = Array.isArray(recipe && recipe.sweep) ? recipe.sweep : [];
  let sweepPoints = 1;
  for (let i = 0; i < sweep.length; i++) {
    const ax = sweep[i];
    if (ax && Array.isArray(ax.values) && ax.values.length > 0) sweepPoints *= ax.values.length;
  }
  const replicates = (recipe && Number.isSafeInteger(recipe.replicates) && recipe.replicates > 0)
    ? recipe.replicates : 1;
  const maxIter = (recipe && recipe.parameters && recipe.parameters.maxIter) || EXP04_DEFAULT_MAX_ITER;
  const samples = sweepPoints * replicates;
  return {
    sweepPoints,
    replicates,
    samples,
    estimatedBytes: samples * 1024,
    estimatedWorkUnits: samples * maxIter * 1400,
  };
}

/* ---------- Sample execution ---------- */

export function executeExp04Sample(ctx) {
  const { recipe, point, replicateIndex, sampleIndex, replicates, sampleSeed } = ctx;
  const prng = createPrng(sampleSeed);
  const cPreset = point.values.cPreset !== undefined ? point.values.cPreset : "classic";
  const sliceZ = point.values.sliceZ !== undefined ? point.values.sliceZ : 0.0;
  const c = EXP04_C_PRESETS[cPreset];
  const params = (recipe && recipe.parameters) || {};
  const maxIter = params.maxIter !== undefined ? params.maxIter : EXP04_DEFAULT_MAX_ITER;
  const hitTol = params.hitTol !== undefined ? params.hitTol : EXP04_DEFAULT_HIT_TOL;

  // Seeded probe point near the Julia boundary for exact 4x4 Jacobian vs finite-difference + SVD check
  const probe = [
    (prng.nextInt(121) - 60) / 100,
    (prng.nextInt(121) - 60) / 100,
    (prng.nextInt(121) - 60) / 100,
    sliceZ,
  ];
  const fdCheck = finiteDiffJacobianCheck(probe, c, 5);

  // Seeded 3D ray inside the 4D slice w,x,y with z = sliceZ
  const ow = (prng.nextInt(201) - 100) / 100;
  const ox = (prng.nextInt(201) - 100) / 100;
  const oy = (prng.nextInt(201) - 100) / 100;
  const oNorm = Math.sqrt(ow * ow + ox * ox + oy * oy) || 1.0;
  const orig = [3.0 * ow / oNorm, 3.0 * ox / oNorm, 3.0 * oy / oNorm, sliceZ];

  const tw = (prng.nextInt(61) - 30) / 100;
  const tx = (prng.nextInt(61) - 30) / 100;
  const ty = (prng.nextInt(61) - 30) / 100;
  const dw = tw - orig[0], dx = tx - orig[1], dy = ty - orig[2];
  const dNorm = Math.sqrt(dw * dw + dx * dx + dy * dy);
  if (!Number.isFinite(dNorm) || dNorm <= 1e-12) throw new Error("EXP04_DEGENERATE_RAY_DIR");
  const dir = [dw / dNorm, dx / dNorm, dy / dNorm, 0.0];

  const ref = raySubdivisionRef4D(orig, dir, c, maxIter + 8);
  const jacM = marchQuatRay(orig, dir, c, maxIter, "jac");
  const scaM = marchQuatRay(orig, dir, c, maxIter, "scalar");
  const f32M = marchQuatRay(orig, dir, c, maxIter, "f32");

  function evalM(m) {
    if (ref.rayStatus === "NONFINITE" || ref.rayStatus === "UNRESOLVED") {
      return { dist: m.dist, err: null, disagrees: null };
    }
    if (m.rayStatus === "NONFINITE" || m.rayStatus === "STEP_BUDGET_EXHAUSTED") {
      return { dist: null, err: null, disagrees: null };
    }
    if (ref.rayStatus !== m.rayStatus) {
      return { dist: m.dist, err: null, disagrees: true };
    }
    if (ref.rayStatus === "NO_HIT_DETECTED") {
      return { dist: null, err: 0.0, disagrees: false };
    }
    const err = Math.abs(m.dist - ref.dist);
    return { dist: m.dist, err, disagrees: err > hitTol };
  }

  const jacE = evalM(jacM);
  const scaE = evalM(scaM);
  const f32E = evalM(f32M);

  const f64ExecutionStatus = (
    ref.status === "NONFINITE_VALUE" ||
    jacM.status === "NONFINITE_VALUE" ||
    scaM.status === "NONFINITE_VALUE" ||
    fdCheck.status !== "OK" ||
    !Number.isFinite(fdCheck.maxErr)
  )
    ? "NONFINITE_VALUE"
    : (jacM.status === "STEP_BUDGET_EXHAUSTED" || scaM.status === "STEP_BUDGET_EXHAUSTED")
      ? "STEP_BUDGET_EXHAUSTED"
      : (jacM.deJacStatus === "SCALAR_FALLBACK_SINGULAR_JV")
        ? "SCALAR_FALLBACK_SINGULAR_JV"
        : "OK";
  const f32ExecutionStatus = f32M.status;

  return {
    sampleIndex,
    sweepIndex: point.sweepIndex,
    sweepIndexTuple: point.indexTuple.slice(),
    replicateIndex,
    replicates,
    seed: sampleSeed,
    cPreset,
    sliceZ,
    maxIter,
    hitTol,
    fdJacobianMaxErr: Number.isFinite(fdCheck.maxErr) ? fdCheck.maxErr : null,
    fdJacobianVerified: fdCheck.verified,
    scalarBoundHolds: fdCheck.scalarBoundHolds,
    columnStretchRatio: fdCheck.columnStretchRatio,
    sigmaMax: fdCheck.sigmaMax,
    sigmaMin: fdCheck.sigmaMin,
    singularConditionNumber: fdCheck.singularConditionNumber,
    scalarOverestRatio: fdCheck.scalarOverestRatio,
    refRayStatus: ref.rayStatus,
    refResolutionDisagrees: ref.resolutionDisagrees,
    refHit: ref.rayStatus === "HIT",
    refDist: ref.dist,
    jacMarchRayStatus: jacM.rayStatus,
    scalarMarchRayStatus: scaM.rayStatus,
    f32MarchRayStatus: f32M.rayStatus,
    jacDeStatus: jacM.deJacStatus,
    jacScalarFallbackCount: jacM.scalarFallbackCount,
    jacMarchDist: jacE.dist,
    scalarMarchDist: scaE.dist,
    f32MarchDist: f32E.dist,
    jacMarchError: jacE.err,
    scalarMarchError: scaE.err,
    f32MarchError: f32E.err,
    jacMarchDisagrees: jacE.disagrees,
    scalarMarchDisagrees: scaE.disagrees,
    f32MarchDisagrees: f32E.disagrees,
    f64ExecutionStatus,
    f32ExecutionStatus,
  };
}

/* ---------- Summary & status ---------- */

export function rateWilsonBlock(rows, field) {
  let count = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row || !Object.hasOwn(row, field) || typeof row[field] !== "boolean") {
      throw new TypeError("Invalid Bernoulli metric: " + field);
    }
    if (row[field]) count++;
  }
  const n = rows.length;
  const w = wilsonInterval(count, n);
  return { count, rate: n > 0 ? count / n : 0, wilson95: { low: w.low, high: w.high } };
}

function finiteDistBlock(values) {
  const finite = values.filter((v) => typeof v === "number" && Number.isFinite(v));
  if (finite.length === 0) {
    return { finiteCount: 0, mean: null, sampleStd: null, min: null, median: null, max: null };
  }
  const w = welfordSummary(finite);
  return {
    finiteCount: finite.length,
    mean: w.ok === false ? null : w.mean,
    sampleStd: w.sampleStd === undefined ? null : w.sampleStd,
    min: w.ok === false ? null : w.min,
    median: quantileR7(finite, 0.5).value,
    max: w.ok === false ? null : w.max,
  };
}

export function methodComparisonBlock(rows, statusField, disagreeField) {
  let referenceUnresolved = 0;
  let methodFailed = 0;
  let eligibleComparison = 0;
  let disagreementAmongEligible = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row || !Object.hasOwn(row, disagreeField) || !Object.hasOwn(row, statusField) || !Object.hasOwn(row, "refRayStatus")) {
      throw new TypeError("Invalid comparison metric fields: " + disagreeField);
    }
    const v = row[disagreeField];
    if (v !== null && typeof v !== "boolean") {
      throw new TypeError("Invalid nullable comparison metric: " + disagreeField);
    }
    if (row.refRayStatus === "UNRESOLVED" || row.refRayStatus === "NONFINITE") {
      if (v !== null) throw new TypeError("Unresolved reference must emit null comparison for " + disagreeField);
      referenceUnresolved++;
    } else if (row[statusField] === "STEP_BUDGET_EXHAUSTED" || row[statusField] === "NONFINITE") {
      if (v !== null) throw new TypeError("Failed method must emit null comparison for " + disagreeField);
      methodFailed++;
    } else {
      if (typeof v !== "boolean") throw new TypeError("Eligible comparison must be boolean for " + disagreeField);
      eligibleComparison++;
      if (v) disagreementAmongEligible++;
    }
  }
  if (eligibleComparison === 0) {
    return {
      total: rows.length,
      referenceUnresolved,
      methodFailed,
      eligibleComparison: 0,
      disagreementAmongEligible: 0,
      count: 0,
      rate: null,
      wilson95: { low: null, high: null },
      estimateAvailable: false,
    };
  }
  const w = wilsonInterval(disagreementAmongEligible, eligibleComparison);
  return {
    total: rows.length,
    referenceUnresolved,
    methodFailed,
    eligibleComparison,
    disagreementAmongEligible,
    count: disagreementAmongEligible,
    rate: disagreementAmongEligible / eligibleComparison,
    wilson95: { low: w.low, high: w.high },
    estimateAvailable: true,
  };
}

function pairedDiscordanceBlock(rows, keyA, keyB) {
  let n00 = 0, n01 = 0, n10 = 0, n11 = 0;
  let eligibleCount = 0;
  let excludedRefUnresolved = 0;
  let excludedMethodFailed = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.refRayStatus === "UNRESOLVED" || row.refRayStatus === "NONFINITE") {
      excludedRefUnresolved++;
      continue;
    }
    if (typeof row[keyA] !== "boolean" || typeof row[keyB] !== "boolean") {
      excludedMethodFailed++;
      continue;
    }
    eligibleCount++;
    const a = row[keyA] ? 1 : 0;
    const b = row[keyB] ? 1 : 0;
    if (a === 0 && b === 0) n00++;
    else if (a === 0 && b === 1) n01++;
    else if (a === 1 && b === 0) n10++;
    else n11++;
  }
  const excludedCount = excludedRefUnresolved + excludedMethodFailed;
  const discordantCount = n01 + n10;
  return {
    total: rows.length,
    eligibleCount,
    excludedCount,
    excludedRefUnresolved,
    excludedMethodFailed,
    n00, n01, n10, n11,
    discordantCount,
    discordanceRate: eligibleCount > 0 ? discordantCount / eligibleCount : null,
    pairedRateDiff: eligibleCount > 0 ? (n10 - n01) / eligibleCount : null,
    estimateAvailable: eligibleCount > 0,
  };
}

export function summarizeExp04(samples, _recipe) {
  const groups = new Map();
  const presetSet = new Set();
  const sliceSet = new Set();

  let allFdJacobianVerified = true;
  let allScalarBoundsHold = true;
  let allF64Finite = true;
  let refHitCount = 0;
  let refUnresolvedCount = 0;
  let jacEligibleCount = 0;
  let jacMethodFailedCount = 0;
  let jacMarchDisagreeCount = 0;
  let scalarEligibleCount = 0;
  let scalarMethodFailedCount = 0;
  let scalarMarchDisagreeCount = 0;
  let f32EligibleCount = 0;
  let f32MethodFailedCount = 0;
  let f32MarchDisagreeCount = 0;
  let jacScalarFallbackTotal = 0;
  let jacBudgetExhaustedCount = 0;
  let scalarBudgetExhaustedCount = 0;
  let f32BudgetExhaustedCount = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    presetSet.add(s.cPreset);
    sliceSet.add(s.sliceZ);
    if (!s.fdJacobianVerified) allFdJacobianVerified = false;
    if (!s.scalarBoundHolds) allScalarBoundsHold = false;
    if (s.f64ExecutionStatus === "NONFINITE_VALUE") allF64Finite = false;
    if (s.refHit) refHitCount++;
    const refUnres = s.refRayStatus === "UNRESOLVED" || s.refRayStatus === "NONFINITE";
    if (refUnres) refUnresolvedCount++;
    if (!refUnres) {
      if (s.jacMarchRayStatus === "STEP_BUDGET_EXHAUSTED" || s.jacMarchRayStatus === "NONFINITE") jacMethodFailedCount++;
      else { jacEligibleCount++; if (s.jacMarchDisagrees === true) jacMarchDisagreeCount++; }
      if (s.scalarMarchRayStatus === "STEP_BUDGET_EXHAUSTED" || s.scalarMarchRayStatus === "NONFINITE") scalarMethodFailedCount++;
      else { scalarEligibleCount++; if (s.scalarMarchDisagrees === true) scalarMarchDisagreeCount++; }
      if (s.f32MarchRayStatus === "STEP_BUDGET_EXHAUSTED" || s.f32MarchRayStatus === "NONFINITE") f32MethodFailedCount++;
      else { f32EligibleCount++; if (s.f32MarchDisagrees === true) f32MarchDisagreeCount++; }
    }
    jacScalarFallbackTotal += (s.jacScalarFallbackCount || 0);
    if (s.jacMarchRayStatus === "STEP_BUDGET_EXHAUSTED") jacBudgetExhaustedCount++;
    if (s.scalarMarchRayStatus === "STEP_BUDGET_EXHAUSTED") scalarBudgetExhaustedCount++;
    if (s.f32MarchRayStatus === "STEP_BUDGET_EXHAUSTED") f32BudgetExhaustedCount++;

    const key = "cPreset=" + s.cPreset + "|sliceZ=" + s.sliceZ;
    let bucket = groups.get(key);
    if (!bucket) {
      bucket = { key, cPreset: s.cPreset, sliceZ: s.sliceZ, rows: [] };
      groups.set(key, bucket);
    }
    bucket.rows.push(s);
  }

  const ordered = Array.from(groups.values()).sort((a, b) =>
    a.cPreset !== b.cPreset ? (a.cPreset < b.cPreset ? -1 : 1) : a.sliceZ - b.sliceZ
  );

  const stratified = ordered.map((g) => ({
    key: g.key,
    cPreset: g.cPreset,
    sliceZ: g.sliceZ,
    n: g.rows.length,
    refHit: rateWilsonBlock(g.rows, "refHit"),
    refResolutionDisagrees: rateWilsonBlock(g.rows, "refResolutionDisagrees"),
    jacMarchDisagrees: methodComparisonBlock(g.rows, "jacMarchRayStatus", "jacMarchDisagrees"),
    scalarMarchDisagrees: methodComparisonBlock(g.rows, "scalarMarchRayStatus", "scalarMarchDisagrees"),
    f32MarchDisagrees: methodComparisonBlock(g.rows, "f32MarchRayStatus", "f32MarchDisagrees"),
    columnStretchRatio: finiteDistBlock(g.rows.map((r) => r.columnStretchRatio)),
    singularConditionNumber: finiteDistBlock(g.rows.map((r) => r.singularConditionNumber)),
    scalarOverestRatio: finiteDistBlock(g.rows.map((r) => r.scalarOverestRatio)),
    jacMarchError: finiteDistBlock(g.rows.map((r) => r.jacMarchError)),
    scalarMarchError: finiteDistBlock(g.rows.map((r) => r.scalarMarchError)),
    pairedDiscordance: {
      jacVsScalar: pairedDiscordanceBlock(g.rows, "jacMarchDisagrees", "scalarMarchDisagrees"),
      scalarF64VsF32: pairedDiscordanceBlock(g.rows, "scalarMarchDisagrees", "f32MarchDisagrees"),
    },
  }));

  return {
    count: samples.length,
    cPresets: Array.from(presetSet).sort(),
    sliceZs: Array.from(sliceSet).sort((a, b) => a - b),
    cellCount: stratified.length,
    referenceMethod: "refined Float64 finite-iteration ray comparison (decoupled pure quaternion membership, dual-resolution h and h/2)",
    directionalDeNote: "Directional Jacobian DE (0.5 * r * ln(r) / ||J v||) is a heuristic (not guaranteed conservative); scalar fallback on ||J v|| = 0 is surfaced explicitly via jacDeStatus.",
    stratified,
    pooledDescriptive: {
      note: "Descriptive pooled counts across heterogeneous (cPreset, sliceZ) cells; use stratified[].* wilson95 for per-cell inference.",
      refHitCount,
      refUnresolvedCount,
      jacEligibleCount,
      jacMethodFailedCount,
      jacMarchDisagreeCount,
      scalarEligibleCount,
      scalarMethodFailedCount,
      scalarMarchDisagreeCount,
      f32EligibleCount,
      f32MethodFailedCount,
      f32MarchDisagreeCount,
      jacScalarFallbackTotal,
      jacBudgetExhaustedCount,
      scalarBudgetExhaustedCount,
      f32BudgetExhaustedCount,
    },
    invariants: {
      allFdJacobianVerified,
      allScalarBoundsHold,
      allF64Finite,
    },
  };
}

export function evaluateExp04Status(summary) {
  if (!summary || summary.count === 0) {
    return { status: "INCOMPLETE", errors: ["EXP-04-001 computed zero samples"], warnings: [] };
  }
  const inv = summary.invariants;
  if (!inv || !inv.allFdJacobianVerified || !inv.allScalarBoundsHold || !inv.allF64Finite) {
    return { status: "FAIL", errors: ["EXP-04-001 Quaternion Julia Jacobian invariants failed"], warnings: [] };
  }
  return { status: "PASS", errors: [], warnings: [] };
}

/* ---------- Strict integrity verifiers (B26) ---------- */

export function verifyExp04Sample(s, ctx, reportError) {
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
  for (const rk of ["refRayStatus", "jacMarchRayStatus", "scalarMarchRayStatus", "f32MarchRayStatus"]) {
    if (!EXP04_RAY_STATUS_CODES.includes(s[rk])) {
      reportError(sp + "." + rk, "INVALID_STATUS_CODE", "unknown " + rk);
    }
  }
  if (!EXP04_DE_JAC_STATUS_CODES.includes(s.jacDeStatus)) {
    reportError(sp + ".jacDeStatus", "INVALID_STATUS_CODE", "unknown jacDeStatus");
  }
  if (!EXP04_EXEC_STATUS_CODES.includes(s.f64ExecutionStatus)) {
    reportError(sp + ".f64ExecutionStatus", "INVALID_STATUS_CODE", "unknown f64ExecutionStatus");
  }
  if (!EXP04_EXEC_STATUS_CODES.includes(s.f32ExecutionStatus)) {
    reportError(sp + ".f32ExecutionStatus", "INVALID_STATUS_CODE", "unknown f32ExecutionStatus");
  }
  for (const dk of ["jacMarchDisagrees", "scalarMarchDisagrees", "f32MarchDisagrees"]) {
    if (Object.hasOwn(s, dk) && s[dk] !== null && typeof s[dk] !== "boolean") {
      reportError(sp + "." + dk, "INVALID_SAMPLE_FIELD", dk + " must be boolean or null");
    }
  }
  if (ctx && ctx.identityValid && ctx.recipe && ctx.expectedSweepValues && ctx.expectedSeed) {
    const expected = executeExp04Sample({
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
          "EXP-04-001 sample field " + k + " differs from deterministic recomputation");
      }
    }
  }
}

export function verifyExp04Summary(r, _ctx, reportError) {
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
  const recomputed = summarizeExp04(results, r.recipe);
  if (!canonicalEqual(s, recomputed)) {
    reportError("$.summary", "SUMMARY_INCONSISTENT", "EXP-04-001 summary does not match recomputed samples");
  }
  const expectedEval = evaluateExp04Status(recomputed);
  if (r.status === "PASS" && expectedEval.status !== "PASS") {
    reportError("$.status", "STATUS_MISMATCH", "EXP-04-001 reports PASS while invariants evaluate to " + expectedEval.status);
  }
}
