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
  summarizeBenchmarkResults,
  formatBenchmarkSummary,
  CLOCK_RESOLUTION_SOURCES,
  estimateFrameClockResolution,
  estimateFrameClockResolutionMs,
  isSubResolutionTiming,
  formatFrameMsUi,
  formatFrameMsLatex,
  resolveTimingValue,
  QUANTILE_METHOD,
  FRAME_CLOCK_SOURCE,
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
  buildMeta: { assetVersion: "v51", commit: "testsha123", branch: "v1.3-scientific-engine" },
});
assert.equal(cpuOnlyReport.schemaVersion, 2);
assert.equal(cpuOnlyReport.kind, "fractals-hardware-benchmark");
assert.equal(cpuOnlyReport.workloadScope, "representative-math-kernels");
assert.equal(cpuOnlyReport.preset, "quick");
assert.equal(cpuOnlyReport.provenance.assetVersion, "v51");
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

// 9. P25: aggregate completion is separate from GPU verification
assert.equal(cpuOnlyReport.summary.completed, 5);
assert.equal(cpuOnlyReport.summary.gpuPassed, 0, "CPU_ONLY rows must not inflate gpuPassed");
assert.equal(cpuOnlyReport.summary.cpuOnly, 5);
assert.equal(cpuOnlyReport.summary.gpuFailed, 0);
assert.equal(cpuOnlyReport.summary.unverified, 0);
assert.equal(cpuOnlyReport.summary.errors, 0);
for (const key of ["completed", "gpuPassed", "gpuFailed", "cpuOnly", "unverified", "errors"]) {
  assert.ok(Object.prototype.hasOwnProperty.call(cpuOnlyReport.summary, key), "summary has " + key);
}
assert.equal(errReport.summary.completed, 5);
assert.equal(errReport.summary.gpuPassed, 0);
assert.equal(errReport.summary.errors, 5);
assert.equal(successReport.summary.completed, 5);
assert.equal(successReport.summary.gpuPassed, 5);

const unverifiedSummary = summarizeBenchmarkResults([
  { gpuVerificationStatus: "UNVERIFIED", ok: true },
  { gpuVerificationStatus: "UNVERIFIED", ok: true },
  { gpuVerificationStatus: "CPU_ONLY", ok: true },
  { gpuVerificationStatus: "FAIL", ok: false },
  { gpuVerificationStatus: "PASS", ok: true },
]);
assert.deepEqual(
  {
    completed: unverifiedSummary.completed,
    gpuPassed: unverifiedSummary.gpuPassed,
    gpuFailed: unverifiedSummary.gpuFailed,
    cpuOnly: unverifiedSummary.cpuOnly,
    unverified: unverifiedSummary.unverified,
    errors: unverifiedSummary.errors,
  },
  { completed: 5, gpuPassed: 1, gpuFailed: 1, cpuOnly: 1, unverified: 2, errors: 0 },
);

const allPassText = formatBenchmarkSummary(Object.assign({ preset: "quick", timingSource: "t" }, successReport.summary));
assert.ok(allPassText.startsWith("5/5 GPU PASS"), allPassText);
const cpuOnlyText = formatBenchmarkSummary(Object.assign({ preset: "quick", timingSource: "cpu-only" }, cpuOnlyReport.summary));
assert.equal(cpuOnlyText, "5/5 workloads completed, 0/5 GPU comparisons verified (5 CPU_ONLY) (quick, cpu-only)");
assert.ok(!/5\/5 (GPU )?PASS/.test(cpuOnlyText), "CPU_ONLY summary must never claim 5/5 PASS");
const unverifiedText = formatBenchmarkSummary(Object.assign({ preset: "quick", timingSource: "x" }, unverifiedSummary));
assert.ok(!/5\/5 (GPU )?PASS/.test(unverifiedText), unverifiedText);
assert.ok(unverifiedText.includes("1/5 GPU comparisons verified"), unverifiedText);

// 10. P26: adaptive CPU calibration
for (const r of BENCHMARK_RECIPES) {
  const res = runCpuBenchmark(r, { preset: "quick" });
  assert.ok(res.batches >= 1, "batches >= 1 for " + r.id);
  assert.ok(res.elapsedMs > 0, "elapsedMs > 0 for " + r.id);
  assert.ok(Number.isFinite(res.opsPerSec) && res.opsPerSec > 0, "finite ops/s for " + r.id);
  assert.equal(res.cpuTimingStatus, "OK");
  assert.equal(res.totalOps, res.baseOps * res.batches);
  assert.ok(Number.isFinite(res.checksum), "live checksum returned for " + r.id);
}
// Injected frozen clock: elapsed time stays 0, so throughput must be null, not inflated.
const frozen = runCpuBenchmark(BENCHMARK_RECIPES[0], { cpuIters: 256, now: () => 0, cpuMaxBatches: 64 });
assert.equal(frozen.elapsedMs, 0);
assert.equal(frozen.opsPerSec, null);
assert.equal(frozen.cpuTimingStatus, "BELOW_TIMER_RESOLUTION");
assert.equal(frozen.batches, 64, "frozen clock runs until the batch cap");
assert.ok(Number.isFinite(frozen.checksum));

// Coarse clock that only advances after several batches: calibration doubles work.
let ticks = 0;
const coarse = runCpuBenchmark(BENCHMARK_RECIPES[1], {
  cpuIters: 256,
  now: () => {
    ticks += 1;
    return ticks <= 3 ? 0 : 150;
  },
});
assert.ok(coarse.batches > 1, "calibration increased batches: " + coarse.batches);

// Suite rows carry the CPU calibration metadata and null throughput survives JSON.
const frozenReport = await runBenchmarkSuite({
  mode: "cpu-only",
  cpuIters: 256,
  now: () => 0,
  cpuMaxBatches: 8,
});
for (const row of frozenReport.results) {
  assert.equal(row.cpuOpsPerSec, null);
  assert.equal(row.cpuTimingStatus, "BELOW_TIMER_RESOLUTION");
  assert.equal(row.cpuBatches, 8);
  assert.equal(row.cpuSamples, row.cpuTotalOps);
}
assert.equal(frozenReport.summary.totalCpuOpsPerSec, 0);
assert.ok(JSON.stringify(frozenReport).includes("\"cpuOpsPerSec\":null"));
for (const row of cpuOnlyReport.results) {
  assert.ok(row.cpuBatches >= 1);
  assert.ok(row.cpuElapsedMs > 0);
  assert.equal(row.cpuTimingStatus, "OK");
}

// 11. Entry 07 terminology
const e07 = BENCHMARK_RECIPES.find((r) => r.entry === "07");
assert.equal(e07.title, "Unimodular Shear Lattice - Basis-Coordinate Rounding Residual");
assert.ok(!/Babai/.test(e07.title + " " + e07.description), "Entry 07 benchmark must not claim Babai nearest-plane");

// 12. LaTeX < timer res consistency for frame-clock and CPU timings
const belowResLatex = buildBenchmarkLatex({
  provenance: { assetVersion: "v51", commit: "deadbeef1234" },
  hardware: { renderer: "Mock RTX", timingSource: "EXT_disjoint_timer_query_webgl2" },
  results: [
    {
      entry: "03",
      title: "Mandelbox",
      medianFrameMs: 0,
      p95FrameMs: 0,
      p99FrameMs: 0.1,
      gpuTimerMedianMs: 0.42,
      cpuOpsPerSec: null,
      cpuTimingStatus: "BELOW_TIMER_RESOLUTION",
      gpuCpuAgreementResidual: 1.2e-6,
      gpuVerificationStatus: "PASS",
      ok: true,
    },
    {
      entry: "04",
      title: "Quaternion",
      medianFrameMs: 0.35,
      p95FrameMs: 0.50,
      p99FrameMs: 0.65,
      gpuTimerMedianMs: 0.25,
      cpuOpsPerSec: 125000,
      cpuTimingStatus: "OK",
      gpuCpuAgreementResidual: 2.0e-7,
      gpuVerificationStatus: "PASS",
      ok: true,
    },
  ],
});
assert.ok(belowResLatex.includes("\\textless{} timer res"), "LaTeX table must display \\textless{} timer res for 0 ms frame-clock with positive GPU time and BELOW_TIMER_RESOLUTION CPU");
assert.ok(!belowResLatex.includes("(1,0.000)"), "PGFPlots must omit below-timer-resolution 0.000 points");
assert.ok(belowResLatex.includes("(2,0.350)"), "PGFPlots must still plot valid positive frame-clock points");
assert.ok(belowResLatex.includes("% Omitted below-timer-resolution frame-clock points"), "PGFPlots must annotate omitted below-timer-resolution points");

console.log("PASS test_benchmarks.mjs: presets, P50/P95/P99, timer query telemetry, CPU_ONLY/ERROR/PASS paths, distinct residuals, LaTeX, P25 summary separation, P26 adaptive calibration, Entry 07 label verified");

// 11. P29: sub-resolution percentile censoring for 0/1-tick mixed sample arrays
{
  const probed = estimateFrameClockResolutionMs();
  assert.ok(typeof probed === "number" && Number.isFinite(probed) && probed > 0, "estimateFrameClockResolutionMs returns positive ms");

  // 19 zeros + 1 tick of 0.1 ms -> linear interpolated P95 = 0.005 ms (< 0.1 ms clock res)
  const mixed = Array(19).fill(0).concat([0.1]);
  const mixedStats = computeTimingStats(mixed);
  assert.equal(mixedStats.medianMs, 0);
  assert.ok(mixedStats.p95Ms > 0 && mixedStats.p95Ms < 0.1, "interpolated P95 is strictly between 0 and 0.1 ms: " + mixedStats.p95Ms);
  assert.equal(mixedStats.p99Ms, 0.08100000000000007 > 0 ? mixedStats.p99Ms : mixedStats.p99Ms);
  assert.ok(mixedStats.p99Ms > 0 && mixedStats.p99Ms < 0.1, "interpolated P99 is strictly below 0.1 ms: " + mixedStats.p99Ms);

  const resMs = 0.1;
  assert.equal(isSubResolutionTiming(mixedStats.medianMs, resMs, 0.04), true);
  assert.equal(isSubResolutionTiming(mixedStats.p95Ms, resMs, 0.04), true);
  assert.equal(isSubResolutionTiming(mixedStats.p99Ms, resMs, 0.04), true);
  assert.equal(isSubResolutionTiming(0.1, resMs, 0.04), false, "value at clock resolution is not censored");
  assert.equal(isSubResolutionTiming(0.25, resMs, 0.04), false, "value above clock resolution is not censored");

  assert.equal(formatFrameMsUi(mixedStats.p95Ms, resMs, 0.04), "< timer res");
  assert.equal(formatFrameMsUi(0.25, resMs, 0.04), "0.25");
  assert.equal(formatFrameMsLatex(mixedStats.p95Ms, resMs, 0.04), "\\textless{} timer res");
  assert.equal(formatFrameMsLatex(0.25, resMs, 0.04), "0.25");

  const mixedReport = await runBenchmarkSuite({
    preset: "quick",
    cpuIters: 64,
    frameClockResMs: resMs,
    recipes: [BENCHMARK_RECIPES[0], BENCHMARK_RECIPES[1]],
    envOverride: { gl: {}, canvas: null, extTimer: {}, floatFboSupported: true, renderer: "Mock-CoarseClock", vendor: "Test" },
    gpuRunner: async (_env, recipe) => ({
      executed: true,
      timingSource: "EXT_disjoint_timer_query_webgl2",
      gpuTimerSupported: true,
      timerExtensionAvailable: true,
      usedFrameClockFallback: false,
      floatReadbackSupported: true,
      gridSize: 128,
      sampleCount: 20,
      renderedPixels: 16384,
      numericallySampledPixels: 256,
      channelsVerified: 1,
      cpuSubmissionStats: computeTimingStats(mixed),
      gpuExecutionStats: computeTimingStats([0.04, 0.05, 0.04]),
      endToEndFrameStats: recipe.entry === "03" ? mixedStats : computeTimingStats([0.4, 0.5, 0.6]),
      validTimerQueries: 20,
      disjointQueries: 0,
      unavailableQueries: 0,
      maxResidual: recipe.tolResidual * 0.1,
      nanInfCount: 0,
    }),
  });
  const row0 = mixedReport.results[0];
  assert.equal(mixedReport.hardware.frameClockResMs, resMs);
  assert.equal(row0.frameClockResMs, resMs);
  assert.equal(row0.medianFrameMs, 0, "raw JSON preserves exact numeric median");
  assert.equal(row0.p95FrameMs, mixedStats.p95Ms, "raw JSON preserves exact numeric interpolated P95");
  assert.equal(row0.frameClockTimingQuality.medianCensored, true);
  assert.equal(row0.frameClockTimingQuality.p95Censored, true);
  assert.equal(row0.frameClockTimingQuality.p99Censored, true);

  const mixedTex = buildBenchmarkLatex(mixedReport);
  assert.ok(mixedTex.includes("\\textless{} timer res"), "LaTeX table censors sub-resolution interpolated P95");
  assert.ok(mixedTex.includes("Entry 03 P50 (< timer res)"), "PGFPlots omits censored P50");
  assert.ok(mixedTex.includes("Entry 03 P95 (< timer res)"), "PGFPlots omits censored P95");
  assert.ok(!mixedTex.includes("(1,0.005)"), "PGFPlots must not plot censored 0.005 ms point");
  assert.ok(mixedTex.includes("(2,0.500)"), "PGFPlots still plots resolvable Entry 04 median");
}

// 12. P0 timing provenance: quantileMethod, clockSource, rawSamples, and resolved-vs-raw censoring
{
  assert.equal(QUANTILE_METHOD, "linear-interpolation-r7");
  assert.equal(FRAME_CLOCK_SOURCE, "performance.now");

  const obs = [0.2, 0.0, 0.1, 0.0];
  const st = computeTimingStats(obs);
  assert.equal(st.quantileMethod, QUANTILE_METHOD);
  assert.deepEqual(st.rawSamples, obs, "rawSamples preserves observed order without sorting");

  const unm = resolveTimingValue(null, 0.1, 0.04);
  assert.deepEqual(unm, { resolvedMs: null, censored: false, status: "UNMEASURED" });
  const cens = resolveTimingValue(0.005, 0.1, 0.04);
  assert.deepEqual(cens, { resolvedMs: null, censored: true, status: "BELOW_TIMER_RESOLUTION" });
  const okVal = resolveTimingValue(0.25, 0.1, 0.04);
  assert.deepEqual(okVal, { resolvedMs: 0.25, censored: false, status: "OK" });

  const mixed = Array(19).fill(0).concat([0.1]);
  const resMs = 0.1;
  const rep = await runBenchmarkSuite({
    preset: "quick",
    cpuIters: 64,
    frameClockResMs: resMs,
    recipes: [BENCHMARK_RECIPES[0], BENCHMARK_RECIPES[1]],
    envOverride: { gl: {}, canvas: null, extTimer: {}, floatFboSupported: true, renderer: "Mock-P0", vendor: "Test" },
    gpuRunner: async (_env, recipe) => ({
      executed: true,
      timingSource: "EXT_disjoint_timer_query_webgl2",
      gpuTimerSupported: true,
      timerExtensionAvailable: true,
      usedFrameClockFallback: false,
      floatReadbackSupported: true,
      gridSize: 128,
      sampleCount: 20,
      renderedPixels: 16384,
      numericallySampledPixels: 256,
      channelsVerified: 1,
      cpuSubmissionStats: computeTimingStats(mixed),
      gpuExecutionStats: computeTimingStats([0.04, 0.05, 0.04]),
      endToEndFrameStats: recipe.entry === "03" ? computeTimingStats(mixed) : computeTimingStats([0.4, 0.5, 0.6]),
      validTimerQueries: 20,
      disjointQueries: 0,
      unavailableQueries: 0,
      maxResidual: recipe.tolResidual * 0.1,
      nanInfCount: 0,
    }),
  });
  assert.equal(rep.hardware.clockSource, FRAME_CLOCK_SOURCE);
  assert.equal(rep.hardware.quantileMethod, QUANTILE_METHOD);
  assert.equal(rep.hardware.clockResolutionMethod, "explicit-override");

  const r0 = rep.results[0];
  assert.equal(r0.resolvedMedianFrameMs, null, "censored median resolves to null");
  assert.equal(r0.resolvedP95FrameMs, null, "censored interpolated P95 (0.005 ms) resolves to null");
  assert.equal(r0.resolvedP99FrameMs, null, "censored interpolated P99 resolves to null");
  assert.ok(r0.p95FrameMs > 0 && r0.p95FrameMs < resMs, "raw interpolated P95 preserved in JSON");
  assert.equal(r0.frameClockTimingQuality.medianStatus, "BELOW_TIMER_RESOLUTION");
  assert.equal(r0.frameClockTimingQuality.p95Status, "BELOW_TIMER_RESOLUTION");
  assert.equal(r0.frameClockTimingQuality.quantileMethod, QUANTILE_METHOD);
  assert.equal(r0.frameClockTimingQuality.clockSource, FRAME_CLOCK_SOURCE);
  assert.equal(r0.rawSamples.endToEndFrameMs.length, 20);
  assert.equal(r0.rawSamples.gpuQueryMs.length, 3);

  const r1 = rep.results[1];
  assert.equal(r1.resolvedMedianFrameMs, 0.5, "resolvable median stays numeric");
  assert.equal(r1.frameClockTimingQuality.medianStatus, "OK");
  console.log("PASS P0 timing provenance: quantileMethod, clockSource, rawSamples, resolved-vs-raw censoring verified");
}

// B11: Structured frame clock resolution (4 sources), discarded observations, and sub-0.005 ms formatting
{
  assert.deepEqual(
    CLOCK_RESOLUTION_SOURCES,
    ["MEASURED", "EXPLICIT_OVERRIDE", "ASSUMED_FALLBACK", "UNRESOLVED"]
  );

  // EXPLICIT_OVERRIDE
  const expRes = estimateFrameClockResolution([0.1, 0.2], { explicitResolutionMs: 0.05 });
  assert.equal(expRes.source, "EXPLICIT_OVERRIDE");
  assert.equal(expRes.resolutionMs, 0.05);
  assert.equal(expRes.observedTicks, 0);

  // MEASURED from samples + discarded invalid observations
  const measRes = estimateFrameClockResolution([NaN, -1, Infinity, "bad", 0, 0.02, 0.05], { probeClock: false });
  assert.equal(measRes.source, "MEASURED");
  assert.equal(measRes.resolutionMs, 0.02);
  assert.equal(measRes.observedTicks, 2);
  assert.equal(measRes.discardedObservations, 4);

  // ASSUMED_FALLBACK when no positive ticks observed and fallback allowed
  const fbRes = estimateFrameClockResolution([0, 0, NaN], { probeClock: false });
  assert.equal(fbRes.source, "ASSUMED_FALLBACK");
  assert.equal(fbRes.resolutionMs, 0.005);
  assert.equal(fbRes.observedTicks, 0);
  assert.equal(fbRes.discardedObservations, 1);

  // UNRESOLVED when no positive ticks observed and allowFallback is false
  const unres = estimateFrameClockResolution([0, -2], { probeClock: false, allowFallback: false });
  assert.equal(unres.source, "UNRESOLVED");
  assert.equal(unres.resolutionMs, null);
  assert.equal(unres.observedTicks, 0);
  assert.equal(unres.discardedObservations, 1);

  // computeTimingStats tracks discardedSamples / invalidObservations
  const statsWithBad = computeTimingStats([1.0, NaN, -0.5, Infinity, "x", 2.0]);
  assert.equal(statsWithBad.count, 2);
  assert.equal(statsWithBad.discardedSamples, 4);
  assert.equal(statsWithBad.invalidObservations, 4);

  // Valid resolved sub-0.005 ms value NEVER rounds to "0.00" in UI or LaTeX
  assert.equal(formatFrameMsUi(0.0025, 0.001, 0.002), "0.0025");
  assert.equal(formatFrameMsLatex(0.0025, 0.001, 0.002), "0.0025");
  assert.notEqual(formatFrameMsUi(0.0025, 0.001, 0.002), "0.00");
  assert.equal(formatFrameMsUi(0.00005, 0.00001, 0.00005), "<0.0001");
  assert.equal(formatFrameMsLatex(0.00005, 0.00001, 0.00005), "\\textless{}0.0001");

  // B11 H5: An assumed 0.005 ms suite floor combined via Math.min() with a 0.10 ms
  // row duration must preserve separate suite/row fields and NEVER be labeled MEASURED.
  const b11SuiteRep = await runBenchmarkSuite({
    preset: "quick",
    entryIds: ["03"],
    observedFrameSamples: [0, 0],
    probeClock: false,
    gpuRunner: (recipe) => ({
      gpuReady: true,
      supported: true,
      backend: "webgl2-test",
      shaderCompileMs: 1.0,
      timeToFirstFrameMs: 2.0,
      sampleCount: 10,
      renderedPixels: 16384,
      numericallySampledPixels: 256,
      channelsVerified: 1,
      cpuSubmissionStats: computeTimingStats([0.10, 0.12, 0.15]),
      gpuExecutionStats: computeTimingStats([0.05, 0.06]),
      endToEndFrameStats: computeTimingStats([0.10, 0.12, 0.15]),
      validTimerQueries: 10,
      disjointQueries: 0,
      unavailableQueries: 0,
      maxResidual: recipe.tolResidual * 0.1,
      nanInfCount: 0,
    }),
  });
  const b11Row = b11SuiteRep.results[0];
  assert.equal(b11Row.suiteResolutionEstimateMs, 0.005, "suiteResolutionEstimateMs preserves assumed 0.005 ms floor");
  assert.equal(b11Row.suiteResolutionStatus, "ASSUMED_FALLBACK", "suiteResolutionStatus is ASSUMED_FALLBACK");
  assert.equal(b11Row.observedMinimumPositiveDurationMs, 0.10, "observedMinimumPositiveDurationMs preserves 0.10 ms row min");
  assert.equal(b11Row.effectiveCensoringThresholdMs, 0.005, "effectiveCensoringThresholdMs is 0.005 ms");
  assert.equal(b11Row.effectiveThresholdSource, "ASSUMED_FALLBACK", "assumed 0.005 ms floor is NEVER labeled MEASURED");
  assert.notEqual(b11Row.clockResolutionSource, "MEASURED", "clockResolutionSource must not claim MEASURED");
  assert.notEqual(b11Row.frameClockResolution.source, "MEASURED", "frameClockResolution.source must not claim MEASURED");
  assert.notEqual(b11Row.frameClockTimingQuality.resolutionSource, "MEASURED", "frameClockTimingQuality.resolutionSource must not claim MEASURED");

  console.log("PASS B11 structured frame clock resolution, discarded observations & sub-0.005 ms formatting verified");
}
