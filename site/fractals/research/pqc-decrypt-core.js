/* v2.5.0 Interactive PQC Decryption Workbench: pure deterministic math core.
 * Browser + Node ES module. Zero DOM, zero Math.random(), deterministic mulberry32.
 * Reduced-parameter toy models only (n=4, q=3329 LWE; binary BCH [15, 7]).
 * Never a break of spec-compliant NIST PQC. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */
import { canonicalJson } from "./custom-runner-core.js";
import { sha256Hex } from "../experiments/provenance.js";

export const DECRYPT_CORE_VERSION = "1.0.0";
export const MAX_CHALLENGE_BYTES = 4096;
export const MAX_PLAINTEXT_CHARS = 8;
export const DEFAULT_PLAINTEXT = "PQC!";
export const Q = 3329;
export const LWE_N = 4;
export const HALF_Q = Math.floor((Q + 1) / 2);
export const QUARTER_Q = Math.floor(Q / 4);
export const ORACLE_FLIP_XR = 833;
export const HQC_N = 15;
export const HQC_K = 7;
export const HQC_T = 2;
export const TOY_GUARDRAIL = "Reduced-parameter toy model; never a break of spec-compliant NIST PQC.";

export const MODE_A = Object.freeze(["lwe-honest", "hqc-honest"]);
export const MODE_B = Object.freeze(["lwe-zero-noise", "lwe-oracle-leak", "hqc-timing-oracle"]);
export const ALL_MODES = Object.freeze(MODE_A.concat(MODE_B));

/* Curated 32-word plain-ASCII PQC/engineering wordlist (4-8 chars each). */
export const WORDLIST = Object.freeze([
  "LATTICE", "SYNDROME", "VORONOI", "TRAPDOOR", "BARRETT", "ORACLE", "NOISE", "QUOTIENT",
  "MODULUS", "VECTOR", "MATRIX", "PIVOT", "KERNEL", "CIPHER", "DECODER", "PARITY",
  "HAMMING", "GALOIS", "PRIME", "MODULAR", "BASIS", "SECRET", "PUBLIC", "ENTROPY",
  "NONCE", "DIGEST", "MARGIN", "CLIFF", "REJECT", "ACCEPT", "TIMING", "PROBE",
]);

export function mulberry32(seed) {
  let t = seed >>> 0;
  return function () {
    t = (t + 0x6D2B79F5) >>> 0;
    let r = t;
    r = Math.imul(r ^ (r >>> 15), r | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function modQ(x) {
  return ((x % Q) + Q) % Q;
}

export function centered(x) {
  const r = modQ(x);
  return r > Math.floor(Q / 2) ? r - Q : r;
}

export function compress1(x) {
  const xr = ((x % Q) + Q) % Q;
  return Math.floor((2 * xr + Math.floor(Q / 2)) / Q) % 2;
}

export function isModeB(mode) {
  return MODE_B.indexOf(mode) >= 0;
}

export function normalizeSeed(seed) {
  const n = typeof seed === "string" && seed.trim() !== "" ? Number(seed) : seed;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 0xFFFFFFFF) {
    throw new RangeError("seed: must be an integer from 0 to 4294967295");
  }
  return n >>> 0;
}

export function validatePlaintext(text) {
  if (typeof text !== "string") return { ok: false, error: "plaintext: must be a string" };
  if (text.length < 1 || text.length > MAX_PLAINTEXT_CHARS) {
    return { ok: false, error: "plaintext: must be 1 to " + MAX_PLAINTEXT_CHARS + " characters" };
  }
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 0x20 || c > 0x7E) return { ok: false, error: "plaintext: printable ASCII 0x20..0x7E only" };
  }
  return { ok: true, error: null };
}

function requirePlaintext(text) {
  const t = text == null || text === "" ? DEFAULT_PLAINTEXT : text;
  const v = validatePlaintext(t);
  if (!v.ok) throw new RangeError(v.error);
  return t;
}

/* 8-bit MSB-first per ASCII character (LWE). */
export function asciiToBits(str, width) {
  const w = width === 7 ? 7 : 8;
  const bits = [];
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    for (let b = w - 1; b >= 0; b--) bits.push((c >> b) & 1);
  }
  return bits;
}

export function bitsToAscii(bits, width) {
  const w = width === 7 ? 7 : 8;
  let out = "";
  for (let i = 0; i + w <= bits.length; i += w) {
    let c = 0;
    for (let b = 0; b < w; b++) c = (c << 1) | (bits[i + b] & 1);
    out += String.fromCharCode(c);
  }
  return out;
}

export function wordlistWordForSeed(seed) {
  const rnd = mulberry32((normalizeSeed(seed) ^ 0x5bd1e995) >>> 0);
  return WORDLIST[Math.floor(rnd() * WORDLIST.length) % WORDLIST.length];
}

function randInt(rnd, lo, hi) {
  return lo + Math.floor(rnd() * (hi - lo + 1));
}

function dot(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

function matVec(M, v) {
  return M.map((row) => dot(row, v));
}

function transpose(M) {
  const rows = M.length;
  const cols = M[0].length;
  const T = [];
  for (let j = 0; j < cols; j++) {
    const row = [];
    for (let i = 0; i < rows; i++) row.push(M[i][j]);
    T.push(row);
  }
  return T;
}

function modInv(a) {
  let t = 0, newT = 1;
  let r = Q, newR = modQ(a);
  while (newR !== 0) {
    const qq = Math.floor(r / newR);
    [t, newT] = [newT, t - qq * newT];
    [r, newR] = [newR, r - qq * newR];
  }
  if (r !== 1) return null;
  return modQ(t);
}

/* ---------------- modular Gaussian elimination ---------------- */

export function determinantModQ(A) {
  const M = A.map((row) => row.map(modQ));
  const n = M.length;
  let det = 1;
  for (let col = 0; col < n; col++) {
    let piv = -1;
    for (let r = col; r < n; r++) if (M[r][col] !== 0) { piv = r; break; }
    if (piv < 0) return 0;
    if (piv !== col) { [M[piv], M[col]] = [M[col], M[piv]]; det = modQ(-det); }
    det = modQ(det * M[col][col]);
    const inv = modInv(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const f = modQ(M[r][col] * inv);
      for (let c = col; c < n; c++) M[r][c] = modQ(M[r][c] - f * M[col][c]);
    }
  }
  return det;
}

export function isInvertibleModQ(A) {
  return determinantModQ(A) !== 0;
}

/* One pivot step of Gauss-Jordan elimination mod 3329 on an augmented matrix
 * [A | b] (n rows, n+1 columns). Returns a NEW matrix plus a plain-ASCII log. */
export function gaussStepModQ(matrix, col) {
  const M = matrix.map((row) => row.map(modQ));
  const n = M.length;
  const log = [];
  if (!Number.isInteger(col) || col < 0 || col >= n) throw new RangeError("gaussStepModQ: column out of range");
  let piv = -1;
  for (let r = col; r < n; r++) if (M[r][col] !== 0) { piv = r; break; }
  if (piv < 0) return { matrix: M, col, singular: true, log: ["column " + col + ": no nonzero pivot, matrix is singular"] };
  if (piv !== col) {
    [M[piv], M[col]] = [M[col], M[piv]];
    log.push("swap row " + (col + 1) + " with row " + (piv + 1));
  }
  const p = M[col][col];
  if (p !== 1) {
    const inv = modInv(p);
    for (let c = 0; c < M[col].length; c++) M[col][c] = modQ(M[col][c] * inv);
    log.push("scale row " + (col + 1) + " by " + inv + " (inverse of pivot " + p + " mod 3329)");
  } else {
    log.push("pivot in row " + (col + 1) + " is already 1");
  }
  for (let r = 0; r < n; r++) {
    if (r === col) continue;
    const f = M[r][col];
    if (f === 0) continue;
    for (let c = 0; c < M[r].length; c++) M[r][c] = modQ(M[r][c] - f * M[col][c]);
    log.push("row " + (r + 1) + " = row " + (r + 1) + " - " + f + " * row " + (col + 1));
  }
  return { matrix: M, col, singular: false, pivotRow: piv, log };
}

export function solveLinearModQ(A, b) {
  let M = A.map((row, i) => row.map(modQ).concat([modQ(b[i])]));
  for (let col = 0; col < A.length; col++) {
    const step = gaussStepModQ(M, col);
    if (step.singular) return null;
    M = step.matrix;
  }
  return M.map((row) => row[A.length]);
}

/* ---------------- Mode A1: honest toy ML-KEM / LWE ---------------- */

function sampleLweKey(rnd, zeroNoise) {
  let A;
  for (let tries = 0; tries < 1000; tries++) {
    A = [];
    for (let i = 0; i < LWE_N; i++) {
      const row = [];
      for (let j = 0; j < LWE_N; j++) row.push(randInt(rnd, 0, Q - 1));
      A.push(row);
    }
    if (!zeroNoise || isInvertibleModQ(A)) break;
  }
  const s = [];
  const ePk = [];
  for (let i = 0; i < LWE_N; i++) s.push(randInt(rnd, -2, 2));
  for (let i = 0; i < LWE_N; i++) ePk.push(zeroNoise ? 0 : randInt(rnd, -2, 2));
  const As = matVec(A, s);
  const b = As.map((x, i) => modQ(x + ePk[i]));
  return { A, s, ePk, b };
}

function encryptLweBit(key, rnd, m, rRange, noiseScale) {
  const r = [];
  for (let i = 0; i < LWE_N; i++) r.push(randInt(rnd, rRange[0], rRange[1]));
  const e1 = [];
  for (let i = 0; i < LWE_N; i++) e1.push(noiseScale === 0 ? 0 : randInt(rnd, -2, 2) * noiseScale);
  const e2 = noiseScale === 0 ? 0 : randInt(rnd, -2, 2) * noiseScale;
  const ATr = matVec(transpose(key.A), r);
  const u = ATr.map((x, i) => modQ(x + e1[i]));
  const v = modQ(dot(key.b, r) + e2 + HALF_Q * m);
  return { r, e1, e2, u, v, m };
}

export function generateLweHonest({ seed = 7, plaintext = DEFAULT_PLAINTEXT, noiseScale = 1, foCheck = true } = {}) {
  const sd = normalizeSeed(seed);
  const text = requirePlaintext(plaintext);
  const scale = Number.isInteger(noiseScale) && noiseScale >= 0 && noiseScale <= 64 ? noiseScale : 1;
  const rnd = mulberry32(sd);
  const key = sampleLweKey(rnd, false);
  const bits = asciiToBits(text, 8);
  const blocks = bits.map((m) => encryptLweBit(key, rnd, m, [-1, 1], scale));
  return {
    mode: "lwe-honest",
    seed: sd,
    plaintext: text,
    noiseScale: scale,
    foCheck: !!foCheck,
    A: key.A,
    s: key.s,
    ePk: key.ePk,
    b: key.b,
    bits,
    blocks,
  };
}

function circularDistanceToZero(w) {
  const xr = modQ(w);
  return Math.min(xr, Q - xr);
}

export function decryptLweStep({ state, bitIndex, injectedNoise = 0, threshold = QUARTER_Q, tamperDelta = 0, foCheck = true }) {
  const blk = state.blocks[bitIndex];
  if (!blk) throw new RangeError("decryptLweStep: bitIndex out of range");
  const inj = Number.isFinite(injectedNoise) ? Math.trunc(injectedNoise) : 0;
  const tamper = Number.isFinite(tamperDelta) ? Math.trunc(tamperDelta) : 0;
  const thr = Number.isFinite(threshold) ? Math.trunc(threshold) : QUARTER_Q;
  const inner = modQ(dot(state.s, blk.u));
  const w = modQ(blk.v + tamper + inj - inner);
  let mHat;
  if (thr === QUARTER_Q) mHat = compress1(w);
  else mHat = circularDistanceToZero(w) <= thr ? 0 : 1;
  const noiseTotal = centered(w - HALF_Q * blk.m);
  const marginToCliff = QUARTER_Q - Math.abs(noiseTotal);
  let foAccepted = null;
  let foStatus = "skipped";
  let implicitRejectTag = null;
  let reencrypted = null;
  if (foCheck) {
    const u2 = blk.u.slice();
    const v2 = modQ(dot(state.b, blk.r) + blk.e2 + HALF_Q * mHat);
    reencrypted = { u: u2, v: v2 };
    const same = v2 === modQ(blk.v + tamper) && u2.every((x, i) => x === blk.u[i]);
    if (tamper !== 0) {
      foAccepted = false;
      foStatus = "implicit-reject";
      implicitRejectTag = sha256Hex("implicit-reject|" + state.seed + "|" + bitIndex + "|" + tamper).slice(0, 16);
    } else {
      foAccepted = same && mHat === blk.m;
      foStatus = foAccepted ? "accept" : "reject";
    }
  }
  return {
    bitIndex,
    m: blk.m,
    u: blk.u.slice(),
    v: blk.v,
    inner,
    w,
    mHat,
    correct: mHat === blk.m,
    noiseTotal,
    marginToCliff,
    threshold: thr,
    injectedNoise: inj,
    tamperDelta: tamper,
    foAccepted,
    foStatus,
    implicitRejectTag,
    reencrypted,
  };
}

export function decryptLweAll(state, opts = {}) {
  const steps = [];
  const bits = [];
  let foAll = true;
  let rejected = false;
  for (let i = 0; i < state.blocks.length; i++) {
    const st = decryptLweStep(Object.assign({ state, bitIndex: i, foCheck: state.foCheck !== false }, opts));
    steps.push(st);
    bits.push(st.mHat);
    if (st.foAccepted === false) foAll = false;
    if (st.foStatus === "implicit-reject") rejected = true;
  }
  const recoveredText = bitsToAscii(bits, 8);
  const bitErrors = bits.filter((b, i) => b !== state.bits[i]).length;
  return {
    steps,
    bits,
    recoveredText,
    bitErrors,
    exactMatch: bitErrors === 0 && recoveredText === state.plaintext,
    foAccepted: state.foCheck === false && opts.foCheck !== true ? null : foAll,
    implicitReject: rejected,
  };
}

/* ---------------- Mode A2 / Challenge 3: binary BCH [15, 7] ---------------- */

const BCH_G = [1, 0, 0, 0, 1, 0, 1, 1, 1]; // g(x) = x^8 + x^7 + x^6 + x^4 + 1

function polyModG(a) {
  const r = a.slice();
  const dg = BCH_G.length - 1;
  for (let i = r.length - 1; i >= dg; i--) {
    if (r[i]) for (let j = 0; j <= dg; j++) r[i - dg + j] ^= BCH_G[j];
  }
  return r.slice(0, dg);
}

function buildBch() {
  const G = [];
  for (let k = 0; k < HQC_K; k++) {
    const m = new Array(HQC_N).fill(0);
    m[8 + k] = 1;
    const p = polyModG(m);
    const row = p.slice(0, 8);
    for (let i = 0; i < HQC_K; i++) row.push(i === k ? 1 : 0);
    G.push(row);
  }
  const H = [];
  for (let i = 0; i < 8; i++) {
    const row = new Array(HQC_N).fill(0);
    row[i] = 1;
    for (let k = 0; k < HQC_K; k++) row[8 + k] = G[k][i];
    H.push(row);
  }
  return { G, H };
}

const BCH = buildBch();
export const HQC_G = Object.freeze(BCH.G.map((r) => Object.freeze(r.slice())));
export const HQC_H = Object.freeze(BCH.H.map((r) => Object.freeze(r.slice())));
export const BCH_GENERATOR = "g(x) = x^8 + x^7 + x^6 + x^4 + 1";

export function gf2Syndrome(H, vec) {
  return H.map((row) => {
    let s = 0;
    for (let i = 0; i < row.length; i++) s ^= (row[i] & 1) & (vec[i] & 1);
    return s;
  });
}

function syndromeKey(s) {
  return s.join("");
}

const SYNDROME_TABLE = (() => {
  const table = new Map();
  const zero = new Array(HQC_N).fill(0);
  table.set(syndromeKey(gf2Syndrome(HQC_H, zero)), zero);
  for (let i = 0; i < HQC_N; i++) {
    const e = new Array(HQC_N).fill(0);
    e[i] = 1;
    table.set(syndromeKey(gf2Syndrome(HQC_H, e)), e);
  }
  for (let i = 0; i < HQC_N; i++) {
    for (let j = i + 1; j < HQC_N; j++) {
      const e = new Array(HQC_N).fill(0);
      e[i] = 1;
      e[j] = 1;
      table.set(syndromeKey(gf2Syndrome(HQC_H, e)), e);
    }
  }
  return table;
})();

export function hqcEncode(charCode) {
  const m = [];
  for (let b = 6; b >= 0; b--) m.push((charCode >> b) & 1);
  const c = new Array(HQC_N).fill(0);
  for (let k = 0; k < HQC_K; k++) if (m[k]) for (let i = 0; i < HQC_N; i++) c[i] ^= HQC_G[k][i];
  return c;
}

/* Syndrome decode: returns corrected word, message char, and cliff flag. */
export function hqcDecode(vec) {
  const syndrome = gf2Syndrome(HQC_H, vec);
  const leader = SYNDROME_TABLE.get(syndromeKey(syndrome));
  const corrected = vec.map((x, i) => (leader ? x ^ leader[i] : x));
  let c = 0;
  for (let k = 0; k < HQC_K; k++) c = (c << 1) | corrected[8 + k];
  const correctedWeight = leader ? leader.reduce((a, b) => a + b, 0) : null;
  return {
    syndrome,
    syndromeWeight: syndrome.reduce((a, b) => a + b, 0),
    zeroSyndrome: syndrome.every((x) => x === 0),
    corrected,
    correctedErrors: correctedWeight,
    charCode: c,
    char: String.fromCharCode(c),
    beyondCorrection: !leader,
  };
}

function weightPositions(rnd, weight) {
  const idx = [];
  while (idx.length < weight) {
    const p = Math.floor(rnd() * HQC_N) % HQC_N;
    if (idx.indexOf(p) < 0) idx.push(p);
  }
  return idx.sort((a, b) => a - b);
}

function buildHqcBlocks(rnd, text, weight) {
  return Array.from(text).map((ch) => {
    const code = ch.charCodeAt(0);
    const c0 = hqcEncode(code);
    const errorPositions = weightPositions(rnd, weight);
    const e = new Array(HQC_N).fill(0);
    for (const p of errorPositions) e[p] = 1;
    const c = c0.map((x, i) => x ^ e[i]);
    return { char: ch, charCode: code, c0, e, errorPositions, c };
  });
}

export function generateHqcHonest({ seed = 7, plaintext = DEFAULT_PLAINTEXT, errorWeight = 2 } = {}) {
  const sd = normalizeSeed(seed);
  const text = requirePlaintext(plaintext);
  const w = Number.isInteger(errorWeight) && errorWeight >= 0 && errorWeight <= 3 ? errorWeight : 2;
  const rnd = mulberry32(sd);
  const blocks = buildHqcBlocks(rnd, text, w);
  return { mode: "hqc-honest", seed: sd, plaintext: text, errorWeight: w, G: HQC_G, H: HQC_H, blocks };
}

export function applyHqcFlips(charBlock, flippedIndices) {
  const flips = Array.isArray(flippedIndices) ? flippedIndices : [];
  const c = charBlock.c.slice();
  const applied = [];
  for (const f of flips) {
    if (!Number.isInteger(f) || f < 0 || f >= HQC_N) continue;
    c[f] ^= 1;
    applied.push(f);
  }
  const dec = hqcDecode(c);
  const remaining = c.map((x, i) => x ^ charBlock.c0[i]);
  const remainingWeight = remaining.reduce((a, b) => a + b, 0);
  const cliff = remainingWeight > HQC_T || dec.charCode !== charBlock.charCode;
  return {
    c,
    flippedIndices: applied,
    syndrome: dec.syndrome,
    syndromeWeight: dec.syndromeWeight,
    zeroSyndrome: dec.zeroSyndrome,
    decodedChar: dec.char,
    decodedCharCode: dec.charCode,
    remainingWeight,
    cliff,
    correct: dec.charCode === charBlock.charCode,
  };
}

/* ---------------- Mode B challenges ---------------- */

function encryptTargetBits(key, rnd, text, width, zeroNoise) {
  const bits = asciiToBits(text, width);
  const blocks = bits.map((m) => encryptLweBit(key, rnd, m, zeroNoise ? [0, 1] : [-1, 1], zeroNoise ? 0 : 1));
  return { bits, blocks };
}

export function generateLweZeroNoise({ seed = 7 } = {}) {
  const sd = normalizeSeed(seed);
  const target = wordlistWordForSeed(sd);
  const rnd = mulberry32(sd);
  const key = sampleLweKey(rnd, true);
  const enc = encryptTargetBits(key, rnd, target, 8, true);
  return {
    mode: "lwe-zero-noise",
    seed: sd,
    A: key.A,
    b: key.b,
    secret: key.s,
    target,
    bits: enc.bits,
    blocks: enc.blocks.map((blk) => ({ u: blk.u, v: blk.v, m: blk.m })),
    augmented: key.A.map((row, i) => row.concat([key.b[i]])),
  };
}

/* Decrypt a zero-noise (or recovered-key) LWE target with a candidate secret. */
export function decryptWithSecret(challenge, sCandidate) {
  const s = sCandidate.map((x) => modQ(Number(x) || 0));
  const bits = challenge.blocks.map((blk) => compress1(modQ(blk.v - dot(s, blk.u))));
  const text = bitsToAscii(bits, 8);
  return { bits, recoveredText: text, exactMatch: text === challenge.target };
}

export function generateLweOracleLeak({ seed = 7 } = {}) {
  const sd = normalizeSeed(seed);
  const target = wordlistWordForSeed(sd);
  const rnd = mulberry32(sd);
  const key = sampleLweKey(rnd, false);
  const enc = encryptTargetBits(key, rnd, target, 8, false);
  // Basis probes: u = e_k, v = 0, known m_probe = 0, so w = -s_k (e_tot = -s_k).
  const probes = [];
  for (let k = 0; k < LWE_N; k++) {
    const u = new Array(LWE_N).fill(0);
    u[k] = 1;
    probes.push({ k, u, v: 0, m: 0, eTot: key.s[k] === 0 ? 0 : -key.s[k] });
  }
  return {
    mode: "lwe-oracle-leak",
    seed: sd,
    A: key.A,
    b: key.b,
    secret: key.s,
    target,
    bits: enc.bits,
    blocks: enc.blocks.map((blk) => ({ u: blk.u, v: blk.v, m: blk.m })),
    probes,
  };
}

/* Decryption-failure oracle (FO check missing): ACCEPT when the decrypted bit
 * still equals the honest probe bit, REJECT when the added delta flips it. */
export function queryLweOracle(challenge, probeIndex, delta) {
  const p = challenge.probes[probeIndex];
  if (!p) throw new RangeError("queryLweOracle: probeIndex out of range");
  const d = Number.isFinite(delta) ? Math.trunc(delta) : 0;
  const w = modQ(p.v + d - dot(challenge.secret, p.u));
  const bit = compress1(w);
  return { probeIndex, delta: d, result: bit === p.m ? "ACCEPT" : "REJECT", flipped: bit !== p.m };
}

/* Smallest positive delta that triggers REJECT on a basis probe. */
export function binarySearchOracleBoundary(challenge, probeIndex, query) {
  const ask = query || ((d) => queryLweOracle(challenge, probeIndex, d).result);
  let lo = 0; // known ACCEPT (delta 0)
  let hi = ORACLE_FLIP_XR + 200; // known REJECT for |e_tot| <= 200
  let queries = 0;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    queries++;
    if (ask(mid) === "REJECT") hi = mid;
    else lo = mid;
  }
  const deltaPlus = hi;
  const eTot = ORACLE_FLIP_XR - deltaPlus === 0 ? 0 : ORACLE_FLIP_XR - deltaPlus;
  return { probeIndex, deltaPlus, eTot, recoveredSk: eTot === 0 ? 0 : -eTot, queries };
}

export function generateHqcTiming({ seed = 7 } = {}) {
  const sd = normalizeSeed(seed);
  const target = wordlistWordForSeed(sd);
  const rnd = mulberry32(sd);
  const blocks = buildHqcBlocks(rnd, target, HQC_T);
  return { mode: "hqc-timing-oracle", seed: sd, target, G: HQC_G, H: HQC_H, blocks };
}

/* Deterministic toy timing model: cycles = 40 + w_rem * 18, or 24 on early exit
 * when the syndrome is zero. */
export function queryHqcTimingOracle(challenge, charIndex, candidateFlips) {
  const blk = challenge.blocks[charIndex];
  if (!blk) throw new RangeError("queryHqcTimingOracle: charIndex out of range");
  const res = applyHqcFlips(blk, candidateFlips);
  const cycles = res.zeroSyndrome ? 24 : 40 + res.remainingWeight * 18;
  return {
    charIndex,
    flippedIndices: res.flippedIndices,
    cycles,
    earlyExit: res.zeroSyndrome,
    syndromeWeight: res.syndromeWeight,
    decodedChar: res.decodedChar,
    correct: res.correct,
  };
}

export function buildChallenge(mode, seed, plaintext) {
  if (mode === "lwe-honest") return generateLweHonest({ seed, plaintext });
  if (mode === "hqc-honest") return generateHqcHonest({ seed, plaintext });
  if (mode === "lwe-zero-noise") return generateLweZeroNoise({ seed });
  if (mode === "lwe-oracle-leak") return generateLweOracleLeak({ seed });
  if (mode === "hqc-timing-oracle") return generateHqcTiming({ seed });
  throw new RangeError("mode: unknown mode");
}

/* ---------------- shareable ?challenge= URLs ---------------- */

function bytesToBase64Url(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(text) {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return null;
  let b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  while (b64.length % 4 !== 0) b64 += "=";
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch (_) {
    return null;
  }
}

function isAscii(text) {
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) > 0x7E || text.charCodeAt(i) < 0x20) return false;
  return true;
}

/* Validates a challenge spec. Mode B carries only { mode, seed }. */
export function validateChallengeSpec(spec) {
  const errors = [];
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) return { ok: false, spec: null, errors: ["challenge: must be a JSON object"] };
  const mode = spec.mode;
  if (typeof mode !== "string" || ALL_MODES.indexOf(mode) < 0) errors.push("challenge: unknown mode");
  let seed = null;
  try { seed = normalizeSeed(spec.seed); } catch (_) { errors.push("challenge: seed must be an integer from 0 to 4294967295"); }
  const keys = Object.keys(spec);
  if (errors.length) return { ok: false, spec: null, errors };
  if (isModeB(mode)) {
    for (const k of keys) if (k !== "mode" && k !== "seed") errors.push("challenge: Mode B URLs carry only { mode, seed } (unexpected key " + k + ")");
    if (errors.length) return { ok: false, spec: null, errors };
    return { ok: true, spec: { mode, seed }, errors: [] };
  }
  for (const k of keys) if (k !== "mode" && k !== "seed" && k !== "plaintext") errors.push("challenge: unexpected key " + k);
  const plaintext = spec.plaintext == null ? DEFAULT_PLAINTEXT : spec.plaintext;
  const pv = validatePlaintext(plaintext);
  if (!pv.ok) errors.push(pv.error);
  if (errors.length) return { ok: false, spec: null, errors };
  return { ok: true, spec: { mode, seed, plaintext }, errors: [] };
}

export function encodeChallengeToUrlParam(spec) {
  const v = validateChallengeSpec(spec);
  if (!v.ok) throw new Error(v.errors.join("; "));
  const json = canonicalJson(v.spec);
  const bytes = new TextEncoder().encode(json);
  if (bytes.length > MAX_CHALLENGE_BYTES) throw new Error("challenge: payload exceeds " + MAX_CHALLENGE_BYTES + " bytes");
  return bytesToBase64Url(bytes);
}

export function decodeChallengeFromUrlParam(param) {
  if (typeof param !== "string" || param.length === 0) return { ok: false, spec: null, errors: ["challenge: URL parameter is empty"] };
  const maxEncoded = Math.ceil((MAX_CHALLENGE_BYTES * 4) / 3) + 8;
  if (param.length > maxEncoded) return { ok: false, spec: null, errors: ["challenge: URL parameter exceeds size cap"] };
  let text = param;
  if (param.charAt(0) !== "{") {
    const bytes = base64UrlToBytes(param);
    if (!bytes) return { ok: false, spec: null, errors: ["challenge: malformed base64url parameter"] };
    if (bytes.length > MAX_CHALLENGE_BYTES) return { ok: false, spec: null, errors: ["challenge: decoded payload exceeds " + MAX_CHALLENGE_BYTES + " bytes"] };
    for (let i = 0; i < bytes.length; i++) {
      if (bytes[i] > 0x7E || bytes[i] < 0x20) return { ok: false, spec: null, errors: ["challenge: non-ASCII byte in payload"] };
    }
    text = new TextDecoder().decode(bytes);
  } else {
    if (param.length > MAX_CHALLENGE_BYTES) return { ok: false, spec: null, errors: ["challenge: payload exceeds size cap"] };
    if (!isAscii(param)) return { ok: false, spec: null, errors: ["challenge: non-ASCII character in payload"] };
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (_) {
    return { ok: false, spec: null, errors: ["challenge: malformed JSON"] };
  }
  return validateChallengeSpec(parsed);
}

export function challengeTargetText(spec) {
  return isModeB(spec.mode) ? wordlistWordForSeed(spec.seed) : (spec.plaintext || DEFAULT_PLAINTEXT);
}

export function challengeIdFor(spec) {
  const v = validateChallengeSpec(spec);
  if (!v.ok) throw new Error(v.errors.join("; "));
  return sha256Hex(canonicalJson(v.spec)).slice(0, 16);
}

export function verifySolutionReceipt(challenge, recoveredText) {
  const v = validateChallengeSpec(challenge);
  if (!v.ok) throw new Error(v.errors.join("; "));
  const spec = v.spec;
  const challengeId = sha256Hex(canonicalJson(spec)).slice(0, 16);
  const text = typeof recoveredText === "string" ? recoveredText : "";
  const verified = text === challengeTargetText(spec);
  const solutionHash = sha256Hex(canonicalJson({ challengeId, mode: spec.mode, recoveredText: text, seed: spec.seed, verified }));
  return { mode: spec.mode, seed: spec.seed, challengeId, solutionHash, verified };
}

export function receiptCanonicalJson(receipt) {
  return canonicalJson(receipt);
}

/* ---------------- v2.7.0 honest replay projection & strict {mode,seed} share codec ---------------- */

export const HONEST_REPLAY_MODEL_VERSION = "1.0.0";
export const MAX_STRICT_SHARE_DECODED_BYTES = 4096;

/* Pure projection for honest replay returning { mode, seed, modelVersion, roundTripOK, frameCount }.
 * Verifies only round-trip correctness on supplied synthetic fixtures. */
export function projectHonestReplay(mode, seed, plaintext) {
  if (mode !== "lwe-honest" && mode !== "hqc-honest") {
    throw new RangeError("projectHonestReplay supports only lwe-honest and hqc-honest");
  }
  const sd = normalizeSeed(seed);
  const pt = plaintext == null ? DEFAULT_PLAINTEXT : plaintext;
  const pv = validatePlaintext(pt);
  if (!pv.ok) throw new RangeError(pv.error);
  if (mode === "lwe-honest") {
    const ch = generateLweHonest({ seed: sd, plaintext: pt });
    const blocks = Array.isArray(ch.blocks) ? ch.blocks : [];
    const decBits = blocks.map((b) => compress1(modQ(b.v - dot(ch.s, b.u))));
    const roundTripOK = blocks.length > 0 && bitsToAscii(decBits, 8) === pt;
    return { mode, seed: sd, modelVersion: HONEST_REPLAY_MODEL_VERSION, roundTripOK, frameCount: blocks.length };
  }
  const ch = generateHqcHonest({ seed: sd, plaintext: pt });
  const blocks = Array.isArray(ch.blocks) ? ch.blocks : [];
  const decText = blocks.map((b) => hqcDecode(b.c).char).join("");
  const roundTripOK = blocks.length > 0 && decText === pt;
  return { mode, seed: sd, modelVersion: HONEST_REPLAY_MODEL_VERSION, roundTripOK, frameCount: blocks.length };
}

/* Detailed frame-by-frame educational projection for honest replay UI.
 * Reuses existing honest LWE/HQC generators without changing projectHonestReplay. */
export function projectHonestReplayFrames(mode, seed, plaintext) {
  if (mode !== "lwe-honest" && mode !== "hqc-honest") {
    throw new RangeError("projectHonestReplayFrames supports only lwe-honest and hqc-honest");
  }
  const sd = normalizeSeed(seed);
  const pt = plaintext == null ? DEFAULT_PLAINTEXT : plaintext;
  const pv = validatePlaintext(pt);
  if (!pv.ok) throw new RangeError(pv.error);
  if (mode === "lwe-honest") {
    const ch = generateLweHonest({ seed: sd, plaintext: pt });
    const blocks = Array.isArray(ch.blocks) ? ch.blocks : [];
    const expBits = asciiToBits(pt, 8);
    const decBits = [];
    const frames = blocks.map((b, i) => {
      const noisyInner = modQ(b.v - dot(ch.s, b.u));
      const recoveredBit = compress1(noisyInner);
      decBits.push(recoveredBit);
      const expectedBit = expBits[i] === undefined ? 0 : expBits[i];
      return {
        index: i + 1,
        kind: "bit",
        charIndex: Math.floor(i / 8),
        bitInChar: i % 8,
        expectedBit,
        recoveredBit,
        noisyInner,
        match: expectedBit === recoveredBit,
      };
    });
    const recoveredText = bitsToAscii(decBits, 8);
    const roundTripOK = blocks.length > 0 && recoveredText === pt;
    return {
      mode,
      seed: sd,
      modelVersion: HONEST_REPLAY_MODEL_VERSION,
      roundTripOK,
      frameCount: blocks.length,
      expectedText: pt,
      recoveredText,
      frames,
    };
  }
  const ch = generateHqcHonest({ seed: sd, plaintext: pt });
  const blocks = Array.isArray(ch.blocks) ? ch.blocks : [];
  const frames = blocks.map((b, i) => {
    const dec = hqcDecode(b.c);
    const expectedChar = pt[i] || "";
    return {
      index: i + 1,
      kind: "char",
      expectedChar,
      recoveredChar: dec.char,
      syndrome: dec.syndrome.join(""),
      syndromeWeight: dec.syndromeWeight,
      correctedErrors: dec.correctedErrors,
      beyondCorrection: dec.beyondCorrection,
      match: expectedChar === dec.char,
    };
  });
  const recoveredText = frames.map((f) => f.recoveredChar).join("");
  const roundTripOK = blocks.length > 0 && recoveredText === pt;
  return {
    mode,
    seed: sd,
    modelVersion: HONEST_REPLAY_MODEL_VERSION,
    roundTripOK,
    frameCount: blocks.length,
    expectedText: pt,
    recoveredText,
    frames,
  };
}

/* Strict allowlisted { mode, seed } share serializer (never embeds plaintext, notes, or answers). */
export function encodeSeedOnlyShareParam(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("share: input must be an object");
  }
  for (const k of Object.keys(input)) {
    if (k !== "mode" && k !== "seed") {
      throw new Error("share: only { mode, seed } may be serialized (unexpected key " + k + ")");
    }
  }
  if (typeof input.mode !== "string" || ALL_MODES.indexOf(input.mode) < 0) {
    throw new Error("share: unknown mode");
  }
  const seed = normalizeSeed(input.seed);
  const clean = { mode: input.mode, seed };
  const json = canonicalJson(clean);
  const bytes = new TextEncoder().encode(json);
  if (bytes.length > MAX_STRICT_SHARE_DECODED_BYTES) {
    throw new Error("share: payload exceeds " + MAX_STRICT_SHARE_DECODED_BYTES + " bytes");
  }
  return bytesToBase64Url(bytes);
}

/* Extract a single challenge= parameter from hash or search, rejecting duplicate payloads. */
export function extractSingleChallengeParam(hashStr, searchStr) {
  const collect = (raw) => {
    const out = [];
    if (!raw) return out;
    const cleaned = String(raw).replace(/^[#?]/, "");
    for (const part of cleaned.split("&")) {
      if (!part) continue;
      const eq = part.indexOf("=");
      if (eq < 0) continue;
      if (part.slice(0, eq) === "challenge") out.push(part.slice(eq + 1));
    }
    return out;
  };
  const h = collect(hashStr);
  const q = collect(searchStr);
  if (h.length > 1 || q.length > 1 || (h.length > 0 && q.length > 0)) {
    return { ok: false, param: null, source: null, error: "challenge: duplicate challenge payload rejected" };
  }
  if (h.length === 1) return { ok: true, param: h[0], source: "hash", error: null };
  if (q.length === 1) return { ok: true, param: q[0], source: "query", error: null };
  return { ok: true, param: null, source: null, error: null };
}

/* Strict decoder enforcing 4096-byte decoded cap, pre-decode length cap, and allowlisted { mode, seed }. */
export function decodeStrictShareParam(param) {
  if (typeof param !== "string" || param.length === 0) {
    return { ok: false, spec: null, errors: ["share: parameter is empty"] };
  }
  const maxEncoded = Math.ceil((MAX_STRICT_SHARE_DECODED_BYTES * 4) / 3) + 8;
  if (param.length > maxEncoded) {
    return { ok: false, spec: null, errors: ["share: encoded payload exceeds size cap"] };
  }
  const bytes = base64UrlToBytes(param);
  if (!bytes) return { ok: false, spec: null, errors: ["share: malformed base64url"] };
  if (bytes.length > MAX_STRICT_SHARE_DECODED_BYTES) {
    return { ok: false, spec: null, errors: ["share: decoded payload exceeds " + MAX_STRICT_SHARE_DECODED_BYTES + " bytes"] };
  }
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] > 0x7E || bytes[i] < 0x20) return { ok: false, spec: null, errors: ["share: non-ASCII byte"] };
  }
  let parsed;
  try { parsed = JSON.parse(new TextDecoder().decode(bytes)); } catch (_) {
    return { ok: false, spec: null, errors: ["share: malformed JSON"] };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, spec: null, errors: ["share: payload must be an object"] };
  }
  for (const k of Object.keys(parsed)) {
    if (k !== "mode" && k !== "seed") {
      return { ok: false, spec: null, errors: ["share: unexpected field " + k] };
    }
  }
  if (typeof parsed.mode !== "string" || ALL_MODES.indexOf(parsed.mode) < 0) {
    return { ok: false, spec: null, errors: ["share: unknown mode"] };
  }
  let seed;
  try { seed = normalizeSeed(parsed.seed); } catch (_) {
    return { ok: false, spec: null, errors: ["share: invalid seed"] };
  }
  return { ok: true, spec: { mode: parsed.mode, seed }, errors: [] };
}
