/* Strict recipe and report validator for research experiments
 * (experimentSchemaVersion 1). Pure functions: inputs are never mutated.
 * Each validator returns { ok: true, value } with a normalized deep copy, or
 * { ok: false, errors: [{ path, code, message }] }.
 * Optional extensions / adaptive / manifest slots are reserved for v1.5+
 * (exact algebra, adaptive sweeps, resumable run manifests).
 * Pure ES module. Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { EXPERIMENT_STATUSES, getExperimentById } from "./registry.js";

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

const DEFAULT_PRECISION = Object.freeze({
  "cpu-f64": "float64",
  "cpu-f32": "float32",
  "webgl2-f32": "float32",
  "cpu-exact": "exact",
  "cpu-mpmath": "mpmath",
});

export const HARD_LIMITS = Object.freeze({
  maxSweepAxes: 16,
  maxSweepPoints: 1000000,
  maxReplicates: 100000,
  maxSamples: 1000000000,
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
function checkJsonTree(v, path, errors, depth) {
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
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) {
      if (!(i in v)) err(errors, path + "[" + i + "]", "SPARSE_ARRAY", "sparse array hole");
      else checkJsonTree(v[i], path + "[" + i + "]", errors, depth + 1);
    }
    return;
  }
  if (isPlainObject(v)) {
    for (const k of Object.keys(v)) checkJsonTree(v[k], path + "." + k, errors, depth + 1);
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

function deepCopy(v) {
  if (Array.isArray(v)) return v.map(deepCopy);
  if (isPlainObject(v)) {
    const out = {};
    for (const k of Object.keys(v)) out[k] = deepCopy(v[k]);
    return out;
  }
  return v;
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

function validateRecipeObject(r, errors, path) {
  if (!isPlainObject(r)) {
    err(errors, path, "NOT_OBJECT", "recipe must be an object");
    return null;
  }
  checkJsonTree(r, path, errors, 0);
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
    ? (DEFAULT_PRECISION[backend] || null)
    : r.precision;
  if (typeof precision !== "string" || !SUPPORTED_PRECISIONS.includes(precision)) {
    err(errors, path + ".precision", "UNSUPPORTED_PRECISION", "unsupported precision");
  } else if (BACKEND_PRECISIONS[backend] && !BACKEND_PRECISIONS[backend].includes(precision)) {
    err(errors, path + ".precision", "BACKEND_PRECISION_MISMATCH",
      "precision " + precision + " is incompatible with backend " + backend);
  }

  const seed = r.seed === undefined ? 0 : r.seed;
  checkSafeIntField(seed, path + ".seed", 0, HARD_LIMITS.maxSeed, errors);

  const replicates = r.replicates === undefined ? 1 : r.replicates;
  checkSafeIntField(replicates, path + ".replicates", 1, HARD_LIMITS.maxReplicates, errors);

  const budget = { maxSweepPoints: DEFAULT_MAX_SWEEP_POINTS };
  if (exp && exp.defaultBudget) {
    for (const k of BUDGET_KEYS) if (exp.defaultBudget[k] !== undefined) budget[k] = exp.defaultBudget[k];
  }
  if (r.budget !== undefined) {
    if (!isPlainObject(r.budget)) {
      err(errors, path + ".budget", "NOT_OBJECT", "budget must be an object");
    } else {
      rejectUnknownKeys(r.budget, BUDGET_KEYS, path + ".budget", errors);
      for (const k of BUDGET_KEYS) {
        if (r.budget[k] === undefined) continue;
        const max = k === "maxWallMs" ? HARD_LIMITS.maxWallMs : HARD_LIMITS.maxSamples;
        const cap = k === "maxSweepPoints" ? HARD_LIMITS.maxSweepPoints : max;
        if (checkSafeIntField(r.budget[k], path + ".budget." + k, 1, cap, errors)) budget[k] = r.budget[k];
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
  }
  validateOptionalSlots(r, path, errors);

  const totalSamples = sweepPointCount * (Number.isSafeInteger(replicates) ? replicates : 1);
  if (budget.maxSamples !== undefined && totalSamples > budget.maxSamples) {
    err(errors, path + ".replicates", "SAMPLE_BUDGET_EXCEEDED",
      "sweepPointCount * replicates " + totalSamples + " exceeds maxSamples " + budget.maxSamples);
  }

  const value = {
    experimentSchemaVersion: EXPERIMENT_SCHEMA_VERSION,
    experimentId: r.experimentId,
    backend,
    precision,
    seed,
    replicates,
    sweep: deepCopy(Array.isArray(sweep) ? sweep : []),
    parameters: deepCopy(r.parameters === undefined ? {} : r.parameters),
    budget: deepCopy(budget),
  };
  for (const slot of ["extensions", "adaptive", "manifest"]) {
    if (r[slot] !== undefined) value[slot] = deepCopy(r[slot]);
  }
  value.sweepPointCount = sweepPointCount;
  return value;
}

export function validateExperimentRecipe(input) {
  const errors = [];
  const parsed = parseInput(input, errors);
  if (parsed.failed) return { ok: false, errors };
  const value = validateRecipeObject(parsed.value, errors, "$");
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, value };
}

export function validateExperimentReport(input) {
  const errors = [];
  const parsed = parseInput(input, errors);
  if (parsed.failed) return { ok: false, errors };
  const r = parsed.value;
  if (!isPlainObject(r)) {
    err(errors, "$", "NOT_OBJECT", "report must be an object");
    return { ok: false, errors };
  }
  checkJsonTree(r, "$", errors, 0);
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
    recipeValue = validateRecipeObject(r.recipe, errors, "$.recipe");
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
  return { ok: true, value };
}
