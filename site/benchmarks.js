/* Public /benchmarks hardware lab page for fractals.desync.us.
 * Zero client-side storage. Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import {
  BENCHMARK_RECIPES,
  BENCHMARK_PRESETS,
  runBenchmarkSuite,
  buildBenchmarkLatex,
  formatBenchmarkSummary,
  formatFrameMsUi,
} from "/fractals/benchmarks.js?v=76";
import {
  buildBibtex,
  bibtexOptionsFromMeta,
  copyTextToClipboard,
  downloadTextFile,
  isPinnedCommit,
} from "/fractals/citation-export.js?v=76";
import { metaForLoadedAssets, ASSET_V, registerServiceWorker, announce } from "/fractals/a11y.js?v=76";

registerServiceWorker();

const ASSET_VERSION = ("v" + ASSET_V);
let buildMeta = {
  verificationSchemaVersion: 1,
  assetVersion: ASSET_VERSION,
  commit: "stamped-at-deploy",
  gitCommit: "stamped-at-deploy",
  branch: null,
};
let lastReport = null;

function displayCommit(meta) {
  const raw = (meta && (meta.commit || meta.gitCommit)) || "stamped-at-deploy";
  return (!raw || raw === "unknown") ? "stamped-at-deploy" : raw;
}

async function loadBuildMeta() {
  try {
    const res = await fetch("/build-meta.json", { cache: "no-store" });
    if (res.ok) {
      const data = metaForLoadedAssets(await res.json());
      if (data) buildMeta = Object.assign({}, buildMeta, data);
    }
  } catch (_) {}
  const el = document.getElementById("buildStamp");
  if (el) {
    el.textContent = "asset " + (buildMeta.assetVersion || ASSET_VERSION)
      + " / commit " + displayCommit(buildMeta);
  }
}

function fmtMs(v) {
  return (typeof v === "number" && Number.isFinite(v)) ? v.toFixed(2) : "-";
}

// P29: Unified sub-resolution percentile censoring using effective frameClockResMs.
function fmtFrameMs(v, frameClockResMs, gpuMedianMs) {
  return formatFrameMsUi(v, frameClockResMs, gpuMedianMs);
}

function fmtOps(v, timingStatus) {
  if (timingStatus === "BELOW_TIMER_RESOLUTION" || v === null) return "< timer res (BELOW_TIMER_RESOLUTION)";
  if (typeof v !== "number" || !Number.isFinite(v)) return "-";
  if (v >= 1e6) return (v / 1e6).toFixed(2) + "M";
  if (v >= 1e3) return (v / 1e3).toFixed(1) + "k";
  return Math.round(v).toString();
}

function fmtRes(v) {
  if (typeof v !== "number" || !Number.isFinite(v)) return "-";
  if (v === 0) return "0";
  return v.toExponential(2);
}

function makeCell(text, className, colKey) {
  const td = document.createElement("td");
  if (className) td.className = className;
  if (colKey) td.setAttribute("data-col", colKey);
  td.textContent = text;
  return td;
}

const tbody = document.querySelector("#benchTable tbody");

function renderInitialRows() {
  if (!tbody) return;
  while (tbody.firstChild) tbody.removeChild(tbody.firstChild);
  BENCHMARK_RECIPES.forEach((r) => {
    const tr = document.createElement("tr");
    tr.setAttribute("data-id", r.id);

    tr.appendChild(makeCell(r.entry));

    const recipeTd = document.createElement("td");
    const link = document.createElement("a");
    link.setAttribute("href", "/" + r.slug);
    link.textContent = r.title;
    recipeTd.appendChild(link);
    recipeTd.appendChild(document.createElement("br"));
    const note = document.createElement("span");
    note.className = "bench-note";
    note.textContent = r.description;
    recipeTd.appendChild(note);
    tr.appendChild(recipeTd);

    tr.appendChild(makeCell("-", "num", "p50"));
    tr.appendChild(makeCell("-", "num", "p95"));
    tr.appendChild(makeCell("-", "num", "p99"));
    tr.appendChild(makeCell("-", "num", "samples"));
    tr.appendChild(makeCell("-", "num", "gpu"));
    tr.appendChild(makeCell("-", "num", "cpu"));
    tr.appendChild(makeCell("-", "num", "cpuRes"));
    tr.appendChild(makeCell("-", "num", "gpuRes"));
    tr.appendChild(makeCell("-", "num", "coverage"));
    tr.appendChild(makeCell("-", "num", "nan"));
    tr.appendChild(makeCell("idle", "status-idle", "status"));

    tbody.appendChild(tr);
  });
}

function renderReport(report) {
  const hw = report.hardware || {};
  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setTxt("hwRenderer", hw.renderer + (hw.vendor && hw.vendor !== "unknown" ? " (" + hw.vendor + ")" : ""));
  setTxt("hwTimer", hw.timingSource + (hw.gpuTimerSupported ? " [extension present]" : " [frame-clock fallback]"));
  setTxt("hwFloat", hw.floatFboSupported ? "EXT_color_buffer_float (RGBA32F)" : "RGBA8 fallback (no float readback)");
  setTxt("hwCpu", (hw.hardwareConcurrency || "?") + " logical cores / " + (hw.viewport || "?") + " @" + (hw.devicePixelRatio || 1) + "x");

  (report.results || []).forEach((r) => {
    const tr = tbody && tbody.querySelector('tr[data-id="' + r.id + '"]');
    if (!tr) return;
    const setCol = (col, text, cls) => {
      const td = tr.querySelector('[data-col="' + col + '"]');
      if (!td) return;
      td.textContent = text;
      if (cls) td.className = cls;
    };
    const gpuMed = r.gpuExecutionMedianMs;
    const resMs = (typeof r.frameClockResMs === "number" && r.frameClockResMs > 0)
      ? r.frameClockResMs
      : ((typeof hw.frameClockResMs === "number" && hw.frameClockResMs > 0) ? hw.frameClockResMs : 0);
    setCol("p50", fmtFrameMs(r.medianFrameMs, resMs, gpuMed));
    setCol("p95", fmtFrameMs(r.p95FrameMs, resMs, gpuMed));
    setCol("p99", fmtFrameMs(r.p99FrameMs, resMs, gpuMed));
    setCol("samples", String(r.sampleCount != null ? r.sampleCount : 0));

    let gpuTxt = "fallback";
    if (!r.usedFrameClockFallback && r.validTimerQueries > 0) {
      gpuTxt = fmtMs(r.gpuTimerMedianMs) + " (ok:" + r.validTimerQueries
        + (r.disjointQueries ? ", disj:" + r.disjointQueries : "")
        + (r.unavailableQueries ? ", unavail:" + r.unavailableQueries : "") + ")";
    } else if (r.timerExtensionAvailable) {
      gpuTxt = "fallback (ok:" + r.validTimerQueries + ", disj:" + r.disjointQueries + ", unavail:" + r.unavailableQueries + ")";
    }
    setCol("gpu", gpuTxt);
    setCol("cpu", fmtOps(r.cpuOpsPerSec, r.cpuTimingStatus));
    setCol("cpuRes", fmtRes(r.cpuRepeatabilityResidual));
    setCol("gpuRes", r.gpuCpuAgreementResidual == null ? "n/a" : fmtRes(r.gpuCpuAgreementResidual));
    setCol("coverage", r.renderedPixels + " px / " + r.numericallySampledPixels + " smp / " + r.channelsVerified + " ch");
    setCol("nan", String(r.nanInfCount));

    const st = r.gpuVerificationStatus || (r.ok ? "PASS" : "FAIL");
    const stCls = st === "PASS" ? "status-pass" : (st === "FAIL" || st === "ERROR" ? "status-fail" : "status-idle");
    setCol("status", st, stCls);
  });
}

const runBtn = document.getElementById("runBenchBtn");
const presetSel = document.getElementById("benchPreset");
const dlBtn = document.getElementById("downloadBenchBtn");
const bibBtn = document.getElementById("copyBibtexBtn");
const texBtn = document.getElementById("copyLatexBtn");
const progressEl = document.getElementById("benchProgress");
const exportEl = document.getElementById("exportStatus");

if (runBtn) {
  runBtn.addEventListener("click", async () => {
    const presetId = presetSel && presetSel.value ? presetSel.value : "quick";
    const preset = BENCHMARK_PRESETS[presetId] || BENCHMARK_PRESETS.quick;
    runBtn.disabled = true;
    if (presetSel) presetSel.disabled = true;
    if (dlBtn) dlBtn.disabled = true;
    if (texBtn) texBtn.disabled = true;
    if (progressEl) {
      progressEl.className = "status-idle";
      progressEl.textContent = "running " + preset.id + " preset...";
    }
    const ac = new AbortController();
    const onHide = () => ac.abort();
    window.addEventListener("pagehide", onHide);
    try {
      const report = await runBenchmarkSuite({
        preset: preset.id,
        buildMeta,
        signal: ac.signal,
        onProgress: (idx, total, recipe) => {
          if (progressEl) {
            progressEl.textContent = "running " + (idx + 1) + "/" + total + ": Entry " + recipe.entry + " (" + recipe.title + ")...";
          }
        },
      });
      lastReport = report;
      window.benchmarkReport = report;
      renderReport(report);
      const sum = report.summary;
      if (progressEl) {
        const allGpuPass = sum.completed > 0 && sum.gpuPassed === sum.completed;
        progressEl.className = (sum.gpuFailed > 0 || sum.errors > 0) ? "status-fail" : (allGpuPass ? "status-pass" : "status-idle");
        progressEl.textContent = formatBenchmarkSummary(sum);
      }
      if (dlBtn) dlBtn.disabled = false;
      if (texBtn) texBtn.disabled = false;
      announce("Benchmark suite finished: " + formatBenchmarkSummary(sum));
    } catch (err) {
      if (progressEl) {
        progressEl.className = "status-fail";
        progressEl.textContent = "error: " + (err && err.message ? err.message : String(err));
      }
    } finally {
      window.removeEventListener("pagehide", onHide);
      runBtn.disabled = false;
      if (presetSel) presetSel.disabled = false;
    }
  });
}

if (dlBtn) {
  dlBtn.addEventListener("click", () => {
    if (!lastReport) return;
    downloadTextFile("fractals-benchmarks-report.json", JSON.stringify(lastReport, null, 2) + "\n", "application/json;charset=utf-8");
    if (exportEl) exportEl.textContent = "Downloaded fractals-benchmarks-report.json";
  });
}

if (bibBtn) {
  bibBtn.addEventListener("click", async () => {
    const ok = await copyTextToClipboard(buildBibtex(Object.assign(
      { assetVersion: buildMeta.assetVersion || ASSET_VERSION },
      bibtexOptionsFromMeta(buildMeta)
    )));
    if (exportEl) exportEl.textContent = ok ? "Copied BibTeX citation." : "Clipboard unavailable.";
  });
}

if (texBtn) {
  texBtn.addEventListener("click", async () => {
    if (!lastReport) return;
    const ok = await copyTextToClipboard(buildBenchmarkLatex(lastReport));
    if (exportEl) exportEl.textContent = ok ? "Copied LaTeX / PGFPlots scorecard." : "Clipboard unavailable.";
  });
}

renderInitialRows();
loadBuildMeta();
