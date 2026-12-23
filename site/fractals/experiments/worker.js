/* Browser ES module Web Worker entrypoint and main-thread client for
 * experiment runs (Packet P1b + H2 + H5).
 *
 * Worker side (only active inside a WorkerGlobalScope):
 *   in:  { type: "run", runId, recipe, options }
 *        { type: "cancel", runId }
 *   out: { type: "progress", runId, progress }
 *        { type: "result", runId, report }
 *        { type: "error", runId, message, errors? }
 *
 * Client side: createExperimentWorkerClient() wraps a module Worker with:
 * - worker identity + monotonically increasing runId generation guards
 * - pre-aborted external signal rejection/settlement before Worker dispatch
 * - supervisory Worker timeout outside the Worker (maxWallMs + grace)
 * - independent settle-once completion records per run with AbortSignal cleanup
 * - original startedAt, deep recipe snapshot, and provenance preserved on
 *   synthetic cancelled / timed-out INCOMPLETE reports
 * Pure ES module. Bare relative imports only. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { runExperiment, ExperimentRecipeError } from "./runner.js";
import { snapshotValidatedRecipe } from "./schema.js";
import { getExperimentById } from "./registry.js";
import { computeDeterministicResultHash } from "./provenance.js";

export const DEFAULT_WORKER_TIMEOUT_GRACE_MS = 500;

function abortedSignalStatic() {
  const c = new AbortController();
  c.abort();
  return c.signal;
}

function monotonicNowMs() {
  if (typeof performance !== "undefined" && performance && typeof performance.now === "function") return performance.now();
  return Date.now();
}

/* B19: Validate the original recipe BEFORE any snapshot. A JSON round trip
 * before validation would strip { unknownField: undefined }, turn NaN /
 * Infinity into null, and hide sparse holes. Returns the validated normalized
 * snapshot (without the derived sweepPointCount) or throws
 * ExperimentRecipeError with the same errors as direct runExperiment().
 */
export function snapshotRecipeForDispatch(recipe) {
  const v = snapshotValidatedRecipe(recipe);
  if (!v.ok) throw new ExperimentRecipeError(v.errors);
  return v.value;
}

/* Build a schema-valid, integrity-valid synthetic INCOMPLETE report when a run
 * is cancelled before dispatch, cancelled by terminating the Worker, or halted
 * by the supervisory Worker timeout. Preserves original startedAt, recipe
 * snapshot, accumulated provenance, and distinct incompleteReason.
 */
export async function buildSyntheticIncompleteReport(recipe, opts = {}) {
  const reason = opts.incompleteReason || "cancelled";
  const warningText = opts.warning || (reason === "timeout"
    ? "worker supervisory timeout exceeded; worker terminated"
    : "run cancelled; worker terminated");
  // B21: Measure elapsed time from the ORIGINAL run start (monotonic
  // startedAtMs when the caller recorded one, otherwise the startedAt ISO
  // timestamp) instead of reporting only the synthetic rebuild duration.
  const synthT0 = monotonicNowMs();
  const rep = await runExperiment(recipe, {
    signal: abortedSignalStatic(),
    startedAt: opts.startedAt,
    throwOnInvalidRecipe: false,
    executionMode: opts.executionMode || "worker",
    runtimeProvenance: opts.runtimeProvenance,
    annotations: opts.annotations,
    manifest: opts.manifest,
  });
  if (rep && rep.ok === false) {
    const e = new Error("invalid experiment recipe");
    e.errors = rep.errors;
    throw e;
  }
  if (rep.status !== "NOT_IMPLEMENTED" && rep.status !== "UNSUPPORTED") {
    rep.status = "INCOMPLETE";
    rep.results = [];
    rep.completedSamples = 0;
    rep.summary = {};
  }
  rep.warnings = (rep.warnings || []).concat([warningText]);
  if (rep.manifest) {
    if (opts.startedAt) rep.manifest.startedAt = opts.startedAt;
    rep.manifest.incompleteReason = rep.status === "INCOMPLETE" ? reason : null;
    rep.manifest.cancelled = rep.status === "INCOMPLETE" && reason === "cancelled";
  }
  let originalElapsed = null;
  if (typeof opts.startedAtMs === "number" && Number.isFinite(opts.startedAtMs)) {
    originalElapsed = Math.max(0, monotonicNowMs() - opts.startedAtMs);
  } else if (typeof opts.startedAt === "string") {
    const startedWall = Date.parse(opts.startedAt);
    if (Number.isFinite(startedWall)) originalElapsed = Math.max(0, Date.now() - startedWall);
  }
  if (originalElapsed !== null) {
    const synthElapsed = typeof rep.elapsedMs === "number" && Number.isFinite(rep.elapsedMs) ? rep.elapsedMs : Math.max(0, monotonicNowMs() - synthT0);
    rep.elapsedMs = Math.max(originalElapsed, synthElapsed);
    if (rep.manifest) rep.manifest.elapsedMs = rep.elapsedMs;
  }
  rep.resultHash = computeDeterministicResultHash(rep);
  return rep;
}

const IN_WORKER = typeof WorkerGlobalScope !== "undefined" &&
  typeof self !== "undefined" && self instanceof WorkerGlobalScope;

if (IN_WORKER) {
  const controllers = new Map();
  self.addEventListener("message", (ev) => {
    const msg = ev && ev.data;
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "cancel") {
      const c = controllers.get(msg.runId);
      if (c) c.abort();
      return;
    }
    if (msg.type !== "run") return;
    const runId = msg.runId;
    const controller = new AbortController();
    controllers.set(runId, controller);
    const opts = Object.assign({}, msg.options || {}, {
      executionMode: "worker",
      signal: controller.signal,
      onProgress: (progress) => {
        try { self.postMessage({ type: "progress", runId, progress }); } catch (_) { /* ignore */ }
      },
    });
    runExperiment(msg.recipe, opts).then(
      (report) => {
        controllers.delete(runId);
        try {
          self.postMessage({ type: "result", runId, report });
        } catch (err) {
          self.postMessage({
            type: "error",
            runId,
            message: "worker result serialization failed: " + String(err && err.message ? err.message : err),
          });
        }
      },
      (err) => {
        controllers.delete(runId);
        self.postMessage({
          type: "error",
          runId,
          message: String(err && err.message ? err.message : err),
          errors: err && err.errors ? err.errors : undefined,
        });
      },
    );
  });
}

export function isWorkerScope() {
  return IN_WORKER;
}

function extractProvenanceOptions(runOptions, mode, startedAt, startedAtMs) {
  const opts = runOptions && typeof runOptions === "object" ? runOptions : {};
  const out = { executionMode: mode, startedAt };
  if (typeof startedAtMs === "number" && Number.isFinite(startedAtMs)) out.startedAtMs = startedAtMs;
  if (opts.runtimeProvenance !== undefined) out.runtimeProvenance = opts.runtimeProvenance;
  if (opts.annotations !== undefined) out.annotations = opts.annotations;
  if (opts.manifest !== undefined) out.manifest = opts.manifest;
  return out;
}

function resolveSupervisoryTimeoutMs(recipe, runOptions, clientOptions) {
  if (runOptions && typeof runOptions.workerTimeoutMs === "number" && Number.isFinite(runOptions.workerTimeoutMs) && runOptions.workerTimeoutMs > 0) {
    return runOptions.workerTimeoutMs;
  }
  const graceMs = clientOptions && typeof clientOptions.workerTimeoutGraceMs === "number" && Number.isFinite(clientOptions.workerTimeoutGraceMs) && clientOptions.workerTimeoutGraceMs >= 0
    ? clientOptions.workerTimeoutGraceMs
    : DEFAULT_WORKER_TIMEOUT_GRACE_MS;
  const rBudget = recipe && recipe.budget && typeof recipe.budget.maxWallMs === "number" && Number.isFinite(recipe.budget.maxWallMs) && recipe.budget.maxWallMs > 0
    ? recipe.budget.maxWallMs
    : null;
  const exp = recipe && typeof recipe.experimentId === "string" ? getExperimentById(recipe.experimentId) : null;
  const expWall = exp && exp.defaultBudget && typeof exp.defaultBudget.maxWallMs === "number" ? exp.defaultBudget.maxWallMs : null;
  const baseWall = rBudget !== null ? rBudget : expWall;
  if (baseWall === null) return null;
  return baseWall + graceMs;
}

/* Create a client. Options:
 *   workerUrl             URL of this module (default: ./worker.js next to this file)
 *   fallbackInline        run inline when Worker cannot be constructed (default true)
 *   workerFactory         optional () => Worker-like object (tests / custom loaders)
 *   workerTimeoutGraceMs  grace added to maxWallMs for supervisory Worker timeout (default 500)
 */
export function createExperimentWorkerClient(options = {}) {
  const fallbackInline = options.fallbackInline !== false;
  const workerUrl = options.workerUrl || new URL("./worker.js", import.meta.url).href;
  let worker = null;
  let nextRunId = 0;
  let active = null; // independent completion record for the current generation
  let disposed = false;
  let staleMessages = 0;

  function terminateWorker() {
    if (worker) {
      const w = worker;
      worker = null;
      try { w.onmessage = null; w.onerror = null; } catch (_) { /* ignore */ }
      try { w.terminate(); } catch (_) { /* ignore */ }
    }
  }

  /* Create an independent completion record settled at most once. Always
   * cleans up its abort listener and supervisory timer regardless of whether
   * it is still the active generation, and clears active only if it owns active.
   */
  function createRunRecord(runId, resolve, reject, mode, recipeSnapshot, runOptions, startedAt, boundWorker) {
    const recStartedAtMs = typeof runOptions.startedAtMs === "number" && Number.isFinite(runOptions.startedAtMs)
      ? runOptions.startedAtMs
      : monotonicNowMs();
    const rec = {
      runId,
      mode,
      worker: boundWorker,
      recipe: recipeSnapshot,
      startedAt,
      startedAtMs: recStartedAtMs,
      provenanceOpts: extractProvenanceOptions(runOptions, mode, startedAt, recStartedAtMs),
      onProgress: typeof runOptions.onProgress === "function" ? runOptions.onProgress : null,
      detachAbort: null,
      supervisoryTimer: null,
      inlineController: null,
      settled: false,
      clearTimersAndListeners() {
        if (rec.supervisoryTimer !== null) {
          clearTimeout(rec.supervisoryTimer);
          rec.supervisoryTimer = null;
        }
        if (rec.detachAbort) {
          const detach = rec.detachAbort;
          rec.detachAbort = null;
          try { detach(); } catch (_) { /* ignore */ }
        }
      },
      settle(kind, value) {
        if (rec.settled) return;
        rec.settled = true;
        rec.clearTimersAndListeners();
        if (active === rec) active = null;
        if (kind === "resolve") resolve(value);
        else reject(value);
      },
    };
    return rec;
  }

  function handleMessage(sourceWorker, data) {
    if (!data || typeof data !== "object") return;
    if (sourceWorker !== null && sourceWorker !== worker) {
      staleMessages++;
      return;
    }
    if (!active || (sourceWorker !== null && active.worker !== sourceWorker) || data.runId !== active.runId) {
      staleMessages++;
      return;
    }
    const rec = active;
    if (data.type === "progress") {
      if (rec.onProgress) {
        try { rec.onProgress(data.progress); } catch (_) { /* ignore */ }
      }
      return;
    }
    if (data.type === "result") {
      rec.settle("resolve", data.report);
      return;
    }
    if (data.type === "error") {
      const e = new Error(data.message || "experiment worker error");
      if (data.errors) e.errors = data.errors;
      rec.settle("reject", e);
    }
  }

  function ensureWorker() {
    if (worker) return worker;
    let w = null;
    if (typeof options.workerFactory === "function") {
      w = options.workerFactory();
    } else if (typeof Worker !== "undefined") {
      try {
        w = new Worker(workerUrl, { type: "module" });
      } catch (_) {
        w = null;
      }
    }
    if (w) {
      worker = w;
      w.onmessage = (ev) => handleMessage(w, ev && ev.data);
      w.onerror = (ev) => {
        if (w !== worker) return;
        if (active && active.mode === "worker" && active.worker === w) {
          active.settle("reject", new Error("experiment worker failed: " + String((ev && ev.message) || "unknown")));
        }
        terminateWorker();
      };
    }
    return worker;
  }

  function haltWorkerRecord(rec, reason, warning) {
    if (!rec || rec.settled) return false;
    rec.clearTimersAndListeners();
    if (rec.worker && rec.worker === worker) {
      try { worker.postMessage({ type: "cancel", runId: rec.runId }); } catch (_) { /* ignore */ }
      terminateWorker();
    }
    if (active === rec) active = null;
    const synthOpts = Object.assign({}, rec.provenanceOpts, {
      incompleteReason: reason,
      warning,
    });
    buildSyntheticIncompleteReport(rec.recipe, synthOpts).then(
      (rep) => rec.settle("resolve", rep),
      (err) => rec.settle("reject", err),
    );
    return true;
  }

  /* Cancel a specific run record. In worker mode the worker is terminated and
   * the record settles with a provenance-preserving INCOMPLETE report. In
   * inline mode the record's AbortController is aborted and active is detached
   * if it matches, letting the inline runExperiment() Promise settle cleanly.
   */
  function cancelRecord(rec) {
    if (!rec || rec.settled) return false;
    if (rec.mode === "worker") {
      return haltWorkerRecord(rec, "cancelled", "run cancelled; worker terminated");
    }
    if (active === rec) active = null;
    if (rec.inlineController && !rec.inlineController.signal.aborted) {
      rec.inlineController.abort();
    }
    return true;
  }

  function run(recipe, runOptions = {}) {
    if (disposed) return Promise.reject(new Error("experiment worker client is disposed"));
    const startedAtMs = typeof runOptions.startedAtMs === "number" && Number.isFinite(runOptions.startedAtMs)
      ? runOptions.startedAtMs
      : monotonicNowMs();
    const startedAt = typeof runOptions.startedAt === "string" ? runOptions.startedAt : new Date().toISOString();
    // B19: validate the original recipe before snapshotting or dispatch.
    let recipeSnapshot;
    try {
      recipeSnapshot = snapshotRecipeForDispatch(recipe);
    } catch (err) {
      // An invalid recipe is rejected without disturbing a currently active run.
      return Promise.reject(err);
    }
    // Supersede any active run only after the new recipe has been validated (B19).
    if (active) cancelRecord(active);
    const runId = ++nextRunId;

    // B16: Settle pre-aborted external signals cleanly BEFORE constructing or
    // dispatching to a Worker so no Worker is created or messaged.
    const sig = runOptions.signal || null;
    if (sig && sig.aborted) {
      const mode = typeof options.workerFactory === "function" || typeof Worker !== "undefined" ? "worker" : "inline";
      const provOpts = Object.assign({}, extractProvenanceOptions(runOptions, mode, startedAt, startedAtMs), {
        incompleteReason: "cancelled",
        warning: "run cancelled before dispatch",
      });
      return buildSyntheticIncompleteReport(recipeSnapshot, provOpts);
    }

    return new Promise((resolve, reject) => {
      const w = ensureWorker();
      const mode = w ? "worker" : "inline";
      const rec = createRunRecord(runId, resolve, reject, mode, recipeSnapshot, runOptions, startedAt, w);
      active = rec;

      if (sig) {
        const onAbort = () => { if (!rec.settled) cancelRecord(rec); };
        sig.addEventListener("abort", onAbort, { once: true });
        rec.detachAbort = () => sig.removeEventListener("abort", onAbort);
      }

      if (w) {
        const supervisoryMs = resolveSupervisoryTimeoutMs(recipeSnapshot, runOptions, options);
        if (supervisoryMs !== null) {
          rec.supervisoryTimer = setTimeout(() => {
            if (!rec.settled) {
              haltWorkerRecord(rec, "timeout", "worker supervisory timeout (" + supervisoryMs + " ms) exceeded; worker terminated");
            }
          }, supervisoryMs);
        }
        const fwd = { executionMode: "worker", startedAt };
        if (runOptions.chunkSize !== undefined) fwd.chunkSize = runOptions.chunkSize;
        if (runOptions.sliceBudgetMs !== undefined) fwd.sliceBudgetMs = runOptions.sliceBudgetMs;
        if (runOptions.maxEstimatedMemoryBytes !== undefined) fwd.maxEstimatedMemoryBytes = runOptions.maxEstimatedMemoryBytes;
        if (runOptions.sampleOrder !== undefined) fwd.sampleOrder = runOptions.sampleOrder;
        if (runOptions.runtimeProvenance !== undefined) fwd.runtimeProvenance = runOptions.runtimeProvenance;
        if (runOptions.annotations !== undefined) fwd.annotations = runOptions.annotations;
        if (runOptions.manifest !== undefined) fwd.manifest = runOptions.manifest;
        try {
          w.postMessage({ type: "run", runId, recipe: recipeSnapshot, options: fwd });
        } catch (err) {
          rec.settle("reject", err);
        }
        return;
      }

      if (!fallbackInline) {
        rec.settle("reject", new Error("Worker is unavailable and inline fallback is disabled"));
        return;
      }

      const controller = new AbortController();
      rec.inlineController = controller;
      const inlineOpts = Object.assign({}, runOptions, {
        executionMode: "inline",
        startedAt,
        signal: controller.signal,
        onProgress: rec.onProgress
          ? (p) => { if (active === rec && !rec.settled) rec.onProgress(p); }
          : undefined,
      });
      runExperiment(recipeSnapshot, inlineOpts).then(
        (report) => rec.settle("resolve", report),
        (err) => rec.settle("reject", err),
      );
    });
  }

  function cancel() {
    if (!active) {
      terminateWorker();
      return false;
    }
    return cancelRecord(active);
  }

  function dispose() {
    if (active) cancel();
    terminateWorker();
    disposed = true;
  }

  return {
    run,
    cancel,
    dispose,
    terminate: dispose,
    get activeRunId() { return active ? active.runId : null; },
    get lastRunId() { return nextRunId; },
    get hasWorker() { return worker !== null; },
    get staleMessageCount() { return staleMessages; },
    get disposed() { return disposed; },
    // Exposed for tests: deliver a message as if it came from the active worker.
    _deliverForTest: (data) => handleMessage(null, data),
    _deliverFromWorkerForTest: (w, data) => handleMessage(w, data),
  };
}
