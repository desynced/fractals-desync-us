/* v2.7.1 Guided Investigation 02 (Entry 08) calculation adapter.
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

export const ENTRY08_PARAM_BOUNDS = Object.freeze({
  tau: Object.freeze({ min: 2, max: 32, label: "tau" }),
  steps: Object.freeze({ min: 8, max: 256, label: "steps" }),
  seed: Object.freeze({ min: 0, max: 4294967295, label: "seed" }),
  samples: Object.freeze({ min: 1, max: 64, label: "samples" }),
});

/* Strict integer validation for raw UI/string inputs.
 * Rejects blank, whitespace, fractional, scientific notation, negative, nonfinite,
 * and out-of-range values without substituting defaults. */
export function validateEntry08Inputs(raw) {
  const input = raw && typeof raw === "object" ? raw : {};
  const fieldErrors = {};
  const parsed = {};
  for (const key of ["tau", "steps", "seed", "samples"]) {
    const b = ENTRY08_PARAM_BOUNDS[key];
    const v = input[key];
    const s = v === null || v === undefined ? "" : String(v).trim();
    if (s === "") {
      fieldErrors[key] = b.label + " is required (integer " + b.min + " to " + b.max + ").";
      continue;
    }
    if (!/^\d+$/.test(s)) {
      fieldErrors[key] = b.label + " must be a whole integer (" + b.min + " to " + b.max + ").";
      continue;
    }
    const n = Number(s);
    if (!Number.isSafeInteger(n) || n < b.min || n > b.max) {
      fieldErrors[key] = b.label + " must be an integer between " + b.min + " and " + b.max + ".";
      continue;
    }
    parsed[key] = n;
  }
  const errorList = Object.values(fieldErrors);
  if (errorList.length > 0) {
    return { ok: false, params: null, fieldErrors, errors: errorList };
  }
  return {
    ok: true,
    params: {
      beta: ENTRY08_DEFAULTS.beta,
      gamma: ENTRY08_DEFAULTS.gamma,
      tau: parsed.tau,
      steps: parsed.steps,
      seed: parsed.seed,
      samples: parsed.samples,
    },
    fieldErrors: {},
    errors: [],
  };
}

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
  const minStepsToObserveTransition = lagSlots + 1;
  const transitionObserved = baseParams.steps >= minStepsToObserveTransition;

  return {
    ok: true,
    params: baseParams,
    x0,
    lagSlots,
    lagTime,
    horizon,
    firstMovingStep: lagSlots,
    firstEligibleStep: lagSlots,
    minStepsToObserveTransition,
    transitionObserved,
    legacyRun,
    hermiteRun,
    hermiteTrace,
    frozenTrace,
    discrepancy,
    researchCompareUrl,
    cliCommands: {
      extractBundles: "node -e \"const fs=require('fs'),n=JSON.parse(fs.readFileSync('entry-08-investigation-notebook.json','utf8'));fs.writeFileSync('entry08-frozen.bundle.json',JSON.stringify(n.replayBundles.legacy,null,2));fs.writeFileSync('entry08-hermite.bundle.json',JSON.stringify(n.replayBundles.hermite,null,2));\"",
      verifyLegacy: "node cli/fractals-cli.mjs verify-receipt entry08-frozen.bundle.json",
      verifyHermite: "node cli/fractals-cli.mjs verify-receipt entry08-hermite.bundle.json",
    },
  };
}

/* Hold D and T fixed and run refinement r = 1, 2, 4 via MG-HERMITE-08-v2.
 * Computes sample 0 finalX(T) discrepancies and suppresses ratio near reporting
 * floor (1e-11) or zero; never requires monotonicity. */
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
    sampleIndex: 0,
    samples: p.samples,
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

export function buildEntry08NotebookJson(state, pair, refinementStudy) {
  const out = {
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
  if (refinementStudy && refinementStudy.ok && refinementStudy.runs) {
    const r1 = refinementStudy.runs[1];
    const r2 = refinementStudy.runs[2];
    const r4 = refinementStudy.runs[4];
    out.refinementStudy = {
      sampleIndex: refinementStudy.sampleIndex ?? 0,
      lagTime: refinementStudy.lagTime,
      horizon: refinementStudy.horizon,
      diff12: refinementStudy.diff12,
      diff24: refinementStudy.diff24,
      ratio: refinementStudy.ratio,
      ratioSuppressed: refinementStudy.ratioSuppressed,
      replayBundles: {
        r1: { recipe: r1.recipe, receipt: r1.receipt, result: r1.result },
        r2: { recipe: r2.recipe, receipt: r2.receipt, result: r2.result },
        r4: { recipe: r4.recipe, receipt: r4.receipt, result: r4.result },
      },
    };
  }
  return out;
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
