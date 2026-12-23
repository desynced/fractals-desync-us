/* Research experiment registry for fractals.desync.us v1.4.
 * Lists the 14 planned research experiments (EXP-01-001 .. EXP-14-001), one per
 * directory entry in ../registry.js, plus the deterministic smoke fixture
 * EXP-00-SMOKE used for engine verification in Packet P1.
 * Pure ES module (Node + browser). Bare relative imports only. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { fractals } from "../registry.js";

export const EXPERIMENT_STATUSES = Object.freeze([
  "PASS",
  "FAIL",
  "SKIPPED",
  "UNSUPPORTED",
  "NOT_IMPLEMENTED",
  "INCONCLUSIVE",
  "INCOMPLETE",
]);

export const DEFAULT_RECIPE_VERSION = 1;
export const DEFAULT_ESTIMATED_BYTES_PER_SAMPLE = 512;

const DEFAULT_PRECISION_FOR_BACKEND = Object.assign(Object.create(null), {
  "cpu-f64": "float64",
  "cpu-f32": "float32",
  "webgl2-f32": "float32",
  "cpu-exact": "exact",
  "cpu-mpmath": "mpmath",
});

/* Static per-entry research experiment metadata. The entry fields
 * (entryNumber, slug, title, entryUrl) are read from ../registry.js so the
 * two registries cannot drift. plannedPacket follows Section 1.2 of the
 * v1.4.0 implementation plan:
 *   P2: 07, 12, 10, 03, 04
 *   P3: 09, 13, 11, 14
 *   P4: 01, 02, 05, 06, 08
 * Every research experiment stays NOT_IMPLEMENTED until its packet lands.
 */
const RESEARCH_PLAN = [
  { n: "01", scopeTag: "limit-set-geometry", backends: ["cpu-f64", "cpu-mpmath"], plannedPacket: "P4" },
  { n: "02", scopeTag: "orbit-dynamics", backends: ["cpu-f64"], plannedPacket: "P4" },
  { n: "03", scopeTag: "escape-time-distance", backends: ["cpu-f64", "webgl2-f32"], plannedPacket: "P2" },
  { n: "04", scopeTag: "escape-time-distance", backends: ["cpu-f64", "webgl2-f32"], plannedPacket: "P2" },
  { n: "05", scopeTag: "sphere-inversion-geometry", backends: ["cpu-f64", "cpu-mpmath"], plannedPacket: "P4" },
  { n: "06", scopeTag: "modular-group-geometry", backends: ["cpu-f64", "cpu-exact"], plannedPacket: "P4" },
  { n: "07", scopeTag: "lattice-decoding", backends: ["cpu-f64", "cpu-exact"], plannedPacket: "P2" },
  { n: "08", scopeTag: "delay-embedding-dynamics", backends: ["cpu-f64"], plannedPacket: "P4" },
  { n: "09", scopeTag: "isogeny-graph", backends: ["cpu-exact", "cpu-f64"], plannedPacket: "P3" },
  { n: "10", scopeTag: "trace-map-surface", backends: ["cpu-f64", "cpu-mpmath"], plannedPacket: "P2" },
  { n: "11", scopeTag: "syndrome-decoding", backends: ["cpu-exact"], plannedPacket: "P3" },
  { n: "12", scopeTag: "polynomial-folding", backends: ["cpu-exact"], plannedPacket: "P2" },
  { n: "13", scopeTag: "genus2-isogeny-graph", backends: ["cpu-exact", "cpu-f64"], plannedPacket: "P3" },
  { n: "14", scopeTag: "multivariate-quadric", backends: ["cpu-exact", "cpu-f64"], plannedPacket: "P3" },
];

/* Registry-owned parameter descriptors (B09). Each entry lists the parameter
 * names it accepts with a type and range. Unknown parameters are rejected by
 * schema validation, never silently ignored.
 */
export const NO_PARAMS_SCHEMA = Object.freeze({});

export const SMOKE_PARAMS_SCHEMA = Object.freeze({
  residualAtol: Object.freeze({ type: "number", min: 0, description: "absolute tolerance of the smoke residual check" }),
  residualRtol: Object.freeze({ type: "number", min: 0, description: "relative tolerance of the smoke residual check" }),
});

function isPlainObject(v) {
  if (v === null || typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

/* Validate parameters against a descriptor map. report(path, code, message)
 * receives each error. Returns the number of errors reported.
 */
export function validateParamsAgainstSchema(paramsSchema, params, path, report) {
  let n = 0;
  const fail = (p, code, message) => { n++; report(p, code, message); };
  if (params === undefined) return 0;
  if (!isPlainObject(params)) {
    fail(path, "NOT_OBJECT", "parameters must be an object");
    return n;
  }
  for (const k of Object.keys(params)) {
    const kp = path + "." + k;
    if (!Object.hasOwn(paramsSchema, k)) {
      fail(kp, "UNKNOWN_PARAMETER", "unknown parameter " + k);
      continue;
    }
    const d = paramsSchema[k];
    const v = params[k];
    if (d.type === "number") {
      if (typeof v !== "number" || !Number.isFinite(v)) {
        fail(kp, "INVALID_PARAMETER", k + " must be a finite number");
      } else if ((d.min !== undefined && v < d.min) || (d.max !== undefined && v > d.max)) {
        fail(kp, "INVALID_PARAMETER", k + " is outside its allowed range");
      }
    }
  }
  return n;
}

function noParamsValidator(params, path, report) {
  return validateParamsAgainstSchema(NO_PARAMS_SCHEMA, params, path, report);
}

function smokeParamsValidator(params, path, report) {
  return validateParamsAgainstSchema(SMOKE_PARAMS_SCHEMA, params, path, report);
}

/* EXP-00-SMOKE sweep: every sweep point needs a finite numeric x value from an
 * axis named x. No fallback x is substituted at execution time.
 */
function smokeSweepValidator(sweep, path, report) {
  if (sweep.length === 0) {
    report(path, "MISSING_SWEEP_AXIS", "EXP-00-SMOKE requires a sweep axis named x with finite numeric values");
    return;
  }
  const idx = sweep.findIndex((a) => isPlainObject(a) && a.name === "x");
  if (idx < 0) {
    report(path, "MISSING_SWEEP_AXIS", "EXP-00-SMOKE requires a sweep axis named x");
    return;
  }
  const vals = sweep[idx].values;
  if (!Array.isArray(vals)) return;
  vals.forEach((v, j) => {
    if (typeof v !== "number" || !Number.isFinite(v)) {
      report(path + "[" + idx + "].values[" + j + "]", "INVALID_SWEEP_VALUE", "EXP-00-SMOKE x values must be finite numbers");
    }
  });
}

function defaultWorkloadEstimate(recipe) {
  const pts = recipe && Number.isSafeInteger(recipe.sweepPointCount) && recipe.sweepPointCount >= 1
    ? recipe.sweepPointCount : 1;
  const reps = recipe && Number.isSafeInteger(recipe.replicates) && recipe.replicates >= 1
    ? recipe.replicates : 1;
  const estimatedSamples = pts * reps;
  return {
    ok: true,
    estimatedSamples,
    estimatedBytes: estimatedSamples * DEFAULT_ESTIMATED_BYTES_PER_SAMPLE,
  };
}

const DEFAULT_RESEARCH_BUDGET = Object.freeze({
  maxSweepPoints: 10000,
  maxSamples: 1000000,
  maxReplicates: 1000,
  maxWallMs: 120000,
});

function entryForIndex(n) {
  return fractals.find((f) => f.index === n) || null;
}

function defaultPrecisionFor(backend) {
  return Object.hasOwn(DEFAULT_PRECISION_FOR_BACKEND, backend)
    ? DEFAULT_PRECISION_FOR_BACKEND[backend]
    : "float64";
}

function buildResearchExperiment(plan) {
  const entry = entryForIndex(plan.n);
  if (!entry) {
    throw new Error("experiments/registry.js: no directory entry with index " + plan.n);
  }
  const id = "EXP-" + plan.n + "-001";
  const primaryBackend = plan.backends[0];
  const primaryPrecision = defaultPrecisionFor(primaryBackend);
  const defaultRecipe = () => ({
    experimentSchemaVersion: 1,
    experimentId: id,
    backend: primaryBackend,
    precision: primaryPrecision,
    seed: 12345,
    replicates: 1,
    sweep: [],
    budget: Object.assign({}, DEFAULT_RESEARCH_BUDGET),
  });
  return Object.freeze({
    id,
    entryNumber: plan.n,
    entryId: entry.id,
    slug: entry.slug,
    title: entry.title,
    entryUrl: "/" + entry.slug,
    scopeTag: plan.scopeTag,
    backends: Object.freeze(plan.backends.slice()),
    defaultBudget: DEFAULT_RESEARCH_BUDGET,
    status: "NOT_IMPLEMENTED",
    implementationVersion: "0.0.0-not-implemented",
    defaultRecipeVersion: DEFAULT_RECIPE_VERSION,
    defaultRecipe,
    estimateWorkload: defaultWorkloadEstimate,
    isSmokeFixture: false,
    paramsSchema: NO_PARAMS_SCHEMA,
    validateParams: noParamsValidator,
    extensions: Object.freeze({ plannedPacket: plan.plannedPacket }),
  });
}

export const RESEARCH_EXPERIMENTS = Object.freeze(RESEARCH_PLAN.map(buildResearchExperiment));

function buildDefaultSmokeRecipe() {
  return {
    experimentSchemaVersion: 1,
    experimentId: "EXP-00-SMOKE",
    backend: "cpu-f64",
    precision: "float64",
    seed: 12345,
    replicates: 4,
    sweep: [{ name: "x", values: [0, 0.25, 0.5, 0.75, 1] }],
    parameters: { residualAtol: 1e-12, residualRtol: 0 },
  };
}

/* Deterministic math smoke fixture for P1 engine verification.
 * For sample i with sweep value x: u = prng float in [0, 1);
 * y = x * x + 0.5 * u. The runner (P1b) computes summary statistics of y.
 * It is never listed as a research result.
 */
export const SMOKE_EXPERIMENT = Object.freeze({
  id: "EXP-00-SMOKE",
  entryNumber: null,
  entryId: null,
  slug: null,
  title: "Deterministic Engine Smoke Fixture",
  entryUrl: null,
  scopeTag: "engine-smoke",
  backends: Object.freeze(["cpu-f64"]),
  defaultBudget: Object.freeze({
    maxSweepPoints: 10000,
    maxSamples: 1000000,
    maxReplicates: 1000,
    maxWallMs: 30000,
  }),
  status: "PASS",
  implementationVersion: "1.0.0",
  defaultRecipeVersion: DEFAULT_RECIPE_VERSION,
  defaultRecipe: buildDefaultSmokeRecipe,
  estimateWorkload: defaultWorkloadEstimate,
  isSmokeFixture: true,
  paramsSchema: SMOKE_PARAMS_SCHEMA,
  validateParams: smokeParamsValidator,
  validateSweep: smokeSweepValidator,
  definition: Object.freeze({
    formula: "y = x * x + 0.5 * u, u = nextFloat() from deriveSampleSeed(recipeHash, sweepIndexTuple, replicateIndex)",
    defaultSeed: 12345,
  }),
  extensions: Object.freeze({ plannedPacket: "P1" }),
});

export function listResearchExperiments() {
  return RESEARCH_EXPERIMENTS.slice();
}

export function listAllExperiments(options) {
  const includeSmoke = !!(options && options.includeSmoke);
  const out = RESEARCH_EXPERIMENTS.slice();
  if (includeSmoke) out.push(SMOKE_EXPERIMENT);
  return out;
}

export function getExperimentById(id) {
  if (typeof id !== "string") return null;
  if (id === SMOKE_EXPERIMENT.id) return SMOKE_EXPERIMENT;
  return RESEARCH_EXPERIMENTS.find((e) => e.id === id) || null;
}

/* Versioned per-entry default recipe factory (B07). Always returns a fresh,
 * schema-valid recipe with a permitted backend, compatible precision, valid
 * parameters, valid sweep axes, budgets, and seed.
 */
export function createDefaultRecipe(experimentId) {
  const exp = getExperimentById(experimentId);
  if (!exp || typeof exp.defaultRecipe !== "function") {
    throw new RangeError("unknown experiment id: " + String(experimentId));
  }
  return exp.defaultRecipe();
}
