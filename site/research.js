/* /research portal for fractals.desync.us v1.4 (Packets P1c / P2).
 * Renders the 14 registered research experiments from listResearchExperiments()
 * with honest IMPLEMENTED / NOT_IMPLEMENTED status badges, and runs live
 * experiments and the deterministic smoke fixture EXP-00-SMOKE in a module Web
 * Worker through a headless per-slot execution controller (B25).
 * Directly routable only: no top navigation links point here in P1/P2.
 * Zero storage: no localStorage, sessionStorage, or cookies. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { listResearchExperiments, SMOKE_EXPERIMENT, createDefaultRecipe } from "./fractals/experiments/registry.js";
import { metaForLoadedAssets, registerServiceWorker } from "/fractals/a11y.js?v=76";

registerServiceWorker();
import { createExperimentWorkerClient, buildSyntheticIncompleteReport, snapshotRecipeForDispatch } from "./fractals/experiments/worker.js";
import { exportReportJson, exportReportCsv, exportReportLatex } from "./fractals/experiments/export.js";
import { formatExperimentResultSummary, formatVerificationClaims } from "./fractals/experiments/format.js";
import { getArchivedBaseline, compareWithArchived, buildVerificationReceipt, serializeVerificationReceipt } from "./fractals/research/reproduce.js";
import { mountAtlasGraph, renderAtlasDatasetCard } from "./fractals/research/atlas-graph.js";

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
      j = metaForLoadedAssets(j);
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

function formatExpSummary(rep, expMeta) {
  return formatExperimentResultSummary(rep, expMeta);
}

/* Headless execution controller separate from DOM/UI consumers (B25).
 * Each slot (the smoke panel or an individual research card) owns isolated
 * { runGeneration, abortController, status, progress, lastReport, cleanup }
 * state. Single-active-worker policy: starting a run in any slot cancels any
 * previously running slot cleanly without mutating any other slot's stored
 * lastReport or export state.
 */
function createPortalExecutionController() {
  const slots = new Map();
  const listeners = new Map();
  let client = null;
  let activeSlotId = null;

  function ensureClient() {
    if (!client || client.disposed) client = createExperimentWorkerClient();
    return client;
  }

  function ensureSlot(slotId) {
    let slot = slots.get(slotId);
    if (!slot) {
      slot = {
        slotId,
        runGeneration: 0,
        abortController: null,
        status: "IDLE",
        progress: 0,
        lastReport: null,
        lastError: null,
        cleanup: null,
      };
      slots.set(slotId, slot);
    }
    return slot;
  }

  function notify(slotId) {
    const slot = ensureSlot(slotId);
    const fn = listeners.get(slotId);
    if (typeof fn === "function") fn(slot);
  }

  function subscribe(slotId, fn) {
    ensureSlot(slotId);
    listeners.set(slotId, fn);
    notify(slotId);
  }

  function abortSlotRun(slot, invalidateGeneration) {
    if (invalidateGeneration) slot.runGeneration++;
    if (slot.abortController && !slot.abortController.signal.aborted) {
      slot.abortController.abort();
    }
    slot.abortController = null;
    if (slot.cleanup) {
      const fn = slot.cleanup;
      slot.cleanup = null;
      try { fn(); } catch (_) { /* ignore */ }
    }
    if (activeSlotId === slot.slotId) {
      activeSlotId = null;
      if (client) {
        try { client.cancel(); } catch (_) { /* ignore */ }
      }
    }
  }

  function runInSlot(slotId, recipe, runOpts = {}) {
    const startedAt = new Date().toISOString();
    const startedAtMs = monoNow();

    // B19: validate ORIGINAL recipe before cloning or disturbing any active run.
    let recipeSnapshot;
    try {
      recipeSnapshot = snapshotRecipeForDispatch(recipe);
    } catch (err) {
      return Promise.reject(err);
    }

    // Enforce bounded single-active-worker policy without clobbering other slots' reports.
    if (activeSlotId && activeSlotId !== slotId) {
      const prev = slots.get(activeSlotId);
      if (prev) {
        abortSlotRun(prev, true);
        if (prev.status === "RUNNING") {
          prev.status = prev.lastReport && prev.lastReport.status ? prev.lastReport.status : "IDLE";
          notify(prev.slotId);
        }
      }
    }

    const slot = ensureSlot(slotId);
    // Replacement run in the same slot supersedes prior generation immediately.
    if (slot.abortController || slot.cleanup) {
      abortSlotRun(slot, false);
    }

    const myGen = ++slot.runGeneration;
    const runController = new AbortController();
    slot.abortController = runController;
    activeSlotId = slotId;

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
      if (slot.abortController === runController) slot.abortController = null;
      if (slot.cleanup === cleanup) slot.cleanup = null;
      if (activeSlotId === slotId && slot.runGeneration === myGen) activeSlotId = null;
    };
    slot.cleanup = cleanup;

    slot.lastReport = null;
    slot.lastError = null;
    slot.progress = 0;

    if (runController.signal.aborted) {
      return buildSyntheticIncompleteReport(recipeSnapshot, {
        startedAt,
        startedAtMs,
        executionMode: "worker",
        runtimeProvenance: cachedBuildMeta ? provenanceFromMeta(cachedBuildMeta) : undefined,
        incompleteReason: "cancelled",
        warning: "run cancelled before dispatch",
      }).then((rep) => {
        cleanup();
        if (myGen === slot.runGeneration) {
          slot.lastReport = rep;
          slot.status = rep && rep.status ? rep.status : "INCOMPLETE";
          slot.progress = rep && rep.sampleCount ? (rep.completedSamples || 0) / rep.sampleCount : 0;
          notify(slotId);
        }
        return rep;
      }, (err) => {
        cleanup();
        throw err;
      });
    }

    const c = ensureClient();
    slot.status = "RUNNING";
    notify(slotId);

    return loadBuildProvenance(runController.signal).then((runtimeProvenance) => {
      if (myGen !== slot.runGeneration) return null;
      if (runController.signal.aborted) {
        return buildSyntheticIncompleteReport(recipeSnapshot, {
          startedAt,
          startedAtMs,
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
          if (myGen !== slot.runGeneration || runController.signal.aborted) return;
          if (p && typeof p.fraction === "number") {
            slot.progress = p.fraction;
            notify(slotId);
          }
        },
      });
    }).then((rep) => {
      cleanup();
      if (myGen !== slot.runGeneration) return rep;
      if (rep) {
        slot.lastReport = rep;
        slot.status = rep.status || "FAIL";
        slot.progress = rep.sampleCount ? (rep.completedSamples || 0) / rep.sampleCount : 0;
      } else {
        slot.status = "IDLE";
      }
      notify(slotId);
      return rep;
    }, (err) => {
      cleanup();
      if (myGen !== slot.runGeneration) throw err;
      slot.lastReport = null;
      slot.lastError = String(err && err.message ? err.message : err);
      slot.status = "FAIL";
      notify(slotId);
      throw err;
    });
  }

  function cancelSlot(slotId) {
    const slot = slots.get(slotId);
    if (!slot || (!slot.abortController && slot.status !== "RUNNING")) return false;
    let cancelled = false;
    if (slot.abortController && !slot.abortController.signal.aborted) {
      slot.abortController.abort();
      cancelled = true;
    }
    if (activeSlotId === slotId && client && client.cancel()) cancelled = true;
    return cancelled;
  }

  function cancelActive() {
    if (!activeSlotId) return false;
    return cancelSlot(activeSlotId);
  }

  function teardown() {
    for (const slot of slots.values()) {
      abortSlotRun(slot, true);
      if (slot.status === "RUNNING") {
        slot.status = slot.lastReport && slot.lastReport.status ? slot.lastReport.status : "IDLE";
      }
    }
    activeSlotId = null;
    if (client) {
      try { client.dispose(); } catch (_) { /* ignore */ }
    }
    for (const slotId of slots.keys()) notify(slotId);
  }

  return {
    subscribe,
    runInSlot,
    cancelSlot,
    cancelActive,
    teardown,
    getSlot: (slotId) => ensureSlot(slotId),
    getActiveWorkerCount: () => (client && client.hasWorker ? 1 : 0),
    getReport: (slotId) => {
      const s = slots.get(slotId);
      return s && s.lastReport ? JSON.parse(JSON.stringify(s.lastReport)) : null;
    },
    exportReport: (slotId, fmt) => {
      const s = slots.get(slotId);
      const rep = s && s.lastReport;
      if (!rep) return null;
      if (fmt === "csv") return exportReportCsv(rep);
      if (fmt === "tex") return exportReportLatex(rep);
      return exportReportJson(rep);
    },
    getSlotSnapshot: (slotId) => {
      const s = ensureSlot(slotId);
      return {
        slotId: s.slotId,
        runGeneration: s.runGeneration,
        status: s.status,
        progress: s.progress,
        hasReport: !!s.lastReport,
        resultHash: s.lastReport && s.lastReport.resultHash ? s.lastReport.resultHash : "",
      };
    },
  };
}

function renderResearchGrid() {
  const grid = $("researchGrid");
  if (!grid) return;
  grid.replaceChildren();
  const list = listResearchExperiments();
  const implCount = list.filter((item) => item.implemented).length;
  const countsEl = $("researchCounts");
  if (countsEl) {
    countsEl.textContent = implCount + " / " + list.length + " registered research experiments IMPLEMENTED" +
      (implCount < list.length ? " (" + (list.length - implCount) + " pending)" : " (all live)");
    countsEl.setAttribute("data-implemented-count", String(implCount));
    countsEl.setAttribute("data-total-count", String(list.length));
  }
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    const card = el("article", { id: e.id, className: "research-exp", "data-experiment-id": e.id, "data-status": e.status });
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
    if (e.description) {
      card.appendChild(el("p", { className: "research-exp-desc" }, e.description));
    }
    const plannedList = Array.isArray(e.plannedBackends) && e.plannedBackends.length
      ? e.plannedBackends.join(", ")
      : "none";
    const rows = [
      ["Entry route", e.entryUrl],
      ["Scope", e.scopeTag],
      ["Unit of analysis", e.unitOfAnalysis || "sample"],
      ["Backends (executable)", e.backends.join(", ")],
      ["Backends (planned)", plannedList],
      ["Published fixture", e.publishedFixture || "default recipe"],
      ["Limitations", e.limitations || "See docs/EXPERIMENT-METHODS.md"],
      ["Budget", "sweep points <= " + e.defaultBudget.maxSweepPoints + ", samples <= " + e.defaultBudget.maxSamples +
        ", replicates <= " + e.defaultBudget.maxReplicates + ", wall <= " + e.defaultBudget.maxWallMs + " ms"],
    ];
    for (let j = 0; j < rows.length; j++) {
      dl.appendChild(el("dt", null, rows[j][0]));
      dl.appendChild(el("dd", null, rows[j][1]));
    }
    card.appendChild(dl);
    const claims = formatVerificationClaims(e);
    const claimsBox = el("div", { className: "research-claims", "data-verification-claims": e.id });
    for (let c = 0; c < claims.length; c++) {
      const item = el("div", { className: "research-claim-row", "data-claim": claims[c].key });
      item.appendChild(el("span", { className: "research-claim-badge" }, claims[c].label));
      item.appendChild(el("span", { className: "research-claim-val" }, " " + claims[c].value));
      claimsBox.appendChild(item);
    }
    card.appendChild(claimsBox);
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
      const rcB = el("button", { type: "button", "data-exp-receipt": e.id, disabled: "" }, "[ download receipt ]");
      row.appendChild(runB);
      row.appendChild(canB);
      row.appendChild(jsB);
      row.appendChild(csB);
      row.appendChild(txB);
      row.appendChild(rcB);
      box.appendChild(row);
      const pr = el("progress", { className: "research-progress", "data-exp-progress": e.id, max: "1", value: "0" });
      box.appendChild(pr);
      const meta = el("dl", { className: "research-smoke-meta" });
      meta.appendChild(el("dt", null, "Run status"));
      const stDd = el("dd");
      stDd.appendChild(el("span", { className: "research-badge research-badge-idle", "data-exp-status": e.id }, "IDLE"));
      meta.appendChild(stDd);
      meta.appendChild(el("dt", null, "resultHash"));
      const hashDd = el("dd");
      hashDd.appendChild(el("code", { "data-exp-hash": e.id }, "-"));
      meta.appendChild(hashDd);
      meta.appendChild(el("dt", null, "Archived parity"));
      const verDd = el("dd");
      verDd.appendChild(el("span", { "data-exp-verify": e.id }, "-"));
      meta.appendChild(verDd);
      box.appendChild(meta);
      box.appendChild(el("p", { className: "research-note", "data-exp-detail": e.id, role: "status", "aria-live": "polite" }, ""));
      card.appendChild(box);
    }
    grid.appendChild(card);
  }
  grid.setAttribute("data-count", String(list.length));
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

function mountPortal() {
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

  const SMOKE_SLOT = "smoke";
  const controller = createPortalExecutionController();

  controller.subscribe(SMOKE_SLOT, (slot) => {
    const isRunning = slot.status === "RUNNING";
    const rep = slot.lastReport;
    runBtn.disabled = isRunning;
    cancelBtn.disabled = !isRunning;
    jsonBtn.disabled = !rep;
    csvBtn.disabled = !rep;
    badge.textContent = slot.status;
    badge.className = "research-badge research-badge-" + slot.status.toLowerCase().replace(/_/g, "-");
    hashEl.textContent = rep && rep.resultHash ? rep.resultHash : "-";
    prog.value = slot.progress;
    if (slot.lastError) {
      detail.textContent = slot.lastError;
    } else if (rep) {
      const parts = [rep.experimentId + ": completed " + (rep.completedSamples || 0) + " / " + (rep.sampleCount || 0) + " samples"];
      if (rep.warnings && rep.warnings.length) parts.push(rep.warnings.join(" | "));
      detail.textContent = parts.join(". ");
    } else if (!isRunning) {
      detail.textContent = "";
    }
    panel.setAttribute("data-status", slot.status);
    panel.setAttribute("data-result-hash", rep && rep.resultHash ? rep.resultHash : "");
    panel.setAttribute("data-active-workers", String(controller.getActiveWorkerCount()));
  });

  function bindCardSlot(expId) {
    controller.subscribe(expId, (slot) => {
      const box = document.querySelector('[data-live-experiment="' + expId + '"]');
      if (!box) return;
      const runB = box.querySelector('[data-exp-run]');
      const canB = box.querySelector('[data-exp-cancel]');
      const jsB = box.querySelector('[data-exp-json]');
      const csB = box.querySelector('[data-exp-csv]');
      const txB = box.querySelector('[data-exp-tex]');
      const rcB = box.querySelector('[data-exp-receipt]');
      const pr = box.querySelector('[data-exp-progress]');
      const stB = box.querySelector('[data-exp-status]');
      const hashC = box.querySelector('[data-exp-hash]');
      const verS = box.querySelector('[data-exp-verify]');
      const detP = box.querySelector('[data-exp-detail]');
      const isRunning = slot.status === "RUNNING";
      const rep = slot.lastReport;
      const archived = getArchivedBaseline(expId);
      if (runB) runB.disabled = isRunning;
      if (canB) canB.disabled = !isRunning;
      if (jsB) jsB.disabled = !rep;
      if (csB) csB.disabled = !rep;
      if (txB) txB.disabled = !rep;
      if (rcB) rcB.disabled = !(rep && archived);
      if (stB) {
        stB.textContent = slot.status;
        stB.className = "research-badge research-badge-" + slot.status.toLowerCase().replace(/_/g, "-");
      }
      box.setAttribute("data-run-status", slot.status);
      box.setAttribute("data-result-hash", rep && rep.resultHash ? rep.resultHash : "");
      if (hashC) hashC.textContent = rep && rep.resultHash ? rep.resultHash : "-";
      if (verS) {
        if (rep && archived) {
          const cmp = compareWithArchived(rep, archived);
          const ms = typeof rep.elapsedMs === "number" && Number.isFinite(rep.elapsedMs) ? Math.round(rep.elapsedMs * 10) / 10 : 0;
          verS.textContent = cmp.statusLabel + " (" + ms + " ms)";
          verS.className = cmp.exactMatch ? "research-badge research-badge-pass" : "research-badge research-badge-fail";
        } else {
          verS.textContent = "-";
          verS.className = "";
        }
      }
      if (pr) pr.value = slot.progress;
      if (detP) {
        if (slot.lastError) {
          detP.textContent = slot.lastError;
        } else if (rep) {
          const expMeta = listResearchExperiments().find((item) => item.id === expId) || null;
          detP.textContent = formatExpSummary(rep, expMeta);
        } else if (!isRunning) {
          detP.textContent = "";
        }
      }
      panel.setAttribute("data-active-workers", String(controller.getActiveWorkerCount()));
    });
  }

  for (const e of listResearchExperiments()) {
    if (e.implemented) bindCardSlot(e.id);
  }

  runBtn.addEventListener("click", () => {
    controller.runInSlot(SMOKE_SLOT, createDefaultRecipe(SMOKE_EXPERIMENT.id)).catch(() => {});
  });
  cancelBtn.addEventListener("click", () => { controller.cancelSlot(SMOKE_SLOT); });
  jsonBtn.addEventListener("click", () => {
    const rep = controller.getReport(SMOKE_SLOT);
    if (rep) downloadText(exportReportJson(rep), rep.experimentId + "-report.json", "application/json");
  });
  csvBtn.addEventListener("click", () => {
    const rep = controller.getReport(SMOKE_SLOT);
    if (rep) downloadText(exportReportCsv(rep), rep.experimentId + "-results.csv", "text/csv");
  });

  const gridEl = $("researchGrid");
  if (gridEl) {
    gridEl.addEventListener("click", (ev) => {
      const btn = ev.target && ev.target.closest ? ev.target.closest("button") : null;
      if (!btn) return;
      const runId = btn.getAttribute("data-exp-run");
      if (runId) {
        controller.runInSlot(runId, createDefaultRecipe(runId)).catch(() => {});
        return;
      }
      const canId = btn.getAttribute("data-exp-cancel");
      if (canId) {
        controller.cancelSlot(canId);
        return;
      }
      const jsId = btn.getAttribute("data-exp-json");
      if (jsId) {
        const out = controller.exportReport(jsId, "json");
        if (out) downloadText(out, jsId + "-report.json", "application/json");
        return;
      }
      const csId = btn.getAttribute("data-exp-csv");
      if (csId) {
        const out = controller.exportReport(csId, "csv");
        if (out) downloadText(out, csId + "-results.csv", "text/csv");
        return;
      }
      const txId = btn.getAttribute("data-exp-tex");
      if (txId) {
        const out = controller.exportReport(txId, "tex");
        if (out) downloadText(out, txId + "-report.tex", "application/x-tex");
        return;
      }
      const rcId = btn.getAttribute("data-exp-receipt");
      if (rcId) {
        const rep = controller.getReport(rcId);
        const archived = getArchivedBaseline(rcId);
        if (rep && archived) {
          const expMeta = listResearchExperiments().find((item) => item.id === rcId) || null;
          const receipt = buildVerificationReceipt({
            report: rep,
            experimentMeta: expMeta,
            archived,
            buildMeta: cachedBuildMeta,
          });
          downloadText(serializeVerificationReceipt(receipt), receipt.receiptId + "-" + rcId + "-receipt.json", "application/json");
        }
      }
    });
  }

  window.addEventListener("pagehide", () => controller.teardown());

  window.fractalsResearch = {
    smokeExperimentId: SMOKE_EXPERIMENT.id,
    getStatus: () => controller.getSlot(SMOKE_SLOT).status,
    getActiveWorkerCount: () => controller.getActiveWorkerCount(),
    getLastReport: () => controller.getReport(SMOKE_SLOT),
    getLastExport: (fmt) => controller.exportReport(SMOKE_SLOT, fmt),
    runExperimentById: (id, opts = {}) => {
      const recipe = opts && opts.recipe ? opts.recipe : createDefaultRecipe(id);
      return controller.runInSlot(id, recipe, opts);
    },
    cancelExperiment: (id) => controller.cancelSlot(id),
    getExperimentReport: (id) => controller.getReport(id),
    getExperimentExport: (id, fmt) => controller.exportReport(id, fmt),
    getSlotState: (slotId) => controller.getSlotSnapshot(slotId),
    runSmoke: (o = {}) => controller.runInSlot(
      SMOKE_SLOT,
      o && o.recipe ? o.recipe : createDefaultRecipe(SMOKE_EXPERIMENT.id),
      o && o.signal ? { signal: o.signal } : {},
    ),
    cancel: () => controller.cancelActive(),
    clearProvenanceCache: () => { cachedBuildMeta = null; },
    teardown: () => controller.teardown(),
    researchCount: () => listResearchExperiments().length,
  };
}

renderResearchGrid();
mountPortal();
stampBuild();
const researchDatasetMount = $("atlasDatasetMount");
if (researchDatasetMount) renderAtlasDatasetCard(researchDatasetMount);
const researchAtlasMount = $("atlasGraphMount");
if (researchAtlasMount) {
  mountAtlasGraph(researchAtlasMount, { initialStyle: "layered", initialNodeId: "STUDY-001" }).catch(() => {
    researchAtlasMount.textContent = "Unable to render Failure Atlas graph.";
  });
}




