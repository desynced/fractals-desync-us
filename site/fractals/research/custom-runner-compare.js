/* v2.6.0 Custom Recipe Runner comparison, takeaway, and chart export for /research.
 * - Side-by-side Compare Two Recipes mode driven by #recipeDiffSection&recipeA=...&recipeB=...
 *   (with legacy ?recipeA=&recipeB= read compatibility). Runs synchronously in-page
 *   (separate from the single-run Web Worker timeout contract).
 * - Dynamic "Explain What Just Happened" takeaway after each run, adapted to
 *   the active ?level= (intuitive | practitioner | research), reporting Entry 04
 *   incomplete trajectories honestly without turning an empty eligible set into 100%.
 * - Per-kernel chart specification (y-variable, unit, valid-row mask, limitations)
 *   for 1-click SVG / PNG export. Clean and unwatermarked unless receipt stamp is checked.
 * Safe DOM construction only (createElement, textContent, replaceChildren).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import {
  runCustomRecipe, decodeRecipeFromUrlParam, encodeRecipeToUrlParam, CUSTOM_KERNELS, MG_HERMITE_METHOD_ID,
} from "./custom-runner-core.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const LEVELS = ["intuitive", "practitioner", "research"];

function el(tag, attrs, text) {
  const n = document.createElement(tag);
  if (attrs) for (const k of Object.keys(attrs)) n.setAttribute(k === "className" ? "class" : k, attrs[k]);
  if (text !== undefined) n.textContent = text;
  return n;
}
function svgEl(tag, attrs, text) {
  const n = document.createElementNS(SVG_NS, tag);
  if (attrs) for (const k of Object.keys(attrs)) n.setAttribute(k, String(attrs[k]));
  if (text !== undefined) n.textContent = text;
  return n;
}

export function activeLevel() {
  try {
    const q = String(new URLSearchParams(location.search).get("level") || "").toLowerCase();
    if (LEVELS.indexOf(q) >= 0) return q;
    const d = String(document.documentElement.getAttribute("data-level") || "").toLowerCase();
    if (LEVELS.indexOf(d) >= 0 && document.documentElement.hasAttribute("data-level")) return d;
  } catch (_) {}
  return "practitioner";
}

function fmt(v) {
  if (v === null || v === undefined) return "-";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return "non-finite";
    if (v !== 0 && (Math.abs(v) < 1e-4 || Math.abs(v) >= 1e7)) return v.toExponential(3);
    return String(Math.round(v * 1e6) / 1e6);
  }
  if (typeof v === "boolean") return v ? "yes" : "no";
  return String(v);
}
function signed(v) {
  const s = fmt(v);
  return v > 0 ? "+" + s : s;
}

/* Headline metric per kernel: [summary key, plain name, direction]. */
export const HEADLINE = Object.freeze({
  "entry-01": ["bounded", "bounded samples", "higher"],
  "entry-02": ["bounded", "bounded samples", "higher"],
  "entry-03": ["trapped", "trapped samples", "higher"],
  "entry-04": ["boundHolds", "samples where the requested-depth bound holds", "higher"],
  "entry-05": ["maxDescartesRelResid", "max Descartes residual", "lower"],
  "entry-06": ["inFundamentalDomain", "samples in Picard fundamental domain", "higher"],
  "entry-07": ["roundingFailures", "rounding failures", "lower"],
  "entry-08": ["maxSpan", "max oscillation span", "neutral"],
  "entry-09": ["meanDistinct", "mean distinct vertices visited", "higher"],
  "entry-10": ["maxInvariantDrift", "max invariant drift", "lower"],
  "entry-11": ["recovered", "recovered samples (Recovery)", "higher"],
  "entry-12": ["consistent", "consistent samples", "higher"],
  "entry-13": ["splitEvents", "split events", "neutral"],
  "entry-14": ["maxOilResid", "max Oil residual", "lower"],
});

/* Medium #9: Per-kernel chart specification (y-variable, unit, valid-row mask, limitations). */
export const ENTRY08_HERMITE_CHART_SPEC = Object.freeze({
  key: "span",
  label: "Oscillation span (maxX - minX, common grid)",
  unit: "amplitude",
  validRow: (r) => typeof r.span === "number" && Number.isFinite(r.span),
  limitation: "Cubic Hermite delayed midpoint (MG-HERMITE-08-v2) with fixed lag D = (tau - 1) * 0.025 and constant prehistory x(t)=x0 for t<=0. No global error certificate.",
});

export function getChartSpec(kernel, methodId) {
  if (kernel === "entry-08" && methodId === MG_HERMITE_METHOD_ID) return ENTRY08_HERMITE_CHART_SPEC;
  return KERNEL_CHART_SPEC[kernel] || null;
}

export function computeEntry08PairedDiscrepancy(runA, runB) {
  if (!runA || !runB || !runA.ok || !runB.ok) return { paired: false, reason: "Both runs must succeed." };
  const a = runA.result, b = runB.result;
  if (a.kernel !== "entry-08" || b.kernel !== "entry-08") return { paired: false, reason: "Paired discrepancy applies to Entry 08 runs only." };
  const pa = a.params || {}, pb = b.params || {};
  for (const k of ["beta", "gamma", "tau", "steps", "samples", "seed"]) {
    if (pa[k] !== pb[k]) return { paired: false, reason: "Incompatible base parameter " + k + " (" + pa[k] + " vs " + pb[k] + ")." };
  }
  const ra = Array.isArray(a.rows) ? a.rows : [];
  const rb = Array.isArray(b.rows) ? b.rows : [];
  if (ra.length !== rb.length || ra.length === 0) return { paired: false, reason: "Row counts do not match." };
  const deltas = [];
  let maxAbs = 0;
  for (let i = 0; i < ra.length; i++) {
    if (ra[i].sample !== rb[i].sample || ra[i].x0 !== rb[i].x0) {
      return { paired: false, reason: "Sample alignment mismatch at index " + i + "." };
    }
    const d = rb[i].finalX - ra[i].finalX;
    const ad = Math.abs(d);
    if (ad > maxAbs) maxAbs = ad;
    deltas.push({ sample: ra[i].sample, x0: ra[i].x0, finalXA: ra[i].finalX, finalXB: rb[i].finalX, discrepancy: d });
  }
  return {
    paired: true,
    label: "Discrepancy finalX(B) - finalX(A) (not an accuracy bound)",
    methodA: a.methodId || "MG-FROZEN-08-v1",
    methodB: b.methodId || "MG-FROZEN-08-v1",
    count: deltas.length,
    maxAbsDiscrepancy: Number(maxAbs.toPrecision(12)),
    deltas,
  };
}

export const KERNEL_CHART_SPEC = Object.freeze({
  "entry-01": Object.freeze({ key: "finalNorm", label: "Final Euclidean norm", unit: "norm", validRow: (r) => typeof r.finalNorm === "number" && Number.isFinite(r.finalNorm), limitation: "Companion 3D inversion norm; not frozen EXP-01-001." }),
  "entry-02": Object.freeze({ key: "lyapEstimate", label: "Finite-time Lyapunov estimate", unit: "nats/step", validRow: (r) => !r.escaped && typeof r.lyapEstimate === "number" && Number.isFinite(r.lyapEstimate), limitation: "Real Henon companion map; escaped orbits excluded from finite-time Lyapunov bars." }),
  "entry-03": Object.freeze({ key: "logDr", label: "Log running derivative", unit: "log(|dr|)", validRow: (r) => typeof r.logDr === "number" && Number.isFinite(r.logDr), limitation: "Companion Mandelbox fold derivative." }),
  "entry-04": Object.freeze({ key: "ratioRn", label: "Stretch ratio R_n = d_n / ||J_n||_2", unit: "ratio", validRow: (r) => !!r.completeAtRequestedDepth && typeof r.ratioRn === "number" && Number.isFinite(r.ratioRn), fallbackKey: "steps", fallbackLabel: "Completed prefix depth (interrupted)", fallbackUnit: "steps", limitation: "Only trajectories complete and SVD-resolved at requested depth are plotted for R_n." }),
  "entry-05": Object.freeze({ key: "descartesRelResid", label: "Descartes relative residual", unit: "rel. residual", validRow: (r) => typeof r.descartesRelResid === "number" && Number.isFinite(r.descartesRelResid), limitation: "Float64 curvature-flip residual." }),
  "entry-06": Object.freeze({ key: "folds", label: "Inversion folds", unit: "folds", validRow: (r) => typeof r.folds === "number" && Number.isFinite(r.folds), limitation: "Fold count stops at steps cap; see iterationExhausted in table." }),
  "entry-07": Object.freeze({ key: "roundingOk", label: "Coordinate rounding recovery", unit: "1=ok, 0=fail", validRow: (r) => typeof r.roundingOk === "boolean", limitation: "2D toy lattice companion; compare with babaiOk in table." }),
  "entry-08": Object.freeze({ key: "span", label: "Oscillation span (maxX - minX)", unit: "amplitude", validRow: (r) => typeof r.span === "number" && Number.isFinite(r.span), limitation: "Frozen-delay RK4 substep approximation with lag (tau - 1) * dt." }),
  "entry-09": Object.freeze({ key: "distinctVisited", label: "Distinct vertices visited", unit: "vertices", validRow: (r) => typeof r.distinctVisited === "number" && Number.isFinite(r.distinctVisited), limitation: "Modular affine-graph walk mod p (not a supersingular isogeny graph)." }),
  "entry-10": Object.freeze({ key: "maxInvariantDrift", label: "Max Fricke invariant drift", unit: "|I_k - I_0|", validRow: (r) => typeof r.maxInvariantDrift === "number" && Number.isFinite(r.maxInvariantDrift), limitation: "Float64 drift over non-overflowing steps." }),
  "entry-11": Object.freeze({ key: "recovered", label: "Syndrome bit-flip recovery", unit: "1=ok, 0=fail", validRow: (r) => typeof r.recovered === "boolean", limitation: "Toy GF(2) bit-flipping companion." }),
  "entry-12": Object.freeze({ key: "consistent", label: "Low-degree folding consistency", unit: "1=ok, 0=fail", validRow: (r) => typeof r.consistent === "boolean", limitation: "Toy FRI proximity companion." }),
  "entry-13": Object.freeze({ key: "finalDelta", label: "Final splitting proxy delta", unit: "delta", validRow: (r) => typeof r.finalDelta === "number" && Number.isFinite(r.finalDelta), limitation: "Toy contraction proxy; not frozen EXP-13-001 Richelot formulas." }),
  "entry-14": Object.freeze({ key: "oilVanishingResid", label: "Oil-subspace vanishing residual", unit: "|Q(0, o)|", validRow: (r) => typeof r.oilVanishingResid === "number" && Number.isFinite(r.oilVanishingResid), limitation: "Integer quadratic-form companion." }),
});

/* Named deltas requested for the diff view, mapped to summary keys. */
const NAMED_DELTAS = [
  ["recovered", "Delta Recovery"],
  ["bounded", "Delta Bounded"],
  ["maxDescartesRelResid", "Delta Max Residual"],
  ["maxOilResid", "Delta Max Residual"],
  ["maxInvariantDrift", "Delta Max Residual"],
  ["maxSpan", "Delta Max Span"],
  ["ratioRn", "Delta Stretch Ratio"],
];

function stretchRatio(run) {
  const rows = run && run.result && Array.isArray(run.result.rows) ? run.result.rows : [];
  let mx = null;
  for (const r of rows) {
    if (r.completeAtRequestedDepth === false) continue;
    if (typeof r.ratioRn === "number" && Number.isFinite(r.ratioRn)) mx = mx === null ? r.ratioRn : Math.max(mx, r.ratioRn);
  }
  return mx;
}

export function numericSummary(run) {
  const out = {};
  const s = run && run.result && run.result.summary ? run.result.summary : {};
  for (const k of Object.keys(s)) if (typeof s[k] === "number" && Number.isFinite(s[k])) out[k] = s[k];
  const st = stretchRatio(run);
  if (st !== null && out.ratioRn === undefined) out.ratioRn = st;
  return out;
}

export function diffRuns(runA, runB) {
  const a = numericSummary(runA);
  const b = numericSummary(runB);
  const rows = [];
  const seen = {};
  for (const [key, name] of NAMED_DELTAS) {
    if (typeof a[key] === "number" && typeof b[key] === "number") {
      rows.push({ key, name, a: a[key], b: b[key], delta: b[key] - a[key] });
      seen[key] = 1;
    }
  }
  for (const key of Object.keys(a)) {
    if (seen[key] || typeof b[key] !== "number") continue;
    rows.push({ key, name: "Delta " + key, a: a[key], b: b[key], delta: b[key] - a[key] });
  }
  return rows;
}

/* One-sentence takeaway from the actual numeric output. */
export function buildTakeaway(run, level) {
  if (!run || !run.ok || !run.result) return "";
  const k = run.result.kernel;
  const s = run.result.summary || {};
  const lvl = LEVELS.indexOf(level) >= 0 ? level : "practitioner";

  /* High #3: Entry 04 must separate worker completion, requested-depth
   * completion, and prefix diagnostics; never report an empty eligible set
   * as a successful bound check. */
  if (k === "entry-04") {
    const total = typeof s.samples === "number" ? s.samples : 0;
    const comp = typeof s.completedSamples === "number" ? s.completedSamples : 0;
    const req = typeof s.requestedSteps === "number" ? s.requestedSteps : (run.result.params ? run.result.params.steps : 0);
    const bh = s.boundHolds;
    const pref = typeof s.prefixBoundHolds === "number" ? s.prefixBoundHolds : 0;
    const maxD = typeof s.maxCompletedSteps === "number" ? s.maxCompletedSteps : 0;
    if (comp === 0) {
      if (lvl === "research") {
        return "Entry 04 (entry-04) " + run.receipt.recipeId + ": 0 of " + total + " completed at " + req + " requested steps; no evaluable " + req + "-step bound (prefix diagnostic: maxCompletedSteps=" + maxD + ", prefixBoundHolds=" + pref + "); resultHash " + run.receipt.resultHash.slice(0, 16) + ".";
      }
      return "Entry 04 completed 0 of " + total + " trajectories at " + req + " requested steps, so no " + req + "-step bound is evaluable (separate prefix diagnostic: max completed depth " + maxD + " steps, prefix bound held on " + pref + " of " + total + ").";
    }
    if (lvl === "intuitive") {
      return "Entry 04 finished " + comp + " of " + total + " trajectories at " + req + " steps; the sandwich bound held on " + bh + " of " + comp + " completed trajectories" + (comp < total ? " (" + (total - comp) + " incomplete excluded from primary count)." : ".");
    }
    if (lvl === "research") {
      const parts = Object.keys(s).map((x) => x + "=" + fmt(s[x]));
      return "Entry 04 (entry-04) " + run.receipt.recipeId + ": " + parts.join(", ") + "; resultHash " + run.receipt.resultHash.slice(0, 16) + " (SHA-256 over canonical sorted-key JSON).";
    }
    return "Entry 04 run " + run.receipt.recipeId + ": " + comp + " of " + total + " completed at " + req + " steps; boundHolds = " + bh + " of " + comp + (comp < total ? " (" + (total - comp) + " incomplete; prefixBoundHolds = " + pref + ")" : "") + ".";
  }

  const h = HEADLINE[k] || [];
  const key = h[0];
  const name = h[1] || key;
  const val = key ? s[key] : undefined;
  const n = typeof s.samples === "number" ? s.samples : null;
  const entry = CUSTOM_KERNELS[k] ? CUSTOM_KERNELS[k].entry : k;
  const ofN = n !== null && typeof val === "number" && /samples|bounded|trapped|holds|recovered|consistent|failures|events|domain/.test(name) ? fmt(val) + " of " + n : fmt(val);
  if (lvl === "intuitive") {
    if (h[2] === "lower") return "Entry " + entry + " finished with " + name + " " + fmt(val) + ": the closer that number is to zero, the better the rule held up.";
    if (h[2] === "higher") return "Entry " + entry + " finished with " + name + " at " + ofN + ": more means the rule worked more often on this run.";
    return "Entry " + entry + " finished with " + name + " at " + fmt(val) + " across " + (n === null ? "its" : n) + " samples.";
  }
  if (lvl === "research") {
    const parts = Object.keys(s).map((x) => x + "=" + fmt(s[x]));
    return "Entry " + entry + " (" + k + ") " + run.receipt.recipeId + ": " + parts.join(", ") + "; resultHash " + run.receipt.resultHash.slice(0, 16) + " (SHA-256 over canonical sorted-key JSON).";
  }
  return "Entry " + entry + " run " + run.receipt.recipeId + ": " + name + " = " + ofN + (n !== null && ofN.indexOf(" of ") < 0 ? " over " + n + " samples" : "") + ".";
}

/* Medium #9: Per-kernel chart series with unit, valid-row mask, and honest
 * handling of interrupted trajectories. */
export function chartSeries(run) {
  const rows = run && run.result && Array.isArray(run.result.rows) ? run.result.rows : [];
  if (!rows.length) return { key: "", label: "", unit: "", values: [], validCount: 0, totalCount: 0, interruptedCount: 0, limitation: "" };
  const kernel = run.result.kernel;
  const spec = getChartSpec(kernel, run && run.result ? run.result.methodId : null);
  if (spec) {
    const values = [];
    let interruptedCount = 0;
    for (const r of rows) {
      if (spec.validRow(r)) {
        const raw = r[spec.key];
        values.push(typeof raw === "boolean" ? (raw ? 1 : 0) : raw);
      } else {
        interruptedCount++;
      }
    }
    if (!values.length && spec.fallbackKey) {
      const fbVals = rows.map((r) => r[spec.fallbackKey]).filter((v) => typeof v === "number" && Number.isFinite(v));
      return {
        key: spec.fallbackKey,
        label: spec.fallbackLabel || spec.fallbackKey,
        unit: spec.fallbackUnit || "",
        values: fbVals,
        validCount: 0,
        totalCount: rows.length,
        interruptedCount: rows.length,
        limitation: spec.limitation + " Showing completed prefix depth because 0 rows completed at requested depth.",
      };
    }
    return {
      key: spec.key,
      label: spec.label,
      unit: spec.unit,
      values,
      validCount: values.length,
      totalCount: rows.length,
      interruptedCount,
      limitation: spec.limitation,
    };
  }
  const keys = Object.keys(rows[0]).filter((c) => c !== "sample");
  for (const c of keys) {
    const vals = rows.map((r) => r[c]);
    if (vals.every((v) => typeof v === "number" && Number.isFinite(v))) return { key: c, label: c, unit: "", values: vals, validCount: vals.length, totalCount: rows.length, interruptedCount: 0, limitation: "" };
    if (vals.every((v) => typeof v === "boolean")) return { key: c, label: c, unit: "0/1", values: vals.map((v) => (v ? 1 : 0)), validCount: vals.length, totalCount: rows.length, interruptedCount: 0, limitation: "" };
  }
  return { key: "", label: "", unit: "", values: [], validCount: 0, totalCount: rows.length, interruptedCount: rows.length, limitation: "" };
}

export function buildChartSvg(run, opts) {
  const o = opts || {};
  const W = 720;
  const stamp = !!o.stamp;
  const H = 420 + (stamp ? 36 : 0);
  const svg = svgEl("svg", { xmlns: SVG_NS, width: W, height: H, viewBox: "0 0 " + W + " " + H, role: "img" });
  svg.appendChild(svgEl("rect", { x: 0, y: 0, width: W, height: H, fill: "#ffffff" }));
  const series = chartSeries(run);
  const title = "Custom Recipe Runner: " + run.receipt.recipeId + (series.label ? " - " + series.label + (series.unit ? " [" + series.unit + "]" : "") : "");
  svg.appendChild(svgEl("title", {}, title));
  const heading = "Custom Recipe Runner: " + run.receipt.recipeId;
  svg.appendChild(svgEl("text", { x: 24, y: 20, "font-family": "monospace", "font-size": 13, fill: "#111111" }, heading));
  if (series.label) {
    const metric = series.label + (series.unit ? " [" + series.unit + "]" : "");
    svg.appendChild(svgEl("text", { x: 24, y: 41, "font-family": "monospace", "font-size": 14, fill: "#111111" }, metric));
  }
  const L = 90, R = W - 24, T = 58, B = 350;
  svg.appendChild(svgEl("line", { x1: L, y1: T, x2: L, y2: B, stroke: "#333333" }));
  svg.appendChild(svgEl("line", { x1: L, y1: B, x2: R, y2: B, stroke: "#333333" }));
  const vals = series.values;
  if (vals.length) {
    let lo = Math.min(0, ...vals);
    let hi = Math.max(0, ...vals);
    if (hi === lo) hi = lo + 1;
    const bw = (R - L) / vals.length;
    const barFill = series.validCount === 0 && series.interruptedCount > 0 ? "#b36b2f" : "#2f5fb3";
    vals.forEach((v, i) => {
      const y = B - ((v - lo) / (hi - lo)) * (B - T);
      const y0 = B - ((0 - lo) / (hi - lo)) * (B - T);
      svg.appendChild(svgEl("rect", { x: L + i * bw + bw * 0.15, y: Math.min(y, y0), width: Math.max(1, bw * 0.7), height: Math.max(0.5, Math.abs(y0 - y)), fill: barFill }));
    });
    svg.appendChild(svgEl("text", { x: L - 6, y: T + 4, "text-anchor": "end", "font-family": "monospace", "font-size": 11, fill: "#333333" }, fmt(hi)));
    svg.appendChild(svgEl("text", { x: L - 6, y: B, "text-anchor": "end", "font-family": "monospace", "font-size": 11, fill: "#333333" }, fmt(lo)));
    const xLabel = series.interruptedCount > 0
      ? "plotted " + vals.length + " of " + series.totalCount + " samples (" + series.interruptedCount + " incomplete/excluded)"
      : "sample 1 to " + vals.length;
    svg.appendChild(svgEl("text", { x: (L + R) / 2, y: B + 20, "text-anchor": "middle", "font-family": "monospace", "font-size": 11, fill: "#333333" }, xLabel));
  } else {
    svg.appendChild(svgEl("text", { x: (L + R) / 2, y: (T + B) / 2, "text-anchor": "middle", "font-family": "monospace", "font-size": 13, fill: "#666666" }, "No valid rows to plot (" + series.interruptedCount + " of " + series.totalCount + " incomplete/excluded)."));
  }
  if (series.limitation) {
    svg.appendChild(svgEl("text", { x: 24, y: B + 44, "font-family": "monospace", "font-size": 10, fill: "#555555" }, "Note: " + series.limitation.slice(0, 110)));
  }
  if (stamp) {
    svg.appendChild(svgEl("line", { x1: 24, y1: 420, x2: W - 24, y2: 420, stroke: "#999999" }));
    svg.appendChild(svgEl("text", { x: 24, y: 444, "font-family": "monospace", "font-size": 12, fill: "#333333" },
      run.receipt.recipeId + " | resultHash " + run.receipt.resultHash.slice(0, 16) + " | fractals.desync.us"));
  }
  return svg;
}

function svgText(svg) {
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(svg) + "\n";
}

function downloadBlob(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function copyText(text, note) {
  const done = (m) => { if (note) note.textContent = m; };
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    navigator.clipboard.writeText(text).then(() => done("Copied!"), () => done("Copy failed; link: " + text));
  } else done("Link: " + text);
}

function exportControls(getRun, idPrefix) {
  const wrap = el("div", { className: "custom-export", id: idPrefix + "Export" });
  const btns = el("div", { className: "custom-buttons" });
  const svgBtn = el("button", { type: "button", id: idPrefix + "ExportSvgBtn", disabled: "" }, "[ export svg ]");
  const pngBtn = el("button", { type: "button", id: idPrefix + "ExportPngBtn", disabled: "" }, "[ export png ]");
  btns.appendChild(svgBtn);
  btns.appendChild(pngBtn);
  const lab = el("label", { className: "custom-stamp-opt" });
  const cb = el("input", { type: "checkbox", id: idPrefix + "StampOpt" });
  lab.appendChild(cb);
  lab.appendChild(document.createTextNode(" Include receipt stamp in bottom margin"));
  const status = el("p", { className: "research-note", id: idPrefix + "ExportStatus", role: "status" }, "Exports are clean and unwatermarked unless the receipt stamp is checked.");
  wrap.appendChild(btns);
  wrap.appendChild(lab);
  wrap.appendChild(status);
  svgBtn.addEventListener("click", () => {
    const run = getRun();
    if (!run) return;
    const svg = buildChartSvg(run, { stamp: cb.checked });
    downloadBlob(run.receipt.recipeId + "-chart.svg", new Blob([svgText(svg)], { type: "image/svg+xml" }));
    status.textContent = "Exported SVG" + (cb.checked ? " with receipt stamp." : " (clean, no stamp).");
  });
  pngBtn.addEventListener("click", () => {
    const run = getRun();
    if (!run) return;
    const svg = buildChartSvg(run, { stamp: cb.checked });
    const text = svgText(svg);
    const url = URL.createObjectURL(new Blob([text], { type: "image/svg+xml" }));
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = Number(svg.getAttribute("width")) * 2;
      c.height = Number(svg.getAttribute("height")) * 2;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((blob) => {
        if (blob) downloadBlob(run.receipt.recipeId + "-chart.png", blob);
        status.textContent = "Exported PNG" + (cb.checked ? " with receipt stamp." : " (clean, no stamp).");
      }, "image/png");
    };
    img.onerror = () => { URL.revokeObjectURL(url); status.textContent = "PNG export failed."; };
    img.src = url;
  });
  return { wrap, enable(on) { svgBtn.disabled = !on; pngBtn.disabled = !on; }, stampBox: cb };
}

let lastSingleRun = null;
let singleExport = null;
let takeawayEl = null;

function refreshTakeaway() {
  if (!takeawayEl) return;
  if (!lastSingleRun) { takeawayEl.textContent = ""; takeawayEl.hidden = true; return; }
  const lvl = activeLevel();
  takeawayEl.textContent = "Explain what just happened (" + lvl + "): " + buildTakeaway(lastSingleRun, lvl);
  takeawayEl.setAttribute("data-level-shown", lvl);
  takeawayEl.hidden = false;
}

function onSingleRun(ev) {
  lastSingleRun = ev.detail && ev.detail.run ? ev.detail.run : null;
  refreshTakeaway();
  if (singleExport) singleExport.enable(!!lastSingleRun);
}

function onDraftDirty() {
  if (singleExport) singleExport.enable(false);
  if (takeawayEl && lastSingleRun) {
    takeawayEl.textContent = "Previous takeaway (" + lastSingleRun.runId + ") is stale after draft edit. Run again to refresh.";
  }
}

function summaryTable(run, captionText) {
  const table = el("table", { className: "custom-diff-table" });
  table.appendChild(el("caption", {}, captionText));
  const tb = el("tbody");
  const add = (k, v) => { const tr = el("tr"); tr.appendChild(el("th", { scope: "row" }, k)); tr.appendChild(el("td", {}, v)); tb.appendChild(tr); };
  add("kernel", run.result.kernel);
  add("label", run.result.label || "-");
  add("recipeId", run.receipt.recipeId);
  add("resultHash", run.receipt.resultHash.slice(0, 16));
  const s = run.result.summary || {};
  for (const k of Object.keys(s)) add(k, fmt(s[k]));
  table.appendChild(tb);
  return table;
}

function extractParam(name) {
  const rawHash = (location.hash || "").replace(/^#/, "");
  if (rawHash) {
    for (const part of rawHash.split("&")) {
      const eq = part.indexOf("=");
      if (eq > 0 && part.slice(0, eq) === name) {
        try { return decodeURIComponent(part.slice(eq + 1)); } catch (_) { return part.slice(eq + 1); }
      }
    }
  }
  const q = new URLSearchParams(location.search).get(name);
  return q !== null && q !== "" ? q : null;
}

/* Medium #8: put recipeA & recipeB in #hash fragment so they never hit HTTP GET or SW cache. */
function buildDiffUrl(a, b) {
  return location.origin + location.pathname + "#recipeDiffSection&recipeA=" + encodeURIComponent(a) + "&recipeB=" + encodeURIComponent(b);
}

function mountDiff() {
  const host = document.getElementById("recipeDiffSection");
  if (!host) return;
  const pa = extractParam("recipeA");
  const pb = extractParam("recipeB");
  const body = document.getElementById("recipeDiffBody");
  const status = document.getElementById("recipeDiffStatus");
  if (body) body.replaceChildren();
  if (pa === null && pb === null) {
    if (status) status.textContent = "Add #recipeDiffSection&recipeA=...&recipeB=... (or legacy ?recipeA=...&recipeB=...) to the /research URL to compare two recipes side by side. Runs synchronously in-page (separate from the single-run Web Worker timeout).";
    host.setAttribute("data-diff-status", "IDLE");
    return;
  }
  if (!pa || !pb) {
    if (status) status.textContent = "Compare Two Recipes needs both recipeA and recipeB.";
    host.setAttribute("data-diff-status", "INVALID");
    return;
  }
  const va = decodeRecipeFromUrlParam(pa);
  const vb = decodeRecipeFromUrlParam(pb);
  if (!va.ok || !vb.ok) {
    const errs = [];
    if (!va.ok) errs.push("recipeA: " + va.errors.join("; "));
    if (!vb.ok) errs.push("recipeB: " + vb.errors.join("; "));
    if (status) status.textContent = "Compare Two Recipes rejected: " + errs.join(" | ");
    host.setAttribute("data-diff-status", "INVALID");
    return;
  }
  const ra = runCustomRecipe(va.recipe);
  const rb = runCustomRecipe(vb.recipe);
  if (!ra.ok || !rb.ok) {
    if (status) status.textContent = "Compare Two Recipes could not run one of the recipes.";
    return;
  }
  host.setAttribute("data-diff-status", "OK");
  host.setAttribute("data-diff-a", ra.receipt.resultHash);
  host.setAttribute("data-diff-b", rb.receipt.resultHash);
  const sameKernel = ra.result.kernel === rb.result.kernel;
  if (status) status.textContent = "Compared " + ra.receipt.recipeId + " (A) with " + rb.receipt.recipeId + " (B). Deltas are B minus A." + (sameKernel ? "" : " Warning: kernels differ, so compare shared fields cautiously.");
  const grid = el("div", { className: "custom-diff-grid" });
  const colA = el("div", { className: "custom-diff-col", "data-diff-col": "A" });
  colA.appendChild(el("h3", {}, "Recipe A"));
  colA.appendChild(summaryTable(ra, "Recipe A summary"));
  const colB = el("div", { className: "custom-diff-col", "data-diff-col": "B" });
  colB.appendChild(el("h3", {}, "Recipe B"));
  colB.appendChild(summaryTable(rb, "Recipe B summary"));
  grid.appendChild(colA);
  grid.appendChild(colB);
  body.appendChild(grid);
  const rows = diffRuns(ra, rb);
  const dt = el("table", { className: "custom-diff-table", id: "recipeDiffDeltas" });
  dt.appendChild(el("caption", {}, sameKernel ? "Deltas (B minus A)" : "Deltas (B minus A); kernels differ, so only shared numeric fields are compared"));
  const thead = el("thead");
  const hr = el("tr");
  for (const h of ["Delta", "A", "B", "B - A"]) { const th = el("th", { scope: "col" }, h); hr.appendChild(th); }
  thead.appendChild(hr);
  dt.appendChild(thead);
  const tb = el("tbody");
  for (const r of rows) {
    const tr = el("tr");
    tr.setAttribute("data-delta-key", r.key);
    tr.appendChild(el("th", { scope: "row" }, r.name));
    tr.appendChild(el("td", {}, fmt(r.a)));
    tr.appendChild(el("td", {}, fmt(r.b)));
    tr.appendChild(el("td", {}, signed(r.delta)));
    tb.appendChild(tr);
  }
  if (!rows.length) {
    const tr = el("tr");
    const td = el("td", { colspan: "4" }, "No shared numeric summary fields.");
    tr.appendChild(td);
    tb.appendChild(tr);
  }
  dt.appendChild(tb);
  body.appendChild(dt);
  if (ra.result.kernel === "entry-08" && rb.result.kernel === "entry-08") {
    const pd = computeEntry08PairedDiscrepancy(ra, rb);
    const box = el("div", { className: "research-note custom-paired-discrepancy", id: "entry08PairedDiscrepancy" });
    if (pd.paired) {
      box.textContent = "Entry 08 paired discrepancy (" + pd.methodB + " minus " + pd.methodA + ", " + pd.count +
        " paired samples, same base params and seed): max |finalX(B) - finalX(A)| = " + fmt(pd.maxAbsDiscrepancy) +
        ". Reported as method discrepancy, not an accuracy certificate.";
    } else {
      box.textContent = "Entry 08 paired discrepancy disabled: " + pd.reason;
    }
    body.appendChild(box);
  }
  const bar = el("div", { className: "custom-buttons" });
  const copy = el("button", { type: "button", id: "recipeDiffCopyBtn" }, "[ copy diff link ]");
  const note = el("span", { className: "custom-copy-note", id: "recipeDiffCopyStatus", role: "status" });
  copy.addEventListener("click", () => copyText(buildDiffUrl(encodeRecipeToUrlParam(va.recipe), encodeRecipeToUrlParam(vb.recipe)), note));
  bar.appendChild(copy);
  bar.appendChild(note);
  body.appendChild(bar);
  const lvl = activeLevel();
  body.appendChild(el("p", { className: "custom-takeaway", id: "recipeDiffTakeaway" },
    "A: " + buildTakeaway(ra, lvl) + " B: " + buildTakeaway(rb, lvl)));
  const ex = exportControls(() => rb, "recipeDiff");
  ex.enable(true);
  body.appendChild(ex.wrap);
}

function mountSingleExtras() {
  const panel = document.getElementById("customRunnerPanel");
  if (!panel) return;
  const receipt = document.getElementById("customReceipt");
  takeawayEl = el("p", { className: "custom-takeaway", id: "customTakeaway", "aria-live": "polite", hidden: "" });
  singleExport = exportControls(() => lastSingleRun, "custom");
  const anchor = receipt || panel.lastElementChild;
  anchor.insertAdjacentElement("afterend", takeawayEl);
  takeawayEl.insertAdjacentElement("afterend", singleExport.wrap);
  document.addEventListener("fractals:custom-run", onSingleRun);
  document.addEventListener("fractals:custom-draft-dirty", onDraftDirty);
  document.addEventListener("click", (e) => {
    if (e.target && e.target.closest && e.target.closest("[data-level-set]")) setTimeout(refreshTakeaway, 0);
  });
}

export function mountCompare() {
  mountSingleExtras();
  mountDiff();
  window.addEventListener("hashchange", mountDiff);
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountCompare);
  else mountCompare();
}
