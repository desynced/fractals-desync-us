/* v1.8.0 Custom Recipe Runner core.
 * Deterministic, dependency-light kernels for user-defined recipes:
 *   entry-04: quaternion Julia q^2 + c, SVD-LYAP-04-v2 stepwise Lyapunov ratios
 *   entry-07: LWE-style 2D lattice decoding (rounding vs Babai nearest plane)
 *   entry-11: HQC-style GF(2) quasi-cyclic syndrome decoding (bit flipping)
 * Every receipt is tagged origin "custom-user-recipe" with a CUSTOM-xx recipeId,
 * so it can never collide with or spoof a frozen EXP-xx-001 baseline record.
 * Runs identically in Node and in the browser Web Worker. No eval, no storage,
 * no network. Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { computeSvdLyapunovStepwise } from "./svd-lyapunov.js";
import { createPrng } from "../experiments/prng.js";
import { sha256Hex } from "../experiments/provenance.js";

export const CUSTOM_RUNNER_VERSION = "1.0.0";
export const CUSTOM_ORIGIN = "custom-user-recipe";
export const DEFAULT_TIMEOUT_MS = 5000;
export const MAX_TIMEOUT_MS = 15000;
export const MAX_RECIPE_BYTES = 16384;
export const MAX_LABEL_LENGTH = 64;

export const CUSTOM_KERNELS = Object.freeze({
  "entry-04": Object.freeze({
    entry: "04",
    title: "Entry 04: Quaternion Julia 4D SVD Lyapunov",
    params: Object.freeze({
      q0: { type: "vec4", min: -4, max: 4, default: [0.3, 0.5, -0.2, 0.7] },
      c: { type: "vec4", min: -4, max: 4, default: [-0.2, 0.6, 0.2, 0.1] },
      steps: { type: "integer", min: 1, max: 64, default: 8 },
      samples: { type: "integer", min: 1, max: 64, default: 8 },
      seed: { type: "integer", min: 0, max: 4294967295, default: 7 },
    }),
  }),
  "entry-07": Object.freeze({
    entry: "07",
    title: "Entry 07: LWE Lattice Horizon (2D decoding)",
    params: Object.freeze({
      skew: { type: "integer", min: 0, max: 24, default: 6 },
      sigma: { type: "number", min: 0, max: 2, default: 0.3 },
      samples: { type: "integer", min: 1, max: 512, default: 64 },
      seed: { type: "integer", min: 0, max: 4294967295, default: 7 },
    }),
  }),
  "entry-11": Object.freeze({
    entry: "11",
    title: "Entry 11: HQC Syndrome Decoding (GF(2) bit flipping)",
    params: Object.freeze({
      n: { type: "integer", min: 9, max: 31, default: 15 },
      errorWeight: { type: "integer", min: 1, max: 6, default: 2 },
      maxIterations: { type: "integer", min: 1, max: 32, default: 10 },
      samples: { type: "integer", min: 1, max: 512, default: 64 },
      seed: { type: "integer", min: 0, max: 4294967295, default: 7 },
    }),
  }),
});

export function canonicalJson(value) {
  if (value === null) return "null";
  const t = typeof value;
  if (t === "number") {
    if (!Number.isFinite(value)) throw new TypeError("canonicalJson: non-finite number");
    return JSON.stringify(value === 0 ? 0 : value);
  }
  if (t === "string" || t === "boolean") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (t === "object") {
    const keys = Object.keys(value).sort();
    return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalJson(value[k])).join(",") + "}";
  }
  throw new TypeError("canonicalJson: unsupported " + t);
}

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function finiteNumber(v) {
  return typeof v === "number" && Number.isFinite(v);
}

/* Validates and normalizes a custom recipe. Returns { ok, recipe, errors }. */
export function validateCustomRecipe(input) {
  const errors = [];
  let raw = input;
  if (typeof raw === "string") {
    if (raw.length > MAX_RECIPE_BYTES) return { ok: false, recipe: null, errors: ["recipe: payload exceeds " + MAX_RECIPE_BYTES + " characters"] };
    try { raw = JSON.parse(raw); } catch (e) { return { ok: false, recipe: null, errors: ["recipe: malformed JSON (" + e.message + ")"] }; }
  }
  if (!isPlainObject(raw)) return { ok: false, recipe: null, errors: ["recipe: must be a JSON object"] };
  try {
    if (JSON.stringify(raw).length > MAX_RECIPE_BYTES) errors.push("recipe: payload exceeds " + MAX_RECIPE_BYTES + " characters");
  } catch (_) { errors.push("recipe: not serializable"); }
  for (const k of Object.keys(raw)) {
    if (["kernel", "params", "label", "origin", "runnerVersion"].indexOf(k) < 0) errors.push("recipe." + k + ": unknown field");
  }
  if (raw.origin !== undefined && raw.origin !== CUSTOM_ORIGIN) errors.push("recipe.origin: must be \"" + CUSTOM_ORIGIN + "\" when present");
  const kernel = raw.kernel;
  if (typeof kernel !== "string" || !Object.prototype.hasOwnProperty.call(CUSTOM_KERNELS, kernel)) {
    errors.push("recipe.kernel: unknown kernel " + JSON.stringify(kernel === undefined ? null : kernel) + " (expected entry-04, entry-07, or entry-11)");
    return { ok: false, recipe: null, errors };
  }
  const spec = CUSTOM_KERNELS[kernel];
  const params = raw.params === undefined ? {} : raw.params;
  if (!isPlainObject(params)) {
    errors.push("recipe.params: must be an object");
    return { ok: false, recipe: null, errors };
  }
  for (const k of Object.keys(params)) {
    if (!Object.prototype.hasOwnProperty.call(spec.params, k)) errors.push("params." + k + ": unknown parameter for " + kernel);
  }
  const out = {};
  for (const name of Object.keys(spec.params)) {
    const s = spec.params[name];
    const v = params[name] === undefined ? s.default : params[name];
    if (s.type === "vec4") {
      if (!Array.isArray(v) || v.length !== 4) { errors.push("params." + name + ": must be an array of 4 finite numbers"); continue; }
      const arr = [];
      for (let i = 0; i < 4; i++) {
        const x = v[i];
        if (!finiteNumber(x)) { errors.push("params." + name + "[" + i + "]: must be a finite number (got " + describe(x) + ")"); continue; }
        if (x < s.min || x > s.max) { errors.push("params." + name + "[" + i + "]: " + x + " is out of bounds [" + s.min + ", " + s.max + "]"); continue; }
        arr.push(x === 0 ? 0 : x);
      }
      out[name] = arr;
    } else {
      if (!finiteNumber(v)) { errors.push("params." + name + ": must be a finite number (got " + describe(v) + ")"); continue; }
      if (s.type === "integer" && !Number.isInteger(v)) { errors.push("params." + name + ": must be an integer"); continue; }
      if (v < s.min || v > s.max) { errors.push("params." + name + ": " + v + " is out of bounds [" + s.min + ", " + s.max + "]"); continue; }
      out[name] = v === 0 ? 0 : v;
    }
  }
  let label = raw.label === undefined ? "" : raw.label;
  if (typeof label !== "string") { errors.push("recipe.label: must be a string"); label = ""; }
  else if (label.length > MAX_LABEL_LENGTH) errors.push("recipe.label: longer than " + MAX_LABEL_LENGTH + " characters");
  if (errors.length) return { ok: false, recipe: null, errors };
  return { ok: true, recipe: { origin: CUSTOM_ORIGIN, runnerVersion: CUSTOM_RUNNER_VERSION, kernel, label, params: out }, errors: [] };
}

function describe(x) {
  if (typeof x === "number") return String(x);
  if (typeof x === "string") return "string " + JSON.stringify(x.slice(0, 32));
  if (x === null) return "null";
  if (Array.isArray(x)) return "array";
  return typeof x;
}

function round12(x) {
  if (x === null || x === undefined || !Number.isFinite(x)) return null;
  return Number(x.toPrecision(12));
}

function runEntry04(p) {
  const rng = createPrng(p.seed, 4);
  const rows = [];
  let okCount = 0, boundCount = 0;
  for (let s = 0; s < p.samples; s++) {
    const q0 = s === 0 ? p.q0.slice() : p.q0.map((x) => Math.max(-4, Math.min(4, x + (rng.nextFloat() - 0.5) * 0.25)));
    const r = computeSvdLyapunovStepwise(q0, p.c, p.steps);
    if (r.status === "OK") okCount++;
    if (r.boundHolds) boundCount++;
    rows.push({
      sample: s,
      q0: q0.map(round12),
      status: r.status,
      steps: r.steps,
      logSigmaMax: round12(r.logSigmaMax),
      logD: round12(r.logD),
      ratioRn: round12(r.ratioRn),
      lowerRatio: round12(r.lowerRatio),
      boundHolds: !!r.boundHolds,
    });
  }
  return {
    summary: { samples: p.samples, statusOk: okCount, boundHolds: boundCount, method: "SVD-LYAP-04-v2" },
    rows,
  };
}

function runEntry07(p) {
  const rng = createPrng(p.seed, 7);
  // Skewed basis B = [[1, skew], [0, 1]] of Z^2, columns as rows here.
  const k = p.skew;
  let roundingFail = 0, babaiFail = 0;
  const rows = [];
  for (let s = 0; s < p.samples; s++) {
    const z1 = rng.nextInt(17) - 8, z2 = rng.nextInt(17) - 8;
    // lattice point v = z1 * (1, 0) + z2 * (skew, 1)
    const vx = z1 + k * z2, vy = z2;
    const e1 = (rng.nextFloat() * 2 - 1) * p.sigma, e2 = (rng.nextFloat() * 2 - 1) * p.sigma;
    const yx = vx + e1, yy = vy + e2;
    // Rounding in skewed basis coordinates: B^-1 y = (yx - k * yy, yy)
    const r2 = Math.round(yy), r1 = Math.round(yx - k * yy);
    const roundOk = r1 === z1 && r2 === z2;
    // Babai nearest plane on the skewed basis (same lattice, Gram-Schmidt of columns b1=(1,0), b2=(k,1)).
    const c2 = yy; // <y, b2*> / <b2*, b2*>, b2* = (0, 1)
    const mu2 = Math.round(c2);
    const remx = yx - mu2 * k, remy = yy - mu2;
    const mu1 = Math.round(remx);
    const babaiOk = mu1 === z1 && mu2 === z2;
    if (!roundOk) roundingFail++;
    if (!babaiOk) babaiFail++;
    rows.push({ sample: s, planted: [z1, z2], noise: [round12(e1), round12(e2)], roundingOk: roundOk, babaiOk: babaiOk, rounding: [r1, r2], babai: [mu1, mu2] });
  }
  return {
    summary: { samples: p.samples, roundingFailures: roundingFail, babaiFailures: babaiFail, lattice: "Z^2 skewed by " + k },
    rows,
  };
}

function gf2Rot(vec, shift, n) {
  const out = new Array(n).fill(0);
  for (let i = 0; i < n; i++) if (vec[i]) out[(i + shift) % n] = 1;
  return out;
}

function syndrome(h, e, n) {
  // H = [rot(h) | I_n]; e = [e0 | e1], length 2n. s = sum_j e0_j rot^j(h) + e1
  const s = new Array(n).fill(0);
  for (let j = 0; j < n; j++) {
    if (e[j]) { const r = gf2Rot(h, j, n); for (let i = 0; i < n; i++) s[i] ^= r[i]; }
    s[j] ^= e[n + j];
  }
  return s;
}

function weight(v) { let w = 0; for (const x of v) w += x; return w; }

function runEntry11(p) {
  const rng = createPrng(p.seed, 11);
  const n = p.n;
  // Fixed quasi-cyclic generator polynomial with weight 3 (or 5 for larger n).
  const h = new Array(n).fill(0);
  const positions = n >= 21 ? [0, 1, 4, 9, 15] : [0, 1, 4];
  for (const q of positions) h[q % n] = 1;
  let success = 0;
  const rows = [];
  for (let s = 0; s < p.samples; s++) {
    const e = new Array(2 * n).fill(0);
    let placed = 0;
    while (placed < p.errorWeight) { const j = rng.nextInt(2 * n); if (!e[j]) { e[j] = 1; placed++; } }
    const syn = syndrome(h, e, n);
    // Gallager-style bit flipping on the estimated error.
    const est = new Array(2 * n).fill(0);
    let cur = syn.slice();
    let iters = 0;
    while (weight(cur) > 0 && iters < p.maxIterations) {
      iters++;
      const flip = [];
      // For each position compute unsatisfied checks.
      for (let j = 0; j < n; j++) {
        const r = gf2Rot(h, j, n);
        let unsat = 0, deg = 0;
        for (let i = 0; i < n; i++) if (r[i]) { deg++; unsat += cur[i]; }
        if (unsat * 2 > deg) flip.push(j);
      }
      for (let i = 0; i < n; i++) if (cur[i]) flip.push(n + i);
      if (flip.length === 0) break;
      for (const j of flip) est[j] ^= 1;
      cur = syndrome(h, est, n);
      for (let i = 0; i < n; i++) cur[i] ^= syn[i];
    }
    const ok = weight(cur) === 0 && est.every((x, i) => x === e[i]);
    if (ok) success++;
    rows.push({ sample: s, errorWeight: weight(e), iterations: iters, syndromeWeightAfter: weight(cur), recovered: ok });
  }
  return { summary: { samples: p.samples, recovered: success, n, codeLength: 2 * n, hWeight: weight(h) }, rows };
}

/* Runs a validated or raw recipe. Returns { ok, errors, receipt, result }. */
export function runCustomRecipe(input) {
  const v = validateCustomRecipe(input);
  if (!v.ok) return { ok: false, status: "INVALID_RECIPE", errors: v.errors, receipt: null, result: null };
  const recipe = v.recipe;
  const recipeHash = sha256Hex(canonicalJson(recipe));
  let body;
  if (recipe.kernel === "entry-04") body = runEntry04(recipe.params);
  else if (recipe.kernel === "entry-07") body = runEntry07(recipe.params);
  else body = runEntry11(recipe.params);
  const entry = CUSTOM_KERNELS[recipe.kernel].entry;
  const recipeId = "CUSTOM-" + entry + "-" + recipeHash.slice(0, 12);
  const result = {
    origin: CUSTOM_ORIGIN,
    runnerVersion: CUSTOM_RUNNER_VERSION,
    recipeId,
    kernel: recipe.kernel,
    label: recipe.label,
    params: recipe.params,
    summary: body.summary,
    rows: body.rows,
  };
  const resultHash = sha256Hex(canonicalJson(result));
  const receipt = {
    origin: CUSTOM_ORIGIN,
    runnerVersion: CUSTOM_RUNNER_VERSION,
    recipeId,
    kernel: recipe.kernel,
    recipeHash,
    resultHash,
    hashAlgorithm: "SHA-256 over canonical sorted-key JSON",
    note: "Custom user recipe. Not a frozen EXP-" + entry + "-001 baseline record.",
  };
  return { ok: true, status: "OK", errors: [], recipe, receipt, result };
}

export function exportRecipeJson(recipe) {
  const v = validateCustomRecipe(recipe);
  if (!v.ok) throw new Error(v.errors.join("; "));
  return JSON.stringify(v.recipe, null, 2) + "\n";
}

/* M1: neutralize spreadsheet formula injection. A string cell whose first
 * non-tab/CR character is =, +, -, or @, or which starts with a tab or CR,
 * is prefixed with a single quote before CSV quoting. */
export function neutralizeCsvCell(value) {
  let s = value === null || value === undefined ? "" : String(value);
  if (typeof value === "string" && (/^[\t\r ]*[=+\-@]/.test(s) || /^[\t\r]/.test(s))) s = "'" + s;
  if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function resultToCsv(run) {
  if (!run || !run.ok) throw new Error("resultToCsv expects a successful run");
  const res = run.result, rc = run.receipt;
  const lines = [];
  lines.push(["# origin", CUSTOM_ORIGIN].map(neutralizeCsvCell).join(","));
  lines.push(["# recipeId", rc.recipeId].map(neutralizeCsvCell).join(","));
  lines.push(["# kernel", res.kernel].map(neutralizeCsvCell).join(","));
  lines.push(["# label", res.label].map(neutralizeCsvCell).join(","));
  lines.push(["# recipeHash", rc.recipeHash].map(neutralizeCsvCell).join(","));
  lines.push(["# resultHash", rc.resultHash].map(neutralizeCsvCell).join(","));
  const cols = ["sample"];
  for (const row of res.rows) for (const k of Object.keys(row)) if (cols.indexOf(k) < 0) cols.push(k);
  lines.push(cols.map(neutralizeCsvCell).join(","));
  for (const row of res.rows) {
    lines.push(cols.map((c) => {
      const v = row[c];
      return neutralizeCsvCell(Array.isArray(v) ? v.join(" ") : v);
    }).join(","));
  }
  return lines.join("\n") + "\n";
}
