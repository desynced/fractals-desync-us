/* Browser ES module Web Worker entrypoint and main-thread client for
 * experiment runs (Packet P1b + H2).
 *
 * Worker side (only active inside a WorkerGlobalScope):
 *   in:  { type: "run", runId, recipe, options }
 *        { type: "cancel", runId }
 *   out: { type: "progress", runId, progress }
 *        { type: "result", runId, report }
 *        { type: "error", runId, message, errors? }
 *
 * Client side: createExperimentWorkerClient() wraps a module Worker with a
 * monotonically increasing runId generation guard (messages from any runId
 * other than the active one are ignored), independent settle-once completion
 * records per run, clean superseded inline run settlement, AbortSignal
 * cleanup regardless of generation, guarded postMessage(), and explicit Worker
 * termination on cancel / dispose so no worker leaks.
 * Pure ES module. Bare relative imports only. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { runExperiment } from "./runner.js";
import { computeDeterministicResultHash } from "./provenance.js";

/* INCOMPLETE report for a run whose worker was terminated by cancel(). The
 * terminated worker cannot return its partial samples, so the report carries
 * zero samples and an explanatory warning while preserving the run's
 * authoritative provenance fields; resultHash is recomputed.
 */
async function buildCancelledReport(recipe, provenanceOpts = {}) {
  const rep = await runExperiment(recipe, {
    signal: abortedSignalStatic(),
    throwOnInvalidRecipe: false,
    executionMode: provenanceOpts.executionMode || "worker",
    runtimeProvenance: provenanceOpts.runtimeProvenance,
    annotations: provenanceOpts.annotations,
    manifest: provenanceOpts.manifest,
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
  rep.warnings = (rep.warnings || []).concat(["run cancelled; worker terminated"]);
  if (rep.manifest) rep.manifest.cancelled = true;
  rep.resultHash = computeDeterministicResultHash(rep);
  return rep;
}

function abortedSignalStatic() {
  const c = new AbortController();
  c.abort();
  return c.signal;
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

function extractProvenanceOptions(runOptions, mode) {
  const opts = runOptions && typeof runOptions === "object" ? runOptions : {};
  const out = { executionMode: mode };
  if (opts.runtimeProvenance !== undefined) out.runtimeProvenance = opts.runtimeProvenance;
  if (opts.annotations !== undefined) out.annotations = opts.annotations;
  if (opts.manifest !== undefined) out.manifest = opts.manifest;
  return out;
}

/* Create a client. Options:
 *   workerUrl       URL of this module (default: ./worker.js next to this file)
 *   fallbackInline  run inline when Worker cannot be constructed (default true)
 *   workerFactory   optional () => Worker-like object (tests / custom loaders)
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
      try { worker.terminate(); } catch (_) { /* ignore */ }
      worker = null;
    }
  }

  /* Create an independent completion record settled at most once. Always
   * cleans up its abort listener regardless of whether it is still the active
   * generation, and clears active only if it owns active.
   */
  function createRunRecord(runId, resolve, reject, mode, recipe, runOptions) {
    const rec = {
      runId,
      mode,
      recipe,
      provenanceOpts: extractProvenanceOptions(runOptions, mode),
      onProgress: typeof runOptions.onProgress === "function" ? runOptions.onProgress : null,
      detachAbort: null,
      inlineController: null,
      settled: false,
      settle(kind, value) {
        if (rec.settled) return;
        rec.settled = true;
        if (rec.detachAbort) {
          const detach = rec.detachAbort;
          rec.detachAbort = null;
          try { detach(); } catch (_) { /* ignore */ }
        }
        if (active === rec) active = null;
        if (kind === "resolve") resolve(value);
        else reject(value);
      },
    };
    return rec;
  }

  function handleMessage(data) {
    if (!data || typeof data !== "object") return;
    if (!active || data.runId !== active.runId) {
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
    if (typeof options.workerFactory === "function") {
      worker = options.workerFactory();
    } else if (typeof Worker !== "undefined") {
      try {
        worker = new Worker(workerUrl, { type: "module" });
      } catch (_) {
        worker = null;
      }
    }
    if (worker) {
      worker.onmessage = (ev) => handleMessage(ev && ev.data);
      worker.onerror = (ev) => {
        if (active && active.mode === "worker") {
          active.settle("reject", new Error("experiment worker failed: " + String((ev && ev.message) || "unknown")));
        }
        terminateWorker();
      };
    }
    return worker;
  }

  /* Cancel a specific run record. In worker mode the worker is terminated and
   * the record settles with a provenance-preserving INCOMPLETE report. In
   * inline mode the record's AbortController is aborted and active is detached
   * if it matches, letting the inline runExperiment() Promise settle the
   * record cleanly without hanging.
   */
  function cancelRecord(rec) {
    if (!rec || rec.settled) return false;
    if (rec.mode === "worker") {
      try { worker && worker.postMessage({ type: "cancel", runId: rec.runId }); } catch (_) { /* ignore */ }
      terminateWorker();
      if (active === rec) active = null;
      if (rec.detachAbort) {
        const detach = rec.detachAbort;
        rec.detachAbort = null;
        try { detach(); } catch (_) { /* ignore */ }
      }
      buildCancelledReport(rec.recipe, rec.provenanceOpts).then(
        (rep) => rec.settle("resolve", rep),
        (err) => rec.settle("reject", err),
      );
      return true;
    }
    // Inline mode: detach active so a superseding run can take over while
    // letting this record's own runExperiment() Promise settle it cleanly.
    if (active === rec) active = null;
    if (rec.inlineController && !rec.inlineController.signal.aborted) {
      rec.inlineController.abort();
    }
    return true;
  }

  function run(recipe, runOptions = {}) {
    if (disposed) return Promise.reject(new Error("experiment worker client is disposed"));
    if (active) cancelRecord(active);
    const runId = ++nextRunId;
    return new Promise((resolve, reject) => {
      const w = ensureWorker();
      const mode = w ? "worker" : "inline";
      const rec = createRunRecord(runId, resolve, reject, mode, recipe, runOptions);
      active = rec;

      const sig = runOptions.signal || null;
      if (sig) {
        if (sig.aborted) {
          // Defer so the Promise is returned before cancellation settles.
          setTimeout(() => { if (!rec.settled) cancelRecord(rec); }, 0);
        } else {
          const onAbort = () => { if (!rec.settled) cancelRecord(rec); };
          sig.addEventListener("abort", onAbort, { once: true });
          rec.detachAbort = () => sig.removeEventListener("abort", onAbort);
        }
      }

      if (w) {
        const fwd = { executionMode: "worker" };
        if (runOptions.chunkSize !== undefined) fwd.chunkSize = runOptions.chunkSize;
        if (runOptions.sliceBudgetMs !== undefined) fwd.sliceBudgetMs = runOptions.sliceBudgetMs;
        if (runOptions.maxEstimatedMemoryBytes !== undefined) fwd.maxEstimatedMemoryBytes = runOptions.maxEstimatedMemoryBytes;
        if (runOptions.sampleOrder !== undefined) fwd.sampleOrder = runOptions.sampleOrder;
        if (runOptions.runtimeProvenance !== undefined) fwd.runtimeProvenance = runOptions.runtimeProvenance;
        if (runOptions.annotations !== undefined) fwd.annotations = runOptions.annotations;
        if (runOptions.manifest !== undefined) fwd.manifest = runOptions.manifest;
        try {
          w.postMessage({ type: "run", runId, recipe, options: fwd });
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
        signal: controller.signal,
        onProgress: rec.onProgress
          ? (p) => { if (active === rec && !rec.settled) rec.onProgress(p); }
          : undefined,
      });
      runExperiment(recipe, inlineOpts).then(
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
    // Exposed for tests: deliver a message as if it came from the worker.
    _deliverForTest: handleMessage,
  };
}
