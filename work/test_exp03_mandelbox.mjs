#!/usr/bin/env node
/* End-to-end test suite for EXP-03-001 (Mandelbox DE reliability atlas).
 * Covers B26, B27, B33, B36 (shared canonical grid), and B37 (explicit RayStatus
 * taxonomy, origin classification, dual-resolution h & h/2 UNRESOLVED detection,
 * STEP_BUDGET_EXHAUSTED, and all-miss validity).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  EXP03_RAY_STATUS_CODES,
  buildDefaultExp03Recipe,
  checkVec3Dim,
  mandelboxEvalF64,
  mandelboxEvalF32,
  raySubdivisionReference,
  sphereTraceRay,
  summarizeExp03,
  evaluateExp03Status,
} from "../site/fractals/experiments/entries/exp03_mandelbox.js";
import { isCanonicalNumber } from "../site/fractals/experiments/canonical_grid.js";
import { runExperiment } from "../site/fractals/experiments/runner.js";
import { validateExperimentRecipe, verifyExperimentReportIntegrity } from "../site/fractals/experiments/schema.js";
import { computeDeterministicResultHash } from "../site/fractals/experiments/provenance.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CLI = path.join(ROOT, "cli", "fractals-cli.mjs");
const FIXTURE = path.join(ROOT, "work", "fixtures", "exp03-reference-recipe.json");

let checks = 0;
function ok(cond, msg) { checks++; if (!cond) throw new Error("FAIL: " + msg); }
function eq(a, b, msg) { checks++; if (a !== b) throw new Error("FAIL: " + msg + " (got " + JSON.stringify(a) + ", expected " + JSON.stringify(b) + ")"); }

// 1. B27 + B36 sweep & strict canonical-grid parameter validation
{
  const base = buildDefaultExp03Recipe();
  ok(validateExperimentRecipe(base).ok, "default EXP-03-001 recipe valid");

  const badScale = structuredClone(base);
  badScale.sweep[0].values = [-2.0, 0.5];
  ok(!validateExperimentRecipe(badScale).ok, "B27: invalid scale rejected");

  const badFudge = structuredClone(base);
  badFudge.sweep[1].values = [0.5, 1.5];
  ok(!validateExperimentRecipe(badFudge).ok, "B27: fudge > 1.0 rejected");

  const badFudgeNonCanon = structuredClone(base);
  badFudgeNonCanon.sweep[1].values = [0.5, 0.5000000000000001];
  ok(!validateExperimentRecipe(badFudgeNonCanon).ok, "B36: non-canonical fudge rejected");

  const badAxis = structuredClone(base);
  badAxis.sweep.push({ name: "bogus", values: [1] });
  ok(!validateExperimentRecipe(badAxis).ok, "B27: unknown sweep axis rejected");

  for (const [val, expected] of [
    [0.0001, true],
    [0.02, true],
    [0.1, true],
    [0.0010000000000001, false],
    [0.0001 + 0.0002, false],
    [0.000123456, false],
    [-0, false],
  ]) {
    eq(isCanonicalNumber(val, 0.0001, 0.1, 1e6), expected, "B36 hitTol canonical=" + val);
    const r = structuredClone(base);
    r.parameters.hitTol = val;
    eq(validateExperimentRecipe(r).ok, expected, "B36 recipe hitTol=" + val);
  }
}

// 2. Full run + repeatability + integrity + B37 RayStatus taxonomy
const recipe = JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
const report = await runExperiment(recipe);
eq(report.status, "PASS", "default EXP-03-001 report PASS");
eq(report.completedSamples, 24, "24 samples (3x2x4)");
ok(report.summary.invariants.allF64Finite, "allF64Finite");
ok(!Object.hasOwn(report.summary.invariants, "anyRefHit"), "B37: anyRefHit removed from invariants");
ok(report.summary.referenceMethod.includes("refined Float64 finite-iteration ray comparison"), "B37: honest referenceMethod label");
ok(!Object.hasOwn(report.summary.pooledDescriptive, "wilson95"), "no pooled wilson95");
for (const s of report.results) {
  ok(EXP03_RAY_STATUS_CODES.includes(s.refRayStatus), "B37: valid refRayStatus");
  ok(EXP03_RAY_STATUS_CODES.includes(s.rawMarchRayStatus), "B37: valid rawMarchRayStatus");
  ok(EXP03_RAY_STATUS_CODES.includes(s.fudgeMarchRayStatus), "B37: valid fudgeMarchRayStatus");
  ok(EXP03_RAY_STATUS_CODES.includes(s.f32MarchRayStatus), "B37: valid f32MarchRayStatus");
}

const val = verifyExperimentReportIntegrity(report);
ok(val.ok, "validateReport PASS: " + JSON.stringify(val.errors));

const report2 = await runExperiment(recipe);
eq(report.recipeHash, report2.recipeHash, "deterministic recipeHash");
eq(report.resultHash, report2.resultHash, "deterministic resultHash");

// 3. B37 fixtures: origin classification, exhausted step budget, thin-intersection UNRESOLVED, all-miss validity
{
  // Origin inside Mandelbox at [0, 0, 0]
  const origInside = raySubdivisionReference([0, 0, 0], [1, 0, 0], -2.0, 24);
  eq(origInside.rayStatus, "HIT", "B37: ray origin inside Mandelbox classified as HIT");
  eq(origInside.dist, 0.0, "B37: ray origin inside has dist=0.0");

  // Origin far away aimed outward -> NO_HIT_DETECTED
  const farMiss = raySubdivisionReference([8, 8, 8], [1, 0, 0], -2.0, 24);
  eq(farMiss.rayStatus, "NO_HIT_DETECTED", "B37: outward ray classified as NO_HIT_DETECTED");

  // Exhausted step budget: tiny fudge 0.005 with 80 steps cannot reach surface or RAY_MAX_T
  const exhausted = sphereTraceRay([4.5, 0, 0], [-1, 0, 0], -2.0, 16, 0.005, false, 80);
  eq(exhausted.rayStatus, "STEP_BUDGET_EXHAUSTED", "B37: 80-step limit classified as STEP_BUDGET_EXHAUSTED");
  eq(exhausted.status, "STEP_BUDGET_EXHAUSTED", "B37: exhausted step budget status != OK");

  // Thin-intersection fixture: coarse scanSteps=3 (dt=3.0) steps over Mandelbox at origin (t=3 and t=6 outside),
  // while fine scanSteps=6 (dt=1.5) lands inside at t=4.5 -> UNRESOLVED!
  const thin = raySubdivisionReference([4.5, 1.5, 0], [-1, 0, 0], -2.0, 24, 9);
  eq(thin.rayStatus, "UNRESOLVED", "B37: thin intersection missed at h and hit at h/2 marked UNRESOLVED");
  eq(thin.resolutionDisagrees, true, "B37: resolutionDisagrees=true on thin intersection");
  eq(thin.coarseRayStatus, "NO_HIT_DETECTED", "B37: coarse pass missed thin feature");
  eq(thin.fineRayStatus, "HIT", "B37: fine pass detected thin feature");

  // All-miss experiment is scientifically valid (no anyRefHit failure)
  const allMissSamples = report.results.map((s) => Object.assign({}, s, {
    refRayStatus: "NO_HIT_DETECTED",
    refResolutionDisagrees: false,
    refHit: false,
    refDist: null,
    pointDeOvershoot: null,
    rawMarchRayStatus: "NO_HIT_DETECTED",
    fudgeMarchRayStatus: "NO_HIT_DETECTED",
    f32MarchRayStatus: "NO_HIT_DETECTED",
    rawMarchDisagrees: false,
    fudgeMarchDisagrees: false,
    f32MarchDisagrees: false,
  }));
  const allMissSummary = summarizeExp03(allMissSamples, report.recipe);
  eq(allMissSummary.pooledDescriptive.refHitCount, 0, "B37: all-miss summary has refHitCount=0");
  eq(allMissSummary.pooledDescriptive.pointDeProbeCount, 0, "Gate-A F04: all-miss summary has pointDeProbeCount=0");
  eq(allMissSummary.stratified[0].pointDeOvershoot.probeCount, 0, "Gate-A F04: unrun probe has probeCount=0");
  eq(allMissSummary.stratified[0].pointDeOvershoot.rate, null, "Gate-A F04: unrun probe rate is null");
  eq(allMissSummary.stratified[0].pointDeOvershoot.wilson95.low, null, "Gate-A F04: unrun probe CI low is null");
  eq(allMissSummary.stratified[0].pointDeOvershoot.estimateAvailable, false, "Gate-A F04: unrun probe estimateAvailable=false");
  eq(evaluateExp03Status(allMissSummary).status, "PASS", "B37: all-miss experiment evaluates to PASS");

  // Gate-A F04: Hand-constructed ray fixtures covering all 5 RayStatus values
  const baseRow = Object.assign({}, report.results[0], {
    scale: -2.0, fudge: 0.5, f64ExecutionStatus: "OK", f32ExecutionStatus: "OK",
    rawMarchError: null, fudgeMarchError: null, f32MarchError: null,
  });
  const mixedStatusRows = [
    // 1. Resolved HIT, raw agrees (false), fudge disagrees (true), f32 agrees (false), probe overshoot true
    Object.assign({}, baseRow, {
      refRayStatus: "HIT", refResolutionDisagrees: false, refHit: true, refDist: 2.0, pointDeOvershoot: true,
      rawMarchRayStatus: "HIT", fudgeMarchRayStatus: "HIT", f32MarchRayStatus: "HIT",
      rawMarchDisagrees: false, fudgeMarchDisagrees: true, f32MarchDisagrees: false,
    }),
    // 2. Resolved NO_HIT_DETECTED, raw agrees (false), fudge STEP_BUDGET_EXHAUSTED (null), f32 NONFINITE (null), no probe (null)
    Object.assign({}, baseRow, {
      refRayStatus: "NO_HIT_DETECTED", refResolutionDisagrees: false, refHit: false, refDist: null, pointDeOvershoot: null,
      rawMarchRayStatus: "NO_HIT_DETECTED", fudgeMarchRayStatus: "STEP_BUDGET_EXHAUSTED", f32MarchRayStatus: "NONFINITE",
      rawMarchDisagrees: false, fudgeMarchDisagrees: null, f32MarchDisagrees: null,
    }),
    // 3. UNRESOLVED dual-resolution reference -> all methods emit null (NEVER true)
    Object.assign({}, baseRow, {
      refRayStatus: "UNRESOLVED", refResolutionDisagrees: true, refHit: false, refDist: null, pointDeOvershoot: null,
      rawMarchRayStatus: "HIT", fudgeMarchRayStatus: "NO_HIT_DETECTED", f32MarchRayStatus: "HIT",
      rawMarchDisagrees: null, fudgeMarchDisagrees: null, f32MarchDisagrees: null,
    }),
    // 4. NONFINITE reference -> all methods emit null
    Object.assign({}, baseRow, {
      refRayStatus: "NONFINITE", refResolutionDisagrees: false, refHit: false, refDist: null, pointDeOvershoot: null,
      rawMarchRayStatus: "NONFINITE", fudgeMarchRayStatus: "HIT", f32MarchRayStatus: "NO_HIT_DETECTED",
      rawMarchDisagrees: null, fudgeMarchDisagrees: null, f32MarchDisagrees: null,
    }),
    // 5. Resolved HIT, raw STEP_BUDGET_EXHAUSTED (null), fudge agrees (false), f32 disagrees (true), probe overshoot false
    Object.assign({}, baseRow, {
      refRayStatus: "HIT", refResolutionDisagrees: false, refHit: true, refDist: 1.5, pointDeOvershoot: false,
      rawMarchRayStatus: "STEP_BUDGET_EXHAUSTED", fudgeMarchRayStatus: "HIT", f32MarchRayStatus: "HIT",
      rawMarchDisagrees: null, fudgeMarchDisagrees: false, f32MarchDisagrees: true,
    }),
  ];
  const mixedSum = summarizeExp03(mixedStatusRows, report.recipe);
  const mc = mixedSum.stratified[0];
  eq(mc.pointDeOvershoot.probeCount, 2, "Gate-A F04: exact probeCount=2");
  eq(mc.pointDeOvershoot.excludedCount, 3, "Gate-A F04: exact probe excludedCount=3");
  eq(mc.pointDeOvershoot.count, 1, "Gate-A F04: exact pointDeOvershoot count=1");
  eq(mc.pointDeOvershoot.rate, 0.5, "Gate-A F04: exact pointDeOvershoot rate=1/2");
  eq(mc.rawMarchDisagrees.referenceUnresolved, 2, "Gate-A F04: raw referenceUnresolved=2");
  eq(mc.rawMarchDisagrees.methodFailed, 1, "Gate-A F04: raw methodFailed=1");
  eq(mc.rawMarchDisagrees.eligibleComparison, 2, "Gate-A F04: raw eligibleComparison=2");
  eq(mc.rawMarchDisagrees.disagreementAmongEligible, 0, "Gate-A F04: raw disagreementAmongEligible=0");
  eq(mc.rawMarchDisagrees.rate, 0, "Gate-A F04: raw rate=0/2");
  eq(mc.fudgeMarchDisagrees.referenceUnresolved, 2, "Gate-A F04: fudge referenceUnresolved=2");
  eq(mc.fudgeMarchDisagrees.methodFailed, 1, "Gate-A F04: fudge methodFailed=1");
  eq(mc.fudgeMarchDisagrees.eligibleComparison, 2, "Gate-A F04: fudge eligibleComparison=2");
  eq(mc.fudgeMarchDisagrees.disagreementAmongEligible, 1, "Gate-A F04: fudge disagreementAmongEligible=1");
  eq(mc.fudgeMarchDisagrees.rate, 0.5, "Gate-A F04: fudge rate=1/2");
  eq(mc.f32MarchDisagrees.referenceUnresolved, 2, "Gate-A F04: f32 referenceUnresolved=2");
  eq(mc.f32MarchDisagrees.methodFailed, 1, "Gate-A F04: f32 methodFailed=1");
  eq(mc.f32MarchDisagrees.eligibleComparison, 2, "Gate-A F04: f32 eligibleComparison=2");
  eq(mc.f32MarchDisagrees.disagreementAmongEligible, 1, "Gate-A F04: f32 disagreementAmongEligible=1");
  // Paired common eligible subset for raw vs fudge: only row 1 has both boolean
  eq(mc.pairedDiscordance.rawDeVsFudgeDe.eligibleCount, 1, "Gate-A F04: paired common eligibleCount=1");
  eq(mc.pairedDiscordance.rawDeVsFudgeDe.excludedCount, 4, "Gate-A F04: paired excludedCount=4");
  eq(mc.pairedDiscordance.rawDeVsFudgeDe.excludedRefUnresolved, 2, "Gate-A F04: paired excludedRefUnresolved=2");
  eq(mc.pairedDiscordance.rawDeVsFudgeDe.excludedMethodFailed, 2, "Gate-A F04: paired excludedMethodFailed=2");

  // 0-eligible-ray cell -> unavailable estimate (null rate & CI)
  const zeroEligSum = summarizeExp03([mixedStatusRows[2], mixedStatusRows[3]], report.recipe);
  const zc = zeroEligSum.stratified[0];
  eq(zc.rawMarchDisagrees.eligibleComparison, 0, "Gate-A F04: 0-eligible cell has eligibleComparison=0");
  eq(zc.rawMarchDisagrees.rate, null, "Gate-A F04: 0-eligible cell rate=null");
  eq(zc.rawMarchDisagrees.wilson95.low, null, "Gate-A F04: 0-eligible cell CI low=null");
  eq(zc.rawMarchDisagrees.wilson95.high, null, "Gate-A F04: 0-eligible cell CI high=null");
  eq(zc.rawMarchDisagrees.estimateAvailable, false, "Gate-A F04: 0-eligible cell estimateAvailable=false");
  eq(zc.pairedDiscordance.rawDeVsFudgeDe.eligibleCount, 0, "Gate-A F04: 0-eligible paired eligibleCount=0");
  eq(zc.pairedDiscordance.rawDeVsFudgeDe.pairedRateDiff, null, "Gate-A F04: 0-eligible pairedRateDiff=null");
}

// 4. B26 adversarial tests: tampered sample -> SAMPLE_INCONSISTENT; forged sampleSeed
{
  const tampered = structuredClone(report);
  const tIdx = tampered.results.findIndex((r) => typeof r.rawMarchDisagrees === "boolean");
  tampered.results[tIdx >= 0 ? tIdx : 0].rawMarchDisagrees = !tampered.results[tIdx >= 0 ? tIdx : 0].rawMarchDisagrees;
  tampered.summary = summarizeExp03(tampered.results, tampered.recipe);
  tampered.resultHash = computeDeterministicResultHash(tampered);
  const chk = verifyExperimentReportIntegrity(tampered);
  ok(!chk.ok, "B26(a): tampered sample rejected");
  ok(chk.errors.some((e) => e.code === "SAMPLE_INCONSISTENT"), "B26(a): SAMPLE_INCONSISTENT");

  const forgedSeed = structuredClone(report);
  const orig = forgedSeed.results[0].seed;
  forgedSeed.results[0].seed = (orig.startsWith("0") ? "1" : "0") + orig.slice(1);
  forgedSeed.summary = summarizeExp03(forgedSeed.results, forgedSeed.recipe);
  forgedSeed.resultHash = computeDeterministicResultHash(forgedSeed);
  const seedChk = verifyExperimentReportIntegrity(forgedSeed);
  ok(!seedChk.ok, "B26(b): forged sampleSeed rejected");

  // Gate-A F03: Missing required row field pointDeOvershoot returns structured error (no uncaught TypeError)
  const missingField = structuredClone(report);
  delete missingField.results[0].pointDeOvershoot;
  missingField.resultHash = computeDeterministicResultHash(missingField);
  let threwTypeErr = false;
  let missChk = null;
  try {
    missChk = verifyExperimentReportIntegrity(missingField);
  } catch (_) {
    threwTypeErr = true;
  }
  ok(!threwTypeErr, "Gate-A F03: missing pointDeOvershoot does not throw uncaught TypeError");
  ok(missChk && !missChk.ok, "Gate-A F03: missing pointDeOvershoot returns ok=false");
  ok(missChk.errors.some((e) => e.path === "$.results[0].pointDeOvershoot" && e.code === "MISSING_SAMPLE_FIELD"),
    "Gate-A F03: structured error path & code for missing pointDeOvershoot");
}

// 5. B33 NaN/Infinity injection + Refinement C dimension mismatch
{
  const nanEv = mandelboxEvalF64([Number.NaN, 0, 0], -2.0, 16);
  eq(nanEv.status, "NONFINITE_VALUE", "B33(a): NaN propagates to NONFINITE_VALUE");
  const infEv = mandelboxEvalF32([Number.POSITIVE_INFINITY, 0, 0], -2.0, 16);
  eq(infEv.status, "NONFINITE_VALUE", "B33(b): Infinity propagates to NONFINITE_VALUE");
  const nanMarch = sphereTraceRay([Number.NaN, 0, 0], [1, 0, 0], -2.0, 16, 0.5, false);
  eq(nanMarch.status, "NONFINITE_VALUE", "B33(c): march propagates NONFINITE_VALUE");
  eq(nanMarch.rayStatus, "NONFINITE", "B37: march NaN rayStatus is NONFINITE");

  let dimErr = null;
  try { checkVec3Dim([1, 2]); } catch (e) { dimErr = e; }
  ok(dimErr && /DIMENSION_MISMATCH/.test(dimErr.message), "Refinement C: fail-closed dimension mismatch");
}

// 6. CLI run, validate, export + Python independent cross-check
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "exp03-test-"));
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
  ok(csvText.includes("pointDeOvershoot") && csvText.includes("refRayStatus") && csvText.includes("\r\n"), "CSV export valid RFC 4180");
  const texText = fs.readFileSync(outTex, "utf8");
  ok(texText.includes("\\begin{tikzpicture}"), "LaTeX export valid");

  const pyOut = execFileSync("python3", [path.join(ROOT, "work", "test_exp03_cross_check.py")], { encoding: "utf8" });
  ok(pyOut.includes("PASS test_exp03_cross_check.py"), "Python cross-check passed: " + pyOut.trim());
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log("PASS test_exp03_mandelbox.mjs (" + checks + " checks) recipeHash=" + report.recipeHash + " resultHash=" + report.resultHash);
