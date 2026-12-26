#!/usr/bin/env node
/* Verification test suite for fractals.desync.us v1.5 Phase 1 Research Platform.
 * Validates:
 *   1. All 8 portable artifact ID regexes (valid + invalid).
 *   2. DataCite + namespaced scientific relation rules & referential integrity.
 *   3. Positive, negative, and unresolved finding outcome schema validation.
 *   4. Static CI registry generation & byte-for-byte --check determinism.
 *   5. Zenodo / InvenioRDM metadata export adapter across STUDY/DATA/EXP/FINDING.
 *   6. All 5 flagship finding briefs match live v1.4.0 solver execution bit-for-bit
 *      on recipeHash, resultHash, and every cited summary metric.
 *   7. Verification receipt (REP-##-###) generation with all 5 separated claims.
 *   8. /findings page SEO and plain-ASCII invariants.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  ARTIFACT_CLASSES,
  DATACITE_RELATIONS,
  SCIENTIFIC_RELATIONS,
  FINDING_OUTCOMES,
  PLATFORM_METADATA,
  classifyArtifactId,
  isValidArtifactId,
  isValidRelation,
  getRelationNamespace,
  validateArtifact,
  validateRelationEdge,
  validateVerificationReceipt,
  validateRegistryBundle,
} from "../site/fractals/research/artifact-schema.js";
import { toInvenioRecord, validateInvenioRecord } from "../site/fractals/research/invenio-adapter.js";
import { ATLAS_STYLES, computeRadialLayout, computeLayeredLayout, computeClusterLayout } from "../site/fractals/research/atlas-graph.js";
import { FINDINGS } from "../site/fractals/research/catalog-data.js";
import {
  getArchivedBaseline,
  compareWithArchived,
  buildVerificationReceipt,
} from "../site/fractals/research/reproduce.js";
import { listResearchExperiments, createDefaultRecipe } from "../site/fractals/experiments/registry.js";
import { runExperiment } from "../site/fractals/experiments/runner.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT, "site", "research-data");

let passed = 0;
async function check(name, fn) {
  await fn();
  passed += 1;
}

// 1. Artifact class ID regexes (all 8 classes)
await check("all 8 artifact classes defined", () => {
  assert.equal(ARTIFACT_CLASSES.length, 8);
  const validExamples = {
    instrument: "INS-007",
    experiment: "EXP-07-001",
    finding: "FINDING-07-001",
    dataset: "DATA-07-001",
    assumption: "ASM-07-001",
    reproduction: "REP-07-001",
    scene: "SCN-007-001",
    study: "STUDY-001",
  };
  for (const [cls, id] of Object.entries(validExamples)) {
    assert.equal(classifyArtifactId(id), cls, "classify " + id);
    assert.equal(isValidArtifactId(id, cls), true, "valid " + id);
  }
  assert.equal(isValidArtifactId("EXP-00-SMOKE", "experiment"), true);
  assert.equal(isValidArtifactId("INS-000", "instrument"), false);
  assert.equal(isValidArtifactId("FINDING-7-1", "finding"), false);
  assert.equal(isValidArtifactId("STUDY-1", "study"), false);
  assert.equal(isValidArtifactId("UNKNOWN-001"), false);
});

// 2. DataCite + namespaced scientific relation rules
await check("DataCite and namespaced scientific relations", () => {
  for (const r of DATACITE_RELATIONS) {
    assert.equal(isValidRelation(r), true);
    assert.equal(getRelationNamespace(r), "datacite");
  }
  for (const r of SCIENTIFIC_RELATIONS) {
    assert.equal(isValidRelation(r), true);
    assert.equal(getRelationNamespace(r), "fractals-sci");
  }
  assert.equal(isValidRelation("inventedRelation"), false);
  const known = new Set(["FINDING-07-001", "EXP-07-001", "ASM-07-001"]);
  assert.equal(
    validateRelationEdge(
      { source: "FINDING-07-001", target: "EXP-07-001", relation: "isDerivedFrom", namespace: "datacite", rationale: "Derived from run." },
      known
    ).valid,
    true
  );
  assert.equal(
    validateRelationEdge(
      { source: "FINDING-07-001", target: "ASM-07-001", relation: "dependsOnAssumption", namespace: "fractals-sci", rationale: "Depends on assumption." },
      known
    ).valid,
    true
  );
  assert.equal(
    validateRelationEdge(
      { source: "FINDING-07-001", target: "ASM-07-001", relation: "dependsOnAssumption", namespace: "datacite", rationale: "Wrong ns." },
      known
    ).valid,
    false
  );
  assert.equal(
    validateRelationEdge(
      { source: "FINDING-07-001", target: "ASM-99-999", relation: "dependsOnAssumption", namespace: "fractals-sci", rationale: "Missing." },
      known
    ).valid,
    false
  );
  assert.equal(
    validateRelationEdge(
      { source: "FINDING-07-001", target: "FINDING-07-001", relation: "replicates", namespace: "fractals-sci", rationale: "Self." },
      known
    ).valid,
    false
  );
});

// 3. Positive, negative, and unresolved finding outcomes represented and validated
await check("finding outcomes positive, negative, unresolved", () => {
  assert.equal(FINDINGS.length, 5);
  const outcomes = new Set(FINDINGS.map((f) => f.outcome));
  for (const required of FINDING_OUTCOMES) {
    assert.equal(outcomes.has(required), true, "expected at least one " + required + " finding");
  }
  for (const f of FINDINGS) {
    const res = validateArtifact(f);
    assert.equal(res.valid, true, f.id + " invalid: " + res.errors.join("; "));
  }
});

// 4. Static registries --check determinism & referential integrity
await check("build_research_registries --check determinism and referential integrity", () => {
  const proc = spawnSync(process.execPath, [path.join(ROOT, "work", "build_research_registries.mjs"), "--check"], {
    encoding: "utf8",
  });
  assert.equal(proc.status, 0, "build_research_registries --check failed: " + proc.stderr + proc.stdout);

  const researchIndex = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "research-index.json"), "utf8"));
  const findingRegistry = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "finding-registry.json"), "utf8"));
  const relationshipGraph = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "relationship-graph.json"), "utf8"));

  assert.equal(researchIndex.counts.instruments, 14);
  assert.equal(researchIndex.counts.experiments, 14);
  assert.equal(researchIndex.counts.datasets, 15);
  assert.equal(researchIndex.counts.studies, 1);
  assert.equal(researchIndex.counts.findings, 5);
  assert.equal(findingRegistry.outcomeCounts.total, 5);
  assert.equal(findingRegistry.outcomeCounts.positive, 3);
  assert.equal(findingRegistry.outcomeCounts.negative, 1);
  assert.equal(findingRegistry.outcomeCounts.unresolved, 1);
  assert.equal(researchIndex.platform.conceptDoi, "10.5281/zenodo.25496500");
  assert.equal(researchIndex.platform.baselineVersionDoi, "10.5281/zenodo.25588503");

  const bundleCheck = validateRegistryBundle({ researchIndex, findingRegistry, relationshipGraph });
  assert.equal(bundleCheck.valid, true, "registry bundle invalid: " + bundleCheck.errors.join("; "));
});

// 5. Zenodo / InvenioRDM metadata export adapter
await check("Zenodo / InvenioRDM adapter exports valid records for STUDY, DATA, EXP, and all 5 FINDINGs", () => {
  const researchIndex = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "research-index.json"), "utf8"));
  const relationshipGraph = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "relationship-graph.json"), "utf8"));

  const targets = [
    researchIndex.studies[0],
    researchIndex.datasets[6],
    researchIndex.experiments[6],
    ...FINDINGS,
  ];
  for (const art of targets) {
    const rec = toInvenioRecord(art, { edges: relationshipGraph.edges });
    const v = validateInvenioRecord(rec);
    assert.equal(v.valid, true, art.id + " invalid InvenioRDM record: " + v.errors.join("; "));
    if (art.artifactClass === "finding") {
      assert.ok(rec.custom_fields["fractals:scientific_relations"].length >= 1, art.id + " missing scientific relations");
    }
  }
});

// 6. Live CLI solver verification of all 5 flagship finding briefs + Verification Receipts
await check("all 5 flagship finding briefs match live v1.4.0 solver execution bit-for-bit", async () => {
  const expById = new Map(listResearchExperiments().map((e) => [e.id, e]));
  for (const f of FINDINGS) {
    const recipe = createDefaultRecipe(f.experimentId);
    const rep = await runExperiment(recipe);
    assert.equal(rep.recipeHash, f.archivedHashes.recipeHash, f.id + " recipeHash mismatch");
    assert.equal(rep.resultHash, f.archivedHashes.resultHash, f.id + " resultHash mismatch");
    assert.equal(rep.completedSamples, f.metrics.completedSamples, f.id + " completedSamples mismatch");
    assert.equal(rep.summary.stratified.length, f.metrics.stratifiedCells, f.id + " stratifiedCells mismatch");

    const p = rep.summary.pooledDescriptive;
    if (f.id === "FINDING-07-001") {
      assert.equal(p.decoders.rounding.plantedFailCount, f.metrics.roundingPlantedFailCount);
      assert.equal(p.decoders.babai.plantedFailCount, f.metrics.babaiPlantedFailCount);
      assert.equal(p.decoders.rounding.cvpFailCount, f.metrics.roundingCvpFailCount);
      assert.equal(p.decoders.babai.cvpFailCount, f.metrics.babaiCvpFailCount);
      assert.equal(p.decoders.reducedBabai.plantedFailCount, f.metrics.reducedBabaiPlantedFailCount);
      assert.equal(p.decoders.exactCvp.plantedFailCount, f.metrics.exactCvpPlantedFailCount);
      assert.equal(p.decoders.reducedBabai.cvpFailCount, f.metrics.reducedBabaiCvpFailCount);
      assert.equal(p.pairedDisagreement.babaiVsReduced.count, f.metrics.babaiVsReducedDisagreeCount);
      assert.equal(p.pairedDisagreement.reducedVsCvp.count, f.metrics.reducedVsCvpDisagreeCount);
      assert.equal(p.pairedDisagreement.anyF64VsExact.count, f.metrics.anyF64VsExactDisagreeCount);
      assert.equal(p.voronoi.plantedIsCvpOptimalCount, f.metrics.plantedIsCvpOptimalCount);
      assert.equal(p.voronoi.cvpUniqueCount, f.metrics.cvpUniqueCount);
    } else if (f.id === "FINDING-04-001") {
      assert.equal(p.refHitCount, f.metrics.refHitCount);
      assert.equal(p.refUnresolvedCount, f.metrics.refUnresolvedCount);
      assert.equal(p.jacEligibleCount, f.metrics.jacEligibleCount);
      assert.equal(p.jacMethodFailedCount, f.metrics.jacMethodFailedCount);
      assert.equal(p.jacMarchDisagreeCount, f.metrics.jacMarchDisagreeCount);
      assert.equal(p.scalarEligibleCount, f.metrics.scalarEligibleCount);
      assert.equal(p.scalarMethodFailedCount, f.metrics.scalarMethodFailedCount);
      assert.equal(p.scalarMarchDisagreeCount, f.metrics.scalarMarchDisagreeCount);
      assert.equal(p.f32EligibleCount, f.metrics.f32EligibleCount);
      assert.equal(p.f32MethodFailedCount, f.metrics.f32MethodFailedCount);
      assert.equal(p.f32MarchDisagreeCount, f.metrics.f32MarchDisagreeCount);
      assert.equal(p.jacBudgetExhaustedCount, f.metrics.jacBudgetExhaustedCount);
      assert.equal(p.scalarBudgetExhaustedCount, f.metrics.scalarBudgetExhaustedCount);
      assert.equal(p.f32BudgetExhaustedCount, f.metrics.f32BudgetExhaustedCount);
    } else if (f.id === "FINDING-12-001") {
      assert.equal(p.singleQueryRejectCount, f.metrics.singleQueryRejectCount);
      assert.equal(p.multiQueryRejectCount, f.metrics.multiQueryRejectCount);
      assert.equal(p.exactDegreeRejectCount, f.metrics.exactDegreeRejectCount);
      assert.equal(p.alternateCodewordCount, f.metrics.alternateCodewordCount);
      assert.equal(p.f64BoundDisagreeCount, f.metrics.f64BoundDisagreeCount);
      assert.equal(p.f64BoundExecutionFailureCount, f.metrics.f64BoundExecutionFailureCount);
    } else if (f.id === "FINDING-08-001") {
      assert.equal(p.hopfObservedCount, f.metrics.hopfObservedCount);
      assert.equal(p.hopfMatchCount, f.metrics.hopfMatchCount);
      assert.equal(p.hopfMatchRate, f.metrics.hopfMatchRate);
      assert.equal(p.rk4DisagreeCount, f.metrics.rk4DisagreeCount);
      assert.equal(p.eulerDisagreeCount, f.metrics.eulerDisagreeCount);
      assert.equal(p.rk4AmpRelErr.mean, f.metrics.rk4AmpRelErrMean);
      assert.equal(p.rk4AmpRelErr.max, f.metrics.rk4AmpRelErrMax);
      assert.equal(p.eulerAmpRelErr.mean, f.metrics.eulerAmpRelErrMean);
      assert.equal(p.eulerAmpRelErr.max, f.metrics.eulerAmpRelErrMax);
    } else if (f.id === "FINDING-13-001") {
      assert.equal(p.seedExceedsThresholdCount, f.metrics.seedExceedsThresholdCount);
      assert.equal(p.verifiedSmoothBranchTotal, f.metrics.verifiedSmoothBranchTotal);
      assert.equal(p.naSplitBranchTotal, f.metrics.naSplitBranchTotal);
      assert.equal(p.uniformStep1HitCount, f.metrics.uniformStep1HitCount);
      assert.equal(p.uniformHitCount, f.metrics.uniformHitCount);
      assert.equal(p.nonBacktrackingHitCount, f.metrics.nonBacktrackingHitCount);
      assert.equal(p.f64ProbDisagreeCount, f.metrics.f64ProbDisagreeCount);
      assert.equal(p.f64ProbExecutionFailureCount, f.metrics.f64ProbExecutionFailureCount);
    }

    // Verify Verification Receipt generation & schema
    const archived = getArchivedBaseline(f.experimentId);
    const cmp = compareWithArchived(rep, archived);
    assert.equal(cmp.exactMatch, true, f.id + " expected exactMatch=true");
    const receipt = buildVerificationReceipt({
      report: rep,
      finding: f,
      experimentMeta: expById.get(f.experimentId),
      archived,
      executionMode: "cli",
    });
    const rv = validateVerificationReceipt(receipt);
    assert.equal(rv.valid, true, f.id + " receipt invalid: " + rv.errors.join("; "));
    assert.equal(receipt.exactMatch, true);
    assert.equal(receipt.zenodoDoi.concept, PLATFORM_METADATA.conceptDoi);
    assert.equal(receipt.zenodoDoi.version, PLATFORM_METADATA.baselineVersionDoi);
  }
});

// 7. /findings page SEO length & plain-ASCII check
await check("site/findings.html SEO title/description lengths and plain ASCII", () => {
  const html = fs.readFileSync(path.join(ROOT, "site", "findings.html"), "utf8");
  const titleM = /<title>(.*?)<\/title>/.exec(html);
  const descM = /<meta name="description" content="(.*?)">/.exec(html);
  assert.ok(titleM, "findings.html missing title");
  assert.ok(descM, "findings.html missing description");
  assert.ok(titleM[1].length >= 50 && titleM[1].length <= 65, "title length " + titleM[1].length + " not in 50-65");
  assert.ok(descM[1].length >= 135 && descM[1].length <= 160, "desc length " + descM[1].length + " not in 135-160");
  for (let i = 0; i < html.length; i++) {
    assert.ok(html.charCodeAt(i) <= 127, "non-ASCII char in findings.html at " + i);
  }
});

// 8. 3-style Mathematical Failure Atlas SVG layout tests
await check("atlas-graph.js computes finite 3-style layouts for all relationship-graph nodes", () => {
  assert.equal(ATLAS_STYLES.length, 3);
  const relGraph = JSON.parse(fs.readFileSync(path.join(ROOT, "site", "research-data", "relationship-graph.json"), "utf8"));
  const layouts = [
    ["radial", computeRadialLayout(relGraph)],
    ["layered", computeLayeredLayout(relGraph)],
    ["clusters", computeClusterLayout(relGraph)],
  ];
  for (const [name, layout] of layouts) {
    assert.equal(layout.pos.size, relGraph.nodes.length, name + " missing nodes");
    for (const n of relGraph.nodes) {
      const pt = layout.pos.get(n.id);
      assert.ok(pt, name + " missing pos for " + n.id);
      assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y) && Number.isFinite(pt.r), name + " non-finite coords for " + n.id);
      assert.ok(pt.x >= 0 && pt.x <= layout.width && pt.y >= 0 && pt.y <= layout.height, name + " out-of-bounds for " + n.id);
    }
  }
});


// 9. DATA-ATLAS-001 v1.0.0 14-entry Mathematical Failure Atlas dataset package checks
await check("DATA-ATLAS-001 v1.0.0 JSON/CSV parity, SHA256SUMS, Zenodo sidecar, and registry wiring", async () => {
  const pkgDir = path.join(ROOT, "site", "research-data", "data-atlas-001");
  const expectedFiles = [
    "atlas-v1.0.0.json",
    "atlas-v1.0.0.csv",
    "SHA256SUMS.txt",
    "zenodo-dataset-metadata.json",
  ];
  for (const name of expectedFiles) {
    assert.ok(fs.existsSync(path.join(pkgDir, name)), "missing package file: " + name);
  }

  // Verify SHA256SUMS.txt matches every file byte-for-byte
  const sumsText = fs.readFileSync(path.join(pkgDir, "SHA256SUMS.txt"), "utf8");
  const sumLines = sumsText.trim().split("\n");
  assert.equal(sumLines.length, 3, "SHA256SUMS.txt should list 3 artifact files");
  const { sha256Hex } = await import("../site/fractals/experiments/provenance.js");
  for (const line of sumLines) {
    const m = /^([0-9a-f]{64})  (.+)$/.exec(line);
    assert.ok(m, "malformed SHA256SUMS line: " + line);
    const body = fs.readFileSync(path.join(pkgDir, m[2]), "utf8");
    assert.equal(sha256Hex(body), m[1], "SHA-256 mismatch for " + m[2]);
  }

  // Verify JSON schema, 14 entries, positive/negative/unresolved outcomes, and CSV row parity
  const atlasJson = JSON.parse(fs.readFileSync(path.join(pkgDir, "atlas-v1.0.0.json"), "utf8"));
  assert.equal(atlasJson.datasetId, "DATA-ATLAS-001");
  assert.equal(atlasJson.version, "1.0.0");
  assert.equal(atlasJson.entryCount, 14);
  assert.equal(atlasJson.entries.length, 14);
  assert.equal(atlasJson.rows.length, atlasJson.totalRows);
  assert.ok(atlasJson.outcomeCounts.positive > 0, "expected >0 positive rows");
  assert.ok(atlasJson.outcomeCounts.negative > 0, "expected >0 negative rows");
  assert.ok(atlasJson.outcomeCounts.unresolved > 0, "expected >0 unresolved rows");
  assert.equal(
    atlasJson.outcomeCounts.positive + atlasJson.outcomeCounts.negative + atlasJson.outcomeCounts.unresolved,
    atlasJson.totalRows
  );

  const csvLines = fs.readFileSync(path.join(pkgDir, "atlas-v1.0.0.csv"), "utf8").trim().split("\n");
  assert.equal(csvLines.length, atlasJson.rows.length + 1, "CSV row count must equal JSON row count + header");
  for (let i = 0; i < atlasJson.rows.length; i++) {
    const row = atlasJson.rows[i];
    const cols = csvLines[i + 1].split(",");
    assert.equal(cols[0], "DATA-ATLAS-001");
    assert.equal(cols[2], row.entryNumber);
    assert.equal(cols[3], row.experimentId);
    assert.equal(Number(cols[4]), row.sampleIndex);
    assert.equal(cols[6], row.outcome);
    assert.equal(cols[19], row.recipeHash);
    assert.equal(cols[20], row.resultHash);
    assert.equal(cols.length, 21, "CSV row must have 21 columns including H3 event-separation columns");
  }

  // Verify Zenodo dataset metadata sidecar schema
  const zenodoSidecar = JSON.parse(fs.readFileSync(path.join(pkgDir, "zenodo-dataset-metadata.json"), "utf8"));
  assert.equal(zenodoSidecar.sidecarKind, "portable-dataset-metadata-sidecar");
  assert.equal(zenodoSidecar.staging.stagedForFutureDeposit, true);
  assert.equal(zenodoSidecar.staging.published, false);
  assert.equal(zenodoSidecar.portableMetadata.metadata.resource_type.id, "dataset");
  for (const target of ["zenodo", "invenioRdm"]) {
    const payload = zenodoSidecar.depositPayloads[target];
    assert.ok(payload && payload.metadata, "missing deposit payload " + target);
    assert.equal(payload.custom_fields, undefined, target + " deposit payload must omit unregistered custom_fields");
    assert.equal(payload.stagedForFutureDeposit, undefined, target + " deposit payload must omit local staging flags");
    assert.equal(payload.staging, undefined, target + " deposit payload must omit local staging flags");
    assert.ok(!JSON.stringify(payload).includes("stagedForFutureDeposit"), target + " deposit payload leaks staging flag");
    assert.equal(payload.metadata.resource_type.id, "dataset");
  }

  // Verify registry & relationship-graph wiring for DATA-ATLAS-001
  const idx = JSON.parse(fs.readFileSync(path.join(ROOT, "site", "research-data", "research-index.json"), "utf8"));
  const rg = JSON.parse(fs.readFileSync(path.join(ROOT, "site", "research-data", "relationship-graph.json"), "utf8"));
  assert.ok(idx.datasets.some((d) => d.id === "DATA-ATLAS-001"), "DATA-ATLAS-001 missing from research-index.json");
  assert.ok(rg.nodes.some((n) => n.id === "DATA-ATLAS-001"), "DATA-ATLAS-001 missing from relationship-graph.json");
  const atlasEdges = rg.edges.filter((e) => e.source === "DATA-ATLAS-001");
  assert.equal(atlasEdges.filter((e) => e.relation === "isSupplementTo" && e.target === "STUDY-001").length, 1);
  assert.equal(atlasEdges.filter((e) => e.relation === "isDerivedFrom").length, 14);
  assert.equal(atlasEdges.filter((e) => e.relation === "isReferencedBy").length, 5);
});

// 10. Verification receipt executionMode normalization & Invenio description richness
await check("Verification receipt normalizes inline->main-thread and Invenio description includes finding claim", () => {
  const f = FINDINGS[0];
  const archived = getArchivedBaseline(f.experimentId);
  const fakeReport = {
    experimentId: f.experimentId,
    recipeHash: archived.recipeHash,
    resultHash: archived.resultHash,
    completedSamples: 48,
    elapsedMs: 12.3,
    manifest: { executionMode: "inline" },
  };
  const rMain = buildVerificationReceipt({ report: fakeReport, finding: f, archived });
  assert.equal(rMain.environment.executionMode, "main-thread");
  const rWorker = buildVerificationReceipt({
    report: Object.assign({}, fakeReport, { manifest: { executionMode: "worker" } }),
    finding: f,
    archived,
  });
  assert.equal(rWorker.environment.executionMode, "worker");

  const inv = toInvenioRecord(f);
  assert.ok(inv.metadata.description.includes(f.claim.slice(0, 40)), "Invenio metadata.description should include finding claim");
});

// 11. /learn/pqc Post-Quantum Cryptography Academy (v1.5 Phase 2 Commit 3)
await check("/learn/pqc academy: 6 stages map to EXP-07/09/11/12/13/14-001 with frozen v1.4.0 hashes", async () => {
  const cur = await import("../site/learn/pqc-curriculum.js");
  const stages = cur.PQC_STAGES;
  assert.equal(stages.length, 6);
  assert.deepEqual(stages.map((s) => s.experimentId), ["EXP-07-001", "EXP-09-001", "EXP-11-001", "EXP-12-001", "EXP-13-001", "EXP-14-001"]);
  assert.deepEqual(stages.map((s) => s.stageNumber), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(stages.map((s) => s.entryNumber), ["07", "09", "11", "12", "13", "14"]);
  const exps = new Map(listResearchExperiments().map((e) => [e.id, e]));
  for (const s of stages) {
    const base = getArchivedBaseline(s.experimentId);
    assert.ok(base, "missing baseline for " + s.experimentId);
    assert.equal(s.archivedRecipeHash, base.recipeHash);
    assert.equal(s.archivedResultHash, base.resultHash);
    assert.equal(s.entryUrl, exps.get(s.experimentId).entryUrl);
    assert.equal(s.researchUrl, "/research#" + s.experimentId);
    assert.equal(s.atlasUrl, "/findings#DATA-ATLAS-001");
    for (const k of ["objective", "intuition", "formalLabels", "failureBoundary", "exercise", "title"]) {
      assert.ok(typeof s[k] === "string" && s[k].length > 20, s.experimentId + " missing " + k);
    }
    const rep = await runExperiment(createDefaultRecipe(s.experimentId));
    assert.equal(rep.recipeHash, base.recipeHash, s.experimentId + " live recipeHash differs from frozen v1.4.0");
    assert.equal(rep.resultHash, base.resultHash, s.experimentId + " live resultHash differs from frozen v1.4.0");
    for (const m of s.metrics) {
      const v = cur.readPath(rep, m.path);
      assert.notEqual(v, undefined, s.experimentId + " metric path missing: " + m.path.join("."));
      if (m.baseline !== undefined) assert.equal(v, m.baseline, s.experimentId + " metric " + m.label + " differs from stated baseline");
    }
  }
  assert.equal(stages[0].findingId, "FINDING-07-001");
  assert.equal(stages[3].findingId, "FINDING-12-001");
  assert.equal(stages[4].findingId, "FINDING-13-001");
  assert.equal(stages[1].findingId, null);
});

await check("/learn/pqc academy: honest framing text, page wiring, and SW precache coverage", () => {
  const html = fs.readFileSync(path.join(ROOT, "site", "learn", "pqc.html"), "utf8");
  const curSrc = fs.readFileSync(path.join(ROOT, "site", "learn", "pqc-curriculum.js"), "utf8");
  assert.ok(html.includes("Scope and Honest Verification Framing"));
  assert.ok(curSrc.includes("Scope and Honest Verification Framing"));
  for (const phrase of ["Deterministically verified bit-for-bit", "Visual and illustrative", "Not claimed", "not production NIST ML-KEM, HQC, MAYO, or STARK"]) {
    assert.ok(curSrc.includes(phrase), "honest framing missing phrase: " + phrase);
    assert.ok(html.includes(phrase), "pqc.html noscript/static framing missing phrase: " + phrase);
  }
  assert.ok(html.includes('src="/learn/pqc.js?v=67"'));
  assert.ok(html.includes('id="pqcStages"'));
  const js = fs.readFileSync(path.join(ROOT, "site", "learn", "pqc.js"), "utf8");
  assert.ok(js.includes("[ Run Stage Reproduction ]"));
  assert.ok(js.includes("buildVerificationReceipt"));
  for (const f of ["site/learn/pqc.html", "site/learn/pqc.js", "site/learn/pqc-curriculum.js", "site/learn/pqc.css"]) {
    const txt = fs.readFileSync(path.join(ROOT, f), "utf8");
    assert.ok(!/(localStorage|sessionStorage)\s*[.\[]|document\.cookie\s*=/.test(txt), f + " must not use client-side storage");
    for (let i = 0; i < txt.length; i++) assert.ok(txt.charCodeAt(i) < 128, f + " has non-ASCII at " + i);
  }
  const sw = fs.readFileSync(path.join(ROOT, "site", "sw.js"), "utf8");
  for (const u of [
    "/learn/pqc.html",
    "/learn/pqc.js?v=67",
    "/learn/pqc-curriculum.js",
    "/learn/pqc.css?v=67",
    "/research-data/data-atlas-001/atlas-v1.0.0.json",
    "/research-data/data-atlas-001/atlas-v1.0.0.csv",
    "/research-data/data-atlas-001/SHA256SUMS.txt",
    "/research-data/data-atlas-001/zenodo-dataset-metadata.json",
  ]) {
    assert.ok(sw.includes('"' + u + '"'), "sw.js PRECACHE missing " + u);
  }
  for (const page of ["site/index.html", "site/teach.html", "site/findings.html", "site/research.html"]) {
    assert.ok(fs.readFileSync(path.join(ROOT, page), "utf8").includes('href="/learn/pqc"'), page + " missing /learn/pqc nav link");
  }
  assert.ok(fs.readFileSync(path.join(ROOT, "site", "sitemap.xml"), "utf8").includes("<loc>https://fractals.desync.us/learn/pqc</loc>"));
});

console.log("PASS test_research_platform: " + passed + " checks passed (including 5/5 live flagship finding verifications and DATA-ATLAS-001 v1.0.0)");
