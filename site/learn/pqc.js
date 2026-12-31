/* /learn/pqc Post-Quantum Cryptography Academy controller (v1.5 Phase 2).
 * Renders the 6-stage curriculum from pqc-curriculum.js and runs each stage's
 * frozen v1.4.0 recipe locally through the experiment Web Worker client
 * (main-thread fallback when Worker is unavailable). Live SHA-256 recipe and
 * result hashes are compared bit-for-bit with the archived v1.4.0 baseline and
 * a Verification Receipt JSON (REP-##-###) records the actual executionMode.
 * Zero storage: no localStorage, sessionStorage, or cookies. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { listResearchExperiments, createDefaultRecipe } from "../fractals/experiments/registry.js";
import { createExperimentWorkerClient, snapshotRecipeForDispatch } from "../fractals/experiments/worker.js";
import {
  getArchivedBaseline,
  compareWithArchived,
  buildVerificationReceipt,
  serializeVerificationReceipt,
  createRunGenerationGuard,
  fetchJsonWithTimeout,
} from "../fractals/research/reproduce.js";
import { applyThemeToDynamicLink } from "../doc-theme.js";
import { PQC_STAGES, HONEST_FRAMING, readPath } from "./pqc-curriculum.js";
import { metaForLoadedAssets, registerServiceWorker } from "/fractals/a11y.js?v=75";

registerServiceWorker();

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

function downloadJson(text, filename) {
  const blob = new Blob([text], { type: "application/json" });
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
  if (typeof performance !== "undefined" && performance && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}

function formatMetric(value, format) {
  if (value === undefined || value === null) return "-";
  if (format === "bool") return value === true ? "yes" : value === false ? "no" : String(value);
  if (format === "num" && typeof value === "number") return String(Math.round(value * 1e6) / 1e6);
  return String(value);
}

const EXP_BY_ID = new Map(listResearchExperiments().map((e) => [e.id, e]));
const STAGE_BY_EXP = new Map(PQC_STAGES.map((s) => [s.experimentId, s]));

let workerClient = null;
let runningExpId = null;
let cachedBuildMeta = null;
const receiptsByExp = new Map();
const resultsByExp = new Map();

const runGuard = createRunGenerationGuard();

function fetchBuildMetaOnce() {
  if (cachedBuildMeta) return Promise.resolve(cachedBuildMeta);
  // M2: bounded provenance fetch; on timeout or failure, build metadata stays unknown.
  return fetchJsonWithTimeout("/build-meta.json").then((j) => {
    j = metaForLoadedAssets(j);
    if (j) cachedBuildMeta = j;
    return j;
  });
}

function ensureWorkerClient() {
  if (!workerClient) workerClient = createExperimentWorkerClient();
  return workerClient;
}

function renderStage(s) {
  const card = el("article", {
    className: "pqc-stage",
    id: "stage-" + s.stageNumber,
    "data-stage": String(s.stageNumber),
    "data-experiment-id": s.experimentId,
  });

  const head = el("div", { className: "pqc-stage-head" });
  head.appendChild(el("span", { className: "research-badge" }, "Stage " + s.stageNumber + " of 6"));
  head.appendChild(el("span", { className: "research-label" }, "Entry " + s.entryNumber + " (" + s.instrumentId + ") | " + s.experimentId));
  card.appendChild(head);
  card.appendChild(el("h2", { className: "pqc-stage-title" }, "Stage " + s.stageNumber + " - " + s.title));

  card.appendChild(el("p", { className: "research-label" }, "Learning objective"));
  card.appendChild(el("p", { className: "pqc-text" }, s.objective));
  card.appendChild(el("p", { className: "research-label" }, "Intuition"));
  card.appendChild(el("p", { className: "pqc-text" }, s.intuition));
  card.appendChild(el("p", { className: "pqc-text pqc-formal" }, s.formalLabels));
  card.appendChild(el("p", { className: "research-label" }, "Mathematical failure boundary studied by the frozen v1.4.0 recipe"));
  card.appendChild(el("p", { className: "pqc-text" }, s.failureBoundary));

  const links = el("p", { className: "pqc-links" });
  links.appendChild(applyThemeToDynamicLink(el("a", { href: s.entryUrl }, "[ instrument " + s.entryNumber + " ]")));
  links.appendChild(applyThemeToDynamicLink(el("a", { href: s.researchUrl }, "[ /research#" + s.experimentId + " ]")));
  if (s.findingUrl) links.appendChild(applyThemeToDynamicLink(el("a", { href: s.findingUrl }, "[ /findings#" + s.findingId + " ]")));
  links.appendChild(applyThemeToDynamicLink(el("a", { href: s.atlasUrl }, "[ DATA-ATLAS-001 ]")));
  card.appendChild(links);

  const box = el("div", {
    className: "finding-repro-box pqc-repro-box",
    "data-stage-box": s.experimentId,
    "data-verify-state": "IDLE",
  });
  box.appendChild(el("p", { className: "research-label" }, "Local in-browser reproduction exercise"));
  box.appendChild(el("p", { className: "pqc-text" }, s.exercise));

  const actions = el("div", { className: "research-actions" });
  actions.appendChild(el("button", { type: "button", "data-stage-run": s.experimentId }, "[ Run Stage Reproduction ]"));
  actions.appendChild(el("button", { type: "button", "data-stage-receipt": s.experimentId, disabled: "" }, "[ Download Verification Receipt (JSON) ]"));
  actions.appendChild(el("progress", { "data-stage-progress": s.experimentId, max: "1", value: "0", "aria-label": "Stage " + s.stageNumber + " reproduction progress" }));
  box.appendChild(actions);

  const grid = el("dl", { className: "finding-hash-grid" });
  const row = (label, valueNode) => {
    grid.appendChild(el("dt", null, label));
    const dd = el("dd");
    dd.appendChild(valueNode);
    grid.appendChild(dd);
  };
  row("Verification status", el("span", { "data-stage-status": s.experimentId }, "IDLE (click Run Stage Reproduction to run the frozen recipe locally)"));
  row("Runtime executionMode", el("code", { "data-stage-mode": s.experimentId }, "-"));
  row("Archived recipeHash (v1.4.0)", el("code", null, s.archivedRecipeHash || "-"));
  row("Live recipeHash", el("code", { "data-stage-live-recipe": s.experimentId }, "-"));
  row("Archived resultHash (v1.4.0)", el("code", null, s.archivedResultHash || "-"));
  row("Live resultHash", el("code", { "data-stage-live-result": s.experimentId }, "-"));
  box.appendChild(grid);

  const metrics = el("div", { className: "pqc-metrics", "data-stage-metrics": s.experimentId });
  metrics.appendChild(el("p", { className: "research-note" }, "Key measured metrics appear here after the local run."));
  box.appendChild(metrics);
  card.appendChild(box);
  return card;
}

function renderMetrics(s, report) {
  const mount = document.querySelector('[data-stage-metrics="' + s.experimentId + '"]');
  if (!mount) return;
  mount.replaceChildren();
  const table = el("table", { className: "pqc-metric-table" });
  const thead = el("thead");
  const hr = el("tr");
  hr.appendChild(el("th", { scope: "col" }, "Measured quantity (live run)"));
  hr.appendChild(el("th", { scope: "col" }, "Live value"));
  hr.appendChild(el("th", { scope: "col" }, "v1.4.0 baseline"));
  thead.appendChild(hr);
  table.appendChild(thead);
  const tbody = el("tbody");
  for (const m of s.metrics) {
    const v = readPath(report, m.path);
    const tr = el("tr", { "data-metric": m.path.join(".") });
    tr.appendChild(el("td", null, m.label));
    tr.appendChild(el("td", null, formatMetric(v, m.format)));
    tr.appendChild(el("td", null, m.baseline !== undefined ? formatMetric(m.baseline, m.format) : "-"));
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  mount.appendChild(table);
}

function renderFraming() {
  const mount = $("pqcFraming");
  if (!mount) return;
  mount.replaceChildren();
  for (const group of [HONEST_FRAMING.deterministic, HONEST_FRAMING.illustrative, HONEST_FRAMING.notClaimed]) {
    for (const text of group) mount.appendChild(el("p", { className: "pqc-text" }, text));
  }
}

function setStageIdle(experimentId, message) {
  const box = document.querySelector('[data-stage-box="' + experimentId + '"]');
  if (!box) return;
  const runBtn = box.querySelector("[data-stage-run]");
  const statusEl = box.querySelector("[data-stage-status]");
  if (runBtn) runBtn.disabled = false;
  if (box.getAttribute("data-verify-state") === "RUNNING") {
    if (statusEl) {
      statusEl.className = "";
      statusEl.textContent = message;
    }
    box.setAttribute("data-verify-state", "SUPERSEDED");
  }
}

async function runStageReproduction(experimentId) {
  const s = STAGE_BY_EXP.get(experimentId);
  if (!s) return null;
  const box = document.querySelector('[data-stage-box="' + experimentId + '"]');
  if (!box) return null;
  const runBtn = box.querySelector("[data-stage-run]");
  const receiptBtn = box.querySelector("[data-stage-receipt]");
  const prog = box.querySelector("[data-stage-progress]");
  const statusEl = box.querySelector("[data-stage-status]");
  const modeEl = box.querySelector("[data-stage-mode]");
  const liveRecipeEl = box.querySelector("[data-stage-live-recipe]");
  const liveResultEl = box.querySelector("[data-stage-live-result]");

  // M2: generation token. A newer click on any stage supersedes this run.
  const token = runGuard.next();
  const previousExpId = runningExpId;
  if (workerClient) workerClient.cancel();
  if (previousExpId && previousExpId !== experimentId) {
    setStageIdle(previousExpId, "SUPERSEDED by a newer reproduction on another stage. Click Run Stage Reproduction to run again.");
  }
  runningExpId = experimentId;
  if (runBtn) runBtn.disabled = true;
  if (receiptBtn) receiptBtn.disabled = true;
  if (prog) prog.value = 0;
  if (statusEl) {
    statusEl.className = "";
    statusEl.textContent = "RUNNING " + experimentId + " locally...";
  }
  box.setAttribute("data-verify-state", "RUNNING");

  const t0 = monoNow();
  try {
    const buildMeta = await fetchBuildMetaOnce();
    if (!runGuard.isCurrent(token)) return null;
    const recipe = snapshotRecipeForDispatch(createDefaultRecipe(experimentId));
    const client = ensureWorkerClient();
    const report = await client.run(recipe, {
      onProgress: (p) => {
        if (!runGuard.isCurrent(token)) return;
        if (prog && p && typeof p.fraction === "number") prog.value = p.fraction;
      },
    });
    if (!runGuard.isCurrent(token)) return null;
    const elapsedMs = Math.max(0, monoNow() - t0);
    const baseline = getArchivedBaseline(experimentId);
    const receipt = buildVerificationReceipt({
      report,
      findingId: s.findingId,
      experimentMeta: EXP_BY_ID.get(experimentId) || null,
      archived: baseline,
      buildMeta,
      elapsedMs,
    });
    const verified = receipt.verificationState === "match";
    receiptsByExp.set(experimentId, receipt);
    const mode = receipt.environment.executionMode;
    resultsByExp.set(experimentId, {
      experimentId,
      status: report.status,
      exactMatch: receipt.exactMatch,
      verificationState: receipt.verificationState,
      liveRecipeHash: receipt.recipeHash,
      liveResultHash: receipt.liveResultHash,
      executionMode: mode,
      completedSamples: receipt.completedSamples,
    });
    if (prog) prog.value = 1;
    if (modeEl) modeEl.textContent = mode;
    if (liveRecipeEl) liveRecipeEl.textContent = receipt.recipeHash || "-";
    if (liveResultEl) liveResultEl.textContent = receipt.liveResultHash || "-";
    renderMetrics(s, report);
    if (statusEl) {
      statusEl.className = verified ? "finding-verify-ok" : "finding-verify-mismatch";
      statusEl.textContent =
        receipt.statusLabel + " | report status " + String(receipt.reportStatus) + " | completed " + receipt.completedSamples +
        " / " + String(receipt.expectedSamples) + " samples in " + receipt.elapsedMs + " ms (measured on this device) | executionMode " + mode +
        (receipt.verificationReasons && receipt.verificationReasons.length ? " | " + receipt.verificationReasons.join("; ") : "");
    }
    box.setAttribute("data-verify-state", verified ? "VERIFIED" : String(receipt.verificationState).toUpperCase());
    if (receiptBtn) receiptBtn.disabled = false;
    return resultsByExp.get(experimentId);
  } catch (err) {
    if (!runGuard.isCurrent(token)) return null;
    if (statusEl) {
      statusEl.className = "finding-verify-mismatch";
      statusEl.textContent = "ERROR: " + String(err && err.message ? err.message : err);
    }
    box.setAttribute("data-verify-state", "ERROR");
    return null;
  } finally {
    if (runGuard.isCurrent(token)) {
      runningExpId = null;
      if (runBtn) runBtn.disabled = false;
    }
  }
}

function mountAcademyPage() {
  const list = $("pqcStages");
  if (list) {
    list.replaceChildren();
    for (const s of PQC_STAGES) list.appendChild(renderStage(s));
  }
  renderFraming();

  document.addEventListener("click", (ev) => {
    const btn = ev.target && ev.target.closest ? ev.target.closest("button") : null;
    if (!btn) return;
    const runId = btn.getAttribute("data-stage-run");
    if (runId) {
      runStageReproduction(runId);
      return;
    }
    const recId = btn.getAttribute("data-stage-receipt");
    if (recId) {
      const receipt = receiptsByExp.get(recId);
      if (receipt) {
        downloadJson(serializeVerificationReceipt(receipt), receipt.receiptId + "-" + recId + "-stage-receipt.json");
      }
    }
  });

  window.addEventListener("pagehide", () => {
    if (workerClient) {
      try { workerClient.dispose(); } catch (_) { /* ignore */ }
    }
  });

  window.fractalsPqcAcademy = {
    getStageCount: () => PQC_STAGES.length,
    reproduceStage: (experimentId) => runStageReproduction(experimentId),
    getReceipt: (experimentId) => receiptsByExp.get(experimentId) || null,
    getResult: (experimentId) => resultsByExp.get(experimentId) || null,
  };
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountAcademyPage, { once: true });
  } else {
    mountAcademyPage();
  }
}
