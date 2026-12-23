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
  unitForParam, assessParameterReliability,
} from "../site/fractals/numerical.js";
import {
  RECIPE_SCHEMA, buildRecipeObject, parseRecipeJson, recipeToCliParams,
} from "../site/fractals/recipe.js";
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

// 4. Condition-number / reliability reporting & domain units
{
  const nom = assessParameterReliability("lwe-lattice-horizon", { skew: 0.45 });
  const ext = assessParameterReliability("lwe-lattice-horizon", { skew: 1.75 });
  assert.strictEqual(nom.status, "nominal");
  assert.ok(ext.status === "caution" || ext.status === "extreme");
  assert.ok(ext.conditionNumber > nom.conditionNumber * 3);
  assert.ok(ext.warnings.length > 0);

  const pinch = assessParameterReliability("fricke-vogt-quasicrystal-cavity", { invC: 0.0, depth: 22 });
  assert.strictEqual(pinch.status, "extreme");
  assert.ok(pinch.warnings.length >= 2);

  assert.strictEqual(unitForParam("twist"), "rad");
  assert.strictEqual(unitForParam("depth"), "iter");
  assert.strictEqual(unitForParam("errT"), "bits");
  console.log("ok   Condition-number reliability reporting and domain units");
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

// 7. app.js busy-window queued fractals-jump + #entrySwitch resync check
{
  const appSrc = readFileSync(join(ROOT, "site", "app.js"), "utf8");
  assert.ok(appSrc.includes("let pendingJumpSlug = null;"), "app.js must track pendingJumpSlug");
  assert.ok(appSrc.includes("function flushPendingJump()"), "app.js must define flushPendingJump()");
  assert.ok(appSrc.includes("function syncEntrySwitch()"), "app.js must define syncEntrySwitch()");
  const flushCalls = (appSrc.match(/flushPendingJump\(\);/g) || []).length;
  assert.ok(flushCalls >= 2, "flushPendingJump() should be called in openFractal and closeToIndex finally blocks");
  console.log("ok   app.js busy-window queued jump + #entrySwitch resync");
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
