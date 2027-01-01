/* Real-valued UOV / MAYO isotropic Oil subspace trapdoor (Entry 14).
 * 4D affine slice: vinegar (v1, v2), oil (o1, o2). Three central quadratic
 * forms F_i with M_OO = 0, no linear Oil terms, and zero constant, so the
 * Oil subspace O (v = 0) is totally isotropic: F_i(o) = 0 for all o in O.
 * Public map P(x) = F(T x). Production UOV / MAYO signing lives over F_q
 * in large dimension; this module is an R^4 demonstration of the same
 * vanishing Oil-Oil block.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

export const NVAR = 4;
export const NV = 2;
export const NO = 2;
export const NEQ = 3;

function zeros(n) {
  return new Array(n).fill(0);
}

function clone(a) {
  return a.slice();
}

export function mat4Identity() {
  return [
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ];
}

export function mat4Mul(a, b) {
  const o = zeros(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] =
        a[0 * 4 + r] * b[c * 4 + 0] +
        a[1 * 4 + r] * b[c * 4 + 1] +
        a[2 * 4 + r] * b[c * 4 + 2] +
        a[3 * 4 + r] * b[c * 4 + 3];
    }
  }
  return o;
}

export function mat4Transpose(a) {
  const o = zeros(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r * 4 + c];
  }
  return o;
}

export function mat4Vec(a, x) {
  return [
    a[0] * x[0] + a[4] * x[1] + a[8] * x[2] + a[12] * x[3],
    a[1] * x[0] + a[5] * x[1] + a[9] * x[2] + a[13] * x[3],
    a[2] * x[0] + a[6] * x[1] + a[10] * x[2] + a[14] * x[3],
    a[3] * x[0] + a[7] * x[1] + a[11] * x[2] + a[15] * x[3],
  ];
}

export function mat4Inverse(m) {
  const a = m.slice();
  const inv = mat4Identity();
  for (let i = 0; i < 4; i++) {
    let piv = i;
    let best = Math.abs(a[i * 4 + i]);
    for (let r = i + 1; r < 4; r++) {
      const v = Math.abs(a[i * 4 + r]);
      if (v > best) { best = v; piv = r; }
    }
    if (best < 1e-14) return null;
    if (piv !== i) {
      for (let c = 0; c < 4; c++) {
        let t = a[c * 4 + i]; a[c * 4 + i] = a[c * 4 + piv]; a[c * 4 + piv] = t;
        t = inv[c * 4 + i]; inv[c * 4 + i] = inv[c * 4 + piv]; inv[c * 4 + piv] = t;
      }
    }
    const diag = a[i * 4 + i];
    for (let c = 0; c < 4; c++) {
      a[c * 4 + i] /= diag;
      inv[c * 4 + i] /= diag;
    }
    for (let r = 0; r < 4; r++) {
      if (r === i) continue;
      const f = a[i * 4 + r];
      for (let c = 0; c < 4; c++) {
        a[c * 4 + r] -= f * a[c * 4 + i];
        inv[c * 4 + r] -= f * inv[c * 4 + i];
      }
    }
  }
  return inv;
}

function givens(i, j, theta) {
  const g = mat4Identity();
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  g[i * 4 + i] = c;
  g[j * 4 + j] = c;
  g[j * 4 + i] = s;
  g[i * 4 + j] = -s;
  return g;
}

/* Secret twist T: identity at theta = 0, mixes Oil into Vinegar as theta grows.
 * Convention: u = T x, P(x) = F(T x). */
export function twistMatrix(theta) {
  const t = Number(theta) || 0;
  let T = mat4Identity();
  T = mat4Mul(givens(0, 2, t), T);
  T = mat4Mul(givens(1, 3, 0.72 * t), T);
  T = mat4Mul(givens(0, 3, 0.38 * t), T);
  T = mat4Mul(givens(1, 2, 0.27 * t), T);
  return T;
}

/* Central UOV forms. Symmetric 4x4 A, linear b, constant 0.
 * Index order: v1, v2, o1, o2. Oil-Oil 2x2 block is identically 0. */
export const CENTRAL = [
  {
    A: [
      0.92, 0.18, 0.58, 0.08,
      0.18, -0.64, -0.12, 0.36,
      0.58, -0.12, 0.00, 0.00,
      0.08, 0.36, 0.00, 0.00,
    ],
    b: [0.10, -0.06, 0.00, 0.00],
    c: 0,
  },
  {
    A: [
      0.22, 0.48, 0.10, 0.62,
      0.48, 0.30, -0.54, 0.14,
      0.10, -0.54, 0.00, 0.00,
      0.62, 0.14, 0.00, 0.00,
    ],
    b: [-0.08, 0.12, 0.00, 0.00],
    c: 0,
  },
  {
    A: [
      0.40, -0.16, -0.44, 0.20,
      -0.16, 0.18, 0.28, 0.50,
      -0.44, 0.28, 0.00, 0.00,
      0.20, 0.50, 0.00, 0.00,
    ],
    b: [0.04, 0.05, 0.00, 0.00],
    c: 0,
  },
];

export function evalForm(form, u) {
  const A = form.A;
  const Au = mat4Vec(A, u);
  return u[0] * Au[0] + u[1] * Au[1] + u[2] * Au[2] + u[3] * Au[3]
    + form.b[0] * u[0] + form.b[1] * u[1] + form.b[2] * u[2] + form.b[3] * u[3]
    + form.c;
}

export function evalCentral(u) {
  return CENTRAL.map((f) => evalForm(f, u));
}

export function oilPreservingMix(whip) {
  const w = Number(whip) || 0;
  const ang = w * 0.5 * Math.PI;
  const M = mat4Identity();
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  M[2 * 4 + 2] = c;
  M[3 * 4 + 3] = c;
  M[3 * 4 + 2] = s;
  M[2 * 4 + 3] = -s;
  return M;
}

export function polarForm(form, u, w) {
  const upw = [u[0] + w[0], u[1] + w[1], u[2] + w[2], u[3] + w[3]];
  return evalForm(form, upw) - evalForm(form, u) - evalForm(form, w) + form.c;
}

/* MAYO whip: k = 2 copies packed by an Oil-preserving mix M.
 * F*_i(u) = F_i(u) + whip * polar_i(u, M u) + whip^2 F_i(M u).
 * Oil vanishing is preserved because M maps O to O. */
export function evalWhippedCentral(u, whip) {
  const w = Number(whip) || 0;
  if (Math.abs(w) < 1e-15) return evalCentral(u);
  const M = oilPreservingMix(w);
  const Mu = mat4Vec(M, u);
  return CENTRAL.map((f) => {
    const fu = evalForm(f, u);
    const fm = evalForm(f, Mu);
    const pol = polarForm(f, u, Mu);
    return fu + w * pol + w * w * fm;
  });
}

export function publicForms(theta, whip) {
  const T = twistMatrix(theta);
  const Tt = mat4Transpose(T);
  const w = Number(whip) || 0;
  const M = oilPreservingMix(w);
  return CENTRAL.map((f) => {
    // Build whipped secret quadratic, then conjugate by T.
    // For whip = 0 this is exact. For whip > 0 we evaluate P by whipping
    // after applying T, which matches evalPublic.
    const Ap = mat4Mul(Tt, mat4Mul(f.A, T));
    const bp = mat4Vec(Tt, f.b);
    return { A: Ap, b: bp, c: f.c, T, M, whip: w };
  });
}

export function evalPublic(x, theta, whip) {
  const T = twistMatrix(theta);
  const u = mat4Vec(T, x);
  return evalWhippedCentral(u, whip);
}

export function oilOilBlockNorm(forms) {
  let s = 0;
  for (let i = 0; i < forms.length; i++) {
    const A = forms[i].A;
    const oo = [A[2 * 4 + 2], A[3 * 4 + 2], A[2 * 4 + 3], A[3 * 4 + 3]];
    s += oo[0] * oo[0] + oo[1] * oo[1] + oo[2] * oo[2] + oo[3] * oo[3];
  }
  return Math.sqrt(s);
}

export function secretOilOilNorm() {
  return oilOilBlockNorm(CENTRAL);
}

export function publicOilOilNorm(theta, whip) {
  const T = twistMatrix(theta);
  const Tt = mat4Transpose(T);
  const forms = CENTRAL.map((f) => ({ A: mat4Mul(Tt, mat4Mul(f.A, T)) }));
  let n = oilOilBlockNorm(forms);
  const w = Number(whip) || 0;
  if (Math.abs(w) > 1e-15) {
    // Whipped public Oil-Oil mixing: sample the quadratic Oil-Oil part.
    n = Math.max(n, publicOilOilSample(theta, whip));
  }
  return n;
}

function publicOilOilSample(theta, whip) {
  const samples = [
    [0, 0, 1, 0],
    [0, 0, 0, 1],
    [0, 0, 0.7, -0.4],
  ];
  let acc = 0;
  for (let i = 0; i < samples.length; i++) {
    const p = evalPublic(samples[i], theta, whip);
    acc += p[0] * p[0] + p[1] * p[1] + p[2] * p[2];
  }
  return Math.sqrt(acc);
}

export function oilResidual(theta, whip, samples) {
  const T = twistMatrix(theta);
  const Tinv = mat4Inverse(T);
  const pts = samples || [
    [0, 0, 1, 0],
    [0, 0, 0, 1],
    [0, 0, 0.6, -0.8],
    [0, 0, -1.1, 0.35],
    [0, 0, 0.25, 0.25],
  ];
  let worst = 0;
  for (let i = 0; i < pts.length; i++) {
    const o = pts[i];
    const x = mat4Vec(Tinv, o);
    const p = evalPublic(x, theta, whip);
    const r = Math.hypot(p[0], p[1], p[2]);
    if (r > worst) worst = r;
  }
  return worst;
}

export function embedSlice(p, slice) {
  return [p[0], slice, p[1], p[2]];
}

export function secretFromPublic(x, theta) {
  return mat4Vec(twistMatrix(theta), x);
}

export function publicFromSecret(u, theta) {
  const Tinv = mat4Inverse(twistMatrix(theta));
  return mat4Vec(Tinv, u);
}

/* Fix vinegar v = (v1, v2) and write F(v, o) as affine maps in oil.
 * Returns { L: 3x2, rhs: 3 } so L o = rhs solves F(v, o) = 0. */
export function linearOilSystem(v1, v2, whip) {
  const vOnly = [v1, v2, 0, 0];
  const e1 = [v1, v2, 1, 0];
  const e2 = [v1, v2, 0, 1];
  const f0 = evalWhippedCentral(vOnly, whip);
  const f1 = evalWhippedCentral(e1, whip);
  const f2 = evalWhippedCentral(e2, whip);
  const L = [];
  const rhs = [];
  for (let i = 0; i < NEQ; i++) {
    L.push([f1[i] - f0[i], f2[i] - f0[i]]);
    rhs.push(-f0[i]);
  }
  return { L, rhs, f0 };
}

export function linearityDefect(v1, v2, whip) {
  const oA = [0.37, -0.22];
  const oB = [-0.51, 0.44];
  const oS = [oA[0] + oB[0], oA[1] + oB[1]];
  const f = (o) => evalWhippedCentral([v1, v2, o[0], o[1]], whip);
  const fa = f(oA);
  const fb = f(oB);
  const fs = f(oS);
  const f0 = f([0, 0]);
  let worst = 0;
  for (let i = 0; i < NEQ; i++) {
    const d = Math.abs(fs[i] - fa[i] - fb[i] + f0[i]);
    if (d > worst) worst = d;
  }
  return worst;
}

// Square UOV oil solve. UOV fixes the vinegar variables and solves m equations
// in m oil variables. Here m = 2 oil variables, so the square system is the
// first two of the three rows. The third row is an extra equation: the
// candidate is a solution of the full system only when that row also holds.
// OIL_RESIDUAL_TOL is the absolute tolerance on the Euclidean residual of all
// three rows. ok is true only when the 2x2 system is nonsingular and that
// full residual is at most the tolerance.
export const OIL_RESIDUAL_TOL = 1e-9;

export function solveOil2(sys) {
  const a = sys.L[0][0], b = sys.L[0][1], c = sys.L[1][0], d = sys.L[1][1];
  const det = a * d - b * c;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) {
    return { ok: false, nonsingular: false, o: [0, 0], residual: Infinity, squareResidual: Infinity, det: det, tolerance: OIL_RESIDUAL_TOL };
  }
  const o1 = (sys.rhs[0] * d - b * sys.rhs[1]) / det;
  const o2 = (a * sys.rhs[1] - sys.rhs[0] * c) / det;
  let full = 0;
  let square = 0;
  for (let i = 0; i < NEQ; i++) {
    const r = sys.L[i][0] * o1 + sys.L[i][1] * o2 - sys.rhs[i];
    full += r * r;
    if (i < 2) square += r * r;
  }
  const residual = Math.sqrt(full);
  const ok = Number.isFinite(residual) && residual <= OIL_RESIDUAL_TOL;
  return { ok, nonsingular: true, o: [o1, o2], residual, squareResidual: Math.sqrt(square), det, tolerance: OIL_RESIDUAL_TOL };
}

export function mqRank(theta, whip) {
  // Rank of the Jacobian of P at a generic public point.
  const x = [0.31, -0.27, 0.44, 0.18];
  const eps = 1e-6;
  const J = [];
  const p0 = evalPublic(x, theta, whip);
  for (let k = 0; k < 4; k++) {
    const xp = x.slice();
    xp[k] += eps;
    const p1 = evalPublic(xp, theta, whip);
    J.push([
      (p1[0] - p0[0]) / eps,
      (p1[1] - p0[1]) / eps,
      (p1[2] - p0[2]) / eps,
    ]);
  }
  // Rank of 4x3 Jacobian via Gram determinant of columns.
  const cols = [0, 1, 2].map((j) => J.map((row) => row[j]));
  const gram = [
    [dot4(cols[0], cols[0]), dot4(cols[0], cols[1]), dot4(cols[0], cols[2])],
    [dot4(cols[1], cols[0]), dot4(cols[1], cols[1]), dot4(cols[1], cols[2])],
    [dot4(cols[2], cols[0]), dot4(cols[2], cols[1]), dot4(cols[2], cols[2])],
  ];
  const det =
    gram[0][0] * (gram[1][1] * gram[2][2] - gram[1][2] * gram[2][1]) -
    gram[0][1] * (gram[1][0] * gram[2][2] - gram[1][2] * gram[2][0]) +
    gram[0][2] * (gram[1][0] * gram[2][1] - gram[1][1] * gram[2][0]);
  let rank = 0;
  if (gram[0][0] > 1e-10) rank++;
  if (gram[1][1] > 1e-10) rank++;
  if (gram[2][2] > 1e-10) rank++;
  if (Math.abs(det) < 1e-8 && rank === 3) rank = 2;
  return { rank, det, degree: 2 };
}

function dot4(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
}

/* Schematic MAYO mix width 2 - w. This is a continuous readout, not an
 * algebraic subspace dimension: dim cannot be 1.5. */
export function mayoOilDim(whip) {
  const w = Math.min(1, Math.max(0, Number(whip) || 0));
  return 2 - w;
}

export function schematicOilWidth(whip) {
  return mayoOilDim(whip);
}

/* True integer dimension of the verified hidden Oil subspace. The whip is
 * Oil-preserving, so the isotropic Oil plane remains 2-dimensional. */
export function oilDimInteger() {
  return 2;
}

/* Hidden Oil subspace U = T^{-1}(Oil). Returns the Frobenius norm of the
 * transformed public restriction U^T M_pub U, which stays 0 under secret twist. */
export function hiddenOilBasis(theta) {
  const Tinv = mat4Inverse(twistMatrix(theta));
  if (!Tinv) return null;
  return {
    u1: mat4Vec(Tinv, [0, 0, 1, 0]),
    u2: mat4Vec(Tinv, [0, 0, 0, 1]),
  };
}

function quadPolarPublic(x, y, theta, whip) {
  const xy = [x[0] + y[0], x[1] + y[1], x[2] + y[2], x[3] + y[3]];
  const qxy = evalPublic(xy, theta, whip);
  const qx = evalPublic(x, theta, whip);
  const qy = evalPublic(y, theta, whip);
  const q0 = evalPublic([0, 0, 0, 0], theta, whip);
  return [
    0.5 * (qxy[0] - qx[0] - qy[0] + q0[0]),
    0.5 * (qxy[1] - qx[1] - qy[1] + q0[1]),
    0.5 * (qxy[2] - qx[2] - qy[2] + q0[2]),
  ];
}

export function hiddenOilRestrictionNorm(theta, whip) {
  const basis = hiddenOilBasis(theta);
  if (!basis) return Infinity;
  const pairs = [
    [basis.u1, basis.u1],
    [basis.u1, basis.u2],
    [basis.u2, basis.u1],
    [basis.u2, basis.u2],
  ];
  let s = 0;
  for (let i = 0; i < pairs.length; i++) {
    const b = quadPolarPublic(pairs[i][0], pairs[i][1], theta, whip);
    s += b[0] * b[0] + b[1] * b[1] + b[2] * b[2];
  }
  return Math.sqrt(s);
}

export function telemetry(theta, whip, vinegar) {
  const secretN = secretOilOilNorm();
  const publicN = publicOilOilNorm(theta, whip);
  const hiddenN = hiddenOilRestrictionNorm(theta, whip);
  const resid = oilResidual(theta, whip);
  const rk = mqRank(theta, whip);
  const vin = vinegar || [0, 0];
  const sys = linearOilSystem(vin[0], vin[1], whip);
  const sol = solveOil2(sys);
  return {
    secretMOO: secretN,
    publicMOO: publicN,
    hiddenMOO: hiddenN,
    oilResidual: resid,
    mqDegree: rk.degree,
    mqRank: rk.rank,
    oilDim: mayoOilDim(whip),
    schematicOilWidth: schematicOilWidth(whip),
    oilDimInteger: oilDimInteger(),
    linearResidual: sol.residual,
    linearSolvable: sol.ok,
    oilSolveNonsingular: sol.nonsingular,
    oilSolve: sol.o,
  };
}

export const LAB_BUILD = "v1.8.0 / ?v=78";

/* CPU-only CSV snapshot. Independent of WebGL frames and GPU readbacks. */
export function uovCsv(opts) {
  const o = opts || {};
  const twist = Number(o.twist) || 0;
  const whip = Number(o.whip) || 0;
  const vinegar = o.vinegar || [o.vAnchor || 0, o.vinegarSlice || 0];
  const tel = telemetry(twist, whip, vinegar);
  const ver = o.version || LAB_BUILD;
  const lines = [
    "# Entry 14 UOV / MAYO quadric trapdoor",
    "# public |M_OO| is the fixed-coordinate Oil-Oil block",
    "# ||U^T M_pub U|| is the transformed hidden Oil subspace restriction",
    "# U = S^{-1}(Oil); the hidden restriction stays 0 under secret twist",
    "# schematic Oil width is 2 - whip and is not an algebraic dimension",
    "# dim(O) is the integer dimension of the verified hidden Oil subspace",
    "# twist " + twist,
    "# whip " + whip,
    "# version " + ver,
    "twist,whip,M_OO_secret,M_OO_public,U_Mpub_U,P_oil,schematic_oil_width,dim_O",
    [twist, whip, tel.secretMOO, tel.publicMOO, tel.hiddenMOO, tel.oilResidual, tel.schematicOilWidth, tel.oilDimInteger].join(","),
  ];
  return lines.join("\n") + "\n";
}

export function formatSci(x) {
  const v = Number(x) || 0;
  if (v === 0) return "0.000e+0";
  return v.toExponential(3).replace("e+", "e+").replace("e-", "e-");
}
