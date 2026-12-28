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
 * (fixed pair order, fixed sweep cap, +, -, *, /, Math.sqrt, Math.hypot).
 * The input is first scaled by its largest absolute entry, and column norms
 * are accumulated in scaled form, so extreme scales (about 1e80 or 1e-180)
 * neither overflow nor underflow. Columns carry their own binary exponents,
 * so a tiny column next to an O(1) column is not flushed, and sweep
 * convergence is judged on the scaled column correlation.
 *
 * Cumulative products use log-scale rescaling (each factor divided by its
 * largest absolute entry) with Kahan compensated log accumulation. Each
 * iteration step is computed in temporary values and committed only when
 * the product, the rescaling, and the next orbit point are all finite, so
 * a failed step leaves the previous consistent prefix unchanged.
 *
 * Numerical limits are reported, not hidden: orbit execution, SVD
 * convergence, max-stretch reliability, and per-exponent resolution are
 * separate statuses. Trailing singular values below the Float64 resolution
 * of the computed product are not published as finite values. In the exact
 * dynamical model the orbit stays in one real three-space W, and
 * sigma_4(J_n) = e_n. When the computed product is coplanar and a
 * structural rank argument applies, structurally zero singular values are
 * reported as zero, and sigma_4 is reported from e_n when the direct value
 * is below resolution. That substitution is flagged in sigmaSource.
 *
 * "Deterministic" means repeatable within one JavaScript engine and
 * environment. Results contain transcendental Math.log / Math.exp values
 * and are compared across engines with tolerances; this module is outside
 * the frozen EXP-04-001 exact-hash contract.
 *
 * Pure JS, zero dependencies, no network, no storage. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

export const SVD_LYAP_METHOD_ID = "SVD-LYAP-04-v2";
export const SVD_LYAP_METHOD_VERSION = "2.0.0";
export const BASELINE_METHOD_ID = "EXP-04-001";
export const BASELINE_METHOD_VERSION = "1.0.0";
/* Frozen EXP-04-001 implementation version (distinct from the investigation
 * INV-04-002 methodVersion "1.0.0" and from BASELINE_METHOD_VERSION). */
export const BASELINE_IMPLEMENTATION_VERSION = "1.4.0-exp04-v1";
export const INVESTIGATION_ID = "INV-04-002";
export const INVESTIGATION_METHOD_VERSION = "1.0.0";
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
const EPS = Number.EPSILON;
/* Trailing singular values more than 2^DIRECT_BITS below sigma_1 are not
 * trusted as direct values of the Float64 product. */
const DIRECT_BITS = 30;
const COPLANAR_TOL = 1e-12;
export const CYCLE_RESIDUAL_TOLERANCE = 1e-12;

function denseFinite(a, len) {
  if (!Array.isArray(a) || a.length !== len) return false;
  for (let i = 0; i < len; i++) {
    if (!Object.prototype.hasOwnProperty.call(a, i)) return false; // sparse hole
    const x = a[i];
    if (typeof x !== "number" || !Number.isFinite(x)) return false;
  }
  return true;
}

function isVec4(v) {
  return denseFinite(v, 4);
}

function isMat4(M) {
  if (!Array.isArray(M) || M.length !== 4) return false;
  for (let i = 0; i < 4; i++) {
    if (!Object.prototype.hasOwnProperty.call(M, i) || !denseFinite(M[i], 4)) return false;
  }
  return true;
}

function maxAbsMat(M) {
  let m = 0;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const a = Math.abs(M[i][j]); if (a > m) m = a; }
  return m;
}

/* Split finite x into mantissa m (sign of x, 0.5 <= |m| < 1) and exponent e,
 * so x = m * 2^e. Works for subnormal x. */
function splitPow2(x) {
  if (x === 0) return { m: 0, e: 0 };
  let y = x, shift = 0;
  if (Math.abs(y) < 2.2250738585072014e-308) { y = x * Math.pow(2, 600); shift = 600; }
  let e = Math.floor(Math.log2(Math.abs(y))) + 1 - shift;
  let m = y * Math.pow(2, -(e + shift));
  if (Math.abs(m) >= 1) { m /= 2; e += 1; }
  else if (Math.abs(m) < 0.5) { m *= 2; e -= 1; }
  return { m, e };
}

/* 2^k for integer k, safe across the full exponent range. */
function pow2(k) {
  if (k > 1000) return Math.pow(2, 1000) * Math.pow(2, k - 1000);
  if (k < -1000) return Math.pow(2, -1000) * Math.pow(2, k + 1000);
  return Math.pow(2, k);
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

/* Specialized quaternion squaring, matching quatStepF64 in the frozen
 * exp04_quat_julia.js (lines 214-224): the imaginary parts are 2*w*x etc.,
 * so no large intermediate products cancel (for example q = (1, 1e-25, 1, 1)). */
export function quatStep(q, c) {
  if (!isVec4(q) || !isVec4(c)) throw new TypeError("quatStep expects finite vec4 values");
  const w = q[0], x = q[1], y = q[2], z = q[3];
  return [
    w * w - x * x - y * y - z * z + c[0],
    2 * w * x + c[1],
    2 * w * y + c[2],
    2 * w * z + c[3],
  ];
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

/* Overflow/underflow-safe Frobenius norm (scaled by the largest entry). */
export function frobeniusNorm4(M) {
  if (!isMat4(M)) throw new TypeError("frobeniusNorm4 expects a dense finite 4x4 matrix");
  const m = maxAbsMat(M);
  if (m === 0) return 0;
  let s = 0;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const v = M[i][j] / m; s += v * v; }
  const sp = splitPow2(m);
  return (sp.m * Math.sqrt(s)) * pow2(sp.e);
}

/* Column norm of a stored column (entries O(1)) with binary exponent ex.
 * Returns { m, e } with norm = m * 2^e and 0.5 <= m < 1, or m = 0. */
function colNorm(col, ex) {
  let s = 0, mx = 0;
  for (let i = 0; i < 4; i++) { const a = Math.abs(col[i]); if (a > mx) mx = a; }
  if (mx === 0) return { m: 0, e: 0, sq: 0 };
  for (let i = 0; i < 4; i++) { const v = col[i] / mx; s += v * v; }
  const sp = splitPow2(mx);
  let m = sp.m * Math.sqrt(s), e = sp.e + ex;
  if (m >= 1) { m /= 2; e += 1; }
  return { m, e, sq: s * mx * mx };
}

/* Deterministic one-sided Jacobi SVD, scale safe.
 * status is OK, SWEEP_LIMIT, or NONFINITE_OR_INVALID. */
export function svd4x4(M) {
  if (!isMat4(M)) {
    return { status: "NONFINITE_OR_INVALID", singularValues: null, log2SingularValues: null, sweeps: 0, converged: false };
  }
  const scale = maxAbsMat(M);
  if (scale === 0) {
    return { status: "OK", singularValues: [0, 0, 0, 0], log2SingularValues: [null, null, null, null], sweeps: 0, converged: true };
  }
  const sp = splitPow2(scale);
  const E0 = sp.e;
  // Columns of Ms = M / scale (entries in [-1, 1]), columns carry exponents.
  // Each column is scaled by its own largest entry, so a tiny column next to
  // an O(1) column keeps its direction instead of being flushed to zero when
  // M_ij / scale underflows (column exponent gap > 53).
  const ex = [0, 0, 0, 0];
  const col = [0, 1, 2, 3].map((j) => {
    let cm = 0;
    for (let i = 0; i < 4; i++) { const a = Math.abs(M[i][j]); if (a > cm) cm = a; }
    if (cm === 0) return [0, 0, 0, 0];
    const ct = splitPow2(cm);
    ex[j] = ct.e - E0;
    const f = ct.m / sp.m; // in [0.5, 2), finite
    return [0, 1, 2, 3].map((i) => {
      const x = M[i][j];
      return x === 0 ? 0 : (x / cm) * f;
    });
  });
  const renorm = (j) => {
    let mx = 0;
    for (let i = 0; i < 4; i++) { const a = Math.abs(col[j][i]); if (a > mx) mx = a; }
    if (mx === 0) return;
    const t = splitPow2(mx);
    if (t.e === 0) return;
    for (let i = 0; i < 4; i++) col[j][i] = col[j][i] * pow2(-t.e);
    ex[j] += t.e;
  };
  for (let j = 0; j < 4; j++) renorm(j);

  let sweeps = 0;
  let converged = false;
  for (let sweep = 0; sweep < MAX_SWEEPS; sweep++) {
    sweeps = sweep + 1;
    let rotated = false;
    for (let idx = 0; idx < PAIRS.length; idx++) {
      const p = PAIRS[idx][0];
      const r = PAIRS[idx][1];
      const np = colNorm(col[p], ex[p]), nr = colNorm(col[r], ex[r]);
      if (np.m === 0 || nr.m === 0) continue;
      let dot = 0;
      for (let i = 0; i < 4; i++) dot += col[p][i] * col[r][i];
      if (dot === 0) continue;
      const corr = dot / (Math.sqrt(np.sq) * Math.sqrt(nr.sq)); // signed correlation
      if (!(Math.abs(corr) > EPS)) continue; // orthogonal to working precision
      // pBig = index of larger-norm column.
      const pBigger = np.e > nr.e || (np.e === nr.e && np.m >= nr.m);
      const big = pBigger ? p : r, sml = pBigger ? r : p;
      const nb = pBigger ? np : nr, ns = pBigger ? nr : np;
      const rho = (ns.m / nb.m) * pow2(ns.e - nb.e); // |small| / |big| <= 1
      // Normalized Gram entries relative to the big column norm.
      const aB = pBigger ? 1 : rho * rho;          // alpha (column p)
      const bB = pBigger ? rho * rho : 1;          // beta (column r)
      // gamma / |big|^2 = corr * |p| |r| / |big|^2 = corr * rho
      const gB = corr * rho;
      let cs = 1, sn = 0;
      if (gB !== 0) {
        rotated = true;
        const zeta = (bB - aB) / (2 * gB);
        const t = (zeta >= 0 ? 1 : -1) / (Math.abs(zeta) + Math.hypot(1, zeta));
        cs = 1 / Math.hypot(1, t);
        sn = cs * t;
      }
      const gap = ex[big] - ex[sml]; // >= 0
      if (gap > 53) {
        // Large column exponent gap: rho = |small| / |big| is below 2^-53 (and
        // underflows to 0 beyond 2^-1074), so gB = corr * rho underflows and the
        // rotation angle collapses to 0. The Jacobi tangent is then
        // t = -corr * rho / (1 - rho^2) to relative order rho^2 < 2^-106, and
        // cs = 1 to the same order. Evaluate the small column in its own units:
        //   new_small = csm - corr * (|small| / |big|) * 2^gap * big
        // where (|small| / |big|) * 2^gap = ns.m / nb.m is O(1).
        // The big column changes by cs * big -/+ sn * small * 2^-gap, and
        // sn * 2^-gap is O(2^-2gap), far below rounding, so new_big = big.
        // csm is never multiplied by an underflowed pow2(-gap).
        rotated = true;
        let dotSB = 0, dotBB = 0;
        for (let i = 0; i < 4; i++) { dotSB += col[sml][i] * col[big][i]; dotBB += col[big][i] * col[big][i]; }
        const kS = -(dotSB / dotBB);
        const outL = [0, 0, 0, 0];
        for (let i = 0; i < 4; i++) outL[i] = col[sml][i] + kS * col[big][i];
        col[sml] = outL;
        renorm(sml);
        continue;
      }
      const cb = col[big], csm = col[sml];
      const fs = pow2(-gap); // small column expressed in big exponent units (0 if gap huge)
      const outB = [0, 0, 0, 0], outS = [0, 0, 0, 0];
      // Rotation coefficients for (big, small):
      // new_big = cBigBig * big + cBigSml * small
      // new_sml = cSmlBig * big + cSmlSml * small
      let cBigBig, cBigSml, cSmlBig, cSmlSml;
      if (pBigger) { cBigBig = cs; cBigSml = -sn; cSmlBig = sn; cSmlSml = cs; }
      else { cBigBig = cs; cBigSml = sn; cSmlBig = -sn; cSmlSml = cs; }
      for (let i = 0; i < 4; i++) {
        outB[i] = cBigBig * cb[i] + cBigSml * csm[i] * fs;
      }
      // Small output: if the gap is large, evaluate in small-column units to
      // keep the small column's own contribution when the rotation is tiny.
      const tiny = Math.abs(cSmlBig) * (nb.m / ns.m) * pow2(gap) ; // |coef * big| / |small|
      if (gap > 0 && tiny < 1) {
        const fb = pow2(gap); // big in small units (may overflow to Inf for huge gap)
        if (Number.isFinite(fb)) {
          for (let i = 0; i < 4; i++) outS[i] = cSmlBig * cb[i] * fb + cSmlSml * csm[i];
          col[sml] = outS;
          // exponent unchanged for small
        } else {
          for (let i = 0; i < 4; i++) outS[i] = cSmlBig * cb[i] + cSmlSml * csm[i] * fs;
          col[sml] = outS; ex[sml] = ex[big];
        }
      } else {
        for (let i = 0; i < 4; i++) outS[i] = cSmlBig * cb[i] + cSmlSml * csm[i] * fs;
        col[sml] = outS; ex[sml] = ex[big];
      }
      col[big] = outB;
      renorm(big); renorm(sml);
    }
    if (!rotated) { converged = true; break; }
  }
  const norms = [0, 1, 2, 3].map((j) => colNorm(col[j], ex[j]));
  const log2sv = norms.map((n) => (n.m === 0 ? null : Math.log2(n.m) + n.e + E0 + Math.log2(sp.m)));
  // log2SingularValues is the primary scale-safe output. Order by log2 so
  // singular values above Number.MAX_VALUE (which overflow to Infinity) still
  // sort correctly. A finite input matrix always has finite log2 values (or
  // null for an exactly zero column); overflow of sigma itself is reported as
  // Infinity in singularValues and does not make the result invalid.
  const key = (i) => (log2sv[i] === null ? -Infinity : log2sv[i]);
  const idx = [0, 1, 2, 3].sort((x, y) => (key(y) > key(x) ? 1 : key(y) < key(x) ? -1 : 0));
  const lgS = idx.map((i) => log2sv[i]);
  const svS = lgS.map((l) => (l === null ? 0 : Math.pow(2, l)));
  const logsOk = lgS.every((l) => l === null || Number.isFinite(l));
  const svOk = svS.every((v) => Number.isFinite(v) || v === Infinity);
  if (!logsOk || !svOk || !svS.every((v, i) => v !== Infinity || (lgS[i] !== null && lgS[i] > 1023))) {
    return { status: "NONFINITE_OR_INVALID", singularValues: null, log2SingularValues: lgS, sweeps, converged };
  }
  return { status: converged ? "OK" : "SWEEP_LIMIT", singularValues: svS, log2SingularValues: lgS, sweeps, converged };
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

/* Kahan compensated accumulation of natural logs. */
function kahanAdd(acc, x) {
  const y = x - acc.c;
  const t = acc.s + y;
  acc.c = (t - acc.s) - y;
  acc.s = t;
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

/* Relative residual of the constrained two-cycle transitions
 * q0 -> q1 -> q0: max |q0^2 + c - q1|, |q1^2 + c - q0| divided by
 * max(1, |components of q0, q1, c|). */
export function twoCycleResidual(q0, q1, c) {
  if (!isVec4(q0) || !isVec4(q1) || !isVec4(c)) return null;
  const s0 = quatStep(q0, c), s1 = quatStep(q1, c);
  if (!isVec4(s0) || !isVec4(s1)) return Infinity;
  let m = 0, sc = 1;
  for (let i = 0; i < 4; i++) {
    m = Math.max(m, Math.abs(s0[i] - q1[i]), Math.abs(s1[i] - q0[i]));
    sc = Math.max(sc, Math.abs(q0[i]), Math.abs(q1[i]), Math.abs(c[i]));
  }
  return m / sc;
}

function cross3(u, v) {
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
}
function norm3(u) { return Math.hypot(u[0], u[1], u[2]); }

/* Coplanarity of the computed orbit: every computed q_k (k >= 1) is real
 * plus a multiple of Im(c) whenever Re(q_0) = 0, and otherwise the imaginary
 * parts of q_0, c, and all computed q_k lie in one plane of the imaginary
 * R^3 up to relative tolerance COPLANAR_TOL. Returns { coplanar, normal }
 * where normal (unit, imaginary R^3) is perpendicular to that plane, or
 * null when the plane is not unique. */
function orbitCoplanarity(points, c) {
  const ims = points.map((q) => [q[1], q[2], q[3]]);
  const scale = Math.max(norm3(ims[0]), norm3([c[1], c[2], c[3]]), 1e-300);
  let n = null;
  if (points[0][0] === 0) {
    // After a pure-imaginary start every later point is in span{1, Im(c)}.
    const b = [c[1], c[2], c[3]];
    const nb = norm3(b);
    for (let k = 1; k < points.length; k++) {
      const v = ims[k];
      const cr = nb > 0 ? norm3(cross3(v, b)) / nb : norm3(v);
      if (cr > COPLANAR_TOL * Math.max(norm3(v), scale)) return { coplanar: false, normal: null };
    }
    return { coplanar: true, normal: null, pureImaginaryStart: true };
  }
  const cands = [ims[0], [c[1], c[2], c[3]]];
  outer:
  for (let i = 0; i < cands.length; i++) {
    for (let j = i + 1; j < cands.length + ims.length; j++) {
      const u = cands[i];
      const v = j < cands.length ? cands[j] : ims[j - cands.length];
      const cr = cross3(u, v);
      if (norm3(cr) > 1e-6 * Math.max(norm3(u) * norm3(v), 1e-300)) { n = cr; break outer; }
    }
  }
  if (!n) return { coplanar: true, normal: null }; // all imaginary parts parallel: any normal plane works? not unique
  const nn = norm3(n);
  n = [n[0] / nn, n[1] / nn, n[2] / nn];
  const all = ims.concat([[c[1], c[2], c[3]]]);
  for (const v of all) {
    const d = Math.abs(v[0] * n[0] + v[1] * n[1] + v[2] * n[2]);
    if (d > COPLANAR_TOL * Math.max(norm3(v), 1e-300)) return { coplanar: false, normal: n };
  }
  return { coplanar: true, normal: n };
}

/* Stepwise SVD computation.
 * opts.path: "free" (default, free-running Float64 orbit) or "constrained"
 *   (alternate the two known cycle points opts.q1, q0, ...; the pair must
 *   satisfy q0^2 + c = q1 and q1^2 + c = q0 within CYCLE_RESIDUAL_TOLERANCE).
 * opts.bailoutRadius: if set, stop when |q| exceeds it (default: none). */
export function computeSvdLyapunovStepwise(q0, c, steps, opts) {
  const o = opts || {};
  const n = Number(steps);
  const base = {
    methodId: SVD_LYAP_METHOD_ID,
    methodVersion: SVD_LYAP_METHOD_VERSION,
    baselineMethodId: BASELINE_METHOD_ID,
    baselineMethodVersion: BASELINE_METHOD_VERSION,
    baselineImplementationVersion: BASELINE_IMPLEMENTATION_VERSION,
    investigationId: INVESTIGATION_ID,
    investigationMethodVersion: INVESTIGATION_METHOD_VERSION,
  };
  if (!isVec4(q0) || !isVec4(c)) return Object.assign({ status: "INVALID_INPUT", orbitStatus: "INVALID_INPUT" }, base);
  if (!Number.isInteger(n) || n < 0 || n > MAX_STEPS) return Object.assign({ status: "INVALID_STEPS", orbitStatus: "INVALID_STEPS" }, base);
  if (o.path !== undefined && o.path !== "free" && o.path !== "constrained") return Object.assign({ status: "INVALID_INPUT", orbitStatus: "INVALID_INPUT" }, base);
  const path = o.path === "constrained" ? "constrained" : "free";
  let cycleResidual = null;
  if (path === "constrained") {
    if (!isVec4(o.q1)) return Object.assign({ status: "INVALID_INPUT", orbitStatus: "INVALID_INPUT" }, base);
    cycleResidual = twoCycleResidual(q0, o.q1, c);
    if (!(cycleResidual <= CYCLE_RESIDUAL_TOLERANCE)) {
      return Object.assign({
        status: "INVALID_CYCLE",
        orbitStatus: "INVALID_CYCLE",
        path: "constrained candidate (rejected: not a two-cycle)",
        cycleResidual,
        q0: q0.slice(), q1: o.q1.slice(), c: c.slice(),
        requestedSteps: n,
        steps: 0,
        boundHolds: false,
      }, base);
    }
  }
  const bail = typeof o.bailoutRadius === "number" ? o.bailoutRadius : Infinity;

  // Committed state (consistent prefix).
  let q = q0.slice();
  let M = identity4();
  const accScale = { s: 0, c: 0 };
  const accD = { s: 0, c: 0 };
  const accE = { s: 0, c: 0 };
  let dZero = false, eZero = false, jZero = false;
  let structuralRank2 = false; // some factor with Re(q_k) = 0 and q_k != 0
  let zeroFactor = false;      // some factor with q_k = 0
  let completed = 0;
  let escaped = false;
  let maxRadius = Math.hypot(q[0], q[1], q[2], q[3]);
  const points = [q0.slice()];

  for (let k = 0; k < n; k++) {
    const nq = Math.hypot(q[0], q[1], q[2], q[3]);
    if (nq > bail) { escaped = true; break; }
    // Candidate values; nothing is committed until every check passes.
    const L = quatSqJacobian4x4(q);
    const Mcand = matMul4(L, M);
    if (!isMat4(Mcand)) break;
    const f = maxAbsMat(Mcand);
    let Mnext, scaleAdd = 0, jZeroNext = jZero;
    if (f === 0) { Mnext = Mcand; jZeroNext = true; }
    else {
      const fs = splitPow2(f);
      Mnext = Mcand.map((row) => row.map((x) => {
        if (x === 0) return 0;
        const t = splitPow2(x);
        return (t.m / fs.m) * pow2(t.e - fs.e);
      }));
      scaleAdd = Math.log(f);
      if (!Number.isFinite(scaleAdd)) break;
    }
    if (!isMat4(Mnext)) break;
    const ld = logOrNegInf(2 * nq);
    const le = logOrNegInf(2 * Math.abs(q[0]));
    const qnext = path === "constrained" ? (k % 2 === 0 ? o.q1 : q0).slice() : quatStep(q, c);
    const nextFinite = isVec4(qnext);
    // Commit atomically.
    M = Mnext;
    jZero = jZeroNext;
    if (scaleAdd !== 0) kahanAdd(accScale, scaleAdd);
    if (ld === Number.NEGATIVE_INFINITY) dZero = true; else kahanAdd(accD, ld);
    if (le === Number.NEGATIVE_INFINITY) eZero = true; else kahanAdd(accE, le);
    if (q[0] === 0 && q[1] === 0 && q[2] === 0 && q[3] === 0) zeroFactor = true;
    else if (q[0] === 0) structuralRank2 = true;
    completed = k + 1;
    if (!nextFinite) break; // the product through this step is valid; the next orbit point is not
    q = qnext;
    points.push(q.slice());
    maxRadius = Math.max(maxRadius, Math.hypot(q[0], q[1], q[2], q[3]));
  }

  const orbitStatus = completed === n ? "OK" : (escaped ? "ESCAPED" : "INCOMPLETE");
  const logScale = accScale.s;
  const svd = svd4x4(M);
  const svdStatus = svd.status;
  const m = completed;
  const ld = dZero ? Number.NEGATIVE_INFINITY : accD.s;
  const le = eZero ? Number.NEGATIVE_INFINITY : accE.s;

  // Direct log singular values of J_n = 2^logScale-in-natural-log * M.
  const LN2 = Math.LN2;
  const directLog = svd.log2SingularValues
    ? svd.log2SingularValues.map((l) => (jZero || l === null ? Number.NEGATIVE_INFINITY : logScale + l * LN2))
    : [NaN, NaN, NaN, NaN];
  const directSv = svd.singularValues;

  // Structural analysis.
  const cop = orbitCoplanarity(points.slice(0, m + (points.length > m ? 1 : 0)), c);
  const coplanar = cop.coplanar;
  const logSigma = directLog.slice();
  const sigmaSource = ["direct SVD", "direct SVD", "direct SVD", "direct SVD"];
  const resolution = ["resolved", "resolved", "resolved", "resolved"];
  const logS1 = directLog[0];
  const resFloor = Number.isFinite(logS1) ? logS1 - DIRECT_BITS * LN2 : Number.NEGATIVE_INFINITY;
  const belowResolution = (i) => !(directLog[i] > resFloor);
  if (svdStatus === "OK" && m > 0) {
    if (zeroFactor || jZero) {
      for (let i = 0; i < 4; i++) { logSigma[i] = Number.NEGATIVE_INFINITY; sigmaSource[i] = "structural zero (zero factor)"; }
    } else if (structuralRank2 && coplanar) {
      for (let i = 2; i < 4; i++) {
        if (belowResolution(i) || directSv[i] === 0) { logSigma[i] = Number.NEGATIVE_INFINITY; sigmaSource[i] = "structural zero (rank-2 factor, Re(q_k) = 0)"; }
      }
    }
    if (!(zeroFactor || jZero) && coplanar && belowResolution(3)) {
      logSigma[3] = le;
      sigmaSource[3] = le === Number.NEGATIVE_INFINITY ? "structural zero (e_n = 0)" : "invariant sigma_4 = e_n (direct value below Float64 resolution)";
    }
  }
  // A single factor is resolved directly by the scale-safe SVD, so the
  // product-resolution gate applies only to products of two or more factors.
  for (let i = 1; i < 4; i++) {
    if (sigmaSource[i] === "direct SVD" && svdStatus === "OK" && m > 1 && belowResolution(i) && logSigma[i] !== Number.NEGATIVE_INFINITY) {
      resolution[i] = "unresolved (below Float64 resolution of the product)";
      logSigma[i] = NaN; // published as null
    }
  }
  if (svdStatus !== "OK") for (let i = 0; i < 4; i++) resolution[i] = "unresolved (SVD did not converge)";

  const logSigma1 = logSigma[0];
  const maxStretchStatus = svdStatus !== "OK" ? "UNRESOLVED" : (Number.isFinite(logSigma1) || logSigma1 === Number.NEGATIVE_INFINITY ? "OK" : "UNRESOLVED");
  const logLower = (2 * ld + le) / 3; // log (d_n^2 e_n)^(1/3); -Inf when e_n = 0 or d_n = 0

  const lambdaV14 = m > 0 ? ld / m : null;          // (1/n) log d_n, frozen scalar surrogate
  const lambdaSvd = m > 0 ? logSigma1 / m : null;   // (1/n) log ||J_n||_2
  const spectrum = m > 0 ? logSigma.map((x) => x / m) : null;
  const gap = lambdaV14 !== null && lambdaSvd !== null ? lambdaV14 - lambdaSvd : null;

  // Bound checks in log space with relative tolerance.
  const tolLog = Math.log(1 + BOUND_TOLERANCE);
  let upperHolds = jZero || dZero ? (jZero === dZero || dZero) : logSigma1 <= ld + tolLog;
  let lowerHolds = logLower === Number.NEGATIVE_INFINITY ? true : logLower <= logSigma1 + tolLog;
  if (svdStatus !== "OK" || !Number.isFinite(logSigma1) && logSigma1 !== Number.NEGATIVE_INFINITY) { upperHolds = false; lowerHolds = false; }
  const ratioRn = ld !== Number.NEGATIVE_INFINITY && Number.isFinite(logSigma1) ? Math.exp(ld - logSigma1) : null;
  const lowerRatio = logLower !== Number.NEGATIVE_INFINITY && Number.isFinite(logSigma1) ? Math.exp(logSigma1 - logLower) : null;

  // sigma_4 versus e_n consistency (exact model: equal on coplanar orbits).
  let sigma4Consistency = null;
  if (m > 0 && svdStatus === "OK") {
    const l4 = logSigma[3];
    if (Number.isNaN(l4)) sigma4Consistency = "unresolved";
    else if (l4 === Number.NEGATIVE_INFINITY && le === Number.NEGATIVE_INFINITY) sigma4Consistency = "consistent (both zero)";
    else if (Number.isFinite(l4) && Number.isFinite(le)) sigma4Consistency = Math.abs(l4 - le) <= 1e-9 * Math.max(1, Math.abs(le)) ? "consistent" : "inconsistent";
    else sigma4Consistency = "inconsistent";
  }

  let status = orbitStatus;
  if (orbitStatus === "OK" && svdStatus !== "OK") status = "SVD_UNRESOLVED";
  if (orbitStatus === "OK" && svdStatus === "OK" && maxStretchStatus !== "OK") status = "UNRESOLVED";

  const svOut = logSigma.map((x, i) => (Number.isNaN(x) ? null : expOrNull(x)));
  return Object.assign({
    status,
    orbitStatus,
    svdStatus,
    maxStretchStatus,
    exponentResolution: resolution,
    path: path === "constrained" ? "constrained exact-cycle Float64" : "free-running Float64 orbit",
    cycleResidual,
    q0: q0.slice(),
    c: c.slice(),
    requestedSteps: n,
    steps: m,
    escaped,
    maxRadius,
    coplanar,
    structuralRank2,
    logScale,
    logSingularValues: logSigma.map((x) => (Number.isNaN(x) ? null : finiteOrNull(x))),
    singularValues: svOut,
    sigmaSource,
    directSingularValues: directSv,
    sigmaMax: Number.isNaN(logSigma1) ? null : expOrNull(logSigma1),
    logSigmaMax: Number.isNaN(logSigma1) ? null : finiteOrNull(logSigma1),
    sigma4Consistency,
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
    completeAtRequestedDepth: status === "OK" && m === n,
    // Never true unless the SVD converged (upperHolds / lowerHolds are
    // forced false above when svdStatus is not OK).
    boundHolds: !!upperHolds && !!lowerHolds,
    prefixBoundHolds: m > 0 && svdStatus === "OK" && !!upperHolds && !!lowerHolds,
    lambdaV14: finiteOrNull(lambdaV14),
    lambdaSvd: finiteOrNull(lambdaSvd),
    spectrum: spectrum ? spectrum.map((x) => (Number.isNaN(x) ? null : finiteOrNull(x))) : null,
    gap: finiteOrNull(gap),
  }, base);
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
  if (p.baselineCheck && typeof p.baselineCheck === "function" && svd.orbitStatus === "OK" && opts.path !== "constrained") {
    const r = p.baselineCheck(p.q0, p.c, steps);
    if (r && r.status === "OK") {
      // H01: keep the frozen instrument's own finite-difference verification.
      baseline = {
        status: r.status,
        sigmaMax: r.sigmaMax,
        scalarOverestRatio: r.scalarOverestRatio,
        scalarBoundHolds: r.scalarBoundHolds,
        verified: r.verified === true,
        maxErr: r.maxErr,
      };
    } else {
      baseline = { status: r ? r.status : "UNRESOLVED", verified: false, maxErr: r && r.maxErr !== undefined ? r.maxErr : null };
    }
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
      status: wr.status,
      ratioRn: wr.ratioRn,
      lowerRatio: wr.lowerRatio,
      boundHolds: wr.boundHolds,
      strict: wr.status === "OK" && wr.ratioRn !== null && wr.ratioRn > 1 + WITNESS_TOLERANCE,
    };
  }
  return {
    methodId: SVD_LYAP_METHOD_ID,
    methodVersion: SVD_LYAP_METHOD_VERSION,
    baselineMethodId: BASELINE_METHOD_ID,
    baselineMethodVersion: BASELINE_METHOD_VERSION,
    baselineImplementationVersion: BASELINE_IMPLEMENTATION_VERSION,
    investigationId: INVESTIGATION_ID,
    investigationMethodVersion: INVESTIGATION_METHOD_VERSION,
    findingId: FINDING_ID,
    evidenceClassification: EVIDENCE_CLASSIFICATION,
    svd,
    frozenBaselineInstrument: baseline,
    boundHolds: !!svd.boundHolds,
    witness,
    witnessVerified: witness ? !!(witness.strict && witness.boundHolds) : null,
  };
}
