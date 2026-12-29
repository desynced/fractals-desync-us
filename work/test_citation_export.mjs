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
  bibtexOptionsFromMeta,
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

// 3. Honest BibTeX (default emits v1.4.0 with Concept DOI + commit; isRelease: false emits preview)
const bibDefault = buildBibtex({ commit: "deadbeef1234" });
assert.ok(bibDefault.includes("unreleased-preview (commit deadbee)"), "default BibTeX without explicit isRelease must be unreleased preview (P28)");
assert.ok(!bibDefault.includes("version      = {1.4.0}"), "default BibTeX must not claim archived 1.4.0");
assert.ok(bibDefault.includes(CITATION_META.conceptDoi));
assert.ok(bibDefault.includes("Source commit: deadbeef1234"));
{
  const { fractals } = await import("../site/fractals/registry.js");
  const title = bibDefault.split("\n").find((l) => l.trim().startsWith("title")) || "";
  assert.ok(title.includes("Directory of " + fractals.length + " Mathematical Instruments"), "BibTeX title uses the registry size: " + title);
  assert.equal(/doi\s*=\s*\{10\.5281\/zenodo\.(?!25496500)/.test(bibDefault), false, "preview BibTeX has no version DOI");
}

const bibPreview = buildBibtex({ isRelease: false, commit: "deadbeef1234" });
assert.ok(bibPreview.includes("unreleased-preview (commit deadbee)"));
assert.ok(bibPreview.includes(CITATION_META.conceptDoi));
assert.ok(!bibPreview.includes("version      = {1.4.0}"), "unreleased preview must not claim archived 1.4.0 version");

const bibRelease = buildBibtex({ isRelease: true, releaseVersion: "1.4.0", commit: "deadbeef1234" });
assert.ok(bibRelease.includes("version      = {1.4.0}"));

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

// 5. P28: build-meta releaseStatus drives BibTeX preview vs release labeling
{
  const previewMeta = {
    assetVersion: "v52", commit: "deadbeef1234", gitCommit: "deadbeef1234", branch: "v1.3-scientific-engine",
    releaseStatus: "preview", version: "1.4.0", conceptDoi: "10.5281/zenodo.25496500", versionDoi: null,
  };
  const po = bibtexOptionsFromMeta(previewMeta);
  assert.equal(po.isRelease, false);
  assert.equal(po.versionDoi, null);
  assert.equal(po.version, "1.4.0");
  assert.equal(po.conceptDoi, "10.5281/zenodo.25496500");
  const bp = buildBibtex(po);
  assert.ok(bp.includes("version      = {unreleased-preview (commit deadbee)}"), bp);
  assert.ok(bp.includes("doi          = {10.5281/zenodo.25496500}"));
  assert.ok(bp.includes("unreleased preview, not yet archived"));

  // Missing metadata (fetch failed / committed placeholder) must stay preview.
  for (const m of [null, undefined, {}, { commit: "stamped-at-deploy" }, { releaseStatus: "Preview" }, { releaseStatus: true }]) {
    const o = bibtexOptionsFromMeta(m);
    assert.equal(o.isRelease, false, "unknown releaseStatus must not be treated as release: " + JSON.stringify(m));
    assert.ok(buildBibtex(o).includes("unreleased-preview"));
  }

  const releaseMeta = Object.assign({}, previewMeta, { branch: "main", releaseStatus: "release", versionDoi: "10.5281/zenodo.99999999" });
  const ro = bibtexOptionsFromMeta(releaseMeta);
  assert.equal(ro.isRelease, true);
  const br = buildBibtex(ro);
  assert.ok(br.includes("version      = {1.4.0}"), br);
  assert.ok(br.includes("doi          = {10.5281/zenodo.99999999}"), "release with versionDoi cites the version DOI");
  assert.ok(!br.includes("unreleased"));

  const brNoDoi = buildBibtex(bibtexOptionsFromMeta(Object.assign({}, releaseMeta, { versionDoi: null })));
  assert.ok(brNoDoi.includes("version      = {1.4.0}"));
  assert.ok(brNoDoi.includes("doi          = {10.5281/zenodo.25496500}"));

  // Call sites must route through bibtexOptionsFromMeta.
  const { readFileSync } = await import("node:fs");
  for (const f of ["../site/verify.js", "../site/labs.js", "../site/benchmarks.js"]) {
    const src = readFileSync(new URL(f, import.meta.url), "utf8");
    assert.ok(/buildBibtex\((Object\.assign\([\s\S]*?)?bibtexOptionsFromMeta\(buildMeta\)/.test(src), f + " must pass bibtexOptionsFromMeta(buildMeta) to buildBibtex");
  }
  const labs = readFileSync(new URL("../site/labs.js", import.meta.url), "utf8");
  assert.ok(labs.includes("releaseStatus:"), "labs.js must keep releaseStatus from build-meta.json");
  assert.ok(br.includes("author       = {Ball, Joseph Daniel}"), "author standardized to Joseph Daniel Ball");
  console.log("PASS P28/P31/P32 preview vs release BibTeX provenance & author");
}
