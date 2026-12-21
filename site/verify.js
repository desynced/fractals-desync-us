/* Public /verify page for fractals.desync.us. Plain ASCII. */
import { INVARIANTS, runInvariant, runAllInvariants, gpuSanityCheck } from "/fractals/invariants.js?v=32";
import { allScopeEntries } from "/fractals/math-scope.js?v=32";
import { registerServiceWorker, announce } from "/fractals/a11y.js?v=32";

registerServiceWorker();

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
    "<td>" + inv.paramRange + "</td>" +
    "<td>?v=32</td>" +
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
  "<td>8x8 canvas</td>" +
  "<td>?v=32</td>" +
  "<td class=\"status-idle\" data-status=\"gpu-webgl2-readback\">idle</td>" +
  "<td><button type=\"button\" data-test=\"gpu-webgl2-readback\">[ TEST ]</button></td>";
tbody.appendChild(gpuRow);
statusCells["gpu-webgl2-readback"] = gpuRow.querySelector("[data-status]");

function paint(id, result) {
  const cell = statusCells[id];
  if (!cell) return;
  cell.textContent = result.ok ? "PASS" : "FAIL";
  cell.className = result.ok ? "status-pass" : "status-fail";
  cell.title = result.detail || "";
}

function setSummary(text, ok) {
  const el = document.getElementById("runSummary");
  el.textContent = text;
  el.className = ok == null ? "status-idle" : (ok ? "status-pass" : "status-fail");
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
  const results = runAllInvariants();
  const gpu = gpuSanityCheck();
  results.push(gpu);
  let fail = 0;
  results.forEach((r) => {
    if (statusCells[r.id]) paint(r.id, r);
    if (!r.ok) fail += 1;
  });
  const cpuCount = INVARIANTS.length;
  const label = fail ? ("FAIL " + fail + " / " + results.length) : ("PASS " + cpuCount + " / " + cpuCount + (gpu.skipped ? " + GPU skipped" : " + GPU PASS"));
  setSummary(label, fail === 0);
  announce(fail ? "Verify run failed" : "Verify run passed");
  window.verifyResults = results;
});

window.verifyPage = { runAll: () => document.getElementById("runAllBtn").click() };
