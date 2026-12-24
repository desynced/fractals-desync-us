/* Headless experiment batch runner for fractals.desync.us v1.4 (Packet P1b + H2).
 * Runs identically in Node, the browser main thread, and a module Worker.
 *
 * Pipeline: validate recipe (schema.js) -> budget + memory/workload preflight ->
 * lazy Cartesian sweep indexing (no eager full-product allocation) -> per-sample
 * kernel with domain-separated seeds (deriveSampleSeed) -> time-bounded
 * cooperative slicing (~12 ms slice deadline) -> canonical-order assembly ->
 * summary statistics -> validated report with recipeHash, deterministic
 * resultHash, and an authoritative run manifest separated from caller annotations.
 *
 * Cancellation & deadlines: options.signal (AbortSignal) and budget.maxWallMs
 * are checked before execution, during execution, and before assigning final
 * PASS status so a late final chunk or abort never returns PASS.
 *
 * Research experiments EXP-01-001 .. EXP-14-001 are registered but not yet
 * implemented; running them returns an honest NOT_IMPLEMENTED report.
 * Only the deterministic smoke fixture EXP-00-SMOKE executes in P1.
 * Pure ES module. Bare relative imports only. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { getExperimentById, resolveExperimentExecutor, SMOKE_EXPERIMENT, createDefaultRecipe, DEFAULT_ESTIMATED_BYTES_PER_SAMPLE } from "./registry.js";
import { EXPERIMENT_SCHEMA_VERSION, validateExperimentRecipe, validateExperimentReport } from "./schema.js";
import { createPrng, deriveSampleSeed, PRNG_VERSION } from "./prng.js";
import { computeRecipeHash, computeDeterministicResultHash, createRunManifest, HASH_SCHEMA_VERSION } from "./provenance.js";
import { welfordSummary, kahanSumValues, quantileR7, compareResiduals } from "./stats.js";

export const RUNNER_VERSION = 1;
export const DEFAULT_CHUNK_SIZE = 256;
export const DEFAULT_SLICE_BUDGET_MS = 12;
export const DEFAULT_MAX_ESTIMATED_MEMORY_BYTES =
  (typeof window !== "undefined" || typeof WorkerGlobalScope !== "undefined")
    ? 64 * 1024 * 1024
    : 128 * 1024 * 1024;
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
  return createDefaultRecipe(SMOKE_EXPERIMENT.id);
}

function nowMs() {
  if (typeof performance !== "undefined" && performance && typeof performance.now === "function") return performance.now();
  return Date.now();
}

function yieldToEventLoop() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function isPlainObject(v) {
  if (v === null || typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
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

/* Lazy O(axes.length) Cartesian sweep indexer (B04 + B03 polish). The last axis
 * varies fastest. Computes each sweep point on demand without materializing the
 * full Cartesian product array in memory. Uses Object.create(null) and
 * Object.defineProperty so prototype-sensitive axis names such as "__proto__"
 * can never hit prototype setters, and enforces registry-owned sweepSchema
 * axis names when provided.
 */
export function createSweepIndexer(sweep, options = {}) {
  const axes = Array.isArray(sweep) ? sweep : [];
  const sweepSchema = options && isPlainObject(options.sweepSchema) ? options.sweepSchema : null;
  const allowedAxisNames = options && Array.isArray(options.allowedAxisNames)
    ? new Set(options.allowedAxisNames)
    : (sweepSchema && sweepSchema.allowAdditionalAxes === false && isPlainObject(sweepSchema.axes)
      ? new Set(Object.keys(sweepSchema.axes))
      : null);
  if (axes.length === 0) {
    return {
      count: 1,
      axisCount: 0,
      at(sweepIndex) {
        if (!Number.isSafeInteger(sweepIndex) || sweepIndex !== 0) {
          throw new RangeError("sweepIndex out of range: " + sweepIndex);
        }
        return { sweepIndex: 0, indexTuple: [], values: Object.create(null) };
      },
    };
  }
  for (let a = 0; a < axes.length; a++) {
    const name = axes[a] && axes[a].name;
    if (typeof name !== "string" || name.length === 0) {
      throw new RangeError("sweep axis[" + a + "] must have a non-empty string name");
    }
    if (allowedAxisNames && !allowedAxisNames.has(name)) {
      throw new RangeError("sweep axis name not permitted by registry schema: " + name);
    }
  }
  const lengths = new Array(axes.length);
  const strides = new Array(axes.length);
  let total = 1;
  for (let a = axes.length - 1; a >= 0; a--) {
    const len = Array.isArray(axes[a].values) ? axes[a].values.length : 0;
    lengths[a] = len;
    strides[a] = total;
    total *= len;
  }
  return {
    count: total,
    axisCount: axes.length,
    at(sweepIndex) {
      if (!Number.isSafeInteger(sweepIndex) || sweepIndex < 0 || sweepIndex >= total) {
        throw new RangeError("sweepIndex out of range: " + sweepIndex);
      }
      const indexTuple = new Array(axes.length);
      const values = Object.create(null);
      let rem = sweepIndex;
      for (let a = 0; a < axes.length; a++) {
        const stride = strides[a];
        const idx = Math.floor(rem / stride);
        rem -= idx * stride;
        indexTuple[a] = idx;
        Object.defineProperty(values, axes[a].name, {
          value: axes[a].values[idx],
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
      return { sweepIndex, indexTuple, values };
    },
  };
}

/* Lazy generator over sweep points (last axis varies fastest). */
export function* iterateSweep(sweep) {
  const indexer = createSweepIndexer(sweep);
  for (let i = 0; i < indexer.count; i++) {
    yield indexer.at(i);
  }
}

/* Deterministic Cartesian expansion kept for callers and tests that want an
 * explicit array of small sweeps. Built on top of createSweepIndexer.
 */
export function expandSweep(sweep) {
  const indexer = createSweepIndexer(sweep);
  const out = new Array(indexer.count);
  for (let i = 0; i < indexer.count; i++) out[i] = indexer.at(i);
  return out;
}

/* Validate an optional evaluation order: a permutation of [0, total). */
function validateSampleOrder(order, total) {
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
  const latticeResidual = y - x * x;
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

function detectDefaultExecutionMode() {
  if (typeof WorkerGlobalScope !== "undefined" && typeof self !== "undefined" && self instanceof WorkerGlobalScope) {
    return "worker";
  }
  return "inline";
}

function buildAuthoritativeManifest(report, options, exp, t0, startedAt, finishedAt, elapsedMs, incompleteReason, executorProv) {
  const manifestMeta = options.manifest && isPlainObject(options.manifest) ? options.manifest : {};
  const runtimeProv = options.runtimeProvenance && isPlainObject(options.runtimeProvenance) ? options.runtimeProvenance : {};
  const callerAnnotations = options.annotations && isPlainObject(options.annotations)
    ? options.annotations
    : (manifestMeta.annotations && isPlainObject(manifestMeta.annotations) ? manifestMeta.annotations : null);

  const executionMode = options.executionMode || runtimeProv.executionMode || manifestMeta.executionMode || detectDefaultExecutionMode();
  // B21: runtime provenance counts only when it carries actual non-null,
  // validated values. A failed /build-meta.json fetch yields
  // { commit: null, assetVersion: null, ... }, which must NOT be treated as
  // authoritative provenance.
  const isNonEmptyString = (v) => typeof v === "string" && v.trim().length > 0;
  const isFullGitSha = (v) => typeof v === "string" && /^[0-9a-f]{40}$/i.test(v.trim());
  const hasRuntimeCommit = isFullGitSha(runtimeProv.commit);
  const hasRuntimeDirty = typeof runtimeProv.dirty === "boolean";
  const callerCommitValid = isNonEmptyString(manifestMeta.commit);
  const callerDirtyValid = typeof manifestMeta.dirty === "boolean";
  const usedCallerCommitFallback = !hasRuntimeCommit && callerCommitValid;
  const usedCallerDirtyFallback = !hasRuntimeDirty && callerDirtyValid;
  const hasAnyRuntimeProv = hasRuntimeCommit || hasRuntimeDirty
    || isNonEmptyString(runtimeProv.assetVersion) || isNonEmptyString(runtimeProv.releaseStatus)
    || isNonEmptyString(runtimeProv.build);

  const commit = hasRuntimeCommit
    ? runtimeProv.commit.trim()
    : (callerCommitValid ? manifestMeta.commit : (isNonEmptyString(runtimeProv.commit) ? runtimeProv.commit.trim() : null));
  const dirty = hasRuntimeDirty ? runtimeProv.dirty : (callerDirtyValid ? manifestMeta.dirty : null);
  const assetVersion = runtimeProv.assetVersion !== undefined ? runtimeProv.assetVersion : (manifestMeta.assetVersion !== undefined ? manifestMeta.assetVersion : null);
  const releaseStatus = runtimeProv.releaseStatus !== undefined ? runtimeProv.releaseStatus : (manifestMeta.releaseStatus !== undefined ? manifestMeta.releaseStatus : null);
  const build = runtimeProv.build !== undefined ? runtimeProv.build : (manifestMeta.build !== undefined ? manifestMeta.build : null);
  const userAgent = runtimeProv.userAgent !== undefined
    ? runtimeProv.userAgent
    : (manifestMeta.userAgent !== undefined ? manifestMeta.userAgent : (typeof navigator !== "undefined" && navigator && navigator.userAgent ? navigator.userAgent : null));

  let commitSource = "none";
  if (hasRuntimeCommit) commitSource = "runtime-provenance";
  else if (usedCallerCommitFallback) commitSource = "caller-fallback";

  let provenanceTrust = "unknown";
  let authoritative = false;
  if (usedCallerCommitFallback || usedCallerDirtyFallback) {
    provenanceTrust = "self-reported";
    authoritative = false;
  } else if (hasAnyRuntimeProv) {
    provenanceTrust = "authoritative";
    authoritative = true;
  }

  const resolvedIncompleteReason = report.status === "INCOMPLETE"
    ? (incompleteReason || "interrupted")
    : null;

  const payload = {
    runId: manifestMeta.runId !== undefined ? manifestMeta.runId : (runtimeProv.runId !== undefined ? runtimeProv.runId : null),
    startedAt,
    finishedAt,
    elapsedMs,
    // Authoritative execution facts (cannot be overwritten by caller annotations)
    engine: "fractals-experiments",
    engineVersion: "runner-" + RUNNER_VERSION,
    experimentImplementationVersion: executorProv && executorProv.implementationVersion
      ? executorProv.implementationVersion
      : (exp && exp.implementationVersion ? exp.implementationVersion : "0.0.0-not-implemented"),
    commit,
    dirty,
    build,
    assetVersion,
    releaseStatus,
    backend: executorProv ? executorProv.backend : (report.status === "UNSUPPORTED" ? null : (report.recipe.backend || null)),
    precision: executorProv ? executorProv.precision : (report.status === "UNSUPPORTED" ? null : (report.recipe.precision || null)),
    executionMode: executorProv && executorProv.executionMode ? executorProv.executionMode : executionMode,
    prngVersion: PRNG_VERSION,
    hashSchemaVersion: HASH_SCHEMA_VERSION,
    userAgent,
    device: runtimeProv.device !== undefined ? runtimeProv.device : (manifestMeta.device !== undefined ? manifestMeta.device : null),
    cancelled: resolvedIncompleteReason === "cancelled",
    incompleteReason: resolvedIncompleteReason,
    commitSource,
    provenanceTrust,
    authoritative,
    annotations: callerAnnotations,
    notes: manifestMeta.notes !== undefined ? manifestMeta.notes : null,
  };
  if (manifestMeta.extensions !== undefined) payload.extensions = manifestMeta.extensions;
  return createRunManifest(payload);
}

function finalize(report, options, exp, t0, startedAt, clock, incompleteReason, deadlineState, executorProv) {
  const getNow = typeof clock === "function" ? clock : nowMs;
  const finishedAt = new Date().toISOString();
  let elapsedMs = Math.max(0, getNow() - t0);
  report.generatedAt = finishedAt;
  report.elapsedMs = elapsedMs;
  report.resultHash = computeDeterministicResultHash(report);
  report.manifest = buildAuthoritativeManifest(report, options, exp, t0, startedAt, finishedAt, elapsedMs, incompleteReason, executorProv);

  // B20: Validate the constructed report BEFORE the final publication deadline
  // checkpoint, so validation time counts against maxWallMs.
  const v = validateExperimentReport(report);
  if (!v.ok) {
    throw new Error("runner produced an invalid report: " + JSON.stringify(v.errors));
  }

  // B20: Refresh elapsedMs after scientific result construction, hashing, and
  // validation. elapsedMs is excluded from the deterministic result hash.
  elapsedMs = Math.max(0, getNow() - t0);
  report.elapsedMs = elapsedMs;
  report.manifest.elapsedMs = elapsedMs;

  // B17 + B20: Check deadline and abort signal again right before committing
  // PASS for terminal result publication. If exceeded during hashing,
  // validation, or before publication, downgrade to INCOMPLETE and recompute
  // hash & manifest.
  if (deadlineState && report.status === "PASS") {
    let postReason = null;
    let postPhase = "before publication";
    if (deadlineState.signal && deadlineState.signal.aborted) {
      postReason = "cancelled";
      report.warnings.push("run cancelled before terminal result publication");
    } else {
      const afterValidation = elapsedMs;
      if (deadlineState.maxWallMs !== undefined && afterValidation > deadlineState.maxWallMs) {
        postReason = "timeout";
        postPhase = "after validation and before publication";
      } else if (deadlineState.maxWallMs !== undefined && getNow() > deadlineState.runDeadline) {
        postReason = "timeout";
      }
      if (postReason === "timeout") {
        report.warnings.push("wall-clock budget maxWallMs " + deadlineState.maxWallMs + " exceeded " + postPhase);
      }
    }
    if (postReason !== null) {
      report.status = "INCOMPLETE";
      const f2 = new Date().toISOString();
      const e2 = Math.max(0, getNow() - t0);
      report.generatedAt = f2;
      report.elapsedMs = e2;
      report.resultHash = computeDeterministicResultHash(report);
      report.manifest = buildAuthoritativeManifest(report, options, exp, t0, startedAt, f2, e2, postReason, executorProv);
      const v2 = validateExperimentReport(report);
      if (!v2.ok) {
        throw new Error("runner produced an invalid downgraded report: " + JSON.stringify(v2.errors));
      }
    }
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

/* Preflight memory & workload estimation (B04). Checks the experiment's
 * optional estimateWorkload(recipe) hook and estimated sample footprint
 * against maxEstimatedMemoryBytes before allocating sample slots.
 */
export function preflightExperimentWorkload(recipe, exp, options = {}) {
  const maxBytes = Number.isSafeInteger(options.maxEstimatedMemoryBytes) && options.maxEstimatedMemoryBytes >= 1
    ? options.maxEstimatedMemoryBytes
    : DEFAULT_MAX_ESTIMATED_MEMORY_BYTES;
  const totalSamples = recipe.sweepPointCount * recipe.replicates;
  const defaultEst = {
    ok: true,
    estimatedSamples: totalSamples,
    estimatedBytes: totalSamples * DEFAULT_ESTIMATED_BYTES_PER_SAMPLE,
  };
  let est = defaultEst;
  if (exp && typeof exp.estimateWorkload === "function") {
    let raw;
    try {
      raw = exp.estimateWorkload(recipe);
    } catch (e) {
      return {
        ok: false,
        code: "INVALID_WORKLOAD_ESTIMATE",
        message: "experiment estimateWorkload threw: " + (e && e.message ? e.message : String(e)),
        estimate: null,
      };
    }
    if (!isPlainObject(raw)) {
      return {
        ok: false,
        code: "INVALID_WORKLOAD_ESTIMATE",
        message: "experiment estimateWorkload must return a plain object",
        estimate: null,
      };
    }
    if (raw.ok === false) {
      return {
        ok: false,
        code: typeof raw.code === "string" && raw.code.length > 0 ? raw.code : "WORKLOAD_BUDGET_EXCEEDED",
        message: typeof raw.reason === "string" && raw.reason.length > 0
          ? raw.reason
          : "experiment workload estimate exceeds operational ceiling",
        estimate: raw,
      };
    }
    if (raw.ok !== undefined && raw.ok !== true) {
      return {
        ok: false,
        code: "INVALID_WORKLOAD_ESTIMATE",
        message: "experiment estimateWorkload ok field must be boolean",
        estimate: raw,
      };
    }
    const bytes = raw.estimatedBytes;
    if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0) {
      return {
        ok: false,
        code: "INVALID_WORKLOAD_ESTIMATE",
        message: "experiment estimateWorkload estimatedBytes must be a finite non-negative number",
        estimate: raw,
      };
    }
    const samples = raw.estimatedSamples !== undefined ? raw.estimatedSamples : totalSamples;
    if (typeof samples !== "number" || !Number.isFinite(samples) || samples < 0 || !Number.isSafeInteger(samples)) {
      return {
        ok: false,
        code: "INVALID_WORKLOAD_ESTIMATE",
        message: "experiment estimateWorkload estimatedSamples must be a non-negative safe integer",
        estimate: raw,
      };
    }
    est = Object.assign({}, raw, { ok: true, estimatedSamples: samples, estimatedBytes: bytes });
  }
  if (est.estimatedBytes > maxBytes) {
    return {
      ok: false,
      code: "MEMORY_BUDGET_EXCEEDED",
      message: "estimated workload footprint " + est.estimatedBytes + " bytes exceeds ceiling " + maxBytes + " bytes",
      estimate: est,
    };
  }
  return { ok: true, estimate: est };
}

/* Run an experiment recipe. Returns a Promise of a schema-valid report.
 * options:
 *   signal                    AbortSignal; abort -> status INCOMPLETE with partial samples
 *   onProgress                ({ completedSamples, sampleCount, fraction }) callback
 *   chunkSize                 max samples per cooperative slice (default 256)
 *   sliceBudgetMs             time budget per cooperative slice in ms (default 12)
 *   maxEstimatedMemoryBytes   preflight memory ceiling in bytes
 *   sampleOrder               permutation of linear sample indices (testing only)
 *   executionMode             authoritative mode ("worker" | "inline" | "cli")
 *   runtimeProvenance         authoritative build/git facts ({ commit, dirty, assetVersion, releaseStatus, build })
 *   annotations               caller-supplied annotations (never overwrite authoritative facts)
 *   manifest                  extra manifest metadata (runId, notes, ...)
 *   throwOnInvalidRecipe      default true; false returns { ok: false, errors }
 */
export async function runExperiment(recipeInput, options = {}) {
  const clock = typeof options.nowMs === "function" ? options.nowMs : nowMs;
  const t0 = clock();
  const startedAt = typeof options.startedAt === "string" ? options.startedAt : new Date().toISOString();
  const v = validateExperimentRecipe(recipeInput);
  if (!v.ok) {
    if (options.throwOnInvalidRecipe === false) return { ok: false, errors: v.errors };
    throw new ExperimentRecipeError(v.errors);
  }
  const recipe = v.value;
  const recipeHash = computeRecipeHash(recipeForHash(recipe));
  const exp = getExperimentById(recipe.experimentId);
  const report = baseReport(recipe, recipeHash);

  // Budget preflight (counts are enforced by schema validation; re-check
  // defensively so a future schema change cannot bypass the budget).
  const budget = recipe.budget || {};
  if (budget.maxSweepPoints !== undefined && recipe.sweepPointCount > budget.maxSweepPoints) {
    throw new ExperimentRecipeError([{ path: "$.sweep", code: "SWEEP_BUDGET_EXCEEDED", message: "sweep exceeds budget" }]);
  }
  if (budget.maxReplicates !== undefined && recipe.replicates > budget.maxReplicates) {
    throw new ExperimentRecipeError([{ path: "$.replicates", code: "REPLICATE_BUDGET_EXCEEDED", message: "replicates exceed budget" }]);
  }
  if (budget.maxSamples !== undefined && report.sampleCount > budget.maxSamples) {
    throw new ExperimentRecipeError([{ path: "$.replicates", code: "SAMPLE_BUDGET_EXCEEDED", message: "samples exceed budget" }]);
  }

  const useSmoke = !!(exp && exp.isSmokeFixture);
  const hasRegistryExec = !!(exp && exp.implemented && typeof exp.executeSample === "function" && typeof exp.summarize === "function");
  if (!useSmoke && !hasRegistryExec) {
    report.status = "NOT_IMPLEMENTED";
    report.warnings.push(recipe.experimentId + " is registered but not implemented in this build; no samples were computed.");
    report.summary = { implemented: false, plannedPacket: exp && exp.extensions ? exp.extensions.plannedPacket : null };
    return finalize(report, options, exp, t0, startedAt, clock, null, null);
  }
  let executor = null;
  if (options.executor !== undefined && options.executor !== null) {
    const injected = options.executor;
    if (typeof injected !== "object" || typeof injected.executeSample !== "function" || typeof injected.summarize !== "function") {
      report.status = "UNSUPPORTED";
      report.warnings.push("injected executor must provide executeSample and summarize functions");
      return finalize(report, options, exp, t0, startedAt, clock, null, null, null);
    }
    if (typeof injected.backend === "string" && injected.backend.length > 0 && injected.backend !== recipe.backend) {
      report.status = "UNSUPPORTED";
      report.warnings.push("injected executor backend " + injected.backend + " does not match recipe backend " + recipe.backend);
      return finalize(report, options, exp, t0, startedAt, clock, null, null, null);
    }
    const avail = typeof injected.isAvailable === "function" ? injected.isAvailable(options.runtimeEnv) : true;
    if (!avail) {
      report.status = "UNSUPPORTED";
      report.warnings.push("executor for backend " + recipe.backend + " is unavailable in this runtime environment");
      return finalize(report, options, exp, t0, startedAt, clock, null, null, null);
    }
    executor = injected;
  } else {
    const resolved = resolveExperimentExecutor(exp, recipe.backend, options.runtimeEnv);
    if (!resolved.ok) {
      report.status = "UNSUPPORTED";
      report.warnings.push(resolved.reason || ("backend " + recipe.backend + " is not supported by " + recipe.experimentId));
      return finalize(report, options, exp, t0, startedAt, clock, null, null, null);
    }
    executor = useSmoke
      ? {
          backend: recipe.backend,
          precision: "float64",
          defaultPrecision: "float64",
          implementationVersion: exp.implementationVersion || "1.0.0",
          executeSample: (ctx) => smokeSample(ctx.recipe, ctx.recipeHash, ctx.point, ctx.replicateIndex, ctx.sampleIndex, ctx.replicates),
          summarize: summarizeSmoke,
          evaluateStatus: (summary) => {
            const rc = summary && summary.residualCheck;
            return rc && rc.pass
              ? { status: "PASS", errors: [], warnings: [] }
              : { status: "FAIL", errors: ["smoke residual check failed"], warnings: [] };
          },
          reportProvenance(_rec, mode) {
            return {
              backend: recipe.backend,
              precision: "float64",
              implementationVersion: exp.implementationVersion || "1.0.0",
              executionMode: mode,
            };
          },
        }
      : resolved.executor;
  }
  const runSample = executor.executeSample;
  const runSummarize = executor.summarize;
  const runEvaluateStatus = typeof executor.evaluateStatus === "function"
    ? executor.evaluateStatus
    : () => ({ status: "PASS", errors: [], warnings: [] });
  const runtimeProvOpt = options.runtimeProvenance && isPlainObject(options.runtimeProvenance) ? options.runtimeProvenance : {};
  const manifestMetaOpt = options.manifest && isPlainObject(options.manifest) ? options.manifest : {};
  const resolvedExecMode = options.executionMode || runtimeProvOpt.executionMode || manifestMetaOpt.executionMode || detectDefaultExecutionMode();
  const executorProv = typeof executor.reportProvenance === "function"
    ? executor.reportProvenance(recipe, resolvedExecMode)
    : {
        backend: executor.backend || recipe.backend,
        precision: executor.precision || executor.defaultPrecision || null,
        implementationVersion: executor.implementationVersion || (exp && exp.implementationVersion) || "0.0.0-not-implemented",
        executionMode: resolvedExecMode,
      };

  // Preflight memory & experiment-specific workload check before allocating slots.
  const preflight = preflightExperimentWorkload(recipe, exp, options);
  if (!preflight.ok) {
    const errList = [{ path: "$.budget", code: preflight.code, message: preflight.message }];
    if (options.throwOnInvalidRecipe === false) return { ok: false, errors: errList };
    throw new ExperimentRecipeError(errList);
  }

  const indexer = createSweepIndexer(recipe.sweep, { sweepSchema: exp.sweepSchema });
  const replicates = recipe.replicates;
  const total = indexer.count * replicates;
  const customOrder = options.sampleOrder != null ? validateSampleOrder(options.sampleOrder, total) : null;
  const chunkSize = Number.isSafeInteger(options.chunkSize) && options.chunkSize >= 1 ? options.chunkSize : DEFAULT_CHUNK_SIZE;
  const sliceBudgetMs = typeof options.sliceBudgetMs === "number" && Number.isFinite(options.sliceBudgetMs) && options.sliceBudgetMs > 0
    ? options.sliceBudgetMs
    : DEFAULT_SLICE_BUDGET_MS;
  const signal = options.signal || null;
  const onProgress = typeof options.onProgress === "function" ? options.onProgress : null;
  const maxWallMs = budget.maxWallMs;
  const runDeadline = maxWallMs !== undefined ? t0 + maxWallMs : Infinity;

  const slots = new Array(total);
  let completed = 0;
  let cancelled = false;
  let timedOut = false;
  let pos = 0;

  // Phase (a): Check abort and wall-clock deadline BEFORE first sample (B05 + B17).
  if (signal && signal.aborted) cancelled = true;
  else if (maxWallMs !== undefined && clock() >= runDeadline) timedOut = true;

  while (!cancelled && !timedOut && pos < total) {
    const sliceStart = clock();
    const end = Math.min(total, pos + chunkSize);
    let inSlice = 0;
    for (; pos < end; pos++) {
      // Phase (b): Check abort / wall-clock / slice budget during sampling (B17).
      if (inSlice > 0) {
        if (signal && signal.aborted) { cancelled = true; break; }
        if (maxWallMs !== undefined && clock() > runDeadline) { timedOut = true; break; }
        if ((inSlice & 15) === 0 && clock() - sliceStart >= sliceBudgetMs) break;
      }
      const linear = customOrder ? customOrder[pos] : pos;
      const sweepIndex = Math.floor(linear / replicates);
      const rep = linear % replicates;
      const point = indexer.at(sweepIndex);
      const sampleSeed = deriveSampleSeed(recipeHash, point.indexTuple, rep);
      slots[linear] = runSample({
        recipe,
        recipeHash,
        point,
        sweepIndex,
        replicateIndex: rep,
        sampleIndex: linear,
        replicates,
        sampleSeed,
      });
      completed++;
      inSlice++;
    }
    if (onProgress) {
      try { onProgress({ completedSamples: completed, sampleCount: total, fraction: total ? completed / total : 1 }); } catch (_) { /* ignore callback errors */ }
    }
    if (cancelled || timedOut) break;
    if (pos < total) {
      await yieldToEventLoop();
      if (signal && signal.aborted) cancelled = true;
      else if (maxWallMs !== undefined && clock() > runDeadline) timedOut = true;
    }
  }

  // Phase (c): Check abort and deadline after last sample before summarization (B05 + B17).
  if (!cancelled && !timedOut) {
    if (signal && signal.aborted) cancelled = true;
    else if (maxWallMs !== undefined && clock() > runDeadline) timedOut = true;
  }

  const samples = [];
  for (let i = 0; i < total; i++) if (slots[i] !== undefined) samples.push(slots[i]);
  report.results = samples;
  report.completedSamples = samples.length;

  let incompleteReason = null;
  if (cancelled) {
    incompleteReason = "cancelled";
    report.status = "INCOMPLETE";
    report.warnings.push("run cancelled after " + samples.length + " of " + total + " samples");
    report.summary = samples.length ? runSummarize(samples, recipe) : {};
  } else if (timedOut) {
    incompleteReason = "timeout";
    report.status = "INCOMPLETE";
    report.warnings.push("wall-clock budget maxWallMs " + maxWallMs + " exceeded after " + samples.length + " of " + total + " samples");
    report.summary = samples.length ? runSummarize(samples, recipe) : {};
  } else {
    report.summary = runSummarize(samples, recipe);
    // Phase (d): Check abort and deadline during finalization after summarization (B17).
    if (signal && signal.aborted) {
      cancelled = true;
      incompleteReason = "cancelled";
      report.status = "INCOMPLETE";
      report.warnings.push("run cancelled during finalization after " + samples.length + " of " + total + " samples");
    } else if (maxWallMs !== undefined && clock() > runDeadline) {
      timedOut = true;
      incompleteReason = "timeout";
      report.status = "INCOMPLETE";
      report.warnings.push("wall-clock budget maxWallMs " + maxWallMs + " exceeded during finalization after " + samples.length + " of " + total + " samples");
    } else {
      const verdict = runEvaluateStatus(report.summary, samples, recipe);
      report.status = verdict && verdict.status ? verdict.status : "PASS";
      if (verdict && Array.isArray(verdict.errors)) {
        for (const e of verdict.errors) report.errors.push(e);
      }
      if (verdict && Array.isArray(verdict.warnings)) {
        for (const w of verdict.warnings) report.warnings.push(w);
      }
    }
  }
  // Phase (e): finalize() checks deadline & abort again before terminal publication.
  return finalize(report, options, exp, t0, startedAt, clock, incompleteReason, { signal, maxWallMs, runDeadline }, executorProv);
}

/* Synchronous convenience wrapper is intentionally not provided: the runner
 * yields cooperatively so cancellation and progress stay responsive.
 */
