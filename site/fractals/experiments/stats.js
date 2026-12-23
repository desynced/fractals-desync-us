/* Descriptive statistics for research experiments: Welford mean/variance,
 * Kahan-Babuska-Neumaier compensated sum (cross-checked against kahanSum from
 * ../numerical.js; ../nearly.js only exports comparison helpers), R-7 quantiles,
 * Wilson score intervals, zero-failure upper bounds, and componentwise
 * atol + rtol * |ref| residual comparison.
 * Missing or non-finite input is reported explicitly (null fields plus
 * nonFiniteCount), never replaced by fabricated values.
 * Pure ES module. Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { kahanSum } from "../numerical.js";

export const DEFAULT_WILSON_Z = 1.959963984540054;

function scanFinite(values) {
  if (!Array.isArray(values)) return null;
  let nonFinite = 0;
  for (let i = 0; i < values.length; i++) {
    if (typeof values[i] !== "number" || !Number.isFinite(values[i])) nonFinite++;
  }
  return nonFinite;
}

/* Welford online mean and variance. Returns count (finite values used),
 * totalCount, nonFiniteCount, mean, sampleVariance (n - 1), populationVariance
 * (n), sampleStd, min, max. Empty input or any non-finite value yields null
 * for the statistics that cannot be computed.
 */
export function welfordSummary(values) {
  const nonFiniteCount = scanFinite(values);
  const empty = {
    count: 0, totalCount: 0, nonFiniteCount: 0, mean: null, sampleVariance: null,
    populationVariance: null, sampleStd: null, min: null, max: null,
  };
  if (nonFiniteCount === null) return Object.assign({}, empty, { inputValid: false });
  const out = Object.assign({}, empty, { totalCount: values.length, nonFiniteCount, inputValid: true });
  if (nonFiniteCount > 0 || values.length === 0) return out;
  let n = 0;
  let mean = 0;
  let m2 = 0;
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < values.length; i++) {
    const x = values[i];
    n++;
    const delta = x - mean;
    mean += delta / n;
    const delta2 = x - mean;
    m2 += delta * delta2;
    if (x < min) min = x;
    if (x > max) max = x;
  }
  out.count = n;
  out.mean = mean;
  out.min = min;
  out.max = max;
  out.populationVariance = Math.max(0, m2 / n);
  if (n >= 2) {
    out.sampleVariance = Math.max(0, m2 / (n - 1));
    out.sampleStd = Math.sqrt(out.sampleVariance);
  }
  return out;
}

/* Kahan-Babuska-Neumaier compensated sum. The shared kahanSum from
 * ../numerical.js is the classic Kahan algorithm, which returns 1 for the
 * cancellation fixture [1e16, 1, -1e16, 1] because the compensation term is
 * dropped when a later addend is larger than the running sum. The Neumaier
 * variant handles that case and returns 2. The classic kahanSum result is
 * still reported as kahanSum for cross-checking against existing modules.
 * Returns { sum, kahanSum, count, nonFiniteCount, ok }. sum is null for
 * non-array input or when any value is non-finite, and 0 for an empty array.
 */
export function kahanSumValues(values) {
  const nonFiniteCount = scanFinite(values);
  if (nonFiniteCount === null) return { sum: null, kahanSum: null, count: 0, nonFiniteCount: 0, ok: false };
  const classic = kahanSum(values, { strict: true });
  if (nonFiniteCount > 0) {
    return { sum: null, kahanSum: null, count: values.length - nonFiniteCount, nonFiniteCount, ok: false };
  }
  let sum = 0;
  let c = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    const t = sum + v;
    if (Math.abs(sum) >= Math.abs(v)) c += (sum - t) + v;
    else c += (v - t) + sum;
    sum = t;
  }
  const total = sum + c;
  const ok = Number.isFinite(total);
  return {
    sum: ok ? total : null,
    kahanSum: Number.isFinite(classic) ? classic : null,
    count: values.length,
    nonFiniteCount,
    ok,
  };
}

/* Hyndman-Fan type 7 quantile (linear interpolation, h = (n - 1) * p).
 * Returns { value, n, p, ok }. value is null for empty input, non-finite
 * values, or p outside [0, 1]. Does not mutate the input array.
 */
export function quantileR7(values, p) {
  const nonFiniteCount = scanFinite(values);
  if (nonFiniteCount === null || nonFiniteCount > 0 || values.length === 0) {
    return { value: null, n: Array.isArray(values) ? values.length : 0, p, ok: false };
  }
  if (typeof p !== "number" || !Number.isFinite(p) || p < 0 || p > 1) {
    return { value: null, n: values.length, p, ok: false };
  }
  const sorted = values.slice().sort((a, b) => a - b);
  const n = sorted.length;
  if (n === 1) return { value: sorted[0], n, p, ok: true };
  const h = (n - 1) * p;
  const lo = Math.floor(h);
  const hi = Math.min(lo + 1, n - 1);
  const frac = h - lo;
  const value = frac === 0 ? sorted[lo] : sorted[lo] + frac * (sorted[hi] - sorted[lo]);
  return { value, n, p, ok: true };
}

/* Wilson score interval for binomial successes / n.
 * Returns { low, high, center, p, n, successes, z, ok }.
 */
export function wilsonInterval(successes, n, z = DEFAULT_WILSON_Z) {
  const bad = { low: null, high: null, center: null, p: null, n, successes, z, ok: false };
  if (!Number.isSafeInteger(n) || n < 1) return bad;
  if (!Number.isSafeInteger(successes) || successes < 0 || successes > n) return bad;
  if (typeof z !== "number" || !Number.isFinite(z) || z <= 0) return bad;
  const p = successes / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  let low = center - half;
  let high = center + half;
  if (successes === 0) low = 0;
  if (successes === n) high = 1;
  low = Math.max(0, Math.min(1, low));
  high = Math.max(0, Math.min(1, high));
  return { low, high, center, p, n, successes, z, ok: true };
}

/* Exact one-sided upper confidence bound on a failure probability after n
 * trials with zero failures: 1 - alpha^(1/n), which is about 3/n for
 * alpha = 0.05 and large n (since -ln(0.05) = 2.9957...).
 */
export function zeroFailureUpperBound(n, alpha = 0.05) {
  if (!Number.isSafeInteger(n) || n < 1) return { bound: null, n, alpha, ruleOfThree: null, ok: false };
  if (typeof alpha !== "number" || !Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { bound: null, n, alpha, ruleOfThree: null, ok: false };
  }
  const bound = 1 - Math.pow(alpha, 1 / n);
  return { bound, n, alpha, ruleOfThree: -Math.log(alpha) / n, ok: true };
}

function toComponents(v) {
  if (typeof v === "number") return [v];
  if (Array.isArray(v)) return v;
  return null;
}

/* Componentwise comparison: pass when |actual - ref| <= atol + rtol * |ref|
 * for every component. Scalars or equal-length arrays. Returns
 * { pass, count, failedCount, nonFiniteCount, maxAbsError, maxNormalizedRatio,
 *   atol, rtol, failedIndices, ok }. maxNormalizedRatio is
 * max |a - r| / (atol + rtol * |r|); <= 1 means pass.
 */
export function compareResiduals(actual, reference, options = {}) {
  const atol = options && options.atol !== undefined ? options.atol : 1e-9;
  const rtol = options && options.rtol !== undefined ? options.rtol : 1e-6;
  const a = toComponents(actual);
  const r = toComponents(reference);
  const base = {
    pass: false, count: 0, failedCount: 0, nonFiniteCount: 0, maxAbsError: null,
    maxNormalizedRatio: null, atol, rtol, failedIndices: [], ok: false,
  };
  if (typeof atol !== "number" || !Number.isFinite(atol) || atol < 0) return Object.assign(base, { reason: "invalid atol" });
  if (typeof rtol !== "number" || !Number.isFinite(rtol) || rtol < 0) return Object.assign(base, { reason: "invalid rtol" });
  if (!a || !r) return Object.assign(base, { reason: "actual and reference must be numbers or arrays" });
  if (a.length !== r.length) return Object.assign(base, { reason: "length mismatch" });
  if (a.length === 0) return Object.assign(base, { reason: "empty input" });
  let failedCount = 0;
  let nonFiniteCount = 0;
  let maxAbsError = 0;
  let maxRatio = 0;
  const failedIndices = [];
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = r[i];
    if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) {
      nonFiniteCount++;
      failedCount++;
      failedIndices.push(i);
      continue;
    }
    const absErr = Math.abs(x - y);
    const tol = atol + rtol * Math.abs(y);
    let ratio;
    if (tol > 0) ratio = absErr / tol;
    else ratio = absErr === 0 ? 0 : Infinity;
    if (absErr > maxAbsError) maxAbsError = absErr;
    if (ratio > maxRatio) maxRatio = ratio;
    if (!(absErr <= tol)) {
      failedCount++;
      failedIndices.push(i);
    }
  }
  return {
    pass: failedCount === 0,
    count: a.length,
    failedCount,
    nonFiniteCount,
    maxAbsError: nonFiniteCount === a.length ? null : maxAbsError,
    maxNormalizedRatio: nonFiniteCount === a.length ? null : maxRatio,
    atol,
    rtol,
    failedIndices,
    ok: true,
  };
}
