#!/usr/bin/env node
/* Deterministic static registry builder for fractals.desync.us v1.5.
 * Generates canonical sorted-key JSON projections under site/research-data/:
 *   - research-index.json
 *   - finding-registry.json
 *   - relationship-graph.json
 * Usage:
 *   node work/build_research_registries.mjs          # write files
 *   node work/build_research_registries.mjs --check  # verify byte-for-byte match
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fractals, LINEAGE_EDGES } from "../site/fractals/registry.js";
import { listResearchExperiments } from "../site/fractals/experiments/registry.js";
import { canonicalJson, sha256Hex } from "../site/fractals/experiments/provenance.js";
import {
  SCHEMA_VERSION,
  PLATFORM_METADATA,
  getRelationNamespace,
  validateRegistryBundle,
} from "../site/fractals/research/artifact-schema.js";
import {
  STUDIES,
  BASELINE_DATASETS,
  ATLAS_DATASET_PACKAGE,
  ASSUMPTIONS,
  FINDINGS,
} from "../site/fractals/research/catalog-data.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT_DIR = path.join(ROOT, "site", "research-data");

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

function pad3(numStr) {
  return String(numStr).padStart(3, "0");
}

export function buildRegistryBundle() {
  const experimentsList = listResearchExperiments();

  const baselineFractals = fractals.filter((f) => Number(f.index) <= 14);
  const instruments = baselineFractals.map((f) => ({
    id: "INS-" + pad3(f.index),
    artifactClass: "instrument",
    entryNumber: f.index,
    slug: f.slug,
    title: f.title,
    subtitle: f.subtitle,
    track: f.track,
    family: f.family,
    url: "/" + f.slug,
    thumbnail: f.thumbnail,
    version: PLATFORM_METADATA.baselineVersion,
  }));

  const experiments = experimentsList.map((e) => ({
    id: e.id,
    artifactClass: "experiment",
    entryNumber: e.entryNumber,
    instrumentId: "INS-" + pad3(e.entryNumber),
    slug: e.slug,
    title: e.title,
    scopeTag: e.scopeTag,
    description: e.description,
    unitOfAnalysis: e.unitOfAnalysis,
    limitations: e.limitations,
    publishedFixture: e.publishedFixture,
    backends: e.backends,
    verification: e.verification,
    status: e.status,
    url: "/research#" + e.id,
    version: PLATFORM_METADATA.baselineVersion,
  }));

  const scenes = baselineFractals.map((f) => ({
    id: "SCN-" + pad3(f.index) + "-001",
    artifactClass: "scene",
    instrumentId: "INS-" + pad3(f.index),
    entryNumber: f.index,
    title: f.title + " Canonical Default View",
    url: "/" + f.slug,
    version: PLATFORM_METADATA.baselineVersion,
  }));

  const studies = STUDIES.map((s) => Object.assign({}, s));
  const datasets = BASELINE_DATASETS.map((d) => Object.assign({}, d)).concat([Object.assign({}, ATLAS_DATASET_PACKAGE)]);
  const assumptions = ASSUMPTIONS.map((a) => Object.assign({}, a));
  const findings = FINDINGS.map((f) => Object.assign({}, f));

  const nodes = [];
  const pushNode = (item, extra) => {
    nodes.push(
      Object.assign(
        {
          id: item.id,
          artifactClass: item.artifactClass,
          title: item.title,
          url: item.url || ("/research#" + item.id),
        },
        extra || {}
      )
    );
  };

  for (const s of studies) pushNode(s, { group: "study" });
  for (const ins of instruments) pushNode(ins, { group: ins.track, entryNumber: ins.entryNumber });
  for (const exp of experiments) pushNode(exp, { group: "experiment", entryNumber: exp.entryNumber });
  for (const ds of datasets) pushNode(ds, ds.entryNumber ? { group: "dataset", entryNumber: ds.entryNumber } : { group: "dataset" });
  for (const asm of assumptions) pushNode(asm, { group: "assumption" });
  for (const scn of scenes) pushNode(scn, { group: "scene", entryNumber: scn.entryNumber });
  for (const f of findings) pushNode(f, { group: "finding", outcome: f.outcome, entryNumber: f.entryNumber });

  const edges = [];
  const addEdge = (source, target, relation, rationale) => {
    edges.push({
      source,
      target,
      relation,
      namespace: getRelationNamespace(relation),
      rationale,
    });
  };

  // Instruments -> Experiments, Datasets, Scenes, Study membership
  for (const exp of experiments) {
    addEdge(
      exp.id,
      exp.instrumentId,
      "isSupplementTo",
      "Experiment " + exp.id + " instruments mathematical object " + exp.instrumentId + "."
    );
    addEdge(
      exp.id,
      "STUDY-001",
      "isSupplementTo",
      "Experiment " + exp.id + " contributes to the Mathematical Failure Atlas (STUDY-001)."
    );
  }
  for (const ds of datasets) {
    if (ds.datasetKind === "atlas-package") {
      addEdge(
        ds.id,
        "STUDY-001",
        "isSupplementTo",
        "Versioned 14-entry dataset package " + ds.id + " v" + ds.version + " is the flagship dataset supplement for Mathematical Failure Atlas (STUDY-001)."
      );
      for (const expId of ds.experimentIds) {
        addEdge(
          ds.id,
          expId,
          "isDerivedFrom",
          "Dataset package " + ds.id + " aggregates verified failure coordinates generated by " + expId + "."
        );
      }
      for (const f of findings) {
        addEdge(
          ds.id,
          f.id,
          "isReferencedBy",
          "Flagship finding " + f.id + " references the 14-entry Mathematical Failure Atlas dataset package " + ds.id + "."
        );
      }
    } else {
      addEdge(
        ds.id,
        ds.experimentId,
        "isDerivedFrom",
        "Frozen v1.4.0 baseline dataset " + ds.id + " is generated by executing " + ds.experimentId + "."
      );
    }
  }
  for (const scn of scenes) {
    addEdge(
      scn.id,
      scn.instrumentId,
      "isSupplementTo",
      "Canonical default view " + scn.id + " renders instrument " + scn.instrumentId + "."
    );
  }
  for (const asm of assumptions) {
    addEdge(
      asm.experimentId,
      asm.id,
      "dependsOnAssumption",
      "Experiment " + asm.experimentId + " interpretation depends on assumption " + asm.id + "."
    );
  }
  // Mathematical lineage threads between instruments (DataCite isReferencedBy)
  for (const le of LINEAGE_EDGES) {
    addEdge(
      "INS-" + pad3(le.a),
      "INS-" + pad3(le.b),
      "isReferencedBy",
      le.why
    );
  }
  // Finding edges (DataCite + namespaced scientific relations)
  for (const f of findings) {
    addEdge(
      f.id,
      f.experimentId,
      "isDerivedFrom",
      "Finding " + f.id + " is derived from deterministic execution of " + f.experimentId + "."
    );
    addEdge(
      f.id,
      f.datasetId,
      "isDerivedFrom",
      "Finding " + f.id + " cites frozen v1.4.0 baseline dataset " + f.datasetId + "."
    );
    addEdge(
      f.id,
      "STUDY-001",
      "isSupplementTo",
      "Finding " + f.id + " is published in the Mathematical Failure Atlas (STUDY-001)."
    );
    for (const asmId of f.assumptionIds) {
      addEdge(
        f.id,
        asmId,
        "dependsOnAssumption",
        "Finding " + f.id + " relies on assumption " + asmId + "."
      );
    }
    if (Array.isArray(f.relatedEdges)) {
      for (const re of f.relatedEdges) {
        addEdge(f.id, re.target, re.relation, re.rationale);
      }
    }
  }

  const researchIndex = {
    schemaVersion: SCHEMA_VERSION,
    platform: PLATFORM_METADATA,
    counts: {
      studies: studies.length,
      instruments: instruments.length,
      experiments: experiments.length,
      datasets: datasets.length,
      assumptions: assumptions.length,
      scenes: scenes.length,
      findings: findings.length,
    },
    studies,
    instruments,
    experiments,
    datasets,
    assumptions,
    scenes,
    findings: findings.map((f) => ({
      id: f.id,
      artifactClass: f.artifactClass,
      entryNumber: f.entryNumber,
      title: f.title,
      claim: f.claim,
      outcome: f.outcome,
      evidenceTier: f.evidenceTier,
      experimentId: f.experimentId,
      instrumentId: f.instrumentId,
      datasetId: f.datasetId,
      assumptionIds: f.assumptionIds,
      archivedHashes: f.archivedHashes,
      limitations: f.limitations,
      verificationClaims: f.verificationClaims,
      url: f.url,
      version: f.version,
    })),
  };

  const findingRegistry = {
    schemaVersion: SCHEMA_VERSION,
    studyId: PLATFORM_METADATA.flagshipStudyId,
    baselineVersion: PLATFORM_METADATA.baselineVersion,
    zenodoConceptDoi: PLATFORM_METADATA.conceptDoi,
    zenodoVersionDoi: PLATFORM_METADATA.baselineVersionDoi,
    outcomeCounts: {
      total: findings.length,
      positive: findings.filter((f) => f.outcome === "positive").length,
      negative: findings.filter((f) => f.outcome === "negative").length,
      unresolved: findings.filter((f) => f.outcome === "unresolved").length,
    },
    findings,
  };

  const relationshipGraph = {
    schemaVersion: SCHEMA_VERSION,
    studyId: PLATFORM_METADATA.flagshipStudyId,
    nodeCount: nodes.length,
    edgeCount: edges.length,
    nodes,
    edges,
  };

  // Add deterministic projection digest for integrity tracking
  researchIndex.projectionHash = sha256Hex(canonicalJson({
    counts: researchIndex.counts,
    instruments: researchIndex.instruments.map((x) => x.id),
    experiments: researchIndex.experiments.map((x) => x.id),
    datasets: researchIndex.datasets.map((x) => x.datasetKind === "atlas-package" ? [x.id, x.version, x.manifestSha256] : [x.id, x.recipeHash, x.resultHash]),
    findings: researchIndex.findings.map((x) => [x.id, x.archivedHashes.recipeHash, x.archivedHashes.resultHash]),
  }));

  const validation = validateRegistryBundle({
    researchIndex,
    findingRegistry,
    relationshipGraph,
  });
  if (!validation.valid) {
    throw new Error("Registry validation failed:\n  " + validation.errors.join("\n  "));
  }

  return { researchIndex, findingRegistry, relationshipGraph };
}

function main() {
  const checkMode = process.argv.includes("--check");
  const bundle = buildRegistryBundle();
  const outputs = [
    ["research-index.json", stablePrettyJson(bundle.researchIndex)],
    ["finding-registry.json", stablePrettyJson(bundle.findingRegistry)],
    ["relationship-graph.json", stablePrettyJson(bundle.relationshipGraph)],
  ];

  if (checkMode) {
    let mismatches = 0;
    for (const [name, expected] of outputs) {
      const fullPath = path.join(OUT_DIR, name);
      if (!fs.existsSync(fullPath)) {
        console.error("FAIL missing registry file: site/research-data/" + name);
        mismatches += 1;
        continue;
      }
      const actual = fs.readFileSync(fullPath, "utf8");
      if (actual !== expected) {
        console.error("FAIL registry drift detected in site/research-data/" + name + " (run node work/build_research_registries.mjs)");
        mismatches += 1;
      }
    }
    if (mismatches > 0) process.exit(1);
    console.log(
      "PASS build_research_registries --check: 3/3 static JSON registries match byte-for-byte (" +
      bundle.relationshipGraph.nodeCount + " nodes, " +
      bundle.relationshipGraph.edgeCount + " edges, " +
      bundle.findingRegistry.outcomeCounts.total + " findings)"
    );
    return;
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const [name, text] of outputs) {
    fs.writeFileSync(path.join(OUT_DIR, name), text, "utf8");
  }
  console.log(
    "WROTE site/research-data/{research-index,finding-registry,relationship-graph}.json (" +
    bundle.relationshipGraph.nodeCount + " nodes, " +
    bundle.relationshipGraph.edgeCount + " edges, " +
    bundle.findingRegistry.outcomeCounts.total + " findings)"
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
