#!/usr/bin/env node
/* End-to-end test suite for EXP-10-001 (Fricke-Vogt Surface trace-map vs spectral approximants).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  buildDefaultExp10Recipe,
  checkTraceVecDim,
  checkTransferMatDim,
  qMake,
  exactFrickeInvariant,
  exactTraceStep,
  evalTraceMapF64,
  evalTraceMapF32,
  summarizeExp10,
  rateWilsonBlock,
} from "../site/fractals/experiments/entries/exp10_fricke_vogt.js";
import { runExperiment } from "../site/fractals/experiments/runner.js";
import { validateExperimentRecipe, verifyExperimentReportIntegrity } from "../site/fractals/experiments/schema.js";
import { computeDeterministicResultHash } from "../site/fractals/experiments/provenance.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CLI = path.join(ROOT, "cli", "fractals-cli.mjs");
const FIXTURE = path.join(ROOT, "work", "fixtures", "exp10-reference-recipe.json");

let checks = 0;
function ok(cond, msg) { checks++; if (!cond) throw new Error("FAIL: " + msg); }
function eq(a, b, msg) { checks++; if (a !== b) throw new Error("FAIL: " + msg + " (got " + JSON.stringify(a) + ", expected " + JSON.stringify(b) + ")"); }

// 1. B27 sweep & parameter validation
{
  const base = buildDefaultExp10Recipe();
  ok(validateExperimentRecipe(base).ok, "default EXP-10-001 recipe valid");

  const badLam = structuredClone(base);
  badLam.sweep[0].values = [0];
  ok(!validateExperimentRecipe(badLam).ok, "lambdaVal=0 rejected");

  const badSteps = structuredClone(base);
  badSteps.sweep[1].values = [1];
  ok(!validateExperimentRecipe(badSteps).ok, "escapeSteps=1 rejected");

  const badRad = structuredClone(base);
  badRad.parameters.escapeRadius = 1.0;
  ok(!validateExperimentRecipe(badRad).ok, "escapeRadius=1.0 rejected");

  const badAxis = structuredClone(base);
  badAxis.sweep = [{ name: "bogus", values: [1] }];
  ok(!validateExperimentRecipe(badAxis).ok, "unknown sweep axis rejected");
}

// 2. B33 / Refinement C: fail-closed dimension checks + NaN/Infinity injection
{
  let threwV = false;
  try { checkTraceVecDim([1, 2], "bad2"); } catch (e) { threwV = e.message.includes("EXP10_DIM_MISMATCH"); }
  ok(threwV, "checkTraceVecDim throws EXP10_DIM_MISMATCH");

  let threwM = false;
  try { checkTransferMatDim([1, 2, 3], "bad3"); } catch (e) { threwM = e.message.includes("EXP10_DIM_MISMATCH"); }
  ok(threwM, "checkTransferMatDim throws EXP10_DIM_MISMATCH");

  eq(evalTraceMapF64(Number.NaN, 1, 1, 4, 4.0, 3.0).status, "NONFINITE_VALUE", "NaN injection propagates NONFINITE_VALUE in F64");
  eq(evalTraceMapF32(1, Number.POSITIVE_INFINITY, 1, 4, 4.0, 3.0).status, "NONFINITE_VALUE", "Infinity injection propagates NONFINITE_VALUE in F32");
}

// 3. Exact Fricke-Vogt invariant conservation & negative control (sign mutation breaks I)
{
  const v0 = [qMake(1n, 2n), qMake(3n, 2n), qMake(-5n, 4n)];
  const i0 = exactFrickeInvariant(v0);
  const v1 = exactTraceStep(v0);
  const i1 = exactFrickeInvariant(v1);
  ok(i0[0] === i1[0] && i0[1] === i1[1], "exact Fricke-Vogt invariant conserved under T");
  // Mutated map z' = y*z + x breaks I(x,y,z)
  const vBad = [v0[1], v0[2], qMake(v0[1][0]*v0[2][0]*v0[0][1] + v0[0][0]*v0[1][1]*v0[2][1], v0[1][1]*v0[2][1]*v0[0][1])];
  const iBad = exactFrickeInvariant(vBad);
  ok(iBad[0] * i0[1] !== i0[0] * iBad[1], "sign-mutated trace map breaks Fricke-Vogt invariant");
}

// 4. Full deterministic reference run + integrity + B26 adversarial forging
const fixture = JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
const report = await runExperiment(fixture);
eq(report.status, "PASS", "reference EXP-10-001 PASS");
eq(report.completedSamples, 24, "24 samples computed");
ok(report.summary.invariants.allExactInvariantConserved, "all exact Fricke-Vogt invariants conserved");
ok(report.summary.invariants.allExactTransferTraceMatch, "all independent transfer-matrix traces match");
ok(verifyExperimentReportIntegrity(report).ok, "reference report integrity valid");

// Adversarial B26a: rehashed forged sample
{
  const forged = structuredClone(report);
  forged.results[0].f64InvariantDrift = 0.555;
  forged.summary = summarizeExp10(forged.results, forged.recipe);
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
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "exp10-"));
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
  ok(fs.readFileSync(outCsv, "utf8").includes("exactTransferTraceMatch"), "CSV export valid");
  ok(fs.readFileSync(outTex, "utf8").includes("\\begin{tikzpicture}"), "LaTeX export valid");

  // B43: rateWilsonBlock must fail closed on missing or non-boolean fields
  {
    let threwMissing = false;
    try { rateWilsonBlock([{ exactInPeriodic21Band: true }], "exactInSpectrum"); } catch (e) { threwMissing = e instanceof TypeError; }
    ok(threwMissing, "B43: rateWilsonBlock throws TypeError on stale/missing field exactInSpectrum");

    let threwNonBool = false;
    try { rateWilsonBlock([{ exactInPeriodic21Band: 1 }], "exactInPeriodic21Band"); } catch (e) { threwNonBool = e instanceof TypeError; }
    ok(threwNonBool, "B43: rateWilsonBlock throws TypeError on non-boolean metric value");

    // Verify summary publishes exactInPeriodic21Band (not stale exactInSpectrum)
    for (const cell of report.summary.stratified) {
      ok(Object.hasOwn(cell, "exactInPeriodic21Band"), "B43: stratified cell has exactInPeriodic21Band");
      ok(!Object.hasOwn(cell, "exactInSpectrum"), "B43: stale exactInSpectrum removed from stratified cell");
    }

    // Mixed in-band + out-of-band energy fixture at lambdaVal = 1
    const mixedRec = buildDefaultExp10Recipe();
    mixedRec.sweep = [
      { name: "lambdaVal", values: [1] },
      { name: "escapeSteps", values: [8] },
    ];
    mixedRec.replicates = 12;
    const mixedRep = await runExperiment(mixedRec);
    const mCell = mixedRep.summary.stratified[0];
    const mCount = mixedRep.results.filter((r) => r.exactInPeriodic21Band).length;
    ok(mCount > 0 && mCount < 12, "B43: mixed fixture has both in-band and out-of-band samples (count=" + mCount + "/12)");
    eq(mCell.exactInPeriodic21Band.count, mCount, "B43: exactInPeriodic21Band count matches exact sample count");
    ok(Math.abs(mCell.exactInPeriodic21Band.rate - mCount / 12) < 1e-15, "B43: exactInPeriodic21Band rate matches");
    ok(mCell.exactInPeriodic21Band.wilson95.low > 0 && mCell.exactInPeriodic21Band.wilson95.high < 1, "B43: non-degenerate Wilson 95% CI");
  }

  const pyOut = execFileSync("python3", [path.join(ROOT, "work", "test_exp10_cross_check.py")], { encoding: "utf8" });
  ok(pyOut.includes("PASS test_exp10_cross_check.py"), "Python cross-check passed: " + pyOut.trim());
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log("PASS test_exp10_fricke_vogt.mjs (" + checks + " checks) recipeHash=" + report.recipeHash + " resultHash=" + report.resultHash);
