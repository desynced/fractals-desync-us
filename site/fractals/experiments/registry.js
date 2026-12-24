/* Research experiment registry for fractals.desync.us v1.4.
 * Lists the 14 planned research experiments (EXP-01-001 .. EXP-14-001), one per
 * directory entry in ../registry.js, plus the deterministic smoke fixture
 * EXP-00-SMOKE used for engine verification in Packet P1.
 * Each registry entry owns its parameterSchema, sweepSchema, metricSchema,
 * estimateWorkload, verifySample, and verifySummary contracts so schema.js
 * never grows an experiment-specific if/else chain.
 * Pure ES module (Node + browser). Bare relative imports only. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { fractals } from "../registry.js";
import { createPrng } from "./prng.js";
import { welfordSummary, kahanSumValues, quantileR7, compareResiduals } from "./stats.js";
import {
  EXP01_ID,
  EXP01_IMPLEMENTATION_VERSION,
  EXP01_DEFAULT_BUDGET,
  EXP01_PARAMETER_SCHEMA,
  EXP01_SWEEP_SCHEMA,
  EXP01_METRIC_SCHEMA,
  buildDefaultExp01Recipe,
  estimateExp01Workload,
  validateExp01Params,
  validateExp01Sweep,
  executeExp01Sample,
  summarizeExp01,
  evaluateExp01Status,
  verifyExp01Sample,
  verifyExp01Summary,
} from "./entries/exp01_kleinian.js";
import {
  EXP02_ID,
  EXP02_IMPLEMENTATION_VERSION,
  EXP02_DEFAULT_BUDGET,
  EXP02_PARAMETER_SCHEMA,
  EXP02_SWEEP_SCHEMA,
  EXP02_METRIC_SCHEMA,
  buildDefaultExp02Recipe,
  estimateExp02Workload,
  validateExp02Params,
  validateExp02Sweep,
  executeExp02Sample,
  summarizeExp02,
  evaluateExp02Status,
  verifyExp02Sample,
  verifyExp02Summary,
} from "./entries/exp02_henon_atanh.js";
import {
  EXP03_ID,
  EXP03_IMPLEMENTATION_VERSION,
  EXP03_DEFAULT_BUDGET,
  EXP03_PARAMETER_SCHEMA,
  EXP03_SWEEP_SCHEMA,
  EXP03_METRIC_SCHEMA,
  buildDefaultExp03Recipe,
  estimateExp03Workload,
  validateExp03Params,
  validateExp03Sweep,
  executeExp03Sample,
  summarizeExp03,
  evaluateExp03Status,
  verifyExp03Sample,
  verifyExp03Summary,
} from "./entries/exp03_mandelbox.js";
import {
  EXP04_ID,
  EXP04_IMPLEMENTATION_VERSION,
  EXP04_DEFAULT_BUDGET,
  EXP04_PARAMETER_SCHEMA,
  EXP04_SWEEP_SCHEMA,
  EXP04_METRIC_SCHEMA,
  buildDefaultExp04Recipe,
  estimateExp04Workload,
  validateExp04Params,
  validateExp04Sweep,
  executeExp04Sample,
  summarizeExp04,
  evaluateExp04Status,
  verifyExp04Sample,
  verifyExp04Summary,
} from "./entries/exp04_quat_julia.js";
import {
  EXP05_ID,
  EXP05_IMPLEMENTATION_VERSION,
  EXP05_DEFAULT_BUDGET,
  EXP05_PARAMETER_SCHEMA,
  EXP05_SWEEP_SCHEMA,
  EXP05_METRIC_SCHEMA,
  buildDefaultExp05Recipe,
  estimateExp05Workload,
  validateExp05Params,
  validateExp05Sweep,
  executeExp05Sample,
  summarizeExp05,
  evaluateExp05Status,
  verifyExp05Sample,
  verifyExp05Summary,
} from "./entries/exp05_apollonian.js";
import {
  EXP06_ID,
  EXP06_IMPLEMENTATION_VERSION,
  EXP06_DEFAULT_BUDGET,
  EXP06_PARAMETER_SCHEMA,
  EXP06_SWEEP_SCHEMA,
  EXP06_METRIC_SCHEMA,
  buildDefaultExp06Recipe,
  estimateExp06Workload,
  validateExp06Params,
  validateExp06Sweep,
  executeExp06Sample,
  summarizeExp06,
  evaluateExp06Status,
  verifyExp06Sample,
  verifyExp06Summary,
} from "./entries/exp06_picard_h3.js";
import {
  EXP07_ID,
  EXP07_IMPLEMENTATION_VERSION,
  EXP07_PARAMETER_SCHEMA,
  EXP07_SWEEP_SCHEMA,
  EXP07_METRIC_SCHEMA,
  EXP07_DEFAULT_BUDGET,
  buildDefaultExp07Recipe,
  executeExp07Sample,
  summarizeExp07,
  evaluateExp07Status,
  validateExp07Sweep,
  estimateExp07Workload,
  verifyExp07Sample,
  verifyExp07Summary,
} from "./entries/exp07_lwe.js";
import {
  EXP08_ID,
  EXP08_IMPLEMENTATION_VERSION,
  EXP08_DEFAULT_BUDGET,
  EXP08_PARAMETER_SCHEMA,
  EXP08_SWEEP_SCHEMA,
  EXP08_METRIC_SCHEMA,
  buildDefaultExp08Recipe,
  estimateExp08Workload,
  validateExp08Params,
  validateExp08Sweep,
  executeExp08Sample,
  summarizeExp08,
  evaluateExp08Status,
  verifyExp08Sample,
  verifyExp08Summary,
} from "./entries/exp08_dde_silk.js";
import {
  EXP09_ID,
  EXP09_IMPLEMENTATION_VERSION,
  EXP09_PARAMETER_SCHEMA,
  EXP09_SWEEP_SCHEMA,
  EXP09_METRIC_SCHEMA,
  EXP09_DEFAULT_BUDGET,
  buildDefaultExp09Recipe,
  executeExp09Sample,
  summarizeExp09,
  evaluateExp09Status,
  validateExp09Params,
  validateExp09Sweep,
  estimateExp09Workload,
  verifyExp09Sample,
  verifyExp09Summary,
} from "./entries/exp09_isogeny.js";
import {
  EXP10_ID,
  EXP10_IMPLEMENTATION_VERSION,
  EXP10_DEFAULT_BUDGET,
  EXP10_PARAMETER_SCHEMA,
  EXP10_SWEEP_SCHEMA,
  EXP10_METRIC_SCHEMA,
  buildDefaultExp10Recipe,
  estimateExp10Workload,
  validateExp10Params,
  validateExp10Sweep,
  executeExp10Sample,
  summarizeExp10,
  evaluateExp10Status,
  verifyExp10Sample,
  verifyExp10Summary,
} from "./entries/exp10_fricke_vogt.js";
import {
  EXP11_ID,
  EXP11_IMPLEMENTATION_VERSION,
  EXP11_PARAMETER_SCHEMA,
  EXP11_SWEEP_SCHEMA,
  EXP11_METRIC_SCHEMA,
  EXP11_DEFAULT_BUDGET,
  buildDefaultExp11Recipe,
  executeExp11Sample,
  summarizeExp11,
  evaluateExp11Status,
  validateExp11Params,
  validateExp11Sweep,
  estimateExp11Workload,
  verifyExp11Sample,
  verifyExp11Summary,
} from "./entries/exp11_hqc.js";
import {
  EXP12_ID,
  EXP12_IMPLEMENTATION_VERSION,
  EXP12_PARAMETER_SCHEMA,
  EXP12_SWEEP_SCHEMA,
  EXP12_METRIC_SCHEMA,
  EXP12_DEFAULT_BUDGET,
  buildDefaultExp12Recipe,
  executeExp12Sample,
  summarizeExp12,
  evaluateExp12Status,
  validateExp12Params,
  validateExp12Sweep,
  estimateExp12Workload,
  verifyExp12Sample,
  verifyExp12Summary,
} from "./entries/exp12_fri.js";
import {
  EXP13_ID,
  EXP13_IMPLEMENTATION_VERSION,
  EXP13_PARAMETER_SCHEMA,
  EXP13_SWEEP_SCHEMA,
  EXP13_METRIC_SCHEMA,
  EXP13_DEFAULT_BUDGET,
  buildDefaultExp13Recipe,
  executeExp13Sample,
  summarizeExp13,
  evaluateExp13Status,
  validateExp13Params,
  validateExp13Sweep,
  estimateExp13Workload,
  verifyExp13Sample,
  verifyExp13Summary,
} from "./entries/exp13_richelot.js";
import {
  EXP14_ID,
  EXP14_IMPLEMENTATION_VERSION,
  EXP14_DEFAULT_BUDGET,
  EXP14_PARAMETER_SCHEMA,
  EXP14_SWEEP_SCHEMA,
  EXP14_METRIC_SCHEMA,
  buildDefaultExp14Recipe,
  estimateExp14Workload,
  validateExp14Params,
  validateExp14Sweep,
  executeExp14Sample,
  summarizeExp14,
  evaluateExp14Status,
  verifyExp14Sample,
  verifyExp14Summary,
} from "./entries/exp14_uov_mayo.js";

export const EXPERIMENT_STATUSES = Object.freeze([
  "PASS",
  "FAIL",
  "SKIPPED",
  "UNSUPPORTED",
  "NOT_IMPLEMENTED",
  "INCONCLUSIVE",
  "INCOMPLETE",
]);

export const SUPPORTED_PARAM_DESCRIPTOR_TYPES = Object.freeze([
  "number",
  "integer",
  "boolean",
  "string",
  "enum",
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
 * All 14/14 research experiments are IMPLEMENTED with executable backends and
 * explicit verification claim metadata.
 */
const RESEARCH_PLAN = [
  {
    n: "01",
    scopeTag: "limit-set-geometry",
    backends: ["cpu-f64"],
    plannedBackends: ["cpu-mpmath"],
    plannedPacket: "P4",
    description: "Schottky/Kleinian reduced-word orbit sampling, Mobius invariant residual checks, and multiscale box-count slope estimation.",
    unitOfAnalysis: "Kleinian word-tree sweep sample",
    limitations: "Finite word-length and Float64 box-count slope; not an exact Hausdorff dimension proof.",
    leanScope: "None (numerical Float64 limit-set sampling; no corresponding Lean theorem in lean/FractalsProofs.lean)",
  },
  {
    n: "02",
    scopeTag: "orbit-dynamics",
    backends: ["cpu-f64"],
    plannedBackends: [],
    plannedPacket: "P4",
    description: "Branch-aware Henon-Atanh orbit stability, escape vs execution-status separation, and finite-time Lyapunov residual checks.",
    unitOfAnalysis: "Henon-Atanh parameter-orbit sample",
    limitations: "Finite-horizon Float64 orbits on principal atanh branch; excludes non-finite/overflow escapes from bounded rates.",
    leanScope: "None (numerical Float64 orbit dynamics; no corresponding Lean theorem in lean/FractalsProofs.lean)",
  },
  {
    n: "03",
    scopeTag: "escape-time-distance",
    backends: ["cpu-f64"],
    plannedBackends: ["webgl2-f32"],
    plannedPacket: "P2",
    description: "Mandelbox fold-boundary distance-estimator accuracy, Float32-vs-Float64 ray disagreement, and point-DE overshoot probes.",
    unitOfAnalysis: "Mandelbox 3D ray sample",
    limitations: "CPU mixed-precision f32 DE inside Float64 ray loop; UNRESOLVED dual-resolution rays excluded from eligible denominators.",
    leanScope: "None (numerical ray-marching study; no corresponding Lean theorem in lean/FractalsProofs.lean)",
  },
  {
    n: "04",
    scopeTag: "escape-time-distance",
    backends: ["cpu-f64"],
    plannedBackends: ["webgl2-f32"],
    plannedPacket: "P2",
    description: "Quaternion Julia exact 4x4 real Frechet Jacobian vs scalar derivative bound, finite-difference verification, and 4D ray comparison.",
    unitOfAnalysis: "Quaternion Julia 4D-slice ray sample",
    limitations: "Directional Jacobian DE is heuristic (not guaranteed conservative); UNRESOLVED rays excluded from eligible denominators.",
    leanScope: "None (numerical 4x4 Jacobian and ray study; no corresponding Lean theorem in lean/FractalsProofs.lean)",
  },
  {
    n: "05",
    scopeTag: "sphere-inversion-geometry",
    backends: ["cpu-f64"],
    plannedBackends: ["cpu-mpmath"],
    plannedPacket: "P4",
    description: "Apollonian oriented-bend Descartes quadratic invariant checks and depth-stratified sphere-inversion configuration counts.",
    unitOfAnalysis: "Apollonian inversion configuration sample",
    limitations: "Finite inversion depth in Float64; mpmath arbitrary-precision backend is planned only.",
    leanScope: "None (Descartes quadratic checked numerically + Python cross-check; no corresponding Lean theorem in lean/FractalsProofs.lean)",
  },
  {
    n: "06",
    scopeTag: "modular-group-geometry",
    backends: ["cpu-f64"],
    plannedBackends: ["cpu-exact"],
    plannedPacket: "P4",
    description: "Picard group PSL(2, Z[i]) fundamental-domain reduction on H3, isometric residual checks, and word-orbit failure separation.",
    unitOfAnalysis: "PSL(2, Z[i]) H3 orbit reduction sample",
    limitations: "Float64 H3 reduction with explicit step-budget failure separation; exact Gaussian-integer backend planned.",
    leanScope: "None (numerical H3 reduction + Python cross-check; no corresponding Lean theorem in lean/FractalsProofs.lean)",
  },
  {
    n: "07",
    scopeTag: "lattice-decoding",
    backends: ["cpu-exact", "cpu-f64"],
    plannedBackends: [],
    plannedPacket: "P2",
    description: "Paired coordinate rounding, Babai nearest-plane, LLL-reduced Babai, and exact CVP on 2D/low-dim LWE lattices across skewness.",
    unitOfAnalysis: "paired lattice decoding instance",
    limitations: "Toy low-dimensional lattices for exact CVP feasibility; illustrates geometric failure modes rather than cryptographic security bounds.",
    leanScope: "Lean 4 (lean/FractalsProofs.lean): FractalsProofs.unimodular_shear2_det_one, FractalsProofs.unimodular_shear2_preserves_det, FractalsProofs.unimodular_shear3_preserves_det (integer unimodular shear determinant identities; verified by verify-lean CI)",
  },
  {
    n: "08",
    scopeTag: "delay-embedding-dynamics",
    backends: ["cpu-f64"],
    plannedBackends: [],
    plannedPacket: "P4",
    description: "Mackey-Glass delay-differential equation step-refinement convergence, Hopf bifurcation separation, and amplitude statistics.",
    unitOfAnalysis: "DDE delay-buffer trajectory sample",
    limitations: "Finite RK4 delay-buffer horizon in Float64; compares discrete step sizes rather than proving global attractors.",
    leanScope: "None (numerical DDE integration + Python cross-check; no corresponding Lean theorem in lean/FractalsProofs.lean)",
  },
  {
    n: "09",
    scopeTag: "isogeny-graph",
    backends: ["cpu-exact", "cpu-f64"],
    plannedBackends: [],
    plannedPacket: "P3",
    description: "Supersingular 2-isogeny expander graph spectral gap, Ramanujan margin, and total-variation mixing across small primes.",
    unitOfAnalysis: "supersingular isogeny walk trial",
    limitations: "Small textbook primes where full exact adjacency and spectrum are computable in-browser.",
    leanScope: "No corresponding Lean theorem in lean/FractalsProofs.lean (independent Python and SageMath cross-checks only; verify-sagemath CI)",
  },
  {
    n: "10",
    scopeTag: "trace-map-surface",
    backends: ["cpu-f64"],
    plannedBackends: ["cpu-mpmath"],
    plannedPacket: "P2",
    description: "Fricke-Vogt Markov trace-map invariant conservation, finite periodic spectral bands, and escape-time stability.",
    unitOfAnalysis: "trace-map parameter-orbit sample",
    limitations: "Float64 trace iteration with finite band depth; mpmath backend is planned only.",
    leanScope: "Lean 4 (lean/FractalsProofs.lean): FractalsProofs.vieta_involution, FractalsProofs.vieta_preserves_fricke, FractalsProofs.trace_map_preserves_fricke (integer Vieta involution and Fricke polynomial invariance; verified by verify-lean CI)",
  },
  {
    n: "11",
    scopeTag: "syndrome-decoding",
    backends: ["cpu-exact"],
    plannedBackends: [],
    plannedPacket: "P3",
    description: "Toy quasi-cyclic binary syndrome decoding comparing Gallager bit-flipping, min-sum BP, and exact ML across block lengths.",
    unitOfAnalysis: "binary syndrome decoding trial",
    limitations: "Toy small block lengths enabling exact ML comparison; not a production HQC parameter set.",
    leanScope: "Lean 4 (lean/FractalsProofs.lean): FractalsProofs.gf2_xor_involution, FractalsProofs.gf2_xor_comm, FractalsProofs.gf2_xor_assoc, FractalsProofs.gf2_xor_self, FractalsProofs.gf2_and_xor_distrib, FractalsProofs.vecXor_involution, FractalsProofs.gf2_dot_xor_linear, FractalsProofs.gf2_syndrome_linear (GF(2) XOR and syndrome linearity over Bool / List Bool; verified by verify-lean CI)",
  },
  {
    n: "12",
    scopeTag: "polynomial-folding",
    backends: ["cpu-exact"],
    plannedBackends: [],
    plannedPacket: "P2",
    description: "Exact finite-field FRI polynomial folding, Reed-Solomon proximity rejection rates, and single- vs multi-query soundness.",
    unitOfAnalysis: "FRI folding and query trial",
    limitations: "Small finite-field domains where exact degree and codebook proximity are enumerable.",
    leanScope: "No corresponding Lean theorem in lean/FractalsProofs.lean (independent Python cross-check only)",
  },
  {
    n: "13",
    scopeTag: "genus2-isogeny-graph",
    backends: ["cpu-exact", "cpu-f64"],
    plannedBackends: [],
    plannedPacket: "P3",
    description: "Genus-2 Richelot (2,2)-isogeny local graph walks, 15-partition invariant verification, and Humbert split-surface hit rates.",
    unitOfAnalysis: "Richelot (2,2)-isogeny walk trial",
    limitations: "Small primes and verified local Richelot graph structure; does not claim full large-p completeness.",
    leanScope: "No corresponding Lean theorem in lean/FractalsProofs.lean (independent Python and SageMath cross-checks only; verify-sagemath CI)",
  },
  {
    n: "14",
    scopeTag: "multivariate-quadric",
    backends: ["cpu-exact", "cpu-f64"],
    plannedBackends: [],
    plannedPacket: "P3",
    description: "Toy UOV and MAYO finite-field quadratic systems measuring Oil-subspace linear-system rank, solvability, and whip-up structure.",
    unitOfAnalysis: "finite-field quadratic system instance",
    limitations: "Toy small-field UOV/MAYO dimensions for exact rank enumeration; not full NIST security levels.",
    leanScope: "Lean 4 (lean/FractalsProofs.lean): FractalsProofs.uov_oil_vanishes, FractalsProofs.uov_oil_linear_in_oil (integer Oil-subspace quadratic identities, not finite-field proofs; verified by verify-lean CI)",
  },
];

export function isBackendRuntimeAvailable(backend, env) {
  if (backend === "cpu-f64" || backend === "cpu-f32" || backend === "cpu-exact") return true;
  if (backend === "webgl2-f32") {
    if (env && typeof env.hasWebGL2 === "boolean") return env.hasWebGL2;
    return typeof WebGL2RenderingContext !== "undefined";
  }
  if (backend === "cpu-mpmath") {
    if (env && typeof env.hasMpmath === "boolean") return env.hasMpmath;
    return false;
  }
  return false;
}

function buildBackendExecutor(backend, impl) {
  const defaultPrecision = defaultPrecisionFor(backend);
  const precision = (impl && typeof impl.precision === "string" && impl.precision) ? impl.precision : defaultPrecision;
  const implementationVersion = impl && impl.implementationVersion ? impl.implementationVersion : "0.0.0-not-implemented";
  return Object.freeze({
    backend,
    precision,
    defaultPrecision,
    implementationVersion,
    executeSample: impl.executeSample,
    summarize: impl.summarize,
    evaluateStatus: typeof impl.evaluateStatus === "function"
      ? impl.evaluateStatus
      : () => ({ status: "PASS", errors: [], warnings: [] }),
    isAvailable(env) {
      return isBackendRuntimeAvailable(backend, env);
    },
    reportProvenance(_recipe, executionMode) {
      return {
        backend,
        precision,
        implementationVersion,
        executionMode,
      };
    },
  });
}

/* Registry-owned parameter descriptors (B09 + B14). Each entry lists the
 * parameter names it accepts with an explicit supported descriptor type and
 * bounds. Unknown parameters and unsupported descriptor types are rejected.
 */
export const NO_PARAMS_SCHEMA = Object.freeze({});

export const SMOKE_PARAMS_SCHEMA = Object.freeze({
  residualAtol: Object.freeze({ type: "number", min: 0, description: "absolute tolerance of the smoke residual check" }),
  residualRtol: Object.freeze({ type: "number", min: 0, description: "relative tolerance of the smoke residual check" }),
});

export const UNIMPLEMENTED_SWEEP_SCHEMA = Object.freeze({
  requiredAxes: Object.freeze([]),
  allowAdditionalAxes: true,
  axes: Object.freeze({}),
});

export const UNIMPLEMENTED_METRIC_SCHEMA = Object.freeze({
  sampleFields: Object.freeze({}),
  summaryFields: Object.freeze({
    implemented: Object.freeze({ type: "boolean", exact: false }),
    plannedPacket: Object.freeze({ type: "string", nullable: true }),
  }),
});

export const SMOKE_SWEEP_SCHEMA = Object.freeze({
  requiredAxes: Object.freeze(["x"]),
  allowAdditionalAxes: true,
  axes: Object.freeze({
    x: Object.freeze({ type: "number", finite: true, required: true }),
  }),
});

export const SMOKE_METRIC_SCHEMA = Object.freeze({
  sampleFields: Object.freeze({
    sampleIndex: Object.freeze({ type: "integer", min: 0 }),
    sweepIndex: Object.freeze({ type: "integer", min: 0 }),
    sweepIndexTuple: Object.freeze({ type: "integer-array", min: 0 }),
    replicateIndex: Object.freeze({ type: "integer", min: 0 }),
    replicates: Object.freeze({ type: "integer", min: 1 }),
    seed: Object.freeze({ type: "hex64" }),
    x: Object.freeze({ type: "float64" }),
    u: Object.freeze({ type: "float64", min: 0, maxExclusive: 1 }),
    harmonic: Object.freeze({ type: "float64" }),
    y: Object.freeze({ type: "float64" }),
    latticeResidual: Object.freeze({ type: "float64" }),
    harmonicResidual: Object.freeze({ type: "float64" }),
  }),
  summaryFields: Object.freeze({
    count: Object.freeze({ type: "integer", min: 0 }),
    mean: Object.freeze({ type: "float64", nullable: true }),
    sampleVariance: Object.freeze({ type: "float64", nullable: true }),
    sampleStd: Object.freeze({ type: "float64", nullable: true }),
    min: Object.freeze({ type: "float64", nullable: true }),
    max: Object.freeze({ type: "float64", nullable: true }),
    sum: Object.freeze({ type: "float64", nullable: true }),
    kahanSum: Object.freeze({ type: "float64", nullable: true }),
    q25: Object.freeze({ type: "float64", nullable: true }),
    median: Object.freeze({ type: "float64", nullable: true }),
    q75: Object.freeze({ type: "float64", nullable: true }),
    residualCheck: Object.freeze({ type: "object", nullable: true }),
  }),
});

const SMOKE_SAMPLE_KEYS = Object.freeze(Object.keys(SMOKE_METRIC_SCHEMA.sampleFields));
const SMOKE_SUMMARY_KEYS = Object.freeze(Object.keys(SMOKE_METRIC_SCHEMA.summaryFields));
const SMOKE_RESIDUAL_CHECK_KEYS = Object.freeze(["pass", "count", "failedCount", "maxAbsError", "atol", "rtol"]);
const UNIMPLEMENTED_SUMMARY_KEYS = Object.freeze(["implemented", "plannedPacket"]);

function isPlainObject(v) {
  if (v === null || typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function isFiniteNumber(v) {
  return typeof v === "number" && Number.isFinite(v);
}

function sameNumber(a, b) {
  if (a === null || a === undefined) return b === null || b === undefined;
  if (b === null || b === undefined) return false;
  return typeof a === "number" && typeof b === "number" && a === b;
}

/* Validate parameters against a descriptor map. report(path, code, message)
 * receives each error. Unsupported parameter descriptor types are rejected
 * explicitly (B14). Returns the number of errors reported.
 */
export function validateParamsAgainstSchema(paramsSchema, params, path, report) {
  let n = 0;
  const fail = (p, code, message) => { n++; report(p, code, message); };
  if (!isPlainObject(paramsSchema)) {
    fail(path, "UNSUPPORTED_PARAMETER_DESCRIPTOR", "parameter schema must be a plain object");
    return n;
  }
  for (const dk of Object.keys(paramsSchema)) {
    const desc = paramsSchema[dk];
    if (!isPlainObject(desc) || typeof desc.type !== "string" || !SUPPORTED_PARAM_DESCRIPTOR_TYPES.includes(desc.type)) {
      fail(path + "." + dk, "UNSUPPORTED_PARAMETER_DESCRIPTOR",
        "unsupported parameter descriptor type for " + dk + ": " + String(desc && desc.type));
    } else if (desc.type === "enum" && (!Array.isArray(desc.values) || desc.values.length === 0)) {
      fail(path + "." + dk, "UNSUPPORTED_PARAMETER_DESCRIPTOR",
        "enum parameter descriptor for " + dk + " requires a non-empty values array");
    }
  }
  if (params === undefined) return n;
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
    if (!isPlainObject(d) || typeof d.type !== "string" || !SUPPORTED_PARAM_DESCRIPTOR_TYPES.includes(d.type)) {
      continue;
    }
    const v = params[k];
    if (d.type === "number") {
      if (typeof v !== "number" || !Number.isFinite(v)) {
        fail(kp, "INVALID_PARAMETER", k + " must be a finite number");
      } else if ((d.min !== undefined && v < d.min) || (d.max !== undefined && v > d.max)) {
        fail(kp, "INVALID_PARAMETER", k + " is outside its allowed range");
      }
    } else if (d.type === "integer") {
      if (typeof v !== "number" || !Number.isInteger(v)) {
        fail(kp, "INVALID_PARAMETER", k + " must be an integer");
      } else if (!Number.isSafeInteger(v)) {
        fail(kp, "UNSAFE_INTEGER", k + " exceeds Number.MAX_SAFE_INTEGER");
      } else if ((d.min !== undefined && v < d.min) || (d.max !== undefined && v > d.max)) {
        fail(kp, "INVALID_PARAMETER", k + " is outside its allowed range");
      }
    } else if (d.type === "boolean") {
      if (typeof v !== "boolean") {
        fail(kp, "INVALID_PARAMETER", k + " must be a boolean");
      }
    } else if (d.type === "string") {
      if (typeof v !== "string") {
        fail(kp, "INVALID_PARAMETER", k + " must be a string");
      } else if ((d.minLength !== undefined && v.length < d.minLength) || (d.maxLength !== undefined && v.length > d.maxLength)) {
        fail(kp, "INVALID_PARAMETER", k + " string length is outside its allowed range");
      } else if (d.pattern instanceof RegExp && !d.pattern.test(v)) {
        fail(kp, "INVALID_PARAMETER", k + " does not match required pattern");
      }
    } else if (d.type === "enum") {
      if (Array.isArray(d.values) && !d.values.includes(v)) {
        fail(kp, "INVALID_PARAMETER", k + " must be one of the allowed enum values");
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

/* Registry-owned sample verifier for EXP-00-SMOKE (B13 + B14).
 * Reconstructs expected sweep coordinates, derived sample seed, PRNG stream
 * output u, and deterministic kernel outputs (y, latticeResidual, harmonic,
 * harmonicResidual).
 */
function verifySmokeSample(s, ctx, reportError) {
  const sp = "$.results[" + ctx.index + "]";
  if (!isPlainObject(s)) {
    reportError(sp, "INVALID_SAMPLE", "smoke sample must be an object");
    return;
  }
  for (const k of Object.keys(s)) {
    if (!SMOKE_SAMPLE_KEYS.includes(k)) {
      reportError(sp + "." + k, "UNKNOWN_KEY", "unknown smoke sample key " + k);
    }
  }
  let bad = false;
  for (const k of ["x", "u", "harmonic", "y", "latticeResidual", "harmonicResidual"]) {
    if (!isFiniteNumber(s[k])) {
      reportError(sp + "." + k, "NON_FINITE_SAMPLE", k + " must be a finite number");
      bad = true;
    }
  }
  if (typeof s.seed !== "string" || !/^[0-9a-f]{16}$/.test(s.seed)) {
    reportError(sp + ".seed", "INVALID_SAMPLE", "seed must be 16 lowercase hex chars");
    bad = true;
  } else if (typeof ctx.expectedSeed === "string" && s.seed !== ctx.expectedSeed) {
    reportError(sp + ".seed", "SAMPLE_SEED_MISMATCH",
      "sample seed differs from deriveSampleSeed(recipeHash, sweepIndexTuple, replicateIndex)");
  }
  if (!Number.isSafeInteger(s.replicates) || s.replicates !== ctx.recipe.replicates) {
    reportError(sp + ".replicates", "INVALID_SAMPLE", "sample replicates differs from recipe");
  }
  if (bad || !ctx.identityValid) return;

  if (s.u < 0 || s.u >= 1) {
    reportError(sp + ".u", "INVALID_SAMPLE", "u must be in [0, 1)");
  }
  // Reconstruct expected PRNG output from the derived sample seed.
  if (typeof ctx.expectedSeed === "string") {
    const prng = createPrng(ctx.expectedSeed);
    const expectedU = prng.nextFloat();
    if (s.u !== expectedU) {
      reportError(sp + ".u", "SAMPLE_INCONSISTENT", "u differs from deterministic PRNG stream output");
    }
  }
  // Reconstruct expected x from sweep coordinates.
  if (!ctx.expectedSweepValues || !Object.hasOwn(ctx.expectedSweepValues, "x") || !isFiniteNumber(ctx.expectedSweepValues.x)) {
    reportError(sp + ".x", "SAMPLE_INCONSISTENT", "expected sweep value x is unavailable");
  } else if (s.x !== ctx.expectedSweepValues.x) {
    reportError(sp + ".x", "SAMPLE_INCONSISTENT", "x differs from the sweep value");
  }

  const expectedY = s.x * s.x + 0.5 * s.u;
  if (s.y !== expectedY) {
    reportError(sp + ".y", "SAMPLE_INCONSISTENT", "y differs from x*x + 0.5*u");
  }
  const expectedLatticeResidual = s.y - s.x * s.x;
  if (s.latticeResidual !== expectedLatticeResidual) {
    reportError(sp + ".latticeResidual", "SAMPLE_INCONSISTENT", "latticeResidual differs from y - x*x");
  }
  const expectedHarmonic = 1 / (ctx.expectedSweepIndex + ctx.expectedReplicateIndex + 1);
  if (s.harmonic !== expectedHarmonic) {
    reportError(sp + ".harmonic", "SAMPLE_INCONSISTENT", "harmonic differs from 1/(k+1)");
  }
  const expectedHarmonicResidual = s.latticeResidual - expectedHarmonic;
  if (s.harmonicResidual !== expectedHarmonicResidual) {
    reportError(sp + ".harmonicResidual", "SAMPLE_INCONSISTENT", "harmonicResidual differs from latticeResidual - harmonic");
  }
}

/* Registry-owned summary verifier for EXP-00-SMOKE (B13 + B14). */
function verifySmokeSummary(r, ctx, reportError) {
  const results = r.results;
  const recipe = ctx.recipe;
  const summary = r.summary === undefined ? {} : r.summary;
  if (results.length === 0) {
    if (Object.keys(summary).length !== 0) {
      reportError("$.summary", "SUMMARY_INCONSISTENT", "summary must be empty when no samples were computed");
    }
    return;
  }
  for (const k of Object.keys(summary)) {
    if (!SMOKE_SUMMARY_KEYS.includes(k)) {
      reportError("$.summary." + k, "UNKNOWN_KEY", "unknown smoke summary key " + k);
    }
  }
  if (results.some((s) => !isPlainObject(s) || !isFiniteNumber(s.y) || !isFiniteNumber(s.u) || !isFiniteNumber(s.latticeResidual))) {
    return;
  }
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
      reportError("$.summary." + k, "SUMMARY_INCONSISTENT", "summary " + k + " does not match the sample records");
    }
  }
  const rc = summary.residualCheck;
  if (!isPlainObject(rc)) {
    reportError("$.summary.residualCheck", "SUMMARY_INCONSISTENT", "residualCheck is required");
  } else {
    for (const k of Object.keys(rc)) {
      if (!SMOKE_RESIDUAL_CHECK_KEYS.includes(k)) {
        reportError("$.summary.residualCheck." + k, "UNKNOWN_KEY", "unknown residualCheck key " + k);
      }
    }
    if (rc.pass !== check.pass || rc.count !== check.count || rc.failedCount !== check.failedCount
      || !sameNumber(rc.maxAbsError, check.maxAbsError) || rc.atol !== atol || rc.rtol !== rtol) {
      reportError("$.summary.residualCheck", "SUMMARY_INCONSISTENT", "residualCheck does not match the sample records");
    }
  }
  if (r.status === "PASS" && !(check.ok && check.pass)) {
    reportError("$.status", "MANDATORY_CHECK_FAILED", "PASS requires a passing smoke residual check");
  }
  if (r.status === "FAIL" && check.ok && check.pass) {
    reportError("$.status", "STATUS_INCONSISTENT", "FAIL contradicts a passing smoke residual check");
  }
}

/* Registry-owned verifier for unimplemented research experiments (B14).
 * Strictly constrains terminal status to NOT_IMPLEMENTED, 0 samples, and
 * summary fields to { implemented: false, plannedPacket } (no fabricated metrics).
 */
function verifyUnimplementedSample(_s, ctx, reportError) {
  reportError("$.results[" + ctx.index + "]", "NOT_IMPLEMENTED_WITH_SAMPLES",
    ctx.exp.id + " is not implemented and cannot carry computed samples");
}

function verifyUnimplementedSummary(r, ctx, reportError) {
  const exp = ctx.exp;
  if (r.status !== "NOT_IMPLEMENTED") {
    reportError("$.status", r.status === "PASS" ? "PASS_NOT_IMPLEMENTED" : "INVALID_STATUS",
      exp.id + " is not implemented and may only report NOT_IMPLEMENTED");
  }
  if (r.completedSamples !== 0 || r.results.length !== 0) {
    reportError("$.results", "NOT_IMPLEMENTED_WITH_SAMPLES",
      exp.id + " is not implemented and requires zero computed samples");
  }
  const summary = r.summary === undefined ? {} : r.summary;
  if (!isPlainObject(summary)) {
    reportError("$.summary", "SUMMARY_INCONSISTENT", "summary must be an object");
    return;
  }
  for (const k of Object.keys(summary)) {
    if (!UNIMPLEMENTED_SUMMARY_KEYS.includes(k)) {
      reportError("$.summary." + k, "SUMMARY_INCONSISTENT",
        "unimplemented experiment summary cannot contain fabricated metric " + k);
    }
  }
  if (Object.hasOwn(summary, "implemented") && summary.implemented !== false) {
    reportError("$.summary.implemented", "SUMMARY_INCONSISTENT", "unimplemented experiment summary.implemented must be false");
  }
  const expectedPacket = exp && exp.extensions ? exp.extensions.plannedPacket : null;
  if (Object.hasOwn(summary, "plannedPacket") && summary.plannedPacket !== null && summary.plannedPacket !== expectedPacket) {
    reportError("$.summary.plannedPacket", "SUMMARY_INCONSISTENT",
      "unimplemented experiment summary.plannedPacket differs from registry");
  }
}

const DEFAULT_RESEARCH_BUDGET = Object.freeze({
  maxSweepPoints: 10000,
  maxSamples: 1000000,
  maxReplicates: 1000,
  maxWallMs: 120000,
});

const UNIMPLEMENTED_ALLOWED_STATUSES = Object.freeze(["NOT_IMPLEMENTED"]);
const SMOKE_ALLOWED_STATUSES = Object.freeze(["PASS", "FAIL", "INCOMPLETE", "INCONCLUSIVE", "UNSUPPORTED", "SKIPPED"]);

function entryForIndex(n) {
  return fractals.find((f) => f.index === n) || null;
}

function defaultPrecisionFor(backend) {
  return Object.hasOwn(DEFAULT_PRECISION_FOR_BACKEND, backend)
    ? DEFAULT_PRECISION_FOR_BACKEND[backend]
    : "float64";
}

function exp01ParamsValidator(params, path, report) {
  return validateParamsAgainstSchema(EXP01_PARAMETER_SCHEMA, params, path, report) +
    validateExp01Params(params, path, report);
}

function exp02ParamsValidator(params, path, report) {
  return validateParamsAgainstSchema(EXP02_PARAMETER_SCHEMA, params, path, report) +
    validateExp02Params(params, path, report);
}

function exp03ParamsValidator(params, path, report) {
  return validateParamsAgainstSchema(EXP03_PARAMETER_SCHEMA, params, path, report) +
    validateExp03Params(params, path, report);
}

function exp04ParamsValidator(params, path, report) {
  return validateParamsAgainstSchema(EXP04_PARAMETER_SCHEMA, params, path, report) +
    validateExp04Params(params, path, report);
}

function exp05ParamsValidator(params, path, report) {
  return validateParamsAgainstSchema(EXP05_PARAMETER_SCHEMA, params, path, report) +
    validateExp05Params(params, path, report);
}

function exp06ParamsValidator(params, path, report) {
  return validateParamsAgainstSchema(EXP06_PARAMETER_SCHEMA, params, path, report) +
    validateExp06Params(params, path, report);
}

function exp07ParamsValidator(params, path, report) {
  return validateParamsAgainstSchema(EXP07_PARAMETER_SCHEMA, params, path, report);
}

function exp08ParamsValidator(params, path, report) {
  return validateParamsAgainstSchema(EXP08_PARAMETER_SCHEMA, params, path, report) +
    validateExp08Params(params, path, report);
}

function exp09ParamsValidator(params, path, report) {
  return validateParamsAgainstSchema(EXP09_PARAMETER_SCHEMA, params, path, report) +
    validateExp09Params(params, path, report);
}

function exp10ParamsValidator(params, path, report) {
  return validateParamsAgainstSchema(EXP10_PARAMETER_SCHEMA, params, path, report) +
    validateExp10Params(params, path, report);
}

function exp11ParamsValidator(params, path, report) {
  return validateParamsAgainstSchema(EXP11_PARAMETER_SCHEMA, params, path, report) +
    validateExp11Params(params, path, report);
}

function exp12ParamsValidator(params, path, report) {
  return validateParamsAgainstSchema(EXP12_PARAMETER_SCHEMA, params, path, report) +
    validateExp12Params(params, path, report);
}

function exp13ParamsValidator(params, path, report) {
  return validateParamsAgainstSchema(EXP13_PARAMETER_SCHEMA, params, path, report) +
    validateExp13Params(params, path, report);
}

function exp14ParamsValidator(params, path, report) {
  return validateParamsAgainstSchema(EXP14_PARAMETER_SCHEMA, params, path, report) +
    validateExp14Params(params, path, report);
}

const IMPLEMENTED_RESEARCH_ENTRIES = Object.assign(Object.create(null), {
  [EXP01_ID]: Object.freeze({
    status: "IMPLEMENTED",
    implemented: true,
    allowedStatuses: SMOKE_ALLOWED_STATUSES,
    implementationVersion: EXP01_IMPLEMENTATION_VERSION,
    defaultBudget: EXP01_DEFAULT_BUDGET,
    defaultRecipe: buildDefaultExp01Recipe,
    estimateWorkload: estimateExp01Workload,
    parameterSchema: EXP01_PARAMETER_SCHEMA,
    paramsSchema: EXP01_PARAMETER_SCHEMA,
    sweepSchema: EXP01_SWEEP_SCHEMA,
    metricSchema: EXP01_METRIC_SCHEMA,
    validateParams: exp01ParamsValidator,
    validateSweep: validateExp01Sweep,
    executeSample: executeExp01Sample,
    summarize: summarizeExp01,
    evaluateStatus: evaluateExp01Status,
    verifySample: verifyExp01Sample,
    verifySummary: verifyExp01Summary,
  }),
  [EXP02_ID]: Object.freeze({
    status: "IMPLEMENTED",
    implemented: true,
    allowedStatuses: SMOKE_ALLOWED_STATUSES,
    implementationVersion: EXP02_IMPLEMENTATION_VERSION,
    defaultBudget: EXP02_DEFAULT_BUDGET,
    defaultRecipe: buildDefaultExp02Recipe,
    estimateWorkload: estimateExp02Workload,
    parameterSchema: EXP02_PARAMETER_SCHEMA,
    paramsSchema: EXP02_PARAMETER_SCHEMA,
    sweepSchema: EXP02_SWEEP_SCHEMA,
    metricSchema: EXP02_METRIC_SCHEMA,
    validateParams: exp02ParamsValidator,
    validateSweep: validateExp02Sweep,
    executeSample: executeExp02Sample,
    summarize: summarizeExp02,
    evaluateStatus: evaluateExp02Status,
    verifySample: verifyExp02Sample,
    verifySummary: verifyExp02Summary,
  }),
  [EXP03_ID]: Object.freeze({
    status: "IMPLEMENTED",
    implemented: true,
    allowedStatuses: SMOKE_ALLOWED_STATUSES,
    implementationVersion: EXP03_IMPLEMENTATION_VERSION,
    defaultBudget: EXP03_DEFAULT_BUDGET,
    defaultRecipe: buildDefaultExp03Recipe,
    estimateWorkload: estimateExp03Workload,
    parameterSchema: EXP03_PARAMETER_SCHEMA,
    paramsSchema: EXP03_PARAMETER_SCHEMA,
    sweepSchema: EXP03_SWEEP_SCHEMA,
    metricSchema: EXP03_METRIC_SCHEMA,
    validateParams: exp03ParamsValidator,
    validateSweep: validateExp03Sweep,
    executeSample: executeExp03Sample,
    summarize: summarizeExp03,
    evaluateStatus: evaluateExp03Status,
    verifySample: verifyExp03Sample,
    verifySummary: verifyExp03Summary,
  }),
  [EXP04_ID]: Object.freeze({
    status: "IMPLEMENTED",
    implemented: true,
    allowedStatuses: SMOKE_ALLOWED_STATUSES,
    implementationVersion: EXP04_IMPLEMENTATION_VERSION,
    defaultBudget: EXP04_DEFAULT_BUDGET,
    defaultRecipe: buildDefaultExp04Recipe,
    estimateWorkload: estimateExp04Workload,
    parameterSchema: EXP04_PARAMETER_SCHEMA,
    paramsSchema: EXP04_PARAMETER_SCHEMA,
    sweepSchema: EXP04_SWEEP_SCHEMA,
    metricSchema: EXP04_METRIC_SCHEMA,
    validateParams: exp04ParamsValidator,
    validateSweep: validateExp04Sweep,
    executeSample: executeExp04Sample,
    summarize: summarizeExp04,
    evaluateStatus: evaluateExp04Status,
    verifySample: verifyExp04Sample,
    verifySummary: verifyExp04Summary,
  }),
  [EXP05_ID]: Object.freeze({
    status: "IMPLEMENTED",
    implemented: true,
    allowedStatuses: SMOKE_ALLOWED_STATUSES,
    implementationVersion: EXP05_IMPLEMENTATION_VERSION,
    defaultBudget: EXP05_DEFAULT_BUDGET,
    defaultRecipe: buildDefaultExp05Recipe,
    estimateWorkload: estimateExp05Workload,
    parameterSchema: EXP05_PARAMETER_SCHEMA,
    paramsSchema: EXP05_PARAMETER_SCHEMA,
    sweepSchema: EXP05_SWEEP_SCHEMA,
    metricSchema: EXP05_METRIC_SCHEMA,
    validateParams: exp05ParamsValidator,
    validateSweep: validateExp05Sweep,
    executeSample: executeExp05Sample,
    summarize: summarizeExp05,
    evaluateStatus: evaluateExp05Status,
    verifySample: verifyExp05Sample,
    verifySummary: verifyExp05Summary,
  }),
  [EXP06_ID]: Object.freeze({
    status: "IMPLEMENTED",
    implemented: true,
    allowedStatuses: SMOKE_ALLOWED_STATUSES,
    implementationVersion: EXP06_IMPLEMENTATION_VERSION,
    defaultBudget: EXP06_DEFAULT_BUDGET,
    defaultRecipe: buildDefaultExp06Recipe,
    estimateWorkload: estimateExp06Workload,
    parameterSchema: EXP06_PARAMETER_SCHEMA,
    paramsSchema: EXP06_PARAMETER_SCHEMA,
    sweepSchema: EXP06_SWEEP_SCHEMA,
    metricSchema: EXP06_METRIC_SCHEMA,
    validateParams: exp06ParamsValidator,
    validateSweep: validateExp06Sweep,
    executeSample: executeExp06Sample,
    summarize: summarizeExp06,
    evaluateStatus: evaluateExp06Status,
    verifySample: verifyExp06Sample,
    verifySummary: verifyExp06Summary,
  }),
  [EXP07_ID]: Object.freeze({
    status: "IMPLEMENTED",
    implemented: true,
    allowedStatuses: SMOKE_ALLOWED_STATUSES,
    implementationVersion: EXP07_IMPLEMENTATION_VERSION,
    defaultBudget: EXP07_DEFAULT_BUDGET,
    defaultRecipe: buildDefaultExp07Recipe,
    estimateWorkload: estimateExp07Workload,
    parameterSchema: EXP07_PARAMETER_SCHEMA,
    paramsSchema: EXP07_PARAMETER_SCHEMA,
    sweepSchema: EXP07_SWEEP_SCHEMA,
    metricSchema: EXP07_METRIC_SCHEMA,
    validateParams: exp07ParamsValidator,
    validateSweep: validateExp07Sweep,
    executeSample: executeExp07Sample,
    summarize: summarizeExp07,
    evaluateStatus: evaluateExp07Status,
    verifySample: verifyExp07Sample,
    verifySummary: verifyExp07Summary,
  }),
  [EXP08_ID]: Object.freeze({
    status: "IMPLEMENTED",
    implemented: true,
    allowedStatuses: SMOKE_ALLOWED_STATUSES,
    implementationVersion: EXP08_IMPLEMENTATION_VERSION,
    defaultBudget: EXP08_DEFAULT_BUDGET,
    defaultRecipe: buildDefaultExp08Recipe,
    estimateWorkload: estimateExp08Workload,
    parameterSchema: EXP08_PARAMETER_SCHEMA,
    paramsSchema: EXP08_PARAMETER_SCHEMA,
    sweepSchema: EXP08_SWEEP_SCHEMA,
    metricSchema: EXP08_METRIC_SCHEMA,
    validateParams: exp08ParamsValidator,
    validateSweep: validateExp08Sweep,
    executeSample: executeExp08Sample,
    summarize: summarizeExp08,
    evaluateStatus: evaluateExp08Status,
    verifySample: verifyExp08Sample,
    verifySummary: verifyExp08Summary,
  }),
  [EXP09_ID]: Object.freeze({
    status: "IMPLEMENTED",
    implemented: true,
    allowedStatuses: SMOKE_ALLOWED_STATUSES,
    implementationVersion: EXP09_IMPLEMENTATION_VERSION,
    defaultBudget: EXP09_DEFAULT_BUDGET,
    defaultRecipe: buildDefaultExp09Recipe,
    estimateWorkload: estimateExp09Workload,
    parameterSchema: EXP09_PARAMETER_SCHEMA,
    paramsSchema: EXP09_PARAMETER_SCHEMA,
    sweepSchema: EXP09_SWEEP_SCHEMA,
    metricSchema: EXP09_METRIC_SCHEMA,
    validateParams: exp09ParamsValidator,
    validateSweep: validateExp09Sweep,
    executeSample: executeExp09Sample,
    summarize: summarizeExp09,
    evaluateStatus: evaluateExp09Status,
    verifySample: verifyExp09Sample,
    verifySummary: verifyExp09Summary,
  }),
  [EXP10_ID]: Object.freeze({
    status: "IMPLEMENTED",
    implemented: true,
    allowedStatuses: SMOKE_ALLOWED_STATUSES,
    implementationVersion: EXP10_IMPLEMENTATION_VERSION,
    defaultBudget: EXP10_DEFAULT_BUDGET,
    defaultRecipe: buildDefaultExp10Recipe,
    estimateWorkload: estimateExp10Workload,
    parameterSchema: EXP10_PARAMETER_SCHEMA,
    paramsSchema: EXP10_PARAMETER_SCHEMA,
    sweepSchema: EXP10_SWEEP_SCHEMA,
    metricSchema: EXP10_METRIC_SCHEMA,
    validateParams: exp10ParamsValidator,
    validateSweep: validateExp10Sweep,
    executeSample: executeExp10Sample,
    summarize: summarizeExp10,
    evaluateStatus: evaluateExp10Status,
    verifySample: verifyExp10Sample,
    verifySummary: verifyExp10Summary,
  }),
  [EXP11_ID]: Object.freeze({
    status: "IMPLEMENTED",
    implemented: true,
    allowedStatuses: SMOKE_ALLOWED_STATUSES,
    implementationVersion: EXP11_IMPLEMENTATION_VERSION,
    defaultBudget: EXP11_DEFAULT_BUDGET,
    defaultRecipe: buildDefaultExp11Recipe,
    estimateWorkload: estimateExp11Workload,
    parameterSchema: EXP11_PARAMETER_SCHEMA,
    paramsSchema: EXP11_PARAMETER_SCHEMA,
    sweepSchema: EXP11_SWEEP_SCHEMA,
    metricSchema: EXP11_METRIC_SCHEMA,
    validateParams: exp11ParamsValidator,
    validateSweep: validateExp11Sweep,
    executeSample: executeExp11Sample,
    summarize: summarizeExp11,
    evaluateStatus: evaluateExp11Status,
    verifySample: verifyExp11Sample,
    verifySummary: verifyExp11Summary,
  }),
  [EXP12_ID]: Object.freeze({
    status: "IMPLEMENTED",
    implemented: true,
    allowedStatuses: SMOKE_ALLOWED_STATUSES,
    implementationVersion: EXP12_IMPLEMENTATION_VERSION,
    defaultBudget: EXP12_DEFAULT_BUDGET,
    defaultRecipe: buildDefaultExp12Recipe,
    estimateWorkload: estimateExp12Workload,
    parameterSchema: EXP12_PARAMETER_SCHEMA,
    paramsSchema: EXP12_PARAMETER_SCHEMA,
    sweepSchema: EXP12_SWEEP_SCHEMA,
    metricSchema: EXP12_METRIC_SCHEMA,
    validateParams: exp12ParamsValidator,
    validateSweep: validateExp12Sweep,
    executeSample: executeExp12Sample,
    summarize: summarizeExp12,
    evaluateStatus: evaluateExp12Status,
    verifySample: verifyExp12Sample,
    verifySummary: verifyExp12Summary,
  }),
  [EXP13_ID]: Object.freeze({
    status: "IMPLEMENTED",
    implemented: true,
    allowedStatuses: SMOKE_ALLOWED_STATUSES,
    implementationVersion: EXP13_IMPLEMENTATION_VERSION,
    defaultBudget: EXP13_DEFAULT_BUDGET,
    defaultRecipe: buildDefaultExp13Recipe,
    estimateWorkload: estimateExp13Workload,
    parameterSchema: EXP13_PARAMETER_SCHEMA,
    paramsSchema: EXP13_PARAMETER_SCHEMA,
    sweepSchema: EXP13_SWEEP_SCHEMA,
    metricSchema: EXP13_METRIC_SCHEMA,
    validateParams: exp13ParamsValidator,
    validateSweep: validateExp13Sweep,
    executeSample: executeExp13Sample,
    summarize: summarizeExp13,
    evaluateStatus: evaluateExp13Status,
    verifySample: verifyExp13Sample,
    verifySummary: verifyExp13Summary,
  }),
  [EXP14_ID]: Object.freeze({
    status: "IMPLEMENTED",
    implemented: true,
    allowedStatuses: SMOKE_ALLOWED_STATUSES,
    implementationVersion: EXP14_IMPLEMENTATION_VERSION,
    defaultBudget: EXP14_DEFAULT_BUDGET,
    defaultRecipe: buildDefaultExp14Recipe,
    estimateWorkload: estimateExp14Workload,
    parameterSchema: EXP14_PARAMETER_SCHEMA,
    paramsSchema: EXP14_PARAMETER_SCHEMA,
    sweepSchema: EXP14_SWEEP_SCHEMA,
    metricSchema: EXP14_METRIC_SCHEMA,
    validateParams: exp14ParamsValidator,
    validateSweep: validateExp14Sweep,
    executeSample: executeExp14Sample,
    summarize: summarizeExp14,
    evaluateStatus: evaluateExp14Status,
    verifySample: verifyExp14Sample,
    verifySummary: verifyExp14Summary,
  }),
});

function buildResearchExperiment(plan) {
  const entry = entryForIndex(plan.n);
  if (!entry) {
    throw new Error("experiments/registry.js: no directory entry with index " + plan.n);
  }
  const id = "EXP-" + plan.n + "-001";
  const impl = Object.hasOwn(IMPLEMENTED_RESEARCH_ENTRIES, id) ? IMPLEMENTED_RESEARCH_ENTRIES[id] : null;
  const primaryBackend = plan.backends[0];
  const primaryPrecision = defaultPrecisionFor(primaryBackend);
  const defaultRecipe = impl ? impl.defaultRecipe : () => ({
    experimentSchemaVersion: 1,
    experimentId: id,
    backend: primaryBackend,
    precision: primaryPrecision,
    seed: 12345,
    replicates: 1,
    sweep: [],
    budget: Object.assign({}, DEFAULT_RESEARCH_BUDGET),
  });
  const base = {
    id,
    entryNumber: plan.n,
    entryId: entry.id,
    slug: entry.slug,
    title: entry.title,
    entryUrl: "/" + entry.slug,
    scopeTag: plan.scopeTag,
    description: plan.description,
    unitOfAnalysis: plan.unitOfAnalysis,
    limitations: plan.limitations,
    publishedFixture: "work/fixtures/exp" + plan.n + "-reference-recipe.json",
    verification: Object.freeze({
      runtimeParity: "Historical archived statement: Node CLI == Chromium == WebKit (15/15 recipes), recorded in docs/EXPERIMENT-METHODS.md; not re-executed by this page.",
      pythonReference: "Independent Python cross-check (work/test_exp" + plan.n + "_cross_check.py)",
      leanScope: plan.leanScope,
      localReproduction: "Deterministic browser Worker + Node CLI from recipe (zero telemetry)",
      archivedEvidence: "Published fixture + SHA-256 recipeHash/resultHash in docs/EXPERIMENT-METHODS.md",
    }),
    backends: Object.freeze(plan.backends.slice()),
    plannedBackends: Object.freeze((plan.plannedBackends || []).slice()),
    defaultBudget: impl ? impl.defaultBudget : DEFAULT_RESEARCH_BUDGET,
    status: impl ? impl.status : "NOT_IMPLEMENTED",
    implemented: impl ? true : false,
    allowedStatuses: impl ? impl.allowedStatuses : UNIMPLEMENTED_ALLOWED_STATUSES,
    implementationVersion: impl ? impl.implementationVersion : "0.0.0-not-implemented",
    defaultRecipeVersion: DEFAULT_RECIPE_VERSION,
    defaultRecipe,
    estimateWorkload: impl ? impl.estimateWorkload : defaultWorkloadEstimate,
    isSmokeFixture: false,
    parameterSchema: impl ? impl.parameterSchema : NO_PARAMS_SCHEMA,
    paramsSchema: impl ? impl.paramsSchema : NO_PARAMS_SCHEMA,
    sweepSchema: impl ? impl.sweepSchema : UNIMPLEMENTED_SWEEP_SCHEMA,
    metricSchema: impl ? impl.metricSchema : UNIMPLEMENTED_METRIC_SCHEMA,
    validateParams: impl ? impl.validateParams : noParamsValidator,
    verifySample: impl ? impl.verifySample : verifyUnimplementedSample,
    verifySummary: impl ? impl.verifySummary : verifyUnimplementedSummary,
    extensions: Object.freeze({ plannedPacket: plan.plannedPacket }),
  };
  const executors = Object.create(null);
  if (impl) {
    base.validateSweep = impl.validateSweep;
    base.executeSample = impl.executeSample;
    base.summarize = impl.summarize;
    base.evaluateStatus = impl.evaluateStatus;
    for (const b of plan.backends) {
      executors[b] = buildBackendExecutor(b, impl);
    }
  }
  base.executors = Object.freeze(executors);
  return Object.freeze(base);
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
  plannedBackends: Object.freeze([]),
  defaultBudget: Object.freeze({
    maxSweepPoints: 10000,
    maxSamples: 1000000,
    maxReplicates: 1000,
    maxWallMs: 30000,
  }),
  status: "PASS",
  implemented: true,
  allowedStatuses: SMOKE_ALLOWED_STATUSES,
  implementationVersion: "1.0.0",
  defaultRecipeVersion: DEFAULT_RECIPE_VERSION,
  defaultRecipe: buildDefaultSmokeRecipe,
  estimateWorkload: defaultWorkloadEstimate,
  isSmokeFixture: true,
  parameterSchema: SMOKE_PARAMS_SCHEMA,
  paramsSchema: SMOKE_PARAMS_SCHEMA,
  sweepSchema: SMOKE_SWEEP_SCHEMA,
  metricSchema: SMOKE_METRIC_SCHEMA,
  validateParams: smokeParamsValidator,
  validateSweep: smokeSweepValidator,
  verifySample: verifySmokeSample,
  verifySummary: verifySmokeSummary,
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





/* Look up the concrete backend executor for an experiment before dispatch.
 * Rejects planned-only, unimplemented, or runtime-unavailable backends.
 */
export function resolveExperimentExecutor(exp, backend, env) {
  if (!exp || typeof backend !== "string") {
    return { ok: false, executor: null, code: "EXECUTOR_NOT_FOUND", reason: "unknown experiment or backend" };
  }
  if (!Array.isArray(exp.backends) || !exp.backends.includes(backend)) {
    const isPlanned = Array.isArray(exp.plannedBackends) && exp.plannedBackends.includes(backend);
    return {
      ok: false,
      executor: null,
      code: isPlanned ? "BACKEND_PLANNED_ONLY" : "BACKEND_NOT_SUPPORTED",
      reason: isPlanned
        ? "backend " + backend + " is planned only and has no concrete executor for " + exp.id
        : "backend " + backend + " is not supported by " + exp.id,
    };
  }
  const hasMap = exp.executors && typeof exp.executors === "object";
  const executor = hasMap && Object.hasOwn(exp.executors, backend) ? exp.executors[backend] : null;
  if (!executor && !exp.isSmokeFixture) {
    return {
      ok: false,
      executor: null,
      code: "EXECUTOR_NOT_IMPLEMENTED",
      reason: "no concrete executor is registered for " + exp.id + " on backend " + backend,
    };
  }
  const available = executor && typeof executor.isAvailable === "function"
    ? executor.isAvailable(env)
    : isBackendRuntimeAvailable(backend, env);
  if (!available) {
    return {
      ok: false,
      executor: executor || null,
      code: "BACKEND_UNAVAILABLE",
      reason: "backend " + backend + " is unavailable in this runtime environment",
    };
  }
  return { ok: true, executor, code: null, reason: null };
}
