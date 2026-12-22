/* Targeted fault-injection / negative-control checks for flagship invariants.
 * Each case runs the production verification procedure on a baseline and on a
 * mutated implementation or result. This is not comprehensive mutation coverage.
 * Does not write mutated sources to disk. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { runInvariant } from "../site/fractals/invariants.js";
import { buildLweBasis } from "../site/fractals/engine.js";
import {
  PRIMES as ISO_PRIMES, buildGraph, verifyGraph,
} from "../site/fractals/supersingular-isogeny-expander/graph.js";
import {
  TAP_WEIGHT, DEFAULT_SEED, buildCode, syndrome, verifySyndromeExact, randomError,
} from "../site/fractals/hqc-syndrome-decoding/code.js";
import {
  DEFAULT_N, DEFAULT_B, DEFAULT_SEED as FRI_SEED, DEFAULT_QUERY_SEED,
  DEFAULT_ALPHA_PHASE, ACCEPT_STD, buildInstance, foldLayer, foldExpected,
  evaluateOnRoots, randomPoly, domainPoint,
} from "../site/fractals/fri-polynomial-folding/fri.js";
import {
  buildGraph as buildG2, walkInit, walkStep, massSum, firstJacobian,
} from "../site/fractals/genus2-richelot-humbert/richelot.js";
import {
  CENTRAL, evalForm, secretOilOilNorm, oilOilBlockNorm, evalCentral,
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

function verifyFricke(traceFn) {
  const samples = [[0.2, -0.3, 0.4], [0.8, 0.8, 0.8], [-0.7, 0.5, 0.15], [0, 0, 0]];
  let worst = 0;
  for (let i = 0; i < samples.length; i++) {
    let [x, y, z] = samples[i];
    const i0 = frickeI(x, y, z);
    for (let k = 0; k < 3; k++) {
      const n = traceFn(x, y, z);
      x = n[0]; y = n[1]; z = n[2];
      worst = Math.max(worst, Math.abs(frickeI(x, y, z) - i0));
    }
  }
  return { ok: worst < 1e-12, residual: worst };
}

function verifyLwe(dualFn) {
  const { B, Binv } = buildLweBasis(0.85);
  const Bstar = dualFn(B, Binv);
  const prod = mat3Mul(mat3Transpose(B), Bstar);
  const residual = maxAbsDiff(prod, identity3());
  return { ok: residual < 1e-12, residual: residual };
}

function verifyHqc(syndromeFn) {
  const code = buildCode(101, TAP_WEIGHT);
  const e = randomError(code, 6, 23);
  const exact = verifySyndromeExact(code, e);
  const s = syndromeFn(code, e);
  const honest = syndrome(code, e);
  let mismatch = 0;
  for (let c = 0; c < honest.length; c++) if ((s[c] & 1) !== (honest[c] & 1)) mismatch += 1;
  return { ok: exact && mismatch === 0 && s.length === code.n, residual: mismatch };
}

function verifyFri(foldFn) {
  const poly = randomPoly(3, FRI_SEED);
  const evals = evaluateOnRoots(poly, DEFAULT_N);
  const honest = buildInstance({
    N: DEFAULT_N, B: DEFAULT_B, seed: FRI_SEED, querySeed: DEFAULT_QUERY_SEED,
    alphaPhase: DEFAULT_ALPHA_PHASE, highDegree: false, frauds: [],
  });
  const alpha = honest.alphas ? honest.alphas[0] : { re: 1, im: 0 };
  const folded = foldFn(evals, DEFAULT_N, alpha);
  let worst = 0;
  const half = DEFAULT_N >> 1;
  for (let j = 0; j < half; j++) {
    const expect = foldExpected(evals[j], evals[j + half], domainPoint(DEFAULT_N, j), alpha);
    worst = Math.max(worst, Math.hypot(folded[j].re - expect.re, folded[j].im - expect.im));
  }
  return { ok: worst < 1e-12 && honest.apexStd < ACCEPT_STD, residual: worst };
}

function verifyRichelot(massFn) {
  const g = buildG2(19);
  let mass = walkInit(g, firstJacobian(g));
  let worst = Math.abs(massFn(mass) - 1);
  for (let t = 0; t < 8; t++) {
    mass = walkStep(g, mass, 0.18);
    worst = Math.max(worst, Math.abs(massFn(mass) - 1));
  }
  return { ok: worst < 1e-12, residual: worst };
}

function verifyPhi2(graph) {
  const report = verifyGraph(graph);
  const degreeOk = graph.verts.every((v) => v.neighbors && v.neighbors.length === 3 && v.neighbors.every((n) => n >= 0));
  return { ok: !!(report && report.ok && degreeOk), residual: report && report.ok ? 0 : 1 };
}

function verifyUov(forms) {
  const block = oilOilBlockNorm(forms);
  const oils = [[0, 0, 1, 0], [0, 0, 0, 1], [0, 0, 0.6, -0.8]];
  let worst = block;
  for (let i = 0; i < oils.length; i++) {
    const f = forms.map((form) => evalForm(form, oils[i]));
    worst = Math.max(worst, Math.hypot(f[0], f[1], f[2]));
  }
  return { ok: worst < 1e-12, residual: worst };
}

const mutants = [];

function add(id, baseline, mutated, detail) {
  const killed = !!(baseline && baseline.ok && mutated && !mutated.ok);
  mutants.push({
    id: id,
    killed: killed,
    detail: (detail || "") + " baseline.ok=" + !!(baseline && baseline.ok) + " mutated.ok=" + !!(mutated && mutated.ok),
  });
}

{
  const baseline = verifyFricke((x, y, z) => [y, z, 2 * y * z - x]);
  const mutated = verifyFricke((x, y, z) => [y, z, 2.07 * y * z - x]);
  const production = runInvariant("10-fricke-trace-map");
  add("fricke-trace-coefficient", { ok: baseline.ok && production.ok }, mutated, "trace residual");
}

{
  const baseline = verifyUov(CENTRAL);
  const forms = cloneForms(CENTRAL);
  forms[0].A[2 * 4 + 2] = 0.41;
  const mutated = verifyUov(forms);
  const production = runInvariant("14-uov-oil-restriction");
  add("uov-oil-oil-entry", { ok: baseline.ok && production.ok && secretOilOilNorm() === 0 }, mutated, "Oil-Oil residual");
}

{
  const baseline = verifyFri(foldLayer);
  const mutated = verifyFri((evals, M, alpha) => foldLayer(evals, M, { re: -alpha.re, im: -alpha.im }));
  const production = runInvariant("12-fri-honest-vs-corrupt");
  const honestInst = buildInstance({
    N: DEFAULT_N, B: DEFAULT_B, seed: FRI_SEED, querySeed: DEFAULT_QUERY_SEED,
    alphaPhase: DEFAULT_ALPHA_PHASE, highDegree: false, frauds: [],
  });
  add("fri-fold-challenge-sign", { ok: baseline.ok && production.ok && honestInst.apexStd < ACCEPT_STD }, mutated, "FRI apex std");
}

{
  const baseline = verifyLwe((B, Binv) => mat3Transpose(Binv));
  const mutated = verifyLwe((B, Binv) => Binv);
  const production = runInvariant("07-lwe-unimodular-dual");
  add("lwe-transpose-vs-inverse-transpose", { ok: baseline.ok && production.ok }, mutated, "dual residual");
}

{
  const baseline = verifyHqc(syndrome);
  const mutated = verifyHqc((code, e) => {
    const s = syndrome(code, e);
    const out = Uint8Array.from(s);
    out[7] ^= 1;
    return out;
  });
  const production = runInvariant("11-hqc-syndrome-decode");
  add("hqc-syndrome-bit", { ok: baseline.ok && production.ok }, mutated, "syndrome identity");
}

{
  const baseline = verifyRichelot(massSum);
  const mutated = verifyRichelot((mass) => massSum(mass) * 0.97);
  const production = runInvariant("13-richelot-mass");
  add("richelot-mass-normalization", { ok: baseline.ok && production.ok }, mutated, "mass residual");
}

{
  const g = buildGraph(ISO_PRIMES[0]);
  const baseline = verifyPhi2(g);
  const mutatedGraph = {
    p: g.p,
    n: g.n,
    verts: g.verts.map((v) => ({ neighbors: v.neighbors.slice(), j: v.j })),
    spine: g.spine.slice(),
    j1728: g.j1728,
    j0: g.j0,
  };
  mutatedGraph.verts[0].neighbors[2] = -1;
  const mutated = verifyPhi2(mutatedGraph);
  const production = runInvariant("09-phi2-vertex-degree");
  add("phi2-vertex-degree", { ok: baseline.ok && production.ok }, mutated, "Phi_2 degree check");
}

let killed = 0;
console.log("FAULT  STATUS  ID");
for (let i = 0; i < mutants.length; i++) {
  const m = mutants[i];
  if (m.killed) killed += 1;
  console.log((m.killed ? "CAUGHT " : "MISSED ") + "  " + m.id + "  " + m.detail);
}
console.log("targeted fault-injection " + killed + " / " + mutants.length + " caught");
if (killed !== mutants.length || mutants.length < 7) {
  console.log("FAIL targeted fault-injection");
  process.exit(1);
}
console.log("PASS targeted fault-injection 7 / 7 caught");
