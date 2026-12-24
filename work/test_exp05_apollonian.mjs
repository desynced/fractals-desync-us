#!/usr/bin/env node
/* End-to-end test suite for EXP-05-001 (Apollonian Tunnel 3D Soddy-Gossett drift).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  buildDefaultExp05Recipe,
  checkPackingDim,
  checkSphereCenterDim,
  exactSoddyResidual,
  exactFlipBend,
  buildInitialPackingF64,
  invertSphereStepF64,
  invertSphereStepF32,
  measurePackingErrors,
  summarizeExp05,
} from "../site/fractals/experiments/entries/exp05_apollonian.js";
import { runExperiment } from "../site/fractals/experiments/runner.js";
import { validateExperimentRecipe, verifyExperimentReportIntegrity } from "../site/fractals/experiments/schema.js";
import { computeDeterministicResultHash } from "../site/fractals/experiments/provenance.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CLI = path.join(ROOT, "cli", "fractals-cli.mjs");
const FIXTURE = path.join(ROOT, "work", "fixtures", "exp05-reference-recipe.json");

let checks = 0;
function ok(cond, msg) { checks++; if (!cond) throw new Error("FAIL: " + msg); }
function eq(a, b, msg) { checks++; if (a !== b) throw new Error("FAIL: " + msg + " (got " + JSON.stringify(a) + ", expected " + JSON.stringify(b) + ")"); }

// 1. B27 sweep & parameter validation
{
  const base = buildDefaultExp05Recipe();
  ok(validateExperimentRecipe(base).ok, "default EXP-05-001 recipe valid");

  const badPack = structuredClone(base);
  badPack.sweep[0].values = ["soddy", "bogus"];
  ok(!validateExperimentRecipe(badPack).ok, "unknown packing rejected");

  const badDepth = structuredClone(base);
  badDepth.sweep[1].values = [0];
  ok(!validateExperimentRecipe(badDepth).ok, "depth=0 rejected");

  const badDepthHi = structuredClone(base);
  badDepthHi.sweep[1].values = [25];
  ok(!validateExperimentRecipe(badDepthHi).ok, "depth=25 rejected");

  const badTol = structuredClone(base);
  badTol.parameters.tol = 0;
  ok(!validateExperimentRecipe(badTol).ok, "tol=0 rejected");

  const unknownAxis = structuredClone(base);
  unknownAxis.sweep = [{ name: "unknownAxis", values: [1] }];
  ok(!validateExperimentRecipe(unknownAxis).ok, "unknown sweep axis rejected");
}

// 2. B33 / Refinement C: fail-closed dimension checks + NaN/Infinity injection
{
  let threw = false;
  try { checkPackingDim([1, 2, 3, 4], "bad4"); } catch (e) { threw = e.message.includes("EXP05_DIM_MISMATCH"); }
  ok(threw, "checkPackingDim throws EXP05_DIM_MISMATCH on length 4");

  let threwC = false;
  try { checkSphereCenterDim([0, 0], "bad2"); } catch (e) { threwC = e.message.includes("EXP05_DIM_MISMATCH"); }
  ok(threwC, "checkSphereCenterDim throws EXP05_DIM_MISMATCH on length 2");

  const init = buildInitialPackingF64([-1, 3, 2, 2, 3]);
  ok(init.ok, "initial soddy packing ok");
  const cBad = init.c.map((p) => p.slice());
  cBad[0][0] = Number.NaN;
  const stepNan = invertSphereStepF64(cBad, init.r.slice(), 1);
  eq(stepNan.status, "NONFINITE", "NaN injection propagates NONFINITE_VALUE in F64");

  const cInf = init.c.map((p) => p.slice());
  cInf[2][1] = Number.POSITIVE_INFINITY;
  const stepInf = invertSphereStepF32(cInf, init.r.slice(), 0);
  eq(stepInf.status, "NONFINITE", "Infinity injection propagates NONFINITE_VALUE in F32");
}

// 3. Exact Soddy-Gossett algebra & negative control (wrong 2D Descartes mutation fails)
{
  const root = [-1n, 3n, 2n, 2n, 3n];
  eq(exactSoddyResidual(root), 0n, "soddy root satisfies 3D Soddy-Gossett exactly");
  const flipped = exactFlipBend(root, 0);
  eq(exactSoddyResidual(flipped), 0n, "flipped 5-tuple satisfies 3D Soddy-Gossett exactly");
  // Wrong 2D Descartes flip b_k' = 2*(sum other) - b_k must violate 3D Soddy-Gossett
  const bad2d = root.slice();
  bad2d[0] = 2n * (root[1] + root[2] + root[3] + root[4]) - root[0];
  ok(exactSoddyResidual(bad2d) !== 0n, "wrong 2D Descartes mutation breaks 3D Soddy-Gossett");
}

// 4. Full deterministic reference run + integrity + B26 adversarial forging
const fixture = JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
const report = await runExperiment(fixture);
eq(report.status, "PASS", "reference EXP-05-001 PASS");
eq(report.completedSamples, 24, "24 samples computed");
ok(report.summary.invariants.allExactSoddyZero, "all exact Soddy-Gossett residuals zero");
ok(report.summary.invariants.allExactInvolution, "all exact involutions verified");
ok(verifyExperimentReportIntegrity(report).ok, "reference report integrity valid");

// Adversarial B26a: rehashed self-consistent forged sample
{
  const forged = structuredClone(report);
  forged.results[0].f64CurvatureRelErr = 0.12345;
  forged.summary = summarizeExp05(forged.results, forged.recipe);
  forged.resultHash = computeDeterministicResultHash(forged);
  const v = verifyExperimentReportIntegrity(forged);
  ok(!v.ok && v.errors.some((e) => e.code === "SAMPLE_INCONSISTENT"), "rehashed forged sample rejected with SAMPLE_INCONSISTENT");
}

// Adversarial B26b: forged sampleSeed
{
  const forgedSeed = structuredClone(report);
  forgedSeed.results[0].seed = "0000000000000000";
  forgedSeed.resultHash = computeDeterministicResultHash(forgedSeed);
  const v = verifyExperimentReportIntegrity(forgedSeed);
  ok(!v.ok, "forged sampleSeed rejected");
}

// 5. CLI run, validate, export, and Python cross-check
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "exp05-"));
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
  const csvText = fs.readFileSync(outCsv, "utf8");
  ok(csvText.includes("exactSoddyResidualZero") && csvText.includes("\r\n"), "CSV export valid");
  const texText = fs.readFileSync(outTex, "utf8");
  ok(texText.includes("\\begin{tikzpicture}"), "LaTeX export valid");

  const pyOut = execFileSync("python3", [path.join(ROOT, "work", "test_exp05_cross_check.py")], { encoding: "utf8" });
  ok(pyOut.includes("PASS test_exp05_cross_check.py"), "Python cross-check passed: " + pyOut.trim());
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log("PASS test_exp05_apollonian.mjs (" + checks + " checks) recipeHash=" + report.recipeHash + " resultHash=" + report.resultHash);
