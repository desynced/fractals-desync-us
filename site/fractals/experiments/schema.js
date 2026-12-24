/* Strict recipe and report validator for research experiments
 * (experimentSchemaVersion 1). Pure functions: inputs are never mutated.
 * Each validator returns { ok: true, value } with a normalized deep copy, or
 * { ok: false, errors: [{ path, code, message }] }.
 * Structural and integrity layers live here; experiment-specific mathematical
 * verification is delegated to the registry-owned contract (verifySample,
 * verifySummary, parameterSchema, sweepSchema, metricSchema).
 * Optional extensions / adaptive / manifest slots are reserved for v1.5+
 * (exact algebra, adaptive sweeps, resumable run manifests).
 * Pure ES module. Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { EXPERIMENT_STATUSES, getExperimentById } from "./registry.js";
import { computeRecipeHash, computeDeterministicResultHash } from "./provenance.js";
import { deriveSampleSeed } from "./prng.js";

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
const FORBIDDEN_AXIS_NAMES = Object.freeze(["__proto__", "constructor", "prototype"]);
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

/* Walk a JSON-like tree: reject non-finite numbers, cycles, sparse arrays,
 * excessive depth, and non-JSON values. Discrete integer safety
 * (Number.isSafeInteger) is enforced on discrete integer fields rather than
 * rejecting finite scientific Float64 metrics > Number.MAX_SAFE_INTEGER (B18).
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
  "TOO_DEEP", "CYCLIC_REFERENCE", "NON_JSON_VALUE", "SPARSE_ARRAY", "NON_FINITE_NUMBER",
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
    const isPlanned = Array.isArray(exp.plannedBackends) && exp.plannedBackends.includes(backend);
    err(errors, path + ".backend", "BACKEND_NOT_ALLOWED",
      isPlanned
        ? "backend " + backend + " is planned only and has no executable backend for " + exp.id
        : "backend not offered by " + exp.id);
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
      if (typeof axis.name !== "string" || !/^[A-Za-z_][A-Za-z0-9_.-]{0,63}$/.test(axis.name) || FORBIDDEN_AXIS_NAMES.includes(axis.name)) {
        err(errors, ap + ".name", "INVALID_AXIS_NAME", "axis name must be a safe short identifier");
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
    if (exp && exp.sweepSchema && exp.sweepSchema.allowAdditionalAxes === false && isPlainObject(exp.sweepSchema.axes)) {
      sweep.forEach((axis, i) => {
        if (isPlainObject(axis) && typeof axis.name === "string" && !Object.hasOwn(exp.sweepSchema.axes, axis.name)) {
          err(errors, path + ".sweep[" + i + "].name", "UNKNOWN_SWEEP_AXIS", "unknown sweep axis " + axis.name);
        }
      });
    }
  }

  if (r.parameters !== undefined && !isPlainObject(r.parameters)) {
    err(errors, path + ".parameters", "NOT_OBJECT", "parameters must be an object");
  } else if (exp && typeof exp.validateParams === "function") {
    // Registry-owned per-experiment parameter validation (B09 + B14). Unknown
    // parameters and unsupported parameter descriptor types are rejected.
    exp.validateParams(r.parameters === undefined ? Object.create(null) : r.parameters, path + ".parameters",
      (pp, code, message) => err(errors, pp, code, message));
  }
  if (exp && typeof exp.validateSweep === "function" && Array.isArray(sweep)) {
    exp.validateSweep(sweep, path + ".sweep", (pp, code, message) => err(errors, pp, code, message), r);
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

function recipeForHash(normalized) {
  const out = Object.create(null);
  for (const k of Object.keys(normalized)) {
    if (k === "sweepPointCount") continue;
    defineOwn(out, k, normalized[k]);
  }
  return out;
}

/* B19: Validate the ORIGINAL caller recipe before any cloning or snapshotting,
 * then return a detached snapshot of the validated normalized recipe without
 * the derived sweepPointCount field. Cloning first (for example with
 * JSON.parse(JSON.stringify(recipe))) would silently drop keys whose value is
 * undefined, turn NaN / Infinity into null, and turn sparse holes into null,
 * so invalid input could pass validation after the clone. Every browser
 * entrypoint (Worker client, drawer, /research) snapshots through here.
 * Returns { ok: true, value } or { ok: false, errors }.
 */
export function snapshotValidatedRecipe(input, options) {
  const v = validateExperimentRecipe(input, options);
  if (!v.ok) return { ok: false, errors: v.errors };
  return { ok: true, value: deepCopy(recipeForHash(v.value)) };
}

function isInt(v) {
  return typeof v === "number" && Number.isSafeInteger(v);
}

/* Non-bypassable sweep-tuple structural check (B13). Every sample record must
 * carry a sweepIndexTuple array matching the recipe's sweep axes length with
 * each entry a safe integer in [0, axis.values.length).
 */
function validateSweepTupleField(s, axes, sp, errors) {
  if (!Array.isArray(s.sweepIndexTuple)) {
    err(errors, sp + ".sweepIndexTuple", "INVALID_SAMPLE_IDENTITY",
      "sweepIndexTuple must be an array of non-negative safe integers");
    return false;
  }
  if (s.sweepIndexTuple.length !== axes.length) {
    err(errors, sp + ".sweepIndexTuple", "INVALID_SAMPLE_IDENTITY",
      "sweepIndexTuple length " + s.sweepIndexTuple.length + " differs from sweep axis count " + axes.length);
    return false;
  }
  let ok = true;
  for (let a = 0; a < axes.length; a++) {
    const t = s.sweepIndexTuple[a];
    const len = axes[a] && Array.isArray(axes[a].values) ? axes[a].values.length : 0;
    if (!isInt(t) || t < 0 || t >= len) {
      err(errors, sp + ".sweepIndexTuple[" + a + "]", "INVALID_SAMPLE_IDENTITY",
        "sweepIndexTuple[" + a + "] must be a safe integer in [0, " + len + ")");
      ok = false;
    }
  }
  return ok;
}

/* Structural and type/format validation of a report (B01 + B13 + B14 + B18).
 * Does not check hashes or recompute kernel outputs; use
 * verifyExperimentReportIntegrity for full integrity verification.
 * Returns { ok: true, value, recipe } where value is a normalized deep copy
 * that passes round-trip revalidation cleanly, or { ok: false, errors }.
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
  } else if (exp) {
    if (!exp.implemented && Array.isArray(exp.allowedStatuses) && !exp.allowedStatuses.includes(r.status)) {
      err(errors, "$.status", r.status === "PASS" ? "PASS_NOT_IMPLEMENTED" : "INVALID_STATUS",
        exp.id + " is not implemented and may only report NOT_IMPLEMENTED");
    } else if (exp.implemented && r.status === "NOT_IMPLEMENTED") {
      err(errors, "$.status", "INVALID_STATUS", "implemented experiment cannot report NOT_IMPLEMENTED");
    }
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
  if (exp && !exp.implemented) {
    if ((Array.isArray(r.results) && r.results.length !== 0) || (Number.isSafeInteger(r.completedSamples) && r.completedSamples !== 0)) {
      err(errors, "$.results", "NOT_IMPLEMENTED_WITH_SAMPLES",
        exp.id + " is not implemented and cannot carry computed samples");
    }
  }

  if (r.results !== undefined && !Array.isArray(r.results) && !isPlainObject(r.results)) {
    err(errors, "$.results", "INVALID_RESULTS", "results must be an array or object");
  } else if (Array.isArray(r.results) && recipeValue) {
    const axes = Array.isArray(recipeValue.sweep) ? recipeValue.sweep : [];
    for (let i = 0; i < r.results.length; i++) {
      const s = r.results[i];
      const sp = "$.results[" + i + "]";
      if (!isPlainObject(s)) {
        err(errors, sp, "INVALID_SAMPLE_IDENTITY", "sample record must be an object");
        continue;
      }
      validateSweepTupleField(s, axes, sp, errors);
    }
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
  // Strip derived sweepPointCount from value.recipe so the normalized report
  // passes round-trip revalidation through validateExperimentReportStructure
  // and verifyExperimentReportIntegrity cleanly (B13).
  value.recipe = recipeForHash(recipeValue);
  return { ok: true, value, recipe: recipeValue };
}

/* Reconstruct expected sweep coordinates (index tuple + null-prototype values
 * map) from a sweepIndex and the recipe's sweep axes (last axis varies fastest).
 */
function reconstructSweepPoint(axes, sweepIndex) {
  const tuple = new Array(axes.length);
  const values = Object.create(null);
  let idx = sweepIndex;
  for (let a = axes.length - 1; a >= 0; a--) {
    const len = axes[a].values.length;
    tuple[a] = idx % len;
    idx = Math.floor(idx / len);
  }
  for (let a = 0; a < axes.length; a++) {
    defineOwn(values, axes[a].name, axes[a].values[tuple[a]]);
  }
  return { indexTuple: tuple, values };
}

/* Integrity verification (B01 + B13 + B14). Runs structural validation first,
 * then checks:
 *  1. recipeHash matches the canonical normalized recipe
 *  2. resultHash matches the canonical scientific payload (hashSchemaVersion 1)
 *  3. sampleCount === sweepPointCount * replicates
 *  4. completedSamples === results.length
 *  5. sample identities, sweepIndexTuple reconstruction, derived sample seed
 *     from recipeHash, and registry-owned per-sample math/PRNG verification
 *  6. status / completeness invariants and registry-owned summary verification
 * Synchronous in Node and browsers (pure-JS SHA-256 in provenance.js).
 */
export function verifyExperimentReportIntegrity(input, options) {
  const st = validateExperimentReportStructure(input, options);
  if (!st.ok) return st;
  const r = typeof input === "string" ? JSON.parse(input) : input;
  const recipe = st.recipe;
  const errors = [];
  const exp = getExperimentById(r.experimentId);
  const reportError = (p, code, message) => err(errors, p, code, message);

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

  // 5. sample identities, sweep coordinate reconstruction, derived seed, and
  //    registry-owned per-sample verification (B13 + B14).
  const axes = Array.isArray(recipe.sweep) ? recipe.sweep : [];
  const seen = new Set();
  const preSampleErrors = errors.length;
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
    const tupleValid = validateSweepTupleField(s, axes, sp, errors);
    if (!tupleValid) valid = false;

    let expectedPoint = null;
    let expectedSeed = null;
    if (valid) {
      if (li !== si * recipe.replicates + ri) {
        err(errors, sp + ".sampleIndex", "INVALID_SAMPLE_IDENTITY", "sampleIndex differs from sweepIndex * replicates + replicateIndex");
        valid = false;
      }
      if (li !== i) {
        err(errors, sp + ".sampleIndex", "SAMPLE_ORDER_MISMATCH",
          "sampleIndex " + li + " does not match positional index " + i + " (ordered 0..k-1 required)");
        valid = false;
      }
      if (seen.has(li)) {
        err(errors, sp + ".sampleIndex", "DUPLICATE_SAMPLE", "duplicate sample identity " + li);
      }
      seen.add(li);

      expectedPoint = reconstructSweepPoint(axes, si);
      const tupleMatches = s.sweepIndexTuple.length === expectedPoint.indexTuple.length
        && expectedPoint.indexTuple.every((t, a) => t === s.sweepIndexTuple[a]);
      if (!tupleMatches) {
        err(errors, sp + ".sweepIndexTuple", "INVALID_SAMPLE_IDENTITY", "sweepIndexTuple does not match sweepIndex");
        valid = false;
      } else {
        expectedSeed = deriveSampleSeed(expectedRecipeHash, expectedPoint.indexTuple, ri);
      }
    }

    if (exp && typeof exp.verifySample === "function") {
      exp.verifySample(s, {
        exp,
        recipe,
        recipeHash: expectedRecipeHash,
        index: i,
        identityValid: valid,
        expectedSampleIndex: valid ? li : null,
        expectedSweepIndex: valid ? si : null,
        expectedReplicateIndex: valid ? ri : null,
        expectedSweepTuple: expectedPoint ? expectedPoint.indexTuple : null,
        expectedSweepValues: expectedPoint ? expectedPoint.values : null,
        expectedSeed,
      }, reportError);
    }
  }

  // 6. generic status and completeness invariants
  if (exp && Array.isArray(exp.allowedStatuses) && !exp.allowedStatuses.includes(r.status)) {
    err(errors, "$.status", !exp.implemented && r.status === "PASS" ? "PASS_NOT_IMPLEMENTED" : "INVALID_STATUS",
      exp.id + " does not permit status " + r.status);
  }
  if (r.status === "PASS") {
    if (!(r.sampleCount > 0 && r.completedSamples === r.sampleCount && r.results.length === r.sampleCount)) {
      err(errors, "$.status", "PASS_INCOMPLETE", "PASS requires complete execution with at least one sample");
    }
    if (!exp || !exp.implemented) {
      err(errors, "$.status", "PASS_NOT_IMPLEMENTED", "PASS is not allowed for an experiment that is not implemented");
    }
  }
  if (r.status === "NOT_IMPLEMENTED" || (exp && !exp.implemented)) {
    if (r.completedSamples !== 0 || r.results.length !== 0) {
      err(errors, "$.status", "NOT_IMPLEMENTED_WITH_SAMPLES", "NOT_IMPLEMENTED requires zero computed samples");
    }
  }
  if (r.status === "UNSUPPORTED") {
    if (r.completedSamples !== 0 || r.results.length !== 0) {
      err(errors, "$.status", "UNSUPPORTED_WITH_SAMPLES", "UNSUPPORTED requires zero computed samples");
    }
  }

  // 7. registry-owned summary and mathematical semantics verification (B14).
  // Stop before summary recomputation when required sample fields failed
  // validation so missing/malformed row fields return structured errors
  // instead of throwing uncaught TypeErrors inside summary aggregation.
  const sampleValidationFailed = errors.length > preSampleErrors;
  if (!sampleValidationFailed && exp && typeof exp.verifySummary === "function") {
    try {
      exp.verifySummary(r, { exp, recipe, recipeHash: expectedRecipeHash }, reportError);
    } catch (e) {
      err(errors, "$.summary", "SUMMARY_VERIFICATION_ERROR",
        "summary verification failed: " + (e && e.message ? e.message : String(e)));
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, value: st.value };
}

/* Backward-compatible wrapper for existing callers: structural validation. */
export function validateExperimentReport(input, options) {
  const st = validateExperimentReportStructure(input, options);
  if (!st.ok) return st;
  return { ok: true, value: st.value };
}
