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
check(sol.ok === true, "Oil solve succeeded");
check(Number.isFinite(sol.residual), "Oil solve residual is finite");
let recon = 0;
for (let i = 0; i < sys.L.length; i++) {
  const r = sys.L[i][0] * sol.o[0] + sys.L[i][1] * sol.o[1] - sys.rhs[i];
  recon += r * r;
}
recon = Math.sqrt(recon);
check(Math.abs(recon - sol.residual) < 1e-12, "Oil residual matches independent recomputation err=" + Math.abs(recon - sol.residual));
check(sol.residual < 0.04, "Oil solve residual stays inside the verified 3x2 bound resid=" + sol.residual);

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

if (fail) {
  console.log("FAILED", fail);
  process.exit(1);
}
console.log("all checks passed");
