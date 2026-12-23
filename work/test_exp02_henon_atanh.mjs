#!/usr/bin/env node
/* End-to-end test suite for EXP-02-001 (Henon-Atanh complex branch-cut atlas).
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
  runOrbitFloat,
  compareOrbitAgainstRef,
  summarizeExp02,
} from "../site/fractals/experiments/entries/exp02_henon_atanh.js";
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

// 1. Algebraic ln / atan2 / atanh accuracy checks (zero transcendental Math.* inside exp02_henon_atanh.js)
ok(Math.abs(algLnF64(1) - 0) < 1e-15, "algLnF64(1) == 0");
ok(Math.abs(algLnF64(2) - 0.6931471805599453) < 1e-15, "algLnF64(2) == ln(2)");
ok(Math.abs(algAtan2F64(1, 1) - 0.7853981633974483) < 1e-14, "algAtan2F64(1,1) == pi/4");
const atCutP = algAtanhComplexF64(1.5, 1e-6);
const atCutM = algAtanhComplexF64(1.5, -1e-6);
ok(atCutP.status === "OK" && atCutM.status === "OK", "atanh off-cut finite");
ok(Math.abs(Math.abs(atCutP.im - atCutM.im) - 3.141592653589793) < 1e-4, "branch-cut jump approx pi");

// 2. B27 sweep & parameter validation
{
  const base = buildDefaultExp02Recipe();
  ok(validateExperimentRecipe(base).ok, "default EXP-02-001 recipe valid");

  const badReg = structuredClone(base);
  badReg.sweep[0].values = ["branch-cut", "invalid-regime"];
  ok(!validateExperimentRecipe(badReg).ok, "B27: invalid regime rejected");

  const badEps = structuredClone(base);
  badEps.sweep[1].values = [2, 5];
  ok(!validateExperimentRecipe(badEps).ok, "B27: epsExp < 3 rejected");

  const badTol = structuredClone(base);
  badTol.parameters.driftTol = 0.000123456;
  ok(!validateExperimentRecipe(badTol).ok, "B27: non-canonical driftTol rejected");

  const badAxis = structuredClone(base);
  badAxis.sweep.push({ name: "bogus", values: [1] });
  ok(!validateExperimentRecipe(badAxis).ok, "B27: unknown sweep axis rejected");
}

// 3. Full run + repeatability + integrity
const recipe = JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
const report = await runExperiment(recipe);
eq(report.status, "PASS", "default EXP-02-001 report PASS");
eq(report.completedSamples, 24, "24 samples (2x3x4)");
ok(report.summary.invariants.allRefBranchJumpsConfirmed, "allRefBranchJumpsConfirmed");
ok(!Object.hasOwn(report.summary.pooledDescriptive, "wilson95"), "no pooled wilson95");

const val = verifyExperimentReportIntegrity(report);
ok(val.ok, "validateReport PASS: " + JSON.stringify(val.errors));

const report2 = await runExperiment(recipe);
eq(report.recipeHash, report2.recipeHash, "deterministic recipeHash");
eq(report.resultHash, report2.resultHash, "deterministic resultHash");

// 4. B26 adversarial tests: tampered sample + rehashed summary/resultHash -> SAMPLE_INCONSISTENT; forged sampleSeed
{
  const tampered = structuredClone(report);
  tampered.results[0].intrinsicDiscontinuity = !tampered.results[0].intrinsicDiscontinuity;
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

// 5. B33 NaN/Infinity injection + Refinement C dimension mismatch
{
  const nanOrb = runOrbitFloat(Number.NaN, 0.1, 0, 0, 10, false);
  eq(nanOrb.status, "NONFINITE_VALUE", "B33(a): NaN input propagates to NONFINITE_VALUE");
  const dNan = compareOrbitAgainstRef({ escaped: false, escapeStep: 10, trace: [[0, 0]] }, nanOrb, 0.001);
  eq(dNan.executionStatus, "NONFINITE_VALUE", "B33(a): compareOrbitAgainstRef propagates NONFINITE_VALUE");
  eq(dNan.disagrees, true, "B33(a): disagrees=true on NaN");

  const infOrb = runOrbitFloat(Number.POSITIVE_INFINITY, 0.1, 0, 0, 10, true);
  eq(infOrb.status, "NONFINITE_VALUE", "B33(b): Infinity input propagates to NONFINITE_VALUE");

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
  ok(csvText.includes("intrinsicDiscontinuity") && csvText.includes("\r\n"), "CSV export valid RFC 4180");
  const texText = fs.readFileSync(outTex, "utf8");
  ok(texText.includes("\\begin{tikzpicture}"), "LaTeX export valid");

  const pyOut = execFileSync("python3", [path.join(ROOT, "work", "test_exp02_cross_check.py")], { encoding: "utf8" });
  ok(pyOut.includes("PASS test_exp02_cross_check.py"), "Python cross-check passed: " + pyOut.trim());
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log("PASS test_exp02_henon_atanh.mjs (" + checks + " checks) recipeHash=" + report.recipeHash + " resultHash=" + report.resultHash);
