/* EXP-06-001: Hyperbolic H3 Modular Honeycomb -- Exact PSL(2, Z[i]) Group Action Experiments.
 *
 * Compares exact BigInt Gaussian-integer PSL(2, Z[i]) (Picard group) matrix composition,
 * relator identities (W * R * W^-1 = +-I), and exact BigInt rational Poincare upper-half-space
 * action / fundamental-domain membership against sequential IEEE-754 Float64 and Float32
 * (Math.fround) group actions.
 *
 * Full PSL(2, Z[i]) fundamental domain F convention (B40):
 *   t > 0, |x| <= 1/2, |y| <= 1/2, x^2 + y^2 + t^2 >= 1,
 *   and half-space symmetry cut x > 0 || (x === 0 && y >= 0) removing the residual
 *   order-2 symmetry U = diag(i, -i) which acts as (x, y, t) -> (-x, -y, t).
 *
 * Zero transcendental Math.* calls: pure +, -, *, /, Math.sqrt, Math.abs, Math.fround,
 * and BigInt exact arithmetic for bit-exact CLI == Chromium == WebKit parity.
 *
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { createPrng } from "../prng.js";
import { welfordSummary, quantileR7, wilsonInterval } from "../stats.js";
import { canonicalEqual } from "../provenance.js";
import { isCanonicalNumber } from "../canonical_grid.js";

export const EXP06_ID = "EXP-06-001";
export const EXP06_IMPLEMENTATION_VERSION = "1.1.0";

export const EXP06_REGIONS = Object.freeze(["interior", "boundary"]);

export const EXP06_EXEC_STATUS_CODES = Object.freeze([
  "OK",
  "NONFINITE_VALUE",
  "ZERO_DENOM",
]);

export const EXP06_DEFAULT_BUDGET = Object.freeze({
  maxSweepPoints: 10000,
  maxSamples: 20000,
  maxReplicates: 1000,
  maxWallMs: 120000,
});

export const EXP06_PARAMETER_SCHEMA = Object.freeze({
  driftTol: Object.freeze({
    type: "number",
    min: 1e-12,
    max: 1.0,
    description: "Euclidean H3 round-trip drift threshold for numerical divergence",
  }),
});

export const EXP06_SWEEP_SCHEMA = Object.freeze({
  region: Object.freeze({
    type: "string",
    enum: EXP06_REGIONS,
    description: "Basepoint placement inside the Picard fundamental domain (interior vs boundary)",
  }),
  wordLen: Object.freeze({
    type: "integer",
    min: 1,
    max: 24,
    description: "Length of the conjugating Picard word W in W * R * W^-1",
  }),
});

export const EXP06_METRIC_SCHEMA = Object.freeze([
  "exactDetOne",
  "exactRelatorIdentity",
  "exactInDomain",
  "exactRoundTripMatch",
  "f64DetErr",
  "f32DetErr",
  "f64PointDrift",
  "f32PointDrift",
  "f64TrajectoryFailed",
  "f32TrajectoryFailed",
  "f64DomainMisclassified",
  "f32DomainMisclassified",
  "f64Diverged",
  "f32Diverged",
  "f64ExecutionStatus",
  "f32ExecutionStatus",
]);

const SAMPLE_KEYS = Object.freeze([
  "sampleIndex",
  "sweepIndex",
  "sweepIndexTuple",
  "replicateIndex",
  "replicates",
  "seed",
  "region",
  "wordLen",
  "driftTol",
  "exactDetOne",
  "exactRelatorIdentity",
  "exactInDomain",
  "exactRoundTripMatch",
  "f64DetErr",
  "f32DetErr",
  "f64PointDrift",
  "f32PointDrift",
  "f64TrajectoryFailed",
  "f32TrajectoryFailed",
  "f64DomainMisclassified",
  "f32DomainMisclassified",
  "f64Diverged",
  "f32Diverged",
  "f64ExecutionStatus",
  "f32ExecutionStatus",
]);

const SUMMARY_KEYS = Object.freeze([
  "count",
  "regions",
  "wordLens",
  "stratified",
  "pooledDescriptive",
  "invariants",
]);

function isPlainObject(x) {
  return x !== null && typeof x === "object" && !Array.isArray(x);
}

function isFiniteNumber(x) {
  return typeof x === "number" && Number.isFinite(x);
}

function f32(x) {
  return Math.fround(x);
}

/* ---------- Fail-closed dimension guards (B33, Refinement C) ---------- */

export function checkMat2Dim(m, label) {
  if (!Array.isArray(m) || m.length !== 4) {
    throw new Error("EXP06_DIM_MISMATCH: " + (label || "mat2") + " must have 4 complex entries [a,b,c,d]");
  }
}

export function checkH3PointDim(p, label) {
  if (!Array.isArray(p) || p.length !== 3) {
    throw new Error("EXP06_DIM_MISMATCH: " + (label || "h3Point") + " must have 3 coordinates [x,y,t]");
  }
}

/* ---------- Exact BigInt Gaussian integer Z[i] & SL(2, Z[i]) algebra ---------- */

function gAdd(u, v) { return [u[0] + v[0], u[1] + v[1]]; }
function gSub(u, v) { return [u[0] - v[0], u[1] - v[1]]; }
function gMul(u, v) { return [u[0] * v[0] - u[1] * v[1], u[0] * v[1] + u[1] * v[0]]; }
function gEq(u, v) { return u[0] === v[0] && u[1] === v[1]; }

export function exactMatMul(A, B) {
  checkMat2Dim(A, "exactMatMul.A");
  checkMat2Dim(B, "exactMatMul.B");
  return [
    gAdd(gMul(A[0], B[0]), gMul(A[1], B[2])),
    gAdd(gMul(A[0], B[1]), gMul(A[1], B[3])),
    gAdd(gMul(A[2], B[0]), gMul(A[3], B[2])),
    gAdd(gMul(A[2], B[1]), gMul(A[3], B[3])),
  ];
}

export function exactMatDet(M) {
  checkMat2Dim(M, "exactMatDet");
  return gSub(gMul(M[0], M[3]), gMul(M[1], M[2]));
}

export function exactIsPslIdentity(M) {
  checkMat2Dim(M, "exactIsPslIdentity");
  const z0 = [0n, 0n];
  if (!gEq(M[1], z0) || !gEq(M[2], z0)) return false;
  const p1 = [1n, 0n], m1 = [-1n, 0n];
  return (gEq(M[0], p1) && gEq(M[3], p1)) || (gEq(M[0], m1) && gEq(M[3], m1));
}

// Picard group generators in SL(2, Z[i]):
// 0: T1  = [[1,1],[0,1]],   1: T1^-1 = [[1,-1],[0,1]]
// 2: Ti  = [[1,i],[0,1]],   3: Ti^-1 = [[1,-i],[0,1]]
// 4: S   = [[0,-1],[1,0]],  5: S^-1  = [[0,1],[-1,0]]
// 6: U   = [[i,0],[0,-i]],  7: U^-1  = [[-i,0],[0,i]]
const GEN_EXACT = Object.freeze([
  [[1n, 0n], [1n, 0n], [0n, 0n], [1n, 0n]],
  [[1n, 0n], [-1n, 0n], [0n, 0n], [1n, 0n]],
  [[1n, 0n], [0n, 1n], [0n, 0n], [1n, 0n]],
  [[1n, 0n], [0n, -1n], [0n, 0n], [1n, 0n]],
  [[0n, 0n], [-1n, 0n], [1n, 0n], [0n, 0n]],
  [[0n, 0n], [1n, 0n], [-1n, 0n], [0n, 0n]],
  [[0n, 1n], [0n, 0n], [0n, 0n], [0n, -1n]],
  [[0n, -1n], [0n, 0n], [0n, 0n], [0n, 1n]],
]);
export const PICARD_GEN_U = GEN_EXACT[6];
const GEN_INV = Object.freeze([1, 0, 3, 2, 5, 4, 7, 6]);
// Relator R = (S * T1)^3 = -I in SL(2, Z[i])
const RELATOR_SEQ = Object.freeze([4, 0, 4, 0, 4, 0]);

const GEN_F64 = Object.freeze(
  GEN_EXACT.map((m) => m.map((z) => [Number(z[0]), Number(z[1])]))
);

/* ---------- Exact BigInt rational H3 action & fundamental-domain test (B35, B40) ---------- */

function bigGcd(a, b) {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0n ? 1n : x;
}

export function exactInPicardDomain(xn, yn, tn, d) {
  // Exact BigInt inequalities for the full PSL(2, Z[i]) fundamental domain F:
  //   t > 0, |x| <= 1/2, |y| <= 1/2, x^2 + y^2 + t^2 >= 1,
  //   and x > 0 || (x === 0 && y >= 0) removing the residual order-2 symmetry U = diag(i, -i).
  if (d <= 0n || tn <= 0n) return false;
  if (!(xn > 0n || (xn === 0n && yn >= 0n))) return false;
  const ax = xn < 0n ? -xn : xn;
  const ay = yn < 0n ? -yn : yn;
  if (2n * ax > d) return false;
  if (2n * ay > d) return false;
  return xn * xn + yn * yn + tn * tn >= d * d;
}

export function exactApplyMatH3(M, xn, yn, tn, d) {
  checkMat2Dim(M, "exactApplyMatH3");
  const zNum = [xn, yn];
  const azb = gAdd(gMul(M[0], zNum), [M[1][0] * d, M[1][1] * d]);
  const czd = gAdd(gMul(M[2], zNum), [M[3][0] * d, M[3][1] * d]);
  const cNorm2 = M[2][0] * M[2][0] + M[2][1] * M[2][1];
  const denom = czd[0] * czd[0] + czd[1] * czd[1] + cNorm2 * tn * tn;
  if (denom === 0n) return null;
  const czdConj = [czd[0], -czd[1]];
  const cConj = [M[2][0], -M[2][1]];
  const acConj = gMul(M[0], cConj);
  const term1 = gMul(azb, czdConj);
  const nx = term1[0] + acConj[0] * tn * tn;
  const ny = term1[1] + acConj[1] * tn * tn;
  const nt = tn * d;
  const g1 = bigGcd(nx, ny);
  const g2 = bigGcd(nt, denom);
  const g = bigGcd(g1, g2);
  return { xn: nx / g, yn: ny / g, tn: nt / g, d: denom / g };
}

/* ---------- Float64 & Float32 sequential group action ---------- */

function cMulF64(u, v) { return [u[0] * v[0] - u[1] * v[1], u[0] * v[1] + u[1] * v[0]]; }
function cAddF64(u, v) { return [u[0] + v[0], u[1] + v[1]]; }

export function matMulF64(A, B) {
  checkMat2Dim(A, "matMulF64.A");
  checkMat2Dim(B, "matMulF64.B");
  const out = [
    cAddF64(cMulF64(A[0], B[0]), cMulF64(A[1], B[2])),
    cAddF64(cMulF64(A[0], B[1]), cMulF64(A[1], B[3])),
    cAddF64(cMulF64(A[2], B[0]), cMulF64(A[3], B[2])),
    cAddF64(cMulF64(A[2], B[1]), cMulF64(A[3], B[3])),
  ];
  for (let i = 0; i < 4; i++) {
    if (!isFiniteNumber(out[i][0]) || !isFiniteNumber(out[i][1])) return null;
  }
  return out;
}

export function applyGenH3F64(M, p) {
  checkMat2Dim(M, "applyGenH3F64.M");
  checkH3PointDim(p, "applyGenH3F64.p");
  const x = p[0], y = p[1], t = p[2];
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(t)) {
    return { ok: false, status: "NONFINITE_VALUE" };
  }
  const z = [x, y];
  const azb = cAddF64(cMulF64(M[0], z), M[1]);
  const czd = cAddF64(cMulF64(M[2], z), M[3]);
  const cNorm2 = M[2][0] * M[2][0] + M[2][1] * M[2][1];
  const denom = czd[0] * czd[0] + czd[1] * czd[1] + cNorm2 * t * t;
  if (!isFiniteNumber(denom)) return { ok: false, status: "NONFINITE_VALUE" };
  if (denom === 0) return { ok: false, status: "ZERO_DENOM" };
  const term1 = cMulF64(azb, [czd[0], -czd[1]]);
  const acConj = cMulF64(M[0], [M[2][0], -M[2][1]]);
  const nx = (term1[0] + acConj[0] * t * t) / denom;
  const ny = (term1[1] + acConj[1] * t * t) / denom;
  const nt = t / denom;
  if (!isFiniteNumber(nx) || !isFiniteNumber(ny) || !isFiniteNumber(nt)) {
    return { ok: false, status: "NONFINITE_VALUE" };
  }
  return { ok: true, status: "OK", p: [nx, ny, nt] };
}

function cMulF32(u, v) {
  return [
    f32(f32(u[0] * v[0]) - f32(u[1] * v[1])),
    f32(f32(u[0] * v[1]) + f32(u[1] * v[0])),
  ];
}
function cAddF32(u, v) { return [f32(u[0] + v[0]), f32(u[1] + v[1])]; }

export function matMulF32(A, B) {
  checkMat2Dim(A, "matMulF32.A");
  checkMat2Dim(B, "matMulF32.B");
  const out = [
    cAddF32(cMulF32(A[0], B[0]), cMulF32(A[1], B[2])),
    cAddF32(cMulF32(A[0], B[1]), cMulF32(A[1], B[3])),
    cAddF32(cMulF32(A[2], B[0]), cMulF32(A[3], B[2])),
    cAddF32(cMulF32(A[2], B[1]), cMulF32(A[3], B[3])),
  ];
  for (let i = 0; i < 4; i++) {
    if (!isFiniteNumber(out[i][0]) || !isFiniteNumber(out[i][1])) return null;
  }
  return out;
}

export function applyGenH3F32(M, p) {
  checkMat2Dim(M, "applyGenH3F32.M");
  checkH3PointDim(p, "applyGenH3F32.p");
  const x = f32(p[0]), y = f32(p[1]), t = f32(p[2]);
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(t)) {
    return { ok: false, status: "NONFINITE_VALUE" };
  }
  const z = [x, y];
  const azb = cAddF32(cMulF32(M[0], z), M[1]);
  const czd = cAddF32(cMulF32(M[2], z), M[3]);
  const cNorm2 = f32(f32(M[2][0] * M[2][0]) + f32(M[2][1] * M[2][1]));
  const t2 = f32(t * t);
  const denom = f32(f32(f32(czd[0] * czd[0]) + f32(czd[1] * czd[1])) + f32(cNorm2 * t2));
  if (!isFiniteNumber(denom)) return { ok: false, status: "NONFINITE_VALUE" };
  if (denom === 0) return { ok: false, status: "ZERO_DENOM" };
  const term1 = cMulF32(azb, [czd[0], f32(-czd[1])]);
  const acConj = cMulF32(M[0], [M[2][0], f32(-M[2][1])]);
  const nx = f32(f32(term1[0] + f32(acConj[0] * t2)) / denom);
  const ny = f32(f32(term1[1] + f32(acConj[1] * t2)) / denom);
  const nt = f32(t / denom);
  if (!isFiniteNumber(nx) || !isFiniteNumber(ny) || !isFiniteNumber(nt)) {
    return { ok: false, status: "NONFINITE_VALUE" };
  }
  return { ok: true, status: "OK", p: [nx, ny, nt] };
}

export function inPicardDomainFloat64(p) {
  checkH3PointDim(p, "inPicardDomainFloat64");
  const x = p[0], y = p[1], t = p[2];
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(t)) return null;
  const r2 = x * x + y * y + t * t;
  if (!isFiniteNumber(r2)) return null;
  return t > 0 && (x > 0 || (x === 0 && y >= 0)) && Math.abs(x) <= 0.5 && Math.abs(y) <= 0.5 && r2 >= 1.0;
}

export function inPicardDomainFloat32(p) {
  // N19: Genuine IEEE-754 Float32 (Math.fround) domain membership classifier for Float32 trajectories.
  checkH3PointDim(p, "inPicardDomainFloat32");
  const x = f32(p[0]), y = f32(p[1]), t = f32(p[2]);
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(t)) return null;
  const r2 = f32(f32(f32(x * x) + f32(y * y)) + f32(t * t));
  if (!isFiniteNumber(r2)) return null;
  return t > f32(0) && (x > f32(0) || (x === f32(0) && y >= f32(0))) && Math.abs(x) <= f32(0.5) && Math.abs(y) <= f32(0.5) && r2 >= f32(1.0);
}

export function classifyTrajectoryDomainF64(executionStatus, p, exactInDomain) {
  // B40: Separate NONFINITE/ZERO_DENOM trajectory failures from domain-membership misclassifications.
  if (executionStatus !== "OK") {
    return { status: executionStatus, trajectoryFailed: true, domainMisclassified: false };
  }
  const cls = inPicardDomainFloat64(p);
  if (cls === null) {
    return { status: "NONFINITE_VALUE", trajectoryFailed: true, domainMisclassified: false };
  }
  return { status: "OK", trajectoryFailed: false, domainMisclassified: cls !== exactInDomain };
}

export function classifyTrajectoryDomainF32(executionStatus, p, exactInDomain) {
  // B40 + N19: Genuine Float32 domain classifier on Float32 trajectory, separating trajectory failures.
  if (executionStatus !== "OK") {
    return { status: executionStatus, trajectoryFailed: true, domainMisclassified: false };
  }
  const cls = inPicardDomainFloat32(p);
  if (cls === null) {
    return { status: "NONFINITE_VALUE", trajectoryFailed: true, domainMisclassified: false };
  }
  return { status: "OK", trajectoryFailed: false, domainMisclassified: cls !== exactInDomain };
}

/* ---------- Recipe, validation, workload ---------- */

export function buildDefaultExp06Recipe() {
  return {
    experimentSchemaVersion: 1,
    experimentId: EXP06_ID,
    backend: "cpu-f64",
    precision: "float64",
    seed: 20260601,
    replicates: 4,
    sweep: [
      { name: "region", values: ["interior", "boundary"] },
      { name: "wordLen", values: [4, 8, 12] },
    ],
    parameters: {
      driftTol: 1e-6,
    },
    budget: Object.assign({}, EXP06_DEFAULT_BUDGET),
  };
}

export function estimateExp06Workload(recipe) {
  const sweep = Array.isArray(recipe && recipe.sweep) ? recipe.sweep : [];
  let sweepPoints = 1;
  for (let i = 0; i < sweep.length; i++) {
    const ax = sweep[i];
    if (ax && Array.isArray(ax.values) && ax.values.length > 0) sweepPoints *= ax.values.length;
  }
  const replicates = (recipe && Number.isSafeInteger(recipe.replicates) && recipe.replicates > 0)
    ? recipe.replicates : 1;
  const samples = sweepPoints * replicates;
  return {
    sweepPoints,
    replicates,
    samples,
    estimatedBytes: samples * 1024,
    estimatedWorkUnits: samples * 200,
  };
}

export function validateExp06Params(params, path, report) {
  let n = 0;
  if (!isPlainObject(params)) return 0;
  if (Object.hasOwn(params, "driftTol")) {
    const t = params.driftTol;
    if (!isCanonicalNumber(t, 1e-12, 1.0, 1e12)) {
      report(path + ".driftTol", "INVALID_PARAM", "driftTol must be a canonical finite number in [1e-12, 1.0] (scale 1e12)");
      n++;
    }
  }
  return n;
}

export function validateExp06Sweep(sweep, path, report) {
  let n = 0;
  if (!Array.isArray(sweep)) {
    report(path, "NOT_ARRAY", "sweep must be an array");
    return 1;
  }
  const seen = new Set();
  for (let i = 0; i < sweep.length; i++) {
    const ax = sweep[i];
    const ap = path + "[" + i + "]";
    if (!isPlainObject(ax) || typeof ax.name !== "string") continue;
    if (!Object.hasOwn(EXP06_SWEEP_SCHEMA, ax.name)) {
      report(ap + ".name", "UNKNOWN_SWEEP_AXIS", "unknown EXP-06-001 sweep axis " + ax.name);
      n++;
      continue;
    }
    if (seen.has(ax.name)) {
      report(ap + ".name", "DUPLICATE_SWEEP_AXIS", "duplicate sweep axis " + ax.name);
      n++;
      continue;
    }
    seen.add(ax.name);
    if (!Array.isArray(ax.values) || ax.values.length === 0) continue;
    for (let j = 0; j < ax.values.length; j++) {
      const v = ax.values[j];
      const vp = ap + ".values[" + j + "]";
      if (ax.name === "region") {
        if (typeof v !== "string" || !EXP06_REGIONS.includes(v)) {
          report(vp, "INVALID_SWEEP_VALUE", "region must be one of " + EXP06_REGIONS.join(", "));
          n++;
        }
      } else if (ax.name === "wordLen") {
        if (!Number.isInteger(v) || v < 1 || v > 24) {
          report(vp, "INVALID_SWEEP_VALUE", "wordLen must be an integer in [1, 24]");
          n++;
        }
      }
    }
  }
  return n;
}

/* ---------- Sample execution ---------- */

export function executeExp06Sample({ recipe, point, replicateIndex, sampleIndex, replicates, sampleSeed }) {
  const region = point.values.region !== undefined ? point.values.region : "interior";
  const wordLen = point.values.wordLen !== undefined ? point.values.wordLen : 8;
  const driftTol = recipe && recipe.parameters && Object.hasOwn(recipe.parameters, "driftTol")
    ? recipe.parameters.driftTol : 1e-6;

  const prng = createPrng(sampleSeed);

  // Seeded exact rational basepoint strictly inside the full PSL(2, Z[i]) fundamental domain F
  const den = 1000000n;
  let xn, yn, tn;
  if (region === "interior") {
    xn = BigInt(100000 + prng.nextInt(250001)); // [0.1, 0.35], strictly > 0 and < 0.5
    yn = BigInt(prng.nextInt(600001) - 300000); // [-0.3, 0.3]
    tn = BigInt(1200000 + prng.nextInt(800001)); // [1.2, 2.0]
  } else {
    // Near the vertical boundary x = 1/2 - 1e-6 and unit hemisphere x^2+y^2+t^2 = 1 + eps
    xn = 499999n;
    yn = BigInt(prng.nextInt(200001) - 100000);
    const rem = den * den - xn * xn - yn * yn;
    let tEst = BigInt(Math.floor(Math.sqrt(Number(rem))));
    while (tEst * tEst < rem) tEst += 1n;
    tn = tEst + 1n; // strictly inside F by ~1e-6
  }

  // Generate reduced conjugating word W of length wordLen
  const wSeq = new Array(wordLen);
  let prev = -1;
  for (let i = 0; i < wordLen; i++) {
    let g = prng.nextInt(8);
    if (prev >= 0 && g === GEN_INV[prev]) g = (g + 1) % 8;
    wSeq[i] = g;
    prev = g;
  }
  const wInvSeq = new Array(wordLen);
  for (let i = 0; i < wordLen; i++) wInvSeq[i] = GEN_INV[wSeq[wordLen - 1 - i]];
  const fullSeq = wSeq.concat(RELATOR_SEQ, wInvSeq);

  // Exact BigInt SL(2, Z[i]) composition
  let mExact = [[1n, 0n], [0n, 0n], [0n, 0n], [1n, 0n]];
  let exactDetOne = true;
  for (let i = 0; i < fullSeq.length; i++) {
    mExact = exactMatMul(GEN_EXACT[fullSeq[i]], mExact);
    const det = exactMatDet(mExact);
    if (!gEq(det, [1n, 0n])) exactDetOne = false;
  }
  const exactRelatorIdentity = exactIsPslIdentity(mExact);
  const exactInDomain = exactInPicardDomain(xn, yn, tn, den);
  const pAfterExact = exactApplyMatH3(mExact, xn, yn, tn, den);
  const exactRoundTripMatch = pAfterExact !== null &&
    pAfterExact.xn * den === xn * pAfterExact.d &&
    pAfterExact.yn * den === yn * pAfterExact.d &&
    pAfterExact.tn * den === tn * pAfterExact.d;

  const p0F64 = [Number(xn) / Number(den), Number(yn) / Number(den), Number(tn) / Number(den)];

  // Float64 sequential group action
  let f64ExecutionStatus = "OK";
  let m64 = [[1, 0], [0, 0], [0, 0], [1, 0]];
  let p64 = p0F64.slice();
  for (let i = 0; i < fullSeq.length; i++) {
    const g = GEN_F64[fullSeq[i]];
    m64 = matMulF64(g, m64);
    if (!m64) { f64ExecutionStatus = "NONFINITE_VALUE"; break; }
    const step = applyGenH3F64(g, p64);
    if (!step.ok) { f64ExecutionStatus = step.status; break; }
    p64 = step.p;
  }
  let f64DetErr = null;
  let f64PointDrift = null;
  if (f64ExecutionStatus === "OK") {
    const det64 = [
      (m64[0][0] * m64[3][0] - m64[0][1] * m64[3][1]) - (m64[1][0] * m64[2][0] - m64[1][1] * m64[2][1]),
      (m64[0][0] * m64[3][1] + m64[0][1] * m64[3][0]) - (m64[1][0] * m64[2][1] + m64[1][1] * m64[2][0]),
    ];
    const de = Math.sqrt((det64[0] - 1) * (det64[0] - 1) + det64[1] * det64[1]);
    const dx = p64[0] - p0F64[0], dy = p64[1] - p0F64[1], dt = p64[2] - p0F64[2];
    const pd = Math.sqrt(dx * dx + dy * dy + dt * dt);
    if (!isFiniteNumber(de) || !isFiniteNumber(pd)) {
      f64ExecutionStatus = "NONFINITE_VALUE";
    } else {
      f64DetErr = de;
      f64PointDrift = pd;
    }
  }
  const f64Cls = classifyTrajectoryDomainF64(f64ExecutionStatus, p64, exactInDomain);
  f64ExecutionStatus = f64Cls.status;
  const f64TrajectoryFailed = f64Cls.trajectoryFailed;
  const f64DomainMisclassified = f64Cls.domainMisclassified;

  // Float32 sequential group action (classified with genuine Float32 domain predicate, N19)
  let f32ExecutionStatus = "OK";
  let m32 = [[f32(1), f32(0)], [f32(0), f32(0)], [f32(0), f32(0)], [f32(1), f32(0)]];
  let p32 = [f32(p0F64[0]), f32(p0F64[1]), f32(p0F64[2])];
  for (let i = 0; i < fullSeq.length; i++) {
    const g = GEN_F64[fullSeq[i]];
    m32 = matMulF32(g, m32);
    if (!m32) { f32ExecutionStatus = "NONFINITE_VALUE"; break; }
    const step = applyGenH3F32(g, p32);
    if (!step.ok) { f32ExecutionStatus = step.status; break; }
    p32 = step.p;
  }
  let f32DetErr = null;
  let f32PointDrift = null;
  if (f32ExecutionStatus === "OK") {
    const det32 = [
      (m32[0][0] * m32[3][0] - m32[0][1] * m32[3][1]) - (m32[1][0] * m32[2][0] - m32[1][1] * m32[2][1]),
      (m32[0][0] * m32[3][1] + m32[0][1] * m32[3][0]) - (m32[1][0] * m32[2][1] + m32[1][1] * m32[2][0]),
    ];
    const de = Math.sqrt((det32[0] - 1) * (det32[0] - 1) + det32[1] * det32[1]);
    const dx = p32[0] - p0F64[0], dy = p32[1] - p0F64[1], dt = p32[2] - p0F64[2];
    const pd = Math.sqrt(dx * dx + dy * dy + dt * dt);
    if (!isFiniteNumber(de) || !isFiniteNumber(pd)) {
      f32ExecutionStatus = "NONFINITE_VALUE";
    } else {
      f32DetErr = de;
      f32PointDrift = pd;
    }
  }
  const f32Cls = classifyTrajectoryDomainF32(f32ExecutionStatus, p32, exactInDomain);
  f32ExecutionStatus = f32Cls.status;
  const f32TrajectoryFailed = f32Cls.trajectoryFailed;
  const f32DomainMisclassified = f32Cls.domainMisclassified;

  const f64Diverged = f64TrajectoryFailed || f64PointDrift > driftTol || f64DomainMisclassified;
  const f32Diverged = f32TrajectoryFailed || f32PointDrift > driftTol || f32DomainMisclassified;

  return {
    sampleIndex,
    sweepIndex: point.sweepIndex,
    sweepIndexTuple: point.indexTuple.slice(),
    replicateIndex,
    replicates,
    seed: sampleSeed,
    region,
    wordLen,
    driftTol,
    exactDetOne,
    exactRelatorIdentity,
    exactInDomain,
    exactRoundTripMatch,
    f64DetErr,
    f32DetErr,
    f64PointDrift,
    f32PointDrift,
    f64TrajectoryFailed,
    f32TrajectoryFailed,
    f64DomainMisclassified,
    f32DomainMisclassified,
    f64Diverged,
    f32Diverged,
    f64ExecutionStatus,
    f32ExecutionStatus,
  };
}

/* ---------- Summary & status ---------- */

export function rateWilsonBlock(rows, field) {
  let count = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row || !Object.hasOwn(row, field) || typeof row[field] !== "boolean") {
      throw new TypeError("Invalid Bernoulli metric: " + field);
    }
    if (row[field]) count++;
  }
  const n = rows.length;
  const w = wilsonInterval(count, n);
  return { count, rate: n > 0 ? count / n : 0, wilson95: { low: w.low, high: w.high } };
}

function finiteDistBlock(values) {
  const finite = values.filter((v) => typeof v === "number" && Number.isFinite(v));
  if (finite.length === 0) {
    return { finiteCount: 0, mean: null, sampleStd: null, min: null, median: null, max: null };
  }
  const w = welfordSummary(finite);
  return {
    finiteCount: finite.length,
    mean: w.ok === false ? null : w.mean,
    sampleStd: w.sampleStd === undefined ? null : w.sampleStd,
    min: w.ok === false ? null : w.min,
    median: quantileR7(finite, 0.5).value,
    max: w.ok === false ? null : w.max,
  };
}

function pairedDiscordanceBlock(rows, keyA, keyB) {
  let n00 = 0, n01 = 0, n10 = 0, n11 = 0;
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
    n00, n01, n10, n11,
    discordantCount,
    discordanceRate: n > 0 ? discordantCount / n : 0,
    pairedRateDiff: n > 0 ? (n10 - n01) / n : 0,
  };
}

export function summarizeExp06(samples, _recipe) {
  const groups = new Map();
  const regionSet = new Set();
  const wordLenSet = new Set();

  let allExactDetOne = true;
  let allExactRelatorIdentity = true;
  let allExactRoundTripMatch = true;
  let f64TrajectoryFailedCount = 0;
  let f32TrajectoryFailedCount = 0;
  let f64DomainMisclassifiedCount = 0;
  let f32DomainMisclassifiedCount = 0;
  let f64DivergedCount = 0;
  let f32DivergedCount = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    regionSet.add(s.region);
    wordLenSet.add(s.wordLen);
    if (!s.exactDetOne) allExactDetOne = false;
    if (!s.exactRelatorIdentity) allExactRelatorIdentity = false;
    if (!s.exactRoundTripMatch) allExactRoundTripMatch = false;
    if (s.f64TrajectoryFailed) f64TrajectoryFailedCount++;
    if (s.f32TrajectoryFailed) f32TrajectoryFailedCount++;
    if (s.f64DomainMisclassified) f64DomainMisclassifiedCount++;
    if (s.f32DomainMisclassified) f32DomainMisclassifiedCount++;
    if (s.f64Diverged) f64DivergedCount++;
    if (s.f32Diverged) f32DivergedCount++;

    const key = "region=" + s.region + "|wordLen=" + s.wordLen;
    let bucket = groups.get(key);
    if (!bucket) {
      bucket = { key, region: s.region, wordLen: s.wordLen, rows: [] };
      groups.set(key, bucket);
    }
    bucket.rows.push(s);
  }

  const ordered = Array.from(groups.values()).sort((a, b) =>
    a.region !== b.region ? (a.region < b.region ? -1 : 1) : a.wordLen - b.wordLen
  );

  const stratified = ordered.map((g) => ({
    key: g.key,
    region: g.region,
    wordLen: g.wordLen,
    n: g.rows.length,
    f64TrajectoryFailed: rateWilsonBlock(g.rows, "f64TrajectoryFailed"),
    f32TrajectoryFailed: rateWilsonBlock(g.rows, "f32TrajectoryFailed"),
    f64DomainMisclassified: rateWilsonBlock(g.rows, "f64DomainMisclassified"),
    f32DomainMisclassified: rateWilsonBlock(g.rows, "f32DomainMisclassified"),
    f64Diverged: rateWilsonBlock(g.rows, "f64Diverged"),
    f32Diverged: rateWilsonBlock(g.rows, "f32Diverged"),
    pairedF32vsF64Misclass: pairedDiscordanceBlock(g.rows, "f32DomainMisclassified", "f64DomainMisclassified"),
    f64PointDrift: finiteDistBlock(g.rows.map((r) => r.f64PointDrift)),
    f32PointDrift: finiteDistBlock(g.rows.map((r) => r.f32PointDrift)),
  }));

  const nTotal = samples.length;
  return {
    count: nTotal,
    regions: Array.from(regionSet).sort(),
    wordLens: Array.from(wordLenSet).sort((a, b) => a - b),
    stratified,
    pooledDescriptive: {
      note: "Descriptive pooled tallies across heterogeneous (region, wordLen) cells; no pooled Wilson CIs.",
      n: nTotal,
      f64TrajectoryFailedCount,
      f64TrajectoryFailedRate: nTotal > 0 ? f64TrajectoryFailedCount / nTotal : 0,
      f32TrajectoryFailedCount,
      f32TrajectoryFailedRate: nTotal > 0 ? f32TrajectoryFailedCount / nTotal : 0,
      f64DomainMisclassifiedCount,
      f64DomainMisclassifiedRate: nTotal > 0 ? f64DomainMisclassifiedCount / nTotal : 0,
      f32DomainMisclassifiedCount,
      f32DomainMisclassifiedRate: nTotal > 0 ? f32DomainMisclassifiedCount / nTotal : 0,
      f64DivergedCount,
      f64DivergedRate: nTotal > 0 ? f64DivergedCount / nTotal : 0,
      f32DivergedCount,
      f32DivergedRate: nTotal > 0 ? f32DivergedCount / nTotal : 0,
    },
    invariants: {
      allExactDetOne,
      allExactRelatorIdentity,
      allExactRoundTripMatch,
    },
  };
}

export function evaluateExp06Status(summary) {
  if (!summary || summary.count === 0) {
    return { status: "INCOMPLETE", errors: ["EXP-06-001 computed zero samples"], warnings: [] };
  }
  const inv = summary.invariants;
  if (!inv || !inv.allExactDetOne || !inv.allExactRelatorIdentity || !inv.allExactRoundTripMatch) {
    return { status: "FAIL", errors: ["EXP-06-001 exact PSL(2, Z[i]) invariants failed"], warnings: [] };
  }
  return { status: "PASS", errors: [], warnings: [] };
}

/* ---------- Strict integrity verifiers (B26) ---------- */

export function verifyExp06Sample(s, ctx, reportError) {
  const sp = "$.results[" + (ctx && ctx.expectedSampleIndex !== undefined ? ctx.expectedSampleIndex : 0) + "]";
  if (!isPlainObject(s)) {
    reportError(sp, "NOT_OBJECT", "sample must be a plain object");
    return;
  }
  for (const k of SAMPLE_KEYS) {
    if (!Object.hasOwn(s, k)) reportError(sp + "." + k, "MISSING_SAMPLE_FIELD", "missing sample field " + k);
  }
  for (const k of Object.keys(s)) {
    if (!SAMPLE_KEYS.includes(k)) reportError(sp + "." + k, "UNKNOWN_SAMPLE_FIELD", "unexpected sample field " + k);
  }
  if (!EXP06_EXEC_STATUS_CODES.includes(s.f64ExecutionStatus)) {
    reportError(sp + ".f64ExecutionStatus", "INVALID_STATUS_CODE", "unknown f64ExecutionStatus");
  }
  if (!EXP06_EXEC_STATUS_CODES.includes(s.f32ExecutionStatus)) {
    reportError(sp + ".f32ExecutionStatus", "INVALID_STATUS_CODE", "unknown f32ExecutionStatus");
  }
  if (ctx && ctx.identityValid && ctx.recipe && ctx.expectedSweepValues && ctx.expectedSeed) {
    const expected = executeExp06Sample({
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
          "EXP-06-001 sample field " + k + " differs from deterministic recomputation");
      }
    }
  }
}

export function verifyExp06Summary(r, _ctx, reportError) {
  const results = Array.isArray(r && r.results) ? r.results : [];
  const s = r && r.summary === undefined ? {} : (r && r.summary);
  if (results.length === 0) {
    if (isPlainObject(s) && Object.keys(s).length !== 0) {
      reportError("$.summary", "SUMMARY_INCONSISTENT", "summary must be empty when no samples were computed");
    }
    return;
  }
  if (!isPlainObject(s)) {
    reportError("$.summary", "NOT_OBJECT", "summary must be a plain object");
    return;
  }
  for (const k of SUMMARY_KEYS) {
    if (!Object.hasOwn(s, k)) reportError("$.summary." + k, "MISSING_SUMMARY_FIELD", "missing summary field " + k);
  }
  for (const k of Object.keys(s)) {
    if (!SUMMARY_KEYS.includes(k)) reportError("$.summary." + k, "UNKNOWN_SUMMARY_FIELD", "unexpected summary field " + k);
  }
  const recomputed = summarizeExp06(results, r.recipe);
  if (!canonicalEqual(s, recomputed)) {
    reportError("$.summary", "SUMMARY_INCONSISTENT", "EXP-06-001 summary does not match recomputed samples");
  }
  const expectedEval = evaluateExp06Status(recomputed);
  if (r.status === "PASS" && expectedEval.status !== "PASS") {
    reportError("$.status", "STATUS_MISMATCH", "EXP-06-001 reports PASS while invariants evaluate to " + expectedEval.status);
  }
}
