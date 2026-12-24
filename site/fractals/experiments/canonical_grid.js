/* Shared strict IEEE-754 canonical-grid validator for experiment recipes (B36).
 * Rejects tolerance-band near-misses (e.g. 0.0010000000000001, 0.1 + 0.2), -0,
 * non-finite values, out-of-range values, and off-grid endpoints.
 * Zero transcendental Math.* calls. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

export function isCanonicalNumber(x, min, max, scale) {
  if (typeof x !== "number" || !Number.isFinite(x)) return false;
  if (Object.is(x, -0)) return false;
  if (typeof min !== "number" || !Number.isFinite(min)) return false;
  if (typeof max !== "number" || !Number.isFinite(max)) return false;
  if (typeof scale !== "number" || !Number.isSafeInteger(scale) || scale <= 0) return false;
  if (x < min || x > max) return false;
  const scaled = Math.round(x * scale);
  if (!Number.isSafeInteger(scaled)) return false;
  return x === scaled / scale;
}
