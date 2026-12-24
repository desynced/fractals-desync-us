/* EXP-03-001: Mandelbox -- Distance-estimator reliability atlas.
 * Compares practical sphere-tracing distance estimators (raw DE and fudge-factored DE in
 * Float64, plus mixed-precision Float32 point DE evaluator inside a Float64 marching loop) against an algorithmically independent refined
 * Float64 finite-iteration ray comparison at two resolutions (h and h/2) with bisection
 * (explicitly a refined Float64 finite-iteration ray comparison, not high-precision ground
 * truth or a rigorous interval enclosure).
 * Zero transcendental Math.* calls. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { createPrng } from "../prng.js";
import { welfordSummary, quantileR7, wilsonInterval } from "../stats.js";
import { canonicalEqual } from "../provenance.js";
import { isCanonicalNumber } from "../canonical_grid.js";

export const EXP03_ID = "EXP-03-001";
export const EXP03_IMPLEMENTATION_VERSION = "1.4.0-exp03-v1";

export const EXP03_ALLOWED_SCALES = Object.freeze([-2.5, -2.0, -1.5, 1.5, 2.0, 2.5]);
export const EXP03_MIN_FUDGE = 0.25;
export const EXP03_MAX_FUDGE = 1.0;
export const EXP03_MIN_MAX_ITER = 8;
export const EXP03_MAX_MAX_ITER = 32;
export const EXP03_DEFAULT_MAX_ITER = 16;
export const EXP03_DEFAULT_HIT_TOL = 0.02;
export const EXP03_MIN_HIT_TOL = 0.0001;
export const EXP03_MAX_HIT_TOL = 0.1;
export const EXP03_RAY_STATUS_CODES = Object.freeze([
  "HIT",
  "NO_HIT_DETECTED",
  "UNRESOLVED",
  "STEP_BUDGET_EXHAUSTED",
  "NONFINITE",
]);
export const EXP03_EXEC_STATUS_CODES = Object.freeze([
  "OK",
  "STEP_BUDGET_EXHAUSTED",
  "NONFINITE_VALUE",
]);

export const EXP03_DEFAULT_BUDGET = Object.freeze({
  maxSweepPoints: 10000,
  maxSamples: 20000,
  maxReplicates: 1000,
  maxWallMs: 120000,
});

export const EXP03_PARAMETER_SCHEMA = Object.freeze({
  maxIter: Object.freeze({ type: "integer", min: EXP03_MIN_MAX_ITER, max: EXP03_MAX_MAX_ITER }),
  hitTol: Object.freeze({ type: "number", min: EXP03_MIN_HIT_TOL, max: EXP03_MAX_HIT_TOL }),
});

export const EXP03_SWEEP_SCHEMA = Object.freeze({
  scale: Object.freeze({ type: "enum", values: EXP03_ALLOWED_SCALES }),
  fudge: Object.freeze({ type: "number", min: EXP03_MIN_FUDGE, max: EXP03_MAX_FUDGE }),
});

export const EXP03_METRIC_SCHEMA = Object.freeze({
  refRayStatus: Object.freeze({ type: "string" }),
  refResolutionDisagrees: Object.freeze({ type: "boolean" }),
  refHit: Object.freeze({ type: "boolean" }),
  refDist: Object.freeze({ type: "number", nullable: true }),
  pointDeOvershoot: Object.freeze({ type: "boolean" }),
  rawMarchRayStatus: Object.freeze({ type: "string" }),
  fudgeMarchRayStatus: Object.freeze({ type: "string" }),
  f32MarchRayStatus: Object.freeze({ type: "string" }),
  rawMarchDisagrees: Object.freeze({ type: "boolean" }),
  fudgeMarchDisagrees: Object.freeze({ type: "boolean" }),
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
  "scale",
  "fudge",
  "maxIter",
  "hitTol",
  "refRayStatus",
  "refResolutionDisagrees",
  "refHit",
  "refDist",
  "pointDeOvershoot",
  "rawMarchRayStatus",
  "fudgeMarchRayStatus",
  "f32MarchRayStatus",
  "rawMarchDist",
  "fudgeMarchDist",
  "f32MarchDist",
  "rawMarchError",
  "fudgeMarchError",
  "f32MarchError",
  "rawMarchDisagrees",
  "fudgeMarchDisagrees",
  "f32MarchDisagrees",
  "f64ExecutionStatus",
  "f32ExecutionStatus",
]);

const SUMMARY_KEYS = Object.freeze([
  "count",
  "scales",
  "fudges",
  "cellCount",
  "referenceMethod",
  "stratified",
  "pooledDescriptive",
  "invariants",
]);

export function buildDefaultExp03Recipe() {
  return {
    experimentSchemaVersion: 1,
    experimentId: EXP03_ID,
    backend: "cpu-f64",
    precision: "float64",
    seed: 20260301,
    replicates: 4,
    sweep: [
      { name: "scale", values: [-2.0, -1.5, 2.0] },
      { name: "fudge", values: [0.5, 0.8] },
    ],
    parameters: {
      maxIter: EXP03_DEFAULT_MAX_ITER,
      hitTol: EXP03_DEFAULT_HIT_TOL,
    },
    budget: Object.assign({}, EXP03_DEFAULT_BUDGET),
  };
}

function isPlainObject(x) {
  return x !== null && typeof x === "object" && !Array.isArray(x);
}

function isCanonicalNum(x, minV, maxV, scaleFactor) {
  return isCanonicalNumber(x, minV, maxV, scaleFactor);
}

export function checkVec3Dim(v, label = "vec3") {
  if (!Array.isArray(v) || v.length !== 3) {
    throw new RangeError("DIMENSION_MISMATCH: " + label + " must be a 3-component [x, y, z] vector");
  }
}

/* ---------- Mandelbox DE (Float64 & Float32) ---------- */

const MIN_R2 = 0.25;
const FIXED_R2 = 1.0;
const BAIL_R2 = 10000.0;

export function mandelboxEvalF64(p, scale, maxIter) {
  checkVec3Dim(p, "p");
  const px = p[0], py = p[1], pz = p[2];
  if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz) || !Number.isFinite(scale)) {
    return { status: "NONFINITE_VALUE", escaped: false, de: Number.NaN };
  }
  let zx = px, zy = py, zz = pz;
  let dr = 1.0;
  const absS = Math.abs(scale);
  let escaped = false;
  for (let k = 0; k < maxIter; k++) {
    if (zx > 1.0) zx = 2.0 - zx; else if (zx < -1.0) zx = -2.0 - zx;
    if (zy > 1.0) zy = 2.0 - zy; else if (zy < -1.0) zy = -2.0 - zy;
    if (zz > 1.0) zz = 2.0 - zz; else if (zz < -1.0) zz = -2.0 - zz;

    const r2 = zx * zx + zy * zy + zz * zz;
    if (!Number.isFinite(r2)) return { status: "NONFINITE_VALUE", escaped: false, de: Number.NaN };
    if (r2 < MIN_R2) {
      const tmp = FIXED_R2 / MIN_R2;
      zx *= tmp; zy *= tmp; zz *= tmp; dr *= tmp;
    } else if (r2 < FIXED_R2) {
      const tmp = FIXED_R2 / r2;
      zx *= tmp; zy *= tmp; zz *= tmp; dr *= tmp;
    }
    zx = scale * zx + px;
    zy = scale * zy + py;
    zz = scale * zz + pz;
    dr = dr * absS + 1.0;
    const nr2 = zx * zx + zy * zy + zz * zz;
    if (!Number.isFinite(nr2) || !Number.isFinite(dr)) {
      return { status: "NONFINITE_VALUE", escaped: false, de: Number.NaN };
    }
    if (nr2 > BAIL_R2) {
      escaped = true;
      break;
    }
  }
  const r = Math.sqrt(zx * zx + zy * zy + zz * zz);
  const de = escaped ? (r / Math.abs(dr)) : 0.0;
  if (!Number.isFinite(de)) return { status: "NONFINITE_VALUE", escaped, de: Number.NaN };
  return { status: "OK", escaped, de };
}

export function mandelboxEvalF32(p, scale, maxIter) {
  checkVec3Dim(p, "p");
  const px = Math.fround(p[0]), py = Math.fround(p[1]), pz = Math.fround(p[2]);
  const s = Math.fround(scale);
  if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz) || !Number.isFinite(s)) {
    return { status: "NONFINITE_VALUE", escaped: false, de: Number.NaN };
  }
  let zx = px, zy = py, zz = pz;
  let dr = Math.fround(1.0);
  const absS = Math.abs(s);
  const minR2 = Math.fround(MIN_R2);
  const fixR2 = Math.fround(FIXED_R2);
  let escaped = false;
  for (let k = 0; k < maxIter; k++) {
    if (zx > 1.0) zx = Math.fround(2.0 - zx); else if (zx < -1.0) zx = Math.fround(-2.0 - zx);
    if (zy > 1.0) zy = Math.fround(2.0 - zy); else if (zy < -1.0) zy = Math.fround(-2.0 - zy);
    if (zz > 1.0) zz = Math.fround(2.0 - zz); else if (zz < -1.0) zz = Math.fround(-2.0 - zz);

    const r2 = Math.fround(Math.fround(Math.fround(zx * zx) + Math.fround(zy * zy)) + Math.fround(zz * zz));
    if (!Number.isFinite(r2)) return { status: "NONFINITE_VALUE", escaped: false, de: Number.NaN };
    if (r2 < minR2) {
      const tmp = Math.fround(fixR2 / minR2);
      zx = Math.fround(zx * tmp); zy = Math.fround(zy * tmp); zz = Math.fround(zz * tmp);
      dr = Math.fround(dr * tmp);
    } else if (r2 < fixR2) {
      const tmp = Math.fround(fixR2 / r2);
      zx = Math.fround(zx * tmp); zy = Math.fround(zy * tmp); zz = Math.fround(zz * tmp);
      dr = Math.fround(dr * tmp);
    }
    zx = Math.fround(Math.fround(s * zx) + px);
    zy = Math.fround(Math.fround(s * zy) + py);
    zz = Math.fround(Math.fround(s * zz) + pz);
    dr = Math.fround(Math.fround(dr * absS) + 1.0);
    const nr2 = Math.fround(Math.fround(Math.fround(zx * zx) + Math.fround(zy * zy)) + Math.fround(zz * zz));
    if (!Number.isFinite(nr2) || !Number.isFinite(dr)) {
      return { status: "NONFINITE_VALUE", escaped: false, de: Number.NaN };
    }
    if (nr2 > BAIL_R2) {
      escaped = true;
      break;
    }
  }
  const r = Math.fround(Math.sqrt(Math.fround(Math.fround(Math.fround(zx * zx) + Math.fround(zy * zy)) + Math.fround(zz * zz))));
  const de = escaped ? Math.fround(r / Math.abs(dr)) : 0.0;
  if (!Number.isFinite(de)) return { status: "NONFINITE_VALUE", escaped, de: Number.NaN };
  return { status: "OK", escaped, de };
}

/* ---------- Refined Float64 Finite-Iteration Ray Comparison (h and h/2) ---------- */

const RAY_MAX_T = 9.0;
const RAY_SCAN_STEPS = 450;
const RAY_BISECT_STEPS = 24;
const MARCH_MAX_STEPS = 80;
const MARCH_HIT_EPS = 0.001;

function raySubdivisionSinglePass(orig, dir, scale, refMaxIter, scanSteps) {
  if (!orig.every(Number.isFinite) || !dir.every(Number.isFinite)) {
    return { rayStatus: "NONFINITE", hit: false, dist: null, status: "NONFINITE_VALUE" };
  }
  // Explicitly classify the ray origin t = 0
  const ev0 = mandelboxEvalF64(orig, scale, refMaxIter);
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
    const pt = [orig[0] + t * dir[0], orig[1] + t * dir[1], orig[2] + t * dir[2]];
    const ev = mandelboxEvalF64(pt, scale, refMaxIter);
    if (ev.status !== "OK") {
      return { rayStatus: "NONFINITE", hit: false, dist: null, status: "NONFINITE_VALUE" };
    }
    if (!ev.escaped) {
      let lo = prevT;
      let hi = t;
      for (let b = 0; b < RAY_BISECT_STEPS; b++) {
        const mid = 0.5 * (lo + hi);
        const mp = [orig[0] + mid * dir[0], orig[1] + mid * dir[1], orig[2] + mid * dir[2]];
        const mev = mandelboxEvalF64(mp, scale, refMaxIter);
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

export function raySubdivisionReference(orig, dir, scale, refMaxIter, scanSteps = RAY_SCAN_STEPS) {
  checkVec3Dim(orig, "orig");
  checkVec3Dim(dir, "dir");
  const coarse = raySubdivisionSinglePass(orig, dir, scale, refMaxIter, scanSteps);
  const fine = raySubdivisionSinglePass(orig, dir, scale, refMaxIter, scanSteps * 2);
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

export function sphereTraceRay(orig, dir, scale, maxIter, fudge, useF32, maxSteps = MARCH_MAX_STEPS) {
  checkVec3Dim(orig, "orig");
  checkVec3Dim(dir, "dir");
  if (!orig.every(Number.isFinite) || !dir.every(Number.isFinite) || !Number.isFinite(fudge)) {
    return { rayStatus: "NONFINITE", status: "NONFINITE_VALUE", hit: false, dist: null, steps: 0 };
  }
  const evalFn = useF32 ? mandelboxEvalF32 : mandelboxEvalF64;
  let t = 0.0;
  for (let step = 0; step < maxSteps; step++) {
    const pt = [orig[0] + t * dir[0], orig[1] + t * dir[1], orig[2] + t * dir[2]];
    const ev = evalFn(pt, scale, maxIter);
    if (ev.status !== "OK") {
      return { rayStatus: "NONFINITE", status: "NONFINITE_VALUE", hit: false, dist: null, steps: step };
    }
    if (!ev.escaped || ev.de <= MARCH_HIT_EPS) {
      return { rayStatus: "HIT", status: "OK", hit: true, dist: t, steps: step + 1 };
    }
    const adv = fudge * ev.de;
    if (!Number.isFinite(adv)) {
      return { rayStatus: "NONFINITE", status: "NONFINITE_VALUE", hit: false, dist: null, steps: step };
    }
    t += adv;
    if (!Number.isFinite(t)) {
      return { rayStatus: "NONFINITE", status: "NONFINITE_VALUE", hit: false, dist: null, steps: step };
    }
    if (t > RAY_MAX_T) {
      return { rayStatus: "NO_HIT_DETECTED", status: "OK", hit: false, dist: null, steps: step + 1 };
    }
  }
  return { rayStatus: "STEP_BUDGET_EXHAUSTED", status: "STEP_BUDGET_EXHAUSTED", hit: false, dist: null, steps: maxSteps };
}

/* ---------- Validation & workload ---------- */

export function validateExp03Params(params, path, report) {
  let n = 0;
  if (!isPlainObject(params)) return 0;
  if (params.hitTol !== undefined && !isCanonicalNum(params.hitTol, EXP03_MIN_HIT_TOL, EXP03_MAX_HIT_TOL, 1e6)) {
    n++;
    report(path + ".hitTol", "INVALID_PARAMETER",
      "hitTol must be a canonical 6-decimal number in [0.0001, 0.1]");
  }
  return n;
}

export function validateExp03Sweep(sweep, path, report) {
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
    if (ax.name !== "scale" && ax.name !== "fudge") {
      fail(path + "[" + i + "].name", "UNKNOWN_SWEEP_AXIS",
        "EXP-03-001 allows only scale and fudge sweep axes");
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
      if (ax.name === "scale") {
        if (typeof val !== "number" || !EXP03_ALLOWED_SCALES.includes(val)) {
          fail(path + "[" + i + "].values[" + j + "]", "INVALID_SWEEP_VALUE",
            "scale must be in {" + EXP03_ALLOWED_SCALES.join(", ") + "}");
        }
      } else if (ax.name === "fudge") {
        if (!isCanonicalNum(val, EXP03_MIN_FUDGE, EXP03_MAX_FUDGE, 100)) {
          fail(path + "[" + i + "].values[" + j + "]", "INVALID_SWEEP_VALUE",
            "fudge must be a canonical 2-decimal number in [0.25, 1.0]");
        }
      }
    }
  }
  return n;
}

export function estimateExp03Workload(recipe) {
  const sweep = Array.isArray(recipe && recipe.sweep) ? recipe.sweep : [];
  let sweepPoints = 1;
  for (let i = 0; i < sweep.length; i++) {
    const ax = sweep[i];
    if (ax && Array.isArray(ax.values) && ax.values.length > 0) sweepPoints *= ax.values.length;
  }
  const replicates = (recipe && Number.isSafeInteger(recipe.replicates) && recipe.replicates > 0)
    ? recipe.replicates : 1;
  const maxIter = (recipe && recipe.parameters && recipe.parameters.maxIter) || EXP03_DEFAULT_MAX_ITER;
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

export function executeExp03Sample(ctx) {
  const { recipe, point, replicateIndex, sampleIndex, replicates, sampleSeed } = ctx;
  const prng = createPrng(sampleSeed);
  const scale = point.values.scale !== undefined ? point.values.scale : -2.0;
  const fudge = point.values.fudge !== undefined ? point.values.fudge : 0.5;
  const params = (recipe && recipe.parameters) || {};
  const maxIter = params.maxIter !== undefined ? params.maxIter : EXP03_DEFAULT_MAX_ITER;
  const hitTol = params.hitTol !== undefined ? params.hitTol : EXP03_DEFAULT_HIT_TOL;

  // Seeded ray origin on radius 4.5 sphere aimed toward a seeded near-origin target
  const ox = (prng.nextInt(201) - 100) / 100;
  const oy = (prng.nextInt(201) - 100) / 100;
  const oz = (prng.nextInt(201) - 100) / 100;
  const oNorm = Math.sqrt(ox * ox + oy * oy + oz * oz);
  const orig = oNorm > 1e-12 ? [4.5 * ox / oNorm, 4.5 * oy / oNorm, 4.5 * oz / oNorm] : [4.5, 0.0, 0.0];

  const tx = (prng.nextInt(81) - 40) / 100;
  const ty = (prng.nextInt(81) - 40) / 100;
  const tz = (prng.nextInt(81) - 40) / 100;
  const dx = tx - orig[0], dy = ty - orig[1], dz = tz - orig[2];
  const dNorm = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (!Number.isFinite(dNorm) || dNorm <= 1e-12) throw new Error("EXP03_DEGENERATE_RAY_DIR");
  const dir = [dx / dNorm, dy / dNorm, dz / dNorm];

  const refMaxIter = maxIter + 8;
  const ref = raySubdivisionReference(orig, dir, scale, refMaxIter);

  let pointDeOvershoot = null;
  if (ref.rayStatus === "HIT" && ref.dist > 0.1) {
    const offset = 0.08;
    const tProbe = ref.dist - offset;
    const probePt = [orig[0] + tProbe * dir[0], orig[1] + tProbe * dir[1], orig[2] + tProbe * dir[2]];
    const pev = mandelboxEvalF64(probePt, scale, maxIter);
    if (pev.status === "OK") {
      pointDeOvershoot = pev.de > offset;
    }
  }

  const rawM = sphereTraceRay(orig, dir, scale, maxIter, 1.0, false);
  const fudgeM = sphereTraceRay(orig, dir, scale, maxIter, fudge, false);
  const f32M = sphereTraceRay(orig, dir, scale, maxIter, 1.0, true);

  function marchEval(m) {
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

  const rawE = marchEval(rawM);
  const fudgeE = marchEval(fudgeM);
  const f32E = marchEval(f32M);

  const f64ExecutionStatus = (ref.status === "NONFINITE_VALUE" || rawM.status === "NONFINITE_VALUE" || fudgeM.status === "NONFINITE_VALUE")
    ? "NONFINITE_VALUE"
    : (rawM.status === "STEP_BUDGET_EXHAUSTED" || fudgeM.status === "STEP_BUDGET_EXHAUSTED")
      ? "STEP_BUDGET_EXHAUSTED"
      : "OK";
  const f32ExecutionStatus = f32M.status;

  return {
    sampleIndex,
    sweepIndex: point.sweepIndex,
    sweepIndexTuple: point.indexTuple.slice(),
    replicateIndex,
    replicates,
    seed: sampleSeed,
    scale,
    fudge,
    maxIter,
    hitTol,
    refRayStatus: ref.rayStatus,
    refResolutionDisagrees: ref.resolutionDisagrees,
    refHit: ref.rayStatus === "HIT",
    refDist: ref.dist,
    pointDeOvershoot,
    rawMarchRayStatus: rawM.rayStatus,
    fudgeMarchRayStatus: fudgeM.rayStatus,
    f32MarchRayStatus: f32M.rayStatus,
    rawMarchDist: rawE.dist,
    fudgeMarchDist: fudgeE.dist,
    f32MarchDist: f32E.dist,
    rawMarchError: rawE.err,
    fudgeMarchError: fudgeE.err,
    f32MarchError: f32E.err,
    rawMarchDisagrees: rawE.disagrees,
    fudgeMarchDisagrees: fudgeE.disagrees,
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

export function probeRateWilsonBlock(rows, field) {
  let count = 0;
  let probeCount = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row || !Object.hasOwn(row, field) || (row[field] !== null && typeof row[field] !== "boolean")) {
      throw new TypeError("Invalid nullable Bernoulli metric: " + field);
    }
    if (typeof row[field] === "boolean") {
      probeCount++;
      if (row[field]) count++;
    }
  }
  const excludedCount = rows.length - probeCount;
  if (probeCount === 0) {
    return {
      total: rows.length,
      probeCount: 0,
      excludedCount,
      count: 0,
      rate: null,
      wilson95: { low: null, high: null },
      estimateAvailable: false,
    };
  }
  const w = wilsonInterval(count, probeCount);
  return {
    total: rows.length,
    probeCount,
    excludedCount,
    count,
    rate: count / probeCount,
    wilson95: { low: w.low, high: w.high },
    estimateAvailable: true,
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

export function summarizeExp03(samples, _recipe) {
  const groups = new Map();
  const scaleSet = new Set();
  const fudgeSet = new Set();

  let allF64Finite = true;
  let refHitCount = 0;
  let refUnresolvedCount = 0;
  let pointDeProbeCount = 0;
  let pointDeOvershootCount = 0;
  let rawEligibleCount = 0;
  let rawMethodFailedCount = 0;
  let rawMarchDisagreeCount = 0;
  let fudgeEligibleCount = 0;
  let fudgeMethodFailedCount = 0;
  let fudgeMarchDisagreeCount = 0;
  let f32EligibleCount = 0;
  let f32MethodFailedCount = 0;
  let f32MarchDisagreeCount = 0;
  let rawBudgetExhaustedCount = 0;
  let fudgeBudgetExhaustedCount = 0;
  let f32BudgetExhaustedCount = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    scaleSet.add(s.scale);
    fudgeSet.add(s.fudge);
    if (s.f64ExecutionStatus === "NONFINITE_VALUE") allF64Finite = false;
    if (s.refHit) refHitCount++;
    const refUnres = s.refRayStatus === "UNRESOLVED" || s.refRayStatus === "NONFINITE";
    if (refUnres) refUnresolvedCount++;
    if (typeof s.pointDeOvershoot === "boolean") {
      pointDeProbeCount++;
      if (s.pointDeOvershoot) pointDeOvershootCount++;
    }
    if (!refUnres) {
      if (s.rawMarchRayStatus === "STEP_BUDGET_EXHAUSTED" || s.rawMarchRayStatus === "NONFINITE") rawMethodFailedCount++;
      else { rawEligibleCount++; if (s.rawMarchDisagrees === true) rawMarchDisagreeCount++; }
      if (s.fudgeMarchRayStatus === "STEP_BUDGET_EXHAUSTED" || s.fudgeMarchRayStatus === "NONFINITE") fudgeMethodFailedCount++;
      else { fudgeEligibleCount++; if (s.fudgeMarchDisagrees === true) fudgeMarchDisagreeCount++; }
      if (s.f32MarchRayStatus === "STEP_BUDGET_EXHAUSTED" || s.f32MarchRayStatus === "NONFINITE") f32MethodFailedCount++;
      else { f32EligibleCount++; if (s.f32MarchDisagrees === true) f32MarchDisagreeCount++; }
    }
    if (s.rawMarchRayStatus === "STEP_BUDGET_EXHAUSTED") rawBudgetExhaustedCount++;
    if (s.fudgeMarchRayStatus === "STEP_BUDGET_EXHAUSTED") fudgeBudgetExhaustedCount++;
    if (s.f32MarchRayStatus === "STEP_BUDGET_EXHAUSTED") f32BudgetExhaustedCount++;

    const key = "scale=" + s.scale + "|fudge=" + s.fudge;
    let bucket = groups.get(key);
    if (!bucket) {
      bucket = { key, scale: s.scale, fudge: s.fudge, rows: [] };
      groups.set(key, bucket);
    }
    bucket.rows.push(s);
  }

  const ordered = Array.from(groups.values()).sort((a, b) =>
    a.scale !== b.scale ? a.scale - b.scale : a.fudge - b.fudge
  );

  const stratified = ordered.map((g) => ({
    key: g.key,
    scale: g.scale,
    fudge: g.fudge,
    n: g.rows.length,
    refHit: rateWilsonBlock(g.rows, "refHit"),
    refResolutionDisagrees: rateWilsonBlock(g.rows, "refResolutionDisagrees"),
    pointDeOvershoot: probeRateWilsonBlock(g.rows, "pointDeOvershoot"),
    rawMarchDisagrees: methodComparisonBlock(g.rows, "rawMarchRayStatus", "rawMarchDisagrees"),
    fudgeMarchDisagrees: methodComparisonBlock(g.rows, "fudgeMarchRayStatus", "fudgeMarchDisagrees"),
    f32MarchDisagrees: methodComparisonBlock(g.rows, "f32MarchRayStatus", "f32MarchDisagrees"),
    rawMarchError: finiteDistBlock(g.rows.map((r) => r.rawMarchError)),
    fudgeMarchError: finiteDistBlock(g.rows.map((r) => r.fudgeMarchError)),
    f32MarchError: finiteDistBlock(g.rows.map((r) => r.f32MarchError)),
    pairedDiscordance: {
      rawDeVsFudgeDe: pairedDiscordanceBlock(g.rows, "rawMarchDisagrees", "fudgeMarchDisagrees"),
      f64VsF32: pairedDiscordanceBlock(g.rows, "rawMarchDisagrees", "f32MarchDisagrees"),
    },
  }));

  return {
    count: samples.length,
    scales: Array.from(scaleSet).sort((a, b) => a - b),
    fudges: Array.from(fudgeSet).sort((a, b) => a - b),
    cellCount: stratified.length,
    referenceMethod: "refined Float64 finite-iteration ray comparison (dual-resolution h and h/2 with bisection)",
    stratified,
    pooledDescriptive: {
      note: "Descriptive pooled counts across heterogeneous (scale, fudge) cells; use stratified[].* wilson95 for per-cell inference.",
      refHitCount,
      refUnresolvedCount,
      pointDeProbeCount,
      pointDeOvershootCount,
      rawEligibleCount,
      rawMethodFailedCount,
      rawMarchDisagreeCount,
      fudgeEligibleCount,
      fudgeMethodFailedCount,
      fudgeMarchDisagreeCount,
      f32EligibleCount,
      f32MethodFailedCount,
      f32MarchDisagreeCount,
      rawBudgetExhaustedCount,
      fudgeBudgetExhaustedCount,
      f32BudgetExhaustedCount,
    },
    invariants: {
      allF64Finite,
    },
  };
}

export function evaluateExp03Status(summary) {
  if (!summary || summary.count === 0) {
    return { status: "INCOMPLETE", errors: ["EXP-03-001 computed zero samples"], warnings: [] };
  }
  if (!summary.invariants || !summary.invariants.allF64Finite) {
    return { status: "FAIL", errors: ["EXP-03-001 Mandelbox Float64 finiteness invariant failed"], warnings: [] };
  }
  return { status: "PASS", errors: [], warnings: [] };
}

/* ---------- Strict integrity verifiers (B26) ---------- */

export function verifyExp03Sample(s, ctx, reportError) {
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
  for (const rk of ["refRayStatus", "rawMarchRayStatus", "fudgeMarchRayStatus", "f32MarchRayStatus"]) {
    if (!EXP03_RAY_STATUS_CODES.includes(s[rk])) {
      reportError(sp + "." + rk, "INVALID_STATUS_CODE", "unknown " + rk);
    }
  }
  if (!EXP03_EXEC_STATUS_CODES.includes(s.f64ExecutionStatus)) {
    reportError(sp + ".f64ExecutionStatus", "INVALID_STATUS_CODE", "unknown f64ExecutionStatus");
  }
  if (!EXP03_EXEC_STATUS_CODES.includes(s.f32ExecutionStatus)) {
    reportError(sp + ".f32ExecutionStatus", "INVALID_STATUS_CODE", "unknown f32ExecutionStatus");
  }
  if (Object.hasOwn(s, "pointDeOvershoot") && s.pointDeOvershoot !== null && typeof s.pointDeOvershoot !== "boolean") {
    reportError(sp + ".pointDeOvershoot", "INVALID_SAMPLE_FIELD", "pointDeOvershoot must be boolean or null");
  }
  for (const dk of ["rawMarchDisagrees", "fudgeMarchDisagrees", "f32MarchDisagrees"]) {
    if (Object.hasOwn(s, dk) && s[dk] !== null && typeof s[dk] !== "boolean") {
      reportError(sp + "." + dk, "INVALID_SAMPLE_FIELD", dk + " must be boolean or null");
    }
  }
  if (ctx && ctx.identityValid && ctx.recipe && ctx.expectedSweepValues && ctx.expectedSeed) {
    const expected = executeExp03Sample({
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
          "EXP-03-001 sample field " + k + " differs from deterministic recomputation");
      }
    }
  }
}

export function verifyExp03Summary(r, _ctx, reportError) {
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
  const recomputed = summarizeExp03(results, r.recipe);
  if (!canonicalEqual(s, recomputed)) {
    reportError("$.summary", "SUMMARY_INCONSISTENT", "EXP-03-001 summary does not match recomputed samples");
  }
  const expectedEval = evaluateExp03Status(recomputed);
  if (r.status === "PASS" && expectedEval.status !== "PASS") {
    reportError("$.status", "STATUS_MISMATCH", "EXP-03-001 reports PASS while invariants evaluate to " + expectedEval.status);
  }
}
