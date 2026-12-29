/* v2.0.0 Custom Recipe Runner core (all 14 entries).
 * Deterministic, dependency-light kernels for user-defined recipes across
 * Entries 01 through 14. Every receipt is tagged origin "custom-user-recipe"
 * with a CUSTOM-xx recipeId, so it can never collide with or spoof a frozen
 * EXP-xx-001 baseline record.
 * Runs identically in Node and in the browser Web Worker. No eval, no storage,
 * no network. Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { computeSvdLyapunovStepwise } from "./svd-lyapunov.js";
import { createPrng } from "../experiments/prng.js";
import { sha256Hex } from "../experiments/provenance.js";
import {
  integrateMG, MG_HERMITE_METHOD_ID, MG_FROZEN_METHOD_ALIAS,
  MG_BASE_STEP_H, MG_ALLOWED_REFINEMENTS, MG_HISTORY_RULE,
} from "./mackey-glass-v2.js";

export const CUSTOM_RUNNER_VERSION = "1.1.0";
export const CUSTOM_RUNNER_HERMITE_VERSION = "1.2.0";
export const CUSTOM_RUNNER_VERSIONS = Object.freeze(["1.1.0", "1.2.0"]);
export { MG_HERMITE_METHOD_ID, MG_FROZEN_METHOD_ALIAS };
export const CUSTOM_ORIGIN = "custom-user-recipe";
export const DEFAULT_TIMEOUT_MS = 5000;
export const MAX_TIMEOUT_MS = 15000;
export const MAX_RECIPE_BYTES = 16384;

/* UTF-8 byte length of a string, shared by every recipe size check. Works in
 * the browser, in workers and in Node. */
const UTF8 = new TextEncoder();
export function utf8ByteLength(text) {
  return UTF8.encode(String(text)).length;
}
export const MAX_LABEL_LENGTH = 64;

export const CUSTOM_KERNELS = Object.freeze({
  "entry-01": Object.freeze({
    entry: "01",
    title: "Entry 01: Twin-Spiral Kleinian Column (Mobius inversion)",
    params: Object.freeze({
      radius: { type: "number", min: 0.4, max: 2.5, default: 1.1 },
      shift: { type: "number", min: -2, max: 2, default: 0.45 },
      steps: { type: "integer", min: 1, max: 64, default: 24 },
      samples: { type: "integer", min: 1, max: 256, default: 32 },
      seed: { type: "integer", min: 0, max: 4294967295, default: 7 },
    }),
  }),
  "entry-02": Object.freeze({
    entry: "02",
    title: "Entry 02: Real Henon Map Companion Exercise (2D map)",
    params: Object.freeze({
      a: { type: "number", min: 0.1, max: 2.0, default: 1.4 },
      b: { type: "number", min: -0.8, max: 0.8, default: 0.3 },
      steps: { type: "integer", min: 4, max: 256, default: 64 },
      samples: { type: "integer", min: 1, max: 128, default: 32 },
      seed: { type: "integer", min: 0, max: 4294967295, default: 7 },
    }),
  }),
  "entry-03": Object.freeze({
    entry: "03",
    title: "Entry 03: Mandelbox Cathedral (box + sphere fold)",
    params: Object.freeze({
      scale: { type: "number", min: -4, max: 4, default: 2.0 },
      minRadius: { type: "number", min: 0.1, max: 1.5, default: 0.5 },
      steps: { type: "integer", min: 1, max: 64, default: 16 },
      samples: { type: "integer", min: 1, max: 256, default: 32 },
      seed: { type: "integer", min: 0, max: 4294967295, default: 7 },
    }),
  }),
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
  "entry-05": Object.freeze({
    entry: "05",
    title: "Entry 05: Apollonian Gasket (Descartes curvature flips)",
    params: Object.freeze({
      k1: { type: "number", min: 0.5, max: 10, default: 1 },
      k2: { type: "number", min: 0.5, max: 10, default: 2 },
      k3: { type: "number", min: 0.5, max: 10, default: 2 },
      depth: { type: "integer", min: 1, max: 32, default: 10 },
      samples: { type: "integer", min: 1, max: 128, default: 32 },
      seed: { type: "integer", min: 0, max: 4294967295, default: 7 },
    }),
  }),
  "entry-06": Object.freeze({
    entry: "06",
    title: "Entry 06: Picard H3 Hyperbolic Folding (PSL(2, Z[i]))",
    params: Object.freeze({
      height: { type: "number", min: 0.1, max: 4, default: 0.6 },
      steps: { type: "integer", min: 1, max: 64, default: 24 },
      samples: { type: "integer", min: 1, max: 256, default: 32 },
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
  "entry-08": Object.freeze({
    entry: "08",
    title: "Entry 08: Mackey-Glass Frozen-Delay RK4 (lag in samples)",
    params: Object.freeze({
      beta: { type: "number", min: 0.1, max: 4, default: 2.0 },
      gamma: { type: "number", min: 0.1, max: 3, default: 1.0 },
      tau: { type: "integer", min: 2, max: 32, default: 10 },
      steps: { type: "integer", min: 8, max: 256, default: 64 },
      samples: { type: "integer", min: 1, max: 64, default: 16 },
      seed: { type: "integer", min: 0, max: 4294967295, default: 7 },
    }),
  }),
  "entry-09": Object.freeze({
    entry: "09",
    title: "Entry 09: Modular Affine-Graph Walk Illustration (mod p)",
    params: Object.freeze({
      p: { type: "integer", min: 11, max: 199, default: 47 },
      steps: { type: "integer", min: 1, max: 64, default: 16 },
      samples: { type: "integer", min: 1, max: 128, default: 32 },
      seed: { type: "integer", min: 0, max: 4294967295, default: 7 },
    }),
  }),
  "entry-10": Object.freeze({
    entry: "10",
    title: "Entry 10: Fricke-Vogt Trace Map (Markov cubic invariant)",
    params: Object.freeze({
      x: { type: "number", min: -5, max: 5, default: 1.2 },
      y: { type: "number", min: -5, max: 5, default: 0.8 },
      z: { type: "number", min: -5, max: 5, default: 0.5 },
      steps: { type: "integer", min: 1, max: 64, default: 16 },
      samples: { type: "integer", min: 1, max: 128, default: 32 },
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
  "entry-12": Object.freeze({
    entry: "12",
    title: "Entry 12: FRI Low-Degree Proximity (Reed-Solomon folding)",
    params: Object.freeze({
      domainSize: { type: "integer", min: 8, max: 64, default: 16 },
      degree: { type: "integer", min: 1, max: 15, default: 3 },
      corruptions: { type: "integer", min: 0, max: 8, default: 0 },
      samples: { type: "integer", min: 1, max: 128, default: 32 },
      seed: { type: "integer", min: 0, max: 4294967295, default: 7 },
    }),
  }),
  "entry-13": Object.freeze({
    entry: "13",
    title: "Entry 13: Richelot (2,2)-Isogeny Splitting (genus-2 mass)",
    params: Object.freeze({
      delta: { type: "number", min: 0, max: 2, default: 0.15 },
      steps: { type: "integer", min: 1, max: 32, default: 8 },
      samples: { type: "integer", min: 1, max: 128, default: 32 },
      seed: { type: "integer", min: 0, max: 4294967295, default: 7 },
    }),
  }),
  "entry-14": Object.freeze({
    entry: "14",
    title: "Entry 14: UOV / MAYO Oil-Space Restriction (quadratic map)",
    params: Object.freeze({
      vinegarDim: { type: "integer", min: 2, max: 12, default: 4 },
      oilDim: { type: "integer", min: 2, max: 12, default: 4 },
      whip: { type: "number", min: 0, max: 1, default: 0.5 },
      samples: { type: "integer", min: 1, max: 128, default: 32 },
      seed: { type: "integer", min: 0, max: 4294967295, default: 7 },
    }),
  }),
});

export const CUSTOM_KERNEL_IDS = Object.freeze(Object.keys(CUSTOM_KERNELS));

export const ENTRY08_HERMITE_PARAMS = Object.freeze({
  beta: { type: "number", min: 0.1, max: 4, default: 2.0 },
  gamma: { type: "number", min: 0.1, max: 3, default: 1.0 },
  tau: { type: "integer", min: 2, max: 32, default: 10 },
  steps: { type: "integer", min: 8, max: 256, default: 64 },
  samples: { type: "integer", min: 1, max: 64, default: 16 },
  seed: { type: "integer", min: 0, max: 4294967295, default: 7 },
  refinement: { type: "integer", min: 1, max: 4, default: 1, allowed: MG_ALLOWED_REFINEMENTS },
});

export const ENTRY08_HERMITE_METHOD_CARD = Object.freeze({
  methodId: MG_HERMITE_METHOD_ID,
  runnerVersion: CUSTOM_RUNNER_HERMITE_VERSION,
  equation: "Scalar Mackey-Glass DDE x' = beta * d / (1 + d^10) - gamma * x with cubic Hermite delayed midpoint on [t_j, t_(j+1)] and constant prehistory x(t) = x0 for t <= 0 (never interpolating across t = 0).",
  units: "Base step H = 0.025, internal step h = H / r (r in {1, 2, 4}), grid-aligned physical lag D = (tau - 1) * H, lag slots L = (tau - 1) * r, horizon T = steps * H.",
  observable: "Final state (finalX) and oscillation span on the common observation grid i = 0, r, ..., steps * r.",
  stoppingRule: "Fixed step count (steps * r internal RK4 steps); aborts with indexed error and no receipt on any nonfinite stage or missing history tag.",
  relationToFrozen: "Scalar numerical companion (MG-HERMITE-08-v2) alongside frozen EXP-08-001 and legacy MG-FROZEN-08-v1. No global error certificate; no claim of reproducing shader geometry, detecting chaos, or proving convergence.",
});

export function getCustomMethodCard(kernel, methodId) {
  if (kernel === "entry-08" && methodId === MG_HERMITE_METHOD_ID) {
    return ENTRY08_HERMITE_METHOD_CARD;
  }
  return CUSTOM_METHOD_CARDS[kernel] || null;
}

export function getKernelParamSpec(kernel, runnerVersion, methodId) {
  if (kernel === "entry-08" && runnerVersion === CUSTOM_RUNNER_HERMITE_VERSION && methodId === MG_HERMITE_METHOD_ID) {
    return ENTRY08_HERMITE_PARAMS;
  }
  return CUSTOM_KERNELS[kernel] ? CUSTOM_KERNELS[kernel].params : null;
}

export function createDefaultEntry08HermiteRecipe(overrides) {
  const o = overrides && typeof overrides === "object" ? overrides : {};
  return {
    origin: CUSTOM_ORIGIN,
    runnerVersion: CUSTOM_RUNNER_HERMITE_VERSION,
    methodId: MG_HERMITE_METHOD_ID,
    kernel: "entry-08",
    label: typeof o.label === "string" ? o.label : "",
    params: Object.assign(
      { beta: 2, gamma: 1, tau: 10, steps: 64, samples: 16, seed: 7, refinement: 1 },
      o.params && typeof o.params === "object" ? o.params : {}
    ),
  };
}

export function copyEntry08AsHermite(recipe) {
  const v = validateCustomRecipe(recipe);
  if (!v.ok) return { ok: false, recipe: null, errors: v.errors };
  if (v.recipe.kernel !== "entry-08") {
    return { ok: false, recipe: null, errors: ["copyEntry08AsHermite requires kernel entry-08"] };
  }
  const p = v.recipe.params;
  const next = {
    origin: CUSTOM_ORIGIN,
    runnerVersion: CUSTOM_RUNNER_HERMITE_VERSION,
    methodId: MG_HERMITE_METHOD_ID,
    kernel: "entry-08",
    label: v.recipe.label,
    params: {
      beta: p.beta,
      gamma: p.gamma,
      tau: p.tau,
      steps: p.steps,
      samples: p.samples,
      seed: p.seed,
      refinement: p.refinement !== undefined ? p.refinement : 1,
    },
  };
  return validateCustomRecipe(next);
}

/* Short method card for every custom kernel: actual recurrence, units,
 * observable, stopping rule, and relation to the frozen EXP-xx-001 entry. */
export const CUSTOM_METHOD_CARDS = Object.freeze({
  "entry-01": Object.freeze({
    equation: "Sphere inversion x -> r^2 x / |x|^2 (r = radius) composed with y-translation by shift mod 4.",
    units: "Euclidean 3D coordinates; finalNorm is dimensionless.",
    observable: "finalNorm and bounded flag (finalNorm < 4).",
    stoppingRule: "Fixed step count (steps).",
    relationToFrozen: "Simplified 3D Mobius-inversion companion; not the frozen EXP-01-001 Kleinian column benchmark.",
  }),
  "entry-02": Object.freeze({
    equation: "Real 2D Henon map x' = 1 - a x^2 + y, y' = b x (no complex atanh or branch test).",
    units: "Dimensionless real coordinates; lyapEstimate in nats/step.",
    observable: "Finite-time tangent Lyapunov estimate (lyapEstimate) and escape status.",
    stoppingRule: "Stops at steps or when |x| > 1e4 or |y| > 1e4.",
    relationToFrozen: "Real Henon companion exercise; frozen EXP-02-001 evaluates the complex Henon-atanh branch.",
  }),
  "entry-03": Object.freeze({
    equation: "3D Mandelbox box fold ([-1, 1]) + sphere fold (minRadius, 1) + scale * x + c.",
    units: "Euclidean 3D coordinates; logDr is log running derivative.",
    observable: "logDr and trapped flag (radius <= 10).",
    stoppingRule: "Stops at steps or when |x|^2 > 100.",
    relationToFrozen: "Companion scalar Mandelbox fold; separate from frozen EXP-03-001.",
  }),
  "entry-04": Object.freeze({
    equation: "Quaternion iteration q_{k+1} = q_k^2 + c with 4x4 real Jacobian product J_n via SVD-LYAP-04-v2.",
    units: "Dimensionless R^4 coordinates; ratioRn = d_n / ||J_n||_2.",
    observable: "ratioRn and sandwich bound check on rows complete and SVD-resolved at requested depth.",
    stoppingRule: "Stops at requested steps or early on overflow/bailout (marked INCOMPLETE; excluded from requested-depth bound count).",
    relationToFrozen: "Uses SVD-LYAP-04-v2 on free-running Float64 orbits; separate from frozen EXP-04-001 scalar surrogate and FINDING-04-001.",
  }),
  "entry-05": Object.freeze({
    equation: "Descartes curvature flip k_i' = 2(sum_{j != i} k_j) - k_i from initial triple (k1, k2, k3).",
    units: "Curvatures (1/radius); descartesRelResid is dimensionless relative residual.",
    observable: "descartesRelResid = |2 sum(k^2) - (sum k)^2| / (sum k)^2.",
    stoppingRule: "Stops at depth or when next curvature > 1e6.",
    relationToFrozen: "Random-walk companion over Descartes quadruples; separate from frozen EXP-05-001.",
  }),
  "entry-06": Object.freeze({
    equation: "Upper half-space H^3 folding: Gaussian integer translation x, y -> x - round(x), y - round(y) and unit-sphere inversion when x^2 + y^2 + t^2 < 1.",
    units: "Poincare upper half-space (x, y, t) with t > 0.",
    observable: "folds, final (x, y, t), iterationExhausted, and full Picard domain predicate (t > 0, |x| <= 0.5, |y| <= 0.5, x^2+y^2+t^2 >= 1, and half-domain cut x > 0 or (x = 0 and y >= 0)).",
    stoppingRule: "Stops when x^2 + y^2 + t^2 >= 1 - 1e-12 or after steps iterations (flagged iterationExhausted).",
    relationToFrozen: "Uses the same full Picard fundamental domain predicate as frozen EXP-06-001 (B40 convention).",
  }),
  "entry-07": Object.freeze({
    equation: "2D skewed lattice v = (z1 + skew*z2, z2) + noise in [-sigma, sigma]^2; compare coordinate rounding vs. Babai nearest-plane.",
    units: "Lattice coordinates; noise in [-sigma, sigma].",
    observable: "roundingOk and babaiOk exact lattice-point recovery.",
    stoppingRule: "Fixed sample count (samples).",
    relationToFrozen: "2D toy companion for Entry 07; separate from frozen EXP-07-001.",
  }),
  "entry-08": Object.freeze({
    equation: "Mackey-Glass dx/dt = beta * x_d / (1 + x_d^10) - gamma * x integrated with dt = 0.025 and frozen-delay RK4 (all 4 substages reuse one ring-buffer slot).",
    units: "dt = 0.025 time units/step; effective lag at step start is (tau - 1) samples = (tau - 1) * dt time units after constant-x0 warm-up.",
    observable: "span = max(x) - min(x) over the run.",
    stoppingRule: "Fixed step count (steps); clamped to x >= 0.",
    relationToFrozen: "Frozen-delay substep approximation (not a history-interpolated DDE solver); separate from frozen EXP-08-001.",
  }),
  "entry-09": Object.freeze({
    equation: "Non-backtracking random walk on a 3-regular modular affine graph modulo p: v -> (2v+1, 3v+2, 5v+3) mod p.",
    units: "Vertex indices mod p; distinctVisited is vertex count.",
    observable: "distinctVisited vertices and returns to start.",
    stoppingRule: "Fixed step count (steps).",
    relationToFrozen: "Modular affine-graph illustration only (not a supersingular Phi_2 isogeny graph; frozen EXP-09-001 computes actual Phi_2 / Velu neighbors).",
  }),
  "entry-10": Object.freeze({
    equation: "Cyclic Fricke-Vogt trace map (x, y, z) -> (y, z, 2yz - x) preserving I(x,y,z) = x^2 + y^2 + z^2 - 2xyz.",
    units: "Dimensionless real traces; maxInvariantDrift is absolute drift |I_k - I_0|.",
    observable: "maxInvariantDrift and overflow flag.",
    stoppingRule: "Stops at steps or when |z'| > 1e8.",
    relationToFrozen: "Float64 companion trace map; separate from frozen EXP-10-001.",
  }),
  "entry-11": Object.freeze({
    equation: "Toy GF(2) cyclic syndrome bit-flipping on length-n binary vector with errorWeight injected flips.",
    units: "Bits over GF(2).",
    observable: "recovered flag (syndrome reduced to zero and exact codeword restored).",
    stoppingRule: "Stops on zero syndrome or after maxIterations.",
    relationToFrozen: "Toy syndrome bit-flipping companion; separate from frozen EXP-11-001.",
  }),
  "entry-12": Object.freeze({
    equation: "Toy Reed-Solomon / FRI degree-d polynomial evaluation on domainSize points with injected corruptions.",
    units: "Field evaluations; consistency boolean.",
    observable: "consistent flag (low-degree folding checks pass).",
    stoppingRule: "Fixed sample count (samples).",
    relationToFrozen: "Toy proximity companion; separate from frozen EXP-12-001.",
  }),
  "entry-13": Object.freeze({
    equation: "3x3 perturbed determinant contraction proxy starting from initial delta.",
    units: "Dimensionless scalar delta.",
    observable: "finalDelta and split event (delta < 1e-6).",
    stoppingRule: "Stops at steps or when delta < 1e-6.",
    relationToFrozen: "Toy splitting proxy companion; separate from frozen EXP-13-001 (which checks genus-2 Richelot formulas).",
  }),
  "entry-14": Object.freeze({
    equation: "Integer quadratic map Q(v, o) with zero Oil-Oil block over Z^(vinegarDim + oilDim).",
    units: "Integer evaluations.",
    observable: "oilVanishingResid = |Q(0, o)| and fixedVinegarLinResid.",
    stoppingRule: "Fixed sample count (samples).",
    relationToFrozen: "Integer oil-subspace companion; separate from frozen EXP-14-001.",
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

function describe(x) {
  if (typeof x === "number") return String(x);
  if (typeof x === "string") return "string " + JSON.stringify(x.slice(0, 32));
  if (x === null) return "null";
  if (Array.isArray(x)) return "array";
  return typeof x;
}

/* Closed dispatch table for (kernel, runnerVersion, methodId).
 * - Legacy 1.1.0 (including unversioned inputs) resolves to { runnerVersion: "1.1.0", methodId: null }
 *   so historical recipes and hashes remain byte-identical.
 * - Entry 08 Hermite requires explicit runnerVersion "1.2.0" AND methodId "MG-HERMITE-08-v2".
 * - All unknown fields, mismatched tuples, implicit upgrades, and unsupported versions fail closed. */
export function resolveCustomDispatch(kernel, rawVersion, rawMethodId) {
  if (!Object.prototype.hasOwnProperty.call(CUSTOM_KERNELS, kernel)) {
    return { ok: false, error: "recipe.kernel: unknown kernel " + JSON.stringify(kernel === undefined ? null : kernel) + " (expected entry-01 through entry-14)" };
  }
  const hasVer = rawVersion !== undefined;
  const hasMethod = rawMethodId !== undefined;
  if (!hasVer && !hasMethod) {
    return { ok: true, runnerVersion: CUSTOM_RUNNER_VERSION, methodId: null, displayMethod: kernel === "entry-08" ? MG_FROZEN_METHOD_ALIAS : null };
  }
  if (hasVer && typeof rawVersion !== "string") {
    return { ok: false, error: "recipe.runnerVersion: must be a string when present" };
  }
  if (hasMethod && typeof rawMethodId !== "string") {
    return { ok: false, error: "recipe.methodId: must be a string when present" };
  }
  if (rawVersion === CUSTOM_RUNNER_VERSION) {
    if (hasMethod) {
      return { ok: false, error: "recipe.methodId: not allowed on runnerVersion 1.1.0 recipes (got " + JSON.stringify(rawMethodId) + ")" };
    }
    return { ok: true, runnerVersion: CUSTOM_RUNNER_VERSION, methodId: null, displayMethod: kernel === "entry-08" ? MG_FROZEN_METHOD_ALIAS : null };
  }
  if (rawVersion === CUSTOM_RUNNER_HERMITE_VERSION) {
    if (kernel !== "entry-08") {
      return { ok: false, error: "recipe.runnerVersion: 1.2.0 is only supported for kernel entry-08 (got " + kernel + ")" };
    }
    if (rawMethodId !== MG_HERMITE_METHOD_ID) {
      return { ok: false, error: "recipe.methodId: runnerVersion 1.2.0 requires methodId \"" + MG_HERMITE_METHOD_ID + "\"" };
    }
    return { ok: true, runnerVersion: CUSTOM_RUNNER_HERMITE_VERSION, methodId: MG_HERMITE_METHOD_ID, displayMethod: MG_HERMITE_METHOD_ID };
  }
  if (!hasVer && hasMethod) {
    return { ok: false, error: "recipe.runnerVersion: required when recipe.methodId is specified (no implicit version upgrade)" };
  }
  return { ok: false, error: "recipe.runnerVersion: unsupported version " + JSON.stringify(rawVersion) + " (supported: 1.1.0, 1.2.0 for entry-08)" };
}

/* Validates and normalizes a custom recipe. Returns { ok, recipe, errors }. */
export function validateCustomRecipe(input) {
  const errors = [];
  let raw = input;
  if (typeof raw === "string") {
    if (utf8ByteLength(raw) > MAX_RECIPE_BYTES) return { ok: false, recipe: null, errors: ["recipe: payload exceeds " + MAX_RECIPE_BYTES + " bytes"] };
    try { raw = JSON.parse(raw); } catch (e) { return { ok: false, recipe: null, errors: ["recipe: malformed JSON (" + e.message + ")"] }; }
  }
  if (!isPlainObject(raw)) return { ok: false, recipe: null, errors: ["recipe: must be a JSON object"] };
  try {
    if (utf8ByteLength(JSON.stringify(raw)) > MAX_RECIPE_BYTES) errors.push("recipe: payload exceeds " + MAX_RECIPE_BYTES + " bytes");
  } catch (_) { errors.push("recipe: not serializable"); }
  for (const k of Object.keys(raw)) {
    if (["kernel", "params", "label", "origin", "runnerVersion", "methodId"].indexOf(k) < 0) errors.push("recipe." + k + ": unknown field");
  }
  if (raw.origin !== undefined && raw.origin !== CUSTOM_ORIGIN) errors.push("recipe.origin: must be \"" + CUSTOM_ORIGIN + "\" when present");
  const kernel = raw.kernel;
  if (typeof kernel !== "string" || !Object.prototype.hasOwnProperty.call(CUSTOM_KERNELS, kernel)) {
    errors.push("recipe.kernel: unknown kernel " + JSON.stringify(kernel === undefined ? null : kernel) + " (expected entry-01 through entry-14)");
    return { ok: false, recipe: null, errors };
  }
  const disp = resolveCustomDispatch(kernel, raw.runnerVersion, raw.methodId);
  if (!disp.ok) {
    errors.push(disp.error);
    return { ok: false, recipe: null, errors };
  }
  const paramSpec = getKernelParamSpec(kernel, disp.runnerVersion, disp.methodId);
  const params = raw.params === undefined ? {} : raw.params;
  if (!isPlainObject(params)) {
    errors.push("recipe.params: must be an object");
    return { ok: false, recipe: null, errors };
  }
  for (const k of Object.keys(params)) {
    if (!Object.prototype.hasOwnProperty.call(paramSpec, k)) errors.push("params." + k + ": unknown parameter for " + kernel + " (" + disp.runnerVersion + ")");
  }
  const out = {};
  for (const name of Object.keys(paramSpec)) {
    const s = paramSpec[name];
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
      if (s.allowed && s.allowed.indexOf(v) < 0) { errors.push("params." + name + ": must be one of [" + s.allowed.join(", ") + "]"); continue; }
      out[name] = v === 0 ? 0 : v;
    }
  }
  let label = raw.label === undefined ? "" : raw.label;
  if (typeof label !== "string") { errors.push("recipe.label: must be a string"); label = ""; }
  else if (label.length > MAX_LABEL_LENGTH) errors.push("recipe.label: longer than " + MAX_LABEL_LENGTH + " characters");
  if (errors.length) return { ok: false, recipe: null, errors };
  const normalized = { origin: CUSTOM_ORIGIN, runnerVersion: disp.runnerVersion, kernel, label, params: out };
  if (disp.methodId !== null) normalized.methodId = disp.methodId;
  return { ok: true, recipe: normalized, errors: [] };
}

function round12(x) {
  if (x === null || x === undefined || !Number.isFinite(x)) return null;
  const r = Number(x.toPrecision(12));
  return Object.is(r, -0) ? 0 : r;
}

function bytesToBase64Url(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  const b64 = typeof btoa === "function" ? btoa(bin) : Buffer.from(bytes).toString("base64");
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(str) {
  if (!/^[A-Za-z0-9-_]+$/.test(str)) return null;
  let b64 = str.replace(/-/g, "+").replace(/_/g, "/");
  while (b64.length % 4) b64 += "=";
  if (typeof atob === "function") {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(b64, "base64"));
}

/* Zero-storage ?recipe= URL sharing encoder/decoder. Always enforces
 * MAX_RECIPE_BYTES and routes through validateCustomRecipe. */
export function encodeRecipeToUrlParam(recipe) {
  const v = validateCustomRecipe(recipe);
  if (!v.ok) throw new Error(v.errors.join("; "));
  const json = canonicalJson(v.recipe);
  if (utf8ByteLength(json) > MAX_RECIPE_BYTES) throw new Error("recipe: payload exceeds " + MAX_RECIPE_BYTES + " bytes");
  const bytes = new TextEncoder().encode(json);
  return bytesToBase64Url(bytes);
}

export function decodeRecipeFromUrlParam(param) {
  if (typeof param !== "string" || param.length === 0) {
    return { ok: false, recipe: null, errors: ["recipe: URL parameter is empty"] };
  }
  const maxEncoded = Math.ceil((MAX_RECIPE_BYTES * 4) / 3) + 8;
  if (param.length > maxEncoded) {
    return { ok: false, recipe: null, errors: ["recipe: URL parameter exceeds size cap"] };
  }
  let text = param;
  if (param.charAt(0) !== "{") {
    const bytes = base64UrlToBytes(param);
    if (!bytes) return { ok: false, recipe: null, errors: ["recipe: malformed base64url parameter"] };
    if (bytes.length > MAX_RECIPE_BYTES) {
      return { ok: false, recipe: null, errors: ["recipe: decoded payload exceeds " + MAX_RECIPE_BYTES + " bytes"] };
    }
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch (_) {
      return { ok: false, recipe: null, errors: ["recipe: invalid UTF-8 in URL parameter"] };
    }
  }
  return validateCustomRecipe(text);
}

function runEntry01(p) {
  const rng = createPrng(p.seed, 1);
  const rows = [];
  let trapped = 0;
  const r2 = p.radius * p.radius;
  for (let s = 0; s < p.samples; s++) {
    let x = (rng.nextFloat() * 2 - 1) * 1.5;
    let y = (rng.nextFloat() * 2 - 1) * 1.5;
    let z = (rng.nextFloat() * 2 - 1) * 1.5;
    let inversions = 0;
    for (let k = 0; k < p.steps; k++) {
      const d2 = x * x + y * y + z * z;
      if (d2 > 1e-9 && d2 < r2) {
        const f = r2 / d2;
        x *= f; y *= f; z *= f;
        inversions++;
      }
      x = ((x + p.shift + 2) % 4 + 4) % 4 - 2;
      y = ((y - p.shift + 2) % 4 + 4) % 4 - 2;
    }
    const norm = Math.sqrt(x * x + y * y + z * z);
    const bounded = norm < 4;
    if (bounded) trapped++;
    rows.push({ sample: s, inversions, finalNorm: round12(norm), bounded });
  }
  return { summary: { samples: p.samples, bounded: trapped, radius: p.radius, shift: p.shift }, rows };
}

function runEntry02(p) {
  const rng = createPrng(p.seed, 2);
  const rows = [];
  let bounded = 0;
  for (let s = 0; s < p.samples; s++) {
    let x = (rng.nextFloat() * 2 - 1) * 0.5;
    let y = (rng.nextFloat() * 2 - 1) * 0.5;
    let vx = 1, vy = 0, lyapSum = 0, escaped = false, stepsRun = 0;
    for (let k = 0; k < p.steps; k++) {
      const jvx = -2 * p.a * x * vx + vy;
      const jvy = p.b * vx;
      const vn = Math.hypot(jvx, jvy);
      if (vn > 0) { lyapSum += Math.log(vn); vx = jvx / vn; vy = jvy / vn; }
      const nx = 1 - p.a * x * x + y;
      const ny = p.b * x;
      x = nx; y = ny;
      stepsRun = k + 1;
      if (!Number.isFinite(x) || Math.abs(x) > 1e4 || Math.abs(y) > 1e4) { escaped = true; break; }
    }
    if (!escaped) bounded++;
    rows.push({ sample: s, stepsRun, escaped, lyapEstimate: round12(lyapSum / Math.max(1, stepsRun)), finalX: escaped ? null : round12(x) });
  }
  return { summary: { samples: p.samples, bounded, a: p.a, b: p.b }, rows };
}

function runEntry03(p) {
  const rng = createPrng(p.seed, 3);
  const rows = [];
  let trapped = 0;
  const minR2 = p.minRadius * p.minRadius;
  for (let s = 0; s < p.samples; s++) {
    const cx = (rng.nextFloat() * 2 - 1) * 2.0;
    const cy = (rng.nextFloat() * 2 - 1) * 2.0;
    const cz = (rng.nextFloat() * 2 - 1) * 2.0;
    let x = cx, y = cy, z = cz, dr = 1, escapeStep = -1;
    for (let k = 0; k < p.steps; k++) {
      x = x > 1 ? 2 - x : (x < -1 ? -2 - x : x);
      y = y > 1 ? 2 - y : (y < -1 ? -2 - y : y);
      z = z > 1 ? 2 - z : (z < -1 ? -2 - z : z);
      const r2 = x * x + y * y + z * z;
      if (r2 < minR2) { const f = 1 / minR2; x *= f; y *= f; z *= f; dr *= f; }
      else if (r2 < 1) { const f = 1 / r2; x *= f; y *= f; z *= f; dr *= f; }
      x = x * p.scale + cx; y = y * p.scale + cy; z = z * p.scale + cz;
      dr = dr * Math.abs(p.scale) + 1;
      if (x * x + y * y + z * z > 100) { escapeStep = k + 1; break; }
    }
    if (escapeStep < 0) trapped++;
    rows.push({ sample: s, escapeStep, trapped: escapeStep < 0, finalRadius: round12(Math.sqrt(x * x + y * y + z * z)), logDr: round12(Math.log(Math.max(1, dr))) });
  }
  return { summary: { samples: p.samples, trapped, scale: p.scale, minRadius: p.minRadius }, rows };
}

function runEntry04(p) {
  const rng = createPrng(p.seed, 4);
  const rows = [];
  let completedCount = 0, resolvedCount = 0, boundCount = 0, incompleteCount = 0, prefixBoundCount = 0, maxCompletedSteps = 0;
  for (let s = 0; s < p.samples; s++) {
    const q0 = s === 0 ? p.q0.slice() : p.q0.map((x) => Math.max(-4, Math.min(4, x + (rng.nextFloat() - 0.5) * 0.25)));
    const r = computeSvdLyapunovStepwise(q0, p.c, p.steps);
    const resolved = r.svdStatus === "OK" && r.maxStretchStatus === "OK";
    const completeAtRequestedDepth = r.status === "OK" && r.steps === p.steps && resolved;
    if (resolved) resolvedCount++;
    if (r.steps > maxCompletedSteps) maxCompletedSteps = r.steps;
    const prefixHolds = r.steps > 0 && resolved ? !!r.boundHolds : null;
    if (completeAtRequestedDepth) {
      completedCount++;
      if (r.boundHolds) boundCount++;
    } else {
      incompleteCount++;
      if (prefixHolds === true) prefixBoundCount++;
    }
    rows.push({
      sample: s,
      q0: q0.map(round12),
      status: r.status,
      svdStatus: r.svdStatus,
      requestedSteps: p.steps,
      steps: r.steps,
      completeAtRequestedDepth,
      logSigmaMax: round12(r.logSigmaMax),
      logD: round12(r.logD),
      ratioRn: round12(r.ratioRn),
      lowerRatio: round12(r.lowerRatio),
      boundHolds: completeAtRequestedDepth ? !!r.boundHolds : null,
      prefixBoundHolds: prefixHolds,
    });
  }
  return {
    summary: {
      samples: p.samples,
      requestedSteps: p.steps,
      completedSamples: completedCount,
      incompleteSamples: incompleteCount,
      resolvedSamples: resolvedCount,
      statusOk: completedCount,
      boundHolds: completedCount > 0 ? boundCount : null,
      prefixBoundHolds: prefixBoundCount,
      maxCompletedSteps,
      method: "SVD-LYAP-04-v2",
    },
    rows,
  };
}

function runEntry05(p) {
  const rng = createPrng(p.seed, 5);
  const rows = [];
  let maxResid = 0;
  const k4Base = p.k1 + p.k2 + p.k3 + 2 * Math.sqrt(p.k1 * p.k2 + p.k2 * p.k3 + p.k3 * p.k1);
  for (let s = 0; s < p.samples; s++) {
    const k = [p.k1, p.k2, p.k3, k4Base];
    for (let d = 0; d < p.depth; d++) {
      const idx = rng.nextInt(4);
      const sumOther = k[0] + k[1] + k[2] + k[3] - k[idx];
      const next = 2 * sumOther - k[idx];
      if (next > 1e6) break;
      k[idx] = next;
    }
    const sum = k[0] + k[1] + k[2] + k[3];
    const sqSum = k[0] * k[0] + k[1] * k[1] + k[2] * k[2] + k[3] * k[3];
    const resid = Math.abs(2 * sqSum - sum * sum) / Math.max(1, sum * sum);
    if (resid > maxResid) maxResid = resid;
    rows.push({ sample: s, maxCurvature: round12(Math.max(k[0], k[1], k[2], k[3])), descartesRelResid: round12(resid) });
  }
  return { summary: { samples: p.samples, maxDescartesRelResid: round12(maxResid), depth: p.depth }, rows };
}

/* Full PSL(2, Z[i]) fundamental domain predicate matching frozen EXP-06 (B40):
 * t > 0, |x| <= 0.5, |y| <= 0.5, x^2 + y^2 + t^2 >= 1, and half-domain cut
 * x > 0 || (x === 0 && y >= 0). */
export function inPicardFundamentalDomain(x, y, t) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(t)) return false;
  const r2 = x * x + y * y + t * t;
  if (!Number.isFinite(r2)) return false;
  return t > 0 && (x > 0 || (x === 0 && y >= 0)) && Math.abs(x) <= 0.5 && Math.abs(y) <= 0.5 && r2 >= 1.0;
}

function runEntry06(p) {
  const rng = createPrng(p.seed, 6);
  const rows = [];
  let totalFolds = 0;
  let insideCount = 0;
  let exhaustedCount = 0;
  for (let s = 0; s < p.samples; s++) {
    let x = (rng.nextFloat() * 2 - 1) * 2.5;
    let y = (rng.nextFloat() * 2 - 1) * 2.5;
    let t = p.height * (0.25 + rng.nextFloat());
    let folds = 0;
    let converged = false;
    for (let k = 0; k < p.steps; k++) {
      x -= Math.round(x);
      y -= Math.round(y);
      const n2 = x * x + y * y + t * t;
      if (n2 >= 1 - 1e-12) { converged = true; break; }
      x = -x / n2;
      y = y / n2;
      t = t / n2;
      folds++;
    }
    const iterationExhausted = !converged;
    const inside = inPicardFundamentalDomain(x, y, t);
    if (inside) insideCount++;
    if (iterationExhausted) exhaustedCount++;
    totalFolds += folds;
    rows.push({
      sample: s,
      folds,
      finalX: round12(x),
      finalY: round12(y),
      finalT: round12(t),
      finalHeight: round12(t),
      iterationExhausted,
      inFundamentalDomain: inside,
    });
  }
  return {
    summary: {
      samples: p.samples,
      inFundamentalDomain: insideCount,
      iterationExhausted: exhaustedCount,
      meanFolds: round12(totalFolds / p.samples),
      initialHeight: p.height,
    },
    rows,
  };
}

function runEntry07(p) {
  const rng = createPrng(p.seed, 7);
  const k = p.skew;
  let roundingFail = 0, babaiFail = 0;
  const rows = [];
  for (let s = 0; s < p.samples; s++) {
    const z1 = rng.nextInt(17) - 8, z2 = rng.nextInt(17) - 8;
    const vx = z1 + k * z2, vy = z2;
    const e1 = (rng.nextFloat() * 2 - 1) * p.sigma, e2 = (rng.nextFloat() * 2 - 1) * p.sigma;
    const yx = vx + e1, yy = vy + e2;
    const r2 = Math.round(yy), r1 = Math.round(yx - k * yy);
    const roundOk = r1 === z1 && r2 === z2;
    const mu2 = Math.round(yy);
    const remx = yx - mu2 * k;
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

/* Mackey-Glass frozen-delay RK4 stepper (dt = 0.025).
 * Ring buffer holds tau slots; after warm-up, the delayed sample read at the
 * start of step k is (tau - 1) steps behind x (lagTime = (tau - 1) * dt).
 * All four RK4 substages reuse that single frozen delayed value. */
export function stepMackeyGlassFrozenDelay(p, initialHistory, initialX) {
  const dt = 0.025;
  const buf = initialHistory.slice(0, p.tau);
  let x = initialX;
  let minX = x, maxX = x, ptr = 0;
  const delayedTrace = [];
  const rhs = (val, delayed) => p.beta * delayed / (1 + Math.pow(delayed, 10)) - p.gamma * val;
  for (let k = 0; k < p.steps; k++) {
    const xd = buf[ptr];
    delayedTrace.push(xd);
    const k1 = rhs(x, xd);
    const k2 = rhs(x + 0.5 * dt * k1, xd);
    const k3 = rhs(x + 0.5 * dt * k2, xd);
    const k4 = rhs(x + dt * k3, xd);
    x = Math.max(0, x + (dt / 6) * (k1 + 2 * k2 + 2 * k3 + k4));
    buf[ptr] = x;
    ptr = (ptr + 1) % p.tau;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
  }
  return { finalX: x, minX, maxX, span: maxX - minX, dt, lagSamples: p.tau - 1, lagTime: round12((p.tau - 1) * dt), delayedTrace };
}

function runEntry08(p) {
  const rng = createPrng(p.seed, 8);
  const rows = [];
  const dt = 0.025;
  let maxSpan = 0;
  for (let s = 0; s < p.samples; s++) {
    const x0 = 0.5 + rng.nextFloat() * 0.8;
    const hist = new Array(p.tau).fill(x0);
    const tr = stepMackeyGlassFrozenDelay(p, hist, x0);
    if (tr.span > maxSpan) maxSpan = tr.span;
    rows.push({ sample: s, x0: round12(x0), finalX: round12(tr.finalX), span: round12(tr.span) });
  }
  return {
    summary: {
      samples: p.samples,
      maxSpan: round12(maxSpan),
      dt,
      tau: p.tau,
      lagSamples: p.tau - 1,
      lagTime: round12((p.tau - 1) * dt),
      historyRule: "constant x0 warm-up; frozen-delay RK4 substages",
    },
    rows,
  };
}

function runEntry08Hermite(p) {
  const rng = createPrng(p.seed, 8);
  const rows = [];
  let maxSpan = 0;
  const r = p.refinement;
  const h = MG_BASE_STEP_H / r;
  const L = (p.tau - 1) * r;
  const D = (p.tau - 1) * MG_BASE_STEP_H;
  const T = p.steps * MG_BASE_STEP_H;
  for (let s = 0; s < p.samples; s++) {
    const x0 = 0.5 + rng.nextFloat() * 0.8;
    const tr = integrateMG(p, x0);
    if (!tr.ok) {
      return { ok: false, error: "entry-08 sample " + s + " step " + tr.step + ": " + tr.error };
    }
    if (tr.span > maxSpan) maxSpan = tr.span;
    rows.push({
      sample: s,
      x0: round12(x0),
      finalX: round12(tr.finalX),
      span: round12(tr.span),
    });
  }
  return {
    ok: true,
    summary: {
      samples: p.samples,
      maxSpan: round12(maxSpan),
      dt: round12(h),
      lagSamples: L,
      lagTime: round12(D),
      horizon: round12(T),
      refinement: r,
      historyRule: MG_HISTORY_RULE,
      observationStride: r,
    },
    rows,
  };
}

function runEntry09(p) {
  const rng = createPrng(p.seed, 9);
  const rows = [];
  const mod = p.p;
  let totalDistinct = 0;
  const neighbors = (v) => [(2 * v + 1) % mod, (3 * v + 2) % mod, (5 * v + 3) % mod];
  for (let s = 0; s < p.samples; s++) {
    let cur = rng.nextInt(mod), prev = -1, returns = 0;
    const start = cur;
    const seen = new Set([cur]);
    for (let k = 0; k < p.steps; k++) {
      const nb = neighbors(cur).filter((u) => u !== prev);
      const next = nb[rng.nextInt(nb.length)];
      prev = cur;
      cur = next;
      seen.add(cur);
      if (cur === start) returns++;
    }
    totalDistinct += seen.size;
    rows.push({ sample: s, start, finalNode: cur, distinctVisited: seen.size, returns });
  }
  return { summary: { samples: p.samples, p: mod, meanDistinct: round12(totalDistinct / p.samples), steps: p.steps }, rows };
}

function runEntry10(p) {
  const rng = createPrng(p.seed, 10);
  const rows = [];
  let maxDrift = 0;
  const fricke = (x, y, z) => x * x + y * y + z * z - 2 * x * y * z;
  for (let s = 0; s < p.samples; s++) {
    const jitter = s === 0 ? 0 : (rng.nextFloat() - 0.5) * 0.2;
    let x = p.x + jitter, y = p.y - jitter, z = p.z + 0.5 * jitter;
    const i0 = fricke(x, y, z);
    let drift = 0, overflow = false;
    for (let k = 0; k < p.steps; k++) {
      const nx = y, ny = z, nz = 2 * y * z - x;
      if (!Number.isFinite(nz) || Math.abs(nz) > 1e8) { overflow = true; break; }
      x = nx; y = ny; z = nz;
      const d = Math.abs(fricke(x, y, z) - i0);
      if (d > drift) drift = d;
    }
    if (drift > maxDrift) maxDrift = drift;
    rows.push({ sample: s, initialInvariant: round12(i0), maxInvariantDrift: round12(drift), overflow });
  }
  return { summary: { samples: p.samples, maxInvariantDrift: round12(maxDrift), steps: p.steps }, rows };
}

function gf2Rot(h, shift, n) {
  const out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = h[(i - shift + n) % n];
  return out;
}

function syndrome(h, e, n) {
  const s = new Array(n).fill(0);
  for (let j = 0; j < n; j++) {
    if (e[j]) { const r = gf2Rot(h, j, n); for (let i = 0; i < n; i++) s[i] ^= r[i]; }
    s[j] ^= e[n + j];
  }
  return s;
}

function weight(v) { let w = 0; for (const x of v) w += x; return w; }

/* H1-new fix: do not flip e_1 bits unconditionally in the same iteration as
 * e_0 majority-vote flips (which caused a 2-cycle oscillation on e_0 errors).
 * Flip e_0 bits exceeding the Gallager majority threshold first; only flip
 * residual e_1 syndrome bits when no e_0 bit exceeds threshold. */
function runEntry11(p) {
  const rng = createPrng(p.seed, 11);
  const n = p.n;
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
    const est = new Array(2 * n).fill(0);
    let cur = syn.slice();
    let iters = 0;
    while (weight(cur) > 0 && iters < p.maxIterations) {
      iters++;
      const flip = [];
      for (let j = 0; j < n; j++) {
        const r = gf2Rot(h, j, n);
        let unsat = 0, deg = 0;
        for (let i = 0; i < n; i++) if (r[i]) { deg++; unsat += cur[i]; }
        if (unsat * 2 > deg) flip.push(j);
      }
      if (flip.length === 0) {
        for (let i = 0; i < n; i++) if (cur[i]) flip.push(n + i);
      }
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

function modPow(base, exp, mod) {
  let r = 1, b = ((base % mod) + mod) % mod, e = exp;
  while (e > 0) { if (e & 1) r = (r * b) % mod; b = (b * b) % mod; e >>= 1; }
  return r;
}

function runEntry12(p) {
  const rng = createPrng(p.seed, 12);
  const P = 257;
  const inv2 = (P + 1) / 2;
  const half = Math.max(4, Math.floor(p.domainSize / 2));
  const rows = [];
  let passedChecks = 0;
  for (let s = 0; s < p.samples; s++) {
    const coeffs = [];
    for (let d = 0; d <= p.degree; d++) coeffs.push(rng.nextInt(P));
    const evalPoly = (x) => {
      let acc = 0, xp = 1;
      for (let d = 0; d < coeffs.length; d++) { acc = (acc + coeffs[d] * xp) % P; xp = (xp * x) % P; }
      return acc;
    };
    const xs = [];
    const pos = [], neg = [];
    for (let i = 1; i <= half; i++) {
      xs.push(i);
      pos.push(evalPoly(i));
      neg.push(evalPoly(P - i));
    }
    let applied = 0;
    while (applied < Math.min(p.corruptions, half)) {
      const idx = rng.nextInt(half);
      pos[idx] = (pos[idx] + 1 + rng.nextInt(P - 1)) % P;
      applied++;
    }
    const alpha = 1 + rng.nextInt(P - 1);
    let mismatches = 0;
    for (let i = 0; i < half; i++) {
      const x = xs[i];
      const invX = modPow(x, P - 2, P);
      const folded = ((((pos[i] + neg[i]) * inv2) % P) + (((alpha * ((pos[i] - neg[i] + P) % P) % P) * inv2 % P) * invX % P)) % P;
      const evenTrue = (evalPoly(x) + evalPoly(P - x)) * inv2 % P;
      const oddTrue = ((evalPoly(x) - evalPoly(P - x) + P) % P) * inv2 % P * invX % P;
      const expected = (evenTrue + alpha * oddTrue) % P;
      if (folded !== expected) mismatches++;
    }
    if (mismatches === 0) passedChecks++;
    rows.push({ sample: s, corruptions: applied, foldMismatches: mismatches, consistent: mismatches === 0 });
  }
  return { summary: { samples: p.samples, consistent: passedChecks, degree: p.degree, corruptions: p.corruptions, fieldMod: P }, rows };
}

function runEntry13(p) {
  const rng = createPrng(p.seed, 13);
  const rows = [];
  let splits = 0;
  for (let s = 0; s < p.samples; s++) {
    let curDelta = p.delta;
    let split = false;
    for (let k = 0; k < p.steps; k++) {
      const g10 = 1, g11 = (rng.nextFloat() - 0.5) * 0.4, g12 = curDelta;
      const g20 = 0, g21 = 1, g22 = (rng.nextFloat() - 0.5) * 0.4;
      const g30 = curDelta, g31 = (rng.nextFloat() - 0.5) * 0.4, g32 = 1;
      const det = g10 * (g21 * g32 - g22 * g31) - g11 * (g20 * g32 - g22 * g30) + g12 * (g20 * g31 - g21 * g30);
      curDelta = Math.abs(det) * 0.5;
      if (curDelta < 1e-6) { split = true; break; }
    }
    if (split) splits++;
    rows.push({ sample: s, finalDelta: round12(curDelta), split });
  }
  return { summary: { samples: p.samples, splitEvents: splits, initialDelta: p.delta, steps: p.steps }, rows };
}

function runEntry14(p) {
  const rng = createPrng(p.seed, 14);
  const rows = [];
  const vDim = p.vinegarDim, oDim = p.oilDim;
  let maxOilResid = 0, maxLinResid = 0;
  for (let s = 0; s < p.samples; s++) {
    const vv = Array.from({ length: vDim }, () => Array.from({ length: vDim }, () => rng.nextInt(5) - 2));
    const vo = Array.from({ length: vDim }, () => Array.from({ length: oDim }, () => rng.nextInt(5) - 2));
    const evalQ = (v, o) => {
      let acc = 0;
      for (let i = 0; i < vDim; i++) {
        for (let j = 0; j < vDim; j++) acc += vv[i][j] * v[i] * v[j];
        for (let j = 0; j < oDim; j++) acc += vo[i][j] * v[i] * o[j];
      }
      return acc;
    };
    const zeroV = new Array(vDim).fill(0);
    const zeroO = new Array(oDim).fill(0);
    const v = Array.from({ length: vDim }, () => rng.nextInt(7) - 3);
    const o1 = Array.from({ length: oDim }, () => rng.nextInt(7) - 3);
    const o2 = Array.from({ length: oDim }, () => rng.nextInt(7) - 3);
    const oSum = o1.map((x, i) => x + o2[i]);
    const oilResid = Math.abs(evalQ(zeroV, o1));
    const q0 = evalQ(v, zeroO);
    const linResid = Math.abs((evalQ(v, oSum) - q0) - ((evalQ(v, o1) - q0) + (evalQ(v, o2) - q0)));
    if (oilResid > maxOilResid) maxOilResid = oilResid;
    if (linResid > maxLinResid) maxLinResid = linResid;
    rows.push({ sample: s, oilVanishingResid: oilResid, fixedVinegarLinResid: linResid, whipScale: round12(oDim * (1 - 0.5 * p.whip)) });
  }
  return { summary: { samples: p.samples, maxOilResid, maxLinResid, vinegarDim: vDim, oilDim: oDim }, rows };
}

const KERNEL_RUNNERS = {
  "entry-01": runEntry01,
  "entry-02": runEntry02,
  "entry-03": runEntry03,
  "entry-04": runEntry04,
  "entry-05": runEntry05,
  "entry-06": runEntry06,
  "entry-07": runEntry07,
  "entry-08": runEntry08,
  "entry-09": runEntry09,
  "entry-10": runEntry10,
  "entry-11": runEntry11,
  "entry-12": runEntry12,
  "entry-13": runEntry13,
  "entry-14": runEntry14,
};

/* Runs a validated or raw recipe. Returns { ok, errors, receipt, result }. */
export function runCustomRecipe(input) {
  const v = validateCustomRecipe(input);
  if (!v.ok) return { ok: false, status: "INVALID_RECIPE", errors: v.errors, receipt: null, result: null };
  const recipe = v.recipe;
  const recipeHash = sha256Hex(canonicalJson(recipe));
  let body;
  if (recipe.kernel === "entry-08" && recipe.runnerVersion === CUSTOM_RUNNER_HERMITE_VERSION && recipe.methodId === MG_HERMITE_METHOD_ID) {
    body = runEntry08Hermite(recipe.params);
    if (!body.ok) {
      return { ok: false, status: "ERROR", errors: [body.error], receipt: null, result: null };
    }
  } else {
    body = KERNEL_RUNNERS[recipe.kernel](recipe.params);
  }
  const entry = CUSTOM_KERNELS[recipe.kernel].entry;
  const recipeId = "CUSTOM-" + entry + "-" + recipeHash.slice(0, 12);
  const result = {
    origin: CUSTOM_ORIGIN,
    runnerVersion: recipe.runnerVersion,
    recipeId,
    kernel: recipe.kernel,
    label: recipe.label,
    params: recipe.params,
    summary: body.summary,
    rows: body.rows,
  };
  if (recipe.methodId) result.methodId = recipe.methodId;
  const resultHash = sha256Hex(canonicalJson(result));
  const receipt = {
    origin: CUSTOM_ORIGIN,
    runnerVersion: recipe.runnerVersion,
    recipeId,
    kernel: recipe.kernel,
    recipeHash,
    resultHash,
    hashAlgorithm: "SHA-256 over canonical sorted-key JSON",
    note: "Custom user recipe. Not a frozen EXP-" + entry + "-001 baseline record.",
  };
  if (recipe.methodId) receipt.methodId = recipe.methodId;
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
