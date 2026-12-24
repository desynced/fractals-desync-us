/* v1.6.0 Phase 1 companion for /learn/investigate/entry-04:
 * Versioned SVD Comparison (v1.4.0 frozen EXP-04-001 scalar surrogate vs
 * v1.6.0 SVD-LYAP-04-v2). Additive panel; the 6 guided stages and the
 * Research Notebook are untouched.
 * Zero storage, zero network requests, strict CSP (DOM built with
 * createElement / textContent only). Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import * as S from "/fractals/research/svd-lyapunov.js";
import { buildProbes } from "/fractals/lessons/entry04-calc.js";
import { finiteDiffJacobianCheck } from "/fractals/experiments/entries/exp04_quat_julia.js";

const probes = buildProbes();
const PRESETS = [
  { id: "witness", label: "Q(sqrt(2)) two-cycle witness", make: () => { const w = S.qSqrt2Cycle(); return { q0: w.q0, q1: w.q1, c: w.c, cycle: true }; }, depth: 3, path: "constrained" },
  { id: "peak", label: "Family peak angle (96.21 deg)", make: () => { const A = S.A_CONST, X = A ** 3 - 1; const deg = Math.acos((A * A - 3 * A) / X) * 180 / Math.PI; const p = S.cycleFamilyState(deg); return { q0: p.q0, q1: p.q1, c: p.c, cycle: true }; }, depth: 8, path: "constrained" },
  { id: "binary", label: "Binary-exact two-cycle", make: () => { const b = S.binaryExactCycle(); return { q0: b.q0, q1: b.q1, c: b.c, cycle: true }; }, depth: 28, path: "constrained" },
  { id: "probe02", label: "Probe sample 02", make: () => ({ q0: probes[2].q, c: probes[2].c, cycle: false }), depth: 5, path: "free" },
  { id: "probe11", label: "Probe sample 11", make: () => ({ q0: probes[11].q, c: probes[11].c, cycle: false }), depth: 5, path: "free" },
  { id: "probe00", label: "Probe sample 00", make: () => ({ q0: probes[0].q, c: probes[0].c, cycle: false }), depth: 5, path: "free" },
];
const DEPTHS = [1, 2, 3, 5, 8, 16, 28, 40, 64];

const state = { preset: "witness", depth: 3, path: "constrained" };

function el(tag, attrs, text) {
  const node = document.createElement(tag);
  if (attrs) for (const k of Object.keys(attrs)) node.setAttribute(k, attrs[k]);
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}
function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
function num(x, p) {
  if (x === null || x === undefined) return "n/a";
  if (x === Number.POSITIVE_INFINITY) return "overflow";
  if (!Number.isFinite(x)) return "n/a";
  return x.toPrecision(p || 10);
}
function logNum(x, p) {
  return x === null || x === undefined ? "-inf (zero factor)" : num(x, p || 10);
}

function table(headers, rows) {
  const wrap = el("div", { class: "gd-table-wrap" });
  const t = el("table", { class: "gd-table" });
  const tr = el("tr");
  for (const h of headers) tr.appendChild(el("th", { scope: "col" }, h));
  t.appendChild(tr);
  for (const r of rows) {
    const row = el("tr");
    r.forEach((cell, i) => row.appendChild(el(i === 0 ? "th" : "td", i === 0 ? { scope: "row" } : null, cell)));
    t.appendChild(row);
  }
  wrap.appendChild(t);
  return wrap;
}

function currentInput() {
  const p = PRESETS.find((x) => x.id === state.preset) || PRESETS[0];
  return p.make();
}

function render() {
  const input = currentInput();
  const path = input.cycle ? state.path : "free";
  const cmp = S.compareBaselineVsSvd({
    q0: input.q0, c: input.c, steps: state.depth,
    path, q1: input.q1,
    baselineCheck: finiteDiffJacobianCheck,
    witness: true, witnessDepth: 3,
  });
  const r = cmp.svd;
  const out = document.getElementById("svdResults");
  clear(out);

  const status = el("p", { class: "svd-status", id: "svdStatus" });
  status.textContent = "Computation status: " + r.status + " (" + r.path + ", " + r.steps + " of " + r.requestedSteps + " steps)"
    + (r.orbitStatus ? ". Orbit: " + r.orbitStatus + ". SVD: " + r.svdStatus + ". Max stretch: " + r.maxStretchStatus : "")
    + (r.cycleResidual !== null && r.cycleResidual !== undefined ? ". Two-cycle residual: " + num(r.cycleResidual, 3) : "");
  out.appendChild(status);

  const fb = cmp.frozenBaselineInstrument;
  out.appendChild(el("h3", null, "Side-by-side estimators at depth n = " + r.steps));
  out.appendChild(table(["Quantity", "Frozen v1.4.0 baseline (EXP-04-001)", "Versioned SVD (SVD-LYAP-04-v2)"], [
    ["Method", "scalar surrogate (1/n) log d_n", "Float64 (1/n) log ||J_n||_2 from log-scaled product + one-sided Jacobi 4x4 SVD"],
    ["Stretch product / norm", "d_n = " + num(r.d) + "  (log d_n = " + logNum(r.logD) + ")", "||J_n||_2 = sigma_1 = " + num(r.sigmaMax) + "  (log = " + logNum(r.logSigmaMax) + ")"],
    ["Exponent", "lambda_v14 = " + num(r.lambdaV14), "lambda_svd = " + num(r.lambdaSvd)],
    ["Gap lambda_v14 - lambda_svd (>= 0)", num(r.gap), num(r.gap)],
    ["Ratio R_n = d_n / ||J_n||_2", r.ratioRn === null ? "undefined (d_n = 0)" : num(r.ratioRn), r.ratioRn === null ? "undefined (d_n = 0)" : num(r.ratioRn)],
    ["Instrument cross-check", fb ? (fb.sigmaMax !== undefined ? "EXP-04-001 finiteDiffJacobianCheck sigmaMax = " + num(fb.sigmaMax) + ", ratio = " + num(fb.scalarOverestRatio) : "EXP-04-001 status " + fb.status) : (path === "constrained" ? "not applicable on the constrained cycle path" : "n/a"), ""],
    ["Finite-difference verification (frozen EXP-04-001)", fb && fb.verified !== undefined ? "verified = " + String(fb.verified) + ", maxErr = " + num(fb.maxErr) + (fb.verified ? "" : " (finite-difference check did not verify this run)") : (path === "constrained" ? "not applicable on the constrained cycle path" : "n/a"), ""],
  ]));

  out.appendChild(el("h3", null, "Singular values of J_n and finite-time SVD spectrum"));
  const sv = r.singularValues, lg = r.logSingularValues, sp = r.spectrum || [];
  const src = r.sigmaSource || [], res = r.exponentResolution || [];
  out.appendChild(table(["Index", "sigma_i(J_n)", "log sigma_i", "(1/n) log sigma_i", "Source / resolution"], [0, 1, 2, 3].map((i) => [
    "sigma_" + (i + 1),
    sv[i] === null ? (res[i] && res[i] !== "resolved" ? "unresolved" : "see log") : num(sv[i]),
    lg[i] === null && sv[i] === 0 ? "-inf (zero)" : (lg[i] === null && res[i] && res[i] !== "resolved" ? "unresolved" : logNum(lg[i])),
    sp[i] === null || sp[i] === undefined ? (sv[i] === 0 ? "-inf (zero)" : "n/a") : num(sp[i]),
    (src[i] || "direct SVD") + "; " + (res[i] || "resolved"),
  ])));
  if (r.sigma4Consistency) out.appendChild(el("p", { class: "gd-note" }, "Consistency check sigma_4(J_n) = e_n (exact coplanar model): " + r.sigma4Consistency + "."));

  out.appendChild(el("h3", null, "FINDING-04-002 sandwich bound: (d_n^2 e_n)^(1/3) <= ||J_n||_2 <= d_n"));
  out.appendChild(table(["Lower bound", "||J_n||_2", "Upper bound d_n", "R_n = d_n / ||J_n||_2", "Lower ratio ||J_n||_2 / lower bound", "Status"], [[
    num(r.lowerBound) + " (log " + logNum(r.logLowerBound) + ")",
    num(r.sigmaMax) + " (log " + logNum(r.logSigmaMax) + ")",
    num(r.upperBound) + " (log " + logNum(r.logD) + ")",
    r.ratioRn === null ? "undefined" : num(r.ratioRn),
    r.lowerRatio === null ? "undefined" : num(r.lowerRatio),
    r.boundHolds ? "PASS" : "HOLD",
  ]]));
  out.appendChild(el("p", { class: "gd-note" }, "Bound checks compare natural logs with relative tolerance 1e-10. e_n = " + num(r.e) + ". When e_n = 0 the lower bound is trivial."));

  const w = cmp.witness;
  const wp = el("p", { id: "svdWitness", class: "svd-status" });
  wp.textContent = "Q(sqrt(2)) two-cycle witness at depth 3 (constrained exact-cycle path): R_3 = " + num(w.ratioRn) + ", lower ratio = " + num(w.lowerRatio) + ". Strict R_3 > 1: " + (cmp.witnessVerified ? "PASS" : "HOLD");
  out.appendChild(wp);
}

let controlRefs = null;

function initControls() {
  const box = document.getElementById("svdControls");
  if (!box) return;
  clear(box);
  const presetBtns = [];
  const depthBtns = [];
  const pathBtns = [];

  const row1 = el("div", { class: "gd-control-row" });
  row1.appendChild(el("span", { class: "gd-control-label" }, "Preset"));
  for (const p of PRESETS) {
    const b = el("button", { type: "button", "data-preset": p.id, "aria-pressed": "false" }, p.label);
    b.addEventListener("click", () => { state.preset = p.id; state.depth = p.depth; state.path = p.path; renderControls(); render(); });
    row1.appendChild(b);
    presetBtns.push({ id: p.id, btn: b });
  }
  box.appendChild(row1);

  const row2 = el("div", { class: "gd-control-row" });
  row2.appendChild(el("span", { class: "gd-control-label" }, "Depth n"));
  for (const d of DEPTHS) {
    const b = el("button", { type: "button", "data-depth": String(d), "aria-pressed": "false" }, String(d));
    b.addEventListener("click", () => { state.depth = d; renderControls(); render(); });
    row2.appendChild(b);
    depthBtns.push({ depth: d, btn: b });
  }
  box.appendChild(row2);

  const row3 = el("div", { class: "gd-control-row", id: "svdPathRow" });
  row3.appendChild(el("span", { class: "gd-control-label" }, "Orbit path"));
  for (const [id, label] of [["constrained", "Constrained exact-cycle"], ["free", "Free-running Float64"]]) {
    const b = el("button", { type: "button", "data-path": id, "aria-pressed": "false" }, label);
    b.addEventListener("click", () => { state.path = id; renderControls(); render(); });
    row3.appendChild(b);
    pathBtns.push({ id, btn: b });
  }
  box.appendChild(row3);

  const inputsEl = el("p", { class: "gd-note", id: "svdInputs" }, "");
  box.appendChild(inputsEl);
  controlRefs = { presetBtns, depthBtns, pathBtns, row3, inputsEl };
}

function renderControls() {
  if (!controlRefs) initControls();
  if (!controlRefs) return;
  for (const item of controlRefs.presetBtns) {
    item.btn.setAttribute("aria-pressed", item.id === state.preset ? "true" : "false");
  }
  for (const item of controlRefs.depthBtns) {
    item.btn.setAttribute("aria-pressed", item.depth === state.depth ? "true" : "false");
  }
  const input = currentInput();
  controlRefs.row3.hidden = !input.cycle;
  for (const item of controlRefs.pathBtns) {
    item.btn.disabled = !input.cycle;
    item.btn.setAttribute("aria-pressed", item.id === state.path ? "true" : "false");
  }
  const q = input.q0, c = input.c;
  controlRefs.inputsEl.textContent = "q_0 = (" + q.map((x) => num(x, 8)).join(", ") + "), c = (" + c.map((x) => num(x, 8)).join(", ") + ")";
}

function mount() {
  if (!document.getElementById("svdResults")) return;
  renderControls();
  render();
  window.__entry04SvdCompare = { state, render, svd: S };
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
else mount();
