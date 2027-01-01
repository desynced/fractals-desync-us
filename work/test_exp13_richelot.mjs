/* Unit, invariant, strict-validation, N03, adversarial mutation, CLI, and Python
 * cross-check suite for EXP-13-001 (Genus-2 Richelot Isogenies & Humbert Slice).
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { fileURLToPath } from "node:url";
import {
  EXP13_ID,
  PARTITIONS_15,
  isValidExp13Prime,
  isExactSixDecimalGrid,
  makeFp2Exact,
  chooseSuperspecialSeed,
  isSuperspecialExact,
  weierstrassPointsExact,
  curvePointsKey,
  richelotDet3,
  richelotDualQuad,
  hasLinearDependenceOracle,
  verifyDualRichelotRoundTrip,
  enumerateRichelotPartitions,
  partitionKeyOf,
  filterNonBacktrackingPartitions,
  classifyF64ProbDiagnostics,
  summarizeExp13,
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
  const implementedIds = new Set(["EXP-01-001", "EXP-02-001", "EXP-03-001", "EXP-04-001", "EXP-05-001", "EXP-06-001", "EXP-07-001", "EXP-08-001", "EXP-09-001", "EXP-10-001", "EXP-11-001", "EXP-12-001", "EXP-13-001", "EXP-14-001"]);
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

const curveKeyOf = (F, poly) => curvePointsKey(weierstrassPointsExact(F, poly));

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

  // B31 fault-injection tests: transition certificate validation & mandatory fail-closed rejection
  const smoothBr = parts.find((x) => !x.isSplit);
  const codF = smoothBr.codomainF;
  const codParts = enumerateRichelotPartitions(F, codF);
  const codPts = weierstrassPointsExact(F, codF);
  const trueCert = smoothBr.transitionCertificate;
  const trueDualKey = smoothBr.dualPartitionKey;
  const validNb = filterNonBacktrackingPartitions(F, codPts, codParts, trueCert, seed, smoothBr.partIdx);
  eq(validNb.matchCount, 1, "B31 baseline: valid transition certificate matches exactly 1 partition");
  eq(validNb.filtered.length, 14, "B31 baseline: valid transition certificate leaves exactly 14 forward partitions");

  const expectMismatch = (fn, label) => {
    let threw = false;
    try {
      fn();
    } catch (e) {
      if (String(e.message).includes("NON_BACKTRACKING_DUAL_KEY_MISMATCH")) threw = true;
    }
    ok(threw, label);
  };

  // B31(a): null / missing transition certificate -> fails closed
  expectMismatch(
    () => filterNonBacktrackingPartitions(F, codPts, codParts, null, seed, smoothBr.partIdx),
    "B31(a1): null transitionCertificate fails closed"
  );
  expectMismatch(
    () => filterNonBacktrackingPartitions(F, codPts, codParts, undefined, seed, smoothBr.partIdx),
    "B31(a2): undefined transitionCertificate fails closed"
  );

  // B31(b): empty / malformed / nonexistent dual partition key -> fails closed
  expectMismatch(
    () => filterNonBacktrackingPartitions(F, codPts, codParts, Object.assign({}, trueCert, { dualPartitionKey: "" }), seed, smoothBr.partIdx),
    "B31(b1): empty dualPartitionKey fails closed"
  );
  expectMismatch(
    () => filterNonBacktrackingPartitions(F, codPts, codParts, Object.assign({}, trueCert, { dualPartitionKey: "MALFORMED_KEY" }), seed, smoothBr.partIdx),
    "B31(b2): malformed dualPartitionKey fails closed"
  );
  expectMismatch(
    () => filterNonBacktrackingPartitions(F, codPts, codParts, Object.assign({}, trueCert, { dualPartitionKey: "0,0+1,0/2,0+3,0/4,0+5,0" }), seed, smoothBr.partIdx),
    "B31(b3): nonexistent well-formed dualPartitionKey (matchCount=0) fails closed"
  );

  // B31(c): wrong existing codomain partition key -> fails closed via independent Richelot dual verification
  const allCodKeys = PARTITIONS_15.map((pp) => partitionKeyOf(F, codPts, pp));
  const wrongKey = allCodKeys.find((k) => k !== trueDualKey);
  expectMismatch(
    () => filterNonBacktrackingPartitions(F, codPts, codParts, Object.assign({}, trueCert, { dualPartitionKey: wrongKey }), seed, smoothBr.partIdx),
    "B31(c): wrong existing codomain partition key explicitly rejected by transition certificate"
  );

  // B31(d): duplicated dual partition keys (matchCount >= 2, filtered.length <= 13) -> fails closed
  const dupKeys = allCodKeys.slice();
  const otherIdx = dupKeys.findIndex((k) => k !== trueDualKey);
  dupKeys[otherIdx] = trueDualKey;
  expectMismatch(
    () => filterNonBacktrackingPartitions(F, codPts, codParts, trueCert, seed, smoothBr.partIdx, dupKeys),
    "B31(d): duplicated dual partition keys (matchCount=2, filtered=13) fails closed"
  );

  // B31 parallel-edge regression: p = 11 counterexample over F_{11^2} = F_11[i]/(i^2 + 1)
  // Seed C_0: y^2 = x^6 + 1 -> Curve A via partition 3 -> Curve B via partition 4.
  {
    const ptSet = (poly) => weierstrassPointsExact(F, poly).map((pt) => pt.key).sort().join(" ");
    eq(ptSet(seed), "0,1 0,10 3,5 3,6 8,5 8,6", "B31 parallel: seed is C_0: y^2 = x^6 + 1");
    const seedParts11 = enumerateRichelotPartitions(F, seed);
    const brA = seedParts11[3];
    eq(brA.isSplit, false, "B31 parallel: Seed -> Curve A via partition 3 is smooth");
    const curveA = brA.codomainF;
    eq(ptSet(curveA), "1,1 1,10 6,3 6,5 6,6 6,8", "B31 parallel: Curve A Weierstrass points");
    const aParts = enumerateRichelotPartitions(F, curveA);
    const brB = aParts[4];
    eq(brB.isSplit, false, "B31 parallel: Curve A -> Curve B via partition 4 is smooth");
    const curveB = brB.codomainF;
    eq(ptSet(curveB), "10,1 10,10 5,3 5,5 5,6 5,8", "B31 parallel: Curve B Weierstrass points");
    const bPts = weierstrassPointsExact(F, curveB);
    const bParts = enumerateRichelotPartitions(F, curveB);
    const aKey = curveKeyOf(F, curveA);
    const returnsToA = (i) => !bParts[i].isSplit && curveKeyOf(F, bParts[i].codomainF) === aKey;
    ok(returnsToA(4), "B31 parallel: partition 4 on Curve B recovers Curve A's exact Weierstrass point set");
    ok(returnsToA(10), "B31 parallel: partition 10 on Curve B recovers Curve A's exact Weierstrass point set");
    const recovering = bParts.filter((br) => !br.isSplit && curveKeyOf(F, br.codomainF) === aKey).map((br) => br.partIdx);
    eq(recovering.join(","), "4,10", "B31 parallel: exactly partitions 4 and 10 on Curve B return to Curve A");
    const key4 = partitionKeyOf(F, bPts, PARTITIONS_15[4]);
    const key10 = partitionKeyOf(F, bPts, PARTITIONS_15[10]);
    eq(brB.dualPartitionKey, key10, "B31 parallel: only partition 10 is the actual dual kernel of (Curve A, partition 4)");
    ok(key4 !== key10, "B31 parallel: parallel edge 4 has a distinct partition key from dual kernel 10");
    const certAB = brB.transitionCertificate;
    eq(certAB.partIdx, 4, "B31 parallel: certificate records forward partition 4");

    const okNb = filterNonBacktrackingPartitions(F, bPts, bParts, certAB, curveA, 4);
    eq(okNb.matchCount, 1, "B31 parallel: correct dual kernel 10 accepted with matchCount=1");
    eq(okNb.filtered.length, 14, "B31 parallel: correct dual kernel 10 leaves exactly 14 partitions");
    eq(okNb.excludedPartIdx, 10, "B31 parallel: excluded partition is the actual inverse edge 10");
    ok(okNb.filtered.some((br) => br.partIdx === 4), "B31 parallel: parallel edge 4 returning to Curve A stays in the 14-partition pool");

    // Incorrect parallel partition 4 substituted into cert.dualPartitionKey -> rejected despite endpoint recovery
    expectMismatch(
      () => filterNonBacktrackingPartitions(F, bPts, bParts, Object.assign({}, certAB, { dualPartitionKey: key4 }), curveA, 4),
      "B31 parallel: parallel partition 4 substituted as dualPartitionKey rejected despite recovering Curve A"
    );
    // Mutated forward partition index, mismatched against cert.partIdx -> rejected
    expectMismatch(
      () => filterNonBacktrackingPartitions(F, bPts, bParts, certAB, curveA, 3),
      "B31 parallel: mutated forward index mismatched against cert.partIdx rejected"
    );
    expectMismatch(
      () => filterNonBacktrackingPartitions(F, bPts, bParts, Object.assign({}, certAB, { partIdx: 10 }), curveA, 4),
      "B31 parallel: mutated cert.partIdx mismatched against forward index rejected"
    );
    // Both mutated together to another (smooth) partition -> rejected by recomputed dual kernel
    const otherSmooth = aParts.find((br) => !br.isSplit && br.partIdx !== 4);
    expectMismatch(
      () => filterNonBacktrackingPartitions(
        F, bPts, bParts, Object.assign({}, certAB, { partIdx: otherSmooth.partIdx }), curveA, otherSmooth.partIdx
      ),
      "B31 parallel: forward index and cert.partIdx mutated together rejected"
    );
    // Missing preceding source curve / forward index -> fail closed
    expectMismatch(
      () => filterNonBacktrackingPartitions(F, bPts, bParts, certAB),
      "B31 parallel: missing preceding source curve and forward index rejected"
    );
    expectMismatch(
      () => filterNonBacktrackingPartitions(F, bPts, bParts, certAB, curveA, null),
      "B31 parallel: missing preceding forward index rejected"
    );
    // Wrong preceding source curve (the seed instead of Curve A) -> rejected
    expectMismatch(
      () => filterNonBacktrackingPartitions(F, bPts, bParts, certAB, seed, 4),
      "B31 parallel: wrong preceding source curve rejected"
    );
  }

  // B31(e): completed-walk invariant check (dualPartitionMatchCount === nonBacktrackingStepsTaken - 1)
  for (const s of rep.results) {
    const expMatches = s.nonBacktrackingStepsTaken >= 1 ? s.nonBacktrackingStepsTaken - 1 : 0;
    eq(s.dualPartitionMatchCount, expMatches, "B31(e): dualPartitionMatchCount === nonBacktrackingStepsTaken - 1");
  }
  const brokenMatch = structuredClone(rep.results);
  const multiStep = brokenMatch.find((r) => r.nonBacktrackingStepsTaken >= 2);
  if (multiStep) {
    multiStep.dualPartitionMatchCount = 0;
    const brokenSum = summarizeExp13(brokenMatch, rep.recipe);
    eq(brokenSum.invariants.allNonBacktrackingPolicyValid, false,
      "B31(e2): broken completed-walk dualPartitionMatchCount fails allNonBacktrackingPolicyValid");
    eq(evaluateExp13Status(brokenSum).status, "FAIL",
      "B31(e3): broken completed-walk invariant evaluates to FAIL");
  }

  // Refinement A: seedExceedsThreshold reported as deterministic per-(prime, seedCurve) without Wilson 95% CI
  for (const cell of rep.summary.stratified) {
    eq(cell.seedExceedsThreshold.deterministic, true, "Refinement A: seedExceedsThreshold marked deterministic=true");
    eq(typeof cell.seedExceedsThreshold.value, "boolean", "Refinement A: seedExceedsThreshold.value is boolean");
    eq(cell.seedExceedsThreshold.wilson95, undefined, "Refinement A: no Wilson 95% CI on deterministic seedExceedsThreshold");
  }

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
  const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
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

