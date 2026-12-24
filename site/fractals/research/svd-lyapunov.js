/* SVD-LYAP-04-v2 (methodVersion 2.0.0): versioned 4x4 SVD Lyapunov estimator
 * for the Entry 04 quaternion quadratic iteration F(q) = q^2 + c.
 *
 * Additive v1.6.0 Phase 1 module. It does not modify the frozen v1.4.0
 * EXP-04-001 instrument (baselineMethodId "EXP-04-001", baselineMethodVersion
 * "1.0.0") and never reuses any EXP-04-001 report hash as its identity.
 *
 * Conventions follow docs/investigations/entry-04/proof.md (INV-04-002,
 * FINDING-04-002, derived proposition awaiting review):
 *   q_j = F^j(q_0), J_n = D(F^n)(q_0), J_0 = I
 *   d_n = product_{0 <= j < n} 2 |q_j|
 *   e_n = product_{0 <= j < n} 2 |Re(q_j)|
 *   R_n = d_n / ||J_n||_2          (proof.md definition)
 *   sandwich: (d_n^2 e_n)^(1/3) <= ||J_n||_2 <= d_n
 *   lower ratio L_n = ||J_n||_2 / (d_n^2 e_n)^(1/3) >= 1
 *
 * Single-step spectrum of L_q = D(q^2 + c): on R^4 the singular values are
 * {2|q|, 2|q|, 2|Re(q)|, 2|Re(q)|}; on the invariant 3-space W they are
 * {2|q|, 2|q|, 2|Re(q)|}.
 *
 * SVD: deterministic one-sided Jacobi on the columns of a 4x4 matrix
 * (fixed pair order, fixed sweep cap, +, -, *, /, Math.sqrt only). It does
 * not form M^T M, so small singular values keep full relative accuracy.
 *
 * Cumulative products use log-scale rescaling (each factor divided by its
 * Frobenius norm), so log ||J_n||_2 never overflows or underflows.
 *
 * Pure JS, zero dependencies, no network, no storage. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

export const SVD_LYAP_METHOD_ID = "SVD-LYAP-04-v2";
export const SVD_LYAP_METHOD_VERSION = "2.0.0";
export const BASELINE_METHOD_ID = "EXP-04-001";
export const BASELINE_METHOD_VERSION = "1.0.0";
export const FINDING_ID = "FINDING-04-002";
export const EVIDENCE_CLASSIFICATION = "derived proposition awaiting review";

export const A_CONST = 1 + Math.SQRT2;
export const MAX_STEPS = 4096;
export const BOUND_TOLERANCE = 1e-10;
export const WITNESS_TOLERANCE = 1e-12;

const PAIRS = Object.freeze([
  Object.freeze([0, 1]),
  Object.freeze([0, 2]),
  Object.freeze([0, 3]),
  Object.freeze([1, 2]),
  Object.freeze([1, 3]),
  Object.freeze([2, 3]),
]);
const MAX_SWEEPS = 30;

function isVec4(v) {
  return Array.isArray(v) && v.length === 4 && v.every((x) => typeof x === "number" && Number.isFinite(x));
}

function isMat4(M) {
  return Array.isArray(M) && M.length === 4 && M.every((r) => Array.isArray(r) && r.length === 4 && r.every((x) => typeof x === "number" && Number.isFinite(x)));
}

export function identity4() {
  return [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
}

/* Hamilton product in coordinates (real, i, j, k). */
export function quatMul(a, b) {
  if (!isVec4(a) || !isVec4(b)) throw new TypeError("quatMul expects two finite vec4 values");
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ];
}

export function quatStep(q, c) {
  const s = quatMul(q, q);
  return [s[0] + c[0], s[1] + c[1], s[2] + c[2], s[3] + c[3]];
}

/* Exact real 4x4 Jacobian of q -> q^2 + c:
 * q*dq + dq*q = (2a da - 2b db - 2c dc - 2d dd, 2b da + 2a db, 2c da + 2a dc, 2d da + 2a dd). */
export function quatSqJacobian4x4(q) {
  if (!isVec4(q)) throw new TypeError("quatSqJacobian4x4 expects a finite vec4");
  const a = 2 * q[0], b = 2 * q[1], c = 2 * q[2], d = 2 * q[3];
  return [
    [a, -b, -c, -d],
    [b, a, 0, 0],
    [c, 0, a, 0],
    [d, 0, 0, a],
  ];
}

/* Analytic singular values: {2|q|, 2|q|, 2|Re(q)|, 2|Re(q)|} descending. */
export function analyticJacobianSingularValues(q) {
  if (!isVec4(q)) throw new TypeError("analyticJacobianSingularValues expects a finite vec4");
  const big = 2 * Math.hypot(q[0], q[1], q[2], q[3]);
  const small = 2 * Math.abs(q[0]);
  return [big, big, small, small];
}

export function matMul4(A, B) {
  if (!isMat4(A) || !isMat4(B)) throw new TypeError("matMul4 expects two finite 4x4 matrices");
  const C = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  for (let i = 0; i < 4; i++) {
    for (let k = 0; k < 4; k++) {
      const aik = A[i][k];
      for (let j = 0; j < 4; j++) C[i][j] += aik * B[k][j];
    }
  }
  return C;
}

function frobenius(M) {
  let s = 0;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) s += M[i][j] * M[i][j];
  return Math.sqrt(s);
}

/* Deterministic one-sided Jacobi SVD. Returns singular values descending. */
export function svd4x4(M) {
  if (!isMat4(M)) {
    return { status: "NONFINITE_OR_INVALID", singularValues: null, sweeps: 0, converged: false };
  }
  // Work on columns.
  const col = [0, 1, 2, 3].map((j) => [M[0][j], M[1][j], M[2][j], M[3][j]]);
  let sweeps = 0;
  let converged = false;
  for (let sweep = 0; sweep < MAX_SWEEPS; sweep++) {
    sweeps = sweep + 1;
    let rotated = false;
    for (let idx = 0; idx < PAIRS.length; idx++) {
      const p = PAIRS[idx][0];
      const r = PAIRS[idx][1];
      const cp = col[p], cr = col[r];
      let alpha = 0, beta = 0, gamma = 0;
      for (let i = 0; i < 4; i++) {
        alpha += cp[i] * cp[i];
        beta += cr[i] * cr[i];
        gamma += cp[i] * cr[i];
      }
      if (gamma === 0) continue;
      if (Math.abs(gamma) <= Number.EPSILON * Math.sqrt(alpha * beta)) continue;
      rotated = true;
      const zeta = (beta - alpha) / (2 * gamma);
      const t = (zeta >= 0 ? 1 : -1) / (Math.abs(zeta) + Math.sqrt(1 + zeta * zeta));
      const cs = 1 / Math.sqrt(1 + t * t);
      const sn = cs * t;
      for (let i = 0; i < 4; i++) {
        const xp = cp[i], xr = cr[i];
        cp[i] = cs * xp - sn * xr;
        cr[i] = sn * xp + cs * xr;
      }
    }
    if (!rotated) { converged = true; break; }
  }
  const sv = col.map((c) => Math.hypot(c[0], c[1], c[2], c[3]));
  if (!sv.every(Number.isFinite)) {
    return { status: "NONFINITE_OR_INVALID", singularValues: null, sweeps, converged };
  }
  sv.sort((x, y) => y - x);
  return { status: converged ? "OK" : "SWEEP_LIMIT", singularValues: sv, sweeps, converged };
}

function logOrNegInf(x) {
  return x > 0 ? Math.log(x) : Number.NEGATIVE_INFINITY;
}

function finiteOrNull(x) {
  return Number.isFinite(x) ? x : null;
}

function expOrNull(x) {
  if (x === Number.NEGATIVE_INFINITY) return 0;
  if (!Number.isFinite(x)) return null;
  const v = Math.exp(x);
  return Number.isFinite(v) ? v : null;
}

/* Q(sqrt(2)) constructed two-cycle (proof.md Section 2). */
export function qSqrt2Cycle() {
  const A = A_CONST;
  const B = Math.sqrt(3 * A);
  return {
    label: "Q(sqrt(2)) constructed two-cycle",
    q0: [-0.5, A / 2, B / 2, 0],
    q1: [-0.5, A / 2, -B / 2, 0],
    c: [(5 * A - 2) / 4, A, 0, 0],
  };
}

/* One-parameter two-cycle family (proof.md Section 3), angle in degrees. */
export function cycleFamilyState(deg) {
  const X = A_CONST ** 3 - 1;
  const h = deg * Math.PI / 360;
  const u = deg === 180 ? 0 : Math.sqrt(X) * Math.cos(h);
  const v = Math.sqrt(X) * Math.sin(h);
  return { q0: [-0.5, u / 2, v / 2, 0], q1: [-0.5, u / 2, -v / 2, 0], c: [(X - 3) / 4, u, 0, 0] };
}

/* Binary-exact two-cycle (proof.md Section 3). */
export function binaryExactCycle() {
  return { label: "binary-exact two-cycle", q0: [-0.5, 0.5, 0, 0], q1: [-0.5, 0, 0.5, 0], c: [-0.5, 0.5, 0.5, 0] };
}

/* Stepwise SVD Lyapunov computation.
 * opts.path: "free" (default, free-running Float64 orbit) or "constrained"
 *   (alternate the two known cycle points opts.q1, q0, ...; even or odd depth).
 * opts.bailoutRadius: if set, stop when |q| exceeds it (default: none). */
export function computeSvdLyapunovStepwise(q0, c, steps, opts) {
  const o = opts || {};
  const n = Number(steps);
  if (!isVec4(q0) || !isVec4(c)) return { status: "INVALID_INPUT", methodId: SVD_LYAP_METHOD_ID };
  if (!Number.isInteger(n) || n < 0 || n > MAX_STEPS) return { status: "INVALID_STEPS", methodId: SVD_LYAP_METHOD_ID };
  const path = o.path === "constrained" ? "constrained" : "free";
  if (path === "constrained" && !isVec4(o.q1)) return { status: "INVALID_INPUT", methodId: SVD_LYAP_METHOD_ID };
  const bail = typeof o.bailoutRadius === "number" ? o.bailoutRadius : Infinity;

  let q = q0.slice();
  let M = identity4();
  let logScale = 0; // J_n = exp(logScale) * M, ||M||_F kept near 1
  let logD = 0;     // log d_n
  let logE = 0;     // log e_n
  let dZero = false, eZero = false, jZero = false;
  let completed = 0;
  let escaped = false;
  let maxRadius = Math.hypot(q[0], q[1], q[2], q[3]);
  const perStep = [];

  for (let k = 0; k < n; k++) {
    const nq = Math.hypot(q[0], q[1], q[2], q[3]);
    if (nq > bail) { escaped = true; break; }
    const L = quatSqJacobian4x4(q);
    M = matMul4(L, M);
    const f = frobenius(M);
    if (!Number.isFinite(f)) break;
    if (f === 0) { jZero = true; } else { M = M.map((row) => row.map((x) => x / f)); logScale += Math.log(f); }
    const ld = logOrNegInf(2 * nq);
    if (ld === Number.NEGATIVE_INFINITY) dZero = true; else logD += ld;
    const le = logOrNegInf(2 * Math.abs(q[0]));
    if (le === Number.NEGATIVE_INFINITY) eZero = true; else logE += le;
    completed = k + 1;
    if (path === "constrained") q = (k % 2 === 0 ? o.q1 : q0).slice();
    else q = quatStep(q, c);
    if (!isVec4(q)) break;
    maxRadius = Math.max(maxRadius, Math.hypot(q[0], q[1], q[2], q[3]));
    if (o.recordSteps) perStep.push(k + 1);
  }

  const svd = svd4x4(M);
  const svScaled = svd.singularValues || [0, 0, 0, 0];
  const logSigma = svScaled.map((s) => (jZero ? Number.NEGATIVE_INFINITY : logScale + logOrNegInf(s)));
  const logSigma1 = logSigma[0];
  const m = completed;
  const ld = dZero ? Number.NEGATIVE_INFINITY : logD;
  const le = eZero ? Number.NEGATIVE_INFINITY : logE;
  const logLower = (2 * ld + le) / 3; // log (d_n^2 e_n)^(1/3); -Inf when e_n = 0 or d_n = 0

  const lambdaV14 = m > 0 ? ld / m : null;          // (1/n) log d_n, frozen scalar surrogate
  const lambdaSvd = m > 0 ? logSigma1 / m : null;   // (1/n) log ||J_n||_2
  const spectrum = m > 0 ? logSigma.map((x) => x / m) : null;
  const gap = lambdaV14 !== null && lambdaSvd !== null ? lambdaV14 - lambdaSvd : null;

  // Bound checks in log space with relative tolerance.
  const tolLog = Math.log(1 + BOUND_TOLERANCE);
  const upperHolds = jZero || dZero ? (jZero === dZero || dZero) : logSigma1 <= ld + tolLog;
  const lowerHolds = logLower === Number.NEGATIVE_INFINITY ? true : logLower <= logSigma1 + tolLog;
  const ratioRn = ld !== Number.NEGATIVE_INFINITY && logSigma1 !== Number.NEGATIVE_INFINITY ? Math.exp(ld - logSigma1) : null;
  const lowerRatio = logLower !== Number.NEGATIVE_INFINITY && logSigma1 !== Number.NEGATIVE_INFINITY ? Math.exp(logSigma1 - logLower) : null;

  return {
    status: completed === n ? "OK" : (escaped ? "ESCAPED" : "INCOMPLETE"),
    methodId: SVD_LYAP_METHOD_ID,
    methodVersion: SVD_LYAP_METHOD_VERSION,
    baselineMethodId: BASELINE_METHOD_ID,
    baselineMethodVersion: BASELINE_METHOD_VERSION,
    path: path === "constrained" ? "constrained exact-cycle Float64" : "free-running Float64 orbit",
    q0: q0.slice(),
    c: c.slice(),
    requestedSteps: n,
    steps: m,
    escaped,
    maxRadius,
    svdStatus: svd.status,
    logScale,
    logSingularValues: logSigma.map(finiteOrNull),
    singularValues: logSigma.map(expOrNull),
    sigmaMax: expOrNull(logSigma1),
    logSigmaMax: finiteOrNull(logSigma1),
    logD: finiteOrNull(ld),
    logE: finiteOrNull(le),
    d: expOrNull(ld),
    e: expOrNull(le),
    lowerBound: expOrNull(logLower),
    upperBound: expOrNull(ld),
    logLowerBound: finiteOrNull(logLower),
    ratioRn: finiteOrNull(ratioRn),
    lowerRatio: finiteOrNull(lowerRatio),
    upperBoundHolds: !!upperHolds,
    lowerBoundHolds: !!lowerHolds,
    boundHolds: !!upperHolds && !!lowerHolds,
    lambdaV14: finiteOrNull(lambdaV14),
    lambdaSvd: finiteOrNull(lambdaSvd),
    spectrum: spectrum ? spectrum.map(finiteOrNull) : null,
    gap: finiteOrNull(gap),
  };
}

/* Side-by-side comparison: frozen EXP-04-001 scalar surrogate vs SVD-LYAP-04-v2. */
export function compareBaselineVsSvd(params) {
  const p = params || {};
  const steps = p.steps === undefined ? 8 : p.steps;
  const opts = Object.assign({}, p.opts || {});
  if (p.path) opts.path = p.path;
  if (p.q1) opts.q1 = p.q1;
  const svd = computeSvdLyapunovStepwise(p.q0, p.c, steps, opts);
  let baseline = null;
  if (p.baselineCheck && typeof p.baselineCheck === "function" && svd.status === "OK" && opts.path !== "constrained") {
    const r = p.baselineCheck(p.q0, p.c, steps);
    baseline = r && r.status === "OK" ? { sigmaMax: r.sigmaMax, scalarOverestRatio: r.scalarOverestRatio, scalarBoundHolds: r.scalarBoundHolds } : { status: r ? r.status : "UNRESOLVED" };
  }
  const witnessDepth = p.witnessDepth === undefined ? 3 : p.witnessDepth;
  let witness = null;
  if (p.witness) {
    const w = qSqrt2Cycle();
    const wr = computeSvdLyapunovStepwise(w.q0, w.c, witnessDepth, { path: "constrained", q1: w.q1 });
    witness = {
      label: w.label,
      depth: witnessDepth,
      path: wr.path,
      ratioRn: wr.ratioRn,
      lowerRatio: wr.lowerRatio,
      boundHolds: wr.boundHolds,
      strict: wr.ratioRn !== null && wr.ratioRn > 1 + WITNESS_TOLERANCE,
    };
  }
  return {
    methodId: SVD_LYAP_METHOD_ID,
    methodVersion: SVD_LYAP_METHOD_VERSION,
    baselineMethodId: BASELINE_METHOD_ID,
    baselineMethodVersion: BASELINE_METHOD_VERSION,
    findingId: FINDING_ID,
    evidenceClassification: EVIDENCE_CLASSIFICATION,
    svd,
    frozenBaselineInstrument: baseline,
    boundHolds: !!svd.boundHolds,
    witness,
    witnessVerified: witness ? !!(witness.strict && witness.boundHolds) : null,
  };
}
