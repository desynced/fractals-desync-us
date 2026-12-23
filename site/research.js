/* /research portal scaffold for fractals.desync.us v1.4 (Packet P1c).
 * Renders the 14 registered research experiments from listResearchExperiments()
 * with honest NOT_IMPLEMENTED status badges, and runs the deterministic smoke
 * fixture EXP-00-SMOKE in a module Web Worker via createExperimentWorkerClient.
 * Directly routable only: no top navigation links point here in P1.
 * Zero storage: no localStorage, sessionStorage, or cookies. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { listResearchExperiments, SMOKE_EXPERIMENT, createDefaultRecipe } from "./fractals/experiments/registry.js";
import { createExperimentWorkerClient, buildSyntheticIncompleteReport, snapshotRecipeForDispatch } from "./fractals/experiments/worker.js";
import { exportReportJson, exportReportCsv, exportReportLatex } from "./fractals/experiments/export.js";

const $ = (id) => document.getElementById(id);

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

function renderResearchGrid() {
  const grid = $("researchGrid");
  if (!grid) return;
  grid.replaceChildren();
  const list = listResearchExperiments();
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    const card = el("article", { className: "research-exp", "data-experiment-id": e.id, "data-status": e.status });
    const top = el("div", { className: "research-exp-top" });
    top.appendChild(el("span", { className: "research-exp-id" }, e.id));
    top.appendChild(el("span", {
      className: "research-badge research-badge-" + e.status.toLowerCase().replace(/_/g, "-"),
      "data-badge": e.status,
    }, e.status));
    card.appendChild(top);
    const h = el("h3", { className: "research-exp-title" });
    const a = el("a", { href: e.entryUrl }, "Entry " + e.entryNumber + ": " + e.title);
    h.appendChild(a);
    card.appendChild(h);
    const dl = el("dl", { className: "research-exp-meta" });
    const rows = [
      ["Entry route", e.entryUrl],
      ["Scope", e.scopeTag],
      ["Backends", e.backends.join(", ")],
      ["Budget", "sweep points <= " + e.defaultBudget.maxSweepPoints + ", samples <= " + e.defaultBudget.maxSamples +
        ", replicates <= " + e.defaultBudget.maxReplicates + ", wall <= " + e.defaultBudget.maxWallMs + " ms"],
      ["Planned packet", e.extensions && e.extensions.plannedPacket ? e.extensions.plannedPacket : "later"],
    ];
    for (let j = 0; j < rows.length; j++) {
      dl.appendChild(el("dt", null, rows[j][0]));
      dl.appendChild(el("dd", null, rows[j][1]));
    }
    card.appendChild(dl);
    if (e.implemented) {
      const box = el("div", {
        className: "research-live-box",
        "data-live-experiment": e.id,
        "data-run-status": "IDLE",
        "data-result-hash": "",
      });
      const row = el("div", { className: "research-actions" });
      const runB = el("button", { type: "button", "data-exp-run": e.id }, "[ run " + e.id + " ]");
      const canB = el("button", { type: "button", "data-exp-cancel": e.id, disabled: "" }, "[ cancel ]");
      const jsB = el("button", { type: "button", "data-exp-json": e.id, disabled: "" }, "[ download json ]");
      const csB = el("button", { type: "button", "data-exp-csv": e.id, disabled: "" }, "[ download csv ]");
      const txB = el("button", { type: "button", "data-exp-tex": e.id, disabled: "" }, "[ download tex ]");
      const pr = el("progress", { "data-exp-progress": e.id, max: "1", value: "0", "aria-label": e.id + " run progress" });
      const stB = el("span", { className: "research-badge research-badge-idle", "data-exp-status": e.id, role: "status", "aria-live": "polite" }, "IDLE");
      row.appendChild(runB);
      row.appendChild(canB);
      row.appendChild(jsB);
      row.appendChild(csB);
      row.appendChild(txB);
      row.appendChild(pr);
      row.appendChild(stB);
      box.appendChild(row);
      const hLine = el("p", { className: "research-hash" });
      hLine.appendChild(el("span", { className: "research-label" }, "resultHash "));
      hLine.appendChild(el("code", { "data-exp-hash": e.id }, "-"));
      box.appendChild(hLine);
      box.appendChild(el("p", { className: "research-note", "data-exp-detail": e.id, role: "status", "aria-live": "polite" }, ""));
      card.appendChild(box);
    }
    grid.appendChild(card);
  }
  grid.setAttribute("data-count", String(list.length));
}

function monoNow() {
  if (typeof performance !== "undefined" && performance && typeof performance.now === "function") return performance.now();
  return Date.now();
}

const PROVENANCE_FETCH_TIMEOUT_MS = 2500;
let cachedBuildMeta = null;

function fetchBuildMetaOnce(runSignal) {
  if (cachedBuildMeta) return Promise.resolve(cachedBuildMeta);
  if (runSignal && runSignal.aborted) return Promise.resolve(null);
  if (typeof fetch !== "function") return Promise.resolve(null);
  const fetchController = new AbortController();
  const timer = setTimeout(() => fetchController.abort(), PROVENANCE_FETCH_TIMEOUT_MS);
  const onRunAbort = () => fetchController.abort();
  if (runSignal) runSignal.addEventListener("abort", onRunAbort, { once: true });
  return fetch("/build-meta.json", { cache: "no-store", signal: fetchController.signal })
    .then((r) => (r && r.ok ? r.json() : null))
    .then((j) => {
      if (j) cachedBuildMeta = j;
      return j;
    })
    .catch(() => null)
    .finally(() => {
      clearTimeout(timer);
      if (runSignal) runSignal.removeEventListener("abort", onRunAbort);
    });
}

function provenanceFromMeta(j) {
  return {
    commit: j && typeof j.commit === "string" ? j.commit : null,
    assetVersion: j && typeof j.assetVersion === "string" ? j.assetVersion : null,
    releaseStatus: j && typeof j.releaseStatus === "string" ? j.releaseStatus : null,
    build: j && typeof j.version === "string" ? j.version : null,
  };
}

function loadBuildProvenance(runSignal) {
  return fetchBuildMetaOnce(runSignal).then(provenanceFromMeta);
}

function stampBuild() {
  const out = $("buildStamp");
  if (!out) return;
  fetchBuildMetaOnce().then((j) => {
    if (!j) { out.textContent = "build-meta.json unavailable"; return; }
    out.textContent = "version " + (j.version || "?") + " | asset " + (j.assetVersion || "?") +
      " | commit " + (j.commit || "?") + " | " + (j.releaseStatus || "?");
  });
}

function mountSmokePanel() {
  const panel = $("smokePanel");
  if (!panel) return;
  const runBtn = $("smokeRunBtn");
  const cancelBtn = $("smokeCancelBtn");
  const jsonBtn = $("smokeJsonBtn");
  const csvBtn = $("smokeCsvBtn");
  const prog = $("smokeProgress");
  const badge = $("smokeStatus");
  const hashEl = $("smokeResultHash");
  const detail = $("smokeDetail");

  let client = null;
  let running = false;
  let seq = 0;
  let activeRunController = null;
  let activeRunCleanup = null;
  let lastReport = null;
  let status = "IDLE";

  function activeWorkers() { return client && client.hasWorker ? 1 : 0; }
  function syncAttrs() {
    panel.setAttribute("data-status", status);
    panel.setAttribute("data-result-hash", lastReport && lastReport.resultHash ? lastReport.resultHash : "");
    panel.setAttribute("data-active-workers", String(activeWorkers()));
  }
  function setStatus(next) {
    status = next;
    badge.textContent = next;
    badge.className = "research-badge research-badge-" + next.toLowerCase().replace(/_/g, "-");
    syncAttrs();
  }
  function setRunning(on) {
    running = on;
    runBtn.disabled = on;
    cancelBtn.disabled = !on;
  }
  function ensureClient() {
    if (!client || client.disposed) client = createExperimentWorkerClient();
    return client;
  }
  function showReport(rep) {
    lastReport = rep;
    const st = rep && rep.status ? rep.status : "FAIL";
    setStatus(st);
    hashEl.textContent = rep && rep.resultHash ? rep.resultHash : "-";
    const parts = [];
    if (rep) {
      parts.push(rep.experimentId + ": completed " + (rep.completedSamples || 0) + " / " + (rep.sampleCount || 0) + " samples");
      if (rep.warnings && rep.warnings.length) parts.push(rep.warnings.join(" | "));
    }
    detail.textContent = parts.join(". ");
    jsonBtn.disabled = !rep;
    csvBtn.disabled = !rep;
    prog.value = rep && rep.sampleCount ? (rep.completedSamples || 0) / rep.sampleCount : 0;
    syncAttrs();
  }
  function runRecipe(recipe, runOpts = {}) {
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
    const my = ++seq;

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
    detail.textContent = "";
    prog.value = 0;

    if (runController.signal.aborted) {
      setRunning(false);
      return buildSyntheticIncompleteReport(recipeSnapshot, {
        startedAt,
        startedAtMs,
        executionMode: "worker",
        runtimeProvenance: cachedBuildMeta ? provenanceFromMeta(cachedBuildMeta) : undefined,
        incompleteReason: "cancelled",
        warning: "run cancelled before dispatch",
      }).then((rep) => {
        cleanup();
        if (my === seq) showReport(rep);
        return rep;
      }, (err) => {
        cleanup();
        throw err;
      });
    }

    const c = ensureClient();
    setRunning(true);
    setStatus("RUNNING");
    return loadBuildProvenance(runController.signal).then((runtimeProvenance) => {
      if (my !== seq) return null;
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
        onProgress: (p) => { if (my === seq && running && !runController.signal.aborted && p && typeof p.fraction === "number") prog.value = p.fraction; },
      });
    }).then((rep) => {
      cleanup();
      if (my !== seq) return rep;
      setRunning(false);
      if (rep) showReport(rep);
      return rep;
    }, (err) => {
      cleanup();
      if (my !== seq) throw err;
      setRunning(false);
      lastReport = null;
      setStatus("FAIL");
      detail.textContent = String(err && err.message ? err.message : err);
      throw err;
    });
  }
  function cancelRun() {
    if (!running && !activeRunController) return false;
    let cancelled = false;
    if (activeRunController && !activeRunController.signal.aborted) {
      activeRunController.abort();
      cancelled = true;
    }
    if (client && client.cancel()) cancelled = true;
    return cancelled;
  }

  runBtn.addEventListener("click", () => { runRecipe(createDefaultRecipe(SMOKE_EXPERIMENT.id)).catch(() => {}); });
  cancelBtn.addEventListener("click", () => { cancelRun(); });
  jsonBtn.addEventListener("click", () => {
    if (lastReport) downloadText(exportReportJson(lastReport), lastReport.experimentId + "-report.json", "application/json");
  });
  csvBtn.addEventListener("click", () => {
    if (lastReport) downloadText(exportReportCsv(lastReport), lastReport.experimentId + "-results.csv", "text/csv");
  });

  const cardReports = Object.create(null);

  function formatExpSummary(rep) {
    const s = rep && rep.summary;
    if (!s || !s.decoders || !s.conditionNumber) return "";
    const d = s.decoders;
    const kMin = typeof s.conditionNumber.min === "number" ? s.conditionNumber.min.toFixed(1) : "-";
    const kMax = typeof s.conditionNumber.max === "number" ? s.conditionNumber.max.toFixed(1) : "-";
    const f64 = s.pairedDisagreement && s.pairedDisagreement.anyF64VsExact ? s.pairedDisagreement.anyF64VsExact.count : 0;
    return "recipeHash " + (rep.recipeHash || "-").slice(0, 12) +
      " | kappaF [" + kMin + ", " + kMax + "]" +
      " | plantedFail R:" + d.rounding.plantedFailCount + " B:" + d.babai.plantedFailCount +
      " Red:" + d.reducedBabai.plantedFailCount + " CVP:" + d.exactCvp.plantedFailCount +
      " | cvpFail R:" + d.rounding.cvpFailCount + " B:" + d.babai.cvpFailCount +
      " Red:" + d.reducedBabai.cvpFailCount + " CVP:" + d.exactCvp.cvpFailCount +
      " | f64Disagree:" + f64;
  }

  function runLiveCard(expId, opts = {}) {
    const box = document.querySelector('[data-live-experiment="' + expId + '"]');
    const runB = box ? box.querySelector('[data-exp-run]') : null;
    const canB = box ? box.querySelector('[data-exp-cancel]') : null;
    const jsB = box ? box.querySelector('[data-exp-json]') : null;
    const csB = box ? box.querySelector('[data-exp-csv]') : null;
    const txB = box ? box.querySelector('[data-exp-tex]') : null;
    const pr = box ? box.querySelector('[data-exp-progress]') : null;
    const stB = box ? box.querySelector('[data-exp-status]') : null;
    const hashC = box ? box.querySelector('[data-exp-hash]') : null;
    const detP = box ? box.querySelector('[data-exp-detail]') : null;
    if (runB) runB.disabled = true;
    if (canB) canB.disabled = false;
    if (jsB) jsB.disabled = true;
    if (csB) csB.disabled = true;
    if (txB) txB.disabled = true;
    if (stB) { stB.textContent = "RUNNING"; stB.className = "research-badge research-badge-running"; }
    if (box) box.setAttribute("data-run-status", "RUNNING");
    if (pr) pr.value = 0;
    const recipe = opts && opts.recipe ? opts.recipe : createDefaultRecipe(expId);
    return runRecipe(recipe, opts).then((rep) => {
      if (runB) runB.disabled = false;
      if (canB) canB.disabled = true;
      if (!rep) return rep;
      cardReports[expId] = rep;
      const st = rep.status || "FAIL";
      if (stB) { stB.textContent = st; stB.className = "research-badge research-badge-" + st.toLowerCase().replace(/_/g, "-"); }
      if (box) {
        box.setAttribute("data-run-status", st);
        box.setAttribute("data-result-hash", rep.resultHash || "");
      }
      if (hashC) hashC.textContent = rep.resultHash || "-";
      if (pr) pr.value = rep.sampleCount ? (rep.completedSamples || 0) / rep.sampleCount : 0;
      if (detP) {
        const extra = formatExpSummary(rep);
        detP.textContent = rep.experimentId + ": completed " + (rep.completedSamples || 0) + " / " + (rep.sampleCount || 0) + " samples" + (extra ? ". " + extra : "");
      }
      if (jsB) jsB.disabled = false;
      if (csB) csB.disabled = false;
      if (txB) txB.disabled = false;
      return rep;
    }, (err) => {
      if (runB) runB.disabled = false;
      if (canB) canB.disabled = true;
      if (stB) { stB.textContent = "FAIL"; stB.className = "research-badge research-badge-fail"; }
      if (box) box.setAttribute("data-run-status", "FAIL");
      if (detP) detP.textContent = String(err && err.message ? err.message : err);
      throw err;
    });
  }

  const gridEl = $("researchGrid");
  if (gridEl) {
    gridEl.addEventListener("click", (ev) => {
      const btn = ev.target && ev.target.closest ? ev.target.closest("button") : null;
      if (!btn) return;
      const runId = btn.getAttribute("data-exp-run");
      if (runId) { runLiveCard(runId).catch(() => {}); return; }
      if (btn.getAttribute("data-exp-cancel")) { cancelRun(); return; }
      const jsId = btn.getAttribute("data-exp-json");
      if (jsId && cardReports[jsId]) {
        downloadText(exportReportJson(cardReports[jsId]), jsId + "-report.json", "application/json");
        return;
      }
      const csId = btn.getAttribute("data-exp-csv");
      if (csId && cardReports[csId]) {
        downloadText(exportReportCsv(cardReports[csId]), csId + "-results.csv", "text/csv");
        return;
      }
      const txId = btn.getAttribute("data-exp-tex");
      if (txId && cardReports[txId]) {
        downloadText(exportReportLatex(cardReports[txId]), txId + "-report.tex", "application/x-tex");
      }
    });
  }

  function teardown() {
    seq++;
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
    syncAttrs();
  }
  window.addEventListener("pagehide", teardown);

  window.fractalsResearch = {
    smokeExperimentId: SMOKE_EXPERIMENT.id,
    getStatus: () => status,
    getActiveWorkerCount: () => activeWorkers(),
    getLastReport: () => (lastReport ? JSON.parse(JSON.stringify(lastReport)) : null),
    getLastExport: (fmt) => {
      if (!lastReport) return null;
      if (fmt === "csv") return exportReportCsv(lastReport);
      if (fmt === "tex") return exportReportLatex(lastReport);
      return exportReportJson(lastReport);
    },
    runExperimentById: (id, opts) => runLiveCard(id, opts),
    getExperimentReport: (id) => (cardReports[id] ? JSON.parse(JSON.stringify(cardReports[id])) : null),
    getExperimentExport: (id, fmt) => {
      const rep = cardReports[id];
      if (!rep) return null;
      if (fmt === "csv") return exportReportCsv(rep);
      if (fmt === "tex") return exportReportLatex(rep);
      return exportReportJson(rep);
    },
    runSmoke: (o) => runRecipe(
      o && o.recipe ? o.recipe : createDefaultRecipe(SMOKE_EXPERIMENT.id),
      o && o.signal ? { signal: o.signal } : {},
    ),
    cancel: () => cancelRun(),
    teardown,
    researchCount: () => listResearchExperiments().length,
  };
  syncAttrs();
}

renderResearchGrid();
mountSmokePanel();
stampBuild();
