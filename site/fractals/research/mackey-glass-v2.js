/* v2.7.0 Entry 08 Mackey-Glass Cubic Hermite DDE solver (MG-HERMITE-08-v2).
 * Pure synchronous Float64 solver, no DOM, no frozen-baseline imports.
 * Fixed physical lag D = (tau - 1) * H with H = 0.025, refinement r in {1, 2, 4},
 * h = H / r, L = (tau - 1) * r, T = steps * H.
 * Constant prehistory x(t) = x0 for t <= 0; never interpolates across t = 0.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

export const MG_HERMITE_METHOD_ID = "MG-HERMITE-08-v2";
export const MG_FROZEN_METHOD_ALIAS = "MG-FROZEN-08-v1";
export const MG_BASE_STEP_H = 0.025;
export const MG_ALLOWED_REFINEMENTS = Object.freeze([1, 2, 4]);
export const MG_HISTORY_RULE = "constant x0 for t<=0; cubic Hermite midpoint on [t_j, t_(j+1)]";

/* Cubic Hermite midpoint on [0, h] with endpoint values (a, b) and scaled
 * endpoint slopes hda = h * f(t_j), hdb = h * f(t_(j+1)).
 * Matches integer-scaled Lean identity P(2, 1) / 8 = (a + b) / 2 + (u - v) / 8. */
export function hermiteMid(a, b, hda, hdb) {
  return 0.5 * (a + b) + 0.125 * (hda - hdb);
}

export function mgRhs(beta, gamma, x, d) {
  return (beta * d) / (1 + Math.pow(d, 10)) - gamma * x;
}

/* Read delayed segment [j, j+1] from the integer-tagged ring buffer.
 * Exported so unit tests can verify missing/corrupted tag rejection directly. */
export function readDelayedSegment(ring, ringSize, j, x0, h) {
  if (j < 0) {
    return { ok: true, d0: x0, dm: x0, d1: x0 };
  }
  const slotA = ring[j % ringSize];
  const slotB = ring[(j + 1) % ringSize];
  if (!slotA || slotA.idx !== j || !Number.isFinite(slotA.x) || !Number.isFinite(slotA.f)) {
    return { ok: false, error: "missing or invalid history tag at index " + j };
  }
  if (!slotB || slotB.idx !== j + 1 || !Number.isFinite(slotB.x) || !Number.isFinite(slotB.f)) {
    return { ok: false, error: "missing or invalid history tag at index " + (j + 1) };
  }
  const a = slotA.x;
  const b = slotB.x;
  const dm = hermiteMid(a, b, h * slotA.f, h * slotB.f);
  if (!Number.isFinite(dm)) {
    return { ok: false, error: "nonfinite Hermite midpoint at index " + j };
  }
  return { ok: true, d0: a, dm, d1: b };
}

function validateIntegrateInputs(params, x0) {
  if (!params || typeof params !== "object") return "params must be an object";
  const { beta, gamma, tau, steps } = params;
  const r = params.refinement === undefined ? 1 : params.refinement;
  if (!Number.isFinite(beta) || beta < 0.1 || beta > 4) return "beta out of range [0.1, 4]";
  if (!Number.isFinite(gamma) || gamma < 0.1 || gamma > 3) return "gamma out of range [0.1, 3]";
  if (!Number.isInteger(tau) || tau < 2 || tau > 32) return "tau must be an integer in [2, 32]";
  if (!Number.isInteger(steps) || steps < 8 || steps > 256) return "steps must be an integer in [8, 256]";
  if (!Number.isInteger(r) || MG_ALLOWED_REFINEMENTS.indexOf(r) < 0) return "refinement must be 1, 2, or 4";
  if (!Number.isFinite(x0)) return "x0 must be a finite number";
  return null;
}

/* Integrate scalar Mackey-Glass DDE with fixed physical lag D = (tau - 1) * H
 * and cubic Hermite delayed midpoint interpolation. */
export function integrateMG(params, x0, options) {
  const err = validateIntegrateInputs(params, x0);
  if (err) return { ok: false, step: -1, error: err };
  const opts = options && typeof options === "object" ? options : {};
  const recordTrace = opts.recordTrace === true;
  const beta = params.beta;
  const gamma = params.gamma;
  const tau = params.tau;
  const steps = params.steps;
  const r = params.refinement === undefined ? 1 : params.refinement;

  const H = MG_BASE_STEP_H;
  const h = H / r;
  const L = (tau - 1) * r;
  const D = (tau - 1) * H;
  const T = steps * H;
  const totalSteps = steps * r;
  const ringSize = L + 1;

  const ring = new Array(ringSize);
  const f0 = mgRhs(beta, gamma, x0, x0);
  if (!Number.isFinite(f0)) {
    return { ok: false, step: 0, error: "nonfinite initial slope f0" };
  }
  ring[0] = { idx: 0, x: x0, f: f0 };

  let x = x0;
  let minX = x0;
  let maxX = x0;
  const trace = recordTrace ? [] : null;
  const obsX = recordTrace ? [x0] : null;

  for (let n = 0; n < totalSteps; n++) {
    const j = n - L;
    const seg = readDelayedSegment(ring, ringSize, j, x0, h);
    if (!seg.ok) {
      return { ok: false, step: n, error: seg.error };
    }
    const { d0, dm, d1 } = seg;
    const k1 = mgRhs(beta, gamma, x, d0);
    const k2 = mgRhs(beta, gamma, x + 0.5 * h * k1, dm);
    const k3 = mgRhs(beta, gamma, x + 0.5 * h * k2, dm);
    const k4 = mgRhs(beta, gamma, x + h * k3, d1);
    if (!Number.isFinite(k1) || !Number.isFinite(k2) || !Number.isFinite(k3) || !Number.isFinite(k4)) {
      return { ok: false, step: n, error: "nonfinite RK4 stage at step " + n };
    }
    const y = x + (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
    if (!Number.isFinite(y)) {
      return { ok: false, step: n, error: "nonfinite accepted state at step " + n };
    }
    const fAccepted = mgRhs(beta, gamma, y, d1);
    if (!Number.isFinite(fAccepted)) {
      return { ok: false, step: n, error: "nonfinite accepted slope at step " + n };
    }
    const nextIdx = n + 1;
    ring[nextIdx % ringSize] = { idx: nextIdx, x: y, f: fAccepted };
    x = y;

    if (nextIdx % r === 0) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (obsX) obsX.push(x);
    }
    if (trace) {
      trace.push({ step: n, t: n * h, j, d0, dm, d1, k1, k2, k3, k4, xNext: y, fAccepted });
    }
  }

  const span = maxX - minX;
  if (!Number.isFinite(x) || !Number.isFinite(span)) {
    return { ok: false, step: totalSteps, error: "nonfinite final observable" };
  }
  return {
    ok: true,
    methodId: MG_HERMITE_METHOD_ID,
    finalX: x,
    minX,
    maxX,
    span,
    dt: h,
    baseStep: H,
    lagSamples: L,
    lagTime: D,
    horizon: T,
    refinement: r,
    observationStride: r,
    internalSteps: totalSteps,
    historyRule: MG_HISTORY_RULE,
    trace,
    obsX,
  };
}
