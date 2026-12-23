/* Deterministic Node tests for site/fractals/benchmarks.js.
 * Validates recipe schemas, median/p95 stats math, EXT_disjoint_timer_query
 * disjoint filtering, CPU benchmark execution, and JSON/LaTeX report schema.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import assert from "node:assert/strict";
import {
  BENCHMARK_SCHEMA_VERSION,
  BENCHMARK_RECIPES,
  computePercentile,
  computeTimingStats,
  filterTimerQuerySamples,
  runCpuBenchmark,
  runBenchmarkSuite,
  buildBenchmarkLatex,
} from "../site/fractals/benchmarks.js";

// 1. Recipe schema validation
assert.equal(BENCHMARK_SCHEMA_VERSION, 1);
assert.ok(BENCHMARK_RECIPES.length >= 5, "expected at least 5 benchmark recipes");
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

// 3. Disjoint timer query filtering
const filtered = filterTimerQuerySamples([
  { elapsedNs: 1_500_000, disjoint: false, available: true },
  { elapsedNs: 2_000_000, disjoint: true, available: true },
  { elapsedNs: 2_500_000, disjoint: false, available: false },
  { elapsedNs: 3_000_000, disjoint: false, available: true },
  { elapsedNs: -10, disjoint: false, available: true },
]);
assert.equal(filtered.totalSubmitted, 5);
assert.equal(filtered.discardedDisjoint, 1);
assert.equal(filtered.discardedUnavailable, 2);
assert.deepEqual(filtered.validMs, [1.5, 3.0]);

// 4. Deterministic CPU benchmark execution
for (const r of BENCHMARK_RECIPES) {
  const res = runCpuBenchmark(r, { cpuIters: 256 });
  assert.equal(res.nanInfCount, 0, "no NaN/Inf for " + r.id);
  assert.ok(res.opsPerSec > 0 && Number.isFinite(res.opsPerSec), "positive ops/s for " + r.id);
  assert.equal(res.maxResidual, 0, "CPU self-determinism residual 0 for " + r.id);
  assert.equal(res.ok, true, "CPU benchmark passes for " + r.id);
}

// 5. Full cpu-only suite report + LaTeX export
const report = await runBenchmarkSuite({
  mode: "cpu-only",
  cpuIters: 256,
  buildMeta: { assetVersion: "v47", commit: "testsha123", branch: "v1.3-scientific-engine" },
});
assert.equal(report.schemaVersion, 1);
assert.equal(report.kind, "fractals-hardware-benchmark");
assert.equal(report.provenance.assetVersion, "v47");
assert.equal(report.provenance.commit, "testsha123");
assert.equal(report.summary.totalRecipes, BENCHMARK_RECIPES.length);
assert.equal(report.summary.failed, 0);
assert.equal(report.hardware.timingSource, "cpu-only");

const tex = buildBenchmarkLatex(report);
assert.ok(tex.includes("\\begin{table}"));
assert.ok(tex.includes("Mandelbox Cathedral DE"));
assert.ok(tex.includes("testsha123"));

console.log("PASS benchmarks:", BENCHMARK_RECIPES.length, "recipes, stats/disjoint filtering, CPU suite, and LaTeX export verified");
