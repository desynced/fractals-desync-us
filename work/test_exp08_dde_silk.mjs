#!/usr/bin/env node
/* End-to-end test suite for EXP-08-001 (Delay-Differential Silk Attractor bifurcation reproducibility).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  buildDefaultExp08Recipe,
  checkHistoryDim,
  mgRhs,
  integrateDde,
  summarizeExp08,
} from "../site/fractals/experiments/entries/exp08_dde_silk.js";
import { runExperiment } from "../site/fractals/experiments/runner.js";
import { validateExperimentRecipe, verifyExperimentReportIntegrity } from "../site/fractals/experiments/schema.js";
import { computeDeterministicResultHash } from "../site/fractals/experiments/provenance.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CLI = path.join(ROOT, "cli", "fractals-cli.mjs");
const FIXTURE = path.join(ROOT, "work", "fixtures", "exp08-reference-recipe.json");

let checks = 0;
function ok(cond, msg) { checks++; if (!cond) throw new Error("FAIL: " + msg); }
function eq(a, b, msg) { checks++; if (a !== b) throw new Error("FAIL: " + msg + " (got " + JSON.stringify(a) + ", expected " + JSON.stringify(b) + ")"); }

// 1. B27 sweep & parameter validation
{
  const base = buildDefaultExp08Recipe();
  ok(validateExperimentRecipe(base).ok, "default EXP-08-001 recipe valid");

  const badTau = structuredClone(base);
  badTau.sweep[0].values = [0];
  ok(!validateExperimentRecipe(badTau).ok, "tau=0 rejected");

  const badDt = structuredClone(base);
  badDt.sweep[1].values = [5.0];
  ok(!validateExperimentRecipe(badDt).ok, "dt=5.0 rejected");

  const badOsc = structuredClone(base);
  badOsc.parameters.oscTol = 0;
  ok(!validateExperimentRecipe(badOsc).ok, "oscTol=0 rejected");

  const badAxis = structuredClone(base);
  badAxis.sweep = [{ name: "bogus", values: [1] }];
  ok(!validateExperimentRecipe(badAxis).ok, "unknown sweep axis rejected");
}

// 2. B33 / Refinement C: fail-closed dimension checks + NaN/Infinity injection
{
  let threw = false;
  try { checkHistoryDim([1, 2], 5, "shortHist"); } catch (e) { threw = e.message.includes("EXP08_DIM_MISMATCH"); }
  ok(threw, "checkHistoryDim throws EXP08_DIM_MISMATCH");

  eq(integrateDde("rk4", 7, 0.5, 20, Number.NaN, 0.02).status, "NONFINITE_VALUE", "NaN injection propagates NONFINITE_VALUE");
  eq(integrateDde("euler", 7, 0.5, 20, Number.POSITIVE_INFINITY, 0.02).status, "NONFINITE_VALUE", "Infinity injection propagates NONFINITE_VALUE");
}

// 3. Exact algebraic equilibrium & linear Hopf check
{
  eq(mgRhs(1.0, 1.0), 0.0, "exact positive equilibrium x* = 1");
  ok(mgRhs(1.5, 1.5) !== 0.0, "non-equilibrium x = 1.5 has nonzero RHS");
}

// 4. Full deterministic reference run + integrity + B26 adversarial forging
const fixture = JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
const report = await runExperiment(fixture);
eq(report.status, "PASS", "reference EXP-08-001 PASS");
eq(report.completedSamples, 24, "24 samples computed");
ok(report.summary.invariants.allEquilibriumVerified, "all exact equilibrium checks passed");
ok(report.summary.invariants.allHopfConsistent, "all linear Hopf stability regimes consistent");
ok(verifyExperimentReportIntegrity(report).ok, "reference report integrity valid");

// Adversarial B26a: rehashed forged sample
{
  const forged = structuredClone(report);
  forged.results[0].rk4TailAmp = 0.777;
  forged.summary = summarizeExp08(forged.results, forged.recipe);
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
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "exp08-"));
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
  ok(fs.readFileSync(outCsv, "utf8").includes("exactLinearHopfConsistent"), "CSV export valid");
  ok(fs.readFileSync(outTex, "utf8").includes("\\begin{tikzpicture}"), "LaTeX export valid");

  const pyOut = execFileSync("python3", [path.join(ROOT, "work", "test_exp08_cross_check.py")], { encoding: "utf8" });
  ok(pyOut.includes("PASS test_exp08_cross_check.py"), "Python cross-check passed: " + pyOut.trim());
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log("PASS test_exp08_dde_silk.mjs (" + checks + " checks) recipeHash=" + report.recipeHash + " resultHash=" + report.resultHash);
