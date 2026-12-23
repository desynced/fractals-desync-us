/* Deterministic Node tests for site/fractals/gpu-verify.js and citation-export.js.
 * Covers CPU reference vectors, Float32 quantization margin, error metric math,
 * GLSL shader source sanity, report schema, unsupported/skipped capability paths,
 * and BibTeX / LaTeX / PGFPlots exports without relying on headless WebGL in CI.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import assert from "assert";
import {
  GPU_KERNELS,
  GPU_VERIFY_SCHEMA_VERSION,
  buildKernelFragmentShader,
  computeErrorMetrics,
  runGpuVerification,
} from "../site/fractals/gpu-verify.js";
import {
  CITATION_META,
  buildBibtex,
  buildLatexResidualTable,
  buildPgfplotsSnippet,
  buildLatexBundle,
  escapeLatex,
} from "../site/fractals/citation-export.js";

// 1. Verify all 5 expected kernels are registered with deterministic test vectors
const expectedIds = [
  "03-mandelbox-de",
  "04-quaternion-julia",
  "05-apollonian-fold",
  "07-lwe-basis",
  "10-fricke-vogt-cubic",
];
assert.deepStrictEqual(GPU_KERNELS.map((k) => k.id), expectedIds, "expected 5 GPU kernels");

for (const kernel of GPU_KERNELS) {
  assert(kernel.testVectors.length >= 8, kernel.id + " must have >= 8 deterministic test vectors");
  assert(kernel.tolerance > 0 && kernel.tolerance <= 1e-3, kernel.id + " tolerance in Float32 range");

  // Shader source sanity
  const frag = buildKernelFragmentShader(kernel);
  assert(frag.startsWith("#version 300 es\n"), kernel.id + " shader must declare GLSL ES 3.00");
  assert(frag.includes("precision highp float;"), kernel.id + " shader must use highp float");
  assert(frag.includes("TEST_VECS"), kernel.id + " shader must embed TEST_VECS");
  assert(frag.includes("evalKernel("), kernel.id + " shader must call evalKernel");

  // CPU reference vectors + simulated Float32 quantization check
  const n = kernel.testVectors.length;
  const cpuOut = new Float64Array(n * 4);
  const f32Out = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const out = kernel.cpuEval(kernel.testVectors[i]);
    assert.strictEqual(out.length, 4, kernel.id + " cpuEval must return 4 channels");
    for (let c = 0; c < 4; c++) {
      assert(Number.isFinite(out[c]), kernel.id + " cpuEval must be finite");
      cpuOut[i * 4 + c] = out[c];
      f32Out[i * 4 + c] = Math.fround(out[c]);
    }
  }
  const metrics = computeErrorMetrics(f32Out, cpuOut, kernel.tolerance);
  assert.strictEqual(metrics.status, "PASS", kernel.id + " Float32 quantized reference must PASS");
  assert.strictEqual(metrics.nanInfCount, 0);
  assert.strictEqual(metrics.sampleCount, n);
  assert(metrics.maxAbsError <= kernel.tolerance);
  assert(metrics.rmse >= 0 && metrics.rmse <= metrics.maxAbsError + 1e-15);
}

// 2. Spot-check exact algebraic identities in CPU references
const lweKernel = GPU_KERNELS.find((k) => k.id === "07-lwe-basis");
for (const v of lweKernel.testVectors) {
  const res = lweKernel.cpuEval(v);
  assert(res[3] < 1e-14, "Entry 07 LWE round-trip |B^-1 B v - v| must be near machine epsilon");
}

const frickeKernel = GPU_KERNELS.find((k) => k.id === "10-fricke-vogt-cubic");
const cayleyRes = frickeKernel.cpuEval([1.0, 1.0, 1.0]);
assert(Math.abs(cayleyRes[0] - (-0.25)) < 1e-15, "Entry 10 Cayley pinch F(1,1,1) = -k");
assert(Math.abs(cayleyRes[1]) < 1e-15 && Math.abs(cayleyRes[2]) < 1e-15 && Math.abs(cayleyRes[3]) < 1e-15,
  "Entry 10 Cayley pinch grad(1,1,1) must vanish identically");

// 3. Verify computeErrorMetrics on synthetic PASS, FAIL (tolerance), and FAIL (NaN/Inf)
const mPass = computeErrorMetrics([1.0, 2.0, 3.0, 4.0], [1.0 + 1e-6, 2.0, 3.0 - 1e-6, 4.0], 1e-5);
assert.strictEqual(mPass.status, "PASS");
assert.strictEqual(mPass.nanInfCount, 0);
assert(Math.abs(mPass.maxAbsError - 1e-6) < 1e-12);
assert(Math.abs(mPass.rmse - Math.sqrt((2 * 1e-12) / 4)) < 1e-12);

const mFailTol = computeErrorMetrics([1.0, 2.0, 3.0, 4.0], [1.01, 2.0, 3.0, 4.0], 1e-4);
assert.strictEqual(mFailTol.status, "FAIL");
assert(Math.abs(mFailTol.maxAbsError - 0.01) < 1e-12);

const mFailNan = computeErrorMetrics([Number.NaN, 2.0, Number.POSITIVE_INFINITY, 4.0], [1.0, 2.0, 3.0, 4.0], 1.0);
assert.strictEqual(mFailNan.status, "FAIL");
assert.strictEqual(mFailNan.nanInfCount, 2);

// 4. Verify capability detection & report schema on simulated unsupported devices
const noCanvasReport = runGpuVerification({ createCanvas: () => null, assetVersion: "v46" });
assert.strictEqual(noCanvasReport.verificationSchemaVersion, GPU_VERIFY_SCHEMA_VERSION);
assert.strictEqual(noCanvasReport.overallStatus, "SKIPPED");
assert.strictEqual(noCanvasReport.hardware.webgl2Supported, false);
assert.strictEqual(noCanvasReport.hardware.floatFboSupported, false);
assert.strictEqual(noCanvasReport.summary.skipped, 5);
assert.strictEqual(noCanvasReport.kernels.length, 5);
assert(noCanvasReport.kernels.every((k) => k.status === "SKIPPED"));

const noWebgl2Report = runGpuVerification({
  createCanvas: () => ({ getContext: () => null }),
  buildMeta: { assetVersion: "v46", commit: "stamped-at-deploy" },
});
assert.strictEqual(noWebgl2Report.overallStatus, "SKIPPED");
assert(noWebgl2Report.reason.includes("WebGL2"));
assert.strictEqual(noWebgl2Report.hardware.webgl2Supported, false);

const noFloatFboReport = runGpuVerification({
  createCanvas: () => ({
    getContext: () => ({
      RENDERER: 1,
      VENDOR: 2,
      VERSION: 3,
      getExtension: (name) => (name === "EXT_color_buffer_float" ? null : null),
      getParameter: (p) => (p === 1 ? "MockGPU" : p === 2 ? "MockVendor" : "WebGL 2.0"),
    }),
  }),
  buildMeta: { assetVersion: "v46", commit: "stamped-at-deploy" },
});
assert.strictEqual(noFloatFboReport.overallStatus, "SKIPPED");
assert.strictEqual(noFloatFboReport.hardware.webgl2Supported, true);
assert.strictEqual(noFloatFboReport.hardware.floatFboSupported, false);
assert(noFloatFboReport.reason.includes("EXT_color_buffer_float"));
assert.strictEqual(noFloatFboReport.hardware.renderer, "MockGPU");

// 5. Verify citation-export.js (BibTeX + LaTeX / PGFPlots)
const bib = buildBibtex();
assert(bib.includes("@software{" + CITATION_META.key + ","));
assert(bib.includes("10.5281/zenodo.25496500"));
assert(bib.includes("0009-0007-3980-6895"));
assert(bib.includes("https://fractals.desync.us"));

const sampleRows = [
  { entry: "07", id: "07-lwe-unimodular-dual", name: "det(B) = 1 & B^T B* = I", residual: 4.44e-16, tolerance: 1e-12, ok: true },
  { entry: "10", id: "10-fricke-trace-map", name: "I(T(x)) = I(x)", residual: 0, tolerance: 1e-9, ok: true },
];
const tableTex = buildLatexResidualTable(sampleRows, { assetVersion: "v46", commit: "stamped-at-deploy" });
assert(tableTex.includes("\\begin{tabular}") && tableTex.includes("\\toprule") && tableTex.includes("\\bottomrule"));
assert(tableTex.includes("\\&"), "ampersand must be LaTeX-escaped");
assert.strictEqual(escapeLatex("a_b^c%"), "a\\_b\\textasciicircum{}c\\%");

const pgfTex = buildPgfplotsSnippet(sampleRows, { assetVersion: "v46" });
assert(pgfTex.includes("\\begin{tikzpicture}") && pgfTex.includes("\\begin{axis}[") && pgfTex.includes("ymode=log"));

const bundle = buildLatexBundle(sampleRows, { assetVersion: "v46" });
assert(bundle.includes("\\begin{table}") && bundle.includes("\\begin{figure}"));
for (let i = 0; i < bundle.length; i++) {
  assert(bundle.charCodeAt(i) <= 127, "LaTeX bundle must be plain ASCII");
}

console.log("PASS gpu-verify (" + GPU_KERNELS.length + " kernels, 40 vectors, capability fallback, BibTeX/LaTeX)");
