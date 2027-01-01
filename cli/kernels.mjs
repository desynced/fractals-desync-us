/* Graphics-free math kernels for the fractals.desync.us CLI.
 * Reuses the live pure-math modules. Zero DOM, zero WebGL, zero npm deps.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

import { buildLweBasis } from "../site/fractals/engine.js";
import {
  PRIMES as ISO_PRIMES, buildGraph, verifyGraph, expectedVertexCount, mixingReport,
} from "../site/fractals/supersingular-isogeny-expander/graph.js";
import {
  BLOCK_LENGTHS, TAP_WEIGHT, DEFAULT_N as HQC_N, DEFAULT_T, DEFAULT_SEED, MAX_ERROR_WEIGHT, MAX_ITERS,
  buildCode, hammingWeight, createHqcRun, finishHqcRun,
} from "../site/fractals/hqc-syndrome-decoding/code.js";
import {
  DOMAIN_SIZES, BLOWUPS, DEFAULT_N, DEFAULT_B, DEFAULT_SEED as FRI_SEED, DEFAULT_QUERY_SEED,
  DEFAULT_FRAUD_INDEX, DEFAULT_FRAUD_AMP, DEFAULT_ALPHA_PHASE, fraudMaskFromState, buildViewerInstance, friModeName,
} from "../site/fractals/fri-polynomial-folding/fri.js";
import {
  PRIMES as G2_PRIMES, buildGraph as buildG2, canonicalWalk, firstJacobian,
} from "../site/fractals/genus2-richelot-humbert/richelot.js";
import {
  telemetry as uovTelemetry, evalPublic, mqRank,
} from "../site/fractals/multivariate-quadric-trapdoor/math.js";
import { slhMetrics } from "../site/fractals/slh-dsa-hypertree/math.js";
import { falconMetrics } from "../site/fractals/falcon-fndsa-lattice/math.js";
import { fheMetrics } from "../site/fractals/fhe-noise-budget-cliff/math.js";
import { tropicalPadicMetrics } from "../site/fractals/tropical-padic-tree/math.js";
import { INVARIANTS } from "../site/fractals/invariants.js";
import { createKahanAccumulator, assessParameterReliability } from "../site/fractals/numerical.js";
import { CLI_VIEWER_ALIASES, viewerFieldTypes, recipeToCliParams, VIEWER_SEED_DEFAULTS, parseRecipeJson, hasViewerSeed, applyRecipeToState, checkRecipeCombination } from "../site/fractals/recipe.js";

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

// Viewer model inputs beyond CATALOG params that the kernel reads. Domains
// follow the viewer field declarations (checked by work/test_result_replay.mjs).
const I = (def, min, max) => ({ type: "int", def, min, max });
const F = (def, min, max) => ({ type: "float", def, min, max });
const Bl = (def) => ({ type: "bool", def });
const U32 = 0xffffffff;
export const MODEL_INPUTS = Object.freeze({
  "07": { sigma: F(0.28, 0, 1), modQ: F(0.65, 0, 1.5) },
  "09": { lazy: F(0.18, 0, 0.85) },
  "11": { decoder: I(0, 0, 1), alpha: F(0.80, 0.40, 1), seed: I(DEFAULT_SEED, 1, U32) },
  "12": {
    alphaPhase: F(DEFAULT_ALPHA_PHASE, 0, 2 * Math.PI), fraudAmp: F(DEFAULT_FRAUD_AMP, 0, 2),
    seed: I(FRI_SEED, 1, U32), querySeed: I(DEFAULT_QUERY_SEED, 1, U32),
    fraudOn: Bl(false), fraudIdx: I(DEFAULT_FRAUD_INDEX, 0, 255),
    fraudList: { type: "str", def: "" }, highDegree: Bl(false),
  },
  "13": { lazy: F(0.16, 0, 0.85), view: I(0, 0, 4) },
  "14": { vinegar: F(0.46, -1.2, 1.2), vAnchor: F(0.18, -1.2, 1.2) },
  "15": { avalanche: F(0.65, 0, 1) },
});

// How each kernel result relates to the viewer readout.
// scope "viewer": results come from the same math as the viewer HUD.
// scope "diagnostic": a standalone CPU probe that the viewer does not report.
// unmodeled: viewer fields that shape the rendered result but are not inputs here.
export const RESULT_SCOPE = Object.freeze({
  "01": { scope: "diagnostic", note: "critical orbit from zero, squared bailout 16. The shader starts at the pixel and uses 256", unmodeled: ["breath", "symmetry"] },
  "02": { scope: "diagnostic", note: "real scalar proxy with gain inside clamped atanh, distinct from the complex shader", unmodeled: ["morph", "trap", "sym", "viz", "cuts"] },
  "03": { scope: "diagnostic", note: "fixed-point sample of the untwisted Mandelbox distance estimator with explicit iteration budget", unmodeled: ["twist"] },
  "04": { scope: "diagnostic", note: "escape count at one fixed point; not a viewer readout", unmodeled: ["wslice", "twist", "rotXW", "rotYW", "rotZW"] },
  "05": { scope: "diagnostic", note: "period-two wrapped inversion orbit with a 0.065 floor, without camera or twist", unmodeled: ["twist"] },
  "06": { scope: "diagnostic", note: "folding orbit endpoint at one fixed point; not a viewer readout", unmodeled: ["group", "thick", "twist", "metric"] },
  "07": { scope: "viewer", note: "LWE basis norms shared with the viewer HUD", unmodeled: ["dualMix", "babai", "spectral"] },
  "08": { scope: "diagnostic", note: "single seeded CPU trace. CLI tau is model time (minimum 0.05). delay is rounded in 0.1 time units, dt is the 0.025 substep. Viewer control u gives tau = 9 + 6.4*u. The GPU draws CPU history", unmodeled: ["view", "gain", "damp", "density"] },
  "09": { scope: "viewer", note: "isogeny graph and the TV walk from j=1728 at step " + 24, unmodeled: ["curve", "glow", "spine"] },
  "10": { scope: "diagnostic", note: "implicit residual at one fixed point; C is the stored invC before breathing", unmodeled: ["depth", "clipR", "phase", "breath"] },
  "11": { scope: "viewer", note: "decoder run from the seeded error until LOCKED or " + MAX_ITERS + " iterations", unmodeled: ["ball", "chords"] },
  "12": { scope: "viewer", note: "FRI folding instance shared with the viewer HUD", unmodeled: ["foldFocus", "butterflies", "queriesOn"] },
  "13": { scope: "viewer", note: "Richelot graph and the walk from the preset impulse at step 24; mass is the measured walk total", unmodeled: ["glow", "opacity", "wall", "splitHi"] },
  "14": { scope: "viewer", note: "real toy UOV-style readouts shared with the viewer HUD", unmodeled: ["glass", "reveal", "q3", "view"] },
  "15": { scope: "viewer", note: "SLH-DSA toy metrics shared with the viewer HUD; avalanche is echoed but changes no computed metric, it only shapes the viewer geometry and glow", unmodeled: ["spread"] },
  "16": { scope: "viewer", note: "Falcon toy metrics shared with the viewer HUD", unmodeled: ["ortho", "rings"] },
  "17": { scope: "viewer", note: "FHE toy metrics shared with the viewer HUD", unmodeled: ["modRing"] },
  "18": { scope: "viewer", note: "tropical and p-adic metrics shared with the viewer HUD", unmodeled: ["blend"] },
});

// Integer domains of every discrete viewer field. CLI replay rejects values
// outside them (checked against the viewers by work/test_result_replay.mjs).
const DISCRETE_TABLE = {
  "01": "view=0..2 maxIter=40..440 ss=1..4",
  "02": "view=0..3 sym=0..2 pal=0..4 ss=0..4 viz=0..1",
  "03": "view=0..3 pal=0..4 qual=0..2 mat=0..1",
  "04": "view=0..2 pal=0..4 qual=0..2",
  "05": "mode=0..1 view=0..2 pal=0..4 qual=0..2",
  "06": "view=0..4 group=0..1 pal=0..4 qual=0..2 mat=0..3",
  "07": "mode=0..1 preset=0..3 pal=0..4 qual=0..2",
  "08": "view=0..3 pal=0..4 qual=0..2",
  "09": "prime=0..3 cam=0..3 pal=0..3 qual=0..2",
  "10": "view=0..3 depth=4..24 pal=0..3 qual=0..2",
  "11": "view=0..4 nIdx=0..3 errT=0..48 decoder=0..1 seed=1..u32 cam=0..1 pal=0..4 qual=0..2",
  "12": "view=0..4 nIdx=0..2 bIdx=0..2 foldFocus=0..7 seed=1..u32 querySeed=1..u32 cam=0..1 pal=0..4 qual=0..2 fraudIdx=0..255",
  "13": "view=0..4 prime=0..3 cam=0..2 pal=0..4 qual=0..2",
  "14": "view=0..4 pal=0..3 qual=0..2",
  "15": "view=0..4 depth=2..6 pal=0..3 qual=0..2",
  "16": "view=0..4 pal=0..3 qual=0..2",
  "17": "view=0..4 pal=0..3 qual=0..2",
  "18": "view=0..4 primeIdx=0..2 depth=2..6 pal=0..3 qual=0..2",
};
export const DISCRETE_DOMAINS = Object.freeze(Object.fromEntries(Object.entries(DISCRETE_TABLE).map(([e, s]) => [e,
  Object.fromEntries(s.split(" ").map((part) => {
    const [key, range] = part.split("=");
    const [lo, hi] = range.split("..");
    return [key, [Number(lo), hi === "u32" ? U32 : Number(hi)]];
  })),
])));

// CLI-only iteration budgets: [name, fallback, min, max].
export const BUDGETS = Object.freeze({
  "02": ["maxIter", 24, 4, 100000],
  "03": ["iters", 8, 2, 100000],
  "04": ["maxIter", 16, 4, 100000],
  "05": ["iters", 8, 2, 100000],
  "06": ["iters", 8, 2, 100000],
  "08": ["steps", 80, 8, 100000],
});
function budget(entry, p) {
  const [name, def, min, max] = BUDGETS[entry.entry];
  return strictNum(p[name], def, "Entry " + entry.entry + " " + name, { integer: true, min: min, max: max });
}

export function checkSeed(entry, seed) {
  const lo = hasViewerSeed(entry.slug) ? 1 : 0;
  if (typeof seed !== "number" || !Number.isInteger(seed) || seed < lo || seed > U32) {
    throw new Error("Entry " + entry.entry + " seed must be an integer in [" + lo + ", " + U32 + "] (got " + String(seed) + ")");
  }
  return seed;
}

export const WALK_STEPS = 24;
const graphCache = new Map();
function cachedGraph(kind, prime, build) {
  const key = kind + prime;
  if (!graphCache.has(key)) graphCache.set(key, build(prime));
  return graphCache.get(key);
}

export function parseModelFlag(entry, k, raw) {
  const spec = isModelFlag(entry, k);
  if (!spec || (spec.type !== "bool" && spec.type !== "str")) return undefined;
  if (spec.type === "str") return String(raw);
  if (raw === "true" || raw === "1") return true;
  if (raw === "false" || raw === "0") return false;
  throw new Error("Invalid boolean value for parameter " + k + ": " + raw + " (use true or false)");
}

export function isModelFlag(entry, k) {
  const m = MODEL_INPUTS[entry.entry] || {};
  return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null;
}

function modelInput(entry, p, k) {
  const spec = MODEL_INPUTS[entry.entry][k];
  const v = p[k];
  const label = "Entry " + entry.entry + " " + k;
  if (v === undefined || v === null) return spec.def;
  if (spec.type === "bool") {
    if (typeof v !== "boolean") throw new Error(label + " must be a boolean; got: " + String(v));
    return v;
  }
  if (spec.type === "str") {
    if (typeof v !== "string") throw new Error(label + " must be a string; got: " + String(v));
    if (v !== "" && !/^[0-9]+(,[0-9]+)*$/.test(v)) throw new Error(label + " must be a comma-separated list of leaf indices; got: " + v);
    return v;
  }
  return strictNum(v, spec.def, label, { integer: spec.type === "int", min: spec.min, max: spec.max });
}

// Kernel seed for entries whose viewer state carries a seed. The CLI passes a
// resolved seed and removes the copy from params.
function viewerSeed(entry, p, seed) {
  const raw = p.seed != null ? p.seed : (seed == null ? VIEWER_SEED_DEFAULTS[entry.slug] : seed);
  return strictNum(raw, null, "Entry " + entry.entry + " seed", { integer: true, min: 1, max: U32 });
}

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
  const minR2 = Math.max(minR * minR, 0.0225);
  for (let i = 0; i < iters; i++) {
    x = Math.max(-1, Math.min(1, x)) * 2 - x;
    y = Math.max(-1, Math.min(1, y)) * 2 - y;
    z = Math.max(-1, Math.min(1, z)) * 2 - z;
    const r2 = x * x + y * y + z * z;
    if (r2 < minR2) {
      const t = 1 / minR2;
      x *= t; y *= t; z *= t; dr *= t;
    } else if (r2 < 1) {
      const t = 1 / r2;
      x *= t; y *= t; z *= t; dr *= t;
    }
    x = x * scale + 0.35;
    y = y * scale - 0.22;
    z = z * scale + 0.18;
    dr = dr * Math.abs(scale) + 1;
    if (r2 > 256) break;
  }
  return (Math.hypot(x, y, z) - 0.02) / Math.abs(dr);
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
    x -= 2 * Math.floor(0.5 * x + 0.5);
    y -= 2 * Math.floor(0.5 * y + 0.5);
    z -= 2 * Math.floor(0.5 * z + 0.5);
    const k = invScale / Math.max(x * x + y * y + z * z, 0.065);
    x *= k; y *= k; z *= k;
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
  // For lags beyond this trace every delayed sample is in the initial history.
  const histLen = Math.max(16, Math.min(steps * substeps, Math.ceil(delayExact)) + 8);
  const hist = new Float64Array(histLen);
  hist.fill(0.9);
  let head = 0;
  let x = 0.9;
  const mix = ((seed >>> 0) % 97) / 9700;
  const rhs = (xv, xd) => 0.2 * xd / (1 + Math.pow(Math.abs(xd), 10)) - 0.1 * xv + mix;
  function sampleFrac(back) {
    const i0 = Math.floor(back);
    const frac = back - i0;
    // Keep the same interpolation rounding as the filled history.
    if (back >= histLen - 2) return 0.9 * (1 - frac) + 0.9 * frac;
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
  return CATALOG.map((row) => Object.assign({}, row, {
    invariants: invariantIds(row.entry),
    modelInputs: Object.keys(MODEL_INPUTS[row.entry] || {}),
    resultScope: RESULT_SCOPE[row.entry].scope,
  }));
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
  for (const k of Object.keys(MODEL_INPUTS[entry.entry] || {})) if (!names.includes(k)) names.push(k);
  return names;
}

// Full recipe contract for CLI replay: kernel parameters plus viewer-only fields.
export function recipeFieldSpecs(entry) {
  const specs = viewerFieldTypes(entry.slug) || {};
  for (const k of kernelParamNames(entry)) {
    if (!Object.prototype.hasOwnProperty.call(specs, k)) specs[k] = { type: "float", integer: false };
    else if (entry.params.includes(k)) specs[k] = { type: "float", integer: false };
  }
  const discrete = DISCRETE_DOMAINS[entry.entry] || {};
  for (const k of Object.keys(discrete)) specs[k] = { type: "int", integer: true, min: discrete[k][0], max: discrete[k][1] };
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
  for (const k of Object.keys(MODEL_INPUTS[entry.entry] || {})) if (p[k] != null) modelInput(entry, p, k);
  return p;
}

// Discrete kernel inputs that the kernel itself would silently replace.
export function assertKernelDomain(entry, p) {
  const discrete = DISCRETE_DOMAINS[entry.entry] || {};
  for (const k of Object.keys(discrete)) {
    if (p[k] == null) continue;
    strictNum(p[k], 0, "Entry " + entry.entry + " " + k, { integer: true, min: discrete[k][0], max: discrete[k][1] });
  }
  for (const a of CLI_VIEWER_ALIASES[entry.slug] || []) {
    if (p[a.viewer] == null) continue;
    const mapped = recipeToCliParams({ slug: entry.slug, params: { [a.viewer]: p[a.viewer] } })[a.cli];
    if (mapped === undefined) throw new Error("Invalid value for " + a.viewer + ": " + String(p[a.viewer]));
  }
  if (BUDGETS[entry.entry] && p[BUDGETS[entry.entry][0]] != null) budget(entry, p);
  if (entry.entry === "09" || entry.entry === "13") {
    const n = (entry.entry === "09" ? ISO_PRIMES : G2_PRIMES).length;
    const v = p.primeIndex;
    if (v != null && (!Number.isInteger(v) || v < 0 || v >= n)) throw new Error("Entry " + entry.entry + " primeIndex must be an integer in [0, " + (n - 1) + "] (got " + v + ")");
  }
  if (entry.entry === "11" && p.n != null && BLOCK_LENGTHS.indexOf(p.n) < 0) {
    throw new Error("Entry 11 n must be one of " + BLOCK_LENGTHS.join(", ") + " (got " + p.n + ")");
  }
  if (entry.entry === "12") {
    if (p.N != null && DOMAIN_SIZES.indexOf(p.N) < 0) throw new Error("Entry 12 N must be one of " + DOMAIN_SIZES.join(", ") + " (got " + p.N + ")");
    if (p.B != null && BLOWUPS.indexOf(p.B) < 0) throw new Error("Entry 12 B must be one of " + BLOWUPS.join(", ") + " (got " + p.B + ")");
  }
  if (entry.entry === "11" && p.t != null) strictNum(p.t, DEFAULT_T, "Entry 11 t", { integer: true, min: 0, max: MAX_ERROR_WEIGHT });
  if (entry.entry === "18" && p.prime == null && p.primeIdx != null && (p.primeIdx < 0 || p.primeIdx > 2 || !Number.isInteger(p.primeIdx))) {
    throw new Error("Entry 18 primeIdx must be an integer in [0, 2] (got " + p.primeIdx + ")");
  }
  return p;
}

// Validate a recipe and turn it into kernel inputs plus the resolved seed.
export function recipeInputs(raw, explicitEntry, explicitToken) {
  const head = parseRecipeJson(raw);
  if (!head.ok) throw new Error(head.error);
  const recipeToken = head.recipe.slug || head.recipe.entry;
  const entry = resolveEntry(recipeToken);
  if (!entry) throw new Error("unknown recipe entry: " + String(recipeToken));
  if (explicitEntry && explicitEntry.entry !== entry.entry) {
    throw new Error(
      "entry conflict: CLI entry '" + String(explicitToken) + "' (" + explicitEntry.entry + " " + explicitEntry.slug +
      ") does not match --recipe entry '" + String(recipeToken) + "' (" + entry.entry + " " + entry.slug + ")"
    );
  }
  const parsed = parseRecipeJson(raw, { fieldSpecs: recipeFieldSpecs(entry) });
  if (!parsed.ok) throw new Error(parsed.error);
  assertKernelDomain(entry, parsed.recipe.params);
  const params = recipeToCliParams(parsed.recipe);
  // Viewer-only combination checks, using the same defaults a restore uses.
  const idxOf = (a, list, def) => (params[a] == null ? def : list.indexOf(params[a]));
  const dest = applyRecipeToState(entry.entry === "12" ? { nIdx: idxOf("N", DOMAIN_SIZES, 1), bIdx: idxOf("B", BLOWUPS, 1) } : {}, {}, params);
  const combo = checkRecipeCombination(entry.slug, params, dest);
  if (combo) throw new Error(combo);
  if (hasViewerSeed(entry.slug)) delete params.seed;
  return { entry: entry, params: params, seed: parsed.recipe.seed, warnings: parsed.warnings };
}

export function replayRecipe(raw) {
  const r = recipeInputs(raw);
  return flattenRow(runKernel(r.entry, r.params, r.seed));
}

export function runKernel(entry, params, seed) {
  const out = runKernelCore(entry, params, seed);
  const scope = RESULT_SCOPE[entry.entry];
  out.resultScope = scope.scope;
  out.resultNote = scope.note;
  out.unmodeledViewerFields = scope.unmodeled.join(" ");
  // Use the effective kernel inputs, including aliases and omitted defaults.
  // Keep unrelated viewer fields and leave the caller's params untouched.
  const state = { ...params };
  if (entry.entry === "10") state.invC = out.C;
  if (entry.entry === "11") state.errT = out.t;
  if (entry.entry === "12") state.fraudAmp = out.fraudAmp;
  if (entry.entry === "13") state.lazy = out.lazy;
  if (entry.entry === "17") state.depth = out.depth;
  const rel = assessParameterReliability(entry.slug, state);
  out.reliabilityStatus = rel.status;
  if (entry.entry === "02" && out.diverged) {
    // The heuristic describes inputs. A nonfinite orbit overrides a nominal badge.
    if (out.reliabilityStatus === "nominal") out.reliabilityStatus = "caution";
    out.resultNote = "Orbit became nonfinite. The score describes the input gain. This is a " + scope.note + ".";
    // Preserve any finite component and agree with JSON in the CSV output.
    for (const k of ["x", "y", "r"]) if (!Number.isFinite(out[k])) out[k] = null;
  }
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
  const s = seed == null ? 1 : checkSeed(entry, seed);
  assertKernelDomain(entry, p);
  if (entry.entry === "01") {
    const cx = num(p.cx, 0.2816);
    const cy = num(p.cy, 0.0094);
    const maxIter = strictNum(p.maxIter, 220, "Entry 01 maxIter", { integer: true, min: 40, max: 440 });
    return { entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s, cx: cx, cy: cy, maxIter: maxIter, escape: juliaEscape(cx, cy, maxIter) };
  }
  if (entry.entry === "02") {
    const gain = num(p.gain, 1);
    const warp = num(p.warp, 0);
    const maxIter = budget(entry, p);
    const orbit = henonAtanh(gain, warp, maxIter);
    return Object.assign({ entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s, gain: gain, warp: warp, maxIter: maxIter }, orbit, { diverged: !Number.isFinite(orbit.r) });
  }
  if (entry.entry === "03") {
    const scale = num(p.scale, -1.94);
    const minR = num(p.minR, 0.48);
    const iters = budget(entry, p);
    return { entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s, scale: scale, minR: minR, iters: iters, de: mandelboxDE(scale, minR, iters) };
  }
  if (entry.entry === "04") {
    const phase = num(p.phase, 2.55);
    const maxIter = budget(entry, p);
    return { entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s, phase: phase, maxIter: maxIter, escape: quatJulia(phase, maxIter) };
  }
  if (entry.entry === "05") {
    const invScale = num(p.invScale, 1.28);
    const iters = budget(entry, p);
    return Object.assign({ entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s, invScale: invScale, iters: iters }, sphereInvert(invScale, iters));
  }
  if (entry.entry === "06") {
    const cusp = num(p.cusp, 0.52);
    const iters = budget(entry, p);
    return Object.assign({ entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s, cusp: cusp, iters: iters }, h3Fold(cusp, iters));
  }
  if (entry.entry === "07") {
    const skew = strictNum(p.skew, 0.45, "Entry 07 skew", { min: 0, max: 1.8 });
    const basis = buildLweBasis(skew);
    return {
      entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s,
      skew: skew, specB: basis.specB, specBinv: basis.specBinv, specBPower: basis.specBPower,
      sigma: modelInput(entry, p, "sigma"), modQ: modelInput(entry, p, "modQ"),
    };
  }
  if (entry.entry === "08") {
    const tau = strictNum(p.tau, 1.85, "Entry 08 tau", { min: 0.05, max: Number.MAX_SAFE_INTEGER / 40 });
    // The generic slider tolerance must not turn a half-step into delay 0.
    if (tau < 0.05) throw new Error("Entry 08 tau out of range: minimum 0.05");
    const steps = budget(entry, p);
    return Object.assign({ entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s, tau: tau, steps: steps }, mackeyGlass(tau, steps, s));
  }
  if (entry.entry === "09") {
    const idx = strictNum(p.primeIndex, 1, "Entry 09 primeIndex", { integer: true, min: 0, max: ISO_PRIMES.length - 1 });
    const lazy = modelInput(entry, p, "lazy");
    const prime = ISO_PRIMES[idx];
    const g = cachedGraph("09:", prime, buildGraph);
    const report = verifyGraph(g);
    const mix = mixingReport(g, lazy, WALK_STEPS);
    return {
      entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s,
      p: prime, vertices: g.n, expected: expectedVertexCount(prime),
      ok: !!(report && report.ok !== false), lazy: lazy, tvStep: WALK_STEPS, tv: mix.end,
      spine: g.spine.length, log2p: Math.log2(prime),
    };
  }
  if (entry.entry === "10") {
    const C = num(p.C, 0);
    const I = frickeI(0.2, -0.3, 0.4);
    return { entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s, C: C, sampleI: I, residual: I - C };
  }
  if (entry.entry === "11") {
    const seed11 = viewerSeed(entry, p, seed);
    const n = strictNum(p.n, HQC_N, "Entry 11 n", { integer: true });
    if (BLOCK_LENGTHS.indexOf(n) < 0) throw new Error("Entry 11 n must be one of " + BLOCK_LENGTHS.join(", ") + " (got " + n + ")");
    const t = strictNum(p.t, DEFAULT_T, "Entry 11 t", { integer: true, min: 0, max: MAX_ERROR_WEIGHT });
    const decoder = modelInput(entry, p, "decoder");
    const alpha = modelInput(entry, p, "alpha");
    const code = cachedGraph("11:", n, (len) => buildCode(len, TAP_WEIGHT));
    const dec = createHqcRun(code, t, seed11, decoder, alpha);
    const tel = finishHqcRun(dec);
    return {
      entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: seed11,
      n: n, t: t, decoder: decoder, alpha: alpha, wt: tel.t, syndromeWeight: hammingWeight(dec.s),
      recovered: tel.err === 0, residual: tel.sres, iter: tel.iter, err: tel.err, status: tel.status,
    };
  }
  if (entry.entry === "12") {
    const seed12 = viewerSeed(entry, p, seed);
    const N = strictNum(p.N, DEFAULT_N, "Entry 12 N", { integer: true });
    const B = strictNum(p.B, DEFAULT_B, "Entry 12 B", { integer: true });
    assertKernelDomain(entry, { N: N, B: B });
    const st = { seed: seed12 };
    for (const k of Object.keys(MODEL_INPUTS["12"])) if (k !== "seed") st[k] = modelInput(entry, p, k);
    if (st.fraudList) {
      for (const leaf of st.fraudList.split(",").map(Number)) {
        if (leaf >= N) throw new Error("Entry 12 fraudList leaf " + leaf + " is outside N=" + N);
      }
    }
    if (st.fraudOn && !st.fraudList && st.fraudIdx >= N) {
      throw new Error("Entry 12 fraudIdx " + st.fraudIdx + " is outside N=" + N);
    }
    const inst = buildViewerInstance(N, B, st, fraudMaskFromState(N, st.fraudList, st.fraudOn, st.fraudIdx));
    return {
      entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: inst.seed,
      N: inst.N, B: inst.B, D: inst.D, R: inst.R, apexStd: inst.apexStd, status: inst.status,
      mode: friModeName(inst), highDegree: inst.highDegree, alphaPhase: inst.alphaPhase,
      querySeed: inst.querySeed, queries: inst.queries.join(","), queryErr: inst.queryErr,
      fraudLeaves: inst.frauds.map((f) => f.index).join(","),
      fraudAmp: inst.frauds.length ? st.fraudAmp : 0,
    };
  }
  if (entry.entry === "13") {
    const idx = strictNum(p.primeIndex, 1, "Entry 13 primeIndex", { integer: true, min: 0, max: G2_PRIMES.length - 1 });
    const lazy = modelInput(entry, p, "lazy");
    const view = modelInput(entry, p, "view");
    const prime = G2_PRIMES[idx];
    const g = cachedGraph("13:", prime, buildG2);
    const walk = canonicalWalk(g, lazy, WALK_STEPS, view);
    return {
      entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s,
      p: prime, vertices: g.n, mass: walk.massSum, jacobian: firstJacobian(g), view: view, impulse: walk.start,
      nJ: g.nJ, nE: g.nE, splitEdges: g.splitEdges,
      lazy: lazy, walkStep: walk.t, splitMass: walk.splitMass,
    };
  }
  if (entry.entry === "15") {
    const depth = strictNum(p.depth, 4, "Entry 15 depth", { integer: true, min: 2, max: 6 });
    const forsReuse = strictNum(p.forsReuse, 0, "Entry 15 forsReuse", { min: 0, max: 1 });
    const m = slhMetrics(depth, forsReuse, modelInput(entry, p, "avalanche"));
    return {
      entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s,
      depth: m.depth, forsReuse, avalanche: m.avalancheParam, leaves: m.leaves, rootHex: m.rootHex, authOk: m.authOk,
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
    const depth = strictNum(p.depth, 1.5, "Entry 17 depth", { min: 0, max: 12 });
    const baseNoise = strictNum(p.baseNoise, 2.4, "Entry 17 baseNoise", { min: 0.5, max: 12 });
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
  const twist = strictNum(p.twist, 1.08, "Entry 14 twist", { min: 0, max: 1.35 });
  const whip = strictNum(p.whip, 0, "Entry 14 whip", { min: 0, max: 1 });
  const vinegar = modelInput(entry, p, "vinegar");
  const vAnchor = modelInput(entry, p, "vAnchor");
  const tel = uovTelemetry(twist, whip, [vAnchor, vinegar]);
  return {
    entry: entry.entry, slug: entry.slug, kernel: entry.kernel, seed: s,
    twist: twist, whip: whip, vinegar: vinegar, vAnchor: vAnchor,
    secretMOO: tel.secretMOO,
    publicMOO: tel.publicMOO,
    hiddenMOO: tel.hiddenMOO,
    oilResidual: tel.oilResidual,
    publicEval: evalPublic([0.2, -0.1, 0.3, 0.05], twist, whip),
    mqRank: mqRank(twist, whip),
    mqDegree: tel.mqDegree,
    rank: tel.mqRank,
    mayoOilDim: tel.oilDim,
    schematicOilWidth: tel.schematicOilWidth,
    oilDimInteger: tel.oilDimInteger,
    // A singular oil system has no residual; JSON cannot carry Infinity.
    linearResidual: Number.isFinite(tel.linearResidual) ? tel.linearResidual : null,
    // ok only when the square 2x2 oil system is nonsingular and the residual
    // of all three rows is within tolerance.
    linearSolvable: tel.linearSolvable === true,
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
