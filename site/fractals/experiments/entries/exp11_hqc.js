/* Research experiment EXP-11-001: HQC / Quasi-Cyclic Syndrome Decoding.
 * Exact GF(2) quasi-cyclic parity-check matrix H = [rot(h) | I_n] of size n x 2n,
 * exact planted error e in GF(2)^{2n} of Hamming weight w, exact syndrome s = H e^T,
 * paired iterative decoders (exact integer Gallager bit-flipping and Float64 normalized
 * min-sum belief propagation) compared against an algorithmically independent exact
 * bounded-weight ML / minimum-weight syndrome oracle.
 *
 * Pure ES module (Node + browser Web Worker). Bare relative imports only. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { createPrng } from "../prng.js";
import { welfordSummary, quantileR7, wilsonInterval } from "../stats.js";

export const EXP11_ID = "EXP-11-001";
export const EXP11_IMPLEMENTATION_VERSION = "1.0.0";

export const EXP11_MIN_N = 9;
export const EXP11_MAX_N = 25;
export const EXP11_MIN_ERROR_WEIGHT = 1;
export const EXP11_MAX_ERROR_WEIGHT = 4;
export const EXP11_MIN_H_WEIGHT = 3;
export const EXP11_MAX_H_WEIGHT = 7;
export const EXP11_MIN_MAX_ITER = 1;
export const EXP11_MAX_MAX_ITER = 64;
export const EXP11_GRID_SCALE = 1000000;

export const EXP11_GALLAGER_EXECUTION_STATUS_CODES = Object.freeze([
  "OK",
  "MAX_ITERATIONS",
  "STALLED_NO_IMPROVEMENT",
]);

export const EXP11_BP_EXECUTION_STATUS_CODES = Object.freeze([
  "OK",
  "MAX_ITERATIONS",
  "NONFINITE_LLR",
  "SYNDROME_MISMATCH",
]);

export const EXP11_DEFAULT_BUDGET = Object.freeze({
  maxSweepPoints: 10000,
  maxSamples: 20000,
  maxReplicates: 1000,
  maxWallMs: 120000,
});

export const EXP11_PARAMETER_SCHEMA = Object.freeze({
  hWeight: Object.freeze({
    type: "integer",
    min: EXP11_MIN_H_WEIGHT,
    max: EXP11_MAX_H_WEIGHT,
    description: "odd Hamming weight of the sparse circulant generator h(X)",
  }),
  bpAlpha: Object.freeze({
    type: "number",
    min: 0.1,
    max: 1,
    description: "exact 6-decimal normalized min-sum BP scaling factor in [0.1, 1]",
  }),
  llrScale: Object.freeze({
    type: "number",
    min: 0.5,
    max: 8,
    description: "exact 6-decimal prior channel LLR magnitude in [0.5, 8]",
  }),
  maxIter: Object.freeze({
    type: "integer",
    min: EXP11_MIN_MAX_ITER,
    max: EXP11_MAX_MAX_ITER,
    description: "maximum iterations for Gallager bit-flipping and min-sum BP",
  }),
});

export const EXP11_SWEEP_SCHEMA = Object.freeze({
  requiredAxes: Object.freeze(["n", "errorWeight"]),
  allowAdditionalAxes: false,
  axes: Object.freeze({
    n: Object.freeze({
      type: "integer",
      min: EXP11_MIN_N,
      max: EXP11_MAX_N,
      required: true,
      description: "circulant block length n in [9, 25] (codeword length 2n)",
    }),
    errorWeight: Object.freeze({
      type: "integer",
      min: EXP11_MIN_ERROR_WEIGHT,
      max: EXP11_MAX_ERROR_WEIGHT,
      required: true,
      description: "exact planted error Hamming weight w in [1, 4]",
    }),
  }),
});

export const EXP11_METRIC_SCHEMA = Object.freeze({
  sampleFields: Object.freeze({
    sampleIndex: Object.freeze({ type: "integer", min: 0 }),
    sweepIndex: Object.freeze({ type: "integer", min: 0 }),
    sweepIndexTuple: Object.freeze({ type: "integer-array", min: 0 }),
    replicateIndex: Object.freeze({ type: "integer", min: 0 }),
    replicates: Object.freeze({ type: "integer", min: 1 }),
    seed: Object.freeze({ type: "hex64" }),
    n: Object.freeze({ type: "integer", min: EXP11_MIN_N, max: EXP11_MAX_N }),
    hWeight: Object.freeze({ type: "integer", min: EXP11_MIN_H_WEIGHT, max: EXP11_MAX_H_WEIGHT }),
    errorWeight: Object.freeze({ type: "integer", min: EXP11_MIN_ERROR_WEIGHT, max: EXP11_MAX_ERROR_WEIGHT }),
    bpAlpha: Object.freeze({ type: "float64", min: 0.1, max: 1 }),
    llrScale: Object.freeze({ type: "float64", min: 0.5, max: 8 }),
    maxIter: Object.freeze({ type: "integer", min: EXP11_MIN_MAX_ITER, max: EXP11_MAX_MAX_ITER }),
    syndromeWeight: Object.freeze({ type: "integer", min: 0 }),
    syndromeExact: Object.freeze({ type: "boolean" }),
    circulantDegreesExact: Object.freeze({ type: "boolean" }),
    minWeightFound: Object.freeze({ type: "integer", min: 0 }),
    mlTieCount: Object.freeze({ type: "integer", min: 1 }),
    mlUnique: Object.freeze({ type: "boolean" }),
    plantedIsMlOptimal: Object.freeze({ type: "boolean" }),
    mlOracleValid: Object.freeze({ type: "boolean" }),
    mlNodesVisited: Object.freeze({ type: "integer", min: 1 }),
    mlPlantedFail: Object.freeze({ type: "boolean" }),
    mlMlFail: Object.freeze({ type: "boolean" }),
    gallagerIters: Object.freeze({ type: "integer", min: 0 }),
    gallagerWeight: Object.freeze({ type: "integer", min: 0 }),
    gallagerSyndromeFail: Object.freeze({ type: "boolean" }),
    gallagerPlantedFail: Object.freeze({ type: "boolean" }),
    gallagerMlFail: Object.freeze({ type: "boolean" }),
    gallagerExecutionStatus: Object.freeze({ type: "string" }),
    gallagerOutputDisagreesWithMl: Object.freeze({ type: "boolean" }),
    bpIters: Object.freeze({ type: "integer", min: 0 }),
    bpWeight: Object.freeze({ type: "integer", min: 0 }),
    bpSyndromeFail: Object.freeze({ type: "boolean" }),
    bpPlantedFail: Object.freeze({ type: "boolean" }),
    bpMlFail: Object.freeze({ type: "boolean" }),
    bpExecutionStatus: Object.freeze({ type: "string" }),
    bpOutputDisagreesWithMl: Object.freeze({ type: "boolean" }),
    decodersBoundedByMlWeight: Object.freeze({ type: "boolean" }),
  }),
  summaryFields: Object.freeze({
    count: Object.freeze({ type: "integer", min: 0 }),
    blockLengths: Object.freeze({ type: "array" }),
    errorWeights: Object.freeze({ type: "array" }),
    cellCount: Object.freeze({ type: "integer", min: 0 }),
    stratified: Object.freeze({ type: "array" }),
    pooledDescriptive: Object.freeze({ type: "object" }),
    invariants: Object.freeze({ type: "object" }),
  }),
});

const SAMPLE_KEYS = Object.freeze(Object.keys(EXP11_METRIC_SCHEMA.sampleFields));
const SUMMARY_KEYS = Object.freeze(Object.keys(EXP11_METRIC_SCHEMA.summaryFields));

/* ---- Strict canonical parameter helpers (B24 pattern) ---- */

export function isExactSixDecimalGrid(x) {
  if (typeof x !== "number" || !Number.isFinite(x)) return false;
  const k = Math.round(x * EXP11_GRID_SCALE);
  return Number.isSafeInteger(k) && x === k / EXP11_GRID_SCALE;
}

export function popcountBig(x) {
  let v = x;
  let c = 0;
  while (v > 0n) {
    v &= (v - 1n);
    c++;
  }
  return c;
}

function nChooseK(n, k) {
  if (k < 0 || k > n) return 0;
  let res = 1;
  const kk = Math.min(k, n - k);
  for (let i = 1; i <= kk; i++) {
    res = Math.floor((res * (n - kk + i)) / i);
  }
  return res;
}

/* ---- Exact GF(2) Quasi-Cyclic Code H = [rot(h) | I_n] ---- */

export function generateSparseTaps(n, hWeight, prng) {
  const taps = [0];
  const used = new Uint8Array(n);
  used[0] = 1;
  let guard = 0;
  while (taps.length < hWeight && guard < n * 32) {
    guard++;
    const idx = Math.floor(prng.nextFloat() * n) % n;
    if (!used[idx]) {
      used[idx] = 1;
      taps.push(idx);
    }
  }
  taps.sort((a, b) => a - b);
  return taps;
}

export function buildQcCodeExact(n, taps) {
  const cols = 2 * n;
  const colMasks = new Array(cols);
  const colNeighbors = new Array(cols);
  const rowNeighbors = Array.from({ length: n }, () => []);

  // Left block: rot(h), column j has bit ((t + j) % n) set for each t in taps.
  for (let j = 0; j < n; j++) {
    let mask = 0n;
    const nbrs = [];
    for (let k = 0; k < taps.length; k++) {
      const r = (taps[k] + j) % n;
      mask |= (1n << BigInt(r));
      nbrs.push(r);
      rowNeighbors[r].push(j);
    }
    nbrs.sort((a, b) => a - b);
    colMasks[j] = mask;
    colNeighbors[j] = nbrs;
  }

  // Right block: I_n, column n + j has only bit j set.
  for (let j = 0; j < n; j++) {
    colMasks[n + j] = (1n << BigInt(j));
    colNeighbors[n + j] = [j];
    rowNeighbors[j].push(n + j);
  }

  for (let r = 0; r < n; r++) rowNeighbors[r].sort((a, b) => a - b);

  // Verify exact circulant degrees: info cols have weight |taps|, parity cols have weight 1, rows have weight |taps|+1.
  let circulantDegreesExact = true;
  for (let j = 0; j < n; j++) {
    if (popcountBig(colMasks[j]) !== taps.length) circulantDegreesExact = false;
    if (popcountBig(colMasks[n + j]) !== 1) circulantDegreesExact = false;
    if (rowNeighbors[j].length !== taps.length + 1) circulantDegreesExact = false;
  }

  return { n, cols, taps: taps.slice(), colMasks, colNeighbors, rowNeighbors, circulantDegreesExact };
}

export function computeSyndromeMask(code, bits) {
  let s = 0n;
  for (let j = 0; j < code.cols; j++) {
    if (bits[j] & 1) s ^= code.colMasks[j];
  }
  return s;
}

export function verifySyndromeRowByRow(code, bits, sMask) {
  for (let r = 0; r < code.n; r++) {
    let parity = 0;
    const nbrs = code.rowNeighbors[r];
    for (let k = 0; k < nbrs.length; k++) parity ^= (bits[nbrs[k]] & 1);
    const bit = Number((sMask >> BigInt(r)) & 1n);
    if (parity !== bit) return false;
  }
  return true;
}

export function samplePlantedError(cols, errorWeight, prng) {
  const e = new Uint8Array(cols);
  let chosen = 0;
  let guard = 0;
  while (chosen < errorWeight && guard < cols * 32) {
    guard++;
    const idx = Math.floor(prng.nextFloat() * cols) % cols;
    if (e[idx] === 0) {
      e[idx] = 1;
      chosen++;
    }
  }
  return e;
}

function bitsEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if ((a[i] & 1) !== (b[i] & 1)) return false;
  return true;
}

function bitWeight(a) {
  let w = 0;
  for (let i = 0; i < a.length; i++) w += (a[i] & 1);
  return w;
}

/* ---- Algorithmically Independent Exact Bounded-Weight ML Syndrome Oracle (B22) ----
 * Exhaustively enumerates all subsets of columns of weight k = 0, 1, ..., maxWeight
 * in lexicographic order until the first weight level containing a syndrome match,
 * then counts ALL minimum-weight matches at that weight level (exact mlTieCount).
 */
export function decodeBoundedMlOracle(code, targetSyndrome, maxWeight) {
  const cols = code.cols;
  const colMasks = code.colMasks;
  let nodesVisited = 1;

  if (targetSyndrome === 0n) {
    return {
      found: true,
      minWeightFound: 0,
      mlTieCount: 1,
      mlUnique: true,
      bestBits: new Uint8Array(cols),
      nodesVisited,
    };
  }

  for (let w = 1; w <= maxWeight; w++) {
    let tieCount = 0;
    let bestCombo = null;
    const combo = new Int32Array(w);

    function dfs(startIdx, depth, curMask) {
      if (depth === w) {
        nodesVisited++;
        if (curMask === targetSyndrome) {
          tieCount++;
          if (bestCombo === null) bestCombo = Array.from(combo);
        }
        return;
      }
      const limit = cols - (w - depth);
      for (let i = startIdx; i <= limit; i++) {
        combo[depth] = i;
        dfs(i + 1, depth + 1, curMask ^ colMasks[i]);
      }
    }

    dfs(0, 0, 0n);
    if (tieCount > 0) {
      const bestBits = new Uint8Array(cols);
      for (let i = 0; i < bestCombo.length; i++) bestBits[bestCombo[i]] = 1;
      return {
        found: true,
        minWeightFound: w,
        mlTieCount: tieCount,
        mlUnique: tieCount === 1,
        bestBits,
        nodesVisited,
      };
    }
  }

  return {
    found: false,
    minWeightFound: maxWeight + 1,
    mlTieCount: 0,
    mlUnique: false,
    bestBits: new Uint8Array(cols),
    nodesVisited,
  };
}

/* ---- B30: Independent systematic-split optimality & tie-count oracle ----
 * Structurally independent of primary full-column DFS: exploits H = [rot(h) | I_n]
 * by enumerating left-half subsets A subset {0..n-1} of weight wL <= maxWeight and
 * computing the unique identity-block completion B = support(colXor(A) ^ s) of weight
 * wR = popcount(colXor(A) ^ s). Verifies exact minimum weight and exact tie count.
 */
export function verifyMlOptimalityMitm(code, targetSyndrome, maxWeight, candidate) {
  const n = code.n;
  const colMasks = code.colMasks;
  let exactMinWeight = maxWeight + 1;
  let exactTieCount = 0;

  function enumLeft(startIdx, wL, leftMask) {
    const rightMask = leftMask ^ targetSyndrome;
    const wR = popcountBig(rightMask);
    const totalW = wL + wR;
    if (totalW <= maxWeight) {
      if (totalW < exactMinWeight) {
        exactMinWeight = totalW;
        exactTieCount = 1;
      } else if (totalW === exactMinWeight) {
        exactTieCount++;
      }
    }
    if (wL >= maxWeight) return;
    for (let i = startIdx; i < n; i++) {
      enumLeft(i + 1, wL + 1, leftMask ^ colMasks[i]);
    }
  }
  enumLeft(0, 0, 0n);

  const exactFound = exactMinWeight <= maxWeight && exactTieCount > 0;
  if (!candidate || typeof candidate !== "object") {
    return { ok: false, exactFound, exactMinWeight, exactTieCount, reason: "MISSING_CANDIDATE" };
  }
  if (candidate.found !== exactFound) {
    return { ok: false, exactFound, exactMinWeight, exactTieCount, reason: "FOUND_MISMATCH" };
  }
  if (!exactFound) {
    return { ok: candidate.mlTieCount === 0, exactFound, exactMinWeight, exactTieCount, reason: candidate.mlTieCount === 0 ? "OK" : "TIE_COUNT_MISMATCH" };
  }
  if (!candidate.bestBits || computeSyndromeMask(code, candidate.bestBits) !== targetSyndrome) {
    return { ok: false, exactFound, exactMinWeight, exactTieCount, reason: "SYNDROME_MISMATCH" };
  }
  const candWeight = bitWeight(candidate.bestBits);
  if (candWeight !== candidate.minWeightFound) {
    return { ok: false, exactFound, exactMinWeight, exactTieCount, reason: "WEIGHT_FIELD_MISMATCH" };
  }
  if (candidate.minWeightFound !== exactMinWeight) {
    return { ok: false, exactFound, exactMinWeight, exactTieCount, reason: "NONMINIMAL_WEIGHT" };
  }
  if (candidate.mlTieCount !== exactTieCount) {
    return { ok: false, exactFound, exactMinWeight, exactTieCount, reason: "TIE_COUNT_MISMATCH" };
  }
  return { ok: true, exactFound, exactMinWeight, exactTieCount, reason: "OK" };
}

/* ---- Paired Decoder 1: Exact Integer Gallager Bit-Flipping ----
 * Strict monotone syndrome-weight descent: flips the single variable node v
 * maximizing exact integer margin 2*upc(v) - deg(v) > 0 (tie-break: larger upc,
 * then smallest index v).
 */
export function decodeGallagerExact(code, targetSyndrome, maxIter) {
  const cols = code.cols;
  const eHat = new Uint8Array(cols);
  let residual = targetSyndrome;
  let iters = 0;

  while (residual !== 0n && iters < maxIter) {
    let bestV = -1;
    let bestScore = 0;
    let bestUpc = -1;
    for (let v = 0; v < cols; v++) {
      const deg = code.colNeighbors[v].length;
      const upc = popcountBig(code.colMasks[v] & residual);
      const score = 2 * upc - deg;
      if (score > bestScore || (score > 0 && score === bestScore && upc > bestUpc)) {
        bestScore = score;
        bestUpc = upc;
        bestV = v;
      }
    }
    if (bestV < 0) {
      return {
        bits: eHat,
        iters,
        weight: bitWeight(eHat),
        syndromeOk: false,
        executionStatus: "STALLED_NO_IMPROVEMENT",
      };
    }
    iters++;
    eHat[bestV] ^= 1;
    residual ^= code.colMasks[bestV];
  }

  const syndromeOk = residual === 0n;
  return {
    bits: eHat,
    iters,
    weight: bitWeight(eHat),
    syndromeOk,
    executionStatus: syndromeOk ? "OK" : "MAX_ITERATIONS",
  };
}

/* ---- Paired Decoder 2: Normalized Min-Sum Belief Propagation (Float64) ----
 * Tracks executionStatus independently of outputDisagrees (N03 pattern).
 */
export function decodeMinSumBp(code, targetSyndrome, options) {
  const { bpAlpha, llrScale, maxIter } = options;
  const n = code.n;
  const cols = code.cols;
  const sBits = new Uint8Array(n);
  for (let c = 0; c < n; c++) sBits[c] = Number((targetSyndrome >> BigInt(c)) & 1n);

  // Edge lists: map (c, v) -> edge index
  const edgeC = [];
  const edgeV = [];
  const edgesByC = Array.from({ length: n }, () => []);
  const edgesByV = Array.from({ length: cols }, () => []);
  for (let c = 0; c < n; c++) {
    const nbrs = code.rowNeighbors[c];
    for (let k = 0; k < nbrs.length; k++) {
      const v = nbrs[k];
      const ei = edgeC.length;
      edgeC.push(c);
      edgeV.push(v);
      edgesByC[c].push(ei);
      edgesByV[v].push(ei);
    }
  }

  const numEdges = edgeC.length;
  const qMsg = new Float64Array(numEdges);
  const rMsg = new Float64Array(numEdges);
  for (let e = 0; e < numEdges; e++) qMsg[e] = llrScale;

  const eHat = new Uint8Array(cols);
  let iters = 0;
  let nonFinite = false;
  let syndromeOk = (targetSyndrome === 0n);

  if (syndromeOk) {
    return {
      bits: eHat,
      iters: 0,
      weight: 0,
      syndromeOk: true,
      executionStatus: "OK",
    };
  }

  for (let iter = 1; iter <= maxIter; iter++) {
    iters = iter;
    // Check-to-variable update
    for (let c = 0; c < n; c++) {
      const es = edgesByC[c];
      const synSign = sBits[c] ? -1 : 1;
      for (let i = 0; i < es.length; i++) {
        let sign = synSign;
        let minMag = Number.POSITIVE_INFINITY;
        for (let j = 0; j < es.length; j++) {
          if (i === j) continue;
          const q = qMsg[es[j]];
          if (!Number.isFinite(q)) {
            nonFinite = true;
            break;
          }
          if (q < 0) sign = -sign;
          const mag = Math.abs(q);
          if (mag < minMag) minMag = mag;
        }
        if (nonFinite) break;
        const val = bpAlpha * sign * minMag;
        if (!Number.isFinite(val)) nonFinite = true;
        rMsg[es[i]] = val;
      }
      if (nonFinite) break;
    }
    if (nonFinite) break;

    // Variable-to-check update + posterior hard decision
    for (let v = 0; v < cols; v++) {
      const es = edgesByV[v];
      let total = llrScale;
      for (let i = 0; i < es.length; i++) total += rMsg[es[i]];
      if (!Number.isFinite(total)) {
        nonFinite = true;
        break;
      }
      eHat[v] = total < 0 ? 1 : 0;
      for (let i = 0; i < es.length; i++) {
        const q = total - rMsg[es[i]];
        qMsg[es[i]] = Math.max(-64, Math.min(64, q));
      }
    }
    if (nonFinite) break;

    if (computeSyndromeMask(code, eHat) === targetSyndrome) {
      syndromeOk = true;
      break;
    }
  }

  let executionStatus = "OK";
  if (nonFinite) executionStatus = "NONFINITE_LLR";
  else if (!syndromeOk) executionStatus = iters >= maxIter ? "MAX_ITERATIONS" : "SYNDROME_MISMATCH";

  return {
    bits: eHat,
    iters,
    weight: bitWeight(eHat),
    syndromeOk,
    executionStatus,
  };
}

/* N03 helper: classify BP execution status independently from output disagreement. */
export function classifyBpDiagnostics(bpRes, mlBestBits) {
  const outputDisagreesWithMl = !bitsEqual(bpRes.bits, mlBestBits);
  return {
    executionStatus: bpRes.executionStatus,
    outputDisagreesWithMl,
  };
}

/* ---- Default recipe, validation, workload estimation ---- */

export function buildDefaultExp11Recipe() {
  return {
    experimentSchemaVersion: 1,
    experimentId: EXP11_ID,
    backend: "cpu-exact",
    precision: "exact",
    seed: 12345,
    replicates: 4,
    sweep: [
      { name: "n", values: [13, 19] },
      { name: "errorWeight", values: [1, 2, 3] },
    ],
    parameters: {
      hWeight: 5,
      bpAlpha: 0.75,
      llrScale: 2,
      maxIter: 24,
    },
    budget: Object.assign({}, EXP11_DEFAULT_BUDGET),
  };
}

export function validateExp11Params(params, path, report) {
  let n = 0;
  if (params === undefined) return 0;
  if (params === null || typeof params !== "object" || Array.isArray(params)) {
    report(path, "NOT_OBJECT", "parameters must be a plain object");
    return 1;
  }
  if (params.hWeight !== undefined) {
    const hw = params.hWeight;
    if (Number.isSafeInteger(hw) && (hw % 2) === 0) {
      report(path + ".hWeight", "EVEN_H_WEIGHT", "hWeight must be an odd integer in [3, 7]");
      n++;
    }
  }
  for (const key of ["bpAlpha", "llrScale"]) {
    if (params[key] !== undefined) {
      const val = params[key];
      if (typeof val === "number" && Number.isFinite(val) && !isExactSixDecimalGrid(val)) {
        report(path + "." + key, "SUBRESOLUTION_PARAM",
          key + " must lie on the exact 6-decimal grid (step 1e-6)");
        n++;
      }
    }
  }
  return n;
}

export function validateExp11Sweep(sweep, path, report) {
  let n = 0;
  const fail = (p, code, msg) => { n++; report(p, code, msg); };
  if (!Array.isArray(sweep)) {
    fail(path, "NOT_ARRAY", "sweep must be an array");
    return n;
  }
  for (let i = 0; i < sweep.length; i++) {
    const ax = sweep[i];
    const ap = path + "[" + i + "]";
    if (!ax || typeof ax !== "object" || typeof ax.name !== "string") continue;
    if (ax.name !== "n" && ax.name !== "errorWeight") {
      fail(ap + ".name", "UNKNOWN_SWEEP_AXIS", "EXP-11-001 only accepts n and errorWeight sweep axes");
      continue;
    }
    if (!Array.isArray(ax.values)) continue;
    for (let j = 0; j < ax.values.length; j++) {
      const v = ax.values[j];
      const vp = ap + ".values[" + j + "]";
      if (ax.name === "n") {
        if (!Number.isSafeInteger(v) || v < EXP11_MIN_N || v > EXP11_MAX_N) {
          fail(vp, "INVALID_BLOCK_LENGTH", "n must be an integer in [" + EXP11_MIN_N + ", " + EXP11_MAX_N + "]");
        }
      } else if (ax.name === "errorWeight") {
        if (!Number.isSafeInteger(v) || v < EXP11_MIN_ERROR_WEIGHT || v > EXP11_MAX_ERROR_WEIGHT) {
          fail(vp, "INVALID_ERROR_WEIGHT",
            "errorWeight must be an integer in [" + EXP11_MIN_ERROR_WEIGHT + ", " + EXP11_MAX_ERROR_WEIGHT + "]");
        }
      }
    }
  }
  return n;
}

export function estimateExp11Workload(recipe) {
  const sweep = Array.isArray(recipe && recipe.sweep) ? recipe.sweep : [];
  let sweepPoints = 1;
  let maxN = 13;
  let maxW = 2;
  for (let i = 0; i < sweep.length; i++) {
    const ax = sweep[i];
    if (ax && Array.isArray(ax.values) && ax.values.length > 0) {
      sweepPoints *= ax.values.length;
      if (ax.name === "n") {
        for (const v of ax.values) if (typeof v === "number" && v > maxN) maxN = v;
      } else if (ax.name === "errorWeight") {
        for (const v of ax.values) if (typeof v === "number" && v > maxW) maxW = v;
      }
    }
  }
  const replicates = (recipe && Number.isSafeInteger(recipe.replicates) && recipe.replicates > 0)
    ? recipe.replicates : 1;
  const params = (recipe && recipe.parameters) || {};
  const maxIter = Number.isSafeInteger(params.maxIter) && params.maxIter > 0 ? params.maxIter : 24;
  const hWeight = Number.isSafeInteger(params.hWeight) && params.hWeight > 0 ? params.hWeight : 5;
  const samples = sweepPoints * replicates;
  // N10: cumulative sum_{k=0..w} C(2n, k) + Gallager and BP iterative decoder work.
  let mlCombos = 0;
  for (let k = 0; k <= maxW; k++) mlCombos += nChooseK(2 * maxN, k);
  const decoderWork = 2 * maxIter * maxN * (hWeight + 1);
  const estimatedBytes = samples * 1024;
  const estimatedWorkUnits = samples * (mlCombos + decoderWork);
  return { sweepPoints, replicates, samples, estimatedBytes, estimatedWorkUnits };
}

/* ---- Sample execution ---- */

export function executeExp11Sample(ctx) {
  const { recipe, point, replicateIndex, sampleIndex, replicates, sampleSeed } = ctx;
  const prng = createPrng(sampleSeed);
  const n = point.values.n !== undefined ? point.values.n : 13;
  const errorWeight = point.values.errorWeight !== undefined ? point.values.errorWeight : 2;
  const params = (recipe && recipe.parameters) || {};
  const hWeight = params.hWeight !== undefined ? params.hWeight : 5;
  const bpAlpha = params.bpAlpha !== undefined ? params.bpAlpha : 0.75;
  const llrScale = params.llrScale !== undefined ? params.llrScale : 2;
  const maxIter = params.maxIter !== undefined ? params.maxIter : 24;

  const taps = generateSparseTaps(n, hWeight, prng);
  const code = buildQcCodeExact(n, taps);
  const planted = samplePlantedError(code.cols, errorWeight, prng);
  const sMask = computeSyndromeMask(code, planted);
  const syndromeExact = verifySyndromeRowByRow(code, planted, sMask);
  const syndromeWeight = popcountBig(sMask);

  // Independent exact bounded-weight ML oracle + B30 systematic-split optimality/tie verification
  const ml = decodeBoundedMlOracle(code, sMask, errorWeight);
  const mlMitm = verifyMlOptimalityMitm(code, sMask, errorWeight, ml);
  const mlOracleValid = ml.found &&
    ml.minWeightFound <= errorWeight &&
    ml.mlTieCount >= 1 &&
    mlMitm.ok &&
    computeSyndromeMask(code, ml.bestBits) === sMask &&
    bitWeight(ml.bestBits) === ml.minWeightFound;
  const plantedIsMlOptimal = (errorWeight === ml.minWeightFound);
  const mlPlantedFail = !bitsEqual(ml.bestBits, planted);
  const mlMlFail = !mlOracleValid;

  // Paired iterative decoders
  const gal = decodeGallagerExact(code, sMask, maxIter);
  const gallagerSyndromeFail = !gal.syndromeOk;
  const gallagerPlantedFail = !bitsEqual(gal.bits, planted);
  const gallagerMlFail = gallagerSyndromeFail || (gal.weight > ml.minWeightFound);
  const gallagerOutputDisagreesWithMl = !bitsEqual(gal.bits, ml.bestBits);

  const bp = decodeMinSumBp(code, sMask, { bpAlpha, llrScale, maxIter });
  const bpSyndromeFail = !bp.syndromeOk;
  const bpPlantedFail = !bitsEqual(bp.bits, planted);
  const bpMlFail = bpSyndromeFail || (bp.weight > ml.minWeightFound);
  const bpDiag = classifyBpDiagnostics(bp, ml.bestBits);

  // Exact optimality bound: any syndrome-valid output of weight <= errorWeight must have weight >= minWeightFound
  const galBoundOk = gallagerSyndromeFail || gal.weight >= ml.minWeightFound;
  const bpBoundOk = bpSyndromeFail || bp.weight >= ml.minWeightFound;
  const decodersBoundedByMlWeight = galBoundOk && bpBoundOk;

  return {
    sampleIndex,
    sweepIndex: point.sweepIndex,
    sweepIndexTuple: point.indexTuple.slice(),
    replicateIndex,
    replicates,
    seed: sampleSeed,
    n,
    hWeight,
    errorWeight,
    bpAlpha,
    llrScale,
    maxIter,
    syndromeWeight,
    syndromeExact,
    circulantDegreesExact: code.circulantDegreesExact,
    minWeightFound: ml.minWeightFound,
    mlTieCount: ml.mlTieCount,
    mlUnique: ml.mlUnique,
    plantedIsMlOptimal,
    mlOracleValid,
    mlNodesVisited: ml.nodesVisited,
    mlPlantedFail,
    mlMlFail,
    gallagerIters: gal.iters,
    gallagerWeight: gal.weight,
    gallagerSyndromeFail,
    gallagerPlantedFail,
    gallagerMlFail,
    gallagerExecutionStatus: gal.executionStatus,
    gallagerOutputDisagreesWithMl,
    bpIters: bp.iters,
    bpWeight: bp.weight,
    bpSyndromeFail,
    bpPlantedFail,
    bpMlFail,
    bpExecutionStatus: bpDiag.executionStatus,
    bpOutputDisagreesWithMl: bpDiag.outputDisagreesWithMl,
    decodersBoundedByMlWeight,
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

function statusCounts(rows, field, codes) {
  const out = {};
  for (const c of codes) out[c] = 0;
  for (let i = 0; i < rows.length; i++) {
    const v = rows[i][field];
    out[v] = (out[v] || 0) + 1;
  }
  return out;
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
    pairedFailureRateDiff: n > 0 ? (n10 - n01) / n : 0,
  };
}

export function summarizeExp11(samples, _recipe) {
  const groups = new Map();
  const nSet = new Set();
  const wSet = new Set();

  let allSyndromesExact = true;
  let allCirculantDegreesExact = true;
  let allMlOracleOptimal = true;
  let allMlZeroMlFail = true;
  let allDecodersBoundedByMlWeight = true;

  let galPlantedFail = 0;
  let galMlFail = 0;
  let galSynFail = 0;
  let bpPlantedFail = 0;
  let bpMlFail = 0;
  let bpSynFail = 0;
  let mlPlantedFail = 0;
  let mlMlFail = 0;
  let mlTieSamples = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    nSet.add(s.n);
    wSet.add(s.errorWeight);

    if (!s.syndromeExact) allSyndromesExact = false;
    if (!s.circulantDegreesExact) allCirculantDegreesExact = false;
    if (!s.mlOracleValid) allMlOracleOptimal = false;
    if (s.mlMlFail) allMlZeroMlFail = false;
    if (!s.decodersBoundedByMlWeight) allDecodersBoundedByMlWeight = false;

    if (s.gallagerPlantedFail) galPlantedFail++;
    if (s.gallagerMlFail) galMlFail++;
    if (s.gallagerSyndromeFail) galSynFail++;
    if (s.bpPlantedFail) bpPlantedFail++;
    if (s.bpMlFail) bpMlFail++;
    if (s.bpSyndromeFail) bpSynFail++;
    if (s.mlPlantedFail) mlPlantedFail++;
    if (s.mlMlFail) mlMlFail++;
    if (!s.mlUnique) mlTieSamples++;

    const key = "n=" + s.n + "|hW=" + s.hWeight + "|w=" + s.errorWeight
      + "|alpha=" + s.bpAlpha + "|llr=" + s.llrScale + "|iter=" + s.maxIter;
    let bucket = groups.get(key);
    if (!bucket) {
      bucket = {
        key,
        n: s.n,
        hWeight: s.hWeight,
        errorWeight: s.errorWeight,
        bpAlpha: s.bpAlpha,
        llrScale: s.llrScale,
        maxIter: s.maxIter,
        rows: [],
      };
      groups.set(key, bucket);
    }
    bucket.rows.push(s);
  }

  const ordered = Array.from(groups.values()).sort((a, b) => {
    if (a.n !== b.n) return a.n - b.n;
    if (a.hWeight !== b.hWeight) return a.hWeight - b.hWeight;
    if (a.errorWeight !== b.errorWeight) return a.errorWeight - b.errorWeight;
    if (a.bpAlpha !== b.bpAlpha) return a.bpAlpha - b.bpAlpha;
    if (a.llrScale !== b.llrScale) return a.llrScale - b.llrScale;
    return a.maxIter - b.maxIter;
  });

  const stratified = ordered.map((g) => {
    const rows = g.rows;
    return {
      key: g.key,
      blockLength: g.n,
      hWeight: g.hWeight,
      errorWeight: g.errorWeight,
      bpAlpha: g.bpAlpha,
      llrScale: g.llrScale,
      maxIter: g.maxIter,
      n: rows.length,
      decoders: {
        gallager: {
          plantedFail: rateWilsonBlock(rows, "gallagerPlantedFail"),
          mlFail: rateWilsonBlock(rows, "gallagerMlFail"),
          syndromeFail: rateWilsonBlock(rows, "gallagerSyndromeFail"),
          iters: distBlock(rows.map((r) => r.gallagerIters)),
          executionStatusCounts: statusCounts(rows, "gallagerExecutionStatus", EXP11_GALLAGER_EXECUTION_STATUS_CODES),
        },
        minSumBp: {
          plantedFail: rateWilsonBlock(rows, "bpPlantedFail"),
          mlFail: rateWilsonBlock(rows, "bpMlFail"),
          syndromeFail: rateWilsonBlock(rows, "bpSyndromeFail"),
          iters: distBlock(rows.map((r) => r.bpIters)),
          executionStatusCounts: statusCounts(rows, "bpExecutionStatus", EXP11_BP_EXECUTION_STATUS_CODES),
        },
        exactMl: {
          plantedFail: rateWilsonBlock(rows, "mlPlantedFail"),
          mlFail: rateWilsonBlock(rows, "mlMlFail"),
        },
      },
      pairedDiscordance: {
        mlFail: {
          gallagerVsBp: pairedDiscordanceBlock(rows, "gallagerMlFail", "bpMlFail"),
          gallagerVsMl: pairedDiscordanceBlock(rows, "gallagerMlFail", "mlMlFail"),
          bpVsMl: pairedDiscordanceBlock(rows, "bpMlFail", "mlMlFail"),
        },
        plantedFail: {
          gallagerVsBp: pairedDiscordanceBlock(rows, "gallagerPlantedFail", "bpPlantedFail"),
          gallagerVsMl: pairedDiscordanceBlock(rows, "gallagerPlantedFail", "mlPlantedFail"),
          bpVsMl: pairedDiscordanceBlock(rows, "bpPlantedFail", "mlPlantedFail"),
        },
      },
    };
  });

  return {
    count: samples.length,
    blockLengths: Array.from(nSet).sort((a, b) => a - b),
    errorWeights: Array.from(wSet).sort((a, b) => a - b),
    cellCount: stratified.length,
    stratified,
    pooledDescriptive: {
      note: "Descriptive pooled counts across heterogeneous (n, hWeight, errorWeight) cells; use stratified[].decoders.* wilson95 for per-cell inference.",
      decoders: {
        gallager: { plantedFailCount: galPlantedFail, mlFailCount: galMlFail, syndromeFailCount: galSynFail },
        minSumBp: { plantedFailCount: bpPlantedFail, mlFailCount: bpMlFail, syndromeFailCount: bpSynFail },
        exactMl: { plantedFailCount: mlPlantedFail, mlFailCount: mlMlFail },
      },
      mlTieSampleCount: mlTieSamples,
      gallagerExecutionStatusCounts: statusCounts(samples, "gallagerExecutionStatus", EXP11_GALLAGER_EXECUTION_STATUS_CODES),
      bpExecutionStatusCounts: statusCounts(samples, "bpExecutionStatus", EXP11_BP_EXECUTION_STATUS_CODES),
    },
    invariants: {
      allSyndromesExact,
      allCirculantDegreesExact,
      allMlOracleOptimal,
      allMlZeroMlFail,
      allDecodersBoundedByMlWeight,
    },
  };
}

export function evaluateExp11Status(summary) {
  if (!summary || summary.count === 0) {
    return { status: "INCOMPLETE", errors: ["EXP-11-001 computed zero samples"], warnings: [] };
  }
  const inv = summary.invariants;
  if (
    !inv ||
    !inv.allSyndromesExact ||
    !inv.allCirculantDegreesExact ||
    !inv.allMlOracleOptimal ||
    !inv.allMlZeroMlFail ||
    !inv.allDecodersBoundedByMlWeight
  ) {
    return { status: "FAIL", errors: ["EXP-11-001 mandatory HQC syndrome invariants failed"], warnings: [] };
  }
  return { status: "PASS", errors: [], warnings: [] };
}

/* ---- Strict schema/integrity verifiers ---- */

function isPlainObj(v) {
  if (v === null || typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

export function verifyExp11Sample(s, ctx, reportError) {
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
  if (!EXP11_GALLAGER_EXECUTION_STATUS_CODES.includes(s.gallagerExecutionStatus)) {
    reportError(sp + ".gallagerExecutionStatus", "INVALID_STATUS_CODE", "unknown gallagerExecutionStatus");
  }
  if (!EXP11_BP_EXECUTION_STATUS_CODES.includes(s.bpExecutionStatus)) {
    reportError(sp + ".bpExecutionStatus", "INVALID_STATUS_CODE", "unknown bpExecutionStatus");
  }
  if (ctx && ctx.identityValid && ctx.recipe && ctx.expectedSweepValues && ctx.expectedSeed) {
    const expected = executeExp11Sample({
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
          "EXP-11-001 sample field " + k + " differs from deterministic recomputation");
      }
    }
  }
}

export function verifyExp11Summary(r, _ctx, reportError) {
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
  const recomputed = summarizeExp11(results, r.recipe);
  if (JSON.stringify(s) !== JSON.stringify(recomputed)) {
    reportError("$.summary", "SUMMARY_INCONSISTENT", "EXP-11-001 summary does not match recomputed samples");
  }
  const expectedEval = evaluateExp11Status(recomputed);
  if (r.status === "PASS" && expectedEval.status !== "PASS") {
    reportError("$.status", "STATUS_MISMATCH", "EXP-11-001 reports PASS while invariants evaluate to " + expectedEval.status);
  }
}
