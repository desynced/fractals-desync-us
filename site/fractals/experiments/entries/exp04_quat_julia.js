/* EXP-04-001: Quaternion Julia -- Noncommutative Jacobian comparison.
 * Propagates the exact 4x4 real Jacobian J_{n+1} = (L(q_n) + R(q_n)) J_n versus the
 * scalar derivative bound d_{n+1} = 2 |q_n| d_n for q_{n+1} = q_n^2 + c over H = R^4,
 * verified against an algorithmically independent central finite-difference 4x4 Jacobian
 * and a dense-ray + bisection reference surface distance.
 * Zero transcendental Math.* calls (+, -, *, /, Math.sqrt, Math.abs, Math.fround only).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { createPrng } from "../prng.js";
import { welfordSummary, quantileR7, wilsonInterval } from "../stats.js";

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
export const EXP04_EXEC_STATUS_CODES = Object.freeze(["OK", "NONFINITE_VALUE"]);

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
  anisotropyRatio: Object.freeze({ type: "number", nullable: true }),
  scalarOverestRatio: Object.freeze({ type: "number", nullable: true }),
  refHit: Object.freeze({ type: "boolean" }),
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
  "anisotropyRatio",
  "scalarOverestRatio",
  "refHit",
  "refDist",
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
      { name: "sliceZ", values: [0.0, 0.25] },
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
  if (typeof x !== "number" || !Number.isFinite(x)) return false;
  if (x < minV || x > maxV) return false;
  const scaled = Math.round(x * scaleFactor);
  return Math.abs(x - scaled / scaleFactor) <= 1e-12;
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

export function evalQuatJuliaFullF64(q0, c, maxIter, dir4) {
  checkVec4Dim(q0, "q0");
  checkVec4Dim(c, "c");
  if (!q0.every(Number.isFinite) || !c.every(Number.isFinite)) {
    return { status: "NONFINITE_VALUE", escaped: false, steps: 0, deJac: Number.NaN, deScalar: Number.NaN, J: null, dScalar: Number.NaN };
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
    if (!Number.isFinite(r2)) return { status: "NONFINITE_VALUE", escaped: false, steps: k, deJac: Number.NaN, deScalar: Number.NaN, J: null, dScalar: Number.NaN };
    if (r2 > BAIL_R2) { escaped = true; break; }
    const D = quatDiffMatrix(q);
    J = mat4MulF64(D, J);
    dScalar = 2.0 * Math.sqrt(r2) * dScalar;
    q = quatStepF64(q, c);
    steps = k + 1;
    if (!q.every(Number.isFinite) || !Number.isFinite(dScalar) || !J.every((row) => row.every(Number.isFinite))) {
      return { status: "NONFINITE_VALUE", escaped: false, steps, deJac: Number.NaN, deScalar: Number.NaN, J: null, dScalar: Number.NaN };
    }
  }
  const r2Final = q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3];
  if (!Number.isFinite(r2Final)) return { status: "NONFINITE_VALUE", escaped, steps, deJac: Number.NaN, deScalar: Number.NaN, J, dScalar };
  if (r2Final > BAIL_R2) escaped = true;
  const r = Math.sqrt(r2Final);
  if (!escaped) {
    return { status: "OK", escaped: false, steps, deJac: 0.0, deScalar: 0.0, J, dScalar, qFinal: q };
  }
  const lnr = algLnF64(r);
  const deScalar = dScalar > 0 ? (0.5 * r * lnr) / dScalar : Number.NaN;
  const jv = mat4VecF64(J, dir4);
  const jvNorm = Math.sqrt(jv[0] * jv[0] + jv[1] * jv[1] + jv[2] * jv[2] + jv[3] * jv[3]);
  const deJac = jvNorm > 0 ? (0.5 * r * lnr) / jvNorm : deScalar;
  if (!Number.isFinite(deScalar) || !Number.isFinite(deJac)) {
    return { status: "NONFINITE_VALUE", escaped, steps, deJac: Number.NaN, deScalar: Number.NaN, J, dScalar, qFinal: q };
  }
  return { status: "OK", escaped: true, steps, deJac, deScalar, J, dScalar, qFinal: q };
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
    w = nw; x = nx; y = ny; z = nz;
    if (!Number.isFinite(w) || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !Number.isFinite(d)) {
      return { status: "NONFINITE_VALUE", escaped: false, de: Number.NaN };
    }
  }
  const r2 = Math.fround(Math.fround(Math.fround(w * w) + Math.fround(x * x)) + Math.fround(Math.fround(y * y) + Math.fround(z * z)));
  if (r2 > BAIL_R2) escaped = true;
  if (!escaped) return { status: "OK", escaped: false, de: 0.0 };
  const r = Math.fround(Math.sqrt(r2));
  const de = Math.fround(Math.fround(0.5 * Math.fround(r * Math.fround(algLnF64(r)))) / d);
  if (!Number.isFinite(de)) return { status: "NONFINITE_VALUE", escaped, de: Number.NaN };
  return { status: "OK", escaped: true, de };
}

/* Independent central finite-difference 4x4 Jacobian check at fixed iteration depth */
export function finiteDiffJacobianCheck(q0, c, steps) {
  checkVec4Dim(q0, "q0");
  checkVec4Dim(c, "c");
  const h = 1e-6;
  function iterN(p) {
    let cur = p.slice();
    for (let k = 0; k < steps; k++) cur = quatStepF64(cur, c);
    return cur;
  }
  // Analytic J at exact depth steps
  let q = q0.slice();
  let J = [[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]];
  let dScalar = 1.0;
  for (let k = 0; k < steps; k++) {
    const r2 = q[0]*q[0] + q[1]*q[1] + q[2]*q[2] + q[3]*q[3];
    J = mat4MulF64(quatDiffMatrix(q), J);
    dScalar = 2.0 * Math.sqrt(r2) * dScalar;
    q = quatStepF64(q, c);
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
      if (!Number.isFinite(err)) return { maxErr: Number.NaN, verified: false, anisotropyRatio: null, scalarOverestRatio: null, scalarBoundHolds: false };
      if (err > maxErr) maxErr = err;
    }
  }
  // Compute directional stretches along the 4 canonical unit basis vectors
  let minStretch = Number.POSITIVE_INFINITY;
  let maxStretch = 0;
  for (let col = 0; col < 4; col++) {
    const norm = Math.sqrt(J[0][col]*J[0][col] + J[1][col]*J[1][col] + J[2][col]*J[2][col] + J[3][col]*J[3][col]);
    if (norm < minStretch) minStretch = norm;
    if (norm > maxStretch) maxStretch = norm;
  }
  const anisotropyRatio = minStretch > 0 ? maxStretch / minStretch : null;
  const scalarOverestRatio = maxStretch > 0 ? dScalar / maxStretch : null;
  const scalarBoundHolds = maxStretch <= dScalar * (1.0 + 1e-11);
  return {
    maxErr,
    verified: maxErr <= 1e-4 * (1.0 + maxStretch),
    anisotropyRatio,
    scalarOverestRatio,
    scalarBoundHolds,
  };
}

/* ---------- Independent Ray-Subdivision Reference & Marches ---------- */

const RAY_MAX_T = 6.0;
const RAY_SCAN_STEPS = 400;
const RAY_BISECT_STEPS = 24;
const MARCH_MAX_STEPS = 80;
const MARCH_HIT_EPS = 0.001;

function raySubdivisionRef4D(orig, dir, c, refMaxIter) {
  const dt = RAY_MAX_T / RAY_SCAN_STEPS;
  let prevT = 0.0;
  for (let i = 1; i <= RAY_SCAN_STEPS; i++) {
    const t = i * dt;
    const pt = [orig[0]+t*dir[0], orig[1]+t*dir[1], orig[2]+t*dir[2], orig[3]+t*dir[3]];
    const ev = evalQuatJuliaFullF64(pt, c, refMaxIter, dir);
    if (ev.status !== "OK") return { hit: false, dist: null, status: "NONFINITE_VALUE" };
    if (!ev.escaped) {
      let lo = prevT, hi = t;
      for (let b = 0; b < RAY_BISECT_STEPS; b++) {
        const mid = 0.5 * (lo + hi);
        const mp = [orig[0]+mid*dir[0], orig[1]+mid*dir[1], orig[2]+mid*dir[2], orig[3]+mid*dir[3]];
        const mev = evalQuatJuliaFullF64(mp, c, refMaxIter, dir);
        if (mev.status !== "OK") return { hit: false, dist: null, status: "NONFINITE_VALUE" };
        if (mev.escaped) lo = mid; else hi = mid;
      }
      return { hit: true, dist: 0.5 * (lo + hi), status: "OK" };
    }
    prevT = t;
  }
  return { hit: false, dist: null, status: "OK" };
}

function marchQuatRay(orig, dir, c, maxIter, mode) {
  let t = 0.0;
  for (let step = 0; step < MARCH_MAX_STEPS; step++) {
    const pt = [orig[0]+t*dir[0], orig[1]+t*dir[1], orig[2]+t*dir[2], orig[3]+t*dir[3]];
    let de, escaped, status;
    if (mode === "f32") {
      const ev = evalQuatJuliaScalarF32(pt, c, maxIter);
      status = ev.status; escaped = ev.escaped; de = ev.de;
    } else {
      const ev = evalQuatJuliaFullF64(pt, c, maxIter, dir);
      status = ev.status; escaped = ev.escaped;
      de = mode === "jac" ? ev.deJac : ev.deScalar;
    }
    if (status !== "OK") return { status: "NONFINITE_VALUE", hit: false, dist: null };
    if (!escaped || de <= MARCH_HIT_EPS) return { status: "OK", hit: true, dist: t };
    t += de;
    if (!Number.isFinite(t)) return { status: "NONFINITE_VALUE", hit: false, dist: null };
    if (t > RAY_MAX_T) return { status: "OK", hit: false, dist: null };
  }
  return { status: "OK", hit: false, dist: null };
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
    estimatedBytes: samples * 896,
    estimatedWorkUnits: samples * maxIter * 550,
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

  // Seeded probe point near the Julia boundary for exact 4x4 Jacobian vs finite-difference check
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
  const dir = [dw / dNorm, dx / dNorm, dy / dNorm, 0.0];

  const ref = raySubdivisionRef4D(orig, dir, c, maxIter + 8);
  const jacM = marchQuatRay(orig, dir, c, maxIter, "jac");
  const scaM = marchQuatRay(orig, dir, c, maxIter, "scalar");
  const f32M = marchQuatRay(orig, dir, c, maxIter, "f32");

  function evalM(m) {
    if (m.status !== "OK") return { dist: null, err: null, disagrees: true };
    if (ref.hit !== m.hit) return { dist: m.dist, err: null, disagrees: true };
    if (!ref.hit) return { dist: null, err: 0.0, disagrees: false };
    const err = Math.abs(m.dist - ref.dist);
    return { dist: m.dist, err, disagrees: err > hitTol };
  }

  const jacE = evalM(jacM);
  const scaE = evalM(scaM);
  const f32E = evalM(f32M);

  const f64ExecutionStatus = (ref.status !== "OK" || jacM.status !== "OK" || scaM.status !== "OK" || !Number.isFinite(fdCheck.maxErr))
    ? "NONFINITE_VALUE" : "OK";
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
    anisotropyRatio: fdCheck.anisotropyRatio,
    scalarOverestRatio: fdCheck.scalarOverestRatio,
    refHit: ref.hit,
    refDist: ref.dist,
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

function rateWilsonBlock(rows, field) {
  let count = 0;
  for (let i = 0; i < rows.length; i++) if (rows[i][field]) count++;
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

export function summarizeExp04(samples, _recipe) {
  const groups = new Map();
  const presetSet = new Set();
  const sliceSet = new Set();

  let allFdJacobianVerified = true;
  let allScalarBoundsHold = true;
  let allF64Finite = true;
  let refHitCount = 0;
  let jacMarchDisagreeCount = 0;
  let scalarMarchDisagreeCount = 0;
  let f32MarchDisagreeCount = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    presetSet.add(s.cPreset);
    sliceSet.add(s.sliceZ);
    if (!s.fdJacobianVerified) allFdJacobianVerified = false;
    if (!s.scalarBoundHolds) allScalarBoundsHold = false;
    if (s.f64ExecutionStatus !== "OK") allF64Finite = false;
    if (s.refHit) refHitCount++;
    if (s.jacMarchDisagrees) jacMarchDisagreeCount++;
    if (s.scalarMarchDisagrees) scalarMarchDisagreeCount++;
    if (s.f32MarchDisagrees) f32MarchDisagreeCount++;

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
    jacMarchDisagrees: rateWilsonBlock(g.rows, "jacMarchDisagrees"),
    scalarMarchDisagrees: rateWilsonBlock(g.rows, "scalarMarchDisagrees"),
    f32MarchDisagrees: rateWilsonBlock(g.rows, "f32MarchDisagrees"),
    anisotropyRatio: finiteDistBlock(g.rows.map((r) => r.anisotropyRatio)),
    scalarOverestRatio: finiteDistBlock(g.rows.map((r) => r.scalarOverestRatio)),
    pairedDiscordance: {
      fullJacobianVsScalarBound: pairedDiscordanceBlock(g.rows, "jacMarchDisagrees", "scalarMarchDisagrees"),
      f64VsF32: pairedDiscordanceBlock(g.rows, "scalarMarchDisagrees", "f32MarchDisagrees"),
    },
  }));

  return {
    count: samples.length,
    cPresets: Array.from(presetSet).sort(),
    sliceZs: Array.from(sliceSet).sort((a, b) => a - b),
    cellCount: stratified.length,
    stratified,
    pooledDescriptive: {
      note: "Descriptive pooled counts across heterogeneous (cPreset, sliceZ) cells; use stratified[].* wilson95 for per-cell inference.",
      refHitCount,
      jacMarchDisagreeCount,
      scalarMarchDisagreeCount,
      f32MarchDisagreeCount,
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
  if (!EXP04_EXEC_STATUS_CODES.includes(s.f64ExecutionStatus)) {
    reportError(sp + ".f64ExecutionStatus", "INVALID_STATUS_CODE", "unknown f64ExecutionStatus");
  }
  if (!EXP04_EXEC_STATUS_CODES.includes(s.f32ExecutionStatus)) {
    reportError(sp + ".f32ExecutionStatus", "INVALID_STATUS_CODE", "unknown f32ExecutionStatus");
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
  if (JSON.stringify(s) !== JSON.stringify(recomputed)) {
    reportError("$.summary", "SUMMARY_INCONSISTENT", "EXP-04-001 summary does not match recomputed samples");
  }
  const expectedEval = evaluateExp04Status(recomputed);
  if (r.status === "PASS" && expectedEval.status !== "PASS") {
    reportError("$.status", "STATUS_MISMATCH", "EXP-04-001 reports PASS while invariants evaluate to " + expectedEval.status);
  }
}
