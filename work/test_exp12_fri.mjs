/* Unit, invariant, strict-validation, N03, adversarial mutation, CLI, and Python
 * cross-check suite for EXP-12-001 (ZK-STARK / FRI Polynomial Folding over F_p).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { fileURLToPath } from "node:url";
import {
  EXP12_ID,
  isValidExp12Prime,
  findPrimitiveRootOfUnity,
  buildDomainPowersFp,
  evalPolyHornerFp,
  friButterflyFoldLayerFp,
  foldTowerButterflyFp,
  foldTowerCoeffOracleFp,
  inverseDftDegreeOracleFp,
  isConstantLayerFp,
  exactConditionalQueryProbabilities,
  classifyF64BoundDiagnostics,
  summarizeExp12,
  evaluateExp12Status,
} from "../site/fractals/experiments/entries/exp12_fri.js";
import {
  getExperimentById, createDefaultRecipe, listResearchExperiments,
} from "../site/fractals/experiments/registry.js";
import {
  validateExperimentRecipe, verifyExperimentReportIntegrity,
} from "../site/fractals/experiments/schema.js";
import { runExperiment, ExperimentRecipeError } from "../site/fractals/experiments/runner.js";
import { computeDeterministicResultHash } from "../site/fractals/experiments/provenance.js";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

let checks = 0;
function ok(cond, msg) {
  checks++;
  if (!cond) throw new Error("FAIL: " + msg);
}
function eq(a, b, msg) {
  checks++;
  if (a !== b) throw new Error("FAIL: " + msg + " (got " + JSON.stringify(a) + ", expected " + JSON.stringify(b) + ")");
}

// ------------------------------------------------------------ 1. Registry & honest NOT_IMPLEMENTED statuses
{
  const exp12 = getExperimentById(EXP12_ID);
  ok(exp12 && exp12.implemented === true && exp12.status === "IMPLEMENTED", "EXP-12-001 is IMPLEMENTED in registry");
  const implementedIds = new Set(["EXP-01-001", "EXP-02-001", "EXP-03-001", "EXP-04-001", "EXP-05-001", "EXP-06-001", "EXP-07-001", "EXP-08-001", "EXP-09-001", "EXP-10-001", "EXP-11-001", "EXP-12-001", "EXP-13-001", "EXP-14-001"]);
  for (const e of listResearchExperiments()) {
    if (implementedIds.has(e.id)) eq(e.status, "IMPLEMENTED", e.id + " is IMPLEMENTED");
    else eq(e.status, "NOT_IMPLEMENTED", e.id + " remains NOT_IMPLEMENTED");
  }
}

// ------------------------------------------------------------ 2. Exact F_p root of unity, butterfly vs coeff oracle & inverse DFT
{
  const p = 65537n;
  const N = 32;
  const { omega, rootOrderExact } = findPrimitiveRootOfUnity(65537, N);
  ok(rootOrderExact, "primitive 32nd root of unity in F_65537 has exact order 32");
  const dom0 = buildDomainPowersFp(omega, N, p);
  const coeffs = [3n, 17n, 42n, 9n, 100n, 5n, 88n, 12n];
  const eval0 = dom0.map((x) => evalPolyHornerFp(coeffs, x, p));
  const betas = [11n, 29n, 53n];
  const bTower = foldTowerButterflyFp(eval0, omega, betas, p);
  const cOracle = foldTowerCoeffOracleFp(coeffs, omega, N, betas, p);
  ok(isConstantLayerFp(bTower[3]), "honest 3-round butterfly fold ends in constant layer");
  eq(bTower[3][0], cOracle.finalConst, "butterfly final constant matches coefficient oracle");
  ok(inverseDftDegreeOracleFp(eval0, omega, 8, p).lowDegree, "inverse DFT confirms degree < 8");
}

// ------------------------------------------------------------ 3. Strict canonical parameter validation
{
  ok(isValidExp12Prime(65537, 64), "65537 valid for N=64");
  ok(isValidExp12Prime(257, 64), "257 valid for N=64");
  ok(!isValidExp12Prime(259, 16), "composite 259 rejected");
  ok(!isValidExp12Prime(263, 16), "non-2-adic prime 263 rejected");

  const badDom = createDefaultRecipe(EXP12_ID);
  badDom.sweep = [{ name: "domainSize", values: [24] }, { name: "corruptionCount", values: [0] }];
  ok(!validateExperimentRecipe(badDom).ok, "non-power-of-2 domainSize=24 rejected");

  const badRate = createDefaultRecipe(EXP12_ID);
  badRate.parameters.rateDenom = 6;
  ok(!validateExperimentRecipe(badRate).ok, "rateDenom=6 rejected");

  const badAxis = createDefaultRecipe(EXP12_ID);
  badAxis.sweep.push({ name: "extra", values: [1] });
  ok(!validateExperimentRecipe(badAxis).ok, "unknown sweep axis rejected");

  // B27 regression tests: full Cartesian sweep validation
  const bad337 = createDefaultRecipe(EXP12_ID);
  bad337.parameters.prime = 337;
  bad337.sweep = [{ name: "domainSize", values: [32] }, { name: "corruptionCount", values: [0] }];
  const res337 = validateExperimentRecipe(bad337);
  ok(!res337.ok && res337.errors.some((e) => e.code === "DOMAIN_NOT_DIVIDING_PRIME_MINUS_1"),
    "B27: { prime: 337, domainSize: 32 } rejected because 32 does not divide 336");

  const badCorruptGe = createDefaultRecipe(EXP12_ID);
  badCorruptGe.sweep = [{ name: "domainSize", values: [16] }, { name: "corruptionCount", values: [16] }];
  const resCorruptGe = validateExperimentRecipe(badCorruptGe);
  ok(!resCorruptGe.ok && resCorruptGe.errors.some((e) => e.code === "CORRUPTION_EXCEEDS_DOMAIN"),
    "B27: corruptionCount >= domainSize rejected without silent clamping");

  const badHighDeg = createDefaultRecipe(EXP12_ID);
  badHighDeg.parameters.mode = "high-degree";
  badHighDeg.sweep = [{ name: "domainSize", values: [32] }, { name: "corruptionCount", values: [0, 4] }];
  const resHighDeg = validateExperimentRecipe(badHighDeg);
  ok(!resHighDeg.ok && resHighDeg.errors.some((e) => e.code === "HIGH_DEGREE_NONZERO_CORRUPTION"),
    "B27: high-degree mode rejects positive corruptionCount instead of silently collapsing");

  const okHighDeg = createDefaultRecipe(EXP12_ID);
  okHighDeg.parameters.mode = "high-degree";
  okHighDeg.sweep = [{ name: "domainSize", values: [32] }, { name: "corruptionCount", values: [0] }];
  ok(validateExperimentRecipe(okHighDeg).ok, "B27: explicit high-degree mode with corruptionCount=[0] accepted");
}

// ------------------------------------------------------------ 4. N03: independent executionStatus vs outputDisagrees
{
  const okDiag = classifyF64BoundDiagnostics(0.5, 0.5);
  eq(okDiag.executionStatus, "OK", "normal bound status OK");
  eq(okDiag.disagrees, false, "normal bound agrees");

  // OUT_OF_UNIT_INTERVAL status preserved even if compared to identical value (disagrees === false)
  const oobDiag = classifyF64BoundDiagnostics(1.05, 1.05);
  eq(oobDiag.executionStatus, "OUT_OF_UNIT_INTERVAL", "N03: OUT_OF_UNIT_INTERVAL preserved independently of disagrees");
  eq(oobDiag.disagrees, false, "N03: disagrees remains false when values match");

  const nanDiag = classifyF64BoundDiagnostics(Number.NaN, 0.5);
  eq(nanDiag.executionStatus, "NONFINITE_VALUE", "N03: NaN classified as NONFINITE_VALUE");
}

// ------------------------------------------------------------ 5. Adversarial mutation tests (4 substantive mutations)
{
  const p = 65537n;
  const N = 32;
  const { omega } = findPrimitiveRootOfUnity(65537, N);
  const dom0 = buildDomainPowersFp(omega, N, p);
  const coeffs = [5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n];
  const eval0 = dom0.map((x) => evalPolyHornerFp(coeffs, x, p));
  const beta = 37n;
  const cOracle = foldTowerCoeffOracleFp(coeffs, omega, N, [beta], p);

  // Mutation (a): omit x^{-1} in butterfly 2x denominator -> caught by coefficient oracle
  const H = N >> 1;
  const inv2 = (p + 1n) >> 1n;
  const brokenFold = [];
  for (let i = 0; i < H; i++) {
    const fEven = ((eval0[i] + eval0[i + H]) * inv2) % p;
    const fOddBad = (((eval0[i] - eval0[i + H] + p) % p) * inv2) % p; // missing x^{-1}!
    brokenFold.push((fEven + beta * fOddBad) % p);
  }
  ok(brokenFold.some((v, i) => v !== cOracle.layers[1][i]),
    "Mutation (a): omitting x^{-1} in butterfly denominator caught by independent coefficient oracle");

  // Mutation (b): corrupt 1 leaf in eval0 -> caught by inverse DFT degree oracle & terminal constant check
  const badEval = eval0.slice();
  badEval[0] = (badEval[0] + 1n) % p;
  eq(inverseDftDegreeOracleFp(badEval, omega, 8, p).lowDegree, false,
    "Mutation (b): single-point leaf corruption caught by independent inverse DFT oracle");
  const badTower = foldTowerButterflyFp(badEval, omega, [11n, 29n, 53n], p);
  eq(isConstantLayerFp(badTower[3]), false,
    "Mutation (b2): single-point leaf corruption breaks terminal constant layer");

  // Mutation (c): wrong root of unity (omega^2 has order N/2, not N) -> root order check rejects
  const halfOmega = (omega * omega) % p;
  const fakeOrderOk = (halfOmega ** 32n) % p === 1n && (halfOmega ** 16n) % p === (p - 1n);
  eq(fakeOrderOk, false, "Mutation (c): order-N/2 root rejected by exact primitive root order check");

  // Mutation (d): tampered summary invariant -> evaluateExp12Status returns FAIL
  const defRep = await runExperiment(createDefaultRecipe(EXP12_ID));
  const badSum = structuredClone(defRep.summary);
  badSum.invariants.allCoeffOracleMatch = false;
  eq(evaluateExp12Status(badSum).status, "FAIL", "Mutation (d): failed coeff oracle invariant evaluates to FAIL");

  // B28 regression test: exact F_257, N=16, f=0, beta=1, x=-1 fold-cancellation counterexample
  {
    const p257 = 257n;
    const N16 = 16;
    const H8 = 8;
    const { omega: om16 } = findPrimitiveRootOfUnity(257, N16);
    const dom16 = buildDomainPowersFp(om16, N16, p257);
    eq(dom16[0], 1n, "B28 setup: dom0[0] == 1");
    eq(dom16[H8], 256n, "B28 setup: dom0[H] == -1 mod 257");
    const honestZero = new Array(N16).fill(0n);
    const honestFold1 = friButterflyFoldLayerFp(honestZero, om16, 1n, p257);
    // Corrupt ONLY x = -1 (index H8) by delta = 7; with beta = 1, fEven + 1*fOdd = (0+7)/2 + 1*(0-7)/(2*1) = 0!
    const liveCancel = honestZero.slice();
    liveCancel[H8] = 7n;
    const liveFold1 = friButterflyFoldLayerFp(liveCancel, om16, 1n, p257);
    let mismatches = 0;
    for (let j = 0; j < H8; j++) if (liveFold1[j] !== honestFold1[j]) mismatches++;
    eq(mismatches, 0, "B28 counterexample: F_257, N=16, f=0, beta=1, x=-1 yields firstFoldMismatchCount M=0");
    const probs = exactConditionalQueryProbabilities(mismatches, H8, 4);
    eq(probs.acceptanceRational, "1/1", "B28 counterexample: exact conditional acceptance is 1/1 (100%)");
    eq(probs.rejectionRational, "0/1", "B28 counterexample: exact conditional rejection is 0/1 (0%)");
    eq(probs.acceptanceProbability, 1, "B28 counterexample: numeric conditional acceptance is 1.0");
    eq(probs.rejectionProbability, 0, "B28 counterexample: numeric conditional rejection is 0.0");
  }

  // B35 regression test: tiny positive probability 2^-80 must NOT underflow to 0 and zero vs nonzero must be distinguished
  {
    const tiny = exactConditionalQueryProbabilities(31, 32, 16);
    eq(tiny.accNum, 1n, "B35: exactConditionalQueryProbabilities(31, 32, 16) accNum === 1n");
    eq(tiny.accDen, 1208925819614629174706176n, "B35: exactConditionalQueryProbabilities(31, 32, 16) accDen === 2^80");
    eq(tiny.acceptanceRational, "1/1208925819614629174706176", "B35: exact rational string 1/2^80");
    ok(tiny.acceptanceProbability > 0, "B35: acceptanceProbability > 0 (no 64-bit shift underflow to 0)");
    eq(tiny.acceptanceProbability, 2 ** -80, "B35: acceptanceProbability === 2 ** -80");
    eq(classifyF64BoundDiagnostics(0, 2 ** -80).disagrees, true, "B35: zero vs 2^-80 must disagree");
    eq(classifyF64BoundDiagnostics(2 ** -80, 0).disagrees, true, "B35: 2^-80 vs zero must disagree");
    eq(classifyF64BoundDiagnostics(2 ** -80, 2 ** -80).disagrees, false, "B35: identical 2^-80 agrees");
    eq(classifyF64BoundDiagnostics(2 ** -80, 2 ** -79).disagrees, true, "B35: 2^-80 vs 2^-79 disagrees under relative tolerance");
    eq(classifyF64BoundDiagnostics(0, 0).disagrees, false, "B35: 0 vs 0 agrees");
  }

  // B29 regression test: F_257, N=16, d=4, g(x) = (x-1)(x-2)(x-4) has 13 corruptions from f=0 and lands on an alternate valid RS codeword
  {
    const p257 = 257n;
    const N16 = 16;
    const d4 = 4;
    const { omega: om16 } = findPrimitiveRootOfUnity(257, N16);
    const dom16 = buildDomainPowersFp(om16, N16, p257);
    const gEval = dom16.map((x) => {
      const a = (x - 1n + p257) % p257;
      const b = (x - 2n + p257) % p257;
      const c = (x - 4n + p257) % p257;
      return (((a * b) % p257) * c) % p257;
    });
    const distFromZero = gEval.filter((v) => v !== 0n).length;
    eq(distFromZero, 13, "B29: g(x)=(x-1)(x-2)(x-4) has Hamming distance 13 = d_min = N - d + 1 from f=0");
    const inv = inverseDftDegreeOracleFp(gEval, om16, d4, p257);
    eq(inv.lowDegree, true, "B29: inverse DFT recognizes g(x) as a valid alternate degree-3 RS codeword");
    // Verify summarizeExp12 treats landedOnAlternateCodeword as a valid observed outcome, not an invariant failure
    const synthSample = Object.assign({}, defRep.results[0], {
      domainSize: 16,
      rateDenom: 4,
      degreeBound: 4,
      corruptionCount: 13,
      plantedHammingDistance: 13,
      relativeDistance: 13 / 16,
      inverseNttLowDegree: true,
      landedOnAlternateCodeword: true,
      exactDegreeReject: false,
    });
    const synthSum = summarizeExp12([synthSample], defRep.recipe);
    eq(synthSum.invariants.allInverseNttConsistent, true, "B29: alternate valid codeword does not fail allInverseNttConsistent");
    eq(synthSum.pooledDescriptive.alternateCodewordCount, 1, "B29: alternateCodewordCount tracks observed alternate codeword");
    eq(evaluateExp12Status(synthSum).status, "PASS", "B29: report with alternate codeword evaluates to PASS");
  }
}

// ------------------------------------------------------------ 6. Full runner, determinism, stratified summaries & integrity fault injection
{
  const rep1 = await runExperiment(createDefaultRecipe(EXP12_ID));
  const rep2 = await runExperiment(createDefaultRecipe(EXP12_ID));
  eq(rep1.status, "PASS", "default EXP-12-001 PASS");
  eq(rep1.sampleCount, 24, "default EXP-12-001 has 24 samples");
  eq(rep1.recipeHash, rep2.recipeHash, "deterministic recipeHash");
  eq(rep1.resultHash, rep2.resultHash, "deterministic resultHash");
  ok(verifyExperimentReportIntegrity(rep1).ok, "default report passes integrity check");
  eq(rep1.summary.cellCount, 6, "6 stratified cells");
  ok(rep1.summary.pooledDescriptive.note.includes("Descriptive"), "pooledDescriptive explicitly labeled descriptive");
  ok(rep1.summary.pooledDescriptive.multiQueryRejectCount > rep1.summary.pooledDescriptive.singleQueryRejectCount,
    "multi-query FRI achieves strictly more rejections than single-query FRI");

  const tampered = structuredClone(rep1);
  tampered.results[0].queriesFailedCount += 1;
  tampered.resultHash = computeDeterministicResultHash(tampered);
  ok(!verifyExperimentReportIntegrity(tampered).ok, "tampered sample rejected by integrity verifier");

  const huge = createDefaultRecipe(EXP12_ID);
  huge.replicates = 9999;
  let rejected = false;
  try { await runExperiment(huge); } catch (err) { if (err instanceof ExperimentRecipeError) rejected = true; }
  ok(rejected, "oversized workload rejected with ExperimentRecipeError");
}

// ------------------------------------------------------------ 7. CLI run / validate / export + Python cross-check
{
  const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
  const cliPath = join(root, "cli", "fractals-cli.mjs");
  const fixturePath = join(root, "work", "fixtures", "exp12-reference-recipe.json");
  const tmp = mkdtempSync(join(tmpdir(), "exp12-cli-"));
  try {
    const repPath = join(tmp, "report.json");
    const runRes = spawnSync(process.execPath, [cliPath, "experiment", "run", "--recipe", fixturePath, "--out", repPath], { cwd: root, encoding: "utf8" });
    eq(runRes.status, 0, "CLI experiment run exits 0: " + runRes.stderr);

    const valRes = spawnSync(process.execPath, [cliPath, "experiment", "validate", repPath], { cwd: root, encoding: "utf8" });
    eq(valRes.status, 0, "CLI experiment validate exits 0: " + valRes.stderr);
    ok(valRes.stdout.includes("VALID") && valRes.stdout.includes("integrity ok"), "CLI validate reports VALID + integrity ok");

    const cliRep = JSON.parse(readFileSync(repPath, "utf8"));
    const directRep = await runExperiment(createDefaultRecipe(EXP12_ID));
    eq(cliRep.recipeHash, directRep.recipeHash, "CLI fixture recipeHash matches defaultRecipe");
    eq(cliRep.resultHash, directRep.resultHash, "CLI fixture resultHash matches defaultRecipe");

    for (const fmt of ["json", "csv", "tex"]) {
      const outPath = join(tmp, "export." + fmt);
      const expRes = spawnSync(process.execPath, [cliPath, "experiment", "export", repPath, "--format", fmt, "--out", outPath], { cwd: root, encoding: "utf8" });
      eq(expRes.status, 0, "CLI export --format " + fmt + " exits 0: " + expRes.stderr);
      const raw = readFileSync(outPath, "utf8");
      if (fmt === "json") eq(JSON.parse(raw).resultHash, cliRep.resultHash, "JSON export preserves resultHash");
      else if (fmt === "csv") ok(raw.includes("\r\n") && raw.includes("multiQueryReject"), "CSV export RFC 4180 + columns");
      else if (fmt === "tex") ok(raw.includes("\\begin{table}") && raw.includes("\\begin{tikzpicture}"), "LaTeX export table + PGFPlots");
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  const pyCheck = spawnSync("python3", ["--version"], { encoding: "utf8" });
  if (pyCheck.status === 0) {
    const pyScript = join(root, "work", "test_exp12_cross_check.py");
    const pyRes = spawnSync("python3", [pyScript], { cwd: root, encoding: "utf8" });
    eq(pyRes.status, 0, "Python cross-check exited non-zero: " + pyRes.stderr + pyRes.stdout);
    ok(pyRes.stdout.includes("PASS test_exp12_cross_check.py"), "Python cross-check reported PASS");
  }
}

console.log("PASS test_exp12_fri.mjs (" + checks + " checks)");


