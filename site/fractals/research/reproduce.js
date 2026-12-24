/* Shared Interactive Local Reproduction & Verification Receipt module for
 * fractals.desync.us v1.5 (wired into both /findings and /research).
 * Compares live Web Worker / CLI execution hashes bit-for-bit against archived
 * v1.4.0 baseline hashes and exports structured REP-##-### Verification Receipt
 * JSON files with all 5 separated verification claims.
 * Pure ES module. Zero storage, zero third-party requests, plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { VERIFICATION_CLAIM_KEYS } from "../experiments/format.js";
import {
  SCHEMA_VERSION,
  PLATFORM_METADATA,
  validateVerificationReceipt,
} from "./artifact-schema.js";
import { BASELINE_DATASETS, FINDINGS } from "./catalog-data.js";

const DATASET_BY_EXP = new Map(BASELINE_DATASETS.map((d) => [d.experimentId, d]));
const FINDING_BY_EXP = new Map(FINDINGS.map((f) => [f.experimentId, f]));

export function getArchivedBaseline(experimentId) {
  return DATASET_BY_EXP.get(experimentId) || null;
}

export function getFindingForExperiment(experimentId) {
  return FINDING_BY_EXP.get(experimentId) || null;
}

export function compareWithArchived(report, archived) {
  const baseline = archived || (report ? getArchivedBaseline(report.experimentId) : null);
  const liveRecipeHash = report && typeof report.recipeHash === "string" ? report.recipeHash : "";
  const liveResultHash = report && typeof report.resultHash === "string" ? report.resultHash : "";
  const archivedRecipeHash = baseline && typeof baseline.recipeHash === "string" ? baseline.recipeHash : "";
  const archivedResultHash = baseline && typeof baseline.resultHash === "string" ? baseline.resultHash : "";
  const recipeMatch = Boolean(liveRecipeHash && archivedRecipeHash && liveRecipeHash === archivedRecipeHash);
  const resultMatch = Boolean(liveResultHash && archivedResultHash && liveResultHash === archivedResultHash);
  const exactMatch = recipeMatch && resultMatch;
  return {
    exactMatch,
    recipeMatch,
    resultMatch,
    liveRecipeHash,
    liveResultHash,
    archivedRecipeHash,
    archivedResultHash,
    statusLabel: exactMatch ? "VERIFIED (EXACT HASH MATCH)" : "MISMATCH",
  };
}

function extractEntryNumber(experimentId, baseline) {
  if (baseline && typeof baseline.entryNumber === "string") return baseline.entryNumber;
  const m = typeof experimentId === "string" ? /^EXP-(\d{2})-/.exec(experimentId) : null;
  return m ? m[1] : "00";
}

function buildSeparatedClaims(finding, experimentMeta) {
  const src =
    (finding && finding.verificationClaims) ||
    (experimentMeta && experimentMeta.verification) ||
    {};
  const out = {};
  for (const key of VERIFICATION_CLAIM_KEYS) {
    out[key] = typeof src[key] === "string" && src[key].length ? src[key] : "Not specified";
  }
  return out;
}

export function buildVerificationReceipt(opts) {
  const report = opts && opts.report;
  if (!report || typeof report !== "object") {
    throw new Error("buildVerificationReceipt requires a completed experiment report");
  }
  const experimentId = report.experimentId;
  const baseline = (opts && opts.archived) || getArchivedBaseline(experimentId);
  if (!baseline) {
    throw new Error("no archived baseline dataset found for " + String(experimentId));
  }
  const finding = (opts && opts.finding) || getFindingForExperiment(experimentId);
  const findingId =
    opts && opts.findingId !== undefined
      ? opts.findingId
      : finding
        ? finding.id
        : null;
  const entryNumber = extractEntryNumber(experimentId, baseline);
  const cmp = compareWithArchived(report, baseline);
  const measuredMs =
    opts && typeof opts.elapsedMs === "number" && Number.isFinite(opts.elapsedMs)
      ? Math.round(opts.elapsedMs * 10) / 10
      : typeof report.elapsedMs === "number" && Number.isFinite(report.elapsedMs)
        ? Math.round(report.elapsedMs * 10) / 10
        : 0;

  const rawExecMode =
    (opts && opts.executionMode) ||
    (report.manifest && report.manifest.executionMode) ||
    (typeof Worker !== "undefined" ? "worker" : "main-thread");
  const envRuntime =
    rawExecMode === "inline" || rawExecMode === "main-thread"
      ? "main-thread"
      : rawExecMode === "cli"
        ? "cli"
        : "worker";

  const bm = (opts && opts.buildMeta) || {};
  const receipt = {
    receiptId: "REP-" + entryNumber + "-001",
    artifactClass: "reproduction",
    schemaVersion: SCHEMA_VERSION,
    findingId,
    experimentId,
    datasetId: baseline.id,
    recipeHash: cmp.liveRecipeHash,
    archivedRecipeHash: cmp.archivedRecipeHash,
    liveResultHash: cmp.liveResultHash,
    archivedResultHash: cmp.archivedResultHash,
    exactMatch: cmp.exactMatch,
    statusLabel: cmp.statusLabel,
    completedSamples: typeof report.completedSamples === "number" ? report.completedSamples : 0,
    elapsedMs: measuredMs,
    timestampUtc: (opts && opts.timestampUtc) || new Date().toISOString(),
    environment: {
      executionMode: envRuntime,
      userAgent: typeof navigator !== "undefined" && navigator && navigator.userAgent ? navigator.userAgent : "node",
      hardwareConcurrency:
        typeof navigator !== "undefined" && navigator && typeof navigator.hardwareConcurrency === "number"
          ? navigator.hardwareConcurrency
          : null,
    },
    buildMeta: {
      version: bm.version || PLATFORM_METADATA.baselineVersion,
      commit: bm.commit || PLATFORM_METADATA.baselineCommit,
      assetVersion: bm.assetVersion || null,
      releaseStatus: bm.releaseStatus || null,
    },
    verificationClaims: buildSeparatedClaims(finding, opts && opts.experimentMeta),
    zenodoDoi: {
      concept: PLATFORM_METADATA.conceptDoi,
      version: PLATFORM_METADATA.baselineVersionDoi,
    },
  };

  const check = validateVerificationReceipt(receipt);
  if (!check.valid) {
    throw new Error("generated verification receipt failed schema check: " + check.errors.join("; "));
  }
  return receipt;
}

export function serializeVerificationReceipt(receipt) {
  return JSON.stringify(receipt, null, 2) + "\n";
}
