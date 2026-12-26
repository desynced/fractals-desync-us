/* v2.3.0 Custom Recipe Runner upgrades for /research.
 * - Side-by-side Compare Two Recipes mode driven by ?recipeA=...&recipeB=...
 *   (zero storage, same size and validation guards as ?recipe=).
 * - Dynamic "Explain What Just Happened" takeaway after each run, adapted to
 *   the active ?level= (intuitive | practitioner | research).
 * - 1-click Export SVG / Export PNG of the run chart. Exports are clean and
 *   unwatermarked by default; the opt-in "Include receipt stamp in bottom
 *   margin" checkbox (unchecked by default) adds recipeId, short resultHash,
 *   and fractals.desync.us in the bottom margin.
 * Safe DOM construction only (createElement, textContent, replaceChildren).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import {
  runCustomRecipe, decodeRecipeFromUrlParam, encodeRecipeToUrlParam, CUSTOM_KERNELS,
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
  "entry-04": ["boundHolds", "samples where the bound holds", "higher"],
  "entry-05": ["maxDescartesRelResid", "max Descartes residual", "lower"],
  "entry-06": ["meanFolds", "mean folds", "neutral"],
  "entry-07": ["roundingFailures", "rounding failures", "lower"],
  "entry-08": ["maxSpan", "max span", "neutral"],
  "entry-09": ["meanDistinct", "mean distinct nodes visited", "higher"],
  "entry-10": ["maxInvariantDrift", "max invariant drift", "lower"],
  "entry-11": ["recovered", "recovered samples (Recovery)", "higher"],
  "entry-12": ["consistent", "consistent samples", "higher"],
  "entry-13": ["splitEvents", "split events", "neutral"],
  "entry-14": ["maxOilResid", "max Oil residual", "lower"],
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
  for (const r of rows) if (typeof r.ratioRn === "number" && Number.isFinite(r.ratioRn)) mx = mx === null ? r.ratioRn : Math.max(mx, r.ratioRn);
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
  const h = HEADLINE[k] || [];
  const key = h[0];
  const name = h[1] || key;
  const val = key ? s[key] : undefined;
  const n = typeof s.samples === "number" ? s.samples : null;
  const entry = CUSTOM_KERNELS[k] ? CUSTOM_KERNELS[k].entry : k;
  const lvl = LEVELS.indexOf(level) >= 0 ? level : "practitioner";
  const ofN = n !== null && typeof val === "number" && /samples|bounded|trapped|holds|recovered|consistent|failures|events/.test(name) ? fmt(val) + " of " + n : fmt(val);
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

/* Chart series: first numeric, non-sample column of the result rows. */
export function chartSeries(run) {
  const rows = run && run.result && Array.isArray(run.result.rows) ? run.result.rows : [];
  if (!rows.length) return { key: "", values: [] };
  const keys = Object.keys(rows[0]).filter((c) => c !== "sample");
  for (const c of keys) {
    const vals = rows.map((r) => r[c]);
    if (vals.every((v) => typeof v === "number" && Number.isFinite(v))) return { key: c, values: vals };
    if (vals.every((v) => typeof v === "boolean")) return { key: c, values: vals.map((v) => (v ? 1 : 0)) };
  }
  return { key: "", values: [] };
}

export function buildChartSvg(run, opts) {
  const o = opts || {};
  const W = 720;
  const stamp = !!o.stamp;
  const H = 400 + (stamp ? 36 : 0);
  const svg = svgEl("svg", { xmlns: SVG_NS, width: W, height: H, viewBox: "0 0 " + W + " " + H, role: "img" });
  svg.appendChild(svgEl("rect", { x: 0, y: 0, width: W, height: H, fill: "#ffffff" }));
  const series = chartSeries(run);
  const title = "Custom Recipe Runner: " + run.receipt.recipeId + (series.key ? " (" + series.key + " per sample)" : "");
  svg.appendChild(svgEl("title", {}, title));
  svg.appendChild(svgEl("text", { x: 24, y: 30, "font-family": "monospace", "font-size": 16, fill: "#111111" }, title));
  const L = 56, R = W - 24, T = 52, B = 360;
  svg.appendChild(svgEl("line", { x1: L, y1: T, x2: L, y2: B, stroke: "#333333" }));
  svg.appendChild(svgEl("line", { x1: L, y1: B, x2: R, y2: B, stroke: "#333333" }));
  const vals = series.values;
  if (vals.length) {
    let lo = Math.min(0, ...vals);
    let hi = Math.max(...vals);
    if (hi === lo) hi = lo + 1;
    const bw = (R - L) / vals.length;
    vals.forEach((v, i) => {
      const y = B - ((v - lo) / (hi - lo)) * (B - T);
      const y0 = B - ((0 - lo) / (hi - lo)) * (B - T);
      svg.appendChild(svgEl("rect", { x: L + i * bw + bw * 0.15, y: Math.min(y, y0), width: Math.max(1, bw * 0.7), height: Math.max(0.5, Math.abs(y0 - y)), fill: "#2f5fb3" }));
    });
    svg.appendChild(svgEl("text", { x: L - 6, y: T + 4, "text-anchor": "end", "font-family": "monospace", "font-size": 11, fill: "#333333" }, fmt(hi)));
    svg.appendChild(svgEl("text", { x: L - 6, y: B, "text-anchor": "end", "font-family": "monospace", "font-size": 11, fill: "#333333" }, fmt(lo)));
    svg.appendChild(svgEl("text", { x: (L + R) / 2, y: B + 22, "text-anchor": "middle", "font-family": "monospace", "font-size": 12, fill: "#333333" }, "sample 1 to " + vals.length));
  }
  if (stamp) {
    svg.appendChild(svgEl("line", { x1: 24, y1: 400, x2: W - 24, y2: 400, stroke: "#999999" }));
    svg.appendChild(svgEl("text", { x: 24, y: 424, "font-family": "monospace", "font-size": 12, fill: "#333333" },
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

function buildDiffUrl(a, b) {
  return location.origin + location.pathname + "?recipeA=" + encodeURIComponent(a) + "&recipeB=" + encodeURIComponent(b) + "#recipeDiffSection";
}

function mountDiff() {
  const host = document.getElementById("recipeDiffSection");
  if (!host) return;
  const params = new URLSearchParams(location.search);
  const pa = params.get("recipeA");
  const pb = params.get("recipeB");
  const body = document.getElementById("recipeDiffBody");
  const status = document.getElementById("recipeDiffStatus");
  if (pa === null && pb === null) {
    if (status) status.textContent = "Add ?recipeA=...&recipeB=... to the /research URL (two Custom Recipe Runner share parameters) to compare two recipes side by side.";
    return;
  }
  if (!pa || !pb) {
    if (status) status.textContent = "Compare Two Recipes needs both ?recipeA= and ?recipeB=.";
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
  if (status) status.textContent = "Compared " + ra.receipt.recipeId + " (A) with " + rb.receipt.recipeId + " (B). Deltas are B minus A.";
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
  dt.appendChild(el("caption", {}, ra.result.kernel === rb.result.kernel ? "Deltas (B minus A)" : "Deltas (B minus A); kernels differ, so only shared numeric fields are compared"));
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
  document.addEventListener("click", (e) => {
    if (e.target && e.target.closest && e.target.closest("[data-level-set]")) setTimeout(refreshTakeaway, 0);
  });
}

export function mountCompare() {
  mountSingleExtras();
  mountDiff();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountCompare);
  else mountCompare();
}
