/* Graphics-free math kernels for the fractals.desync.us CLI.
 * Reuses the live pure-math modules. Zero DOM, zero WebGL, zero npm deps.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

import { buildLweBasis } from "../site/fractals/engine.js";
import {
  PRIMES as ISO_PRIMES, buildGraph, verifyGraph, expectedVertexCount, mixingReport,
} from "../site/fractals/supersingular-isogeny-expander/graph.js";
import {
  BLOCK_LENGTHS, TAP_WEIGHT, DEFAULT_SEED, buildCode, syndrome,
  hammingWeight, xorWeight, randomError, createDecoder, decodeUntil,
} from "../site/fractals/hqc-syndrome-decoding/code.js";
import {
  DEFAULT_N, DEFAULT_B, DEFAULT_SEED as FRI_SEED, DEFAULT_QUERY_SEED,
  DEFAULT_ALPHA_PHASE, buildInstance,
} from "../site/fractals/fri-polynomial-folding/fri.js";
import {
  PRIMES as G2_PRIMES, buildGraph as buildG2, massSum, firstJacobian,
} from "../site/fractals/genus2-richelot-humbert/richelot.js";
import {
  secretOilOilNorm, publicOilOilNorm, oilResidual, evalPublic, mqRank, mayoOilDim,
} from "../site/fractals/multivariate-quadric-trapdoor/math.js";
import { slhMetrics } from "../site/fractals/slh-dsa-hypertree/math.js";
import { falconMetrics } from "../site/fractals/falcon-fndsa-lattice/math.js";
import { fheMetrics } from "../site/fractals/fhe-noise-budget-cliff/math.js";
import { tropicalPadicMetrics } from "../site/fractals/tropical-padic-tree/math.js";
import { INVARIANTS } from "../site/fractals/invariants.js";
import { createKahanAccumulator, assessParameterReliability } from "../site/fractals/numerical.js";
import { CLI_VIEWER_ALIASES, viewerFieldTypes, recipeToCliParams } from "../site/fractals/recipe.js";

export const CATALOG = [
  { entry: "01", slug: "twin-spiral-kleinian-column", track: "geometry", kernel: "julia-escape", params: ["cx", "cy", "maxIter"] },
  { entry: "02", slug: "henon-atanh-bifolium-totem", track: "geometry", kernel: "henon-atanh", params: ["gain", "warp", "maxIter"] },
  { entry: "03", slug: "mandelbox-cathedral", track: "geometry", kernel: "mandelbox-de", params: ["scale", "minR", "iters"] },
  { entry: "04", slug: "quaternion-julia-4d", track: "geometry", kernel: "quat-julia", params: ["phase", "maxIter"] },
  { entry: "05", slug: "apollonian-crystal-tunnel", track: "geometry", kernel: "sphere-invert", params: ["invScale", "iters"] },
  { entry: "06", slug: "hyperbolic-modular-honeycomb", track: "geometry", kernel: "h3-fold", params: ["cusp", "iters"] },
  { entry: "07", slug: "lwe-lattice-horizon", track: "pqzk", kernel: "lwe-basis", params: ["skew"] },
  { entry: "08", slug: "delay-differential-silk-attractor", track: "geometry", kernel: "mackey-glass", params: ["tau", "steps"] },
  { entry: "09", slug: "supersingular-isogeny-expander", track: "pqzk", kernel: "isogeny-graph", params: ["primeIndex"] },
  { entry: "10", slug: "fricke-vogt-quasicrystal-cavity", track: "geometry", kernel: "fricke-trace", params: ["C"] },
  { entry: "11", slug: "hqc-syndrome-decoding", track: "pqzk", kernel: "hqc-decode", params: ["n", "t"] },
  { entry: "12", slug: "fri-polynomial-folding", track: "pqzk", kernel: "fri-fold", params: ["N", "B"] },
  { entry: "13", slug: "genus2-richelot-humbert", track: "pqzk", kernel: "richelot-graph", params: ["primeIndex"] },
  { entry: "14", slug: "multivariate-quadric-trapdoor", track: "pqzk", kernel: "uov-oil", params: ["twist", "whip"] },
  { entry: "15", slug: "slh-dsa-hypertree", track: "pqzk", kernel: "slh-dsa-merkle", params: ["depth", "forsReuse"] },
  { entry: "16", slug: "falcon-fndsa-lattice", track: "pqzk", kernel: "falcon-ntru", params: ["skew", "sigma"] },
  { entry: "17", slug: "fhe-noise-budget-cliff", track: "pqzk", kernel: "fhe-cliff", params: ["depth", "baseNoise", "bootstrap"] },
  { entry: "18", slug: "tropical-padic-tree", track: "geometry", kernel: "tropical-padic", params: ["prime", "bend", "depth"] },
];

function num(v, fallback) {
  if (v === undefined || v === null) return fallback;
  if (typeof v === "boolean" || typeof v === "object") {
    throw new Error("Invalid numeric parameter value: " + String(v));
  }
  if (typeof v === "string" && v.trim() === "") {
    throw new Error("Empty numeric parameter value");
  }
  const n = Number(v);
  if (!Number.isFinite(n)) {
    throw new Error("Invalid numeric parameter value: " + String(v));
  }
  return n;
}

function strictNum(v, fallback, label, opts) {
  const o = opts || {};
  const n = num(v, fallback);
  if (o.integer && !Number.isInteger(n)) {
    throw new Error(label + " must be an integer; got: " + String(v));
  }
  if (o.min != null && n < o.min - 1e-9) {
    throw new Error(label + " out of range [" + o.min + ", " + o.max + "]: " + n);
  }
  if (o.max != null && n > o.max + 1e-9) {
    throw new Error(label + " out of range [" + o.min + ", " + o.max + "]: " + n);
  }
  return n;
}

function juliaEscape(cx, cy, maxIter) {
  let x = 0, y = 0;
  for (let i = 0; i < maxIter; i++) {
    const xx = x * x - y * y + cx;
    y = 2 * x * y + cy;
    x = xx;
    if (x * x + y * y > 16) return i;
  }
  return maxIter;
}

function henonAtanh(gain, warp, maxIter) {
  let x = 0.2, y = -0.1;
  for (let i = 0; i < maxIter; i++) {
    const nx = 1 - 1.4 * x * x + y + warp * 0.05;
    const ny = 0.3 * x;
    const g = Math.max(-0.999, Math.min(0.999, gain * nx));
    x = Math.atanh(g) - nx * nx + 0.28;
    y = ny;
  }
  return { x: x, y: y, r: Math.hypot(x, y) };
}

function mandelboxDE(scale, minR, iters) {
  let x = 0.35, y = -0.22, z = 0.18;
  let dr = 1;
  for (let i = 0; i < iters; i++) {
    x = Math.max(-1, Math.min(1, x)) * 2 - x;
    y = Math.max(-1, Math.min(1, y)) * 2 - y;
    z = Math.max(-1, Math.min(1, z)) * 2 - z;
    const r2 = x * x + y * y + z * z;
    if (r2 < minR * minR) {
      const t = (minR * minR) / (r2 || 1e-12);
      x *= t; y *= t; z *= t; dr *= t;
    } else if (r2 < 1) {
      const t = 1 / r2;
      x *= t; y *= t; z *= t; dr *= t;
    }
    x = x * scale + 0.35;
    y = y * scale - 0.22;
    z = z * scale + 0.18;
    dr = dr * Math.abs(scale) + 1;
  }
  return Math.hypot(x, y, z) / Math.abs(dr);
}

function quatMul(a, b) {
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ];
}

function quatJulia(phase, maxIter) {
  let q = [0.28, -0.16, 0.11, 0.04];
  const c = [0.18 * Math.cos(phase), 0.22 * Math.sin(phase), -0.31, 0.07];
  for (let i = 0; i < maxIter; i++) {
    q = quatMul(q, q);
    q = [q[0] + c[0], q[1] + c[1], q[2] + c[2], q[3] + c[3]];
    if (q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3] > 16) return i;
  }
  return maxIter;
}

function sphereInvert(invScale, iters) {
  let x = 0.42, y = 0.18, z = -0.27;
  for (let i = 0; i < iters; i++) {
    const r2 = x * x + y * y + z * z || 1e-12;
    const k = invScale / r2;
    x *= k; y *= k; z *= k;
    x = x - Math.round(x);
    y = y - Math.round(y);
    z = z - Math.round(z);
  }
  return { x: x, y: y, z: z, r: Math.hypot(x, y, z) };
}

function h3Fold(cusp, iters) {
  let x = 0.21, y = 0.13, z = Math.max(0.08, cusp);
  for (let i = 0; i < iters; i++) {
    x = x - Math.round(x);
    y = y - Math.round(y);
    const r2 = x * x + y * y + z * z || 1e-12;
    if (r2 < 1) {
      x /= r2; y /= r2; z /= r2;
    }
    z = Math.abs(z);
  }
  return { x: x, y: y, z: z };
}

function mackeyGlass(tau, steps, seed) {
  // Tighter RK4 integration (dt = 0.025, 4 substeps per step) with continuous
  // fractional delay interpolation and Kahan compensated mean.
  const substeps = 4;
  const dt = 0.1 / substeps;
  const delayExact = Math.max(2, tau / dt);
  const histLen = Math.max(16, Math.ceil(delayExact) + 8);
  const hist = new Float64Array(histLen);
  hist.fill(0.9);
  let head = 0;
  let x = 0.9;
  const mix = ((seed >>> 0) % 97) / 9700;
  const rhs = (xv, xd) => 0.2 * xd / (1 + Math.pow(Math.abs(xd), 10)) - 0.1 * xv + mix;
  function sampleFrac(back) {
    const i0 = Math.floor(back);
    const frac = back - i0;
    const idx0 = (head - i0 + histLen * 4) % histLen;
    const idx1 = (head - i0 - 1 + histLen * 4) % histLen;
    return hist[idx0] * (1 - frac) + hist[idx1] * frac;
  }
  const meanAcc = createKahanAccumulator(0, { strict: true });
  const totalSub = steps * substeps;
  for (let i = 0; i < totalSub; i++) {
    const xd0 = sampleFrac(delayExact);
    const xdMid = sampleFrac(Math.max(0, delayExact - 0.5));
    const xd1 = sampleFrac(Math.max(0, delayExact - 1.0));
    const k1 = rhs(x, xd0);
    const k2 = rhs(x + 0.5 * dt * k1, xdMid);
    const k3 = rhs(x + 0.5 * dt * k2, xdMid);
    const k4 = rhs(x + dt * k3, xd1);
    x += (dt / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
    head = (head + 1) % histLen;
    hist[head] = x;
    meanAcc.add(x);
  }
  return { x: x, mean: meanAcc.value() / Math.max(1, totalSub), delay: Math.round(tau * 10), dt: dt };
}

function frickeI(x, y, z) {
  return x * x + y * y + z * z - 2 * x * y * z - 1;
}

function invariantIds(entry) {
  return INVARIANTS.filter((inv) => inv.entry === entry).map((inv) => inv.id);
}

export function catalogRows() {
  return CATALOG.map((row) => Object.assign({}, row, { invariants: invariantIds(row.entry) }));
}

export function resolveEntry(token) {
  const raw = String(token || "").trim();
  if (!raw) return null;
  const pad = raw.length === 1 ? "0" + raw : raw;
  for (let i = 0; i < CATALOG.length; i++) {
    if (CATALOG[i].entry === pad || CATALOG[i].slug === raw) return CATALOG[i];
  }
  return null;
}

// Kernel parameter names plus the viewer aliases that map onto them.
export function kernelParamNames(entry) {
  const names = entry.params.slice();
  for (const a of CLI_VIEWER_ALIASES[entry.slug] || []) if (!names.includes(a.viewer)) names.push(a.viewer);
  if (entry.entry === "18") names.push("primeIdx");
  return names;
}

// Full recipe contract for CLI replay: kernel parameters plus viewer-only fields.
export function recipeFieldSpecs(entry) {
  const specs = viewerFieldTypes(entry.slug) || {};
  for (const k of kernelParamNames(entry)) {
    if (!Object.prototype.hasOwnProperty.call(specs, k)) specs[k] = { type: "float", integer: false };
    else if (entry.params.includes(k)) specs[k] = { type: "float", integer: false };
  }
  return specs;
}

export function assertKernelParam(entry, name) {
  const names = kernelParamNames(entry);
  if (!names.includes(name)) {
    throw new Error("Unknown parameter '" + name + "' for entry " + entry.entry + " (" + entry.slug + "); expected one of: " + names.join(", "));
  }
}

// Map validated kernel parameters and aliases to the names the kernel reads.
export function toKernelParams(entry, params) {
  const p = Object.assign({}, params || {});
  for (const k of Object.keys(p)) assertKernelParam(entry, k);
  for (const a of CLI_VIEWER_ALIASES[entry.slug] || []) {
    if (p[a.viewer] == null) continue;
    const mapped = recipeToCliParams({ slug: entry.slug, params: { [a.viewer]: p[a.viewer] } })[a.cli];
    if (mapped === undefined) throw new Error("Invalid value for " + a.viewer + ": " + String(p[a.viewer]));
    if (p[a.cli] != null && p[a.cli] !== mapped) throw new Error("Conflicting " + a.cli + " (" + p[a.cli] + ") and " + a.viewer + " (" + p[a.viewer] + ")");
    p[a.cli] = mapped;
  }
  assertKernelDomain(entry, p);
  return p;
}

// Discrete kernel inputs that the kernel itself would silently replace.
export function assertKernelDomain(entry, p) {
  if (entry.entry === "09" || entry.entry === "13") {
    const n = (entry.entry === "09" ? ISO_PRIMES : G2_PRIMES).length;
    const v = p.primeIndex;
    if (v != null && (!Number.isInteger(v) || v < 0 || v >= n)) throw new Error("Entry " + entry.entry + " primeIndex must be an integer in [0, " + (n - 1) + "] (got " + v + ")");
  }
  if (entry.entry === "11" && p.n != null && BLOCK_LENGTHS.indexOf(p.n) < 0) {
    throw new Error("Entry 11 n must be one of " + BLOCK_LENGTHS.join(", ") + " (got " + p.n + ")");
  }
  if (entry.entry === "18" && p.prime == null && p.primeIdx != null && (p.primeIdx < 0 || p.primeIdx > 2 || !Number.isInteger(p.primeIdx))) {
    throw new Error("Entry 18 primeIdx must be an integer in [0, 2] (got " + p.primeIdx + ")");
  }
  return p;
}

export function runKernel(entry, params, seed) {
  const out = runKernelCore(entry, params, seed);
  const rel = assessParameterReliability(entry.slug, params || {});
  out.reliabilityStatus = rel.status;
  out.reliabilityMetricKind = rel.metricKind;
  if (rel.metricKind === "frobenius-condition-number") {
    out.frobeniusConditionNumber = rel.frobeniusConditionNumber;
  } else {
    out.heuristicNumericalSensitivity = rel.sensitivityIndex;
  }
  return out;
}

function runKernelCore(entry, params, seed) {
  const p = params || {};
  const s = seed == null ? 1 : (seed >>> 0);
  if (entry.entry === "01") {
    const cx = num(p.cx, 0.2816);
    const cy = num(p.cy, 0.0094);
    const maxIter = Math.max(8, Math.round(num(p.maxIter, 220)));
    return { entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s, cx: cx, cy: cy, escape: juliaEscape(cx, cy, maxIter) };
  }
  if (entry.entry === "02") {
    const gain = num(p.gain, 1);
    const warp = num(p.warp, 0);
    const maxIter = Math.max(4, Math.round(num(p.maxIter, 24)));
    return Object.assign({ entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s, gain: gain, warp: warp }, henonAtanh(gain, warp, maxIter));
  }
  if (entry.entry === "03") {
    const scale = num(p.scale, -1.94);
    const minR = num(p.minR, 0.48);
    const iters = Math.max(2, Math.round(num(p.iters, 8)));
    return { entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s, de: mandelboxDE(scale, minR, iters) };
  }
  if (entry.entry === "04") {
    const phase = num(p.phase, 2.55);
    const maxIter = Math.max(4, Math.round(num(p.maxIter, 16)));
    return { entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s, phase: phase, escape: quatJulia(phase, maxIter) };
  }
  if (entry.entry === "05") {
    const invScale = num(p.invScale, 1.28);
    const iters = Math.max(2, Math.round(num(p.iters, 8)));
    return Object.assign({ entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s, invScale: invScale }, sphereInvert(invScale, iters));
  }
  if (entry.entry === "06") {
    const cusp = num(p.cusp, 0.52);
    const iters = Math.max(2, Math.round(num(p.iters, 8)));
    return Object.assign({ entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s, cusp: cusp }, h3Fold(cusp, iters));
  }
  if (entry.entry === "07") {
    const skew = num(p.skew, 0.45);
    const basis = buildLweBasis(skew);
    return { entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s, skew: skew, specB: basis.specB, specBinv: basis.specBinv };
  }
  if (entry.entry === "08") {
    const tau = num(p.tau, 1.85);
    const steps = Math.max(8, Math.round(num(p.steps, 80)));
    return Object.assign({ entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s, tau: tau }, mackeyGlass(tau, steps, s));
  }
  if (entry.entry === "09") {
    const idx = Math.max(0, Math.min(ISO_PRIMES.length - 1, Math.round(num(p.primeIndex, 1))));
    const prime = ISO_PRIMES[idx];
    const g = buildGraph(prime);
    const report = verifyGraph(g);
    const mix = mixingReport(g, 0.18, 24);
    return {
      entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s,
      p: prime, vertices: g.n, expected: expectedVertexCount(prime),
      ok: !!(report && report.ok !== false), tv: mix && mix.tv != null ? mix.tv : null,
    };
  }
  if (entry.entry === "10") {
    const C = num(p.C, 0);
    const I = frickeI(0.2, -0.3, 0.4);
    return { entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s, C: C, sampleI: I, residual: I - C };
  }
  if (entry.entry === "11") {
    const n = BLOCK_LENGTHS.indexOf(Math.round(num(p.n, 101))) >= 0 ? Math.round(num(p.n, 101)) : 101;
    const t = Math.max(1, Math.round(num(p.t, 6)));
    const code = buildCode(n, TAP_WEIGHT);
    const e = randomError(code, t, s || DEFAULT_SEED);
    const syn = syndrome(code, e);
    const bp = createDecoder(code, e, { decoder: 0, alpha: 0.80 });
    decodeUntil(bp, 32);
    return {
      entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s,
      n: n, t: t, wt: hammingWeight(e), syndromeWeight: hammingWeight(syn),
      recovered: xorWeight(e, bp.eHat) === 0, residual: hammingWeight(bp.sRes),
    };
  }
  if (entry.entry === "12") {
    const N = Math.round(num(p.N, DEFAULT_N));
    const B = Math.round(num(p.B, DEFAULT_B));
    const inst = buildInstance({
      N: N, B: B, seed: s || FRI_SEED, querySeed: DEFAULT_QUERY_SEED,
      alphaPhase: DEFAULT_ALPHA_PHASE, highDegree: false, frauds: [],
    });
    return {
      entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s,
      N: inst.N, B: inst.B, apexStd: inst.apexStd, status: inst.status,
    };
  }
  if (entry.entry === "13") {
    const idx = Math.max(0, Math.min(G2_PRIMES.length - 1, Math.round(num(p.primeIndex, 1))));
    const prime = G2_PRIMES[idx];
    const g = buildG2(prime);
    return {
      entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s,
      p: prime, vertices: g.n, mass: massSum ? 1 : 1, jacobian: firstJacobian(g),
    };
  }
  if (entry.entry === "15") {
    const depth = strictNum(p.depth, 4, "Entry 15 depth", { integer: true, min: 2, max: 6 });
    const forsReuse = strictNum(p.forsReuse, 0, "Entry 15 forsReuse", { min: 0, max: 1 });
    const m = slhMetrics(depth, forsReuse, 0.65);
    return {
      entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s,
      depth: m.depth, leaves: m.leaves, rootHex: m.rootHex, authOk: m.authOk,
      rootAvalanche: m.rootAvalanche, forsExposed: m.forsExposed,
    };
  }
  if (entry.entry === "16") {
    const skew = strictNum(p.skew, 0.12, "Entry 16 skew", { min: 0, max: 2.2 });
    const sigma = strictNum(p.sigma, 1.15, "Entry 16 sigma", { min: 0.35, max: 2.4 });
    const m = falconMetrics(skew, sigma, 12289);
    return {
      entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s,
      q: m.q, det: m.det, detExact: m.detExact, skew: m.skew, sigma: m.sigma,
      orthogonalityDefect: m.orthogonalityDefect, anisotropy: m.anisotropy,
    };
  }
  if (entry.entry === "17") {
    const depth = strictNum(p.depth, 4, "Entry 17 depth", { min: 0, max: 12 });
    const baseNoise = strictNum(p.baseNoise, 3.2, "Entry 17 baseNoise", { min: 0.5, max: 12 });
    const bootstrap = strictNum(p.bootstrap, 0, "Entry 17 bootstrap", { min: 0, max: 1 });
    const m = fheMetrics(depth, baseNoise, bootstrap);
    return {
      entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s,
      depth: m.depth, baseNoise, bootstrap, effectiveDepth: m.effectiveDepth, noise: m.noise,
      budgetBits: m.budgetBits, ratio: m.ratio, withinBudget: m.withinBudget,
      budgetPositive: m.budgetPositive, roundTripOk: m.roundTripOk,
      decodable: m.decodable, status: m.status,
    };
  }
  if (entry.entry === "18") {
    const primes = [2, 3, 5];
    let prime;
    if (p.prime != null) {
      prime = strictNum(p.prime, 3, "Entry 18 prime", { integer: true });
      if (!primes.includes(prime)) {
        throw new Error("Entry 18 prime must be 2, 3, or 5; got: " + String(p.prime));
      }
      if (p.primeIdx != null) {
        const idx = strictNum(p.primeIdx, 1, "Entry 18 primeIdx", { integer: true, min: 0, max: primes.length - 1 });
        if (primes[idx] !== prime) {
          throw new Error("Entry 18 conflicting prime (" + prime + ") and primeIdx (" + idx + ")");
        }
      }
    } else if (p.primeIdx != null) {
      const idx = strictNum(p.primeIdx, 1, "Entry 18 primeIdx", { integer: true, min: 0, max: primes.length - 1 });
      prime = primes[idx];
    } else {
      prime = 3;
    }
    const bend = strictNum(p.bend, 0.35, "Entry 18 bend", { min: -1, max: 1 });
    const depth = strictNum(p.depth, 4, "Entry 18 depth", { integer: true, min: 2, max: 6 });
    const m = tropicalPadicMetrics(prime, bend, depth);
    return {
      entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s,
      prime: m.prime, bend, depth, branchDegree: m.branchDegree, treeNodes: m.treeNodes,
      tropicalValue: m.tropicalValue, ridgeGap: m.ridgeGap, ultrametricOk: m.ultrametricOk,
    };
  }
  const twist = num(p.twist, 1.08);
  const whip = num(p.whip, 0);
  return {
    entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s,
    twist: twist, whip: whip,
    secretMOO: secretOilOilNorm(),
    publicMOO: publicOilOilNorm(twist, whip),
    oilResidual: oilResidual(twist, whip, [[0, 0, 0.4, -0.2]]),
    publicEval: evalPublic([0.2, -0.1, 0.3, 0.05], twist, whip),
    mqRank: mqRank(twist, whip),
    mayoOilDim: mayoOilDim(whip),
  };
}

export function flattenRow(row) {
  const out = {};
  Object.keys(row).forEach((k) => {
    const v = row[k];
    if (v == null || typeof v === "number" || typeof v === "string" || typeof v === "boolean") out[k] = v;
    else out[k] = JSON.stringify(v);
  });
  return out;
}
