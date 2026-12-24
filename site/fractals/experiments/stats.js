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
 * (n), sampleStd, min, max, ok. Empty input or any non-finite value yields null
 * for the statistics that cannot be computed. The computation is scaled by
 * the largest magnitude, so extreme finite inputs (near +/-Number.MAX_VALUE)
 * never produce Infinity; an unrepresentable statistic is null with ok false.
 */
export function welfordSummary(values) {
  const nonFiniteCount = scanFinite(values);
  const empty = {
    count: 0, totalCount: 0, nonFiniteCount: 0, mean: null, sampleVariance: null,
    populationVariance: null, sampleStd: null, varianceUnderflow: false, min: null, max: null,
  };
  if (nonFiniteCount === null) return Object.assign({}, empty, { inputValid: false });
  const out = Object.assign({}, empty, { totalCount: values.length, nonFiniteCount, inputValid: true });
  if (nonFiniteCount > 0 || values.length === 0) return out;
  // Compute min, max, and largest magnitude in a single pass.
  // When values share a large offset relative to their finite span (max - min),
  // center around the permutation-invariant anchor min before scaling by span
  // so small differences around huge offsets (e.g. [1e15, 1e15 + 1]) retain
  // full Float64 precision. For wide opposite-sign ranges where max - min
  // overflows (e.g. [-1e308, 1e308]), retain the magnitude-scaled Welford path.
  // sampleStd is computed in normalized coordinates before rescaling so
  // representable standard deviations (e.g. [1e-200, -1e-200]) remain nonzero
  // even when the squared variance underflows to 0 (flagged via varianceUnderflow).
  let min = Infinity;
  let max = -Infinity;
  let scale = 0;
  for (let i = 0; i < values.length; i++) {
    const x = values[i];
    if (x < min) min = x;
    if (x > max) max = x;
    const a = Math.abs(x);
    if (a > scale) scale = a;
  }
  const n = values.length;
  out.count = n;
  out.min = min;
  out.max = max;
  const span = max - min;
  if (span === 0) {
    out.mean = min;
    out.populationVariance = 0;
    if (n >= 2) {
      out.sampleVariance = 0;
      out.sampleStd = 0;
    }
    out.varianceUnderflow = false;
    out.ok = true;
    return out;
  }
  const useAnchored = Number.isFinite(span) && span > 0 && scale > 1e6 * span;
  let mean = 0;
  let m2 = 0;
  let activeScale = scale;
  let useScale = false;
  if (useAnchored) {
    activeScale = span;
    useScale = activeScale > 0 && activeScale !== 1;
    let c = 0;
    for (let i = 0; i < n; i++) {
      const d = values[i] - min;
      const ds = useScale ? d / activeScale : d;
      c++;
      const delta = ds - mean;
      mean += delta / c;
      const delta2 = ds - mean;
      m2 += delta * delta2;
    }
  } else {
    activeScale = scale;
    useScale = activeScale > 0 && activeScale !== 1;
    let c = 0;
    for (let i = 0; i < n; i++) {
      const xs = useScale ? values[i] / activeScale : values[i];
      c++;
      const delta = xs - mean;
      mean += delta / c;
      const delta2 = xs - mean;
      m2 += delta * delta2;
    }
  }
  const rescale1 = (v) => (useScale ? v * activeScale : v);
  const rescale2 = (v) => (useScale ? (v * activeScale) * activeScale : v);
  const meanOut = useAnchored ? (min + rescale1(mean)) : rescale1(mean);
  out.mean = Number.isFinite(meanOut) ? meanOut : null;
  const normPopVar = Math.max(0, m2 / n);
  const popVar = rescale2(normPopVar);
  out.populationVariance = Number.isFinite(popVar) ? popVar : null;
  let varianceUnderflow = normPopVar > 0 && out.populationVariance === 0;
  let overflow = out.mean === null || out.populationVariance === null;
  if (n >= 2) {
    const normSampleVar = Math.max(0, m2 / (n - 1));
    const sv = rescale2(normSampleVar);
    out.sampleVariance = Number.isFinite(sv) ? sv : null;
    if (normSampleVar > 0 && out.sampleVariance === 0) varianceUnderflow = true;
    const sd = rescale1(Math.sqrt(normSampleVar));
    out.sampleStd = Number.isFinite(sd) ? sd : null;
    if (out.sampleVariance === null || out.sampleStd === null) overflow = true;
  }
  out.varianceUnderflow = varianceUnderflow;
  out.ok = !overflow;
  if (overflow) out.reason = "statistic not representable as a finite number";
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
  // Convex combination lo * (1 - frac) + hi * frac: never overflows for
  // opposite-signed extreme endpoints such as [-MAX_VALUE, MAX_VALUE], where
  // hi - lo would overflow to Infinity.
  const a = sorted[lo];
  const b = sorted[hi];
  let value;
  if (frac === 0 || a === b) value = a;
  else if ((a < 0 && b > 0) || Math.abs(b - a) <= Number.MAX_VALUE) value = a * (1 - frac) + b * frac;
  else value = a + frac * (b - a);
  if (!Number.isFinite(value)) return { value: null, n, p, ok: false, reason: "quantile not representable" };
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
  if (!Number.isFinite(z2)) {
    return Object.assign({}, bad, { reason: "z * z overflows; z is too large" });
  }
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  let low = center - half;
  let high = center + half;
  if (successes === 0) low = 0;
  if (successes === n) high = 1;
  low = Math.max(0, Math.min(1, low));
  high = Math.max(0, Math.min(1, high));
  if (![low, high, center, p].every((v) => Number.isFinite(v))) {
    return Object.assign({}, bad, { reason: "non-finite intermediate" });
  }
  return { low, high, center, p, n, successes, z, ok: true };
}

/* Exact one-sided upper confidence bound on a failure probability after n
 * trials with zero failures: 1 - alpha^(1/n) = -expm1(log(alpha) / n),
 * evaluated with expm1 so small alpha or large n (where alpha^(1/n) rounds
 * to 1) stay accurate. The bound is about 3/n for alpha = 0.05 and large n
 * (since -ln(0.05) = 2.9957...).
 */
export function zeroFailureUpperBound(n, alpha = 0.05) {
  if (!Number.isSafeInteger(n) || n < 1) return { bound: null, n, alpha, ruleOfThree: null, ok: false };
  if (typeof alpha !== "number" || !Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { bound: null, n, alpha, ruleOfThree: null, ok: false };
  }
  const bound = -Math.expm1(Math.log(alpha) / n);
  const rule = -Math.log(alpha) / n;
  if (!Number.isFinite(bound) || !Number.isFinite(rule)) {
    return { bound: null, n, alpha, ruleOfThree: null, ok: false, reason: "non-finite intermediate" };
  }
  return { bound, n, alpha, ruleOfThree: rule, ok: true };
}

function toComponents(v) {
  if (typeof v === "number") return [v];
  if (Array.isArray(v)) return v;
  return null;
}

/* Componentwise comparison: pass when |actual - ref| <= atol + rtol * |ref|
 * for every component. Scalars or equal-length arrays. Returns
 * { pass, count, failedCount, nonFiniteCount, maxAbsError, maxNormalizedRatio,
 *   atol, rtol, failedIndices, ok, maxNormalizedRatioDefined }. maxNormalizedRatio is
 * max |a - r| / (atol + rtol * |r|); <= 1 means pass. The comparison is
 * scaled so extreme magnitudes never overflow. When the ratio or the absolute
 * error is not representable (zero tolerance with nonzero error, or a
 * difference beyond Number.MAX_VALUE) the field is null and, for the ratio,
 * maxNormalizedRatioDefined is false. Never returns Infinity.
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
  let maxAbsErrorDefined = true;
  let maxRatio = 0;
  let ratioDefined = true;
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
    // Perform the ordinary unscaled comparison whenever both |x - y| and
    // atol + rtol * |y| are finite so exact boundary cases (such as
    // compareResiduals(1, 3, { atol: 2, rtol: 0 })) incur zero scaling
    // rounding error. Fall back to scaled arithmetic only on overflow.
    const rawAbsErr = Math.abs(x - y);
    const rawTol = atol + rtol * Math.abs(y);
    let pass;
    let ratio;
    let absErr;
    if (Number.isFinite(rawAbsErr) && Number.isFinite(rawTol)) {
      absErr = rawAbsErr;
      pass = rawAbsErr <= rawTol;
      if (rawTol > 0) {
        const rDirect = rawAbsErr / rawTol;
        ratio = Number.isFinite(rDirect) ? rDirect : null;
      } else {
        ratio = rawAbsErr === 0 ? 0 : null; // undefined ratio: zero tolerance, nonzero error
      }
    } else {
      const scale = Math.max(Math.abs(x), Math.abs(y), atol);
      if (scale === 0) {
        absErr = 0;
        pass = true;
        ratio = 0;
      } else {
        const xs = x / scale;
        const ys = y / scale;
        const errS = Math.abs(xs - ys);
        const tolS = atol / scale + rtol * Math.abs(ys);
        pass = errS <= tolS;
        absErr = Number.isFinite(rawAbsErr) ? rawAbsErr : null;
        if (tolS > 0) {
          const rScaled = errS / tolS;
          ratio = Number.isFinite(rScaled) ? rScaled : null;
        } else {
          ratio = errS === 0 ? 0 : null;
        }
      }
    }
    if (absErr === null) maxAbsErrorDefined = false;
    else if (absErr > maxAbsError) maxAbsError = absErr;
    if (ratio === null) ratioDefined = false;
    else if (ratio > maxRatio) maxRatio = ratio;
    if (!pass) {
      failedCount++;
      failedIndices.push(i);
    }
  }
  const allBad = nonFiniteCount === a.length;
  return {
    pass: failedCount === 0,
    count: a.length,
    failedCount,
    nonFiniteCount,
    maxAbsError: allBad || !maxAbsErrorDefined ? null : maxAbsError,
    maxNormalizedRatio: allBad || !ratioDefined ? null : maxRatio,
    maxNormalizedRatioDefined: !(allBad || !ratioDefined),
    atol,
    rtol,
    failedIndices,
    ok: true,
  };
}
