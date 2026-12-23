/* EXP-03-001: Mandelbox -- Distance-estimator reliability atlas.
 * Compares practical sphere-tracing distance estimators (raw DE and fudge-factored DE,
 * Float64 and Float32 via Math.fround) against an algorithmically independent high-precision
 * dense-ray + bisection reference surface distance (explicitly a high-precision ray-subdivision
 * reference comparison, not a rigorous interval enclosure).
 * Zero transcendental Math.* calls. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { createPrng } from "../prng.js";
import { welfordSummary, quantileR7, wilsonInterval } from "../stats.js";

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
export const EXP03_EXEC_STATUS_CODES = Object.freeze(["OK", "NONFINITE_VALUE"]);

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
  refHit: Object.freeze({ type: "boolean" }),
  refDist: Object.freeze({ type: "number", nullable: true }),
  pointDeOvershoot: Object.freeze({ type: "boolean" }),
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
  "refHit",
  "refDist",
  "pointDeOvershoot",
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
  if (typeof x !== "number" || !Number.isFinite(x)) return false;
  if (x < minV || x > maxV) return false;
  const scaled = Math.round(x * scaleFactor);
  return Math.abs(x - scaled / scaleFactor) <= 1e-12;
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

/* ---------- Independent High-Precision Ray-Subdivision Reference ---------- */

const RAY_MAX_T = 9.0;
const RAY_SCAN_STEPS = 450;
const RAY_BISECT_STEPS = 24;
const MARCH_MAX_STEPS = 80;
const MARCH_HIT_EPS = 0.001;

export function raySubdivisionReference(orig, dir, scale, refMaxIter) {
  checkVec3Dim(orig, "orig");
  checkVec3Dim(dir, "dir");
  const dt = RAY_MAX_T / RAY_SCAN_STEPS;
  let prevT = 0.0;
  for (let i = 1; i <= RAY_SCAN_STEPS; i++) {
    const t = i * dt;
    const pt = [orig[0] + t * dir[0], orig[1] + t * dir[1], orig[2] + t * dir[2]];
    const ev = mandelboxEvalF64(pt, scale, refMaxIter);
    if (ev.status !== "OK") return { hit: false, dist: null, status: "NONFINITE_VALUE" };
    if (!ev.escaped) {
      let lo = prevT;
      let hi = t;
      for (let b = 0; b < RAY_BISECT_STEPS; b++) {
        const mid = 0.5 * (lo + hi);
        const mp = [orig[0] + mid * dir[0], orig[1] + mid * dir[1], orig[2] + mid * dir[2]];
        const mev = mandelboxEvalF64(mp, scale, refMaxIter);
        if (mev.status !== "OK") return { hit: false, dist: null, status: "NONFINITE_VALUE" };
        if (mev.escaped) lo = mid; else hi = mid;
      }
      return { hit: true, dist: 0.5 * (lo + hi), status: "OK" };
    }
    prevT = t;
  }
  return { hit: false, dist: null, status: "OK" };
}

export function sphereTraceRay(orig, dir, scale, maxIter, fudge, useF32) {
  checkVec3Dim(orig, "orig");
  checkVec3Dim(dir, "dir");
  const evalFn = useF32 ? mandelboxEvalF32 : mandelboxEvalF64;
  let t = 0.0;
  for (let step = 0; step < MARCH_MAX_STEPS; step++) {
    const pt = [orig[0] + t * dir[0], orig[1] + t * dir[1], orig[2] + t * dir[2]];
    const ev = evalFn(pt, scale, maxIter);
    if (ev.status !== "OK") return { status: "NONFINITE_VALUE", hit: false, dist: null };
    if (!ev.escaped || ev.de <= MARCH_HIT_EPS) {
      return { status: "OK", hit: true, dist: t };
    }
    const adv = fudge * ev.de;
    if (!Number.isFinite(adv)) return { status: "NONFINITE_VALUE", hit: false, dist: null };
    t += adv;
    if (!Number.isFinite(t)) return { status: "NONFINITE_VALUE", hit: false, dist: null };
    if (t > RAY_MAX_T) return { status: "OK", hit: false, dist: null };
  }
  return { status: "OK", hit: false, dist: null };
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
    estimatedBytes: samples * 768,
    estimatedWorkUnits: samples * maxIter * 600,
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
  const oNorm = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1.0;
  const orig = [4.5 * ox / oNorm, 4.5 * oy / oNorm, 4.5 * oz / oNorm];

  const tx = (prng.nextInt(81) - 40) / 100;
  const ty = (prng.nextInt(81) - 40) / 100;
  const tz = (prng.nextInt(81) - 40) / 100;
  const dx = tx - orig[0], dy = ty - orig[1], dz = tz - orig[2];
  const dNorm = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const dir = [dx / dNorm, dy / dNorm, dz / dNorm];

  const refMaxIter = maxIter + 8;
  const ref = raySubdivisionReference(orig, dir, scale, refMaxIter);

  let pointDeOvershoot = false;
  if (ref.hit && ref.dist > 0.1) {
    const offset = 0.08;
    const tProbe = ref.dist - offset;
    const probePt = [orig[0] + tProbe * dir[0], orig[1] + tProbe * dir[1], orig[2] + tProbe * dir[2]];
    const pev = mandelboxEvalF64(probePt, scale, maxIter);
    if (pev.status === "OK" && pev.de > offset) {
      pointDeOvershoot = true;
    }
  }

  const rawM = sphereTraceRay(orig, dir, scale, maxIter, 1.0, false);
  const fudgeM = sphereTraceRay(orig, dir, scale, maxIter, fudge, false);
  const f32M = sphereTraceRay(orig, dir, scale, maxIter, 1.0, true);

  function marchEval(m) {
    if (m.status !== "OK") return { dist: null, err: null, disagrees: true };
    if (ref.hit !== m.hit) return { dist: m.dist, err: null, disagrees: true };
    if (!ref.hit) return { dist: null, err: 0.0, disagrees: false };
    const err = Math.abs(m.dist - ref.dist);
    return { dist: m.dist, err, disagrees: err > hitTol };
  }

  const rawE = marchEval(rawM);
  const fudgeE = marchEval(fudgeM);
  const f32E = marchEval(f32M);

  const f64ExecutionStatus = (ref.status !== "OK" || rawM.status !== "OK" || fudgeM.status !== "OK")
    ? "NONFINITE_VALUE" : "OK";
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
    refHit: ref.hit,
    refDist: ref.dist,
    pointDeOvershoot,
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

export function summarizeExp03(samples, _recipe) {
  const groups = new Map();
  const scaleSet = new Set();
  const fudgeSet = new Set();

  let allF64Finite = true;
  let refHitCount = 0;
  let pointDeOvershootCount = 0;
  let rawMarchDisagreeCount = 0;
  let fudgeMarchDisagreeCount = 0;
  let f32MarchDisagreeCount = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    scaleSet.add(s.scale);
    fudgeSet.add(s.fudge);
    if (s.f64ExecutionStatus !== "OK") allF64Finite = false;
    if (s.refHit) refHitCount++;
    if (s.pointDeOvershoot) pointDeOvershootCount++;
    if (s.rawMarchDisagrees) rawMarchDisagreeCount++;
    if (s.fudgeMarchDisagrees) fudgeMarchDisagreeCount++;
    if (s.f32MarchDisagrees) f32MarchDisagreeCount++;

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
    pointDeOvershoot: rateWilsonBlock(g.rows, "pointDeOvershoot"),
    rawMarchDisagrees: rateWilsonBlock(g.rows, "rawMarchDisagrees"),
    fudgeMarchDisagrees: rateWilsonBlock(g.rows, "fudgeMarchDisagrees"),
    f32MarchDisagrees: rateWilsonBlock(g.rows, "f32MarchDisagrees"),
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
    stratified,
    pooledDescriptive: {
      note: "Descriptive pooled counts across heterogeneous (scale, fudge) cells; use stratified[].* wilson95 for per-cell inference.",
      refHitCount,
      pointDeOvershootCount,
      rawMarchDisagreeCount,
      fudgeMarchDisagreeCount,
      f32MarchDisagreeCount,
    },
    invariants: {
      allF64Finite,
      anyRefHit: refHitCount > 0,
    },
  };
}

export function evaluateExp03Status(summary) {
  if (!summary || summary.count === 0) {
    return { status: "INCOMPLETE", errors: ["EXP-03-001 computed zero samples"], warnings: [] };
  }
  if (!summary.invariants || !summary.invariants.allF64Finite || !summary.invariants.anyRefHit) {
    return { status: "FAIL", errors: ["EXP-03-001 Mandelbox ray-reference invariants failed"], warnings: [] };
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
  if (!EXP03_EXEC_STATUS_CODES.includes(s.f64ExecutionStatus)) {
    reportError(sp + ".f64ExecutionStatus", "INVALID_STATUS_CODE", "unknown f64ExecutionStatus");
  }
  if (!EXP03_EXEC_STATUS_CODES.includes(s.f32ExecutionStatus)) {
    reportError(sp + ".f32ExecutionStatus", "INVALID_STATUS_CODE", "unknown f32ExecutionStatus");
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
  if (JSON.stringify(s) !== JSON.stringify(recomputed)) {
    reportError("$.summary", "SUMMARY_INCONSISTENT", "EXP-03-001 summary does not match recomputed samples");
  }
  const expectedEval = evaluateExp03Status(recomputed);
  if (r.status === "PASS" && expectedEval.status !== "PASS") {
    reportError("$.status", "STATUS_MISMATCH", "EXP-03-001 reports PASS while invariants evaluate to " + expectedEval.status);
  }
}
