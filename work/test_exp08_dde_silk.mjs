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
  MG_HOPF_TAU_C,
  classifyLinearHopfStability,
  summarizeExp08,
  rateWilsonBlock,
  evaluateExp08Status,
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

// 1. B27 / B36 / B41 sweep & parameter validation
{
  const base = buildDefaultExp08Recipe();
  ok(validateExperimentRecipe(base).ok, "default EXP-08-001 recipe valid");

  const badTau = structuredClone(base);
  badTau.sweep[0].values = [0];
  ok(!validateExperimentRecipe(badTau).ok, "tau=0 rejected");

  const badDt = structuredClone(base);
  badDt.sweep[1].values = [5.0];
  ok(!validateExperimentRecipe(badDt).ok, "dt=5.0 rejected");

  // B41: dt > tau joint Cartesian sweep rejection
  const dtGtTau = structuredClone(base);
  dtGtTau.sweep = [
    { name: "tau", values: [1, 7] },
    { name: "dt", values: [0.5, 2.0] },
  ];
  const dtGtTauVal = validateExperimentRecipe(dtGtTau);
  ok(!dtGtTauVal.ok && dtGtTauVal.errors.some((e) => e.code === "INVALID_SWEEP_PAIR"),
    "dt > tau recipe rejected with INVALID_SWEEP_PAIR");

  // B41: unaligned terminal horizon grid rejected
  const unalignedDt = structuredClone(base);
  unalignedDt.sweep[1].values = [0.3];
  const unalignedVal = validateExperimentRecipe(unalignedDt);
  ok(!unalignedVal.ok && unalignedVal.errors.some((e) => e.code === "UNALIGNED_HORIZON_GRID"),
    "unaligned dt=0.3 rejected with UNALIGNED_HORIZON_GRID");

  const badOsc = structuredClone(base);
  badOsc.parameters.oscTol = 0;
  ok(!validateExperimentRecipe(badOsc).ok, "oscTol=0 rejected");

  const badAxis = structuredClone(base);
  badAxis.sweep = [{ name: "bogus", values: [1] }];
  ok(!validateExperimentRecipe(badAxis).ok, "unknown sweep axis rejected");
}

// 2. B33 / Refinement C / B41: fail-closed dimension checks + NaN/Infinity + dt = tau regression + constant equilibrium
{
  let threw = false;
  try { checkHistoryDim([1, 2], 5, "shortHist"); } catch (e) { threw = e.message.includes("EXP08_DIM_MISMATCH"); }
  ok(threw, "checkHistoryDim throws EXP08_DIM_MISMATCH");

  eq(integrateDde("rk4", 7, 0.5, 20, Number.NaN, 0.02).status, "NONFINITE_VALUE", "NaN injection propagates NONFINITE_VALUE");
  eq(integrateDde("euler", 7, 0.5, 20, Number.POSITIVE_INFINITY, 0.02).status, "NONFINITE_VALUE", "Infinity injection propagates NONFINITE_VALUE");
  eq(integrateDde("rk4", 1, 2.0, 80, 1.2, 0.02).status, "INVALID_STEP_DELAY", "direct integrateDde rejects dt > tau");

  // B41 mandatory regression: dt === tau must NOT read uninitialized buf[i0 + 1]
  const eqRk4 = integrateDde("rk4", 1, 1.0, 80.0, 1.2, 0.02);
  eq(eqRk4.status, "OK", "dt === tau RK4 succeeds without reading uninitialized buf[i0+1]");
  ok(Number.isFinite(eqRk4.tailAmp), "dt === tau RK4 tailAmp is finite");
  const eqEuler = integrateDde("euler", 1, 1.0, 80.0, 1.2, 0.02);
  eq(eqEuler.status, "OK", "dt === tau Euler succeeds");

  const dtEqTauRecipe = buildDefaultExp08Recipe();
  dtEqTauRecipe.sweep = [
    { name: "tau", values: [1] },
    { name: "dt", values: [1.0] },
  ];
  dtEqTauRecipe.replicates = 2;
  ok(validateExperimentRecipe(dtEqTauRecipe).ok, "dt === tau recipe accepted");
  const dtEqTauReport = await runExperiment(dtEqTauRecipe);
  eq(dtEqTauReport.status, "PASS", "dt === tau full experiment PASS");
  ok(dtEqTauReport.results.every((r) => r.rk4ExecutionStatus === "OK" && r.eulerExecutionStatus === "OK"),
    "dt === tau all rk4/euler samples OK");

  // B41 mandatory test: exact constant equilibrium initial history xInit = 1.0 on BOTH sides of tau_c
  for (const tau of [3, 5, 17]) {
    const rSub = integrateDde("rk4", tau, 0.25, 80.0, 1.0, 0.02);
    const eSub = integrateDde("euler", tau, 0.25, 80.0, 1.0, 0.02);
    eq(rSub.status, "OK", "constant equilibrium xInit=1.0 RK4 OK at tau=" + tau);
    eq(rSub.tailAmp, 0.0, "constant equilibrium xInit=1.0 RK4 stays exactly at x*=1 at tau=" + tau);
    eq(rSub.regime, "FIXED_POINT", "constant equilibrium xInit=1.0 RK4 stays FIXED_POINT at tau=" + tau);
    eq(eSub.status, "OK", "constant equilibrium xInit=1.0 Euler OK at tau=" + tau);
    eq(eSub.tailAmp, 0.0, "constant equilibrium xInit=1.0 Euler stays exactly at x*=1 at tau=" + tau);
  }
  eq(classifyLinearHopfStability(3), "LOCALLY_STABLE", "tau=3 < tau_c is LOCALLY_STABLE");
  eq(classifyLinearHopfStability(5), "NEAR_HOPF_THRESHOLD", "tau=5 is NEAR_HOPF_THRESHOLD");
  eq(classifyLinearHopfStability(17), "LOCALLY_UNSTABLE", "tau=17 > tau_c is LOCALLY_UNSTABLE");
  // Verify empirical Hopf disagreement does NOT cause evaluateExp08Status to FAIL
  const fakeSummary = { count: 1, invariants: { allEquilibriumVerified: true } };
  eq(evaluateExp08Status(fakeSummary).status, "PASS", "PASS depends on exact equilibrium, not empirical Hopf match");
}

// 3. Exact algebraic equilibrium check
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
  ok(fs.readFileSync(outCsv, "utf8").includes("linearHopfStability"), "CSV export valid");
  ok(fs.readFileSync(outTex, "utf8").includes("\\begin{tikzpicture}"), "LaTeX export valid");

  // B45: Analytical Hopf threshold MG_HOPF_TAU_C = arccos(-1/4) / sqrt(0.15) ~= 4.708196289360753
  eq(MG_HOPF_TAU_C, 4.708196289360753, "B45: MG_HOPF_TAU_C matches exact arccos(-1/4)/sqrt(0.15)");
  for (const s of report.results) {
    eq(typeof s.ampErrFallbackToAbs, "boolean", "B45: ampErrFallbackToAbs is boolean");
    eq(s.ampErrFallbackToAbs, !(s.refTailAmp !== null && s.refTailAmp > 1e-6), "B45: ampErrFallbackToAbs matches refTailAmp <= 1e-6");
  }

  const pyOut = execFileSync("python3", [path.join(ROOT, "work", "test_exp08_cross_check.py")], { encoding: "utf8" });
  ok(pyOut.includes("PASS test_exp08_cross_check.py"), "Python cross-check passed: " + pyOut.trim());
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log("PASS test_exp08_dde_silk.mjs (" + checks + " checks) recipeHash=" + report.recipeHash + " resultHash=" + report.resultHash);
