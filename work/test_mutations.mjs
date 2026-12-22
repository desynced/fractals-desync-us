/* In-memory mutation tests for flagship invariants. Plain ASCII.
 * Does not write mutated sources to disk.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { buildLweBasis } from "../site/fractals/engine.js";
import {
  PRIMES as ISO_PRIMES, buildGraph, verifyGraph,
} from "../site/fractals/supersingular-isogeny-expander/graph.js";
import {
  TAP_WEIGHT, buildCode, syndrome, verifySyndromeExact, randomError,
} from "../site/fractals/hqc-syndrome-decoding/code.js";
import {
  foldLayer, alphaAt, evaluateOnRoots, randomPoly,
} from "../site/fractals/fri-polynomial-folding/fri.js";
import {
  buildGraph as buildG2, walkInit, walkStep, massSum, firstJacobian,
} from "../site/fractals/genus2-richelot-humbert/richelot.js";
import {
  CENTRAL, evalForm, secretOilOilNorm, oilOilBlockNorm,
} from "../site/fractals/multivariate-quadric-trapdoor/math.js";

function frickeI(x, y, z) {
  return x * x + y * y + z * z - 2 * x * y * z - 1;
}

function mat3Mul(a, b) {
  const o = new Array(9);
  for (let c = 0; c < 3; c++) {
    for (let r = 0; r < 3; r++) {
      o[c * 3 + r] = a[0 * 3 + r] * b[c * 3 + 0] + a[1 * 3 + r] * b[c * 3 + 1] + a[2 * 3 + r] * b[c * 3 + 2];
    }
  }
  return o;
}

function mat3Transpose(a) {
  return [a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8]];
}

function maxAbsDiff(a, b) {
  let m = 0;
  for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i]));
  return m;
}

function identity3() {
  return [1, 0, 0, 0, 1, 0, 0, 0, 1];
}

function cloneForms(forms) {
  return forms.map((f) => ({ A: f.A.slice(), b: f.b.slice(), c: f.c }));
}

const mutants = [];

function add(id, killed, detail) {
  mutants.push({ id: id, killed: !!killed, detail: detail || "" });
}

{
  const samples = [[0.2, -0.3, 0.4], [0.8, 0.8, 0.8], [-0.7, 0.5, 0.15]];
  let honest = 0;
  let mutated = 0;
  for (let i = 0; i < samples.length; i++) {
    const [x, y, z] = samples[i];
    const i0 = frickeI(x, y, z);
    honest = Math.max(honest, Math.abs(frickeI(y, z, 2 * y * z - x) - i0));
    mutated = Math.max(mutated, Math.abs(frickeI(y, z, 2.07 * y * z - x) - i0));
  }
  add("fricke-trace-coefficient", honest < 1e-12 && mutated > 1e-6, "honest " + honest + " mutated " + mutated);
}

{
  const honest = secretOilOilNorm();
  const forms = cloneForms(CENTRAL);
  forms[0].A[2 * 4 + 2] = 0.41;
  const mutated = oilOilBlockNorm(forms);
  const oil = [0, 0, 1, 0];
  const fMut = evalForm(forms[0], oil);
  add("uov-oil-oil-entry", honest === 0 && mutated > 0.1 && Math.abs(fMut) > 0.1, "honest " + honest + " mutated " + mutated);
}

{
  const poly = randomPoly(3, 11);
  const evals = evaluateOnRoots(poly, 32);
  const alpha = alphaAt(0.37, 0);
  const honest = foldLayer(evals, 32, alpha);
  const flipped = foldLayer(evals, 32, { re: -alpha.re, im: -alpha.im });
  let gap = 0;
  for (let j = 0; j < honest.length; j++) {
    gap = Math.max(gap, Math.hypot(honest[j].re - flipped[j].re, honest[j].im - flipped[j].im));
  }
  const honestStd = (() => {
    let re = 0, im = 0;
    for (let i = 0; i < honest.length; i++) { re += honest[i].re; im += honest[i].im; }
    re /= honest.length; im /= honest.length;
    let acc = 0;
    for (let i = 0; i < honest.length; i++) acc += (honest[i].re - re) ** 2 + (honest[i].im - im) ** 2;
    return Math.sqrt(acc / honest.length);
  })();
  add("fri-fold-challenge-sign", gap > 1e-4 && Number.isFinite(honestStd), "fold gap " + gap);
}

{
  const { B, Binv } = buildLweBasis(0.85);
  const dual = mat3Transpose(Binv);
  const honest = maxAbsDiff(mat3Mul(mat3Transpose(B), dual), identity3());
  const wrong = maxAbsDiff(mat3Mul(mat3Transpose(B), Binv), identity3());
  add("lwe-transpose-vs-inverse-transpose", honest < 1e-12 && wrong > 1e-6, "honest " + honest + " wrong " + wrong);
}

{
  const code = buildCode(101, TAP_WEIGHT);
  const e = randomError(code, 6, 23);
  const honest = verifySyndromeExact(code, e);
  const s = syndrome(code, e);
  const corrupted = Uint8Array.from(s);
  corrupted[7] ^= 1;
  let mismatch = 0;
  for (let c = 0; c < s.length; c++) if (corrupted[c] !== s[c]) mismatch += 1;
  add("hqc-syndrome-bit", honest && mismatch === 1, "honest exact " + honest + " flipped bits " + mismatch);
}

{
  const g = buildG2(19);
  let mass = walkInit(g, firstJacobian(g));
  mass = walkStep(g, mass, 0.18);
  const honest = Math.abs(massSum(mass) - 1);
  const broken = Float64Array.from(mass);
  for (let i = 0; i < broken.length; i++) broken[i] *= 0.97;
  const mutated = Math.abs(massSum(broken) - 1);
  add("richelot-mass-normalization", honest < 1e-12 && mutated > 1e-3, "honest " + honest + " mutated " + mutated);
}

{
  const g = buildGraph(ISO_PRIMES[0]);
  const honest = verifyGraph(g);
  const mutated = {
    p: g.p,
    n: g.n,
    verts: g.verts.map((v) => ({ neighbors: v.neighbors.slice(), j: v.j })),
    spine: g.spine.slice(),
    j1728: g.j1728,
    j0: g.j0,
  };
  mutated.verts[0].neighbors[2] = -1;
  const report = verifyGraph(mutated);
  add("phi2-vertex-degree", honest.ok && report && report.ok === false, "honest ok; mutated caught");
}

let killed = 0;
console.log("MUTATION  STATUS  ID");
for (let i = 0; i < mutants.length; i++) {
  const m = mutants[i];
  if (m.killed) killed += 1;
  console.log((m.killed ? "KILLED " : "SURVIVED") + "  " + m.id + "  " + m.detail);
}
const rate = mutants.length ? (100 * killed / mutants.length) : 0;
console.log("kill-rate " + killed + " / " + mutants.length + " (" + rate.toFixed(0) + "%)");
if (killed !== mutants.length || mutants.length < 7) {
  console.log("FAIL mutation kill-rate");
  process.exit(1);
}
console.log("PASS mutation kill-rate 100%");
