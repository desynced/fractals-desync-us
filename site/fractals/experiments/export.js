/* Report exporters for research experiments (Packet P1b):
 *   exportReportJson  finite, pretty-printed 2-space JSON (rejects NaN/Infinity)
 *   exportReportCsv   RFC 4180 CSV with deterministic column ordering
 *   exportReportLatex single-pass escaped LaTeX table + PGFPlots coordinates,
 *                     reusing escapeLatex from ../citation-export.js and the
 *                     P29 sub-resolution timing censoring from ../benchmarks.js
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

/* RFC 4180 CSV of the per-sample results. Records end with CRLF. */
export function exportReportCsv(report) {
  assertFiniteJson(report);
  const rows = sampleRows(report);
  const cols = collectColumns(rows);
  const lines = [];
  lines.push(["experimentId", "status"].concat(cols).map(csvEscapeField).join(","));
  for (const r of rows) {
    const cells = [report.experimentId, report.status];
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

/* Format one cell for LaTeX. Timing cells go through the shared censoring
 * helper; everything else is single-pass escaped.
 */
export function formatLatexCell(key, value, ctx) {
  if (value === null || value === undefined) return "--";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new NonFiniteExportError([key + " = " + String(value)]);
    if (isTimingKey(key)) return formatFrameMsLatex(value, ctx ? ctx.res : null, ctx ? ctx.gpu : null);
    return fmtNumber(value);
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "object") return escapeLatex(JSON.stringify(value));
  return escapeLatex(String(value));
}

function flattenSummary(summary, prefix, out) {
  for (const k of Object.keys(summary)) {
    const v = summary[k];
    const name = prefix ? prefix + "." + k : k;
    if (isPlainObject(v)) flattenSummary(v, name, out);
    else if (Array.isArray(v)) out.push([name, JSON.stringify(v)]);
    else out.push([name, v]);
  }
  return out;
}

/* Single-pass LaTeX: summary table, per-sample table, and PGFPlots
 * coordinates of the sample values (y when present, else the first numeric
 * non-index field). Sub-resolution timing values are printed as
 * "\textless{} timer res" and omitted from PGFPlots coordinates.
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
  L.push("\\begin{tabular}{ll}");
  L.push("\\hline");
  L.push("Quantity & Value \\\\");
  L.push("\\hline");
  const sumRows = isPlainObject(report.summary) ? flattenSummary(report.summary, "", []) : [];
  for (const [k, v] of sumRows) {
    const leaf = k.indexOf(".") >= 0 ? k.slice(k.lastIndexOf(".") + 1) : k;
    L.push(escapeLatex(k) + " & " + formatLatexCell(leaf, v, ctx) + " \\\\");
  }
  L.push("\\hline");
  L.push("\\end{tabular}");
  L.push("\\end{table}");
  L.push("");

  const rows = sampleRows(report).filter(isPlainObject);
  const cols = collectColumns(rows);
  if (rows.length && cols.length) {
    const maxRows = Number.isSafeInteger(options.maxRows) && options.maxRows > 0 ? options.maxRows : rows.length;
    L.push("\\begin{table}[htbp]");
    L.push("\\centering");
    L.push("\\caption{Experiment " + id + " samples}");
    L.push("\\begin{tabular}{" + "r".repeat(cols.length) + "}");
    L.push("\\hline");
    L.push(cols.map(escapeLatex).join(" & ") + " \\\\");
    L.push("\\hline");
    let censored = 0;
    for (let i = 0; i < Math.min(rows.length, maxRows); i++) {
      const r = rows[i];
      L.push(cols.map((c) => {
        const cell = formatLatexCell(c, r[c], ctx);
        if (typeof r[c] === "number" && isTimingKey(c) && isSubResolutionTiming(r[c], ctx.res, ctx.gpu)) censored++;
        return cell;
      }).join(" & ") + " \\\\");
    }
    L.push("\\hline");
    L.push("\\end{tabular}");
    if (rows.length > maxRows) L.push("% " + (rows.length - maxRows) + " further sample rows omitted");
    if (censored) L.push("% " + censored + " timing values below the frame-clock resolution are censored");
    L.push("\\end{table}");
    L.push("");

    let yKey = null;
    if (typeof options.yKey === "string" && cols.includes(options.yKey)) yKey = options.yKey;
    else if (cols.includes("y")) yKey = "y";
    else if (cols.includes("kappaF")) yKey = "kappaF";
    else {
      const skipMeta = new Set(CSV_LEADING.concat(["replicates"]));
      yKey = cols.find((c) => !skipMeta.has(c) && rows.some((r) => typeof r[c] === "number")) || null;
    }
    if (yKey) {
      const coords = [];
      let omitted = 0;
      rows.forEach((r, i) => {
        const v = r[yKey];
        const x = typeof r.sampleIndex === "number" ? r.sampleIndex : i;
        if (typeof v !== "number" || !Number.isFinite(v)) { omitted++; return; }
        if (isTimingKey(yKey) && isSubResolutionTiming(v, ctx.res, ctx.gpu)) { omitted++; return; }
        coords.push("(" + x + "," + fmtNumber(v) + ")");
      });
      L.push("% PGFPlots coordinates: " + escapeLatex(yKey) + " by sample index");
      L.push("\\begin{tikzpicture}");
      L.push("\\begin{axis}[xlabel={sample index}, ylabel={" + escapeLatex(yKey) + "}]");
      L.push("\\addplot+[mark=*] coordinates {");
      L.push("  " + coords.join(" "));
      L.push("};");
      L.push("\\end{axis}");
      L.push("\\end{tikzpicture}");
      if (omitted) L.push("% " + omitted + " coordinates omitted (missing, non-finite, or below timer resolution)");
      L.push("");
    }
  }
  return L.join("\n");
}
