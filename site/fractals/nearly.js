/* Condition-aware floating comparison for fractals.desync.us.
 * Pure JS. Zero DOM, zero WebGL. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */

export function nearlyEqual(a, b, atol, rtol) {
  const x = Number(a);
  const y = Number(b);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  const absTol = atol == null ? 1e-12 : Number(atol);
  const relTol = rtol == null ? 1e-12 : Number(rtol);
  const diff = Math.abs(x - y);
  const scale = Math.max(Math.abs(x), Math.abs(y), 1);
  return diff <= Math.max(absTol, relTol * scale);
}

export function finiteNumber(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function jsonSafeMargin(residual, tolerance) {
  const r = Number(residual);
  const t = Number(tolerance);
  if (!Number.isFinite(r) || !Number.isFinite(t)) return null;
  if (!(r > 0)) return null;
  const m = t / r;
  return Number.isFinite(m) ? m : null;
}
