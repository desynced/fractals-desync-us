#!/usr/bin/env node
/* End-to-end test suite for EXP-03-001 (Mandelbox DE reliability atlas).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  buildDefaultExp03Recipe,
  checkVec3Dim,
  mandelboxEvalF64,
  mandelboxEvalF32,
  sphereTraceRay,
  summarizeExp03,
} from "../site/fractals/experiments/entries/exp03_mandelbox.js";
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

// 1. B27 sweep & parameter validation
{
  const base = buildDefaultExp03Recipe();
  ok(validateExperimentRecipe(base).ok, "default EXP-03-001 recipe valid");

  const badScale = structuredClone(base);
  badScale.sweep[0].values = [-2.0, 0.5];
  ok(!validateExperimentRecipe(badScale).ok, "B27: invalid scale rejected");

  const badFudge = structuredClone(base);
  badFudge.sweep[1].values = [0.5, 1.5];
  ok(!validateExperimentRecipe(badFudge).ok, "B27: fudge > 1.0 rejected");

  const badTol = structuredClone(base);
  badTol.parameters.hitTol = 0.000123456;
  ok(!validateExperimentRecipe(badTol).ok, "B27: non-canonical hitTol rejected");

  const badAxis = structuredClone(base);
  badAxis.sweep.push({ name: "bogus", values: [1] });
  ok(!validateExperimentRecipe(badAxis).ok, "B27: unknown sweep axis rejected");
}

// 2. Full run + repeatability + integrity
const recipe = JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
const report = await runExperiment(recipe);
eq(report.status, "PASS", "default EXP-03-001 report PASS");
eq(report.completedSamples, 24, "24 samples (3x2x4)");
ok(report.summary.invariants.allF64Finite, "allF64Finite");
ok(report.summary.invariants.anyRefHit, "anyRefHit");
ok(!Object.hasOwn(report.summary.pooledDescriptive, "wilson95"), "no pooled wilson95");

const val = verifyExperimentReportIntegrity(report);
ok(val.ok, "validateReport PASS: " + JSON.stringify(val.errors));

const report2 = await runExperiment(recipe);
eq(report.recipeHash, report2.recipeHash, "deterministic recipeHash");
eq(report.resultHash, report2.resultHash, "deterministic resultHash");

// 3. B26 adversarial tests: tampered sample -> SAMPLE_INCONSISTENT; forged sampleSeed
{
  const tampered = structuredClone(report);
  tampered.results[0].rawMarchDisagrees = !tampered.results[0].rawMarchDisagrees;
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
}

// 4. B33 NaN/Infinity injection + Refinement C dimension mismatch
{
  const nanEv = mandelboxEvalF64([Number.NaN, 0, 0], -2.0, 16);
  eq(nanEv.status, "NONFINITE_VALUE", "B33(a): NaN propagates to NONFINITE_VALUE");
  const infEv = mandelboxEvalF32([Number.POSITIVE_INFINITY, 0, 0], -2.0, 16);
  eq(infEv.status, "NONFINITE_VALUE", "B33(b): Infinity propagates to NONFINITE_VALUE");
  const nanMarch = sphereTraceRay([Number.NaN, 0, 0], [1, 0, 0], -2.0, 16, 0.5, false);
  eq(nanMarch.status, "NONFINITE_VALUE", "B33(c): march propagates NONFINITE_VALUE");

  let dimErr = null;
  try { checkVec3Dim([1, 2]); } catch (e) { dimErr = e; }
  ok(dimErr && /DIMENSION_MISMATCH/.test(dimErr.message), "Refinement C: fail-closed dimension mismatch");
}

// 5. CLI run, validate, export + Python independent cross-check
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
  ok(csvText.includes("pointDeOvershoot") && csvText.includes("\r\n"), "CSV export valid RFC 4180");
  const texText = fs.readFileSync(outTex, "utf8");
  ok(texText.includes("\\begin{tikzpicture}"), "LaTeX export valid");

  const pyOut = execFileSync("python3", [path.join(ROOT, "work", "test_exp03_cross_check.py")], { encoding: "utf8" });
  ok(pyOut.includes("PASS test_exp03_cross_check.py"), "Python cross-check passed: " + pyOut.trim());
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log("PASS test_exp03_mandelbox.mjs (" + checks + " checks) recipeHash=" + report.recipeHash + " resultHash=" + report.resultHash);
