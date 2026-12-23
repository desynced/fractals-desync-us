/* One-click BibTeX and LaTeX / PGFPlots export helpers for fractals.desync.us.
 * Matches CITATION.cff metadata (Joseph Daniel Ball, ORCID 0009-0007-3980-6895,
 * Zenodo Concept DOI 10.5281/zenodo.25496500).
 * Plain ASCII. Zero client-side storage. MIT, Copyright (c) 2026 Joseph Ball.
 */

export const CITATION_META = Object.freeze({
  key: "ball_2026_fractals_desync_us",
  authorBibtex: "Ball, Joseph Daniel",
  orcid: "0009-0007-3980-6895",
  title: "fractals.desync.us: Interactive WebGL2 Directory of 14 Mathematical Instruments",
  year: "2026",
  month: "dec",
  publisher: "Zenodo",
  version: "1.3.0",
  doi: "10.5281/zenodo.25496500",
  url: "https://fractals.desync.us",
  repository: "https://github.com/desynced/fractals-desync-us",
});

export function buildBibtex(overrides = {}) {
  const m = Object.assign({}, CITATION_META, overrides || {});
  return [
    "@software{" + m.key + ",",
    "  author       = {" + m.authorBibtex + "},",
    "  title        = {{" + m.title + "}},",
    "  year         = {" + m.year + "},",
    "  month        = " + m.month + ",",
    "  publisher    = {" + m.publisher + "},",
    "  version      = {" + m.version + "},",
    "  doi          = {" + m.doi + "},",
    "  url          = {" + m.url + "},",
    "  note         = {ORCID: " + m.orcid + "}",
    "}",
  ].join("\n") + "\n";
}

export function escapeLatex(text) {
  return String(text == null ? "" : text)
    .replace(/\\/g, "\\textbackslash{}")
    .replace(/&/g, "\\&")
    .replace(/%/g, "\\%")
    .replace(/\$/g, "\\$")
    .replace(/#/g, "\\#")
    .replace(/_/g, "\\_")
    .replace(/\{/g, "\\{")
    .replace(/\}/g, "\\}")
    .replace(/~/g, "\\textasciitilde{}")
    .replace(/\^/g, "\\textasciicircum{}");
}

function fmtSci(val) {
  if (val == null || !Number.isFinite(Number(val))) return "-";
  const n = Number(val);
  if (n === 0) return "0";
  if (Math.abs(n) < 1e-3 || Math.abs(n) >= 1e4) return n.toExponential(2);
  return n.toPrecision(4);
}

export function buildLatexResidualTable(results, meta = {}) {
  const rows = Array.isArray(results) ? results : [];
  const asset = escapeLatex(meta.assetVersion || "v47");
  const commit = escapeLatex(meta.commit || "stamped-at-deploy");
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
    const resid = escapeLatex(fmtSci(r.residual));
    const tol = escapeLatex(fmtSci(r.tolerance));
    const st = r.status ? escapeLatex(r.status) : (r.ok ? "PASS" : "FAIL");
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
  const coords = rows.map((r, idx) => {
    const raw = r.residual != null && Number.isFinite(Number(r.residual)) ? Math.abs(Number(r.residual)) : 0;
    const clamped = Math.max(raw, 1e-16);
    return "(" + idx + "," + clamped.toExponential(2) + ")";
  });
  const tolCoords = rows.map((r, idx) => {
    const raw = r.tolerance != null && Number.isFinite(Number(r.tolerance)) ? Math.abs(Number(r.tolerance)) : 1e-12;
    const clamped = Math.max(raw, 1e-16);
    return "(" + idx + "," + clamped.toExponential(2) + ")";
  });
  const xticks = rows.map((_, idx) => String(idx)).join(",");
  const xlabels = labels.join(",");
  const asset = escapeLatex(meta.assetVersion || "v47");

  return [
    "% Requires: \\usepackage{pgfplots} and \\pgfplotsset{compat=1.18}",
    "\\begin{figure}[htbp]",
    "\\centering",
    "\\begin{tikzpicture}",
    "\\begin{axis}[",
    "  width=0.92\\linewidth,",
    "  height=6.2cm,",
    "  ymode=log,",
    "  ymin=1e-16,",
    "  ymax=1e-2,",
    "  ylabel={Magnitude (exact 0 clamped to 1e-16)},",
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
    "\\caption{Measured invariant residuals versus tolerance bounds for fractals.desync.us (" + asset + ").}",
    "\\label{fig:fractals-residuals}",
    "\\end{figure}",
  ].join("\n") + "\n";
}

export function buildLatexBundle(results, meta = {}) {
  return [
    "% fractals.desync.us LaTeX / PGFPlots export",
    "% DOI: " + CITATION_META.doi + " | URL: " + CITATION_META.url,
    "% Packages: \\usepackage{booktabs,pgfplots} \\pgfplotsset{compat=1.18}",
    "",
    buildLatexResidualTable(results, meta).trim(),
    "",
    buildPgfplotsSnippet(results, meta).trim(),
  ].join("\n") + "\n";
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
