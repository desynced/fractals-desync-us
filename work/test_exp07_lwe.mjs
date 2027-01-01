/* Unit, determinism, mathematical invariant, oracle mutation, and fault-injection tests
 * for EXP-07-001 (LWE Lattice Horizon: basis quality vs exact and approximate CVP decoding).
 * Run: node work/test_exp07_lwe.mjs
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { fileURLToPath } from "node:url";
import {
  gcdBig, rat, ratAdd, ratSub, ratMul, ratDiv, ratCmp, ratFloor, ratRoundHalfUp,
  isqrtBig, ratToNumber, ratSqrtToNumber, isExactSixDecimalGrid, ratFromDecimal,
  describeNoiseDistribution,
  matVecMulInt, matMulInt, matDetAndInvExact, frobeniusCondExact, orthogonalityDefectExact,
  getBaseLattice, generateUnimodularShear, gramSchmidtExact,
  gaussReduce2DExact, lllReduceExact, reduceBasisExact,
  decodeRoundingExact, decodeBabaiExact, decodeExactCvp,
  decodeCvpOracleB0, decodeCvpOracleBoxB0, verifyCvpWithOracleB0,
  classifyF64Disagreement, EXP07_F64_REASON_CODES,
  classifyF64ExecutionStatus, EXP07_F64_EXECUTION_STATUS_CODES,
  distSqRatToInt, estimateExp07Workload,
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

// ------------------------------------------------------------ 1. Exact BigInt rational arithmetic & B24 strict 6-decimal sigma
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

  // B24: Strict 6-decimal grid boundary tests
  for (const good of [0, 0.000001, 0.15, 0.35, 1.234567, 1.999999, 2]) {
    ok(isExactSixDecimalGrid(good), "B24 valid 6-decimal sigma accepted: " + good);
    const rr = ratFromDecimal(good);
    eq(ratCmp(rr, rat(BigInt(Math.round(good * 1000000)), 1000000n)), 0, "B24 exact rational for " + good);
  }
  for (const bad of [0.0000001, 0.0000005, 0.1500001, 0.1500005, 1.9999995, NaN, Infinity]) {
    eq(isExactSixDecimalGrid(bad), false, "B24 off-grid sigma rejected: " + bad);
    let threw = false;
    try { ratFromDecimal(bad); } catch (_) { threw = true; }
    ok(threw, "B24 ratFromDecimal throws on off-grid sigma: " + bad);
  }

  // Recipe schema validation rejects sub-resolution, half-step, and > max sigma
  for (const badSigma of [0.0000001, 0.0000005, 0.1500005, 2.000001, -0.000001]) {
    const v = validateExperimentRecipe({
      experimentSchemaVersion: 1,
      experimentId: "EXP-07-001",
      sweep: [{ name: "sigma", values: [badSigma] }],
    });
    ok(!v.ok && codes(v).includes("INVALID_SWEEP_VALUE"), "B24 schema rejects sigma=" + badSigma);
  }
  for (const goodSigma of [0, 0.000001, 0.15, 0.35, 1.234567, 2]) {
    const v = validateExperimentRecipe({
      experimentSchemaVersion: 1,
      experimentId: "EXP-07-001",
      sweep: [{ name: "sigma", values: [goodSigma] }],
    });
    ok(v.ok, "B24 schema accepts valid 6-decimal sigma=" + goodSigma);
  }

  // N01: Noise distribution std dev and bounded support metadata
  const gMeta = describeNoiseDistribution(0.35, "gaussian");
  near(gMeta.noiseStdDev, 0.35 * Math.sqrt(1 - 1 / 1048576), 1e-15, "N01 gaussian Irwin-Hall exact stdDev");
  near(gMeta.noiseSupport[0], -0.35 * 3069 / 512, 1e-15, "N01 gaussian Irwin-Hall lower support");
  near(gMeta.noiseSupport[1], 0.35 * 3069 / 512, 1e-15, "N01 gaussian Irwin-Hall upper support");
  const uMeta = describeNoiseDistribution(0.35, "uniform");
  near(uMeta.noiseStdDev, 0.35 * Math.sqrt((1 - 1 / 4194304) / 3), 1e-15, "N01 uniform exact stdDev");
  near(uMeta.noiseSupport[1], 0.35 * 2047 / 2048, 1e-15, "N01 uniform upper support");
  const zMeta = describeNoiseDistribution(0, "gaussian");
  eq(zMeta.noiseStdDev, 0, "N01 sigma=0 stdDev=0");
  eq(zMeta.noiseSupport[0], 0, "N01 sigma=0 support[0]=0");
  eq(zMeta.noiseSupport[1], 0, "N01 sigma=0 support[1]=0");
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

  const fib = [[2n, 1n], [1n, 1n]];
  const { det: fDet, inv: fInv } = matDetAndInvExact(fib);
  eq(fDet, 1n, "det(fib) = 1");
  near(frobeniusCondExact(fib, fInv), 7, 1e-12, "kappa_F(fib) = 7");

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
      const BT = matMulInt(B, red.T);
      const { det: detT } = matDetAndInvExact(red.T);
      ok(detT === 1n || detT === -1n, "reduction |det(T)| = 1 dim=" + dim + " " + baseLattice);
      for (let c = 0; c < dim; c++) {
        for (let r = 0; r < dim; r++) {
          eq(BT[c][r], red.B[c][r], "B * T == B_red at (" + c + "," + r + ")");
        }
      }
      for (let k = 1; k < dim; k++) {
        for (let j = 0; j < k; j++) {
          const m = red.gs.mu[k][j];
          const absNum = m.n < 0n ? -m.n : m.n;
          ok(2n * absNum <= m.d, "size reduced |mu[" + k + "][" + j + "]| <= 1/2");
        }
      }
      const threeQuarters = rat(3n, 4n);
      for (let k = 1; k < dim; k++) {
        const m = red.gs.mu[k][k - 1];
        const rhs = ratMul(ratSub(threeQuarters, ratMul(m, m)), red.gs.BstarNormSq[k - 1]);
        ok(ratCmp(red.gs.BstarNormSq[k], rhs) >= 0, "Lovasz condition holds at k=" + k + " dim=" + dim);
      }
    }
  }
}

// ------------------------------------------------------------ 4. Rounding vs Babai skew fixture & CVP ties (N02)
{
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
  const I2 = getBaseLattice(2, "cubic");
  const gsI2 = gramSchmidtExact(I2);
  const yTie = [rat(1n, 2n), rat(1n, 2n)];
  const cvpTie = decodeExactCvp(I2, gsI2, yTie, [1n, 1n]);
  eq(cvpTie.v[0], 0n, "CVP tie-break selects lex-smallest [0, 0] x");
  eq(cvpTie.v[1], 0n, "CVP tie-break selects lex-smallest [0, 0] y");
  eq(ratCmp(cvpTie.distSq, rat(1n, 2n)), 0, "CVP tie exact d^2 = 1/2");
  eq(cvpTie.tieCount, 4, "N02 exact 4-way Voronoi tie on Z^2");

  // Cubic oracle and general B_0 box oracle both agree on the 4-way tie
  const oraCubic = decodeCvpOracleB0(I2, yTie);
  const oraBox = decodeCvpOracleBoxB0(I2, yTie);
  eq(oraCubic.method, "cubic-componentwise", "cubic oracle uses componentwise method");
  eq(oraBox.method, "b0-cauchy-schwarz-box", "box oracle uses Cauchy-Schwarz box method");
  eq(oraCubic.tieCount, 4, "cubic oracle tieCount = 4");
  eq(oraBox.tieCount, 4, "box oracle tieCount = 4");
  ok(verifyCvpWithOracleB0(I2, yTie, cvpTie).ok, "B22 oracle verifies 4-way tie CVP");
}

// ------------------------------------------------------------ 5. B22: Independent B_0 CVP oracle & 4 explicit mutation tests
{
  // Verify exact CVP against independent B_0 oracle across 2D, 3D, and 4D (both cubic and sheared)
  const prng = createPrng(314159);
  for (const dim of [2, 3, 4]) {
    for (const baseLattice of ["cubic", "sheared"]) {
      const B0 = getBaseLattice(dim, baseLattice);
      const U = generateUnimodularShear(dim, 2, prng);
      const B = matMulInt(B0, U);
      const red = reduceBasisExact(B);
      const trials = dim === 4 ? 4 : 6;
      for (let trial = 0; trial < trials; trial++) {
        const y = [];
        for (let i = 0; i < dim; i++) {
          y.push(rat(BigInt(prng.nextInt(41) - 20), 4n));
        }
        const vInit = decodeBabaiExact(red.B, red.gs, y);
        const cvp = decodeExactCvp(red.B, red.gs, y, vInit);
        const check = verifyCvpWithOracleB0(B0, y, cvp);
        ok(check.ok, "B22 exact CVP matches independent B_0 oracle dim=" + dim + " " + baseLattice + " trial=" + trial);
      }
    }
  }

  // Helper: mutated sphere enumerator to prove the B_0 oracle catches all 4 defect classes
  function decodeExactCvpMutated(Bred, gs, y, initV, mode) {
    const d = Bred.length;
    let bestV = initV.slice();
    let bestDistSq = distSqRatToInt(y, bestV);
    let tieCount = 0;
    let nodesVisited = 0;
    const coeffs = new Array(d).fill(0n);

    function enumerate(k, w, accDistSq) {
      nodesVisited++;
      if (mode === "premature-stop" && nodesVisited > 1) return;
      const uk = ratDiv(dotRatLocal(w, gs.Bstar[k]), gs.BstarNormSq[k]);
      const rem = ratSub(bestDistSq, accDistSq);
      if (rem.n < 0n) return;
      const delta = ratDiv(rem, gs.BstarNormSq[k]);
      let m = delta.n === 0n ? 0n : isqrtBig((delta.n + delta.d - 1n) / delta.d);
      while (m * m * delta.d < delta.n) m += 1n;
      const center = ratRoundHalfUp(uk);
      const maxStep = m + 1n;

      for (let step = 0n; step <= maxStep; step += 1n) {
        const cands = step === 0n
          ? [center]
          : (mode === "one-sided" ? [center + step] : [center + step, center - step]);
        for (let ci = 0; ci < cands.length; ci++) {
          const ck = cands[ci];
          const diff = ratSub(rat(ck, 1n), uk);
          const term = ratMul(ratMul(diff, diff), gs.BstarNormSq[k]);
          const nextAcc = ratAdd(accDistSq, term);
          const cmpPrune = ratCmp(nextAcc, bestDistSq);
          if (mode === "prune-ge" ? cmpPrune >= 0 : cmpPrune > 0) continue;
          coeffs[k] = ck;
          if (k === 0) {
            const v = matVecMulInt(Bred, coeffs);
            const d2 = distSqRatToInt(y, v);
            const cmp = ratCmp(d2, bestDistSq);
            if (cmp < 0) {
              bestV = v;
              bestDistSq = d2;
              tieCount = 1;
            } else if (cmp === 0) {
              tieCount += 1;
              let less = false;
              for (let i = 0; i < v.length; i++) {
                if (v[i] < bestV[i]) { less = true; break; }
                if (v[i] > bestV[i]) break;
              }
              if (less) bestV = v;
            }
          } else {
            const nextW = new Array(d);
            for (let r = 0; r < d; r++) nextW[r] = ratSub(w[r], rat(ck * Bred[k][r], 1n));
            enumerate(k - 1, nextW, nextAcc);
          }
        }
      }
    }

    enumerate(d - 1, y, rat(0n, 1n));
    return { v: bestV, distSq: bestDistSq, tieCount, nodesVisited };
  }

  function dotRatLocal(u, v) {
    let s = rat(0n, 1n);
    for (let i = 0; i < u.length; i++) s = ratAdd(s, ratMul(u[i], v[i]));
    return s;
  }

  // Construct a concrete 2D sheared lattice instance where reduced-Babai is suboptimal
  // so mutations (a), (b), and (d) are guaranteed to fail optimality, and a tie instance for (c).
  const B0s = getBaseLattice(2, "sheared");
  const redS = reduceBasisExact(B0s);
  // Pick a target where initV = [2, 0] is suboptimal and optimal is [0, 0] (center - step needed)
  const ySub = [rat(1n, 10n), rat(1n, 10n)];
  const vBadInit = [2n, 0n];
  const goodCvp = decodeExactCvp(redS.B, redS.gs, ySub, vBadInit);
  ok(verifyCvpWithOracleB0(B0s, ySub, goodCvp).ok, "B22 unmutated solver passes oracle on mutation fixture");

  // Mutation (a): premature sphere-search termination
  const mutA = decodeExactCvpMutated(redS.B, redS.gs, ySub, vBadInit, "premature-stop");
  const chkA = verifyCvpWithOracleB0(B0s, ySub, mutA);
  eq(chkA.ok, false, "B22 mutation (a) premature sphere-search termination rejected by B_0 oracle");
  eq(chkA.distSqMatches, false, "B22 mutation (a) fails distSq optimality");

  // Mutation (b): excluding one side of the enumeration interval (omitting center - step)
  // On B0s = [[2,0],[1,2]], target y = [1, 1] with suboptimal initV = [4, 0] and skewed basis
  // Choose explicit target where the optimal coefficient at k=1 is strictly below center.
  let caughtOneSided = false;
  for (let a = -5; a <= 5 && !caughtOneSided; a++) {
    for (let b = -5; b <= 5 && !caughtOneSided; b++) {
      const yt = [rat(BigInt(a), 3n), rat(BigInt(b), 3n)];
      const mutB = decodeExactCvpMutated(redS.B, redS.gs, yt, [6n, 6n], "one-sided");
      if (!verifyCvpWithOracleB0(B0s, yt, mutB).ok) caughtOneSided = true;
    }
  }
  ok(caughtOneSided, "B22 mutation (b) one-sided enumeration interval rejected by B_0 oracle");

  // Mutation (c): changing pruning comparator '>' to '>=' misses exact Voronoi-boundary ties
  const I2 = getBaseLattice(2, "cubic");
  const gsI2 = gramSchmidtExact(I2);
  const yTie = [rat(1n, 2n), rat(1n, 2n)];
  const mutC = decodeExactCvpMutated(I2, gsI2, yTie, [1n, 1n], "prune-ge");
  const chkC = verifyCvpWithOracleB0(I2, yTie, mutC);
  eq(chkC.ok, false, "B22 mutation (c) pruning comparator >= rejected by B_0 oracle on exact tie");
  ok(!chkC.vMatches || !chkC.tieCountMatches, "B22 mutation (c) caught via lex tie-break or tieCount");

  // Mutation (d): returning a suboptimal but internally consistent candidate
  const mutD = { v: vBadInit, distSq: distSqRatToInt(ySub, vBadInit), tieCount: 1 };
  const chkD = verifyCvpWithOracleB0(B0s, ySub, mutD);
  eq(chkD.candidateDistConsistent, true, "B22 mutation (d) candidate is self-consistent");
  eq(chkD.ok, false, "B22 mutation (d) suboptimal internally-consistent candidate rejected by B_0 oracle");
  eq(chkD.distSqMatches, false, "B22 mutation (d) caught as suboptimal by B_0 oracle");
}

// ------------------------------------------------------------ 6. N03: Float64 disagreement reason codes
{
  const vEx = [1n, 2n];
  eq(classifyF64Disagreement({ v: [1, 2], failureReason: null }, vEx).reason, "NONE", "N03 exact match -> NONE");
  eq(classifyF64Disagreement({ v: null, failureReason: "SINGULAR_F64_INVERSION" }, vEx).reason,
    "SINGULAR_F64_INVERSION", "N03 SINGULAR_F64_INVERSION");
  eq(classifyF64Disagreement({ v: null, failureReason: "GRAM_SCHMIDT_BREAKDOWN" }, vEx).reason,
    "GRAM_SCHMIDT_BREAKDOWN", "N03 GRAM_SCHMIDT_BREAKDOWN");
  eq(classifyF64Disagreement({ v: [3, 2], failureReason: "REDUCTION_ITERATION_LIMIT" }, vEx).reason,
    "REDUCTION_ITERATION_LIMIT", "N03 REDUCTION_ITERATION_LIMIT");
  eq(classifyF64Disagreement({ v: [1.25, 2], failureReason: null }, vEx).reason,
    "NONINTEGER_OUTPUT", "N03 NONINTEGER_OUTPUT");
  eq(classifyF64Disagreement({ v: [1e20, 2], failureReason: null }, vEx).reason,
    "UNSAFE_INTEGER_OUTPUT", "N03 UNSAFE_INTEGER_OUTPUT");
  eq(classifyF64Disagreement({ v: [0, 2], failureReason: null }, vEx).reason,
    "DIFFERENT_LATTICE_POINT", "N03 DIFFERENT_LATTICE_POINT");
  eq(EXP07_F64_REASON_CODES.length, 7, "N03 all 7 reason codes registered");
}

// ------------------------------------------------------------ 7. Registry state, determinism, B23 stratified & directional discordance
{
  const exp07 = getExperimentById("EXP-07-001");
  ok(exp07 && exp07.implemented === true && exp07.status === "IMPLEMENTED", "EXP-07-001 is IMPLEMENTED in registry");
  const implementedIds = new Set(["EXP-01-001", "EXP-02-001", "EXP-03-001", "EXP-04-001", "EXP-05-001", "EXP-06-001", "EXP-07-001", "EXP-08-001", "EXP-09-001", "EXP-10-001", "EXP-11-001", "EXP-12-001", "EXP-13-001", "EXP-14-001"]);
  const others = listResearchExperiments().filter((e) => !implementedIds.has(e.id));
  eq(others.length, 0, "0 unimplemented research entries remain");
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

  // B22 renamed invariants
  eq(r1.summary.invariants.allCvpDistancesConsistent, true, "B22 allCvpDistancesConsistent true");
  eq(r1.summary.invariants.allCvpOracleOptimal, true, "B22 allCvpOracleOptimal true");
  eq(Object.hasOwn(r1.summary.invariants, "allExactCvpOptimal"), false, "B22 old self-referential key removed");

  // B23: Stratified per-cell summaries & NO pooled inferential Wilson CIs
  eq(Array.isArray(r1.summary.stratified), true, "B23 summary.stratified is an array");
  eq(r1.summary.stratified.length, 12, "B23 default 4x3 sweep produces 12 stratified cells");
  eq(Object.hasOwn(r1.summary, "decoders"), false, "B23 old top-level pooled Wilson decoders removed");
  eq(Object.hasOwn(r1.summary.pooledDescriptive.decoders.rounding, "cvpFailWilson95"), false,
    "B23 pooledDescriptive has NO pooled inferential Wilson CIs");

  let sumN = 0;
  for (const cell of r1.summary.stratified) {
    sumN += cell.n;
    eq(cell.n, 4, "B23 cell replicate count n=4 for " + cell.key);
    ok(typeof cell.decoders.rounding.cvpFailWilson95.low === "number", "B23 per-cell Wilson CI present");
    ok(typeof cell.decoders.rounding.cvpFailWilson95.high === "number", "B23 per-cell Wilson CI high present");
    const pd = cell.pairedDiscordance.cvpFail.roundingVsBabai;
    eq(pd.n00 + pd.n01 + pd.n10 + pd.n11, cell.n, "B23 n00+n01+n10+n11 == n");
    near(pd.pairedFailureRateDiff, (pd.n10 - pd.n01) / cell.n, 1e-15, "B23 pairedFailureRateDiff == (n10-n01)/n");
    if (cell.sigma === 0) {
      eq(cell.decoders.rounding.approxRatio.count, 0, "B23 sigma=0 approxRatio count=0");
      eq(cell.decoders.rounding.approxRatio.mean, null, "B23 sigma=0 approxRatio mean=null");
    } else {
      eq(cell.decoders.rounding.approxRatio.count, cell.n, "B23 sigma>0 approxRatio count=n");
      ok(cell.decoders.rounding.approxRatio.min >= 1 - 1e-12, "B23 approxRatio >= 1");
    }
  }
  eq(sumN, r1.sampleCount, "B23 stratified cell counts sum to total sampleCount");

  // Zero-noise invariant + N02 Voronoi fields
  const zeroSamples = r1.results.filter((s) => s.sigma === 0);
  ok(zeroSamples.length > 0, "default recipe includes sigma === 0 samples");
  for (const s of zeroSamples) {
    eq(s.roundingPlantedFail, 0, "sigma=0 rounding plantedFail=0");
    eq(s.babaiPlantedFail, 0, "sigma=0 babai plantedFail=0");
    eq(s.reducedBabaiPlantedFail, 0, "sigma=0 reducedBabai plantedFail=0");
    eq(s.exactCvpPlantedFail, 0, "sigma=0 exactCvp plantedFail=0");
    eq(s.roundingApproxRatio, null, "sigma=0 approxRatio is null");
    eq(s.plantedIsCvpOptimal, true, "N02 sigma=0 plantedIsCvpOptimal=true");
    eq(s.cvpTieCount, 1, "N02 sigma=0 cvpTieCount=1");
    eq(s.cvpUnique, true, "N02 sigma=0 cvpUnique=true");
    eq(s.cvpOracleAgreed, 1, "B22 cvpOracleAgreed=1");
  }
}

// ------------------------------------------------------------ 8. All 3 failure categories separated + high-skew f64 reasons
{
  const defRep = await runExperiment(createDefaultRecipe("EXP-07-001"));
  const pDec = defRep.summary.pooledDescriptive.decoders;
  ok(pDec.exactCvp.plantedFailCount > 0, "category (a): exactCvp plantedFail > 0 under high noise");
  eq(pDec.exactCvp.cvpFailCount, 0, "category (b): exactCvp cvpFail === 0");
  ok(pDec.rounding.cvpFailCount > 0, "category (b): rounding cvpFail > 0 on skewed basis");
  ok(pDec.babai.cvpFailCount > 0, "category (b): babai cvpFail > 0 on skewed basis");
  eq(pDec.reducedBabai.cvpFailCount, 0, "reducedBabai recovers CVP on 2D cubic lattice");

  // (c) Float64 vs Exact disagreement on extreme skew (kappaF > 1e15) + N03 reason codes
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
  ok(f64Rep.summary.pooledDescriptive.pairedDisagreement.anyF64VsExact.count > 0,
    "category (c): cpu-f64 disagrees with cpu-exact at skew=18");
  for (const s of f64Rep.results) {
    ok(EXP07_F64_REASON_CODES.includes(s.roundingF64Reason), "N03 valid roundingF64Reason");
    ok(EXP07_F64_REASON_CODES.includes(s.babaiF64Reason), "N03 valid babaiF64Reason");
    ok(EXP07_F64_REASON_CODES.includes(s.reducedBabaiF64Reason), "N03 valid reducedBabaiF64Reason");
    if (s.roundingF64Disagree) ok(s.roundingF64Reason !== "NONE", "N03 disagreeing rounding has non-NONE reason");
  }
}

// ------------------------------------------------------------ 9. Fault injection & parameter/workload rejection
{
  const base = await runExperiment(createDefaultRecipe("EXP-07-001"));

  const m1 = clone(base);
  m1.results[0].roundingCvpFail = m1.results[0].roundingCvpFail ? 0 : 1;
  rehash(m1);
  ok(codes(verifyExperimentReportIntegrity(m1)).includes("SAMPLE_INCONSISTENT"),
    "fault injection: tampered roundingCvpFail rejected");

  const m2 = clone(base);
  m2.results[0].kappaF += 1;
  rehash(m2);
  ok(codes(verifyExperimentReportIntegrity(m2)).includes("SAMPLE_INCONSISTENT"),
    "fault injection: tampered kappaF rejected");

  const m3 = clone(base);
  m3.results[0].seed = "0".repeat(16);
  rehash(m3);
  ok(codes(verifyExperimentReportIntegrity(m3)).includes("SAMPLE_SEED_MISMATCH"),
    "fault injection: tampered seed rejected");

  // Tampered stratified per-cell Wilson CI
  const m4 = clone(base);
  m4.summary.stratified[0].decoders.rounding.cvpFailWilson95.low = 0.99;
  rehash(m4);
  ok(codes(verifyExperimentReportIntegrity(m4)).includes("SUMMARY_INCONSISTENT"),
    "B23 fault injection: tampered stratified Wilson CI rejected");

  // Tampered directional paired discordance n10
  const m5 = clone(base);
  m5.summary.stratified[0].pairedDiscordance.cvpFail.roundingVsBabai.n10 += 1;
  rehash(m5);
  ok(codes(verifyExperimentReportIntegrity(m5)).includes("SUMMARY_INCONSISTENT"),
    "B23 fault injection: tampered directional paired discordance rejected");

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

  const ac = new AbortController();
  ac.abort();
  const inc = await runExperiment(createDefaultRecipe("EXP-07-001"), { signal: ac.signal });
  eq(inc.status, "INCOMPLETE", "pre-aborted EXP-07-001 is INCOMPLETE");
  ok(verifyExperimentReportIntegrity(inc).ok, "INCOMPLETE EXP-07-001 passes integrity verification");
}

// ------------------------------------------------------------ 10. CLI run / validate / export (json, csv, tex) + Python cross-check
{
  const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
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
        ok(raw.includes("# recipeHash," + cliRep.recipeHash) && raw.includes("# resultHash," + cliRep.resultHash) && raw.includes("\r\nexperimentId,status,recipeHash,resultHash,sampleIndex,sweepIndex,replicateIndex,sweepIndexTuple"), "CLI CSV manifest and header order");
      } else if (fmt === "tex") {
        ok(raw.includes("\\begin{table}") && raw.includes("\\begin{tikzpicture}"), "CLI LaTeX export includes table and PGFPlots");
        ok(raw.includes("ylabel={kappaF}"), "CLI LaTeX PGFPlots plots kappaF");
      }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  const pyCheck = spawnSync("python3", ["--version"], { encoding: "utf8" });
  if (pyCheck.status === 0) {
    const pyScript = join(root, "work", "test_exp07_cross_check.py");
    const pyRes = spawnSync("python3", [pyScript], { cwd: root, encoding: "utf8" });
    eq(pyRes.status, 0, "Python cross-check exited non-zero: " + pyRes.stderr + pyRes.stdout);
    ok(pyRes.stdout.includes("PASS test_exp07_cross_check.py"), "Python cross-check reported PASS");
  }
}


// ------------------------------------------------------------ P2-07f: B24 strict canonical sigma grid, N03 execution status, S01 shader
{
  // B24: strict canonical 6-decimal validation (no tolerance)
  const b24Cases = [
    [0.15, true],
    [0.000001, true],
    [0.0000005, false],
    [1e-16, false],
    [0.1500000000000001, false],
    [0.1 + 0.2, false],
  ];
  for (const [v, accept] of b24Cases) {
    eq(isExactSixDecimalGrid(v), accept, "B24 strict grid isExactSixDecimalGrid(" + v + ") === " + accept);
    const sv = validateExperimentRecipe({
      experimentSchemaVersion: 1,
      experimentId: "EXP-07-001",
      sweep: [{ name: "sigma", values: [v] }],
    });
    eq(sv.ok, accept, "B24 strict grid recipe sigma=" + v + " accepted=" + accept);
    let threw = false;
    try { ratFromDecimal(v); } catch (_) { threw = true; }
    eq(threw, !accept, "B24 strict grid ratFromDecimal(" + v + ") throws=" + !accept);
  }

  // N03: execution status is independent of output disagreement
  const matchLimit = classifyF64Disagreement({ v: [1, 2], failureReason: "REDUCTION_ITERATION_LIMIT" }, [1n, 2n]);
  eq(matchLimit.disagree, 0, "N03 REDUCTION_ITERATION_LIMIT with matching output: outputDisagrees=false");
  eq(matchLimit.reason, "NONE", "N03 REDUCTION_ITERATION_LIMIT with matching output: disagreement reason NONE");
  eq(matchLimit.executionStatus, "REDUCTION_ITERATION_LIMIT", "N03 REDUCTION_ITERATION_LIMIT preserved as executionStatus");
  const matchGs = classifyF64Disagreement({ v: [1, 2], failureReason: "GRAM_SCHMIDT_BREAKDOWN" }, [1n, 2n]);
  eq(matchGs.disagree, 0, "N03 GRAM_SCHMIDT_BREAKDOWN with matching output: outputDisagrees=false");
  eq(matchGs.executionStatus, "GRAM_SCHMIDT_BREAKDOWN", "N03 GRAM_SCHMIDT_BREAKDOWN preserved as executionStatus");
  eq(classifyF64ExecutionStatus({ v: [1, 2], failureReason: null }), "NONE", "N03 clean execution -> NONE");
  eq(classifyF64ExecutionStatus({ v: null, failureReason: "SINGULAR_F64_INVERSION" }), "SINGULAR_F64_INVERSION", "N03 singular inversion status");
  eq(classifyF64ExecutionStatus({ v: [1.25, 2], failureReason: null }), "NONINTEGER_OUTPUT", "N03 noninteger output status");
  eq(classifyF64ExecutionStatus({ v: [1e20, 2], failureReason: null }), "UNSAFE_INTEGER_OUTPUT", "N03 unsafe integer output status");
  eq(EXP07_F64_EXECUTION_STATUS_CODES.length, 6, "N03 six execution status codes");

  const clean = await runExperiment(createDefaultRecipe("EXP-07-001"));
  for (const s of clean.results) {
    eq(s.roundingF64ExecutionStatus, "NONE", "N03 default recipe rounding execution NONE");
    eq(s.babaiF64ExecutionStatus, "NONE", "N03 default recipe babai execution NONE");
    eq(s.reducedBabaiF64ExecutionStatus, "NONE", "N03 default recipe reducedBabai execution NONE");
  }
  eq(clean.summary.pooledDescriptive.decoders.rounding.f64ExecutionStatusCounts && Object.keys(clean.summary.pooledDescriptive.decoders.rounding.f64ExecutionStatusCounts).length, 0,
    "N03 default pooled f64ExecutionStatusCounts empty");

  const hs = await runExperiment({
    experimentSchemaVersion: 1,
    experimentId: "EXP-07-001",
    seed: 42,
    replicates: 4,
    sweep: [{ name: "skew", values: [16, 24] }, { name: "sigma", values: [0.2] }],
    parameters: { dim: 3, noiseDistribution: "gaussian", plantedBound: 2, baseLattice: "sheared" },
  });
  ok(verifyExperimentReportIntegrity(hs).ok, "N03 high-skew report passes integrity verification");
  let execFailures = 0;
  for (const s of hs.results) {
    for (const k of ["rounding", "babai", "reducedBabai"]) {
      const st = s[k + "F64ExecutionStatus"];
      ok(EXP07_F64_EXECUTION_STATUS_CODES.includes(st), "N03 valid " + k + "F64ExecutionStatus " + st);
      if (st !== "NONE") execFailures++;
    }
  }
  ok(execFailures > 0, "N03 high-skew run records Float64 execution failures");
  for (const cell of hs.summary.stratified) {
    const rows = hs.results.filter((s) => s.skew === cell.skew && s.sigma === cell.sigma);
    for (const k of ["rounding", "babai", "reducedBabai"]) {
      const exp = {};
      for (const s of rows) {
        const st = s[k + "F64ExecutionStatus"];
        if (st !== "NONE") exp[st] = (exp[st] || 0) + 1;
      }
      eq(JSON.stringify(cell.decoders[k].f64ExecutionStatusCounts), JSON.stringify(Object.fromEntries(Object.keys(exp).sort().map((x) => [x, exp[x]]))),
        "N03 cell " + cell.key + " " + k + " f64ExecutionStatusCounts match samples");
    }
  }
  const tampered = clone(hs);
  tampered.results[0].reducedBabaiF64ExecutionStatus = tampered.results[0].reducedBabaiF64ExecutionStatus === "NONE" ? "REDUCTION_ITERATION_LIMIT" : "NONE";
  rehash(tampered);
  ok(codes(verifyExperimentReportIntegrity(tampered)).includes("SAMPLE_INCONSISTENT"),
    "N03 fault injection: tampered reducedBabaiF64ExecutionStatus rejected");

  // S01: Entry 07 shader strict cubic fast path + corrected second-nearest distance
  const shaderSrc = readFileSync(join(resolve(fileURLToPath(new URL("..", import.meta.url))), "site", "fractals", "lwe-lattice-horizon", "lwe.js"), "utf8");
  ok(shaderSrc.includes("if (uSigma == 0.0 && uSkew == 0.0) {"), "S01 strict cubic fast path guard uSigma == 0.0 && uSkew == 0.0");
  ok(!/uSigma\s*<\s*0\.005\s*&&\s*uSkew\s*<\s*0\.05/.test(shaderSrc), "S01 loose fast path guard removed");
  ok(shaderSrc.includes("d2 = LAT_A * sqrt(max(0.0, dSq + 1.0 - 2.0 * fMax));"), "S01 corrected second-nearest distance formula");
  ok(!shaderSrc.includes("d2 = (1.0 - max(max(f.x, f.y), f.z)) * LAT_A;"), "S01 old Chebyshev-style d2 removed");
  ok(/if \(eMag > 0\.42\) \{\s*eAmb \*= \(0\.42 \/ eMag\);\s*eMag = 0\.42;\s*\}/.test(shaderSrc), "S02 eMag set to 0.42 after radial clamp");
  // Distances in lattice units (LAT_A = 1); the shader multiplies both by LAT_A.
  const f = [0.45, 0.45, 0];
  const fMax = Math.max(...f);
  const dSq = f[0] * f[0] + f[1] * f[1] + f[2] * f[2];
  const d1 = Math.sqrt(dSq);
  const d2 = Math.sqrt(Math.max(0, dSq + 1 - 2 * fMax));
  near(d1, 0.636396, 5e-7, "S01 counterexample d1");
  near(d2, 0.710634, 5e-7, "S01 counterexample d2");
  near(d2 - d1, 0.074237, 5e-7, "S01 counterexample positive Voronoi gap");
  ok(d2 - d1 > 0, "S01 Voronoi gap positive (old formula gave d2 = 1.0725, gap 0.4361)");
  // Brute-force check of the cubic second-nearest distance for several fractional offsets
  const prngS = createPrng(4242);
  for (let t = 0; t < 20; t++) {
    const u = [0, 1, 2].map(() => prngS.nextInt(1000) / 1000 - 0.5);
    const fa = u.map(Math.abs);
    const ds = fa.reduce((a, b) => a + b * b, 0);
    const fm = Math.max(...fa);
    const formula = Math.sqrt(Math.max(0, ds + 1 - 2 * fm));
    const dists = [];
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let c = -2; c <= 2; c++) {
      dists.push(Math.hypot(u[0] - a, u[1] - b, u[2] - c));
    }
    dists.sort((x, y) => x - y);
    near(formula, dists[1], 1e-12, "S01 formula equals brute-force second-nearest cubic distance trial " + t);
  }
}

console.log("test_exp07_lwe: all " + checks + " checks passed");






