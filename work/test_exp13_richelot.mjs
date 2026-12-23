/* Unit, invariant, strict-validation, N03, adversarial mutation, CLI, and Python
 * cross-check suite for EXP-13-001 (Genus-2 Richelot Isogenies & Humbert Slice).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import {
  EXP13_ID,
  PARTITIONS_15,
  isValidExp13Prime,
  isExactSixDecimalGrid,
  makeFp2Exact,
  chooseSuperspecialSeed,
  isSuperspecialExact,
  weierstrassPointsExact,
  richelotDet3,
  richelotDualQuad,
  hasLinearDependenceOracle,
  verifyDualRichelotRoundTrip,
  enumerateRichelotPartitions,
  partitionKeyOf,
  filterNonBacktrackingPartitions,
  classifyF64ProbDiagnostics,
  evaluateExp13Status,
} from "../site/fractals/experiments/entries/exp13_richelot.js";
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
  const exp13 = getExperimentById(EXP13_ID);
  ok(exp13 && exp13.implemented === true && exp13.status === "IMPLEMENTED", "EXP-13-001 is IMPLEMENTED in registry");
  const implementedIds = new Set(["EXP-07-001", "EXP-09-001", "EXP-11-001", "EXP-12-001", "EXP-13-001", "EXP-14-001"]);
  for (const e of listResearchExperiments()) {
    if (implementedIds.has(e.id)) eq(e.status, "IMPLEMENTED", e.id + " is IMPLEMENTED");
    else eq(e.status, "NOT_IMPLEMENTED", e.id + " remains NOT_IMPLEMENTED");
  }
}

// ------------------------------------------------------------ 2. Exact F_{p^2} superspecial seeds, 15 partitions & independent oracles
{
  eq(PARTITIONS_15.length, 15, "exactly 15 unordered (2,2)-partitions of 6 points");
  for (const p of [11, 19, 23, 31]) {
    const F = makeFp2Exact(p);
    const seed = chooseSuperspecialSeed(F);
    ok(isSuperspecialExact(F, seed), "seed Cartier-Manin M_p == 0 for p=" + p);
    const parts = enumerateRichelotPartitions(F, seed);
    eq(parts.length, 15, "15 Richelot partitions for p=" + p);
    for (const part of parts) {
      ok(part.linDepOracleMatch, "linear-dependence oracle matches delta==0 for p=" + p);
      ok(part.dualRoundTripMatch, "dual-Richelot round-trip matches for p=" + p);
      ok(part.codomainSuperspecial, "codomain preserves superspeciality for p=" + p);
    }
  }
}

// ------------------------------------------------------------ 3. Strict canonical parameter validation (B24 + primes)
{
  for (const [val, expected] of [
    [0.25, true],
    [0.000001, true],
    [0.2500005, false],
    [0.1 + 0.2, false],
    [1e-16, false],
  ]) {
    eq(isExactSixDecimalGrid(val), expected, "B24 isExactSixDecimalGrid(" + val + ")");
    const rec = createDefaultRecipe(EXP13_ID);
    rec.parameters.splitThreshold = val;
    eq(validateExperimentRecipe(rec).ok, expected, "recipe validation splitThreshold=" + val);
  }
  for (const [p, expected] of [[11, true], [19, true], [23, true], [31, true], [13, false], [15, false], [7, false]]) {
    eq(isValidExp13Prime(p), expected, "isValidExp13Prime(" + p + ")");
    const rec = createDefaultRecipe(EXP13_ID);
    rec.sweep = [{ name: "prime", values: [p] }, { name: "walkSteps", values: [1] }];
    eq(validateExperimentRecipe(rec).ok, expected, "recipe validation prime=" + p);
  }
}

// ------------------------------------------------------------ 4. N03: independent executionStatus vs outputDisagrees
{
  const oob = classifyF64ProbDiagnostics(1.2, 1.2);
  eq(oob.executionStatus, "OUT_OF_UNIT_INTERVAL", "N03: OUT_OF_UNIT_INTERVAL preserved independently");
  eq(oob.disagrees, false, "N03: disagrees remains false when values match");
  const nanD = classifyF64ProbDiagnostics(Number.NaN, 0.2);
  eq(nanD.executionStatus, "NONFINITE_VALUE", "N03: NaN classified as NONFINITE_VALUE");
}

// ------------------------------------------------------------ 5. Adversarial mutation tests (4 substantive mutations)
{
  const F = makeFp2Exact(11);
  const seed = chooseSuperspecialSeed(F);
  const pts = weierstrassPointsExact(F, seed);

  // Mutation (a): corrupt H_k sign (add instead of subtract G'_j G_k + G_j G'_k) -> breaks dual round-trip
  const parts = enumerateRichelotPartitions(F, seed);
  const smooth = parts.find((x) => !x.isSplit);
  const pIdx = PARTITIONS_15[smooth.partIdx];
  const pairP = (a, b) => [F.mul(a.x, b.x), F.neg(F.add(a.x, b.x)), F.ONE];
  const G1 = pairP(pts[pIdx[0][0]], pts[pIdx[0][1]]);
  const G2 = pairP(pts[pIdx[1][0]], pts[pIdx[1][1]]);
  const G3 = pairP(pts[pIdx[2][0]], pts[pIdx[2][1]]);
  const d = richelotDet3(F, G1, G2, G3);
  const H1 = richelotDualQuad(F, G2, G3, d);
  const H2 = richelotDualQuad(F, G3, G1, d);
  const H3Bad = [F.add(H1[0], F.ONE), H1[1], H1[2]]; // corrupted dual quadratic
  eq(verifyDualRichelotRoundTrip(F, pts, H1, H2, H3Bad), false,
    "Mutation (a): corrupted dual quadratic H_3 rejected by independent dual round-trip oracle");

  // Mutation (b): flip delta==0 Humbert split detection on a split partition -> caught by linear-dependence oracle
  const split = parts.find((x) => x.isSplit);
  const spIdx = PARTITIONS_15[split.partIdx];
  const S1 = pairP(pts[spIdx[0][0]], pts[spIdx[0][1]]);
  const S2 = pairP(pts[spIdx[1][0]], pts[spIdx[1][1]]);
  const S3 = pairP(pts[spIdx[2][0]], pts[spIdx[2][1]]);
  eq(hasLinearDependenceOracle(F, S1, S2, S3), true,
    "Mutation (b): linear-dependence oracle independently confirms rank < 3 on Humbert split");

  // Mutation (c): non-superspecial curve y^2 = x^6 + x + 1 over F_{11^2} -> rejected by Cartier-Manin M_p != 0
  const ordinaryF = [F.ONE, F.ONE, F.ZERO, F.ZERO, F.ZERO, F.ZERO, F.ONE];
  eq(isSuperspecialExact(F, ordinaryF), false,
    "Mutation (c): ordinary genus-2 curve rejected by exact Cartier-Manin M_p != 0 check");

  // Mutation (d): tampered summary invariant -> evaluateExp13Status returns FAIL
  const rep = await runExperiment(createDefaultRecipe(EXP13_ID));
  const badSum = structuredClone(rep.summary);
  badSum.invariants.allPartitionCounts15 = false;
  eq(evaluateExp13Status(badSum).status, "FAIL",
    "Mutation (d): omitting partition count 15 invariant evaluates to FAIL");

  // N11: split branches explicitly mark dualRoundTripMatch and codomainSuperspecial as "N/A"
  eq(split.dualRoundTripMatch, "N/A", "N11: split branch dualRoundTripMatch is explicitly N/A");
  eq(split.codomainSuperspecial, "N/A", "N11: split branch codomainSuperspecial is explicitly N/A");

  // B31 fault-injection tests: missing, incorrect, and duplicated dual partition keys
  const smoothBr = parts.find((x) => !x.isSplit);
  const codF = smoothBr.codomainF;
  const codParts = enumerateRichelotPartitions(F, codF);
  const codPts = weierstrassPointsExact(F, codF);
  const trueDualKey = smoothBr.dualPartitionKey;
  const validNb = filterNonBacktrackingPartitions(F, codPts, codParts, trueDualKey);
  eq(validNb.matchCount, 1, "B31 baseline: valid dual partition key matches exactly 1 partition");
  eq(validNb.filtered.length, 14, "B31 baseline: valid dual partition key leaves exactly 14 forward partitions");

  // B31(a): missing dual partition key (matchCount === 0, filtered.length === 15) -> throws
  let threwMissing = false;
  try {
    filterNonBacktrackingPartitions(F, codPts, codParts, "MISSING_KEY");
  } catch (e) {
    if (String(e.message).includes("NON_BACKTRACKING_DUAL_KEY_MISMATCH")) threwMissing = true;
  }
  ok(threwMissing, "B31(a): missing dual partition key (matchCount=0, filtered=15) throws strictly");

  // B31(b): incorrect dual partition key (empty/malformed key throws; wrong existing key removes wrong branch)
  let threwBad = false;
  try {
    filterNonBacktrackingPartitions(F, codPts, codParts, "");
  } catch (e) {
    if (String(e.message).includes("NON_BACKTRACKING_DUAL_KEY_MISMATCH")) threwBad = true;
  }
  ok(threwBad, "B31(b): empty/malformed dual partition key throws strictly");
  const allCodKeys = PARTITIONS_15.map((pp) => partitionKeyOf(F, codPts, pp));
  const wrongKey = allCodKeys.find((k) => k !== trueDualKey);
  const wrongNb = filterNonBacktrackingPartitions(F, codPts, codParts, wrongKey);
  ok(wrongNb.filtered.some((br) => partitionKeyOf(F, codPts, PARTITIONS_15[br.partIdx]) === trueDualKey),
    "B31(b2): wrong dual key leaves true backtracking partition in pool (verifying key specificity)");

  // B31(c): duplicated dual partition keys (matchCount >= 2, filtered.length <= 13) -> throws
  const dupKeys = allCodKeys.slice();
  const otherIdx = dupKeys.findIndex((k) => k !== trueDualKey);
  dupKeys[otherIdx] = trueDualKey;
  let threwDup = false;
  try {
    filterNonBacktrackingPartitions(F, codPts, codParts, trueDualKey, dupKeys);
  } catch (e) {
    if (String(e.message).includes("NON_BACKTRACKING_DUAL_KEY_MISMATCH")) threwDup = true;
  }
  ok(threwDup, "B31(c): duplicated dual partition keys (matchCount=2, filtered=13) throws strictly");

  // B32: exact BigInt splitThreshold comparison (4/15 = 0.266666... >= 0.25 -> true; 0/15 >= 0.25 -> false)
  const p11Sample = rep.results.find((r) => r.prime === 11);
  const p19Sample = rep.results.find((r) => r.prime === 19);
  eq(p11Sample.seedExceedsThreshold, true, "B32: p=11 (4/15 >= 0.25) has seedExceedsThreshold=true");
  eq(p19Sample.seedExceedsThreshold, false, "B32: p=19 (0/15 >= 0.25) has seedExceedsThreshold=false");
}

// ------------------------------------------------------------ 6. Full runner, determinism, stratified summaries & integrity fault injection
{
  const rep1 = await runExperiment(createDefaultRecipe(EXP13_ID));
  const rep2 = await runExperiment(createDefaultRecipe(EXP13_ID));
  eq(rep1.status, "PASS", "default EXP-13-001 PASS");
  eq(rep1.sampleCount, 36, "default EXP-13-001 has 36 samples");
  eq(rep1.recipeHash, rep2.recipeHash, "deterministic recipeHash");
  eq(rep1.resultHash, rep2.resultHash, "deterministic resultHash");
  ok(verifyExperimentReportIntegrity(rep1).ok, "default report passes integrity check");
  eq(rep1.summary.cellCount, 9, "9 stratified (prime, walkSteps) cells");
  ok(rep1.summary.pooledDescriptive.note.includes("Descriptive"), "pooledDescriptive explicitly labeled descriptive");

  const tampered = structuredClone(rep1);
  tampered.results[0].seedSplitCount += 1;
  tampered.resultHash = computeDeterministicResultHash(tampered);
  ok(!verifyExperimentReportIntegrity(tampered).ok, "tampered sample rejected by integrity verifier");

  const huge = createDefaultRecipe(EXP13_ID);
  huge.replicates = 9999;
  let rejected = false;
  try { await runExperiment(huge); } catch (err) { if (err instanceof ExperimentRecipeError) rejected = true; }
  ok(rejected, "oversized workload rejected with ExperimentRecipeError");
}

// ------------------------------------------------------------ 7. CLI run / validate / export + Python cross-check
{
  const root = resolve(new URL("..", import.meta.url).pathname);
  const cliPath = join(root, "cli", "fractals-cli.mjs");
  const fixturePath = join(root, "work", "fixtures", "exp13-reference-recipe.json");
  const tmp = mkdtempSync(join(tmpdir(), "exp13-cli-"));
  try {
    const repPath = join(tmp, "report.json");
    const runRes = spawnSync(process.execPath, [cliPath, "experiment", "run", "--recipe", fixturePath, "--out", repPath], { cwd: root, encoding: "utf8" });
    eq(runRes.status, 0, "CLI experiment run exits 0: " + runRes.stderr);

    const valRes = spawnSync(process.execPath, [cliPath, "experiment", "validate", repPath], { cwd: root, encoding: "utf8" });
    eq(valRes.status, 0, "CLI experiment validate exits 0: " + valRes.stderr);
    ok(valRes.stdout.includes("VALID") && valRes.stdout.includes("integrity ok"), "CLI validate reports VALID + integrity ok");

    const cliRep = JSON.parse(readFileSync(repPath, "utf8"));
    const directRep = await runExperiment(createDefaultRecipe(EXP13_ID));
    eq(cliRep.recipeHash, directRep.recipeHash, "CLI fixture recipeHash matches defaultRecipe");
    eq(cliRep.resultHash, directRep.resultHash, "CLI fixture resultHash matches defaultRecipe");

    for (const fmt of ["json", "csv", "tex"]) {
      const outPath = join(tmp, "export." + fmt);
      const expRes = spawnSync(process.execPath, [cliPath, "experiment", "export", repPath, "--format", fmt, "--out", outPath], { cwd: root, encoding: "utf8" });
      eq(expRes.status, 0, "CLI export --format " + fmt + " exits 0: " + expRes.stderr);
      const raw = readFileSync(outPath, "utf8");
      if (fmt === "json") eq(JSON.parse(raw).resultHash, cliRep.resultHash, "JSON export preserves resultHash");
      else if (fmt === "csv") ok(raw.includes("\r\n") && raw.includes("seedSplitCount"), "CSV export RFC 4180 + columns");
      else if (fmt === "tex") ok(raw.includes("\\begin{table}") && raw.includes("\\begin{tikzpicture}"), "LaTeX export table + PGFPlots");
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  const pyCheck = spawnSync("python3", ["--version"], { encoding: "utf8" });
  if (pyCheck.status === 0) {
    const pyScript = join(root, "work", "test_exp13_cross_check.py");
    const pyRes = spawnSync("python3", [pyScript], { cwd: root, encoding: "utf8" });
    eq(pyRes.status, 0, "Python cross-check exited non-zero: " + pyRes.stderr + pyRes.stdout);
    ok(pyRes.stdout.includes("PASS test_exp13_cross_check.py"), "Python cross-check reported PASS");
  }
}

console.log("PASS test_exp13_richelot.mjs (" + checks + " checks)");

