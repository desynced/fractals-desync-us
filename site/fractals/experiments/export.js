/* Report exporters for research experiments (Packet P1b / Gate B):
 *   exportReportJson  finite, pretty-printed 2-space JSON (rejects NaN/Infinity)
 *   exportReportCsv   RFC 4180 CSV with manifest metadata (recipeHash, resultHash,
 *                     even on 0-row interrupted reports) and deterministic columns
 *   exportReportLatex single-pass escaped LaTeX summary table (compact/wrapped,
 *                     never multi-kilobyte single-cell blobs) + PGFPlots of a
 *                     measured quantity, reusing escapeLatex from ../citation-export.js
 *                     and P29 sub-resolution timing censoring from ../benchmarks.js
 * Pure ES module. Bare relative imports only. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { escapeLatex } from "../citation-export.js";
import { isSubResolutionTiming, formatFrameMsLatex } from "../benchmarks.js";
import { validateExperimentReport } from "./schema.js";

export const CSV_LINE_ENDING = "\r\n";

function isPlainObject(v) {
  if (v === null || typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

/* Walk a value and collect paths of non-finite numbers or non-JSON values. */
function findNonFinite(v, path, out, seen) {
  if (v === null || v === undefined) return;
  const t = typeof v;
  if (t === "number") {
    if (!Number.isFinite(v)) out.push(path + " (" + String(v) + ")");
    return;
  }
  if (t === "bigint" || t === "function" || t === "symbol") {
    out.push(path + " (unsupported " + t + ")");
    return;
  }
  if (t !== "object") return;
  if (seen.has(v)) {
    out.push(path + " (circular reference)");
    return;
  }
  seen.add(v);
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) findNonFinite(v[i], path + "[" + i + "]", out, seen);
  } else if (v instanceof Number) {
    findNonFinite(v.valueOf(), path, out, seen);
  } else {
    for (const k of Object.keys(v)) findNonFinite(v[k], path + "." + k, out, seen);
  }
  seen.delete(v);
}

export class NonFiniteExportError extends Error {
  constructor(paths) {
    super("cannot export non-finite or non-JSON values: " + paths.join(", "));
    this.name = "NonFiniteExportError";
    this.paths = paths;
  }
}

export function assertFiniteJson(value) {
  const bad = [];
  findNonFinite(value, "$", bad, new Set());
  if (bad.length) throw new NonFiniteExportError(bad);
  return true;
}

/* Pretty 2-space JSON. Throws NonFiniteExportError on NaN / Infinity (which
 * JSON.stringify would silently turn into null).
 */
export function exportReportJson(report, options = {}) {
  if (options.validate !== false) {
    const v = validateExperimentReport(report);
    if (!v.ok) throw new Error("invalid experiment report: " + JSON.stringify(v.errors));
  }
  assertFiniteJson(report);
  return JSON.stringify(report, null, 2) + "\n";
}

/* Fixed leading columns, then remaining sample keys in first-seen order. */
const CSV_LEADING = ["sampleIndex", "sweepIndex", "replicateIndex", "sweepIndexTuple"];

export function csvEscapeField(value) {
  let s;
  if (value === null || value === undefined) s = "";
  else if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new NonFiniteExportError(["CSV value " + String(value)]);
    s = String(value);
  } else if (typeof value === "object") s = JSON.stringify(value);
  else s = String(value);
  if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function sampleRows(report) {
  const res = report && report.results;
  if (Array.isArray(res)) return res;
  if (isPlainObject(res)) {
    if (Array.isArray(res.samples)) return res.samples;
    return [res];
  }
  return [];
}

function collectColumns(rows) {
  const cols = [];
  const seen = new Set();
  for (const c of CSV_LEADING) {
    if (rows.some((r) => isPlainObject(r) && Object.prototype.hasOwnProperty.call(r, c))) {
      cols.push(c);
      seen.add(c);
    }
  }
  for (const r of rows) {
    if (!isPlainObject(r)) continue;
    for (const k of Object.keys(r)) {
      if (!seen.has(k)) {
        seen.add(k);
        cols.push(k);
      }
    }
  }
  if (cols.length === 0 && rows.length) cols.push("value");
  return cols;
}

/* RFC 4180 CSV with manifest header lines preserving experimentId, status,
 * recipeHash, and resultHash even on 0-row interrupted reports. Records end with CRLF.
 */
export function exportReportCsv(report) {
  assertFiniteJson(report);
  const rows = sampleRows(report);
  const cols = collectColumns(rows);
  const expId = report && report.experimentId != null ? String(report.experimentId) : "";
  const status = report && report.status != null ? String(report.status) : "";
  const recipeHash = report && report.recipeHash != null ? String(report.recipeHash) : "";
  const resultHash = report && report.resultHash != null ? String(report.resultHash) : "";
  const completedSamples = report && report.completedSamples != null ? report.completedSamples : rows.length;
  const sampleCount = report && report.sampleCount != null ? report.sampleCount : rows.length;
  const lines = [
    "# experimentId," + csvEscapeField(expId),
    "# status," + csvEscapeField(status),
    "# recipeHash," + csvEscapeField(recipeHash),
    "# resultHash," + csvEscapeField(resultHash),
    "# completedSamples," + csvEscapeField(completedSamples),
    "# sampleCount," + csvEscapeField(sampleCount),
  ];
  lines.push(["experimentId", "status", "recipeHash", "resultHash"].concat(cols).map(csvEscapeField).join(","));
  for (const r of rows) {
    const cells = [expId, status, recipeHash, resultHash];
    for (const c of cols) {
      if (isPlainObject(r)) cells.push(Object.prototype.hasOwnProperty.call(r, c) ? r[c] : "");
      else cells.push(c === "value" ? r : "");
    }
    lines.push(cells.map(csvEscapeField).join(","));
  }
  return lines.join(CSV_LINE_ENDING) + CSV_LINE_ENDING;
}

/* Timing keys that carry frame-clock measurements subject to P29 censoring. */
const TIMING_KEY = /(^|[a-z])(frameMs|FrameMs|frameTimeMs|FrameTimeMs)$/;

function timingContext(report) {
  const t = (report && isPlainObject(report.telemetry) && report.telemetry) || {};
  const s = (report && isPlainObject(report.summary) && report.summary) || {};
  const res = t.frameClockResMs !== undefined ? t.frameClockResMs : s.frameClockResMs;
  const gpu = t.gpuMedianMs !== undefined ? t.gpuMedianMs : s.gpuMedianMs;
  return { res: typeof res === "number" ? res : null, gpu: typeof gpu === "number" ? gpu : null };
}

function isTimingKey(k) {
  return TIMING_KEY.test(k) || k === "medianMs" || k === "p95Ms" || k === "p99Ms";
}

function fmtNumber(v) {
  if (Number.isInteger(v)) return String(v);
  return String(Number(v.toPrecision(12)));
}

function summarizeArrayCompact(arr) {
  if (arr.length === 0) return "[]";
  const allPrimitive = arr.every((x) => x === null || typeof x !== "object");
  if (allPrimitive) {
    const shown = arr.slice(0, 6).map((x) => (typeof x === "number" ? fmtNumber(x) : String(x)));
    const suffix = arr.length > 6 ? ", ... (" + arr.length + " total)" : "";
    return "[" + shown.join(", ") + suffix + "]";
  }
  const firstObj = arr.find(isPlainObject);
  const keys = firstObj ? Object.keys(firstObj).slice(0, 4) : [];
  const keyHint = keys.length ? "; keys: " + keys.join(", ") + (Object.keys(firstObj).length > 4 ? ", ..." : "") : "";
  return "[" + arr.length + " entries" + keyHint + "]";
}

function truncateCompactText(raw, maxChars = 96) {
  if (raw.length <= maxChars) return raw;
  return raw.slice(0, maxChars - 3) + "...";
}

/* Format one cell for LaTeX. Timing cells go through the shared censoring
 * helper; everything else is single-pass escaped and kept compact.
 */
export function formatLatexCell(key, value, ctx) {
  if (value === null || value === undefined) return "--";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new NonFiniteExportError([key + " = " + String(value)]);
    if (isTimingKey(key)) return formatFrameMsLatex(value, ctx ? ctx.res : null, ctx ? ctx.gpu : null);
    return fmtNumber(value);
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  if (Array.isArray(value)) return escapeLatex(truncateCompactText(summarizeArrayCompact(value)));
  if (typeof value === "object") return escapeLatex(truncateCompactText(JSON.stringify(value)));
  return escapeLatex(truncateCompactText(String(value)));
}

function flattenSummary(summary, prefix, out) {
  for (const k of Object.keys(summary)) {
    const v = summary[k];
    const name = prefix ? prefix + "." + k : k;
    if (isPlainObject(v)) flattenSummary(v, name, out);
    else if (Array.isArray(v)) out.push([name, summarizeArrayCompact(v)]);
    else out.push([name, v]);
  }
  return out;
}

const PREFERRED_MEASURED_KEYS = [
  "y",
  "kappaF",
  "columnStretchRatio",
  "singularConditionNumber",
  "scalarOverestRatio",
  "f64ExactDrift",
  "f32ExactDrift",
  "f64OrbitDrift",
  "f32OrbitDrift",
  "finiteOrbitSeparation",
  "rawMarchError",
  "fudgeMarchError",
  "f32MarchError",
  "jacMarchError",
  "scalarMarchError",
  "f64SoddyRelErr",
  "f32SoddyRelErr",
  "f64CurvatureRelErr",
  "f64PointDrift",
  "f32PointDrift",
  "f64DetErr",
  "babaiApproxRatio",
  "roundingApproxRatio",
  "reducedBabaiApproxRatio",
  "rk4AmpRelErr",
  "eulerAmpRelErr",
  "rk4TailAmp",
  "tvAutExact",
  "empTvAut",
  "spectralGap",
  "ramanujanMargin",
  "f64InvariantDrift",
  "f32InvariantDrift",
  "syndromeWeight",
  "gallagerIters",
  "bpIters",
  "minWeightFound",
  "conditionalRejectionProbability",
  "conditionalAcceptanceProbability",
  "queriesFailedCount",
  "relativeDistance",
  "seedSplitFracExact",
  "seedSplitCount",
  "nonBacktrackingStepsTaken",
  "f64RealOilResidual",
  "unwhippedRank",
  "firstTryRank",
  "attemptsUsed",
  "disagreementRate",
  "failureRate",
  "escapeRate",
  "hitRate",
  "acceptanceRate",
  "overshootRate",
  "tvDistance",
  "meanError",
  "maxError",
  "residual",
  "boxDim",
  "lyapunov",
  "amplitude",
  "rankDeficit",
  "solvableRate",
  "singleQueryReject",
  "mlFail",
  "syndromeFail",
  "humbertHit",
  "frameMs",
  "medianMs",
];

function extractSweptAxes(report) {
  const sweep = report && report.recipe && Array.isArray(report.recipe.sweep) ? report.recipe.sweep : [];
  const names = [];
  for (const ax of sweep) {
    if (ax && typeof ax.name === "string" && ax.name.length > 0) names.push(ax.name);
  }
  return names;
}

function extractRecipeParamKeys(report) {
  const names = [];
  const recipe = report && report.recipe;
  if (!recipe || typeof recipe !== "object") return names;
  for (const bag of [recipe.parameters, recipe.params]) {
    if (isPlainObject(bag)) {
      for (const k of Object.keys(bag)) {
        if (typeof k === "string" && k.length > 0) names.push(k);
      }
    }
  }
  return names;
}

function selectMeasuredYKey(cols, rows, sweptAxes, explicitYKey, recipeParamKeys = []) {
  if (typeof explicitYKey === "string" && cols.includes(explicitYKey)) return explicitYKey;
  const sweptSet = new Set(sweptAxes);
  const paramSet = new Set(recipeParamKeys);
  const skipMeta = new Set(
    CSV_LEADING.concat(["replicates", "seed", "sampleSeed", "experimentId", "status", "recipeHash", "resultHash"])
  );
  const hasNumeric = (c) => rows.some((r) => typeof r[c] === "number" && Number.isFinite(r[c]));
  const isVarying = (c) => {
    const vals = new Set();
    for (const r of rows) {
      const v = r[c];
      if (typeof v === "number" && Number.isFinite(v)) {
        vals.add(v);
        if (vals.size > 1) return true;
      }
    }
    return false;
  };
  for (const pref of PREFERRED_MEASURED_KEYS) {
    if (cols.includes(pref) && !sweptSet.has(pref) && !paramSet.has(pref) && hasNumeric(pref)) return pref;
  }
  const varyingMeasured = cols.find((c) => !skipMeta.has(c) && !sweptSet.has(c) && !paramSet.has(c) && hasNumeric(c) && isVarying(c));
  if (varyingMeasured) return varyingMeasured;
  const nonParam = cols.find((c) => !skipMeta.has(c) && !sweptSet.has(c) && !paramSet.has(c) && hasNumeric(c));
  if (nonParam) return nonParam;
  const nonSwept = cols.find((c) => !skipMeta.has(c) && !sweptSet.has(c) && hasNumeric(c));
  if (nonSwept) return nonSwept;
  return cols.find((c) => !skipMeta.has(c) && hasNumeric(c)) || null;
}

function selectPlotXKey(cols, rows, sweptAxes, yKey) {
  if (sweptAxes.length === 1) {
    const ax = sweptAxes[0];
    if (ax !== yKey && cols.includes(ax) && rows.every((r) => typeof r[ax] === "number" && Number.isFinite(r[ax]))) {
      return ax;
    }
  }
  return null;
}

function wrapCoordinateLines(coords, maxPerLine = 6) {
  const lines = [];
  for (let i = 0; i < coords.length; i += maxPerLine) {
    lines.push("  " + coords.slice(i, i + maxPerLine).join(" "));
  }
  return lines;
}

/* Single-pass LaTeX: compact wrapped summary table, per-sample table, and
 * PGFPlots coordinates of a measured quantity (excluding swept input axes
 * when selecting the default y-metric). Sub-resolution timing values are
 * printed as "\textless{} timer res" and omitted from PGFPlots coordinates.
 */
export function exportReportLatex(report, options = {}) {
  assertFiniteJson(report);
  const ctx = timingContext(report);
  const L = [];
  const id = escapeLatex(String(report.experimentId || ""));
  L.push("% Experiment report " + id + " generated by fractals.desync.us experiments/export.js");
  L.push("% status: " + escapeLatex(String(report.status || "")));
  if (report.recipeHash) L.push("% recipeHash: " + escapeLatex(String(report.recipeHash)));
  if (report.resultHash) L.push("% resultHash: " + escapeLatex(String(report.resultHash)));
  L.push("\\begin{table}[htbp]");
  L.push("\\centering");
  L.push("\\caption{Experiment " + id + " summary (status " + escapeLatex(String(report.status || "")) + ")}");
  L.push("\\begin{tabular}{p{0.42\\linewidth}p{0.50\\linewidth}}");
  L.push("\\hline");
  L.push("Quantity & Value \\\\");
  L.push("\\hline");
  const sumRows = isPlainObject(report.summary) ? flattenSummary(report.summary, "", []) : [];
  const maxSummaryRows = Number.isSafeInteger(options.maxSummaryRows) && options.maxSummaryRows > 0
    ? options.maxSummaryRows
    : 60;
  for (let i = 0; i < Math.min(sumRows.length, maxSummaryRows); i++) {
    const [k, v] = sumRows[i];
    const leaf = k.indexOf(".") >= 0 ? k.slice(k.lastIndexOf(".") + 1) : k;
    L.push(escapeLatex(truncateCompactText(k, 64)) + " & " + formatLatexCell(leaf, v, ctx) + " \\\\");
  }
  if (sumRows.length > maxSummaryRows) {
    L.push("% " + (sumRows.length - maxSummaryRows) + " additional summary rows omitted; see JSON export");
  }
  L.push("\\hline");
  L.push("\\end{tabular}");
  L.push("\\end{table}");
  L.push("");

  const rows = sampleRows(report).filter(isPlainObject);
  const cols = collectColumns(rows);
  const sweptAxes = extractSweptAxes(report);
  const recipeParamKeys = extractRecipeParamKeys(report);
  if (rows.length && cols.length) {
    const maxRows = Number.isSafeInteger(options.maxRows) && options.maxRows > 0 ? options.maxRows : Math.min(rows.length, 40);
    const maxCols = Number.isSafeInteger(options.maxCols) && options.maxCols > 0 ? options.maxCols : 16;
    const shownCols = cols.slice(0, maxCols);
    L.push("\\begin{table}[htbp]");
    L.push("\\centering");
    L.push("\\caption{Experiment " + id + " samples}");
    L.push("\\begin{tabular}{" + "r".repeat(shownCols.length) + "}");
    L.push("\\hline");
    L.push(shownCols.map(escapeLatex).join(" & ") + " \\\\");
    L.push("\\hline");
    let censored = 0;
    for (let i = 0; i < Math.min(rows.length, maxRows); i++) {
      const r = rows[i];
      L.push(shownCols.map((c) => {
        const cell = formatLatexCell(c, r[c], ctx);
        if (typeof r[c] === "number" && isTimingKey(c) && isSubResolutionTiming(r[c], ctx.res, ctx.gpu)) censored++;
        return cell;
      }).join(" & ") + " \\\\");
    }
    L.push("\\hline");
    L.push("\\end{tabular}");
    if (cols.length > shownCols.length) {
      L.push("% " + (cols.length - shownCols.length) + " additional sample columns omitted; see CSV/JSON export");
    }
    if (rows.length > maxRows) L.push("% " + (rows.length - maxRows) + " further sample rows omitted");
    if (censored) L.push("% " + censored + " timing values below the frame-clock resolution are censored");
    L.push("\\end{table}");
    L.push("");

    const yKey = selectMeasuredYKey(cols, rows, sweptAxes, options.yKey, recipeParamKeys);
    const xKey = selectPlotXKey(cols, rows, sweptAxes, yKey);
    if (yKey) {
      const coords = [];
      let omitted = 0;
      rows.forEach((r, i) => {
        const v = r[yKey];
        const x = xKey ? r[xKey] : (typeof r.sampleIndex === "number" ? r.sampleIndex : i);
        if (typeof v !== "number" || !Number.isFinite(v)) { omitted++; return; }
        if (isTimingKey(yKey) && isSubResolutionTiming(v, ctx.res, ctx.gpu)) { omitted++; return; }
        coords.push("(" + fmtNumber(x) + "," + fmtNumber(v) + ")");
      });
      const xLabel = xKey ? escapeLatex(xKey) : "sample index";
      L.push("% PGFPlots coordinates: measured " + escapeLatex(yKey) + " vs " + xLabel);
      L.push("\\begin{tikzpicture}");
      L.push("\\begin{axis}[xlabel={" + xLabel + "}, ylabel={" + escapeLatex(yKey) + "}]");
      L.push("\\addplot+[mark=*] coordinates {");
      for (const cl of wrapCoordinateLines(coords)) L.push(cl);
      L.push("};");
      L.push("\\end{axis}");
      L.push("\\end{tikzpicture}");
      if (omitted) L.push("% " + omitted + " coordinates omitted (missing, non-finite, or below timer resolution)");
      L.push("");
    }
  }
  return L.join("\n");
}
