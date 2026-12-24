import { execFileSync } from "node:child_process";
/* Deterministic Node tests for the v1.4 Packet P1a experiment core modules:
 * registry, schema, prng, provenance, stats.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  EXPERIMENT_STATUSES, RESEARCH_EXPERIMENTS, SMOKE_EXPERIMENT,
  listResearchExperiments, listAllExperiments, getExperimentById,
  resolveExperimentExecutor,
  validateParamsAgainstSchema, SUPPORTED_PARAM_DESCRIPTOR_TYPES,
} from "../site/fractals/experiments/registry.js";
import { fractals } from "../site/fractals/registry.js";
import {
  EXPERIMENT_SCHEMA_VERSION, DEFAULT_MAX_SWEEP_POINTS, SUPPORTED_BACKENDS, SUPPORTED_PRECISIONS,
  validateExperimentRecipe, validateExperimentReport,
} from "../site/fractals/experiments/schema.js";
import { createPrng, deriveSampleSeed } from "../site/fractals/experiments/prng.js";
import {
  canonicalJson, sha256Hex, computeRecipeHash, computeDeterministicResultHash, createRunManifest,
  INCOMPLETE_REASONS, PROVENANCE_TRUST_LEVELS,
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
  eq(e.status, "IMPLEMENTED", "research status " + n);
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
  parameters: { residualAtol: 1e-12, residualRtol: 0 },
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
rejects(Object.assign({}, good, { budget: { maxSamples: 2 ** 53 } }), "UNSAFE_INTEGER", "unsafe discrete integer budget");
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
  sweep: [{ name: "x", values: new Array(100).fill(1) }, { name: "b", values: new Array(100).fill(2) }],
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
eq(JSON.stringify(sl.value.extensions), JSON.stringify(slotted.extensions), "slot extensions preserved");
ok(Object.getPrototypeOf(sl.value.extensions) === null, "slot extensions copied with null prototype");
eq(JSON.stringify(sl.value.adaptive), JSON.stringify(slotted.adaptive), "slot adaptive preserved");
ok(Object.getPrototypeOf(sl.value.adaptive) === null, "slot adaptive copied with null prototype");
eq(JSON.stringify(sl.value.manifest), JSON.stringify(slotted.manifest), "slot manifest preserved");
ok(Object.getPrototypeOf(sl.value.manifest) === null, "slot manifest copied with null prototype");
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
  results: [{ sweepIndexTuple: [0], x: 0, y: 0.1 }],
  summary: { mean: 0.5 },
  generatedAt: "2026-12-22T00:00:00Z",
  elapsedMs: 3.5,
};
const rr = validateExperimentReport(report);
ok(rr.ok, "valid report accepted: " + JSON.stringify(rr.errors || []));
eq(rr.value.sweepPointCount, 3, "report sweepPointCount normalized");
eq(rr.value.recipe.backend, "cpu-f64", "report recipe normalized");
ok(!Object.hasOwn(rr.value.recipe, "sweepPointCount"), "report recipe omits derived sweepPointCount for round-trip");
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
{ const noRecipe = Object.assign({}, report); delete noRecipe.recipe; rejectsReport(noRecipe, "MISSING_FIELD", "missing recipe"); }
rejectsReport(Object.assign({}, report, { recipe: undefined }), "NON_JSON_VALUE", "undefined recipe value");
const incomplete = Object.assign({}, report, { status: "INCOMPLETE", completedSamples: 5, resultHash: null });
ok(validateExperimentReport(incomplete).ok, "INCOMPLETE partial report accepted without resultHash");
const notImpl = {
  experimentSchemaVersion: 1, experimentId: "EXP-10-001", status: "NOT_IMPLEMENTED",
  recipe: { experimentSchemaVersion: 1, experimentId: "EXP-10-001" },
};
rejectsReport(notImpl, "INVALID_STATUS", "implemented experiment cannot report NOT_IMPLEMENTED");
ok(validateExperimentReport(Object.assign({}, report, { manifest: { runId: "x" }, extensions: {}, adaptive: { enabled: false } })).ok,
  "report optional slots accepted");
rejectsReport(Object.assign({}, report, { adaptive: { enabled: true } }), "ADAPTIVE_NOT_IMPLEMENTED", "report adaptive enabled");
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
ok(computeDeterministicResultHash(nested1) !== computeDeterministicResultHash(nested2),
  "nested keys named like volatile fields are scientific content and affect the hash (hashSchemaVersion 1)");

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
near(zf.bound, -Math.expm1(Math.log(0.05) / 1000), 0, "zero failure exact (expm1 form)");
near(zf.bound, 1 - Math.pow(0.05, 1 / 1000), 1e-15, "zero failure agrees with 1 - alpha^(1/n)");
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


// ------------------------------------------------- P1-Hardening H1 checks
import {
  validateExperimentReportStructure, verifyExperimentReportIntegrity, BUDGET_FIELD_LIMITS,
} from "../site/fractals/experiments/schema.js";
import {
  HASH_SCHEMA_VERSION, scientificHashPayload, canonicalJson as canonicalJsonH1,
} from "../site/fractals/experiments/provenance.js";
import { runExperiment, getDefaultSmokeRecipe } from "../site/fractals/experiments/runner.js";
import { SMOKE_PARAMS_SCHEMA } from "../site/fractals/experiments/registry.js";

const clone = (o) => JSON.parse(JSON.stringify(o));
const hcodes = (res) => (res.errors || []).map((e) => e.code);
const rehash = (rep) => { rep.resultHash = computeDeterministicResultHash(rep); return rep; };

// B02: versioned scientific payload
eq(HASH_SCHEMA_VERSION, 1, "hash schema version 1");
const smokeRep = await runExperiment(getDefaultSmokeRecipe());
eq(smokeRep.status, "PASS", "smoke PASS");
{
  const payload = scientificHashPayload(smokeRep);
  eq(JSON.stringify(Object.keys(payload).sort()), JSON.stringify([
    "completedSamples", "experimentId", "experimentSchemaVersion", "hashSchemaVersion", "recipeHash",
    "results", "sampleCount", "status", "summary", "sweepPointCount",
  ]), "scientific payload fields");
  eq(payload.hashSchemaVersion, 1, "payload carries hashSchemaVersion");
  eq(smokeRep.resultHash, sha256Hex(canonicalJson(payload)), "resultHash = sha256(canonical scientific payload)");
  const rt = clone(smokeRep);
  rt.generatedAt = "2099-01-01T00:00:00Z";
  rt.elapsedMs = 12345;
  rt.manifest = Object.assign({}, rt.manifest, { device: { gpu: "other" }, startedAt: "2099-01-01T00:00:00Z" });
  rt.telemetry = { gpu: "other" };
  rt.warnings = ["annotation"];
  eq(computeDeterministicResultHash(rt), smokeRep.resultHash, "top-level runtime metadata does not change resultHash");
  for (const k of ["gpu", "device", "timestamp", "durationMs"]) {
    const n1 = clone(smokeRep);
    n1.results[0][k] = "nested";
    ok(computeDeterministicResultHash(n1) !== smokeRep.resultHash, "nested results." + k + " changes resultHash");
    const n2 = clone(smokeRep);
    n2.summary[k] = "nested";
    ok(computeDeterministicResultHash(n2) !== smokeRep.resultHash, "nested summary." + k + " changes resultHash");
  }
  const before = JSON.stringify(smokeRep);
  scientificHashPayload(smokeRep);
  eq(JSON.stringify(smokeRep), before, "scientificHashPayload does not mutate");
}
console.log("B02 hash payload: ok");

// B01: structure vs integrity
ok(validateExperimentReportStructure(smokeRep).ok, "structure ok for smoke report");
ok(verifyExperimentReportIntegrity(smokeRep).ok, "integrity ok for smoke report: " + JSON.stringify(verifyExperimentReportIntegrity(smokeRep).errors || []));
ok(verifyExperimentReportIntegrity(JSON.stringify(smokeRep)).ok, "integrity ok for JSON string report");
{
  const ni = await runExperiment({ experimentSchemaVersion: 1, experimentId: "EXP-10-001" });
  eq(ni.status, "PASS", "research EXP-10-001 PASS");
  ok(verifyExperimentReportIntegrity(ni).ok, "integrity ok for EXP-10-001 PASS report: " + JSON.stringify(verifyExperimentReportIntegrity(ni).errors || []));
  const nip = clone(ni);
  nip.status = "NOT_IMPLEMENTED";
  rehash(nip);
  ok(hcodes(verifyExperimentReportIntegrity(nip)).includes("INVALID_STATUS"), "NOT_IMPLEMENTED for implemented experiment rejected");

  const ac = new AbortController();
  ac.abort();
  const inc = await runExperiment(getDefaultSmokeRecipe(), { signal: ac.signal });
  eq(inc.status, "INCOMPLETE", "pre-aborted run INCOMPLETE");
  ok(verifyExperimentReportIntegrity(inc).ok, "integrity ok for INCOMPLETE report: " + JSON.stringify(verifyExperimentReportIntegrity(inc).errors || []));
}
{
  // forged PASS with zero samples (acceptance test 1)
  const forged = clone(smokeRep);
  forged.results = [];
  forged.completedSamples = 0;
  forged.summary = {};
  rehash(forged);
  const fv = verifyExperimentReportIntegrity(forged);
  ok(!fv.ok, "forged zero-sample PASS rejected");
  ok(hcodes(fv).includes("PASS_INCOMPLETE"), "forged PASS has PASS_INCOMPLETE: " + hcodes(fv).join(","));

  const badRecipeHash = clone(smokeRep);
  badRecipeHash.recipe.seed = 999;
  ok(hcodes(verifyExperimentReportIntegrity(badRecipeHash)).includes("RECIPE_HASH_MISMATCH"), "recipeHash mismatch rejected");

  const badResultHash = clone(smokeRep);
  badResultHash.resultHash = "0".repeat(64);
  ok(hcodes(verifyExperimentReportIntegrity(badResultHash)).includes("RESULT_HASH_MISMATCH"), "resultHash mismatch rejected");

  const badCount = clone(smokeRep);
  badCount.sampleCount = 21;
  rehash(badCount);
  ok(hcodes(verifyExperimentReportIntegrity(badCount)).includes("COUNT_MISMATCH"), "sampleCount != sweepPointCount * replicates rejected");

  const badCompleted = clone(smokeRep);
  badCompleted.completedSamples = 19;
  rehash(badCompleted);
  ok(hcodes(verifyExperimentReportIntegrity(badCompleted)).includes("COUNT_MISMATCH"), "completedSamples != results.length rejected");

  const dup = clone(smokeRep);
  dup.results[1] = clone(dup.results[0]);
  rehash(dup);
  ok(hcodes(verifyExperimentReportIntegrity(dup)).includes("DUPLICATE_SAMPLE"), "duplicate sample identity rejected");

  const oor = clone(smokeRep);
  oor.results[2].replicateIndex = 4;
  rehash(oor);
  ok(hcodes(verifyExperimentReportIntegrity(oor)).includes("INVALID_SAMPLE_IDENTITY"), "out-of-range replicateIndex rejected");

  const frac = clone(smokeRep);
  frac.results[2].sweepIndex = 1.5;
  rehash(frac);
  ok(hcodes(verifyExperimentReportIntegrity(frac)).includes("INVALID_SAMPLE_IDENTITY"), "non-integer sweepIndex rejected");

  const ident = clone(smokeRep);
  ident.results[3].sampleIndex = 7;
  rehash(ident);
  const ic = hcodes(verifyExperimentReportIntegrity(ident));
  ok(ic.includes("INVALID_SAMPLE_IDENTITY") || ic.includes("DUPLICATE_SAMPLE"), "inconsistent sampleIndex rejected");

  const tamperedY = clone(smokeRep);
  tamperedY.results[0].y += 0.001;
  rehash(tamperedY);
  ok(hcodes(verifyExperimentReportIntegrity(tamperedY)).includes("SAMPLE_INCONSISTENT"), "tampered sample output rejected even when rehashed");

  const tamperedMean = clone(smokeRep);
  tamperedMean.summary.mean += 0.001;
  rehash(tamperedMean);
  ok(hcodes(verifyExperimentReportIntegrity(tamperedMean)).includes("SUMMARY_INCONSISTENT"), "inconsistent summary rejected even when rehashed");

  const nonFinite = clone(smokeRep);
  nonFinite.results[0].u = null;
  ok(!verifyExperimentReportIntegrity(nonFinite).ok, "null sample output rejected");

  // legacy structural fixtures without real hashes pass structure but fail integrity
  ok(validateExperimentReport(report).ok, "legacy structural report still accepted by wrapper");
  ok(!verifyExperimentReportIntegrity(report).ok, "legacy structural fixture fails integrity");
}
console.log("B01 integrity: ok");

// B03: prototype safety, cycles, hostile keys
{
  const hostile = JSON.parse('{"experimentSchemaVersion":1,"experimentId":"EXP-00-SMOKE","sweep":[{"name":"x","values":[1]}],' +
    '"extensions":{"__proto__":{"polluted":true},"constructor":1,"prototype":2,"toString":3,"hasOwnProperty":4}}');
  const hv = validateExperimentRecipe(hostile);
  ok(hv.ok, "hostile extension keys accepted: " + JSON.stringify(hv.errors || []));
  for (const k of ["__proto__", "constructor", "prototype", "toString", "hasOwnProperty"]) {
    ok(Object.hasOwn(hv.value.extensions, k), "own key preserved: " + k);
  }
  eq(Object.getPrototypeOf(hv.value.extensions), null, "normalized copy has null prototype");
  eq(Object.getPrototypeOf(hv.value), null, "normalized recipe has null prototype");
  eq({}.polluted, undefined, "Object.prototype not polluted");
  ok(canonicalJsonH1(hv.value.extensions).includes('"__proto__"'), "canonical JSON keeps __proto__ own key");
  for (const b of ["constructor", "toString", "__proto__", "hasOwnProperty", "prototype"]) {
    const bv = validateExperimentRecipe({ experimentSchemaVersion: 1, experimentId: "EXP-00-SMOKE", backend: b, sweep: [{ name: "x", values: [1] }] });
    ok(!bv.ok && hcodes(bv).includes("UNSUPPORTED_BACKEND"), "hostile backend rejected cleanly: " + b);
  }
  const cyc = { experimentSchemaVersion: 1, experimentId: "EXP-00-SMOKE" };
  cyc.extensions = { self: null };
  cyc.extensions.self = cyc;
  const cv = validateExperimentRecipe(cyc);
  ok(!cv.ok && hcodes(cv).includes("CYCLIC_REFERENCE"), "cyclic recipe rejected");
  const cycArr = { experimentSchemaVersion: 1, experimentId: "EXP-00-SMOKE", extensions: {} };
  cycArr.extensions.list = [cycArr.extensions];
  ok(hcodes(validateExperimentRecipe(cycArr)).includes("CYCLIC_REFERENCE"), "cyclic array rejected");
  const rc = clone(smokeRep);
  rc.summary.loop = rc.summary;
  ok(hcodes(validateExperimentReportStructure(rc)).includes("CYCLIC_REFERENCE"), "cyclic report rejected");
  const cj = {};
  cj.self = cj;
  assert.throws(() => canonicalJsonH1(cj), TypeError, "canonicalJson rejects cycles");
  let deep = 1;
  for (let i = 0; i < 300; i++) deep = [deep];
  assert.throws(() => canonicalJsonH1(deep), RangeError, "canonicalJson rejects excessive depth");
  const shared = { a: 1 };
  eq(canonicalJsonH1({ x: shared, y: shared }), '{"x":{"a":1},"y":{"a":1}}', "shared (non-cyclic) references allowed");
}
console.log("B03 prototype safety: ok");

// B04: budget rules
{
  const smokeBase = { experimentSchemaVersion: 1, experimentId: "EXP-00-SMOKE", sweep: [{ name: "x", values: [1] }] };
  const withBudget = (b, extra) => Object.assign({}, smokeBase, { budget: b }, extra || {});
  const rej = (input, code, label, options) => {
    const res = validateExperimentRecipe(input, options);
    ok(!res.ok && hcodes(res).includes(code), label + " (got " + hcodes(res).join(",") + ")");
  };
  ok(validateExperimentRecipe(smokeBase).ok, "smoke base valid");
  rej(withBudget({ maxSweepPoints: 10001 }), "BUDGET_ABOVE_EXPERIMENT_LIMIT", "raise maxSweepPoints above entry limit");
  rej(withBudget({ maxSamples: 1000001 }), "BUDGET_ABOVE_EXPERIMENT_LIMIT", "raise maxSamples above entry limit");
  rej(withBudget({ maxReplicates: 1001 }), "BUDGET_ABOVE_EXPERIMENT_LIMIT", "raise maxReplicates above entry limit");
  rej(withBudget({ maxWallMs: 30001 }), "BUDGET_ABOVE_EXPERIMENT_LIMIT", "raise maxWallMs above entry limit");
  ok(validateExperimentRecipe(withBudget({ maxSweepPoints: 5000, maxReplicates: 10 })).ok, "lowering budgets allowed");
  ok(validateExperimentRecipe(withBudget({ maxWallMs: 60000 }), { allowBudgetOverride: true }).ok, "authorized override may raise budget");
  rej(withBudget({ maxWallMs: BUDGET_FIELD_LIMITS.maxWallMs + 1 }), "OUT_OF_RANGE", "override cannot exceed absolute field limit", { allowBudgetOverride: true });
  rej(withBudget({ maxReplicates: BUDGET_FIELD_LIMITS.maxReplicates + 1 }), "OUT_OF_RANGE", "maxReplicates dedicated hard limit", { allowBudgetOverride: true });
  rej(Object.assign({}, smokeBase, { replicates: 1001 }), "REPLICATE_BUDGET_EXCEEDED", "replicates > default maxReplicates");
  rej(withBudget({ maxReplicates: 5 }, { replicates: 6 }), "REPLICATE_BUDGET_EXCEEDED", "replicates > budget.maxReplicates");
  ok(validateExperimentRecipe(withBudget({ maxReplicates: 5 }, { replicates: 5 })).ok, "replicates == budget.maxReplicates");
  rej(withBudget({ maxSamples: 10 }, { replicates: 11 }), "SAMPLE_BUDGET_EXCEEDED", "sweepPointCount * replicates > maxSamples");
  const nb = validateExperimentRecipe(smokeBase);
  eq(nb.value.budget.maxReplicates, 1000, "normalized budget includes maxReplicates ceiling");
  eq(nb.value.budget.maxSamples, 1000000, "normalized budget includes maxSamples ceiling");
  eq(nb.value.budget.maxWallMs, 30000, "normalized budget includes maxWallMs ceiling");
}
console.log("B04 budget rules: ok");

// B08: numerical limits
{
  const M = Number.MAX_VALUE;
  const finiteOrNull = (v) => v === null || (typeof v === "number" && Number.isFinite(v));
  const w = welfordSummary([M, M, -M, -M]);
  eq(w.mean, 0, "welford extreme mean");
  for (const k of ["mean", "sampleVariance", "populationVariance", "sampleStd"]) ok(finiteOrNull(w[k]), "welford " + k + " finite or null");
  eq(w.sampleVariance, null, "unrepresentable variance reported null");
  eq(w.ok, false, "unrepresentable variance ok false");
  const w2 = welfordSummary([1e150, -1e150, 1e150, -1e150]);
  ok(w2.ok && Number.isFinite(w2.sampleVariance), "large but representable variance ok");
  near(w2.sampleStd / 1e150, Math.sqrt(4 / 3), 1e-12, "scaled std correct");
  const w3 = welfordSummary([2, 4, 4, 4, 5, 5, 7, 9]);
  eq(w3.ok, true, "ordinary welford ok");
  near(w3.sampleVariance, 32 / 7, 1e-12, "ordinary welford unchanged");
  ok(JSON.stringify(welfordSummary([M, -M])).indexOf("Infinity") < 0, "no Infinity in welford JSON");

  eq(quantileR7([-M, M], 0.5).value, 0, "r7 extreme opposite signs median");
  eq(quantileR7([-M, M], 0.5).ok, true, "r7 extreme ok");
  near(quantileR7([-M, M], 0.25).value / M, -0.5, 1e-15, "r7 extreme q25");
  near(quantileR7([-M, -M / 2], 0.5).value / M, -0.75, 1e-15, "r7 extreme same sign");

  const wz = wilsonInterval(5, 10, 1e200);
  eq(wz.ok, false, "wilson huge z rejected");
  eq(wz.low, null, "wilson huge z low null");
  ok(wilsonInterval(5, 10, Number.MAX_VALUE).ok === false, "wilson MAX_VALUE z rejected");

  const zf1 = zeroFailureUpperBound(1e9, 1e-300);
  ok(zf1.ok && zf1.bound > 0, "zero failure tiny alpha positive bound");
  near(zf1.bound / (-Math.log(1e-300) / 1e9), 1, 1e-6, "zero failure tiny alpha accurate");
  ok(zeroFailureUpperBound(1e15, 0.5).bound > 0, "zero failure huge n positive bound");

  const cr = compareResiduals(M, -M, { atol: 0, rtol: 1.5 });
  eq(cr.pass, false, "extreme residual does not falsely pass");
  ok(finiteOrNull(cr.maxAbsError) && finiteOrNull(cr.maxNormalizedRatio), "extreme residual outputs finite or null");
  ok(JSON.stringify(cr).indexOf("Infinity") < 0, "no Infinity in compare JSON");
  const cz = compareResiduals(1, 2, { atol: 0, rtol: 0 });
  eq(cz.pass, false, "zero tolerance nonzero error fails");
  eq(cz.maxNormalizedRatio, null, "undefined ratio is null");
  eq(cz.maxNormalizedRatioDefined, false, "undefined ratio flagged");
  ok(compareResiduals(M, M, { atol: 0, rtol: 0 }).pass, "extreme equal values pass");
}
console.log("B08 numerical limits: ok");

// B09: parameter descriptors, unknown params, adaptive
{
  const smokeBase = { experimentSchemaVersion: 1, experimentId: "EXP-00-SMOKE", sweep: [{ name: "x", values: [1] }] };
  const rej = (input, code, label) => {
    const res = validateExperimentRecipe(input);
    ok(!res.ok && hcodes(res).includes(code), label + " (got " + hcodes(res).join(",") + ")");
  };
  ok(Object.hasOwn(SMOKE_PARAMS_SCHEMA, "residualAtol"), "smoke params schema");
  ok(RESEARCH_EXPERIMENTS.every((e) => e.paramsSchema && typeof e.validateParams === "function"), "every research entry has params validator");
  ok(validateExperimentRecipe(Object.assign({}, smokeBase, { parameters: { residualAtol: 0, residualRtol: 1 } })).ok, "valid smoke params");
  rej(Object.assign({}, smokeBase, { parameters: { scale: 2 } }), "UNKNOWN_PARAMETER", "unknown smoke parameter");
  rej(Object.assign({}, smokeBase, { parameters: { residualAtol: -1 } }), "INVALID_PARAMETER", "negative residualAtol");
  rej(Object.assign({}, smokeBase, { parameters: { residualRtol: "x" } }), "INVALID_PARAMETER", "string residualRtol");
  rej({ experimentSchemaVersion: 1, experimentId: "EXP-03-001", parameters: { residualAtol: 1e-12 } }, "UNKNOWN_PARAMETER", "research unknown parameter");
  rej(Object.assign({}, smokeBase, { sweep: [{ name: "x", values: ["a"] }] }), "INVALID_SWEEP_VALUE", "string x value");
  rej(Object.assign({}, smokeBase, { sweep: [{ name: "a", values: [1] }] }), "MISSING_SWEEP_AXIS", "missing x axis");
  rej({ experimentSchemaVersion: 1, experimentId: "EXP-00-SMOKE" }, "MISSING_SWEEP_AXIS", "no sweep");
  rej(Object.assign({}, smokeBase, { adaptive: { enabled: true } }), "ADAPTIVE_NOT_IMPLEMENTED", "adaptive enabled");
  ok(validateExperimentRecipe(Object.assign({}, smokeBase, { adaptive: { enabled: false } })).ok, "adaptive disabled allowed");
  ok(validateExperimentRecipe(Object.assign({}, smokeBase, { extensions: { future: 1 } })).ok, "inert extensions allowed");
  const hp = JSON.parse('{"experimentSchemaVersion":1,"experimentId":"EXP-00-SMOKE","sweep":[{"name":"x","values":[1]}],"parameters":{"__proto__":1}}');
  rej(hp, "UNKNOWN_PARAMETER", "hostile __proto__ parameter rejected");
}
console.log("B09 parameters: ok");

// ------------------------------------- P1-Hardening H3a acceptance audit
import { createDefaultRecipe } from "../site/fractals/experiments/registry.js";

// Acceptance 5: prototype-sensitive keys at the top level of recipes and reports
{
  const hostileKeys = ["__proto__", "constructor", "prototype", "toString", "hasOwnProperty"];
  const withTopKey = (obj, k) => {
    const s = JSON.stringify(obj);
    return JSON.parse(s.slice(0, -1) + "," + JSON.stringify(k) + ':{"polluted":true}}');
  };
  for (const k of hostileKeys) {
    let rv = null;
    let threw = false;
    try { rv = validateExperimentRecipe(withTopKey(getDefaultSmokeRecipe(), k)); } catch (_) { threw = true; }
    ok(!threw && rv && !rv.ok && hcodes(rv).includes("UNKNOWN_KEY"), "H3a hostile top-level recipe key rejected cleanly: " + k);
    let iv = null;
    threw = false;
    try { iv = verifyExperimentReportIntegrity(withTopKey(smokeRep, k)); } catch (_) { threw = true; }
    ok(!threw && iv && !iv.ok && hcodes(iv).includes("UNKNOWN_KEY"), "H3a hostile top-level report key rejected cleanly: " + k);
    let sv = null;
    threw = false;
    try { sv = validateExperimentReportStructure(withTopKey(smokeRep, k)); } catch (_) { threw = true; }
    ok(!threw && sv && !sv.ok, "H3a hostile top-level report key fails structure: " + k);
  }
  // Hostile keys nested in summary / results are scientific content: never throw, and never pollute.
  for (const k of hostileKeys) {
    const nested = withTopKey(smokeRep.summary, k);
    const rep = clone(smokeRep);
    rep.summary = nested;
    let threw = false;
    try { verifyExperimentReportIntegrity(rep); computeDeterministicResultHash(rep); } catch (_) { threw = true; }
    ok(!threw, "H3a hostile nested summary key handled without throwing: " + k);
    ok(Object.hasOwn(rep.summary, k), "H3a hostile nested summary key kept as own property: " + k);
  }
  eq({}.polluted, undefined, "H3a Object.prototype not polluted by hostile keys");
  eq(Object.getPrototypeOf({}), Object.prototype, "H3a Object prototype identity unchanged");
}
console.log("H3a acceptance 5 prototype-sensitive keys: ok");

// Acceptance 6: per-experiment maxReplicates budgets for every registry entry
{
  for (const exp of listAllExperiments({ includeSmoke: true })) {
    const limit = exp.defaultBudget.maxReplicates;
    ok(Number.isSafeInteger(limit) && limit >= 1, "H3a " + exp.id + " declares maxReplicates");
    const base6 = createDefaultRecipe(exp.id);
    const over = clone(base6);
    over.replicates = limit + 1;
    const ov = validateExperimentRecipe(over);
    ok(!ov.ok && hcodes(ov).includes("REPLICATE_BUDGET_EXCEEDED"),
      "H3a " + exp.id + " replicates above its maxReplicates rejected (got " + hcodes(ov).join(",") + ")");
    const lowBudget = clone(base6);
    lowBudget.budget = Object.assign({}, lowBudget.budget, { maxReplicates: 2 });
    lowBudget.replicates = 3;
    const lv = validateExperimentRecipe(lowBudget);
    ok(!lv.ok && hcodes(lv).includes("REPLICATE_BUDGET_EXCEEDED"), "H3a " + exp.id + " replicates > recipe budget.maxReplicates rejected");
    const raise = clone(base6);
    raise.budget = Object.assign({}, raise.budget, { maxReplicates: limit + 1 });
    const rz = validateExperimentRecipe(raise);
    ok(!rz.ok && hcodes(rz).includes("BUDGET_ABOVE_EXPERIMENT_LIMIT"), "H3a " + exp.id + " recipe cannot raise maxReplicates ceiling");
    ok(validateExperimentRecipe(raise, { allowBudgetOverride: true }).ok, "H3a " + exp.id + " authorized override may raise maxReplicates");
    const hard = clone(base6);
    hard.budget = Object.assign({}, hard.budget, { maxReplicates: BUDGET_FIELD_LIMITS.maxReplicates + 1 });
    ok(!validateExperimentRecipe(hard, { allowBudgetOverride: true }).ok, "H3a " + exp.id + " override cannot exceed absolute maxReplicates limit");
  }
}
console.log("H3a acceptance 6 per-experiment maxReplicates: ok");

// Acceptance 11: stats never report ok true with a non-finite numeric output
{
  const M = Number.MAX_VALUE;
  const outputs = [
    ["welfordSummary", welfordSummary([M, M, -M, -M])],
    ["welfordSummary", welfordSummary([M, M])],
    ["welfordSummary", welfordSummary([1e308, -1e308, 1e308, -1e308])],
    ["welfordSummary", welfordSummary([1e150, -1e150, 1e150, -1e150])],
    ["welfordSummary", welfordSummary([])],
    ["welfordSummary", welfordSummary([NaN, 1])],
    ["welfordSummary", welfordSummary([Infinity])],
    ["welfordSummary", welfordSummary([2, 4, 4, 4, 5, 5, 7, 9])],
    ["quantileR7", quantileR7([-M, M], 0.5)],
    ["quantileR7", quantileR7([-M, M], 0.25)],
    ["quantileR7", quantileR7([M, M], 0.9)],
    ["quantileR7", quantileR7([-M, -M / 2], 0.5)],
    ["quantileR7", quantileR7([], 0.5)],
    ["quantileR7", quantileR7([1, NaN], 0.5)],
    ["quantileR7", quantileR7([1, 2, 3], 1.5)],
    ["wilsonInterval", wilsonInterval(5, 10, 1e200)],
    ["wilsonInterval", wilsonInterval(5, 10, M)],
    ["wilsonInterval", wilsonInterval(5, 10, Infinity)],
    ["wilsonInterval", wilsonInterval(5, 10)],
    ["wilsonInterval", wilsonInterval(0, 0)],
    ["wilsonInterval", wilsonInterval(11, 10)],
    ["wilsonInterval", wilsonInterval(0, 10)],
    ["wilsonInterval", wilsonInterval(10, 10)],
    ["zeroFailureUpperBound", zeroFailureUpperBound(1e9, 1e-300)],
    ["zeroFailureUpperBound", zeroFailureUpperBound(1e15, 0.5)],
    ["zeroFailureUpperBound", zeroFailureUpperBound(Number.MAX_SAFE_INTEGER, Number.MIN_VALUE)],
    ["zeroFailureUpperBound", zeroFailureUpperBound(1, Number.MIN_VALUE)],
    ["zeroFailureUpperBound", zeroFailureUpperBound(0)],
    ["zeroFailureUpperBound", zeroFailureUpperBound(10, 0)],
    ["zeroFailureUpperBound", zeroFailureUpperBound(10, 1)],
    ["compareResiduals", compareResiduals(M, -M, { atol: 0, rtol: 1.5 })],
    ["compareResiduals", compareResiduals(-M, M, { atol: 0, rtol: 1.5 })],
    ["compareResiduals", compareResiduals([M, 1], [-M, 1])],
    ["compareResiduals", compareResiduals(1, 2, { atol: 0, rtol: 0 })],
    ["compareResiduals", compareResiduals(M, M, { atol: 0, rtol: 0 })],
    ["compareResiduals", compareResiduals(NaN, 1)],
    ["compareResiduals", compareResiduals(1, Infinity)],
    ["compareResiduals", compareResiduals(1, 1, { atol: -1 })],
    ["compareResiduals", compareResiduals(1, 2, { atol: M, rtol: M })],
    ["kahanSumValues", kahanSumValues([M, M])],
    ["kahanSumValues", kahanSumValues([1, 2, 3])],
  ];
  const badNumbers = (v, path, out) => {
    if (typeof v === "number") { if (!Number.isFinite(v)) out.push(path); return; }
    if (Array.isArray(v)) { v.forEach((x, i) => badNumbers(x, path + "[" + i + "]", out)); return; }
    if (v && typeof v === "object") { for (const k of Object.keys(v)) badNumbers(v[k], path + "." + k, out); }
  };
  for (const [name, res] of outputs) {
    const bad = [];
    badNumbers(res, name, bad);
    // Echoed invalid inputs (for example z: Infinity) may appear only when ok is not true.
    if (res.ok === true) ok(bad.length === 0, "H3a " + name + " ok true implies finite outputs: " + bad.join(","));
    else ok(true, "H3a " + name + " not ok");
    const computed = Object.assign({}, res);
    delete computed.z;
    const badComputed = [];
    badNumbers(computed, name, badComputed);
    ok(badComputed.length === 0, "H3a " + name + " computed outputs finite or null: " + badComputed.join(","));
  }
  // Explicit: unrepresentable statistics are reported with ok false, never ok true
  eq(welfordSummary([M, M, -M, -M]).ok, false, "H3a unrepresentable welford ok false");
  eq(wilsonInterval(5, 10, M).ok, false, "H3a overflowing wilson ok false");
  const crx = compareResiduals(M, -M, { atol: 0, rtol: 1.5 });
  eq(crx.pass, false, "H3a extreme residual comparison cannot pass");
  ok(crx.maxAbsError === null || Number.isFinite(crx.maxAbsError), "H3a extreme residual maxAbsError finite or null");
}
console.log("H3a acceptance 10/11 numerical limits: ok");

// Acceptance 12: adaptive.enabled true explicitly rejected for every entry
{
  for (const exp of listAllExperiments({ includeSmoke: true })) {
    const rec = createDefaultRecipe(exp.id);
    rec.adaptive = { enabled: true };
    const av = validateExperimentRecipe(rec);
    ok(!av.ok && hcodes(av).includes("ADAPTIVE_NOT_IMPLEMENTED"), "H3a " + exp.id + " adaptive.enabled true rejected");
  }
  let threw = false;
  let rep = null;
  const ar = getDefaultSmokeRecipe();
  ar.adaptive = { enabled: true };
  try { rep = await runExperiment(ar, { throwOnInvalidRecipe: false }); } catch (_) { threw = true; }
  ok(!threw && rep && rep.ok === false, "H3a runner refuses adaptive recipe without throwing");
}
console.log("H3a acceptance 12 adaptive rejection: ok");

// ==================================================================== Pass H4
// B13: deterministic seed/PRNG/math reconstruction, non-bypassable sweep tuple, round-trip revalidation
{
  const h4Smoke = await runExperiment(getDefaultSmokeRecipe());
  const h4Clone = (o) => JSON.parse(JSON.stringify(o));
  const h4Rehash = (rep) => { rep.resultHash = computeDeterministicResultHash(rep); return rep; };

  // Round-trip revalidation: normalized output of validateExperimentReportStructure & verifyExperimentReportIntegrity
  const st1 = validateExperimentReportStructure(h4Smoke);
  ok(st1.ok, "H4 B13 initial structure validation ok");
  const st2 = validateExperimentReportStructure(st1.value);
  ok(st2.ok, "H4 B13 round-trip structure revalidation ok: " + JSON.stringify(st2.errors || []));
  const iv1 = verifyExperimentReportIntegrity(h4Smoke);
  ok(iv1.ok, "H4 B13 initial integrity verification ok");
  const iv2 = verifyExperimentReportIntegrity(iv1.value);
  ok(iv2.ok, "H4 B13 round-trip integrity revalidation ok: " + JSON.stringify(iv2.errors || []));
  eq(computeDeterministicResultHash(iv1.value), h4Smoke.resultHash, "H4 B13 round-trip resultHash preserved");

  // Forged sample seed (rehashed) must be rejected
  const forgedSeed = h4Clone(h4Smoke);
  forgedSeed.results[0].seed = "0123456789abcdef";
  h4Rehash(forgedSeed);
  ok(hcodes(verifyExperimentReportIntegrity(forgedSeed)).includes("SAMPLE_SEED_MISMATCH"),
    "H4 B13 forged sample seed rejected even when rehashed");

  // Forged PRNG output u with consistent recomputed y, residuals, summary, and resultHash must be rejected
  const forgedU = h4Clone(h4Smoke);
  const s0 = forgedU.results[0];
  s0.u = 0.25;
  s0.y = s0.x * s0.x + 0.5 * s0.u;
  s0.latticeResidual = s0.y - s0.x * s0.x;
  s0.harmonicResidual = s0.latticeResidual - s0.harmonic;
  const ys = forgedU.results.map((s) => s.y);
  const wU = welfordSummary(ys);
  const ksU = kahanSumValues(ys);
  forgedU.summary.mean = wU.mean;
  forgedU.summary.sampleVariance = wU.sampleVariance;
  forgedU.summary.sampleStd = wU.sampleStd;
  forgedU.summary.min = wU.min;
  forgedU.summary.max = wU.max;
  forgedU.summary.sum = ksU.sum;
  forgedU.summary.kahanSum = ksU.kahanSum;
  forgedU.summary.q25 = quantileR7(ys, 0.25).value;
  forgedU.summary.median = quantileR7(ys, 0.5).value;
  forgedU.summary.q75 = quantileR7(ys, 0.75).value;
  const rcU = compareResiduals(
    forgedU.results.map((s) => s.latticeResidual),
    forgedU.results.map((s) => 0.5 * s.u),
    { atol: 1e-12, rtol: 0 },
  );
  forgedU.summary.residualCheck.maxAbsError = rcU.maxAbsError;
  h4Rehash(forgedU);
  ok(hcodes(verifyExperimentReportIntegrity(forgedU)).includes("SAMPLE_INCONSISTENT"),
    "H4 B13 forged PRNG output u rejected even when math, summary, and hash are recomputed");

  // Non-bypassable sweepIndexTuple validation (missing, null, non-array, wrong-length, out-of-range, mismatched)
  const badTuples = [
    ["missing", (s) => { delete s.sweepIndexTuple; }],
    ["null", (s) => { s.sweepIndexTuple = null; }],
    ["non-array string", (s) => { s.sweepIndexTuple = "0"; }],
    ["non-array object", (s) => { s.sweepIndexTuple = { 0: 0 }; }],
    ["wrong-length empty", (s) => { s.sweepIndexTuple = []; }],
    ["wrong-length extra", (s) => { s.sweepIndexTuple = [0, 0]; }],
    ["out-of-range negative", (s) => { s.sweepIndexTuple = [-1]; }],
    ["out-of-range high", (s) => { s.sweepIndexTuple = [99]; }],
    ["non-integer element", (s) => { s.sweepIndexTuple = [0.5]; }],
  ];
  for (const [label, mutate] of badTuples) {
    const tRep = h4Clone(h4Smoke);
    mutate(tRep.results[0]);
    h4Rehash(tRep);
    const stBad = validateExperimentReportStructure(tRep);
    ok(!stBad.ok && hcodes(stBad).includes("INVALID_SAMPLE_IDENTITY"),
      "H4 B13 structure rejects " + label + " sweepIndexTuple");
    const ivBad = verifyExperimentReportIntegrity(tRep);
    ok(!ivBad.ok && hcodes(ivBad).includes("INVALID_SAMPLE_IDENTITY"),
      "H4 B13 integrity rejects " + label + " sweepIndexTuple");
  }
  const mismatchTuple = h4Clone(h4Smoke);
  mismatchTuple.results[0].sweepIndexTuple = [1]; // in-range for axis, but sweepIndex is 0
  h4Rehash(mismatchTuple);
  ok(hcodes(verifyExperimentReportIntegrity(mismatchTuple)).includes("INVALID_SAMPLE_IDENTITY"),
    "H4 B13 integrity rejects mismatched in-range sweepIndexTuple");
}
console.log("H4 B13 deterministic reconstruction & sweep tuple: ok");

// B14: registry-owned contract, NOT_IMPLEMENTED constraints, unsupported param descriptors
{
  const h4Clone = (o) => JSON.parse(JSON.stringify(o));
  const h4Rehash = (rep) => { rep.resultHash = computeDeterministicResultHash(rep); return rep; };
  for (const exp of listAllExperiments({ includeSmoke: true })) {
    ok(typeof exp.verifySample === "function", "H4 B14 " + exp.id + " has verifySample");
    ok(typeof exp.verifySummary === "function", "H4 B14 " + exp.id + " has verifySummary");
    ok(typeof exp.estimateWorkload === "function", "H4 B14 " + exp.id + " has estimateWorkload");
    ok(exp.sweepSchema && typeof exp.sweepSchema === "object", "H4 B14 " + exp.id + " has sweepSchema");
    ok(exp.parameterSchema && typeof exp.parameterSchema === "object", "H4 B14 " + exp.id + " has parameterSchema");
    ok(exp.metricSchema && typeof exp.metricSchema === "object", "H4 B14 " + exp.id + " has metricSchema");
    ok(Array.isArray(exp.allowedStatuses) && exp.allowedStatuses.length > 0, "H4 B14 " + exp.id + " has allowedStatuses");
  }

  // Implemented experiments reject NOT_IMPLEMENTED and fabricated summary metrics
  const implBase = await runExperiment(createDefaultRecipe("EXP-10-001"));
  ok(verifyExperimentReportIntegrity(implBase).ok, "H4 B14 EXP-10-001 PASS valid");
  const badNi = h4Clone(implBase);
  badNi.status = "NOT_IMPLEMENTED";
  h4Rehash(badNi);
  ok(hcodes(verifyExperimentReportIntegrity(badNi)).includes("INVALID_STATUS"),
    "H4 B14 implemented rejects NOT_IMPLEMENTED");
  const fabMetric = h4Clone(implBase);
  fabMetric.summary.fabricatedMean = 42;
  h4Rehash(fabMetric);
  ok(hcodes(verifyExperimentReportIntegrity(fabMetric)).includes("UNKNOWN_SUMMARY_FIELD"),
    "H4 B14 implemented rejects fabricated summary metrics");

  // Unsupported parameter descriptor types rejected explicitly
  ok(SUPPORTED_PARAM_DESCRIPTOR_TYPES.includes("number") && SUPPORTED_PARAM_DESCRIPTOR_TYPES.includes("integer"),
    "H4 B14 supported descriptor types exported");
  const collectErrs = (schema, params) => {
    const list = [];
    validateParamsAgainstSchema(schema, params, "$.parameters", (p, code, message) => list.push({ path: p, code, message }));
    return list;
  };
  ok(collectErrs({ m: { type: "matrix" } }, { m: 1 }).some((e) => e.code === "UNSUPPORTED_PARAMETER_DESCRIPTOR"),
    "H4 B14 unsupported descriptor type matrix rejected");
  ok(collectErrs({ m: {} }, {}).some((e) => e.code === "UNSUPPORTED_PARAMETER_DESCRIPTOR"),
    "H4 B14 missing descriptor type rejected");
  ok(collectErrs({ e: { type: "enum", values: [] } }, {}).some((e) => e.code === "UNSUPPORTED_PARAMETER_DESCRIPTOR"),
    "H4 B14 empty enum descriptor rejected");
  eq(collectErrs({
    n: { type: "number", min: 0 },
    k: { type: "integer", min: 1, max: 10 },
    flag: { type: "boolean" },
    mode: { type: "enum", values: ["fast", "exact"] },
    tag: { type: "string", minLength: 1, maxLength: 8 },
  }, { n: 1e16, k: 5, flag: true, mode: "exact", tag: "v1" }).length, 0, "H4 B14 all supported descriptor types validate");
  ok(collectErrs({ k: { type: "integer" } }, { k: 2 ** 53 }).some((e) => e.code === "UNSAFE_INTEGER"),
    "H4 B14 integer descriptor rejects unsafe integer");
}
console.log("H4 B14 registry contract & param descriptors: ok");

// B15: unscaled exact boundary compareResiduals & normalized-coordinate welfordSummary
{
  const exact = compareResiduals(1, 3, { atol: 2, rtol: 0 });
  eq(exact.pass, true, "H4 B15 compareResiduals(1, 3, { atol: 2, rtol: 0 }) exact boundary passes");
  eq(exact.maxAbsError, 2, "H4 B15 exact boundary maxAbsError 2");
  eq(exact.maxNormalizedRatio, 1, "H4 B15 exact boundary maxNormalizedRatio 1");

  const over1Ulp = compareResiduals(1, 3 + 4 * Number.EPSILON, { atol: 2, rtol: 0 });
  eq(over1Ulp.pass, false, "H4 B15 compareResiduals just above boundary fails");

  const tinyW = welfordSummary([1e-200, -1e-200]);
  eq(tinyW.ok, true, "H4 B15 tiny welford ok true");
  eq(tinyW.mean, 0, "H4 B15 tiny welford mean 0");
  eq(tinyW.sampleVariance, 0, "H4 B15 tiny welford sampleVariance underflows to 0");
  eq(tinyW.varianceUnderflow, true, "H4 B15 tiny welford flags varianceUnderflow true");
  ok(tinyW.sampleStd > 0, "H4 B15 tiny welford preserves nonzero sampleStd");
  near(tinyW.sampleStd / 1e-200, Math.SQRT2, 1e-12, "H4 B15 tiny welford sampleStd equals sqrt(2)*1e-200");

  eq(welfordSummary([2, 4, 4, 4, 5, 5, 7, 9]).varianceUnderflow, false,
    "H4 B15 ordinary welford varianceUnderflow false");
}
console.log("H4 B15 stats exact boundary & underflow: ok");

// B18: scientific Float64 > MAX_SAFE_INTEGER accepted while discrete integers enforce safe-int
{
  const bigFloatRecipe = {
    experimentSchemaVersion: 1,
    experimentId: "EXP-00-SMOKE",
    backend: "cpu-f64",
    precision: "float64",
    seed: 12345,
    replicates: 2,
    sweep: [{ name: "x", values: [1e8] }],
    parameters: { residualAtol: 1e16, residualRtol: 0 },
  };
  ok(validateExperimentRecipe(bigFloatRecipe).ok, "H4 B18 recipe with 1e16 Float64 parameter accepted");
  const bigRep = await runExperiment(bigFloatRecipe);
  eq(bigRep.status, "PASS", "H4 B18 EXP-00-SMOKE with y=1e16 runs to PASS");
  ok(bigRep.results[0].y >= 1e16, "H4 B18 sample y is >= 1e16");
  ok(validateExperimentReportStructure(bigRep).ok, "H4 B18 report with 1e16 scientific Float64 passes structure");
  ok(verifyExperimentReportIntegrity(bigRep).ok, "H4 B18 report with 1e16 scientific Float64 passes integrity");

  // Discrete integer fields still reject unsafe integers
  for (const [label, mut] of [
    ["seed", { seed: 2 ** 53 }],
    ["replicates", { replicates: 2 ** 53 }],
    ["budget.maxSamples", { budget: { maxSamples: 2 ** 53 } }],
    ["adaptive.maxRefinements", { adaptive: { enabled: false, maxRefinements: 2 ** 53 } }],
  ]) {
    const res = validateExperimentRecipe(Object.assign({}, good, mut));
    ok(!res.ok && hcodes(res).includes("UNSAFE_INTEGER"), "H4 B18 discrete integer " + label + " rejects 2**53");
  }
}
console.log("H4 B18 Float64 vs discrete integer separation: ok");

// ==================================================================== Pass H5
// B10: incompleteReason vs cancelled separation & provenance trust labeling
{
  ok(INCOMPLETE_REASONS.includes("cancelled") && INCOMPLETE_REASONS.includes("timeout")
    && INCOMPLETE_REASONS.includes("resource_limit") && INCOMPLETE_REASONS.includes("interrupted"),
    "H5 B10 INCOMPLETE_REASONS exports all 4 reasons");
  ok(PROVENANCE_TRUST_LEVELS.includes("authoritative") && PROVENANCE_TRUST_LEVELS.includes("self-reported")
    && PROVENANCE_TRUST_LEVELS.includes("unknown"), "H5 B10 PROVENANCE_TRUST_LEVELS exported");

  const mTimeout = createRunManifest({ incompleteReason: "timeout", commitSource: "runtime-provenance", provenanceTrust: "authoritative", authoritative: true });
  eq(mTimeout.incompleteReason, "timeout", "H5 B10 timeout incompleteReason preserved");
  eq(mTimeout.cancelled, false, "H5 B10 timeout is NOT conflated with cancelled");
  eq(mTimeout.provenanceTrust, "authoritative", "H5 B10 authoritative trust preserved");
  eq(mTimeout.authoritative, true, "H5 B10 authoritative flag true");

  const mCancel = createRunManifest({ incompleteReason: "cancelled", commitSource: "caller-fallback", provenanceTrust: "self-reported", authoritative: false });
  eq(mCancel.incompleteReason, "cancelled", "H5 B10 cancelled incompleteReason preserved");
  eq(mCancel.cancelled, true, "H5 B10 cancelled flag true for cancelled");
  eq(mCancel.provenanceTrust, "self-reported", "H5 B10 self-reported trust preserved");
  eq(mCancel.authoritative, false, "H5 B10 authoritative flag false for caller fallback");

  const mRes = createRunManifest({ incompleteReason: "resource_limit" });
  eq(mRes.cancelled, false, "H5 B10 resource_limit not conflated with cancelled");
  const mInt = createRunManifest({ incompleteReason: "interrupted" });
  eq(mInt.cancelled, false, "H5 B10 interrupted not conflated with cancelled");
  assert.throws(() => createRunManifest({ incompleteReason: "bogus" }), RangeError, "H5 B10 invalid incompleteReason rejected");
  assert.throws(() => createRunManifest({ provenanceTrust: "trusted" }), RangeError, "H5 B10 invalid provenanceTrust rejected");

  // Caller-supplied fallback commit/dirty marked self-reported; runtimeProvenance marked authoritative
  const rFallback = await runExperiment(getDefaultSmokeRecipe(), { manifest: { commit: "deadbeef", dirty: true } });
  eq(rFallback.manifest.provenanceTrust, "self-reported", "H5 B10 caller fallback commit marked self-reported");
  eq(rFallback.manifest.commitSource, "caller-fallback", "H5 B10 caller fallback commitSource");
  eq(rFallback.manifest.authoritative, false, "H5 B10 caller fallback authoritative false");

  const rAuth = await runExperiment(getDefaultSmokeRecipe(), { runtimeProvenance: { commit: "a".repeat(40), dirty: false } });
  eq(rAuth.manifest.provenanceTrust, "authoritative", "H5 B10 runtimeProvenance marked authoritative");
  eq(rAuth.manifest.commitSource, "runtime-provenance", "H5 B10 runtimeProvenance commitSource");
  eq(rAuth.manifest.authoritative, true, "H5 B10 runtimeProvenance authoritative true");
}
console.log("H5 B10 provenance incompleteReason & trust: ok");

// Reverse-mutation check: every targeted defect must be actively caught by validators
{
  const baseSmoke = await runExperiment(getDefaultSmokeRecipe());
  const baseNi = await runExperiment(createDefaultRecipe("EXP-10-001"));
  const cl = (o) => JSON.parse(JSON.stringify(o));
  const rh = (rep) => { rep.resultHash = computeDeterministicResultHash(rep); return rep; };
  const mutations = [
    ["forged sample seed", () => { const m = cl(baseSmoke); m.results[0].seed = "f".repeat(16); return rh(m); }, "SAMPLE_SEED_MISMATCH"],
    ["forged PRNG u", () => { const m = cl(baseSmoke); m.results[0].u = 0.123; m.results[0].y = m.results[0].x * m.results[0].x + 0.5 * 0.123; m.results[0].latticeResidual = m.results[0].y - m.results[0].x * m.results[0].x; m.results[0].harmonicResidual = m.results[0].latticeResidual - m.results[0].harmonic; return rh(m); }, "SAMPLE_INCONSISTENT"],
    ["missing sweepIndexTuple", () => { const m = cl(baseSmoke); delete m.results[0].sweepIndexTuple; return rh(m); }, "INVALID_SAMPLE_IDENTITY"],
    ["null sweepIndexTuple", () => { const m = cl(baseSmoke); m.results[0].sweepIndexTuple = null; return rh(m); }, "INVALID_SAMPLE_IDENTITY"],
    ["out-of-range sweepIndexTuple", () => { const m = cl(baseSmoke); m.results[0].sweepIndexTuple = [99]; return rh(m); }, "INVALID_SAMPLE_IDENTITY"],
    ["forged summary mean", () => { const m = cl(baseSmoke); m.summary.mean += 1; return rh(m); }, "SUMMARY_INCONSISTENT"],
    ["implemented NOT_IMPLEMENTED", () => { const m = cl(baseNi); m.status = "NOT_IMPLEMENTED"; return rh(m); }, "INVALID_STATUS"],
    ["implemented fabricated metric", () => { const m = cl(baseNi); m.summary.fakeMetric = 1; return rh(m); }, "UNKNOWN_SUMMARY_FIELD"],
    ["non-finite metric", () => { const m = cl(baseSmoke); m.results[0].y = NaN; return m; }, "NON_FINITE_NUMBER"],
    ["unsafe discrete sampleCount", () => { const m = cl(baseSmoke); m.sampleCount = 2 ** 60; return m; }, "UNSAFE_INTEGER"],
  ];
  let caught = 0;
  for (const [name, buildMutant, expectedCode] of mutations) {
    const res = verifyExperimentReportIntegrity(buildMutant());
    ok(!res.ok && hcodes(res).includes(expectedCode), "H5 reverse-mutation caught: " + name + " -> " + expectedCode + " (got " + hcodes(res).join(",") + ")");
    if (!res.ok && hcodes(res).includes(expectedCode)) caught++;
  }
  eq(caught, mutations.length, "H5 reverse-mutation catch rate 100%");
}
console.log("H5 reverse-mutation core checks: ok");


// ---------- Gate A tests: Finding 01, Findings 02-03, Finding 05 ----------
{
  // Finding 05: Large-offset sample variance (anchored around min, permutation-invariant, extreme fallback)
  const w15a = welfordSummary([1e15, 1e15 + 1]);
  const w15b = welfordSummary([1e15 + 1, 1e15]);
  eq(w15a.sampleVariance, 0.5, "Gate-A F05: [1e15, 1e15+1] sampleVariance === 0.5");
  eq(w15b.sampleVariance, 0.5, "Gate-A F05: [1e15+1, 1e15] sampleVariance === 0.5");
  eq(w15a.mean, w15b.mean, "Gate-A F05: permutation-invariant mean at 1e15");

  const w16 = welfordSummary([1e16, 1e16 + 2]);
  eq(w16.sampleVariance, 2, "Gate-A F05: [1e16, 1e16+2] sampleVariance === 2");

  const perms = [
    [1e15, 1e15 + 1, 1e15 + 2],
    [1e15, 1e15 + 2, 1e15 + 1],
    [1e15 + 1, 1e15, 1e15 + 2],
    [1e15 + 1, 1e15 + 2, 1e15],
    [1e15 + 2, 1e15, 1e15 + 1],
    [1e15 + 2, 1e15 + 1, 1e15],
  ];
  for (const p of perms) {
    eq(welfordSummary(p).sampleVariance, 1, "Gate-A F05: permutation invariance on 1e15+{0,1,2}");
  }

  const wConst = welfordSummary([1e15, 1e15, 1e15]);
  eq(wConst.sampleVariance, 0, "Gate-A F05: constant array sampleVariance === 0");
  eq(wConst.mean, 1e15, "Gate-A F05: constant array mean === 1e15");

  const wTiny = welfordSummary([1e-200, 2e-200]);
  ok(wTiny.ok && wTiny.sampleStd > 0 && wTiny.varianceUnderflow === true, "Gate-A F05: tiny values retain nonzero sampleStd");

  const wExt = welfordSummary([-1e308, 1e308]);
  eq(wExt.mean, 0, "Gate-A F05: opposite-sign extreme mean === 0");
  eq(wExt.sampleVariance, null, "Gate-A F05: opposite-sign extreme variance overflow -> null");
  eq(wExt.ok, false, "Gate-A F05: opposite-sign extreme ok === false");

  // Finding 01: Separate plannedBackends from executable backends + reject forged GPU reports in Node
  const exp03 = getExperimentById("EXP-03-001");
  const exp04 = getExperimentById("EXP-04-001");
  const exp01 = getExperimentById("EXP-01-001");
  ok(!exp03.backends.includes("webgl2-f32") && exp03.plannedBackends.includes("webgl2-f32"),
    "Gate-A F01: EXP-03 webgl2-f32 is plannedBackends, not executable backends");
  ok(!exp04.backends.includes("webgl2-f32") && exp04.plannedBackends.includes("webgl2-f32"),
    "Gate-A F01: EXP-04 webgl2-f32 is plannedBackends, not executable backends");
  ok(!exp01.backends.includes("cpu-mpmath") && exp01.plannedBackends.includes("cpu-mpmath"),
    "Gate-A F01: EXP-01 cpu-mpmath is plannedBackends, not executable backends");
  eq(resolveExperimentExecutor(exp03, "webgl2-f32").ok, false, "Gate-A F01: resolveExperimentExecutor rejects webgl2-f32");
  eq(resolveExperimentExecutor(exp01, "cpu-mpmath").ok, false, "Gate-A F01: resolveExperimentExecutor rejects cpu-mpmath");
  eq(resolveExperimentExecutor(exp03, "cpu-f64").ok, true, "Gate-A F01: resolveExperimentExecutor resolves cpu-f64");

  const rep03 = await runExperiment(createDefaultRecipe("EXP-03-001"));
  const forgedGpu = JSON.parse(JSON.stringify(rep03));
  forgedGpu.recipe.backend = "webgl2-f32";
  forgedGpu.recipe.precision = "float32";
  forgedGpu.recipeHash = computeRecipeHash(forgedGpu.recipe);
  forgedGpu.resultHash = computeDeterministicResultHash(forgedGpu);
  const gpuChk = verifyExperimentReportIntegrity(forgedGpu);
  ok(!gpuChk.ok, "Gate-A F01: forged webgl2-f32 PASS report rejected in Node without WebGL2");

  // Findings 02-03: All 8 geometry/dynamics reports survive Python json.dumps(..., sort_keys=True) round-trip
  const geoIds = ["EXP-01-001", "EXP-02-001", "EXP-03-001", "EXP-04-001", "EXP-05-001", "EXP-06-001", "EXP-08-001", "EXP-10-001"];
  for (const gid of geoIds) {
    const rep = await runExperiment(createDefaultRecipe(gid));
    const pySorted = execFileSync(
      "python3",
      ["-c", "import sys, json; print(json.dumps(json.loads(sys.stdin.read()), sort_keys=True))"],
      { input: JSON.stringify(rep), encoding: "utf8" }
    );
    const rt = JSON.parse(pySorted);
    const rtChk = verifyExperimentReportIntegrity(rt);
    ok(rtChk.ok, "Gate-A F02: " + gid + " passes verifyExperimentReportIntegrity after Python sort_keys=True round-trip: " + JSON.stringify(rtChk.errors));
  }

  // Finding 02: Consistent JS rejection of row swaps (SAMPLE_ORDER_MISMATCH)
  const swapped = JSON.parse(JSON.stringify(rep03));
  const tmpRow = swapped.results[0];
  swapped.results[0] = swapped.results[1];
  swapped.results[1] = tmpRow;
  swapped.resultHash = computeDeterministicResultHash(swapped);
  const swapChk = verifyExperimentReportIntegrity(swapped);
  ok(!swapChk.ok && swapChk.errors.some((e) => e.code === "SAMPLE_ORDER_MISMATCH"),
    "Gate-A F02: row swap rejected with SAMPLE_ORDER_MISMATCH");

  // Finding 03: Missing pointDeOvershoot returns structured error instead of throwing uncaught TypeError
  const missingOv = JSON.parse(JSON.stringify(rep03));
  delete missingOv.results[0].pointDeOvershoot;
  missingOv.resultHash = computeDeterministicResultHash(missingOv);
  let threwUncaught = false;
  let missRes = null;
  try {
    missRes = verifyExperimentReportIntegrity(missingOv);
  } catch (_) {
    threwUncaught = true;
  }
  ok(!threwUncaught && missRes && !missRes.ok, "Gate-A F03: missing pointDeOvershoot returns structured error without throwing");
  ok(missRes.errors.some((e) => e.path === "$.results[0].pointDeOvershoot" && e.code === "MISSING_SAMPLE_FIELD" && typeof e.message === "string"),
    "Gate-A F03: structured error carries path, code, and explanation");
}
console.log("Gate A core checks (F01, F02-03, F05): ok");


// Gate B Findings 12-14: 14/14 registry metadata, published fixture parity (incl. EXP-04), shared formatter
{
  const { readFileSync } = await import("fs");
  const { join, dirname } = await import("path");
  const { fileURLToPath } = await import("url");
  const { formatExperimentResultSummary, formatVerificationClaims, VERIFICATION_CLAIM_KEYS } =
    await import("../site/fractals/experiments/format.js");
  const { runExperiment } = await import("../site/fractals/experiments/runner.js");
  const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");

  const list = listResearchExperiments();
  eq(list.length, 14, "14 registered research experiments");
  eq(list.filter((e) => e.implemented).length, 14, "all 14/14 research experiments are IMPLEMENTED");

  for (const e of list) {
    ok(typeof e.description === "string" && e.description.length > 10, e.id + " has registry description");
    ok(typeof e.unitOfAnalysis === "string" && e.unitOfAnalysis.length > 3, e.id + " has unitOfAnalysis");
    ok(typeof e.limitations === "string" && e.limitations.length > 10, e.id + " has limitations");
    ok(typeof e.publishedFixture === "string" && e.publishedFixture.endsWith(".json"), e.id + " has publishedFixture");
    const claims = formatVerificationClaims(e);
    eq(claims.length, VERIFICATION_CLAIM_KEYS.length, e.id + " exposes all 5 verification claims");
    for (const c of claims) {
      ok(typeof c.value === "string" && c.value.length > 5 && c.value !== "Not specified", e.id + " claim " + c.key);
    }
    const fixtureRecipe = JSON.parse(readFileSync(join(rootDir, e.publishedFixture), "utf8"));
    const defaultRecipe = createDefaultRecipe(e.id);
    eq(JSON.stringify(defaultRecipe), JSON.stringify(fixtureRecipe), e.id + " createDefaultRecipe matches published fixture");
  }

  // Finding 13: EXP-04 Explore/Reproduce default recipe produces exact archived recipeHash & resultHash
  const exp04Rep = await runExperiment(createDefaultRecipe("EXP-04-001"));
  eq(exp04Rep.status, "PASS", "EXP-04 default recipe passes");
  eq(exp04Rep.recipeHash, "8026931e58baa2291f2ab73e8ab306557d5b54e6b4874b2f1c0b74f64f3e4db0", "EXP-04 recipeHash matches archive");
  eq(exp04Rep.resultHash, "43ccb009f7810e8f0cd84c9c0e8831053c7263f531b22f34f5590a9ba32c1b82", "EXP-04 resultHash matches archive");

  // Finding 12: shared formatter surfaces unitOfAnalysis, excluded/denominator counts, and limitations
  const exp04Meta = list.find((e) => e.id === "EXP-04-001");
  const formatted = formatExperimentResultSummary(exp04Rep, exp04Meta);
  ok(formatted.includes(exp04Meta.unitOfAnalysis), "shared formatter includes unitOfAnalysis");
  ok(formatted.includes("denominators/excluded"), "shared formatter includes denominator/excluded counts");
  ok(formatted.includes("scope limit:"), "shared formatter includes limitations");
}
console.log("Gate B Findings 12-14 registry/fixture/format checks: ok");

console.log("test_experiment_core: all " + checks + " checks passed");





