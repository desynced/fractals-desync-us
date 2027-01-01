/* Public /verify page for fractals.desync.us. Plain ASCII. */
import { INVARIANTS, runInvariant, runAllInvariants, gpuSanityCheck } from "/fractals/invariants.js?v=80";
import { allScopeEntries } from "/fractals/math-scope.js?v=80";
import { metaForLoadedAssets, ASSET_V, registerServiceWorker, announce } from "/fractals/a11y.js?v=80";
import { GPU_KERNELS, runGpuVerification, runGpuMutationTests } from "/fractals/gpu-verify.js?v=80";
import { buildBibtex, bibtexOptionsFromMeta, buildLatexBundle, copyTextToClipboard, downloadTextFile, pinnedGitHubUrl, isPinnedCommit } from "/fractals/citation-export.js?v=80";

registerServiceWorker();

const VERIFICATION_SCHEMA_VERSION = 1;
const ASSET_VERSION = ("v" + ASSET_V);

let buildMeta = {
  verificationSchemaVersion: VERIFICATION_SCHEMA_VERSION,
  assetVersion: ASSET_VERSION,
  gitCommit: "stamped-at-deploy",
  commit: "stamped-at-deploy",
  branch: null,
};

function displayCommit(meta) {
  const raw = (meta && (meta.commit || meta.gitCommit)) || "stamped-at-deploy";
  if (!raw || raw === "unknown") return "stamped-at-deploy";
  return raw;
}

async function loadBuildMeta() {
  try {
    const res = await fetch("/build-meta.json", { cache: "no-store" });
    if (res.ok) {
      const data = metaForLoadedAssets(await res.json());
      if (data) buildMeta = Object.assign({}, buildMeta, data);
    }
  } catch (_) {}
  const stamp = document.getElementById("buildStamp");
  if (stamp) {
    stamp.textContent = "asset " + (buildMeta.assetVersion || ASSET_VERSION)
      + " / commit " + displayCommit(buildMeta)
      + " / verificationSchemaVersion " + VERIFICATION_SCHEMA_VERSION;
  }
  const commit = buildMeta.commit || buildMeta.gitCommit;
  document.querySelectorAll("a[data-gh-path]").forEach((a) => {
    const relPath = a.getAttribute("data-gh-path");
    if (relPath) a.href = pinnedGitHubUrl(relPath, commit);
  });
}

const scopeBody = document.querySelector("#scopeTable tbody");
allScopeEntries().forEach((row) => {
  const tr = document.createElement("tr");
  tr.innerHTML = "<td>" + row.index + "</td><td>" + row.title + "</td><td>" + row.badges.join(" / ") + "</td>";
  scopeBody.appendChild(tr);
});

const tbody = document.querySelector("#invTable tbody");
const statusCells = {};
INVARIANTS.forEach((inv) => {
  const tr = document.createElement("tr");
  tr.dataset.id = inv.id;
  tr.innerHTML =
    "<td>" + inv.entry + "</td>" +
    "<td>" + inv.name + "</td>" +
    "<td>" + inv.category + "</td>" +
    "<td>" + (inv.layer || "") + "</td>" +
    "<td>" + inv.tolerance + "</td>" +
    "<td>" + inv.precision + "</td>" +
    "<td>" + (inv.evaluation || "") + "</td>" +
    "<td>" + inv.paramRange + "</td>" +
    "<td>?v=80</td>" +
    "<td class=\"resid\" data-resid=\"" + inv.id + "\">-</td>" +
    "<td class=\"status-idle\" data-status=\"" + inv.id + "\">idle</td>" +
    "<td><button type=\"button\" data-test=\"" + inv.id + "\">[ TEST ]</button></td>";
  tbody.appendChild(tr);
  statusCells[inv.id] = tr.querySelector("[data-status]");
});

const gpuRow = document.createElement("tr");
gpuRow.dataset.id = "gpu-webgl2-readback";
gpuRow.innerHTML =
  "<td>GPU</td>" +
  "<td>WebGL2 clear and readPixels sanity check</td>" +
  "<td>render smoke</td>" +
  "<td>Shader / GPU Render</td>" +
  "<td>exact byte</td>" +
  "<td>GPU RGBA8</td>" +
  "<td>finite-precision GPU render smoke check</td>" +
  "<td>8x8 canvas</td>" +
  "<td>?v=80</td>" +
  "<td class=\"resid\" data-resid=\"gpu-webgl2-readback\">-</td>" +
  "<td class=\"status-idle\" data-status=\"gpu-webgl2-readback\">idle</td>" +
  "<td><button type=\"button\" data-test=\"gpu-webgl2-readback\">[ TEST ]</button></td>";
tbody.appendChild(gpuRow);
statusCells["gpu-webgl2-readback"] = gpuRow.querySelector("[data-status]");

function formatNum(v) {
  if (v == null || !Number.isFinite(Number(v))) return "-";
  const r = Number(v);
  if (r === 0) return "0";
  if (Math.abs(r) < 1e-3 || Math.abs(r) >= 1e4) return r.toExponential(2);
  return r.toPrecision(4);
}

function formatResidual(result) {
  if (!result) return "-";
  return formatNum(result.residual);
}

function paint(id, result) {
  const cell = statusCells[id];
  if (!cell) return;
  cell.textContent = result.ok ? "PASS" : "FAIL";
  cell.className = result.ok ? "status-pass" : "status-fail";
  cell.title = (result.detail || "") + (result.tolerance != null ? " tol=" + result.tolerance : "");
  const resid = document.querySelector("[data-resid=\"" + id + "\"]");
  if (resid) resid.textContent = formatResidual(result);
}

function setSummary(text, ok) {
  const el = document.getElementById("runSummary");
  el.textContent = text;
  el.className = ok == null ? "status-idle" : (ok ? "status-pass" : "status-fail");
}

function setExportStatus(msg) {
  const el = document.getElementById("exportStatus");
  if (el) el.textContent = msg;
}

function collectResults() {
  const results = runAllInvariants();
  const gpu = gpuSanityCheck();
  results.push(gpu);
  return results;
}

function paintAll(results) {
  let fail = 0;
  results.forEach((r) => {
    if (statusCells[r.id]) paint(r.id, r);
    if (!r.ok) fail += 1;
  });
  return fail;
}

document.getElementById("invTable").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-test]");
  if (!btn) return;
  const id = btn.getAttribute("data-test");
  const result = id === "gpu-webgl2-readback" ? gpuSanityCheck() : runInvariant(id);
  paint(id, result);
  announce((result.ok ? "Test pass " : "Test fail ") + id);
});

document.getElementById("runAllBtn").addEventListener("click", () => {
  setSummary("running", null);
  const results = collectResults();
  const fail = paintAll(results);
  const cpuCount = INVARIANTS.length;
  const gpu = results[results.length - 1];
  const label = fail ? ("FAIL " + fail + " / " + results.length) : ("PASS " + cpuCount + " / " + cpuCount + (gpu.skipped ? " + GPU skipped" : " + GPU PASS"));
  setSummary(label, fail === 0);
  announce(fail ? "Verify run failed" : "Verify run passed");
  window.verifyResults = results;
});

function ensureResults() {
  const results = window.verifyResults && window.verifyResults.length ? window.verifyResults : collectResults();
  if (!window.verifyResults) {
    paintAll(results);
    window.verifyResults = results;
  }
  return results;
}

function downloadReport() {
  const results = ensureResults();
  const invById = {};
  INVARIANTS.forEach((inv) => { invById[inv.id] = inv; });
  const report = {
    verificationSchemaVersion: VERIFICATION_SCHEMA_VERSION,
    assetVersion: buildMeta.assetVersion || ASSET_VERSION,
    gitCommit: displayCommit(buildMeta),
    commit: displayCommit(buildMeta),
    timestamp: new Date().toISOString(),
    userAgent: navigator.userAgent || "",
    notes: {
      exactAlgebraic: "Exact algebraic identities are mathematical theorems, such as det(B)=1, I(T(x))=I(x), s=H e^T over GF(2), FRI degree-halving, and U^T P_i U = 0.",
      finitePrecision: "Finite-precision numerical evaluation uses IEEE-754 float64 on the CPU suite and WebGL2 float32 in the live shaders.",
      sageMathScope: "REFERENCE MATCH 09: directed Phi_2 multiplicities, weighted reciprocity, and Aut-weighted pi. REFERENCE MATCH 13: selected Richelot (2,2) kernel fixtures, codomain classifications, and delta = 0 splitting; 3D geometric rendering remains schematic.",
    },
    results: results.map((r) => {
      const inv = invById[r.id] || {};
      return {
        id: r.id,
        entry: r.entry || inv.entry || "",
        name: r.name || inv.name || "",
        ok: !!r.ok,
        detail: r.detail || "",
        residual: r.residual == null || !Number.isFinite(Number(r.residual)) ? null : Number(r.residual),
        tolerance: r.tolerance == null || !Number.isFinite(Number(r.tolerance)) ? null : Number(r.tolerance),
        margin: r.margin == null || !Number.isFinite(Number(r.margin)) ? null : Number(r.margin),
        durationMs: r.durationMs == null || !Number.isFinite(Number(r.durationMs)) ? null : Number(r.durationMs),
        seed: r.seed == null ? null : r.seed,
        evaluation: inv.evaluation || (r.id === "gpu-webgl2-readback" ? "finite-precision GPU render smoke check" : ""),
        precision: inv.precision || "",
        layer: inv.layer || r.layer || "",
      };
    }),
  };
  downloadTextFile("fractals-verify-report.json", JSON.stringify(report, null, 2) + "\n", "application/json");
  announce("Downloaded verification report");
}

document.getElementById("downloadReportBtn").addEventListener("click", downloadReport);

// --- BibTeX and LaTeX / PGFPlots export ---
const copyBibtexBtn = document.getElementById("copyBibtexBtn");
if (copyBibtexBtn) {
  copyBibtexBtn.addEventListener("click", async () => {
    const ok = await copyTextToClipboard(buildBibtex(bibtexOptionsFromMeta(buildMeta)));
    setExportStatus(ok ? "Copied BibTeX" : "Clipboard unavailable");
    announce(ok ? "Copied BibTeX citation" : "Clipboard unavailable");
  });
}

function currentLatexBundle() {
  const results = ensureResults();
  const invById = {};
  INVARIANTS.forEach((inv) => { invById[inv.id] = inv; });
  const enriched = results.map((r) => {
    const inv = invById[r.id] || {};
    return Object.assign({}, inv, r);
  });
  return buildLatexBundle(enriched, {
    assetVersion: buildMeta.assetVersion || ASSET_VERSION,
    commit: displayCommit(buildMeta),
  });
}

const copyLatexBtn = document.getElementById("copyLatexBtn");
if (copyLatexBtn) {
  copyLatexBtn.addEventListener("click", async () => {
    const ok = await copyTextToClipboard(currentLatexBundle());
    setExportStatus(ok ? "Copied LaTeX / PGFPlots" : "Clipboard unavailable");
    announce(ok ? "Copied LaTeX and PGFPlots export" : "Clipboard unavailable");
  });
}

const downloadLatexBtn = document.getElementById("downloadLatexBtn");
if (downloadLatexBtn) {
  downloadLatexBtn.addEventListener("click", () => {
    downloadTextFile("fractals-residuals-pgfplots.tex", currentLatexBundle(), "application/x-tex;charset=utf-8");
    setExportStatus("Downloaded fractals-residuals-pgfplots.tex");
    announce("Downloaded LaTeX PGFPlots file");
  });
}

// --- Live GPU differential verification microscope ---
const gpuTableBody = document.querySelector("#gpuTable tbody");
if (gpuTableBody) {
  GPU_KERNELS.forEach((k) => {
    const tr = document.createElement("tr");
    tr.dataset.gpuId = k.id;
    tr.innerHTML =
      "<td>" + k.entry + "</td>" +
      "<td title=\"" + k.description + "\">" + k.name + "</td>" +
      "<td data-gpu-samples=\"" + k.id + "\">" + k.testVectors.length + "</td>" +
      "<td class=\"resid\" data-gpu-abs=\"" + k.id + "\">-</td>" +
      "<td class=\"resid\" data-gpu-rel=\"" + k.id + "\">-</td>" +
      "<td class=\"resid\" data-gpu-ratio=\"" + k.id + "\">-</td>" +
      "<td class=\"resid\" data-gpu-rmse=\"" + k.id + "\">-</td>" +
      "<td data-gpu-nan=\"" + k.id + "\">-</td>" +
      "<td>" + formatNum(k.tolerance) + "</td>" +
      "<td class=\"status-idle\" data-gpu-status=\"" + k.id + "\">idle</td>";
    gpuTableBody.appendChild(tr);
  });
}

function paintGpuReport(report) {
  const hwEl = document.getElementById("gpuHardwareInfo");
  if (hwEl && report.hardware) {
    hwEl.textContent = "GPU hardware: " + report.hardware.renderer
      + " | vendor: " + report.hardware.vendor
      + " | " + report.hardware.glVersion
      + " | RGBA32F FBO: " + (report.hardware.floatColorBuffer ? "supported" : "unsupported")
      + (report.shaderSourceHash ? " | kernel hash: " + report.shaderSourceHash : "");
  }
  const sumEl = document.getElementById("gpuSummary");
  if (sumEl) {
    if (report.overallStatus === "PASS") {
      sumEl.textContent = "PASS " + report.summary.passed + " / " + report.summary.total + " (" + report.summary.executedSamples + "/" + report.summary.plannedSamples + " samples)";
      sumEl.className = "status-pass";
    } else if (report.overallStatus === "PARTIAL") {
      sumEl.textContent = "PARTIAL " + report.summary.passed + " passed, " + report.summary.skipped + " skipped (" + report.summary.executedSamples + "/" + report.summary.plannedSamples + " samples)";
      sumEl.className = "status-idle";
    } else if (report.overallStatus === "SKIPPED") {
      sumEl.textContent = "SKIPPED (" + (report.reason || "unsupported") + ")";
      sumEl.className = "status-idle";
    } else {
      sumEl.textContent = "FAIL " + report.summary.failed + " / " + report.summary.total;
      sumEl.className = "status-fail";
    }
  }
  (report.kernels || []).forEach((k) => {
    const absEl = document.querySelector("[data-gpu-abs=\"" + k.id + "\"]");
    const relEl = document.querySelector("[data-gpu-rel=\"" + k.id + "\"]");
    const ratioEl = document.querySelector("[data-gpu-ratio=\"" + k.id + "\"]");
    const rmseEl = document.querySelector("[data-gpu-rmse=\"" + k.id + "\"]");
    const nanEl = document.querySelector("[data-gpu-nan=\"" + k.id + "\"]");
    const stEl = document.querySelector("[data-gpu-status=\"" + k.id + "\"]");
    if (absEl) absEl.textContent = formatNum(k.maxAbsError);
    if (relEl) relEl.textContent = formatNum(k.maxRelError);
    if (ratioEl) ratioEl.textContent = formatNum(k.maxNormalizedRatio);
    if (rmseEl) rmseEl.textContent = formatNum(k.rmse);
    if (nanEl) nanEl.textContent = k.status === "SKIPPED" ? "-" : String(k.nanInfCount);
    if (stEl) {
      stEl.textContent = k.status;
      stEl.title = k.detail || "";
      stEl.className = k.status === "PASS" ? "status-pass" : (k.status === "FAIL" ? "status-fail" : "status-idle");
    }
  });
}

function executeGpuVerify() {
  const report = runGpuVerification({
    assetVersion: buildMeta.assetVersion || ASSET_VERSION,
    commit: isPinnedCommit(buildMeta.commit) ? buildMeta.commit : "local-unpinned",
    branch: buildMeta.branch || "v1.3-scientific-engine",
  });
  window.gpuVerifyReport = report;
  paintGpuReport(report);
  announce("GPU differential verification " + report.overallStatus);
  return report;
}

function downloadGpuReport() {
  const report = window.gpuVerifyReport || executeGpuVerify();
  downloadTextFile("fractals-gpu-verify-report.json", JSON.stringify(report, null, 2) + "\n", "application/json");
  announce("Downloaded GPU verification report");
}

const runGpuBtn = document.getElementById("runGpuVerifyBtn");
if (runGpuBtn) runGpuBtn.addEventListener("click", executeGpuVerify);
const dlGpuBtn = document.getElementById("downloadGpuReportBtn");
if (dlGpuBtn) dlGpuBtn.addEventListener("click", downloadGpuReport);

window.verifyPage = {
  runAll: () => document.getElementById("runAllBtn").click(),
  downloadReport,
  runGpuVerification: executeGpuVerify,
  runGpuMutationTests: () => runGpuMutationTests(),
  downloadGpuReport,
};

loadBuildMeta();
