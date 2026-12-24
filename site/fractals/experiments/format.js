/* Shared result summary formatter and explicit verification claim definitions
 * for fractals.desync.us v1.4 (Gate B Findings 12 and 14).
 * Used by both /research (site/research.js) and the viewer drawer
 * (site/fractals/experiments/drawer.js) so unit of analysis, excluded counts,
 * limitations, and separated verification claims never drift.
 * Pure ES module. Zero DOM, zero storage, zero transcendental Math.* calls.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

export const VERIFICATION_CLAIM_KEYS = Object.freeze([
  "runtimeParity",
  "pythonReference",
  "leanScope",
  "localReproduction",
  "archivedEvidence",
]);

export const VERIFICATION_CLAIM_LABELS = Object.freeze({
  runtimeParity: "Runtime parity",
  pythonReference: "Independent Python reference",
  leanScope: "Lean theorem scope",
  localReproduction: "Local reproduction",
  archivedEvidence: "Archived evidence",
});

export function formatVerificationClaims(exp) {
  const v = (exp && exp.verification) || {};
  return VERIFICATION_CLAIM_KEYS.map((key) => ({
    key,
    label: VERIFICATION_CLAIM_LABELS[key],
    value: typeof v[key] === "string" && v[key].length ? v[key] : "Not specified",
  }));
}

function collectExcludedNote(summary) {
  if (!summary || typeof summary !== "object") return "";
  const parts = [];
  const checkKey = (obj, key, label) => {
    if (obj && typeof obj[key] === "number" && Number.isFinite(obj[key])) {
      parts.push(label + ":" + obj[key]);
    }
  };
  checkKey(summary, "referenceUnresolvedCount", "refUnresolved");
  checkKey(summary, "eligibleComparisonCount", "eligible");
  checkKey(summary, "excludedCount", "excluded");
  const pooled = summary.pooledDescriptive;
  if (pooled && typeof pooled === "object") {
    checkKey(pooled, "refUnresolvedCount", "refUnresolved");
    checkKey(pooled, "referenceUnresolvedCount", "refUnresolved");
    checkKey(pooled, "referenceUnresolved", "refUnresolved");
    checkKey(pooled, "rawEligibleCount", "rawEligible");
    checkKey(pooled, "rawMethodFailedCount", "rawFailed");
    checkKey(pooled, "fudgeEligibleCount", "fudgeEligible");
    checkKey(pooled, "fudgeMethodFailedCount", "fudgeFailed");
    checkKey(pooled, "jacEligibleCount", "jacEligible");
    checkKey(pooled, "jacMethodFailedCount", "jacFailed");
    checkKey(pooled, "scalarEligibleCount", "scalarEligible");
    checkKey(pooled, "scalarMethodFailedCount", "scalarFailed");
    checkKey(pooled, "f32EligibleCount", "f32Eligible");
    checkKey(pooled, "f32MethodFailedCount", "f32Failed");
    checkKey(pooled, "pointDeProbeCount", "deProbes");
    checkKey(pooled, "methodFailedCount", "methodFailed");
    checkKey(pooled, "methodFailed", "methodFailed");
    checkKey(pooled, "eligibleComparisonCount", "eligible");
    checkKey(pooled, "eligibleComparison", "eligible");
    checkKey(pooled, "disagreementAmongEligible", "disagreeEligible");
    checkKey(pooled, "excludedCount", "excluded");
    checkKey(pooled, "nonFiniteCount", "nonFinite");
    checkKey(pooled, "stepBudgetExhaustedCount", "budgetExhausted");
    if (pooled.f32VsF64 && typeof pooled.f32VsF64 === "object") {
      checkKey(pooled.f32VsF64, "referenceUnresolved", "refUnresolved");
      checkKey(pooled.f32VsF64, "methodFailed", "f32Failed");
      checkKey(pooled.f32VsF64, "eligibleComparison", "f32Eligible");
      checkKey(pooled.f32VsF64, "disagreementAmongEligible", "f32Disagree");
    }
    if (pooled.jacVsRef && typeof pooled.jacVsRef === "object") {
      checkKey(pooled.jacVsRef, "referenceUnresolved", "refUnresolved");
      checkKey(pooled.jacVsRef, "methodFailed", "jacFailed");
      checkKey(pooled.jacVsRef, "eligibleComparison", "jacEligible");
      checkKey(pooled.jacVsRef, "disagreementAmongEligible", "jacDisagree");
    }
    if (pooled.scalarVsRef && typeof pooled.scalarVsRef === "object") {
      checkKey(pooled.scalarVsRef, "methodFailed", "scalarFailed");
      checkKey(pooled.scalarVsRef, "eligibleComparison", "scalarEligible");
      checkKey(pooled.scalarVsRef, "disagreementAmongEligible", "scalarDisagree");
    }
  }
  const seen = new Set();
  const dedup = [];
  for (const p of parts) {
    if (!seen.has(p)) {
      seen.add(p);
      dedup.push(p);
    }
  }
  return dedup.length ? "denominators/excluded [" + dedup.join(", ") + "]" : "";
}

function formatMetricsCore(rep) {
  const s = rep && rep.summary;
  const pooled = s && s.pooledDescriptive;
  if (!s) return "";
  if (pooled && Array.isArray(s.domainSizes) && Array.isArray(s.corruptionCounts)) {
    const cells = Array.isArray(s.stratified) ? s.stratified.length : 0;
    return "cells:" + cells +
      " | N:[" + s.domainSizes.join(",") + "]" +
      " | pooled descriptive reject Q1:" + pooled.singleQueryRejectCount +
      " Qm:" + pooled.multiQueryRejectCount +
      " exactDeg:" + pooled.exactDegreeRejectCount;
  }
  if (pooled && Array.isArray(s.blockLengths) && pooled.decoders && pooled.decoders.gallager) {
    const cells = Array.isArray(s.stratified) ? s.stratified.length : 0;
    const d = pooled.decoders;
    return "cells:" + cells +
      " | n:[" + s.blockLengths.join(",") + "]" +
      " | pooled descriptive mlFail Gal:" + d.gallager.mlFailCount +
      " BP:" + d.minSumBp.mlFailCount +
      " ML:" + d.exactMl.mlFailCount +
      " | synFail Gal:" + d.gallager.syndromeFailCount +
      " BP:" + d.minSumBp.syndromeFailCount;
  }
  if (pooled && s.invariants && s.invariants.allPartitionCounts15 !== undefined) {
    const cells = Array.isArray(s.stratified) ? s.stratified.length : 0;
    return "cells:" + cells +
      " | primes:[" + s.primes.join(",") + "]" +
      " | pooled descriptive humbertHit unif:" + pooled.uniformHitCount +
      " nb14:" + pooled.nonBacktrackingHitCount +
      " step1:" + pooled.uniformStep1HitCount;
  }
  if (pooled && s.invariants && Array.isArray(s.primes)) {
    const cells = Array.isArray(s.stratified) ? s.stratified.length : 0;
    const inv = s.invariants;
    const minMargin = typeof inv.minRamanujanMargin === "number" ? inv.minRamanujanMargin.toFixed(4) : "-";
    return "cells:" + cells +
      " | primes:[" + s.primes.join(",") + "]" +
      " | minRamanujanMargin:" + minMargin +
      " | pooled descriptive autMixed:" + pooled.autWithinThresholdCount +
      " unifMixed:" + pooled.unifWithinThresholdCount +
      " empMixed:" + pooled.empWithinThresholdCount +
      " | f64Disagree:" + pooled.f64WalkDisagreeCount;
  }
  if (pooled && pooled.decoders && s.conditionNumber) {
    const d = pooled.decoders;
    const kMin = typeof s.conditionNumber.min === "number" ? s.conditionNumber.min.toFixed(1) : "-";
    const kMax = typeof s.conditionNumber.max === "number" ? s.conditionNumber.max.toFixed(1) : "-";
    const cells = Array.isArray(s.stratified) ? s.stratified.length : 0;
    const f64 = pooled.pairedDisagreement && pooled.pairedDisagreement.anyF64VsExact
      ? pooled.pairedDisagreement.anyF64VsExact.count : 0;
    return "cells:" + cells +
      " | kappaF [" + kMin + ", " + kMax + "]" +
      " | pooled descriptive plantedFail R:" + d.rounding.plantedFailCount +
      " B:" + d.babai.plantedFailCount +
      " Red:" + d.reducedBabai.plantedFailCount +
      " CVP:" + d.exactCvp.plantedFailCount +
      " | cvpFail R:" + d.rounding.cvpFailCount +
      " B:" + d.babai.cvpFailCount +
      " Red:" + d.reducedBabai.cvpFailCount +
      " CVP:" + d.exactCvp.cvpFailCount +
      " | f64Disagree:" + f64;
  }
  if (typeof s.mean === "number" && typeof s.count === "number") {
    return "n:" + s.count + " | mean:" + s.mean.toFixed(6) +
      (typeof s.sampleStd === "number" ? " | sd:" + s.sampleStd.toFixed(6) : "");
  }
  const cells = Array.isArray(s.stratified) ? s.stratified.length : (Array.isArray(s.byCell) ? s.byCell.length : null);
  if (cells !== null) return "cells:" + cells;
  return "";
}

export function formatExperimentResultSummary(report, expMeta) {
  if (!report || typeof report !== "object") return "";
  const parts = [];
  const completed = report.completedSamples || 0;
  const total = report.sampleCount || 0;
  const unit = expMeta && expMeta.unitOfAnalysis ? expMeta.unitOfAnalysis : "sample";
  parts.push(
    String(report.experimentId || "") +
    ": " + completed + "/" + total + " " + unit + (total === 1 ? "" : "s")
  );
  if (report.recipeHash) {
    parts.push("recipeHash " + String(report.recipeHash).slice(0, 12));
  }
  const core = formatMetricsCore(report);
  if (core) parts.push(core);
  const excl = collectExcludedNote(report.summary);
  if (excl) parts.push(excl);
  if (expMeta && expMeta.limitations) {
    parts.push("scope limit: " + expMeta.limitations);
  }
  if (Array.isArray(report.warnings) && report.warnings.length) {
    parts.push("warnings: " + report.warnings.join(" | "));
  }
  return parts.join(" | ");
}
