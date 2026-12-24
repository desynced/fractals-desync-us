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
    rule: "positive if corrupted codeword escapes single-query rejection, lands on alternate codeword, or f64BoundDisagrees; negative otherwise",
    classify(r) {
      const fail = Boolean(
        (r.exactDegreeReject && !r.singleQueryReject) ||
        r.landedOnAlternateCodeword ||
        r.f64BoundDisagrees
      );
      return {
        coordinate: "mode=" + r.mode + "|corrupt=" + r.corruptionCount + "|q=" + r.queryCount,
        outcome: fail ? "positive" : "negative",
        metricName: "conditionalAcceptanceProbability",
        metricValue: formatNum(r.conditionalAcceptanceProbability),
        classificationReason: (r.exactDegreeReject && !r.singleQueryReject)
          ? "single_query_soundness_gap"
          : fail
            ? "alternate_codeword_or_bound_disagreement"
            : (r.mode === "honest" ? "honest_low_degree_accepted" : "corrupted_rejected_on_single_query"),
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
      "Deterministic 14-entry failure-coordinate dataset generated directly from the frozen v1.4.0 fractals.desync.us reference experiments (EXP-01-001 through EXP-14-001), publishing positive failure detections, negative non-failure verifications, and unresolved dual-resolution boundaries on equal footing.",
    baselineVersion: PLATFORM_METADATA.baselineVersion,
    baselineCommit: PLATFORM_METADATA.baselineCommit,
    freezeCommit: PLATFORM_METADATA.freezeCommit,
    zenodoConceptDoi: PLATFORM_METADATA.conceptDoi,
    zenodoBaselineVersionDoi: PLATFORM_METADATA.baselineVersionDoi,
    entryCount: entrySummaries.length,
    totalRows: allRows.length,
    outcomeCounts: totalCounts,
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
      row.recipeHash,
      row.resultHash,
    ].map(csvEscape).join(","));
  }
  const csvText = csvLines.join("\n") + "\n";

  const jsonSha = sha256Hex(jsonText);
  const csvSha = sha256Hex(csvText);

  const zenodoSidecarObj = {
    schema: "https://zenodo.org/schemas/records/record-v1.0.0.json",
    stagedForFutureDeposit: true,
    metadata: {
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
      identifiers: [
        { scheme: "other", identifier: DATASET_ID },
      ],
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
          identifier: PLATFORM_METADATA.siteUrl + "/findings#DATA-ATLAS-001",
          scheme: "url",
          relation_type: { id: "isidenticalto" },
        },
      ],
      subjects: [
        { subject: "computational-mathematics" },
        { subject: "reproducible-research" },
        { subject: "failure-atlas" },
        { subject: "post-quantum-cryptography" },
        { subject: "numerical-analysis" },
      ],
    },
    custom_fields: {
      "fractals:schema_version": SCHEMA_VERSION,
      "fractals:artifact_id": DATASET_ID,
      "fractals:artifact_class": "dataset",
      "fractals:entry_count": entrySummaries.length,
      "fractals:total_rows": allRows.length,
      "fractals:outcome_counts": totalCounts,
      "fractals:provenance": {
        baselineVersion: PLATFORM_METADATA.baselineVersion,
        baselineCommit: PLATFORM_METADATA.baselineCommit,
        freezeCommit: PLATFORM_METADATA.freezeCommit,
        zenodoConceptDoi: PLATFORM_METADATA.conceptDoi,
        zenodoVersionDoi: PLATFORM_METADATA.baselineVersionDoi,
      },
      "fractals:package_checksums": {
        "atlas-v1.0.0.csv": csvSha,
        "atlas-v1.0.0.json": jsonSha,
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
