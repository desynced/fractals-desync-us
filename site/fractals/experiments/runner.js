/* Headless experiment batch runner for fractals.desync.us v1.4 (Packet P1b).
 * Runs identically in Node, the browser main thread, and a module Worker.
 *
 * Pipeline: validate recipe (schema.js) -> budget preflight -> deterministic
 * Cartesian sweep expansion -> per-sample kernel with domain-separated seeds
 * (deriveSampleSeed) -> canonical-order assembly -> summary statistics ->
 * validated report with recipeHash, deterministic resultHash, and a separate
 * run manifest.
 *
 * Cancellation: options.signal (AbortSignal) is checked between chunks and
 * the loop yields cooperatively with setTimeout(0), so an abort settles well
 * under 250 ms and returns a schema-valid report with status INCOMPLETE and
 * the partial samples (never PASS).
 *
 * Research experiments EXP-01-001 .. EXP-14-001 are registered but not yet
 * implemented; running them returns an honest NOT_IMPLEMENTED report.
 * Only the deterministic smoke fixture EXP-00-SMOKE executes in P1.
 * Pure ES module. Bare relative imports only. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { getExperimentById, SMOKE_EXPERIMENT } from "./registry.js";
import { EXPERIMENT_SCHEMA_VERSION, validateExperimentRecipe, validateExperimentReport } from "./schema.js";
import { createPrng, deriveSampleSeed } from "./prng.js";
import { computeRecipeHash, computeDeterministicResultHash, createRunManifest } from "./provenance.js";
import { welfordSummary, kahanSumValues, quantileR7, compareResiduals } from "./stats.js";

export const RUNNER_VERSION = 1;
export const DEFAULT_CHUNK_SIZE = 256;
export const SMOKE_DEFAULT_TOLERANCE = Object.freeze({ atol: 1e-12, rtol: 0 });

/* Canonical smoke recipe shared by the CLI, the browser drawer, /research,
 * and tests. getDefaultSmokeRecipe() returns a mutable deep copy.
 */
export const DEFAULT_SMOKE_RECIPE = Object.freeze({
  experimentSchemaVersion: EXPERIMENT_SCHEMA_VERSION,
  experimentId: SMOKE_EXPERIMENT.id,
  backend: "cpu-f64",
  precision: "float64",
  seed: SMOKE_EXPERIMENT.definition.defaultSeed,
  replicates: 4,
  sweep: Object.freeze([Object.freeze({ name: "x", values: Object.freeze([0, 0.25, 0.5, 0.75, 1]) })]),
  parameters: Object.freeze({ residualAtol: 1e-12, residualRtol: 0 }),
});

export function getDefaultSmokeRecipe() {
  return JSON.parse(JSON.stringify(DEFAULT_SMOKE_RECIPE));
}

function nowMs() {
  if (typeof performance !== "undefined" && performance && typeof performance.now === "function") return performance.now();
  return Date.now();
}

function yieldToEventLoop() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function recipeForHash(normalized) {
  // Hash the normalized recipe without the derived sweepPointCount field so
  // the recipe hash depends only on recipe content.
  const out = {};
  for (const k of Object.keys(normalized)) {
    if (k === "sweepPointCount") continue;
    out[k] = normalized[k];
  }
  return out;
}

/* Deterministic Cartesian expansion. The last axis varies fastest.
 * Returns an array of points { sweepIndex, indexTuple, values } where values
 * maps axis name -> axis value.
 */
export function expandSweep(sweep) {
  const axes = Array.isArray(sweep) ? sweep : [];
  if (axes.length === 0) return [{ sweepIndex: 0, indexTuple: [], values: {} }];
  let points = [{ indexTuple: [], values: {} }];
  for (let a = 0; a < axes.length; a++) {
    const axis = axes[a];
    const next = [];
    for (let p = 0; p < points.length; p++) {
      for (let j = 0; j < axis.values.length; j++) {
        const vals = Object.assign({}, points[p].values);
        vals[axis.name] = axis.values[j];
        next.push({ indexTuple: points[p].indexTuple.concat([j]), values: vals });
      }
    }
    points = next;
  }
  return points.map((pt, i) => ({ sweepIndex: i, indexTuple: pt.indexTuple, values: pt.values }));
}

/* Validate an optional evaluation order: a permutation of [0, total). */
function validateSampleOrder(order, total) {
  if (order == null) {
    const out = new Array(total);
    for (let i = 0; i < total; i++) out[i] = i;
    return out;
  }
  if (!Array.isArray(order) || order.length !== total) {
    throw new RangeError("sampleOrder must be a permutation array of length " + total);
  }
  const seen = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    const v = order[i];
    if (!Number.isSafeInteger(v) || v < 0 || v >= total || seen[v]) {
      throw new RangeError("sampleOrder must be a permutation of 0.." + (total - 1));
    }
    seen[v] = 1;
  }
  return order.slice();
}

function isFiniteNumber(v) {
  return typeof v === "number" && Number.isFinite(v);
}

/* EXP-00-SMOKE kernel. y = x * x + 0.5 * u with u from the per-sample PRNG.
 * Per sample the runner also records the harmonic term h = 1 / (k + 1) with
 * k = sweepIndex + replicateIndex, the lattice residual y - x * x, and the
 * harmonic residual (y - x * x) - h. The residual check compares the lattice
 * residual against the reference 0.5 * u with the componentwise
 * atol + rtol * |ref| comparator.
 */
function smokeSample(recipe, recipeHash, point, replicateIndex, linearIndex, replicates) {
  const seedHex = deriveSampleSeed(recipeHash, point.indexTuple, replicateIndex);
  const prng = createPrng(seedHex);
  const u = prng.nextFloat();
  // No fallback x value: schema validation rejects smoke recipes without a
  // finite numeric x axis, and an invalid value reaching execution fails.
  const x = point.values.x;
  if (!isFiniteNumber(x)) {
    throw new ExperimentRecipeError([{
      path: "$.sweep", code: "INVALID_SWEEP_VALUE",
      message: "EXP-00-SMOKE sample has no finite numeric x value",
    }]);
  }
  const k = point.sweepIndex + replicateIndex;
  const harmonic = 1 / (k + 1);
  const y = x * x + 0.5 * u;
  // Lattice residual: distance from the deterministic lattice value x * x.
  const latticeResidual = y - x * x;
  // Harmonic residual: lattice residual minus the harmonic term 1 / (k + 1).
  const harmonicResidual = latticeResidual - harmonic;
  return {
    sampleIndex: linearIndex,
    sweepIndex: point.sweepIndex,
    sweepIndexTuple: point.indexTuple.slice(),
    replicateIndex,
    seed: seedHex,
    x,
    u,
    harmonic,
    y,
    latticeResidual,
    harmonicResidual,
    replicates,
  };
}

function summarizeSmoke(samples, recipe) {
  const ys = samples.map((s) => s.y);
  const residuals = samples.map((s) => s.latticeResidual);
  const refs = samples.map((s) => 0.5 * s.u);
  const w = welfordSummary(ys);
  const ks = kahanSumValues(ys);
  const q = (p) => quantileR7(ys, p).value;
  const p = recipe.parameters || {};
  // Defaults apply only when a tolerance is omitted. Invalid tolerances are
  // rejected by schema validation; if one reaches execution, fail cleanly
  // instead of silently substituting the default.
  const tol = (name, dflt) => {
    if (!Object.hasOwn(p, name) || p[name] === undefined) return dflt;
    const v = p[name];
    if (!isFiniteNumber(v) || v < 0) {
      throw new ExperimentRecipeError([{
        path: "$.parameters." + name, code: "INVALID_PARAMETER",
        message: name + " must be a finite non-negative number",
      }]);
    }
    return v;
  };
  const atol = tol("residualAtol", SMOKE_DEFAULT_TOLERANCE.atol);
  const rtol = tol("residualRtol", SMOKE_DEFAULT_TOLERANCE.rtol);
  const check = samples.length ? compareResiduals(residuals, refs, { atol, rtol }) : null;
  return {
    count: ys.length,
    mean: w.ok === false ? null : w.mean,
    sampleVariance: w.sampleVariance === undefined ? null : w.sampleVariance,
    sampleStd: w.sampleStd === undefined ? null : w.sampleStd,
    min: w.ok === false ? null : w.min,
    max: w.ok === false ? null : w.max,
    sum: ks.sum,
    kahanSum: ks.kahanSum,
    q25: q(0.25),
    median: q(0.5),
    q75: q(0.75),
    residualCheck: check ? {
      pass: check.pass,
      count: check.count,
      failedCount: check.failedCount,
      maxAbsError: check.maxAbsError,
      atol,
      rtol,
    } : null,
  };
}

function baseReport(recipe, recipeHash) {
  return {
    experimentSchemaVersion: EXPERIMENT_SCHEMA_VERSION,
    experimentId: recipe.experimentId,
    status: "INCONCLUSIVE",
    recipe: recipeForHash(recipe),
    recipeHash,
    resultHash: null,
    sweepPointCount: recipe.sweepPointCount,
    sampleCount: recipe.sweepPointCount * recipe.replicates,
    completedSamples: 0,
    results: [],
    summary: {},
    warnings: [],
    errors: [],
  };
}

function finalize(report, manifestMeta, t0, startedAt) {
  const finishedAt = new Date().toISOString();
  const elapsedMs = Math.max(0, nowMs() - t0);
  report.generatedAt = finishedAt;
  report.elapsedMs = elapsedMs;
  report.resultHash = computeDeterministicResultHash(report);
  report.manifest = createRunManifest(Object.assign({
    startedAt,
    finishedAt,
    elapsedMs,
    engine: "fractals-experiments",
    engineVersion: "runner-" + RUNNER_VERSION,
    backend: report.recipe.backend || null,
    precision: report.recipe.precision || null,
    cancelled: report.status === "INCOMPLETE",
  }, manifestMeta || {}));
  const v = validateExperimentReport(report);
  if (!v.ok) {
    throw new Error("runner produced an invalid report: " + JSON.stringify(v.errors));
  }
  return report;
}

export class ExperimentRecipeError extends Error {
  constructor(errors) {
    super("invalid experiment recipe: " + errors.map((e) => e.path + " " + e.code + " " + e.message).join("; "));
    this.name = "ExperimentRecipeError";
    this.errors = errors;
  }
}

/* Run an experiment recipe. Returns a Promise of a schema-valid report.
 * options:
 *   signal       AbortSignal; abort -> status INCOMPLETE with partial samples
 *   onProgress   ({ completedSamples, sampleCount, fraction }) callback
 *   chunkSize    samples per cooperative chunk (default 256)
 *   sampleOrder  permutation of linear sample indices (testing only; never
 *                changes results because seeds derive from sample identity)
 *   manifest     extra manifest metadata (runId, commit, build, notes, ...)
 *   throwOnInvalidRecipe  default true; false returns { ok: false, errors }
 */
export async function runExperiment(recipeInput, options = {}) {
  const t0 = nowMs();
  const startedAt = new Date().toISOString();
  const v = validateExperimentRecipe(recipeInput);
  if (!v.ok) {
    if (options.throwOnInvalidRecipe === false) return { ok: false, errors: v.errors };
    throw new ExperimentRecipeError(v.errors);
  }
  const recipe = v.value;
  const recipeHash = computeRecipeHash(recipeForHash(recipe));
  const exp = getExperimentById(recipe.experimentId);
  const manifestMeta = options.manifest && typeof options.manifest === "object" ? options.manifest : {};
  const report = baseReport(recipe, recipeHash);

  // Budget preflight (counts are enforced by schema validation; re-check
  // defensively so a future schema change cannot bypass the budget).
  const budget = recipe.budget || {};
  if (budget.maxSweepPoints !== undefined && recipe.sweepPointCount > budget.maxSweepPoints) {
    throw new ExperimentRecipeError([{ path: "$.sweep", code: "SWEEP_BUDGET_EXCEEDED", message: "sweep exceeds budget" }]);
  }
  if (budget.maxSamples !== undefined && report.sampleCount > budget.maxSamples) {
    throw new ExperimentRecipeError([{ path: "$.replicates", code: "SAMPLE_BUDGET_EXCEEDED", message: "samples exceed budget" }]);
  }

  if (!exp || !exp.isSmokeFixture) {
    report.status = "NOT_IMPLEMENTED";
    report.warnings.push(recipe.experimentId + " is registered but not implemented in this build; no samples were computed.");
    report.summary = { implemented: false, plannedPacket: exp && exp.extensions ? exp.extensions.plannedPacket : null };
    return finalize(report, manifestMeta, t0, startedAt);
  }
  if (recipe.backend !== "cpu-f64") {
    report.status = "UNSUPPORTED";
    report.warnings.push("backend " + recipe.backend + " is not supported by the smoke fixture");
    return finalize(report, manifestMeta, t0, startedAt);
  }

  const points = expandSweep(recipe.sweep);
  const replicates = recipe.replicates;
  const total = points.length * replicates;
  const order = validateSampleOrder(options.sampleOrder, total);
  let chunkSize = Number.isSafeInteger(options.chunkSize) && options.chunkSize >= 1 ? options.chunkSize : DEFAULT_CHUNK_SIZE;
  const signal = options.signal || null;
  const onProgress = typeof options.onProgress === "function" ? options.onProgress : null;
  const maxWallMs = budget.maxWallMs;

  const slots = new Array(total);
  let completed = 0;
  let cancelled = false;
  let timedOut = false;
  let pos = 0;

  if (signal && signal.aborted) cancelled = true;
  while (!cancelled && pos < total) {
    const end = Math.min(total, pos + chunkSize);
    for (; pos < end; pos++) {
      const linear = order[pos];
      const sweepIndex = Math.floor(linear / replicates);
      const rep = linear % replicates;
      slots[linear] = smokeSample(recipe, recipeHash, points[sweepIndex], rep, linear, replicates);
      completed++;
    }
    if (onProgress) {
      try { onProgress({ completedSamples: completed, sampleCount: total, fraction: total ? completed / total : 1 }); } catch (_) { /* ignore callback errors */ }
    }
    if (pos < total) {
      await yieldToEventLoop();
      if (signal && signal.aborted) cancelled = true;
      else if (maxWallMs !== undefined && nowMs() - t0 > maxWallMs) timedOut = true;
      if (timedOut) break;
    }
  }
  if (!cancelled && !timedOut && signal && signal.aborted && completed < total) cancelled = true;

  const samples = [];
  for (let i = 0; i < total; i++) if (slots[i] !== undefined) samples.push(slots[i]);
  report.results = samples;
  report.completedSamples = samples.length;

  if (cancelled) {
    report.status = "INCOMPLETE";
    report.warnings.push("run cancelled after " + samples.length + " of " + total + " samples");
    report.summary = samples.length ? summarizeSmoke(samples, recipe) : {};
  } else if (timedOut) {
    report.status = "INCOMPLETE";
    report.warnings.push("wall-clock budget maxWallMs " + maxWallMs + " exceeded after " + samples.length + " of " + total + " samples");
    report.summary = samples.length ? summarizeSmoke(samples, recipe) : {};
  } else {
    report.summary = summarizeSmoke(samples, recipe);
    const rc = report.summary.residualCheck;
    report.status = rc && rc.pass ? "PASS" : "FAIL";
    if (report.status === "FAIL") report.errors.push("smoke residual check failed");
  }
  return finalize(report, manifestMeta, t0, startedAt);
}

/* Synchronous convenience wrapper is intentionally not provided: the runner
 * yields cooperatively so cancellation and progress stay responsive.
 */
