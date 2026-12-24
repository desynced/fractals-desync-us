/* Provenance helpers for research experiments: canonical JSON, synchronous
 * pure-JS SHA-256, recipe and deterministic result hashes, and run manifests.
 * The pure-JS SHA-256 is synchronous and identical in Node and browsers on
 * any origin (no WebCrypto secure-context requirement).
 * Pure ES module. Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

export const PROVENANCE_VERSION = 1;

/* Legacy list (pre hashSchemaVersion 1) of keys that the old recursive
 * stripVolatile() removed at every depth. Kept exported for compatibility
 * only; the versioned scientific payload below never strips nested keys.
 * Top-level runtime fields excluded from the scientific payload are listed in
 * NON_SCIENTIFIC_TOP_LEVEL_KEYS.
 */
export const VOLATILE_RESULT_KEYS = Object.freeze([
  "manifest",
  "runManifest",
  "runId",
  "timestamp",
  "timestamps",
  "createdAt",
  "startedAt",
  "finishedAt",
  "completedAt",
  "generatedAt",
  "elapsedMs",
  "wallMs",
  "durationMs",
  "telemetry",
  "device",
  "deviceInfo",
  "gpu",
  "gpuInfo",
  "userAgent",
  "resultHash",
  "deterministicResultHash",
]);

function isPlainObject(v) {
  if (v === null || typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

/* Canonical serialization guards: nesting deeper than this, or a cyclic
 * reference, throws instead of overflowing the stack or looping forever.
 */
export const CANONICAL_MAX_DEPTH = 256;

function canonicalInto(value, path, out, depth, ancestors) {
  if (value === null) {
    out.push("null");
    return;
  }
  const t = typeof value;
  if (t === "boolean") {
    out.push(value ? "true" : "false");
    return;
  }
  if (t === "string") {
    out.push(JSON.stringify(value));
    return;
  }
  if (t === "number") {
    if (!Number.isFinite(value)) {
      throw new TypeError("canonicalJson: non-finite number at " + path);
    }
    out.push(JSON.stringify(value));
    return;
  }
  if (depth > CANONICAL_MAX_DEPTH) throw new RangeError("canonicalJson: nesting deeper than " + CANONICAL_MAX_DEPTH + " levels at " + path);
  if (Array.isArray(value)) {
    if (ancestors.has(value)) throw new TypeError("canonicalJson: cyclic reference at " + path);
    ancestors.add(value);
    out.push("[");
    for (let i = 0; i < value.length; i++) {
      if (i > 0) out.push(",");
      if (!(i in value)) throw new TypeError("canonicalJson: sparse array hole at " + path + "[" + i + "]");
      canonicalInto(value[i], path + "[" + i + "]", out, depth + 1, ancestors);
    }
    out.push("]");
    ancestors.delete(value);
    return;
  }
  if (isPlainObject(value)) {
    if (ancestors.has(value)) throw new TypeError("canonicalJson: cyclic reference at " + path);
    ancestors.add(value);
    const keys = Object.keys(value).sort();
    out.push("{");
    let first = true;
    for (const k of keys) {
      const v = value[k];
      if (v === undefined) continue;
      if (!first) out.push(",");
      first = false;
      out.push(JSON.stringify(k));
      out.push(":");
      canonicalInto(v, path + "." + k, out, depth + 1, ancestors);
    }
    out.push("}");
    ancestors.delete(value);
    return;
  }
  throw new TypeError("canonicalJson: unsupported " + t + " at " + path);
}

/* Deterministic JSON with recursively sorted object keys. Undefined object
 * properties are omitted (as JSON.stringify does). Throws on NaN, Infinity,
 * bigint, function, symbol, undefined root, sparse holes, and non-plain
 * objects such as Date or Map.
 */
export function canonicalJson(value) {
  const out = [];
  canonicalInto(value, "$", out, 0, new Set());
  return out.join("");
}

/* Compare two JSON-compatible values using canonical sorted-key encoding
 * (preserving array order). Returns false on non-serializable values.
 */
export function canonicalEqual(a, b) {
  try {
    return canonicalJson(a) === canonicalJson(b);
  } catch (_) {
    return false;
  }
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function utf8Bytes(str) {
  if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(str);
  const bin = unescape(encodeURIComponent(str));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function rotr(x, n) {
  return ((x >>> n) | (x << (32 - n))) >>> 0;
}

/* SHA-256 of a UTF-8 string (or Uint8Array). Returns 64 lowercase hex chars. */
export function sha256Hex(input) {
  const bytes = input instanceof Uint8Array ? input : utf8Bytes(String(input));
  const bitLen = bytes.length * 8;
  const paddedLen = (((bytes.length + 8) >> 6) + 1) << 6;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const W = new Uint32Array(64);
  for (let off = 0; off < paddedLen; off += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const w15 = W[i - 15];
      const w2 = W[i - 2];
      const s0 = rotr(w15, 7) ^ rotr(w15, 18) ^ (w15 >>> 3);
      const s1 = rotr(w2, 17) ^ rotr(w2, 19) ^ (w2 >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + SHA256_K[i] + W[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  let hex = "";
  for (let i = 0; i < 8; i++) hex += H[i].toString(16).padStart(8, "0");
  return hex;
}

function parseIfString(value, label) {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch (err) {
    throw new SyntaxError(label + ": malformed JSON string");
  }
}

/* SHA-256 of the canonical JSON of a recipe. */
export function computeRecipeHash(recipe) {
  const obj = parseIfString(recipe, "computeRecipeHash");
  return sha256Hex(canonicalJson(obj));
}

/* Version of the scientific hash payload layout. Version 1 hashes exactly the
 * fields listed in SCIENTIFIC_HASH_FIELDS plus the version itself.
 */
export const HASH_SCHEMA_VERSION = 1;

export const SCIENTIFIC_HASH_FIELDS = Object.freeze([
  "experimentSchemaVersion",
  "experimentId",
  "recipeHash",
  "status",
  "sweepPointCount",
  "sampleCount",
  "completedSamples",
  "results",
  "summary",
]);

/* Top-level report keys that are runtime provenance, not scientific content:
 * the recipe (bound separately through recipeHash), the stored resultHash,
 * warnings / errors text, optional extension slots, and runtime manifests,
 * timestamps, elapsed wall-clock time, and device telemetry. They are
 * excluded ONLY at the top level of the report; identically named keys nested
 * inside results or summary are scientific content and are hashed.
 */
export const NON_SCIENTIFIC_TOP_LEVEL_KEYS = Object.freeze([
  "recipe", "resultHash", "warnings", "errors", "extensions", "adaptive",
  "manifest", "generatedAt", "elapsedMs", "telemetry",
]);

function defineOwn(obj, key, value) {
  Object.defineProperty(obj, key, { value, enumerable: true, writable: true, configurable: true });
}

/* Explicit versioned scientific payload of a report (hashSchemaVersion 1):
 * { hashSchemaVersion, experimentSchemaVersion, experimentId, recipeHash,
 *   status, sweepPointCount, sampleCount, completedSamples, results, summary }
 * Missing scientific fields are represented as null. Nested content is copied
 * verbatim (no recursive key stripping). Never mutates the report.
 */
export function scientificHashPayload(report) {
  const obj = parseIfString(report, "scientificHashPayload");
  if (!isPlainObject(obj)) throw new TypeError("scientificHashPayload: report must be an object");
  const out = Object.create(null);
  defineOwn(out, "hashSchemaVersion", HASH_SCHEMA_VERSION);
  for (const k of SCIENTIFIC_HASH_FIELDS) {
    defineOwn(out, k, Object.hasOwn(obj, k) && obj[k] !== undefined ? obj[k] : null);
  }
  return out;
}

/* SHA-256 of the canonical JSON of the versioned scientific payload of a
 * report. Runtime manifests, wall-clock timestamps, elapsed time, and device
 * telemetry are excluded only at their designated top-level locations.
 */
export function computeDeterministicResultHash(report) {
  return sha256Hex(canonicalJson(scientificHashPayload(report)));
}

const EXECUTION_MODES = Object.freeze(["worker", "inline", "cli"]);
export const INCOMPLETE_REASONS = Object.freeze(["cancelled", "timeout", "resource_limit", "interrupted"]);
export const PROVENANCE_TRUST_LEVELS = Object.freeze(["authoritative", "self-reported", "unknown"]);

const MANIFEST_KEYS = [
  "runId",
  "startedAt",
  "finishedAt",
  "elapsedMs",
  "engine",
  "engineVersion",
  "experimentImplementationVersion",
  "commit",
  "dirty",
  "build",
  "assetVersion",
  "releaseStatus",
  "backend",
  "precision",
  "executionMode",
  "prngVersion",
  "hashSchemaVersion",
  "userAgent",
  "device",
  "cancelled",
  "incompleteReason",
  "commitSource",
  "provenanceTrust",
  "authoritative",
  "annotations",
  "notes",
  "extensions",
];

/* Separate run manifest object (volatile provenance). It records authoritative
 * execution facts alongside optional caller annotations and is never part of
 * the deterministic result hash.
 */
export function createRunManifest(meta) {
  const m = meta == null ? {} : meta;
  if (!isPlainObject(m)) throw new TypeError("createRunManifest: meta must be a plain object");
  for (const k of Object.keys(m)) {
    if (!MANIFEST_KEYS.includes(k)) throw new TypeError("createRunManifest: unknown manifest key " + k);
  }
  if (m.dirty !== undefined && m.dirty !== null && typeof m.dirty !== "boolean") {
    throw new TypeError("createRunManifest: dirty must be a boolean or null");
  }
  if (m.executionMode !== undefined && m.executionMode !== null) {
    if (typeof m.executionMode !== "string" || !EXECUTION_MODES.includes(m.executionMode)) {
      throw new RangeError("createRunManifest: executionMode must be worker, inline, cli, or null");
    }
  }
  if (m.annotations !== undefined && m.annotations !== null && !isPlainObject(m.annotations)) {
    throw new TypeError("createRunManifest: annotations must be a plain object or null");
  }
  if (m.incompleteReason !== undefined && m.incompleteReason !== null) {
    if (typeof m.incompleteReason !== "string" || !INCOMPLETE_REASONS.includes(m.incompleteReason)) {
      throw new RangeError("createRunManifest: incompleteReason must be one of " + INCOMPLETE_REASONS.join(", ") + " or null");
    }
  }
  if (m.provenanceTrust !== undefined && m.provenanceTrust !== null) {
    if (typeof m.provenanceTrust !== "string" || !PROVENANCE_TRUST_LEVELS.includes(m.provenanceTrust)) {
      throw new RangeError("createRunManifest: provenanceTrust must be one of " + PROVENANCE_TRUST_LEVELS.join(", ") + " or null");
    }
  }
  if (m.authoritative !== undefined && m.authoritative !== null && typeof m.authoritative !== "boolean") {
    throw new TypeError("createRunManifest: authoritative must be a boolean or null");
  }
  const hashVer = m.hashSchemaVersion === undefined || m.hashSchemaVersion === null
    ? HASH_SCHEMA_VERSION
    : Number(m.hashSchemaVersion);
  if (!Number.isSafeInteger(hashVer) || hashVer < 1) {
    throw new RangeError("createRunManifest: hashSchemaVersion must be a positive safe integer");
  }
  const out = {
    manifestVersion: PROVENANCE_VERSION,
    runId: m.runId == null ? null : String(m.runId),
    startedAt: m.startedAt == null ? null : String(m.startedAt),
    finishedAt: m.finishedAt == null ? null : String(m.finishedAt),
    elapsedMs: m.elapsedMs == null ? null : Number(m.elapsedMs),
    engine: m.engine == null ? "fractals-experiments" : String(m.engine),
    engineVersion: m.engineVersion == null ? null : String(m.engineVersion),
    experimentImplementationVersion: m.experimentImplementationVersion == null ? null : String(m.experimentImplementationVersion),
    commit: m.commit == null ? null : String(m.commit),
    dirty: m.dirty === undefined ? null : m.dirty,
    build: m.build == null ? null : String(m.build),
    assetVersion: m.assetVersion == null ? null : String(m.assetVersion),
    releaseStatus: m.releaseStatus == null ? null : String(m.releaseStatus),
    backend: m.backend == null ? null : String(m.backend),
    precision: m.precision == null ? null : String(m.precision),
    executionMode: m.executionMode == null ? null : m.executionMode,
    prngVersion: m.prngVersion == null ? null : String(m.prngVersion),
    hashSchemaVersion: hashVer,
    userAgent: m.userAgent == null ? null : String(m.userAgent),
    device: m.device == null ? null : m.device,
    cancelled: m.incompleteReason !== undefined && m.incompleteReason !== null
      ? m.incompleteReason === "cancelled"
      : m.cancelled === true,
    incompleteReason: m.incompleteReason == null ? null : m.incompleteReason,
    commitSource: m.commitSource == null ? null : String(m.commitSource),
    provenanceTrust: m.provenanceTrust == null ? "unknown" : m.provenanceTrust,
    authoritative: m.authoritative === true,
    annotations: m.annotations == null ? null : m.annotations,
    notes: m.notes == null ? null : String(m.notes),
  };
  if (m.extensions !== undefined) out.extensions = m.extensions;
  if (out.elapsedMs !== null && (!Number.isFinite(out.elapsedMs) || out.elapsedMs < 0)) {
    throw new RangeError("createRunManifest: elapsedMs must be a finite non-negative number or null");
  }
  canonicalJson(out);
  return out;
}
