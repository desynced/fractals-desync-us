#!/usr/bin/env node
/* End-to-end test suite for EXP-06-001 (Hyperbolic H3 Modular Honeycomb PSL(2, Z[i])).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  buildDefaultExp06Recipe,
  checkMat2Dim,
  checkH3PointDim,
  exactMatMul,
  exactMatDet,
  exactIsPslIdentity,
  exactInPicardDomain,
  applyGenH3F64,
  applyGenH3F32,
  summarizeExp06,
} from "../site/fractals/experiments/entries/exp06_picard_h3.js";
import { runExperiment } from "../site/fractals/experiments/runner.js";
import { validateExperimentRecipe, verifyExperimentReportIntegrity } from "../site/fractals/experiments/schema.js";
import { computeDeterministicResultHash } from "../site/fractals/experiments/provenance.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CLI = path.join(ROOT, "cli", "fractals-cli.mjs");
const FIXTURE = path.join(ROOT, "work", "fixtures", "exp06-reference-recipe.json");

let checks = 0;
function ok(cond, msg) { checks++; if (!cond) throw new Error("FAIL: " + msg); }
function eq(a, b, msg) { checks++; if (a !== b) throw new Error("FAIL: " + msg + " (got " + JSON.stringify(a) + ", expected " + JSON.stringify(b) + ")"); }

// 1. B27 sweep & parameter validation
{
  const base = buildDefaultExp06Recipe();
  ok(validateExperimentRecipe(base).ok, "default EXP-06-001 recipe valid");

  const badReg = structuredClone(base);
  badReg.sweep[0].values = ["interior", "cusp_invalid"];
  ok(!validateExperimentRecipe(badReg).ok, "unknown region rejected");

  const badLen = structuredClone(base);
  badLen.sweep[1].values = [0];
  ok(!validateExperimentRecipe(badLen).ok, "wordLen=0 rejected");

  const badTol = structuredClone(base);
  badTol.parameters.driftTol = -1;
  ok(!validateExperimentRecipe(badTol).ok, "negative driftTol rejected");

  const badAxis = structuredClone(base);
  badAxis.sweep = [{ name: "bogus", values: [1] }];
  ok(!validateExperimentRecipe(badAxis).ok, "unknown sweep axis rejected");
}

// 2. B33 / Refinement C: fail-closed dimension checks + NaN/Infinity injection
{
  let threwM = false;
  try { checkMat2Dim([1, 2, 3], "bad3"); } catch (e) { threwM = e.message.includes("EXP06_DIM_MISMATCH"); }
  ok(threwM, "checkMat2Dim throws EXP06_DIM_MISMATCH");

  let threwP = false;
  try { checkH3PointDim([0, 0], "bad2"); } catch (e) { threwP = e.message.includes("EXP06_DIM_MISMATCH"); }
  ok(threwP, "checkH3PointDim throws EXP06_DIM_MISMATCH");

  const S = [[0, 0], [-1, 0], [1, 0], [0, 0]];
  eq(applyGenH3F64(S, [Number.NaN, 0, 1]).status, "NONFINITE_VALUE", "NaN injection propagates NONFINITE_VALUE in F64");
  eq(applyGenH3F32(S, [0, Number.POSITIVE_INFINITY, 1]).status, "NONFINITE_VALUE", "Infinity injection propagates NONFINITE_VALUE in F32");
}

// 3. Exact PSL(2, Z[i]) relator + negative control (wrong sign breaks det=1)
{
  const S = [[0n, 0n], [-1n, 0n], [1n, 0n], [0n, 0n]];
  const T1 = [[1n, 0n], [1n, 0n], [0n, 0n], [1n, 0n]];
  const ST = exactMatMul(S, T1);
  const ST3 = exactMatMul(ST, exactMatMul(ST, ST));
  ok(exactIsPslIdentity(ST3), "(S*T1)^3 is +-I in SL(2, Z[i])");
  const badS = [[0n, 0n], [1n, 0n], [1n, 0n], [0n, 0n]]; // det = -1
  const badDet = exactMatDet(badS);
  ok(badDet[0] !== 1n || badDet[1] !== 0n, "sign-mutated S breaks det=1");
  ok(exactInPicardDomain(500000n, 0n, 1000000n, 1000000n), "exact boundary point |x|=1/2 inside F");
  ok(!exactInPicardDomain(500001n, 0n, 1000000n, 1000000n), "exact rational |x| > 1/2 outside F");
}

// 4. Full deterministic reference run + integrity + B26 adversarial forging
const fixture = JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
const report = await runExperiment(fixture);
eq(report.status, "PASS", "reference EXP-06-001 PASS");
eq(report.completedSamples, 24, "24 samples computed");
ok(report.summary.invariants.allExactDetOne, "all exact determinants == 1");
ok(report.summary.invariants.allExactRelatorIdentity, "all exact relators == +-I");
ok(report.summary.invariants.allExactRoundTripMatch, "all exact rational round trips match");
ok(verifyExperimentReportIntegrity(report).ok, "reference report integrity valid");

// Adversarial B26a: rehashed forged sample
{
  const forged = structuredClone(report);
  forged.results[0].f64PointDrift = 0.999;
  forged.summary = summarizeExp06(forged.results, forged.recipe);
  forged.resultHash = computeDeterministicResultHash(forged);
  const v = verifyExperimentReportIntegrity(forged);
  ok(!v.ok && v.errors.some((e) => e.code === "SAMPLE_INCONSISTENT"), "rehashed forged sample rejected");
}

// Adversarial B26b: forged sampleSeed
{
  const forgedSeed = structuredClone(report);
  forgedSeed.results[0].seed = "0000000000000000";
  forgedSeed.resultHash = computeDeterministicResultHash(forgedSeed);
  ok(!verifyExperimentReportIntegrity(forgedSeed).ok, "forged sampleSeed rejected");
}

// 5. CLI run, validate, export, and Python cross-check
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "exp06-"));
try {
  const outJson = path.join(tmpDir, "report.json");
  const outCsv = path.join(tmpDir, "report.csv");
  const outTex = path.join(tmpDir, "report.tex");
  execFileSync("node", [CLI, "experiment", "run", "--recipe", FIXTURE, "--out", outJson], { cwd: ROOT });
  const cliReport = JSON.parse(fs.readFileSync(outJson, "utf8"));
  eq(cliReport.resultHash, report.resultHash, "CLI resultHash matches in-process runExperiment");
  execFileSync("node", [CLI, "experiment", "validate", outJson], { cwd: ROOT });
  execFileSync("node", [CLI, "experiment", "export", outJson, "--format", "csv", "--out", outCsv], { cwd: ROOT });
  execFileSync("node", [CLI, "experiment", "export", outJson, "--format", "tex", "--out", outTex], { cwd: ROOT });
  ok(fs.readFileSync(outCsv, "utf8").includes("exactRelatorIdentity"), "CSV export valid");
  ok(fs.readFileSync(outTex, "utf8").includes("\\begin{tikzpicture}"), "LaTeX export valid");

  const pyOut = execFileSync("python3", [path.join(ROOT, "work", "test_exp06_cross_check.py")], { encoding: "utf8" });
  ok(pyOut.includes("PASS test_exp06_cross_check.py"), "Python cross-check passed: " + pyOut.trim());
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log("PASS test_exp06_picard_h3.mjs (" + checks + " checks) recipeHash=" + report.recipeHash + " resultHash=" + report.resultHash);
