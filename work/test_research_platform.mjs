#!/usr/bin/env node
/* Verification test suite for fractals.desync.us v1.5 Phase 1 Research Platform.
 * Validates:
 *   1. All 8 portable artifact ID regexes (valid + invalid).
 *   2. DataCite + namespaced scientific relation rules & referential integrity.
 *   3. Positive, negative, and unresolved finding outcome schema validation.
 *   4. Static CI registry generation & byte-for-byte --check determinism.
 *   5. Zenodo / InvenioRDM metadata export adapter.
 *   6. Verification receipt (REP-##-###) schema with 5 separated claims.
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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT, "site", "research-data");

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
}

// 1. Artifact class ID regexes (all 8 classes)
check("all 8 artifact classes defined", () => {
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
check("DataCite and namespaced scientific relations", () => {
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
  // Namespace mismatch rejected
  assert.equal(
    validateRelationEdge(
      { source: "FINDING-07-001", target: "ASM-07-001", relation: "dependsOnAssumption", namespace: "datacite", rationale: "Wrong ns." },
      known
    ).valid,
    false
  );
  // Missing target rejected
  assert.equal(
    validateRelationEdge(
      { source: "FINDING-07-001", target: "ASM-99-999", relation: "dependsOnAssumption", namespace: "fractals-sci", rationale: "Missing." },
      known
    ).valid,
    false
  );
  // Self-loop rejected
  assert.equal(
    validateRelationEdge(
      { source: "FINDING-07-001", target: "FINDING-07-001", relation: "replicates", namespace: "fractals-sci", rationale: "Self." },
      known
    ).valid,
    false
  );
});

// 3. Positive, negative, and unresolved finding outcome schema validation
check("finding outcomes positive, negative, unresolved", () => {
  const baseClaims = {
    runtimeParity: "Node CLI == Chromium == WebKit (15/15 recipes)",
    pythonReference: "Independent Python cross-check verified",
    leanScope: "Exact algebraic invariants in lean/",
    localReproduction: "Deterministic browser Worker + Node CLI from recipe",
    archivedEvidence: "Published fixture + SHA-256 hashes in docs/EXPERIMENT-METHODS.md",
  };
  const hash64 = "0".repeat(64);
  for (const outcome of FINDING_OUTCOMES) {
    const sampleFinding = {
      id: "FINDING-07-001",
      artifactClass: "finding",
      title: "Sample " + outcome + " finding",
      outcome,
      evidenceTier: outcome === "unresolved" ? "unresolved-boundary" : "verified-baseline",
      experimentId: "EXP-07-001",
      instrumentId: "INS-007",
      datasetId: "DATA-07-001",
      assumptionIds: ["ASM-07-001"],
      archivedHashes: { recipeHash: hash64, resultHash: hash64 },
      limitations: ["Scoped to toy baseline."],
      verificationClaims: baseClaims,
    };
    const res = validateArtifact(sampleFinding);
    assert.equal(res.valid, true, "outcome " + outcome + " failed: " + res.errors.join("; "));
  }
  const badOutcome = validateArtifact({
    id: "FINDING-07-001",
    artifactClass: "finding",
    title: "Bad outcome",
    outcome: "maybe",
    evidenceTier: "verified-baseline",
    experimentId: "EXP-07-001",
    instrumentId: "INS-007",
    datasetId: "DATA-07-001",
    assumptionIds: ["ASM-07-001"],
    archivedHashes: { recipeHash: hash64, resultHash: hash64 },
    limitations: ["Scoped."],
    verificationClaims: baseClaims,
  });
  assert.equal(badOutcome.valid, false);
});

// 4. Static registries --check determinism & referential integrity
check("build_research_registries --check determinism and referential integrity", () => {
  const proc = spawnSync(process.execPath, [path.join(ROOT, "work", "build_research_registries.mjs"), "--check"], {
    encoding: "utf8",
  });
  assert.equal(proc.status, 0, "build_research_registries --check failed: " + proc.stderr + proc.stdout);

  const researchIndex = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "research-index.json"), "utf8"));
  const findingRegistry = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "finding-registry.json"), "utf8"));
  const relationshipGraph = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "relationship-graph.json"), "utf8"));

  assert.equal(researchIndex.counts.instruments, 14);
  assert.equal(researchIndex.counts.experiments, 14);
  assert.equal(researchIndex.counts.datasets, 14);
  assert.equal(researchIndex.counts.studies, 1);
  assert.equal(researchIndex.platform.conceptDoi, "10.5281/zenodo.25496500");
  assert.equal(researchIndex.platform.baselineVersionDoi, "10.5281/zenodo.25588503");

  const bundleCheck = validateRegistryBundle({ researchIndex, findingRegistry, relationshipGraph });
  assert.equal(bundleCheck.valid, true, "registry bundle invalid: " + bundleCheck.errors.join("; "));
});

// 5. Zenodo / InvenioRDM metadata export adapter
check("Zenodo / InvenioRDM adapter exports valid records for STUDY, DATA, EXP, FINDING", () => {
  const researchIndex = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "research-index.json"), "utf8"));
  const relationshipGraph = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "relationship-graph.json"), "utf8"));

  const targets = [
    researchIndex.studies[0],
    researchIndex.datasets[6],
    researchIndex.experiments[6],
  ];
  for (const art of targets) {
    const rec = toInvenioRecord(art, { edges: relationshipGraph.edges });
    const v = validateInvenioRecord(rec);
    assert.equal(v.valid, true, art.id + " invalid InvenioRDM record: " + v.errors.join("; "));
  }

  // Test FINDING export with namespaced scientific relation
  const syntheticFinding = {
    id: "FINDING-07-001",
    artifactClass: "finding",
    title: "Basis skew failure in LWE decoding",
    outcome: "positive",
    evidenceTier: "verified-baseline",
    experimentId: "EXP-07-001",
    instrumentId: "INS-007",
    datasetId: "DATA-07-001",
    assumptionIds: ["ASM-07-001"],
    archivedHashes: {
      recipeHash: researchIndex.datasets[6].recipeHash,
      resultHash: researchIndex.datasets[6].resultHash,
    },
    limitations: ["Toy 2D lattice scope."],
    verificationClaims: researchIndex.experiments[6].verification,
  };
  const findingRec = toInvenioRecord(syntheticFinding, {
    edges: [
      { source: "FINDING-07-001", target: "EXP-07-001", relation: "isDerivedFrom", namespace: "datacite", rationale: "Derived from EXP-07-001." },
      { source: "FINDING-07-001", target: "ASM-07-001", relation: "dependsOnAssumption", namespace: "fractals-sci", rationale: "Depends on toy 2D CVP scope." },
    ],
  });
  const fv = validateInvenioRecord(findingRec);
  assert.equal(fv.valid, true, "FINDING InvenioRDM record invalid: " + fv.errors.join("; "));
  assert.equal(findingRec.custom_fields["fractals:scientific_relations"].length, 1);
  assert.equal(findingRec.custom_fields["fractals:scientific_relations"][0].relation, "fractals:dependsOnAssumption");
});

// 6. Verification Receipt schema validation
check("verification receipt schema (REP-##-###) with 5 separated claims", () => {
  const h = "a".repeat(64);
  const receipt = {
    receiptId: "REP-07-001",
    artifactClass: "reproduction",
    findingId: "FINDING-07-001",
    experimentId: "EXP-07-001",
    recipeHash: h,
    archivedRecipeHash: h,
    liveResultHash: h,
    archivedResultHash: h,
    exactMatch: true,
    timestampUtc: "2026-12-23T22:00:00.000Z",
    elapsedMs: 42,
    environment: { runtime: "browser-worker" },
    buildMeta: { version: "1.4.0", commit: "03da0a9" },
    verificationClaims: {
      runtimeParity: "Node CLI == Chromium == WebKit (15/15 recipes)",
      pythonReference: "Independent Python cross-check",
      leanScope: "Exact unimodular determinant invariants",
      localReproduction: "Verified locally in Web Worker",
      archivedEvidence: "Published fixture + SHA-256 hashes",
    },
    zenodoDoi: {
      concept: PLATFORM_METADATA.conceptDoi,
      version: PLATFORM_METADATA.baselineVersionDoi,
    },
  };
  const v = validateVerificationReceipt(receipt);
  assert.equal(v.valid, true, "receipt invalid: " + v.errors.join("; "));
});

console.log("PASS test_research_platform: " + passed + " checks passed");
