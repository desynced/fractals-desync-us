/* EXP-02-001: Henon-Atanh Bifolium -- Complex branch-cut and orbit discontinuity atlas.
 * Distinguishes discontinuities intrinsic to principal-branch complex atanh(z) across
 * (-inf, -1] and [1, +inf) (confirmed by an independent BigInt 2^80 fixed-point reference: 80 fractional bits representation precision, separately documented from estimated ~1e-22 numerical accuracy)
 * from numerical precision artifacts between Float64 and Float32 (Math.fround).
 * Zero transcendental Math.* calls (+, -, *, /, Math.sqrt, Math.abs, Math.fround, BigInt only)
 * for bit-exact V8 / Chromium / WebKit parity. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { createPrng } from "../prng.js";
import { welfordSummary, quantileR7, wilsonInterval } from "../stats.js";
import { canonicalEqual } from "../provenance.js";
import { isCanonicalNumber } from "../canonical_grid.js";

export const EXP02_ID = "EXP-02-001";
export const EXP02_IMPLEMENTATION_VERSION = "1.4.0-exp02-v1";

export const EXP02_ALLOWED_REGIMES = Object.freeze(["branch-cut", "smooth"]);
export const EXP02_MIN_EPS_EXP = 3;
export const EXP02_MAX_EPS_EXP = 7;
export const EXP02_MIN_MAX_ITER = 6;
export const EXP02_MAX_MAX_ITER = 32;
export const EXP02_DEFAULT_MAX_ITER = 14;
export const EXP02_DEFAULT_DRIFT_TOL = 0.001;
export const EXP02_MIN_DRIFT_TOL = 0.000001;
export const EXP02_MAX_DRIFT_TOL = 0.1;
export const EXP02_EXEC_STATUS_CODES = Object.freeze(["OK", "ATANH_EVAL_FAILURE", "NONFINITE_VALUE"]);

export const EXP02_DEFAULT_BUDGET = Object.freeze({
  maxSweepPoints: 10000,
  maxSamples: 20000,
  maxReplicates: 1000,
  maxWallMs: 120000,
});

export const EXP02_PARAMETER_SCHEMA = Object.freeze({
  maxIter: Object.freeze({ type: "integer", min: EXP02_MIN_MAX_ITER, max: EXP02_MAX_MAX_ITER }),
  driftTol: Object.freeze({ type: "number", min: EXP02_MIN_DRIFT_TOL, max: EXP02_MAX_DRIFT_TOL }),
});

export const EXP02_SWEEP_SCHEMA = Object.freeze({
  regime: Object.freeze({ type: "enum", values: EXP02_ALLOWED_REGIMES }),
  epsExp: Object.freeze({ type: "integer", min: EXP02_MIN_EPS_EXP, max: EXP02_MAX_EPS_EXP }),
});

export const EXP02_METRIC_SCHEMA = Object.freeze({
  refBranchJumpConfirmed: Object.freeze({ type: "boolean" }),
  initialBranchCutStraddle: Object.freeze({ type: "boolean" }),
  branchJumpMagnitude: Object.freeze({ type: "number", nullable: true }),
  finiteOrbitSeparation: Object.freeze({ type: "number", nullable: true }),
  escapeClassificationDisagrees: Object.freeze({ type: "boolean", nullable: true }),
  precisionDisagrees: Object.freeze({ type: "boolean" }),
  refPlusStatus: Object.freeze({ type: "string" }),
  refMinusStatus: Object.freeze({ type: "string" }),
  f64OrbitDrift: Object.freeze({ type: "number", nullable: true }),
  f64ExecutionStatus: Object.freeze({ type: "string" }),
  f64Disagrees: Object.freeze({ type: "boolean" }),
  f32OrbitDrift: Object.freeze({ type: "number", nullable: true }),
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
  "regime",
  "epsExp",
  "maxIter",
  "driftTol",
  "refBranchJumpConfirmed",
  "initialBranchCutStraddle",
  "branchJumpMagnitude",
  "finiteOrbitSeparation",
  "escapeClassificationDisagrees",
  "precisionDisagrees",
  "refPlusStatus",
  "refMinusStatus",
  "refEscapedPlus",
  "refEscapedMinus",
  "f64OrbitDrift",
  "f64ExecutionStatus",
  "f64Disagrees",
  "f32OrbitDrift",
  "f32ExecutionStatus",
  "f32Disagrees",
]);

const SUMMARY_KEYS = Object.freeze([
  "count",
  "regimes",
  "epsExps",
  "cellCount",
  "stratified",
  "pooledDescriptive",
  "invariants",
]);

export function buildDefaultExp02Recipe() {
  return {
    experimentSchemaVersion: 1,
    experimentId: EXP02_ID,
    backend: "cpu-f64",
    precision: "float64",
    seed: 20260201,
    replicates: 4,
    sweep: [
      { name: "regime", values: ["branch-cut", "smooth"] },
      { name: "epsExp", values: [3, 5, 7] },
    ],
    parameters: {
      maxIter: EXP02_DEFAULT_MAX_ITER,
      driftTol: EXP02_DEFAULT_DRIFT_TOL,
    },
    budget: Object.assign({}, EXP02_DEFAULT_BUDGET),
  };
}

function isPlainObject(x) {
  return x !== null && typeof x === "object" && !Array.isArray(x);
}

export function isCanonicalTol(x) {
  return isCanonicalNumber(x, EXP02_MIN_DRIFT_TOL, EXP02_MAX_DRIFT_TOL, 1e6);
}

export function checkComplexPairDim(v, label = "complex") {
  if (!Array.isArray(v) || v.length !== 2) {
    throw new RangeError("DIMENSION_MISMATCH: " + label + " must be a 2-component [re, im] pair");
  }
}

/* ---------- Pure algebraic IEEE-754 ln, atan2, atanh (ZERO transcendental Math.*) ---------- */

const PI_F64 = 3.141592653589793;
const HALF_PI_F64 = 1.5707963267948966;
const LN2_F64 = 0.6931471805599453;

export function algLnF64(r) {
  if (typeof r !== "number" || !Number.isFinite(r) || r <= 0) return Number.NaN;
  let m = r;
  let k = 0;
  while (m >= 2) { m *= 0.5; k++; }
  while (m < 1) { m *= 2; k--; }
  const s = Math.sqrt(m);
  const u = (s - 1) / (s + 1);
  const u2 = u * u;
  let term = u;
  let sum = term;
  for (let d = 3; d <= 15; d += 2) {
    term *= u2;
    sum += term / d;
  }
  return 4 * sum + k * LN2_F64;
}

function algAtanUnitF64(t) {
  // t in [0, 1]; apply two exact half-angle reductions -> t2 <= tan(pi/16) < 0.199
  const t1 = t / (1 + Math.sqrt(1 + t * t));
  const t2 = t1 / (1 + Math.sqrt(1 + t1 * t1));
  const t2sq = t2 * t2;
  let term = t2;
  let sum = term;
  let sign = -1;
  for (let d = 3; d <= 17; d += 2) {
    term *= t2sq;
    sum += (sign * term) / d;
    sign = -sign;
  }
  return 4 * sum;
}

export function algAtan2F64(y, x) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return Number.NaN;
  if (x === 0) {
    if (y > 0) return HALF_PI_F64;
    if (y < 0) return -HALF_PI_F64;
    return 0;
  }
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  let a;
  if (ay <= ax) {
    a = algAtanUnitF64(ay / ax);
  } else {
    a = HALF_PI_F64 - algAtanUnitF64(ax / ay);
  }
  if (x > 0) return y >= 0 ? a : -a;
  return y >= 0 ? PI_F64 - a : -(PI_F64 - a);
}

export function algAtanhComplexF64(zr, zi) {
  if (!Number.isFinite(zr) || !Number.isFinite(zi)) {
    return { status: "NONFINITE_VALUE", re: Number.NaN, im: Number.NaN };
  }
  // w = (1 + z) / (1 - z)
  const nr = 1 + zr;
  const ni = zi;
  const dr = 1 - zr;
  const di = -zi;
  const d2 = dr * dr + di * di;
  if (!Number.isFinite(d2)) return { status: "NONFINITE_VALUE", re: Number.NaN, im: Number.NaN };
  if (d2 === 0) return { status: "ATANH_EVAL_FAILURE", re: Number.NaN, im: Number.NaN };
  const wr = (nr * dr + ni * di) / d2;
  const wi = (ni * dr - nr * di) / d2;
  const w2 = wr * wr + wi * wi;
  if (!Number.isFinite(w2) || !Number.isFinite(wr) || !Number.isFinite(wi)) {
    return { status: "NONFINITE_VALUE", re: Number.NaN, im: Number.NaN };
  }
  if (w2 === 0) return { status: "ATANH_EVAL_FAILURE", re: Number.NaN, im: Number.NaN };
  const re = 0.25 * algLnF64(w2);
  const im = 0.5 * algAtan2F64(wi, wr);
  if (!Number.isFinite(re) || !Number.isFinite(im)) {
    return { status: "NONFINITE_VALUE", re: Number.NaN, im: Number.NaN };
  }
  return { status: "OK", re, im };
}

/* Float32 (Math.fround) version using the exact same algebraic algorithm */
const PI_F32 = Math.fround(PI_F64);
const HALF_PI_F32 = Math.fround(HALF_PI_F64);
const LN2_F32 = Math.fround(LN2_F64);

function algLnF32(r) {
  const rf = Math.fround(r);
  if (!Number.isFinite(rf) || rf <= 0) return Number.NaN;
  let m = rf;
  let k = 0;
  while (m >= 2) { m = Math.fround(m * 0.5); k++; }
  while (m < 1) { m = Math.fround(m * 2); k--; }
  const s = Math.fround(Math.sqrt(m));
  const u = Math.fround(Math.fround(s - 1) / Math.fround(s + 1));
  const u2 = Math.fround(u * u);
  let term = u;
  let sum = term;
  for (let d = 3; d <= 15; d += 2) {
    term = Math.fround(term * u2);
    sum = Math.fround(sum + Math.fround(term / Math.fround(d)));
  }
  return Math.fround(Math.fround(4 * sum) + Math.fround(Math.fround(k) * LN2_F32));
}

function algAtanUnitF32(t) {
  const tf = Math.fround(t);
  const t1 = Math.fround(tf / Math.fround(1 + Math.fround(Math.sqrt(Math.fround(1 + Math.fround(tf * tf))))));
  const t2 = Math.fround(t1 / Math.fround(1 + Math.fround(Math.sqrt(Math.fround(1 + Math.fround(t1 * t1))))));
  const t2sq = Math.fround(t2 * t2);
  let term = t2;
  let sum = term;
  let sign = -1;
  for (let d = 3; d <= 17; d += 2) {
    term = Math.fround(term * t2sq);
    sum = Math.fround(sum + Math.fround(Math.fround(sign * term) / Math.fround(d)));
    sign = -sign;
  }
  return Math.fround(4 * sum);
}

function algAtan2F32(y, x) {
  const xf = Math.fround(x);
  const yf = Math.fround(y);
  if (!Number.isFinite(xf) || !Number.isFinite(yf)) return Number.NaN;
  if (xf === 0) {
    if (yf > 0) return HALF_PI_F32;
    if (yf < 0) return -HALF_PI_F32;
    return 0;
  }
  const ax = Math.abs(xf);
  const ay = Math.abs(yf);
  let a;
  if (ay <= ax) {
    a = algAtanUnitF32(Math.fround(ay / ax));
  } else {
    a = Math.fround(HALF_PI_F32 - algAtanUnitF32(Math.fround(ax / ay)));
  }
  if (xf > 0) return yf >= 0 ? a : -a;
  return yf >= 0 ? Math.fround(PI_F32 - a) : -Math.fround(PI_F32 - a);
}

export function algAtanhComplexF32(zr, zi) {
  const zrf = Math.fround(zr);
  const zif = Math.fround(zi);
  if (!Number.isFinite(zrf) || !Number.isFinite(zif)) {
    return { status: "NONFINITE_VALUE", re: Number.NaN, im: Number.NaN };
  }
  const nr = Math.fround(1 + zrf);
  const ni = zif;
  const dr = Math.fround(1 - zrf);
  const di = -zif;
  const d2 = Math.fround(Math.fround(dr * dr) + Math.fround(di * di));
  if (!Number.isFinite(d2)) return { status: "NONFINITE_VALUE", re: Number.NaN, im: Number.NaN };
  if (d2 === 0) return { status: "ATANH_EVAL_FAILURE", re: Number.NaN, im: Number.NaN };
  const wr = Math.fround(Math.fround(Math.fround(nr * dr) + Math.fround(ni * di)) / d2);
  const wi = Math.fround(Math.fround(Math.fround(ni * dr) - Math.fround(nr * di)) / d2);
  const w2 = Math.fround(Math.fround(wr * wr) + Math.fround(wi * wi));
  if (!Number.isFinite(w2) || !Number.isFinite(wr) || !Number.isFinite(wi)) {
    return { status: "NONFINITE_VALUE", re: Number.NaN, im: Number.NaN };
  }
  if (w2 === 0) return { status: "ATANH_EVAL_FAILURE", re: Number.NaN, im: Number.NaN };
  const re = Math.fround(0.25 * algLnF32(w2));
  const im = Math.fround(0.5 * algAtan2F32(wi, wr));
  if (!Number.isFinite(re) || !Number.isFinite(im)) {
    return { status: "NONFINITE_VALUE", re: Number.NaN, im: Number.NaN };
  }
  return { status: "OK", re, im };
}

/* ---------- Independent High-Precision BigInt Fixed-Point (2^80) Reference ---------- */

const FP_BITS = 80n;
const FP_ONE = 1n << FP_BITS;
// Exact floor(pi * 2^80) and floor(ln(2) * 2^80)
const FP_PI = 3797952473636338580787993n;
const FP_HALF_PI = FP_PI >> 1n;
const FP_LN2 = 837963523372001241319907n;

function bigAbs(x) { return x < 0n ? -x : x; }

function bigIsqrt(n) {
  if (n <= 0n) return 0n;
  let x = 1n << (BigInt(n.toString(2).length + 1) >> 1n);
  while (true) {
    const y = (x + n / x) >> 1n;
    if (y >= x) return x;
    x = y;
  }
}

function fpMul(a, b) { return (a * b) >> FP_BITS; }
function fpDiv(a, b) { return (a << FP_BITS) / b; }
function fpSqrt(a) { return bigIsqrt(a << FP_BITS); }

function fpFromRational(num, den) {
  return (BigInt(num) << FP_BITS) / BigInt(den);
}

function fpToFloat64(x) {
  // Exact conversion from 2^80 fixed-point to Float64 via 2^-40 scaling
  const hi = Number(x >> 40n);
  const lo = Number(x - ((x >> 40n) << 40n));
  return hi / 1099511627776 + lo / (1099511627776 * 1099511627776);
}

function fpLn(r) {
  let m = r;
  let k = 0n;
  const two = FP_ONE << 1n;
  while (m >= two) { m >>= 1n; k++; }
  while (m < FP_ONE) { m <<= 1n; k--; }
  const s = fpSqrt(m);
  const u = fpDiv(s - FP_ONE, s + FP_ONE);
  const u2 = fpMul(u, u);
  let term = u;
  let sum = term;
  for (let d = 3n; d <= 27n; d += 2n) {
    term = fpMul(term, u2);
    sum += term / d;
  }
  return (sum << 2n) + k * FP_LN2;
}

function fpAtanUnit(t) {
  const t1 = fpDiv(t, FP_ONE + fpSqrt(FP_ONE + fpMul(t, t)));
  const t2 = fpDiv(t1, FP_ONE + fpSqrt(FP_ONE + fpMul(t1, t1)));
  const t2sq = fpMul(t2, t2);
  let term = t2;
  let sum = term;
  let sign = -1n;
  for (let d = 3n; d <= 29n; d += 2n) {
    term = fpMul(term, t2sq);
    sum += (sign * term) / d;
    sign = -sign;
  }
  return sum << 2n;
}

function fpAtan2(y, x) {
  if (x === 0n) {
    if (y > 0n) return FP_HALF_PI;
    if (y < 0n) return -FP_HALF_PI;
    return 0n;
  }
  const ax = bigAbs(x);
  const ay = bigAbs(y);
  let a;
  if (ay <= ax) {
    a = fpAtanUnit(fpDiv(ay, ax));
  } else {
    a = FP_HALF_PI - fpAtanUnit(fpDiv(ax, ay));
  }
  if (x > 0n) return y >= 0n ? a : -a;
  return y >= 0n ? FP_PI - a : -(FP_PI - a);
}

export function fpAtanhComplex(zr, zi) {
  const nr = FP_ONE + zr;
  const ni = zi;
  const dr = FP_ONE - zr;
  const di = -zi;
  const d2 = fpMul(dr, dr) + fpMul(di, di);
  if (d2 === 0n) return { ok: false, re: 0n, im: 0n };
  const wr = fpDiv(fpMul(nr, dr) + fpMul(ni, di), d2);
  const wi = fpDiv(fpMul(ni, dr) - fpMul(nr, di), d2);
  const w2 = fpMul(wr, wr) + fpMul(wi, wi);
  if (w2 === 0n) return { ok: false, re: 0n, im: 0n };
  const re = fpLn(w2) >> 2n;
  const im = fpAtan2(wi, wr) >> 1n;
  return { ok: true, re, im };
}

/* ---------- Henon-Atanh Orbit Integrators (BigInt ref, Float64, Float32) ---------- */

// Canonical map parameters: x_{n+1} = c - a * atanh(x_n) + y_n, y_{n+1} = b * x_n
const MAP_A_NUM = 65n, MAP_A_DEN = 100n;
const MAP_B_NUM = 30n, MAP_B_DEN = 100n;
const MAP_C_NUM = 125n, MAP_C_DEN = 100n;
const MAP_A_F64 = 0.65;
const MAP_B_F64 = 0.30;
const MAP_C_F64 = 1.25;
const ESCAPE_R2_F64 = 64.0;
const ESCAPE_R2_FP = 64n * FP_ONE;

export function runOrbitBigInt(x0r, x0i, y0r, y0i, maxIter) {
  const aFp = fpFromRational(MAP_A_NUM, MAP_A_DEN);
  const bFp = fpFromRational(MAP_B_NUM, MAP_B_DEN);
  const cFp = fpFromRational(MAP_C_NUM, MAP_C_DEN);
  let xr = x0r, xi = x0i, yr = y0r, yi = y0i;
  const trace = [];
  let escaped = false;
  let escapeStep = maxIter;
  for (let k = 0; k < maxIter; k++) {
    const at = fpAtanhComplex(xr, xi);
    if (!at.ok) {
      return { status: "ATANH_EVAL_FAILURE", escaped: false, escapeStep: k, maxIter, trace };
    }
    const nxr = cFp - fpMul(aFp, at.re) + yr;
    const nxi = -fpMul(aFp, at.im) + yi;
    const nyr = fpMul(bFp, xr);
    const nyi = fpMul(bFp, xi);
    xr = nxr; xi = nxi; yr = nyr; yi = nyi;
    trace.push([fpToFloat64(xr), fpToFloat64(xi)]);
    const r2 = fpMul(xr, xr) + fpMul(xi, xi);
    if (r2 > ESCAPE_R2_FP) {
      escaped = true;
      escapeStep = k + 1;
      break;
    }
  }
  return { status: "OK", escaped, escapeStep, maxIter, trace };
}

export function runOrbitFloat(x0r, x0i, y0r, y0i, maxIter, useF32) {
  const atanhFn = useF32 ? algAtanhComplexF32 : algAtanhComplexF64;
  const a = useF32 ? Math.fround(MAP_A_F64) : MAP_A_F64;
  const b = useF32 ? Math.fround(MAP_B_F64) : MAP_B_F64;
  const c = useF32 ? Math.fround(MAP_C_F64) : MAP_C_F64;
  let xr = useF32 ? Math.fround(x0r) : x0r;
  let xi = useF32 ? Math.fround(x0i) : x0i;
  let yr = useF32 ? Math.fround(y0r) : y0r;
  let yi = useF32 ? Math.fround(y0i) : y0i;
  if (!Number.isFinite(xr) || !Number.isFinite(xi) || !Number.isFinite(yr) || !Number.isFinite(yi)) {
    return { status: "NONFINITE_VALUE", escaped: false, escapeStep: 0, maxIter, trace: [] };
  }
  const trace = [];
  let escaped = false;
  let escapeStep = maxIter;
  for (let k = 0; k < maxIter; k++) {
    const at = atanhFn(xr, xi);
    if (at.status !== "OK") {
      return { status: at.status, escaped: false, escapeStep: k, maxIter, trace };
    }
    let nxr, nxi, nyr, nyi;
    if (useF32) {
      nxr = Math.fround(Math.fround(c - Math.fround(a * at.re)) + yr);
      nxi = Math.fround(-Math.fround(a * at.im) + yi);
      nyr = Math.fround(b * xr);
      nyi = Math.fround(b * xi);
    } else {
      nxr = c - a * at.re + yr;
      nxi = -a * at.im + yi;
      nyr = b * xr;
      nyi = b * xi;
    }
    if (!Number.isFinite(nxr) || !Number.isFinite(nxi) || !Number.isFinite(nyr) || !Number.isFinite(nyi)) {
      return { status: "NONFINITE_VALUE", escaped: false, escapeStep: k, maxIter, trace };
    }
    const r2 = useF32 ? Math.fround(Math.fround(nxr * nxr) + Math.fround(nxi * nxi)) : (nxr * nxr + nxi * nxi);
    if (!Number.isFinite(r2)) {
      return { status: "NONFINITE_VALUE", escaped: false, escapeStep: k, maxIter, trace };
    }
    xr = nxr; xi = nxi; yr = nyr; yi = nyi;
    trace.push([xr, xi]);
    if (r2 > ESCAPE_R2_F64) {
      escaped = true;
      escapeStep = k + 1;
      break;
    }
  }
  return { status: "OK", escaped, escapeStep, maxIter, trace };
}

export function validateOrbitTrace(orb, label = "orbit") {
  if (!isPlainObject(orb)) {
    throw new RangeError("TRACE_MALFORMED: " + label + " must be a plain object");
  }
  if (typeof orb.status !== "string" || !EXP02_EXEC_STATUS_CODES.includes(orb.status)) {
    throw new RangeError("TRACE_MALFORMED: " + label + " has invalid status " + String(orb.status));
  }
  if (typeof orb.escaped !== "boolean") {
    throw new RangeError("TRACE_MALFORMED: " + label + ".escaped must be boolean");
  }
  if (typeof orb.escapeStep !== "number" || !Number.isInteger(orb.escapeStep)) {
    throw new RangeError("TRACE_MALFORMED: " + label + ".escapeStep must be an integer");
  }
  if (orb.maxIter !== undefined) {
    if (typeof orb.maxIter !== "number" || !Number.isInteger(orb.maxIter) || orb.maxIter < 1) {
      throw new RangeError("TRACE_MALFORMED: " + label + ".maxIter must be a positive integer");
    }
  }
  if (!Array.isArray(orb.trace)) {
    throw new RangeError("TRACE_MALFORMED: " + label + ".trace must be an array");
  }
  if (orb.status === "OK") {
    if (orb.escaped) {
      if (orb.escapeStep < 1 || (orb.maxIter !== undefined && orb.escapeStep > orb.maxIter)) {
        throw new RangeError("TRACE_MALFORMED: " + label + " escaped with out-of-range escapeStep " + orb.escapeStep);
      }
      if (orb.trace.length !== orb.escapeStep) {
        throw new RangeError("TRACE_MALFORMED: " + label + " trace length " + orb.trace.length + " != escapeStep " + orb.escapeStep);
      }
    } else {
      if (orb.escapeStep < 1 || (orb.maxIter !== undefined && orb.escapeStep !== orb.maxIter)) {
        throw new RangeError("TRACE_MALFORMED: " + label + " non-escaped escapeStep " + orb.escapeStep + " != maxIter " + orb.maxIter);
      }
      if (orb.trace.length !== orb.escapeStep) {
        throw new RangeError("TRACE_MALFORMED: " + label + " non-escaped trace length " + orb.trace.length + " != " + orb.escapeStep);
      }
    }
  } else {
    if (orb.escaped) {
      throw new RangeError("TRACE_MALFORMED: " + label + " non-OK status " + orb.status + " cannot have escaped=true");
    }
    if (orb.escapeStep < 0 || (orb.maxIter !== undefined && orb.escapeStep > orb.maxIter)) {
      throw new RangeError("TRACE_MALFORMED: " + label + " non-OK escapeStep out of range");
    }
    if (orb.trace.length !== orb.escapeStep) {
      throw new RangeError("TRACE_MALFORMED: " + label + " non-OK trace length " + orb.trace.length + " != escapeStep " + orb.escapeStep);
    }
  }
  for (let i = 0; i < orb.trace.length; i++) {
    const pair = orb.trace[i];
    if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== "number" || typeof pair[1] !== "number") {
      throw new RangeError("TRACE_MALFORMED: " + label + ".trace[" + i + "] must be a 2-component numeric pair");
    }
  }
}

export function compareOrbitAgainstRef(refOrb, fltOrb, driftTol) {
  validateOrbitTrace(refOrb, "refOrb");
  validateOrbitTrace(fltOrb, "fltOrb");
  if (refOrb.maxIter !== undefined && fltOrb.maxIter !== undefined && refOrb.maxIter !== fltOrb.maxIter) {
    throw new RangeError("TRACE_MALFORMED: refOrb.maxIter (" + refOrb.maxIter + ") != fltOrb.maxIter (" + fltOrb.maxIter + ")");
  }
  if (refOrb.status !== "OK") {
    return { drift: null, executionStatus: refOrb.status, disagrees: true, escapeClassificationDisagrees: null };
  }
  if (fltOrb.status !== "OK") {
    return { drift: null, executionStatus: fltOrb.status, disagrees: true, escapeClassificationDisagrees: null };
  }
  const n = refOrb.trace.length < fltOrb.trace.length ? refOrb.trace.length : fltOrb.trace.length;
  let maxDist = 0;
  for (let i = 0; i < n; i++) {
    checkComplexPairDim(refOrb.trace[i], "refTrace");
    checkComplexPairDim(fltOrb.trace[i], "fltTrace");
    const dx = fltOrb.trace[i][0] - refOrb.trace[i][0];
    const dy = fltOrb.trace[i][1] - refOrb.trace[i][1];
    const sq = dx * dx + dy * dy;
    if (!Number.isFinite(sq)) {
      return { drift: null, executionStatus: "NONFINITE_VALUE", disagrees: true, escapeClassificationDisagrees: null };
    }
    const d = Math.sqrt(sq);
    if (!Number.isFinite(d)) {
      return { drift: null, executionStatus: "NONFINITE_VALUE", disagrees: true, escapeClassificationDisagrees: null };
    }
    if (d > maxDist) maxDist = d;
  }
  const escapeClassificationDisagrees = refOrb.escaped !== fltOrb.escaped || refOrb.escapeStep !== fltOrb.escapeStep;
  return {
    drift: maxDist,
    executionStatus: "OK",
    disagrees: escapeClassificationDisagrees || maxDist > driftTol,
    escapeClassificationDisagrees,
  };
}

/* ---------- Validation & workload ---------- */

export function validateExp02Params(params, path, report) {
  let n = 0;
  if (!isPlainObject(params)) return 0;
  if (params.driftTol !== undefined && !isCanonicalTol(params.driftTol)) {
    n++;
    report(path + ".driftTol", "INVALID_PARAMETER",
      "driftTol must be a canonical 6-decimal number in [0.000001, 0.1]");
  }
  return n;
}

export function validateExp02Sweep(sweep, path, report) {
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
    if (ax.name !== "regime" && ax.name !== "epsExp") {
      fail(path + "[" + i + "].name", "UNKNOWN_SWEEP_AXIS",
        "EXP-02-001 allows only regime and epsExp sweep axes");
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
      if (ax.name === "regime") {
        if (typeof val !== "string" || !EXP02_ALLOWED_REGIMES.includes(val)) {
          fail(path + "[" + i + "].values[" + j + "]", "INVALID_SWEEP_VALUE",
            "regime must be one of " + EXP02_ALLOWED_REGIMES.join(", "));
        }
      } else if (ax.name === "epsExp") {
        if (typeof val !== "number" || !Number.isInteger(val) || val < EXP02_MIN_EPS_EXP || val > EXP02_MAX_EPS_EXP) {
          fail(path + "[" + i + "].values[" + j + "]", "INVALID_SWEEP_VALUE",
            "epsExp must be an integer in [" + EXP02_MIN_EPS_EXP + ", " + EXP02_MAX_EPS_EXP + "]");
        }
      }
    }
  }
  return n;
}

export function estimateExp02Workload(recipe) {
  const sweep = Array.isArray(recipe && recipe.sweep) ? recipe.sweep : [];
  let sweepPoints = 1;
  for (let i = 0; i < sweep.length; i++) {
    const ax = sweep[i];
    if (ax && Array.isArray(ax.values) && ax.values.length > 0) sweepPoints *= ax.values.length;
  }
  const replicates = (recipe && Number.isSafeInteger(recipe.replicates) && recipe.replicates > 0)
    ? recipe.replicates : 1;
  const maxIter = (recipe && recipe.parameters && recipe.parameters.maxIter) || EXP02_DEFAULT_MAX_ITER;
  const samples = sweepPoints * replicates;
  return {
    sweepPoints,
    replicates,
    samples,
    estimatedBytes: samples * 768,
    estimatedWorkUnits: samples * maxIter * 40,
  };
}

/* ---------- Sample execution ---------- */

function pow10BigInt(e) {
  let r = 1n;
  for (let i = 0; i < e; i++) r *= 10n;
  return r;
}

export function executeExp02Sample(ctx) {
  const { recipe, point, replicateIndex, sampleIndex, replicates, sampleSeed } = ctx;
  const prng = createPrng(sampleSeed);
  const regime = point.values.regime !== undefined ? point.values.regime : "branch-cut";
  const epsExp = point.values.epsExp !== undefined ? point.values.epsExp : 5;
  const params = (recipe && recipe.parameters) || {};
  const maxIter = params.maxIter !== undefined ? params.maxIter : EXP02_DEFAULT_MAX_ITER;
  const driftTol = params.driftTol !== undefined ? params.driftTol : EXP02_DEFAULT_DRIFT_TOL;

  const epsDen = pow10BigInt(epsExp);
  const epsFp = FP_ONE / epsDen;
  const epsF64 = 1 / Number(epsDen);

  // Seeded exact rational base point (p/100)
  let baseReNum, baseImNum;
  if (regime === "branch-cut") {
    // Straddle real-axis branch cut [1.15, 2.35] or [-2.35, -1.15] with Im = +/- eps
    const sign = prng.nextInt(2) === 0 ? 1 : -1;
    baseReNum = sign * (115 + prng.nextInt(121));
    baseImNum = 0;
  } else {
    // Smooth region well away from (-inf, -1] and [1, +inf): Re in [-0.65, 0.65], Im in [0.35, 0.75]
    baseReNum = prng.nextInt(131) - 65;
    baseImNum = 35 + prng.nextInt(41);
  }
  const y0ReNum = prng.nextInt(41) - 20;
  const y0ImNum = prng.nextInt(41) - 20;

  const x0ReFp = fpFromRational(baseReNum, 100);
  const x0ImPlusFp = fpFromRational(baseImNum, 100) + epsFp;
  const x0ImMinusFp = fpFromRational(baseImNum, 100) - epsFp;
  const y0ReFp = fpFromRational(y0ReNum, 100);
  const y0ImFp = fpFromRational(y0ImNum, 100);

  // Verify exact first-step principal-branch jump on high-precision BigInt reference
  const atPlus = fpAtanhComplex(x0ReFp, x0ImPlusFp);
  const atMinus = fpAtanhComplex(x0ReFp, x0ImMinusFp);
  const imJumpFp = bigAbs(atPlus.im - atMinus.im);
  // Across real-axis branch cut |Re|>1, Im(atanh(z)) jumps by pi (~3.14159); smooth jump < 0.05
  const refBranchJumpConfirmed = regime === "branch-cut"
    ? (atPlus.ok && atMinus.ok && imJumpFp > (FP_PI * 8n) / 10n)
    : (atPlus.ok && atMinus.ok && imJumpFp < FP_ONE / 10n);

  // B38 finish: Compute initialBranchCutStraddle purely from input coordinates/geometry
  // (|Re(z)| >= 1 with Im+ and Im- on opposite sides of the real axis), independent of numerical atanh evaluation.
  const initialBranchCutStraddle = bigAbs(x0ReFp) >= FP_ONE
    && ((x0ImPlusFp > 0n && x0ImMinusFp < 0n) || (x0ImPlusFp < 0n && x0ImMinusFp > 0n));
  const rawJumpMag = (atPlus.ok && atMinus.ok) ? fpToFloat64(imJumpFp) : Number.NaN;
  const branchJumpMagnitude = Number.isFinite(rawJumpMag) ? rawJumpMag : null;

  const refPlus = runOrbitBigInt(x0ReFp, x0ImPlusFp, y0ReFp, y0ImFp, maxIter);
  const refMinus = runOrbitBigInt(x0ReFp, x0ImMinusFp, y0ReFp, y0ImFp, maxIter);
  validateOrbitTrace(refPlus, "refPlus");
  validateOrbitTrace(refMinus, "refMinus");

  // Measure paired orbit separation in the BigInt 2^80 fixed-point reference
  const pairLen = refPlus.trace.length < refMinus.trace.length ? refPlus.trace.length : refMinus.trace.length;
  let finiteOrbitSeparation = 0;
  for (let i = 0; i < pairLen; i++) {
    const dx = refPlus.trace[i][0] - refMinus.trace[i][0];
    const dy = refPlus.trace[i][1] - refMinus.trace[i][1];
    const sq = dx * dx + dy * dy;
    if (!Number.isFinite(sq)) { finiteOrbitSeparation = null; break; }
    const d = Math.sqrt(sq);
    if (!Number.isFinite(d)) { finiteOrbitSeparation = null; break; }
    if (d > finiteOrbitSeparation) finiteOrbitSeparation = d;
  }
  // B38 finish: Execution failure (ATANH_EVAL_FAILURE / NONFINITE_VALUE) yields null (unresolved), never true.
  const escapeClassificationDisagrees = (refPlus.status !== "OK" || refMinus.status !== "OK")
    ? null
    : (refPlus.escaped !== refMinus.escaped);

  const x0ReF64 = baseReNum / 100;
  const x0ImPlusF64 = baseImNum / 100 + epsF64;
  const x0ImMinusF64 = baseImNum / 100 - epsF64;
  const y0ReF64 = y0ReNum / 100;
  const y0ImF64 = y0ImNum / 100;

  // Compare Float64 and Float32 on both branches of the pair
  const f64P = compareOrbitAgainstRef(refPlus, runOrbitFloat(x0ReF64, x0ImPlusF64, y0ReF64, y0ImF64, maxIter, false), driftTol);
  const f64M = compareOrbitAgainstRef(refMinus, runOrbitFloat(x0ReF64, x0ImMinusF64, y0ReF64, y0ImF64, maxIter, false), driftTol);
  const f64ExecutionStatus = f64P.executionStatus !== "OK" ? f64P.executionStatus : f64M.executionStatus;
  const f64OrbitDrift = f64ExecutionStatus === "OK"
    ? (f64P.drift >= f64M.drift ? f64P.drift : f64M.drift)
    : null;
  const f64Disagrees = f64P.disagrees || f64M.disagrees;

  const f32P = compareOrbitAgainstRef(refPlus, runOrbitFloat(x0ReF64, x0ImPlusF64, y0ReF64, y0ImF64, maxIter, true), driftTol);
  const f32M = compareOrbitAgainstRef(refMinus, runOrbitFloat(x0ReF64, x0ImMinusF64, y0ReF64, y0ImF64, maxIter, true), driftTol);
  const f32ExecutionStatus = f32P.executionStatus !== "OK" ? f32P.executionStatus : f32M.executionStatus;
  const f32OrbitDrift = f32ExecutionStatus === "OK"
    ? (f32P.drift >= f32M.drift ? f32P.drift : f32M.drift)
    : null;
  const f32Disagrees = f32P.disagrees || f32M.disagrees;

  const precisionDisagrees = f64Disagrees || f32Disagrees;

  return {
    sampleIndex,
    sweepIndex: point.sweepIndex,
    sweepIndexTuple: point.indexTuple.slice(),
    replicateIndex,
    replicates,
    seed: sampleSeed,
    regime,
    epsExp,
    maxIter,
    driftTol,
    refBranchJumpConfirmed,
    initialBranchCutStraddle,
    branchJumpMagnitude,
    finiteOrbitSeparation,
    escapeClassificationDisagrees,
    precisionDisagrees,
    refPlusStatus: refPlus.status,
    refMinusStatus: refMinus.status,
    refEscapedPlus: refPlus.escaped,
    refEscapedMinus: refMinus.escaped,
    f64OrbitDrift,
    f64ExecutionStatus,
    f64Disagrees,
    f32OrbitDrift,
    f32ExecutionStatus,
    f32Disagrees,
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

export function summarizeExp02(samples, _recipe) {
  const groups = new Map();
  const regSet = new Set();
  const epsSet = new Set();

  let allRefBranchJumpsConfirmed = true;
  let initialBranchCutStraddleCount = 0;
  let escapeClassificationDisagreesCount = 0;
  let escapeClassificationUnresolvedCount = 0;
  let precisionDisagreesCount = 0;
  let f64DisagreeCount = 0;
  let f64ExecutionFailureCount = 0;
  let f32DisagreeCount = 0;
  let f32ExecutionFailureCount = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    regSet.add(s.regime);
    epsSet.add(s.epsExp);
    if (!s.refBranchJumpConfirmed) allRefBranchJumpsConfirmed = false;
    if (s.initialBranchCutStraddle) initialBranchCutStraddleCount++;
    if (s.escapeClassificationDisagrees === null) escapeClassificationUnresolvedCount++;
    else if (s.escapeClassificationDisagrees) escapeClassificationDisagreesCount++;
    if (s.precisionDisagrees) precisionDisagreesCount++;
    if (s.f64Disagrees) f64DisagreeCount++;
    if (s.f64ExecutionStatus !== "OK") f64ExecutionFailureCount++;
    if (s.f32Disagrees) f32DisagreeCount++;
    if (s.f32ExecutionStatus !== "OK") f32ExecutionFailureCount++;

    const key = "regime=" + s.regime + "|epsExp=" + s.epsExp;
    let bucket = groups.get(key);
    if (!bucket) {
      bucket = { key, regime: s.regime, epsExp: s.epsExp, rows: [] };
      groups.set(key, bucket);
    }
    bucket.rows.push(s);
  }

  const ordered = Array.from(groups.values()).sort((a, b) =>
    a.regime !== b.regime ? (a.regime < b.regime ? -1 : 1) : a.epsExp - b.epsExp
  );

  const stratified = ordered.map((g) => {
    const resolvedEscRows = g.rows.filter((r) => r.escapeClassificationDisagrees !== null);
    const unresolvedEscCount = g.rows.length - resolvedEscRows.length;
    return {
      key: g.key,
      regime: g.regime,
      epsExp: g.epsExp,
      n: g.rows.length,
      initialBranchCutStraddle: rateWilsonBlock(g.rows, "initialBranchCutStraddle"),
      escapeClassificationDisagrees: {
        ...rateWilsonBlock(resolvedEscRows, "escapeClassificationDisagrees"),
        resolvedCount: resolvedEscRows.length,
        unresolvedCount: unresolvedEscCount,
      },
      precisionDisagrees: rateWilsonBlock(g.rows, "precisionDisagrees"),
      f64Disagrees: rateWilsonBlock(g.rows, "f64Disagrees"),
      f32Disagrees: rateWilsonBlock(g.rows, "f32Disagrees"),
      branchJumpMagnitude: finiteDistBlock(g.rows.map((r) => r.branchJumpMagnitude)),
      finiteOrbitSeparation: finiteDistBlock(g.rows.map((r) => r.finiteOrbitSeparation)),
      f64OrbitDrift: finiteDistBlock(g.rows.map((r) => r.f64OrbitDrift)),
      f32OrbitDrift: finiteDistBlock(g.rows.map((r) => r.f32OrbitDrift)),
      pairedDiscordance: {
        f64VsF32: pairedDiscordanceBlock(g.rows, "f64Disagrees", "f32Disagrees"),
        branchStraddleVsPrecision: pairedDiscordanceBlock(g.rows, "initialBranchCutStraddle", "precisionDisagrees"),
        escapeDisagreeVsPrecision: {
          ...pairedDiscordanceBlock(resolvedEscRows, "escapeClassificationDisagrees", "precisionDisagrees"),
          resolvedCount: resolvedEscRows.length,
          unresolvedCount: unresolvedEscCount,
        },
      },
    };
  });

  return {
    count: samples.length,
    regimes: Array.from(regSet).sort(),
    epsExps: Array.from(epsSet).sort((a, b) => a - b),
    cellCount: stratified.length,
    stratified,
    pooledDescriptive: {
      note: "Descriptive pooled counts across heterogeneous (regime, epsExp) cells; use stratified[].* wilson95 for per-cell inference.",
      initialBranchCutStraddleCount,
      escapeClassificationDisagreesCount,
      escapeClassificationUnresolvedCount,
      precisionDisagreesCount,
      f64DisagreeCount,
      f64ExecutionFailureCount,
      f32DisagreeCount,
      f32ExecutionFailureCount,
    },
    invariants: {
      allRefBranchJumpsConfirmed,
    },
  };
}

export function evaluateExp02Status(summary) {
  if (!summary || summary.count === 0) {
    return { status: "INCOMPLETE", errors: ["EXP-02-001 computed zero samples"], warnings: [] };
  }
  if (!summary.invariants || !summary.invariants.allRefBranchJumpsConfirmed) {
    return { status: "FAIL", errors: ["EXP-02-001 principal-branch jump invariant failed"], warnings: [] };
  }
  return { status: "PASS", errors: [], warnings: [] };
}

/* ---------- Strict integrity verifiers (B26) ---------- */

export function verifyExp02Sample(s, ctx, reportError) {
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
  if (!EXP02_EXEC_STATUS_CODES.includes(s.refPlusStatus)) {
    reportError(sp + ".refPlusStatus", "INVALID_STATUS_CODE", "unknown refPlusStatus");
  }
  if (!EXP02_EXEC_STATUS_CODES.includes(s.refMinusStatus)) {
    reportError(sp + ".refMinusStatus", "INVALID_STATUS_CODE", "unknown refMinusStatus");
  }
  if (!EXP02_EXEC_STATUS_CODES.includes(s.f64ExecutionStatus)) {
    reportError(sp + ".f64ExecutionStatus", "INVALID_STATUS_CODE", "unknown f64ExecutionStatus");
  }
  if (!EXP02_EXEC_STATUS_CODES.includes(s.f32ExecutionStatus)) {
    reportError(sp + ".f32ExecutionStatus", "INVALID_STATUS_CODE", "unknown f32ExecutionStatus");
  }
  if (ctx && ctx.identityValid && ctx.recipe && ctx.expectedSweepValues && ctx.expectedSeed) {
    const expected = executeExp02Sample({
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
          "EXP-02-001 sample field " + k + " differs from deterministic recomputation");
      }
    }
  }
}

export function verifyExp02Summary(r, _ctx, reportError) {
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
  const recomputed = summarizeExp02(results, r.recipe);
  if (!canonicalEqual(s, recomputed)) {
    reportError("$.summary", "SUMMARY_INCONSISTENT", "EXP-02-001 summary does not match recomputed samples");
  }
  const expectedEval = evaluateExp02Status(recomputed);
  if (r.status === "PASS" && expectedEval.status !== "PASS") {
    reportError("$.status", "STATUS_MISMATCH", "EXP-02-001 reports PASS while invariants evaluate to " + expectedEval.status);
  }
}
