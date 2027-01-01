/* Printable labs page for fractals.desync.us. Plain ASCII. */
import { metaForLoadedAssets, ASSET_V, registerServiceWorker, announce } from "/fractals/a11y.js?v=79";
import { INVARIANTS, runAllInvariants } from "/fractals/invariants.js?v=79";
import { buildBibtex, bibtexOptionsFromMeta, buildLatexBundle, copyTextToClipboard, downloadTextFile, isPinnedCommit } from "/fractals/citation-export.js?v=79";

registerServiceWorker();

/* v2.1.0: /labs?recipe=<param> forwards to the Custom Recipe Runner on
 * /research, which validates and loads the shared recipe. The parameter is
 * passed through unchanged and length-capped before forwarding. */
(function forwardSharedRecipe() {
  if (typeof window === "undefined" || !window.location) return;
  let param = null;
  const rawHash = (window.location.hash || "").replace(/^#/, "");
  if (rawHash) {
    for (const part of rawHash.split("&")) {
      const eq = part.indexOf("=");
      if (eq > 0 && part.slice(0, eq) === "recipe") {
        try { param = decodeURIComponent(part.slice(eq + 1)); } catch (_) { param = part.slice(eq + 1); }
      }
    }
  }
  if (param === null) param = new URLSearchParams(window.location.search).get("recipe");
  if (param === null || param === "" || param.length > 32768) return;
  window.location.replace("/research#customRunnerSection&recipe=" + encodeURIComponent(param));
})();

let lastResults = null;
let buildMeta = { assetVersion: ("v" + ASSET_V), commit: null };

async function loadBuildMeta() {
  try {
    const res = await fetch("/build-meta.json", { cache: "no-store" });
    if (res.ok) {
      const json = metaForLoadedAssets(await res.json());
      if (json && typeof json === "object") {
        buildMeta = {
          assetVersion: json.assetVersion || ("v" + ASSET_V),
          commit: isPinnedCommit(json.commit) ? json.commit : null,
          releaseStatus: json.releaseStatus === "release" ? "release" : "preview",
          version: json.version || null,
          conceptDoi: json.conceptDoi || null,
          versionDoi: json.versionDoi || null,
        };
      }
    }
  } catch (_) {}
}

const tbody = document.querySelector("#labsResidTable tbody");
if (tbody) {
  INVARIANTS.forEach((inv) => {
    const tr = document.createElement("tr");
    tr.dataset.id = inv.id;
    tr.innerHTML =
      "<td>" + inv.entry + "</td>" +
      "<td>" + inv.name + "</td>" +
      "<td data-resid=\"" + inv.id + "\">-</td>" +
      "<td>" + inv.tolerance + "</td>" +
      "<td data-status=\"" + inv.id + "\">idle</td>";
    tbody.appendChild(tr);
  });
}

function formatResidual(v) {
  if (v == null || !Number.isFinite(Number(v))) return "N/A";
  const r = Number(v);
  if (r === 0) return "0";
  if (Math.abs(r) < 1e-3) return r.toExponential(2);
  return r.toPrecision(4);
}

function runLabsChecks() {
  const results = runAllInvariants();
  lastResults = results;
  let fail = 0;
  results.forEach((r) => {
    const resid = document.querySelector("[data-resid=\"" + r.id + "\"]");
    const status = document.querySelector("[data-status=\"" + r.id + "\"]");
    if (resid) resid.textContent = formatResidual(r.residual);
    if (status) {
      status.textContent = r.ok ? "PASS" : "FAIL";
      status.className = r.ok ? "status-pass" : "status-fail";
    }
    if (!r.ok) fail += 1;
  });
  const summary = document.getElementById("labsRunSummary");
  if (summary) {
    summary.textContent = fail ? ("FAIL " + fail + " / " + results.length) : ("PASS " + results.length + " / " + results.length);
    summary.className = fail ? "status-fail" : "status-pass";
  }
  return results;
}

function setLabsExportStatus(msg) {
  const el = document.getElementById("labsExportStatus");
  if (el) el.textContent = msg;
}

function currentLabsLatex() {
  const results = lastResults && lastResults.length ? lastResults : runLabsChecks();
  const invById = {};
  INVARIANTS.forEach((inv) => { invById[inv.id] = inv; });
  const enriched = results.map((r) => Object.assign({}, invById[r.id] || {}, r));
  return buildLatexBundle(enriched, {
    assetVersion: buildMeta.assetVersion || ("v" + ASSET_V),
    commit: buildMeta.commit,
  });
}

const btn = document.getElementById("labsRunBtn");
if (btn) btn.addEventListener("click", runLabsChecks);

const bibBtn = document.getElementById("labsCopyBibtexBtn");
if (bibBtn) {
  bibBtn.addEventListener("click", async () => {
    const ok = await copyTextToClipboard(buildBibtex(bibtexOptionsFromMeta(buildMeta)));
    setLabsExportStatus(ok ? "Copied BibTeX" : "Clipboard unavailable");
    announce(ok ? "Copied BibTeX citation" : "Clipboard unavailable");
  });
}

const latexBtn = document.getElementById("labsCopyLatexBtn");
if (latexBtn) {
  latexBtn.addEventListener("click", async () => {
    const ok = await copyTextToClipboard(currentLabsLatex());
    setLabsExportStatus(ok ? "Copied LaTeX / PGFPlots" : "Clipboard unavailable");
    announce(ok ? "Copied LaTeX and PGFPlots export" : "Clipboard unavailable");
  });
}

const dlBtn = document.getElementById("labsDownloadLatexBtn");
if (dlBtn) {
  dlBtn.addEventListener("click", () => {
    downloadTextFile("fractals-labs-pgfplots.tex", currentLabsLatex(), "application/x-tex;charset=utf-8");
    setLabsExportStatus("Downloaded fractals-labs-pgfplots.tex");
    announce("Downloaded LaTeX PGFPlots file");
  });
}

loadBuildMeta();
