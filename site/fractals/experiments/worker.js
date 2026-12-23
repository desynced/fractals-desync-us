/* Browser ES module Web Worker entrypoint and main-thread client for
 * experiment runs (Packet P1b).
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
 * other than the active one are ignored), AbortSignal support, and explicit
 * Worker termination on cancel / dispose so no worker leaks. When Worker is
 * unavailable (Node, or blocked by CSP) and fallbackInline is true, runs
 * execute inline on the calling thread with the same Promise contract.
 * Pure ES module. Bare relative imports only. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { runExperiment } from "./runner.js";
import { computeDeterministicResultHash } from "./provenance.js";

/* INCOMPLETE report for a run whose worker was terminated by cancel(). The
 * terminated worker cannot return its partial samples, so the report carries
 * zero samples and an explanatory warning; resultHash is recomputed.
 */
async function buildCancelledReport(recipe) {
  const rep = await runExperiment(recipe, { signal: abortedSignalStatic(), throwOnInvalidRecipe: false });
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
      signal: controller.signal,
      onProgress: (progress) => self.postMessage({ type: "progress", runId, progress }),
    });
    runExperiment(msg.recipe, opts).then(
      (report) => {
        controllers.delete(runId);
        self.postMessage({ type: "result", runId, report });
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
  let active = null; // { runId, resolve, reject, onProgress, detachAbort, inlineController, mode }
  let disposed = false;
  let staleMessages = 0;

  function terminateWorker() {
    if (worker) {
      try { worker.terminate(); } catch (_) { /* ignore */ }
      worker = null;
    }
  }

  function settleActive(kind, value) {
    const a = active;
    if (!a) return;
    active = null;
    if (a.detachAbort) a.detachAbort();
    if (kind === "resolve") a.resolve(value);
    else a.reject(value);
  }

  function handleMessage(data) {
    if (!data || typeof data !== "object") return;
    if (!active || data.runId !== active.runId) {
      staleMessages++;
      return;
    }
    if (data.type === "progress") {
      if (active.onProgress) {
        try { active.onProgress(data.progress); } catch (_) { /* ignore */ }
      }
      return;
    }
    if (data.type === "result") {
      const rep = data.report;
      settleActive("resolve", rep);
      return;
    }
    if (data.type === "error") {
      const e = new Error(data.message || "experiment worker error");
      if (data.errors) e.errors = data.errors;
      settleActive("reject", e);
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
          settleActive("reject", new Error("experiment worker failed: " + String((ev && ev.message) || "unknown")));
        }
        terminateWorker();
      };
    }
    return worker;
  }

  function run(recipe, runOptions = {}) {
    if (disposed) return Promise.reject(new Error("experiment worker client is disposed"));
    if (active) cancel();
    const runId = ++nextRunId;
    return new Promise((resolve, reject) => {
      const w = ensureWorker();
      const entry = {
        runId, resolve, reject,
        onProgress: typeof runOptions.onProgress === "function" ? runOptions.onProgress : null,
        detachAbort: null,
        inlineController: null,
        mode: w ? "worker" : "inline",
        recipe,
      };
      active = entry;
      const sig = runOptions.signal || null;
      if (sig) {
        if (sig.aborted) {
          // Defer so the Promise is returned before cancellation settles.
          setTimeout(() => { if (active === entry) cancel(); }, 0);
        } else {
          const onAbort = () => { if (active === entry) cancel(); };
          sig.addEventListener("abort", onAbort, { once: true });
          entry.detachAbort = () => sig.removeEventListener("abort", onAbort);
        }
      }
      if (w) {
        const fwd = {};
        if (runOptions.chunkSize !== undefined) fwd.chunkSize = runOptions.chunkSize;
        if (runOptions.sampleOrder !== undefined) fwd.sampleOrder = runOptions.sampleOrder;
        if (runOptions.manifest !== undefined) fwd.manifest = runOptions.manifest;
        w.postMessage({ type: "run", runId, recipe, options: fwd });
        return;
      }
      if (!fallbackInline) {
        settleActive("reject", new Error("Worker is unavailable and inline fallback is disabled"));
        return;
      }
      const controller = new AbortController();
      entry.inlineController = controller;
      runExperiment(recipe, Object.assign({}, runOptions, { signal: controller.signal })).then(
        (report) => { if (active === entry) settleActive("resolve", report); },
        (err) => { if (active === entry) settleActive("reject", err); },
      );
    });
  }

  /* Cancel the active run. In worker mode the worker is terminated (the only
   * way to guarantee a synchronous stop regardless of kernel progress) and
   * the run Promise resolves with an INCOMPLETE report carrying zero partial
   * samples from the terminated worker. In inline mode the run's own
   * AbortController is aborted and the runner returns its partial INCOMPLETE
   * report.
   */
  function cancel() {
    const a = active;
    if (!a) {
      terminateWorker();
      return false;
    }
    if (a.mode === "worker") {
      try { worker && worker.postMessage({ type: "cancel", runId: a.runId }); } catch (_) { /* ignore */ }
      terminateWorker();
      active = null;
      if (a.detachAbort) a.detachAbort();
      buildCancelledReport(a.recipe).then(
        (rep) => a.resolve(rep),
        (err) => a.reject(err),
      );
      return true;
    }
    if (a.inlineController) a.inlineController.abort();
    return true;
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
