/* /findings Research Library controller for fractals.desync.us v1.5 Phase 1.
 * Renders curated positive, negative, and unresolved finding briefs from
 * catalog-data.js, executes frozen recipes locally in a module Web Worker,
 * compares live vs archived SHA-256 hashes bit-for-bit, and exports structured
 * Verification Receipt JSON (REP-##-###) and InvenioRDM metadata JSON.
 * Zero storage: no localStorage, sessionStorage, or cookies. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { listResearchExperiments, createDefaultRecipe } from "./fractals/experiments/registry.js";
import { metaForLoadedAssets, registerServiceWorker } from "/fractals/a11y.js?v=74";

registerServiceWorker();
import { createExperimentWorkerClient, snapshotRecipeForDispatch } from "./fractals/experiments/worker.js";
import { formatVerificationClaims } from "./fractals/experiments/format.js";
import { FINDINGS, ASSUMPTIONS } from "./fractals/research/catalog-data.js";
import { exportArtifactRecord, indexArtifactsById } from "./fractals/research/invenio-adapter.js";
import { applyThemeToDynamicLink } from "./doc-theme.js";
import { mountAtlasGraph, renderAtlasDatasetCard } from "./fractals/research/atlas-graph.js";
import {
  getArchivedBaseline,
  compareWithArchived,
  buildVerificationReceipt,
  serializeVerificationReceipt,
  createRunGenerationGuard,
  fetchJsonWithTimeout,
} from "./fractals/research/reproduce.js";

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

const EXP_BY_ID = new Map(listResearchExperiments().map((e) => [e.id, e]));
const ASM_BY_ID = new Map(ASSUMPTIONS.map((a) => [a.id, a]));

let activeOutcome = "all";
let activeDomain = "all";
let workerClient = null;
let runningFindingId = null;
let cachedBuildMeta = null;
const receiptsByFinding = new Map();

const runGuard = createRunGenerationGuard();
let exportIndexPromise = null;
let exportGraphPromise = null;

function fetchJsonStrict(url) {
  return fetchJsonWithTimeout(url, 8000).then((j) => {
    if (!j) throw new Error("unable to load " + url);
    return j;
  });
}

function loadExportSources() {
  if (!exportIndexPromise) {
    exportIndexPromise = fetchJsonStrict("/research-data/research-index.json").then((j) => {
      indexArtifactsById(j);
      return j;
    }).catch((err) => { exportIndexPromise = null; throw err; });
  }
  if (!exportGraphPromise) {
    exportGraphPromise = fetchJsonStrict("/research-data/relationship-graph.json").then((j) => {
      if (!Array.isArray(j.edges)) throw new Error("relationship-graph.json has no edges array");
      return j;
    }).catch((err) => { exportGraphPromise = null; throw err; });
  }
  return Promise.all([exportIndexPromise, exportGraphPromise]);
}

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

function renderFindingCard(f) {
  const exp = EXP_BY_ID.get(f.experimentId) || null;
  const card = el("article", {
    className: "finding-card",
    id: f.id,
    "data-finding-id": f.id,
    "data-outcome": f.outcome,
    "data-domain": f.track,
  });

  const head = el("div", { className: "finding-head" });
  const ids = el("div", { className: "finding-ids" });
  ids.appendChild(el("strong", null, f.id));
  ids.appendChild(el("span", {
    className: "research-badge finding-badge-" + f.outcome,
    "data-outcome-badge": f.outcome,
  }, f.outcome.toUpperCase()));
  ids.appendChild(el("span", { className: "research-badge" }, f.evidenceTier));
  ids.appendChild(el("span", { className: "research-label" }, f.domainLabel));
  head.appendChild(ids);

  const links = el("div", { className: "finding-ids" });
  if (exp) {
    links.appendChild(applyThemeToDynamicLink(el("a", { href: exp.entryUrl }, "Entry " + f.entryNumber + " (" + f.instrumentId + ")")));
  }
  links.appendChild(applyThemeToDynamicLink(el("a", { href: "/research#" + f.experimentId }, f.experimentId)));
  links.appendChild(el("span", { className: "research-label" }, f.datasetId));
  head.appendChild(links);
  card.appendChild(head);

  card.appendChild(el("h2", { className: "finding-title" }, f.title));
  card.appendChild(el("p", { className: "finding-claim" }, f.claim));

  const hl = el("ul", { className: "finding-highlights" });
  for (const item of f.highlights || []) {
    hl.appendChild(el("li", null, item));
  }
  card.appendChild(hl);

  // Expandable assumptions, limitations, provenance, and 5 verification claims
  const details = el("details", { className: "finding-details" });
  details.appendChild(el("summary", null, "Assumptions, limitations, archived provenance, and 5 verification claims"));

  const asmList = el("ul", { className: "research-note" });
  for (const asmId of f.assumptionIds) {
    const asm = ASM_BY_ID.get(asmId);
    const txt = asm ? asmId + ": " + asm.title + " -- " + asm.statement : asmId;
    asmList.appendChild(el("li", null, txt));
  }
  details.appendChild(el("p", { className: "research-label" }, "Assumptions"));
  details.appendChild(asmList);

  const limList = el("ul", { className: "research-note" });
  for (const lim of f.limitations) {
    limList.appendChild(el("li", null, lim));
  }
  details.appendChild(el("p", { className: "research-label" }, "Limitations"));
  details.appendChild(limList);

  details.appendChild(el("p", { className: "research-label" }, "Verification Claims (Separated Explicitly)"));
  const claimsBox = el("div", { className: "research-claims", "data-finding-claims": f.id });
  const claims = formatVerificationClaims({ verification: f.verificationClaims });
  for (const c of claims) {
    const row = el("div", { className: "research-claim-row", "data-claim": c.key });
    row.appendChild(el("span", { className: "research-claim-badge" }, c.label));
    row.appendChild(el("span", { className: "research-claim-val" }, " " + c.value));
    claimsBox.appendChild(row);
  }
  details.appendChild(claimsBox);
  card.appendChild(details);

  // Interactive Local Reproduction & Verification Receipt box
  const repro = el("div", {
    className: "finding-repro-box",
    "data-repro-box": f.id,
    "data-verify-state": "IDLE",
  });
  const actions = el("div", { className: "research-actions" });
  const runBtn = el("button", { type: "button", "data-repro-run": f.id }, "[ Reproduce & Verify Locally ]");
  const receiptBtn = el("button", { type: "button", "data-repro-receipt": f.id, disabled: "" }, "[ Download Verification Receipt (JSON) ]");
  const invenioBtn = el("button", { type: "button", "data-repro-invenio": f.id }, "[ Export InvenioRDM Metadata (JSON) ]");
  const prog = el("progress", { "data-repro-progress": f.id, max: "1", value: "0", "aria-label": f.id + " reproduction progress" });
  actions.appendChild(runBtn);
  actions.appendChild(receiptBtn);
  actions.appendChild(invenioBtn);
  actions.appendChild(prog);
  repro.appendChild(actions);

  const hGrid = el("dl", { className: "finding-hash-grid" });
  hGrid.appendChild(el("dt", null, "Verification status"));
  const stDd = el("dd");
  stDd.appendChild(el("span", { "data-repro-status": f.id }, "IDLE (click Reproduce & Verify Locally to run in Web Worker)"));
  hGrid.appendChild(stDd);

  hGrid.appendChild(el("dt", null, "Archived recipeHash"));
  const arRecDd = el("dd");
  arRecDd.appendChild(el("code", null, f.archivedHashes.recipeHash));
  hGrid.appendChild(arRecDd);

  hGrid.appendChild(el("dt", null, "Archived resultHash"));
  const arResDd = el("dd");
  arResDd.appendChild(el("code", null, f.archivedHashes.resultHash));
  hGrid.appendChild(arResDd);

  hGrid.appendChild(el("dt", null, "Live resultHash"));
  const liveDd = el("dd");
  liveDd.appendChild(el("code", { "data-repro-live-hash": f.id }, "-"));
  hGrid.appendChild(liveDd);

  repro.appendChild(hGrid);
  card.appendChild(repro);

  return card;
}

function renderFindingsList() {
  const listEl = $("findingsList");
  const countsEl = $("findingsCounts");
  if (!listEl) return;

  const filtered = FINDINGS.filter((f) => {
    if (activeOutcome !== "all" && f.outcome !== activeOutcome) return false;
    if (activeDomain !== "all" && f.track !== activeDomain) return false;
    return true;
  });

  if (countsEl) {
    const pos = FINDINGS.filter((f) => f.outcome === "positive").length;
    const neg = FINDINGS.filter((f) => f.outcome === "negative").length;
    const unres = FINDINGS.filter((f) => f.outcome === "unresolved").length;
    countsEl.textContent =
      "Showing " + filtered.length + " of " + FINDINGS.length + " curated flagship findings (" +
      pos + " positive, " + neg + " negative, " + unres + " unresolved).";
  }

  listEl.replaceChildren();
  if (filtered.length === 0) {
    listEl.appendChild(el("p", { className: "research-note" }, "No findings match the selected filters."));
    return;
  }
  for (const f of filtered) {
    listEl.appendChild(renderFindingCard(f));
  }
}

function setCardIdle(findingId, message) {
  const box = document.querySelector('[data-repro-box="' + findingId + '"]');
  if (!box) return;
  const runBtn = box.querySelector('[data-repro-run]');
  const statusEl = box.querySelector('[data-repro-status]');
  if (runBtn) runBtn.disabled = false;
  if (statusEl && box.getAttribute("data-verify-state") === "RUNNING") {
    statusEl.className = "";
    statusEl.textContent = message;
  }
  if (box.getAttribute("data-verify-state") === "RUNNING") box.setAttribute("data-verify-state", "SUPERSEDED");
}

async function runFindingReproduction(findingId) {
  const f = FINDINGS.find((x) => x.id === findingId);
  if (!f) return;
  const box = document.querySelector('[data-repro-box="' + findingId + '"]');
  if (!box) return;
  const runBtn = box.querySelector('[data-repro-run]');
  const receiptBtn = box.querySelector('[data-repro-receipt]');
  const prog = box.querySelector('[data-repro-progress]');
  const statusEl = box.querySelector('[data-repro-status]');
  const liveHashEl = box.querySelector('[data-repro-live-hash]');

  // M2: generation token. A newer click on any card supersedes this run.
  const token = runGuard.next();
  const previousFindingId = runningFindingId;
  if (workerClient) workerClient.cancel();
  if (previousFindingId && previousFindingId !== findingId) {
    setCardIdle(previousFindingId, "SUPERSEDED by a newer reproduction on another card. Click Reproduce & Verify Locally to run again.");
  }
  runningFindingId = findingId;
  if (runBtn) runBtn.disabled = true;
  if (receiptBtn) receiptBtn.disabled = true;
  if (prog) prog.value = 0;
  if (statusEl) {
    statusEl.className = "";
    statusEl.textContent = "RUNNING locally in Web Worker...";
  }
  box.setAttribute("data-verify-state", "RUNNING");

  const t0 = monoNow();
  try {
    const buildMeta = await fetchBuildMetaOnce();
    if (!runGuard.isCurrent(token)) return;
    const recipe = snapshotRecipeForDispatch(createDefaultRecipe(f.experimentId));
    const client = ensureWorkerClient();
    const report = await client.run(recipe, {
      onProgress: (p) => {
        if (!runGuard.isCurrent(token)) return;
        if (prog && p && typeof p.fraction === "number") prog.value = p.fraction;
      },
    });
    if (!runGuard.isCurrent(token)) return;
    const elapsedMs = Math.max(0, monoNow() - t0);
    const baseline = getArchivedBaseline(f.experimentId);
    const receipt = buildVerificationReceipt({
      report,
      finding: f,
      experimentMeta: EXP_BY_ID.get(f.experimentId) || null,
      archived: baseline,
      buildMeta,
      elapsedMs,
    });
    const verified = receipt.verificationState === "match";
    receiptsByFinding.set(findingId, receipt);
    if (prog) prog.value = 1;
    if (liveHashEl) liveHashEl.textContent = receipt.liveResultHash || "-";
    if (statusEl) {
      statusEl.className = verified ? "finding-verify-ok" : "finding-verify-mismatch";
      statusEl.textContent =
        receipt.statusLabel +
        " | report status " + String(receipt.reportStatus) +
        " | completed " + receipt.completedSamples + " / " + String(receipt.expectedSamples) + " samples in " + receipt.elapsedMs + " ms (measured on this device)" +
        " | executionMode " + receipt.environment.executionMode +
        (receipt.verificationReasons && receipt.verificationReasons.length ? " | " + receipt.verificationReasons.join("; ") : "");
    }
    box.setAttribute("data-verify-state", verified ? "VERIFIED" : String(receipt.verificationState).toUpperCase());
    if (receiptBtn) receiptBtn.disabled = false;
  } catch (err) {
    if (!runGuard.isCurrent(token)) return;
    if (statusEl) {
      statusEl.className = "finding-verify-mismatch";
      statusEl.textContent = "ERROR: " + String(err && err.message ? err.message : err);
    }
    box.setAttribute("data-verify-state", "ERROR");
  } finally {
    if (runGuard.isCurrent(token)) {
      runningFindingId = null;
      if (runBtn) runBtn.disabled = false;
    }
  }
}

function mountFindingsPage() {
  renderFindingsList();

  document.addEventListener("click", (ev) => {
    const btn = ev.target && ev.target.closest ? ev.target.closest("button") : null;
    if (!btn) return;

    const outFilter = btn.getAttribute("data-filter-outcome");
    if (outFilter) {
      activeOutcome = outFilter;
      document.querySelectorAll("[data-filter-outcome]").forEach((b) => {
        b.setAttribute("aria-pressed", b.getAttribute("data-filter-outcome") === activeOutcome ? "true" : "false");
      });
      renderFindingsList();
      return;
    }

    const domFilter = btn.getAttribute("data-filter-domain");
    if (domFilter) {
      activeDomain = domFilter;
      document.querySelectorAll("[data-filter-domain]").forEach((b) => {
        b.setAttribute("aria-pressed", b.getAttribute("data-filter-domain") === activeDomain ? "true" : "false");
      });
      renderFindingsList();
      return;
    }

    const runId = btn.getAttribute("data-repro-run");
    if (runId) {
      runFindingReproduction(runId);
      return;
    }

    const recId = btn.getAttribute("data-repro-receipt");
    if (recId) {
      const receipt = receiptsByFinding.get(recId);
      if (receipt) {
        downloadJson(serializeVerificationReceipt(receipt), receipt.receiptId + "-" + recId + "-receipt.json");
      }
      return;
    }

    const invId = btn.getAttribute("data-repro-invenio");
    if (invId) {
      const f = FINDINGS.find((x) => x.id === invId);
      if (f) {
        const statusEl = document.querySelector('[data-repro-status="' + f.id + '"]');
        // B3: same shared exporter as the atlas graph node export.
        loadExportSources()
          .then(([index, graph]) => {
            const rec = exportArtifactRecord(f.id, index, graph);
            downloadJson(JSON.stringify(rec, null, 2) + "\n", f.id + "-invenio-metadata.json");
          })
          .catch((err) => {
            if (statusEl) {
              statusEl.className = "finding-verify-mismatch";
              statusEl.textContent = "EXPORT ERROR: " + String(err && err.message ? err.message : err);
            }
          });
      }
    }
  });

  window.addEventListener("pagehide", () => {
    if (workerClient) {
      try { workerClient.dispose(); } catch (_) { /* ignore */ }
    }
  });

  const datasetMount = $("atlasDatasetMount");
  if (datasetMount) renderAtlasDatasetCard(datasetMount);

  const atlasMount = $("atlasGraphMount");
  if (atlasMount) {
    mountAtlasGraph(atlasMount, { initialStyle: "radial", initialNodeId: "STUDY-001" }).catch(() => {
      atlasMount.textContent = "Unable to render Failure Atlas graph.";
    });
  }

  window.fractalsFindings = {
    getFindingCount: () => FINDINGS.length,
    reproduceFinding: (id) => runFindingReproduction(id),
    getReceipt: (id) => receiptsByFinding.get(id) || null,
  };
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountFindingsPage, { once: true });
  } else {
    mountFindingsPage();
  }
}
