/* Seeded property and edge-case sweeps for fractals.desync.us.
 * Pure JS. Zero DOM, zero WebGL. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */

import { nearlyEqual, jsonSafeMargin } from "./nearly.js";
import { buildLweBasis } from "./engine.js";
import {
  PRIMES as ISO_PRIMES, expectedVertexCount, buildGraph, verifyGraph,
} from "./supersingular-isogeny-expander/graph.js";
import {
  BLOCK_LENGTHS, TAP_WEIGHT, buildCode, syndrome, hammingWeight,
  randomError, verifySyndromeExact,
} from "./hqc-syndrome-decoding/code.js";
import {
  DEFAULT_N, DEFAULT_B, DEFAULT_ALPHA_PHASE, ACCEPT_STD,
  buildInstance, foldLayer, alphaList, evaluateOnRoots, randomPoly,
} from "./fri-polynomial-folding/fri.js";
import {
  PRIMES as G2_PRIMES, buildGraph as buildG2, walkInit, walkStep, massSum, firstJacobian,
} from "./genus2-richelot-humbert/richelot.js";
import {
  secretOilOilNorm, oilResidual, evalCentral, twistMatrix, mat4Inverse, mat4Vec, evalPublic,
} from "./multivariate-quadric-trapdoor/math.js";

import { slhMetrics } from "./slh-dsa-hypertree/math.js";
import { falconMetrics } from "./falcon-fndsa-lattice/math.js";
import { fheNoiseAtDepth } from "./fhe-noise-budget-cliff/math.js";
import { checkUltrametric } from "./tropical-padic-tree/math.js";

function mulberry32(seed) {
  let t = seed >>> 0;
  return function () {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function frickeI(x, y, z) {
  return x * x + y * y + z * z - 2 * x * y * z - 1;
}

function traceMap(x, y, z) {
  return [y, z, 2 * y * z - x];
}

function gradI(x, y, z) {
  return [2 * x - 2 * y * z, 2 * y - 2 * x * z, 2 * z - 2 * x * y];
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

function det3(m) {
  return m[0] * (m[4] * m[8] - m[7] * m[5])
    - m[3] * (m[1] * m[8] - m[7] * m[2])
    + m[6] * (m[1] * m[5] - m[4] * m[2]);
}

function maxAbsDiff(a, b) {
  let m = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(a[i] - b[i]));
  return m;
}

function identity3() {
  return [1, 0, 0, 0, 1, 0, 0, 0, 1];
}

function pack(id, ok, residual, tolerance, detail, seed) {
  return {
    id: id,
    ok: !!ok,
    pass: !!ok,
    residual: residual,
    tolerance: tolerance,
    margin: jsonSafeMargin(residual, tolerance),
    detail: detail || "",
    seed: seed,
  };
}

function profileCounts(profile) {
  if (profile === "extended") {
    return { samples: 48, lwe: 16, hqcSeeds: 8, friSeeds: 6, uov: 12, edge: true };
  }
  return { samples: 12, lwe: 6, hqcSeeds: 3, friSeeds: 2, uov: 4, edge: true };
}

export function runPropertySweeps(opts) {
  const profile = opts && opts.profile === "extended" ? "extended" : "quick";
  const seed = opts && opts.seed != null ? (Number(opts.seed) >>> 0) : 1;
  const counts = profileCounts(profile);
  const rng = mulberry32(seed || 1);
  const checks = [];
  const t0 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();

  checks.push(pack(
    "nearly-equal-self",
    nearlyEqual(1.0000000000004, 1, 1e-12, 1e-12) && !nearlyEqual(1.1, 1, 1e-12, 1e-12),
    0, 0, "condition-aware nearlyEqual", seed,
  ));

  let worstFricke = 0;
  let frickeOk = true;
  const frickePts = [[1, 1, 1], [-1, -1, 1], [0, 0, 0], [1e-8, -1e-8, 1e-9]];
  for (let i = 0; i < counts.samples; i++) {
    frickePts.push([(rng() - 0.5) * 3, (rng() - 0.5) * 3, (rng() - 0.5) * 3]);
  }
  for (let i = 0; i < frickePts.length; i++) {
    let x = frickePts[i][0], y = frickePts[i][1], z = frickePts[i][2];
    const i0 = frickeI(x, y, z);
    for (let k = 0; k < 4; k++) {
      const n = traceMap(x, y, z);
      x = n[0]; y = n[1]; z = n[2];
      const ik = frickeI(x, y, z);
      worstFricke = Math.max(worstFricke, Math.abs(ik - i0));
      if (!nearlyEqual(ik, i0, 1e-12, 1e-9)) frickeOk = false;
    }
  }
  checks.push(pack("fricke-trace-sweep", frickeOk, worstFricke, 1e-9, "max |I(T)-I| with nearlyEqual", seed));

  let worstGrad = 0;
  for (let i = 0; i < counts.samples; i++) {
    const x = (rng() - 0.5) * 2.4;
    const y = (rng() - 0.5) * 2.4;
    const z = (rng() - 0.5) * 2.4;
    const g = gradI(x, y, z);
    const e = 1e-6;
    const gx = (frickeI(x + e, y, z) - frickeI(x - e, y, z)) / (2 * e);
    const gy = (frickeI(x, y + e, z) - frickeI(x, y - e, z)) / (2 * e);
    const gz = (frickeI(x, y, z + e) - frickeI(x, y, z - e)) / (2 * e);
    worstGrad = Math.max(worstGrad, Math.abs(g[0] - gx), Math.abs(g[1] - gy), Math.abs(g[2] - gz));
  }
  const cayleyG = gradI(1, 1, 1);
  const cayleyLen = Math.hypot(cayleyG[0], cayleyG[1], cayleyG[2]);
  checks.push(pack(
    "fricke-analytic-gradient",
    worstGrad < 1e-6 && cayleyLen < 1e-12,
    Math.max(worstGrad, cayleyLen),
    1e-6,
    "analytic grad vs central difference; Cayley pinch |grad|=0",
    seed,
  ));

  let worstLwe = 0;
  const skews = [0, 1e-8, 0.45, 1.2, 1.8, 2.6];
  for (let i = 0; i < counts.lwe; i++) skews.push((rng() - 0.15) * 3.2);
  for (let i = 0; i < skews.length; i++) {
    const { B, Binv } = buildLweBasis(skews[i]);
    worstLwe = Math.max(worstLwe, Math.abs(det3(B) - 1));
    const Bstar = mat3Transpose(Binv);
    worstLwe = Math.max(worstLwe, maxAbsDiff(mat3Mul(mat3Transpose(B), Bstar), identity3()));
    worstLwe = Math.max(worstLwe, maxAbsDiff(mat3Mul(Binv, B), identity3()));
  }
  checks.push(pack("lwe-dual-sweep", worstLwe < 1e-10, worstLwe, 1e-10, "det and dual residual", seed));

  let hqcFail = 0;
  const hqcN = profile === "extended" ? BLOCK_LENGTHS : [BLOCK_LENGTHS[0], BLOCK_LENGTHS[1]];
  for (let i = 0; i < hqcN.length; i++) {
    const n = hqcN[i];
    const code = buildCode(n, TAP_WEIGHT);
    for (let s = 0; s < counts.hqcSeeds; s++) {
      const e = randomError(code, 1 + (s % 3), seed + 17 * n + s);
      if (hammingWeight(e) < 1) hqcFail += 1;
      if (!verifySyndromeExact(code, e)) hqcFail += 1;
      const syn = syndrome(code, e);
      if (syn.length !== n) hqcFail += 1;
    }
  }
  checks.push(pack("hqc-syndrome-sweep", hqcFail === 0, hqcFail, 0, "syndrome identity failures", seed));

  let worstFri = 0;
  let friOk = true;
  for (let s = 0; s < counts.friSeeds; s++) {
    const inst = buildInstance({
      N: DEFAULT_N, B: DEFAULT_B, seed: seed + s, querySeed: seed + 9,
      alphaPhase: DEFAULT_ALPHA_PHASE, highDegree: false, frauds: [],
    });
    worstFri = Math.max(worstFri, inst.apexStd);
    if (!(inst.apexStd < ACCEPT_STD)) friOk = false;
  }
  const poly = randomPoly(3, seed);
  const evals = evaluateOnRoots(poly, 32);
  const alphas = alphaList(DEFAULT_ALPHA_PHASE, 1);
  const folded = foldLayer(evals, 32, alphas[0]);
  const flipped = foldLayer(evals, 32, { re: -alphas[0].re, im: -alphas[0].im });
  let foldGap = 0;
  for (let j = 0; j < folded.length; j++) {
    foldGap = Math.max(foldGap, Math.hypot(folded[j].re - flipped[j].re, folded[j].im - flipped[j].im));
  }
  checks.push(pack(
    "fri-honest-sweep",
    friOk && foldGap > 1e-6,
    worstFri,
    ACCEPT_STD,
    "honest apex std; flipped challenge changes fold",
    seed,
  ));

  let worstMass = 0;
  const primes = profile === "extended" ? G2_PRIMES : [G2_PRIMES[0], G2_PRIMES[1]];
  for (let i = 0; i < primes.length; i++) {
    const g = buildG2(primes[i]);
    let mass = walkInit(g, firstJacobian(g));
    worstMass = Math.max(worstMass, Math.abs(massSum(mass) - 1));
    const steps = profile === "extended" ? 24 : 8;
    for (let t = 0; t < steps; t++) {
      mass = walkStep(g, mass, 0.18);
      worstMass = Math.max(worstMass, Math.abs(massSum(mass) - 1));
    }
    mass = walkStep(g, mass, 0);
    worstMass = Math.max(worstMass, Math.abs(massSum(mass) - 1));
    mass = walkStep(g, mass, 0.9);
    worstMass = Math.max(worstMass, Math.abs(massSum(mass) - 1));
  }
  checks.push(pack("richelot-mass-sweep", worstMass < 1e-12, worstMass, 1e-12, "walk mass residual", seed));

  let worstOil = secretOilOilNorm();
  const oils = [[0, 0, 1, 0], [0, 0, 0.6, -0.8], [0, 0, -1.1, 0.35]];
  for (let i = 0; i < oils.length; i++) {
    const f = evalCentral(oils[i]);
    worstOil = Math.max(worstOil, Math.hypot(f[0], f[1], f[2]));
  }
  const twists = [0, 1e-6, 0.35, 1.25];
  for (let i = 0; i < counts.uov; i++) twists.push((rng() - 0.2) * 1.6);
  for (let i = 0; i < twists.length; i++) {
    const th = twists[i];
    worstOil = Math.max(worstOil, oilResidual(th, 0, oils));
    const Tinv = mat4Inverse(twistMatrix(th));
    if (!Tinv) {
      worstOil = Math.max(worstOil, 1);
      continue;
    }
    for (let k = 0; k < oils.length; k++) {
      const x = mat4Vec(Tinv, oils[k]);
      const p = evalPublic(x, th, 0);
      worstOil = Math.max(worstOil, Math.hypot(p[0], p[1], p[2]));
    }
  }
  checks.push(pack("uov-oil-sweep", worstOil < 1e-10, worstOil, 1e-10, "Oil restriction residual", seed));

  let isoFail = 0;
  const isoPrimes = profile === "extended" ? ISO_PRIMES : [ISO_PRIMES[0], ISO_PRIMES[1]];
  for (let i = 0; i < isoPrimes.length; i++) {
    const p = isoPrimes[i];
    const g = buildGraph(p);
    if (g.n !== expectedVertexCount(p)) isoFail += 1;
    const report = verifyGraph(g);
    if (!report || !report.ok) isoFail += 1;
    for (let u = 0; u < g.n; u++) {
      if (!g.verts[u].neighbors || g.verts[u].neighbors.length !== 3) isoFail += 1;
    }
  }
  checks.push(pack("phi2-degree-sweep", isoFail === 0, isoFail, 0, "vertex and degree failures", seed));

  const slhM = slhMetrics(4, 0.4, 0.65);
  checks.push(pack("slh-dsa-merkle-sweep", slhM.authOk && slhM.rootAvalanche > 0.15, slhM.authOk ? 0 : 1, 0, "Merkle auth path", seed));
  const falM = falconMetrics(1.2, 1.1, 12289);
  checks.push(pack("falcon-ntru-det-sweep", falM.detExact, Math.abs(falM.det - falM.q), 0, "NTRU det identity", seed));
  const fheLow = fheNoiseAtDepth(2, 3.2, 2.15, 4096);
  const fheHigh = fheNoiseAtDepth(10, 3.2, 2.15, 4096);
  checks.push(pack("fhe-cliff-sweep", fheLow.withinBudget && !fheHigh.withinBudget, (fheLow.withinBudget && !fheHigh.withinBudget) ? 0 : 1, 0, "FHE Q/(2t) decoding-limit cliff", seed));
  const um = checkUltrametric(18, 27, 3);
  checks.push(pack("padic-ultrametric-sweep", um.strongTriangleOk, um.strongTriangleOk ? 0 : 1, 0, "p-adic ultrametric", seed));

  let passed = 0;
  for (let i = 0; i < checks.length; i++) if (checks[i].ok) passed += 1;
  const t1 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
  return {
    profile: profile,
    seed: seed,
    passed: passed,
    total: checks.length,
    ok: passed === checks.length,
    durationMs: Math.max(0, t1 - t0),
    checks: checks,
  };
}
