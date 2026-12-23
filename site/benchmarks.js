/* Public /benchmarks hardware lab page for fractals.desync.us.
 * Zero client-side storage. Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import { BENCHMARK_RECIPES, runBenchmarkSuite, buildBenchmarkLatex } from "/fractals/benchmarks.js?v=48";
import { buildBibtex, copyTextToClipboard, downloadTextFile, isPinnedCommit } from "/fractals/citation-export.js?v=48";
import { registerServiceWorker, announce } from "/fractals/a11y.js?v=48";

registerServiceWorker();

const ASSET_VERSION = "v48";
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
      const data = await res.json();
      buildMeta = Object.assign({}, buildMeta, data);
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

function fmtOps(v) {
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

const tbody = document.querySelector("#benchTable tbody");

function renderInitialRows() {
  if (!tbody) return;
  tbody.innerHTML = "";
  BENCHMARK_RECIPES.forEach((r) => {
    const tr = document.createElement("tr");
    tr.dataset.id = r.id;
    tr.innerHTML =
      "<td>" + r.entry + "</td>" +
      "<td><a href="/" + r.slug + "">" + r.title + "</a><br><span class="bench-note">" + r.description + "</span></td>" +
      "<td class="num" data-col="med">-</td>" +
      "<td class="num" data-col="p95">-</td>" +
      "<td class="num" data-col="gpu">-</td>" +
      "<td class="num" data-col="cpu">-</td>" +
      "<td class="num" data-col="res">-</td>" +
      "<td class="num" data-col="nan">-</td>" +
      "<td class="status-idle" data-col="status">idle</td>";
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
  setTxt("hwTimer", hw.timingSource + (hw.gpuTimerSupported ? " [supported]" : " [fallback]"));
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
    setCol("med", fmtMs(r.medianFrameMs));
    setCol("p95", fmtMs(r.p95FrameMs));
    const gpuTxt = r.timingSource === "EXT_disjoint_timer_query_webgl2"
      ? fmtMs(r.gpuTimerMedianMs) + (r.discardedDisjoint ? " (disc:" + r.discardedDisjoint + ")" : "")
      : "fallback";
    setCol("gpu", gpuTxt);
    setCol("cpu", fmtOps(r.cpuOpsPerSec));
    setCol("res", fmtRes(r.maxResidual));
    setCol("nan", String(r.nanInfCount));
    setCol("status", r.ok ? "PASS" : (r.gpuError ? "ERROR" : "FAIL"), r.ok ? "status-pass" : "status-fail");
  });
}

const runBtn = document.getElementById("runBenchBtn");
const dlBtn = document.getElementById("downloadBenchBtn");
const bibBtn = document.getElementById("copyBibtexBtn");
const texBtn = document.getElementById("copyLatexBtn");
const progressEl = document.getElementById("benchProgress");
const exportEl = document.getElementById("exportStatus");

if (runBtn) {
  runBtn.addEventListener("click", async () => {
    runBtn.disabled = true;
    if (dlBtn) dlBtn.disabled = true;
    if (texBtn) texBtn.disabled = true;
    if (progressEl) {
      progressEl.className = "status-idle";
      progressEl.textContent = "running benchmarks...";
    }
    try {
      const report = await runBenchmarkSuite({
        buildMeta,
        onProgress: (idx, total, recipe) => {
          if (progressEl) {
            progressEl.textContent = "running " + (idx + 1) + "/" + total + ": Entry " + recipe.entry + " (" + recipe.title + ")...";
          }
        },
      });
      lastReport = report;
      renderReport(report);
      const sum = report.summary;
      if (progressEl) {
        progressEl.className = sum.failed === 0 ? "status-pass" : "status-fail";
        progressEl.textContent = sum.passed + "/" + sum.totalRecipes + " PASS (" + sum.timingSource + ")";
      }
      if (dlBtn) dlBtn.disabled = false;
      if (texBtn) texBtn.disabled = false;
      announce("Benchmark suite finished: " + sum.passed + " of " + sum.totalRecipes + " passed.");
    } catch (err) {
      if (progressEl) {
        progressEl.className = "status-fail";
        progressEl.textContent = "error: " + (err && err.message ? err.message : String(err));
      }
    } finally {
      runBtn.disabled = false;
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
    const ok = await copyTextToClipboard(buildBibtex({ assetVersion: buildMeta.assetVersion || ASSET_VERSION }));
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
