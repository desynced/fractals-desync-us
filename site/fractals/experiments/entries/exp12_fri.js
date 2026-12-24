/* Research experiment EXP-12-001: ZK-STARK / FRI Polynomial Folding.
 * Exact finite-field F_p Reed-Solomon FRI 2-to-1 butterfly folding over a
 * multiplicative 2-adic subgroup D_0 = <omega> subset F_p^*, explicitly
 * contrasted with Entry 12's complex-roots-of-unity C WebGL2 viewer.
 *
 * Algorithmically independent truth oracles (no circular butterfly self-checks):
 *   1. Coefficient-domain polynomial folding c_{r+1}[j] = c_r[2j] + beta_r * c_r[2j+1]
 *      evaluated via direct Horner evaluation on D_r, verified bit-exact against
 *      evaluation-domain 2-to-1 butterfly folding.
 *   2. Exact inverse DFT over F_p recovering all N coefficients of the committed
 *      vector to independently verify low-degree membership (deg < d).
 *
 * Pure ES module (Node + browser Web Worker). Bare relative imports only. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { createPrng } from "../prng.js";
import { welfordSummary, quantileR7, wilsonInterval } from "../stats.js";

export const EXP12_ID = "EXP-12-001";
export const EXP12_IMPLEMENTATION_VERSION = "1.0.0";

export const EXP12_MIN_PRIME = 257;
export const EXP12_MAX_PRIME = 65537;
export const EXP12_ALLOWED_DOMAIN_SIZES = Object.freeze([16, 32, 64, 128]);
export const EXP12_ALLOWED_RATE_DENOMS = Object.freeze([4, 8]);
export const EXP12_MIN_CORRUPTIONS = 0;
export const EXP12_MAX_CORRUPTIONS = 32;
export const EXP12_MIN_QUERIES = 1;
export const EXP12_MAX_QUERIES = 16;

export const EXP12_F64_BOUND_STATUS_CODES = Object.freeze([
  "OK",
  "NONFINITE_VALUE",
  "OUT_OF_UNIT_INTERVAL",
]);

export const EXP12_DEFAULT_BUDGET = Object.freeze({
  maxSweepPoints: 10000,
  maxSamples: 20000,
  maxReplicates: 1000,
  maxWallMs: 120000,
});

export const EXP12_PARAMETER_SCHEMA = Object.freeze({
  prime: Object.freeze({
    type: "integer",
    min: EXP12_MIN_PRIME,
    max: EXP12_MAX_PRIME,
    description: "2-adic FFT-friendly prime p in [257, 65537] with domainSize | (p - 1)",
  }),
  rateDenom: Object.freeze({
    type: "integer",
    min: 4,
    max: 8,
    description: "blowup factor / inverse RS rate rho^-1 in {4, 8}",
  }),
  queryCount: Object.freeze({
    type: "integer",
    min: EXP12_MIN_QUERIES,
    max: EXP12_MAX_QUERIES,
    description: "number of FRI consistency queries Q in [1, 16]",
  }),
  mode: Object.freeze({
    type: "enum",
    values: Object.freeze(["point-corrupt", "high-degree"]),
    description: "perturbation mode: sparse point corruptions on D_0 or degree-d polynomial term",
  }),
});

export const EXP12_SWEEP_SCHEMA = Object.freeze({
  requiredAxes: Object.freeze(["domainSize", "corruptionCount"]),
  allowAdditionalAxes: false,
  axes: Object.freeze({
    domainSize: Object.freeze({
      type: "integer",
      min: 16,
      max: 128,
      required: true,
      description: "evaluation domain size N in {16, 32, 64, 128}",
    }),
    corruptionCount: Object.freeze({
      type: "integer",
      min: EXP12_MIN_CORRUPTIONS,
      max: EXP12_MAX_CORRUPTIONS,
      required: true,
      description: "number of corrupted evaluations k in [0, 32] (0 = valid RS codeword)",
    }),
  }),
});

export const EXP12_METRIC_SCHEMA = Object.freeze({
  sampleFields: Object.freeze({
    sampleIndex: Object.freeze({ type: "integer", min: 0 }),
    sweepIndex: Object.freeze({ type: "integer", min: 0 }),
    sweepIndexTuple: Object.freeze({ type: "integer-array", min: 0 }),
    replicateIndex: Object.freeze({ type: "integer", min: 0 }),
    replicates: Object.freeze({ type: "integer", min: 1 }),
    seed: Object.freeze({ type: "hex64" }),
    prime: Object.freeze({ type: "integer", min: EXP12_MIN_PRIME, max: EXP12_MAX_PRIME }),
    domainSize: Object.freeze({ type: "integer", min: 16, max: 128 }),
    rateDenom: Object.freeze({ type: "integer", min: 4, max: 8 }),
    degreeBound: Object.freeze({ type: "integer", min: 2 }),
    foldRounds: Object.freeze({ type: "integer", min: 1 }),
    corruptionCount: Object.freeze({ type: "integer", min: 0 }),
    queryCount: Object.freeze({ type: "integer", min: 1, max: EXP12_MAX_QUERIES }),
    mode: Object.freeze({ type: "string" }),
    omega: Object.freeze({ type: "integer", min: 2 }),
    rootOrderExact: Object.freeze({ type: "boolean" }),
    coeffOracleMatch: Object.freeze({ type: "boolean" }),
    honestTerminalConstant: Object.freeze({ type: "boolean" }),
    liveTerminalConstant: Object.freeze({ type: "boolean" }),
    plantedHammingDistance: Object.freeze({ type: "integer", min: 0 }),
    relativeDistance: Object.freeze({ type: "float64", min: 0, max: 1 }),
    firstFoldMismatchCount: Object.freeze({ type: "integer", min: 0 }),
    inverseNttLowDegree: Object.freeze({ type: "boolean" }),
    landedOnAlternateCodeword: Object.freeze({ type: "boolean" }),
    exactDegreeReject: Object.freeze({ type: "boolean" }),
    singleQueryReject: Object.freeze({ type: "boolean" }),
    multiQueryReject: Object.freeze({ type: "boolean" }),
    queriesFailedCount: Object.freeze({ type: "integer", min: 0 }),
    conditionalAcceptanceRational: Object.freeze({ type: "string" }),
    conditionalRejectionRational: Object.freeze({ type: "string" }),
    conditionalAcceptanceProbability: Object.freeze({ type: "float64", min: 0, max: 1 }),
    conditionalRejectionProbability: Object.freeze({ type: "float64", min: 0, max: 1 }),
    conditionalAcceptanceF64: Object.freeze({ type: "float64", min: 0, max: 1 }),
    f64BoundAbsDiff: Object.freeze({ type: "float64", min: 0 }),
    f64BoundExecutionStatus: Object.freeze({ type: "string" }),
    f64BoundDisagrees: Object.freeze({ type: "boolean" }),
  }),
  summaryFields: Object.freeze({
    count: Object.freeze({ type: "integer", min: 0 }),
    domainSizes: Object.freeze({ type: "array" }),
    corruptionCounts: Object.freeze({ type: "array" }),
    cellCount: Object.freeze({ type: "integer", min: 0 }),
    stratified: Object.freeze({ type: "array" }),
    pooledDescriptive: Object.freeze({ type: "object" }),
    invariants: Object.freeze({ type: "object" }),
  }),
});

const SAMPLE_KEYS = Object.freeze(Object.keys(EXP12_METRIC_SCHEMA.sampleFields));
const SUMMARY_KEYS = Object.freeze(Object.keys(EXP12_METRIC_SCHEMA.summaryFields));

/* ---- Exact BigInt F_p arithmetic ---- */

export function isPrimeInt(n) {
  if (!Number.isSafeInteger(n) || n < 2) return false;
  if (n === 2 || n === 3) return true;
  if (n % 2 === 0 || n % 3 === 0) return false;
  for (let d = 5; d * d <= n; d += 6) {
    if (n % d === 0 || n % (d + 2) === 0) return false;
  }
  return true;
}

export function isValidExp12Prime(p, domainSize) {
  if (!Number.isSafeInteger(p) || p < EXP12_MIN_PRIME || p > EXP12_MAX_PRIME) return false;
  if (!isPrimeInt(p)) return false;
  if (domainSize !== undefined && ((p - 1) % domainSize) !== 0) return false;
  return true;
}

export function modFp(x, p) {
  const r = x % p;
  return r < 0n ? r + p : r;
}

export function powModFp(base, exp, p) {
  let b = modFp(base, p);
  let e = exp;
  let acc = 1n;
  while (e > 0n) {
    if ((e & 1n) === 1n) acc = (acc * b) % p;
    b = (b * b) % p;
    e >>= 1n;
  }
  return acc;
}

export function invModFp(a, p) {
  const x = modFp(a, p);
  if (x === 0n) throw new Error("invModFp(0)");
  return powModFp(x, p - 2n, p);
}

function primeFactorsBig(n) {
  const out = [];
  let v = n;
  for (let d = 2n; d * d <= v; d += (d === 2n ? 1n : 2n)) {
    if (v % d === 0n) {
      out.push(d);
      while (v % d === 0n) v /= d;
    }
  }
  if (v > 1n) out.push(v);
  return out;
}

export function findPrimitiveRootOfUnity(pNum, N) {
  const p = BigInt(pNum);
  const pm1 = p - 1n;
  if (pm1 % BigInt(N) !== 0n) {
    throw new Error("domainSize " + N + " does not divide p - 1 for p=" + pNum);
  }
  const factors = primeFactorsBig(pm1);
  let gen = 2n;
  for (; gen < p; gen++) {
    let ok = true;
    for (const q of factors) {
      if (powModFp(gen, pm1 / q, p) === 1n) {
        ok = false;
        break;
      }
    }
    if (ok) break;
  }
  const omega = powModFp(gen, pm1 / BigInt(N), p);
  const rootOrderExact = (powModFp(omega, BigInt(N), p) === 1n) &&
    (powModFp(omega, BigInt(N >> 1), p) === (p - 1n));
  return { omega, rootOrderExact };
}

/* ---- Exact F_p Polynomial Evaluation & Independent Oracles ---- */

export function evalPolyHornerFp(coeffs, x, p) {
  let acc = 0n;
  for (let i = coeffs.length - 1; i >= 0; i--) {
    acc = (acc * x + coeffs[i]) % p;
  }
  return modFp(acc, p);
}

export function buildDomainPowersFp(omega, N, p) {
  const dom = new Array(N);
  let cur = 1n;
  for (let i = 0; i < N; i++) {
    dom[i] = cur;
    cur = (cur * omega) % p;
  }
  return dom;
}

/* Evaluation-domain 2-to-1 FRI butterfly folding over F_p. */
export function friButterflyFoldLayerFp(layer, omegaLayer, beta, p) {
  const M = layer.length;
  const H = M >> 1;
  const inv2 = (p + 1n) >> 1n;
  const next = new Array(H);
  let x = 1n;
  for (let i = 0; i < H; i++) {
    const y0 = layer[i];
    const y1 = layer[i + H];
    const fEven = ((y0 + y1) * inv2) % p;
    const diff = modFp(y0 - y1, p);
    const inv2x = (inv2 * invModFp(x, p)) % p;
    const fOdd = (diff * inv2x) % p;
    next[i] = (fEven + beta * fOdd) % p;
    x = (x * omegaLayer) % p;
  }
  return next;
}

export function foldTowerButterflyFp(eval0, omega0, betas, p) {
  const layers = [eval0.slice()];
  let cur = eval0;
  let om = omega0;
  for (let r = 0; r < betas.length; r++) {
    cur = friButterflyFoldLayerFp(cur, om, betas[r], p);
    layers.push(cur);
    om = (om * om) % p;
  }
  return layers;
}

/* Algorithmically independent Oracle 1: Coefficient-domain polynomial folding
 * c_{r+1}[j] = c_r[2j] + beta_r * c_r[2j + 1] (no 2x division, no butterfly!)
 * evaluated directly on D_r via Horner's method.
 */
export function foldTowerCoeffOracleFp(coeffs0, omega0, N, betas, p) {
  const layers = [];
  let coeffs = coeffs0.slice();
  let om = omega0;
  let M = N;
  for (let r = 0; r <= betas.length; r++) {
    const dom = buildDomainPowersFp(om, M, p);
    const evals = dom.map((x) => evalPolyHornerFp(coeffs, x, p));
    layers.push(evals);
    if (r < betas.length) {
      const nextLen = Math.max(1, coeffs.length >> 1);
      const nextCoeffs = new Array(nextLen);
      for (let j = 0; j < nextLen; j++) {
        const even = coeffs[2 * j] || 0n;
        const odd = coeffs[2 * j + 1] || 0n;
        nextCoeffs[j] = (even + betas[r] * odd) % p;
      }
      coeffs = nextCoeffs;
      om = (om * om) % p;
      M >>= 1;
    }
  }
  return { layers, finalConst: coeffs[0] };
}

/* Algorithmically independent Oracle 2: Exact inverse DFT over F_p
 * a_m = N^{-1} * sum_{i=0}^{N-1} evals[i] * omega^{-i*m} mod p
 * Checks low-degree membership deg < degreeBound directly.
 */
export function inverseDftDegreeOracleFp(evals, omega, degreeBound, p) {
  const N = evals.length;
  const invN = invModFp(BigInt(N), p);
  const invOmega = invModFp(omega, p);
  const coeffs = new Array(N);
  for (let m = 0; m < N; m++) {
    const step = powModFp(invOmega, BigInt(m), p);
    let w = 1n;
    let sum = 0n;
    for (let i = 0; i < N; i++) {
      sum = (sum + evals[i] * w) % p;
      w = (w * step) % p;
    }
    coeffs[m] = (sum * invN) % p;
  }
  let lowDegree = true;
  for (let m = degreeBound; m < N; m++) {
    if (coeffs[m] !== 0n) {
      lowDegree = false;
      break;
    }
  }
  return { coeffs, lowDegree };
}

export function isConstantLayerFp(layer) {
  if (!layer || layer.length === 0) return false;
  const first = layer[0];
  for (let i = 1; i < layer.length; i++) {
    if (layer[i] !== first) return false;
  }
  return true;
}

function gcdBig12(a, b) {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0n ? 1n : x;
}

function bigRatToFloat64(num, den) {
  if (den <= 0n || num < 0n || num > den) {
    throw new RangeError("Invalid probability fraction");
  }
  return Number(num) / Number(den);
}

/* B28: Exact rational conditional acceptance/rejection probability for Q independent
 * uniform first-fold pair queries against M = firstFoldMismatchCount out of H = N/2 pairs:
 *   P(accept | M, H, Q) = ((H - M) / H)^Q
 *   P(reject | M, H, Q) = 1 - ((H - M) / H)^Q = (H^Q - (H - M)^Q) / H^Q
 * Explicitly distinct from theoretical worst-case FRI proximity soundness across all rounds.
 */
export function exactConditionalQueryProbabilities(mismatchCount, halfDomain, queryCount) {
  const H = BigInt(halfDomain);
  const M = BigInt(mismatchCount);
  const good = H - M;
  let accNum = 1n;
  let den = 1n;
  for (let i = 0; i < queryCount; i++) {
    accNum *= good;
    den *= H;
  }
  const rejNum = den - accNum;
  const gAcc = gcdBig12(accNum, den);
  const gRej = gcdBig12(rejNum, den);
  return {
    accNum: accNum / gAcc,
    accDen: den / gAcc,
    rejNum: rejNum / gRej,
    rejDen: den / gRej,
    acceptanceRational: (accNum / gAcc).toString() + "/" + (den / gAcc).toString(),
    rejectionRational: (rejNum / gRej).toString() + "/" + (den / gRej).toString(),
    acceptanceProbability: bigRatToFloat64(accNum, den),
    rejectionProbability: bigRatToFloat64(rejNum, den),
  };
}

/* N03 pattern: Float64 soundness bound execution status strictly independent of disagreement. */
export function classifyF64BoundDiagnostics(f64Val, exactVal, tol = 1e-12) {
  let executionStatus = "OK";
  if (typeof f64Val !== "number" || !Number.isFinite(f64Val)) {
    executionStatus = "NONFINITE_VALUE";
  } else if (f64Val < 0 || f64Val > 1) {
    executionStatus = "OUT_OF_UNIT_INTERVAL";
  }
  const absDiff = Number.isFinite(f64Val) ? Math.abs(f64Val - exactVal) : 1;
  const zeroMismatch = Number.isFinite(f64Val) && ((f64Val === 0) !== (exactVal === 0));
  const scale = Number.isFinite(f64Val) ? Math.max(Math.abs(f64Val), Math.abs(exactVal)) : 1;
  const disagrees = !Number.isFinite(f64Val) || zeroMismatch || absDiff > tol * scale;
  return { executionStatus, disagrees, absDiff };
}

/* ---- Default recipe, validation, workload estimation ---- */

export function buildDefaultExp12Recipe() {
  return {
    experimentSchemaVersion: 1,
    experimentId: EXP12_ID,
    backend: "cpu-exact",
    precision: "exact",
    seed: 12345,
    replicates: 4,
    sweep: [
      { name: "domainSize", values: [32, 64] },
      { name: "corruptionCount", values: [0, 4, 12] },
    ],
    parameters: {
      prime: 65537,
      rateDenom: 4,
      queryCount: 4,
      mode: "point-corrupt",
    },
    budget: Object.assign({}, EXP12_DEFAULT_BUDGET),
  };
}

export function validateExp12Params(params, path, report) {
  let n = 0;
  if (params === undefined) return 0;
  if (params === null || typeof params !== "object" || Array.isArray(params)) {
    report(path, "NOT_OBJECT", "parameters must be a plain object");
    return 1;
  }
  if (params.prime !== undefined) {
    if (!isValidExp12Prime(params.prime, 16)) {
      report(path + ".prime", "INVALID_FRI_PRIME",
        "prime must be a prime in [257, 65537] with 16 | (p - 1)");
      n++;
    }
  }
  if (params.rateDenom !== undefined) {
    if (!EXP12_ALLOWED_RATE_DENOMS.includes(params.rateDenom)) {
      report(path + ".rateDenom", "INVALID_RATE_DENOM", "rateDenom must be 4 or 8");
      n++;
    }
  }
  return n;
}

export function validateExp12Sweep(sweep, path, report, recipe) {
  let n = 0;
  const fail = (p, code, msg) => { n++; report(p, code, msg); };
  if (!Array.isArray(sweep)) {
    fail(path, "NOT_ARRAY", "sweep must be an array");
    return n;
  }
  const params = (recipe && recipe.parameters && typeof recipe.parameters === "object") ? recipe.parameters : {};
  const prime = params.prime !== undefined ? params.prime : 65537;
  const mode = params.mode !== undefined ? params.mode : "point-corrupt";
  const validDomainSizes = [];
  const validCorruptions = [];
  let domainAxisPath = path;
  let corruptAxisPath = path;

  for (let i = 0; i < sweep.length; i++) {
    const ax = sweep[i];
    const ap = path + "[" + i + "]";
    if (!ax || typeof ax !== "object" || typeof ax.name !== "string") continue;
    if (ax.name !== "domainSize" && ax.name !== "corruptionCount") {
      fail(ap + ".name", "UNKNOWN_SWEEP_AXIS", "EXP-12-001 only accepts domainSize and corruptionCount sweep axes");
      continue;
    }
    if (!Array.isArray(ax.values)) continue;
    for (let j = 0; j < ax.values.length; j++) {
      const v = ax.values[j];
      const vp = ap + ".values[" + j + "]";
      if (ax.name === "domainSize") {
        domainAxisPath = ap;
        if (!EXP12_ALLOWED_DOMAIN_SIZES.includes(v)) {
          fail(vp, "INVALID_DOMAIN_SIZE", "domainSize must be one of 16, 32, 64, 128");
        } else {
          validDomainSizes.push({ value: v, path: vp });
        }
      } else if (ax.name === "corruptionCount") {
        corruptAxisPath = ap;
        if (!Number.isSafeInteger(v) || v < EXP12_MIN_CORRUPTIONS || v > EXP12_MAX_CORRUPTIONS) {
          fail(vp, "INVALID_CORRUPTION_COUNT", "corruptionCount must be an integer in [0, 32]");
        } else {
          validCorruptions.push({ value: v, path: vp });
        }
      }
    }
  }

  // B27: Full Cartesian sweep validation before execution (zero silent clamping or silent collapse).
  const domEntries = validDomainSizes.length > 0 ? validDomainSizes : [{ value: 32, path: domainAxisPath }];
  const corEntries = validCorruptions.length > 0 ? validCorruptions : [{ value: 0, path: corruptAxisPath }];
  const primeValid = Number.isSafeInteger(prime) && prime >= EXP12_MIN_PRIME && prime <= EXP12_MAX_PRIME;

  if (primeValid) {
    for (let i = 0; i < domEntries.length; i++) {
      const d = domEntries[i];
      if ((prime - 1) % d.value !== 0) {
        fail(d.path, "DOMAIN_NOT_DIVIDING_PRIME_MINUS_1",
          "domainSize " + d.value + " does not divide prime - 1 (" + (prime - 1) + ")");
      }
    }
  }
  for (let i = 0; i < domEntries.length; i++) {
    for (let j = 0; j < corEntries.length; j++) {
      const d = domEntries[i];
      const c = corEntries[j];
      if (c.value >= d.value) {
        fail(c.path, "CORRUPTION_EXCEEDS_DOMAIN",
          "corruptionCount " + c.value + " must be strictly less than domainSize " + d.value);
      }
      if (mode === "high-degree" && c.value > 0) {
        fail(c.path, "HIGH_DEGREE_NONZERO_CORRUPTION",
          "mode high-degree adds an explicit degree-d term across D_0 and requires corruptionCount = 0");
      }
    }
  }
  return n;
}

export function estimateExp12Workload(recipe) {
  const sweep = Array.isArray(recipe && recipe.sweep) ? recipe.sweep : [];
  let sweepPoints = 1;
  let maxN = 32;
  for (let i = 0; i < sweep.length; i++) {
    const ax = sweep[i];
    if (ax && Array.isArray(ax.values) && ax.values.length > 0) {
      sweepPoints *= ax.values.length;
      if (ax.name === "domainSize") {
        for (const v of ax.values) if (typeof v === "number" && v > maxN) maxN = v;
      }
    }
  }
  const replicates = (recipe && Number.isSafeInteger(recipe.replicates) && recipe.replicates > 0)
    ? recipe.replicates : 1;
  const samples = sweepPoints * replicates;
  return {
    sweepPoints,
    replicates,
    samples,
    estimatedBytes: samples * 1024,
    estimatedWorkUnits: samples * (maxN * maxN),
  };
}

/* ---- Sample execution ---- */

export function executeExp12Sample(ctx) {
  const { recipe, point, replicateIndex, sampleIndex, replicates, sampleSeed } = ctx;
  const prng = createPrng(sampleSeed);
  const domainSize = point.values.domainSize !== undefined ? point.values.domainSize : 32;
  const corruptionCount = point.values.corruptionCount !== undefined ? point.values.corruptionCount : 0;
  const params = (recipe && recipe.parameters) || {};
  const prime = params.prime !== undefined ? params.prime : 65537;
  const rateDenom = params.rateDenom !== undefined ? params.rateDenom : 4;
  const queryCount = params.queryCount !== undefined ? params.queryCount : 4;
  const mode = params.mode !== undefined ? params.mode : "point-corrupt";

  const p = BigInt(prime);
  const degreeBound = domainSize / rateDenom;
  let foldRounds = 0;
  for (let d = degreeBound; d > 1; d >>= 1) foldRounds++;
  const { omega, rootOrderExact } = findPrimitiveRootOfUnity(prime, domainSize);
  const dom0 = buildDomainPowersFp(omega, domainSize, p);

  // Sample random low-degree polynomial f_0(X) of degree < degreeBound over F_p
  const coeffs = new Array(degreeBound);
  for (let i = 0; i < degreeBound; i++) {
    coeffs[i] = BigInt(prng.nextInt(prime));
  }
  const honestEval0 = dom0.map((x) => evalPolyHornerFp(coeffs, x, p));

  // Sample reproducible simulated random folding challenges beta_0 .. beta_{R-1}
  const betas = new Array(foldRounds);
  for (let r = 0; r < foldRounds; r++) {
    betas[r] = BigInt(1 + prng.nextInt(prime - 1));
  }

  // Honest evaluation-domain butterfly folding vs independent coefficient-domain oracle
  const honestTower = foldTowerButterflyFp(honestEval0, omega, betas, p);
  const coeffOracle = foldTowerCoeffOracleFp(coeffs, omega, domainSize, betas, p);
  let coeffOracleMatch = honestTower.length === coeffOracle.layers.length;
  for (let r = 0; r < honestTower.length && coeffOracleMatch; r++) {
    if (honestTower[r].length !== coeffOracle.layers[r].length) {
      coeffOracleMatch = false;
      break;
    }
    for (let i = 0; i < honestTower[r].length; i++) {
      if (honestTower[r][i] !== coeffOracle.layers[r][i]) {
        coeffOracleMatch = false;
        break;
      }
    }
  }
  const honestTerminalConstant = isConstantLayerFp(honestTower[foldRounds]);

  // Construct live (possibly corrupted) evaluation vector on D_0 (B27: zero silent clamping/collapse)
  if (corruptionCount >= domainSize) {
    throw new RangeError("corruptionCount must be strictly less than domainSize");
  }
  if (mode === "high-degree" && corruptionCount > 0) {
    throw new RangeError("mode high-degree requires corruptionCount = 0");
  }
  const liveEval0 = honestEval0.slice();
  if (mode === "high-degree") {
    const highCoeff = BigInt(1 + prng.nextInt(prime - 1));
    for (let i = 0; i < domainSize; i++) {
      const term = (highCoeff * powModFp(dom0[i], BigInt(degreeBound), p)) % p;
      liveEval0[i] = (liveEval0[i] + term) % p;
    }
  } else if (corruptionCount > 0) {
    const used = new Uint8Array(domainSize);
    let done = 0;
    while (done < corruptionCount) {
      const idx = prng.nextInt(domainSize);
      if (!used[idx]) {
        used[idx] = 1;
        const delta = BigInt(1 + prng.nextInt(prime - 1));
        liveEval0[idx] = (liveEval0[idx] + delta) % p;
        done++;
      }
    }
  }

  let plantedHammingDistance = 0;
  for (let i = 0; i < domainSize; i++) {
    if (liveEval0[i] !== honestEval0[i]) plantedHammingDistance++;
  }
  const relativeDistance = plantedHammingDistance / domainSize;

  // Live honest fold (to test terminal constant detection) + Independent inverse DFT oracle
  const liveTower = foldTowerButterflyFp(liveEval0, omega, betas, p);
  const liveTerminalConstant = isConstantLayerFp(liveTower[foldRounds]);
  const invDft = inverseDftDegreeOracleFp(liveEval0, omega, degreeBound, p);
  const exactDegreeReject = !invDft.lowDegree;
  // B29: landing on an alternate valid RS codeword (when distance >= d_min = N - d + 1) is an observed outcome.
  const landedOnAlternateCodeword = plantedHammingDistance > 0 && invDft.lowDegree;

  // B28: Exact count M of first-fold coset pairs j in [0, H) whose fold disagrees with honestTower[1][j]
  const halfN = domainSize >> 1;
  const inv2 = (p + 1n) >> 1n;
  let firstFoldMismatchCount = 0;
  for (let idx = 0; idx < halfN; idx++) {
    const x = dom0[idx];
    const y0 = liveEval0[idx];
    const y1 = liveEval0[idx + halfN];
    const fEven = ((y0 + y1) * inv2) % p;
    const fOdd = (modFp(y0 - y1, p) * ((inv2 * invModFp(x, p)) % p)) % p;
    const expectedNext = (fEven + betas[0] * fOdd) % p;
    if (expectedNext !== honestTower[1][idx]) firstFoldMismatchCount++;
  }

  // Reproducible simulated random first-fold pair queries against forged-apex prover
  let queriesFailedCount = 0;
  let singleQueryReject = false;
  for (let q = 0; q < queryCount; q++) {
    const idx = prng.nextInt(halfN);
    const x = dom0[idx];
    const y0 = liveEval0[idx];
    const y1 = liveEval0[idx + halfN];
    const fEven = ((y0 + y1) * inv2) % p;
    const fOdd = (modFp(y0 - y1, p) * ((inv2 * invModFp(x, p)) % p)) % p;
    const expectedNext = (fEven + betas[0] * fOdd) % p;
    const failed = expectedNext !== honestTower[1][idx];
    if (failed) {
      queriesFailedCount++;
      if (q === 0) singleQueryReject = true;
    }
  }
  const multiQueryReject = queriesFailedCount > 0;

  // B28: Exact rational conditional acceptance/rejection ((H - M) / H)^Q vs Float64 loop diagnostic (N03)
  const condProbs = exactConditionalQueryProbabilities(firstFoldMismatchCount, halfN, queryCount);
  const baseF64 = (halfN - firstFoldMismatchCount) / halfN;
  let conditionalAcceptanceF64 = 1;
  for (let qi = 0; qi < queryCount; qi++) conditionalAcceptanceF64 *= baseF64;
  const boundDiag = classifyF64BoundDiagnostics(conditionalAcceptanceF64, condProbs.acceptanceProbability);

  return {
    sampleIndex,
    sweepIndex: point.sweepIndex,
    sweepIndexTuple: point.indexTuple.slice(),
    replicateIndex,
    replicates,
    seed: sampleSeed,
    prime,
    domainSize,
    rateDenom,
    degreeBound,
    foldRounds,
    corruptionCount,
    queryCount,
    mode,
    omega: Number(omega),
    rootOrderExact,
    coeffOracleMatch,
    honestTerminalConstant,
    liveTerminalConstant,
    plantedHammingDistance,
    relativeDistance,
    firstFoldMismatchCount,
    inverseNttLowDegree: invDft.lowDegree,
    landedOnAlternateCodeword,
    exactDegreeReject,
    singleQueryReject,
    multiQueryReject,
    queriesFailedCount,
    conditionalAcceptanceRational: condProbs.acceptanceRational,
    conditionalRejectionRational: condProbs.rejectionRational,
    conditionalAcceptanceProbability: condProbs.acceptanceProbability,
    conditionalRejectionProbability: condProbs.rejectionProbability,
    conditionalAcceptanceF64,
    f64BoundAbsDiff: boundDiag.absDiff,
    f64BoundExecutionStatus: boundDiag.executionStatus,
    f64BoundDisagrees: boundDiag.disagrees,
  };
}

/* ---- Stratified summaries & directional paired discordance (B23) ---- */

function rateWilsonBlock(rows, field) {
  let count = 0;
  for (let i = 0; i < rows.length; i++) if (rows[i][field]) count++;
  const n = rows.length;
  const w = wilsonInterval(count, n);
  return { count, rate: n > 0 ? count / n : 0, wilson95: { low: w.low, high: w.high } };
}

function distBlock(values) {
  const w = welfordSummary(values);
  return {
    mean: w.ok === false ? null : w.mean,
    sampleStd: w.sampleStd === undefined ? null : w.sampleStd,
    min: w.ok === false ? null : w.min,
    median: quantileR7(values, 0.5).value,
    max: w.ok === false ? null : w.max,
  };
}

function pairedDiscordanceBlock(rows, keyA, keyB) {
  let n00 = 0;
  let n01 = 0;
  let n10 = 0;
  let n11 = 0;
  const n = rows.length;
  for (let i = 0; i < n; i++) {
    const a = rows[i][keyA] ? 1 : 0;
    const b = rows[i][keyB] ? 1 : 0;
    if (a === 0 && b === 0) n00++;
    else if (a === 0 && b === 1) n01++;
    else if (a === 1 && b === 0) n10++;
    else n11++;
  }
  const discordantCount = n01 + n10;
  return {
    n00,
    n01,
    n10,
    n11,
    discordantCount,
    discordanceRate: n > 0 ? discordantCount / n : 0,
    pairedRateDiff: n > 0 ? (n10 - n01) / n : 0,
  };
}

export function summarizeExp12(samples, _recipe) {
  const groups = new Map();
  const domSet = new Set();
  const corSet = new Set();

  let allRootOrdersExact = true;
  let allCoeffOracleMatch = true;
  let allHonestTerminalConstant = true;
  let allValidCodewordsAccepted = true;
  let allInverseNttConsistent = true;
  let maxF64BoundDiff = 0;

  let singleQueryRejectCount = 0;
  let multiQueryRejectCount = 0;
  let exactDegreeRejectCount = 0;
  let alternateCodewordCount = 0;
  let f64BoundDisagreeCount = 0;
  let f64BoundExecutionFailureCount = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    domSet.add(s.domainSize);
    corSet.add(s.corruptionCount);

    if (!s.rootOrderExact) allRootOrdersExact = false;
    if (!s.coeffOracleMatch) allCoeffOracleMatch = false;
    if (!s.honestTerminalConstant) allHonestTerminalConstant = false;
    if (s.plantedHammingDistance === 0 && (s.singleQueryReject || s.multiQueryReject || s.exactDegreeReject || !s.liveTerminalConstant)) {
      allValidCodewordsAccepted = false;
    }
    // B29: honest uncorrupted codewords (plantedHammingDistance === 0) must be low-degree;
    // corrupted vectors with distance >= d_min = N - d + 1 may legitimately land on an alternate RS codeword.
    if (s.plantedHammingDistance === 0 && !s.inverseNttLowDegree) allInverseNttConsistent = false;
    if (s.exactDegreeReject !== !s.inverseNttLowDegree) allInverseNttConsistent = false;
    if (s.f64BoundAbsDiff > maxF64BoundDiff) maxF64BoundDiff = s.f64BoundAbsDiff;

    if (s.singleQueryReject) singleQueryRejectCount++;
    if (s.multiQueryReject) multiQueryRejectCount++;
    if (s.exactDegreeReject) exactDegreeRejectCount++;
    if (s.landedOnAlternateCodeword) alternateCodewordCount++;
    if (s.f64BoundDisagrees) f64BoundDisagreeCount++;
    if (s.f64BoundExecutionStatus !== "OK") f64BoundExecutionFailureCount++;

    const key = "N=" + s.domainSize + "|rhoInv=" + s.rateDenom + "|k=" + s.corruptionCount
      + "|Q=" + s.queryCount + "|mode=" + s.mode + "|p=" + s.prime;
    let bucket = groups.get(key);
    if (!bucket) {
      bucket = {
        key,
        domainSize: s.domainSize,
        rateDenom: s.rateDenom,
        corruptionCount: s.corruptionCount,
        queryCount: s.queryCount,
        mode: s.mode,
        prime: s.prime,
        rows: [],
      };
      groups.set(key, bucket);
    }
    bucket.rows.push(s);
  }

  const ordered = Array.from(groups.values()).sort((a, b) => {
    if (a.domainSize !== b.domainSize) return a.domainSize - b.domainSize;
    if (a.rateDenom !== b.rateDenom) return a.rateDenom - b.rateDenom;
    if (a.corruptionCount !== b.corruptionCount) return a.corruptionCount - b.corruptionCount;
    if (a.queryCount !== b.queryCount) return a.queryCount - b.queryCount;
    return a.prime - b.prime;
  });

  const stratified = ordered.map((g) => {
    const rows = g.rows;
    return {
      key: g.key,
      domainSize: g.domainSize,
      rateDenom: g.rateDenom,
      corruptionCount: g.corruptionCount,
      queryCount: g.queryCount,
      mode: g.mode,
      prime: g.prime,
      n: rows.length,
      relativeDistance: distBlock(rows.map((r) => r.relativeDistance)),
      conditionalAcceptanceProbability: distBlock(rows.map((r) => r.conditionalAcceptanceProbability)),
      conditionalRejectionProbability: distBlock(rows.map((r) => r.conditionalRejectionProbability)),
      singleQueryReject: rateWilsonBlock(rows, "singleQueryReject"),
      multiQueryReject: rateWilsonBlock(rows, "multiQueryReject"),
      exactDegreeReject: rateWilsonBlock(rows, "exactDegreeReject"),
      pairedDiscordance: {
        singleQueryVsMultiQuery: pairedDiscordanceBlock(rows, "singleQueryReject", "multiQueryReject"),
        exactDegreeVsMultiQuery: pairedDiscordanceBlock(rows, "exactDegreeReject", "multiQueryReject"),
      },
    };
  });

  return {
    count: samples.length,
    domainSizes: Array.from(domSet).sort((a, b) => a - b),
    corruptionCounts: Array.from(corSet).sort((a, b) => a - b),
    cellCount: stratified.length,
    stratified,
    pooledDescriptive: {
      note: "Descriptive pooled counts across heterogeneous (domainSize, rateDenom, corruptionCount, queryCount) cells; use stratified[].* wilson95 for per-cell inference.",
      singleQueryRejectCount,
      multiQueryRejectCount,
      exactDegreeRejectCount,
      alternateCodewordCount,
      f64BoundDisagreeCount,
      f64BoundExecutionFailureCount,
    },
    invariants: {
      allRootOrdersExact,
      allCoeffOracleMatch,
      allHonestTerminalConstant,
      allValidCodewordsAccepted,
      allInverseNttConsistent,
      maxF64BoundDiff,
    },
  };
}

export function evaluateExp12Status(summary) {
  if (!summary || summary.count === 0) {
    return { status: "INCOMPLETE", errors: ["EXP-12-001 computed zero samples"], warnings: [] };
  }
  const inv = summary.invariants;
  if (
    !inv ||
    !inv.allRootOrdersExact ||
    !inv.allCoeffOracleMatch ||
    !inv.allHonestTerminalConstant ||
    !inv.allValidCodewordsAccepted ||
    !inv.allInverseNttConsistent
  ) {
    return { status: "FAIL", errors: ["EXP-12-001 mandatory finite-field FRI invariants failed"], warnings: [] };
  }
  return { status: "PASS", errors: [], warnings: [] };
}

/* ---- Strict schema/integrity verifiers ---- */

function isPlainObj(v) {
  if (v === null || typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

export function verifyExp12Sample(s, ctx, reportError) {
  const sp = "$.results[" + (ctx && ctx.expectedSampleIndex !== undefined ? ctx.expectedSampleIndex : 0) + "]";
  if (!isPlainObj(s)) {
    reportError(sp, "NOT_OBJECT", "sample must be a plain object");
    return;
  }
  for (const k of SAMPLE_KEYS) {
    if (!Object.hasOwn(s, k)) reportError(sp + "." + k, "MISSING_SAMPLE_FIELD", "missing sample field " + k);
  }
  for (const k of Object.keys(s)) {
    if (!SAMPLE_KEYS.includes(k)) reportError(sp + "." + k, "UNKNOWN_SAMPLE_FIELD", "unexpected sample field " + k);
  }
  if (!EXP12_F64_BOUND_STATUS_CODES.includes(s.f64BoundExecutionStatus)) {
    reportError(sp + ".f64BoundExecutionStatus", "INVALID_STATUS_CODE", "unknown f64BoundExecutionStatus");
  }
  if (ctx && ctx.identityValid && ctx.recipe && ctx.expectedSweepValues && ctx.expectedSeed) {
    const expected = executeExp12Sample({
      recipe: ctx.recipe,
      point: {
        sweepIndex: ctx.expectedSweepIndex,
        indexTuple: ctx.expectedSweepTuple,
        values: ctx.expectedSweepValues,
      },
      replicateIndex: ctx.expectedReplicateIndex,
      sampleIndex: ctx.expectedSampleIndex,
      replicates: ctx.recipe.replicates,
      sampleSeed: ctx.expectedSeed,
    });
    for (const k of SAMPLE_KEYS) {
      if (k === "sweepIndexTuple") continue;
      if (s[k] !== expected[k]) {
        reportError(sp + "." + k, "SAMPLE_INCONSISTENT",
          "EXP-12-001 sample field " + k + " differs from deterministic recomputation");
      }
    }
  }
}

export function verifyExp12Summary(r, _ctx, reportError) {
  const results = Array.isArray(r && r.results) ? r.results : [];
  const s = r && r.summary === undefined ? {} : (r && r.summary);
  if (results.length === 0) {
    if (isPlainObj(s) && Object.keys(s).length !== 0) {
      reportError("$.summary", "SUMMARY_INCONSISTENT", "summary must be empty when no samples were computed");
    }
    return;
  }
  if (!isPlainObj(s)) {
    reportError("$.summary", "NOT_OBJECT", "summary must be a plain object");
    return;
  }
  for (const k of SUMMARY_KEYS) {
    if (!Object.hasOwn(s, k)) reportError("$.summary." + k, "MISSING_SUMMARY_FIELD", "missing summary field " + k);
  }
  for (const k of Object.keys(s)) {
    if (!SUMMARY_KEYS.includes(k)) reportError("$.summary." + k, "UNKNOWN_SUMMARY_FIELD", "unexpected summary field " + k);
  }
  const recomputed = summarizeExp12(results, r.recipe);
  if (JSON.stringify(s) !== JSON.stringify(recomputed)) {
    reportError("$.summary", "SUMMARY_INCONSISTENT", "EXP-12-001 summary does not match recomputed samples");
  }
  const expectedEval = evaluateExp12Status(recomputed);
  if (r.status === "PASS" && expectedEval.status !== "PASS") {
    reportError("$.status", "STATUS_MISMATCH", "EXP-12-001 reports PASS while invariants evaluate to " + expectedEval.status);
  }
}



