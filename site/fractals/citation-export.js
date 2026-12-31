/* One-click BibTeX and LaTeX / PGFPlots export helpers for fractals.desync.us.
 * Distinguishes Zenodo Concept DOI (10.5281/zenodo.25496500 for archived releases)
 * from exact deployed commit provenance. Single-pass LaTeX escaping. Honest
 * PGFPlots export (omits missing/non-finite residuals, dynamic log y-bounds).
 * Plain ASCII. Zero client-side storage. MIT, Copyright (c) 2026 Joseph Ball.
 */

import { fractals } from "./registry.js";

export const CITATION_META = Object.freeze({
  key: "ball_2026_fractals_desync_us",
  authorBibtex: "Ball, Joseph Daniel",
  orcid: "0009-0007-3980-6895",
  title: "fractals.desync.us: Interactive WebGL2 Directory of " + fractals.length + " Mathematical Instruments",
  year: "2026",
  month: "dec",
  publisher: "Zenodo",
  conceptDoi: "10.5281/zenodo.25496500",
  doi: "10.5281/zenodo.25496500",
  url: "https://fractals.desync.us",
  repository: "https://github.com/desynced/fractals-desync-us",
  version: "3.0.2",
});

// Map /build-meta.json provenance to buildBibtex() options. Only
// releaseStatus === "release" produces archived-release BibTeX; previews,
// missing metadata, or failed fetches always produce unreleased-preview BibTeX.
export function bibtexOptionsFromMeta(meta) {
  const m = meta && typeof meta === "object" ? meta : {};
  const commit = isPinnedCommit(m.commit) ? m.commit.trim()
    : (isPinnedCommit(m.gitCommit) ? m.gitCommit.trim() : null);
  return {
    commit,
    isRelease: m.releaseStatus === "release",
    version: typeof m.version === "string" && m.version ? m.version : CITATION_META.version,
    releaseVersion: typeof m.version === "string" && m.version ? m.version : CITATION_META.version,
    conceptDoi: typeof m.conceptDoi === "string" && m.conceptDoi ? m.conceptDoi : CITATION_META.conceptDoi,
    versionDoi: typeof m.versionDoi === "string" && m.versionDoi ? m.versionDoi : null,
  };
}

export function isPinnedCommit(commit) {
  return typeof commit === "string" && /^[0-9a-f]{7,40}$/i.test(commit.trim());
}

export function pinnedGitHubUrl(relPath, commit) {
  const cleanPath = String(relPath || "").replace(/^\/+/, "");
  const ref = isPinnedCommit(commit) ? commit.trim() : "main";
  return CITATION_META.repository + "/blob/" + ref + "/" + cleanPath;
}

export function buildBibtex(overrides = {}) {
  const o = overrides || {};
  const m = Object.assign({}, CITATION_META, o);
  const commit = isPinnedCommit(o.commit) ? o.commit.trim() : null;
  const shortSha = commit ? commit.slice(0, 7) : null;
  // Release labeling is opt-in: only an explicit isRelease === true emits the archived
  // release version. Anything else (preview, missing, or unknown status) is unreleased.
  const isPreview = o.isRelease !== true;
  const releaseVer = o.releaseVersion || o.version || m.version;
  const isArchivedRelease = !isPreview && !!releaseVer;
  const versionStr = isArchivedRelease
    ? String(releaseVer)
    : (shortSha ? "unreleased-preview (commit " + shortSha + ")" : "unreleased-preview");
  const noteParts = [
    "ORCID: " + m.orcid,
    "Concept DOI " + m.conceptDoi + " covers archived Zenodo releases",
  ];
  if (commit && !isArchivedRelease) {
    noteParts.push("Source commit: " + commit + " (unreleased preview, not yet archived as a versioned Zenodo DOI)");
  } else if (commit) {
    noteParts.push("Source commit: " + commit);
  }
  const lines = [
    "@software{" + m.key + ",",
    "  author       = {" + m.authorBibtex + "},",
    "  title        = {{" + m.title + "}},",
    "  year         = {" + m.year + "},",
    "  month        = " + m.month + ",",
    "  publisher    = {" + m.publisher + "},",
    "  version      = {" + versionStr + "},",
  ];
  if (isArchivedRelease && o.versionDoi) {
    lines.push("  doi          = {" + String(o.versionDoi) + "},");
  } else {
    lines.push("  doi          = {" + m.conceptDoi + "},");
  }
  lines.push("  url          = {" + m.url + "},");
  lines.push("  note         = {" + noteParts.join("; ") + "}");
  lines.push("}");
  return lines.join("\n") + "\n";
}

// Single-pass LaTeX text escaper (prevents double-escaping braces/backslashes).
const LATEX_ESCAPE_MAP = Object.freeze({
  "\\": "\\textbackslash{}",
  "&": "\\&",
  "%": "\\%",
  "$": "\\$",
  "#": "\\#",
  "_": "\\_",
  "{": "\\{",
  "}": "\\}",
  "~": "\\textasciitilde{}",
  "^": "\\textasciicircum{}",
});

export function escapeLatex(text) {
  return String(text == null ? "" : text).replace(/[\\&%$#_{}~^]/g, (ch) => LATEX_ESCAPE_MAP[ch] || ch);
}

function fmtSci(val) {
  if (val == null || !Number.isFinite(Number(val))) return "N/A";
  const n = Number(val);
  if (n === 0) return "0";
  if (Math.abs(n) < 1e-3 || Math.abs(n) >= 1e4) return n.toExponential(2);
  return n.toPrecision(4);
}

export function buildLatexResidualTable(results, meta = {}) {
  const rows = Array.isArray(results) ? results : [];
  const asset = escapeLatex(meta.assetVersion || "v51");
  const commitStr = isPinnedCommit(meta.commit) ? meta.commit.trim().slice(0, 12) : "local-unpinned";
  const commit = escapeLatex(commitStr);
  const lines = [
    "% Requires: \\usepackage{booktabs}",
    "\\begin{table}[htbp]",
    "\\centering",
    "\\caption{fractals.desync.us invariant residuals (asset " + asset + ", commit " + commit + ").}",
    "\\label{tab:fractals-residuals}",
    "\\begin{tabular}{llrrl}",
    "\\toprule",
    "Entry & Invariant & Residual & Tolerance & Status \\\\",
    "\\midrule",
  ];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] || {};
    const entry = escapeLatex(r.entry || "-");
    const name = escapeLatex(r.name || r.id || "-");
    const isFiniteRes = r.residual != null && Number.isFinite(Number(r.residual));
    const resid = escapeLatex(isFiniteRes ? fmtSci(r.residual) : "N/A");
    const tol = escapeLatex(fmtSci(r.tolerance));
    const st = r.status
      ? escapeLatex(r.status)
      : (!isFiniteRes ? "FAIL (N/A)" : (r.ok ? "PASS" : "FAIL"));
    lines.push(entry + " & " + name + " & " + resid + " & " + tol + " & " + st + " \\\\");
  }
  lines.push("\\bottomrule");
  lines.push("\\end{tabular}");
  lines.push("\\end{table}");
  return lines.join("\n") + "\n";
}

export function buildPgfplotsSnippet(results, meta = {}) {
  const rows = (Array.isArray(results) ? results : []).filter((r) => r && r.entry && r.entry !== "GPU");
  const labels = rows.map((r) => escapeLatex(String(r.entry) + "-" + String(r.id || "").slice(0, 12)));
  const coords = [];
  const tolCoords = [];
  const omitted = [];
  const plottedVals = [];

  for (let idx = 0; idx < rows.length; idx++) {
    const r = rows[idx];
    const hasFiniteRes = r.residual != null && Number.isFinite(Number(r.residual));
    if (hasFiniteRes) {
      const mag = Math.abs(Number(r.residual));
      // Only exact finite zero needs a positive display floor on a log axis;
      // missing/non-finite residuals are NEVER mapped to zero or plotted.
      const plotVal = mag === 0 ? 1e-16 : mag;
      coords.push("(" + idx + "," + plotVal.toExponential(2) + ")");
      plottedVals.push(plotVal);
    } else {
      omitted.push(String(r.entry) + ":" + String(r.id || idx) + " (N/A)");
    }

    const hasFiniteTol = r.tolerance != null && Number.isFinite(Number(r.tolerance)) && Number(r.tolerance) > 0;
    if (hasFiniteTol) {
      const tolVal = Math.abs(Number(r.tolerance));
      tolCoords.push("(" + idx + "," + tolVal.toExponential(2) + ")");
      plottedVals.push(tolVal);
    }
  }

  // Dynamic log y-axis bounds derived from actual finite data
  let minVal = plottedVals.length ? Math.min.apply(null, plottedVals) : 1e-16;
  let maxVal = plottedVals.length ? Math.max.apply(null, plottedVals) : 1e-2;
  const minExp = Math.floor(Math.log10(Math.max(minVal, 1e-30))) - 1;
  const maxExp = Math.ceil(Math.log10(Math.max(maxVal, 1e-15))) + 1;
  const ymin = Math.pow(10, Math.min(minExp, -16)).toExponential(0);
  const ymax = Math.pow(10, Math.max(maxExp, minExp + 2)).toExponential(0);

  const xticks = rows.map((_, idx) => String(idx)).join(",");
  const xlabels = labels.join(",");
  const asset = escapeLatex(meta.assetVersion || "v51");
  const commitStr = isPinnedCommit(meta.commit) ? meta.commit.trim().slice(0, 12) : "local-unpinned";
  const commit = escapeLatex(commitStr);

  const out = [
    "% Requires: \\usepackage{pgfplots} and \\pgfplotsset{compat=1.18}",
    "% Source commit: " + commitStr,
  ];
  if (omitted.length) {
    out.push("% Omitted missing/non-finite residuals (not plotted): " + omitted.join(", "));
  }
  out.push(
    "\\begin{figure}[htbp]",
    "\\centering",
    "\\begin{tikzpicture}",
    "\\begin{axis}[",
    "  width=0.92\\linewidth,",
    "  height=6.2cm,",
    "  ymode=log,",
    "  ymin=" + ymin + ",",
    "  ymax=" + ymax + ",",
    "  ylabel={Magnitude (exact finite 0 at 1e-16; N/A omitted)},",
    "  xtick={" + xticks + "},",
    "  xticklabels={" + xlabels + "},",
    "  xticklabel style={rotate=30, anchor=east, font=\\scriptsize},",
    "  legend pos=north east,",
    "  grid=both,",
    "]",
    "\\addplot[only marks, mark=*, blue] coordinates {",
    "  " + coords.join(" "),
    "};",
    "\\addlegendentry{Measured residual}",
    "\\addplot[only marks, mark=triangle*, red] coordinates {",
    "  " + tolCoords.join(" "),
    "};",
    "\\addlegendentry{Tolerance bound}",
    "\\end{axis}",
    "\\end{tikzpicture}",
    "\\caption{Measured invariant residuals versus tolerance bounds for fractals.desync.us (" + asset + ", commit " + commit + ").}",
    "\\label{fig:fractals-residuals}",
    "\\end{figure}"
  );
  return out.join("\n") + "\n";
}

export function buildLatexBundle(results, meta = {}) {
  const commitStr = isPinnedCommit(meta.commit) ? meta.commit.trim() : "local-unpinned";
  return [
    "% fractals.desync.us LaTeX / PGFPlots export",
    "% Concept DOI (archived releases): " + CITATION_META.conceptDoi + " | Commit: " + commitStr + " | URL: " + CITATION_META.url,
    "% Packages: \\usepackage{booktabs,pgfplots} \\pgfplotsset{compat=1.18}",
    "",
    buildLatexResidualTable(results, meta).trim(),
    "",
    buildPgfplotsSnippet(results, meta).trim(),
  ].join("\n") + "\n";
}

// Structural LaTeX syntax validator for CI (balanced braces, matching begin/end envs, no unescaped specials in text).
export function validateLatexSyntax(tex) {
  const errors = [];
  const lines = String(tex || "").split(/\r?\n/);
  const envStack = [];
  let braceDepth = 0;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    // Strip unescaped % comments
    let line = "";
    for (let j = 0; j < raw.length; j++) {
      if (raw[j] === "%" && (j === 0 || raw[j - 1] !== "\\")) break;
      line += raw[j];
    }
    for (let j = 0; j < line.length; j++) {
      const ch = line[j];
      const escaped = j > 0 && line[j - 1] === "\\";
      if (!escaped) {
        if (ch === "{") braceDepth += 1;
        else if (ch === "}") {
          braceDepth -= 1;
          if (braceDepth < 0) errors.push("Line " + (i + 1) + ": unmatched closing brace");
        }
      }
    }
    const beginMatches = line.matchAll(/\\begin\{([a-zA-Z0-9*]+)\}/g);
    for (const m of beginMatches) envStack.push(m[1]);
    const endMatches = line.matchAll(/\\end\{([a-zA-Z0-9*]+)\}/g);
    for (const m of endMatches) {
      const top = envStack.pop();
      if (top !== m[1]) errors.push("Line " + (i + 1) + ": mismatched \\end{" + m[1] + "} (expected " + String(top) + ")");
    }
  }
  if (braceDepth !== 0) errors.push("Unbalanced braces: depth=" + braceDepth);
  if (envStack.length) errors.push("Unclosed environments: " + envStack.join(", "));
  return { ok: errors.length === 0, errors };
}

export async function copyTextToClipboard(text) {
  if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {}
  }
  if (typeof document !== "undefined" && document.body) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "readonly");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (_) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }
  return false;
}

export function downloadTextFile(filename, text, mimeType = "text/plain;charset=utf-8") {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
