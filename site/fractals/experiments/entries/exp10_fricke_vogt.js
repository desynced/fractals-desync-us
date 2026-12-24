/* EXP-10-001: Fricke-Vogt Surface -- Trace-Map Escape vs Periodic-Approximant Spectral Criteria.
 *
 * Compares exact BigInt rational Fricke-Vogt invariant conservation:
 *   T(x, y, z) = (y, z, y*z - x)
 *   I(x, y, z) = x^2 + y^2 + z^2 - x*y*z - 2  (invariant = lambda^2 + 2 for Fibonacci transfer traces)
 * against IEEE-754 Float64 and Float32 (Math.fround) trace-map iteration drift, and maps where
 * finite-time trace-map escape classifications disagree with independently computed exact BigInt
 * periodic-approximant transfer-matrix spectral criteria (|Tr(M_7(E))| <= 2 for period-21 word W_7,
 * F_8 = 21 with F_1=1, F_2=1, ..., F_8=21) and exact BigInt rational finite-time trace escape.
 *
 * Zero transcendental Math.* calls: uses only +, -, *, /, Math.abs, Math.fround, and BigInt
 * exact rational arithmetic for bit-exact CLI == Chromium == WebKit parity.
 *
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { createPrng } from "../prng.js";
import { welfordSummary, quantileR7, wilsonInterval } from "../stats.js";
import { canonicalEqual } from "../provenance.js";
import { isCanonicalNumber } from "../canonical_grid.js";

export const EXP10_ID = "EXP-10-001";
export const EXP10_IMPLEMENTATION_VERSION = "1.1.0";

export const EXP10_EXEC_STATUS_CODES = Object.freeze([
  "OK",
  "NONFINITE_VALUE",
]);

// Fibonacci substitution word W_7 of length 21 (F_8 = 21 with F_1=1, F_2=1, F_3=2, ..., F_8=21):
// Build deterministically from the substitution rule.
function buildFibonacciWord(order) {
  let w = "A";
  if (order <= 1) return w;
  for (let k = 1; k < order; k++) {
    let next = "";
    for (let i = 0; i < w.length; i++) {
      next += w[i] === "A" ? "AB" : "A";
    }
    w = next;
  }
  return w;
}
// Order 7 (W_7, length 21 = F_8): W_1=A(1), W_2=AB(2), W_3=ABA(3), W_4=ABAAB(5), W_5=8, W_6=13, W_7=21.
const FIB_WORD_LEN21 = buildFibonacciWord(7); // length 21

export const EXP10_DEFAULT_BUDGET = Object.freeze({
  maxSweepPoints: 10000,
  maxSamples: 20000,
  maxReplicates: 1000,
  maxWallMs: 120000,
});

export const EXP10_PARAMETER_SCHEMA = Object.freeze({
  escapeRadius: Object.freeze({
    type: "number",
    min: 2.0,
    max: 100.0,
    description: "Finite-time trace-map escape radius R",
  }),
});

export const EXP10_SWEEP_SCHEMA = Object.freeze({
  lambdaVal: Object.freeze({
    type: "integer",
    min: 1,
    max: 4,
    description: "Integer Fibonacci potential modulation strength lambda",
  }),
  escapeSteps: Object.freeze({
    type: "integer",
    min: 2,
    max: 12,
    description: "Finite-time trace-map escape horizon N",
  }),
});

export const EXP10_METRIC_SCHEMA = Object.freeze([
  "exactInvariantConserved",
  "exactTransferTraceMatch",
  "exactInPeriodic21Band",
  "exactTraceBounded",
  "f64TraceBounded",
  "f32TraceBounded",
  "f64InvariantDrift",
  "f32InvariantDrift",
  "f64PrecisionDisagree",
  "f32PrecisionDisagree",
  "exactFiniteVsPeriodic21Disagree",
  "f64Periodic21Disagree",
  "f32Periodic21Disagree",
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
  "lambdaVal",
  "escapeSteps",
  "escapeRadius",
  "exactInvariantConserved",
  "exactTransferTraceMatch",
  "exactInPeriodic21Band",
  "exactTraceBounded",
  "f64TraceBounded",
  "f32TraceBounded",
  "f64InvariantDrift",
  "f32InvariantDrift",
  "f64PrecisionDisagree",
  "f32PrecisionDisagree",
  "exactFiniteVsPeriodic21Disagree",
  "f64Periodic21Disagree",
  "f32Periodic21Disagree",
  "f64ExecutionStatus",
  "f32ExecutionStatus",
]);

const SUMMARY_KEYS = Object.freeze([
  "count",
  "lambdaVals",
  "escapeStepsList",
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

export function checkTraceVecDim(v, label) {
  if (!Array.isArray(v) || v.length !== 3) {
    throw new Error("EXP10_DIM_MISMATCH: " + (label || "traceVec") + " must have length 3");
  }
}

export function checkTransferMatDim(m, label) {
  if (!Array.isArray(m) || m.length !== 4) {
    throw new Error("EXP10_DIM_MISMATCH: " + (label || "transferMat") + " must have length 4");
  }
}

/* ---------- Exact BigInt rational arithmetic ---------- */

function bigAbs(a) { return a < 0n ? -a : a; }

function bigGcd(a, b) {
  let x = bigAbs(a);
  let y = bigAbs(b);
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0n ? 1n : x;
}

export function qMake(n, d) {
  if (d === 0n) throw new Error("EXP10_ZERO_DENOM");
  const s = d < 0n ? -1n : 1n;
  const nn = n * s;
  const dd = d * s;
  const g = bigGcd(nn, dd);
  return [nn / g, dd / g];
}

function qAdd(a, b) { return qMake(a[0] * b[1] + b[0] * a[1], a[1] * b[1]); }
function qSub(a, b) { return qMake(a[0] * b[1] - b[0] * a[1], a[1] * b[1]); }
function qMul(a, b) { return qMake(a[0] * b[0], a[1] * b[1]); }
function qEq(a, b) { return a[0] * b[1] === b[0] * a[1]; }

export function exactFrickeInvariant(vec) {
  checkTraceVecDim(vec, "exactFrickeInvariant");
  const [x, y, z] = vec;
  const x2 = qMul(x, x);
  const y2 = qMul(y, y);
  const z2 = qMul(z, z);
  const xyz = qMul(qMul(x, y), z);
  const two = [2n, 1n];
  return qSub(qSub(qAdd(qAdd(x2, y2), z2), xyz), two);
}

export function exactTraceStep(vec) {
  checkTraceVecDim(vec, "exactTraceStep");
  const [x, y, z] = vec;
  return [y, z, qSub(qMul(y, z), x)];
}

// Independent periodic-approximant transfer-matrix product over the explicit
// Fibonacci word of length 21 (order 7): M = prod T(E - V_j) with V(A)=0, V(B)=lambda.
export function exactPeriodicTransferTrace(E, lam) {
  const zero = [0n, 1n];
  const one = [1n, 1n];
  const negOne = [-1n, 1n];
  let M = [one, zero, zero, one]; // [m00, m01, m10, m11]
  checkTransferMatDim(M, "exactPeriodicTransferTrace.init");
  const EmLam = qSub(E, lam);
  for (let i = 0; i < FIB_WORD_LEN21.length; i++) {
    const diag = FIB_WORD_LEN21[i] === "A" ? E : EmLam;
    // Left-multiply by [[diag, -1], [1, 0]]
    const n00 = qAdd(qMul(diag, M[0]), qMul(negOne, M[2]));
    const n01 = qAdd(qMul(diag, M[1]), qMul(negOne, M[3]));
    const n10 = M[0];
    const n11 = M[1];
    M = [n00, n01, n10, n11];
  }
  return qAdd(M[0], M[3]);
}

/* ---------- Float64 & Float32 trace-map iteration ---------- */

export function evalTraceMapF64(x0, y0, z0, steps, escapeRadius, exactInvF64) {
  if (!isFiniteNumber(x0) || !isFiniteNumber(y0) || !isFiniteNumber(z0) || !isFiniteNumber(escapeRadius)) {
    return { status: "NONFINITE_VALUE", bounded: false, maxInvDrift: null };
  }
  let x = x0, y = y0, z = z0;
  let bounded = Math.abs(x) <= escapeRadius && Math.abs(y) <= escapeRadius && Math.abs(z) <= escapeRadius;
  let maxInvDrift = 0;
  for (let k = 0; k < steps; k++) {
    const nx = y;
    const ny = z;
    const nz = y * z - x;
    if (!isFiniteNumber(nx) || !isFiniteNumber(ny) || !isFiniteNumber(nz)) {
      return { status: "NONFINITE_VALUE", bounded: false, maxInvDrift: null };
    }
    x = nx; y = ny; z = nz;
    if (Math.abs(x) > escapeRadius || Math.abs(y) > escapeRadius || Math.abs(z) > escapeRadius) {
      bounded = false;
    }
    const inv = x * x + y * y + z * z - x * y * z - 2.0;
    if (!isFiniteNumber(inv)) {
      return { status: "NONFINITE_VALUE", bounded: false, maxInvDrift: null };
    }
    const drift = Math.abs(inv - exactInvF64) / Math.abs(exactInvF64);
    if (!isFiniteNumber(drift)) {
      return { status: "NONFINITE_VALUE", bounded: false, maxInvDrift: null };
    }
    if (drift > maxInvDrift) maxInvDrift = drift;
  }
  return { status: "OK", bounded, maxInvDrift };
}

export function evalTraceMapF32(x0, y0, z0, steps, escapeRadius, exactInvF64) {
  if (!isFiniteNumber(x0) || !isFiniteNumber(y0) || !isFiniteNumber(z0) || !isFiniteNumber(escapeRadius)) {
    return { status: "NONFINITE_VALUE", bounded: false, maxInvDrift: null };
  }
  let x = f32(x0), y = f32(y0), z = f32(z0);
  const r32 = f32(escapeRadius);
  let bounded = Math.abs(x) <= r32 && Math.abs(y) <= r32 && Math.abs(z) <= r32;
  let maxInvDrift = 0;
  for (let k = 0; k < steps; k++) {
    const nx = y;
    const ny = z;
    const nz = f32(f32(y * z) - x);
    if (!isFiniteNumber(nx) || !isFiniteNumber(ny) || !isFiniteNumber(nz)) {
      return { status: "NONFINITE_VALUE", bounded: false, maxInvDrift: null };
    }
    x = nx; y = ny; z = nz;
    if (Math.abs(x) > r32 || Math.abs(y) > r32 || Math.abs(z) > r32) {
      bounded = false;
    }
    const inv = f32(f32(f32(f32(f32(x * x) + f32(y * y)) + f32(z * z)) - f32(f32(x * y) * z)) - f32(2.0));
    if (!isFiniteNumber(inv)) {
      return { status: "NONFINITE_VALUE", bounded: false, maxInvDrift: null };
    }
    const drift = Math.abs(inv - exactInvF64) / Math.abs(exactInvF64);
    if (!isFiniteNumber(drift)) {
      return { status: "NONFINITE_VALUE", bounded: false, maxInvDrift: null };
    }
    if (drift > maxInvDrift) maxInvDrift = drift;
  }
  return { status: "OK", bounded, maxInvDrift };
}

/* ---------- Recipe, validation, workload ---------- */

export function buildDefaultExp10Recipe() {
  return {
    experimentSchemaVersion: 1,
    experimentId: EXP10_ID,
    backend: "cpu-f64",
    precision: "float64",
    seed: 20261001,
    replicates: 4,
    sweep: [
      { name: "lambdaVal", values: [1, 2] },
      { name: "escapeSteps", values: [4, 6, 8] },
    ],
    parameters: {
      escapeRadius: 4.0,
    },
    budget: Object.assign({}, EXP10_DEFAULT_BUDGET),
  };
}

export function estimateExp10Workload(recipe) {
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
    estimatedWorkUnits: samples * 300,
  };
}

export function validateExp10Params(params, path, report) {
  let n = 0;
  if (!isPlainObject(params)) return 0;
  if (Object.hasOwn(params, "escapeRadius")) {
    const r = params.escapeRadius;
    if (!isCanonicalNumber(r, 2.0, 100.0, 1000)) {
      report(path + ".escapeRadius", "INVALID_PARAM", "escapeRadius must be a canonical finite number in [2.0, 100.0] (scale 1000)");
      n++;
    }
  }
  return n;
}

export function validateExp10Sweep(sweep, path, report) {
  let n = 0;
  if (!Array.isArray(sweep)) {
    report(path, "NOT_ARRAY", "sweep must be an array");
    return 1;
  }
  const seen = new Set();
  for (let i = 0; i < sweep.length; i++) {
    const ax = sweep[i];
    const ap = path + "[" + i + "]";
    if (!isPlainObject(ax) || typeof ax.name !== "string") continue;
    if (!Object.hasOwn(EXP10_SWEEP_SCHEMA, ax.name)) {
      report(ap + ".name", "UNKNOWN_SWEEP_AXIS", "unknown EXP-10-001 sweep axis " + ax.name);
      n++;
      continue;
    }
    if (seen.has(ax.name)) {
      report(ap + ".name", "DUPLICATE_SWEEP_AXIS", "duplicate sweep axis " + ax.name);
      n++;
      continue;
    }
    seen.add(ax.name);
    if (!Array.isArray(ax.values) || ax.values.length === 0) continue;
    for (let j = 0; j < ax.values.length; j++) {
      const v = ax.values[j];
      const vp = ap + ".values[" + j + "]";
      if (ax.name === "lambdaVal") {
        if (!Number.isInteger(v) || v < 1 || v > 4) {
          report(vp, "INVALID_SWEEP_VALUE", "lambdaVal must be an integer in [1, 4]");
          n++;
        }
      } else if (ax.name === "escapeSteps") {
        if (!Number.isInteger(v) || v < 2 || v > 12) {
          report(vp, "INVALID_SWEEP_VALUE", "escapeSteps must be an integer in [2, 12]");
          n++;
        }
      }
    }
  }
  return n;
}

/* ---------- Sample execution ---------- */

export function executeExp10Sample({ recipe, point, replicateIndex, sampleIndex, replicates, sampleSeed }) {
  const lambdaVal = point.values.lambdaVal !== undefined ? point.values.lambdaVal : 1;
  const escapeSteps = point.values.escapeSteps !== undefined ? point.values.escapeSteps : 6;
  const escapeRadius = recipe && recipe.parameters && Object.hasOwn(recipe.parameters, "escapeRadius")
    ? recipe.parameters.escapeRadius : 4.0;

  const prng = createPrng(sampleSeed);
  // Seeded rational energy E = p / 20 in [-2.0, 2.0 + lambdaVal]
  const pMin = -40;
  const pMax = 40 + 20 * lambdaVal;
  const pNum = BigInt(pMin + prng.nextInt(pMax - pMin + 1));
  const E = qMake(pNum, 20n);
  const lam = [BigInt(lambdaVal), 1n];

  // Initial Fibonacci trace triple (x0, x1, x2) corresponding to:
  // x0 = Tr(T_B) = E - lam (length 1: B)
  // x1 = Tr(T_A) = E (length 1: A)
  // x2 = Tr(T_A * T_B) = E*(E - lam) - 2 (length 2: AB)
  // Then:
  // step 1 -> x3 = Tr(ABA) (len 3)
  // step 2 -> x4 = Tr(ABAAB) (len 5)
  // step 3 -> x5 = len 8
  // step 4 -> x6 = len 13
  // step 5 -> x7 = len 21 (W_7 = FIB_WORD_LEN21!)
  const x0 = qSub(E, lam);
  const x1 = E;
  const x2 = qSub(qMul(E, x0), [2n, 1n]);
  const expectedInv = [BigInt(lambdaVal * lambdaVal + 2), 1n];

  // Exact BigInt rational escape radius R = round(escapeRadius * 1000) / 1000 (canonical scale 1000)
  const rExact = qMake(BigInt(Math.round(escapeRadius * 1000)), 1000n);
  function qAbsLe(q, bound) {
    return bigAbs(q[0]) * bound[1] <= bound[0] * q[1];
  }

  let vec = [x0, x1, x2];
  let exactInvariantConserved = qEq(exactFrickeInvariant(vec), expectedInv);
  let exactTraceBounded = qAbsLe(vec[0], rExact) && qAbsLe(vec[1], rExact) && qAbsLe(vec[2], rExact);
  let traceLen21 = null;
  const exactSteps = Math.max(5, escapeSteps);
  for (let k = 1; k <= exactSteps; k++) {
    vec = exactTraceStep(vec);
    if (!qEq(exactFrickeInvariant(vec), expectedInv)) exactInvariantConserved = false;
    if (k <= escapeSteps) {
      if (!qAbsLe(vec[0], rExact) || !qAbsLe(vec[1], rExact) || !qAbsLe(vec[2], rExact)) {
        exactTraceBounded = false;
      }
    }
    if (k === 5) traceLen21 = vec[2];
  }

  // Independently compute Tr(M_7(E)) by direct 2x2 matrix product over W_7 (length 21)
  const transferTrace = exactPeriodicTransferTrace(E, lam);
  const exactTransferTraceMatch = traceLen21 !== null && qEq(transferTrace, traceLen21);
  // Exact BigInt rational periodic-21 band criterion: |Tr(M_7(E))| <= 2  <=>  |num| <= 2 * den (B35, N21)
  const exactInPeriodic21Band = bigAbs(transferTrace[0]) <= 2n * transferTrace[1];

  const Ef64 = Number(pNum) / 20.0;
  const x0f = Ef64 - lambdaVal;
  const x1f = Ef64;
  const x2f = Ef64 * x0f - 2.0;
  const exactInvF64 = lambdaVal * lambdaVal + 2.0;

  const r64 = evalTraceMapF64(x0f, x1f, x2f, escapeSteps, escapeRadius, exactInvF64);
  const r32 = evalTraceMapF32(x0f, x1f, x2f, escapeSteps, escapeRadius, exactInvF64);

  // N21: Separate numerical precision disagreement, finite-iteration vs periodic-21 disagreement,
  // and float finite-time vs periodic-21 band disagreement.
  const f64PrecisionDisagree = r64.status !== "OK" || r64.bounded !== exactTraceBounded;
  const f32PrecisionDisagree = r32.status !== "OK" || r32.bounded !== exactTraceBounded;
  const exactFiniteVsPeriodic21Disagree = exactTraceBounded !== exactInPeriodic21Band;
  const f64Periodic21Disagree = r64.status !== "OK" || r64.bounded !== exactInPeriodic21Band;
  const f32Periodic21Disagree = r32.status !== "OK" || r32.bounded !== exactInPeriodic21Band;

  return {
    sampleIndex,
    sweepIndex: point.sweepIndex,
    sweepIndexTuple: point.indexTuple.slice(),
    replicateIndex,
    replicates,
    seed: sampleSeed,
    lambdaVal,
    escapeSteps,
    escapeRadius,
    exactInvariantConserved,
    exactTransferTraceMatch,
    exactInPeriodic21Band,
    exactTraceBounded,
    f64TraceBounded: r64.bounded,
    f32TraceBounded: r32.bounded,
    f64InvariantDrift: r64.maxInvDrift,
    f32InvariantDrift: r32.maxInvDrift,
    f64PrecisionDisagree,
    f32PrecisionDisagree,
    exactFiniteVsPeriodic21Disagree,
    f64Periodic21Disagree,
    f32Periodic21Disagree,
    f64ExecutionStatus: r64.status,
    f32ExecutionStatus: r32.status,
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

export function summarizeExp10(samples, _recipe) {
  const groups = new Map();
  const lamSet = new Set();
  const stepSet = new Set();

  let allExactInvariantConserved = true;
  let allExactTransferTraceMatch = true;
  let f64DisagreeCount = 0;
  let f32DisagreeCount = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    lamSet.add(s.lambdaVal);
    stepSet.add(s.escapeSteps);
    if (!s.exactInvariantConserved) allExactInvariantConserved = false;
    if (!s.exactTransferTraceMatch) allExactTransferTraceMatch = false;
    if (s.f64Periodic21Disagree) f64DisagreeCount++;
    if (s.f32Periodic21Disagree) f32DisagreeCount++;

    const key = "lambdaVal=" + s.lambdaVal + "|escapeSteps=" + s.escapeSteps;
    let bucket = groups.get(key);
    if (!bucket) {
      bucket = { key, lambdaVal: s.lambdaVal, escapeSteps: s.escapeSteps, rows: [] };
      groups.set(key, bucket);
    }
    bucket.rows.push(s);
  }

  const ordered = Array.from(groups.values()).sort((a, b) =>
    a.lambdaVal !== b.lambdaVal ? a.lambdaVal - b.lambdaVal : a.escapeSteps - b.escapeSteps
  );

  const stratified = ordered.map((g) => ({
    key: g.key,
    lambdaVal: g.lambdaVal,
    escapeSteps: g.escapeSteps,
    n: g.rows.length,
    exactInPeriodic21Band: rateWilsonBlock(g.rows, "exactInPeriodic21Band"),
    f64PrecisionDisagree: rateWilsonBlock(g.rows, "f64PrecisionDisagree"),
    f32PrecisionDisagree: rateWilsonBlock(g.rows, "f32PrecisionDisagree"),
    exactFiniteVsPeriodic21Disagree: rateWilsonBlock(g.rows, "exactFiniteVsPeriodic21Disagree"),
    f64Periodic21Disagree: rateWilsonBlock(g.rows, "f64Periodic21Disagree"),
    f32Periodic21Disagree: rateWilsonBlock(g.rows, "f32Periodic21Disagree"),
    pairedF32vsF64: pairedDiscordanceBlock(g.rows, "f32Periodic21Disagree", "f64Periodic21Disagree"),
    f64InvariantDrift: finiteDistBlock(g.rows.map((r) => r.f64InvariantDrift)),
    f32InvariantDrift: finiteDistBlock(g.rows.map((r) => r.f32InvariantDrift)),
  }));

  const nTotal = samples.length;
  return {
    count: nTotal,
    lambdaVals: Array.from(lamSet).sort((a, b) => a - b),
    escapeStepsList: Array.from(stepSet).sort((a, b) => a - b),
    stratified,
    pooledDescriptive: {
      note: "Descriptive pooled tallies across heterogeneous (lambdaVal, escapeSteps) cells; no pooled Wilson CIs.",
      n: nTotal,
      f64DisagreeCount,
      f64DisagreeRate: nTotal > 0 ? f64DisagreeCount / nTotal : 0,
      f32DisagreeCount,
      f32DisagreeRate: nTotal > 0 ? f32DisagreeCount / nTotal : 0,
      f64InvariantDrift: finiteDistBlock(samples.map((r) => r.f64InvariantDrift)),
      f32InvariantDrift: finiteDistBlock(samples.map((r) => r.f32InvariantDrift)),
    },
    invariants: {
      allExactInvariantConserved,
      allExactTransferTraceMatch,
    },
  };
}

export function evaluateExp10Status(summary) {
  if (!summary || summary.count === 0) {
    return { status: "INCOMPLETE", errors: ["EXP-10-001 computed zero samples"], warnings: [] };
  }
  const inv = summary.invariants;
  if (!inv || !inv.allExactInvariantConserved || !inv.allExactTransferTraceMatch) {
    return { status: "FAIL", errors: ["EXP-10-001 Fricke-Vogt / transfer-matrix invariants failed"], warnings: [] };
  }
  return { status: "PASS", errors: [], warnings: [] };
}

/* ---------- Strict integrity verifiers (B26) ---------- */

export function verifyExp10Sample(s, ctx, reportError) {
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
  if (!EXP10_EXEC_STATUS_CODES.includes(s.f64ExecutionStatus)) {
    reportError(sp + ".f64ExecutionStatus", "INVALID_STATUS_CODE", "unknown f64ExecutionStatus");
  }
  if (!EXP10_EXEC_STATUS_CODES.includes(s.f32ExecutionStatus)) {
    reportError(sp + ".f32ExecutionStatus", "INVALID_STATUS_CODE", "unknown f32ExecutionStatus");
  }
  if (ctx && ctx.identityValid && ctx.recipe && ctx.expectedSweepValues && ctx.expectedSeed) {
    const expected = executeExp10Sample({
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
          "EXP-10-001 sample field " + k + " differs from deterministic recomputation");
      }
    }
  }
}

export function verifyExp10Summary(r, _ctx, reportError) {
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
  const recomputed = summarizeExp10(results, r.recipe);
  if (!canonicalEqual(s, recomputed)) {
    reportError("$.summary", "SUMMARY_INCONSISTENT", "EXP-10-001 summary does not match recomputed samples");
  }
  const expectedEval = evaluateExp10Status(recomputed);
  if (r.status === "PASS" && expectedEval.status !== "PASS") {
    reportError("$.status", "STATUS_MISMATCH", "EXP-10-001 reports PASS while invariants evaluate to " + expectedEval.status);
  }
}
