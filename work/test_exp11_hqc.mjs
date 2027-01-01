/* Unit, invariant, strict-validation, N03, adversarial mutation, CLI, and Python
 * cross-check suite for EXP-11-001 (HQC / Quasi-Cyclic Syndrome Decoding).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { fileURLToPath } from "node:url";
import {
  EXP11_ID,
  isExactSixDecimalGrid,
  buildQcCodeExact,
  computeSyndromeMask,
  verifySyndromeRowByRow,
  decodeBoundedMlOracle,
  verifyMlOptimalityMitm,
  decodeGallagerExact,
  decodeMinSumBp,
  classifyBpDiagnostics,
  estimateExp11Workload,
  summarizeExp11,
  evaluateExp11Status,
} from "../site/fractals/experiments/entries/exp11_hqc.js";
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
  const exp11 = getExperimentById(EXP11_ID);
  ok(exp11 && exp11.implemented === true && exp11.status === "IMPLEMENTED", "EXP-11-001 is IMPLEMENTED in registry");
  const implementedIds = new Set(["EXP-01-001", "EXP-02-001", "EXP-03-001", "EXP-04-001", "EXP-05-001", "EXP-06-001", "EXP-07-001", "EXP-08-001", "EXP-09-001", "EXP-10-001", "EXP-11-001", "EXP-12-001", "EXP-13-001", "EXP-14-001"]);
  for (const e of listResearchExperiments()) {
    if (implementedIds.has(e.id)) eq(e.status, "IMPLEMENTED", e.id + " is IMPLEMENTED");
    else eq(e.status, "NOT_IMPLEMENTED", e.id + " remains NOT_IMPLEMENTED");
  }
}

// ------------------------------------------------------------ 2. Exact GF(2) QC matrix, syndrome & ML oracle
{
  const code = buildQcCodeExact(13, [0, 2, 5, 8, 11]);
  ok(code.circulantDegreesExact, "exact circulant degrees for n=13, hWeight=5");
  const e = new Uint8Array(26);
  e[1] = 1;
  e[17] = 1;
  const s = computeSyndromeMask(code, e);
  ok(verifySyndromeRowByRow(code, e, s), "row-by-row syndrome matches bitmask XOR");
  const ml = decodeBoundedMlOracle(code, s, 2);
  ok(ml.found && ml.minWeightFound === 2 && ml.mlTieCount >= 1, "ML oracle recovers weight-2 error");
  eq(computeSyndromeMask(code, ml.bestBits), s, "ML bestBits satisfies syndrome");
  const gal = decodeGallagerExact(code, s, 24);
  eq(gal.executionStatus, "OK", "Gallager recovers clean weight-2 error");
  const bp = decodeMinSumBp(code, s, { bpAlpha: 0.75, llrScale: 2, maxIter: 24 });
  eq(bp.executionStatus, "OK", "min-sum BP recovers clean weight-2 error");
}

// ------------------------------------------------------------ 3. Strict canonical parameter validation (B24)
{
  for (const [val, expected] of [
    [0.75, true],
    [0.1, true],
    [0.500001, true],
    [0.5000005, false],
    [0.1 + 0.2, false],
    [0.7500000000000001, false],
  ]) {
    eq(isExactSixDecimalGrid(val), expected, "B24 isExactSixDecimalGrid(" + val + ")");
    const rec = createDefaultRecipe(EXP11_ID);
    rec.parameters.bpAlpha = val;
    eq(validateExperimentRecipe(rec).ok, expected, "recipe validation bpAlpha=" + val);
  }

  // Even hWeight rejected
  const evenH = createDefaultRecipe(EXP11_ID);
  evenH.parameters.hWeight = 4;
  ok(!validateExperimentRecipe(evenH).ok, "even hWeight=4 rejected");

  // Unknown sweep axis rejected
  const badAx = createDefaultRecipe(EXP11_ID);
  badAx.sweep.push({ name: "extra", values: [1] });
  ok(!validateExperimentRecipe(badAx).ok, "unknown sweep axis rejected");

  // Out-of-range n and errorWeight rejected
  const badN = createDefaultRecipe(EXP11_ID);
  badN.sweep = [{ name: "n", values: [5] }, { name: "errorWeight", values: [1] }];
  ok(!validateExperimentRecipe(badN).ok, "n=5 rejected");

  const badW = createDefaultRecipe(EXP11_ID);
  badW.sweep = [{ name: "n", values: [13] }, { name: "errorWeight", values: [5] }];
  ok(!validateExperimentRecipe(badW).ok, "errorWeight=5 rejected");
}

// ------------------------------------------------------------ 4. N03: executionStatus strictly independent of outputDisagrees
{
  const code = buildQcCodeExact(13, [0, 1, 3, 6, 10]);
  const e = new Uint8Array(26);
  e[2] = 1;
  const s = computeSyndromeMask(code, e);
  const ml = decodeBoundedMlOracle(code, s, 1);

  // Synthetic MAX_ITERATIONS status while bits === ml.bestBits (outputDisagreesWithMl === false)
  const syntheticBp = {
    bits: ml.bestBits.slice(),
    iters: 24,
    weight: 1,
    syndromeOk: false,
    executionStatus: "MAX_ITERATIONS",
  };
  const diag = classifyBpDiagnostics(syntheticBp, ml.bestBits);
  eq(diag.executionStatus, "MAX_ITERATIONS", "N03: MAX_ITERATIONS preserved even when output matches ML");
  eq(diag.outputDisagreesWithMl, false, "N03: outputDisagreesWithMl remains false when bits match ML");
}

// ------------------------------------------------------------ 5. Adversarial mutation tests (4 substantive mutations)
{
  const code = buildQcCodeExact(13, [0, 2, 5, 8, 11]);
  const e = new Uint8Array(26);
  e[0] = 1;
  e[13] = 1;
  const s = computeSyndromeMask(code, e);

  // Mutation (a): skip column 0 in ML oracle -> misses weight-2 solution
  const truncatedCode = Object.assign({}, code, { colMasks: code.colMasks.slice(), cols: code.cols });
  truncatedCode.colMasks[0] = 0n;
  const mlMutA = decodeBoundedMlOracle(truncatedCode, s, 2);
  ok(!mlMutA.found || computeSyndromeMask(code, mlMutA.bestBits) !== s,
    "Mutation (a): skipping/zeroing column 0 breaks ML oracle syndrome validity on true code");

  // Mutation (b): break circulant rotation in H -> row-by-row syndrome & circulant degree check catches it
  const brokenCode = buildQcCodeExact(13, [0, 2, 5, 8, 11]);
  brokenCode.colMasks[3] ^= 1n; // corrupt one bit in rot(h)
  eq(verifySyndromeRowByRow(brokenCode, new Uint8Array(26).map((_, i) => i === 3 ? 1 : 0), brokenCode.colMasks[3]), false,
    "Mutation (b): corrupted circulant column rejected by row-by-row syndrome verification");

  // Mutation (c): corrupt syndrome check (flip 1 bit of target syndrome) -> planted error fails syndrome check
  const badS = s ^ 1n;
  eq(verifySyndromeRowByRow(code, e, badS), false,
    "Mutation (c): corrupted target syndrome rejected by exact H*e^T check");

  // Mutation (d): tamper summary invariants -> evaluateExp11Status returns FAIL
  const rep = await runExperiment(createDefaultRecipe(EXP11_ID));
  const badSum = structuredClone(rep.summary);
  badSum.invariants.allMlOracleOptimal = false;
  eq(evaluateExp11Status(badSum).status, "FAIL",
    "Mutation (d): failed ML optimality invariant evaluates to FAIL");

  // B30 mutation tests (a, b, c) against independent systematic-split optimality & tie oracle
  // Construct a weight-1 syndrome on code (taps=[0,1,4], n=11): e_min has weight 1 at col 0,
  // while e_nonmin = e_min + (col 0 + parity bits of col 0) = parity bits of col 0 has weight 3 and same syndrome!
  const b30Code = buildQcCodeExact(11, [0, 1, 4]);
  const eMin = new Uint8Array(22);
  eMin[0] = 1;
  const sMin = computeSyndromeMask(b30Code, eMin);
  const mlExact = decodeBoundedMlOracle(b30Code, sMin, 3);
  ok(verifyMlOptimalityMitm(b30Code, sMin, 3, mlExact).ok, "B30 baseline: exact ML passes independent MITM oracle");

  // B30(a): valid nonminimal syndrome solution (weight 3 > minWeight 1, H e^T = s)
  const eNonMin = new Uint8Array(22);
  eNonMin[11 + 0] = 1;
  eNonMin[11 + 1] = 1;
  eNonMin[11 + 4] = 1;
  eq(computeSyndromeMask(b30Code, eNonMin), sMin, "B30(a) setup: nonminimal vector has exact target syndrome");
  const badNonMin = { found: true, minWeightFound: 3, mlTieCount: 1, mlUnique: true, bestBits: eNonMin };
  const chkA = verifyMlOptimalityMitm(b30Code, sMin, 3, badNonMin);
  eq(chkA.ok, false, "B30(a): valid nonminimal syndrome solution rejected by independent oracle");
  eq(chkA.reason, "NONMINIMAL_WEIGHT", "B30(a): rejection reason is NONMINIMAL_WEIGHT");

  // Construct a genuine multi-tie instance (mlTieCount >= 2): taps=[0,1,4] has weight-3 col 0,
  // so e1 = {col 0, col 11+0} (weight 2) and e2 = {col 11+1, col 11+4} (weight 2) share the exact same syndrome!
  const eTie1 = new Uint8Array(22);
  eTie1[0] = 1;
  eTie1[11 + 0] = 1;
  const sTie = computeSyndromeMask(b30Code, eTie1);
  const mlTie = decodeBoundedMlOracle(b30Code, sTie, 2);
  ok(mlTie.mlTieCount >= 2, "B30(b/c) setup: constructed multi-tie instance with mlTieCount >= 2");
  ok(verifyMlOptimalityMitm(b30Code, sTie, 2, mlTie).ok, "B30(b/c) setup: true multi-tie ML passes MITM oracle");

  // B30(b): minimum-weight result with undercounted tie multiplicity
  const badUndercount = Object.assign({}, mlTie, { mlTieCount: mlTie.mlTieCount - 1 });
  const chkB = verifyMlOptimalityMitm(b30Code, sTie, 2, badUndercount);
  eq(chkB.ok, false, "B30(b): undercounted tie multiplicity rejected by independent oracle");
  eq(chkB.reason, "TIE_COUNT_MISMATCH", "B30(b): rejection reason is TIE_COUNT_MISMATCH");

  // B30(c): premature termination within the first successful weight level (stops at first min-weight hit)
  function buggyPrematureMl(c, targetS, maxW) {
    for (let w = 1; w <= maxW; w++) {
      let foundBits = null;
      const combo = new Int32Array(w);
      function dfs(startIdx, depth, curMask) {
        if (foundBits) return;
        if (depth === w) {
          if (curMask === targetS) {
            foundBits = new Uint8Array(c.cols);
            for (let i = 0; i < w; i++) foundBits[combo[i]] = 1;
          }
          return;
        }
        for (let i = startIdx; i <= c.cols - (w - depth); i++) {
          combo[depth] = i;
          dfs(i + 1, depth + 1, curMask ^ c.colMasks[i]);
          if (foundBits) return;
        }
      }
      dfs(0, 0, 0n);
      if (foundBits) return { found: true, minWeightFound: w, mlTieCount: 1, mlUnique: true, bestBits: foundBits };
    }
    return { found: false, minWeightFound: maxW + 1, mlTieCount: 0, mlUnique: false, bestBits: new Uint8Array(c.cols) };
  }
  const prematureRes = buggyPrematureMl(b30Code, sTie, 2);
  const chkC = verifyMlOptimalityMitm(b30Code, sTie, 2, prematureRes);
  eq(chkC.ok, false, "B30(c): premature termination at first min-weight hit rejected by independent oracle");
  eq(chkC.reason, "TIE_COUNT_MISMATCH", "B30(c): premature termination fails with TIE_COUNT_MISMATCH");

  // N10: workload estimate reflects cumulative sum_{k=0..w} C(2n,k), replicates, and decoder iterations
  const wl1 = estimateExp11Workload({ replicates: 1, sweep: [{ name: "n", values: [13] }, { name: "errorWeight", values: [2] }], parameters: { maxIter: 10, hWeight: 5 } });
  const wl2 = estimateExp11Workload({ replicates: 2, sweep: [{ name: "n", values: [13] }, { name: "errorWeight", values: [2] }], parameters: { maxIter: 40, hWeight: 5 } });
  ok(wl2.estimatedWorkUnits > 2 * wl1.estimatedWorkUnits, "N10: workload scales with replicates and decoder maxIter");
}

// ------------------------------------------------------------ 6. Full runner, determinism, stratified summaries & integrity fault injection
{
  const rep1 = await runExperiment(createDefaultRecipe(EXP11_ID));
  const rep2 = await runExperiment(createDefaultRecipe(EXP11_ID));
  eq(rep1.status, "PASS", "default EXP-11-001 PASS");
  eq(rep1.sampleCount, 24, "default EXP-11-001 has 24 samples");
  eq(rep1.recipeHash, rep2.recipeHash, "deterministic recipeHash");
  eq(rep1.resultHash, rep2.resultHash, "deterministic resultHash");
  ok(verifyExperimentReportIntegrity(rep1).ok, "default report passes integrity check");
  eq(rep1.summary.cellCount, 6, "6 stratified (n, errorWeight) cells");
  ok(rep1.summary.pooledDescriptive.note.includes("Descriptive"), "pooledDescriptive explicitly labeled descriptive");
  eq(rep1.summary.pooledDescriptive.decoders.exactMl.mlFailCount, 0, "exactMl has 0 mlFail");
  ok(rep1.summary.pooledDescriptive.decoders.gallager.mlFailCount > 0, "Gallager exhibits real mlFail cases");
  ok(rep1.summary.pooledDescriptive.decoders.minSumBp.syndromeFailCount > 0, "BP exhibits real syndromeFail cases");

  // B26 adversarial test (a): modify a scientific sample -> recalculate summary -> recalculate resultHash -> must reject with SAMPLE_INCONSISTENT
  const tamperedFull = structuredClone(rep1);
  tamperedFull.results[0].gallagerIters += 1;
  tamperedFull.summary = summarizeExp11(tamperedFull.results, tamperedFull.recipe);
  tamperedFull.resultHash = computeDeterministicResultHash(tamperedFull);
  const tamperedCheck = verifyExperimentReportIntegrity(tamperedFull);
  ok(!tamperedCheck.ok, "B26(a): tampered sample with recomputed summary and resultHash rejected");
  ok(tamperedCheck.errors.some((e) => e.code === "SAMPLE_INCONSISTENT"),
    "B26(a): rejection specifically reports SAMPLE_INCONSISTENT");

  // B26 adversarial test (b): separately forge sampleSeed -> recalculate summary and resultHash -> must reject
  const forgedSeed = structuredClone(rep1);
  const origSeed = forgedSeed.results[0].seed;
  forgedSeed.results[0].seed = (origSeed.startsWith("0") ? "1" : "0") + origSeed.slice(1);
  forgedSeed.summary = summarizeExp11(forgedSeed.results, forgedSeed.recipe);
  forgedSeed.resultHash = computeDeterministicResultHash(forgedSeed);
  const seedCheck = verifyExperimentReportIntegrity(forgedSeed);
  ok(!seedCheck.ok, "B26(b): forged sampleSeed with recomputed summary and resultHash rejected");

  // Oversized workload rejected
  const huge = createDefaultRecipe(EXP11_ID);
  huge.replicates = 9999;
  let rejected = false;
  try { await runExperiment(huge); } catch (err) { if (err instanceof ExperimentRecipeError) rejected = true; }
  ok(rejected, "oversized workload rejected with ExperimentRecipeError");
}

// ------------------------------------------------------------ 7. CLI run / validate / export + Python cross-check
{
  const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
  const cliPath = join(root, "cli", "fractals-cli.mjs");
  const fixturePath = join(root, "work", "fixtures", "exp11-reference-recipe.json");
  const tmp = mkdtempSync(join(tmpdir(), "exp11-cli-"));
  try {
    const repPath = join(tmp, "report.json");
    const runRes = spawnSync(process.execPath, [cliPath, "experiment", "run", "--recipe", fixturePath, "--out", repPath], { cwd: root, encoding: "utf8" });
    eq(runRes.status, 0, "CLI experiment run exits 0: " + runRes.stderr);

    const valRes = spawnSync(process.execPath, [cliPath, "experiment", "validate", repPath], { cwd: root, encoding: "utf8" });
    eq(valRes.status, 0, "CLI experiment validate exits 0: " + valRes.stderr);
    ok(valRes.stdout.includes("VALID") && valRes.stdout.includes("integrity ok"), "CLI validate reports VALID + integrity ok");

    const cliRep = JSON.parse(readFileSync(repPath, "utf8"));
    const directRep = await runExperiment(createDefaultRecipe(EXP11_ID));
    eq(cliRep.recipeHash, directRep.recipeHash, "CLI fixture recipeHash matches defaultRecipe");
    eq(cliRep.resultHash, directRep.resultHash, "CLI fixture resultHash matches defaultRecipe");

    for (const fmt of ["json", "csv", "tex"]) {
      const outPath = join(tmp, "export." + fmt);
      const expRes = spawnSync(process.execPath, [cliPath, "experiment", "export", repPath, "--format", fmt, "--out", outPath], { cwd: root, encoding: "utf8" });
      eq(expRes.status, 0, "CLI export --format " + fmt + " exits 0: " + expRes.stderr);
      const raw = readFileSync(outPath, "utf8");
      if (fmt === "json") eq(JSON.parse(raw).resultHash, cliRep.resultHash, "JSON export preserves resultHash");
      else if (fmt === "csv") ok(raw.includes("\r\n") && raw.includes("gallagerMlFail"), "CSV export RFC 4180 + columns");
      else if (fmt === "tex") ok(raw.includes("\\begin{table}") && raw.includes("\\begin{tikzpicture}"), "LaTeX export table + PGFPlots");
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  const pyCheck = spawnSync("python3", ["--version"], { encoding: "utf8" });
  if (pyCheck.status === 0) {
    const pyScript = join(root, "work", "test_exp11_cross_check.py");
    const pyRes = spawnSync("python3", [pyScript], { cwd: root, encoding: "utf8" });
    eq(pyRes.status, 0, "Python cross-check exited non-zero: " + pyRes.stderr + pyRes.stdout);
    ok(pyRes.stdout.includes("PASS test_exp11_cross_check.py"), "Python cross-check reported PASS");
  }
}

console.log("PASS test_exp11_hqc.mjs (" + checks + " checks)");



