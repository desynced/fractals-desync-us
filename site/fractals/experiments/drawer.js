/* Collapsible [ experiment ] viewer drawer for fractals.desync.us v1.4 (Packet P1c).
 *
 * Mounted by ../viewer-tools.js inside the viewer chrome. Runs experiments in
 * a module Web Worker (createExperimentWorkerClient -> ./worker.js) off the
 * main thread. Strictly independent of viewer visual state and Compare Mode:
 * this module never reads or writes viewer uniforms, hash parameters, or the
 * Compare A/B snapshot. It only reads the URL path to label the current entry.
 *
 * Presets: the deterministic engine smoke fixture EXP-00-SMOKE (default, via
 * getDefaultSmokeRecipe()) and the current entry's registered research
 * experiment, which honestly reports NOT_IMPLEMENTED until its packet lands.
 *
 * Lifecycle: the worker client is disposed (terminating any worker) on the
 * viewer's navigation AbortSignal, on pagehide, and on explicit unmount, so no
 * worker leaks across route switches. Zero storage: no localStorage,
 * sessionStorage, or cookies.
 * Pure ES module. Bare relative imports only. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { listResearchExperiments, SMOKE_EXPERIMENT, createDefaultRecipe } from "./registry.js";
import { createExperimentWorkerClient, buildSyntheticIncompleteReport, snapshotRecipeForDispatch } from "./worker.js";
import { exportReportJson, exportReportCsv, exportReportLatex } from "./export.js";

const SMOKE_PRESET = "smoke";
const RESEARCH_PRESET = "research";

function currentSlugFromPath() {
  const path = (location.pathname || "").replace(/\/+$/, "");
  const leaf = path.split("/").pop() || "";
  return leaf.replace(/\.html$/i, "");
}

function researchForSlug(slug) {
  const list = listResearchExperiments();
  for (let i = 0; i < list.length; i++) {
    if (list[i].slug === slug) return list[i];
  }
  return null;
}

function monoNow() {
  if (typeof performance !== "undefined" && performance && typeof performance.now === "function") return performance.now();
  return Date.now();
}

const PROVENANCE_FETCH_TIMEOUT_MS = 2500;
let cachedBuildProvenance = null;

/* Load /build-meta.json in memory (zero persistent storage) with a finite
 * timeout and AbortSignal support so cancelling during provenance fetch aborts
 * immediately and never stalls or dispatches a stale run (B16).
 */
function loadBuildProvenance(runSignal) {
  if (cachedBuildProvenance) return Promise.resolve(cachedBuildProvenance);
  const emptyProv = { commit: null, assetVersion: null, releaseStatus: null, build: null };
  if (runSignal && runSignal.aborted) return Promise.resolve(emptyProv);
  if (typeof fetch !== "function") {
    cachedBuildProvenance = emptyProv;
    return Promise.resolve(emptyProv);
  }
  const fetchController = new AbortController();
  const timer = setTimeout(() => fetchController.abort(), PROVENANCE_FETCH_TIMEOUT_MS);
  const onRunAbort = () => fetchController.abort();
  if (runSignal) runSignal.addEventListener("abort", onRunAbort, { once: true });
  return fetch("/build-meta.json", { cache: "no-store", signal: fetchController.signal })
    .then((r) => (r && r.ok ? r.json() : null))
    .then((j) => {
      const prov = {
        commit: j && typeof j.commit === "string" ? j.commit : null,
        assetVersion: j && typeof j.assetVersion === "string" ? j.assetVersion : null,
        releaseStatus: j && typeof j.releaseStatus === "string" ? j.releaseStatus : null,
        build: j && typeof j.version === "string" ? j.version : null,
      };
      if (j) cachedBuildProvenance = prov;
      return prov;
    })
    .catch(() => emptyProv)
    .finally(() => {
      clearTimeout(timer);
      if (runSignal) runSignal.removeEventListener("abort", onRunAbort);
    });
}

function recipeForResearch(exp) {
  return createDefaultRecipe(exp.id);
}

function downloadText(text, filename, mime) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function el(tag, attrs, text) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const k of Object.keys(attrs)) {
      if (k === "className") node.className = attrs[k];
      else node.setAttribute(k, attrs[k]);
    }
  }
  if (text !== undefined) node.textContent = text;
  return node;
}

/* Mount the drawer into a viewer host. Returns a controller with dispose(). */
export function mountExperimentDrawer(host, opts) {
  if (!host || typeof document === "undefined") return null;
  const options = opts || {};
  const signal = options.signal || null;
  const slug = options.slug || currentSlugFromPath();
  const research = researchForSlug(slug);

  // Replace any drawer left from a previous mount.
  const prior = host.querySelector("#experimentDrawer");
  if (prior) prior.remove();
  const priorBtn = host.querySelector("#experimentDrawerBtn");
  if (priorBtn) priorBtn.remove();

  const toggle = el("button", {
    type: "button",
    id: "experimentDrawerBtn",
    className: "btn experiment-toggle",
    "aria-expanded": "false",
    "aria-controls": "experimentDrawer",
    title: "Open the experiment drawer (runs in a background worker; does not change the viewer)",
  }, "[ experiment ]");

  const panel = el("section", {
    id: "experimentDrawer",
    className: "experiment-drawer",
    role: "region",
    "aria-label": "Experiment drawer",
    "data-status": "IDLE",
    "data-result-hash": "",
    "data-active-workers": "0",
  });
  panel.hidden = true;

  const head = el("div", { className: "experiment-drawer-head" });
  head.appendChild(el("h2", { className: "experiment-drawer-title" }, "Experiment"));
  const closeBtn = el("button", { type: "button", className: "btn", id: "experimentCloseBtn" }, "[ close ]");
  head.appendChild(closeBtn);
  panel.appendChild(head);

  panel.appendChild(el("p", { className: "experiment-note" },
    "Runs execute in a background worker and never change the viewer or Compare A/B snapshot. Zero storage, zero telemetry."));

  const presetRow = el("div", { className: "experiment-row" });
  presetRow.appendChild(el("label", { for: "experimentPreset" }, "Preset"));
  const presetSel = el("select", { id: "experimentPreset", "aria-label": "Experiment preset" });
  presetSel.appendChild(el("option", { value: SMOKE_PRESET }, SMOKE_EXPERIMENT.id + " (deterministic smoke fixture)"));
  if (research) {
    presetSel.appendChild(el("option", { value: RESEARCH_PRESET },
      research.id + " " + research.title + " (" + research.status + ")"));
  }
  presetSel.value = SMOKE_PRESET;
  presetRow.appendChild(presetSel);
  panel.appendChild(presetRow);

  const meta = el("div", { className: "experiment-meta", id: "experimentPresetMeta" });
  panel.appendChild(meta);

  const actions = el("div", { className: "experiment-row experiment-actions" });
  const runBtn = el("button", { type: "button", className: "btn", id: "experimentRunBtn" }, "[ run ]");
  const cancelBtn = el("button", { type: "button", className: "btn", id: "experimentCancelBtn" }, "[ cancel ]");
  cancelBtn.disabled = true;
  const jsonBtn = el("button", { type: "button", className: "btn", id: "experimentJsonBtn" }, "[ download json ]");
  const csvBtn = el("button", { type: "button", className: "btn", id: "experimentCsvBtn" }, "[ download csv ]");
  const texBtn = el("button", { type: "button", className: "btn", id: "experimentTexBtn" }, "[ download tex ]");
  jsonBtn.disabled = true;
  csvBtn.disabled = true;
  texBtn.disabled = true;
  actions.appendChild(runBtn);
  actions.appendChild(cancelBtn);
  actions.appendChild(jsonBtn);
  actions.appendChild(csvBtn);
  actions.appendChild(texBtn);
  panel.appendChild(actions);

  const prog = el("progress", { id: "experimentProgress", max: "1", value: "0", "aria-label": "Experiment progress" });
  panel.appendChild(prog);

  const statusRow = el("div", { className: "experiment-row experiment-status-row" });
  statusRow.appendChild(el("span", { className: "experiment-label" }, "Status"));
  const badge = el("span", {
    id: "experimentStatus",
    className: "experiment-badge experiment-badge-idle",
    role: "status",
    "aria-live": "polite",
  }, "IDLE");
  statusRow.appendChild(badge);
  panel.appendChild(statusRow);

  const hashRow = el("div", { className: "experiment-hash-row" });
  hashRow.appendChild(el("span", { className: "experiment-label" }, "resultHash"));
  const hashEl = el("code", { id: "experimentResultHash" }, "-");
  hashRow.appendChild(hashEl);
  panel.appendChild(hashRow);

  const detail = el("div", { className: "experiment-detail", id: "experimentDetail", role: "status", "aria-live": "polite" });
  panel.appendChild(detail);

  // Placement: toggle goes next to [ compare ] when that row exists.
  const cmpBtn = host.querySelector("#compareModeBtn");
  if (cmpBtn && cmpBtn.parentNode) cmpBtn.parentNode.appendChild(toggle);
  else host.appendChild(toggle);
  host.appendChild(panel);

  let client = null;
  let disposed = false;
  let running = false;
  let runSeq = 0;
  let activeRunController = null;
  let activeRunCleanup = null;
  let lastReport = null;
  let status = "IDLE";

  function activeWorkers() {
    return client && client.hasWorker ? 1 : 0;
  }

  function syncAttrs() {
    panel.setAttribute("data-status", status);
    panel.setAttribute("data-result-hash", lastReport && lastReport.resultHash ? lastReport.resultHash : "");
    panel.setAttribute("data-active-workers", String(activeWorkers()));
  }

  function setStatus(next) {
    status = next;
    badge.textContent = next;
    badge.className = "experiment-badge experiment-badge-" + next.toLowerCase().replace(/_/g, "-");
    syncAttrs();
  }

  function ensureClient() {
    if (!client || client.disposed) client = createExperimentWorkerClient();
    return client;
  }

  function updateMeta() {
    if (presetSel.value === RESEARCH_PRESET && research) {
      if (research.implemented) {
        meta.textContent = research.id + ": scope " + research.scopeTag + "; backends " + research.backends.join(", ") +
          "; status " + research.status + " (live background Worker run enabled).";
      } else {
        meta.textContent = research.id + ": scope " + research.scopeTag + "; backends " + research.backends.join(", ") +
          "; status " + research.status + " (planned packet " + research.extensions.plannedPacket + "). Running it returns an honest " +
          research.status + " report.";
      }
    } else {
      meta.textContent = SMOKE_EXPERIMENT.id + ": " + SMOKE_EXPERIMENT.definition.formula +
        ". Engine verification fixture, never listed as a research result.";
    }
  }

  function selectedRecipe() {
    if (presetSel.value === RESEARCH_PRESET && research) return recipeForResearch(research);
    return createDefaultRecipe(SMOKE_EXPERIMENT.id);
  }

  function setRunningUi(on) {
    running = on;
    runBtn.disabled = on;
    cancelBtn.disabled = !on;
    presetSel.disabled = on;
  }

  function formatResearchSummary(rep) {
    const s = rep && rep.summary;
    const pooled = s && s.pooledDescriptive;
    if (!s || !pooled) return "";
    if (Array.isArray(s.domainSizes) && Array.isArray(s.corruptionCounts)) {
      const cells = Array.isArray(s.stratified) ? s.stratified.length : 0;
      return "recipeHash " + (rep.recipeHash || "-").slice(0, 12) +
        " | cells:" + cells +
        " | N:[" + s.domainSizes.join(",") + "]" +
        " | pooled descriptive reject Q1:" + pooled.singleQueryRejectCount +
        " Qm:" + pooled.multiQueryRejectCount + " exactDeg:" + pooled.exactDegreeRejectCount;
    }
    if (Array.isArray(s.blockLengths) && pooled.decoders && pooled.decoders.gallager) {
      const cells = Array.isArray(s.stratified) ? s.stratified.length : 0;
      const d = pooled.decoders;
      return "recipeHash " + (rep.recipeHash || "-").slice(0, 12) +
        " | cells:" + cells +
        " | n:[" + s.blockLengths.join(",") + "]" +
        " | pooled descriptive mlFail Gal:" + d.gallager.mlFailCount +
        " BP:" + d.minSumBp.mlFailCount + " ML:" + d.exactMl.mlFailCount +
        " | synFail Gal:" + d.gallager.syndromeFailCount + " BP:" + d.minSumBp.syndromeFailCount;
    }
    if (s.invariants && s.invariants.allPartitionCounts15 !== undefined) {
      const cells = Array.isArray(s.stratified) ? s.stratified.length : 0;
      return "recipeHash " + (rep.recipeHash || "-").slice(0, 12) +
        " | cells:" + cells +
        " | primes:[" + s.primes.join(",") + "]" +
        " | pooled descriptive humbertHit unif:" + pooled.uniformHitCount +
        " nb14:" + pooled.nonBacktrackingHitCount + " step1:" + pooled.uniformStep1HitCount;
    }
    if (s.invariants && Array.isArray(s.primes)) {
      const cells = Array.isArray(s.stratified) ? s.stratified.length : 0;
      const inv = s.invariants;
      const minMargin = typeof inv.minRamanujanMargin === "number" ? inv.minRamanujanMargin.toFixed(4) : "-";
      return "recipeHash " + (rep.recipeHash || "-").slice(0, 12) +
        " | cells:" + cells +
        " | primes:[" + s.primes.join(",") + "]" +
        " | minRamanujanMargin:" + minMargin +
        " | pooled descriptive autMixed:" + pooled.autWithinThresholdCount +
        " unifMixed:" + pooled.unifWithinThresholdCount +
        " empMixed:" + pooled.empWithinThresholdCount +
        " | f64Disagree:" + pooled.f64WalkDisagreeCount;
    }
    const d = pooled.decoders;
    if (!d || !s.conditionNumber) return "";
    const kMin = typeof s.conditionNumber.min === "number" ? s.conditionNumber.min.toFixed(1) : "-";
    const kMax = typeof s.conditionNumber.max === "number" ? s.conditionNumber.max.toFixed(1) : "-";
    const cells = Array.isArray(s.stratified) ? s.stratified.length : 0;
    const f64Count = pooled.pairedDisagreement && pooled.pairedDisagreement.anyF64VsExact
      ? pooled.pairedDisagreement.anyF64VsExact.count : 0;
    return "recipeHash " + (rep.recipeHash || "-").slice(0, 12) +
      " | cells:" + cells +
      " | kappaF [" + kMin + ", " + kMax + "]" +
      " | pooled descriptive plantedFail R:" + d.rounding.plantedFailCount + " B:" + d.babai.plantedFailCount +
      " Red:" + d.reducedBabai.plantedFailCount + " CVP:" + d.exactCvp.plantedFailCount +
      " | cvpFail R:" + d.rounding.cvpFailCount + " B:" + d.babai.cvpFailCount +
      " Red:" + d.reducedBabai.cvpFailCount + " CVP:" + d.exactCvp.cvpFailCount +
      " | f64Disagree:" + f64Count;
  }

  function showReport(rep) {
    lastReport = rep;
    const st = rep && rep.status ? rep.status : "FAIL";
    setStatus(st);
    hashEl.textContent = rep && rep.resultHash ? rep.resultHash : "-";
    const parts = [];
    if (rep) {
      parts.push(rep.experimentId + ": completed " + (rep.completedSamples || 0) + " / " + (rep.sampleCount || 0) + " samples");
      const extra = formatResearchSummary(rep);
      if (extra) parts.push(extra);
      if (rep.warnings && rep.warnings.length) parts.push(rep.warnings.join(" | "));
    }
    detail.textContent = parts.join(". ");
    jsonBtn.disabled = !rep;
    csvBtn.disabled = !rep;
    texBtn.disabled = !rep;
    prog.value = rep && rep.sampleCount ? (rep.completedSamples || 0) / rep.sampleCount : (st === "PASS" ? 1 : 0);
    if (st === "NOT_IMPLEMENTED" || st === "UNSUPPORTED") prog.value = 0;
    syncAttrs();
  }

  function runRecipe(recipe, runOpts = {}) {
    if (disposed) return Promise.reject(new Error("experiment drawer is disposed"));
    const startedAt = new Date().toISOString();
    const startedAtMs = monoNow();
    // B19: validate the ORIGINAL recipe before any cloning or snapshotting, so
    // { unknownField: undefined }, NaN / Infinity, sparse arrays, and cycles
    // are rejected exactly as direct runExperiment() rejects them. The
    // snapshot is the validated normalized recipe without derived fields.
    let recipeSnapshot;
    let recipeError = null;
    try {
      recipeSnapshot = snapshotRecipeForDispatch(recipe);
    } catch (err) {
      recipeError = err;
    }
    if (recipeError) {
      // B19: reject invalid input without disturbing a currently active run.
      return Promise.reject(recipeError);
    }
    if (activeRunController && !activeRunController.signal.aborted) {
      activeRunController.abort();
    }
    // B19: a superseded run releases its external abort listener immediately
    // instead of waiting for its (possibly pending) settlement.
    if (activeRunCleanup) {
      const prevCleanup = activeRunCleanup;
      activeRunCleanup = null;
      prevCleanup();
    }
    const seq = ++runSeq;

    // B16: Create a run-specific AbortController synchronously before
    // provenance fetch, Worker creation, or dispatch.
    const runController = new AbortController();
    activeRunController = runController;
    const externalSignal = runOpts && runOpts.signal ? runOpts.signal : null;
    let detachExternal = null;
    if (externalSignal) {
      if (externalSignal.aborted) {
        runController.abort();
      } else {
        const onExtAbort = () => runController.abort();
        externalSignal.addEventListener("abort", onExtAbort, { once: true });
        detachExternal = () => externalSignal.removeEventListener("abort", onExtAbort);
      }
    }
    const cleanup = () => {
      if (detachExternal) {
        const d = detachExternal;
        detachExternal = null;
        try { d(); } catch (_) { /* ignore */ }
      }
      if (activeRunController === runController) activeRunController = null;
      if (activeRunCleanup === cleanup) activeRunCleanup = null;
    };
    activeRunCleanup = cleanup;


    lastReport = null;
    hashEl.textContent = "-";
    jsonBtn.disabled = true;
    csvBtn.disabled = true;
    texBtn.disabled = true;
    detail.textContent = "";
    prog.value = 0;

    if (runController.signal.aborted) {
      setRunningUi(false);
      return buildSyntheticIncompleteReport(recipeSnapshot, {
        startedAt,
        startedAtMs,
        executionMode: "worker",
        runtimeProvenance: cachedBuildProvenance || undefined,
        incompleteReason: "cancelled",
        warning: "run cancelled before dispatch",
      }).then((rep) => {
        cleanup();
        if (seq === runSeq && !disposed) showReport(rep);
        return rep;
      }, (err) => {
        cleanup();
        throw err;
      });
    }

    const c = ensureClient();
    setRunningUi(true);
    setStatus("RUNNING");
    return loadBuildProvenance(runController.signal).then((runtimeProvenance) => {
      if (disposed || seq !== runSeq) return null;
      if (runController.signal.aborted) {
        return buildSyntheticIncompleteReport(recipeSnapshot, {
          startedAt,
          executionMode: "worker",
          runtimeProvenance,
          incompleteReason: "cancelled",
          warning: "run cancelled during provenance loading",
        });
      }
      return c.run(recipeSnapshot, {
        signal: runController.signal,
        startedAt,
        startedAtMs,
        runtimeProvenance,
        onProgress: (p) => {
          if (seq !== runSeq || !running || runController.signal.aborted) return;
          if (p && typeof p.fraction === "number") prog.value = p.fraction;
        },
      });
    }).then((rep) => {
      cleanup();
      if (disposed || seq !== runSeq) return rep;
      setRunningUi(false);
      if (rep) showReport(rep);
      return rep;
    }, (err) => {
      cleanup();
      if (disposed || seq !== runSeq) throw err;
      setRunningUi(false);
      lastReport = null;
      setStatus("FAIL");
      detail.textContent = String(err && err.message ? err.message : err);
      throw err;
    });
  }

  function cancelRun() {
    if (!running && !activeRunController) return false;
    const t0 = performance.now();
    let cancelled = false;
    if (activeRunController && !activeRunController.signal.aborted) {
      activeRunController.abort();
      cancelled = true;
    }
    if (client && client.cancel()) cancelled = true;
    panel.dataset.cancelRequestedAt = String(t0);
    return cancelled;
  }

  function isOpen() {
    return !panel.hidden;
  }

  function open() {
    if (disposed) return;
    panel.hidden = false;
    toggle.setAttribute("aria-expanded", "true");
    try { presetSel.focus({ preventScroll: true }); } catch (_) { presetSel.focus(); }
  }

  function close(refocus) {
    panel.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
    if (refocus) {
      try { toggle.focus({ preventScroll: true }); } catch (_) { toggle.focus(); }
    }
  }

  const listen = (target, type, fn, extra) => {
    const o = Object.assign({}, extra || {});
    if (signal) o.signal = signal;
    target.addEventListener(type, fn, o);
  };

  listen(toggle, "click", () => { if (isOpen()) close(false); else open(); });
  listen(closeBtn, "click", () => close(true));
  listen(presetSel, "change", updateMeta);
  listen(runBtn, "click", () => { runRecipe(selectedRecipe()).catch(() => {}); });
  listen(cancelBtn, "click", () => { cancelRun(); });
  listen(jsonBtn, "click", () => {
    if (!lastReport) return;
    downloadText(exportReportJson(lastReport), lastReport.experimentId + "-report.json", "application/json");
  });
  listen(csvBtn, "click", () => {
    if (!lastReport) return;
    downloadText(exportReportCsv(lastReport), lastReport.experimentId + "-results.csv", "text/csv");
  });
  listen(texBtn, "click", () => {
    if (!lastReport) return;
    downloadText(exportReportLatex(lastReport), lastReport.experimentId + "-report.tex", "application/x-tex");
  });

  // Escape closes the open drawer without leaving the viewer (capture phase
  // runs before the app-level Escape -> index handler).
  const onKey = (e) => {
    if (e.key !== "Escape" || panel.hidden || disposed) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    e.stopPropagation();
    close(true);
  };
  listen(window, "keydown", onKey, { capture: true });

  function dispose() {
    if (disposed) return;
    disposed = true;
    runSeq++;
    running = false;
    if (activeRunController && !activeRunController.signal.aborted) {
      activeRunController.abort();
    }
    activeRunController = null;
    if (activeRunCleanup) {
      const prevCleanup = activeRunCleanup;
      activeRunCleanup = null;
      try { prevCleanup(); } catch (_) { /* ignore */ }
    }
    if (client) {
      try { client.dispose(); } catch (_) { /* ignore */ }
    }
    window.removeEventListener("keydown", onKey, { capture: true });
    window.removeEventListener("pagehide", onPageHide);
    panel.remove();
    toggle.remove();
    if (window.fractalsExperimentDrawer === hook) delete window.fractalsExperimentDrawer;
  }

  function onPageHide() {
    if (client) {
      try { client.dispose(); } catch (_) { /* ignore */ }
    }
    syncAttrs();
  }
  window.addEventListener("pagehide", onPageHide);
  if (signal) signal.addEventListener("abort", dispose, { once: true });

  const hook = {
    slug: slug,
    open,
    close: () => close(false),
    isOpen,
    getStatus: () => status,
    getActiveWorkerCount: () => activeWorkers(),
    getLastReport: () => (lastReport ? JSON.parse(JSON.stringify(lastReport)) : null),
    getLastExport: (format) => {
      if (!lastReport) return null;
      if (format === "csv") return exportReportCsv(lastReport);
      if (format === "tex") return exportReportLatex(lastReport);
      return exportReportJson(lastReport);
    },
    setPreset: (name) => {
      presetSel.value = name === RESEARCH_PRESET ? RESEARCH_PRESET : SMOKE_PRESET;
      updateMeta();
      return presetSel.value;
    },
    /* Run a preset ("smoke" | "research") or an explicit recipe object. */
    runPreset: (o) => {
      const p = o || {};
      const opts = p.signal ? { signal: p.signal } : {};
      if (p.recipe) return runRecipe(p.recipe, opts);
      if (p.preset) {
        presetSel.value = p.preset === RESEARCH_PRESET ? RESEARCH_PRESET : SMOKE_PRESET;
        updateMeta();
      }
      return runRecipe(selectedRecipe(), opts);
    },
    cancel: () => cancelRun(),
    dispose,
    get disposed() { return disposed; },
  };
  window.fractalsExperimentDrawer = hook;

  updateMeta();
  syncAttrs();
  return hook;
}




