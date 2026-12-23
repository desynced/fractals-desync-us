/* Deterministic Node tests for the v1.4 Packet P1a experiment core modules:
 * registry, schema, prng, provenance, stats.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  EXPERIMENT_STATUSES, RESEARCH_EXPERIMENTS, SMOKE_EXPERIMENT,
  listResearchExperiments, listAllExperiments, getExperimentById,
} from "../site/fractals/experiments/registry.js";
import { fractals } from "../site/fractals/registry.js";
import {
  EXPERIMENT_SCHEMA_VERSION, DEFAULT_MAX_SWEEP_POINTS, SUPPORTED_BACKENDS, SUPPORTED_PRECISIONS,
  validateExperimentRecipe, validateExperimentReport,
} from "../site/fractals/experiments/schema.js";
import { createPrng, deriveSampleSeed } from "../site/fractals/experiments/prng.js";
import {
  canonicalJson, sha256Hex, computeRecipeHash, computeDeterministicResultHash, createRunManifest,
} from "../site/fractals/experiments/provenance.js";
import {
  welfordSummary, kahanSumValues, quantileR7, wilsonInterval, zeroFailureUpperBound, compareResiduals,
} from "../site/fractals/experiments/stats.js";

let checks = 0;
function ok(cond, msg) { checks++; assert.ok(cond, msg); }
function eq(a, b, msg) { checks++; assert.equal(a, b, msg); }
function near(a, b, tol, msg) { checks++; assert.ok(Math.abs(a - b) <= tol, msg + " (got " + a + ", want " + b + ")"); }
const codes = (res) => res.errors.map((e) => e.code);

// ---------------------------------------------------------------- registry
eq(EXPERIMENT_STATUSES.length, 7, "7 statuses");
for (const s of ["PASS", "FAIL", "SKIPPED", "UNSUPPORTED", "NOT_IMPLEMENTED", "INCONCLUSIVE", "INCOMPLETE"]) {
  ok(EXPERIMENT_STATUSES.includes(s), "status " + s);
}
eq(RESEARCH_EXPERIMENTS.length, 14, "14 research experiments");
eq(fractals.length, 14, "14 directory entries");
RESEARCH_EXPERIMENTS.forEach((e, i) => {
  const n = String(i + 1).padStart(2, "0");
  eq(e.id, "EXP-" + n + "-001", "id " + n);
  eq(e.entryNumber, n, "entryNumber " + n);
  const entry = fractals.find((f) => f.index === n);
  eq(e.slug, entry.slug, "slug matches directory " + n);
  eq(e.title, entry.title, "title matches directory " + n);
  eq(e.entryUrl, "/" + entry.slug, "entryUrl " + n);
  eq(e.status, "NOT_IMPLEMENTED", "research status " + n);
  ok(typeof e.scopeTag === "string" && e.scopeTag.length > 0, "scopeTag " + n);
  ok(Array.isArray(e.backends) && e.backends.length > 0, "backends " + n);
  for (const b of e.backends) ok(SUPPORTED_BACKENDS.includes(b), "backend known " + b);
  ok(e.defaultBudget && e.defaultBudget.maxSweepPoints === DEFAULT_MAX_SWEEP_POINTS, "budget " + n);
  eq(e.isSmokeFixture, false, "not smoke " + n);
});
eq(SMOKE_EXPERIMENT.id, "EXP-00-SMOKE", "smoke id");
eq(SMOKE_EXPERIMENT.isSmokeFixture, true, "smoke flag");
eq(SMOKE_EXPERIMENT.status, "PASS", "smoke status");
eq(listResearchExperiments().length, 14, "listResearchExperiments");
eq(listAllExperiments().length, 14, "listAllExperiments default excludes smoke");
eq(listAllExperiments({ includeSmoke: true }).length, 15, "listAllExperiments includeSmoke");
ok(!listAllExperiments().some((e) => e.id === "EXP-00-SMOKE"), "smoke separate");
eq(getExperimentById("EXP-07-001").slug, "lwe-lattice-horizon", "lookup 07");
eq(getExperimentById("EXP-00-SMOKE"), SMOKE_EXPERIMENT, "lookup smoke");
eq(getExperimentById("EXP-15-001"), null, "unknown id");
eq(getExperimentById(7), null, "non-string id");
console.log("registry: ok");

// ------------------------------------------------------------------ schema
eq(EXPERIMENT_SCHEMA_VERSION, 1, "schema version");
eq(DEFAULT_MAX_SWEEP_POINTS, 10000, "default sweep budget");
ok(SUPPORTED_PRECISIONS.includes("float64"), "precisions");

const good = {
  experimentSchemaVersion: 1,
  experimentId: "EXP-00-SMOKE",
  backend: "cpu-f64",
  precision: "float64",
  seed: 12345,
  replicates: 4,
  sweep: [{ name: "x", values: [0, 0.5, 1] }],
  parameters: { scale: 2 },
};
const g = validateExperimentRecipe(good);
ok(g.ok, "valid recipe accepted: " + JSON.stringify(g.errors || []));
eq(g.value.sweepPointCount, 3, "sweep point count");
eq(g.value.budget.maxSweepPoints, 10000, "default budget filled");
ok(g.value !== good, "normalized copy, not same object");

// defaults
const d = validateExperimentRecipe({ experimentSchemaVersion: 1, experimentId: "EXP-09-001" });
ok(d.ok, "minimal recipe accepted");
eq(d.value.backend, "cpu-f64", "default backend");
eq(d.value.precision, "float64", "default precision");
eq(d.value.replicates, 1, "default replicates");
eq(d.value.sweepPointCount, 1, "no sweep = 1 point");

// JSON string input
ok(validateExperimentRecipe(JSON.stringify(good)).ok, "JSON string recipe accepted");

function rejects(input, code, label) {
  const before = typeof input === "object" && input !== null ? JSON.stringify(input) : null;
  const frozenCopy = typeof input === "object" && input !== null ? structuredClone(input) : null;
  const res = validateExperimentRecipe(input);
  ok(!res.ok, label + " rejected");
  ok(codes(res).includes(code), label + " has code " + code + " (got " + codes(res).join(",") + ")");
  if (before !== null) {
    eq(JSON.stringify(input), before, label + " caller state unmutated");
    assert.deepEqual(input, frozenCopy);
  }
  ok(!("value" in res), label + " no value on failure");
}

rejects("{ not json", "MALFORMED_JSON", "malformed JSON");
rejects("[1, 2", "MALFORMED_JSON", "truncated JSON");
rejects(Object.assign({}, good, { colour: "red" }), "UNKNOWN_KEY", "unknown top-level key");
rejects(Object.assign({}, good, { budget: { maxSweepPoints: 10, extra: 1 } }), "UNKNOWN_KEY", "unknown budget key");
rejects(Object.assign({}, good, { sweep: [{ name: "x", values: [1], step: 2 }] }), "UNKNOWN_KEY", "unknown axis key");
rejects(Object.assign({}, good, { experimentSchemaVersion: 2 }), "INVALID_SCHEMA_VERSION", "wrong version");
rejects(Object.assign({}, good, { experimentSchemaVersion: "1" }), "INVALID_SCHEMA_VERSION", "string version");
rejects(Object.assign({}, good, { experimentId: "EXP-99-001" }), "UNKNOWN_EXPERIMENT", "unknown experiment");
rejects(Object.assign({}, good, { parameters: { a: NaN } }), "NON_FINITE_NUMBER", "NaN parameter");
rejects(Object.assign({}, good, { parameters: { a: Infinity } }), "NON_FINITE_NUMBER", "Infinity parameter");
rejects(Object.assign({}, good, { parameters: { a: -Infinity } }), "NON_FINITE_NUMBER", "-Infinity parameter");
rejects(Object.assign({}, good, { sweep: [{ name: "x", values: [1, NaN] }] }), "NON_FINITE_NUMBER", "NaN sweep value");
rejects(Object.assign({}, good, { seed: 2 ** 53 }), "UNSAFE_INTEGER", "unsafe integer seed");
rejects(Object.assign({}, good, { parameters: { n: 9007199254740993 } }), "UNSAFE_INTEGER", "unsafe nested integer");
rejects(Object.assign({}, good, { replicates: 1.5 }), "NOT_INTEGER", "fractional replicates");
rejects(Object.assign({}, good, { replicates: 0 }), "OUT_OF_RANGE", "zero replicates");
rejects(Object.assign({}, good, { seed: -1 }), "OUT_OF_RANGE", "negative seed");
rejects(Object.assign({}, good, {
  sweep: [{ name: "a", values: new Array(101).fill(1) }, { name: "b", values: new Array(100).fill(2) }],
}), "SWEEP_BUDGET_EXCEEDED", "Cartesian overflow 10100");
rejects(Object.assign({}, good, {
  sweep: [{ name: "a", values: new Array(50).fill(1) }, { name: "b", values: new Array(50).fill(2) }],
  budget: { maxSweepPoints: 2000 },
}), "SWEEP_BUDGET_EXCEEDED", "Cartesian overflow vs recipe budget");
ok(validateExperimentRecipe(Object.assign({}, good, {
  sweep: [{ name: "a", values: new Array(100).fill(1) }, { name: "b", values: new Array(100).fill(2) }],
})).ok, "Cartesian product exactly 10000 accepted");
rejects(Object.assign({}, good, { sweep: [{ name: "a", values: [1] }, { name: "a", values: [2] }] }), "DUPLICATE_AXIS", "duplicate axis");
rejects(Object.assign({}, good, { sweep: [{ name: "a", values: [] }] }), "EMPTY_AXIS", "empty axis");
rejects(Object.assign({}, good, { backend: "webgl2-f32", precision: "float64" }), "BACKEND_PRECISION_MISMATCH", "webgl2 + float64");
rejects(Object.assign({}, good, { backend: "cpu-f32", precision: "float64" }), "BACKEND_PRECISION_MISMATCH", "cpu-f32 + float64");
rejects(Object.assign({}, good, { backend: "cpu-f64", precision: "float32" }), "BACKEND_PRECISION_MISMATCH", "cpu-f64 + float32");
rejects(Object.assign({}, good, { backend: "quantum" }), "UNSUPPORTED_BACKEND", "unknown backend");
rejects(Object.assign({}, good, { precision: "float16" }), "UNSUPPORTED_PRECISION", "unknown precision");
rejects(Object.assign({}, good, { backend: "webgl2-f32" }), "BACKEND_NOT_ALLOWED", "backend not offered by smoke");
rejects(Object.assign({}, good, { extensions: [1] }), "NOT_OBJECT", "extensions array");
rejects(Object.assign({}, good, { manifest: "x" }), "NOT_OBJECT", "manifest string");
rejects(Object.assign({}, good, { adaptive: { bogus: 1 } }), "UNKNOWN_KEY", "unknown adaptive key");
rejects(null, "NOT_OBJECT", "null input");
rejects([], "NOT_OBJECT", "array input");

// optional v1.5+ slots accepted
const slotted = Object.assign({}, good, {
  extensions: { exactAlgebra: { field: "F_p" }, note: "v1.5 slot" },
  adaptive: { enabled: false, strategy: "none", maxRefinements: 0, tolerance: 1e-6 },
  manifest: { runId: "r-1" },
});
const sl = validateExperimentRecipe(slotted);
ok(sl.ok, "optional slots accepted: " + JSON.stringify(sl.errors || []));
assert.deepEqual(sl.value.extensions, slotted.extensions);
assert.deepEqual(sl.value.adaptive, slotted.adaptive);
assert.deepEqual(sl.value.manifest, slotted.manifest);
// normalized copy is independent of caller
sl.value.sweep[0].values[0] = 99;
eq(good.sweep[0].values[0], 0, "normalized copy independent");

// reports
const recipeHash = computeRecipeHash(g.value);
const report = {
  experimentSchemaVersion: 1,
  experimentId: "EXP-00-SMOKE",
  status: "PASS",
  recipe: good,
  recipeHash,
  resultHash: "a".repeat(64),
  sweepPointCount: 3,
  sampleCount: 12,
  completedSamples: 12,
  results: [{ x: 0, y: 0.1 }],
  summary: { mean: 0.5 },
  generatedAt: "2026-12-22T00:00:00Z",
  elapsedMs: 3.5,
};
const rr = validateExperimentReport(report);
ok(rr.ok, "valid report accepted: " + JSON.stringify(rr.errors || []));
eq(rr.value.recipe.sweepPointCount, 3, "report recipe normalized");
ok(validateExperimentReport(JSON.stringify(report)).ok, "report JSON string accepted");

function rejectsReport(input, code, label) {
  const before = typeof input === "object" && input !== null ? JSON.stringify(input) : null;
  const res = validateExperimentReport(input);
  ok(!res.ok, label + " rejected");
  ok(codes(res).includes(code), label + " has code " + code + " (got " + codes(res).join(",") + ")");
  if (before !== null) eq(JSON.stringify(input), before, label + " caller state unmutated");
}
rejectsReport("{bad", "MALFORMED_JSON", "report malformed JSON");
rejectsReport(Object.assign({}, report, { extra: 1 }), "UNKNOWN_KEY", "report unknown key");
rejectsReport(Object.assign({}, report, { status: "DONE" }), "INVALID_STATUS", "report bad status");
rejectsReport(Object.assign({}, report, { experimentSchemaVersion: 0 }), "INVALID_SCHEMA_VERSION", "report version");
rejectsReport(Object.assign({}, report, { summary: { mean: NaN } }), "NON_FINITE_NUMBER", "report NaN");
rejectsReport(Object.assign({}, report, { sampleCount: 2 ** 60 }), "UNSAFE_INTEGER", "report unsafe integer");
rejectsReport(Object.assign({}, report, { resultHash: null }), "MISSING_HASH", "PASS without resultHash");
rejectsReport(Object.assign({}, report, { recipeHash: "XYZ" }), "INVALID_HASH", "bad recipeHash");
rejectsReport(Object.assign({}, report, { experimentId: "EXP-01-001" }), "EXPERIMENT_MISMATCH", "recipe/report mismatch");
rejectsReport(Object.assign({}, report, { completedSamples: 13 }), "OUT_OF_RANGE", "completed > sample");
rejectsReport(Object.assign({}, report, { recipe: undefined }), "MISSING_FIELD", "missing recipe");
const incomplete = Object.assign({}, report, { status: "INCOMPLETE", completedSamples: 5, resultHash: null });
ok(validateExperimentReport(incomplete).ok, "INCOMPLETE partial report accepted without resultHash");
const notImpl = {
  experimentSchemaVersion: 1, experimentId: "EXP-03-001", status: "NOT_IMPLEMENTED",
  recipe: { experimentSchemaVersion: 1, experimentId: "EXP-03-001" },
};
ok(validateExperimentReport(notImpl).ok, "NOT_IMPLEMENTED report accepted");
ok(validateExperimentReport(Object.assign({}, report, { manifest: { runId: "x" }, extensions: {}, adaptive: { enabled: true } })).ok,
  "report optional slots accepted");
console.log("schema: ok");

// -------------------------------------------------------------------- prng
// Reference PCG32 vectors from the PCG author's minimal C demo
// (pcg32_srandom_r(&rng, 42u, 54u)); first outputs.
const PCG_DEMO_42_54 = [0xa15c02b7, 0x7b47f409, 0xba1d3330, 0x83d2f293, 0xbfa4784b, 0xcbed606e];
const pv = createPrng(42, 54);
for (let i = 0; i < PCG_DEMO_42_54.length; i++) {
  eq(pv.nextUint32() >>> 0, PCG_DEMO_42_54[i], "PCG32 demo vector " + i);
}
const a1 = createPrng(12345);
const a2 = createPrng("0000000000003039");
const seq1 = Array.from({ length: 8 }, () => a1.nextUint32());
const seq2 = Array.from({ length: 8 }, () => a2.nextUint32());
assert.deepEqual(seq1, seq2, "numeric and hex seeds agree");
console.log("prng seed 12345 first 8:", seq1.map((x) => x.toString(16).padStart(8, "0")).join(" "));
const a3 = createPrng(12346);
ok(a3.nextUint32() !== seq1[0], "different seeds differ");
const f = createPrng(7);
for (let i = 0; i < 1000; i++) {
  const x = f.nextFloat();
  ok(x >= 0 && x < 1, "nextFloat range");
}
assert.throws(() => createPrng(-1), RangeError);
assert.throws(() => createPrng(1.5), RangeError);
assert.throws(() => createPrng("zz"), TypeError);

// nextInt: range, errors, determinism
const ri = createPrng(99);
for (let i = 0; i < 5000; i++) {
  const v = ri.nextInt(6);
  ok(Number.isInteger(v) && v >= 0 && v < 6, "nextInt range");
}
eq(createPrng(5).nextInt(1), 0, "nextInt(1) = 0");
assert.throws(() => createPrng(5).nextInt(0), RangeError);
assert.throws(() => createPrng(5).nextInt(2.5), RangeError);
assert.throws(() => createPrng(5).nextInt(2 ** 32 + 1), RangeError);

// chi-square sanity: bound 6 (die), 10, 7 (not power of two), bound near 2^31 + 1
function chiSquare(bound, draws, seed) {
  const counts = new Array(bound).fill(0);
  const r = createPrng(seed);
  for (let i = 0; i < draws; i++) counts[r.nextInt(bound)]++;
  const exp = draws / bound;
  return counts.reduce((s, c) => s + ((c - exp) * (c - exp)) / exp, 0);
}
const chi6 = chiSquare(6, 60000, 2026);
const chi7 = chiSquare(7, 70000, 77);
const chi10 = chiSquare(10, 100000, 10);
ok(chi6 < 20.52, "chi-square d6 < 20.52 (p=0.001, df=5), got " + chi6.toFixed(2));
ok(chi7 < 22.46, "chi-square d7 < 22.46 (p=0.001, df=6), got " + chi7.toFixed(2));
ok(chi10 < 27.88, "chi-square d10 < 27.88 (p=0.001, df=9), got " + chi10.toFixed(2));
console.log("prng chi-square: d6=" + chi6.toFixed(2) + " d7=" + chi7.toFixed(2) + " d10=" + chi10.toFixed(2));

// deriveSampleSeed: deterministic, hex, domain separated, order independent
const rh = computeRecipeHash(g.value);
const s000 = deriveSampleSeed(rh, [0, 0], 0);
ok(/^[0-9a-f]{16}$/.test(s000), "sample seed is 16 hex chars");
eq(deriveSampleSeed(rh, [0, 0], 0), s000, "sample seed deterministic");
const seeds = new Set();
const coords = [];
for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) for (let k = 0; k < 4; k++) coords.push([[i, j], k]);
for (const [t, k] of coords) seeds.add(deriveSampleSeed(rh, t, k));
eq(seeds.size, coords.length, "no collisions across 144 sample seeds");
ok(deriveSampleSeed(rh, [0, 1], 0) !== deriveSampleSeed(rh, [1, 0], 0), "tuple order matters");
ok(deriveSampleSeed(rh, [1], 0) !== deriveSampleSeed(rh, [1, 0], 0), "tuple length matters");
ok(deriveSampleSeed(rh, [0], 1) !== deriveSampleSeed(rh, [1], 0), "replicate vs sweep separated");
ok(deriveSampleSeed(computeRecipeHash({ x: 1 }), [0], 0) !== deriveSampleSeed(computeRecipeHash({ x: 2 }), [0], 0), "recipe hash separates");
// order independence: compute in shuffled order, results keyed by coordinate match
const forward = new Map();
for (const [t, k] of coords) forward.set(t.join(",") + "|" + k, deriveSampleSeed(rh, t, k));
const shuffled = coords.slice().reverse();
const rsh = createPrng(3);
for (let i = shuffled.length - 1; i > 0; i--) {
  const j = rsh.nextInt(i + 1);
  [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
}
for (const [t, k] of shuffled) eq(deriveSampleSeed(rh, t, k), forward.get(t.join(",") + "|" + k), "order independent");
assert.throws(() => deriveSampleSeed(rh, [-1], 0), RangeError);
assert.throws(() => deriveSampleSeed("nope!", [0], 0), TypeError);
console.log("prng: ok");

// -------------------------------------------------------------- provenance
eq(sha256Hex(""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", "sha256 empty");
eq(sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", "sha256 abc");
eq(sha256Hex("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"),
  "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1", "sha256 448-bit");
eq(sha256Hex("The quick brown fox jumps over the lazy dog"),
  "d7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592", "sha256 fox");
const longStr = "fractals.desync.us ".repeat(5000) + "unicode-free";
eq(sha256Hex(longStr), createHash("sha256").update(longStr).digest("hex"), "sha256 long vs node:crypto");

eq(canonicalJson({ b: 1, a: [3, { d: 2, c: null }], z: "x\"y" }), '{"a":[3,{"c":null,"d":2}],"b":1,"z":"x\\"y"}', "canonical sorted");
eq(canonicalJson({ a: undefined, b: 2 }), '{"b":2}', "undefined omitted");
eq(canonicalJson(-0), "0", "-0 canonical");
eq(canonicalJson({ b: 1, a: 2 }), canonicalJson({ a: 2, b: 1 }), "key order invariant");
assert.throws(() => canonicalJson({ a: NaN }), TypeError);
assert.throws(() => canonicalJson([Infinity]), TypeError);
assert.throws(() => canonicalJson({ a: 1n }), TypeError);
assert.throws(() => canonicalJson(undefined), TypeError);
assert.throws(() => canonicalJson(new Date()), TypeError);

eq(computeRecipeHash(good), computeRecipeHash(JSON.stringify(good)), "recipe hash string == object");
eq(computeRecipeHash({ a: 1, b: 2 }), computeRecipeHash({ b: 2, a: 1 }), "recipe hash key order invariant");
eq(computeRecipeHash(good), sha256Hex(canonicalJson(good)), "recipe hash definition");
ok(computeRecipeHash(good) !== computeRecipeHash(Object.assign({}, good, { seed: 1 })), "recipe hash changes with seed");

const rep1 = Object.assign({}, report, {
  manifest: { runId: "run-a", startedAt: "2026-12-22T10:00:00Z" },
  telemetry: { gpu: "x" },
});
const rep2 = Object.assign({}, report, {
  generatedAt: "2030-01-01T00:00:00Z",
  elapsedMs: 999.5,
  manifest: { runId: "run-b", startedAt: "2030-01-01T00:00:00Z" },
  telemetry: { gpu: "y", userAgent: "other" },
  resultHash: "b".repeat(64),
});
eq(computeDeterministicResultHash(rep1), computeDeterministicResultHash(rep2), "result hash ignores volatile fields");
const repBefore = JSON.stringify(rep1);
computeDeterministicResultHash(rep1);
eq(JSON.stringify(rep1), repBefore, "result hash does not mutate report");
ok(computeDeterministicResultHash(rep1) !== computeDeterministicResultHash(Object.assign({}, rep1, { status: "FAIL" })),
  "result hash changes with status");
ok(computeDeterministicResultHash(rep1) !== computeDeterministicResultHash(Object.assign({}, rep1, { summary: { mean: 0.6 } })),
  "result hash changes with summary");
const nested1 = { results: [{ v: 1, elapsedMs: 1 }], summary: { telemetry: 1, m: 2 } };
const nested2 = { results: [{ v: 1, elapsedMs: 50 }], summary: { m: 2 } };
eq(computeDeterministicResultHash(nested1), computeDeterministicResultHash(nested2), "nested volatile keys ignored");

const man = createRunManifest({ runId: "r1", startedAt: "2026-12-22T00:00:00Z", elapsedMs: 12, userAgent: "node" });
eq(man.manifestVersion, 1, "manifest version");
eq(man.runId, "r1", "manifest runId");
eq(man.cancelled, false, "manifest cancelled default");
canonicalJson(man);
assert.throws(() => createRunManifest({ nope: 1 }), TypeError);
assert.throws(() => createRunManifest({ elapsedMs: -1 }), RangeError);
console.log("provenance: ok");

// ------------------------------------------------------------------- stats
const w = welfordSummary([2, 4, 4, 4, 5, 5, 7, 9]);
eq(w.count, 8, "welford count");
near(w.mean, 5, 1e-15, "welford mean");
near(w.sampleVariance, 32 / 7, 1e-12, "welford sample variance");
near(w.populationVariance, 4, 1e-12, "welford population variance");
near(w.sampleStd, Math.sqrt(32 / 7), 1e-12, "welford sample std");
eq(w.min, 2, "welford min");
eq(w.max, 9, "welford max");
// large offset stability
const big = Array.from({ length: 1000 }, (_, i) => 1e9 + (i % 10));
near(welfordSummary(big).mean, 1e9 + 4.5, 1e-6, "welford large offset mean");
const we = welfordSummary([]);
eq(we.count, 0, "welford empty count");
eq(we.mean, null, "welford empty mean null");
const wn = welfordSummary([1, NaN, 3]);
eq(wn.nonFiniteCount, 1, "welford NaN counted");
eq(wn.mean, null, "welford NaN mean null");
eq(wn.count, 0, "welford NaN not silently dropped");
eq(welfordSummary([1, Infinity]).mean, null, "welford Infinity");
eq(welfordSummary("x").inputValid, false, "welford non-array");
const w1 = welfordSummary([3]);
eq(w1.sampleVariance, null, "single value sample variance null");
eq(w1.populationVariance, 0, "single value population variance 0");

eq(kahanSumValues([1e16, 1, -1e16, 1]).sum, 2, "kahan cancellation -> 2");
eq(kahanSumValues([1e16, 1, -1e16, 1]).kahanSum, 1, "classic kahanSum reports 1 on this fixture (documented)");
{ const kv = [1e16]; for (let i = 0; i < 10000; i++) kv.push(1); kv.push(-1e16); eq(kahanSumValues(kv).sum, 10000, "many small addends preserved"); }
eq([1e16, 1, -1e16, 1].reduce((s, x) => s + x, 0), 1, "naive sum loses 1 (sanity)");
eq(kahanSumValues([]).sum, 0, "kahan empty 0");
eq(kahanSumValues([1, NaN]).sum, null, "kahan NaN null");
eq(kahanSumValues([1, NaN]).ok, false, "kahan NaN not ok");
eq(kahanSumValues(null).ok, false, "kahan non-array");

const q = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const qBefore = JSON.stringify(q);
near(quantileR7(q, 0).value, 1, 0, "r7 p0");
near(quantileR7(q, 1).value, 10, 0, "r7 p1");
near(quantileR7(q, 0.5).value, 5.5, 1e-15, "r7 median");
near(quantileR7(q, 0.25).value, 3.25, 1e-15, "r7 q1");
near(quantileR7(q, 0.95).value, 9.55, 1e-12, "r7 p95");
eq(JSON.stringify(q), qBefore, "r7 does not mutate");
near(quantileR7([10, 1, 5], 0.5).value, 5, 0, "r7 unsorted input");
near(quantileR7([42], 0.3).value, 42, 0, "r7 single");
eq(quantileR7([], 0.5).value, null, "r7 empty");
eq(quantileR7([1, NaN], 0.5).value, null, "r7 NaN");
eq(quantileR7(q, 1.5).value, null, "r7 p out of range");

// Wilson 95% for 0/10: [0, 0.27753]; 5/10: [0.23659, 0.76341]; 10/10: [0.72247, 1]
const z0 = wilsonInterval(0, 10);
near(z0.low, 0, 0, "wilson 0/10 low");
near(z0.high, 0.2775328, 1e-6, "wilson 0/10 high");
const z5 = wilsonInterval(5, 10);
near(z5.low, 0.2365931, 1e-6, "wilson 5/10 low");
near(z5.high, 0.7634069, 1e-6, "wilson 5/10 high");
const z10 = wilsonInterval(10, 10);
near(z10.low, 0.7224672, 1e-6, "wilson 10/10 low");
near(z10.high, 1, 0, "wilson 10/10 high");
eq(wilsonInterval(0, 0).ok, false, "wilson n=0");
eq(wilsonInterval(11, 10).ok, false, "wilson successes > n");
eq(wilsonInterval(1.5, 10).ok, false, "wilson fractional");

const zf = zeroFailureUpperBound(1000);
near(zf.bound, 1 - Math.pow(0.05, 1 / 1000), 0, "zero failure exact");
near(zf.bound, 0.0029913, 1e-7, "zero failure n=1000 value");
ok(Math.abs(zf.bound - 3 / 1000) / (3 / 1000) < 0.01, "zero failure ~ 3/N");
near(zeroFailureUpperBound(1).bound, 0.95, 1e-15, "zero failure n=1");
eq(zeroFailureUpperBound(0).bound, null, "zero failure n=0");
eq(zeroFailureUpperBound(10, 1.5).bound, null, "zero failure bad alpha");

const c1 = compareResiduals([1, 2, 3], [1, 2, 3]);
ok(c1.pass && c1.ok, "compare identical");
ok(compareResiduals(1.0000000005, 1).pass, "scalar within atol");
ok(!compareResiduals(1.1, 1).pass, "scalar outside");
// rtol dominates for large ref: |1e6 * 1e-6| = 1 tolerance + atol
ok(compareResiduals([1e6 + 0.5], [1e6]).pass, "rtol large ref");
ok(!compareResiduals([1e6 + 1.5], [1e6]).pass, "rtol large ref fail");
const c2 = compareResiduals([1, 5, 3], [1, 2, 3]);
eq(c2.failedCount, 1, "componentwise failure count");
assert.deepEqual(c2.failedIndices, [1]);
eq(compareResiduals([1, 2], [1]).ok, false, "length mismatch");
const cn = compareResiduals([1, NaN], [1, 2]);
ok(!cn.pass && cn.nonFiniteCount === 1, "NaN component fails");
eq(compareResiduals([], []).ok, false, "empty compare");
ok(compareResiduals([1 + 1e-7], [1], { atol: 1e-6, rtol: 0 }).pass, "custom atol");
ok(!compareResiduals([1 + 1e-7], [1], { atol: 1e-9, rtol: 0 }).pass, "custom atol fail");
console.log("stats: ok");

console.log("test_experiment_core: all " + checks + " checks passed");
