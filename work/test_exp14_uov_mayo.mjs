/* Unit, invariant, strict validation, N03, adversarial mutation, CLI & Python
 * cross-check test suite for EXP-14-001 (UOV and MAYO).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { getExperimentById, listResearchExperiments } from "../site/fractals/experiments/registry.js";
import { runExperiment } from "../site/fractals/experiments/runner.js";
import { verifyExperimentReportIntegrity } from "../site/fractals/experiments/schema.js";
import {
  EXP14_ID,
  EXP14_PROFILES,
  buildDefaultExp14Recipe,
  fqMatMul,
  fqMatTranspose,
  fqMatVec,
  fqEvalQuadForm,
  buildMayoEmulators,
  evalPublicWhippedMayo,
  verifyOilSubspaceOracle,
  generateTrapdoorKeypair,
  buildUnwhippedLinearSystem,
  buildWhippedMayoLinearSystem,
  fqSolveLinear,
  evaluateRealSliceF64Diagnostic,
  runRealSliceOilCheck,
  summarizeExp14,
  evaluateExp14Status,
  isCanonicalTol,
} from "../site/fractals/experiments/entries/exp14_uov_mayo.js";
import { createPrng } from "../site/fractals/experiments/prng.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CLI = path.join(ROOT, "cli", "fractals-cli.mjs");
const FIXTURE = path.join(ROOT, "work", "fixtures", "exp14-reference-recipe.json");

let checks = 0;
function ok(cond, msg) {
  checks++;
  if (!cond) throw new Error("FAIL: " + msg);
}
function eq(a, b, msg) {
  checks++;
  if (a !== b) throw new Error("FAIL: " + msg + " (got " + JSON.stringify(a) + ", expected " + JSON.stringify(b) + ")");
}

// 1. Registry & unimplemented isolation (6 implemented: 07, 09, 11, 12, 13, 14; 8 unimplemented)
const exp14 = getExperimentById(EXP14_ID);
ok(exp14 && exp14.status === "IMPLEMENTED" && exp14.implemented === true, "EXP-14-001 registered as IMPLEMENTED");
const implementedIds = new Set(["EXP-01-001", "EXP-02-001", "EXP-03-001", "EXP-04-001", "EXP-05-001", "EXP-06-001", "EXP-07-001", "EXP-08-001", "EXP-09-001", "EXP-10-001", "EXP-11-001", "EXP-12-001", "EXP-13-001", "EXP-14-001"]);
const allResearch = listResearchExperiments();
eq(allResearch.length, 14, "14 total research experiments");
const unimpl = allResearch.filter((e) => !implementedIds.has(e.id));
eq(unimpl.length, 0, "0 unimplemented research entries remain");
for (const e of unimpl) eq(e.status, "NOT_IMPLEMENTED", e.id + " remains NOT_IMPLEMENTED");

// 2. Canonical parameter & N03 diagnostic independence tests
ok(isCanonicalTol(0.0001), "0.0001 canonical");
ok(isCanonicalTol(0.000001), "0.000001 canonical");
ok(isCanonicalTol(0.01), "0.01 canonical");
ok(!isCanonicalTol(0.0001234), "7-decimal tol rejected");
ok(!isCanonicalTol(0), "0 tol rejected");
ok(!isCanonicalTol(0.02), "0.02 tol rejected");

const n03OkAgree = evaluateRealSliceF64Diagnostic(1e-9, 1e-4);
eq(n03OkAgree.executionStatus, "OK", "N03 OK agree status");
eq(n03OkAgree.disagrees, false, "N03 OK agree disagrees=false");

const n03OkDisagree = evaluateRealSliceF64Diagnostic(0.005, 1e-4);
eq(n03OkDisagree.executionStatus, "OK", "N03 OK disagree preserves executionStatus=OK");
eq(n03OkDisagree.disagrees, true, "N03 OK disagree flags disagrees=true");

const n03NaN = evaluateRealSliceF64Diagnostic(Number.NaN, 1e-4);
eq(n03NaN.executionStatus, "NONFINITE_VALUE", "N03 NaN status");
eq(n03NaN.disagrees, true, "N03 NaN disagrees=true");

const n03Neg = evaluateRealSliceF64Diagnostic(-1e-6, 1e-4);
eq(n03Neg.executionStatus, "NEGATIVE_VALUE", "N03 negative status");
eq(n03Neg.disagrees, true, "N03 negative disagrees=true");

// 3. Default recipe run & validation
const recipe = buildDefaultExp14Recipe();
const report = await runExperiment(recipe);
eq(report.status, "PASS", "default EXP-14-001 run PASS");
eq(report.completedSamples, 24, "24 samples");
eq(report.summary.cellCount, 4, "4 stratified cells");
ok(report.summary.invariants.allOilZero, "allOilZero");
ok(report.summary.invariants.allOilOraclePass, "allOilOraclePass");
ok(report.summary.invariants.allSolvedVerifyPublic, "allSolvedVerifyPublic");
ok(report.summary.invariants.allExactRealOilVanish, "allExactRealOilVanish");
ok(!Object.hasOwn(report.summary.pooledDescriptive, "wilson95"), "no pooled inferential wilson95");

const val = await verifyExperimentReportIntegrity(report);
ok(val.ok, "validateReport PASS: " + JSON.stringify(val.errors));

// Repeatability check
const report2 = await runExperiment(recipe);
eq(report.recipeHash, report2.recipeHash, "deterministic recipeHash");
eq(report.resultHash, report2.resultHash, "deterministic resultHash");

// 4. Four substantive adversarial mutation tests
{
  // Mutation 1: Inject nonzero Oil-Oil entry F[0][v][v] = 1n -> caught by BOTH U^T P_i U and independent oracle
  const prng = createPrng(4242);
  const prof = EXP14_PROFILES.uov;
  const kp = generateTrapdoorKeypair(prof, 17, prng);
  ok(verifyOilSubspaceOracle(kp.P, kp.U, kp.q).pass, "clean keypair passes oil oracle");
  const Fbad = kp.F.map((M) => M.map((row) => row.slice()));
  Fbad[0][prof.v][prof.v] = 1n;
  const Tt = fqMatTranspose(kp.T);
  const Pbad = Fbad.map((Fi) => fqMatMul(fqMatMul(Tt, Fi, kp.q), kp.T, kp.q));
  const oracleBad = verifyOilSubspaceOracle(Pbad, kp.U, kp.q);
  eq(oracleBad.pass, false, "Mutation 1: nonzero M_OO entry caught by independent oil oracle");
}

{
  // Mutation 2: Corrupt Tinv entry when mapping signature s = Tinv * y -> caught by public P(s) == t oracle
  const prng = createPrng(9001);
  const prof = EXP14_PROFILES.uov;
  const kp = generateTrapdoorKeypair(prof, 31, prng);
  const target = Array.from({ length: prof.m }, () => BigInt(prng.nextInt(31)));
  let solved = false;
  for (let att = 0; att < 12; att++) {
    const vVec = Array.from({ length: prof.v }, () => BigInt(prng.nextInt(31)));
    const sys = buildUnwhippedLinearSystem(kp.F, vVec, target, prof, kp.q);
    const res = fqSolveLinear(sys.L, sys.rhs, kp.q);
    if (res.solvable) {
      const y = vVec.concat(res.solution);
      const sGood = fqMatVec(kp.Tinv, y, kp.q);
      ok(kp.P.every((Pi, i) => fqEvalQuadForm(Pi, sGood, kp.q) === target[i]), "clean UOV signature verifies");
      const TinvBad = kp.Tinv.map((row) => row.slice());
      TinvBad[0][0] = (TinvBad[0][0] + 1n) % kp.q;
      const sBad = fqMatVec(TinvBad, y, kp.q);
      const badOk = kp.P.every((Pi, i) => fqEvalQuadForm(Pi, sBad, kp.q) === target[i]);
      eq(badOk, false, "Mutation 2: corrupted Tinv caught by independent public P(s) == t oracle");
      solved = true;
      break;
    }
  }
  ok(solved, "Mutation 2 found solvable UOV vinegar");
}

{
  // Mutation 3: Break MAYO whipping emulator E12 -> caught by independent public P*(s1, s2) == t oracle
  const prng = createPrng(7777);
  const prof = EXP14_PROFILES.mayo;
  const kp = generateTrapdoorKeypair(prof, 31, prng);
  const E = buildMayoEmulators(prof.m, kp.q);
  const target = Array.from({ length: prof.m }, () => BigInt(prng.nextInt(31)));
  let solved = false;
  for (let att = 0; att < 12; att++) {
    const v1 = Array.from({ length: prof.v }, () => BigInt(prng.nextInt(31)));
    const v2 = Array.from({ length: prof.v }, () => BigInt(prng.nextInt(31)));
    const sys = buildWhippedMayoLinearSystem(kp.F, E, v1, v2, target, prof, kp.q);
    const res = fqSolveLinear(sys.L, sys.rhs, kp.q);
    if (res.solvable) {
      const s1 = fqMatVec(kp.Tinv, v1.concat(res.solution.slice(0, prof.o)), kp.q);
      const s2 = fqMatVec(kp.Tinv, v2.concat(res.solution.slice(prof.o)), kp.q);
      const goodOut = evalPublicWhippedMayo(kp.P, E, s1, s2, kp.q);
      ok(goodOut.every((v, i) => v === target[i]), "clean MAYO whipped signature verifies");
      const Ebad = { E11: E.E11, E12: Array.from({ length: prof.m }, () => new Array(prof.m).fill(0n)), E22: E.E22 };
      const badOut = evalPublicWhippedMayo(kp.P, Ebad, s1, s2, kp.q);
      ok(!badOut.every((v, i) => v === target[i]), "Mutation 3: zeroed MAYO E12 emulator caught by public oracle");
      solved = true;
      break;
    }
  }
  ok(solved, "Mutation 3 found solvable MAYO vinegar pair");
}

{
  // Mutation 4: Tamper sample invariant -> caught by evaluateExp14Status and validateReport
  const tampered = JSON.parse(JSON.stringify(report));
  tampered.results[0].publicVerifyPass = false;
  const tamperedSum = summarizeExp14(tampered.results, tampered.recipe);
  const tamperedEval = evaluateExp14Status(tamperedSum);
  eq(tamperedEval.status, "FAIL", "Mutation 4: tampered publicVerifyPass evaluates to FAIL");
  const vTampered = await verifyExperimentReportIntegrity(tampered);
  eq(vTampered.ok, false, "Mutation 4: tampered report rejected by validateReport");
}

// B33 mutation test: inject NaN / Infinity intermediate matrix entry directly into runRealSliceOilCheck
{
  const prngB33 = createPrng(3333);
  const prof = EXP14_PROFILES.uov;
  const kp = generateTrapdoorKeypair(prof, 31, prngB33);
  const nanMats = kp.F.map((Fi) => Fi.map((row) => row.map((x) => Number(x))));
  nanMats[0][0][0] = Number.NaN;
  const nanRes = runRealSliceOilCheck(kp.F, prof, createPrng(4444), 0.0001, { f64Matrices: nanMats });
  eq(nanRes.f64ExecutionStatus, "NONFINITE_VALUE", "B33(a): injected NaN matrix entry propagates to NONFINITE_VALUE (never masked)");
  eq(nanRes.f64Disagrees, true, "B33(a): injected NaN sets f64Disagrees=true");

  const infMats = kp.F.map((Fi) => Fi.map((row) => row.map((x) => Number(x))));
  infMats[1][0][1] = Number.POSITIVE_INFINITY;
  const infRes = runRealSliceOilCheck(kp.F, prof, createPrng(4444), 0.0001, { f64Matrices: infMats });
  eq(infRes.f64ExecutionStatus, "NONFINITE_VALUE", "B33(b): injected Infinity matrix entry propagates to NONFINITE_VALUE");
  eq(infRes.f64Disagrees, true, "B33(b): injected Infinity sets f64Disagrees=true");

  // N13: UOV cells explicitly mark unwhippedVsWhipped as N/A positive control
  const uovCell = report.summary.stratified.find((c) => c.schemeMode === "uov");
  const mayoCell = report.summary.stratified.find((c) => c.schemeMode === "mayo");
  eq(uovCell.pairedDiscordance.unwhippedVsWhipped.applicable, false, "N13: UOV unwhippedVsWhipped applicable=false");
  eq(uovCell.pairedDiscordance.unwhippedVsWhipped.role, "positive-control", "N13: UOV unwhippedVsWhipped role=positive-control");
  eq(mayoCell.pairedDiscordance.unwhippedVsWhipped.applicable, true, "N13: MAYO unwhippedVsWhipped applicable=true");
}

// 5. CLI run, validate, export (JSON/CSV/LaTeX) + Python independent cross-check
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "exp14-test-"));
try {
  const outJson = path.join(tmpDir, "report.json");
  const outCsv = path.join(tmpDir, "report.csv");
  const outTex = path.join(tmpDir, "report.tex");
  execFileSync("node", [CLI, "experiment", "run", "--recipe", FIXTURE, "--out", outJson], { stdio: "pipe" });
  execFileSync("node", [CLI, "experiment", "validate", outJson], { stdio: "pipe" });
  execFileSync("node", [CLI, "experiment", "export", outJson, "--format", "csv", "--out", outCsv], { stdio: "pipe" });
  execFileSync("node", [CLI, "experiment", "export", outJson, "--format", "tex", "--out", outTex], { stdio: "pipe" });
  const cliRep = JSON.parse(fs.readFileSync(outJson, "utf8"));
  eq(cliRep.recipeHash, report.recipeHash, "CLI recipeHash == in-process recipeHash");
  eq(cliRep.resultHash, report.resultHash, "CLI resultHash == in-process resultHash");
  const csvText = fs.readFileSync(outCsv, "utf8");
  ok(csvText.includes("publicVerifyPass") && csvText.includes("\r\n"), "CSV export valid RFC 4180");
  const texText = fs.readFileSync(outTex, "utf8");
  ok(texText.includes("\\begin{tikzpicture}"), "LaTeX export valid");

  // Auto-invoke independent Python cross-check
  const pyOut = execFileSync("python3", [path.join(ROOT, "work", "test_exp14_cross_check.py")], { encoding: "utf8" });
  ok(pyOut.includes("PASS test_exp14_cross_check.py"), "Python cross-check passed: " + pyOut.trim());
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log("PASS test_exp14_uov_mayo.mjs (" + checks + " checks)");




