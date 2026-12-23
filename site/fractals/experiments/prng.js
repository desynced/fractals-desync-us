/* Portable deterministic PRNG for research experiments.
 * SplitMix64 expands the seed and derives domain-separated sample seeds;
 * the output generator is PCG-XSH-RR 32 (PCG32). All 64-bit arithmetic uses
 * BigInt masked to 64 bits, all 32-bit output uses Uint32 semantics, so the
 * stream is bit-identical in Node and every browser with BigInt support.
 * Pure ES module. Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { sha256Hex } from "./provenance.js";

export const PRNG_VERSION = "splitmix64-pcg32-v1";

const MASK64 = (1n << 64n) - 1n;
const SPLITMIX_GAMMA = 0x9e3779b97f4a7c15n;
const PCG_MULT = 6364136223846793005n;
const TWO32 = 4294967296;

function toUint64(v, label) {
  if (typeof v === "bigint") return v & MASK64;
  if (typeof v === "number") {
    if (!Number.isSafeInteger(v) || v < 0) {
      throw new RangeError(label + " must be a non-negative safe integer, bigint, or hex string");
    }
    return BigInt(v);
  }
  if (typeof v === "string" && /^(0x)?[0-9a-fA-F]{1,16}$/.test(v)) {
    return BigInt(v.startsWith("0x") ? v : "0x" + v) & MASK64;
  }
  throw new TypeError(label + " must be a non-negative safe integer, bigint, or up to 16 hex chars");
}

function splitmix64Next(state) {
  const s = (state + SPLITMIX_GAMMA) & MASK64;
  let z = s;
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK64;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK64;
  z = z ^ (z >> 31n);
  return { state: s, value: z };
}

function rot32(x, r) {
  r &= 31;
  if (r === 0) return x >>> 0;
  return ((x >>> r) | (x << (32 - r))) >>> 0;
}

/* Creates a PCG32 generator. seed and stream may be numbers, bigints, or hex.
 * Returns { nextUint32, nextFloat, nextInt, state } where state() exposes the
 * internal 64-bit state as a 16-char hex string for reproducibility records.
 */
export function createPrng(seed, stream) {
  const seed64 = toUint64(seed == null ? 0 : seed, "seed");
  const stream64 = toUint64(stream == null ? 1 : stream, "stream");
  const inc = ((stream64 << 1n) | 1n) & MASK64;
  let state = 0n;
  const step = () => {
    const old = state;
    state = (old * PCG_MULT + inc) & MASK64;
    return old;
  };
  const output = (old) => {
    const xorshifted = Number(((old >> 18n) ^ old) >> 27n & 0xffffffffn) >>> 0;
    const rot = Number(old >> 59n);
    return rot32(xorshifted, rot);
  };
  step();
  state = (state + seed64) & MASK64;
  step();

  function nextUint32() {
    return output(step());
  }

  function nextFloat() {
    return nextUint32() / TWO32;
  }

  /* Unbiased integer in [0, bound) by rejection sampling. */
  function nextInt(bound) {
    if (!Number.isSafeInteger(bound) || bound < 1 || bound > TWO32) {
      throw new RangeError("bound must be an integer in [1, 2^32]");
    }
    if (bound === TWO32) return nextUint32();
    const threshold = TWO32 % bound;
    for (;;) {
      const r = nextUint32();
      if (r >= threshold) return r % bound;
    }
  }

  function stateHex() {
    return state.toString(16).padStart(16, "0");
  }

  return { nextUint32, nextFloat, nextInt, state: stateHex };
}

function normalizeSweepTuple(sweepIndexTuple) {
  if (sweepIndexTuple == null) return [];
  const arr = Array.isArray(sweepIndexTuple) ? sweepIndexTuple : [sweepIndexTuple];
  return arr.map((v, i) => {
    if (!Number.isSafeInteger(v) || v < 0) {
      throw new RangeError("sweepIndexTuple[" + i + "] must be a non-negative safe integer");
    }
    return v;
  });
}

/* Domain-separated per-sample seed. Depends only on (recipeHash, sweep index
 * tuple, replicate index), never on evaluation order or worker assignment.
 * Returns a 16-char lowercase hex string (64-bit seed).
 */
export function deriveSampleSeed(recipeHash, sweepIndexTuple, replicateIndex) {
  if (typeof recipeHash !== "string" || !/^[0-9a-f]{8,128}$/.test(recipeHash)) {
    throw new TypeError("recipeHash must be a lowercase hex string");
  }
  const tuple = normalizeSweepTuple(sweepIndexTuple);
  const rep = replicateIndex == null ? 0 : replicateIndex;
  if (!Number.isSafeInteger(rep) || rep < 0) {
    throw new RangeError("replicateIndex must be a non-negative safe integer");
  }
  const msg =
    "fractals-exp-sample-v1|recipe=" + recipeHash +
    "|sweep=" + tuple.join(",") +
    "|rep=" + rep;
  const digest = sha256Hex(msg);
  // Mix the first 64 digest bits through SplitMix64 to decorrelate neighbours.
  const mixed = splitmix64Next(BigInt("0x" + digest.slice(0, 16))).value;
  return mixed.toString(16).padStart(16, "0");
}
