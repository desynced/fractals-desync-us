/* Printable labs page for fractals.desync.us. Plain ASCII. */
import { registerServiceWorker } from "/fractals/a11y.js?v=42";
import { INVARIANTS, runAllInvariants } from "/fractals/invariants.js?v=42";

registerServiceWorker();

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
  if (v == null || !Number.isFinite(Number(v))) return "-";
  const r = Number(v);
  if (r === 0) return "0";
  if (Math.abs(r) < 1e-3) return r.toExponential(2);
  return r.toPrecision(4);
}

function runLabsChecks() {
  const results = runAllInvariants();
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
}

const btn = document.getElementById("labsRunBtn");
if (btn) btn.addEventListener("click", runLabsChecks);
