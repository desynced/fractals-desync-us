/* Deterministic Node tests for site/fractals/benchmarks.js (P18 + P22).
 * Validates recipe schemas, Quick/Scientific presets, P50/P95/P99 stats math,
 * EXT_disjoint_timer_query disjoint filtering, CPU benchmark execution,
 * all 3 GPU execution paths (success, CPU_ONLY/unsupported, injected GPU exception),
 * distinct CPU/GPU residuals, non-undefined cpuSamples, and JSON/LaTeX export.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import assert from "node:assert/strict";
import {
  BENCHMARK_SCHEMA_VERSION,
  BENCHMARK_RECIPES,
  BENCHMARK_PRESETS,
  resolveBenchmarkPreset,
  computePercentile,
  computeTimingStats,
  filterTimerQuerySamples,
  createGpuResult,
  classifyGpuVerificationStatus,
  runCpuBenchmark,
  runBenchmarkSuite,
  buildBenchmarkLatex,
} from "../site/fractals/benchmarks.js";

// 1. Recipe schema & presets validation
assert.equal(BENCHMARK_SCHEMA_VERSION, 2);
assert.ok(BENCHMARK_RECIPES.length >= 5, "expected at least 5 benchmark recipes");
assert.equal(BENCHMARK_PRESETS.quick.gpuWarmup, 10);
assert.equal(BENCHMARK_PRESETS.quick.gpuPasses, 30);
assert.equal(BENCHMARK_PRESETS.scientific.gpuWarmup, 30);
assert.equal(BENCHMARK_PRESETS.scientific.gpuPasses, 200);
assert.equal(resolveBenchmarkPreset("scientific").id, "scientific");
assert.equal(resolveBenchmarkPreset("unknown").id, "quick");

const ids = new Set();
for (const r of BENCHMARK_RECIPES) {
  assert.ok(r.id && !ids.has(r.id), "unique recipe id: " + r.id);
  ids.add(r.id);
  assert.match(r.entry, /^\d{2}$/, "two-digit entry code");
  assert.ok(typeof r.slug === "string" && r.slug.length > 0);
  assert.ok(typeof r.title === "string" && r.title.length > 0);
  assert.ok(typeof r.cpuEval === "function");
  assert.ok(typeof r.glslKernel === "string" && r.glslKernel.includes("evalScalar"));
  assert.ok(r.tolResidual > 0 && r.tolResidual < 1);
}

// 2. Percentile and timing stats math
assert.equal(computePercentile([], 50), null);
assert.equal(computePercentile([4.2], 95), 4.2);
assert.equal(computePercentile([1, 2, 3, 4, 5], 50), 3);
assert.ok(Math.abs(computePercentile([10, 20, 30, 40, 50], 95) - 48) < 1e-9);

const stats = computeTimingStats([5.0, 1.0, 3.0, 2.0, 4.0, NaN, -1]);
assert.equal(stats.count, 5);
assert.equal(stats.minMs, 1.0);
assert.equal(stats.medianMs, 3.0);
assert.equal(stats.maxMs, 5.0);
assert.equal(stats.meanMs, 3.0);
assert.ok(stats.p95Ms >= 4.5 && stats.p95Ms <= 5.0);
assert.ok(stats.p99Ms >= stats.p95Ms && stats.p99Ms <= 5.0, "p99Ms must be >= p95Ms");

// 3. Disjoint timer query filtering
const filtered = filterTimerQuerySamples([
  { elapsedNs: 1_500_000, disjoint: false, available: true },
  { elapsedNs: 2_000_000, disjoint: true, available: true },
  { elapsedNs: 2_500_000, disjoint: false, available: false },
  { elapsedNs: 3_000_000, disjoint: false, available: true },
  { elapsedNs: -10, disjoint: false, available: true },
]);
assert.equal(filtered.totalSubmitted, 5);
assert.equal(filtered.validTimerQueries, 2);
assert.equal(filtered.disjointQueries, 1);
assert.equal(filtered.unavailableQueries, 2);
assert.equal(filtered.discardedDisjoint, 1);
assert.equal(filtered.discardedUnavailable, 2);
assert.deepEqual(filtered.validMs, [1.5, 3.0]);

// 4. Deterministic CPU benchmark execution
for (const r of BENCHMARK_RECIPES) {
  const res = runCpuBenchmark(r, { cpuIters: 256 });
  assert.equal(res.nanInfCount, 0, "no NaN/Inf for " + r.id);
  assert.ok(res.opsPerSec > 0 && Number.isFinite(res.opsPerSec), "positive ops/s for " + r.id);
  assert.equal(res.maxResidual, 0, "CPU self-determinism residual 0 for " + r.id);
  assert.equal(res.repeatabilityResidual, 0);
  assert.equal(res.samples, res.totalOps);
  assert.ok(res.totalOps >= 256);
  assert.equal(res.ok, true, "CPU benchmark passes for " + r.id);
}

// 5. Path A: CPU_ONLY / unsupported WebGL2 path (never substitutes cpu.maxResidual for gpuCpuAgreementResidual)
const cpuOnlyReport = await runBenchmarkSuite({
  mode: "cpu-only",
  preset: "quick",
  cpuIters: 256,
  buildMeta: { assetVersion: "v49", commit: "testsha123", branch: "v1.3-scientific-engine" },
});
assert.equal(cpuOnlyReport.schemaVersion, 2);
assert.equal(cpuOnlyReport.kind, "fractals-hardware-benchmark");
assert.equal(cpuOnlyReport.workloadScope, "representative-math-kernels");
assert.equal(cpuOnlyReport.preset, "quick");
assert.equal(cpuOnlyReport.provenance.assetVersion, "v49");
assert.equal(cpuOnlyReport.provenance.commit, "testsha123");
assert.equal(cpuOnlyReport.summary.totalRecipes, BENCHMARK_RECIPES.length);
assert.equal(cpuOnlyReport.summary.failed, 0);
assert.equal(cpuOnlyReport.hardware.timingSource, "cpu-only");
for (const row of cpuOnlyReport.results) {
  assert.equal(row.gpuExecuted, false);
  assert.equal(row.floatReadbackSupported, false);
  assert.equal(row.gpuVerificationStatus, "CPU_ONLY");
  assert.equal(row.cpuRepeatabilityResidual, 0);
  assert.equal(row.gpuCpuAgreementResidual, null, "must NEVER substitute cpu repeatability residual for gpu/cpu residual");
  assert.equal(row.maxResidual, null);
  assert.equal(typeof row.recipe.cpuSamples, "number");
  assert.ok(row.recipe.cpuSamples >= 256, "cpuSamples must not be undefined");
  assert.equal(row.cpuSamples, row.cpuTotalOps);
  assert.equal(row.renderedPixels, 0);
  assert.equal(row.numericallySampledPixels, 0);
  assert.equal(row.channelsVerified, 0);
  assert.equal(row.validTimerQueries, 0);
  assert.equal(row.disjointQueries, 0);
  assert.equal(row.unavailableQueries, 0);
  assert.equal(row.timerExtensionAvailable, false);
  assert.equal(row.usedFrameClockFallback, false);
}

// 6. Path B: Injected GPU exception path (must NEVER throw secondary TypeError)
const errReport = await runBenchmarkSuite({
  preset: "quick",
  cpuIters: 256,
  envOverride: { gl: {}, canvas: null, extTimer: null, floatFboSupported: true, renderer: "mock-gpu", vendor: "mock" },
  gpuRunner: async () => {
    throw new Error("Simulated WebGL2 FBO incomplete");
  },
});
assert.equal(errReport.summary.failed, BENCHMARK_RECIPES.length);
for (const row of errReport.results) {
  assert.equal(row.gpuExecuted, false);
  assert.equal(row.floatReadbackSupported, false);
  assert.equal(row.gpuVerificationStatus, "ERROR");
  assert.equal(row.gpuCpuAgreementResidual, null);
  assert.equal(row.cpuRepeatabilityResidual, 0);
  assert.equal(row.cpuSubmissionMedianMs, null);
  assert.equal(row.gpuExecutionMedianMs, null);
  assert.equal(row.endToEndMedianMs, null);
  assert.ok(row.gpuError.includes("Simulated WebGL2 FBO incomplete"));
  assert.equal(row.ok, false);
}

// 7. Path C: Mocked GPU success path (float readback + timer query telemetry + UNVERIFIED check)
const successReport = await runBenchmarkSuite({
  preset: "scientific",
  cpuIters: 256,
  envOverride: { gl: {}, canvas: null, extTimer: {}, floatFboSupported: true, renderer: "mock-gpu", vendor: "mock" },
  gpuRunner: async (_env, recipe, opts) => createGpuResult({
    executed: true,
    timingSource: "EXT_disjoint_timer_query_webgl2",
    gpuTimerSupported: true,
    timerExtensionAvailable: true,
    usedFrameClockFallback: false,
    floatReadbackSupported: true,
    gridSize: opts.gridSize,
    sampleCount: opts.gpuPasses,
    renderedPixels: opts.gridSize * opts.gridSize,
    numericallySampledPixels: 256,
    channelsVerified: 1,
    shaderCompileMs: 1.25,
    timeToFirstFrameMs: 2.5,
    cpuSubmissionStats: computeTimingStats([0.1, 0.2, 0.15]),
    gpuExecutionStats: computeTimingStats([0.8, 0.9, 1.0]),
    endToEndFrameStats: computeTimingStats([1.1, 1.2, 1.3]),
    validTimerQueries: 198,
    disjointQueries: 1,
    unavailableQueries: 1,
    maxResidual: recipe.tolResidual * 0.25,
    nanInfCount: 0,
  }),
});
assert.equal(successReport.summary.passed, BENCHMARK_RECIPES.length);
assert.equal(successReport.summary.failed, 0);
assert.equal(successReport.preset, "scientific");
for (const row of successReport.results) {
  assert.equal(row.gpuExecuted, true);
  assert.equal(row.floatReadbackSupported, true);
  assert.equal(row.gpuVerificationStatus, "PASS");
  assert.equal(row.renderedPixels, 16384);
  assert.equal(row.numericallySampledPixels, 256);
  assert.equal(row.channelsVerified, 1);
  assert.equal(row.validTimerQueries, 198);
  assert.equal(row.disjointQueries, 1);
  assert.equal(row.unavailableQueries, 1);
  assert.equal(row.timerExtensionAvailable, true);
  assert.equal(row.usedFrameClockFallback, false);
  assert.ok(row.gpuCpuAgreementResidual > 0 && row.gpuCpuAgreementResidual < row.tolResidual);
  assert.equal(row.cpuRepeatabilityResidual, 0);
  assert.equal(row.sampleCount, 200);
}

// Also verify UNVERIFIED & FAIL classification directly
assert.equal(classifyGpuVerificationStatus({ executed: true, floatReadbackSupported: false, maxResidual: null, nanInfCount: 0 }, null, 1e-4), "UNVERIFIED");
assert.equal(classifyGpuVerificationStatus({ executed: true, floatReadbackSupported: true, maxResidual: 1e-2, nanInfCount: 0 }, null, 1e-4), "FAIL");

// 8. LaTeX export
const tex = buildBenchmarkLatex(successReport);
assert.ok(tex.includes("\\begin{tabular}"));
assert.ok(tex.includes("Mandelbox Cathedral DE"));
assert.ok(tex.includes("P99 (ms)"));

console.log("PASS test_benchmarks.mjs: presets, P50/P95/P99, timer query telemetry, CPU_ONLY/ERROR/PASS paths, distinct residuals, LaTeX verified");
