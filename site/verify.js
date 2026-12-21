/* Public /verify page for fractals.desync.us. Plain ASCII. */
import { INVARIANTS, runInvariant, runAllInvariants } from "/fractals/invariants.js?v=31";
import { allScopeEntries } from "/fractals/math-scope.js?v=31";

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
    "<td>" + inv.tolerance + "</td>" +
    "<td>" + inv.precision + "</td>" +
    "<td>" + inv.paramRange + "</td>" +
    "<td>?v=31</td>" +
    "<td class=\"status-idle\" data-status=\"" + inv.id + "\">idle</td>" +
    "<td><button type=\"button\" data-test=\"" + inv.id + "\">[ TEST ]</button></td>";
  tbody.appendChild(tr);
  statusCells[inv.id] = tr.querySelector("[data-status]");
});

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
  paint(id, runInvariant(id));
});

document.getElementById("runAllBtn").addEventListener("click", () => {
  setSummary("running", null);
  const results = runAllInvariants();
  let fail = 0;
  results.forEach((r) => {
    paint(r.id, r);
    if (!r.ok) fail += 1;
  });
  setSummary(fail ? ("FAIL " + fail + " / " + results.length) : ("PASS " + results.length + " / " + results.length), fail === 0);
  window.verifyResults = results;
});

window.verifyPage = { runAll: () => document.getElementById("runAllBtn").click() };
