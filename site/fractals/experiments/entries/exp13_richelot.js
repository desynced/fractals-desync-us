/* Research experiment EXP-13-001: Genus-2 Superspecial Richelot Isogenies & Humbert Slice.
 * Exact BigInt finite-field F_{p^2} = F_p[i]/(i^2 + 1) arithmetic (p = 3 mod 4),
 * algebraic Cartier-Manin superspeciality verification M_p(C) = 0, exact enumeration
 * of all 15 unordered (2,2)-partitions {G_1, G_2, G_3} of the 6 Weierstrass points,
 * exact Richelot determinant delta for Humbert split-Jacobian (H_1: E_1 x E_2) detection,
 * and paired uniform-15 vs non-backtracking-14 Richelot random walks.
 *
 * Explicitly contrasted with Entry 13's WebGL2 viewer, whose translucent Humbert membrane
 * is a schematic 3D embedding rather than a literal Euclidean moduli space.
 *
 * In-engine verification layers:
 *   1. Algorithmically independent exact F_{p^2} Gaussian elimination linear-dependence
 *      oracle on {G_1, G_2, G_3} verifying rank < 3 iff delta == 0 (Humbert split).
 *   2. Exact algebraic round-trip consistency check Phi_hat(Phi(C)) verifying that
 *      applying Richelot to {H_1, H_2, H_3} recovers C's exact 6 Weierstrass points
 *      (and Cartier-Manin M_p(C') == 0 preserves superspeciality on every smooth step).
 *
 * Pure ES module (Node + browser Web Worker). Bare relative imports only. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { createPrng } from "../prng.js";
import { welfordSummary, quantileR7, wilsonInterval } from "../stats.js";

export const EXP13_ID = "EXP-13-001";
export const EXP13_IMPLEMENTATION_VERSION = "1.0.0";

export const EXP13_SUPPORTED_PRIMES = Object.freeze([11, 19, 23, 31, 47, 59, 71]);
export const EXP13_MIN_WALK_STEPS = 1;
export const EXP13_MAX_WALK_STEPS = 12;
export const EXP13_GRID_SCALE = 1000000;

export const EXP13_F64_PROB_STATUS_CODES = Object.freeze([
  "OK",
  "NONFINITE_VALUE",
  "OUT_OF_UNIT_INTERVAL",
]);

export const EXP13_DEFAULT_BUDGET = Object.freeze({
  maxSweepPoints: 10000,
  maxSamples: 20000,
  maxReplicates: 1000,
  maxWallMs: 120000,
});

export const EXP13_PARAMETER_SCHEMA = Object.freeze({
  splitThreshold: Object.freeze({
    type: "number",
    min: 0.000001,
    max: 1,
    description: "exact 6-decimal threshold for 1-step Humbert split fraction in [0.000001, 1]",
  }),
});

export const EXP13_SWEEP_SCHEMA = Object.freeze({
  requiredAxes: Object.freeze(["prime", "walkSteps"]),
  allowAdditionalAxes: false,
  axes: Object.freeze({
    prime: Object.freeze({
      type: "integer",
      min: 11,
      max: 71,
      required: true,
      description: "supported superspecial prime p = 3 (mod 4) in {11, 19, 23, 31, 47, 59, 71}",
    }),
    walkSteps: Object.freeze({
      type: "integer",
      min: EXP13_MIN_WALK_STEPS,
      max: EXP13_MAX_WALK_STEPS,
      required: true,
      description: "Richelot (2,2)-isogeny walk horizon in [1, 12]",
    }),
  }),
});

export const EXP13_METRIC_SCHEMA = Object.freeze({
  sampleFields: Object.freeze({
    sampleIndex: Object.freeze({ type: "integer", min: 0 }),
    sweepIndex: Object.freeze({ type: "integer", min: 0 }),
    sweepIndexTuple: Object.freeze({ type: "integer-array", min: 0 }),
    replicateIndex: Object.freeze({ type: "integer", min: 0 }),
    replicates: Object.freeze({ type: "integer", min: 1 }),
    seed: Object.freeze({ type: "hex64" }),
    prime: Object.freeze({ type: "integer", min: 11, max: 71 }),
    walkSteps: Object.freeze({ type: "integer", min: EXP13_MIN_WALK_STEPS, max: EXP13_MAX_WALK_STEPS }),
    splitThreshold: Object.freeze({ type: "float64", min: 0.000001, max: 1 }),
    seedSuperspecial: Object.freeze({ type: "boolean" }),
    seedPartitionCount: Object.freeze({ type: "integer", min: 15, max: 15 }),
    seedSplitCount: Object.freeze({ type: "integer", min: 0, max: 15 }),
    seedSmoothCount: Object.freeze({ type: "integer", min: 0, max: 15 }),
    seedExceedsThreshold: Object.freeze({ type: "boolean" }),
    linDepOracleMatch: Object.freeze({ type: "boolean" }),
    dualRoundTripMatch: Object.freeze({ type: "boolean" }),
    allCodomainsSuperspecial: Object.freeze({ type: "boolean" }),
    verifiedSmoothBranchCount: Object.freeze({ type: "integer", min: 0 }),
    naSplitBranchCount: Object.freeze({ type: "integer", min: 0 }),
    dualPartitionMatchCount: Object.freeze({ type: "integer", min: 0 }),
    nonBacktrackingPolicyValid: Object.freeze({ type: "boolean" }),
    uniformStep1HitHumbert: Object.freeze({ type: "boolean" }),
    uniformHitHumbert: Object.freeze({ type: "boolean" }),
    uniformStepsTaken: Object.freeze({ type: "integer", min: 1 }),
    nonBacktrackingHitHumbert: Object.freeze({ type: "boolean" }),
    nonBacktrackingStepsTaken: Object.freeze({ type: "integer", min: 1 }),
    seedSplitFracExact: Object.freeze({ type: "float64", min: 0, max: 1 }),
    seedSplitFracF64: Object.freeze({ type: "float64", min: 0, max: 1 }),
    f64ProbAbsDiff: Object.freeze({ type: "float64", min: 0 }),
    f64ProbExecutionStatus: Object.freeze({ type: "string" }),
    f64ProbDisagrees: Object.freeze({ type: "boolean" }),
  }),
  summaryFields: Object.freeze({
    count: Object.freeze({ type: "integer", min: 0 }),
    primes: Object.freeze({ type: "array" }),
    walkSteps: Object.freeze({ type: "array" }),
    cellCount: Object.freeze({ type: "integer", min: 0 }),
    stratified: Object.freeze({ type: "array" }),
    pooledDescriptive: Object.freeze({ type: "object" }),
    invariants: Object.freeze({ type: "object" }),
  }),
});

const SAMPLE_KEYS = Object.freeze(Object.keys(EXP13_METRIC_SCHEMA.sampleFields));
const SUMMARY_KEYS = Object.freeze(Object.keys(EXP13_METRIC_SCHEMA.summaryFields));

/* ---- Strict canonical parameter helpers (B24) ---- */

export function isValidExp13Prime(p) {
  return Number.isSafeInteger(p) && EXP13_SUPPORTED_PRIMES.includes(p);
}

export function isExactSixDecimalGrid(x) {
  if (typeof x !== "number" || !Number.isFinite(x)) return false;
  const k = Math.round(x * EXP13_GRID_SCALE);
  return Number.isSafeInteger(k) && x === k / EXP13_GRID_SCALE;
}

/* ---- Exact BigInt F_{p^2} = F_p[i]/(i^2 + 1) arithmetic (p = 3 mod 4) ---- */

function modBig(x, p) {
  const r = x % p;
  return r < 0n ? r + p : r;
}

function invModBig(a, p) {
  let t = 0n;
  let nt = 1n;
  let r = p;
  let nr = modBig(a, p);
  while (nr !== 0n) {
    const q = r / nr;
    const tmpT = t - q * nt; t = nt; nt = tmpT;
    const tmpR = r - q * nr; r = nr; nr = tmpR;
  }
  if (r !== 1n) throw new Error("invModBig failed");
  return modBig(t, p);
}

export function makeFp2Exact(pNum) {
  const p = BigInt(pNum);
  const f = (a, b) => ({ a: modBig(a, p), b: modBig(b, p) });
  const ZERO = f(0n, 0n);
  const ONE = f(1n, 0n);
  const eq = (x, y) => x.a === y.a && x.b === y.b;
  const isZero = (x) => x.a === 0n && x.b === 0n;
  const add = (x, y) => f(x.a + y.a, x.b + y.b);
  const sub = (x, y) => f(x.a - y.a, x.b - y.b);
  const neg = (x) => f(-x.a, -x.b);
  const mul = (x, y) => f(x.a * y.a - x.b * y.b, x.a * y.b + x.b * y.a);
  const scale = (x, k) => { const kb = BigInt(k); return f(x.a * kb, x.b * kb); };
  const inv = (x) => {
    const norm = modBig(x.a * x.a + x.b * x.b, p);
    if (norm === 0n) throw new Error("inv(0) in F_{p^2}");
    const ni = invModBig(norm, p);
    return f(x.a * ni, -x.b * ni);
  };
  const div = (x, y) => mul(x, inv(y));
  const key = (x) => x.a.toString() + "," + x.b.toString();

  // Precompute all p^2 elements for fast, deterministic root enumeration (p <= 71 -> p^2 <= 5041).
  const elements = [];
  for (let a = 0n; a < p; a++) {
    for (let b = 0n; b < p; b++) elements.push({ a, b });
  }
  return { p, pNum, f, ZERO, ONE, eq, isZero, add, sub, neg, mul, scale, inv, div, key, elements };
}

/* ---- Exact polynomials over F_{p^2} ---- */

function polyTrim(F, a) {
  let n = a.length;
  while (n > 1 && F.isZero(a[n - 1])) n--;
  return a.slice(0, Math.max(1, n));
}

function polyDeg(F, a) {
  const t = polyTrim(F, a);
  return (t.length === 1 && F.isZero(t[0])) ? -1 : t.length - 1;
}

function polySub(F, a, b) {
  const n = Math.max(a.length, b.length);
  const o = new Array(n);
  for (let i = 0; i < n; i++) o[i] = F.sub(i < a.length ? a[i] : F.ZERO, i < b.length ? b[i] : F.ZERO);
  return polyTrim(F, o);
}

function polyMul(F, a, b) {
  const o = new Array(a.length + b.length - 1);
  for (let i = 0; i < o.length; i++) o[i] = F.ZERO;
  for (let i = 0; i < a.length; i++) {
    if (F.isZero(a[i])) continue;
    for (let j = 0; j < b.length; j++) o[i + j] = F.add(o[i + j], F.mul(a[i], b[j]));
  }
  return polyTrim(F, o);
}

function polyScale(F, a, s) {
  return polyTrim(F, a.map((c) => F.mul(c, s)));
}

function polyDeriv(F, a) {
  if (a.length <= 1) return [F.ZERO];
  const o = [];
  for (let i = 1; i < a.length; i++) o.push(F.scale(a[i], BigInt(i)));
  return polyTrim(F, o);
}

function polyEval(F, a, x) {
  let acc = F.ZERO;
  for (let i = a.length - 1; i >= 0; i--) acc = F.add(F.mul(acc, x), a[i]);
  return acc;
}

function polyPow(F, base, exp) {
  let b = polyTrim(F, base);
  let e = exp;
  let acc = [F.ONE];
  while (e > 0) {
    if (e & 1) acc = polyMul(F, acc, b);
    b = polyMul(F, b, b);
    e >>= 1;
  }
  return acc;
}

/* ---- Cartier-Manin matrix M_p(f) = 0 iff C: y^2 = f(x) is superspecial ---- */

export function cartierManinExact(F, f) {
  const p = F.pNum;
  const h = polyPow(F, f, (p - 1) >> 1);
  const c = (k) => (k < h.length ? h[k] : F.ZERO);
  return [
    [c(p - 1), c(p - 2)],
    [c(2 * p - 1), c(2 * p - 2)],
  ];
}

export function isSuperspecialExact(F, f) {
  const M = cartierManinExact(F, f);
  return F.isZero(M[0][0]) && F.isZero(M[0][1]) && F.isZero(M[1][0]) && F.isZero(M[1][1]);
}

export function weierstrassPointsExact(F, f) {
  const d = polyDeg(F, f);
  const pts = [];
  const els = F.elements;
  for (let i = 0; i < els.length; i++) {
    if (F.isZero(polyEval(F, f, els[i]))) {
      pts.push({ inf: false, x: els[i], key: F.key(els[i]) });
    }
  }
  if (d === 5) pts.push({ inf: true, x: null, key: "INF" });
  return pts;
}

export function chooseSuperspecialSeed(F) {
  const candidates = [
    [F.ONE, F.ZERO, F.ZERO, F.ZERO, F.ZERO, F.ZERO, F.ONE],     // y^2 = x^6 + 1 (p = 5 mod 6)
    [F.ZERO, F.neg(F.ONE), F.ZERO, F.ZERO, F.ZERO, F.ONE],      // y^2 = x^5 - x (p = 5, 7 mod 8)
    [F.ONE, F.ZERO, F.ZERO, F.ZERO, F.ZERO, F.ONE],             // y^2 = x^5 + 1 (p = 4 mod 5)
  ];
  for (const cand of candidates) {
    if (isSuperspecialExact(F, cand) && weierstrassPointsExact(F, cand).length === 6) {
      return cand;
    }
  }
  throw new Error("no 6-root superspecial seed found for p=" + F.pNum);
}

/* ---- 15 unordered (2,2)-partitions of 6 Weierstrass points ---- */

export const PARTITIONS_15 = (() => {
  const out = [];
  function rec(rem, acc) {
    if (rem.length === 0) {
      out.push(acc.map((pair) => pair.slice()));
      return;
    }
    const a = rem[0];
    for (let i = 1; i < rem.length; i++) {
      const next = [];
      for (let k = 1; k < rem.length; k++) if (k !== i) next.push(rem[k]);
      acc.push([a, rem[i]]);
      rec(next, acc);
      acc.pop();
    }
  }
  rec([0, 1, 2, 3, 4, 5], []);
  return Object.freeze(out);
})();

function pairPoly(F, p, q) {
  if (!p.inf && !q.inf) {
    return [F.mul(p.x, q.x), F.neg(F.add(p.x, q.x)), F.ONE];
  }
  const fin = p.inf ? q : p;
  return [F.neg(fin.x), F.ONE];
}

function asQuad3(F, g) {
  const t = polyTrim(F, g);
  return [t[0] || F.ZERO, t[1] || F.ZERO, t[2] || F.ZERO];
}

export function richelotDet3(F, G1, G2, G3) {
  const a = asQuad3(F, G1);
  const b = asQuad3(F, G2);
  const c = asQuad3(F, G3);
  const t1 = F.mul(a[0], F.sub(F.mul(b[1], c[2]), F.mul(b[2], c[1])));
  const t2 = F.mul(a[1], F.sub(F.mul(b[0], c[2]), F.mul(b[2], c[0])));
  const t3 = F.mul(a[2], F.sub(F.mul(b[0], c[1]), F.mul(b[1], c[0])));
  return F.add(F.sub(t1, t2), t3);
}

export function richelotDualQuad(F, Gj, Gk, delta) {
  const num = polySub(F, polyMul(F, polyDeriv(F, Gj), Gk), polyMul(F, Gj, polyDeriv(F, Gk)));
  return polyScale(F, num, F.inv(delta));
}

/* Algorithmically independent Oracle 1: Gaussian elimination linear-dependence check
 * on {G_1, G_2, G_3} over F_{p^2} (independent of 3x3 determinant expansion).
 */
export function hasLinearDependenceOracle(F, G1, G2, G3) {
  const M = [asQuad3(F, G1), asQuad3(F, G2), asQuad3(F, G3)];
  // Transpose so columns are G1, G2, G3 and rows are coefficients of 1, x, x^2
  const A = [
    [M[0][0], M[1][0], M[2][0]],
    [M[0][1], M[1][1], M[2][1]],
    [M[0][2], M[1][2], M[2][2]],
  ];
  let rank = 0;
  for (let col = 0; col < 3 && rank < 3; col++) {
    let piv = -1;
    for (let r = rank; r < 3; r++) {
      if (!F.isZero(A[r][col])) { piv = r; break; }
    }
    if (piv < 0) continue;
    if (piv !== rank) { const tmp = A[rank]; A[rank] = A[piv]; A[piv] = tmp; }
    const invP = F.inv(A[rank][col]);
    for (let c = col; c < 3; c++) A[rank][c] = F.mul(A[rank][c], invP);
    for (let r = rank + 1; r < 3; r++) {
      const factor = A[r][col];
      if (F.isZero(factor)) continue;
      for (let c = col; c < 3; c++) A[r][c] = F.sub(A[r][c], F.mul(factor, A[rank][c]));
    }
    rank++;
  }
  return rank < 3;
}

/* Exact algebraic round-trip consistency check: Dual Richelot Phi_hat(Phi(C)).
 * Applying Richelot to {H_1, H_2, H_3} must recover the exact same 6 Weierstrass
 * points as C (up to reordering).
 */
export function verifyDualRichelotRoundTrip(F, origPts, H1, H2, H3) {
  const deltaDual = richelotDet3(F, H1, H2, H3);
  if (F.isZero(deltaDual)) return false;
  const K1 = richelotDualQuad(F, H2, H3, deltaDual);
  const K2 = richelotDualQuad(F, H3, H1, deltaDual);
  const K3 = richelotDualQuad(F, H1, H2, deltaDual);
  const fBack = polyMul(F, polyMul(F, K1, K2), K3);
  const backPts = weierstrassPointsExact(F, fBack);
  if (backPts.length !== 6) return false;
  const k1 = origPts.map((pt) => pt.key).sort().join("|");
  const k2 = backPts.map((pt) => pt.key).sort().join("|");
  return k1 === k2;
}

export function curvePointsKey(pts) {
  return pts.map((pt) => pt.key).sort().join("|");
}

export function isValidDualPartitionKey(key) {
  if (typeof key !== "string" || key.length === 0) return false;
  const pairs = key.split("/");
  if (pairs.length !== 3) return false;
  for (let i = 0; i < 3; i++) {
    const elems = pairs[i].split("+");
    if (elems.length !== 2 || elems[0].length === 0 || elems[1].length === 0) return false;
  }
  return true;
}

export function enumerateRichelotPartitions(F, f) {
  const pts = weierstrassPointsExact(F, f);
  if (pts.length !== 6) throw new Error("expected 6 Weierstrass points in P^1(F_{p^2})");
  const sourceCurveKey = curvePointsKey(pts);
  const out = [];
  for (let idx = 0; idx < PARTITIONS_15.length; idx++) {
    const part = PARTITIONS_15[idx];
    const G1 = pairPoly(F, pts[part[0][0]], pts[part[0][1]]);
    const G2 = pairPoly(F, pts[part[1][0]], pts[part[1][1]]);
    const G3 = pairPoly(F, pts[part[2][0]], pts[part[2][1]]);
    const delta = richelotDet3(F, G1, G2, G3);
    const isSplit = F.isZero(delta);
    const linDep = hasLinearDependenceOracle(F, G1, G2, G3);
    const linDepOracleMatch = (isSplit === linDep);

    if (isSplit) {
      // N11: Split branches (delta == 0, product of elliptic curves E_1 x E_2) have no smooth
      // genus-2 codomain, so dual-Richelot round-trip and codomain superspeciality are N/A.
      out.push({
        partIdx: idx,
        isSplit: true,
        linDepOracleMatch,
        dualRoundTripMatch: "N/A",
        codomainSuperspecial: "N/A",
        codomainF: null,
        dualPartitionKey: null,
        transitionCertificate: null,
      });
    } else {
      const H1 = richelotDualQuad(F, G2, G3, delta);
      const H2 = richelotDualQuad(F, G3, G1, delta);
      const H3 = richelotDualQuad(F, G1, G2, delta);
      const codomainF = polyMul(F, polyMul(F, H1, H2), H3);
      const dualRoundTripMatch = verifyDualRichelotRoundTrip(F, pts, H1, H2, H3);
      const codomainSuperspecial = isSuperspecialExact(F, codomainF);
      // Canonical key for the dual partition {H1, H2, H3} so non-backtracking walks can exclude it.
      // When a factor H_k is linear (deg 1), its second Weierstrass root is the point at infinity INF.
      const hPts = [H1, H2, H3].map((H) => {
        const roots = weierstrassPointsExact(F, H);
        if (polyDeg(F, H) === 1) roots.push({ inf: true, x: null, key: "INF" });
        return roots.map((r) => r.key).sort().join("+");
      }).sort().join("/");
      const codPts = weierstrassPointsExact(F, codomainF);
      const codomainCurveKey = curvePointsKey(codPts);
      const transitionCertificate = Object.freeze({
        sourceCurveKey,
        codomainCurveKey,
        dualPartitionKey: hPts,
        partIdx: idx,
      });
      out.push({
        partIdx: idx,
        isSplit: false,
        linDepOracleMatch,
        dualRoundTripMatch,
        codomainSuperspecial,
        codomainF,
        dualPartitionKey: hPts,
        transitionCertificate,
      });
    }
  }
  return out;
}

export function partitionKeyOf(F, pts, part) {
  return part.map(([i, j]) => [pts[i].key, pts[j].key].sort().join("+")).sort().join("/");
}

/* B31: Canonical key of the dual (2,2)-partition {H_1, H_2, H_3} on the codomain curve.
 * When a factor H_k is linear (deg 1), its second Weierstrass root is the point at infinity INF.
 */
function dualKernelPartitionKey(F, H1, H2, H3) {
  return [H1, H2, H3].map((H) => {
    const roots = weierstrassPointsExact(F, H);
    if (polyDeg(F, H) === 1) roots.push({ inf: true, x: null, key: "INF" });
    return roots.map((r) => r.key).sort().join("+");
  }).sort().join("/");
}

/* B31: Strict non-backtracking filter bound to the ACTUAL forward kernel, not merely to the
 * source/destination curve endpoints. On multigraphs with parallel Richelot edges several
 * partitions on the current curve can return to the previous curve's Weierstrass point set,
 * so endpoint round-trip recovery is necessary but not sufficient. The preceding source curve
 * polynomial (prevSourceF) and the selected forward partition index (prevForwardPartIdx) are
 * retained independently of the transition certificate and passed explicitly; the certificate
 * is validated against them, and the expected dual kernel partition key is recomputed from
 * (prevSourceF, prevForwardPartIdx) via G_1, G_2, G_3 -> H_1, H_2, H_3. Only the single actual
 * inverse edge (expectedDualPartitionKey) is excluded; any parallel edge returning to the
 * previous curve stays in the 14-partition pool. Fails closed on any mismatch.
 */
export function filterNonBacktrackingPartitions(
  F, pts, curParts, transitionCertificate, prevSourceF, prevForwardPartIdx, customKeys = null
) {
  const fail = (msg) => { throw new Error("NON_BACKTRACKING_DUAL_KEY_MISMATCH: " + msg); };
  if (!transitionCertificate || typeof transitionCertificate !== "object") {
    fail("missing transitionCertificate");
  }
  const { sourceCurveKey, codomainCurveKey, dualPartitionKey, partIdx } = transitionCertificate;
  if (typeof sourceCurveKey !== "string" || sourceCurveKey.length === 0) {
    fail("missing sourceCurveKey in transitionCertificate");
  }
  if (typeof codomainCurveKey !== "string" || codomainCurveKey.length === 0) {
    fail("missing codomainCurveKey in transitionCertificate");
  }
  if (!isValidDualPartitionKey(dualPartitionKey)) {
    fail("missing or malformed dualPartitionKey");
  }
  if (!Array.isArray(prevSourceF) || prevSourceF.length === 0) {
    fail("missing preceding source curve");
  }
  if (!Number.isInteger(prevForwardPartIdx) || prevForwardPartIdx < 0 || prevForwardPartIdx >= PARTITIONS_15.length) {
    fail("missing or invalid preceding forward partition index");
  }
  if (!Number.isInteger(partIdx) || partIdx !== prevForwardPartIdx) {
    fail("transitionCertificate.partIdx does not match preceding forward partition index");
  }
  const srcPts = weierstrassPointsExact(F, prevSourceF);
  if (srcPts.length !== 6 || curvePointsKey(srcPts) !== sourceCurveKey) {
    fail("sourceCurveKey does not match preceding source curve");
  }
  const curCurveKey = curvePointsKey(pts);
  if (curCurveKey !== codomainCurveKey) {
    fail("codomainCurveKey does not match current curve");
  }

  // Reconstruct the forward kernel factors G_1, G_2, G_3 from (prevSourceF, prevForwardPartIdx).
  const fwdPart = PARTITIONS_15[prevForwardPartIdx];
  const G1 = pairPoly(F, srcPts[fwdPart[0][0]], srcPts[fwdPart[0][1]]);
  const G2 = pairPoly(F, srcPts[fwdPart[1][0]], srcPts[fwdPart[1][1]]);
  const G3 = pairPoly(F, srcPts[fwdPart[2][0]], srcPts[fwdPart[2][1]]);
  const deltaFwd = richelotDet3(F, G1, G2, G3);
  if (F.isZero(deltaFwd)) {
    fail("preceding forward partition is split and has no smooth dual kernel");
  }
  // Recompute the Richelot factors H_1, H_2, H_3 and derive the expected dual kernel key.
  const FH1 = richelotDualQuad(F, G2, G3, deltaFwd);
  const FH2 = richelotDualQuad(F, G3, G1, deltaFwd);
  const FH3 = richelotDualQuad(F, G1, G2, deltaFwd);
  const fwdCodPts = weierstrassPointsExact(F, polyMul(F, polyMul(F, FH1, FH2), FH3));
  if (fwdCodPts.length !== 6 || curvePointsKey(fwdCodPts) !== curCurveKey) {
    fail("codomain of (preceding source curve, forward partition) does not match current curve");
  }
  const expectedDualPartitionKey = dualKernelPartitionKey(F, FH1, FH2, FH3);
  if (!isValidDualPartitionKey(expectedDualPartitionKey)) {
    fail("could not derive expected dual kernel partition key");
  }
  if (dualPartitionKey !== expectedDualPartitionKey) {
    fail("dualPartitionKey is not the actual dual kernel of the preceding forward transition");
  }

  // Exclude ONLY the single actual inverse edge; parallel edges back to the previous curve remain.
  const filtered = [];
  let matchCount = 0;
  let matchedIdx = -1;
  for (let i = 0; i < curParts.length; i++) {
    const key = customKeys ? customKeys[i] : partitionKeyOf(F, pts, PARTITIONS_15[i]);
    if (key === expectedDualPartitionKey) {
      matchCount++;
      matchedIdx = i;
    } else {
      filtered.push(curParts[i]);
    }
  }
  if (matchCount !== 1 || filtered.length !== 14) {
    fail("expected matchCount=1 and filtered=14, got matchCount=" + matchCount + " filtered=" + filtered.length);
  }
  // Endpoint round-trip recovery check (necessary, retained): the excluded partition maps back
  // to sourceCurveKey under Richelot duality.
  const matchedPart = PARTITIONS_15[matchedIdx];
  const H1 = pairPoly(F, pts[matchedPart[0][0]], pts[matchedPart[0][1]]);
  const H2 = pairPoly(F, pts[matchedPart[1][0]], pts[matchedPart[1][1]]);
  const H3 = pairPoly(F, pts[matchedPart[2][0]], pts[matchedPart[2][1]]);
  const deltaDual = richelotDet3(F, H1, H2, H3);
  if (F.isZero(deltaDual)) {
    fail("matched partition is split and cannot be the smooth dual kernel");
  }
  const K1 = richelotDualQuad(F, H2, H3, deltaDual);
  const K2 = richelotDualQuad(F, H3, H1, deltaDual);
  const K3 = richelotDualQuad(F, H1, H2, deltaDual);
  const fBack = polyMul(F, polyMul(F, K1, K2), K3);
  const backPts = weierstrassPointsExact(F, fBack);
  if (backPts.length !== 6 || curvePointsKey(backPts) !== sourceCurveKey) {
    fail("matched partition does not map back to sourceCurveKey");
  }
  return { filtered, matchCount, excludedPartIdx: matchedIdx, expectedDualPartitionKey };
}

/* N03 pattern: Float64 probability diagnostic status strictly independent of disagreement. */
export function classifyF64ProbDiagnostics(f64Val, exactVal, tol = 1e-12) {
  let executionStatus = "OK";
  if (typeof f64Val !== "number" || !Number.isFinite(f64Val)) {
    executionStatus = "NONFINITE_VALUE";
  } else if (f64Val < 0 || f64Val > 1) {
    executionStatus = "OUT_OF_UNIT_INTERVAL";
  }
  const absDiff = Number.isFinite(f64Val) ? Math.abs(f64Val - exactVal) : 1;
  const disagrees = !Number.isFinite(f64Val) || absDiff > tol;
  return { executionStatus, disagrees, absDiff };
}

/* ---- Read-only deterministic per-prime seed cache ---- */

const PRIME_CACHE = new Map();

export function getExp13PrimeBundle(pNum) {
  let bundle = PRIME_CACHE.get(pNum);
  if (bundle) return bundle;
  const F = makeFp2Exact(pNum);
  const seedF = chooseSuperspecialSeed(F);
  const seedSuperspecial = isSuperspecialExact(F, seedF);
  const seedParts = enumerateRichelotPartitions(F, seedF);
  bundle = Object.freeze({ F, seedF, seedSuperspecial, seedParts });
  PRIME_CACHE.set(pNum, bundle);
  return bundle;
}

/* ---- Default recipe, validation, workload estimation ---- */

export function buildDefaultExp13Recipe() {
  return {
    experimentSchemaVersion: 1,
    experimentId: EXP13_ID,
    backend: "cpu-exact",
    precision: "exact",
    seed: 12345,
    replicates: 4,
    sweep: [
      { name: "prime", values: [11, 19, 23] },
      { name: "walkSteps", values: [1, 3, 6] },
    ],
    parameters: {
      splitThreshold: 0.25,
    },
    budget: Object.assign({}, EXP13_DEFAULT_BUDGET),
  };
}

export function validateExp13Params(params, path, report) {
  let n = 0;
  if (params === undefined) return 0;
  if (params === null || typeof params !== "object" || Array.isArray(params)) {
    report(path, "NOT_OBJECT", "parameters must be a plain object");
    return 1;
  }
  if (params.splitThreshold !== undefined) {
    const v = params.splitThreshold;
    if (typeof v === "number" && Number.isFinite(v) && !isExactSixDecimalGrid(v)) {
      report(path + ".splitThreshold", "SUBRESOLUTION_PARAM",
        "splitThreshold must lie on the exact 6-decimal grid (step 1e-6)");
      n++;
    }
  }
  return n;
}

export function validateExp13Sweep(sweep, path, report) {
  let n = 0;
  const fail = (p, code, msg) => { n++; report(p, code, msg); };
  if (!Array.isArray(sweep)) {
    fail(path, "NOT_ARRAY", "sweep must be an array");
    return n;
  }
  for (let i = 0; i < sweep.length; i++) {
    const ax = sweep[i];
    const ap = path + "[" + i + "]";
    if (!ax || typeof ax !== "object" || typeof ax.name !== "string") continue;
    if (ax.name !== "prime" && ax.name !== "walkSteps") {
      fail(ap + ".name", "UNKNOWN_SWEEP_AXIS", "EXP-13-001 only accepts prime and walkSteps sweep axes");
      continue;
    }
    if (!Array.isArray(ax.values)) continue;
    for (let j = 0; j < ax.values.length; j++) {
      const v = ax.values[j];
      const vp = ap + ".values[" + j + "]";
      if (ax.name === "prime") {
        if (!isValidExp13Prime(v)) {
          fail(vp, "INVALID_PRIME",
            "prime must be a supported superspecial prime in " + JSON.stringify(EXP13_SUPPORTED_PRIMES));
        }
      } else if (ax.name === "walkSteps") {
        if (!Number.isSafeInteger(v) || v < EXP13_MIN_WALK_STEPS || v > EXP13_MAX_WALK_STEPS) {
          fail(vp, "INVALID_WALK_STEPS",
            "walkSteps must be an integer in [" + EXP13_MIN_WALK_STEPS + ", " + EXP13_MAX_WALK_STEPS + "]");
        }
      }
    }
  }
  return n;
}

export function estimateExp13Workload(recipe) {
  const sweep = Array.isArray(recipe && recipe.sweep) ? recipe.sweep : [];
  let sweepPoints = 1;
  let maxP = 11;
  let maxT = 1;
  for (let i = 0; i < sweep.length; i++) {
    const ax = sweep[i];
    if (ax && Array.isArray(ax.values) && ax.values.length > 0) {
      sweepPoints *= ax.values.length;
      if (ax.name === "prime") for (const v of ax.values) if (typeof v === "number" && v > maxP) maxP = v;
      if (ax.name === "walkSteps") for (const v of ax.values) if (typeof v === "number" && v > maxT) maxT = v;
    }
  }
  const replicates = (recipe && Number.isSafeInteger(recipe.replicates) && recipe.replicates > 0)
    ? recipe.replicates : 1;
  const samples = sweepPoints * replicates;
  return {
    sweepPoints,
    replicates,
    samples,
    estimatedBytes: samples * 1024,
    estimatedWorkUnits: samples * maxT * maxP * 4,
  };
}

/* ---- Sample execution ---- */

export function executeExp13Sample(ctx) {
  const { recipe, point, replicateIndex, sampleIndex, replicates, sampleSeed } = ctx;
  const prng = createPrng(sampleSeed);
  const prime = point.values.prime !== undefined ? point.values.prime : 11;
  const walkSteps = point.values.walkSteps !== undefined ? point.values.walkSteps : 3;
  const params = (recipe && recipe.parameters) || {};
  const splitThreshold = params.splitThreshold !== undefined ? params.splitThreshold : 0.25;

  const { F, seedF, seedSuperspecial, seedParts } = getExp13PrimeBundle(prime);
  const seedPartitionCount = seedParts.length;
  let seedSplitCount = 0;
  let linDepOracleMatch = true;
  let dualRoundTripMatch = true;
  let allCodomainsSuperspecial = true;
  let verifiedSmoothBranchCount = 0;
  let naSplitBranchCount = 0;

  function accountBranch(br) {
    if (!br.linDepOracleMatch) linDepOracleMatch = false;
    if (br.isSplit) {
      if (br.dualRoundTripMatch !== "N/A" || br.codomainSuperspecial !== "N/A") {
        dualRoundTripMatch = false;
        allCodomainsSuperspecial = false;
      } else {
        naSplitBranchCount++;
      }
    } else {
      if (br.dualRoundTripMatch !== true) dualRoundTripMatch = false;
      if (br.codomainSuperspecial !== true) allCodomainsSuperspecial = false;
      if (br.dualRoundTripMatch === true && br.codomainSuperspecial === true) {
        verifiedSmoothBranchCount++;
      }
    }
  }

  for (let i = 0; i < seedParts.length; i++) {
    const sp = seedParts[i];
    if (sp.isSplit) seedSplitCount++;
    accountBranch(sp);
  }
  const seedSmoothCount = seedPartitionCount - seedSplitCount;

  // B32: Exact BigInt threshold check of seedSplitCount / 15 >= splitThreshold
  const thresholdInt = BigInt(Math.round(splitThreshold * EXP13_GRID_SCALE));
  const seedExceedsThreshold = BigInt(seedSplitCount) * BigInt(EXP13_GRID_SCALE) >= thresholdInt * 15n;

  // Policy 1: uniform-15 Richelot walk (absorbing on Humbert H_1)
  let curF = seedF;
  let curParts = seedParts;
  let uniformStep1HitHumbert = false;
  let uniformHitHumbert = false;
  let uniformStepsTaken = 0;
  for (let step = 1; step <= walkSteps; step++) {
    uniformStepsTaken = step;
    const choice = curParts[prng.nextInt(15)];
    accountBranch(choice);
    if (choice.isSplit) {
      if (step === 1) uniformStep1HitHumbert = true;
      uniformHitHumbert = true;
      break;
    }
    curF = choice.codomainF;
    if (step < walkSteps) curParts = enumerateRichelotPartitions(F, curF);
  }

  // Policy 2: strict non-backtracking-14 Richelot walk (B31: mandatory on every step >= 2 with transition certificate)
  curF = seedF;
  curParts = seedParts;
  let prevCert = null;
  let prevSourceF = null;
  let prevForwardPartIdx = null;
  let nonBacktrackingHitHumbert = false;
  let nonBacktrackingStepsTaken = 0;
  let dualPartitionMatchCount = 0;
  let nonBacktrackingPolicyValid = true;
  for (let step = 1; step <= walkSteps; step++) {
    nonBacktrackingStepsTaken = step;
    let pool = curParts;
    if (step > 1) {
      const pts = weierstrassPointsExact(F, curF);
      const nb = filterNonBacktrackingPartitions(F, pts, curParts, prevCert, prevSourceF, prevForwardPartIdx);
      dualPartitionMatchCount += nb.matchCount;
      if (nb.matchCount !== 1 || nb.filtered.length !== 14) nonBacktrackingPolicyValid = false;
      pool = nb.filtered;
    }
    const choice = pool[prng.nextInt(pool.length)];
    accountBranch(choice);
    if (choice.isSplit) {
      nonBacktrackingHitHumbert = true;
      break;
    }
    if (!choice.transitionCertificate || !isValidDualPartitionKey(choice.dualPartitionKey)) {
      throw new Error("NON_BACKTRACKING_DUAL_KEY_MISMATCH: missing or malformed dual key at smooth transition boundary");
    }
    prevCert = choice.transitionCertificate;
    prevSourceF = curF;
    prevForwardPartIdx = choice.partIdx;
    curF = choice.codomainF;
    if (step < walkSteps) curParts = enumerateRichelotPartitions(F, curF);
  }
  const expectedDualMatches = nonBacktrackingStepsTaken >= 1 ? nonBacktrackingStepsTaken - 1 : 0;
  if (dualPartitionMatchCount !== expectedDualMatches) {
    nonBacktrackingPolicyValid = false;
  }

  // Exact rational vs Float64 1-step split fraction diagnostic (N03)
  const seedSplitFracExact = Number((BigInt(seedSplitCount) << 64n) / 15n) * (1 / 18446744073709551616);
  const seedSplitFracF64 = seedSplitCount / 15;
  const probDiag = classifyF64ProbDiagnostics(seedSplitFracF64, seedSplitFracExact);

  return {
    sampleIndex,
    sweepIndex: point.sweepIndex,
    sweepIndexTuple: point.indexTuple.slice(),
    replicateIndex,
    replicates,
    seed: sampleSeed,
    prime,
    walkSteps,
    splitThreshold,
    seedSuperspecial,
    seedPartitionCount,
    seedSplitCount,
    seedSmoothCount,
    seedExceedsThreshold,
    linDepOracleMatch,
    dualRoundTripMatch,
    allCodomainsSuperspecial,
    verifiedSmoothBranchCount,
    naSplitBranchCount,
    dualPartitionMatchCount,
    nonBacktrackingPolicyValid,
    uniformStep1HitHumbert,
    uniformHitHumbert,
    uniformStepsTaken,
    nonBacktrackingHitHumbert,
    nonBacktrackingStepsTaken,
    seedSplitFracExact,
    seedSplitFracF64,
    f64ProbAbsDiff: probDiag.absDiff,
    f64ProbExecutionStatus: probDiag.executionStatus,
    f64ProbDisagrees: probDiag.disagrees,
  };
}

/* ---- Stratified summaries & directional paired discordance (B23) ---- */

function rateWilsonBlock(rows, field) {
  let count = 0;
  for (let i = 0; i < rows.length; i++) if (rows[i][field]) count++;
  const n = rows.length;
  const w = wilsonInterval(count, n);
  return { count, rate: n > 0 ? count / n : 0, wilson95: { low: w.low, high: w.high } };
}

function distBlock(values) {
  const w = welfordSummary(values);
  return {
    mean: w.ok === false ? null : w.mean,
    sampleStd: w.sampleStd === undefined ? null : w.sampleStd,
    min: w.ok === false ? null : w.min,
    median: quantileR7(values, 0.5).value,
    max: w.ok === false ? null : w.max,
  };
}

function pairedDiscordanceBlock(rows, keyA, keyB) {
  let n00 = 0;
  let n01 = 0;
  let n10 = 0;
  let n11 = 0;
  const n = rows.length;
  for (let i = 0; i < n; i++) {
    const a = rows[i][keyA] ? 1 : 0;
    const b = rows[i][keyB] ? 1 : 0;
    if (a === 0 && b === 0) n00++;
    else if (a === 0 && b === 1) n01++;
    else if (a === 1 && b === 0) n10++;
    else n11++;
  }
  const discordantCount = n01 + n10;
  return {
    n00,
    n01,
    n10,
    n11,
    discordantCount,
    discordanceRate: n > 0 ? discordantCount / n : 0,
    pairedRateDiff: n > 0 ? (n10 - n01) / n : 0,
  };
}

export function summarizeExp13(samples, _recipe) {
  const groups = new Map();
  const pSet = new Set();
  const tSet = new Set();

  let allSeedsSuperspecial = true;
  let allPartitionCounts15 = true;
  let allLinDepOracleMatch = true;
  let allDualRoundTripMatch = true;
  let allCodomainsSuperspecial = true;
  let allNonBacktrackingPolicyValid = true;
  let maxF64ProbDiff = 0;

  let seedExceedsThresholdCount = 0;
  let verifiedSmoothBranchTotal = 0;
  let naSplitBranchTotal = 0;
  let uniformStep1HitCount = 0;
  let uniformHitCount = 0;
  let nonBacktrackingHitCount = 0;
  let f64ProbDisagreeCount = 0;
  let f64ProbExecutionFailureCount = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    pSet.add(s.prime);
    tSet.add(s.walkSteps);

    if (!s.seedSuperspecial) allSeedsSuperspecial = false;
    if (s.seedPartitionCount !== 15) allPartitionCounts15 = false;
    if (!s.linDepOracleMatch) allLinDepOracleMatch = false;
    if (!s.dualRoundTripMatch) allDualRoundTripMatch = false;
    if (!s.allCodomainsSuperspecial) allCodomainsSuperspecial = false;
    const expectedDualMatches = s.nonBacktrackingStepsTaken >= 1 ? s.nonBacktrackingStepsTaken - 1 : 0;
    if (!s.nonBacktrackingPolicyValid || s.dualPartitionMatchCount !== expectedDualMatches) {
      allNonBacktrackingPolicyValid = false;
    }
    if (s.f64ProbAbsDiff > maxF64ProbDiff) maxF64ProbDiff = s.f64ProbAbsDiff;

    if (s.seedExceedsThreshold) seedExceedsThresholdCount++;
    verifiedSmoothBranchTotal += s.verifiedSmoothBranchCount;
    naSplitBranchTotal += s.naSplitBranchCount;
    if (s.uniformStep1HitHumbert) uniformStep1HitCount++;
    if (s.uniformHitHumbert) uniformHitCount++;
    if (s.nonBacktrackingHitHumbert) nonBacktrackingHitCount++;
    if (s.f64ProbDisagrees) f64ProbDisagreeCount++;
    if (s.f64ProbExecutionStatus !== "OK") f64ProbExecutionFailureCount++;

    const key = "p=" + s.prime + "|t=" + s.walkSteps + "|thr=" + s.splitThreshold;
    let bucket = groups.get(key);
    if (!bucket) {
      bucket = { key, prime: s.prime, walkSteps: s.walkSteps, splitThreshold: s.splitThreshold, rows: [] };
      groups.set(key, bucket);
    }
    bucket.rows.push(s);
  }

  const ordered = Array.from(groups.values()).sort((a, b) => {
    if (a.prime !== b.prime) return a.prime - b.prime;
    if (a.walkSteps !== b.walkSteps) return a.walkSteps - b.walkSteps;
    return a.splitThreshold - b.splitThreshold;
  });

  const stratified = ordered.map((g) => {
    const rows = g.rows;
    const first = rows[0];
    return {
      key: g.key,
      prime: g.prime,
      walkSteps: g.walkSteps,
      splitThreshold: g.splitThreshold,
      n: rows.length,
      seedSplitCount: first.seedSplitCount,
      seedSmoothCount: first.seedSmoothCount,
      seedSplitFraction: first.seedSplitFracExact,
      seedExceedsThreshold: {
        deterministic: true,
        value: first.seedExceedsThreshold,
        seedSplitCount: first.seedSplitCount,
        partitionCount: first.seedPartitionCount,
        splitThreshold: g.splitThreshold,
      },
      uniformStepsTaken: distBlock(rows.map((r) => r.uniformStepsTaken)),
      nonBacktrackingStepsTaken: distBlock(rows.map((r) => r.nonBacktrackingStepsTaken)),
      uniformStep1Hit: rateWilsonBlock(rows, "uniformStep1HitHumbert"),
      uniformHitHumbert: rateWilsonBlock(rows, "uniformHitHumbert"),
      nonBacktrackingHitHumbert: rateWilsonBlock(rows, "nonBacktrackingHitHumbert"),
      pairedDiscordance: {
        uniformVsNonBacktracking: pairedDiscordanceBlock(rows, "uniformHitHumbert", "nonBacktrackingHitHumbert"),
        step1VsWalk: pairedDiscordanceBlock(rows, "uniformStep1HitHumbert", "uniformHitHumbert"),
      },
    };
  });

  return {
    count: samples.length,
    primes: Array.from(pSet).sort((a, b) => a - b),
    walkSteps: Array.from(tSet).sort((a, b) => a - b),
    cellCount: stratified.length,
    stratified,
    pooledDescriptive: {
      note: "Descriptive pooled counts across heterogeneous (prime, walkSteps) cells; use stratified[].* wilson95 for per-cell inference.",
      seedExceedsThresholdCount,
      verifiedSmoothBranchTotal,
      naSplitBranchTotal,
      uniformStep1HitCount,
      uniformHitCount,
      nonBacktrackingHitCount,
      f64ProbDisagreeCount,
      f64ProbExecutionFailureCount,
    },
    invariants: {
      allSeedsSuperspecial,
      allPartitionCounts15,
      allLinDepOracleMatch,
      allDualRoundTripMatch,
      allCodomainsSuperspecial,
      allNonBacktrackingPolicyValid,
      maxF64ProbDiff,
    },
  };
}

export function evaluateExp13Status(summary) {
  if (!summary || summary.count === 0) {
    return { status: "INCOMPLETE", errors: ["EXP-13-001 computed zero samples"], warnings: [] };
  }
  const inv = summary.invariants;
  if (
    !inv ||
    !inv.allSeedsSuperspecial ||
    !inv.allPartitionCounts15 ||
    !inv.allLinDepOracleMatch ||
    !inv.allDualRoundTripMatch ||
    !inv.allCodomainsSuperspecial ||
    !inv.allNonBacktrackingPolicyValid
  ) {
    return { status: "FAIL", errors: ["EXP-13-001 mandatory genus-2 Richelot invariants failed"], warnings: [] };
  }
  return { status: "PASS", errors: [], warnings: [] };
}

/* ---- Strict schema/integrity verifiers ---- */

function isPlainObj(v) {
  if (v === null || typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

export function verifyExp13Sample(s, ctx, reportError) {
  const sp = "$.results[" + (ctx && ctx.expectedSampleIndex !== undefined ? ctx.expectedSampleIndex : 0) + "]";
  if (!isPlainObj(s)) {
    reportError(sp, "NOT_OBJECT", "sample must be a plain object");
    return;
  }
  for (const k of SAMPLE_KEYS) {
    if (!Object.hasOwn(s, k)) reportError(sp + "." + k, "MISSING_SAMPLE_FIELD", "missing sample field " + k);
  }
  for (const k of Object.keys(s)) {
    if (!SAMPLE_KEYS.includes(k)) reportError(sp + "." + k, "UNKNOWN_SAMPLE_FIELD", "unexpected sample field " + k);
  }
  if (!EXP13_F64_PROB_STATUS_CODES.includes(s.f64ProbExecutionStatus)) {
    reportError(sp + ".f64ProbExecutionStatus", "INVALID_STATUS_CODE", "unknown f64ProbExecutionStatus");
  }
  if (ctx && ctx.identityValid && ctx.recipe && ctx.expectedSweepValues && ctx.expectedSeed) {
    const expected = executeExp13Sample({
      recipe: ctx.recipe,
      point: {
        sweepIndex: ctx.expectedSweepIndex,
        indexTuple: ctx.expectedSweepTuple,
        values: ctx.expectedSweepValues,
      },
      replicateIndex: ctx.expectedReplicateIndex,
      sampleIndex: ctx.expectedSampleIndex,
      replicates: ctx.recipe.replicates,
      sampleSeed: ctx.expectedSeed,
    });
    for (const k of SAMPLE_KEYS) {
      if (k === "sweepIndexTuple") continue;
      if (s[k] !== expected[k]) {
        reportError(sp + "." + k, "SAMPLE_INCONSISTENT",
          "EXP-13-001 sample field " + k + " differs from deterministic recomputation");
      }
    }
  }
}

export function verifyExp13Summary(r, _ctx, reportError) {
  const results = Array.isArray(r && r.results) ? r.results : [];
  const s = r && r.summary === undefined ? {} : (r && r.summary);
  if (results.length === 0) {
    if (isPlainObj(s) && Object.keys(s).length !== 0) {
      reportError("$.summary", "SUMMARY_INCONSISTENT", "summary must be empty when no samples were computed");
    }
    return;
  }
  if (!isPlainObj(s)) {
    reportError("$.summary", "NOT_OBJECT", "summary must be a plain object");
    return;
  }
  for (const k of SUMMARY_KEYS) {
    if (!Object.hasOwn(s, k)) reportError("$.summary." + k, "MISSING_SUMMARY_FIELD", "missing summary field " + k);
  }
  for (const k of Object.keys(s)) {
    if (!SUMMARY_KEYS.includes(k)) reportError("$.summary." + k, "UNKNOWN_SUMMARY_FIELD", "unexpected summary field " + k);
  }
  const recomputed = summarizeExp13(results, r.recipe);
  if (JSON.stringify(s) !== JSON.stringify(recomputed)) {
    reportError("$.summary", "SUMMARY_INCONSISTENT", "EXP-13-001 summary does not match recomputed samples");
  }
  const expectedEval = evaluateExp13Status(recomputed);
  if (r.status === "PASS" && expectedEval.status !== "PASS") {
    reportError("$.status", "STATUS_MISMATCH", "EXP-13-001 reports PASS while invariants evaluate to " + expectedEval.status);
  }
}

