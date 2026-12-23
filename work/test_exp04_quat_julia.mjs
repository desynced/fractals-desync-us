#!/usr/bin/env node
/* End-to-end test suite for EXP-04-001 (Quaternion Julia noncommutative Jacobian).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  buildDefaultExp04Recipe,
  checkVec4Dim,
  checkMat4Dim,
  evalQuatJuliaFullF64,
  evalQuatJuliaScalarF32,
  summarizeExp04,
} from "../site/fractals/experiments/entries/exp04_quat_julia.js";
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

// 1. B27 sweep & parameter validation
{
  const base = buildDefaultExp04Recipe();
  ok(validateExperimentRecipe(base).ok, "default EXP-04-001 recipe valid");

  const badPreset = structuredClone(base);
  badPreset.sweep[0].values = ["classic", "unknown"];
  ok(!validateExperimentRecipe(badPreset).ok, "B27: invalid cPreset rejected");

  const badSlice = structuredClone(base);
  badSlice.sweep[1].values = [0.0, 2.5];
  ok(!validateExperimentRecipe(badSlice).ok, "B27: out-of-range sliceZ rejected");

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
eq(report.status, "PASS", "default EXP-04-001 report PASS");
eq(report.completedSamples, 24, "24 samples (3x2x4)");
ok(report.summary.invariants.allFdJacobianVerified, "allFdJacobianVerified");
ok(report.summary.invariants.allScalarBoundsHold, "allScalarBoundsHold");
ok(report.summary.invariants.allF64Finite, "allF64Finite");
ok(!Object.hasOwn(report.summary.pooledDescriptive, "wilson95"), "no pooled wilson95");

const val = verifyExperimentReportIntegrity(report);
ok(val.ok, "validateReport PASS: " + JSON.stringify(val.errors));

const report2 = await runExperiment(recipe);
eq(report.recipeHash, report2.recipeHash, "deterministic recipeHash");
eq(report.resultHash, report2.resultHash, "deterministic resultHash");

// 3. B26 adversarial tests: tampered sample -> SAMPLE_INCONSISTENT; forged sampleSeed
{
  const tampered = structuredClone(report);
  tampered.results[0].jacMarchDisagrees = !tampered.results[0].jacMarchDisagrees;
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

// 4. B33 NaN/Infinity injection + Refinement C dimension mismatch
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

// 5. CLI run, validate, export + Python independent cross-check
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
  ok(csvText.includes("anisotropyRatio") && csvText.includes("\r\n"), "CSV export valid RFC 4180");
  const texText = fs.readFileSync(outTex, "utf8");
  ok(texText.includes("\\begin{tikzpicture}"), "LaTeX export valid");

  const pyOut = execFileSync("python3", [path.join(ROOT, "work", "test_exp04_cross_check.py")], { encoding: "utf8" });
  ok(pyOut.includes("PASS test_exp04_cross_check.py"), "Python cross-check passed: " + pyOut.trim());
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log("PASS test_exp04_quat_julia.mjs (" + checks + " checks) recipeHash=" + report.recipeHash + " resultHash=" + report.resultHash);
