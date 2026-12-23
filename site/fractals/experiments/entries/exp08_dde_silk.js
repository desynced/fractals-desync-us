/* EXP-08-001: Delay-Differential Silk Attractor -- Numerical Bifurcation Reproducibility.
 *
 * Tests which dynamical regimes (fixed point vs oscillatory/chaotic) of the algebraic-rational
 * Mackey-Glass DDE:
 *   dx/dt = beta * x(t - tau) / (1 + x(t - tau)^10) - gamma * x(t)
 *   (beta = 0.2, gamma = 0.1, exact positive equilibrium x* = 1, Hopf threshold tau_c ~ 4.708)
 * survive coarse step-size dt and Forward Euler vs RK4 discretization compared against a
 * refined RK4 reference integrator (dtRef = 0.05) and exact algebraic linear-stability baseline.
 *
 * Zero transcendental Math.* calls: uses only +, -, *, /, Math.sqrt, Math.abs for bit-exact
 * CLI == Chromium == WebKit parity.
 *
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { createPrng } from "../prng.js";
import { welfordSummary, quantileR7, wilsonInterval } from "../stats.js";

export const EXP08_ID = "EXP-08-001";
export const EXP08_IMPLEMENTATION_VERSION = "1.0.0";

export const EXP08_EXEC_STATUS_CODES = Object.freeze([
  "OK",
  "NONFINITE_VALUE",
  "BLOWUP",
]);

export const EXP08_REGIMES = Object.freeze([
  "FIXED_POINT",
  "OSCILLATORY",
  "BLOWUP",
]);

const MG_BETA = 0.2;
const MG_GAMMA = 0.1;
const DT_REF = 0.05;
const T_HORIZON = 80.0;

export const EXP08_DEFAULT_BUDGET = Object.freeze({
  maxSweepPoints: 10000,
  maxSamples: 20000,
  maxReplicates: 1000,
  maxWallMs: 120000,
});

export const EXP08_PARAMETER_SCHEMA = Object.freeze({
  oscTol: Object.freeze({
    type: "number",
    min: 1e-6,
    max: 0.5,
    description: "Tail amplitude threshold separating FIXED_POINT from OSCILLATORY regimes",
  }),
});

export const EXP08_SWEEP_SCHEMA = Object.freeze({
  tau: Object.freeze({
    type: "integer",
    min: 1,
    max: 30,
    description: "Delay time tau (tau < 4.71 subcritical, tau > 4.71 supercritical)",
  }),
  dt: Object.freeze({
    type: "number",
    min: 0.05,
    max: 2.0,
    description: "Coarse integration step size dt (must divide 1 evenly or be in [0.05, 2.0])",
  }),
});

export const EXP08_METRIC_SCHEMA = Object.freeze([
  "exactEquilibriumVerified",
  "exactLinearHopfConsistent",
  "refRegime",
  "rk4Regime",
  "eulerRegime",
  "refTailAmp",
  "rk4TailAmp",
  "eulerTailAmp",
  "rk4AmpRelErr",
  "eulerAmpRelErr",
  "rk4RegimeDisagrees",
  "eulerRegimeDisagrees",
  "rk4ExecutionStatus",
  "eulerExecutionStatus",
]);

const SAMPLE_KEYS = Object.freeze([
  "sampleIndex",
  "sweepIndex",
  "sweepIndexTuple",
  "replicateIndex",
  "replicates",
  "seed",
  "tau",
  "dt",
  "oscTol",
  "exactEquilibriumVerified",
  "exactLinearHopfConsistent",
  "refRegime",
  "rk4Regime",
  "eulerRegime",
  "refTailAmp",
  "rk4TailAmp",
  "eulerTailAmp",
  "rk4AmpRelErr",
  "eulerAmpRelErr",
  "rk4RegimeDisagrees",
  "eulerRegimeDisagrees",
  "rk4ExecutionStatus",
  "eulerExecutionStatus",
]);

const SUMMARY_KEYS = Object.freeze([
  "count",
  "taus",
  "dts",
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

/* ---------- Fail-closed dimension guard (B33, Refinement C) ---------- */

export function checkHistoryDim(hist, minLen, label) {
  if (!Array.isArray(hist) || hist.length < minLen) {
    throw new Error("EXP08_DIM_MISMATCH: " + (label || "history") + " must have length >= " + minLen);
  }
}

/* ---------- Algebraic Mackey-Glass RHS (zero transcendentals) ---------- */

export function mgRhs(x, xDelay) {
  if (!isFiniteNumber(x) || !isFiniteNumber(xDelay)) return Number.NaN;
  const x2 = xDelay * xDelay;
  const x4 = x2 * x2;
  const x8 = x4 * x4;
  const x10 = x8 * x2;
  const denom = 1.0 + x10;
  if (!isFiniteNumber(denom) || denom === 0) return Number.NaN;
  const out = (MG_BETA * xDelay) / denom - MG_GAMMA * x;
  return isFiniteNumber(out) ? out : Number.NaN;
}

export function integrateDde(method, tau, dt, tHorizon, xInit, oscTol) {
  if (!isFiniteNumber(tau) || !isFiniteNumber(dt) || !isFiniteNumber(xInit) || dt <= 0 || tau <= 0) {
    return { status: "NONFINITE_VALUE", regime: "BLOWUP", tailAmp: null };
  }
  const steps = Math.round(tHorizon / dt);
  const delayStepsExact = tau / dt;
  const delaySteps = Math.max(1, Math.floor(delayStepsExact));
  const frac = delayStepsExact - delaySteps;
  const histLen = delaySteps + 2;
  const buf = new Array(histLen + steps + 2);
  for (let i = 0; i < histLen; i++) buf[i] = xInit;
  checkHistoryDim(buf, histLen, "integrateDde.buf");

  function sampleDelay(idx, subFrac) {
    // Linear interpolation in history buffer at (idx - delayStepsExact + subFrac)
    const pos = idx - delayStepsExact + subFrac;
    const i0 = Math.floor(pos);
    const alpha = pos - i0;
    const v0 = buf[i0 < 0 ? 0 : i0];
    const v1 = buf[(i0 + 1) < 0 ? 0 : (i0 + 1)];
    if (!isFiniteNumber(v0) || !isFiniteNumber(v1)) return Number.NaN;
    return v0 + alpha * (v1 - v0);
  }

  let cur = histLen - 1;
  const tailStart = histLen - 1 + Math.floor(steps / 2);
  let tailMin = Number.POSITIVE_INFINITY;
  let tailMax = Number.NEGATIVE_INFINITY;

  for (let s = 0; s < steps; s++) {
    const x = buf[cur];
    if (!isFiniteNumber(x)) return { status: "NONFINITE_VALUE", regime: "BLOWUP", tailAmp: null };
    if (Math.abs(x) > 100.0) return { status: "BLOWUP", regime: "BLOWUP", tailAmp: null };

    let xNext;
    if (method === "euler") {
      const xd = sampleDelay(cur, 0.0);
      const k1 = mgRhs(x, xd);
      if (!isFiniteNumber(k1)) return { status: "NONFINITE_VALUE", regime: "BLOWUP", tailAmp: null };
      xNext = x + dt * k1;
    } else {
      // RK4 with linear delay-history interpolation
      const xd1 = sampleDelay(cur, 0.0);
      const k1 = mgRhs(x, xd1);
      const xd2 = sampleDelay(cur, 0.5);
      const k2 = mgRhs(x + 0.5 * dt * k1, xd2);
      const k3 = mgRhs(x + 0.5 * dt * k2, xd2);
      const xd4 = sampleDelay(cur, 1.0);
      const k4 = mgRhs(x + dt * k3, xd4);
      if (!isFiniteNumber(k1) || !isFiniteNumber(k2) || !isFiniteNumber(k3) || !isFiniteNumber(k4)) {
        return { status: "NONFINITE_VALUE", regime: "BLOWUP", tailAmp: null };
      }
      xNext = x + (dt / 6.0) * (k1 + 2.0 * k2 + 2.0 * k3 + k4);
    }

    if (!isFiniteNumber(xNext)) return { status: "NONFINITE_VALUE", regime: "BLOWUP", tailAmp: null };
    if (Math.abs(xNext) > 100.0) return { status: "BLOWUP", regime: "BLOWUP", tailAmp: null };

    cur++;
    buf[cur] = xNext;
    if (cur >= tailStart) {
      if (xNext < tailMin) tailMin = xNext;
      if (xNext > tailMax) tailMax = xNext;
    }
  }

  const tailAmp = tailMax - tailMin;
  if (!isFiniteNumber(tailAmp)) return { status: "NONFINITE_VALUE", regime: "BLOWUP", tailAmp: null };
  const regime = tailAmp < oscTol ? "FIXED_POINT" : "OSCILLATORY";
  return { status: "OK", regime, tailAmp };
}

/* ---------- Recipe, validation, workload ---------- */

export function buildDefaultExp08Recipe() {
  return {
    experimentSchemaVersion: 1,
    experimentId: EXP08_ID,
    backend: "cpu-f64",
    precision: "float64",
    seed: 20260801,
    replicates: 4,
    sweep: [
      { name: "tau", values: [3, 7, 17] },
      { name: "dt", values: [0.5, 0.25] },
    ],
    parameters: {
      oscTol: 0.02,
    },
    budget: Object.assign({}, EXP08_DEFAULT_BUDGET),
  };
}

export function estimateExp08Workload(recipe) {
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
    estimatedWorkUnits: samples * 2000,
  };
}

export function validateExp08Params(params, path, report) {
  let n = 0;
  if (!isPlainObject(params)) return 0;
  if (Object.hasOwn(params, "oscTol")) {
    const t = params.oscTol;
    if (!isFiniteNumber(t) || t < 1e-6 || t > 0.5) {
      report(path + ".oscTol", "INVALID_PARAM", "oscTol must be a finite number in [1e-6, 0.5]");
      n++;
    }
  }
  return n;
}

export function validateExp08Sweep(sweep, path, report) {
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
    if (!Object.hasOwn(EXP08_SWEEP_SCHEMA, ax.name)) {
      report(ap + ".name", "UNKNOWN_SWEEP_AXIS", "unknown EXP-08-001 sweep axis " + ax.name);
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
      if (ax.name === "tau") {
        if (!Number.isInteger(v) || v < 1 || v > 30) {
          report(vp, "INVALID_SWEEP_VALUE", "tau must be an integer in [1, 30]");
          n++;
        }
      } else if (ax.name === "dt") {
        if (!isFiniteNumber(v) || v < 0.05 || v > 2.0) {
          report(vp, "INVALID_SWEEP_VALUE", "dt must be a finite number in [0.05, 2.0]");
          n++;
        }
      }
    }
  }
  return n;
}

/* ---------- Sample execution ---------- */

export function executeExp08Sample({ recipe, point, replicateIndex, sampleIndex, replicates, sampleSeed }) {
  const tau = point.values.tau !== undefined ? point.values.tau : 7;
  const dt = point.values.dt !== undefined ? point.values.dt : 0.5;
  const oscTol = recipe && recipe.parameters && Object.hasOwn(recipe.parameters, "oscTol")
    ? recipe.parameters.oscTol : 0.02;

  const prng = createPrng(sampleSeed);
  // Seeded constant initial history x(t) = 1 + sign * offset on [-tau, 0]
  const sign = prng.nextInt(2) === 0 ? -1 : 1;
  const offset = (5 + prng.nextInt(31)) / 100.0; // [0.05, 0.35]
  const xInit = 1.0 + sign * offset;

  const exactEquilibriumVerified = mgRhs(1.0, 1.0) === 0.0;

  const ref = integrateDde("rk4", tau, DT_REF, T_HORIZON, xInit, oscTol);
  const rk4 = integrateDde("rk4", tau, dt, T_HORIZON, xInit, oscTol);
  const euler = integrateDde("euler", tau, dt, T_HORIZON, xInit, oscTol);

  // Exact Hopf threshold for beta=0.2, gamma=0.1, n=10 is tau_c ~ 4.70766
  const exactLinearHopfConsistent =
    ref.status === "OK" &&
    ((tau <= 4 && ref.regime === "FIXED_POINT") ||
     (tau >= 6 && ref.regime === "OSCILLATORY") ||
     (tau === 5));

  const ampDenom = (ref.tailAmp !== null && ref.tailAmp > 1e-6) ? ref.tailAmp : 1.0;
  const rk4AmpRelErr = (ref.tailAmp !== null && rk4.tailAmp !== null)
    ? Math.abs(rk4.tailAmp - ref.tailAmp) / ampDenom : null;
  const eulerAmpRelErr = (ref.tailAmp !== null && euler.tailAmp !== null)
    ? Math.abs(euler.tailAmp - ref.tailAmp) / ampDenom : null;

  const rk4RegimeDisagrees = rk4.status !== "OK" || rk4.regime !== ref.regime;
  const eulerRegimeDisagrees = euler.status !== "OK" || euler.regime !== ref.regime;

  return {
    sampleIndex,
    sweepIndex: point.sweepIndex,
    sweepIndexTuple: point.indexTuple.slice(),
    replicateIndex,
    replicates,
    seed: sampleSeed,
    tau,
    dt,
    oscTol,
    exactEquilibriumVerified,
    exactLinearHopfConsistent,
    refRegime: ref.regime,
    rk4Regime: rk4.regime,
    eulerRegime: euler.regime,
    refTailAmp: ref.tailAmp,
    rk4TailAmp: rk4.tailAmp,
    eulerTailAmp: euler.tailAmp,
    rk4AmpRelErr,
    eulerAmpRelErr,
    rk4RegimeDisagrees,
    eulerRegimeDisagrees,
    rk4ExecutionStatus: rk4.status,
    eulerExecutionStatus: euler.status,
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

export function summarizeExp08(samples, _recipe) {
  const groups = new Map();
  const tauSet = new Set();
  const dtSet = new Set();

  let allEquilibriumVerified = true;
  let allHopfConsistent = true;
  let rk4DisagreeCount = 0;
  let eulerDisagreeCount = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    tauSet.add(s.tau);
    dtSet.add(s.dt);
    if (!s.exactEquilibriumVerified) allEquilibriumVerified = false;
    if (!s.exactLinearHopfConsistent) allHopfConsistent = false;
    if (s.rk4RegimeDisagrees) rk4DisagreeCount++;
    if (s.eulerRegimeDisagrees) eulerDisagreeCount++;

    const key = "tau=" + s.tau + "|dt=" + s.dt;
    let bucket = groups.get(key);
    if (!bucket) {
      bucket = { key, tau: s.tau, dt: s.dt, rows: [] };
      groups.set(key, bucket);
    }
    bucket.rows.push(s);
  }

  const ordered = Array.from(groups.values()).sort((a, b) =>
    a.tau !== b.tau ? a.tau - b.tau : a.dt - b.dt
  );

  const stratified = ordered.map((g) => ({
    key: g.key,
    tau: g.tau,
    dt: g.dt,
    n: g.rows.length,
    rk4RegimeDisagrees: rateWilsonBlock(g.rows, "rk4RegimeDisagrees"),
    eulerRegimeDisagrees: rateWilsonBlock(g.rows, "eulerRegimeDisagrees"),
    pairedEulerVsRk4: pairedDiscordanceBlock(g.rows, "eulerRegimeDisagrees", "rk4RegimeDisagrees"),
    rk4AmpRelErr: finiteDistBlock(g.rows.map((r) => r.rk4AmpRelErr)),
    eulerAmpRelErr: finiteDistBlock(g.rows.map((r) => r.eulerAmpRelErr)),
  }));

  const nTotal = samples.length;
  return {
    count: nTotal,
    taus: Array.from(tauSet).sort((a, b) => a - b),
    dts: Array.from(dtSet).sort((a, b) => a - b),
    stratified,
    pooledDescriptive: {
      note: "Descriptive pooled tallies across heterogeneous (tau, dt) cells; no pooled Wilson CIs.",
      n: nTotal,
      rk4DisagreeCount,
      rk4DisagreeRate: nTotal > 0 ? rk4DisagreeCount / nTotal : 0,
      eulerDisagreeCount,
      eulerDisagreeRate: nTotal > 0 ? eulerDisagreeCount / nTotal : 0,
      rk4AmpRelErr: finiteDistBlock(samples.map((r) => r.rk4AmpRelErr)),
      eulerAmpRelErr: finiteDistBlock(samples.map((r) => r.eulerAmpRelErr)),
    },
    invariants: {
      allEquilibriumVerified,
      allHopfConsistent,
    },
  };
}

export function evaluateExp08Status(summary) {
  if (!summary || summary.count === 0) {
    return { status: "INCOMPLETE", errors: ["EXP-08-001 computed zero samples"], warnings: [] };
  }
  const inv = summary.invariants;
  if (!inv || !inv.allEquilibriumVerified || !inv.allHopfConsistent) {
    return { status: "FAIL", errors: ["EXP-08-001 DDE equilibrium/Hopf stability invariants failed"], warnings: [] };
  }
  return { status: "PASS", errors: [], warnings: [] };
}

/* ---------- Strict integrity verifiers (B26) ---------- */

export function verifyExp08Sample(s, ctx, reportError) {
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
  if (!EXP08_EXEC_STATUS_CODES.includes(s.rk4ExecutionStatus)) {
    reportError(sp + ".rk4ExecutionStatus", "INVALID_STATUS_CODE", "unknown rk4ExecutionStatus");
  }
  if (!EXP08_EXEC_STATUS_CODES.includes(s.eulerExecutionStatus)) {
    reportError(sp + ".eulerExecutionStatus", "INVALID_STATUS_CODE", "unknown eulerExecutionStatus");
  }
  if (ctx && ctx.identityValid && ctx.recipe && ctx.expectedSweepValues && ctx.expectedSeed) {
    const expected = executeExp08Sample({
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
          "EXP-08-001 sample field " + k + " differs from deterministic recomputation");
      }
    }
  }
}

export function verifyExp08Summary(r, _ctx, reportError) {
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
  const recomputed = summarizeExp08(results, r.recipe);
  if (JSON.stringify(s) !== JSON.stringify(recomputed)) {
    reportError("$.summary", "SUMMARY_INCONSISTENT", "EXP-08-001 summary does not match recomputed samples");
  }
  const expectedEval = evaluateExp08Status(recomputed);
  if (r.status === "PASS" && expectedEval.status !== "PASS") {
    reportError("$.status", "STATUS_MISMATCH", "EXP-08-001 reports PASS while invariants evaluate to " + expectedEval.status);
  }
}
