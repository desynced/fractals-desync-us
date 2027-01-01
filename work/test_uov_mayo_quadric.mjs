/* Node math unit test for Entry 14 UOV / MAYO quadric trapdoor.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import {
  CENTRAL, twistMatrix, mat4Inverse, mat4Vec, mat4Mul, mat4Identity,
  evalCentral, evalPublic, evalWhippedCentral, secretOilOilNorm,
  publicOilOilNorm, oilResidual, linearityDefect, linearOilSystem,
  solveOil2, oilPreservingMix, mayoOilDim, schematicOilWidth, oilDimInteger,
} from "../site/fractals/multivariate-quadric-trapdoor/math.js";

let fail = 0;
function check(cond, msg) {
  if (!cond) {
    console.log("FAIL", msg);
    fail += 1;
  } else {
    console.log("ok  ", msg);
  }
}

function rng(seed) {
  let s = (seed >>> 0) || 1;
  return function next() {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s >>> 8) / 16777216;
  };
}

check(secretOilOilNorm() === 0, "secret M_OO Frobenius norm is exact 0");

for (let i = 0; i < CENTRAL.length; i++) {
  const A = CENTRAL[i].A;
  const oo = [A[10], A[11], A[14], A[15]];
  check(oo.every((v) => v === 0), "central form " + i + " Oil-Oil block is 0");
  check(CENTRAL[i].b[2] === 0 && CENTRAL[i].b[3] === 0, "central form " + i + " has no linear Oil terms");
  check(CENTRAL[i].c === 0, "central form " + i + " constant is 0");
}

const r = rng(14);
const oilSamples = [];
for (let k = 0; k < 24; k++) {
  oilSamples.push([0, 0, r() * 2.4 - 1.2, r() * 2.4 - 1.2]);
}

let oilVanish = true;
for (const o of oilSamples) {
  const f = evalCentral(o);
  if (Math.hypot(f[0], f[1], f[2]) > 1e-14) oilVanish = false;
}
check(oilVanish, "F_i(o) = 0 on sampled Oil vectors in the secret basis");

const twists = [0, 0.35, 0.85, 1.25];
for (const th of twists) {
  const T = twistMatrix(th);
  const Tinv = mat4Inverse(T);
  check(!!Tinv, "T invertible theta=" + th);
  const I = mat4Mul(T, Tinv);
  const Id = mat4Identity();
  let idErr = 0;
  for (let i = 0; i < 16; i++) idErr = Math.max(idErr, Math.abs(I[i] - Id[i]));
  check(idErr < 1e-12, "T Tinv = I theta=" + th + " err=" + idErr);

  const resid = oilResidual(th, 0, oilSamples);
  check(resid < 1e-12, "P(Tinv o) residual ~ 0 theta=" + th + " resid=" + resid);

  const pub = publicOilOilNorm(th, 0);
  if (th === 0) {
    check(pub < 1e-14, "public M_OO is 0 at twist 0");
  } else {
    check(pub > 1e-4, "public M_OO nonzero under twist theta=" + th + " n=" + pub);
  }
}

const vinSamples = [[0.2, -0.4], [0.7, 0.15], [-0.55, 0.33], [0, 0]];
for (const v of vinSamples) {
  const d0 = linearityDefect(v[0], v[1], 0);
  check(d0 < 1e-12, "F(v, o) linear in o at whip 0 v=" + v.join(",") + " d=" + d0);
  const d1 = linearityDefect(v[0], v[1], 0.65);
  check(d1 < 1e-12, "whipped F(v, o) linear in o v=" + v.join(",") + " d=" + d1);
}

const sys = linearOilSystem(0.25, -0.40, 0);
const sol = solveOil2(sys);
check(sys.L.length === 3 && sys.L[0].length === 2, "linear Oil system is 3x2");
check(sol.nonsingular === true, "Oil square system is nonsingular");
check(sol.ok === (sol.residual <= 1e-9), "Oil solve ok only when the full residual is within tolerance resid=" + sol.residual);
check(Number.isFinite(sol.residual), "Oil solve residual is finite");
let recon = 0;
for (let i = 0; i < sys.L.length; i++) {
  const r = sys.L[i][0] * sol.o[0] + sys.L[i][1] * sol.o[1] - sys.rhs[i];
  recon += r * r;
}
recon = Math.sqrt(recon);
check(Math.abs(recon - sol.residual) < 1e-12, "Oil residual matches independent recomputation err=" + Math.abs(recon - sol.residual));
check(sol.squareResidual < 1e-12, "Square 2x2 residual is solved exactly resid=" + sol.squareResidual);

for (const whip of [0.25, 0.7, 1.0]) {
  const M = oilPreservingMix(whip);
  const o = [0, 0, 0.8, -0.3];
  const Mo = mat4Vec(M, o);
  check(Math.abs(Mo[0]) < 1e-14 && Math.abs(Mo[1]) < 1e-14, "MAYO mix preserves Oil whip=" + whip);
  const resid = oilResidual(0.9, whip, oilSamples);
  check(resid < 1e-11, "MAYO whip preserves P(Tinv o)=0 whip=" + whip + " resid=" + resid);
  check(mayoOilDim(whip) < 2, "MAYO whip shrinks schematic Oil width whip=" + whip);
  check(schematicOilWidth(whip) === mayoOilDim(whip), "schematicOilWidth aliases mayoOilDim whip=" + whip);
  check(oilDimInteger() === 2, "true hidden Oil dimension stays integer 2 whip=" + whip);
}

let whipVanish = true;
for (const o of oilSamples) {
  const f = evalWhippedCentral(o, 0.8);
  if (Math.hypot(f[0], f[1], f[2]) > 1e-12) whipVanish = false;
}
check(whipVanish, "whipped central map still vanishes on Oil");
check(mayoOilDim(0.5) === 1.5, "schematic Oil width can be 1.5");
check(oilDimInteger() === 2, "algebraic Oil dimension remains integer 2");


// Independent reference for the MAYO whip, written from the definition
// F*_i(u) = F_i(u) + w * polar_i(u, M u) + w^2 * F_i(M u), with the polar form
// taken from the symmetric matrix: polar(u, v) = 2 u^T A v + b . v.
// Points are off the Oil subspace, so a flipped whip sign changes the value.
{
  const REF = [
    { A: [[0.92, 0.18, 0.58, 0.08], [0.18, -0.64, -0.12, 0.36], [0.58, -0.12, 0, 0], [0.08, 0.36, 0, 0]], b: [0.10, -0.06, 0, 0] },
    { A: [[0.22, 0.48, 0.10, 0.62], [0.48, 0.30, -0.54, 0.14], [0.10, -0.54, 0, 0], [0.62, 0.14, 0, 0]], b: [-0.08, 0.12, 0, 0] },
    { A: [[0.40, -0.16, -0.44, 0.20], [-0.16, 0.18, 0.28, 0.50], [-0.44, 0.28, 0, 0], [0.20, 0.50, 0, 0]], b: [0.04, 0.05, 0, 0] },
  ];
  const q = (f, x) => {
    let s = 0;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) s += x[i] * f.A[i][j] * x[j];
    for (let i = 0; i < 4; i++) s += f.b[i] * x[i];
    return s;
  };
  const polar = (f, u, v) => {
    let s = 0;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) s += 2 * u[i] * f.A[i][j] * v[j];
    return s;
  };
  const mix = (w, u) => {
    const a = w * 0.5 * Math.PI, c = Math.cos(a), s = Math.sin(a);
    return [u[0], u[1], c * u[2] + s * u[3], -s * u[2] + c * u[3]];
  };
  const refWhip = (u, w) => REF.map((f) => {
    if (Math.abs(w) < 1e-15) return q(f, u);
    const mu = mix(w, u);
    return q(f, u) + w * polar(f, u, mu) + w * w * q(f, mu);
  });
  const givens = (T, i, j, t) => {
    const c = Math.cos(t), s = Math.sin(t);
    T[i * 4 + i] = c; T[j * 4 + j] = c; T[j * 4 + i] = s; T[i * 4 + j] = -s;
  };
  const mul = (A, B) => {
    const C = new Array(16).fill(0);
    // Column-major storage, as the module stores its 4x4 matrices.
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) C[c * 4 + r] += A[k * 4 + r] * B[c * 4 + k];
    return C;
  };
  const refTwist = (t) => {
    let T = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    for (const [i, j, a] of [[0, 2, t], [1, 3, 0.72 * t], [0, 3, 0.38 * t], [1, 2, 0.27 * t]]) {
      const g = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
      givens(g, i, j, a);
      T = mul(g, T);
    }
    return T;
  };
  const mv = (T, x) => [0, 1, 2, 3].map((r) => T[r] * x[0] + T[4 + r] * x[1] + T[8 + r] * x[2] + T[12 + r] * x[3]);
  const next = rng(1407);
  let worst = 0, worstPub = 0, n = 0;
  for (const w of [0.15, 0.35, 0.5, 0.8, 1.0]) {
    for (let s = 0; s < 12; s++) {
      const u = [next() * 2 - 1, next() * 2 - 1, next() * 2 - 1, next() * 2 - 1];
      if (Math.hypot(u[0], u[1]) < 0.2) u[0] += 0.5;
      const got = evalWhippedCentral(u, w);
      const want = refWhip(u, w);
      for (let i = 0; i < 3; i++) worst = Math.max(worst, Math.abs(got[i] - want[i]));
      const theta = next() * 1.2;
      const pub = evalPublic(u, theta, w);
      const wantPub = refWhip(mv(refTwist(theta), u), w);
      for (let i = 0; i < 3; i++) worstPub = Math.max(worstPub, Math.abs(pub[i] - wantPub[i]));
      n++;
    }
  }
  check(worst < 1e-12, "whipped central map matches independent reference off Oil, whip > 0 (max diff " + worst.toExponential(2) + ", " + n + " points)");
  check(worstPub < 1e-12, "public map matches independent whipped reference off Oil, whip > 0 (max diff " + worstPub.toExponential(2) + ")");
  // The reference itself separates the sign: flipping the polar term moves the value.
  const u0 = [0.7, -0.4, 0.3, 0.9];
  const flipped = REF.map((f) => { const mu = mix(0.6, u0); return q(f, u0) - 0.6 * polar(f, u0, mu) + 0.36 * q(f, mu); });
  const base = refWhip(u0, 0.6);
  check(Math.max(...flipped.map((v, i) => Math.abs(v - base[i]))) > 1e-3, "reference distinguishes a flipped whip polar sign");
}

if (fail) {
  console.log("FAILED", fail);
  process.exit(1);
}
console.log("all checks passed");
