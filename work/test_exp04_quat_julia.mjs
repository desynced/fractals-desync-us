#!/usr/bin/env node
/* End-to-end test suite for EXP-04-001 (Quaternion Julia noncommutative Jacobian).
 * Covers B26, B27, B33, B36 (shared canonical grid), B37 (explicit RayStatus taxonomy,
 * decoupled pure quaternion membership, dual-resolution h & h/2 UNRESOLVED detection,
 * STEP_BUDGET_EXHAUSTED), and B39 (columnStretchRatio, true 4x4 singular values via
 * zero-transcendental Jacobi, explicit scalar DE fallback status, heuristic labeling).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  EXP04_RAY_STATUS_CODES,
  EXP04_C_PRESETS,
  buildDefaultExp04Recipe,
  checkVec4Dim,
  checkMat4Dim,
  singularValues4x4,
  evalQuatJuliaMembershipF64,
  evalQuatJuliaFullF64,
  evalQuatJuliaScalarF32,
  finiteDiffJacobianCheck,
  raySubdivisionRef4D,
  marchQuatRay,
  summarizeExp04,
} from "../site/fractals/experiments/entries/exp04_quat_julia.js";
import { isCanonicalNumber } from "../site/fractals/experiments/canonical_grid.js";
import { runExperiment } from "../site/fractals/experiments/runner.js";
import { validateExperimentRecipe, verifyExperimentReportIntegrity } from "../site/fractals/experiments/schema.js";
import { computeDeterministicResultHash } from "../site/fractals/experiments/provenance.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CLI = path.join(ROOT, "cli", "fractals-cli.mjs");
const FIXTURE = path.join(ROOT, "work", "fixtures", "exp04-reference-recipe.json");

let checks = 0;
function ok(cond, msg) { checks++; if (!cond) throw new Error("FAIL: " + msg); }
function eq(a, b, msg) { checks++; if (a !== b) throw new Error("FAIL: " + msg + " (got " + JSON.stringify(a) + ", expected " + JSON.stringify(b) + ")"); }

// 1. B27 + B36 sweep & strict canonical-grid parameter validation
{
  const base = buildDefaultExp04Recipe();
  ok(validateExperimentRecipe(base).ok, "default EXP-04-001 recipe valid");

  const badPreset = structuredClone(base);
  badPreset.sweep[0].values = ["classic", "unknown"];
  ok(!validateExperimentRecipe(badPreset).ok, "B27: invalid cPreset rejected");

  const badSlice = structuredClone(base);
  badSlice.sweep[1].values = [0.0, 2.5];
  ok(!validateExperimentRecipe(badSlice).ok, "B27: out-of-range sliceZ rejected");

  const badSliceNonCanon = structuredClone(base);
  badSliceNonCanon.sweep[1].values = [0.1 + 0.2];
  ok(!validateExperimentRecipe(badSliceNonCanon).ok, "B36: non-canonical sliceZ 0.1+0.2 rejected");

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

// 2. Full run + repeatability + integrity + B37/B39 fields
const recipe = JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
const report = await runExperiment(recipe);
eq(report.status, "PASS", "default EXP-04-001 report PASS");
eq(report.completedSamples, 24, "24 samples (3x2x4)");
ok(report.summary.invariants.allFdJacobianVerified, "allFdJacobianVerified");
ok(report.summary.invariants.allScalarBoundsHold, "allScalarBoundsHold");
ok(report.summary.invariants.allF64Finite, "allF64Finite");
ok(report.summary.referenceMethod.includes("refined Float64 finite-iteration ray comparison"), "B37: honest referenceMethod label");
ok(report.summary.directionalDeNote.includes("heuristic"), "B39: directional DE labeled as heuristic");
ok(!Object.hasOwn(report.summary.pooledDescriptive, "wilson95"), "no pooled wilson95");
for (const s of report.results) {
  ok(!Object.hasOwn(s, "anisotropyRatio"), "B39: anisotropyRatio renamed to columnStretchRatio");
  ok(s.columnStretchRatio === null || (typeof s.columnStretchRatio === "number" && Number.isFinite(s.columnStretchRatio)), "B39: columnStretchRatio finite or null");
  ok(typeof s.sigmaMax === "number" && (s.sigmaMin === null ? s.singularConditionNumber === null : (typeof s.sigmaMin === "number" && s.sigmaMax >= s.sigmaMin)), "B39/B46: true singular values ordered or SIGMA_MIN_UNRESOLVED");
  ok(EXP04_RAY_STATUS_CODES.includes(s.refRayStatus), "B37: valid refRayStatus");
  ok(EXP04_RAY_STATUS_CODES.includes(s.jacMarchRayStatus), "B37: valid jacMarchRayStatus");
  ok(EXP04_RAY_STATUS_CODES.includes(s.scalarMarchRayStatus), "B37: valid scalarMarchRayStatus");
  ok(EXP04_RAY_STATUS_CODES.includes(s.f32MarchRayStatus), "B37: valid f32MarchRayStatus");
}

const val = verifyExperimentReportIntegrity(report);
ok(val.ok, "validateReport PASS: " + JSON.stringify(val.errors));

const report2 = await runExperiment(recipe);
eq(report.recipeHash, report2.recipeHash, "deterministic recipeHash");
eq(report.resultHash, report2.resultHash, "deterministic resultHash");

// 3. B37 & B39 fixtures: origin classification, exhausted step budget, thin intersection, SVD, singular jv fallback, nonfinite derivative
{
  const cClassic = EXP04_C_PRESETS.classic;
  // Origin inside Julia set [0, 0, 0, 0]
  const origInside = raySubdivisionRef4D([0, 0, 0, 0], [1, 0, 0, 0], cClassic, 22);
  eq(origInside.rayStatus, "HIT", "B37: ray origin inside Julia set classified as HIT");
  eq(origInside.dist, 0.0, "B37: ray origin inside has dist=0.0");

  // Outward miss
  const farMiss = raySubdivisionRef4D([3, 0, 0, 0], [1, 0, 0, 0], cClassic, 22);
  eq(farMiss.rayStatus, "NO_HIT_DETECTED", "B37: outward miss classified as NO_HIT_DETECTED");

  // Exhausted step budget with maxSteps=1
  const exhausted = marchQuatRay([3, 0, 0, 0], [-1, 0, 0, 0], cClassic, 14, "scalar", 1);
  eq(exhausted.rayStatus, "STEP_BUDGET_EXHAUSTED", "B37: step limit classified as STEP_BUDGET_EXHAUSTED");
  eq(exhausted.status, "STEP_BUDGET_EXHAUSTED", "B37: exhausted step budget status != OK");

  // Thin-intersection fixture: coarse scanSteps=3 (dt=2.0) hits t=2, 4, 6 (misses Julia set centered near t=3),
  // fine scanSteps=6 (dt=1.0) lands at t=3.0 (origin [0,0,0,0] inside!) -> UNRESOLVED!
  const thin = raySubdivisionRef4D([3, 0, 0, 0], [-1, 0, 0, 0], cClassic, 22, 3);
  eq(thin.rayStatus, "UNRESOLVED", "B37: thin intersection missed at h and hit at h/2 marked UNRESOLVED");
  eq(thin.resolutionDisagrees, true, "B37: resolutionDisagrees=true on thin intersection");
  eq(thin.coarseRayStatus, "NO_HIT_DETECTED", "B37: coarse pass missed thin feature");
  eq(thin.fineRayStatus, "HIT", "B37: fine pass detected thin feature");

  // Decoupled pure quaternion membership evaluator
  eq(evalQuatJuliaMembershipF64([0, 0, 0, 0], cClassic, 14).escaped, false, "B37: decoupled membership interior");
  eq(evalQuatJuliaMembershipF64([5, 0, 0, 0], cClassic, 14).escaped, true, "B37: decoupled membership exterior");

  // B39: True 4x4 singular values on diagonal & non-diagonal & rank-deficient & nonfinite matrices
  const svDiag = singularValues4x4([[5, 0, 0, 0], [0, 3, 0, 0], [0, 0, 2, 0], [0, 0, 0, 1]]);
  eq(svDiag.status, "OK", "B39: diagonal SVD OK");
  ok(Math.abs(svDiag.sigmaMax - 5) < 1e-12 && Math.abs(svDiag.sigmaMin - 1) < 1e-12, "B39: diagonal singular values exact");
  ok(Math.abs(svDiag.conditionNumber - 5) < 1e-12, "B39: diagonal condition number 5");

  const svRank2 = singularValues4x4([[0, -2, 0, 0], [2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  eq(svRank2.status, "SIGMA_MIN_UNRESOLVED", "B39/B46: rank-2 Gram SVD classified as SIGMA_MIN_UNRESOLVED");
  ok(Math.abs(svRank2.sigmaMax - 2) < 1e-12 && Math.abs(svRank2.singularValues[3]) < 1e-12, "B39/B46: rank-2 singular values [2,2,0,0]");
  eq(svRank2.sigmaMin, null, "B46: unresolved sigmaMin is null");
  eq(svRank2.conditionNumber, null, "B39/B46: unresolved conditionNumber is null");

  const svNan = singularValues4x4([[1, 0, 0, 0], [0, Number.NaN, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]);
  eq(svNan.status, "NONFINITE_VALUE", "B39: NaN matrix entry rejected with NONFINITE_VALUE");

  // B39: Explicit scalar DE fallback diagnostic when J*v == 0 (never silent)
  // At q0=[0, 1, 0, 0], c=[6, 0, 0, 0]: step 1 gives q1=[5, 0, 0, 0] (r2=25>16 escaped),
  // J1 = [[0,-2,0,0],[2,0,0,0],[0,0,0,0],[0,0,0,0]], dScalar = 2.0 > 0, and for dir4=[0,0,1,0], J1*dir4 = [0,0,0,0]!
  const singEv = evalQuatJuliaFullF64([0, 1, 0, 0], [6, 0, 0, 0], 10, [0, 0, 1, 0]);
  eq(singEv.status, "OK", "B39: singular jv evaluation completes");
  eq(singEv.deJacStatus, "SCALAR_FALLBACK_SINGULAR_JV", "B39: singular jv exposes explicit SCALAR_FALLBACK_SINGULAR_JV status");
  eq(singEv.jvNorm, 0.0, "B39: jvNorm == 0");

  // B39: Zero-norm or NaN direction rejected fail-closed
  const zeroDir = evalQuatJuliaFullF64([2, 0, 0, 0], cClassic, 10, [0, 0, 0, 0]);
  eq(zeroDir.status, "NONFINITE_VALUE", "B39: zero direction rejected with NONFINITE_VALUE");
  const nanDir = evalQuatJuliaFullF64([2, 0, 0, 0], cClassic, 10, [Number.NaN, 1, 0, 0]);
  eq(nanDir.status, "NONFINITE_VALUE", "B39: NaN direction rejected with NONFINITE_VALUE");
  const nanFd = finiteDiffJacobianCheck([Number.NaN, 0, 0, 0], cClassic, 5);
  eq(nanFd.status, "NONFINITE_VALUE", "B39: finiteDiffJacobianCheck propagates NONFINITE_VALUE");

  // Gate-A F04: Hand-constructed ray fixtures covering all 5 RayStatus values + 0-eligible cell
  const baseRow4 = Object.assign({}, report.results[0], {
    cPreset: "classic", sliceZ: 0.0, f64ExecutionStatus: "OK", f32ExecutionStatus: "OK",
    fdJacobianVerified: true, scalarBoundHolds: true, jacScalarFallbackCount: 0,
    columnStretchRatio: 1.5, singularConditionNumber: 2.0, scalarOverestRatio: 1.1,
    jacMarchError: null, scalarMarchError: null,
  });
  const mixedStatusRows4 = [
    Object.assign({}, baseRow4, {
      refRayStatus: "HIT", refResolutionDisagrees: false, refHit: true, refDist: 1.8,
      jacMarchRayStatus: "HIT", scalarMarchRayStatus: "HIT", f32MarchRayStatus: "HIT",
      jacMarchDisagrees: false, scalarMarchDisagrees: true, f32MarchDisagrees: false,
    }),
    Object.assign({}, baseRow4, {
      refRayStatus: "NO_HIT_DETECTED", refResolutionDisagrees: false, refHit: false, refDist: null,
      jacMarchRayStatus: "NO_HIT_DETECTED", scalarMarchRayStatus: "STEP_BUDGET_EXHAUSTED", f32MarchRayStatus: "NONFINITE",
      jacMarchDisagrees: false, scalarMarchDisagrees: null, f32MarchDisagrees: null,
    }),
    Object.assign({}, baseRow4, {
      refRayStatus: "UNRESOLVED", refResolutionDisagrees: true, refHit: false, refDist: null,
      jacMarchRayStatus: "HIT", scalarMarchRayStatus: "NO_HIT_DETECTED", f32MarchRayStatus: "HIT",
      jacMarchDisagrees: null, scalarMarchDisagrees: null, f32MarchDisagrees: null,
    }),
    Object.assign({}, baseRow4, {
      refRayStatus: "NONFINITE", refResolutionDisagrees: false, refHit: false, refDist: null,
      jacMarchRayStatus: "NONFINITE", scalarMarchRayStatus: "HIT", f32MarchRayStatus: "NO_HIT_DETECTED",
      jacMarchDisagrees: null, scalarMarchDisagrees: null, f32MarchDisagrees: null,
    }),
    Object.assign({}, baseRow4, {
      refRayStatus: "HIT", refResolutionDisagrees: false, refHit: true, refDist: 1.2,
      jacMarchRayStatus: "STEP_BUDGET_EXHAUSTED", scalarMarchRayStatus: "HIT", f32MarchRayStatus: "HIT",
      jacMarchDisagrees: null, scalarMarchDisagrees: false, f32MarchDisagrees: true,
    }),
  ];
  const mixedSum4 = summarizeExp04(mixedStatusRows4, report.recipe);
  const mc4 = mixedSum4.stratified[0];
  eq(mc4.jacMarchDisagrees.referenceUnresolved, 2, "Gate-A F04: jac referenceUnresolved=2");
  eq(mc4.jacMarchDisagrees.methodFailed, 1, "Gate-A F04: jac methodFailed=1");
  eq(mc4.jacMarchDisagrees.eligibleComparison, 2, "Gate-A F04: jac eligibleComparison=2");
  eq(mc4.jacMarchDisagrees.disagreementAmongEligible, 0, "Gate-A F04: jac disagreementAmongEligible=0");
  eq(mc4.scalarMarchDisagrees.referenceUnresolved, 2, "Gate-A F04: scalar referenceUnresolved=2");
  eq(mc4.scalarMarchDisagrees.methodFailed, 1, "Gate-A F04: scalar methodFailed=1");
  eq(mc4.scalarMarchDisagrees.eligibleComparison, 2, "Gate-A F04: scalar eligibleComparison=2");
  eq(mc4.scalarMarchDisagrees.disagreementAmongEligible, 1, "Gate-A F04: scalar disagreementAmongEligible=1");
  eq(mc4.scalarMarchDisagrees.rate, 0.5, "Gate-A F04: scalar rate=1/2");
  eq(mc4.f32MarchDisagrees.referenceUnresolved, 2, "Gate-A F04: f32 referenceUnresolved=2");
  eq(mc4.f32MarchDisagrees.methodFailed, 1, "Gate-A F04: f32 methodFailed=1");
  eq(mc4.f32MarchDisagrees.eligibleComparison, 2, "Gate-A F04: f32 eligibleComparison=2");
  eq(mc4.f32MarchDisagrees.disagreementAmongEligible, 1, "Gate-A F04: f32 disagreementAmongEligible=1");
  eq(mc4.pairedDiscordance.jacVsScalar.eligibleCount, 1, "Gate-A F04: paired jacVsScalar eligibleCount=1");
  eq(mc4.pairedDiscordance.jacVsScalar.excludedCount, 4, "Gate-A F04: paired jacVsScalar excludedCount=4");
  eq(mc4.pairedDiscordance.jacVsScalar.excludedRefUnresolved, 2, "Gate-A F04: paired excludedRefUnresolved=2");
  eq(mc4.pairedDiscordance.jacVsScalar.excludedMethodFailed, 2, "Gate-A F04: paired excludedMethodFailed=2");

  const zeroElig4 = summarizeExp04([mixedStatusRows4[2], mixedStatusRows4[3]], report.recipe);
  const zc4 = zeroElig4.stratified[0];
  eq(zc4.jacMarchDisagrees.eligibleComparison, 0, "Gate-A F04: 0-eligible cell eligibleComparison=0");
  eq(zc4.jacMarchDisagrees.rate, null, "Gate-A F04: 0-eligible cell rate=null");
  eq(zc4.jacMarchDisagrees.wilson95.low, null, "Gate-A F04: 0-eligible cell CI low=null");
  eq(zc4.jacMarchDisagrees.wilson95.high, null, "Gate-A F04: 0-eligible cell CI high=null");
  eq(zc4.jacMarchDisagrees.estimateAvailable, false, "Gate-A F04: 0-eligible cell estimateAvailable=false");
  eq(zc4.pairedDiscordance.jacVsScalar.eligibleCount, 0, "Gate-A F04: 0-eligible paired eligibleCount=0");
  eq(zc4.pairedDiscordance.jacVsScalar.pairedRateDiff, null, "Gate-A F04: 0-eligible pairedRateDiff=null");
}

// 4. B26 adversarial tests: tampered sample -> SAMPLE_INCONSISTENT; forged sampleSeed
{
  const tampered = structuredClone(report);
  const tIdx = tampered.results.findIndex((r) => typeof r.jacMarchDisagrees === "boolean");
  tampered.results[tIdx >= 0 ? tIdx : 0].jacMarchDisagrees = !tampered.results[tIdx >= 0 ? tIdx : 0].jacMarchDisagrees;
  tampered.summary = summarizeExp04(tampered.results, tampered.recipe);
  tampered.resultHash = computeDeterministicResultHash(tampered);
  const chk = verifyExperimentReportIntegrity(tampered);
  ok(!chk.ok, "B26(a): tampered sample rejected");
  ok(chk.errors.some((e) => e.code === "SAMPLE_INCONSISTENT"), "B26(a): SAMPLE_INCONSISTENT");

  const forgedSeed = structuredClone(report);
  const orig = forgedSeed.results[0].seed;
  forgedSeed.results[0].seed = (orig.startsWith("0") ? "1" : "0") + orig.slice(1);
  forgedSeed.summary = summarizeExp04(forgedSeed.results, forgedSeed.recipe);
  forgedSeed.resultHash = computeDeterministicResultHash(forgedSeed);
  const seedChk = verifyExperimentReportIntegrity(forgedSeed);
  ok(!seedChk.ok, "B26(b): forged sampleSeed rejected");
}

// 5. B33 NaN/Infinity injection + Refinement C dimension mismatch
{
  const nanEv = evalQuatJuliaFullF64([Number.NaN, 0, 0, 0], [-0.2, 0.6, 0.2, 0], 14, [1, 0, 0, 0]);
  eq(nanEv.status, "NONFINITE_VALUE", "B33(a): NaN propagates to NONFINITE_VALUE");
  const infEv = evalQuatJuliaScalarF32([Number.POSITIVE_INFINITY, 0, 0, 0], [-0.2, 0.6, 0.2, 0], 14);
  eq(infEv.status, "NONFINITE_VALUE", "B33(b): Infinity propagates to NONFINITE_VALUE");

  let dimErr1 = null;
  try { checkVec4Dim([1, 2, 3]); } catch (e) { dimErr1 = e; }
  ok(dimErr1 && /DIMENSION_MISMATCH/.test(dimErr1.message), "Refinement C: vec4 dimension mismatch");

  let dimErr2 = null;
  try { checkMat4Dim([[1, 0], [0, 1]]); } catch (e) { dimErr2 = e; }
  ok(dimErr2 && /DIMENSION_MISMATCH/.test(dimErr2.message), "Refinement C: mat4 dimension mismatch");
}

// 6. CLI run, validate, export + Python independent cross-check
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "exp04-test-"));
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
  ok(csvText.includes("columnStretchRatio") && csvText.includes("sigmaMax") && csvText.includes("refRayStatus") && csvText.includes("\r\n"), "CSV export valid RFC 4180");
  const texText = fs.readFileSync(outTex, "utf8");
  ok(texText.includes("\\begin{tikzpicture}"), "LaTeX export valid");

  // B46: Full-rank nearly singular matrix [[1,1,0,0],[0,1e-9,0,0],[0,0,1,0],[0,0,0,1]]
  // True sigma_min ~= 7.0710678e-10 falls below Gram-matrix J^T J Float64 resolution floor (~16*eps*sigma_max^2).
  // Must be classified as SIGMA_MIN_UNRESOLVED (conditionNumber: null), NOT falsely declared rank-deficient or OK.
  {
    const nearlySingular = [
      [1, 1, 0, 0],
      [0, 1e-9, 0, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 1],
    ];
    const svdNS = singularValues4x4(nearlySingular);
    eq(svdNS.status, "SIGMA_MIN_UNRESOLVED", "B46: nearly singular 4x4 matrix classified as SIGMA_MIN_UNRESOLVED");
    ok(Math.abs(svdNS.sigmaMax - Math.SQRT2) < 1e-12, "B46: sigmaMax accurately resolved (~sqrt(2))");
    eq(svdNS.sigmaMin, null, "B46: unresolved sigmaMin is null");
    eq(svdNS.conditionNumber, null, "B46: unresolved conditionNumber is null (not reported as reliable)");
    ok(svdNS.maxOffDiagResidual !== null && svdNS.maxOffDiagResidual <= 1e-12 * 2.0, "B46: Jacobi residual checked");
    ok(svdNS.gramResolutionFloor > 0, "B46: gramResolutionFloor reported");

    // Well-conditioned full-rank matrix remains OK with accurate condition number
    const wellCond = [
      [3, 0, 0, 0],
      [0, 2, 0, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 0.5],
    ];
    const svdWC = singularValues4x4(wellCond);
    eq(svdWC.status, "OK", "B46: well-conditioned diagonal matrix stays OK");
    ok(Math.abs(svdWC.conditionNumber - 6.0) < 1e-12, "B46: well-conditioned conditionNumber == 6.0");
  }

  const pyOut = execFileSync("python3", [path.join(ROOT, "work", "test_exp04_cross_check.py")], { encoding: "utf8" });
  ok(pyOut.includes("PASS test_exp04_cross_check.py"), "Python cross-check passed: " + pyOut.trim());
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log("PASS test_exp04_quat_julia.mjs (" + checks + " checks) recipeHash=" + report.recipeHash + " resultHash=" + report.resultHash);
