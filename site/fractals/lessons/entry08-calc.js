/* v2.7.0 Guided Investigation 02 (Entry 08) calculation adapter.
 * Adapts shared custom-runner-core.js and mackey-glass-v2.js snapshots directly.
 * Zero second solver, zero DOM, zero browser storage.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import {
  runCustomRecipe, createDefaultEntry08HermiteRecipe, encodeRecipeToUrlParam,
  neutralizeCsvCell, stepMackeyGlassFrozenDelay, MG_HERMITE_METHOD_ID, MG_FROZEN_METHOD_ALIAS,
} from "../research/custom-runner-core.js";
import { integrateMG, MG_BASE_STEP_H } from "../research/mackey-glass-v2.js";
import { computeEntry08PairedDiscrepancy } from "../research/custom-runner-compare.js";
import { createPrng } from "../experiments/prng.js";

export const ENTRY08_DEFAULTS = Object.freeze({
  beta: 2.0,
  gamma: 1.0,
  tau: 10,
  steps: 64,
  samples: 1,
  seed: 7,
});

export function sampleX0ForSeed(seed) {
  const rng = createPrng(seed, 8);
  return 0.5 + rng.nextFloat() * 0.8;
}

export function buildEntry08Pair(overrides) {
  const p = Object.assign({}, ENTRY08_DEFAULTS, overrides || {});
  const baseParams = {
    beta: p.beta,
    gamma: p.gamma,
    tau: p.tau,
    steps: p.steps,
    samples: p.samples,
    seed: p.seed,
  };
  const legacyRecipe = {
    origin: "custom-user-recipe",
    runnerVersion: "1.1.0",
    kernel: "entry-08",
    label: "INV-08 Frozen (1.1.0)",
    params: baseParams,
  };
  const hermiteRecipe = createDefaultEntry08HermiteRecipe({
    label: "INV-08 Hermite (1.2.0)",
    params: Object.assign({}, baseParams, { refinement: 1 }),
  });

  const legacyRun = runCustomRecipe(legacyRecipe);
  const hermiteRun = runCustomRecipe(hermiteRecipe);
  if (!legacyRun.ok || !hermiteRun.ok) {
    return { ok: false, errors: (legacyRun.errors || []).concat(hermiteRun.errors || []) };
  }

  const x0 = sampleX0ForSeed(baseParams.seed);
  const hermiteTrace = integrateMG(Object.assign({}, baseParams, { refinement: 1 }), x0, { recordTrace: true });
  const frozenTrace = stepMackeyGlassFrozenDelay(baseParams, new Array(baseParams.tau).fill(x0), x0);
  const discrepancy = computeEntry08PairedDiscrepancy(legacyRun, hermiteRun);

  const encA = encodeRecipeToUrlParam(legacyRun.recipe);
  const encB = encodeRecipeToUrlParam(hermiteRun.recipe);
  const researchCompareUrl = "/research#recipeDiffSection&recipeA=" + encA + "&recipeB=" + encB;

  const lagSlots = baseParams.tau - 1;
  const lagTime = lagSlots * MG_BASE_STEP_H;
  const horizon = baseParams.steps * MG_BASE_STEP_H;

  return {
    ok: true,
    params: baseParams,
    x0,
    lagSlots,
    lagTime,
    horizon,
    firstMovingStep: lagSlots,
    legacyRun,
    hermiteRun,
    hermiteTrace,
    frozenTrace,
    discrepancy,
    researchCompareUrl,
    cliCommands: {
      runLegacy: "node cli/fractals-cli.mjs run-custom entry08-frozen.recipe.json > entry08-frozen.bundle.json",
      runHermite: "node cli/fractals-cli.mjs run-custom entry08-hermite.recipe.json > entry08-hermite.bundle.json",
      verifyLegacy: "node cli/fractals-cli.mjs verify-receipt entry08-frozen.bundle.json",
      verifyHermite: "node cli/fractals-cli.mjs verify-receipt entry08-hermite.bundle.json",
    },
  };
}

/* Hold D and T fixed and run refinement r = 1, 2, 4 via MG-HERMITE-08-v2.
 * Suppresses ratio near reporting floor (1e-11) or zero; never requires monotonicity. */
export function buildRefinementStudy(overrides) {
  const p = Object.assign({}, ENTRY08_DEFAULTS, overrides || {});
  const runs = {};
  for (const r of [1, 2, 4]) {
    const rec = createDefaultEntry08HermiteRecipe({
      label: "INV-08 Refine r=" + r,
      params: {
        beta: p.beta,
        gamma: p.gamma,
        tau: p.tau,
        steps: p.steps,
        samples: p.samples,
        seed: p.seed,
        refinement: r,
      },
    });
    const out = runCustomRecipe(rec);
    if (!out.ok) return { ok: false, errors: out.errors };
    runs[r] = out;
  }
  const x1 = runs[1].result.rows[0].finalX;
  const x2 = runs[2].result.rows[0].finalX;
  const x4 = runs[4].result.rows[0].finalX;
  const diff12 = Math.abs(x1 - x2);
  const diff24 = Math.abs(x2 - x4);
  const floor = 1e-11;
  const ratioSuppressed = diff24 <= floor || diff12 <= floor;
  const ratio = ratioSuppressed ? null : Number((diff12 / diff24).toPrecision(6));
  return {
    ok: true,
    lagTime: runs[1].result.summary.lagTime,
    horizon: runs[1].result.summary.horizon,
    x1, x2, x4,
    diff12: Number(diff12.toPrecision(6)),
    diff24: Number(diff24.toPrecision(6)),
    ratio,
    ratioSuppressed,
    runs,
  };
}

export function buildEntry08NotebookJson(state, pair) {
  return {
    lessonId: "entry-08",
    investigationId: "INV-08-002",
    methodVersion: "1.2.0",
    storage: "in-memory only; reload clears notes; never embedded in share URLs",
    stage: state.stage,
    prediction: state.prediction,
    observation: state.observation,
    recipeIds: {
      legacy: pair.legacyRun.receipt.recipeId,
      hermite: pair.hermiteRun.receipt.recipeId,
    },
    replayBundles: {
      legacy: { recipe: pair.legacyRun.recipe, receipt: pair.legacyRun.receipt, result: pair.legacyRun.result },
      hermite: { recipe: pair.hermiteRun.recipe, receipt: pair.hermiteRun.receipt, result: pair.hermiteRun.result },
    },
  };
}

export function buildEntry08NotebookCsv(pair, observationNotes) {
  const header = ["method", "runnerVersion", "sample", "x0", "finalX", "span", "recipeId", "recipeHash", "resultHash", "notes"];
  const lines = [header.map(neutralizeCsvCell).join(",")];
  const noteText = String(observationNotes || "");
  const emit = (methodLabel, run) => {
    for (const row of run.result.rows) {
      lines.push([
        methodLabel,
        run.result.runnerVersion,
        row.sample,
        row.x0,
        row.finalX,
        row.span,
        run.receipt.recipeId,
        run.receipt.recipeHash,
        run.receipt.resultHash,
        noteText,
      ].map(neutralizeCsvCell).join(","));
    }
  };
  emit(MG_FROZEN_METHOD_ALIAS, pair.legacyRun);
  emit(MG_HERMITE_METHOD_ID, pair.hermiteRun);
  return lines.join("\n") + "\n";
}
