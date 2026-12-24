/* EXP-05-001: Apollonian Tunnel -- 3D Soddy-Gossett Inversive Packing Invariant Drift.
 *
 * Compares exact BigInt 3D Soddy-Gossett bend evolution:
 *   (sum_{i=1}^5 b_i)^2 = 3 * sum_{i=1}^5 b_i^2,
 *   b_k' = (sum_{j != k} b_j) - b_k
 * against explicit geometric 3D sphere inversion in IEEE-754 Float64 and Float32
 * (Math.fround) across non-backtracking inversion words of depth D.
 *
 * Zero transcendental Math.* calls: uses only +, -, *, /, Math.sqrt, Math.abs,
 * Math.fround, and BigInt exact arithmetic for bit-exact CLI == Chromium == WebKit parity.
 *
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { createPrng } from "../prng.js";
import { welfordSummary, quantileR7, wilsonInterval } from "../stats.js";
import { canonicalEqual } from "../provenance.js";
import { isCanonicalNumber } from "../canonical_grid.js";

export const EXP05_ID = "EXP-05-001";
export const EXP05_IMPLEMENTATION_VERSION = "1.1.0";

export const EXP05_PACKINGS = Object.freeze(["soddy", "nested"]);

const PACKING_ROOTS = Object.freeze({
  soddy: Object.freeze([-1, 3, 2, 2, 3]),
  nested: Object.freeze([-2, 7, 6, 3, 7]),
});

export const EXP05_EXEC_STATUS_CODES = Object.freeze([
  "VALID",
  "DEGENERATE_PLANE",
  "SINGULAR_INVERSION",
  "NONFINITE",
  "ORIENTATION_DISAGREEMENT",
]);

export const EXP05_DEFAULT_BUDGET = Object.freeze({
  maxSweepPoints: 10000,
  maxSamples: 20000,
  maxReplicates: 1000,
  maxWallMs: 120000,
});

export const EXP05_PARAMETER_SCHEMA = Object.freeze({
  tol: Object.freeze({
    type: "number",
    min: 1e-12,
    max: 0.5,
    description: "Relative curvature/tangency drift threshold for divergence classification",
  }),
});

export const EXP05_SWEEP_SCHEMA = Object.freeze({
  packing: Object.freeze({
    type: "string",
    enum: EXP05_PACKINGS,
    description: "Integral 3D Soddy-Gossett root 5-sphere configuration",
  }),
  depth: Object.freeze({
    type: "integer",
    min: 1,
    max: 20,
    description: "Length of the non-backtracking sphere inversion word",
  }),
});

export const EXP05_METRIC_SCHEMA = Object.freeze([
  "exactSoddyResidualZero",
  "exactInvolutionVerified",
  "exactMaxBendDigits",
  "f64SoddyRelErr",
  "f32SoddyRelErr",
  "f64CurvatureRelErr",
  "f32CurvatureRelErr",
  "f64TangencyRelErr",
  "f32TangencyRelErr",
  "f64Diverged",
  "f32Diverged",
  "f64ExecutionStatus",
  "f32ExecutionStatus",
]);

const SAMPLE_KEYS = Object.freeze([
  "sampleIndex",
  "sweepIndex",
  "sweepIndexTuple",
  "replicateIndex",
  "replicates",
  "seed",
  "packing",
  "depth",
  "tol",
  "exactSoddyResidualZero",
  "exactInvolutionVerified",
  "exactMaxBendDigits",
  "f64SoddyRelErr",
  "f32SoddyRelErr",
  "f64CurvatureRelErr",
  "f32CurvatureRelErr",
  "f64TangencyRelErr",
  "f32TangencyRelErr",
  "f64Diverged",
  "f32Diverged",
  "f64ExecutionStatus",
  "f32ExecutionStatus",
]);

const SUMMARY_KEYS = Object.freeze([
  "count",
  "packings",
  "depths",
  "stratified",
  "pooledDescriptive",
  "invariants",
]);

function isPlainObject(x) {
  return x !== null && typeof x === "object" && !Array.isArray(x);
}

function isFiniteNumber(x) {
  return typeof x === "number" && Number.isFinite(x);
}

function f32(x) {
  return Math.fround(x);
}

/* ---------- Fail-closed dimension guards (B33, Refinement C) ---------- */

export function checkPackingDim(bends, label) {
  if (!Array.isArray(bends) || bends.length !== 5) {
    throw new Error("EXP05_DIM_MISMATCH: " + (label || "packing") + " must have length 5");
  }
}

export function checkSphereCenterDim(center, label) {
  if (!Array.isArray(center) || center.length !== 3) {
    throw new Error("EXP05_DIM_MISMATCH: " + (label || "center") + " must have length 3");
  }
}

/* ---------- Exact BigInt 3D Soddy-Gossett algebra ---------- */

export function exactSoddyResidual(bends) {
  checkPackingDim(bends, "exactSoddyResidual");
  let s = 0n;
  let sq = 0n;
  for (let i = 0; i < 5; i++) {
    const b = bends[i];
    s += b;
    sq += b * b;
  }
  return s * s - 3n * sq;
}

export function exactFlipBend(bends, k) {
  checkPackingDim(bends, "exactFlipBend");
  if (!Number.isInteger(k) || k < 0 || k > 4) {
    throw new Error("EXP05_INDEX_ERROR: flip index must be in 0..4");
  }
  let sumOther = 0n;
  for (let j = 0; j < 5; j++) {
    if (j !== k) sumOther += bends[j];
  }
  const out = bends.slice();
  out[k] = sumOther - bends[k];
  return out;
}

/* ---------- Deterministic 3D initial packing construction (no transcendentals) ---------- */

export function buildInitialPackingF64(bendsNum) {
  checkPackingDim(bendsNum, "buildInitialPackingF64");
  const r = new Array(5);
  for (let i = 0; i < 5; i++) {
    if (!isFiniteNumber(bendsNum[i]) || bendsNum[i] === 0) return { ok: false, status: "NONFINITE" };
    r[i] = 1 / bendsNum[i];
    if (!isFiniteNumber(r[i])) return { ok: false, status: "NONFINITE" };
  }
  const c0 = [0, 0, 0];
  const d2 = -(r[0] + r[1]);
  if (!isFiniteNumber(d2) || d2 === 0) return { ok: false, status: "NONFINITE" };
  const c1 = [d2, 0, 0];

  const r02 = r[0] + r[2];
  const r12 = r[1] + r[2];
  const x3 = (r02 * r02 + d2 * d2 - r12 * r12) / (2 * d2);
  const y3Sq = r02 * r02 - x3 * x3;
  if (!isFiniteNumber(x3) || !isFiniteNumber(y3Sq) || y3Sq <= 0) {
    return { ok: false, status: "NONFINITE" };
  }
  const y3 = Math.sqrt(y3Sq);
  const c2 = [x3, y3, 0];

  const r03 = r[0] + r[3];
  const r13 = r[1] + r[3];
  const r23 = r[2] + r[3];
  const x4 = (r03 * r03 + d2 * d2 - r13 * r13) / (2 * d2);
  const y4 = (r03 * r03 + x3 * x3 + y3 * y3 - r23 * r23 - 2 * x3 * x4) / (2 * y3);
  const z4Sq = r03 * r03 - x4 * x4 - y4 * y4;
  if (!isFiniteNumber(x4) || !isFiniteNumber(y4) || !isFiniteNumber(z4Sq) || z4Sq < 0) {
    return { ok: false, status: "NONFINITE" };
  }
  const z4 = Math.sqrt(z4Sq);
  const c3 = [x4, y4, z4];

  const r04 = r[0] + r[4];
  const r14 = r[1] + r[4];
  const r24 = r[2] + r[4];
  const r34 = r[3] + r[4];
  const x5 = (r04 * r04 + d2 * d2 - r14 * r14) / (2 * d2);
  const y5 = (r04 * r04 + x3 * x3 + y3 * y3 - r24 * r24 - 2 * x3 * x5) / (2 * y3);
  const z5Sq = r04 * r04 - x5 * x5 - y5 * y5;
  if (!isFiniteNumber(x5) || !isFiniteNumber(y5) || !isFiniteNumber(z5Sq) || z5Sq < 0) {
    return { ok: false, status: "NONFINITE" };
  }
  const z5Mag = Math.sqrt(z5Sq);
  const dx45 = x5 - x4;
  const dy45 = y5 - y4;
  const errPlus = Math.abs(dx45 * dx45 + dy45 * dy45 + (z5Mag - z4) * (z5Mag - z4) - r34 * r34);
  const errMinus = Math.abs(dx45 * dx45 + dy45 * dy45 + (-z5Mag - z4) * (-z5Mag - z4) - r34 * r34);
  if (!isFiniteNumber(errPlus) || !isFiniteNumber(errMinus)) {
    return { ok: false, status: "NONFINITE" };
  }
  const c4 = [x5, y5, errPlus <= errMinus ? z5Mag : -z5Mag];
  return { ok: true, status: "VALID", c: [c0, c1, c2, c3, c4], r };
}

/* ---------- 4x4 linear solver & geometric sphere inversion (Float64 / Float32) ---------- */

function solve4x4F64(A, rhs) {
  const M = [
    [A[0][0], A[0][1], A[0][2], A[0][3], rhs[0]],
    [A[1][0], A[1][1], A[1][2], A[1][3], rhs[1]],
    [A[2][0], A[2][1], A[2][2], A[2][3], rhs[2]],
    [A[3][0], A[3][1], A[3][2], A[3][3], rhs[3]],
  ];
  for (let col = 0; col < 4; col++) {
    let piv = col;
    let best = Math.abs(M[col][col]);
    if (!isFiniteNumber(best)) return { ok: false, status: "NONFINITE" };
    for (let row = col + 1; row < 4; row++) {
      const v = Math.abs(M[row][col]);
      if (!isFiniteNumber(v)) return { ok: false, status: "NONFINITE" };
      if (v > best) {
        best = v;
        piv = row;
      }
    }
    if (best < 1e-18) return { ok: false, status: "SINGULAR_INVERSION" };
    if (piv !== col) {
      const tmp = M[col];
      M[col] = M[piv];
      M[piv] = tmp;
    }
    const diag = M[col][col];
    for (let j = col; j <= 4; j++) {
      M[col][j] = M[col][j] / diag;
      if (!isFiniteNumber(M[col][j])) return { ok: false, status: "NONFINITE" };
    }
    for (let row = 0; row < 4; row++) {
      if (row === col) continue;
      const factor = M[row][col];
      for (let j = col; j <= 4; j++) {
        M[row][j] = M[row][j] - factor * M[col][j];
        if (!isFiniteNumber(M[row][j])) return { ok: false, status: "NONFINITE" };
      }
    }
  }
  return { ok: true, status: "VALID", x: [M[0][4], M[1][4], M[2][4], M[3][4]] };
}

function solve4x4F32(A, rhs) {
  const M = [
    [f32(A[0][0]), f32(A[0][1]), f32(A[0][2]), f32(A[0][3]), f32(rhs[0])],
    [f32(A[1][0]), f32(A[1][1]), f32(A[1][2]), f32(A[1][3]), f32(rhs[1])],
    [f32(A[2][0]), f32(A[2][1]), f32(A[2][2]), f32(A[2][3]), f32(rhs[2])],
    [f32(A[3][0]), f32(A[3][1]), f32(A[3][2]), f32(A[3][3]), f32(rhs[3])],
  ];
  for (let col = 0; col < 4; col++) {
    let piv = col;
    let best = Math.abs(M[col][col]);
    if (!isFiniteNumber(best)) return { ok: false, status: "NONFINITE" };
    for (let row = col + 1; row < 4; row++) {
      const v = Math.abs(M[row][col]);
      if (!isFiniteNumber(v)) return { ok: false, status: "NONFINITE" };
      if (v > best) {
        best = v;
        piv = row;
      }
    }
    if (best < 1e-12) return { ok: false, status: "SINGULAR_INVERSION" };
    if (piv !== col) {
      const tmp = M[col];
      M[col] = M[piv];
      M[piv] = tmp;
    }
    const diag = M[col][col];
    for (let j = col; j <= 4; j++) {
      M[col][j] = f32(M[col][j] / diag);
      if (!isFiniteNumber(M[col][j])) return { ok: false, status: "NONFINITE" };
    }
    for (let row = 0; row < 4; row++) {
      if (row === col) continue;
      const factor = M[row][col];
      for (let j = col; j <= 4; j++) {
        M[row][j] = f32(M[row][j] - f32(factor * M[col][j]));
        if (!isFiniteNumber(M[row][j])) return { ok: false, status: "NONFINITE" };
      }
    }
  }
  return { ok: true, status: "VALID", x: [M[0][4], M[1][4], M[2][4], M[3][4]] };
}

export function invertSphereStepF64(c, r, k) {
  checkPackingDim(c, "invertSphereStepF64.c");
  checkPackingDim(r, "invertSphereStepF64.r");
  const A = [];
  const rhs = [];
  for (let j = 0; j < 5; j++) {
    if (j === k) continue;
    const cj = c[j];
    checkSphereCenterDim(cj, "invertSphereStepF64.c[j]");
    const n2 = cj[0] * cj[0] + cj[1] * cj[1] + cj[2] * cj[2];
    const rv = r[j] * r[j] - n2;
    if (!isFiniteNumber(n2) || !isFiniteNumber(rv)) {
      return { ok: false, status: "NONFINITE" };
    }
    A.push([-2 * cj[0], -2 * cj[1], -2 * cj[2], 1]);
    rhs.push(rv);
  }
  const sol = solve4x4F64(A, rhs);
  if (!sol.ok) return sol;
  const ox = sol.x[0], oy = sol.x[1], oz = sol.x[2], alpha = sol.x[3];
  const R2 = ox * ox + oy * oy + oz * oz - alpha;
  const ck = c[k];
  checkSphereCenterDim(ck, "invertSphereStepF64.c[k]");
  const dx = ck[0] - ox;
  const dy = ck[1] - oy;
  const dz = ck[2] - oz;
  const s = dx * dx + dy * dy + dz * dz - r[k] * r[k];
  if (!isFiniteNumber(R2) || !isFiniteNumber(s)) {
    return { ok: false, status: "NONFINITE" };
  }
  if (R2 <= 0) return { ok: false, status: "SINGULAR_INVERSION" };
  if (Math.abs(s) < 1e-30) return { ok: false, status: "DEGENERATE_PLANE" };
  const scale = R2 / s;
  const nx = ox + scale * dx;
  const ny = oy + scale * dy;
  const nz = oz + scale * dz;
  const nr = scale * r[k];
  if (!isFiniteNumber(scale) || !isFiniteNumber(nx) || !isFiniteNumber(ny) || !isFiniteNumber(nz) || !isFiniteNumber(nr) || nr === 0) {
    return { ok: false, status: "NONFINITE" };
  }
  c[k] = [nx, ny, nz];
  r[k] = nr;
  return { ok: true, status: "VALID" };
}

export function invertSphereStepF32(c, r, k) {
  checkPackingDim(c, "invertSphereStepF32.c");
  checkPackingDim(r, "invertSphereStepF32.r");
  const A = [];
  const rhs = [];
  for (let j = 0; j < 5; j++) {
    if (j === k) continue;
    const cj = c[j];
    checkSphereCenterDim(cj, "invertSphereStepF32.c[j]");
    const cx = f32(cj[0]), cy = f32(cj[1]), cz = f32(cj[2]), rj = f32(r[j]);
    const n2 = f32(f32(f32(cx * cx) + f32(cy * cy)) + f32(cz * cz));
    const rv = f32(f32(rj * rj) - n2);
    if (!isFiniteNumber(n2) || !isFiniteNumber(rv)) {
      return { ok: false, status: "NONFINITE" };
    }
    A.push([f32(-2 * cx), f32(-2 * cy), f32(-2 * cz), f32(1)]);
    rhs.push(rv);
  }
  const sol = solve4x4F32(A, rhs);
  if (!sol.ok) return sol;
  const ox = sol.x[0], oy = sol.x[1], oz = sol.x[2], alpha = sol.x[3];
  const R2 = f32(f32(f32(f32(ox * ox) + f32(oy * oy)) + f32(oz * oz)) - alpha);
  const ck = c[k];
  checkSphereCenterDim(ck, "invertSphereStepF32.c[k]");
  const dx = f32(f32(ck[0]) - ox);
  const dy = f32(f32(ck[1]) - oy);
  const dz = f32(f32(ck[2]) - oz);
  const rk = f32(r[k]);
  const s = f32(f32(f32(f32(dx * dx) + f32(dy * dy)) + f32(dz * dz)) - f32(rk * rk));
  if (!isFiniteNumber(R2) || !isFiniteNumber(s)) {
    return { ok: false, status: "NONFINITE" };
  }
  if (R2 <= 0) return { ok: false, status: "SINGULAR_INVERSION" };
  if (Math.abs(s) < 1e-18) return { ok: false, status: "DEGENERATE_PLANE" };
  const scale = f32(R2 / s);
  const nx = f32(ox + f32(scale * dx));
  const ny = f32(oy + f32(scale * dy));
  const nz = f32(oz + f32(scale * dz));
  const nr = f32(scale * rk);
  if (!isFiniteNumber(scale) || !isFiniteNumber(nx) || !isFiniteNumber(ny) || !isFiniteNumber(nz) || !isFiniteNumber(nr) || nr === 0) {
    return { ok: false, status: "NONFINITE" };
  }
  c[k] = [nx, ny, nz];
  r[k] = nr;
  return { ok: true, status: "VALID" };
}

export function measurePackingErrors(c, r, exactBends) {
  let sumB = 0;
  let sumB2 = 0;
  let maxCurvRelErr = 0;
  let orientationDisagreement = false;
  for (let i = 0; i < 5; i++) {
    if (!isFiniteNumber(r[i]) || r[i] === 0) return { ok: false, status: "NONFINITE" };
    const bi = 1 / r[i];
    if (!isFiniteNumber(bi)) return { ok: false, status: "NONFINITE" };
    sumB += bi;
    sumB2 += bi * bi;
    const exNum = Number(exactBends[i]);
    if (!isFiniteNumber(exNum) || exNum === 0) return { ok: false, status: "NONFINITE" };
    if ((bi > 0 && exNum < 0) || (bi < 0 && exNum > 0)) orientationDisagreement = true;
    const rel = Math.abs(bi - exNum) / Math.abs(exNum);
    if (!isFiniteNumber(rel)) return { ok: false };
    if (rel > maxCurvRelErr) maxCurvRelErr = rel;
  }
  const denom = 3 * sumB2;
  if (!isFiniteNumber(sumB) || !isFiniteNumber(denom) || denom <= 0) return { ok: false };
  const soddyRelErr = Math.abs(sumB * sumB - denom) / denom;
  if (!isFiniteNumber(soddyRelErr)) return { ok: false };

  let maxTangRelErr = 0;
  for (let i = 0; i < 5; i++) {
    for (let j = i + 1; j < 5; j++) {
      const dx = c[i][0] - c[j][0];
      const dy = c[i][1] - c[j][1];
      const dz = c[i][2] - c[j][2];
      const d2 = dx * dx + dy * dy + dz * dz;
      const sumR = r[i] + r[j];
      const scaleR = Math.abs(r[i]) + Math.abs(r[j]);
      if (!isFiniteNumber(d2) || !isFiniteNumber(sumR) || !isFiniteNumber(scaleR) || scaleR === 0) {
        return { ok: false };
      }
      const tang = Math.abs(d2 - sumR * sumR) / (scaleR * scaleR);
      if (!isFiniteNumber(tang)) return { ok: false };
      if (tang > maxTangRelErr) maxTangRelErr = tang;
    }
  }
  return {
    ok: true,
    status: orientationDisagreement ? "ORIENTATION_DISAGREEMENT" : "VALID",
    soddyRelErr,
    curvatureRelErr: maxCurvRelErr,
    tangencyRelErr: maxTangRelErr,
  };
}

/* ---------- Recipe, validation, workload ---------- */

export function buildDefaultExp05Recipe() {
  return {
    experimentSchemaVersion: 1,
    experimentId: EXP05_ID,
    backend: "cpu-f64",
    precision: "float64",
    seed: 20260501,
    replicates: 4,
    sweep: [
      { name: "packing", values: ["soddy", "nested"] },
      { name: "depth", values: [4, 8, 12] },
    ],
    parameters: {
      tol: 1e-4,
    },
    budget: Object.assign({}, EXP05_DEFAULT_BUDGET),
  };
}

export function estimateExp05Workload(recipe) {
  let sweepPoints = 1;
  const sweep = Array.isArray(recipe && recipe.sweep) ? recipe.sweep : [];
  for (let i = 0; i < sweep.length; i++) {
    const vals = Array.isArray(sweep[i] && sweep[i].values) ? sweep[i].values : [];
    sweepPoints *= vals.length;
  }
  const replicates = Number.isInteger(recipe && recipe.replicates) ? recipe.replicates : 1;
  const totalSamples = sweepPoints * replicates;
  return {
    sweepPoints,
    totalSamples,
    estimatedMs: Math.max(1, Math.round(totalSamples * 0.5)),
    estimatedBytes: totalSamples * 1024,
  };
}

export function validateExp05Params(params, path, report) {
  let errors = 0;
  if (!isPlainObject(params)) return 0;
  if (Object.hasOwn(params, "tol")) {
    const t = params.tol;
    if (!isCanonicalNumber(t, 1e-12, 0.5, 1e12)) {
      report(path + ".tol", "INVALID_PARAM", "tol must be a canonical finite number in [1e-12, 0.5] (scale 1e12)");
      errors++;
    }
  }
  return errors;
}

export function validateExp05Sweep(sweep, path, report) {
  let errors = 0;
  if (!Array.isArray(sweep)) {
    report(path, "NOT_ARRAY", "sweep must be an array");
    return 1;
  }
  const seen = new Set();
  for (let i = 0; i < sweep.length; i++) {
    const axis = sweep[i];
    const ap = path + "[" + i + "]";
    if (!isPlainObject(axis) || typeof axis.name !== "string") {
      report(ap, "INVALID_SWEEP", "sweep axis must be an object with name");
      errors++;
      continue;
    }
    if (!Object.hasOwn(EXP05_SWEEP_SCHEMA, axis.name)) {
      report(ap + ".name", "UNKNOWN_SWEEP_AXIS", "unknown EXP-05-001 sweep axis " + axis.name);
      errors++;
      continue;
    }
    if (seen.has(axis.name)) {
      report(ap + ".name", "DUPLICATE_SWEEP_AXIS", "duplicate sweep axis " + axis.name);
      errors++;
      continue;
    }
    seen.add(axis.name);
    if (!Array.isArray(axis.values) || axis.values.length === 0) {
      report(ap + ".values", "EMPTY_SWEEP_AXIS", "sweep axis values must be a non-empty array");
      errors++;
      continue;
    }
    for (let j = 0; j < axis.values.length; j++) {
      const v = axis.values[j];
      const vp = ap + ".values[" + j + "]";
      if (axis.name === "packing") {
        if (typeof v !== "string" || !EXP05_PACKINGS.includes(v)) {
          report(vp, "INVALID_SWEEP_VALUE", "packing must be one of " + EXP05_PACKINGS.join(", "));
          errors++;
        }
      } else if (axis.name === "depth") {
        if (!Number.isInteger(v) || v < 1 || v > 20) {
          report(vp, "INVALID_SWEEP_VALUE", "depth must be an integer in [1, 20]");
          errors++;
        }
      }
    }
  }
  return errors;
}

/* ---------- Sample execution ---------- */

export function executeExp05Sample({ recipe, point, replicateIndex, sampleIndex, replicates, sampleSeed }) {
  const packing = point.values.packing !== undefined ? point.values.packing : "soddy";
  const depth = point.values.depth !== undefined ? point.values.depth : 8;
  const tol = recipe && recipe.parameters && Object.hasOwn(recipe.parameters, "tol")
    ? recipe.parameters.tol : 1e-4;

  const rootNums = PACKING_ROOTS[packing];
  const prng = createPrng(sampleSeed);

  // Generate deterministic non-backtracking inversion word of length depth
  const word = new Array(depth);
  let prev = -1;
  for (let t = 0; t < depth; t++) {
    let idx;
    if (prev < 0) {
      idx = prng.nextInt(5);
    } else {
      const r = prng.nextInt(4);
      idx = r >= prev ? r + 1 : r;
    }
    word[t] = idx;
    prev = idx;
  }

  // Exact BigInt Soddy-Gossett evolution
  let bExact = rootNums.map((v) => BigInt(v));
  let exactSoddyResidualZero = exactSoddyResidual(bExact) === 0n;
  for (let t = 0; t < depth; t++) {
    bExact = exactFlipBend(bExact, word[t]);
    if (exactSoddyResidual(bExact) !== 0n) exactSoddyResidualZero = false;
  }
  // Verify involution R_k(R_k(b)) == b on last move
  const lastK = word[depth - 1];
  const flippedOnce = exactFlipBend(bExact, lastK);
  const flippedTwice = exactFlipBend(flippedOnce, lastK);
  let exactInvolutionVerified = true;
  for (let i = 0; i < 5; i++) {
    if (flippedTwice[i] !== bExact[i]) exactInvolutionVerified = false;
  }
  let maxAbsExact = 0n;
  for (let i = 0; i < 5; i++) {
    const ab = bExact[i] < 0n ? -bExact[i] : bExact[i];
    if (ab > maxAbsExact) maxAbsExact = ab;
  }
  const exactMaxBendDigits = maxAbsExact.toString(10).length;

  // Float64 geometric sphere inversion
  const init64 = buildInitialPackingF64(rootNums);
  let f64ExecutionStatus = init64.status;
  let f64SoddyRelErr = null;
  let f64CurvatureRelErr = null;
  let f64TangencyRelErr = null;
  if (init64.ok) {
    const c64 = init64.c.map((p) => p.slice());
    const r64 = init64.r.slice();
    for (let t = 0; t < depth; t++) {
      const step = invertSphereStepF64(c64, r64, word[t]);
      if (!step.ok) {
        f64ExecutionStatus = step.status;
        break;
      }
    }
    if (f64ExecutionStatus === "VALID") {
      const m64 = measurePackingErrors(c64, r64, bExact);
      if (m64.ok) {
        f64ExecutionStatus = m64.status;
        f64SoddyRelErr = m64.soddyRelErr;
        f64CurvatureRelErr = m64.curvatureRelErr;
        f64TangencyRelErr = m64.tangencyRelErr;
      } else {
        f64ExecutionStatus = "NONFINITE";
      }
    }
  }

  // Float32 geometric sphere inversion
  let f32ExecutionStatus = init64.status;
  let f32SoddyRelErr = null;
  let f32CurvatureRelErr = null;
  let f32TangencyRelErr = null;
  if (init64.ok) {
    const c32 = init64.c.map((p) => [f32(p[0]), f32(p[1]), f32(p[2])]);
    const r32 = init64.r.map((v) => f32(v));
    for (let t = 0; t < depth; t++) {
      const step = invertSphereStepF32(c32, r32, word[t]);
      if (!step.ok) {
        f32ExecutionStatus = step.status;
        break;
      }
    }
    if (f32ExecutionStatus === "VALID") {
      const m32 = measurePackingErrors(c32, r32, bExact);
      if (m32.ok) {
        f32ExecutionStatus = m32.status;
        f32SoddyRelErr = m32.soddyRelErr;
        f32CurvatureRelErr = m32.curvatureRelErr;
        f32TangencyRelErr = m32.tangencyRelErr;
      } else {
        f32ExecutionStatus = "NONFINITE";
      }
    }
  }

  const f64Diverged = f64ExecutionStatus !== "VALID" ||
    f64CurvatureRelErr > tol || f64TangencyRelErr > tol;
  const f32Diverged = f32ExecutionStatus !== "VALID" ||
    f32CurvatureRelErr > tol || f32TangencyRelErr > tol;

  return {
    sampleIndex,
    sweepIndex: point.sweepIndex,
    sweepIndexTuple: point.indexTuple.slice(),
    replicateIndex,
    replicates,
    seed: sampleSeed,
    packing,
    depth,
    tol,
    exactSoddyResidualZero,
    exactInvolutionVerified,
    exactMaxBendDigits,
    f64SoddyRelErr,
    f32SoddyRelErr,
    f64CurvatureRelErr,
    f32CurvatureRelErr,
    f64TangencyRelErr,
    f32TangencyRelErr,
    f64Diverged,
    f32Diverged,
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

export function summarizeExp05(samples, _recipe) {
  const groups = new Map();
  const packingSet = new Set();
  const depthSet = new Set();

  let allExactSoddyZero = true;
  let allExactInvolution = true;
  let f64DivergedCount = 0;
  let f32DivergedCount = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    packingSet.add(s.packing);
    depthSet.add(s.depth);
    if (!s.exactSoddyResidualZero) allExactSoddyZero = false;
    if (!s.exactInvolutionVerified) allExactInvolution = false;
    if (s.f64Diverged) f64DivergedCount++;
    if (s.f32Diverged) f32DivergedCount++;

    const key = "packing=" + s.packing + "|depth=" + s.depth;
    let bucket = groups.get(key);
    if (!bucket) {
      bucket = { key, packing: s.packing, depth: s.depth, rows: [] };
      groups.set(key, bucket);
    }
    bucket.rows.push(s);
  }

  const ordered = Array.from(groups.values()).sort((a, b) =>
    a.packing !== b.packing ? (a.packing < b.packing ? -1 : 1) : a.depth - b.depth
  );

  const stratified = ordered.map((g) => ({
    key: g.key,
    packing: g.packing,
    depth: g.depth,
    n: g.rows.length,
    f64Diverged: rateWilsonBlock(g.rows, "f64Diverged"),
    f32Diverged: rateWilsonBlock(g.rows, "f32Diverged"),
    pairedF32vsF64: pairedDiscordanceBlock(g.rows, "f32Diverged", "f64Diverged"),
    f64CurvatureRelErr: finiteDistBlock(g.rows.map((r) => r.f64CurvatureRelErr)),
    f32CurvatureRelErr: finiteDistBlock(g.rows.map((r) => r.f32CurvatureRelErr)),
    f64TangencyRelErr: finiteDistBlock(g.rows.map((r) => r.f64TangencyRelErr)),
    f32TangencyRelErr: finiteDistBlock(g.rows.map((r) => r.f32TangencyRelErr)),
  }));

  const nTotal = samples.length;
  return {
    count: nTotal,
    packings: Array.from(packingSet).sort(),
    depths: Array.from(depthSet).sort((a, b) => a - b),
    stratified,
    pooledDescriptive: {
      note: "Descriptive pooled tallies across heterogeneous (packing, depth) cells; no pooled Wilson CIs.",
      n: nTotal,
      f64DivergedCount,
      f64DivergedRate: nTotal > 0 ? f64DivergedCount / nTotal : 0,
      f32DivergedCount,
      f32DivergedRate: nTotal > 0 ? f32DivergedCount / nTotal : 0,
      f64CurvatureRelErr: finiteDistBlock(samples.map((r) => r.f64CurvatureRelErr)),
      f32CurvatureRelErr: finiteDistBlock(samples.map((r) => r.f32CurvatureRelErr)),
    },
    invariants: {
      allExactSoddyZero,
      allExactInvolution,
    },
  };
}

export function evaluateExp05Status(summary) {
  if (!summary || summary.count === 0) {
    return { status: "INCOMPLETE", errors: ["EXP-05-001 computed zero samples"], warnings: [] };
  }
  const inv = summary.invariants;
  if (!inv || !inv.allExactSoddyZero || !inv.allExactInvolution) {
    return { status: "FAIL", errors: ["EXP-05-001 exact 3D Soddy-Gossett invariants failed"], warnings: [] };
  }
  return { status: "PASS", errors: [], warnings: [] };
}

/* ---------- Strict integrity verifiers (B26) ---------- */

export function verifyExp05Sample(s, ctx, reportError) {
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
  if (!EXP05_EXEC_STATUS_CODES.includes(s.f64ExecutionStatus)) {
    reportError(sp + ".f64ExecutionStatus", "INVALID_STATUS_CODE", "unknown f64ExecutionStatus");
  }
  if (!EXP05_EXEC_STATUS_CODES.includes(s.f32ExecutionStatus)) {
    reportError(sp + ".f32ExecutionStatus", "INVALID_STATUS_CODE", "unknown f32ExecutionStatus");
  }
  if (ctx && ctx.identityValid && ctx.recipe && ctx.expectedSweepValues && ctx.expectedSeed) {
    const expected = executeExp05Sample({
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
          "EXP-05-001 sample field " + k + " differs from deterministic recomputation");
      }
    }
  }
}

export function verifyExp05Summary(r, _ctx, reportError) {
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
  const recomputed = summarizeExp05(results, r.recipe);
  if (!canonicalEqual(s, recomputed)) {
    reportError("$.summary", "SUMMARY_INCONSISTENT", "EXP-05-001 summary does not match recomputed samples");
  }
  const expectedEval = evaluateExp05Status(recomputed);
  if (r.status === "PASS" && expectedEval.status !== "PASS") {
    reportError("$.status", "STATUS_MISMATCH", "EXP-05-001 reports PASS while invariants evaluate to " + expectedEval.status);
  }
}
