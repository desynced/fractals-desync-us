#!/usr/bin/env node
/* End-to-end test suite for EXP-02-001 (Henon-Atanh complex branch-cut atlas).
 * Covers B26, B27, B33, B36 (shared canonical grid), and B38 (fail-closed trace
 * validation, explicit ATANH_EVAL_FAILURE status, separated discontinuity metrics).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  buildDefaultExp02Recipe,
  checkComplexPairDim,
  algLnF64,
  algAtan2F64,
  algAtanhComplexF64,
  algAtanhComplexF32,
  runOrbitBigInt,
  runOrbitFloat,
  validateOrbitTrace,
  compareOrbitAgainstRef,
  summarizeExp02,
  rateWilsonBlock,
} from "../site/fractals/experiments/entries/exp02_henon_atanh.js";
import { isCanonicalNumber } from "../site/fractals/experiments/canonical_grid.js";
import { runExperiment } from "../site/fractals/experiments/runner.js";
import { validateExperimentRecipe, verifyExperimentReportIntegrity } from "../site/fractals/experiments/schema.js";
import { computeDeterministicResultHash } from "../site/fractals/experiments/provenance.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CLI = path.join(ROOT, "cli", "fractals-cli.mjs");
const FIXTURE = path.join(ROOT, "work", "fixtures", "exp02-reference-recipe.json");

let checks = 0;
function ok(cond, msg) { checks++; if (!cond) throw new Error("FAIL: " + msg); }
function eq(a, b, msg) { checks++; if (a !== b) throw new Error("FAIL: " + msg + " (got " + JSON.stringify(a) + ", expected " + JSON.stringify(b) + ")"); }
function throwsMatching(fn, re, msg) {
  checks++;
  let err = null;
  try { fn(); } catch (e) { err = e; }
  if (!err || !re.test(String(err.message || err))) {
    throw new Error("FAIL: " + msg + " (got " + (err ? err.message : "no error") + ")");
  }
}

// 1. Algebraic ln / atan2 / atanh accuracy checks (zero transcendental Math.* inside exp02_henon_atanh.js)
ok(Math.abs(algLnF64(1) - 0) < 1e-15, "algLnF64(1) == 0");
ok(Math.abs(algLnF64(2) - 0.6931471805599453) < 1e-15, "algLnF64(2) == ln(2)");
ok(Math.abs(algAtan2F64(1, 1) - 0.7853981633974483) < 1e-14, "algAtan2F64(1,1) == pi/4");
const atCutP = algAtanhComplexF64(1.5, 1e-6);
const atCutM = algAtanhComplexF64(1.5, -1e-6);
ok(atCutP.status === "OK" && atCutM.status === "OK", "atanh off-cut finite");
ok(Math.abs(Math.abs(atCutP.im - atCutM.im) - 3.141592653589793) < 1e-4, "branch-cut jump approx pi");

// 2. B27 + B36 sweep & strict canonical-grid parameter validation
{
  const base = buildDefaultExp02Recipe();
  ok(validateExperimentRecipe(base).ok, "default EXP-02-001 recipe valid");

  const badReg = structuredClone(base);
  badReg.sweep[0].values = ["branch-cut", "invalid-regime"];
  ok(!validateExperimentRecipe(badReg).ok, "B27: invalid regime rejected");

  const badEps = structuredClone(base);
  badEps.sweep[1].values = [2, 5];
  ok(!validateExperimentRecipe(badEps).ok, "B27: epsExp < 3 rejected");

  const badAxis = structuredClone(base);
  badAxis.sweep.push({ name: "bogus", values: [1] });
  ok(!validateExperimentRecipe(badAxis).ok, "B27: unknown sweep axis rejected");

  const b36Cases = [
    [0.000001, true, "canonical min 1e-6"],
    [0.001, true, "canonical default 0.001"],
    [0.1, true, "canonical max 0.1"],
    [0.0010000000000001, false, "adjacent noncanonical 0.0010000000000001 rejected"],
    [0.0001 + 0.0002, false, "B24 sum 0.0001+0.0002 rejected"],
    [0.000123456, false, "9-decimal noncanonical rejected"],
    [0.0000005, false, "below min rejected"],
    [0.100001, false, "above max rejected"],
    [-0, false, "negative zero rejected"],
  ];
  for (const [val, expected, label] of b36Cases) {
    eq(isCanonicalNumber(val, 0.000001, 0.1, 1e6), expected, "B36 isCanonicalNumber: " + label);
    const r = structuredClone(base);
    r.parameters.driftTol = val;
    eq(validateExperimentRecipe(r).ok, expected, "B36 EXP-02 recipe validation: " + label);
  }
}

// 3. Full run + repeatability + integrity + separated B38 metrics
const recipe = JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
const report = await runExperiment(recipe);
eq(report.status, "PASS", "default EXP-02-001 report PASS");
eq(report.completedSamples, 24, "24 samples (2x3x4)");
ok(report.summary.invariants.allRefBranchJumpsConfirmed, "allRefBranchJumpsConfirmed");
ok(!Object.hasOwn(report.summary.pooledDescriptive, "wilson95"), "no pooled wilson95");
for (const s of report.results) {
  ok(!Object.hasOwn(s, "intrinsicDiscontinuity"), "B38: conflated intrinsicDiscontinuity removed");
  ok(typeof s.initialBranchCutStraddle === "boolean", "B38: initialBranchCutStraddle boolean");
  ok(typeof s.branchJumpMagnitude === "number" && Number.isFinite(s.branchJumpMagnitude), "B38: branchJumpMagnitude finite");
  ok(typeof s.finiteOrbitSeparation === "number" && Number.isFinite(s.finiteOrbitSeparation), "B38: finiteOrbitSeparation finite");
  ok(typeof s.escapeClassificationDisagrees === "boolean", "B38: escapeClassificationDisagrees boolean");
  ok(typeof s.precisionDisagrees === "boolean", "B38: precisionDisagrees boolean");
  eq(s.precisionDisagrees, s.f64Disagrees || s.f32Disagrees, "B38: precisionDisagrees == f64Disagrees || f32Disagrees");
  if (s.regime === "branch-cut") {
    eq(s.initialBranchCutStraddle, true, "B38: branch-cut straddle true");
    ok(s.branchJumpMagnitude > 2.5, "B38: branch-cut jump magnitude ~pi");
  } else {
    eq(s.initialBranchCutStraddle, false, "B38: smooth straddle false");
    ok(s.branchJumpMagnitude < 0.1, "B38: smooth jump magnitude small");
  }
}

const val = verifyExperimentReportIntegrity(report);
ok(val.ok, "validateReport PASS: " + JSON.stringify(val.errors));

const report2 = await runExperiment(recipe);
eq(report.recipeHash, report2.recipeHash, "deterministic recipeHash");
eq(report.resultHash, report2.resultHash, "deterministic resultHash");

// 4. B26 adversarial tests: tampered sample + rehashed summary/resultHash -> SAMPLE_INCONSISTENT; forged sampleSeed
{
  const tampered = structuredClone(report);
  tampered.results[0].initialBranchCutStraddle = !tampered.results[0].initialBranchCutStraddle;
  tampered.summary = summarizeExp02(tampered.results, tampered.recipe);
  tampered.resultHash = computeDeterministicResultHash(tampered);
  const chk = verifyExperimentReportIntegrity(tampered);
  ok(!chk.ok, "B26(a): tampered sample rejected");
  ok(chk.errors.some((e) => e.code === "SAMPLE_INCONSISTENT"), "B26(a): SAMPLE_INCONSISTENT");

  const forgedSeed = structuredClone(report);
  const orig = forgedSeed.results[0].seed;
  forgedSeed.results[0].seed = (orig.startsWith("0") ? "1" : "0") + orig.slice(1);
  forgedSeed.summary = summarizeExp02(forgedSeed.results, forgedSeed.recipe);
  forgedSeed.resultHash = computeDeterministicResultHash(forgedSeed);
  const seedChk = verifyExperimentReportIntegrity(forgedSeed);
  ok(!seedChk.ok, "B26(b): forged sampleSeed rejected");
}

// 5. B33 NaN/Infinity injection + Refinement C dimension mismatch + B38 trace validation & ATANH_EVAL_FAILURE
{
  // Explicit ATANH_EVAL_FAILURE at pole z = (1, 0), NOT conflated with ordinary escape
  eq(algAtanhComplexF64(1.0, 0.0).status, "ATANH_EVAL_FAILURE", "B38: F64 pole z=1 returns ATANH_EVAL_FAILURE");
  eq(algAtanhComplexF32(-1.0, 0.0).status, "ATANH_EVAL_FAILURE", "B38: F32 pole z=-1 returns ATANH_EVAL_FAILURE");
  const poleBig = runOrbitBigInt(1n << 80n, 0n, 0n, 0n, 10);
  eq(poleBig.status, "ATANH_EVAL_FAILURE", "B38: BigInt pole orbit returns ATANH_EVAL_FAILURE");
  eq(poleBig.escaped, false, "B38: BigInt pole orbit is NOT conflated with escaped=true");
  eq(poleBig.escapeStep, 0, "B38: BigInt pole orbit stops at step 0");
  const poleF64 = runOrbitFloat(1.0, 0.0, 0.0, 0.0, 10, false);
  eq(poleF64.status, "ATANH_EVAL_FAILURE", "B38: F64 pole orbit returns ATANH_EVAL_FAILURE");
  eq(poleF64.escaped, false, "B38: F64 pole orbit escaped=false");
  const poleF32 = runOrbitFloat(-1.0, 0.0, 0.0, 0.0, 10, true);
  eq(poleF32.status, "ATANH_EVAL_FAILURE", "B38: F32 pole orbit returns ATANH_EVAL_FAILURE");
  eq(poleF32.escaped, false, "B38: F32 pole orbit escaped=false");

  const nanOrb = runOrbitFloat(Number.NaN, 0.1, 0, 0, 10, false);
  eq(nanOrb.status, "NONFINITE_VALUE", "B33(a): NaN input propagates to NONFINITE_VALUE");
  const validRef10 = { status: "OK", escaped: false, escapeStep: 10, maxIter: 10, trace: Array.from({ length: 10 }, () => [0, 0]) };
  const dNan = compareOrbitAgainstRef(validRef10, nanOrb, 0.001);
  eq(dNan.executionStatus, "NONFINITE_VALUE", "B33(a): compareOrbitAgainstRef propagates NONFINITE_VALUE");
  eq(dNan.disagrees, true, "B33(a): disagrees=true on NaN");

  const infOrb = runOrbitFloat(Number.POSITIVE_INFINITY, 0.1, 0, 0, 10, true);
  eq(infOrb.status, "NONFINITE_VALUE", "B33(b): Infinity input propagates to NONFINITE_VALUE");

  // B38: Legitimate escape-time difference accepted cleanly
  const escRef4 = { status: "OK", escaped: true, escapeStep: 4, maxIter: 10, trace: [[0.1, 0], [0.2, 0], [0.3, 0], [9.0, 0]] };
  const escFlt6 = { status: "OK", escaped: true, escapeStep: 6, maxIter: 10, trace: [[0.1, 0], [0.2, 0], [0.3, 0], [0.4, 0], [0.5, 0], [9.0, 0]] };
  const legitDiff = compareOrbitAgainstRef(escRef4, escFlt6, 0.001);
  eq(legitDiff.executionStatus, "OK", "B38: legitimate escape-time difference has status OK");
  eq(legitDiff.escapeClassificationDisagrees, true, "B38: legitimate escape-time difference flags escapeClassificationDisagrees");
  eq(legitDiff.disagrees, true, "B38: legitimate escape-time difference flags disagrees");

  // B38: Fail-closed rejection of truncated, overlong, and malformed traces
  const truncatedRef = { status: "OK", escaped: false, escapeStep: 10, maxIter: 10, trace: [[0, 0]] };
  throwsMatching(() => compareOrbitAgainstRef(truncatedRef, validRef10, 0.001), /TRACE_MALFORMED/, "B38: truncated refOrb trace rejected");
  const truncatedFlt = { status: "OK", escaped: true, escapeStep: 5, maxIter: 10, trace: [[0, 0], [0, 0]] };
  throwsMatching(() => compareOrbitAgainstRef(validRef10, truncatedFlt, 0.001), /TRACE_MALFORMED/, "B38: truncated fltOrb trace rejected");
  const overlongFlt = { status: "OK", escaped: true, escapeStep: 2, maxIter: 10, trace: [[0, 0], [0, 0], [0, 0]] };
  throwsMatching(() => compareOrbitAgainstRef(validRef10, overlongFlt, 0.001), /TRACE_MALFORMED/, "B38: overlong fltOrb trace rejected");
  const badElemBeyondPrefix = { status: "OK", escaped: true, escapeStep: 6, maxIter: 10, trace: [[0.1, 0], [0.2, 0], [0.3, 0], [0.4, 0], [0.5, 0], [9.0, 0, 1.0]] };
  throwsMatching(() => compareOrbitAgainstRef(escRef4, badElemBeyondPrefix, 0.001), /TRACE_MALFORMED/, "B38: malformed element beyond common prefix rejected");
  const nonOkEscaped = { status: "ATANH_EVAL_FAILURE", escaped: true, escapeStep: 0, maxIter: 10, trace: [] };
  throwsMatching(() => validateOrbitTrace(nonOkEscaped, "bad"), /TRACE_MALFORMED/, "B38: non-OK with escaped=true rejected");
  throwsMatching(() => compareOrbitAgainstRef(
    { status: "OK", escaped: true, escapeStep: 2, maxIter: 8, trace: [[0, 0], [9, 0]] },
    { status: "OK", escaped: true, escapeStep: 2, maxIter: 10, trace: [[0, 0], [9, 0]] },
    0.001
  ), /TRACE_MALFORMED/, "B38: maxIter mismatch rejected");

  let dimErr = null;
  try { checkComplexPairDim([1, 2, 3]); } catch (e) { dimErr = e; }
  ok(dimErr && /DIMENSION_MISMATCH/.test(dimErr.message), "Refinement C: fail-closed dimension mismatch");
}

// 6. CLI run, validate, export + Python independent cross-check
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "exp02-test-"));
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
  ok(csvText.includes("initialBranchCutStraddle") && csvText.includes("branchJumpMagnitude") && csvText.includes("finiteOrbitSeparation") && csvText.includes("\r\n"), "CSV export valid RFC 4180");
  const texText = fs.readFileSync(outTex, "utf8");
  ok(texText.includes("\\begin{tikzpicture}"), "LaTeX export valid");

  // B38 finish: execution failure (ATANH_EVAL_FAILURE / NONFINITE_VALUE) must return
  // escapeClassificationDisagrees: null (NOT true), and summary reports unresolved count separately.
  {
    const okRef = { status: "OK", escaped: false, escapeStep: 3, maxIter: 3, trace: [[0, 0], [0.1, 0], [0.2, 0]] };
    const atanhFail = { status: "ATANH_EVAL_FAILURE", escaped: false, escapeStep: 1, maxIter: 3, trace: [[0, 0]] };
    const nfFail = { status: "NONFINITE_VALUE", escaped: false, escapeStep: 1, maxIter: 3, trace: [[0, 0]] };
    const cmpAtanh = compareOrbitAgainstRef(okRef, atanhFail, 1e-4);
    eq(cmpAtanh.executionStatus, "ATANH_EVAL_FAILURE", "B38: ATANH_EVAL_FAILURE status propagated");
    eq(cmpAtanh.disagrees, true, "B38: execution failure marks disagrees=true");
    eq(cmpAtanh.escapeClassificationDisagrees, null, "B38: ATANH_EVAL_FAILURE returns escapeClassificationDisagrees=null (not true)");

    const cmpNf = compareOrbitAgainstRef(okRef, nfFail, 1e-4);
    eq(cmpNf.executionStatus, "NONFINITE_VALUE", "B38: NONFINITE_VALUE status propagated");
    eq(cmpNf.escapeClassificationDisagrees, null, "B38: NONFINITE_VALUE returns escapeClassificationDisagrees=null (not true)");

    const cmpRefFail = compareOrbitAgainstRef(atanhFail, okRef, 1e-4);
    eq(cmpRefFail.escapeClassificationDisagrees, null, "B38: ref execution failure returns escapeClassificationDisagrees=null");

    // Summarize with one unresolved escapeClassificationDisagrees: null row
    const synthRows = [
      { ...report.results[0], escapeClassificationDisagrees: false },
      { ...report.results[0], escapeClassificationDisagrees: null },
    ];
    const synthSum = summarizeExp02(synthRows, recipe);
    eq(synthSum.stratified[0].escapeClassificationDisagrees.count, 0, "B38: unresolved null not counted as disagreement");
    eq(synthSum.stratified[0].escapeClassificationDisagrees.resolvedCount, 1, "B38: resolvedCount tracks resolved rows");
    eq(synthSum.stratified[0].escapeClassificationDisagrees.unresolvedCount, 1, "B38: unresolvedCount tracks execution-failure rows");
    eq(synthSum.pooledDescriptive.escapeClassificationUnresolvedCount, 1, "B38: pooled unresolved count tracked");

    // B43: rateWilsonBlock fails closed on missing or non-boolean fields
    let threwMissing = false;
    try { rateWilsonBlock([{ a: true }], "missingField"); } catch (e) { threwMissing = e instanceof TypeError; }
    ok(threwMissing, "B43: rateWilsonBlock throws TypeError on missing field");
    let threwNull = false;
    try { rateWilsonBlock([{ a: null }], "a"); } catch (e) { threwNull = e instanceof TypeError; }
    ok(threwNull, "B43: rateWilsonBlock throws TypeError on null non-boolean field");
  }

  const pyOut = execFileSync("python3", [path.join(ROOT, "work", "test_exp02_cross_check.py")], { encoding: "utf8" });
  ok(pyOut.includes("PASS test_exp02_cross_check.py"), "Python cross-check passed: " + pyOut.trim());
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log("PASS test_exp02_henon_atanh.mjs (" + checks + " checks) recipeHash=" + report.recipeHash + " resultHash=" + report.resultHash);
