/* Unit, determinism, mathematical invariant, and fault-injection tests for EXP-07-001
 * (LWE Lattice Horizon: basis quality vs exact and approximate CVP decoding).
 * Run: node work/test_exp07_lwe.mjs
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import {
  gcdBig, rat, ratAdd, ratSub, ratMul, ratDiv, ratCmp, ratFloor, ratRoundHalfUp,
  isqrtBig, ratToNumber, ratSqrtToNumber, ratFromDecimal,
  matVecMulInt, matMulInt, matDetAndInvExact, frobeniusCondExact, orthogonalityDefectExact,
  getBaseLattice, generateUnimodularShear, gramSchmidtExact,
  gaussReduce2DExact, lllReduceExact, reduceBasisExact,
  decodeRoundingExact, decodeBabaiExact, decodeExactCvp, distSqRatToInt,
  estimateExp07Workload,
} from "../site/fractals/experiments/entries/exp07_lwe.js";
import { createPrng } from "../site/fractals/experiments/prng.js";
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
  if (!(typeof a === "number" && typeof b === "number" && Math.abs(a - b) <= tol)) {
    throw new Error("FAIL: " + msg + " (got " + a + ", expected " + b + " +/- " + tol + ")");
  }
}
function codes(v) {
  return (v && Array.isArray(v.errors) ? v.errors : []).map((e) => e.code);
}
function clone(o) {
  return JSON.parse(JSON.stringify(o));
}
function rehash(rep) {
  rep.resultHash = computeDeterministicResultHash(rep);
  return rep;
}

// ------------------------------------------------------------ 1. Exact BigInt rational arithmetic
{
  eq(gcdBig(48n, 18n), 6n, "gcdBig(48, 18)");
  eq(gcdBig(-48n, 18n), 6n, "gcdBig(-48, 18)");
  const r1 = rat(6n, -9n);
  eq(r1.n, -2n, "rat sign normalization");
  eq(r1.d, 3n, "rat denominator normalization");
  const sum = ratAdd(rat(1n, 3n), rat(1n, 6n));
  eq(sum.n, 1n, "1/3 + 1/6 num");
  eq(sum.d, 2n, "1/3 + 1/6 den");
  eq(ratFloor(rat(-1n, 2n)), -1n, "ratFloor(-1/2) = -1");
  eq(ratFloor(rat(3n, 2n)), 1n, "ratFloor(3/2) = 1");
  eq(ratRoundHalfUp(rat(1n, 2n)), 1n, "round half up 1/2 -> 1");
  eq(ratRoundHalfUp(rat(-1n, 2n)), 0n, "round half up -1/2 -> 0");
  eq(ratRoundHalfUp(rat(-3n, 2n)), -1n, "round half up -3/2 -> -1");
  eq(isqrtBig(0n), 0n, "isqrtBig(0)");
  eq(isqrtBig(1n), 1n, "isqrtBig(1)");
  eq(isqrtBig(15n), 3n, "isqrtBig(15)");
  eq(isqrtBig(16n), 4n, "isqrtBig(16)");
  const bigN = 1n << 1200n;
  const bigR = rat(9n * bigN, 4n * bigN);
  near(ratToNumber(bigR), 2.25, 1e-12, "ratToNumber huge bigint");
  near(ratSqrtToNumber(bigR), 1.5, 1e-12, "ratSqrtToNumber huge bigint");
  const sig = ratFromDecimal(0.15);
  eq(sig.n, 3n, "ratFromDecimal(0.15) num");
  eq(sig.d, 20n, "ratFromDecimal(0.15) den");
}

// ------------------------------------------------------------ 2. Unimodularity & Frobenius condition number
{
  for (const dim of [2, 3, 4]) {
    const I = getBaseLattice(dim, "cubic");
    const { det, inv } = matDetAndInvExact(I);
    eq(det, 1n, "det(I_" + dim + ") = 1");
    near(frobeniusCondExact(I, inv), dim, 1e-12, "kappa_F(I_" + dim + ") = " + dim);
    near(orthogonalityDefectExact(I, det), 1, 1e-12, "orthogonality defect(I_" + dim + ") = 1");
  }

  // Known 2D Fibonacci unimodular basis [[2, 1], [1, 1]]: ||B||_F^2 = 7, ||B^-1||_F^2 = 7, kappa_F = 7
  const fib = [[2n, 1n], [1n, 1n]];
  const { det: fDet, inv: fInv } = matDetAndInvExact(fib);
  eq(fDet, 1n, "det(fib) = 1");
  near(frobeniusCondExact(fib, fInv), 7, 1e-12, "kappa_F(fib) = 7");

  // Generated unimodular shears across dims 2..4 and skew 0..16
  const prng = createPrng(2026);
  for (const dim of [2, 3, 4]) {
    for (const skew of [0, 1, 3, 8, 16]) {
      const U = generateUnimodularShear(dim, skew, prng);
      const { det } = matDetAndInvExact(U);
      ok(det === 1n || det === -1n, "unimodular |det(U)| = 1 for dim=" + dim + " skew=" + skew);
    }
  }
}

// ------------------------------------------------------------ 3. Gauss 2D & LLL reduction invariants
{
  const prng = createPrng(777);
  for (const dim of [2, 3, 4]) {
    for (const baseLattice of ["cubic", "sheared"]) {
      const B0 = getBaseLattice(dim, baseLattice);
      const U = generateUnimodularShear(dim, 4, prng);
      const B = matMulInt(B0, U);
      const red = reduceBasisExact(B);
      // Unimodular equivalence: B * T == B_red and |det(T)| == 1
      const BT = matMulInt(B, red.T);
      const { det: detT } = matDetAndInvExact(red.T);
      ok(detT === 1n || detT === -1n, "reduction |det(T)| = 1 dim=" + dim + " " + baseLattice);
      for (let c = 0; c < dim; c++) {
        for (let r = 0; r < dim; r++) {
          eq(BT[c][r], red.B[c][r], "B * T == B_red at (" + c + "," + r + ")");
        }
      }
      // Size-reduction: |mu_{k,j}| <= 1/2
      for (let k = 1; k < dim; k++) {
        for (let j = 0; j < k; j++) {
          const m = red.gs.mu[k][j];
          const absNum = m.n < 0n ? -m.n : m.n;
          ok(2n * absNum <= m.d, "size reduced |mu[" + k + "][" + j + "]| <= 1/2");
        }
      }
      // Lovasz condition for delta = 3/4
      const threeQuarters = rat(3n, 4n);
      for (let k = 1; k < dim; k++) {
        const m = red.gs.mu[k][k - 1];
        const rhs = ratMul(ratSub(threeQuarters, ratMul(m, m)), red.gs.BstarNormSq[k - 1]);
        ok(ratCmp(red.gs.BstarNormSq[k], rhs) >= 0, "Lovasz condition holds at k=" + k + " dim=" + dim);
      }
    }
  }
}

// ------------------------------------------------------------ 4. Rounding vs Babai skew fixture & CVP ties
{
  // Classic upper-triangular skew where coordinate rounding loses strictly to Babai nearest plane:
  // B = [[1, 0], [4, 1]] (columns [1,0] and [4,1]), target y = [0.4, 0.35].
  // B^-1 y = [-1.0, 0.35] -> round -> z = [-1, 0] -> v = [-1, 0], d^2 = 1.96 + 0.1225 = 2.0825.
  // Babai nearest plane -> v = [0, 0], d^2 = 0.16 + 0.1225 = 0.2825.
  const B = [[1n, 0n], [4n, 1n]];
  const { inv: Binv } = matDetAndInvExact(B);
  const gs = gramSchmidtExact(B);
  const y = [rat(2n, 5n), rat(7n, 20n)];
  const vRound = decodeRoundingExact(B, Binv, y);
  const vBabai = decodeBabaiExact(B, gs, y);
  eq(vRound[0], -1n, "skew fixture rounding x = -1");
  eq(vRound[1], 0n, "skew fixture rounding y = 0");
  eq(vBabai[0], 0n, "skew fixture Babai x = 0");
  eq(vBabai[1], 0n, "skew fixture Babai y = 0");
  ok(ratCmp(distSqRatToInt(y, vBabai), distSqRatToInt(y, vRound)) < 0,
    "Babai strictly beats coordinate rounding on classic upper-triangular skew");

  // Exact tie test: y = [1/2, 1/2] on Z^2 has 4 closest points [0,0], [0,1], [1,0], [1,1] at d^2 = 1/2.
  // Lexicographic tie-break selects [0, 0].
  const I2 = getBaseLattice(2, "cubic");
  const gsI2 = gramSchmidtExact(I2);
  const yTie = [rat(1n, 2n), rat(1n, 2n)];
  const cvpTie = decodeExactCvp(I2, gsI2, yTie, [1n, 1n]);
  eq(cvpTie.v[0], 0n, "CVP tie-break selects lex-smallest [0, 0] x");
  eq(cvpTie.v[1], 0n, "CVP tie-break selects lex-smallest [0, 0] y");
  eq(ratCmp(cvpTie.distSq, rat(1n, 2n)), 0, "CVP tie exact d^2 = 1/2");
}

// ------------------------------------------------------------ 5. Exact CVP vs brute-force box search
{
  const prng = createPrng(314159);
  for (const dim of [2, 3]) {
    const B0 = getBaseLattice(dim, "sheared");
    const U = generateUnimodularShear(dim, 2, prng);
    const B = matMulInt(B0, U);
    const red = reduceBasisExact(B);
    for (let trial = 0; trial < 8; trial++) {
      const y = [];
      for (let i = 0; i < dim; i++) {
        y.push(rat(BigInt(prng.nextInt(41) - 20), 4n));
      }
      const vInit = decodeBabaiExact(red.B, red.gs, y);
      const cvp = decodeExactCvp(red.B, red.gs, y, vInit);
      // Independent brute-force search over integer coordinates in B0 in [-5, 5]^dim
      let bruteMin = null;
      const range = dim === 2 ? 6 : 4;
      const rec = (idx, z) => {
        if (idx === dim) {
          const v = matVecMulInt(B0, z);
          const d2 = distSqRatToInt(y, v);
          if (bruteMin === null || ratCmp(d2, bruteMin) < 0) bruteMin = d2;
          return;
        }
        for (let c = -range; c <= range; c++) {
          z[idx] = BigInt(c);
          rec(idx + 1, z);
        }
      };
      rec(0, new Array(dim).fill(0n));
      eq(ratCmp(cvp.distSq, bruteMin), 0, "exact CVP matches brute-force box search dim=" + dim + " trial=" + trial);
    }
  }
}

// ------------------------------------------------------------ 6. Registry state & determinism
{
  const exp07 = getExperimentById("EXP-07-001");
  ok(exp07 && exp07.implemented === true && exp07.status === "IMPLEMENTED", "EXP-07-001 is IMPLEMENTED in registry");
  const others = listResearchExperiments().filter((e) => e.id !== "EXP-07-001");
  eq(others.length, 13, "13 other research entries remain");
  for (const e of others) {
    eq(e.implemented, false, e.id + " remains not implemented");
    eq(e.status, "NOT_IMPLEMENTED", e.id + " remains NOT_IMPLEMENTED");
  }

  const r1 = await runExperiment(createDefaultRecipe("EXP-07-001"));
  const r2 = await runExperiment(createDefaultRecipe("EXP-07-001"));
  eq(r1.status, "PASS", "default EXP-07-001 status PASS");
  eq(r1.recipeHash, r2.recipeHash, "EXP-07-001 deterministic recipeHash");
  eq(r1.resultHash, r2.resultHash, "EXP-07-001 deterministic resultHash");
  ok(verifyExperimentReportIntegrity(r1).ok, "default EXP-07-001 passes full integrity verification");

  // Sample order permutation invariance
  const revOrder = Array.from({ length: r1.sampleCount }, (_, i) => r1.sampleCount - 1 - i);
  const rPerm = await runExperiment(createDefaultRecipe("EXP-07-001"), { sampleOrder: revOrder });
  eq(rPerm.resultHash, r1.resultHash, "EXP-07-001 sampleOrder permutation invariance");

  // Zero-noise invariant: every sigma === 0 sample has 0 plantedFail, 0 cvpFail, approxRatio === null
  const zeroSamples = r1.results.filter((s) => s.sigma === 0);
  ok(zeroSamples.length > 0, "default recipe includes sigma === 0 samples");
  for (const s of zeroSamples) {
    eq(s.roundingPlantedFail, 0, "sigma=0 rounding plantedFail=0");
    eq(s.babaiPlantedFail, 0, "sigma=0 babai plantedFail=0");
    eq(s.reducedBabaiPlantedFail, 0, "sigma=0 reducedBabai plantedFail=0");
    eq(s.exactCvpPlantedFail, 0, "sigma=0 exactCvp plantedFail=0");
    eq(s.roundingApproxRatio, null, "sigma=0 approxRatio is null");
  }
}

// ------------------------------------------------------------ 7. All 3 failure categories separated
{
  // (a) plantedFail > 0 even for exactCvp when noise is large, while exactCvpCvpFail === 0
  // (b) rounding/babai cvpFail > 0 on skewed basis where reducedBabaiCvpFail === 0
  const defRep = await runExperiment(createDefaultRecipe("EXP-07-001"));
  ok(defRep.summary.decoders.exactCvp.plantedFailCount > 0, "category (a): exactCvp plantedFail > 0 under high noise");
  eq(defRep.summary.decoders.exactCvp.cvpFailCount, 0, "category (b): exactCvp cvpFail === 0");
  ok(defRep.summary.decoders.rounding.cvpFailCount > 0, "category (b): rounding cvpFail > 0 on skewed basis");
  ok(defRep.summary.decoders.babai.cvpFailCount > 0, "category (b): babai cvpFail > 0 on skewed basis");
  eq(defRep.summary.decoders.reducedBabai.cvpFailCount, 0, "reducedBabai recovers CVP on 2D cubic lattice");

  // (c) Float64 vs Exact disagreement on extreme skew (kappaF > 1e15)
  const f64Rep = await runExperiment({
    experimentSchemaVersion: 1,
    experimentId: "EXP-07-001",
    backend: "cpu-f64",
    precision: "float64",
    seed: 42,
    replicates: 3,
    sweep: [{ name: "skew", values: [18] }, { name: "sigma", values: [0.2] }],
    parameters: { dim: 2, noiseDistribution: "gaussian", plantedBound: 2, baseLattice: "cubic" },
  });
  eq(f64Rep.status, "PASS", "high-skew cpu-f64 diagnostic run completes PASS");
  ok(verifyExperimentReportIntegrity(f64Rep).ok, "high-skew report passes full integrity verification");
  ok(f64Rep.summary.pairedDisagreement.anyF64VsExact.count > 0,
    "category (c): cpu-f64 disagrees with cpu-exact at skew=18");
}

// ------------------------------------------------------------ 8. Fault injection & parameter/workload rejection
{
  const base = await runExperiment(createDefaultRecipe("EXP-07-001"));

  // Tampered decoder failure count
  const m1 = clone(base);
  m1.results[0].roundingCvpFail = m1.results[0].roundingCvpFail ? 0 : 1;
  rehash(m1);
  ok(codes(verifyExperimentReportIntegrity(m1)).includes("SAMPLE_INCONSISTENT"),
    "fault injection: tampered roundingCvpFail rejected");

  // Tampered condition number
  const m2 = clone(base);
  m2.results[0].kappaF += 1;
  rehash(m2);
  ok(codes(verifyExperimentReportIntegrity(m2)).includes("SAMPLE_INCONSISTENT"),
    "fault injection: tampered kappaF rejected");

  // Tampered sample seed
  const m3 = clone(base);
  m3.results[0].seed = "0".repeat(16);
  rehash(m3);
  ok(codes(verifyExperimentReportIntegrity(m3)).includes("SAMPLE_SEED_MISMATCH"),
    "fault injection: tampered seed rejected");

  // Tampered summary Wilson CI
  const m4 = clone(base);
  m4.summary.decoders.rounding.cvpFailWilson95.low = 0.99;
  rehash(m4);
  ok(codes(verifyExperimentReportIntegrity(m4)).includes("SUMMARY_INCONSISTENT"),
    "fault injection: tampered summary Wilson CI rejected");

  // Out-of-range parameters & unknown sweep axis rejected
  const badDim = validateExperimentRecipe({
    experimentSchemaVersion: 1,
    experimentId: "EXP-07-001",
    parameters: { dim: 5 },
  });
  ok(!badDim.ok && codes(badDim).includes("INVALID_PARAMETER"), "dim=5 rejected");

  const badSkew = validateExperimentRecipe({
    experimentSchemaVersion: 1,
    experimentId: "EXP-07-001",
    sweep: [{ name: "skew", values: [30] }],
  });
  ok(!badSkew.ok && codes(badSkew).includes("INVALID_SWEEP_VALUE"), "skew=30 rejected");

  const badAxis = validateExperimentRecipe({
    experimentSchemaVersion: 1,
    experimentId: "EXP-07-001",
    sweep: [{ name: "bogusAxis", values: [1] }],
  });
  ok(!badAxis.ok && codes(badAxis).includes("UNKNOWN_SWEEP_AXIS"), "unknown sweep axis rejected");

  // Excessive workload rejected by estimateExp07Workload
  const wl = estimateExp07Workload({ sweepPointCount: 25, replicates: 1000, parameters: { dim: 2 }, sweep: [] });
  eq(wl.ok, false, "workload 25000 > 20000 rejected");
  eq(wl.code, "WORKLOAD_BUDGET_EXCEEDED", "workload rejection code");

  let threwWorkload = false;
  try {
    await runExperiment({
      experimentSchemaVersion: 1,
      experimentId: "EXP-07-001",
      replicates: 1000,
      sweep: [{ name: "skew", values: Array.from({ length: 21 }, (_, i) => i) }],
      budget: { maxSweepPoints: 100, maxSamples: 30000, maxReplicates: 1000, maxWallMs: 30000 },
    });
  } catch (e) {
    threwWorkload = e instanceof ExperimentRecipeError && e.errors.some((x) =>
      x.code === "BUDGET_ABOVE_EXPERIMENT_LIMIT" || x.code === "SAMPLE_BUDGET_EXCEEDED" || x.code === "WORKLOAD_BUDGET_EXCEEDED");
  }
  ok(threwWorkload, "runExperiment rejects excessive EXP-07-001 workload");

  let threwMem = false;
  try {
    await runExperiment(createDefaultRecipe("EXP-07-001"), { maxEstimatedMemoryBytes: 1000 });
  } catch (e) {
    threwMem = e instanceof ExperimentRecipeError && e.errors.some((x) => x.code === "MEMORY_BUDGET_EXCEEDED");
  }
  ok(threwMem, "runExperiment rejects EXP-07-001 exceeding preflight memory ceiling");

  // Pre-aborted / cancelled INCOMPLETE EXP-07-001 report validates cleanly
  const ac = new AbortController();
  ac.abort();
  const inc = await runExperiment(createDefaultRecipe("EXP-07-001"), { signal: ac.signal });
  eq(inc.status, "INCOMPLETE", "pre-aborted EXP-07-001 is INCOMPLETE");
  ok(verifyExperimentReportIntegrity(inc).ok, "INCOMPLETE EXP-07-001 passes integrity verification");
}

// ------------------------------------------------------------ 9. CLI run / validate / export (json, csv, tex) + Python cross-check
{
  const root = resolve(new URL("..", import.meta.url).pathname);
  const cliPath = join(root, "cli", "fractals-cli.mjs");
  const fixturePath = join(root, "work", "fixtures", "exp07-reference-recipe.json");
  const tmp = mkdtempSync(join(tmpdir(), "exp07-cli-"));
  try {
    const repPath = join(tmp, "report.json");
    const runRes = spawnSync(process.execPath, [cliPath, "experiment", "run", "--recipe", fixturePath, "--out", repPath], { cwd: root, encoding: "utf8" });
    eq(runRes.status, 0, "CLI experiment run exits 0: " + runRes.stderr);

    const valRes = spawnSync(process.execPath, [cliPath, "experiment", "validate", repPath], { cwd: root, encoding: "utf8" });
    eq(valRes.status, 0, "CLI experiment validate exits 0: " + valRes.stderr);
    ok(valRes.stdout.includes("VALID") && valRes.stdout.includes("integrity ok"), "CLI validate reports VALID + integrity ok");

    const cliRep = JSON.parse(readFileSync(repPath, "utf8"));
    const directRep = await runExperiment(createDefaultRecipe("EXP-07-001"));
    eq(cliRep.recipeHash, directRep.recipeHash, "CLI reference fixture recipeHash matches defaultRecipe");
    eq(cliRep.resultHash, directRep.resultHash, "CLI reference fixture resultHash matches defaultRecipe");

    for (const fmt of ["json", "csv", "tex"]) {
      const outPath = join(tmp, "export." + fmt);
      const expRes = spawnSync(process.execPath, [cliPath, "experiment", "export", repPath, "--format", fmt, "--out", outPath], { cwd: root, encoding: "utf8" });
      eq(expRes.status, 0, "CLI export --format " + fmt + " exits 0: " + expRes.stderr);
      const raw = readFileSync(outPath, "utf8");
      if (fmt === "json") {
        eq(JSON.parse(raw).resultHash, cliRep.resultHash, "CLI JSON export preserves resultHash");
      } else if (fmt === "csv") {
        ok(raw.includes("\r\n"), "CLI CSV export uses RFC 4180 CRLF");
        ok(raw.startsWith("experimentId,status,sampleIndex,sweepIndex,replicateIndex,sweepIndexTuple"), "CLI CSV header order");
      } else if (fmt === "tex") {
        ok(raw.includes("\\begin{table}") && raw.includes("\\begin{tikzpicture}"), "CLI LaTeX export includes table and PGFPlots");
        ok(raw.includes("ylabel={kappaF}"), "CLI LaTeX PGFPlots plots kappaF");
      }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  // Run independent Python (Fraction + NumPy) cross-check when python3 is available.
  const pyCheck = spawnSync("python3", ["--version"], { encoding: "utf8" });
  if (pyCheck.status === 0) {
    const pyScript = join(root, "work", "test_exp07_cross_check.py");
    const pyRes = spawnSync("python3", [pyScript], { cwd: root, encoding: "utf8" });
    eq(pyRes.status, 0, "Python cross-check exited non-zero: " + pyRes.stderr + pyRes.stdout);
    ok(pyRes.stdout.includes("PASS test_exp07_cross_check.py"), "Python cross-check reported PASS");
  }
}

console.log("test_exp07_lwe: all " + checks + " checks passed");
