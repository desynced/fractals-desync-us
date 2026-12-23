/* Public /verify page for fractals.desync.us. Plain ASCII. */
import { INVARIANTS, runInvariant, runAllInvariants, gpuSanityCheck } from "/fractals/invariants.js?v=45";
import { allScopeEntries } from "/fractals/math-scope.js?v=45";
import { registerServiceWorker, announce } from "/fractals/a11y.js?v=45";

registerServiceWorker();

const VERIFICATION_SCHEMA_VERSION = 1;
const ASSET_VERSION = "v44";

let buildMeta = {
  verificationSchemaVersion: VERIFICATION_SCHEMA_VERSION,
  assetVersion: ASSET_VERSION,
  gitCommit: "stamped-at-deploy",
  commit: "stamped-at-deploy",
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
      const data = await res.json();
      buildMeta = Object.assign({}, buildMeta, data);
    }
  } catch (_) {}
  const stamp = document.getElementById("buildStamp");
  if (stamp) {
    stamp.textContent = "asset " + (buildMeta.assetVersion || ASSET_VERSION)
      + " / commit " + displayCommit(buildMeta)
      + " / verificationSchemaVersion " + VERIFICATION_SCHEMA_VERSION;
  }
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
    "<td>?v=45</td>" +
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
  "<td>?v=45</td>" +
  "<td class=\"resid\" data-resid=\"gpu-webgl2-readback\">-</td>" +
  "<td class=\"status-idle\" data-status=\"gpu-webgl2-readback\">idle</td>" +
  "<td><button type=\"button\" data-test=\"gpu-webgl2-readback\">[ TEST ]</button></td>";
tbody.appendChild(gpuRow);
statusCells["gpu-webgl2-readback"] = gpuRow.querySelector("[data-status]");

function formatResidual(result) {
  if (!result || result.residual == null || !Number.isFinite(Number(result.residual))) return "-";
  const r = Number(result.residual);
  if (r === 0) return "0";
  if (Math.abs(r) < 1e-3) return r.toExponential(2);
  return r.toPrecision(4);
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

function downloadReport() {
  const results = window.verifyResults && window.verifyResults.length ? window.verifyResults : collectResults();
  if (!window.verifyResults) {
    paintAll(results);
    window.verifyResults = results;
  }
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
  const blob = new Blob([JSON.stringify(report, null, 2) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "fractals-verify-report.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  announce("Downloaded verification report");
}

document.getElementById("downloadReportBtn").addEventListener("click", downloadReport);

window.verifyPage = {
  runAll: () => document.getElementById("runAllBtn").click(),
  downloadReport,
};

loadBuildMeta();
