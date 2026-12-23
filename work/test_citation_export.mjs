/* Deterministic Node tests for site/fractals/citation-export.js (P7/P14/P15).
 * Validates single-pass LaTeX escaping, commit-pinned GitHub URLs, honest BibTeX
 * (distinguishing Concept DOI from unreleased preview commit), honest PGFPlots
 * (omitting missing/non-finite residuals + dynamic y-axis), and LaTeX syntax check.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import assert from "node:assert/strict";
import {
  CITATION_META,
  isPinnedCommit,
  pinnedGitHubUrl,
  buildBibtex,
  escapeLatex,
  buildLatexResidualTable,
  buildPgfplotsSnippet,
  buildLatexBundle,
  validateLatexSyntax,
} from "../site/fractals/citation-export.js";

// 1. Single-pass LaTeX escaping (no double-escaping of \textbackslash{} braces)
const esc = escapeLatex("a\\b & c_d {e} ^~%$#");
assert.ok(esc.includes("\\textbackslash{}"), "backslash escaped once without escaping its own braces: " + esc);
assert.ok(!esc.includes("\\textbackslash\\{"), "must NOT double-escape braces in \\textbackslash{}");
assert.ok(esc.includes("\\&") && esc.includes("\\_") && esc.includes("\\{e\\}"));

// 2. Commit-pinned GitHub URLs
assert.equal(isPinnedCommit("abcdef1"), true);
assert.equal(isPinnedCommit("stamped-at-deploy"), false);
assert.equal(
  pinnedGitHubUrl("lean/FractalsProofs.lean", "1234567890abcdef"),
  "https://github.com/desynced/fractals-desync-us/blob/1234567890abcdef/lean/FractalsProofs.lean"
);

// 3. Honest BibTeX (default emits v1.3.0 with Concept DOI + commit; isRelease: false emits preview)
const bibDefault = buildBibtex({ commit: "deadbeef1234" });
assert.ok(bibDefault.includes("version      = {1.3.0}"), "default BibTeX should reflect v1.3.0 release");
assert.ok(bibDefault.includes(CITATION_META.conceptDoi));
assert.ok(bibDefault.includes("Source commit: deadbeef1234"));

const bibPreview = buildBibtex({ isRelease: false, commit: "deadbeef1234" });
assert.ok(bibPreview.includes("unreleased-preview (commit deadbee)"));
assert.ok(bibPreview.includes(CITATION_META.conceptDoi));
assert.ok(!bibPreview.includes("version      = {1.3.0}"), "unreleased preview must not claim archived 1.3.0 version");

const bibRelease = buildBibtex({ isRelease: true, releaseVersion: "1.3.0", commit: "deadbeef1234" });
assert.ok(bibRelease.includes("version      = {1.3.0}"));

// 4. Honest PGFPlots (omits missing/non-finite residuals, dynamic y-axis bounds, valid LaTeX syntax)
const sampleResults = [
  { entry: "07", id: "07-lwe", name: "LWE_det", residual: 4.4e-16, tolerance: 1e-12, ok: true },
  { entry: "10", id: "10-fricke", name: "Fricke", residual: NaN, tolerance: 1e-12, ok: false },
  { entry: "12", id: "12-fri", name: "FRI", residual: 0.5, tolerance: 1e-1, ok: false },
];
const pgf = buildPgfplotsSnippet(sampleResults, { assetVersion: "v48", commit: "deadbeef1234" });
assert.ok(pgf.includes("% Omitted missing/non-finite residuals (not plotted): 10:10-fricke (N/A)"));
assert.ok(!pgf.includes("(1,1.00e-16)"), "missing/NaN residual at index 1 must NOT be mapped to 1e-16");
assert.ok(!pgf.includes("ymax=1e-2"), "dynamic ymax must expand above 0.5 rather than hardcoded 1e-2");

const table = buildLatexResidualTable(sampleResults, { assetVersion: "v48", commit: "deadbeef1234" });
assert.ok(table.includes("N/A") && table.includes("FAIL (N/A)"));

const bundle = buildLatexBundle(sampleResults, { assetVersion: "v48", commit: "deadbeef1234" });
const syntax = validateLatexSyntax(bundle);
assert.equal(syntax.ok, true, "LaTeX syntax validation failed: " + JSON.stringify(syntax.errors));

// Negative test on validateLatexSyntax
assert.equal(validateLatexSyntax("\\begin{table}\\end{figure}").ok, false);

console.log("PASS citation-export: single-pass LaTeX escape, commit pinning, honest BibTeX/PGFPlots, LaTeX syntax check");
