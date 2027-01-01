/* Unit, invariant, strict-validation, N03, mutation, CLI, and Python cross-check
 * suite for EXP-09-001 (Supersingular Isogeny Expander).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { fileURLToPath } from "node:url";
import {
  EXP09_ID,
  RAMANUJAN_BOUND,
  EXP09_F64_WALK_EXECUTION_STATUS_CODES,
  EXP09_F64_WALK_DISAGREE_REASON_CODES,
  EXP09_F64_SPECTRAL_EXECUTION_STATUS_CODES,
  isPrimeInt,
  isValidExp09Prime,
  isExactSixDecimalGrid,
  expectedSupersingularCount,
  buildSupersingularGraphExact,
  hasseInvariantSupersingularOracle,
  velu2IsogenyNeighborsOracle,
  verifyGraphWithIndependentOracles,
  computeSymmetricSpectrum,
  exactWalkDistribution,
  f64WalkDistribution,
  classifyF64WalkExecutionStatus,
  classifyF64WalkDisagreement,
  summarizeExp09,
  evaluateExp09Status,
} from "../site/fractals/experiments/entries/exp09_isogeny.js";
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
function near(a, b, tol, msg) {
  checks++;
  if (typeof a !== "number" || typeof b !== "number" || Math.abs(a - b) > tol) {
    throw new Error("FAIL: " + msg + " (got " + a + ", expected " + b + " +/- " + tol + ")");
  }
}

// ------------------------------------------------------------ 1. Registry & honest NOT_IMPLEMENTED statuses
{
  const exp09 = getExperimentById(EXP09_ID);
  ok(exp09 && exp09.implemented === true && exp09.status === "IMPLEMENTED", "EXP-09-001 is IMPLEMENTED in registry");
  const all = listResearchExperiments();
  eq(all.length, 14, "14 research experiments registered");
  for (const e of all) {
    if (true) {
      eq(e.status, "IMPLEMENTED", e.id + " is IMPLEMENTED");
    } else {
      eq(e.status, "NOT_IMPLEMENTED", e.id + " remains NOT_IMPLEMENTED");
    }
  }
}

// ------------------------------------------------------------ 2. Exact F_{p^2} graph, Eichler-Deuring mass & independent Hasse + Velu oracles
{
  for (const p of [11, 19, 23, 43, 47, 83, 131]) {
    const g = buildSupersingularGraphExact(p);
    eq(g.n, expectedSupersingularCount(p), "vertex count for p=" + p);
    ok(g.massFormulaExact, "Eichler-Deuring mass formula exact for p=" + p);
    ok(g.piReversibleExact, "exact pi-reversibility holds for p=" + p);
    const oracles = verifyGraphWithIndependentOracles(g);
    ok(oracles.hasseOracleMatch, "independent Hasse invariant oracle matches for p=" + p);
    ok(oracles.veluOracleMatch, "independent Velu 2-isogeny oracle matches for p=" + p);
    const spec = computeSymmetricSpectrum(g);
    eq(spec.executionStatus, "OK", "Jacobi eigensolver status OK for p=" + p);
    ok(spec.ramanujanSatisfied, "Ramanujan bound satisfied for p=" + p);
    near(spec.eigenvalues[0], 1.0, 1e-12, "top eigenvalue is 1 for p=" + p);
    ok(spec.eigenResidual < 1e-11, "eigenpair residual < 1e-11 for p=" + p);
    ok(spec.orthoResidual < 1e-11, "orthogonality residual < 1e-11 for p=" + p);
  }
}

// ------------------------------------------------------------ 3. Strict canonical parameter validation (B24 + primes)
{
  const b24Cases = [
    [0.15, true],
    [0.000001, true],
    [1, true],
    [0.0000005, false],
    [1e-16, false],
    [0.1500000000000001, false],
    [0.1 + 0.2, false],
  ];
  for (const [val, expected] of b24Cases) {
    eq(isExactSixDecimalGrid(val), expected, "B24 isExactSixDecimalGrid(" + val + ")");
    const rec = createDefaultRecipe(EXP09_ID);
    rec.parameters.tvThreshold = val;
    const v = validateExperimentRecipe(rec);
    eq(v.ok, expected, "recipe validation tvThreshold=" + val);
  }

  for (const [p, expected] of [[11, true], [19, true], [47, true], [503, true], [7, false], [13, false], [15, false], [17, false], [21, false], [507, false]]) {
    eq(isValidExp09Prime(p), expected, "isValidExp09Prime(" + p + ")");
    const rec = createDefaultRecipe(EXP09_ID);
    rec.sweep = [{ name: "prime", values: [p] }, { name: "walkSteps", values: [2] }];
    const v = validateExperimentRecipe(rec);
    eq(v.ok, expected, "recipe validation prime=" + p);
  }

  // Reject unknown sweep axis & invalid walkSteps
  const badAxis = createDefaultRecipe(EXP09_ID);
  badAxis.sweep.push({ name: "extra", values: [1] });
  ok(!validateExperimentRecipe(badAxis).ok, "unknown sweep axis rejected");

  const badSteps = createDefaultRecipe(EXP09_ID);
  badSteps.sweep = [{ name: "prime", values: [47] }, { name: "walkSteps", values: [0] }];
  ok(!validateExperimentRecipe(badSteps).ok, "walkSteps=0 rejected");
}

// ------------------------------------------------------------ 4. N03: executionStatus strictly independent of outputDisagrees
{
  const g = buildSupersingularGraphExact(47);
  const ex = exactWalkDistribution(g, 0, 4);
  const f64 = f64WalkDistribution(g, 0, 4);
  eq(classifyF64WalkExecutionStatus(f64), "OK", "normal f64 walk status is OK");
  eq(classifyF64WalkDisagreement(f64, ex.tvAutExact).disagrees, false, "normal f64 walk agrees with exact");

  // Execution failure (MASS_DRIFT) while tvAutF64 matches exact output (outputDisagrees === false)
  const syntheticMassDrift = {
    dist: f64.dist,
    tvAutF64: ex.tvAutExact,
    massDrift: 1e-6,
    maxRev: 0,
    nonFinite: false,
    massTol: 1e-11,
    revTol: 1e-11,
  };
  eq(classifyF64WalkExecutionStatus(syntheticMassDrift), "MASS_DRIFT",
    "N03: MASS_DRIFT executionStatus preserved even when tvAutF64 === tvAutExact");
  eq(classifyF64WalkDisagreement(syntheticMassDrift, ex.tvAutExact).disagrees, false,
    "N03: outputDisagrees remains false when output agrees despite MASS_DRIFT");

  // Spectral Jacobi iteration limit preserved independently
  const nonConvSpec = computeSymmetricSpectrum(g, { maxSweeps: 1, tol: 1e-15 });
  eq(nonConvSpec.executionStatus, "JACOBI_ITERATION_LIMIT",
    "N03: Jacobi iteration limit reported as JACOBI_ITERATION_LIMIT");
}

// ------------------------------------------------------------ 5. Adversarial mutation tests (4 substantive mutations)
{
  // Mutation (a): corrupt a Phi_2 edge multiplicity -> rejected by Velu oracle
  const gA = buildSupersingularGraphExact(47);
  const mutatedAdjA = gA.adjMat.map((r) => r.slice());
  // Move 1 edge weight from first non-zero entry to another column in row 0
  const srcCol = mutatedAdjA[0].findIndex((v) => v > 0);
  const dstCol = (srcCol + 1) % gA.n;
  mutatedAdjA[0][srcCol] -= 1;
  mutatedAdjA[0][dstCol] += 1;
  const oraclesA = verifyGraphWithIndependentOracles(Object.assign({}, gA, { adjMat: mutatedAdjA }));
  eq(oraclesA.veluOracleMatch, false, "Mutation (a): corrupted Phi_2 edge rejected by independent Velu oracle");

  // Mutation (b): force naive uniform stationary weights on p=47 (has j=0 and j=1728) -> breaks pi-reversibility
  const gB = buildSupersingularGraphExact(47);
  let unifReversible = true;
  for (let u = 0; u < gB.n && unifReversible; u++) {
    for (let v = u + 1; v < gB.n; v++) {
      if (gB.adjMat[u][v] !== gB.adjMat[v][u]) {
        unifReversible = false;
        break;
      }
    }
  }
  eq(unifReversible, false, "Mutation (b): naive uniform stationary law fails detailed balance on exceptional vertices");

  // Mutation (c): drop a supersingular vertex -> rejected by independent Hasse invariant oracle
  const gC = buildSupersingularGraphExact(47);
  const dropped = Object.assign({}, gC, { n: gC.n - 1, verts: gC.verts.slice(0, gC.n - 1) });
  const oraclesC = verifyGraphWithIndependentOracles(dropped);
  eq(oraclesC.hasseOracleMatch, false, "Mutation (c): dropped supersingular vertex rejected by Hasse oracle");

  // Mutation (d): inject non-Ramanujan spectrum / tampered summary -> evaluateExp09Status returns FAIL
  const defRep = await runExperiment(createDefaultRecipe(EXP09_ID));
  const tamperedSummary = structuredClone(defRep.summary);
  tamperedSummary.invariants.allRamanujanSatisfied = false;
  eq(evaluateExp09Status(tamperedSummary).status, "FAIL", "Mutation (d): Ramanujan violation evaluates to FAIL");
}

// ------------------------------------------------------------ 6. Full runner, determinism, stratified summaries, & integrity fault injection
{
  const rep1 = await runExperiment(createDefaultRecipe(EXP09_ID));
  const rep2 = await runExperiment(createDefaultRecipe(EXP09_ID));
  eq(rep1.status, "PASS", "default EXP-09-001 run PASS");
  eq(rep1.sampleCount, 36, "default EXP-09-001 has 36 samples");
  eq(rep1.recipeHash, rep2.recipeHash, "deterministic recipeHash");
  eq(rep1.resultHash, rep2.resultHash, "deterministic resultHash");
  ok(verifyExperimentReportIntegrity(rep1).ok, "default report passes full integrity check");
  eq(rep1.summary.cellCount, 9, "9 stratified (prime, walkSteps) cells");
  ok(rep1.summary.pooledDescriptive.note.includes("Descriptive"), "pooledDescriptive explicitly labeled descriptive");
  ok(rep1.summary.pooledDescriptive.autWithinThresholdCount > rep1.summary.pooledDescriptive.unifWithinThresholdCount,
    "Aut-weighted stationary law achieves strictly more mixed samples than naive uniform");

  // B26 adversarial test (a): modify a scientific sample -> recalculate summary -> recalculate resultHash -> must reject with SAMPLE_INCONSISTENT
  const tamperedFull = structuredClone(rep1);
  tamperedFull.results[0].tvAutExact = tamperedFull.results[0].tvAutExact > 0.5
    ? tamperedFull.results[0].tvAutExact - 0.01
    : tamperedFull.results[0].tvAutExact + 0.01;
  tamperedFull.summary = summarizeExp09(tamperedFull.results, tamperedFull.recipe);
  tamperedFull.resultHash = computeDeterministicResultHash(tamperedFull);
  const tamperedCheck = verifyExperimentReportIntegrity(tamperedFull);
  ok(!tamperedCheck.ok, "B26(a): tampered sample with recomputed summary and resultHash rejected");
  ok(tamperedCheck.errors.some((e) => e.code === "SAMPLE_INCONSISTENT"),
    "B26(a): rejection specifically reports SAMPLE_INCONSISTENT");

  // B26 adversarial test (b): separately forge sampleSeed -> recalculate summary and resultHash -> must reject
  const forgedSeed = structuredClone(rep1);
  const origSeed = forgedSeed.results[0].seed;
  forgedSeed.results[0].seed = (origSeed.startsWith("0") ? "1" : "0") + origSeed.slice(1);
  forgedSeed.summary = summarizeExp09(forgedSeed.results, forgedSeed.recipe);
  forgedSeed.resultHash = computeDeterministicResultHash(forgedSeed);
  const seedCheck = verifyExperimentReportIntegrity(forgedSeed);
  ok(!seedCheck.ok, "B26(b): forged sampleSeed with recomputed summary and resultHash rejected");

  // N08: coordinate-wise Float64 walk residual catches coordinate drift even when scalar TV matches
  const gN08 = buildSupersingularGraphExact(47);
  const exWalkN08 = exactWalkDistribution(gN08, 0, 2);
  const f64WalkN08 = f64WalkDistribution(gN08, 0, 2);
  const fakeDist = Float64Array.from(f64WalkN08.dist);
  fakeDist[0] += 1e-6;
  fakeDist[1] -= 1e-6;
  const fakeRes = Object.assign({}, f64WalkN08, { dist: fakeDist });
  const disN08 = classifyF64WalkDisagreement(fakeRes, exWalkN08.tvAutExact, exWalkN08.dist);
  ok(disN08.maxCoordProbResidual >= 1e-6 - 1e-12, "N08: maxCoordProbResidual captures coordinate-wise drift");
  eq(disN08.disagrees, true, "N08: coordinate-wise drift triggers f64WalkDisagrees even with matching scalar TV");

  // Refinement C: maxCoordProbResidual fails closed with explicit DIMENSION_MISMATCH on length mismatch or missing dist
  const shortRes = Object.assign({}, f64WalkN08, { dist: f64WalkN08.dist.slice(0, f64WalkN08.dist.length - 1) });
  const disShort = classifyF64WalkDisagreement(shortRes, exWalkN08.tvAutExact, exWalkN08.dist);
  eq(disShort.disagrees, true, "Refinement C: shorter f64Res.dist triggers disagrees=true");
  eq(disShort.reason, "DIMENSION_MISMATCH", "Refinement C: shorter f64Res.dist reports DIMENSION_MISMATCH");
  eq(disShort.maxCoordProbResidual, Number.POSITIVE_INFINITY, "Refinement C: shorter f64Res.dist sets maxCoordProbResidual=Infinity");

  const longDist = new Float64Array(f64WalkN08.dist.length + 1);
  longDist.set(f64WalkN08.dist);
  const longRes = Object.assign({}, f64WalkN08, { dist: longDist });
  const disLong = classifyF64WalkDisagreement(longRes, exWalkN08.tvAutExact, exWalkN08.dist);
  eq(disLong.disagrees, true, "Refinement C: longer f64Res.dist triggers disagrees=true");
  eq(disLong.reason, "DIMENSION_MISMATCH", "Refinement C: longer f64Res.dist reports DIMENSION_MISMATCH");

  const missingDistRes = Object.assign({}, f64WalkN08, { dist: null });
  const disMissing = classifyF64WalkDisagreement(missingDistRes, exWalkN08.tvAutExact, exWalkN08.dist);
  eq(disMissing.disagrees, true, "Refinement C: missing f64Res.dist triggers disagrees=true");
  eq(disMissing.reason, "DIMENSION_MISMATCH", "Refinement C: missing f64Res.dist reports DIMENSION_MISMATCH");

  // N09: unconverged Jacobi spectrum fails strict verified-spectrum invariant
  const unconvergedSpec = computeSymmetricSpectrum(gN08, { maxSweeps: 0 });
  eq(unconvergedSpec.converged, false, "N09: maxSweeps=0 reports jacobiConverged=false");
  eq(unconvergedSpec.executionStatus, "JACOBI_ITERATION_LIMIT", "N09: unconverged Jacobi reports JACOBI_ITERATION_LIMIT");
  const unconvSum = structuredClone(rep1.summary);
  unconvSum.invariants.allJacobiConverged = false;
  eq(evaluateExp09Status(unconvSum).status, "FAIL", "N09: unconverged Jacobi evaluates to FAIL");

  // Workload budget rejection
  const huge = createDefaultRecipe(EXP09_ID);
  huge.replicates = 9999;
  let rejected = false;
  try {
    await runExperiment(huge);
  } catch (err) {
    if (err instanceof ExperimentRecipeError) rejected = true;
  }
  ok(rejected, "oversized workload rejected with ExperimentRecipeError");
}

// ------------------------------------------------------------ 7. CLI run / validate / export (json, csv, tex) + Python cross-check
{
  const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
  const cliPath = join(root, "cli", "fractals-cli.mjs");
  const fixturePath = join(root, "work", "fixtures", "exp09-reference-recipe.json");
  const tmp = mkdtempSync(join(tmpdir(), "exp09-cli-"));
  try {
    const repPath = join(tmp, "report.json");
    const runRes = spawnSync(process.execPath, [cliPath, "experiment", "run", "--recipe", fixturePath, "--out", repPath], { cwd: root, encoding: "utf8" });
    eq(runRes.status, 0, "CLI experiment run exits 0: " + runRes.stderr);

    const valRes = spawnSync(process.execPath, [cliPath, "experiment", "validate", repPath], { cwd: root, encoding: "utf8" });
    eq(valRes.status, 0, "CLI experiment validate exits 0: " + valRes.stderr);
    ok(valRes.stdout.includes("VALID") && valRes.stdout.includes("integrity ok"), "CLI validate reports VALID + integrity ok");

    const cliRep = JSON.parse(readFileSync(repPath, "utf8"));
    const directRep = await runExperiment(createDefaultRecipe(EXP09_ID));
    eq(cliRep.recipeHash, directRep.recipeHash, "CLI fixture recipeHash matches defaultRecipe");
    eq(cliRep.resultHash, directRep.resultHash, "CLI fixture resultHash matches defaultRecipe");

    for (const fmt of ["json", "csv", "tex"]) {
      const outPath = join(tmp, "export." + fmt);
      const expRes = spawnSync(process.execPath, [cliPath, "experiment", "export", repPath, "--format", fmt, "--out", outPath], { cwd: root, encoding: "utf8" });
      eq(expRes.status, 0, "CLI export --format " + fmt + " exits 0: " + expRes.stderr);
      const raw = readFileSync(outPath, "utf8");
      if (fmt === "json") {
        eq(JSON.parse(raw).resultHash, cliRep.resultHash, "CLI JSON export preserves resultHash");
      } else if (fmt === "csv") {
        ok(raw.includes("\r\n"), "CLI CSV export uses RFC 4180 CRLF");
        ok(raw.includes("# recipeHash," + cliRep.recipeHash) && raw.includes("# resultHash," + cliRep.resultHash) && raw.includes("\r\nexperimentId,status,recipeHash,resultHash,sampleIndex,sweepIndex,replicateIndex,sweepIndexTuple"), "CLI CSV manifest and header order");
      } else if (fmt === "tex") {
        ok(raw.includes("\\begin{table}") && raw.includes("\\begin{tikzpicture}"), "CLI LaTeX export includes table and PGFPlots");
      }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  const pyCheck = spawnSync("python3", ["--version"], { encoding: "utf8" });
  if (pyCheck.status === 0) {
    const pyScript = join(root, "work", "test_exp09_cross_check.py");
    const pyRes = spawnSync("python3", [pyScript], { cwd: root, encoding: "utf8" });
    eq(pyRes.status, 0, "Python cross-check exited non-zero: " + pyRes.stderr + pyRes.stdout);
    ok(pyRes.stdout.includes("PASS test_exp09_cross_check.py"), "Python cross-check reported PASS");
  }
}

console.log("PASS test_exp09_isogeny.mjs (" + checks + " checks)");




