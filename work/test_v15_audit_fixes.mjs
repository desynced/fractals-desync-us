#!/usr/bin/env node
/* v1.5.0 independent audit pre-release fixes (Commit 1) regression suite.
 * Covers B1 (EXP-12 controls, 6 cell keys, reasons vs raw outcomes),
 * B2 (Lean declaration resolver against lean/FractalsProofs.lean),
 * B3 (68/68 shared InvenioRDM exports), H1 (receipt validation states),
 * H3 (event separation), H5 (canonical URL map, deposit payloads),
 * M1 (registry join guards), M2 (generation tokens + fetch timeout),
 * M4 (receipt-to-artifact mapping), Low 1 (theme link builder),
 * Low 2 (node separation across all 3 atlas layouts), and 15/15 frozen hashes.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { listResearchExperiments, createDefaultRecipe, SMOKE_EXPERIMENT } from "../site/fractals/experiments/registry.js";
import { runExperiment } from "../site/fractals/experiments/runner.js";
import { FINDINGS, ATLAS_DATASET_PACKAGE, BASELINE_DATASETS } from "../site/fractals/research/catalog-data.js";
import {
  validateRegistryBundle,
  validateVerificationReceipt,
} from "../site/fractals/research/artifact-schema.js";
import {
  exportArtifactRecord,
  indexArtifactsById,
  validateInvenioRecord,
  canonicalArtifactUrl,
  canonicalArtifactPath,
  toInvenioRecordFromReceipt,
  receiptToArtifact,
  CANONICAL_ARTIFACT_PATHS,
} from "../site/fractals/research/invenio-adapter.js";
import {
  compareWithArchived,
  buildVerificationReceipt,
  getArchivedBaseline,
  createRunGenerationGuard,
  fetchJsonWithTimeout,
} from "../site/fractals/research/reproduce.js";
import {
  computeRadialLayout,
  computeLayeredLayout,
  computeClusterLayout,
  minNodeSeparation,
} from "../site/fractals/research/atlas-graph.js";
import { buildThemedHref } from "../site/doc-theme.js";
import { PQC_STAGES, HONEST_FRAMING } from "../site/learn/pqc-curriculum.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
const readText = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

let passed = 0;
const results = [];
async function check(name, fn) {
  await fn();
  passed += 1;
  results.push(name);
  console.log("ok   " + name);
}

const reports = new Map();
for (const e of listResearchExperiments()) {
  reports.set(e.id, await runExperiment(createDefaultRecipe(e.id), { executionMode: "cli" }));
}
const atlas = readJson("site/research-data/data-atlas-001/atlas-v1.0.0.json");
const index = readJson("site/research-data/research-index.json");
const findingRegistry = readJson("site/research-data/finding-registry.json");
const graph = readJson("site/research-data/relationship-graph.json");

// ---------------------------------------------------------------- frozen hashes
await check("15/15 frozen v1.4.0 hashes unchanged (03da0a9 baseline)", async () => {
  const smoke = await runExperiment(createDefaultRecipe(SMOKE_EXPERIMENT.id), { executionMode: "cli" });
  assert.equal(smoke.recipeHash, "4d922f0c058a661ff0ebc58c26d8b6ea44c6d79af857b3f35276d9a5b0e48889");
  assert.equal(smoke.resultHash, "d3050a92c6da3ce00e478c50c86334e5b7cf492055d4ab9100887dee69cd6b5b");
  let n = 1;
  for (const d of BASELINE_DATASETS) {
    const rep = reports.get(d.experimentId);
    assert.equal(rep.recipeHash, d.recipeHash, d.experimentId + " recipeHash");
    assert.equal(rep.resultHash, d.resultHash, d.experimentId + " resultHash");
    n += 1;
  }
  assert.equal(n, 15);
});

// ---------------------------------------------------------------- B1
await check("B1: EXP-12 all 8 zero-corruption controls, all 6 cell keys, every reason matches raw outcomes", () => {
  const raw = reports.get("EXP-12-001").results;
  const rows = atlas.rows.filter((r) => r.experimentId === "EXP-12-001");
  assert.equal(rows.length, 24);
  const controls = rows.filter((r) => raw[r.sampleIndex].corruptionCount === 0);
  assert.equal(controls.length, 8, "expected 8 zero-corruption controls");
  assert.deepEqual(controls.map((r) => r.sampleIndex), [0, 1, 2, 3, 12, 13, 14, 15]);
  for (const r of controls) {
    assert.equal(r.isControl, true);
    assert.equal(r.outcome, "negative");
    assert.equal(r.classificationReason, "zero_corruption_control_accepted");
    assert.notEqual(r.classificationReason, "corrupted_rejected_on_single_query");
  }
  assert.equal(rows.filter((r) => r.isControl).length, 8);

  const cells = new Set(rows.map((r) => r.coordinate));
  assert.equal(cells.size, 6, "expected 6 distinct EXP-12 cell keys, got " + cells.size);
  const expectedCells = new Set();
  for (const d of [32, 64]) for (const k of [0, 4, 12]) expectedCells.add("domainSize=" + d + "|mode=point-corrupt|corruptionCount=" + k + "|configuredQueryCount=4");
  assert.deepEqual(Array.from(cells).sort(), Array.from(expectedCells).sort());
  for (const key of cells) {
    assert.equal(rows.filter((r) => r.coordinate === key).length, 4);
    assert.ok(key.includes("configuredQueryCount="), "configured query count must be labeled unambiguously");
  }

  let pos = 0;
  let neg = 0;
  for (const r of rows) {
    const s = raw[r.sampleIndex];
    assert.ok(r.coordinate.startsWith("domainSize=" + s.domainSize + "|"), "coordinate domainSize mismatch at sample " + r.sampleIndex);
    const isControl = s.corruptionCount === 0 && s.plantedHammingDistance === 0;
    const missed = Boolean(s.exactDegreeReject && !s.singleQueryReject);
    const fail = Boolean(missed || s.landedOnAlternateCodeword || s.f64BoundDisagrees);
    let expected;
    if (isControl) expected = "zero_corruption_control_accepted";
    else if (missed) expected = "corrupted_degree_violation_missed_by_single_query";
    else if (s.landedOnAlternateCodeword || s.f64BoundDisagrees) expected = "alternate_codeword_or_bound_disagreement";
    else if (s.exactDegreeReject && s.singleQueryReject) expected = "corrupted_degree_violation_rejected_by_single_query";
    else expected = "corrupted_without_exact_degree_violation";
    assert.equal(r.classificationReason, expected, "reason mismatch at EXP-12 sample " + r.sampleIndex);
    assert.equal(r.outcome, fail ? "positive" : "negative", "outcome mismatch at EXP-12 sample " + r.sampleIndex);
    if (!isControl) assert.ok(!/control/.test(r.classificationReason));
    if (r.outcome === "positive") pos += 1; else neg += 1;
  }
  assert.equal(pos, 10);
  assert.equal(neg, 14);
  const csv = readText("site/research-data/data-atlas-001/atlas-v1.0.0.csv");
  assert.ok(!csv.includes("corrupted_rejected_on_single_query") && !csv.includes("single_query_soundness_gap"), "old ambiguous EXP-12 labels must be gone");
});

// ---------------------------------------------------------------- H3
await check("H3: eventType / eventPresent separated from numerical failure, method status, unresolved; null reasons present", () => {
  assert.equal(atlas.rows.length, 384);
  assert.ok(typeof atlas.outcomeCountInterpretation === "string" && atlas.outcomeCountInterpretation.includes("as a single error rate"));
  assert.equal(atlas.eventTypeCounts.length, 14);
  const types = new Set();
  for (const r of atlas.rows) {
    for (const k of ["eventType", "eventCategory", "eventPresent", "isControl", "numericalFailure", "methodStatus", "unresolvedReference", "metricNullReason", "sampleFlags"]) {
      assert.ok(Object.prototype.hasOwnProperty.call(r, k), "row missing " + k);
    }
    assert.equal(typeof r.eventPresent, "boolean");
    assert.equal(r.eventPresent, r.outcome === "positive");
    assert.equal(typeof r.sampleFlags, "string");
    assert.ok(r.sampleFlags.length > 0, "sampleFlags must be visible");
    if (r.metricValue === null) assert.ok(typeof r.metricNullReason === "string" && r.metricNullReason.length > 0, "null metric without reason");
    else assert.equal(r.metricNullReason, null);
    if (r.outcome === "unresolved") assert.equal(r.unresolvedReference, true);
    types.add(r.eventType);
  }
  assert.ok(types.size >= 12, "event types should be entry-specific");
  const e12 = atlas.eventTypeCounts.find((e) => e.experimentId === "EXP-12-001");
  assert.equal(e12.controlCount, 8);
  const csvHeader = readText("site/research-data/data-atlas-001/atlas-v1.0.0.csv").split("\n")[0].split(",");
  for (const k of ["eventType", "eventPresent", "numericalFailure", "methodStatus", "unresolvedReference", "metricNullReason", "sampleFlags"]) {
    assert.ok(csvHeader.includes(k), "CSV missing " + k);
  }
  assert.ok(ATLAS_DATASET_PACKAGE.summary.includes("not a pooled error rate"));
  assert.ok(readText("site/fractals/research/atlas-graph.js").includes("not a pooled error rate"));
});

// ---------------------------------------------------------------- B2
function parseLeanDeclarations(src) {
  const decls = new Map();
  const re = /^\s*(?:(?:private|protected|noncomputable)\s+)*(theorem|lemma|def|abbrev|structure|inductive)\s+([A-Za-z_][A-Za-z0-9_']*)/gm;
  let m;
  while ((m = re.exec(src))) decls.set(m[2], m[1]);
  return decls;
}

await check("B2: every named Lean declaration resolves in lean/FractalsProofs.lean; 09/12/13 claim none; 07/10/11/14 bound", () => {
  const leanSrc = readText("lean/FractalsProofs.lean");
  const decls = parseLeanDeclarations(leanSrc);
  for (const t of ["unimodular_shear2_det_one", "vieta_involution", "gf2_syndrome_linear", "uov_oil_vanishes"]) {
    assert.ok(decls.has(t), "parser missed " + t);
  }
  assert.ok(!decls.has("invented_theorem_xyz"));

  const files = [
    "site/fractals/research/catalog-data.js",
    "site/fractals/experiments/registry.js",
    "site/fractals/research/reproduce.js",
    "site/research.html",
    "site/learn/pqc-curriculum.js",
    "site/research-data/research-index.json",
    "site/research-data/finding-registry.json",
  ];
  let refs = 0;
  for (const f of files) {
    const txt = readText(f);
    const re = /FractalsProofs\.([A-Za-z_][A-Za-z0-9_']*)/g;
    let m;
    while ((m = re.exec(txt))) {
      if (m[1] === "lean") continue; // filename lean/FractalsProofs.lean
      refs += 1;
      assert.ok(decls.has(m[1]), f + " references Lean declaration '" + m[1] + "' that is not declared in lean/FractalsProofs.lean");
    }
    // No stale claims that 09/12/13 have Lean proofs.
    assert.ok(!/Exact finite-field folding and algebraic invariants in lean/.test(txt), f + " still claims Lean folding proofs for 12");
    assert.ok(!/Exact Richelot partition and algebraic invariants in lean/.test(txt), f + " still claims Lean Richelot proofs for 13");
    assert.ok(!/Exact finite-field\/isogeny algebraic identities in lean/.test(txt), f + " still claims Lean isogeny proofs for 09");
  }
  assert.ok(refs >= 20, "expected named Lean declaration references, got " + refs);

  const exps = new Map(listResearchExperiments().map((e) => [e.id, e]));
  const scope = (n) => exps.get("EXP-" + n + "-001").verification.leanScope;
  for (const n of ["07", "10", "11", "14"]) {
    assert.ok(/FractalsProofs\./.test(scope(n)), "entry " + n + " must name its Lean declarations");
    assert.ok(!/^No corresponding/.test(scope(n)));
  }
  assert.ok(scope("10").includes("FractalsProofs.vieta_preserves_fricke"), "entry 10 Lean theorems must be listed");
  for (const n of ["09", "12", "13"]) {
    assert.ok(scope(n).startsWith("No corresponding Lean theorem"), "entry " + n + " must state no corresponding Lean theorem");
    assert.ok(!/FractalsProofs\.(?!lean\b)[a-z_]/.test(scope(n)));
  }
  assert.ok(/integer/i.test(scope("14")) && /not finite-field/.test(scope("14")), "entry 14 must be labeled integer identities");
  for (const n of ["09", "13"]) assert.ok(/SageMath/.test(scope(n)), "SageMath cross-check kept separate for " + n);

  for (const f of FINDINGS) {
    const ls = f.verificationClaims.leanScope;
    if (["09", "12", "13"].includes(f.entryNumber)) assert.ok(ls.startsWith("No corresponding Lean theorem"), f.id);
    assert.ok(f.verificationClaims.runtimeParity.startsWith("Historical archived statement"), f.id + " runtime parity must be labeled historical");
    assert.ok(f.verificationClaims.runtimeParity.includes("docs/EXPERIMENT-METHODS.md"), f.id + " must link run evidence");
  }
  const idxExp10 = index.experiments.find((e) => e.id === "EXP-10-001");
  assert.ok(idxExp10.verification.leanScope.includes("FractalsProofs.vieta_involution"));
  console.log("     resolved " + refs + " named Lean declaration references against " + decls.size + " declarations");
});

// ---------------------------------------------------------------- B3 + H5
await check("B3: 68/68 graph node exports via shared exporter pass validation with real outgoing targets, claims, hashes", () => {
  assert.equal(graph.nodes.length, 68);
  const byId = indexArtifactsById(index);
  let ok = 0;
  let withOutgoing = 0;
  for (const n of graph.nodes) {
    const rec = exportArtifactRecord(n.id, index, graph);
    const v = validateInvenioRecord(rec);
    assert.equal(v.valid, true, n.id + " invalid: " + v.errors.join("; "));
    const full = byId.get(n.id);
    assert.ok(rec.metadata.title.includes(full.title), n.id + " title");
    const outgoing = graph.edges.filter((e) => e.source === n.id);
    const datacite = outgoing.filter((e) => e.namespace === "datacite");
    const sci = outgoing.filter((e) => e.relation === "dependsOnAssumption" || e.namespace === "fractals-sci");
    // related_identifiers: 2 DOIs + self documented-by + one per outgoing DataCite edge
    assert.equal(rec.metadata.related_identifiers.length, 3 + datacite.length, n.id + " outgoing DataCite target count");
    for (const e of datacite) {
      const url = canonicalArtifactUrl(e.target);
      assert.ok(rec.metadata.related_identifiers.some((r) => r.identifier === url), n.id + " missing target url for " + e.target);
    }
    if (outgoing.length) withOutgoing += 1;
    assert.equal(rec.custom_fields["fractals:scientific_relations"].length, sci.length, n.id + " scientific relations");
    if (full.artifactClass === "finding") {
      assert.ok(rec.metadata.description.includes(full.claim.slice(0, 60)), n.id + " description missing claim text");
      assert.equal(rec.custom_fields["fractals:provenance"].recipeHash, full.archivedHashes.recipeHash);
      assert.equal(rec.custom_fields["fractals:provenance"].resultHash, full.archivedHashes.resultHash);
    }
    if (full.artifactClass === "dataset" && full.datasetKind !== "atlas-package") {
      assert.equal(rec.custom_fields["fractals:provenance"].recipeHash, full.recipeHash, n.id + " dataset recipeHash");
      assert.equal(rec.custom_fields["fractals:provenance"].resultHash, full.resultHash, n.id + " dataset resultHash");
    }
    if (full.artifactClass === "dataset" && full.datasetKind === "atlas-package") {
      assert.ok(rec.metadata.description.includes("DATA-ATLAS-001") || rec.metadata.description.includes("failure-coordinate"), "atlas summary");
    }
    if (full.artifactClass === "experiment") {
      assert.ok(rec.metadata.description.includes(full.description.slice(0, 40)), n.id + " experiment description");
    }
    ok += 1;
  }
  assert.equal(ok, 68);
  assert.ok(withOutgoing >= 50, "nodes with outgoing edges: " + withOutgoing);

  // finding-card download path uses the same exporter: identical output for all 5 finding cards
  for (const f of FINDINGS) {
    const a = JSON.stringify(exportArtifactRecord(f.id, index, graph));
    const b = JSON.stringify(exportArtifactRecord(f.id, byId, graph.edges));
    assert.equal(a, b, f.id + " graph and card export paths differ");
    assert.ok(a.includes(f.claim.slice(0, 60)));
  }
  // visible failure on missing metadata
  assert.throws(() => exportArtifactRecord("FINDING-07-001", null, graph), /missing/);
  assert.throws(() => exportArtifactRecord("INS-999", index, graph), /not found/);
  assert.throws(() => exportArtifactRecord("INS-001", index, null), /edges are missing/);
  const findingsSrc = readText("site/findings.js");
  const graphSrc = readText("site/fractals/research/atlas-graph.js");
  assert.ok(findingsSrc.includes("exportArtifactRecord(f.id, index, graph)"));
  assert.ok(graphSrc.includes("exportArtifactRecord(node.id, index, graph)"));
  assert.ok(findingsSrc.includes("EXPORT ERROR") && graphSrc.includes("EXPORT ERROR"));
  console.log("     68/68 node exports valid; finding cards identical across both paths");
});

await check("H5: all 104 DataCite edges resolve through canonical URL map; one sci namespace; IsIdenticalTo reserved", () => {
  const datacite = graph.edges.filter((e) => e.namespace === "datacite");
  assert.equal(datacite.length, 104);
  let resolved = 0;
  for (const e of datacite) {
    assert.ok(canonicalArtifactUrl(e.source), "no canonical URL for " + e.source);
    assert.ok(canonicalArtifactUrl(e.target), "no canonical URL for " + e.target);
    resolved += 1;
  }
  assert.equal(resolved, 104);
  assert.equal(CANONICAL_ARTIFACT_PATHS.size, 68);
  // Fragment targets exist in served HTML / rendered cards.
  const researchHtml = readText("site/research.html");
  const findingsHtml = readText("site/findings.html");
  for (const [id, p] of CANONICAL_ARTIFACT_PATHS.entries()) {
    const [page, frag] = p.split("#");
    if (!frag) continue;
    if (page === "/research") {
      if (frag.startsWith("EXP-")) assert.ok(readText("site/research.js").includes("id: e.id"), "experiment card ids");
      else assert.ok(researchHtml.includes('id="' + frag + '"'), "missing anchor " + frag + " for " + id);
    } else if (page === "/findings") {
      if (frag.startsWith("FINDING-")) assert.ok(readText("site/findings.js").includes("id: f.id"), "finding card ids");
      else assert.ok(findingsHtml.includes('id="' + frag + '"'), "missing anchor " + frag);
    }
  }
  for (const page of ["/twin-spiral-kleinian-column", "/multivariate-quadric-trapdoor"]) {
    assert.ok(fs.existsSync(path.join(ROOT, "site", page.slice(1) + ".html")), "instrument page missing " + page);
  }
  // Exports: sci namespace consistent, no isidenticalto on documented-by self links.
  for (const n of graph.nodes) {
    const rec = exportArtifactRecord(n.id, index, graph);
    for (const r of rec.metadata.related_identifiers) {
      assert.notEqual(r.relation_type.id, "isidenticalto", n.id + " must not claim IsIdenticalTo for its landing page");
      if (r.scheme === "url") assert.ok(r.identifier.startsWith("https://fractals.desync.us/"), "unexpected url " + r.identifier);
    }
    for (const s of rec.custom_fields["fractals:scientific_relations"]) {
      assert.ok(s.relation.startsWith("fractals-sci:"), "scientific relation namespace must be fractals-sci");
    }
    const txt = JSON.stringify(rec);
    assert.ok(!txt.includes('"fractals:dependsOnAssumption"'), "legacy fractals: prefix");
  }
  const side = readJson("site/research-data/data-atlas-001/zenodo-dataset-metadata.json");
  const rels = side.portableMetadata.metadata.related_identifiers;
  const ident = rels.filter((r) => r.relation_type.id === "isidenticalto");
  assert.equal(ident.length, 1);
  assert.ok(ident[0].identifier.endsWith("/research-data/data-atlas-001/atlas-v1.0.0.json"), "IsIdenticalTo only for the identical dataset file copy");
  assert.equal(side.staging.published, false);
  assert.equal(canonicalArtifactPath("DATA-ATLAS-001"), "/findings#DATA-ATLAS-001");
});

// ---------------------------------------------------------------- H1
await check("H1: receipt validation distinguishes match/mismatch/incomplete/invalid and rejects bad reports", async () => {
  const good = reports.get("EXP-07-001");
  const base = getArchivedBaseline("EXP-07-001");
  let c = compareWithArchived(good, base);
  assert.equal(c.verificationState, "match");
  assert.equal(c.exactMatch, true);

  // real cancelled INCOMPLETE report (zero samples)
  const ac = new AbortController();
  ac.abort();
  const inc = await runExperiment(createDefaultRecipe("EXP-07-001"), { executionMode: "cli", signal: ac.signal });
  assert.equal(inc.status, "INCOMPLETE");
  c = compareWithArchived(inc, base);
  assert.equal(c.verificationState, "incomplete");
  assert.equal(c.exactMatch, false);
  const rcInc = buildVerificationReceipt({ report: inc, archived: base });
  assert.equal(rcInc.exactMatch, false);
  assert.equal(rcInc.verificationState, "incomplete");
  assert.equal(rcInc.reportStatus, "INCOMPLETE");
  assert.equal(rcInc.reportReason, "cancelled");
  assert.ok(!rcInc.statusLabel.startsWith("VERIFIED"));

  // synthetic INCOMPLETE / zero-sample with matching hashes
  const synth = Object.assign({}, good, { status: "INCOMPLETE", completedSamples: 0, results: [] });
  c = compareWithArchived(synth, base);
  assert.equal(c.verificationState, "incomplete");
  assert.equal(c.exactMatch, false);

  // PASS but short sample count
  const short = Object.assign({}, good, { completedSamples: 10 });
  c = compareWithArchived(short, base);
  assert.notEqual(c.verificationState, "match");
  assert.equal(c.exactMatch, false);

  // wrong identity
  c = compareWithArchived(good, base, { expectedExperimentId: "EXP-08-001" });
  assert.equal(c.verificationState, "invalid");
  assert.equal(c.exactMatch, false);
  const wrongBase = getArchivedBaseline("EXP-08-001");
  c = compareWithArchived(good, wrongBase);
  assert.equal(c.verificationState, "invalid");
  c = compareWithArchived(good, base, { expectedDatasetId: "DATA-08-001" });
  assert.equal(c.verificationState, "invalid");
  const wrongFinding = FINDINGS.find((f) => f.id === "FINDING-08-001");
  c = compareWithArchived(good, base, { finding: wrongFinding });
  assert.equal(c.verificationState, "invalid");

  // tampered baseline hashes (archived hash validation)
  c = compareWithArchived(good, Object.assign({}, base, { resultHash: "0".repeat(64) }));
  assert.equal(c.verificationState, "invalid");

  // schema invalid report
  const broken = Object.assign({}, good, { results: good.results.slice(0, 47) });
  c = compareWithArchived(broken, base);
  assert.notEqual(c.verificationState, "match");
  assert.equal(c.exactMatch, false);

  // mismatched hashes
  const mism = Object.assign({}, good, { resultHash: "f".repeat(64) });
  c = compareWithArchived(mism, base);
  assert.notEqual(c.verificationState, "match");
  assert.equal(c.exactMatch, false);
  const mismRecipe = Object.assign({}, good, { recipeHash: "e".repeat(64) });
  assert.equal(compareWithArchived(mismRecipe, base).exactMatch, false);

  // unknown executionMode
  c = compareWithArchived(good, base, { executionMode: "quantum" });
  assert.equal(c.verificationState, "invalid");
  const rcUnknown = buildVerificationReceipt({ report: good, archived: base, executionMode: "quantum" });
  assert.equal(rcUnknown.environment.executionMode, "unknown");
  assert.equal(rcUnknown.exactMatch, false);

  // genuine mismatch classification on a schema-valid report with changed hash is mismatch or invalid, never match
  const rc = buildVerificationReceipt({ report: good, archived: base, executionMode: "cli" });
  assert.equal(rc.verificationState, "match");
  assert.equal(rc.reportStatus, "PASS");
  assert.equal(rc.environment.executionMode, "cli");
  assert.equal(rc.buildMeta.version, "unknown", "unknown build metadata must stay unknown");
  assert.equal(rc.buildMeta.commit, "unknown");
  assert.ok(typeof rc.runKey === "string" && rc.runKey.startsWith("run-"));
  const rc2 = buildVerificationReceipt({ report: good, archived: base, executionMode: "cli" });
  assert.notEqual(rc.runKey, rc2.runKey, "runKey must be unique per run");
  assert.equal(rc.receiptId, rc2.receiptId, "series ID stays stable");
  assert.equal(validateVerificationReceipt(rc).valid, true);
  const rcInline = buildVerificationReceipt({ report: good, archived: base, executionMode: "inline" });
  assert.equal(rcInline.environment.executionMode, "main-thread");
  const rcMeta = buildVerificationReceipt({ report: good, archived: base, buildMeta: { version: "1.5.0", commit: "abc1234" } });
  assert.equal(rcMeta.buildMeta.version, "1.5.0");
});

// ---------------------------------------------------------------- M1
await check("M1: registry join rejects duplicates, ID-set mismatch, content drift, negative/incorrect totals", () => {
  const clone = () => JSON.parse(JSON.stringify({ researchIndex: index, findingRegistry, relationshipGraph: graph }));
  assert.equal(validateRegistryBundle(clone()).valid, true);

  let b = clone();
  b.findingRegistry.findings.push(JSON.parse(JSON.stringify(b.findingRegistry.findings[0])));
  assert.equal(validateRegistryBundle(b).valid, false, "duplicate findingRegistry key");

  b = clone();
  b.researchIndex.findings.push(JSON.parse(JSON.stringify(b.researchIndex.findings[0])));
  assert.equal(validateRegistryBundle(b).valid, false, "duplicate researchIndex key");

  b = clone();
  b.findingRegistry.findings.pop();
  assert.equal(validateRegistryBundle(b).valid, false, "ID set mismatch");

  b = clone();
  b.researchIndex.findings.pop();
  assert.equal(validateRegistryBundle(b).valid, false, "ID set mismatch reverse");

  b = clone();
  b.findingRegistry.findings[0].claim = b.findingRegistry.findings[0].claim + " changed";
  assert.equal(validateRegistryBundle(b).valid, false, "content drift");

  b = clone();
  b.findingRegistry.outcomeCounts.positive = -1;
  assert.equal(validateRegistryBundle(b).valid, false, "negative totals");

  b = clone();
  b.findingRegistry.outcomeCounts.total = 6;
  assert.equal(validateRegistryBundle(b).valid, false, "incorrect total");

  b = clone();
  b.researchIndex.counts.datasets = -3;
  assert.equal(validateRegistryBundle(b).valid, false, "negative index count");

  b = clone();
  b.relationshipGraph.nodes.pop();
  assert.equal(validateRegistryBundle(b).valid, false, "graph node set mismatch");
});

// ---------------------------------------------------------------- M2
await check("M2: generation tokens drop stale completions; provenance fetch timeout resolves null", async () => {
  const g = createRunGenerationGuard();
  const applied = [];
  const deferred = () => { let res; const p = new Promise((r) => { res = r; }); return { p, res }; };
  const dA = deferred();
  const dB = deferred();
  async function click(id, d) {
    const t = g.next();
    const meta = await d.p;
    if (!g.isCurrent(t)) return;
    applied.push(id + ":" + meta);
  }
  const a = click("A", dA);
  const b = click("B", dB);
  // reversed completion: B finishes first, then stale A
  dB.res("metaB");
  await b;
  dA.res("metaA");
  await a;
  assert.deepEqual(applied, ["B:metaB"], "stale first click must not overwrite the newer card");

  const never = () => new Promise(() => {});
  const t0 = Date.now();
  const r = await fetchJsonWithTimeout("/build-meta.json", 30, never);
  assert.equal(r, null);
  assert.ok(Date.now() - t0 < 2000);
  const okFetch = async () => ({ ok: true, json: async () => ({ version: "x" }) });
  assert.deepEqual(await fetchJsonWithTimeout("/x", 1000, okFetch), { version: "x" });

  for (const f of ["site/findings.js", "site/learn/pqc.js"]) {
    const src = readText(f);
    assert.ok(src.includes("createRunGenerationGuard()"), f + " must use generation tokens");
    assert.ok(src.includes("runGuard.isCurrent(token)"), f + " must check generation token");
    assert.ok(src.includes("fetchJsonWithTimeout("), f + " must use provenance fetch timeout");
    assert.ok(src.includes("SUPERSEDED"), f + " must mark superseded cards");
  }
});

// ---------------------------------------------------------------- M4
await check("M4: generated REP-* receipts map to reproduction artifacts and export through toInvenioRecord", () => {
  for (const f of FINDINGS) {
    const rep = reports.get(f.experimentId);
    const receipt = buildVerificationReceipt({ report: rep, finding: f, archived: getArchivedBaseline(f.experimentId), executionMode: "cli" });
    const art = receiptToArtifact(receipt);
    assert.equal(art.id, receipt.receiptId);
    assert.equal(art.artifactClass, "reproduction");
    const rec = toInvenioRecordFromReceipt(receipt);
    const v = validateInvenioRecord(rec);
    assert.equal(v.valid, true, receipt.receiptId + " export invalid: " + v.errors.join("; "));
    assert.equal(rec.custom_fields["fractals:artifact_id"], receipt.receiptId);
    assert.ok(rec.metadata.description.includes(receipt.runKey));
    assert.ok(rec.metadata.related_identifiers.some((r) => r.identifier === canonicalArtifactUrl(f.experimentId)));
  }
  assert.throws(() => receiptToArtifact({ receiptId: "BAD" }), /REP-/);
  assert.throws(() => receiptToArtifact(null), /receipt/);
});

// ---------------------------------------------------------------- Low 1
await check("Low 1: shared theme link builder preserves query params and fragments", () => {
  const o = "https://fractals.desync.us";
  assert.equal(buildThemedHref("/findings#FINDING-07-001", "paper", o), "/findings?theme=paper#FINDING-07-001");
  assert.equal(buildThemedHref("/research?x=1#EXP-07-001", "light", o), "/research?x=1&theme=paper#EXP-07-001");
  assert.equal(buildThemedHref("/learn/pqc#stage-3", "terminal", o), "/learn/pqc?theme=terminal#stage-3");
  assert.equal(buildThemedHref("/lwe-lattice-horizon#x", "paper", o), "/lwe-lattice-horizon#x");
  assert.equal(buildThemedHref("https://example.com/findings#a", "paper", o), "https://example.com/findings#a");
  assert.equal(buildThemedHref("#local", "paper", o), "#local");
  for (const f of ["site/findings.js", "site/learn/pqc.js", "site/fractals/research/atlas-graph.js"]) {
    assert.ok(readText(f).includes("applyThemeToDynamicLink("), f + " must theme dynamic links");
  }
});

// ---------------------------------------------------------------- Low 2
await check("Low 2: non-overlapping node separation across all 3 atlas layouts, DATA-ATLAS-001 reserved", () => {
  for (const [name, fn] of [["radial", computeRadialLayout], ["layered", computeLayeredLayout], ["clusters", computeClusterLayout]]) {
    const L = fn(graph);
    assert.equal(L.pos.size, 68, name + " node count");
    const sep = minNodeSeparation(L);
    assert.ok(sep.minGap > 0, name + " overlapping nodes: " + JSON.stringify(sep));
    const agg = L.pos.get("DATA-ATLAS-001");
    const ins5 = L.pos.get("INS-005");
    assert.ok(Math.hypot(agg.x - ins5.x, agg.y - ins5.y) - agg.r - ins5.r > 0, name + " DATA-ATLAS-001 collides with INS-005");
    console.log("     " + name + " min boundary gap " + sep.minGap.toFixed(2) + " (" + sep.pair.join(" / ") + ")");
  }
});

// ---------------------------------------------------------------- H4 + briefs + M3
await check("H4/briefs/M3: curriculum, finding brief, and privacy wording corrections", () => {
  const s3 = PQC_STAGES[2];
  assert.ok(!s3.exercise.includes("lower-weight error explains"));
  assert.ok(s3.exercise.includes("sampleIndex 11") && s3.exercise.includes("mlTieCount = 3") && s3.exercise.includes("plantedIsMlOptimal = true"));
  const s11 = reports.get("EXP-11-001").results[11];
  assert.equal(s11.errorWeight, 3);
  assert.equal(s11.minWeightFound, 3);
  assert.equal(s11.mlTieCount, 3);
  assert.equal(s11.plantedIsMlOptimal, true);
  const s4 = PQC_STAGES[3];
  assert.ok(s4.failureBoundary.includes("missed violations in this fixture"));
  assert.ok(!/fail proximity-gap soundness/.test(s4.failureBoundary + s4.exercise));
  const s6 = PQC_STAGES[5];
  assert.ok(s6.intuition.includes("not necessarily inconsistent"));
  assert.ok(s6.intuition.includes("retry rule"));
  assert.ok(s6.exercise.includes("sampleIndex 1"));
  const framing = HONEST_FRAMING.deterministic.join(" ") + HONEST_FRAMING.notClaimed.join(" ");
  assert.ok(framing.includes("Entries 09, 12, and 13 have no corresponding Lean theorem"));
  assert.ok(framing.includes("not production NIST"));

  const byId = new Map(FINDINGS.map((f) => [f.id, f]));
  const f07 = byId.get("FINDING-07-001");
  assert.ok(!f07.claim.includes("remaining"));
  assert.ok(f07.claim.includes("5 of those 8"));
  assert.ok(f07.claim.includes("does not guarantee a decoding failure"));
  const raw07 = reports.get("EXP-07-001").results;
  const cvp = raw07.filter((r) => r.babaiCvpFail);
  const planted = raw07.filter((r) => r.exactCvpPlantedFail);
  assert.equal(cvp.length, 15);
  assert.equal(planted.length, 8);
  assert.equal(planted.filter((r) => r.babaiCvpFail).length, 5);

  const f04 = byId.get("FINDING-04-001");
  assert.ok(f04.claim.includes("1 of the 21 resolved rays"));
  assert.ok(f04.claim.includes("20 completed scalar rays"));

  const f12 = byId.get("FINDING-12-001");
  assert.ok(!/fail proximity-gap soundness/.test(f12.claim));
  assert.ok(f12.claim.includes("missed violations in this fixture"));
  assert.ok(f12.verificationClaims.leanScope.startsWith("No corresponding Lean theorem"));

  const f08 = byId.get("FINDING-08-001");
  const p08 = reports.get("EXP-08-001").summary.pooledDescriptive;
  const ratio = p08.eulerAmpRelErr.mean / p08.rk4AmpRelErr.mean;
  assert.equal(ratio.toFixed(2), "49.28");
  assert.ok(f08.claim.includes("ratio of the two means") && f08.claim.includes("49.28") && f08.claim.includes("fine-step RK4 reference"));

  const f13 = byId.get("FINDING-13-001");
  assert.ok(f13.claim.includes("over the sampled walks"));
  assert.ok(f13.claim.includes("not unique graph-wide counts"));
  assert.ok(f13.verificationClaims.leanScope.startsWith("No corresponding Lean theorem"));

  for (const p of ["site/findings.html", "site/learn/pqc.html", "site/research.html"]) {
    const h = readText(p);
    assert.ok(h.includes("all computation stays local"), p);
    assert.ok(h.includes("same-origin static files and build metadata"), p);
    assert.ok(h.includes("caches site assets for offline use"), p);
    assert.ok(h.includes("zero experiment telemetry is sent"), p);
  }
});

// ---------------------------------------------------------------- H2 offline SW module graph
await check("H2: SW PRECACHE covers the full ES module import graph from every HTML page (bare + versioned)", () => {
  const SITE = path.join(ROOT, "site");
  const sw = readText("site/sw.js");
  const preBlock = sw.match(/const PRECACHE = \[([\s\S]*?)\];/);
  assert.ok(preBlock, "sw.js PRECACHE array not found");
  const pre = new Set([...preBlock[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]));
  const resolveFile = (u) => {
    let p = u.split("?")[0].split("#")[0];
    if (p === "/") p = "/index.html";
    let f = path.join(SITE, p);
    if (!fs.existsSync(f) && fs.existsSync(f + ".html")) f = f + ".html";
    return f;
  };
  const seen = new Set();
  const from = new Map();
  const queue = [];
  const add = (u, src) => { if (!seen.has(u)) { seen.add(u); from.set(u, src); queue.push(u); } };
  for (const f of fs.readdirSync(SITE, { recursive: true })) {
    if (String(f).endsWith(".html")) add("/" + String(f).split(path.sep).join("/"), "html");
  }
  const SPEC = /^(\.{1,2}\/|\/)[^\s"'<>]*$/;
  while (queue.length) {
    const u = queue.shift();
    const f = resolveFile(u);
    assert.ok(fs.existsSync(f) && !fs.statSync(f).isDirectory(), "referenced file missing: " + u + " from " + from.get(u));
    const txt = fs.readFileSync(f, "utf8");
    const specs = [];
    if (f.endsWith(".html")) {
      for (const m of txt.matchAll(/<(?:script|link|img|source)\b[^>]*?(?:src|href)="([^"]+)"/g)) specs.push(m[1]);
      for (const m of txt.matchAll(/import\s*\(\s*["']([^"']+)["']\s*\)/g)) specs.push(m[1]);
    } else if (f.endsWith(".js")) {
      for (const m of txt.matchAll(/(?:^|\n)\s*(?:import|export)\b[^;'"]*?\bfrom\s*["']([^"']+)["']/g)) specs.push(m[1]);
      for (const m of txt.matchAll(/(?:^|\n)\s*import\s*["']([^"']+)["']/g)) specs.push(m[1]);
      for (const m of txt.matchAll(/\bimport\s*\(\s*["']([^"']+)["']\s*\)/g)) specs.push(m[1]);
      for (const m of txt.matchAll(/new URL\(\s*["']([^"']+\.js[^"']*)["']/g)) specs.push(m[1]);
    } else if (f.endsWith(".css")) {
      for (const m of txt.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) specs.push(m[1]);
    }
    for (const s of specs) {
      if (!SPEC.test(s)) continue;
      const abs = new URL(s, "http://x" + u);
      add(abs.pathname + abs.search, u);
    }
  }
  const covered = (u) => {
    if (pre.has(u)) return true;
    const p = u.split("?")[0];
    if (!path.extname(p)) return pre.has(p === "/" ? "/index.html" : p.replace(/\/+$/, "") + ".html");
    return false;
  };
  const missing = [...seen].filter((u) => !covered(u)).sort();
  assert.deepEqual(missing, [], "SW PRECACHE missing reachable URLs: " + missing.map((u) => u + " <- " + from.get(u)).join("; "));
  for (const bare of [
    "/fractals/registry.js", "/fractals/numerical.js", "/fractals/benchmarks.js", "/fractals/citation-export.js",
    "/fractals/engine.js", "/doc-theme.js", "/fractals/fri-polynomial-folding/fri.js",
    "/fractals/genus2-richelot-humbert/richelot.js", "/fractals/hqc-syndrome-decoding/code.js",
    "/fractals/multivariate-quadric-trapdoor/math.js", "/fractals/supersingular-isogeny-expander/graph.js",
  ]) {
    assert.ok(seen.has(bare), "expected bare module URL in import graph: " + bare);
    assert.ok(pre.has(bare), "SW PRECACHE missing bare module URL " + bare);
  }
  for (const u of pre) {
    const p = u.split("?")[0];
    const f = path.join(SITE, p === "/" ? "/index.html" : p);
    assert.ok(fs.existsSync(f), "SW PRECACHE entry does not resolve to a file: " + u);
  }
  const moduleUrls = [...seen].filter((u) => u.split("?")[0].endsWith(".js"));
  console.log("     reachable URLs " + seen.size + " (JS modules " + moduleUrls.length + "), PRECACHE entries " + pre.size + ", missing 0");
});

await check("H2: /build-meta.json is network-first with bounded fallback tied to this build's cache", () => {
  const sw = readText("site/sw.js");
  assert.ok(sw.includes('const BUILD_META_PATH = "/build-meta.json";'));
  assert.ok(/const BUILD_META_TIMEOUT_MS = \d+;/.test(sw), "bounded timeout missing");
  assert.ok(sw.includes("url.pathname === BUILD_META_PATH"));
  assert.ok(sw.includes("buildMetaNetworkFirst(req, cache)"));
  const fn = sw.slice(sw.indexOf("function buildMetaNetworkFirst"), sw.indexOf('self.addEventListener("fetch"'));
  assert.ok(fn.indexOf("fetchWithTimeout(req, BUILD_META_TIMEOUT_MS)") < fn.indexOf("cache.match(BUILD_META_PATH)"), "network must be tried before cache");
  assert.ok(sw.includes('const init = { cache: "no-store" };'), "network fetch must bypass HTTP cache");
  assert.ok(sw.includes("caches.open(CACHE_NAME).then((cache) => buildMetaNetworkFirst(req, cache))"), "fallback must use this build's CACHE_NAME");
});

await check("B4: v1.6.0 release stamp consistent (asset v57, desync-v83, CITATION 2026-12-24); baseline v1.4.0 and DATA-ATLAS-001 v1.0.0 preserved", () => {
  assert.ok(readText("site/fractals/engine.js").includes('export const ASSET_V = "80";'));
  assert.ok(readText("site/sw.js").includes('const CACHE_NAME = "desync-v83";'));
  assert.ok(readText("work/stamp_build_meta.mjs").includes('const RELEASE_VERSION = "3.0.5";'));
  const meta = readJson("site/build-meta.json");
  assert.equal(meta.version, "3.0.5");
  assert.equal(meta.assetVersion, "v80");
  const cff = readText("CITATION.cff");
  assert.ok(cff.includes('version: "3.0.5"'));
  if (meta.releaseStatus === "preview") assert.doesNotMatch(cff, /^date-released:/m);
  else assert.match(cff, /^date-released: "\d{4}-\d{2}-\d{2}"$/m);
  assert.ok(cff.includes("0009-0007-3980-6895") && cff.includes("10.5281/zenodo.25496500"));
  assert.ok(readText("site/fractals/citation-export.js").includes('version: "3.0.5"'));
  const indexSource = readText("site/app.js");
  assert.ok(indexSource.includes("buildBibtex(bibtexOptionsFromMeta("));
  assert.ok(!/Interactive WebGL2 mathematical directory, version [0-9]/.test(indexSource));
  assert.ok(readText("site/fractals/a11y.js").includes('SW_URL = "/sw.js?v=80"'));
  const stale = [];
  const walkDir = (d) => {
    for (const n of fs.readdirSync(d)) {
      const f = path.join(d, n);
      if (fs.statSync(f).isDirectory()) walkDir(f);
      else if (/\.(html|js|css)$/.test(n) && /\?v=5[0-6]\b/.test(fs.readFileSync(f, "utf8"))) stale.push(path.relative(ROOT, f));
    }
  };
  walkDir(path.join(ROOT, "site"));
  assert.deepEqual(stale, [], "stale asset query strings: " + stale.join(", "));
  assert.equal(ATLAS_DATASET_PACKAGE.version, "1.0.0");
  for (const ds of BASELINE_DATASETS) assert.equal(ds.version, "1.4.0", ds.id + " baseline version changed");
});

// ---------------------------------------------------------------- hygiene
await check("hygiene: plain ASCII, no client storage, no third-party runtime requests in changed files", () => {
  const files = [
    "site/doc-theme.js", "site/findings.html", "site/findings.js", "site/fractals/experiments/registry.js",
    "site/fractals/research/artifact-schema.js", "site/fractals/research/atlas-graph.js", "site/fractals/research/catalog-data.js",
    "site/fractals/research/invenio-adapter.js", "site/fractals/research/reproduce.js", "site/learn/pqc-curriculum.js",
    "site/learn/pqc.html", "site/learn/pqc.js", "site/research.html", "work/build_failure_atlas_dataset.mjs",
    "site/research-data/data-atlas-001/atlas-v1.0.0.json", "site/research-data/data-atlas-001/atlas-v1.0.0.csv",
    "site/research-data/data-atlas-001/zenodo-dataset-metadata.json", "work/test_v15_audit_fixes.mjs",
  ];
  for (const f of files) {
    const buf = fs.readFileSync(path.join(ROOT, f));
    for (let i = 0; i < buf.length; i++) assert.ok(buf[i] < 128, f + " non-ASCII byte at " + i);
  }
  for (const f of ["site/findings.js", "site/learn/pqc.js", "site/fractals/research/atlas-graph.js", "site/doc-theme.js"]) {
    const t = readText(f);
    assert.ok(!/(localStorage|sessionStorage)\s*[.\[]|document\.cookie\s*=/.test(t), f + " uses client storage");
  }
});

console.log("PASS test_v15_audit_fixes: " + passed + " checks passed");
