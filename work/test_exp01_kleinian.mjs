#!/usr/bin/env node
/* End-to-end test suite for EXP-01-001 (Kleinian Column SL(2, Z[i]) word equivalence).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  EXP01_ID,
  EXP01_GENERATORS,
  EXP01_RELATORS,
  buildDefaultExp01Recipe,
  checkMatrix2x2Dim,
  sl2DetExact,
  sl2Identity,
  psl2EqualExact,
  evalWordExact,
  evalWordFloat,
  evalFloatPairDiagnostics,
  summarizeExp01,
  evaluateExp01Status,
} from "../site/fractals/experiments/entries/exp01_kleinian.js";
import { isCanonicalNumber } from "../site/fractals/experiments/canonical_grid.js";
import { runExperiment } from "../site/fractals/experiments/runner.js";
import { validateExperimentRecipe, verifyExperimentReportIntegrity } from "../site/fractals/experiments/schema.js";
import { computeDeterministicResultHash } from "../site/fractals/experiments/provenance.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CLI = path.join(ROOT, "cli", "fractals-cli.mjs");
const FIXTURE = path.join(ROOT, "work", "fixtures", "exp01-reference-recipe.json");

let checks = 0;
function ok(cond, msg) {
  checks++;
  if (!cond) throw new Error("FAIL: " + msg);
}
function eq(a, b, msg) {
  checks++;
  if (a !== b) throw new Error("FAIL: " + msg + " (got " + JSON.stringify(a) + ", expected " + JSON.stringify(b) + ")");
}

// 1. Exact SL(2, Z[i]) generator & relator identities
const I = sl2Identity();
for (let i = 0; i < EXP01_GENERATORS.length; i++) {
  const d = sl2DetExact(EXP01_GENERATORS[i].m);
  ok(d[0] === 1n && d[1] === 0n, "generator " + EXP01_GENERATORS[i].name + " det == 1");
}
for (let i = 0; i < EXP01_RELATORS.length; i++) {
  ok(psl2EqualExact(evalWordExact(EXP01_RELATORS[i]), I), "relator " + i + " == +/-I");
}

// 2. B27: Full Cartesian pre-execution sweep & parameter validation (no silent clamping)
{
  const base = buildDefaultExp01Recipe();
  ok(validateExperimentRecipe(base).ok, "default EXP-01-001 recipe valid");

  const badLenLow = structuredClone(base);
  badLenLow.sweep[0].values = [2, 8];
  ok(!validateExperimentRecipe(badLenLow).ok, "B27: wordLength < 4 rejected");

  const badLenHigh = structuredClone(base);
  badLenHigh.sweep[0].values = [8, 99];
  ok(!validateExperimentRecipe(badLenHigh).ok, "B27: wordLength > 40 rejected");

  const badRel = structuredClone(base);
  badRel.sweep[1].values = [0, 1];
  ok(!validateExperimentRecipe(badRel).ok, "B27: relatorCount < 1 rejected");

  const badAxis = structuredClone(base);
  badAxis.sweep.push({ name: "bogusAxis", values: [1] });
  ok(!validateExperimentRecipe(badAxis).ok, "B27: unknown sweep axis rejected");

  const badTol = structuredClone(base);
  badTol.parameters.driftTol = 0.000123456;
  ok(!validateExperimentRecipe(badTol).ok, "B27: non-canonical driftTol rejected");

  // B36: Shared strict canonical-grid validator acceptance tests
  const b36Cases = [
    [0.000001, true, "canonical min endpoint 1e-6"],
    [0.0001, true, "canonical default 0.0001"],
    [0.001, true, "canonical 0.001"],
    [0.01, true, "canonical max endpoint 0.01"],
    [0.0010000000000001, false, "adjacent noncanonical 0.0010000000000001 rejected"],
    [0.0001 + 0.0002, false, "B24 sum 0.0001+0.0002 rejected"],
    [0.0000005, false, "off-grid below min rejected"],
    [0.0000015, false, "off-grid interior 7-decimal rejected"],
    [0.0100001, false, "off-grid above max rejected"],
    [-0, false, "negative zero rejected"],
    [Number.NaN, false, "NaN rejected"],
    [Number.POSITIVE_INFINITY, false, "Infinity rejected"],
  ];
  for (const [val, expected, label] of b36Cases) {
    eq(isCanonicalNumber(val, 0.000001, 0.01, 1e6), expected, "B36 isCanonicalNumber: " + label);
    const r = structuredClone(base);
    r.parameters.driftTol = val;
    eq(validateExperimentRecipe(r).ok, expected, "B36 EXP-01 recipe validation: " + label);
  }
  eq(isCanonicalNumber(0.1 + 0.2, 0, 1, 1e6), false, "B36 B24 counterexample 0.1+0.2 rejected");
  eq(isCanonicalNumber(0.3, 0, 1, 1e6), true, "B36 canonical 0.3 accepted");
  eq(isCanonicalNumber(0.0000015, 0.0000015, 0.01, 1e6), false, "B36 off-grid endpoint rejected");
}

// 3. Full run + repeatability + integrity
const recipe = JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
const report = await runExperiment(recipe);
eq(report.status, "PASS", "default EXP-01-001 report status PASS");
eq(report.completedSamples, 24, "24 samples (3x2x4)");
ok(report.summary.invariants.allExactDetOne, "allExactDetOne");
ok(report.summary.invariants.allExactPslEquiv, "allExactPslEquiv");
ok(report.summary.invariants.allExactMobiusEquiv, "allExactMobiusEquiv");
ok(!Object.hasOwn(report.summary.pooledDescriptive, "wilson95"), "no pooled wilson95");

const val = verifyExperimentReportIntegrity(report);
ok(val.ok, "validateReport PASS: " + JSON.stringify(val.errors));

const report2 = await runExperiment(recipe);
eq(report.recipeHash, report2.recipeHash, "deterministic recipeHash");
eq(report.resultHash, report2.resultHash, "deterministic resultHash");

// 4. B26 adversarial tests: (a) tampered scientific sample + rehashed summary/resultHash -> SAMPLE_INCONSISTENT; (b) forged sampleSeed
{
  const tampered = structuredClone(report);
  tampered.results[0].f64Disagrees = !tampered.results[0].f64Disagrees;
  tampered.summary = summarizeExp01(tampered.results, tampered.recipe);
  tampered.resultHash = computeDeterministicResultHash(tampered);
  const chk = verifyExperimentReportIntegrity(tampered);
  ok(!chk.ok, "B26(a): tampered sample with recomputed summary/resultHash rejected");
  ok(chk.errors.some((e) => e.code === "SAMPLE_INCONSISTENT"), "B26(a): reports SAMPLE_INCONSISTENT");

  const forgedSeed = structuredClone(report);
  const orig = forgedSeed.results[0].seed;
  forgedSeed.results[0].seed = (orig.startsWith("0") ? "1" : "0") + orig.slice(1);
  forgedSeed.summary = summarizeExp01(forgedSeed.results, forgedSeed.recipe);
  forgedSeed.resultHash = computeDeterministicResultHash(forgedSeed);
  const seedChk = verifyExperimentReportIntegrity(forgedSeed);
  ok(!seedChk.ok, "B26(b): forged sampleSeed with recomputed summary/resultHash rejected");
}

// 5. B33 NaN/Infinity injection + Refinement C fail-closed dimension mismatch
{
  const nanMat = [[[Number.NaN, 0], [0, 0]], [[0, 0], [1, 0]]];
  const rNan = evalWordFloat([0, 2], false, { initMatrix: nanMat });
  ok(rNan.nonFinite, "B33(a): injected NaN flags nonFinite");
  const dNan = evalFloatPairDiagnostics(rNan, evalWordFloat([0, 2], false), 0.25, 0.25, 0, 0, 0.0001, false);
  eq(dNan.executionStatus, "NONFINITE_VALUE", "B33(a): NaN propagates to NONFINITE_VALUE");
  eq(dNan.disagrees, true, "B33(a): NaN sets disagrees=true");

  const infMat = [[[Number.POSITIVE_INFINITY, 0], [0, 0]], [[0, 0], [1, 0]]];
  const rInf = evalWordFloat([0, 2], true, { initMatrix: infMat });
  ok(rInf.nonFinite, "B33(b): injected Infinity flags nonFinite");
  const dInf = evalFloatPairDiagnostics(rInf, evalWordFloat([0, 2], true), 0.25, 0.25, 0, 0, 0.0001, true);
  eq(dInf.executionStatus, "NONFINITE_VALUE", "B33(b): Infinity propagates to NONFINITE_VALUE");

  let dimErr = null;
  try { checkMatrix2x2Dim([[[1, 0]]]); } catch (e) { dimErr = e; }
  ok(dimErr && /DIMENSION_MISMATCH/.test(dimErr.message), "Refinement C: fail-closed dimension mismatch");
}

// 6. CLI run, validate, CSV/TeX export + Python independent cross-check
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "exp01-test-"));
try {
  const outJson = path.join(tmpDir, "report.json");
  const outCsv = path.join(tmpDir, "report.csv");
  const outTex = path.join(tmpDir, "report.tex");
  execFileSync("node", [CLI, "experiment", "run", "--recipe", FIXTURE, "--out", outJson], { stdio: "pipe" });
  execFileSync("node", [CLI, "experiment", "validate", outJson], { stdio: "pipe" });
  execFileSync("node", [CLI, "experiment", "export", outJson, "--format", "csv", "--out", outCsv], { stdio: "pipe" });
  execFileSync("node", [CLI, "experiment", "export", outJson, "--format", "tex", "--out", outTex], { stdio: "pipe" });
  const cliRep = JSON.parse(fs.readFileSync(outJson, "utf8"));
  eq(cliRep.recipeHash, report.recipeHash, "CLI recipeHash == in-process");
  eq(cliRep.resultHash, report.resultHash, "CLI resultHash == in-process");
  const csvText = fs.readFileSync(outCsv, "utf8");
  ok(csvText.includes("exactPslEquiv") && csvText.includes("\r\n"), "CSV export valid RFC 4180");
  const texText = fs.readFileSync(outTex, "utf8");
  ok(texText.includes("\\begin{tikzpicture}"), "LaTeX export valid");

  const pyOut = execFileSync("python3", [path.join(ROOT, "work", "test_exp01_cross_check.py")], { encoding: "utf8" });
  ok(pyOut.includes("PASS test_exp01_cross_check.py"), "Python cross-check passed: " + pyOut.trim());
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log("PASS test_exp01_kleinian.mjs (" + checks + " checks) recipeHash=" + report.recipeHash + " resultHash=" + report.resultHash);
