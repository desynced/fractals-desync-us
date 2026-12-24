/* EXP-01-001: Kleinian Column -- Mobius word equivalence and precision stability.
 * Compares exact Gaussian-integer SL(2, Z[i]) / PSL(2, Z[i]) Mobius word ground
 * truth (BigInt, exact det = 1 + 0i, exact projective equivalence W == +/- W_equiv
 * on Q(i) test points) against IEEE-754 Float64 and Float32 (Math.fround) matrix
 * multiplication on algebraically equivalent words.
 * Scope (N15): Tests Mobius word equivalence and precision stability; limit-set
 * dimension estimation is listed as a planned future extension.
 * Pure ES module (Node + browser). Zero transcendental Math.* calls. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { createPrng } from "../prng.js";
import { welfordSummary, quantileR7, wilsonInterval } from "../stats.js";
import { canonicalEqual } from "../provenance.js";
import { isCanonicalNumber } from "../canonical_grid.js";

export const EXP01_ID = "EXP-01-001";
export const EXP01_IMPLEMENTATION_VERSION = "1.4.0-exp01-v1";

export const EXP01_MIN_WORD_LENGTH = 4;
export const EXP01_MAX_WORD_LENGTH = 40;
export const EXP01_MIN_RELATOR_COUNT = 1;
export const EXP01_MAX_RELATOR_COUNT = 6;
export const EXP01_DEFAULT_DRIFT_TOL = 0.0001;
export const EXP01_MIN_DRIFT_TOL = 0.000001;
export const EXP01_MAX_DRIFT_TOL = 0.01;
export const EXP01_EXEC_STATUS_CODES = Object.freeze(["OK", "NONFINITE_VALUE", "NEGATIVE_VALUE", "POLE_DEGENERATE"]);

export const EXP01_DEFAULT_BUDGET = Object.freeze({
  maxSweepPoints: 10000,
  maxSamples: 20000,
  maxReplicates: 1000,
  maxWallMs: 120000,
});

export const EXP01_PARAMETER_SCHEMA = Object.freeze({
  driftTol: Object.freeze({ type: "number", min: EXP01_MIN_DRIFT_TOL, max: EXP01_MAX_DRIFT_TOL }),
});

export const EXP01_SWEEP_SCHEMA = Object.freeze({
  wordLength: Object.freeze({ type: "integer", min: EXP01_MIN_WORD_LENGTH, max: EXP01_MAX_WORD_LENGTH }),
  relatorCount: Object.freeze({ type: "integer", min: EXP01_MIN_RELATOR_COUNT, max: EXP01_MAX_RELATOR_COUNT }),
});

export const EXP01_METRIC_SCHEMA = Object.freeze({
  exactDetOne: Object.freeze({ type: "boolean" }),
  exactPslEquiv: Object.freeze({ type: "boolean" }),
  exactMobiusEquiv: Object.freeze({ type: "boolean" }),
  f64DetDrift: Object.freeze({ type: "number", nullable: true }),
  f64ExactDrift: Object.freeze({ type: "number", nullable: true }),
  f64EquivDrift: Object.freeze({ type: "number", nullable: true }),
  f64ExecutionStatus: Object.freeze({ type: "string" }),
  f64Disagrees: Object.freeze({ type: "boolean" }),
  f32DetDrift: Object.freeze({ type: "number", nullable: true }),
  f32ExactDrift: Object.freeze({ type: "number", nullable: true }),
  f32EquivDrift: Object.freeze({ type: "number", nullable: true }),
  f32ExecutionStatus: Object.freeze({ type: "string" }),
  f32Disagrees: Object.freeze({ type: "boolean" }),
});

const SAMPLE_KEYS = Object.freeze([
  "sampleIndex",
  "sweepIndex",
  "sweepIndexTuple",
  "replicateIndex",
  "replicates",
  "seed",
  "wordLength",
  "relatorCount",
  "equivWordLength",
  "driftTol",
  "exactDetOne",
  "exactPslEquiv",
  "exactMobiusEquiv",
  "exactMaxCoordBits",
  "f64DetDrift",
  "f64ExactDrift",
  "f64EquivDrift",
  "f64ExecutionStatus",
  "f64Disagrees",
  "f32DetDrift",
  "f32ExactDrift",
  "f32EquivDrift",
  "f32ExecutionStatus",
  "f32Disagrees",
]);

const SUMMARY_KEYS = Object.freeze([
  "count",
  "wordLengths",
  "relatorCounts",
  "cellCount",
  "stratified",
  "pooledDescriptive",
  "invariants",
]);

export function buildDefaultExp01Recipe() {
  return {
    experimentSchemaVersion: 1,
    experimentId: EXP01_ID,
    backend: "cpu-f64",
    precision: "float64",
    seed: 20260101,
    replicates: 4,
    sweep: [
      { name: "wordLength", values: [8, 16, 28] },
      { name: "relatorCount", values: [1, 3] },
    ],
    parameters: {
      driftTol: EXP01_DEFAULT_DRIFT_TOL,
    },
    budget: Object.assign({}, EXP01_DEFAULT_BUDGET),
  };
}

function isPlainObject(x) {
  return x !== null && typeof x === "object" && !Array.isArray(x);
}

export function isCanonicalTol(x) {
  return isCanonicalNumber(x, EXP01_MIN_DRIFT_TOL, EXP01_MAX_DRIFT_TOL, 1e6);
}

/* ---------- Exact Gaussian integer Z[i] and SL(2, Z[i]) arithmetic ---------- */

function gi(r, i) {
  return [BigInt(r), BigInt(i)];
}

function giAdd(a, b) {
  return [a[0] + b[0], a[1] + b[1]];
}

function giSub(a, b) {
  return [a[0] - b[0], a[1] - b[1]];
}

function giMul(a, b) {
  return [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
}

function giNeg(a) {
  return [-a[0], -a[1]];
}

function giEq(a, b) {
  return a[0] === b[0] && a[1] === b[1];
}

function giNormSq(a) {
  return a[0] * a[0] + a[1] * a[1];
}

function giConj(a) {
  return [a[0], -a[1]];
}

function bigAbs(x) {
  return x < 0n ? -x : x;
}

function bigBitLength(x) {
  let v = bigAbs(x);
  if (v === 0n) return 0;
  let bits = 0;
  while (v > 0n) {
    v >>= 1n;
    bits++;
  }
  return bits;
}

export function checkMatrix2x2Dim(M, label = "matrix") {
  if (!Array.isArray(M) || M.length !== 2 || !Array.isArray(M[0]) || !Array.isArray(M[1]) || M[0].length !== 2 || M[1].length !== 2) {
    throw new RangeError("DIMENSION_MISMATCH: " + label + " must be a 2x2 matrix");
  }
}

export function sl2Identity() {
  return [
    [gi(1, 0), gi(0, 0)],
    [gi(0, 0), gi(1, 0)],
  ];
}

export function sl2MulExact(A, B) {
  checkMatrix2x2Dim(A, "A");
  checkMatrix2x2Dim(B, "B");
  return [
    [
      giAdd(giMul(A[0][0], B[0][0]), giMul(A[0][1], B[1][0])),
      giAdd(giMul(A[0][0], B[0][1]), giMul(A[0][1], B[1][1])),
    ],
    [
      giAdd(giMul(A[1][0], B[0][0]), giMul(A[1][1], B[1][0])),
      giAdd(giMul(A[1][0], B[0][1]), giMul(A[1][1], B[1][1])),
    ],
  ];
}

export function sl2DetExact(M) {
  checkMatrix2x2Dim(M, "M");
  return giSub(giMul(M[0][0], M[1][1]), giMul(M[0][1], M[1][0]));
}

export function sl2InvExact(M) {
  checkMatrix2x2Dim(M, "M");
  // For det(M) = 1: [[d, -b], [-c, a]]
  return [
    [M[1][1], giNeg(M[0][1])],
    [giNeg(M[1][0]), M[0][0]],
  ];
}

export function psl2EqualExact(A, B) {
  checkMatrix2x2Dim(A, "A");
  checkMatrix2x2Dim(B, "B");
  const pos =
    giEq(A[0][0], B[0][0]) &&
    giEq(A[0][1], B[0][1]) &&
    giEq(A[1][0], B[1][0]) &&
    giEq(A[1][1], B[1][1]);
  if (pos) return true;
  return (
    giEq(A[0][0], giNeg(B[0][0])) &&
    giEq(A[0][1], giNeg(B[0][1])) &&
    giEq(A[1][0], giNeg(B[1][0])) &&
    giEq(A[1][1], giNeg(B[1][1]))
  );
}

/* Canonical SL(2, Z[i]) generators and their inverses (all det = 1). */
export const EXP01_GENERATORS = Object.freeze([
  Object.freeze({ name: "S", inv: 1, m: [[gi(0, 0), gi(-1, 0)], [gi(1, 0), gi(0, 0)]] }),
  Object.freeze({ name: "Sinv", inv: 0, m: [[gi(0, 0), gi(1, 0)], [gi(-1, 0), gi(0, 0)]] }),
  Object.freeze({ name: "T", inv: 3, m: [[gi(1, 0), gi(1, 0)], [gi(0, 0), gi(1, 0)]] }),
  Object.freeze({ name: "Tinv", inv: 2, m: [[gi(1, 0), gi(-1, 0)], [gi(0, 0), gi(1, 0)]] }),
  Object.freeze({ name: "U", inv: 5, m: [[gi(1, 0), gi(0, 1)], [gi(0, 0), gi(1, 0)]] }),
  Object.freeze({ name: "Uinv", inv: 4, m: [[gi(1, 0), gi(0, -1)], [gi(0, 0), gi(1, 0)]] }),
  Object.freeze({ name: "L", inv: 7, m: [[gi(1, 0), gi(0, 0)], [gi(1, 0), gi(1, 0)]] }),
  Object.freeze({ name: "Linv", inv: 6, m: [[gi(1, 0), gi(0, 0)], [gi(-1, 0), gi(1, 0)]] }),
  Object.freeze({ name: "V", inv: 9, m: [[gi(1, 0), gi(0, 0)], [gi(0, 1), gi(1, 0)]] }),
  Object.freeze({ name: "Vinv", inv: 8, m: [[gi(1, 0), gi(0, 0)], [gi(0, -1), gi(1, 0)]] }),
  Object.freeze({ name: "K", inv: 11, m: [[gi(2, 0), gi(1, 0)], [gi(1, 0), gi(1, 0)]] }),
  Object.freeze({ name: "Kinv", inv: 10, m: [[gi(1, 0), gi(-1, 0)], [gi(-1, 0), gi(2, 0)]] }),
  Object.freeze({ name: "H", inv: 13, m: [[gi(1, 1), gi(0, 1)], [gi(0, -1), gi(1, -1)]] }),
  Object.freeze({ name: "Hinv", inv: 12, m: [[gi(1, -1), gi(0, -1)], [gi(0, 1), gi(1, 1)]] }),
  Object.freeze({ name: "P", inv: 15, m: [[gi(3, 0), gi(2, 0)], [gi(1, 0), gi(1, 0)]] }),
  Object.freeze({ name: "Pinv", inv: 14, m: [[gi(1, 0), gi(-2, 0)], [gi(-1, 0), gi(3, 0)]] }),
  Object.freeze({ name: "Q", inv: 17, m: [[gi(2, 1), gi(2, 0)], [gi(2, 0), gi(2, -1)]] }),
  Object.freeze({ name: "Qinv", inv: 16, m: [[gi(2, -1), gi(-2, 0)], [gi(-2, 0), gi(2, 1)]] }),
]);

/* Exact PSL(2, Z[i]) identity relators (= +/- I in SL(2, Z[i])):
 *   0: S^2 = -I
 *   1: (S * T)^3 = -I
 *   2: T * U * T^-1 * U^-1 = I (parabolic commutator)
 *   3: S * L * S^-1 * T = I (conjugation identity)
 *   4: L * V * L^-1 * V^-1 = I (lower-triangular commutator)
 *   5: S * V * S^-1 * U = I (complex conjugation identity)
 */
export const EXP01_RELATORS = Object.freeze([
  Object.freeze([0, 0]),
  Object.freeze([0, 2, 0, 2, 0, 2]),
  Object.freeze([2, 4, 3, 5]),
  Object.freeze([0, 6, 1, 2]),
  Object.freeze([6, 8, 7, 9]),
  Object.freeze([0, 8, 1, 4]),
]);

export function evalWordExact(word) {
  let acc = sl2Identity();
  for (let i = 0; i < word.length; i++) {
    acc = sl2MulExact(acc, EXP01_GENERATORS[word[i]].m);
  }
  return acc;
}

/* Exact Mobius action of M in SL(2, Z[i]) on z0 = (pRe + pIm*i) / qDen in Q(i).
 * Returns { ok, numRe, numIm, den } where value = (numRe + numIm*i) / den with den > 0n.
 */
export function mobiusExactOnQi(M, pRe, pIm, qDen) {
  checkMatrix2x2Dim(M, "M");
  const p = [BigInt(pRe), BigInt(pIm)];
  const q = [BigInt(qDen), 0n];
  // num = a*p + b*q, denC = c*p + d*q
  const num = giAdd(giMul(M[0][0], p), giMul(M[0][1], q));
  const denC = giAdd(giMul(M[1][0], p), giMul(M[1][1], q));
  const dNorm = giNormSq(denC);
  if (dNorm === 0n) {
    return { ok: false, numRe: 0n, numIm: 0n, den: 0n };
  }
  const prod = giMul(num, giConj(denC));
  return { ok: true, numRe: prod[0], numIm: prod[1], den: dNorm };
}

export function qiEqual(a, b) {
  if (!a.ok || !b.ok) return false;
  return a.numRe * b.den === b.numRe * a.den && a.numIm * b.den === b.numIm * a.den;
}

/* Convert large exact BigInt ratio num/den (den > 0n) to Float64 without overflow. */
export function bigIntRatioToFloat64(num, den) {
  if (den <= 0n) return Number.NaN;
  if (num === 0n) return 0;
  const neg = num < 0n;
  const a = neg ? -num : num;
  const shiftA = bigBitLength(a);
  const shiftD = bigBitLength(den);
  const maxBits = shiftA > shiftD ? shiftA : shiftD;
  let val;
  if (maxBits <= 500) {
    val = Number(a) / Number(den);
  } else {
    const drop = maxBits - 500;
    const sa = a >> BigInt(drop);
    const sd = den >> BigInt(drop);
    val = sd === 0n ? Number.POSITIVE_INFINITY : Number(sa) / Number(sd);
  }
  return neg ? -val : val;
}

/* ---------- Float64 and Float32 (Math.fround) SL(2, C) arithmetic ---------- */

function c64Add(a, b) { return [a[0] + b[0], a[1] + b[1]]; }
function c64Sub(a, b) { return [a[0] - b[0], a[1] - b[1]]; }
function c64Mul(a, b) { return [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]]; }
function c64Finite(a) { return Number.isFinite(a[0]) && Number.isFinite(a[1]); }

function c32(r, i) { return [Math.fround(r), Math.fround(i)]; }
function c32Add(a, b) { return [Math.fround(a[0] + b[0]), Math.fround(a[1] + b[1])]; }
function c32Sub(a, b) { return [Math.fround(a[0] - b[0]), Math.fround(a[1] - b[1])]; }
function c32Mul(a, b) {
  const re = Math.fround(Math.fround(a[0] * b[0]) - Math.fround(a[1] * b[1]));
  const im = Math.fround(Math.fround(a[0] * b[1]) + Math.fround(a[1] * b[0]));
  return [re, im];
}

function matToFloat(M, useF32) {
  checkMatrix2x2Dim(M, "M");
  const conv = useF32 ? c32 : (r, i) => [Number(r), Number(i)];
  return [
    [conv(Number(M[0][0][0]), Number(M[0][0][1])), conv(Number(M[0][1][0]), Number(M[0][1][1]))],
    [conv(Number(M[1][0][0]), Number(M[1][0][1])), conv(Number(M[1][1][0]), Number(M[1][1][1]))],
  ];
}

export function evalWordFloat(word, useF32, options = {}) {
  const add = useF32 ? c32Add : c64Add;
  const mul = useF32 ? c32Mul : c64Mul;
  const conv = useF32 ? c32 : (r, i) => [r, i];
  let acc = options.initMatrix
    ? options.initMatrix
    : [[conv(1, 0), conv(0, 0)], [conv(0, 0), conv(1, 0)]];
  checkMatrix2x2Dim(acc, "initMatrix");
  let nonFinite = false;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 2; c++) {
      if (!c64Finite(acc[r][c])) nonFinite = true;
    }
  }
  for (let idx = 0; idx < word.length && !nonFinite; idx++) {
    const G = matToFloat(EXP01_GENERATORS[word[idx]].m, useF32);
    const next = [
      [
        add(mul(acc[0][0], G[0][0]), mul(acc[0][1], G[1][0])),
        add(mul(acc[0][0], G[0][1]), mul(acc[0][1], G[1][1])),
      ],
      [
        add(mul(acc[1][0], G[0][0]), mul(acc[1][1], G[1][0])),
        add(mul(acc[1][0], G[0][1]), mul(acc[1][1], G[1][1])),
      ],
    ];
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 2; c++) {
        if (!c64Finite(next[r][c])) nonFinite = true;
      }
    }
    acc = next;
  }
  return { matrix: acc, nonFinite };
}

export function evalFloatPairDiagnostics(M1Res, M2Res, z0Re, z0Im, exactWRe, exactWIm, driftTol, useF32) {
  if (M1Res.nonFinite || M2Res.nonFinite) {
    return {
      detDrift: null,
      exactDrift: null,
      equivDrift: null,
      executionStatus: "NONFINITE_VALUE",
      disagrees: true,
    };
  }
  const add = useF32 ? c32Add : c64Add;
  const sub = useF32 ? c32Sub : c64Sub;
  const mul = useF32 ? c32Mul : c64Mul;
  const z0 = useF32 ? c32(z0Re, z0Im) : [z0Re, z0Im];

  function detErr(M) {
    const d = sub(mul(M[0][0], M[1][1]), mul(M[0][1], M[1][0]));
    if (!c64Finite(d)) return Number.NaN;
    const dr = d[0] - 1;
    const di = d[1];
    const sq = dr * dr + di * di;
    if (!Number.isFinite(sq)) return Number.NaN;
    return Math.sqrt(sq);
  }

  function mobius(M) {
    const num = add(mul(M[0][0], z0), M[0][1]);
    const den = add(mul(M[1][0], z0), M[1][1]);
    if (!c64Finite(num) || !c64Finite(den)) return { status: "NONFINITE_VALUE", val: null };
    const d2 = useF32
      ? Math.fround(Math.fround(den[0] * den[0]) + Math.fround(den[1] * den[1]))
      : den[0] * den[0] + den[1] * den[1];
    if (!Number.isFinite(d2)) return { status: "NONFINITE_VALUE", val: null };
    if (d2 === 0) return { status: "POLE_DEGENERATE", val: null };
    if (useF32) {
      const re = Math.fround(Math.fround(Math.fround(num[0] * den[0]) + Math.fround(num[1] * den[1])) / d2);
      const im = Math.fround(Math.fround(Math.fround(num[1] * den[0]) - Math.fround(num[0] * den[1])) / d2);
      if (!Number.isFinite(re) || !Number.isFinite(im)) return { status: "NONFINITE_VALUE", val: null };
      return { status: "OK", val: [re, im] };
    }
    const re = (num[0] * den[0] + num[1] * den[1]) / d2;
    const im = (num[1] * den[0] - num[0] * den[1]) / d2;
    if (!Number.isFinite(re) || !Number.isFinite(im)) return { status: "NONFINITE_VALUE", val: null };
    return { status: "OK", val: [re, im] };
  }

  const d1 = detErr(M1Res.matrix);
  const d2 = detErr(M2Res.matrix);
  if (!Number.isFinite(d1) || !Number.isFinite(d2)) {
    return { detDrift: null, exactDrift: null, equivDrift: null, executionStatus: "NONFINITE_VALUE", disagrees: true };
  }
  const detDrift = d1 >= d2 ? d1 : d2;

  const w1 = mobius(M1Res.matrix);
  const w2 = mobius(M2Res.matrix);
  if (w1.status === "NONFINITE_VALUE" || w2.status === "NONFINITE_VALUE") {
    return { detDrift: null, exactDrift: null, equivDrift: null, executionStatus: "NONFINITE_VALUE", disagrees: true };
  }
  if (w1.status === "POLE_DEGENERATE" || w2.status === "POLE_DEGENERATE") {
    return { detDrift, exactDrift: null, equivDrift: null, executionStatus: "POLE_DEGENERATE", disagrees: true };
  }

  const ex1Sq = (w1.val[0] - exactWRe) * (w1.val[0] - exactWRe) + (w1.val[1] - exactWIm) * (w1.val[1] - exactWIm);
  const ex2Sq = (w2.val[0] - exactWRe) * (w2.val[0] - exactWRe) + (w2.val[1] - exactWIm) * (w2.val[1] - exactWIm);
  const eqSq = (w1.val[0] - w2.val[0]) * (w1.val[0] - w2.val[0]) + (w1.val[1] - w2.val[1]) * (w1.val[1] - w2.val[1]);
  if (!Number.isFinite(ex1Sq) || !Number.isFinite(ex2Sq) || !Number.isFinite(eqSq)) {
    return { detDrift: null, exactDrift: null, equivDrift: null, executionStatus: "NONFINITE_VALUE", disagrees: true };
  }
  const ex1 = Math.sqrt(ex1Sq);
  const ex2 = Math.sqrt(ex2Sq);
  const equivDrift = Math.sqrt(eqSq);
  if (!Number.isFinite(ex1) || !Number.isFinite(ex2) || !Number.isFinite(equivDrift)) {
    return { detDrift: null, exactDrift: null, equivDrift: null, executionStatus: "NONFINITE_VALUE", disagrees: true };
  }
  const exactDrift = ex1 >= ex2 ? ex1 : ex2;
  if (detDrift < 0 || exactDrift < 0 || equivDrift < 0) {
    return { detDrift: null, exactDrift: null, equivDrift: null, executionStatus: "NEGATIVE_VALUE", disagrees: true };
  }
  const disagrees = detDrift > driftTol || exactDrift > driftTol || equivDrift > driftTol;
  return {
    detDrift,
    exactDrift,
    equivDrift,
    executionStatus: "OK",
    disagrees,
  };
}

/* ---------- Word generation & relator insertion ---------- */

export function generateKleinianWordPair(wordLength, relatorCount, prng) {
  const nGen = EXP01_GENERATORS.length;
  const word = [];
  for (let i = 0; i < wordLength; i++) {
    let g = prng.nextInt(nGen);
    if (word.length > 0 && EXP01_GENERATORS[word[word.length - 1]].inv === g) {
      g = (g + 2) % nGen;
    }
    word.push(g);
  }
  const equiv = word.slice();
  for (let r = 0; r < relatorCount; r++) {
    const rel = EXP01_RELATORS[prng.nextInt(EXP01_RELATORS.length)];
    const conj = prng.nextInt(nGen);
    const conjInv = EXP01_GENERATORS[conj].inv;
    const block = [conj].concat(rel, [conjInv]);
    const pos = prng.nextInt(equiv.length + 1);
    equiv.splice(pos, 0, ...block);
  }
  return { word, equiv };
}

/* ---------- Validation & workload ---------- */

export function validateExp01Params(params, path, report) {
  let n = 0;
  if (!isPlainObject(params)) return 0;
  if (params.driftTol !== undefined && !isCanonicalTol(params.driftTol)) {
    n++;
    report(path + ".driftTol", "INVALID_PARAMETER",
      "driftTol must be a canonical 6-decimal number in [0.000001, 0.01]");
  }
  return n;
}

export function validateExp01Sweep(sweep, path, report) {
  let n = 0;
  const fail = (p, code, msg) => { n++; report(p, code, msg); };
  if (!Array.isArray(sweep)) {
    fail(path, "NOT_ARRAY", "sweep must be an array");
    return n;
  }
  const seen = new Set();
  for (let i = 0; i < sweep.length; i++) {
    const ax = sweep[i];
    if (!isPlainObject(ax) || typeof ax.name !== "string") continue;
    if (ax.name !== "wordLength" && ax.name !== "relatorCount") {
      fail(path + "[" + i + "].name", "UNKNOWN_SWEEP_AXIS",
        "EXP-01-001 allows only wordLength and relatorCount sweep axes");
      continue;
    }
    if (seen.has(ax.name)) {
      fail(path + "[" + i + "].name", "DUPLICATE_SWEEP_AXIS", "duplicate sweep axis " + ax.name);
      continue;
    }
    seen.add(ax.name);
    if (!Array.isArray(ax.values) || ax.values.length === 0) continue;
    for (let j = 0; j < ax.values.length; j++) {
      const val = ax.values[j];
      if (ax.name === "wordLength") {
        if (typeof val !== "number" || !Number.isInteger(val) || val < EXP01_MIN_WORD_LENGTH || val > EXP01_MAX_WORD_LENGTH) {
          fail(path + "[" + i + "].values[" + j + "]", "INVALID_SWEEP_VALUE",
            "wordLength must be an integer in [" + EXP01_MIN_WORD_LENGTH + ", " + EXP01_MAX_WORD_LENGTH + "]");
        }
      } else if (ax.name === "relatorCount") {
        if (typeof val !== "number" || !Number.isInteger(val) || val < EXP01_MIN_RELATOR_COUNT || val > EXP01_MAX_RELATOR_COUNT) {
          fail(path + "[" + i + "].values[" + j + "]", "INVALID_SWEEP_VALUE",
            "relatorCount must be an integer in [" + EXP01_MIN_RELATOR_COUNT + ", " + EXP01_MAX_RELATOR_COUNT + "]");
        }
      }
    }
  }
  return n;
}

export function estimateExp01Workload(recipe) {
  const sweep = Array.isArray(recipe && recipe.sweep) ? recipe.sweep : [];
  let sweepPoints = 1;
  let maxLen = 16;
  for (let i = 0; i < sweep.length; i++) {
    const ax = sweep[i];
    if (ax && Array.isArray(ax.values) && ax.values.length > 0) {
      sweepPoints *= ax.values.length;
      if (ax.name === "wordLength") {
        for (const v of ax.values) if (typeof v === "number" && v > maxLen) maxLen = v;
      }
    }
  }
  const replicates = (recipe && Number.isSafeInteger(recipe.replicates) && recipe.replicates > 0)
    ? recipe.replicates : 1;
  const samples = sweepPoints * replicates;
  return {
    sweepPoints,
    replicates,
    samples,
    estimatedBytes: samples * 768,
    estimatedWorkUnits: samples * maxLen * 20,
  };
}

/* ---------- Sample execution ---------- */

export function executeExp01Sample(ctx) {
  const { recipe, point, replicateIndex, sampleIndex, replicates, sampleSeed } = ctx;
  const prng = createPrng(sampleSeed);
  const wordLength = point.values.wordLength !== undefined ? point.values.wordLength : 16;
  const relatorCount = point.values.relatorCount !== undefined ? point.values.relatorCount : 1;
  const params = (recipe && recipe.parameters) || {};
  const driftTol = params.driftTol !== undefined ? params.driftTol : EXP01_DEFAULT_DRIFT_TOL;

  const { word, equiv } = generateKleinianWordPair(wordLength, relatorCount, prng);

  // Pick a seeded Gaussian-rational test point z0 = (pRe + pIm*i) / 8 (exact dyadic denominator)
  let pRe = prng.nextInt(13) - 6;
  let pIm = prng.nextInt(13) - 6;
  if (pRe === 0 && pIm === 0) pRe = 3;
  const qDen = 8;

  const mExact = evalWordExact(word);
  const mEquivExact = evalWordExact(equiv);

  const det1 = sl2DetExact(mExact);
  const det2 = sl2DetExact(mEquivExact);
  const exactDetOne = giEq(det1, gi(1, 0)) && giEq(det2, gi(1, 0));

  // Independent PSL(2, Z[i]) check: M_exact == +/- M_equiv_exact AND M_exact * M_equiv_exact^-1 == +/- I
  const prodInv = sl2MulExact(mExact, sl2InvExact(mEquivExact));
  const exactPslEquiv = psl2EqualExact(mExact, mEquivExact) && psl2EqualExact(prodInv, sl2Identity());

  let exactW1 = mobiusExactOnQi(mExact, pRe, pIm, qDen);
  let exactW2 = mobiusExactOnQi(mEquivExact, pRe, pIm, qDen);
  if (!exactW1.ok || !exactW2.ok) {
    // Shift test point off pole deterministically
    pRe += 1;
    pIm += 2;
    exactW1 = mobiusExactOnQi(mExact, pRe, pIm, qDen);
    exactW2 = mobiusExactOnQi(mEquivExact, pRe, pIm, qDen);
  }
  const exactMobiusEquiv = exactW1.ok && exactW2.ok && qiEqual(exactW1, exactW2);

  let exactMaxCoordBits = 0;
  for (const M of [mExact, mEquivExact]) {
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 2; c++) {
        const b0 = bigBitLength(M[r][c][0]);
        const b1 = bigBitLength(M[r][c][1]);
        if (b0 > exactMaxCoordBits) exactMaxCoordBits = b0;
        if (b1 > exactMaxCoordBits) exactMaxCoordBits = b1;
      }
    }
  }

  const exactWRe = bigIntRatioToFloat64(exactW1.numRe, exactW1.den);
  const exactWIm = bigIntRatioToFloat64(exactW1.numIm, exactW1.den);
  const z0Re = pRe / qDen;
  const z0Im = pIm / qDen;

  const f64M1 = evalWordFloat(word, false);
  const f64M2 = evalWordFloat(equiv, false);
  const f64Diag = evalFloatPairDiagnostics(f64M1, f64M2, z0Re, z0Im, exactWRe, exactWIm, driftTol, false);

  const f32M1 = evalWordFloat(word, true);
  const f32M2 = evalWordFloat(equiv, true);
  const f32Diag = evalFloatPairDiagnostics(f32M1, f32M2, z0Re, z0Im, exactWRe, exactWIm, driftTol, true);

  return {
    sampleIndex,
    sweepIndex: point.sweepIndex,
    sweepIndexTuple: point.indexTuple.slice(),
    replicateIndex,
    replicates,
    seed: sampleSeed,
    wordLength,
    relatorCount,
    equivWordLength: equiv.length,
    driftTol,
    exactDetOne,
    exactPslEquiv,
    exactMobiusEquiv,
    exactMaxCoordBits,
    f64DetDrift: f64Diag.detDrift,
    f64ExactDrift: f64Diag.exactDrift,
    f64EquivDrift: f64Diag.equivDrift,
    f64ExecutionStatus: f64Diag.executionStatus,
    f64Disagrees: f64Diag.disagrees,
    f32DetDrift: f32Diag.detDrift,
    f32ExactDrift: f32Diag.exactDrift,
    f32EquivDrift: f32Diag.equivDrift,
    f32ExecutionStatus: f32Diag.executionStatus,
    f32Disagrees: f32Diag.disagrees,
  };
}

/* ---------- Summary & status ---------- */

export function rateWilsonBlock(rows, field) {
  let count = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row || !Object.hasOwn(row, field) || typeof row[field] !== "boolean") {
      throw new TypeError("Invalid Bernoulli metric: " + field);
    }
    if (row[field]) count++;
  }
  const n = rows.length;
  const w = wilsonInterval(count, n);
  return { count, rate: n > 0 ? count / n : 0, wilson95: { low: w.low, high: w.high } };
}

function finiteDistBlock(values) {
  const finite = values.filter((v) => typeof v === "number" && Number.isFinite(v));
  if (finite.length === 0) {
    return { finiteCount: 0, mean: null, sampleStd: null, min: null, median: null, max: null };
  }
  const w = welfordSummary(finite);
  return {
    finiteCount: finite.length,
    mean: w.ok === false ? null : w.mean,
    sampleStd: w.sampleStd === undefined ? null : w.sampleStd,
    min: w.ok === false ? null : w.min,
    median: quantileR7(finite, 0.5).value,
    max: w.ok === false ? null : w.max,
  };
}

function pairedDiscordanceBlock(rows, keyA, keyB) {
  let n00 = 0, n01 = 0, n10 = 0, n11 = 0;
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
    n00, n01, n10, n11,
    discordantCount,
    discordanceRate: n > 0 ? discordantCount / n : 0,
    pairedRateDiff: n > 0 ? (n10 - n01) / n : 0,
  };
}

export function summarizeExp01(samples, _recipe) {
  const groups = new Map();
  const lenSet = new Set();
  const relSet = new Set();

  let allExactDetOne = true;
  let allExactPslEquiv = true;
  let allExactMobiusEquiv = true;
  let maxCoordBits = 0;

  let f64DisagreeCount = 0;
  let f64ExecutionFailureCount = 0;
  let f32DisagreeCount = 0;
  let f32ExecutionFailureCount = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    lenSet.add(s.wordLength);
    relSet.add(s.relatorCount);

    if (!s.exactDetOne) allExactDetOne = false;
    if (!s.exactPslEquiv) allExactPslEquiv = false;
    if (!s.exactMobiusEquiv) allExactMobiusEquiv = false;
    if (s.exactMaxCoordBits > maxCoordBits) maxCoordBits = s.exactMaxCoordBits;

    if (s.f64Disagrees) f64DisagreeCount++;
    if (s.f64ExecutionStatus !== "OK") f64ExecutionFailureCount++;
    if (s.f32Disagrees) f32DisagreeCount++;
    if (s.f32ExecutionStatus !== "OK") f32ExecutionFailureCount++;

    const key = "L=" + s.wordLength + "|R=" + s.relatorCount;
    let bucket = groups.get(key);
    if (!bucket) {
      bucket = { key, wordLength: s.wordLength, relatorCount: s.relatorCount, rows: [] };
      groups.set(key, bucket);
    }
    bucket.rows.push(s);
  }

  const ordered = Array.from(groups.values()).sort((a, b) =>
    a.wordLength !== b.wordLength ? a.wordLength - b.wordLength : a.relatorCount - b.relatorCount
  );

  const stratified = ordered.map((g) => ({
    key: g.key,
    wordLength: g.wordLength,
    relatorCount: g.relatorCount,
    n: g.rows.length,
    f64Disagrees: rateWilsonBlock(g.rows, "f64Disagrees"),
    f32Disagrees: rateWilsonBlock(g.rows, "f32Disagrees"),
    f64ExactDrift: finiteDistBlock(g.rows.map((r) => r.f64ExactDrift)),
    f64EquivDrift: finiteDistBlock(g.rows.map((r) => r.f64EquivDrift)),
    f32ExactDrift: finiteDistBlock(g.rows.map((r) => r.f32ExactDrift)),
    f32EquivDrift: finiteDistBlock(g.rows.map((r) => r.f32EquivDrift)),
    pairedDiscordance: {
      f64VsF32: pairedDiscordanceBlock(g.rows, "f64Disagrees", "f32Disagrees"),
    },
  }));

  return {
    count: samples.length,
    wordLengths: Array.from(lenSet).sort((a, b) => a - b),
    relatorCounts: Array.from(relSet).sort((a, b) => a - b),
    cellCount: stratified.length,
    stratified,
    pooledDescriptive: {
      note: "Descriptive pooled counts across heterogeneous (wordLength, relatorCount) cells; use stratified[].* wilson95 for per-cell inference.",
      f64DisagreeCount,
      f64ExecutionFailureCount,
      f32DisagreeCount,
      f32ExecutionFailureCount,
    },
    invariants: {
      allExactDetOne,
      allExactPslEquiv,
      allExactMobiusEquiv,
      maxCoordBits,
    },
  };
}

export function evaluateExp01Status(summary) {
  if (!summary || summary.count === 0) {
    return { status: "INCOMPLETE", errors: ["EXP-01-001 computed zero samples"], warnings: [] };
  }
  const inv = summary.invariants;
  if (!inv || !inv.allExactDetOne || !inv.allExactPslEquiv || !inv.allExactMobiusEquiv) {
    return { status: "FAIL", errors: ["EXP-01-001 exact SL(2, Z[i]) invariants failed"], warnings: [] };
  }
  return { status: "PASS", errors: [], warnings: [] };
}

/* ---------- Strict integrity verifiers (B26) ---------- */

export function verifyExp01Sample(s, ctx, reportError) {
  const sp = "$.results[" + (ctx && ctx.expectedSampleIndex !== undefined ? ctx.expectedSampleIndex : 0) + "]";
  if (!isPlainObject(s)) {
    reportError(sp, "NOT_OBJECT", "sample must be a plain object");
    return;
  }
  for (const k of SAMPLE_KEYS) {
    if (!Object.hasOwn(s, k)) reportError(sp + "." + k, "MISSING_SAMPLE_FIELD", "missing sample field " + k);
  }
  for (const k of Object.keys(s)) {
    if (!SAMPLE_KEYS.includes(k)) reportError(sp + "." + k, "UNKNOWN_SAMPLE_FIELD", "unexpected sample field " + k);
  }
  if (!EXP01_EXEC_STATUS_CODES.includes(s.f64ExecutionStatus)) {
    reportError(sp + ".f64ExecutionStatus", "INVALID_STATUS_CODE", "unknown f64ExecutionStatus");
  }
  if (!EXP01_EXEC_STATUS_CODES.includes(s.f32ExecutionStatus)) {
    reportError(sp + ".f32ExecutionStatus", "INVALID_STATUS_CODE", "unknown f32ExecutionStatus");
  }
  if (ctx && ctx.identityValid && ctx.recipe && ctx.expectedSweepValues && ctx.expectedSeed) {
    const expected = executeExp01Sample({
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
          "EXP-01-001 sample field " + k + " differs from deterministic recomputation");
      }
    }
  }
}

export function verifyExp01Summary(r, _ctx, reportError) {
  const results = Array.isArray(r && r.results) ? r.results : [];
  const s = r && r.summary === undefined ? {} : (r && r.summary);
  if (results.length === 0) {
    if (isPlainObject(s) && Object.keys(s).length !== 0) {
      reportError("$.summary", "SUMMARY_INCONSISTENT", "summary must be empty when no samples were computed");
    }
    return;
  }
  if (!isPlainObject(s)) {
    reportError("$.summary", "NOT_OBJECT", "summary must be a plain object");
    return;
  }
  for (const k of SUMMARY_KEYS) {
    if (!Object.hasOwn(s, k)) reportError("$.summary." + k, "MISSING_SUMMARY_FIELD", "missing summary field " + k);
  }
  for (const k of Object.keys(s)) {
    if (!SUMMARY_KEYS.includes(k)) reportError("$.summary." + k, "UNKNOWN_SUMMARY_FIELD", "unexpected summary field " + k);
  }
  const recomputed = summarizeExp01(results, r.recipe);
  if (!canonicalEqual(s, recomputed)) {
    reportError("$.summary", "SUMMARY_INCONSISTENT", "EXP-01-001 summary does not match recomputed samples");
  }
  const expectedEval = evaluateExp01Status(recomputed);
  if (r.status === "PASS" && expectedEval.status !== "PASS") {
    reportError("$.status", "STATUS_MISMATCH", "EXP-01-001 reports PASS while invariants evaluate to " + expectedEval.status);
  }
}
