/* /learn/investigate/entry-04 controller: 6-stage Guided Discovery pilot.
 * Investigation INV-04-002 (methodVersion 1.0.0), finding FINDING-04-002.
 * Uses the reusable lesson engine and direct ES module imports of the
 * EXP-04-001 instrument, PRNG, and provenance helpers.
 * Zero storage, zero third-party requests. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { ENTRY04_LESSON, HINT_LEVELS } from "/fractals/lessons/lessons-data.js";
import {
  createLessonEngine,
  createNotebook,
  notebookToCsv,
  downloadText,
  pad2,
} from "/fractals/lessons/lesson-engine.js";
import * as C from "/fractals/lessons/entry04-calc.js";
import { canonicalJson } from "/fractals/experiments/provenance.js";
import { INVESTIGATION_FINDINGS } from "/fractals/research/investigations-data.js";
import { registerServiceWorker } from "/fractals/a11y.js?v=63";

registerServiceWorker();

const $ = (id) => document.getElementById(id);
const LESSON = ENTRY04_LESSON;
const FINDING = INVESTIGATION_FINDINGS.find((f) => f.id === "FINDING-04-002");

function el(tag, attrs, text) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const k of Object.keys(attrs)) {
      if (k === "className") node.className = attrs[k];
      else node.setAttribute(k, attrs[k]);
    }
  }
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}
function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
const fmt = (x, p = 5) => (x === null || x === undefined || !Number.isFinite(x) ? "UNRESOLVED" : Number(x.toFixed(p)).toString());
const fixed = (x, p) => (x === null || x === undefined || !Number.isFinite(x) ? "UNRESOLVED" : x.toFixed(p));

const probes = C.buildProbes();
const state = {
  depth: 5,
  which: 2,
  delta: 0,
  angle: 90,
  zoomDepth: 40,
  zoomAngle: 90,
  witness: 0,
  researchDepth: 40,
  researchAngle: 90,
  res: 0.05,
  magnify: false,
};
let current = null;
const cache = new Map();
function memo(key, make) {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
}

const notebook = createNotebook({
  investigationId: LESSON.investigationId,
  methodVersion: LESSON.methodVersion,
  findingId: LESSON.findingId,
  claimStatus: FINDING.claimStatus,
  evidenceClassification: FINDING.evidenceClassification,
});

const engine = createLessonEngine(LESSON, { onStage: () => renderStage(true) });

/* ---------- evidence classification ---------- */
function renderEvidence() {
  const dl = $("gdEvidence");
  clear(dl);
  const ev = FINDING.evidenceClassification;
  const rows = [
    ["Investigation", LESSON.investigationId],
    ["methodVersion", LESSON.methodVersion],
    ["Finding", LESSON.findingId],
    ["Claim status", FINDING.claimStatus],
    ["formalProofStatus", ev.formalProofStatus],
    ["Lean", ev.leanStatus],
    ["Checks", ev.symbolicCheck],
    ["Numerical checks", ev.numericalCheck],
    ["Peer review", ev.peerReviewStatus],
  ];
  for (const [k, v] of rows) {
    dl.appendChild(el("dt", null, k));
    dl.appendChild(el("dd", null, v));
  }
}

/* ---------- navigation ---------- */
function renderNav() {
  const nav = $("gdNav");
  clear(nav);
  LESSON.stages.forEach((s, j) => {
    const b = el("button", { type: "button", "data-stage": String(j) });
    b.appendChild(el("span", { className: "gd-nav-num" }, pad2(j + 1)));
    b.appendChild(document.createTextNode(" " + s.nav));
    if (j === engine.index) b.setAttribute("aria-current", "step");
    nav.appendChild(b);
  });
}

/* ---------- predict / manipulate / check ---------- */
function renderPredict() {
  const i = engine.index;
  const p = LESSON.stages[i].predict;
  const box = $("gdPredict");
  clear(box);
  box.appendChild(el("p", { className: "gd-pmc-label" }, "1. PREDICT"));
  box.appendChild(el("p", null, p.prompt));
  const chosen = engine.getPrediction(i);
  const row = el("div", { className: "gd-options", role: "group", "aria-label": "Prediction" });
  p.options.forEach((opt, k) => {
    const b = el("button", { type: "button", "data-predict": String(k), "aria-pressed": chosen === k ? "true" : "false" }, opt);
    row.appendChild(b);
  });
  box.appendChild(row);
  if (chosen !== null && engine.isChecked(i)) {
    const verdict = p.answer === null ? "Recorded." : (chosen === p.answer ? "Your prediction matched the evidence." : "Your prediction did not match the evidence.");
    box.appendChild(el("p", { className: "gd-reveal" }, verdict + " " + p.reveal));
  } else if (chosen !== null) {
    box.appendChild(el("p", { className: "gd-note" }, "Prediction recorded. Manipulate the controls, then press Check."));
  }
}

/* ---------- controls ---------- */
function choiceGroup(label, items, selected, key, textFn) {
  const wrap = el("div", { className: "gd-control-row" });
  wrap.appendChild(el("span", { className: "gd-control-label" }, label));
  for (const it of items) {
    const b = el("button", { type: "button", "data-key": key, "data-val": String(it), "aria-pressed": it === selected ? "true" : "false" }, textFn ? textFn(it) : String(it));
    wrap.appendChild(b);
  }
  return wrap;
}
function slider(id, lo, hi, step, value, label, unit) {
  const wrap = el("div", { className: "gd-control-row" });
  wrap.appendChild(el("label", { for: id }, label));
  const inp = el("input", { id, type: "range", min: String(lo), max: String(hi), step: String(step), value: String(value) });
  wrap.appendChild(inp);
  wrap.appendChild(el("output", { id: id + "Out", for: id }, fmt(value, 4) + unit));
  return wrap;
}
function actionButton(id, text, pressed) {
  const b = el("button", { type: "button", id }, text);
  if (pressed !== undefined) b.setAttribute("aria-pressed", pressed ? "true" : "false");
  return b;
}

function renderControls() {
  const i = engine.index;
  const box = $("gdControls");
  clear(box);
  box.appendChild(el("p", { className: "gd-pmc-label" }, "2. MANIPULATE"));
  if (i === 0) box.appendChild(choiceGroup("Iteration", [1, 2, 3, 4, 5], state.depth, "depth"));
  if (i === 1) {
    box.appendChild(choiceGroup("Sample", [2, 11], state.which, "which", (x) => pad2(x)));
    box.appendChild(slider("gdOffset", -0.2, 0.2, 0.005, state.delta, "Offset", ""));
    box.appendChild(actionButton("gdZero", "Restore zero"));
  }
  if (i === 2) {
    box.appendChild(slider("gdAngle", 0, 180, 0.01, state.angle, "Angle", " deg"));
    box.appendChild(actionButton("gdSnap", "Exact angle"));
  }
  if (i === 3) {
    box.appendChild(choiceGroup("Iteration", [32, 40, 48], state.zoomDepth, "zoom"));
    box.appendChild(slider("gdZoomAngle", 88, 95, 0.01, state.zoomAngle, "Angle", " deg"));
    box.appendChild(choiceGroup("Witness", [0, 1, 2, 3], state.witness, "witness", (x) => "ABCD"[x]));
    box.appendChild(actionButton("gdMagnify", state.magnify ? "Restore vertical range" : "Magnify near 19%", state.magnify));
  }
  if (i === 4) {
    box.appendChild(choiceGroup("Witness", [0, 1, 2, 3], state.witness, "witness", (x) => "ABCD"[x]));
  }
  if (i === 5) {
    box.appendChild(choiceGroup("Iteration", [40, 48, 56, 64, 72, 80, 88, 96], state.researchDepth, "research"));
    box.appendChild(slider("gdResearchAngle", 88, 95, 0.01, state.researchAngle, "Angle", " deg"));
    box.appendChild(choiceGroup("Grid", [0.1, 0.05, 0.01], state.res, "res", (x) => x + " deg"));
    box.appendChild(actionButton("gdFindPeak", "Find local peak"));
  }
}

/* ---------- tally / info ---------- */
function tally(items) {
  const box = $("gdTally");
  clear(box);
  for (const [k, v] of items) {
    const d = el("div", { className: "gd-tally-item" });
    d.appendChild(el("span", { className: "gd-tally-label" }, k));
    d.appendChild(el("b", null, v));
    box.appendChild(d);
  }
}
function info(lines) {
  const box = $("gdInfo");
  clear(box);
  for (const l of lines) box.appendChild(el("p", null, l));
}

/* ---------- SVG chart (presentation attributes only) ---------- */
const SVG_NS = "http://www.w3.org/2000/svg";
function svg(tag, attrs, text) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const k of Object.keys(attrs || {})) n.setAttribute(k, String(attrs[k]));
  if (text !== undefined) n.textContent = String(text);
  return n;
}
function chart(opts) {
  const host = $("gdChart");
  clear(host);
  if (!opts) return;
  const W = Math.max(294, host.clientWidth || 600);
  const H = W < 500 ? 230 : 270;
  const L = 58, R = W - 16, T = 16, B = H - 32;
  const { data, ylo, yhi, bars } = opts;
  const xlo = bars ? -0.5 : data[0][0];
  const xhi = bars ? 23.5 : data[data.length - 1][0];
  const X = (x) => L + (x - xlo) * (R - L) / (xhi - xlo);
  const Y = (y) => B - (y - ylo) * (B - T) / (yhi - ylo);
  const root = svg("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": opts.label || "Measured values" });
  for (const [yv, txt] of opts.ys) {
    root.appendChild(svg("line", { x1: L, y1: Y(yv), x2: R, y2: Y(yv), class: "gd-grid" }));
    root.appendChild(svg("text", { x: L - 6, y: Y(yv) + 4, "text-anchor": "end", class: "gd-axis" }, txt));
  }
  for (const xv of opts.xs) {
    root.appendChild(svg("text", { x: X(xv), y: B + 20, "text-anchor": "middle", class: "gd-axis" }, bars ? pad2(xv) : xv));
  }
  if (opts.ref !== null && opts.ref !== undefined) {
    root.appendChild(svg("line", { x1: L, y1: Y(opts.ref), x2: R, y2: Y(opts.ref), class: "gd-ref" }));
  }
  if (bars) {
    const w = (R - L) / 24 * 0.65;
    for (const [x, y, gap] of data) {
      const h = Math.max(3, B - Y(y));
      const r = svg("rect", { x: X(x) - w / 2, y: B - h, width: w, height: h, class: gap ? "gd-bar-gap" : "gd-bar-agree" });
      r.appendChild(svg("title", {}, "Sample " + pad2(x) + " / " + (1 + y).toFixed(8) + "x"));
      root.appendChild(r);
    }
  } else {
    const d = data.map(([x, y], k) => (k ? "L" : "M") + X(x).toFixed(2) + " " + Math.max(-1e4, Math.min(1e4, Y(y))).toFixed(2)).join("");
    root.appendChild(svg("path", { d, class: "gd-line" }));
  }
  if (opts.marker) {
    const [mx, my] = opts.marker;
    const yy = Math.max(T, Math.min(B, Y(my)));
    root.appendChild(svg("line", { x1: X(mx), y1: T, x2: X(mx), y2: B, class: "gd-marker-line" }));
    root.appendChild(svg("circle", { cx: X(mx), cy: yy, r: 5, class: "gd-marker" }));
  }
  host.appendChild(root);
}

/* ---------- tables ---------- */
function table(headers, rows, cls) {
  const t = el("table", { className: cls || "gd-table" });
  const thead = el("thead");
  const hr = el("tr");
  for (const h of headers) hr.appendChild(el("th", { scope: "col" }, h));
  thead.appendChild(hr);
  t.appendChild(thead);
  const tb = el("tbody");
  for (const r of rows) {
    const tr = el("tr");
    r.forEach((c, k) => tr.appendChild(el(k === 0 ? "th" : "td", k === 0 ? { scope: "row" } : null, c)));
    tb.appendChild(tr);
  }
  t.appendChild(tb);
  return t;
}

/* ---------- stage renderers ---------- */
function renderProbe() {
  const d = C.probeDepth(probes, state.depth);
  const max = Math.max(...d.readings.map((r) => r.ratio || 1));
  const cap = Math.max(0.3, Math.ceil((max - 1) * 10) / 10);
  tally([["Probes above 1x", d.gaps + " / 24"], ["Largest ratio", fixed(max, 4) + "x"], ["Step", state.depth], ["Tolerance", "1e-10"]]);
  chart({
    data: d.readings.map((r) => [r.id, (r.ratio || 1) - 1, r.gap]),
    ylo: 0, yhi: cap, bars: true,
    xs: [0, 2, 5, 8, 11, 14, 17, 20, 23],
    ys: [0, 1, 2, 3].map((k) => [cap * k / 3, "+" + fmt(cap * k / 3, 2)]),
    label: "Probe ratio minus 1 for 24 seeded probes",
  });
  info([
    "Bar height = ratio minus 1. Samples that agree within 1e-10 stay on the baseline.",
    d.gaps === 0 ? "All 24 probes agree at this depth." : "Samples on the baseline at this depth: " + d.exceptions.map(pad2).join(", ") + ".",
  ]);
  current = { stage: 1, stageName: "PROBE", measurement: "probes above 1 + 1e-10 at depth " + state.depth, value: d.gaps, tolerance: "1e-10", path: "Float64 instrument evaluation (finiteDiffJacobianCheck)", details: { depth: state.depth, exceptions: d.exceptions, ratios: d.readings.map((r) => r.ratio) } };
  return {
    checkpoint: "Depth 1 / 2 / 3 / 5 discrepancy counts (tolerance 1e-10)",
    rows: [1, 2, 3, 5].map((n) => {
      const x = C.probeDepth(probes, n);
      const want = { 1: 0, 2: 0, 3: 22, 5: 22 }[n];
      return ["depth " + n, x.gaps + " / 24", want + " / 24", x.gaps === want ? "within checkpoint" : "differs"];
    }),
  };
}

function renderExplain() {
  const p = probes[state.which];
  const data = memo("e" + state.which, () => C.sweep(-0.2, 0.2, 0.002, (t) => C.offsetProbe(p, t).ratio));
  const obs = C.offsetProbe(p, state.delta);
  let cap = Math.max(...data.map((r) => r[1])) - 1;
  cap = Math.max(0.0001, Math.ceil(cap * 10000) / 10000);
  tally([["Ratio", fixed(obs.ratio, 7) + "x"], ["Sample", pad2(state.which)], ["Step", 3], ["Offset", fmt(state.delta, 3)]]);
  chart({
    data, ylo: 1, yhi: 1 + cap,
    xs: [-0.2, -0.1, 0, 0.1, 0.2],
    ys: [0, 1, 2, 3].map((k) => [1 + cap * k / 3, (1 + cap * k / 3).toFixed(cap < 0.01 ? 4 : 3)]),
    marker: [state.delta, obs.ratio],
    label: "Step-3 ratio versus offset for the selected sample",
  });
  const lines = [
    "Offset on " + (state.which === 2 ? "the j coordinate" : "the real coordinate") + " of [real, i, j, k].",
    "q = [" + obs.q.map((t) => fmt(t, 4)).join(", ") + "], c = [" + obs.c.join(", ") + "]",
  ];
  if (state.which === 2) {
    lines.push("Sample 02 precision check: signed minor on the exact decimal grid = " + C.SAMPLE_FACTS.sample02DecimalMinor + " (commuting). On the binary64 inputs the minor = " + C.SAMPLE_FACTS.sample02Binary64Minor + ", and a 115-digit evaluation gives excess about " + C.SAMPLE_FACTS.sample02HighPrecisionExcess + ", below Float64 resolution near 1.");
  } else {
    lines.push("Sample 11: Re(q_0) = " + p.q[0] + ". Its square is real, so later iterates stay in the complex plane determined by c.");
  }
  info(lines);
  current = { stage: 2, stageName: "EXPLAIN", measurement: "step-3 ratio for sample " + pad2(state.which) + " at offset " + state.delta, value: obs.ratio, tolerance: "1e-10", path: "Float64 instrument evaluation (finiteDiffJacobianCheck)", details: { q: obs.q, c: obs.c, offset: state.delta } };
  const rows = [2, 11].map((id) => {
    const r = C.offsetProbe(probes[id], 0);
    const agree = Math.abs(r.ratio - 1) < C.GAP_TOLERANCE;
    return ["sample " + pad2(id), fixed(r.ratio, 10) + "x", "|R - 1| < 1e-10", agree ? "within tolerance" : "outside tolerance"];
  });
  rows.push(["sample 02 minor", "decimal grid 0; binary64 -2^-56", "exact rational check", "recorded exact result"]);
  return { checkpoint: "Zero-offset step-3 agreement for samples 02 and 11", rows };
}

function renderOrbit() {
  const data = memo("orbit", () => C.sweep(0, 180, 0.25, (t) => C.constrainedRatio(t, 8)));
  const rawR = C.constrainedRatio(state.angle, 8);
  tally([["Ratio", fixed(rawR, 4) + "x"], ["Angle", fmt(state.angle, 2) + " deg"], ["Step", 8], ["Exact bound", "17 + 12 sqrt(2)"]]);
  chart({
    data, ylo: 0, yhi: 36,
    xs: [0, 30, 60, 90, 120, 150, 180],
    ys: [[0, "0"], [10, "10x"], [20, "20x"], [30, "30x"]],
    marker: [state.angle, rawR],
    label: "Step-8 ratio versus angle for the two-cycle family",
  });
  info([
    "Angle in degrees / ratio at step 8 (constrained exact-cycle Float64 path).",
    "Exact peak angle " + fmt(C.PEAK_DEGREES, 8) + " deg. At the endpoints the ratio is 1x.",
  ]);
  current = { stage: 3, stageName: "ORBIT", measurement: "step-8 ratio at " + state.angle + " deg", value: rawR, tolerance: "2e-11 relative to exact value at the peak angle", path: "constrained exact-cycle Float64", details: { degrees: state.angle } };
  const peakR = C.constrainedRatio(C.PEAK_DEGREES, 8);
  const exact = C.A_CONST ** 4;
  const rel = Math.abs(peakR - exact) / exact;
  return {
    checkpoint: "Step-8 ratio at the exact peak angle versus 17 + 12 sqrt(2)",
    rows: [
      ["Float64 constrained", fixed(peakR, 10) + "x", "relative tolerance 2e-11", rel < 2e-11 ? "within tolerance" : "outside tolerance"],
      ["Exact value", "17 + 12 sqrt(2) = " + fixed(exact, 10) + "x", "exact", "paper proof + exact arithmetic"],
    ],
  };
}

function witnessTable(n) {
  return C.WITNESSES.map((w, j) => {
    const s = C.constrainedNormalized(w.degrees, n);
    const pct = s.score === null ? null : 100 * s.score;
    const cert = n === 40 ? (C.EXACT_CERTIFICATE.above[j] ? "> 19%" : "< 19%") : "n/a (certificate is for N = 40)";
    let verdict = "n/a";
    if (n === 40 && pct !== null) verdict = ((pct > 19) === C.EXACT_CERTIFICATE.above[j]) ? "matches certificate" : "differs";
    return [w.label + " (cos = " + w.cosText + ")", fixed(pct, 5) + "%", cert, verdict];
  });
}

function renderInspect() {
  const n = state.zoomDepth;
  const data = memo("zoom" + n, () => C.sweep(88, 95, 0.01, (t) => {
    const s = C.constrainedNormalized(t, n);
    return s.score === null ? null : 100 * s.score;
  }));
  const s = C.constrainedNormalized(state.zoomAngle, n);
  const pct = s.score === null ? null : 100 * s.score;
  tally([["Height", fmt(pct, 4) + "%"], ["Depth", n], ["Guide", "19%"], ["Angle", fmt(state.zoomAngle, 2) + " deg"]]);
  const zoomed = state.magnify;
  chart({
    data,
    ylo: zoomed ? 18.5 : 12, yhi: zoomed ? 19.5 : 24,
    xs: [88, 89, 90, 91, 92, 93, 94, 95],
    ys: (zoomed ? [18.5, 19, 19.5] : [12, 15, 18, 21, 24]).map((t) => [t, t + "%"]),
    marker: [state.zoomAngle, pct],
    ref: 19,
    label: "Normalized score near 90 degrees",
  });
  const wi = C.WITNESSES.findIndex((w) => Math.abs(w.degrees - state.zoomAngle) < 1e-9);
  info([
    (wi >= 0 ? "Witness " + "ABCD"[wi] + ": " : "") + "angle in degrees / height as percent of the main peak." + (zoomed ? " Zoomed to 18.5 - 19.5%." : ""),
    "Float64 plot values are compared with the 19% guide using a tolerance of 1e-9 percentage points; the strict inequalities are certified exactly.",
  ]);
  current = { stage: 4, stageName: "INSPECT", measurement: "normalized score at depth " + n + ", angle " + state.zoomAngle + " deg", value: pct, tolerance: "1e-9 percentage points versus the 19% guide (Float64)", path: "constrained exact-cycle Float64", details: { depth: n, degrees: state.zoomAngle, witness: wi >= 0 ? "ABCD"[wi] : null } };
  return { checkpoint: "Four-point N = 40 secondary-peak certificate (constrained Float64 vs exact certificate)", rows: witnessTable(n) };
}

function renderBailout() {
  const rows = C.witnessComparison(40);
  const sel = rows[state.witness];
  tally([
    ["Witness", sel.label],
    ["Free-run steps", sel.freeRun.steps + " / 40"],
    ["Free-run status", sel.freeRun.status],
    ["Exact |q|^2", C.EXACT_CERTIFICATE.radiusSquaredText],
  ]);
  chart(null);
  const host = $("gdInfo");
  clear(host);
  host.appendChild(el("p", null, "Four calculation paths, side by side. Normalized score at N = 40 as percent of the main peak. Bailout radius 4 (bailout when |q|^2 > 16)."));
  const wrap = el("div", { className: "gd-table-wrap" });
  wrap.appendChild(table(
    ["Witness", "cos(theta)", "1. Free-running Float64", "Free-run steps", "Free-run final drift", "Free-run max |q|", "2. Constrained exact-cycle Float64", "3. High-precision reference", "4. Exact Q(sqrt(2)) certificate"],
    rows.map((r) => [
      r.label,
      r.cosText,
      r.freeRun.normalizedPercent === null ? "UNRESOLVED" : fixed(r.freeRun.normalizedPercent, 5) + "%",
      r.freeRun.steps + " / 40" + (r.freeRun.escaped ? " (escaped)" : ""),
      fixed(r.freeRun.finalDrift, 6),
      fixed(r.freeRun.maxRadius, 6),
      fixed(r.constrainedCyclePercent, 5) + "%",
      fixed(r.highPrecisionPercent, 8) + "%",
      r.exactCertificate + " (minors " + r.exactSigns.join(", ") + ")",
    ]),
    "gd-table gd-paths"
  ));
  host.appendChild(wrap);
  host.appendChild(el("p", null, "Path 1 is computed live and depends on the JS engine and platform; it is an observation, not a fixture. Paths 3 and 4 are recorded results from work/investigations/entry-04 (entry04_check.py --svd and orbit_check.py)."));
  host.appendChild(el("p", null, "Exact check: all 4 witnesses keep |q|^2 = " + C.EXACT_CERTIFICATE.radiusSquaredText + " = " + fixed(C.EXACT_CERTIFICATE.radiusSquaredApprox, 6) + " < 16 through all 40 steps. The free-running Float64 orbit also completes 40 steps, but a nonzero final drift shows that a free-running orbit did not stay on the exact two-cycle. Free-run values vary between JS engines and platforms."));
  current = { stage: 5, stageName: "BAILOUT & DRIFT", measurement: "witness " + sel.label + " normalized score, four paths", value: sel.constrainedCyclePercent, tolerance: "constrained Float64 within 1e-9 percentage points of high-precision reference", path: "four paths reported separately", details: { witness: sel.label, freeRun: sel.freeRun, constrainedCyclePercent: sel.constrainedCyclePercent, highPrecisionPercent: sel.highPrecisionPercent, exactCertificate: sel.exactCertificate } };
  return {
    checkpoint: "Constrained exact-cycle Float64 versus high-precision reference and exact certificate",
    rows: rows.map((r) => {
      const diff = Math.abs(r.constrainedCyclePercent - r.highPrecisionPercent);
      const signOk = (r.constrainedCyclePercent > 19) === (r.exactCertificate === "> 19%");
      return [r.label, "constrained - reference = " + diff.toExponential(2) + " pct pts", "1e-9 pct pts", diff < 1e-9 && signOk ? "within tolerance, sign matches" : "check"];
    }).concat(rows.map((r) => [r.label + " free-run", r.freeRun.steps + " / 40 steps, drift " + fixed(r.freeRun.finalDrift, 4), "observation only", r.freeRun.status === "OK" ? "completed, not a fixture" : r.freeRun.status])),
  };
}

function renderExplore() {
  const n = state.researchDepth;
  const step = state.res;
  const data = memo("explore" + n + "-" + step, () => C.sweep(88, 95, step, (t) => {
    const s = C.constrainedNormalized(t, n);
    return s.score === null ? null : 100 * s.score;
  }));
  const peaks = C.localPeaks(data);
  const gridPeak = peaks.length ? peaks[peaks.length - 1] : null;
  const s = C.constrainedNormalized(state.researchAngle, n);
  const pct = s.score === null ? null : 100 * s.score;
  tally([["Height", fmt(pct, 4) + "%"], ["Depth", n], ["Grid", step + " deg"], ["Rightmost local peak", gridPeak ? gridPeak[0].toFixed(2) + " deg" : "none"]]);
  chart({
    data, ylo: 0, yhi: 28,
    xs: [88, 89, 90, 91, 92, 93, 94, 95],
    ys: [0, 7, 14, 21, 28].map((t) => [t, t + "%"]),
    marker: [state.researchAngle, pct],
    label: "Normalized score in the 88 to 95 degree window",
  });
  info([
    "Angle in degrees / height as percent of the main peak. Main peak at " + fmt(C.PEAK_DEGREES, 5) + " deg.",
    gridPeak ? "n * delta_theta = " + fmt(n * (C.PEAK_DEGREES - gridPeak[0]), 2) + " deg (grid estimate)." : "No sampled local peak in this window.",
    "Sampled local peaks: " + (peaks.length ? peaks.map((p) => p[0].toFixed(2) + " deg").join(", ") : "none") + ".",
  ]);
  current = { stage: 6, stageName: "EXPLORE", measurement: "rightmost sampled local peak at depth " + n + ", grid " + step + " deg", value: gridPeak ? gridPeak[0] : null, tolerance: "grid spacing " + step + " deg", path: "constrained exact-cycle Float64", details: { depth: n, grid: step, peaks: peaks.map((p) => p[0]), nDeltaTheta: gridPeak ? n * (C.PEAK_DEGREES - gridPeak[0]) : null, selectedDegrees: state.researchAngle, selectedPercent: pct } };
  return {
    checkpoint: "Open questions (intentionally unresolved)",
    rows: [
      ["Secondary-peak scaling", "how height changes with depth", "none", "unresolved"],
      ["n * delta_theta", "does it tend to a nonzero limit?", "none", "unresolved"],
      ["2-step spectrum", "structure of the two-step derivative", "none", "unresolved"],
    ],
  };
}

/* ---------- check panel ---------- */
function renderCheck(result) {
  const i = engine.index;
  const box = $("gdCheck");
  clear(box);
  box.appendChild(el("p", { className: "gd-pmc-label" }, "3. CHECK"));
  const done = engine.isChecked(i);
  const b = el("button", { type: "button", id: "gdCheckBtn", "aria-expanded": done ? "true" : "false" }, done ? "Hide checkpoint" : "Check the evidence");
  box.appendChild(b);
  if (done && result) {
    box.appendChild(el("p", { className: "gd-note" }, result.checkpoint));
    const wrap = el("div", { className: "gd-table-wrap" });
    wrap.appendChild(table(["Item", "Measured", "Tolerance / reference", "Result"], result.rows));
    box.appendChild(wrap);
  }
}

/* ---------- hints ---------- */
function renderHints() {
  const i = engine.index;
  const box = $("gdHints");
  clear(box);
  LESSON.stages[i].hints.forEach((text, k) => {
    const open = engine.hintOpen(i, k);
    const b = el("button", { type: "button", "data-hint": String(k), "aria-expanded": open ? "true" : "false", "aria-controls": "gdHint" + k }, HINT_LEVELS[k] + (open ? " [-]" : " [+]"));
    const p = el("p", { id: "gdHint" + k, className: "gd-hint-text" }, text);
    p.hidden = !open;
    box.appendChild(b);
    box.appendChild(p);
  });
}

/* ---------- notebook ---------- */
function renderNotebook() {
  $("gdSaved").textContent = notebook.size + " saved";
  const host = $("gdNotebookTable");
  clear(host);
  if (!notebook.size) {
    host.appendChild(el("p", { className: "gd-note" }, "No measurements recorded yet."));
    return;
  }
  host.appendChild(table(
    ["#", "Stage", "Measurement", "Value", "Tolerance", "Path"],
    notebook.entries.map((e) => [e.recordedAtIndex, pad2(e.stage) + " " + e.stageName, e.measurement, e.value === null ? "none" : fmt(e.value, 8), e.tolerance, e.path])
  ));
}

/* ---------- main render ---------- */
function renderStage(scroll) {
  const i = engine.index;
  const s = LESSON.stages[i];
  renderNav();
  $("gdStepId").textContent = "STEP " + pad2(i + 1) + " / 06";
  $("gdLabel").textContent = s.label;
  $("gdTitle").textContent = s.title;
  $("gdSummary").textContent = s.summary;
  $("gdTask").textContent = s.task;
  $("gdMethod").textContent = s.method;
  $("gdStage").id = "gdStage";
  $("gdStage").setAttribute("data-stage-hash", s.hash);
  renderPredict();
  renderControls();
  const renderers = [renderProbe, renderExplain, renderOrbit, renderInspect, renderBailout, renderExplore];
  const result = renderers[i]();
  renderCheck(result);
  renderHints();
  $("gdBack").disabled = i === 0;
  $("gdNext").disabled = i === LESSON.stages.length - 1;
  $("gdNext").textContent = i < LESSON.stages.length - 1 ? "Next: " + LESSON.stages[i + 1].nav : "Last stage";
  if (scroll) window.scrollTo(0, 0);
}

/* ---------- events ---------- */
$("gdNav").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-stage]");
  if (b) engine.go(Number(b.getAttribute("data-stage")));
});
$("gdBack").addEventListener("click", () => engine.prev());
$("gdNext").addEventListener("click", () => engine.next());
$("gdReset").addEventListener("click", () => {
  Object.assign(state, { depth: 5, which: 2, delta: 0, angle: 90, zoomDepth: 40, zoomAngle: 90, witness: 0, researchDepth: 40, researchAngle: 90, res: 0.05, magnify: false });
  engine.resetAll();
  engine.go(0);
});
$("gdPredict").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-predict]");
  if (!b) return;
  engine.setPrediction(engine.index, Number(b.getAttribute("data-predict")));
  renderPredict();
});
$("gdCheck").addEventListener("click", (e) => {
  if (!e.target.closest("#gdCheckBtn")) return;
  engine.toggleChecked(engine.index);
  renderStage(false);
});
$("gdHints").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-hint]");
  if (!b) return;
  engine.toggleHint(engine.index, Number(b.getAttribute("data-hint")));
  renderHints();
});
$("gdControls").addEventListener("input", (e) => {
  if (e.target.type !== "range") return;
  const v = Number(e.target.value);
  const id = e.target.id;
  if (id === "gdOffset") state.delta = Number(v.toFixed(6));
  if (id === "gdAngle") state.angle = v;
  if (id === "gdZoomAngle") state.zoomAngle = v;
  if (id === "gdResearchAngle") state.researchAngle = v;
  renderStage(false);
  const again = $(id);
  if (again) again.focus({ preventScroll: true });
});
$("gdControls").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.id === "gdZero") state.delta = 0;
  else if (b.id === "gdSnap") state.angle = C.PEAK_DEGREES;
  else if (b.id === "gdMagnify") state.magnify = !state.magnify;
  else if (b.id === "gdFindPeak") {
    if (current && current.details && current.details.peaks && current.details.peaks.length) state.researchAngle = current.details.peaks[current.details.peaks.length - 1];
  } else if (b.hasAttribute("data-key")) {
    const k = b.getAttribute("data-key");
    const v = Number(b.getAttribute("data-val"));
    if (k === "depth") state.depth = v;
    if (k === "which") { state.which = v; state.delta = 0; }
    if (k === "zoom") state.zoomDepth = v;
    if (k === "witness") {
      state.witness = v;
      if (engine.index === 3) state.zoomAngle = C.WITNESSES[v].degrees;
    }
    if (k === "research") state.researchDepth = v;
    if (k === "res") state.res = v;
  } else return;
  renderStage(false);
});
$("gdRecord").addEventListener("click", () => {
  if (current) notebook.add(structuredClone(current));
  renderNotebook();
});
$("gdNotes").addEventListener("input", (e) => notebook.setNotes(e.target.value));
function exportRecord() {
  notebook.setNotes($("gdNotes").value);
  return notebook.toRecord();
}
$("gdExportJson").addEventListener("click", () => {
  const rec = exportRecord();
  downloadText("inv-04-002-notebook.json", JSON.stringify(JSON.parse(canonicalJson(rec)), null, 2) + "\n", "application/json");
});
$("gdExportCsv").addEventListener("click", () => {
  downloadText("inv-04-002-notebook.csv", notebookToCsv(exportRecord()), "text/csv");
});
$("gdClearNotebook").addEventListener("click", () => {
  notebook.clear();
  renderNotebook();
});
window.addEventListener("resize", () => renderStage(false));

renderEvidence();
renderNotebook();
engine.mount();

window.__entry04Lesson = { engine, notebook, state, calc: C };
