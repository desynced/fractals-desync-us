/* Regression tests for v1.3.0 Phase 1 scientific engine features:
 * - Kahan compensated summation
 * - Safeguarded bisection root refinement
 * - Emulated double-float (hi + lo float32 pair) precision
 * - Condition-number / numerical reliability reporting
 * - 1-to-1 browser/CLI Recipe JSON round-trip
 * - Entry 08 tighter RK4 ODE integration
 * - app.js busy-window queued fractals-jump + #entrySwitch resync
 * - Lean 4 proof hygiene (zero sorry, zero axiom, plain ASCII)
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import assert from "assert";
import { readFileSync, writeFileSync, unlinkSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { spawnSync } from "child_process";
import { tmpdir } from "os";
import {
  createKahanAccumulator, kahanSum, safeguardedBisect,
  GLSL_SAFEGUARDED_BISECT, GLSL_DOUBLE_FLOAT,
  dfFrom, dfAdd, dfSub, dfMul, dfValue,
  unitForParam, assessParameterReliability, lweFrobeniusConditionNumber, FRICKE_CAYLEY_SINGULARITIES,
} from "../site/fractals/numerical.js";
import { RECIPE_SCHEMA, buildRecipeObject, parseRecipeJson, applyRecipeToState, recipeToCliParams } from "../site/fractals/recipe.js";
import { resolveEntry, runKernel } from "../cli/kernels.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CLI = join(ROOT, "cli", "fractals-cli.mjs");

// 1. Kahan compensated summation
{
  const vals = [1e16];
  for (let i = 0; i < 10000; i++) vals.push(1.0);
  vals.push(-1e16);
  const naive = vals.reduce((a, b) => a + b, 0);
  const kahan = kahanSum(vals);
  assert.strictEqual(kahan, 10000, "Kahan sum should preserve 10000 exactly, got " + kahan);
  assert.notStrictEqual(naive, 10000, "Naive sum should lose precision for sanity");
  const acc = createKahanAccumulator(0);
  for (let i = 0; i < 1000; i++) acc.add(0.1);
  assert.ok(Math.abs(acc.value() - 100.0) < 1e-13, "Kahan accumulator drift too large: " + acc.value());
  console.log("ok   Kahan compensated summation");
}

// 2. Safeguarded bisection root refinement
{
  const f = (t) => t * t - 2.0;
  const r = safeguardedBisect(f, 1.0, 2.0, f(1.0), f(2.0), 6);
  assert.strictEqual(r.bracketed, true);
  assert.strictEqual(r.iterations, 6);
  assert.ok(Math.abs(r.t - Math.SQRT2) < 1 / 64, "Bisection error too large: " + Math.abs(r.t - Math.SQRT2));
  assert.ok(Math.abs(r.width - 1 / 64) < 1e-12, "Bisection bracket width should be 1/64");

  const unbracketed = safeguardedBisect((t) => t * t + 1.0, 0.0, 1.0, null, null, 6);
  assert.strictEqual(unbracketed.bracketed, false);
  assert.strictEqual(unbracketed.iterations, 0);
  assert.ok(GLSL_SAFEGUARDED_BISECT.includes("bracketCrossed") && GLSL_SAFEGUARDED_BISECT.includes("bisectAdvance"));
  console.log("ok   Safeguarded bisection root refinement (CPU + GLSL)");
}

// 3. Emulated double-float (hi + lo float32 pair)
{
  const a = 1.0;
  const b = 1e-7;
  const f32Sum = Math.fround(Math.fround(a) + Math.fround(b));
  const dfS = dfAdd(dfFrom(a), dfFrom(b));
  const dfErr = Math.abs(dfValue(dfS) - (a + b));
  const f32Err = Math.abs(f32Sum - (a + b));
  assert.ok(dfErr < 1e-12, "dfAdd error too large: " + dfErr);
  assert.ok(dfErr < f32Err, "dfAdd should beat plain float32: df=" + dfErr + " f32=" + f32Err);

  const p = dfMul(dfFrom(Math.PI), dfFrom(Math.E));
  const pErr = Math.abs(dfValue(p) - Math.PI * Math.E);
  const f32ProdErr = Math.abs(Math.fround(Math.fround(Math.PI) * Math.fround(Math.E)) - Math.PI * Math.E);
  assert.ok(pErr < 1e-12 && pErr < f32ProdErr, "dfMul should achieve ~48-bit precision");

  const d = dfSub(dfS, dfFrom(a));
  assert.ok(Math.abs(dfValue(d) - b) < 1e-13, "dfSub cancellation error too large: " + Math.abs(dfValue(d) - b));
  assert.ok(GLSL_DOUBLE_FLOAT.includes("twoSum") && GLSL_DOUBLE_FLOAT.includes("twoProd") && GLSL_DOUBLE_FLOAT.includes("df_mul"));
  console.log("ok   Emulated double-float (hi + lo) precision");
}

// 4. P1 + P6: Real Frobenius kappa_F(B), honest heuristic labeling, Cayley 4-point singularities, strict Kahan & bisection
{
  // Strict Kahan must return NaN visibly on non-finite input
  assert.ok(Number.isNaN(kahanSum([1, NaN, 2], { strict: true })), "strict Kahan must return NaN on NaN");
  assert.ok(Number.isNaN(kahanSum([1, Infinity, 2], { strict: true })), "strict Kahan must return NaN on Infinity");
  const strictAcc = createKahanAccumulator(0, { strict: true });
  strictAcc.add(1.5);
  strictAcc.add(NaN);
  assert.ok(strictAcc.hadNonFinite() && Number.isNaN(strictAcc.value()));

  // Bisection underflow safety (1e-200 * 1e-200 underflows to 0, Math.sign stays exact)
  const tinySameSign = safeguardedBisect((t) => 1e-200 + 0 * t, 0, 1, 1e-200, 1e-200, 6);
  assert.strictEqual(tinySameSign.bracketed, false, "same-sign tiny values must not look bracketed");
  const nonFinMid = safeguardedBisect((t) => (t === 0.5 ? NaN : t - 0.5), 0, 1, -0.5, 0.5, 6);
  assert.strictEqual(nonFinMid.nonFiniteMidpoint, true);
  assert.strictEqual(nonFinMid.converged, false);
  assert.strictEqual(nonFinMid.iterations, 1, "must report actual executed iterations (1), not max (6)");

  // Entry 07 exact Frobenius condition number kappa_F(B)
  const idKf = lweFrobeniusConditionNumber(0);
  assert.ok(Math.abs(idKf.kappaF - 3.0) < 1e-12, "kappa_F(I_3) must equal 3.0");
  const nom = assessParameterReliability("lwe-lattice-horizon", { skew: 0.45 });
  const ext = assessParameterReliability("lwe-lattice-horizon", { skew: 1.75 });
  assert.strictEqual(nom.metricKind, "frobenius-condition-number");
  assert.strictEqual(nom.status, "nominal");
  assert.ok(ext.status === "caution" || ext.status === "extreme");
  assert.ok(ext.frobeniusConditionNumber > nom.frobeniusConditionNumber * 2.5);
  assert.ok(nom.summary.includes("kappa_F(B)"));

  // Entry 10: heuristic numerical sensitivity (never cond) + exact 4 Cayley singularities (x*y*z = +1)
  const pinch = assessParameterReliability("fricke-vogt-quasicrystal-cavity", { invC: 0.0, depth: 22 });
  assert.strictEqual(pinch.metricKind, "heuristic-numerical-sensitivity");
  assert.ok(pinch.summary.includes("heuristic numerical sensitivity"));
  assert.ok(!pinch.summary.includes("cond"), "non-LWE entries must never label heuristic as cond");
  assert.strictEqual(pinch.status, "extreme");
  assert.ok(pinch.warnings[0].includes("(1,1,1), (1,-1,-1), (-1,1,-1), (-1,-1,1)"));
  assert.strictEqual(FRICKE_CAYLEY_SINGULARITIES.length, 4);
  for (const pt of FRICKE_CAYLEY_SINGULARITIES) {
    assert.strictEqual(pt[0] * pt[1] * pt[2], 1, "Cayley singularity must have product +1");
  }

  assert.strictEqual(unitForParam("twist"), "rad");
  assert.strictEqual(unitForParam("depth"), "iter");
  assert.strictEqual(unitForParam("errT"), "bits");
  console.log("ok   P1/P6 Frobenius kappa_F(B), heuristic labeling, Cayley 4-point singularities, strict Kahan & bisection");
}

// 5. Entry 08 tighter ODE integration tolerance
{
  const e08 = resolveEntry("08");
  const out = runKernel(e08, { tau: 1.85, steps: 80 }, 1);
  assert.ok(Number.isFinite(out.x) && Number.isFinite(out.mean));
  assert.ok(out.dt <= 0.025, "Expected tighter RK4 dt <= 0.025, got " + out.dt);
  assert.ok(out.reliabilityStatus === "nominal" || out.reliabilityStatus === "caution");
  console.log("ok   Entry 08 tighter RK4 ODE integration (dt=" + out.dt + ")");
}

// 6. 1-to-1 Browser <-> CLI Recipe JSON round-trip
{
  const recipe = buildRecipeObject({
    slug: "mandelbox-cathedral",
    params: { scale: -1.94, minR: 0.48, iters: 8 },
    seed: 7,
  });
  assert.strictEqual(recipe.schema, RECIPE_SCHEMA);
  assert.strictEqual(recipe.entry, "03");
  const parsed = parseRecipeJson(JSON.stringify(recipe), { expectedSlug: "mandelbox-cathedral" });
  assert.strictEqual(parsed.ok, true);
  assert.strictEqual(parsed.recipe.params.scale, -1.94);

  const mismatch = parseRecipeJson(JSON.stringify(recipe), { expectedSlug: "lwe-lattice-horizon" });
  assert.strictEqual(mismatch.ok, false);

  const tmpPath = join(tmpdir(), "fractals-test-recipe-" + process.pid + ".json");
  try {
    writeFileSync(tmpPath, JSON.stringify(recipe, null, 2), "utf8");
    const runRes = spawnSync(process.execPath, [CLI, "run", "--recipe", tmpPath], { encoding: "utf8" });
    assert.strictEqual(runRes.status, 0, "CLI run --recipe failed: " + runRes.stderr);
    const cliOut = JSON.parse(runRes.stdout);
    assert.strictEqual(cliOut.entry, "03");
    assert.strictEqual(cliOut.seed, 7);
    assert.ok(Number.isFinite(cliOut.de));

    const genRes = spawnSync(process.execPath, [CLI, "recipe", "10", "--param", "invC=0.2025", "--seed", "3"], { encoding: "utf8" });
    assert.strictEqual(genRes.status, 0, "CLI recipe failed: " + genRes.stderr);
    const cliRecipe = parseRecipeJson(genRes.stdout, { expectedSlug: "fricke-vogt-quasicrystal-cavity" });
    assert.strictEqual(cliRecipe.ok, true);
    const mapped = recipeToCliParams(cliRecipe.recipe);
    assert.strictEqual(mapped.C, 0.2025);
  } finally {
    try { unlinkSync(tmpPath); } catch (_) {}
  }
  console.log("ok   1-to-1 Browser/CLI Recipe JSON round-trip");
}

// 7. P3 strict recipe validation (schema version, conflicts, unknown keys, NaN, int-only, out-of-range, restore vs patch)
{
  const base = buildRecipeObject({ slug: "fricke-vogt-quasicrystal-cavity", params: { invC: 0.2, depth: 14 } });
  const specs = { invC: { type: "float", integer: false, min: -0.6, max: 0.6 }, depth: { type: "int", integer: true, min: 4, max: 24 } };

  assert.strictEqual(parseRecipeJson(Object.assign({}, base, { recipeSchemaVersion: 99 }), { fieldSpecs: specs }).ok, false, "reject bad recipeSchemaVersion");
  assert.strictEqual(parseRecipeJson({ schema: RECIPE_SCHEMA, slug: "fricke-vogt-quasicrystal-cavity", params: { invC: 0.1 } }, { fieldSpecs: specs }).ok, false, "reject missing recipeSchemaVersion");
  assert.strictEqual(parseRecipeJson(Object.assign({}, base, { entry: "07", slug: "fricke-vogt-quasicrystal-cavity" })).ok, false, "reject conflicting entry vs slug");
  assert.strictEqual(parseRecipeJson(Object.assign({}, base, { params: { invC: 0.1 }, state: { invC: 0.2 } })).ok, false, "reject conflicting params vs state");
  assert.strictEqual(parseRecipeJson(Object.assign({}, base, { params: { bogusKey: 1 }, state: { bogusKey: 1 } }), { fieldSpecs: specs }).ok, false, "reject unknown parameter key");
  assert.strictEqual(parseRecipeJson(Object.assign({}, base, { params: { invC: NaN }, state: { invC: NaN } }), { fieldSpecs: specs }).ok, false, "reject NaN");
  assert.strictEqual(parseRecipeJson(Object.assign({}, base, { params: { depth: 14.5 }, state: { depth: 14.5 } }), { fieldSpecs: specs }).ok, false, "reject fractional int");
  assert.strictEqual(parseRecipeJson(Object.assign({}, base, { params: { invC: 9.9 }, state: { invC: 9.9 } }), { fieldSpecs: specs }).ok, false, "reject out-of-range");

  // Restore Experiment resets to clean defaults; Apply Parameter Patch preserves current overrides
  const defaults = { invC: 0.0, depth: 14, clipR: 2.45 };
  const dirty = { invC: -0.3, depth: 20, clipR: 2.7 };
  const restored = applyRecipeToState(defaults, dirty, { invC: 0.2 }, "restore");
  assert.deepStrictEqual(restored, { invC: 0.2, depth: 14, clipR: 2.45 }, "restore mode must reset unmentioned keys to defaults");
  const patched = applyRecipeToState(defaults, dirty, { invC: 0.2 }, "patch");
  assert.deepStrictEqual(patched, { invC: 0.2, depth: 20, clipR: 2.7 }, "patch mode preserves current overrides");
  console.log("ok   P3 strict recipe validation + Restore Experiment vs Apply Parameter Patch");
}

// 8. P2 unified navigation scheduler in site/app.js
{
  const appSrc = readFileSync(join(ROOT, "site", "app.js"), "utf8");
  assert.ok(appSrc.includes("let navGen = 0;"), "app.js must track monotonic navGen");
  assert.ok(appSrc.includes("function scheduleRoute("), "app.js must define unified scheduleRoute()");
  assert.ok(appSrc.includes("async function drainNavigation()"), "app.js must define drainNavigation()");
  assert.ok(appSrc.includes("function syncEntrySwitch()"), "app.js must define syncEntrySwitch()");
  assert.ok(!appSrc.includes("pendingJumpSlug"), "dropdown-only pendingJumpSlug must be replaced by unified scheduler");
  console.log("ok   P2 unified navigation scheduler in site/app.js");
}

// 8. Lean 4 proof hygiene check
{
  const leanSrc = readFileSync(join(ROOT, "lean", "FractalsProofs.lean"), "utf8");
  assert.ok(!/\bsorry\b|\badmit\b|^\s*axiom\b/m.test(leanSrc), "Lean proof file must have zero sorry/admit/axiom");
  const requiredTheorems = [
    "unimodular_shear2_det_one",
    "unimodular_shear2_preserves_det",
    "unimodular_shear3_preserves_det",
    "vieta_involution",
    "vieta_preserves_fricke",
    "trace_map_preserves_fricke",
    "gf2_xor_involution",
    "vecXor_involution",
    "gf2_dot_xor_linear",
    "gf2_syndrome_linear",
    "uov_oil_vanishes",
    "uov_oil_linear_in_oil",
  ];
  for (const thm of requiredTheorems) {
    assert.ok(leanSrc.includes("theorem " + thm), "Missing Lean theorem: " + thm);
  }
  console.log("ok   Lean 4 proof hygiene (" + requiredTheorems.length + " theorems, zero sorry)");
}

console.log("PASS v1.3 scientific engine regression suite");
