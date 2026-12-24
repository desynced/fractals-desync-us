#!/usr/bin/env node
/* Deterministic builder for DATA-ATLAS-001 v1.0.0:
 * Versioned 14-Entry Mathematical Failure Atlas Dataset Package.
 * Runs all 15 frozen v1.4.0 experiments (EXP-00-SMOKE + EXP-01-001..EXP-14-001),
 * verifies 15/15 exact hash parity against the 03da0a9 / dcfdbeb baseline, and
 * emits deterministic JSON, CSV, Zenodo/InvenioRDM metadata sidecar, and
 * SHA256SUMS.txt under site/research-data/data-atlas-001/.
 *
 * Usage:
 *   node work/build_failure_atlas_dataset.mjs          # generate package
 *   node work/build_failure_atlas_dataset.mjs --check  # verify byte-for-byte match
 *
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runExperiment } from "../site/fractals/experiments/runner.js";
import {
  listResearchExperiments,
  createDefaultRecipe,
  SMOKE_EXPERIMENT,
} from "../site/fractals/experiments/registry.js";
import { sha256Hex } from "../site/fractals/experiments/provenance.js";
import {
  SCHEMA_VERSION,
  PLATFORM_METADATA,
} from "../site/fractals/research/artifact-schema.js";
import { BASELINE_DATASETS } from "../site/fractals/research/catalog-data.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT_DIR = path.join(ROOT, "site", "research-data", "data-atlas-001");

export const DATASET_ID = "DATA-ATLAS-001";
export const DATASET_VERSION = "1.0.0";

const FROZEN_SMOKE = Object.freeze({
  recipeHash: "4d922f0c058a661ff0ebc58c26d8b6ea44c6d79af857b3f35276d9a5b0e48889",
  resultHash: "d3050a92c6da3ce00e478c50c86334e5b7cf492055d4ab9100887dee69cd6b5b",
});

function sortKeysDeep(value) {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (value && typeof value === "object") {
    const out = {};
    for (const k of Object.keys(value).sort()) {
      out[k] = sortKeysDeep(value[k]);
    }
    return out;
  }
  return value;
}

function stablePrettyJson(obj) {
  return JSON.stringify(sortKeysDeep(obj), null, 2) + "\n";
}

function csvEscape(v) {
  const s = v === null || v === undefined ? "" : String(v);
  if (/[",\r\n]/.test(s)) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

function formatNum(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "boolean") return v ? 1 : 0;
  return v;
}

export const ENTRY_CLASSIFIERS = Object.freeze({
  "EXP-01-001": {
    rule: "positive if f32Disagrees or f64Disagrees; negative otherwise",
    classify(r) {
      const fail = Boolean(r.f32Disagrees || r.f64Disagrees);
      return {
        coordinate: "L=" + r.wordLength + "|R=" + r.relatorCount,
        outcome: fail ? "positive" : "negative",
        metricName: "f32ExactDrift",
        metricValue: formatNum(r.f32ExactDrift),
        classificationReason: fail
          ? (r.f64Disagrees ? "f64_or_f32_drift_exceeds_tol" : "f32_drift_exceeds_tol")
          : "within_drift_tolerance",
      };
    },
  },
  "EXP-02-001": {
    rule: "positive if initialBranchCutStraddle, escapeClassificationDisagrees, f32Disagrees, or f64Disagrees; negative otherwise",
    classify(r) {
      const fail = Boolean(
        r.initialBranchCutStraddle ||
        r.escapeClassificationDisagrees ||
        r.f32Disagrees ||
        r.f64Disagrees
      );
      return {
        coordinate: "regime=" + r.regime + "|eps=1e-" + r.epsExp,
        outcome: fail ? "positive" : "negative",
        metricName: "branchJumpMagnitude",
        metricValue: formatNum(r.branchJumpMagnitude),
        classificationReason: r.initialBranchCutStraddle
          ? "branch_cut_straddle_discontinuity"
          : fail
            ? "escape_or_precision_disagreement"
            : "smooth_orbit_agreement",
      };
    },
  },
  "EXP-03-001": {
    rule: "unresolved if refRayStatus === UNRESOLVED; positive if rawMarchDisagrees, fudgeMarchDisagrees, f32MarchDisagrees, or pointDeOvershoot; negative otherwise",
    classify(r) {
      const coord = "scale=" + r.scale + "|fudge=" + r.fudge;
      if (r.refRayStatus === "UNRESOLVED") {
        return {
          coordinate: coord,
          outcome: "unresolved",
          metricName: "rawMarchError",
          metricValue: null,
          classificationReason: "dual_resolution_reference_unresolved",
        };
      }
      const fail = Boolean(
        r.rawMarchDisagrees === true ||
        r.fudgeMarchDisagrees === true ||
        r.f32MarchDisagrees === true ||
        r.pointDeOvershoot === true
      );
      return {
        coordinate: coord,
        outcome: fail ? "positive" : "negative",
        metricName: "rawMarchError",
        metricValue: formatNum(r.rawMarchError),
        classificationReason: r.pointDeOvershoot === true
          ? "de_overshoot_or_march_disagreement"
          : fail
            ? "ray_march_disagreement"
            : "ray_march_agrees_with_reference",
      };
    },
  },
  "EXP-04-001": {
    rule: "unresolved if refRayStatus === UNRESOLVED; positive if jacMarchDisagrees, scalarMarchDisagrees, or f32MarchDisagrees; negative otherwise",
    classify(r) {
      const coord = "c=" + r.cPreset + "|z=" + r.sliceZ;
      if (r.refRayStatus === "UNRESOLVED") {
        return {
          coordinate: coord,
          outcome: "unresolved",
          metricName: "scalarMarchError",
          metricValue: null,
          classificationReason: "dual_resolution_reference_unresolved",
        };
      }
      const fail = Boolean(
        r.jacMarchDisagrees === true ||
        r.scalarMarchDisagrees === true ||
        r.f32MarchDisagrees === true
      );
      return {
        coordinate: coord,
        outcome: fail ? "positive" : "negative",
        metricName: "scalarMarchError",
        metricValue: formatNum(r.scalarMarchError),
        classificationReason: fail
          ? "march_disagrees_with_reference"
          : "march_agrees_with_reference",
      };
    },
  },
  "EXP-05-001": {
    rule: "positive if f32Diverged or f64Diverged; negative otherwise",
    classify(r) {
      const fail = Boolean(r.f32Diverged || r.f64Diverged);
      return {
        coordinate: "packing=" + r.packing + "|depth=" + r.depth,
        outcome: fail ? "positive" : "negative",
        metricName: "f32SoddyRelErr",
        metricValue: formatNum(r.f32SoddyRelErr),
        classificationReason: fail ? "soddy_invariant_diverged" : "soddy_invariant_within_tol",
      };
    },
  },
  "EXP-06-001": {
    rule: "positive if f32/f64 diverged, trajectory failed, or domain misclassified; negative otherwise",
    classify(r) {
      const fail = Boolean(
        r.f32Diverged ||
        r.f64Diverged ||
        r.f32DomainMisclassified ||
        r.f64DomainMisclassified ||
        r.f32TrajectoryFailed ||
        r.f64TrajectoryFailed
      );
      return {
        coordinate: "region=" + r.region + "|L=" + r.wordLen,
        outcome: fail ? "positive" : "negative",
        metricName: "f32PointDrift",
        metricValue: formatNum(r.f32PointDrift),
        classificationReason: fail ? "fundamental_domain_or_trajectory_failure" : "trajectory_and_domain_match",
      };
    },
  },
  "EXP-07-001": {
    rule: "positive if roundingCvpFail, babaiCvpFail, reducedBabaiCvpFail, exactCvpPlantedFail, or anyF64Disagree; negative otherwise",
    classify(r) {
      const fail = Boolean(
        r.roundingCvpFail ||
        r.babaiCvpFail ||
        r.reducedBabaiCvpFail ||
        r.exactCvpPlantedFail ||
        r.anyF64Disagree
      );
      return {
        coordinate: "skew=" + r.skew + "|sigma=" + r.sigma,
        outcome: fail ? "positive" : "negative",
        metricName: "babaiApproxRatio",
        metricValue: formatNum(r.babaiApproxRatio),
        classificationReason: r.babaiCvpFail
          ? "unreduced_babai_cvp_failure"
          : r.exactCvpPlantedFail
            ? "voronoi_boundary_planted_failure"
            : "all_decoders_recover_planted",
      };
    },
  },
  "EXP-08-001": {
    rule: "positive if eulerRegimeDisagrees or rk4RegimeDisagrees; negative otherwise",
    classify(r) {
      const fail = Boolean(r.eulerRegimeDisagrees || r.rk4RegimeDisagrees);
      return {
        coordinate: "tau=" + r.tau + "|dt=" + r.dt,
        outcome: fail ? "positive" : "negative",
        metricName: "eulerAmpRelErr",
        metricValue: formatNum(r.eulerAmpRelErr),
        classificationReason: r.eulerRegimeDisagrees
          ? "euler_regime_misclassification"
          : r.rk4RegimeDisagrees
            ? "rk4_regime_misclassification"
            : "integrators_match_reference_regime",
      };
    },
  },
  "EXP-09-001": {
    rule: "positive if autWithinThreshold, unifWithinThreshold, or empWithinThreshold is false, or f64WalkDisagrees; negative otherwise",
    classify(r) {
      const fail = Boolean(
        !r.autWithinThreshold ||
        !r.unifWithinThreshold ||
        !r.empWithinThreshold ||
        r.f64WalkDisagrees
      );
      return {
        coordinate: "p=" + r.prime + "|steps=" + r.walkSteps + "|start=" + r.startMode,
        outcome: fail ? "positive" : "negative",
        metricName: "tvAutExact",
        metricValue: formatNum(r.tvAutExact),
        classificationReason: fail ? "tv_above_mixing_threshold" : "mixed_within_tv_threshold",
      };
    },
  },
  "EXP-10-001": {
    rule: "positive if finite-vs-periodic-21 or precision disagreement occurs; negative otherwise",
    classify(r) {
      const fail = Boolean(
        r.exactFiniteVsPeriodic21Disagree ||
        r.f64PrecisionDisagree ||
        r.f32PrecisionDisagree ||
        r.f64Periodic21Disagree ||
        r.f32Periodic21Disagree
      );
      return {
        coordinate: "lambda=" + r.lambdaVal + "|steps=" + r.escapeSteps,
        outcome: fail ? "positive" : "negative",
        metricName: "f32InvariantDrift",
        metricValue: formatNum(r.f32InvariantDrift),
        classificationReason: fail ? "periodic_or_precision_disagreement" : "trace_and_invariant_consistent",
      };
    },
  },
  "EXP-11-001": {
    rule: "positive if Gallager or BP fails syndrome/ML or disagrees with exact ML; negative otherwise",
    classify(r) {
      const fail = Boolean(
        r.gallagerSyndromeFail ||
        r.bpSyndromeFail ||
        r.gallagerMlFail ||
        r.bpMlFail ||
        r.gallagerOutputDisagreesWithMl ||
        r.bpOutputDisagreesWithMl
      );
      return {
        coordinate: "n=" + r.n + "|w=" + r.hWeight + "|t=" + r.errorWeight,
        outcome: fail ? "positive" : "negative",
        metricName: "bpWeight",
        metricValue: formatNum(r.bpWeight),
        classificationReason: fail ? "iterative_decoder_failure_vs_ml" : "iterative_decoders_match_ml",
      };
    },
  },
  "EXP-12-001": {
    rule: "positive if a corrupted instance violates the exact Reed-Solomon degree bound but escapes single-query rejection, lands on an alternate codeword, or f64BoundDisagrees; negative otherwise. Zero-corruption controls (corruptionCount = 0, planted Hamming distance 0) are negative controls, not rejections",
    classify(r) {
      const isControl = r.corruptionCount === 0 && r.plantedHammingDistance === 0;
      const missed = Boolean(r.exactDegreeReject && !r.singleQueryReject);
      const fail = Boolean(missed || r.landedOnAlternateCodeword || r.f64BoundDisagrees);
      let reason;
      if (isControl) {
        reason = fail ? "zero_corruption_control_unexpected_event" : "zero_corruption_control_accepted";
      } else if (missed) {
        reason = "corrupted_degree_violation_missed_by_single_query";
      } else if (r.landedOnAlternateCodeword || r.f64BoundDisagrees) {
        reason = "alternate_codeword_or_bound_disagreement";
      } else if (r.exactDegreeReject && r.singleQueryReject) {
        reason = "corrupted_degree_violation_rejected_by_single_query";
      } else {
        reason = "corrupted_without_exact_degree_violation";
      }
      return {
        // domainSize keeps all 6 stratified cells distinct; configuredQueryCount is the
        // configured multi-query count Q, not a measured rejection event.
        coordinate:
          "domainSize=" + r.domainSize +
          "|mode=" + r.mode +
          "|corruptionCount=" + r.corruptionCount +
          "|configuredQueryCount=" + r.queryCount,
        outcome: fail ? "positive" : "negative",
        metricName: "conditionalAcceptanceProbability",
        metricValue: formatNum(r.conditionalAcceptanceProbability),
        classificationReason: reason,
      };
    },
  },
  "EXP-13-001": {
    rule: "positive if uniformHitHumbert, nonBacktrackingHitHumbert, or f64ProbDisagrees; negative otherwise",
    classify(r) {
      const fail = Boolean(
        r.uniformHitHumbert ||
        r.nonBacktrackingHitHumbert ||
        r.f64ProbDisagrees
      );
      return {
        coordinate: "p=" + r.prime + "|steps=" + r.walkSteps,
        outcome: fail ? "positive" : "negative",
        metricName: "seedSplitFracExact",
        metricValue: formatNum(r.seedSplitFracExact),
        classificationReason: fail ? "humbert_richelot_split_hit" : "remained_on_smooth_genus2",
      };
    },
  },
  "EXP-14-001": {
    rule: "positive if unwhippedFullRank or firstTryFullRank or firstTrySolved is false, or f64Disagrees; negative otherwise",
    classify(r) {
      const fail = Boolean(
        !r.unwhippedFullRank ||
        !r.firstTryFullRank ||
        !r.firstTrySolved ||
        r.f64Disagrees
      );
      return {
        coordinate: "mode=" + r.schemeMode + "|q=" + r.q,
        outcome: fail ? "positive" : "negative",
        metricName: "attemptsUsed",
        metricValue: formatNum(r.attemptsUsed),
        classificationReason: !r.unwhippedFullRank
          ? "unwhipped_rank_deficient"
          : !r.firstTryFullRank || !r.firstTrySolved
            ? "vinegar_retry_required"
            : "full_rank_first_try_solved",
      };
    },
  },
});

/* H3: event separation. Each entry's classification `outcome` (positive /
 * negative / unresolved) is a per-entry label for ONE named event type. The
 * pooled 164 / 214 / 6 totals therefore mix unrelated event types (numerical
 * drift, decoder failures, observed split-locus hits, missed FRI query checks,
 * ...) and MUST NOT be read as a pooled error rate. Each row publishes:
 *   eventType, eventPresent            - the named event and whether it occurred
 *   numericalFailure(+Reason)          - precision/numerical failure flags only
 *   methodStatus                       - execution status of the measured method
 *   unresolvedReference                - dual-resolution reference unresolved
 *   metricNullReason                   - why metricValue is null (null otherwise)
 *   sampleFlags                        - raw sample-level flags, kept visible
 */
function flagStr(obj, keys) {
  return keys
    .filter((k) => obj[k] !== undefined)
    .map((k) => k + "=" + (obj[k] === null ? "null" : String(obj[k])))
    .join(";");
}
function anyTrue(obj, keys) {
  return keys.some((k) => obj[k] === true);
}

export const EVENT_PROFILES = Object.freeze({
  "EXP-01-001": {
    eventType: "precision_drift_beyond_tolerance",
    eventCategory: "numerical-precision",
    flags: ["f32Disagrees", "f64Disagrees"],
    numericalFailure: (r) => anyTrue(r, ["f32Disagrees", "f64Disagrees"]),
    methodStatus: () => "OK",
  },
  "EXP-02-001": {
    eventType: "branch_cut_or_precision_disagreement",
    eventCategory: "numerical-precision",
    flags: ["initialBranchCutStraddle", "escapeClassificationDisagrees", "f32Disagrees", "f64Disagrees"],
    numericalFailure: (r) => anyTrue(r, ["f32Disagrees", "f64Disagrees"]),
    methodStatus: () => "OK",
  },
  "EXP-03-001": {
    eventType: "ray_march_disagreement_with_resolved_reference",
    eventCategory: "method-vs-reference",
    flags: ["refRayStatus", "rawMarchDisagrees", "fudgeMarchDisagrees", "f32MarchDisagrees", "pointDeOvershoot"],
    numericalFailure: () => null,
    methodStatus: (r) => String(r.rawMarchRayStatus || "OK"),
    unresolved: (r) => r.refRayStatus === "UNRESOLVED",
  },
  "EXP-04-001": {
    eventType: "ray_march_disagreement_with_resolved_reference",
    eventCategory: "method-vs-reference",
    flags: ["refRayStatus", "jacMarchRayStatus", "scalarMarchRayStatus", "f32MarchRayStatus", "jacMarchDisagrees", "scalarMarchDisagrees", "f32MarchDisagrees"],
    numericalFailure: () => null,
    methodStatus: (r) =>
      r.scalarMarchRayStatus === "STEP_BUDGET_EXHAUSTED" || r.f32MarchRayStatus === "STEP_BUDGET_EXHAUSTED"
        ? "STEP_BUDGET_EXHAUSTED"
        : String(r.jacMarchRayStatus || "OK"),
    unresolved: (r) => r.refRayStatus === "UNRESOLVED",
  },
  "EXP-05-001": {
    eventType: "soddy_invariant_divergence",
    eventCategory: "numerical-precision",
    flags: ["f32Diverged", "f64Diverged", "f32ExecutionStatus", "f64ExecutionStatus"],
    numericalFailure: (r) => anyTrue(r, ["f32Diverged", "f64Diverged"]),
    methodStatus: (r) => (r.f32ExecutionStatus !== "VALID" ? "f32:" + r.f32ExecutionStatus : "f64:" + r.f64ExecutionStatus),
  },
  "EXP-06-001": {
    eventType: "fundamental_domain_or_trajectory_failure",
    eventCategory: "numerical-precision",
    flags: ["f32Diverged", "f64Diverged", "f32DomainMisclassified", "f64DomainMisclassified", "f32TrajectoryFailed", "f64TrajectoryFailed"],
    numericalFailure: (r) => anyTrue(r, ["f32Diverged", "f64Diverged"]),
    methodStatus: () => "OK",
  },
  "EXP-07-001": {
    eventType: "decoder_cvp_or_planted_vector_failure",
    eventCategory: "decoder-correctness",
    flags: ["roundingCvpFail", "babaiCvpFail", "reducedBabaiCvpFail", "exactCvpPlantedFail", "plantedIsCvpOptimal", "anyF64Disagree"],
    numericalFailure: (r) => Boolean(r.anyF64Disagree),
    methodStatus: () => "OK",
  },
  "EXP-08-001": {
    eventType: "integrator_hopf_regime_disagreement",
    eventCategory: "method-vs-reference",
    flags: ["eulerRegimeDisagrees", "rk4RegimeDisagrees", "rk4ExecutionStatus", "eulerExecutionStatus"],
    numericalFailure: () => null,
    methodStatus: (r) => "rk4:" + r.rk4ExecutionStatus + ";euler:" + r.eulerExecutionStatus,
  },
  "EXP-09-001": {
    eventType: "tv_distance_above_mixing_threshold",
    eventCategory: "threshold-observation",
    flags: ["autWithinThreshold", "unifWithinThreshold", "empWithinThreshold", "f64WalkDisagrees"],
    numericalFailure: (r) => Boolean(r.f64WalkDisagrees),
    methodStatus: () => "OK",
  },
  "EXP-10-001": {
    eventType: "periodic_reference_or_precision_disagreement",
    eventCategory: "numerical-precision",
    flags: ["exactFiniteVsPeriodic21Disagree", "f64PrecisionDisagree", "f32PrecisionDisagree", "f64Periodic21Disagree", "f32Periodic21Disagree", "f32ExecutionStatus"],
    numericalFailure: (r) => anyTrue(r, ["f64PrecisionDisagree", "f32PrecisionDisagree"]),
    methodStatus: (r) => "f32:" + r.f32ExecutionStatus,
  },
  "EXP-11-001": {
    eventType: "iterative_decoder_failure_vs_exact_ml",
    eventCategory: "decoder-correctness",
    flags: ["gallagerSyndromeFail", "bpSyndromeFail", "gallagerMlFail", "bpMlFail", "gallagerOutputDisagreesWithMl", "bpOutputDisagreesWithMl", "mlPlantedFail", "mlTieCount", "plantedIsMlOptimal", "bpExecutionStatus"],
    numericalFailure: () => null,
    methodStatus: (r) => "bp:" + r.bpExecutionStatus + ";gallager:" + r.gallagerExecutionStatus,
  },
  "EXP-12-001": {
    eventType: "corrupted_degree_violation_missed_by_single_query",
    eventCategory: "verifier-check-observation",
    flags: ["domainSize", "corruptionCount", "queryCount", "plantedHammingDistance", "exactDegreeReject", "singleQueryReject", "multiQueryReject", "queriesFailedCount", "landedOnAlternateCodeword", "f64BoundDisagrees"],
    numericalFailure: (r) => Boolean(r.f64BoundDisagrees),
    methodStatus: (r) => "f64Bound:" + r.f64BoundExecutionStatus,
    control: (r) => r.corruptionCount === 0 && r.plantedHammingDistance === 0,
  },
  "EXP-13-001": {
    eventType: "sampled_walk_hit_humbert_split_locus",
    eventCategory: "sampled-walk-observation",
    flags: ["uniformHitHumbert", "nonBacktrackingHitHumbert", "uniformStep1HitHumbert", "verifiedSmoothBranchCount", "naSplitBranchCount", "f64ProbDisagrees"],
    numericalFailure: (r) => Boolean(r.f64ProbDisagrees),
    methodStatus: (r) => "f64Prob:" + r.f64ProbExecutionStatus,
  },
  "EXP-14-001": {
    eventType: "rank_deficiency_or_retry_observed",
    eventCategory: "solver-rank-observation",
    flags: ["unwhippedRank", "unwhippedFullRank", "firstTryRank", "firstTryFullRank", "firstTrySolved", "retrySolved", "attemptsUsed", "f64Disagrees"],
    numericalFailure: (r) => Boolean(r.f64Disagrees),
    methodStatus: (r) => "f64:" + r.f64ExecutionStatus,
  },
});

function metricNullReason(expId, r, c) {
  if (c.metricValue !== null) return null;
  if ((expId === "EXP-03-001" || expId === "EXP-04-001") && r.refRayStatus === "UNRESOLVED") {
    return "dual_resolution_reference_unresolved_so_march_error_not_scored";
  }
  if (expId === "EXP-04-001" && r.scalarMarchRayStatus === "STEP_BUDGET_EXHAUSTED") {
    return "scalar_march_step_budget_exhausted_no_hit_distance";
  }
  if (expId === "EXP-05-001") {
    return "f32_soddy_relative_error_undefined_status_" + String(r.f32ExecutionStatus);
  }
  if (expId === "EXP-07-001") {
    return r.cvpDist === 0
      ? "approximation_ratio_undefined_exact_cvp_distance_zero"
      : "approximation_ratio_not_reported";
  }
  if (expId === "EXP-10-001") {
    return "f32_invariant_drift_unavailable_status_" + String(r.f32ExecutionStatus);
  }
  return "metric_not_reported_by_sample";
}

export function describeRowEvents(expId, r, c) {
  const prof = EVENT_PROFILES[expId];
  if (!prof) throw new Error("Missing EVENT_PROFILES entry for " + expId);
  const unresolved = prof.unresolved ? Boolean(prof.unresolved(r)) : false;
  const nf = prof.numericalFailure(r);
  return {
    eventType: prof.eventType,
    eventCategory: prof.eventCategory,
    eventPresent: c.outcome === "positive",
    isControl: prof.control ? Boolean(prof.control(r)) : false,
    numericalFailure: nf === null ? null : Boolean(nf),
    methodStatus: prof.methodStatus(r),
    unresolvedReference: unresolved,
    metricNullReason: metricNullReason(expId, r, c),
    sampleFlags: flagStr(r, prof.flags),
  };
}

export const OUTCOME_COUNT_INTERPRETATION =
  "outcomeCounts tallies per-entry classification labels across 14 experiments whose eventType differs (numerical drift, decoder failures, threshold or sampled-walk observations, missed FRI single-query checks, rank observations). Positive does not always mean an error, and controls are labeled separately (isControl). Read eventTypeCounts per entry; do not interpret the pooled positive / negative / unresolved totals as a single error rate.";

export async function buildAtlasPackage() {
  // 1. Verify smoke fixture first
  const smokeRep = await runExperiment(createDefaultRecipe(SMOKE_EXPERIMENT.id), { executionMode: "cli" });
  if (
    smokeRep.recipeHash !== FROZEN_SMOKE.recipeHash ||
    smokeRep.resultHash !== FROZEN_SMOKE.resultHash
  ) {
    throw new Error(
      "EXP-00-SMOKE hash mismatch! got " + smokeRep.recipeHash + " / " + smokeRep.resultHash
    );
  }

  const baselineByExp = new Map(BASELINE_DATASETS.map((d) => [d.experimentId, d]));
  const experiments = listResearchExperiments();
  if (experiments.length !== 14) {
    throw new Error("Expected 14 research experiments, got " + experiments.length);
  }

  const entrySummaries = [];
  const allRows = [];
  const totalCounts = { positive: 0, negative: 0, unresolved: 0 };

  for (const exp of experiments) {
    const expected = baselineByExp.get(exp.id);
    if (!expected) {
      throw new Error("Missing BASELINE_DATASETS entry for " + exp.id);
    }
    const classifier = ENTRY_CLASSIFIERS[exp.id];
    if (!classifier) {
      throw new Error("Missing ENTRY_CLASSIFIERS entry for " + exp.id);
    }

    const rep = await runExperiment(createDefaultRecipe(exp.id), { executionMode: "cli" });
    if (rep.recipeHash !== expected.recipeHash || rep.resultHash !== expected.resultHash) {
      throw new Error(
        exp.id + " hash mismatch vs frozen baseline! expected " +
        expected.recipeHash + "/" + expected.resultHash +
        " got " + rep.recipeHash + "/" + rep.resultHash
      );
    }

    const entryCounts = { positive: 0, negative: 0, unresolved: 0 };
    for (let i = 0; i < rep.results.length; i++) {
      const r = rep.results[i];
      const c = classifier.classify(r);
      entryCounts[c.outcome] += 1;
      totalCounts[c.outcome] += 1;
      const ev = describeRowEvents(exp.id, r, c);
      allRows.push({
        datasetId: DATASET_ID,
        version: DATASET_VERSION,
        entryNumber: exp.entryNumber,
        experimentId: exp.id,
        sampleIndex: r.sampleIndex,
        coordinate: c.coordinate,
        outcome: c.outcome,
        metricName: c.metricName,
        metricValue: c.metricValue,
        classificationReason: c.classificationReason,
        eventType: ev.eventType,
        eventCategory: ev.eventCategory,
        eventPresent: ev.eventPresent,
        isControl: ev.isControl,
        numericalFailure: ev.numericalFailure,
        methodStatus: ev.methodStatus,
        unresolvedReference: ev.unresolvedReference,
        metricNullReason: ev.metricNullReason,
        sampleFlags: ev.sampleFlags,
        recipeHash: rep.recipeHash,
        resultHash: rep.resultHash,
      });
    }

    entrySummaries.push({
      entryNumber: exp.entryNumber,
      experimentId: exp.id,
      instrumentId: "INS-" + String(exp.entryNumber).padStart(3, "0"),
      datasetId: expected.id,
      title: exp.title,
      sampleCount: rep.results.length,
      outcomeCounts: entryCounts,
      classificationRule: classifier.rule,
      eventType: EVENT_PROFILES[exp.id].eventType,
      eventCategory: EVENT_PROFILES[exp.id].eventCategory,
      eventPresentCount: allRows.filter((row) => row.experimentId === exp.id && row.eventPresent).length,
      controlCount: allRows.filter((row) => row.experimentId === exp.id && row.isControl).length,
      numericalFailureCount: allRows.filter((row) => row.experimentId === exp.id && row.numericalFailure === true).length,
      unresolvedReferenceCount: allRows.filter((row) => row.experimentId === exp.id && row.unresolvedReference).length,
      metricNullCount: allRows.filter((row) => row.experimentId === exp.id && row.metricValue === null).length,
      recipeHash: rep.recipeHash,
      resultHash: rep.resultHash,
    });
  }

  const atlasJsonObj = {
    datasetId: DATASET_ID,
    artifactClass: "dataset",
    version: DATASET_VERSION,
    schemaVersion: SCHEMA_VERSION,
    title: "Mathematical Failure Atlas 14-Entry Dataset Package (v1.0.0)",
    description:
      "Deterministic 14-entry failure-coordinate dataset generated directly from the frozen v1.4.0 fractals.desync.us reference experiments (EXP-01-001 through EXP-14-001), publishing positive, negative, and unresolved classification rows on equal footing. Each row names its own eventType; the pooled outcome totals (164 positive, 214 negative, 6 unresolved) mix different per-entry event types and are not a pooled error rate.",
    baselineVersion: PLATFORM_METADATA.baselineVersion,
    baselineCommit: PLATFORM_METADATA.baselineCommit,
    freezeCommit: PLATFORM_METADATA.freezeCommit,
    zenodoConceptDoi: PLATFORM_METADATA.conceptDoi,
    zenodoBaselineVersionDoi: PLATFORM_METADATA.baselineVersionDoi,
    entryCount: entrySummaries.length,
    totalRows: allRows.length,
    outcomeCounts: totalCounts,
    outcomeCountInterpretation: OUTCOME_COUNT_INTERPRETATION,
    eventTypeCounts: entrySummaries.map((e) => ({
      experimentId: e.experimentId,
      eventType: e.eventType,
      eventCategory: e.eventCategory,
      sampleCount: e.sampleCount,
      eventPresentCount: e.eventPresentCount,
      controlCount: e.controlCount,
      numericalFailureCount: e.numericalFailureCount,
      unresolvedReferenceCount: e.unresolvedReferenceCount,
      metricNullCount: e.metricNullCount,
    })),
    entries: entrySummaries,
    rows: allRows,
  };

  const jsonText = stablePrettyJson(atlasJsonObj);

  const csvHeader = [
    "datasetId",
    "version",
    "entryNumber",
    "experimentId",
    "sampleIndex",
    "coordinate",
    "outcome",
    "metricName",
    "metricValue",
    "classificationReason",
    "eventType",
    "eventCategory",
    "eventPresent",
    "isControl",
    "numericalFailure",
    "methodStatus",
    "unresolvedReference",
    "metricNullReason",
    "sampleFlags",
    "recipeHash",
    "resultHash",
  ].join(",");
  const csvLines = [csvHeader];
  for (const row of allRows) {
    csvLines.push([
      row.datasetId,
      row.version,
      row.entryNumber,
      row.experimentId,
      row.sampleIndex,
      row.coordinate,
      row.outcome,
      row.metricName,
      row.metricValue === null ? "" : row.metricValue,
      row.classificationReason,
      row.eventType,
      row.eventCategory,
      row.eventPresent,
      row.isControl,
      row.numericalFailure === null ? "" : row.numericalFailure,
      row.methodStatus,
      row.unresolvedReference,
      row.metricNullReason === null ? "" : row.metricNullReason,
      row.sampleFlags,
      row.recipeHash,
      row.resultHash,
    ].map(csvEscape).join(","));
  }
  const csvText = csvLines.join("\n") + "\n";

  const jsonSha = sha256Hex(jsonText);
  const csvSha = sha256Hex(csvText);

  // H5: portable sidecar (local staging record) kept separate from the clean,
  // target-specific deposit payloads. Deposit payloads carry only standard
  // Zenodo / InvenioRDM metadata fields: no unregistered custom_fields and no
  // local staging flags. Nothing here is uploaded or published.
  const datasetMetadata = {
    title: DATASET_ID + " v" + DATASET_VERSION + ": Mathematical Failure Atlas 14-Entry Dataset Package",
    publication_date: PLATFORM_METADATA.publicationDate,
    resource_type: { id: "dataset", title: { en: "Dataset" } },
    creators: [
      {
        person_or_org: {
          type: "personal",
          name: PLATFORM_METADATA.author.familyName + ", " + PLATFORM_METADATA.author.givenName,
          given_name: PLATFORM_METADATA.author.givenName,
          family_name: PLATFORM_METADATA.author.familyName,
          identifiers: [
            { scheme: "orcid", identifier: PLATFORM_METADATA.author.orcid },
          ],
        },
      },
    ],
    description: atlasJsonObj.description,
    rights: [
      {
        id: "cc-by-4.0",
        title: { en: "Creative Commons Attribution 4.0 International" },
        link: "https://creativecommons.org/licenses/by/4.0/",
      },
    ],
    version: DATASET_VERSION,
    languages: [{ id: "eng" }],
    related_identifiers: [
      {
        identifier: PLATFORM_METADATA.conceptDoi,
        scheme: "doi",
        relation_type: { id: "issupplementto" },
        resource_type: { id: "software" },
      },
      {
        identifier: PLATFORM_METADATA.baselineVersionDoi,
        scheme: "doi",
        relation_type: { id: "isderivedfrom" },
        resource_type: { id: "software" },
      },
      {
        // The landing page documents the dataset; it is not an identical copy,
        // so IsDocumentedBy is used instead of IsIdenticalTo.
        identifier: PLATFORM_METADATA.siteUrl + "/findings#DATA-ATLAS-001",
        scheme: "url",
        relation_type: { id: "isdocumentedby" },
      },
      {
        identifier: PLATFORM_METADATA.siteUrl + "/research-data/data-atlas-001/atlas-v1.0.0.json",
        scheme: "url",
        relation_type: { id: "isidenticalto" },
        resource_type: { id: "dataset" },
      },
    ],
    subjects: [
      { subject: "computational-mathematics" },
      { subject: "reproducible-research" },
      { subject: "failure-atlas" },
      { subject: "post-quantum-cryptography" },
      { subject: "numerical-analysis" },
    ],
  };
  const zenodoSidecarObj = {
    sidecarKind: "portable-dataset-metadata-sidecar",
    datasetId: DATASET_ID,
    version: DATASET_VERSION,
    schemaVersion: SCHEMA_VERSION,
    staging: {
      stagedForFutureDeposit: true,
      published: false,
      datasetDoi: null,
      note: "Staged locally for a future Zenodo Dataset DOI. Not uploaded and not published.",
    },
    portableMetadata: {
      identifiers: [{ scheme: "other", identifier: DATASET_ID }],
      metadata: datasetMetadata,
    },
    localProvenance: {
      baselineVersion: PLATFORM_METADATA.baselineVersion,
      baselineCommit: PLATFORM_METADATA.baselineCommit,
      freezeCommit: PLATFORM_METADATA.freezeCommit,
      zenodoConceptDoi: PLATFORM_METADATA.conceptDoi,
      zenodoVersionDoi: PLATFORM_METADATA.baselineVersionDoi,
      entryCount: entrySummaries.length,
      totalRows: allRows.length,
      outcomeCounts: totalCounts,
      outcomeCountInterpretation: OUTCOME_COUNT_INTERPRETATION,
    },
    packageChecksums: {
      "atlas-v1.0.0.csv": csvSha,
      "atlas-v1.0.0.json": jsonSha,
    },
    depositPayloads: {
      note: "Clean target-specific payloads for a future manual deposit. Unregistered custom fields and local staging flags are omitted. Not uploaded.",
      zenodo: {
        metadata: Object.assign({}, datasetMetadata, {
          upload_type: "dataset",
        }),
      },
      invenioRdm: {
        metadata: datasetMetadata,
      },
    },
  };
  const zenodoText = stablePrettyJson(zenodoSidecarObj);
  const zenodoSha = sha256Hex(zenodoText);

  const sumsLines = [
    csvSha + "  atlas-v1.0.0.csv",
    jsonSha + "  atlas-v1.0.0.json",
    zenodoSha + "  zenodo-dataset-metadata.json",
  ];
  const sumsText = sumsLines.join("\n") + "\n";

  const files = {
    "atlas-v1.0.0.json": jsonText,
    "atlas-v1.0.0.csv": csvText,
    "zenodo-dataset-metadata.json": zenodoText,
    "SHA256SUMS.txt": sumsText,
  };

  return {
    atlas: atlasJsonObj,
    zenodoSidecar: zenodoSidecarObj,
    checksums: {
      "atlas-v1.0.0.csv": csvSha,
      "atlas-v1.0.0.json": jsonSha,
      "zenodo-dataset-metadata.json": zenodoSha,
      "SHA256SUMS.txt": sha256Hex(sumsText),
    },
    files,
  };
}

async function main() {
  const checkOnly = process.argv.includes("--check");
  const pkg = await buildAtlasPackage();
  const names = Object.keys(pkg.files).sort();

  if (checkOnly) {
    const mismatches = [];
    for (const name of names) {
      const fullPath = path.join(OUT_DIR, name);
      if (!fs.existsSync(fullPath)) {
        mismatches.push(name + " (missing)");
        continue;
      }
      const actual = fs.readFileSync(fullPath, "utf8");
      if (actual !== pkg.files[name]) {
        mismatches.push(name + " (content differs)");
      }
    }
    if (mismatches.length > 0) {
      console.error("FAIL build_failure_atlas_dataset --check:", mismatches.join(", "));
      process.exit(1);
    }
    const c = pkg.atlas.outcomeCounts;
    console.log(
      "PASS build_failure_atlas_dataset --check: 4/4 package files match byte-for-byte (" +
      pkg.atlas.entryCount + " entries, " + pkg.atlas.totalRows + " rows: " +
      c.positive + " positive, " + c.negative + " negative, " + c.unresolved + " unresolved; 15/15 frozen hashes verified)"
    );
    return;
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const name of names) {
    fs.writeFileSync(path.join(OUT_DIR, name), pkg.files[name], "utf8");
  }
  const c = pkg.atlas.outcomeCounts;
  console.log(
    "WROTE " + OUT_DIR + ": 4 files (" +
    pkg.atlas.entryCount + " entries, " + pkg.atlas.totalRows + " rows: " +
    c.positive + " positive, " + c.negative + " negative, " + c.unresolved + " unresolved; 15/15 frozen hashes verified)"
  );
  console.log("SHA256SUMS:");
  process.stdout.write(pkg.files["SHA256SUMS.txt"]);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error("FAIL build_failure_atlas_dataset:", err && err.stack ? err.stack : err);
    process.exit(1);
  });
}
