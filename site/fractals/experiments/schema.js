/* Strict recipe and report validator for research experiments
 * (experimentSchemaVersion 1). Pure functions: inputs are never mutated.
 * Each validator returns { ok: true, value } with a normalized deep copy, or
 * { ok: false, errors: [{ path, code, message }] }.
 * Optional extensions / adaptive / manifest slots are reserved for v1.5+
 * (exact algebra, adaptive sweeps, resumable run manifests).
 * Pure ES module. Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { EXPERIMENT_STATUSES, getExperimentById } from "./registry.js";
import { computeRecipeHash, computeDeterministicResultHash } from "./provenance.js";
import { welfordSummary, kahanSumValues, quantileR7, compareResiduals } from "./stats.js";

export const EXPERIMENT_SCHEMA_VERSION = 1;
export const DEFAULT_MAX_SWEEP_POINTS = 10000;
export const SUPPORTED_BACKENDS = Object.freeze(["cpu-f64", "cpu-f32", "webgl2-f32", "cpu-exact", "cpu-mpmath"]);
export const SUPPORTED_PRECISIONS = Object.freeze(["float64", "float32", "exact", "mpmath"]);

/* Compatible precision per backend. */
export const BACKEND_PRECISIONS = Object.freeze({
  "cpu-f64": Object.freeze(["float64"]),
  "cpu-f32": Object.freeze(["float32"]),
  "webgl2-f32": Object.freeze(["float32"]),
  "cpu-exact": Object.freeze(["exact"]),
  "cpu-mpmath": Object.freeze(["mpmath", "float64"]),
});

// Null-prototype copies so hostile backend names ("constructor", "toString",
// "__proto__", ...) can never resolve to inherited Object.prototype members.
const BACKEND_PRECISION_MAP = Object.assign(Object.create(null), BACKEND_PRECISIONS);
const DEFAULT_PRECISION = Object.assign(Object.create(null), {
  "cpu-f64": "float64",
  "cpu-f32": "float32",
  "webgl2-f32": "float32",
  "cpu-exact": "exact",
  "cpu-mpmath": "mpmath",
});

function ownOr(map, key, fallback) {
  return typeof key === "string" && Object.hasOwn(map, key) ? map[key] : fallback;
}

/* Absolute per-field ceilings for recipe budget fields. A recipe budget can
 * never exceed these, even with an authorized override.
 */
export const BUDGET_FIELD_LIMITS = Object.freeze({
  maxSweepPoints: 1000000,
  maxSamples: 1000000000,
  maxReplicates: 100000,
  maxWallMs: 3600000,
});

export const HARD_LIMITS = Object.freeze({
  maxSweepAxes: 16,
  maxSweepPoints: 1000000,
  maxReplicates: 100000,
  maxSamples: 1000000000,
  maxReplicateBudget: 100000,
  maxWallMs: 3600000,
  maxSeed: 0xffffffff,
});

const RECIPE_KEYS = [
  "experimentSchemaVersion", "experimentId", "backend", "precision", "seed",
  "replicates", "sweep", "parameters", "budget", "extensions", "adaptive", "manifest",
];
const SWEEP_AXIS_KEYS = ["name", "values"];
const BUDGET_KEYS = ["maxSweepPoints", "maxSamples", "maxReplicates", "maxWallMs"];
const ADAPTIVE_KEYS = ["enabled", "strategy", "maxRefinements", "tolerance"];
const REPORT_KEYS = [
  "experimentSchemaVersion", "experimentId", "status", "recipe", "recipeHash",
  "resultHash", "sweepPointCount", "sampleCount", "completedSamples", "results",
  "summary", "warnings", "errors", "extensions", "adaptive", "manifest",
  "generatedAt", "elapsedMs", "telemetry",
];
const HEX64 = /^[0-9a-f]{64}$/;

function isPlainObject(v) {
  if (v === null || typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function err(errors, path, code, message) {
  errors.push({ path, code, message });
}

function parseInput(input, errors) {
  if (typeof input !== "string") return { value: input };
  try {
    return { value: JSON.parse(input) };
  } catch (e) {
    err(errors, "$", "MALFORMED_JSON", "input is not valid JSON");
    return { value: undefined, failed: true };
  }
}

/* Walk a JSON-like tree: reject non-finite numbers, unsafe integers, and
 * non-JSON values. Integral numbers must be safe integers.
 */
function checkJsonTree(v, path, errors, depth, ancestors) {
  if (depth > 64) {
    err(errors, path, "TOO_DEEP", "nesting deeper than 64 levels");
    return;
  }
  if (v === null) return;
  const t = typeof v;
  if (t === "boolean" || t === "string") return;
  if (t === "number") {
    if (!Number.isFinite(v)) {
      err(errors, path, "NON_FINITE_NUMBER", "numbers must be finite");
    } else if (Number.isInteger(v) && !Number.isSafeInteger(v)) {
      err(errors, path, "UNSAFE_INTEGER", "integer exceeds Number.MAX_SAFE_INTEGER");
    }
    return;
  }
  if (Array.isArray(v) || isPlainObject(v)) {
    const stack = ancestors || new Set();
    if (stack.has(v)) {
      err(errors, path, "CYCLIC_REFERENCE", "cyclic reference");
      return;
    }
    stack.add(v);
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) {
        if (!(i in v)) err(errors, path + "[" + i + "]", "SPARSE_ARRAY", "sparse array hole");
        else checkJsonTree(v[i], path + "[" + i + "]", errors, depth + 1, stack);
      }
    } else {
      for (const k of Object.keys(v)) checkJsonTree(v[k], path + "." + k, errors, depth + 1, stack);
    }
    stack.delete(v);
    return;
  }
  err(errors, path, "NON_JSON_VALUE", "unsupported value of type " + t);
}

function rejectUnknownKeys(obj, allowed, path, errors) {
  for (const k of Object.keys(obj)) {
    if (!allowed.includes(k)) err(errors, path + "." + k, "UNKNOWN_KEY", "unknown key " + k);
  }
}

function checkSafeIntField(v, path, min, max, errors) {
  if (typeof v !== "number" || !Number.isInteger(v)) {
    err(errors, path, "NOT_INTEGER", "must be an integer");
    return false;
  }
  if (!Number.isSafeInteger(v)) {
    err(errors, path, "UNSAFE_INTEGER", "integer exceeds Number.MAX_SAFE_INTEGER");
    return false;
  }
  if (v < min || v > max) {
    err(errors, path, "OUT_OF_RANGE", "must be in [" + min + ", " + max + "]");
    return false;
  }
  return true;
}

/* Safe deep copy: objects are created with a null prototype and every own key
 * (including "__proto__", "constructor", "toString") is defined as an own data
 * property, so no key can reach Object.prototype or be lost. Inputs are
 * assumed to be acyclic JSON trees (checked by checkJsonTree first).
 */
function defineOwn(obj, key, value) {
  Object.defineProperty(obj, key, { value, enumerable: true, writable: true, configurable: true });
}

function deepCopy(v) {
  if (Array.isArray(v)) return v.map(deepCopy);
  if (isPlainObject(v)) {
    const out = Object.create(null);
    for (const k of Object.keys(v)) defineOwn(out, k, deepCopy(v[k]));
    return out;
  }
  return v;
}

const STRUCTURAL_CODES = Object.freeze([
  "TOO_DEEP", "CYCLIC_REFERENCE", "NON_JSON_VALUE", "SPARSE_ARRAY", "NON_FINITE_NUMBER", "UNSAFE_INTEGER",
]);

function hasStructuralError(errors) {
  return errors.some((e) => STRUCTURAL_CODES.includes(e.code));
}

function validateOptionalSlots(obj, path, errors) {
  for (const slot of ["extensions", "manifest"]) {
    if (obj[slot] !== undefined && !isPlainObject(obj[slot])) {
      err(errors, path + "." + slot, "NOT_OBJECT", slot + " must be an object when present");
    }
  }
  if (obj.adaptive !== undefined) {
    if (!isPlainObject(obj.adaptive)) {
      err(errors, path + ".adaptive", "NOT_OBJECT", "adaptive must be an object when present");
    } else {
      const a = obj.adaptive;
      rejectUnknownKeys(a, ADAPTIVE_KEYS, path + ".adaptive", errors);
      if (a.enabled !== undefined && typeof a.enabled !== "boolean") {
        err(errors, path + ".adaptive.enabled", "NOT_BOOLEAN", "enabled must be boolean");
      } else if (a.enabled === true) {
        err(errors, path + ".adaptive.enabled", "ADAPTIVE_NOT_IMPLEMENTED",
          "adaptive execution is not implemented in this build; use adaptive.enabled false or omit adaptive");
      }
      if (a.strategy !== undefined && typeof a.strategy !== "string") {
        err(errors, path + ".adaptive.strategy", "NOT_STRING", "strategy must be a string");
      }
      if (a.maxRefinements !== undefined) {
        checkSafeIntField(a.maxRefinements, path + ".adaptive.maxRefinements", 0, 1000000, errors);
      }
      if (a.tolerance !== undefined && (typeof a.tolerance !== "number" || !Number.isFinite(a.tolerance) || a.tolerance < 0)) {
        err(errors, path + ".adaptive.tolerance", "OUT_OF_RANGE", "tolerance must be a finite non-negative number");
      }
    }
  }
}

/* options (optional): { allowBudgetOverride: true } lets a caller that is
 * explicitly authorized raise budget fields above the registry entry's
 * operational ceiling, but never above BUDGET_FIELD_LIMITS.
 */
function validateRecipeObject(r, errors, path, options) {
  const allowBudgetOverride = !!(options && options.allowBudgetOverride === true);
  if (!isPlainObject(r)) {
    err(errors, path, "NOT_OBJECT", "recipe must be an object");
    return null;
  }
  checkJsonTree(r, path, errors, 0);
  if (hasStructuralError(errors)) return null;
  rejectUnknownKeys(r, RECIPE_KEYS, path, errors);

  if (r.experimentSchemaVersion !== EXPERIMENT_SCHEMA_VERSION) {
    err(errors, path + ".experimentSchemaVersion", "INVALID_SCHEMA_VERSION",
      "experimentSchemaVersion must be " + EXPERIMENT_SCHEMA_VERSION);
  }

  const exp = typeof r.experimentId === "string" ? getExperimentById(r.experimentId) : null;
  if (!exp) err(errors, path + ".experimentId", "UNKNOWN_EXPERIMENT", "unknown experimentId");

  const backend = r.backend === undefined ? "cpu-f64" : r.backend;
  if (typeof backend !== "string" || !SUPPORTED_BACKENDS.includes(backend)) {
    err(errors, path + ".backend", "UNSUPPORTED_BACKEND", "unsupported backend");
  } else if (exp && !exp.backends.includes(backend)) {
    err(errors, path + ".backend", "BACKEND_NOT_ALLOWED", "backend not offered by " + exp.id);
  }
  const precision = r.precision === undefined
    ? ownOr(DEFAULT_PRECISION, backend, null)
    : r.precision;
  if (typeof precision !== "string" || !SUPPORTED_PRECISIONS.includes(precision)) {
    err(errors, path + ".precision", "UNSUPPORTED_PRECISION", "unsupported precision");
  } else if (ownOr(BACKEND_PRECISION_MAP, backend, null) && !ownOr(BACKEND_PRECISION_MAP, backend, []).includes(precision)) {
    err(errors, path + ".precision", "BACKEND_PRECISION_MISMATCH",
      "precision " + precision + " is incompatible with backend " + backend);
  }

  const seed = r.seed === undefined ? 0 : r.seed;
  checkSafeIntField(seed, path + ".seed", 0, HARD_LIMITS.maxSeed, errors);

  const replicates = r.replicates === undefined ? 1 : r.replicates;
  checkSafeIntField(replicates, path + ".replicates", 1, HARD_LIMITS.maxReplicates, errors);

  // Operational ceilings: the registry entry's defaultBudget (falling back to
  // the schema defaults). Imported recipes may lower these but may not raise
  // them unless the caller passes { allowBudgetOverride: true }; the absolute
  // BUDGET_FIELD_LIMITS apply in every case.
  const ceilings = Object.create(null);
  for (const k of BUDGET_KEYS) {
    const dflt = exp && exp.defaultBudget && Object.hasOwn(exp.defaultBudget, k) ? exp.defaultBudget[k] : undefined;
    ceilings[k] = dflt !== undefined ? dflt : (k === "maxSweepPoints" ? DEFAULT_MAX_SWEEP_POINTS : BUDGET_FIELD_LIMITS[k]);
  }
  const budget = Object.create(null);
  for (const k of BUDGET_KEYS) budget[k] = ceilings[k];
  if (r.budget !== undefined) {
    if (!isPlainObject(r.budget)) {
      err(errors, path + ".budget", "NOT_OBJECT", "budget must be an object");
    } else {
      rejectUnknownKeys(r.budget, BUDGET_KEYS, path + ".budget", errors);
      for (const k of BUDGET_KEYS) {
        if (!Object.hasOwn(r.budget, k) || r.budget[k] === undefined) continue;
        const bp = path + ".budget." + k;
        if (!checkSafeIntField(r.budget[k], bp, 1, BUDGET_FIELD_LIMITS[k], errors)) continue;
        if (!allowBudgetOverride && r.budget[k] > ceilings[k]) {
          err(errors, bp, "BUDGET_ABOVE_EXPERIMENT_LIMIT",
            k + " " + r.budget[k] + " exceeds the " + (exp ? exp.id : "experiment") + " operational limit " + ceilings[k]);
          continue;
        }
        budget[k] = r.budget[k];
      }
    }
  }

  let sweepPointCount = 1;
  const sweep = r.sweep === undefined ? [] : r.sweep;
  if (!Array.isArray(sweep)) {
    err(errors, path + ".sweep", "NOT_ARRAY", "sweep must be an array of axes");
  } else {
    if (sweep.length > HARD_LIMITS.maxSweepAxes) {
      err(errors, path + ".sweep", "TOO_MANY_AXES", "more than " + HARD_LIMITS.maxSweepAxes + " sweep axes");
    }
    const names = new Set();
    let product = 1;
    sweep.forEach((axis, i) => {
      const ap = path + ".sweep[" + i + "]";
      if (!isPlainObject(axis)) {
        err(errors, ap, "NOT_OBJECT", "sweep axis must be an object");
        return;
      }
      rejectUnknownKeys(axis, SWEEP_AXIS_KEYS, ap, errors);
      if (typeof axis.name !== "string" || !/^[A-Za-z_][A-Za-z0-9_.-]{0,63}$/.test(axis.name)) {
        err(errors, ap + ".name", "INVALID_AXIS_NAME", "axis name must be a short identifier");
      } else if (names.has(axis.name)) {
        err(errors, ap + ".name", "DUPLICATE_AXIS", "duplicate axis name " + axis.name);
      } else {
        names.add(axis.name);
      }
      if (!Array.isArray(axis.values) || axis.values.length === 0) {
        err(errors, ap + ".values", "EMPTY_AXIS", "axis values must be a non-empty array");
        return;
      }
      axis.values.forEach((v, j) => {
        const okNum = typeof v === "number" && Number.isFinite(v);
        const okStr = typeof v === "string" && v.length > 0 && v.length <= 128;
        if (!okNum && !okStr) {
          err(errors, ap + ".values[" + j + "]", "INVALID_AXIS_VALUE", "axis values must be finite numbers or non-empty strings");
        }
      });
      product *= axis.values.length;
    });
    sweepPointCount = sweep.length === 0 ? 1 : product;
    if (sweepPointCount > budget.maxSweepPoints) {
      err(errors, path + ".sweep", "SWEEP_BUDGET_EXCEEDED",
        "Cartesian sweep product " + sweepPointCount + " exceeds maxSweepPoints " + budget.maxSweepPoints);
    }
  }

  if (r.parameters !== undefined && !isPlainObject(r.parameters)) {
    err(errors, path + ".parameters", "NOT_OBJECT", "parameters must be an object");
  } else if (exp && typeof exp.validateParams === "function") {
    // Registry-owned per-experiment parameter validation (B09). Unknown
    // parameters are rejected, never silently ignored.
    exp.validateParams(r.parameters === undefined ? Object.create(null) : r.parameters, path + ".parameters",
      (pp, code, message) => err(errors, pp, code, message));
  }
  if (exp && typeof exp.validateSweep === "function" && Array.isArray(sweep)) {
    exp.validateSweep(sweep, path + ".sweep", (pp, code, message) => err(errors, pp, code, message));
  }
  validateOptionalSlots(r, path, errors);

  const repsSafe = Number.isSafeInteger(replicates) ? replicates : 1;
  if (repsSafe > budget.maxReplicates) {
    err(errors, path + ".replicates", "REPLICATE_BUDGET_EXCEEDED",
      "replicates " + repsSafe + " exceeds maxReplicates " + budget.maxReplicates);
  }
  const totalSamples = sweepPointCount * repsSafe;
  if (budget.maxSamples !== undefined && totalSamples > budget.maxSamples) {
    err(errors, path + ".replicates", "SAMPLE_BUDGET_EXCEEDED",
      "sweepPointCount * replicates " + totalSamples + " exceeds maxSamples " + budget.maxSamples);
  }

  const value = Object.create(null);
  Object.assign(value, {
    experimentSchemaVersion: EXPERIMENT_SCHEMA_VERSION,
    experimentId: r.experimentId,
    backend,
    precision,
    seed,
    replicates,
    sweep: deepCopy(Array.isArray(sweep) ? sweep : []),
    parameters: deepCopy(r.parameters === undefined ? {} : r.parameters),
    budget: deepCopy(budget),
  });
  for (const slot of ["extensions", "adaptive", "manifest"]) {
    if (r[slot] !== undefined) defineOwn(value, slot, deepCopy(r[slot]));
  }
  value.sweepPointCount = sweepPointCount;
  return value;
}

export function validateExperimentRecipe(input, options) {
  const errors = [];
  const parsed = parseInput(input, errors);
  if (parsed.failed) return { ok: false, errors };
  const value = validateRecipeObject(parsed.value, errors, "$", options);
  if (errors.length > 0 || !value) return { ok: false, errors };
  return { ok: true, value };
}

/* Structural and type/format validation of a report (B01). Does not check
 * hashes or sample identities; use verifyExperimentReportIntegrity for that.
 * Returns { ok: true, value, recipe } (value is a normalized deep copy) or
 * { ok: false, errors }.
 */
export function validateExperimentReportStructure(input, options) {
  const errors = [];
  const parsed = parseInput(input, errors);
  if (parsed.failed) return { ok: false, errors };
  const r = parsed.value;
  if (!isPlainObject(r)) {
    err(errors, "$", "NOT_OBJECT", "report must be an object");
    return { ok: false, errors };
  }
  checkJsonTree(r, "$", errors, 0);
  if (hasStructuralError(errors)) return { ok: false, errors };
  rejectUnknownKeys(r, REPORT_KEYS, "$", errors);

  if (r.experimentSchemaVersion !== EXPERIMENT_SCHEMA_VERSION) {
    err(errors, "$.experimentSchemaVersion", "INVALID_SCHEMA_VERSION",
      "experimentSchemaVersion must be " + EXPERIMENT_SCHEMA_VERSION);
  }
  const exp = typeof r.experimentId === "string" ? getExperimentById(r.experimentId) : null;
  if (!exp) err(errors, "$.experimentId", "UNKNOWN_EXPERIMENT", "unknown experimentId");

  if (typeof r.status !== "string" || !EXPERIMENT_STATUSES.includes(r.status)) {
    err(errors, "$.status", "INVALID_STATUS", "status must be one of " + EXPERIMENT_STATUSES.join(", "));
  }

  let recipeValue = null;
  if (r.recipe === undefined) {
    err(errors, "$.recipe", "MISSING_FIELD", "recipe is required");
  } else {
    recipeValue = validateRecipeObject(r.recipe, errors, "$.recipe", options);
    if (recipeValue && exp && r.recipe.experimentId !== r.experimentId) {
      err(errors, "$.recipe.experimentId", "EXPERIMENT_MISMATCH", "recipe experimentId differs from report");
    }
  }

  for (const k of ["recipeHash", "resultHash"]) {
    if (r[k] !== undefined && r[k] !== null && (typeof r[k] !== "string" || !HEX64.test(r[k]))) {
      err(errors, "$." + k, "INVALID_HASH", k + " must be 64 lowercase hex chars or null");
    }
  }
  if (r.status === "PASS" || r.status === "FAIL") {
    if (typeof r.recipeHash !== "string" || !HEX64.test(r.recipeHash)) {
      err(errors, "$.recipeHash", "MISSING_HASH", "recipeHash is required for PASS or FAIL reports");
    }
    if (typeof r.resultHash !== "string" || !HEX64.test(r.resultHash)) {
      err(errors, "$.resultHash", "MISSING_HASH", "resultHash is required for PASS or FAIL reports");
    }
  }

  for (const k of ["sweepPointCount", "sampleCount", "completedSamples"]) {
    if (r[k] !== undefined) checkSafeIntField(r[k], "$." + k, 0, Number.MAX_SAFE_INTEGER, errors);
  }
  if (Number.isSafeInteger(r.sampleCount) && Number.isSafeInteger(r.completedSamples) && r.completedSamples > r.sampleCount) {
    err(errors, "$.completedSamples", "OUT_OF_RANGE", "completedSamples exceeds sampleCount");
  }
  if (r.status === "NOT_IMPLEMENTED" && exp && exp.isSmokeFixture) {
    err(errors, "$.status", "INVALID_STATUS", "smoke fixture cannot report NOT_IMPLEMENTED");
  }

  if (r.results !== undefined && !Array.isArray(r.results) && !isPlainObject(r.results)) {
    err(errors, "$.results", "INVALID_RESULTS", "results must be an array or object");
  }
  if (r.summary !== undefined && !isPlainObject(r.summary)) {
    err(errors, "$.summary", "NOT_OBJECT", "summary must be an object");
  }
  for (const k of ["warnings", "errors"]) {
    if (r[k] !== undefined && (!Array.isArray(r[k]) || r[k].some((s) => typeof s !== "string"))) {
      err(errors, "$." + k, "INVALID_LIST", k + " must be an array of strings");
    }
  }
  if (r.generatedAt !== undefined && typeof r.generatedAt !== "string") {
    err(errors, "$.generatedAt", "NOT_STRING", "generatedAt must be a string");
  }
  if (r.elapsedMs !== undefined && (typeof r.elapsedMs !== "number" || !Number.isFinite(r.elapsedMs) || r.elapsedMs < 0)) {
    err(errors, "$.elapsedMs", "OUT_OF_RANGE", "elapsedMs must be a finite non-negative number");
  }
  if (r.telemetry !== undefined && !isPlainObject(r.telemetry)) {
    err(errors, "$.telemetry", "NOT_OBJECT", "telemetry must be an object");
  }
  validateOptionalSlots(r, "$", errors);

  if (errors.length > 0) return { ok: false, errors };
  const value = deepCopy(r);
  value.recipe = recipeValue;
  return { ok: true, value, recipe: recipeValue };
}

function recipeForHash(normalized) {
  const out = Object.create(null);
  for (const k of Object.keys(normalized)) {
    if (k === "sweepPointCount") continue;
    defineOwn(out, k, normalized[k]);
  }
  return out;
}

function isInt(v) {
  return typeof v === "number" && Number.isSafeInteger(v);
}

function finite(v) {
  return typeof v === "number" && Number.isFinite(v);
}

function sameNumber(a, b) {
  if (a === null || a === undefined) return b === null || b === undefined;
  if (b === null || b === undefined) return false;
  return typeof a === "number" && typeof b === "number" && a === b;
}

const SMOKE_SAMPLE_KEYS = [
  "sampleIndex", "sweepIndex", "sweepIndexTuple", "replicateIndex", "seed", "x", "u", "harmonic",
  "y", "latticeResidual", "harmonicResidual", "replicates",
];

/* Experiment-specific invariants for EXP-00-SMOKE: sample shape, finite
 * outputs, kernel consistency (y = x*x + 0.5*u, residuals, harmonic), and
 * summary consistency with recomputed statistics.
 */
function checkSmokeReport(r, recipe, errors) {
  const results = r.results;
  const axes = Array.isArray(recipe.sweep) ? recipe.sweep : [];
  const xAxis = axes.findIndex((a) => a && a.name === "x");
  for (let i = 0; i < results.length; i++) {
    const s = results[i];
    const sp = "$.results[" + i + "]";
    if (!isPlainObject(s)) {
      err(errors, sp, "INVALID_SAMPLE", "smoke sample must be an object");
      continue;
    }
    for (const k of Object.keys(s)) {
      if (!SMOKE_SAMPLE_KEYS.includes(k)) err(errors, sp + "." + k, "UNKNOWN_KEY", "unknown smoke sample key " + k);
    }
    let bad = false;
    for (const k of ["x", "u", "harmonic", "y", "latticeResidual", "harmonicResidual"]) {
      if (!finite(s[k])) {
        err(errors, sp + "." + k, "NON_FINITE_SAMPLE", k + " must be a finite number");
        bad = true;
      }
    }
    if (typeof s.seed !== "string" || !/^[0-9a-f]{16}$/.test(s.seed)) {
      err(errors, sp + ".seed", "INVALID_SAMPLE", "seed must be 16 lowercase hex chars");
    }
    if (s.replicates !== recipe.replicates) {
      err(errors, sp + ".replicates", "INVALID_SAMPLE", "sample replicates differs from recipe");
    }
    if (bad || !isInt(s.sweepIndex) || !isInt(s.replicateIndex)) continue;
    if (s.u < 0 || s.u >= 1) err(errors, sp + ".u", "INVALID_SAMPLE", "u must be in [0, 1)");
    if (xAxis >= 0 && Array.isArray(s.sweepIndexTuple)) {
      // Recover the sweep value of x for this sample from its index tuple.
      let idx = s.sweepIndex;
      const tuple = [];
      for (let a = axes.length - 1; a >= 0; a--) {
        tuple[a] = idx % axes[a].values.length;
        idx = Math.floor(idx / axes[a].values.length);
      }
      if (tuple.length !== s.sweepIndexTuple.length || tuple.some((t, a) => t !== s.sweepIndexTuple[a])) {
        err(errors, sp + ".sweepIndexTuple", "INVALID_SAMPLE_IDENTITY", "sweepIndexTuple does not match sweepIndex");
      }
      const xv = axes[xAxis].values[tuple[xAxis]];
      if (s.x !== xv) err(errors, sp + ".x", "SAMPLE_INCONSISTENT", "x differs from the sweep value");
    }
    if (s.y !== s.x * s.x + 0.5 * s.u) err(errors, sp + ".y", "SAMPLE_INCONSISTENT", "y differs from x*x + 0.5*u");
    if (s.latticeResidual !== s.y - s.x * s.x) {
      err(errors, sp + ".latticeResidual", "SAMPLE_INCONSISTENT", "latticeResidual differs from y - x*x");
    }
    const h = 1 / (s.sweepIndex + s.replicateIndex + 1);
    if (s.harmonic !== h) err(errors, sp + ".harmonic", "SAMPLE_INCONSISTENT", "harmonic differs from 1/(k+1)");
    if (s.harmonicResidual !== s.latticeResidual - h) {
      err(errors, sp + ".harmonicResidual", "SAMPLE_INCONSISTENT", "harmonicResidual differs from latticeResidual - harmonic");
    }
  }
  const summary = r.summary === undefined ? {} : r.summary;
  if (results.length === 0) {
    if (Object.keys(summary).length !== 0) {
      err(errors, "$.summary", "SUMMARY_INCONSISTENT", "summary must be empty when no samples were computed");
    }
    return;
  }
  if (results.some((s) => !isPlainObject(s) || !finite(s.y) || !finite(s.u) || !finite(s.latticeResidual))) return;
  const ys = results.map((s) => s.y);
  const w = welfordSummary(ys);
  const ks = kahanSumValues(ys);
  const p = recipe.parameters || {};
  const atol = Object.hasOwn(p, "residualAtol") ? p.residualAtol : 1e-12;
  const rtol = Object.hasOwn(p, "residualRtol") ? p.residualRtol : 0;
  const check = compareResiduals(results.map((s) => s.latticeResidual), results.map((s) => 0.5 * s.u), { atol, rtol });
  const expected = {
    count: ys.length,
    mean: w.ok === false ? null : w.mean,
    sampleVariance: w.sampleVariance === undefined ? null : w.sampleVariance,
    sampleStd: w.sampleStd === undefined ? null : w.sampleStd,
    min: w.ok === false ? null : w.min,
    max: w.ok === false ? null : w.max,
    sum: ks.sum,
    kahanSum: ks.kahanSum,
    q25: quantileR7(ys, 0.25).value,
    median: quantileR7(ys, 0.5).value,
    q75: quantileR7(ys, 0.75).value,
  };
  for (const k of Object.keys(expected)) {
    if (!sameNumber(summary[k], expected[k])) {
      err(errors, "$.summary." + k, "SUMMARY_INCONSISTENT", "summary " + k + " does not match the sample records");
    }
  }
  const rc = summary.residualCheck;
  if (!isPlainObject(rc)) {
    err(errors, "$.summary.residualCheck", "SUMMARY_INCONSISTENT", "residualCheck is required");
  } else {
    if (rc.pass !== check.pass || rc.count !== check.count || rc.failedCount !== check.failedCount
      || !sameNumber(rc.maxAbsError, check.maxAbsError) || rc.atol !== atol || rc.rtol !== rtol) {
      err(errors, "$.summary.residualCheck", "SUMMARY_INCONSISTENT", "residualCheck does not match the sample records");
    }
  }
  if (r.status === "PASS" && !(check.ok && check.pass)) {
    err(errors, "$.status", "MANDATORY_CHECK_FAILED", "PASS requires a passing smoke residual check");
  }
  if (r.status === "FAIL" && check.ok && check.pass) {
    err(errors, "$.status", "STATUS_INCONSISTENT", "FAIL contradicts a passing smoke residual check");
  }
}

/* Integrity verification (B01). Runs structural validation first, then checks:
 *  1. recipeHash matches the canonical normalized recipe
 *  2. resultHash matches the canonical scientific payload (hashSchemaVersion 1)
 *  3. sampleCount === sweepPointCount * replicates
 *  4. completedSamples === results.length
 *  5. sample identities are valid in-range integers and unique
 *  6. PASS requires complete execution (completedSamples === sampleCount > 0),
 *     an implemented experiment, and passing mandatory checks
 *  7. NOT_IMPLEMENTED requires zero computed samples
 *  8. experiment-specific result schemas and invariants
 * Synchronous in Node and browsers (pure-JS SHA-256 in provenance.js).
 */
export function verifyExperimentReportIntegrity(input, options) {
  const st = validateExperimentReportStructure(input, options);
  if (!st.ok) return st;
  const r = typeof input === "string" ? JSON.parse(input) : input;
  const recipe = st.recipe;
  const errors = [];
  const exp = getExperimentById(r.experimentId);

  // 1. recipeHash
  const expectedRecipeHash = computeRecipeHash(recipeForHash(recipe));
  if (r.recipeHash !== expectedRecipeHash) {
    err(errors, "$.recipeHash", "RECIPE_HASH_MISMATCH",
      "recipeHash does not match the canonical normalized recipe (expected " + expectedRecipeHash + ")");
  }

  // 2. resultHash
  if (typeof r.resultHash !== "string") {
    err(errors, "$.resultHash", "MISSING_HASH", "resultHash is required for integrity verification");
  } else {
    let expectedResultHash = null;
    try {
      expectedResultHash = computeDeterministicResultHash(r);
    } catch (e) {
      expectedResultHash = null;
    }
    if (expectedResultHash === null || r.resultHash !== expectedResultHash) {
      err(errors, "$.resultHash", "RESULT_HASH_MISMATCH",
        "resultHash does not match the canonical scientific payload" + (expectedResultHash ? " (expected " + expectedResultHash + ")" : ""));
    }
  }

  // 3. counts
  for (const k of ["sweepPointCount", "sampleCount", "completedSamples"]) {
    if (!isInt(r[k])) err(errors, "$." + k, "MISSING_FIELD", k + " is required for integrity verification");
  }
  if (!Array.isArray(r.results)) err(errors, "$.results", "INVALID_RESULTS", "results must be an array of sample records");
  if (errors.some((e) => e.code === "MISSING_FIELD" || e.code === "INVALID_RESULTS")) return { ok: false, errors };
  if (r.sweepPointCount !== recipe.sweepPointCount) {
    err(errors, "$.sweepPointCount", "COUNT_MISMATCH", "sweepPointCount differs from the recipe sweep");
  }
  const expectedSamples = recipe.sweepPointCount * recipe.replicates;
  if (r.sampleCount !== expectedSamples) {
    err(errors, "$.sampleCount", "COUNT_MISMATCH",
      "sampleCount " + r.sampleCount + " differs from sweepPointCount * replicates " + expectedSamples);
  }

  // 4. completedSamples
  if (r.completedSamples !== r.results.length) {
    err(errors, "$.completedSamples", "COUNT_MISMATCH",
      "completedSamples " + r.completedSamples + " differs from results.length " + r.results.length);
  }

  // 5. sample identities
  const seen = new Set();
  for (let i = 0; i < r.results.length; i++) {
    const s = r.results[i];
    const sp = "$.results[" + i + "]";
    if (!isPlainObject(s)) {
      err(errors, sp, "INVALID_SAMPLE_IDENTITY", "sample record must be an object with identity fields");
      continue;
    }
    const si = s.sweepIndex;
    const ri = s.replicateIndex;
    const li = s.sampleIndex;
    let valid = true;
    if (!isInt(si) || si < 0 || si >= recipe.sweepPointCount) {
      err(errors, sp + ".sweepIndex", "INVALID_SAMPLE_IDENTITY", "sweepIndex must be an integer in [0, sweepPointCount)");
      valid = false;
    }
    if (!isInt(ri) || ri < 0 || ri >= recipe.replicates) {
      err(errors, sp + ".replicateIndex", "INVALID_SAMPLE_IDENTITY", "replicateIndex must be an integer in [0, replicates)");
      valid = false;
    }
    if (!isInt(li) || li < 0 || li >= expectedSamples) {
      err(errors, sp + ".sampleIndex", "INVALID_SAMPLE_IDENTITY", "sampleIndex must be an integer in [0, sampleCount)");
      valid = false;
    }
    if (!valid) continue;
    if (li !== si * recipe.replicates + ri) {
      err(errors, sp + ".sampleIndex", "INVALID_SAMPLE_IDENTITY", "sampleIndex differs from sweepIndex * replicates + replicateIndex");
    }
    if (seen.has(li)) {
      err(errors, sp + ".sampleIndex", "DUPLICATE_SAMPLE", "duplicate sample identity " + li);
    }
    seen.add(li);
  }

  // 6. PASS
  if (r.status === "PASS") {
    if (!(r.sampleCount > 0 && r.completedSamples === r.sampleCount && r.results.length === r.sampleCount)) {
      err(errors, "$.status", "PASS_INCOMPLETE", "PASS requires complete execution with at least one sample");
    }
    if (!exp || !exp.isSmokeFixture) {
      err(errors, "$.status", "PASS_NOT_IMPLEMENTED", "PASS is not allowed for an experiment that is not implemented");
    }
  }

  // 7. NOT_IMPLEMENTED
  if (r.status === "NOT_IMPLEMENTED") {
    if (r.completedSamples !== 0 || r.results.length !== 0) {
      err(errors, "$.status", "NOT_IMPLEMENTED_WITH_SAMPLES", "NOT_IMPLEMENTED requires zero computed samples");
    }
    if (exp && exp.isSmokeFixture) {
      err(errors, "$.status", "INVALID_STATUS", "smoke fixture cannot report NOT_IMPLEMENTED");
    }
  }
  if (exp && !exp.isSmokeFixture && r.results.length !== 0) {
    err(errors, "$.results", "NOT_IMPLEMENTED_WITH_SAMPLES", exp.id + " is not implemented and cannot carry computed samples");
  }

  // 8. experiment-specific invariants
  if (exp && exp.isSmokeFixture) checkSmokeReport(r, recipe, errors);

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, value: st.value };
}

/* Backward-compatible wrapper for existing callers: structural validation. */
export function validateExperimentReport(input, options) {
  const st = validateExperimentReportStructure(input, options);
  if (!st.ok) return st;
  return { ok: true, value: st.value };
}
