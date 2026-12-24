/* Shared Interactive Local Reproduction & Verification Receipt module for
 * fractals.desync.us v1.5 (wired into both /findings and /research).
 * Compares live Web Worker / CLI execution hashes bit-for-bit against archived
 * v1.4.0 baseline hashes and exports structured REP-##-### Verification Receipt
 * JSON files with all 5 separated verification claims.
 * Pure ES module. Zero storage, zero third-party requests, plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { VERIFICATION_CLAIM_KEYS } from "../experiments/format.js";
import {
  SCHEMA_VERSION,
  PLATFORM_METADATA,
  validateVerificationReceipt,
} from "./artifact-schema.js";
import { BASELINE_DATASETS, FINDINGS } from "./catalog-data.js";
import { verifyExperimentReportIntegrity } from "../experiments/schema.js";

const DATASET_BY_EXP = new Map(BASELINE_DATASETS.map((d) => [d.experimentId, d]));
const FINDING_BY_EXP = new Map(FINDINGS.map((f) => [f.experimentId, f]));

let runKeyCounter = 0;
/* Unique per-run key, independent of the stable REP-##-### series ID. */
export function newRunKey() {
  runKeyCounter += 1;
  let rand = "";
  try {
    if (typeof crypto !== "undefined" && crypto && typeof crypto.getRandomValues === "function") {
      const buf = new Uint32Array(2);
      crypto.getRandomValues(buf);
      rand = buf[0].toString(16).padStart(8, "0") + buf[1].toString(16).padStart(8, "0");
    }
  } catch (_) { /* fall through */ }
  if (!rand) rand = Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, "0");
  return "run-" + Date.now().toString(36) + "-" + runKeyCounter.toString(36) + "-" + rand;
}

/* M2: generation tokens + provenance fetch timeout, shared by /findings and
 * /learn/pqc so rapid clicks on different cards cannot race. */
export function createRunGenerationGuard() {
  let current = 0;
  return {
    next() {
      current += 1;
      return current;
    },
    isCurrent(token) {
      return token === current;
    },
    current() {
      return current;
    },
  };
}

export const PROVENANCE_FETCH_TIMEOUT_MS = 4000;

export function fetchJsonWithTimeout(url, timeoutMs = PROVENANCE_FETCH_TIMEOUT_MS, fetchImpl) {
  const f = fetchImpl || (typeof fetch === "function" ? fetch : null);
  if (!f) return Promise.resolve(null);
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(v);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    let ctrl = null;
    try {
      ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    } catch (_) { ctrl = null; }
    Promise.resolve()
      .then(() => f(url, ctrl ? { cache: "no-store", signal: ctrl.signal } : { cache: "no-store" }))
      .then((r) => (r && r.ok ? r.json() : null))
      .then((j) => finish(j))
      .catch(() => finish(null));
    if (ctrl) setTimeout(() => { try { if (!done) ctrl.abort(); } catch (_) {} }, timeoutMs);
  });
}

export function getArchivedBaseline(experimentId) {
  return DATASET_BY_EXP.get(experimentId) || null;
}

export function getFindingForExperiment(experimentId) {
  return FINDING_BY_EXP.get(experimentId) || null;
}

export const VERIFICATION_STATES = Object.freeze(["match", "mismatch", "incomplete", "invalid"]);
export const KNOWN_EXECUTION_MODES = Object.freeze(["worker", "main-thread", "cli"]);

export function normalizeExecutionMode(raw) {
  if (raw === "worker") return "worker";
  if (raw === "inline" || raw === "main-thread") return "main-thread";
  if (raw === "cli") return "cli";
  return "unknown";
}

function isPlainObj(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

/* H1: strict comparison against the pinned v1.4.0 baseline.
 * verificationState is one of:
 *   invalid    - report is not an object, has no pinned baseline, fails
 *                experiments/schema.js validation, has the wrong experiment or
 *                dataset identity, broken foreign keys, or an unknown executionMode
 *   incomplete - report.status !== "PASS" (for example INCOMPLETE) or the
 *                completed sample count is not the full archived sample count
 *   mismatch   - valid and complete, but recipeHash or resultHash differs
 *   match      - valid, complete, correct identity, both hashes equal
 * exactMatch (and VERIFIED) is true only for "match".
 */
export function compareWithArchived(report, archived, options = {}) {
  const opts = options || {};
  const reasons = [];
  const baseline = archived || (report && isPlainObj(report) ? getArchivedBaseline(report.experimentId) : null);
  const pinned = report && isPlainObj(report) ? getArchivedBaseline(report.experimentId) : null;
  const liveRecipeHash = report && typeof report.recipeHash === "string" ? report.recipeHash : "";
  const liveResultHash = report && typeof report.resultHash === "string" ? report.resultHash : "";
  const archivedRecipeHash = baseline && typeof baseline.recipeHash === "string" ? baseline.recipeHash : "";
  const archivedResultHash = baseline && typeof baseline.resultHash === "string" ? baseline.resultHash : "";
  const recipeMatch = Boolean(liveRecipeHash && archivedRecipeHash && liveRecipeHash === archivedRecipeHash);
  const resultMatch = Boolean(liveResultHash && archivedResultHash && liveResultHash === archivedResultHash);

  const reportStatus = report && isPlainObj(report) && typeof report.status === "string" ? report.status : null;
  const manifest = report && isPlainObj(report) && isPlainObj(report.manifest) ? report.manifest : null;
  const reportReason =
    manifest && typeof manifest.incompleteReason === "string" && manifest.incompleteReason
      ? manifest.incompleteReason
      : report && isPlainObj(report) && Array.isArray(report.errors) && report.errors.length
        ? report.errors.map((e) => (typeof e === "string" ? e : JSON.stringify(e))).join("; ")
        : null;
  const completedSamples = report && isPlainObj(report) && typeof report.completedSamples === "number" ? report.completedSamples : null;
  const expectedSamples = baseline && typeof baseline.sampleCount === "number" ? baseline.sampleCount : null;

  let schemaValid = false;
  const schemaErrors = [];
  let state = null;

  if (!report || !isPlainObj(report)) {
    reasons.push("report is not an object");
    state = "invalid";
  } else if (!baseline) {
    reasons.push("no pinned archived baseline for experiment " + String(report.experimentId));
    state = "invalid";
  }

  if (!state) {
    // Identity and foreign keys against the pinned baseline.
    if (typeof opts.expectedExperimentId === "string" && report.experimentId !== opts.expectedExperimentId) {
      reasons.push("experiment identity mismatch: report " + String(report.experimentId) + " but expected " + opts.expectedExperimentId);
    }
    if (pinned && baseline.experimentId !== pinned.experimentId) {
      reasons.push("archived baseline " + String(baseline.id) + " belongs to " + String(baseline.experimentId) + ", not " + String(report.experimentId));
    }
    if (pinned && (baseline.recipeHash !== pinned.recipeHash || baseline.resultHash !== pinned.resultHash)) {
      reasons.push("archived baseline hashes differ from the pinned v1.4.0 baseline for " + String(report.experimentId));
    }
    if (typeof opts.expectedDatasetId === "string" && baseline.id !== opts.expectedDatasetId) {
      reasons.push("dataset identity mismatch: baseline " + String(baseline.id) + " but expected " + opts.expectedDatasetId);
    }
    if (typeof report.datasetId === "string" && report.datasetId !== baseline.id) {
      reasons.push("report datasetId " + report.datasetId + " does not match archived dataset " + String(baseline.id));
    }
    if (report.recipe && isPlainObj(report.recipe) && typeof report.recipe.experimentId === "string" && report.recipe.experimentId !== report.experimentId) {
      reasons.push("report.recipe.experimentId " + report.recipe.experimentId + " differs from report.experimentId " + String(report.experimentId));
    }
    const finding = opts.finding || null;
    if (finding) {
      if (finding.experimentId !== report.experimentId) {
        reasons.push("finding " + String(finding.id) + " belongs to " + String(finding.experimentId) + ", not " + String(report.experimentId));
      }
      if (finding.datasetId !== baseline.id) {
        reasons.push("finding " + String(finding.id) + " cites dataset " + String(finding.datasetId) + ", not " + String(baseline.id));
      }
      if (finding.archivedHashes && (finding.archivedHashes.recipeHash !== archivedRecipeHash || finding.archivedHashes.resultHash !== archivedResultHash)) {
        reasons.push("finding " + String(finding.id) + " archived hashes differ from the pinned baseline");
      }
    }
    if (opts.executionMode !== undefined && KNOWN_EXECUTION_MODES.indexOf(normalizeExecutionMode(opts.executionMode)) === -1) {
      reasons.push("unknown executionMode: " + String(opts.executionMode));
    }
    if (reasons.length) state = "invalid";
  }

  if (!state) {
    if (reportStatus !== null && reportStatus !== "PASS") {
      reasons.push("report.status is " + String(reportStatus) + (reportReason ? " (" + reportReason + ")" : "") + ", not PASS");
      state = "incomplete";
    }
  }

  if (!state) {
    try {
      const v = verifyExperimentReportIntegrity(report);
      schemaValid = Boolean(v && v.ok);
      if (!schemaValid) {
        for (const e of (v && v.errors) || []) {
          schemaErrors.push(typeof e === "string" ? e : (e.path ? e.path + ": " : "") + (e.message || e.code || JSON.stringify(e)));
        }
      }
    } catch (err) {
      schemaValid = false;
      schemaErrors.push("schema validation threw: " + String(err && err.message ? err.message : err));
    }
    if (!schemaValid) {
      reasons.push("report failed experiments/schema.js validation" + (schemaErrors.length ? ": " + schemaErrors.slice(0, 3).join("; ") : ""));
      state = "invalid";
    }
  }

  if (!state) {
    if (reportStatus !== "PASS") {
      reasons.push("report.status is " + String(reportStatus) + ", not PASS");
      state = "invalid";
    } else if (expectedSamples === null || completedSamples === null || completedSamples !== expectedSamples ||
               (typeof report.sampleCount === "number" && report.sampleCount !== expectedSamples) ||
               !Array.isArray(report.results) || report.results.length !== expectedSamples || completedSamples === 0) {
      reasons.push("completed sample count " + String(completedSamples) + " does not equal the archived sample count " + String(expectedSamples));
      state = "incomplete";
    }
  }

  if (!state) {
    if (!recipeMatch) reasons.push("live recipeHash differs from archived recipeHash");
    if (!resultMatch) reasons.push("live resultHash differs from archived resultHash");
    state = recipeMatch && resultMatch ? "match" : "mismatch";
  }

  const exactMatch = state === "match";
  const labels = {
    match: "VERIFIED (EXACT HASH MATCH)",
    mismatch: "MISMATCH",
    incomplete: "INCOMPLETE (NOT VERIFIED)",
    invalid: "INVALID (NOT VERIFIED)",
  };
  return {
    exactMatch,
    verificationState: state,
    reasons,
    reportStatus,
    reportReason,
    schemaValid,
    schemaErrors,
    expectedSamples,
    completedSamples,
    recipeMatch,
    resultMatch,
    liveRecipeHash,
    liveResultHash,
    archivedRecipeHash,
    archivedResultHash,
    statusLabel: labels[state],
  };
}

function extractEntryNumber(experimentId, baseline) {
  if (baseline && typeof baseline.entryNumber === "string") return baseline.entryNumber;
  const m = typeof experimentId === "string" ? /^EXP-(\d{2})-/.exec(experimentId) : null;
  return m ? m[1] : "00";
}

function buildSeparatedClaims(finding, experimentMeta) {
  const src =
    (finding && finding.verificationClaims) ||
    (experimentMeta && experimentMeta.verification) ||
    {};
  const out = {};
  for (const key of VERIFICATION_CLAIM_KEYS) {
    out[key] = typeof src[key] === "string" && src[key].length ? src[key] : "Not specified";
  }
  return out;
}

export function buildVerificationReceipt(opts) {
  const report = opts && opts.report;
  if (!report || typeof report !== "object") {
    throw new Error("buildVerificationReceipt requires a completed experiment report");
  }
  const experimentId = report.experimentId;
  const baseline = (opts && opts.archived) || getArchivedBaseline(experimentId);
  if (!baseline) {
    throw new Error("no archived baseline dataset found for " + String(experimentId));
  }
  const finding = (opts && opts.finding) || getFindingForExperiment(experimentId);
  const findingId =
    opts && opts.findingId !== undefined
      ? opts.findingId
      : finding
        ? finding.id
        : null;
  const entryNumber = extractEntryNumber(experimentId, baseline);
  const rawExecMode =
    (opts && opts.executionMode) ||
    (report.manifest && report.manifest.executionMode) ||
    null;
  const envRuntime = normalizeExecutionMode(rawExecMode);
  const cmp = compareWithArchived(report, baseline, {
    expectedExperimentId: opts && opts.expectedExperimentId,
    expectedDatasetId: opts && opts.expectedDatasetId,
    finding: finding && (findingId === null ? null : finding),
    executionMode: envRuntime,
  });
  const measuredMs =
    opts && typeof opts.elapsedMs === "number" && Number.isFinite(opts.elapsedMs)
      ? Math.round(opts.elapsedMs * 10) / 10
      : typeof report.elapsedMs === "number" && Number.isFinite(report.elapsedMs)
        ? Math.round(report.elapsedMs * 10) / 10
        : 0;

  const bm = (opts && opts.buildMeta) || {};
  const receipt = {
    receiptId: "REP-" + entryNumber + "-001",
    runKey: (opts && typeof opts.runKey === "string" && opts.runKey) || newRunKey(),
    artifactClass: "reproduction",
    schemaVersion: SCHEMA_VERSION,
    findingId,
    experimentId,
    datasetId: baseline.id,
    recipeHash: cmp.liveRecipeHash,
    archivedRecipeHash: cmp.archivedRecipeHash,
    liveResultHash: cmp.liveResultHash,
    archivedResultHash: cmp.archivedResultHash,
    exactMatch: cmp.exactMatch,
    verificationState: cmp.verificationState,
    verificationReasons: cmp.reasons.slice(),
    statusLabel: cmp.statusLabel,
    reportStatus: cmp.reportStatus,
    reportReason: cmp.reportReason,
    expectedSamples: cmp.expectedSamples,
    completedSamples: typeof report.completedSamples === "number" ? report.completedSamples : 0,
    elapsedMs: measuredMs,
    timestampUtc: (opts && opts.timestampUtc) || new Date().toISOString(),
    environment: {
      executionMode: envRuntime,
      userAgent: typeof navigator !== "undefined" && navigator && navigator.userAgent ? navigator.userAgent : "node",
      hardwareConcurrency:
        typeof navigator !== "undefined" && navigator && typeof navigator.hardwareConcurrency === "number"
          ? navigator.hardwareConcurrency
          : null,
    },
    buildMeta: {
      version: typeof bm.version === "string" && bm.version ? bm.version : "unknown",
      commit: typeof bm.commit === "string" && bm.commit ? bm.commit : "unknown",
      assetVersion: bm.assetVersion === undefined || bm.assetVersion === null ? "unknown" : bm.assetVersion,
      releaseStatus: typeof bm.releaseStatus === "string" && bm.releaseStatus ? bm.releaseStatus : "unknown",
    },
    verificationClaims: buildSeparatedClaims(finding, opts && opts.experimentMeta),
    zenodoDoi: {
      concept: PLATFORM_METADATA.conceptDoi,
      version: PLATFORM_METADATA.baselineVersionDoi,
    },
  };

  const check = validateVerificationReceipt(receipt);
  if (!check.valid) {
    throw new Error("generated verification receipt failed schema check: " + check.errors.join("; "));
  }
  return receipt;
}

export function serializeVerificationReceipt(receipt) {
  return JSON.stringify(receipt, null, 2) + "\n";
}
