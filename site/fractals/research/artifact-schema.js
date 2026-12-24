/* Portable Artifact Schema for fractals.desync.us v1.5 Research Platform.
 * Defines and validates stable portable IDs across all 8 artifact classes,
 * DataCite standard relations plus namespaced scientific relations, finding
 * outcome schemas (positive, negative, unresolved), and verification receipts.
 * Pure ES module. Zero DOM, zero storage, zero transcendental Math.* calls.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { VERIFICATION_CLAIM_KEYS } from "../experiments/format.js";

export const SCHEMA_VERSION = "1.5.0";

export const PLATFORM_METADATA = Object.freeze({
  title: "fractals.desync.us",
  laboratoryName: "Interactive Computational Mathematics Laboratory",
  flagshipStudyId: "STUDY-001",
  flagshipStudyTitle: "Mathematical Failure Atlas",
  siteUrl: "https://fractals.desync.us",
  repoUrl: "https://github.com/desynced/fractals-desync-us",
  conceptDoi: "10.5281/zenodo.25496500",
  baselineVersion: "1.4.0",
  baselineVersionDoi: "10.5281/zenodo.25588503",
  baselineCommit: "03da0a9",
  freezeCommit: "dcfdbeb",
  publicationDate: "2026-12-23",
  author: Object.freeze({
    name: "Joseph Daniel Ball",
    givenName: "Joseph Daniel",
    familyName: "Ball",
    orcid: "0009-0007-3980-6895",
    orcidUrl: "https://orcid.org/0009-0007-3980-6895",
  }),
  licenses: Object.freeze({
    code: "MIT",
    content: "CC-BY-4.0",
  }),
});

export const ARTIFACT_ID_PATTERNS = Object.freeze({
  instrument: /^INS-(?:00[1-9]|0[1-9]\d|[1-9]\d\d)$/,
  experiment: /^EXP-(?:00-SMOKE|\d{2}-\d{3})$/,
  finding: /^FINDING-\d{2}-\d{3}$/,
  dataset: /^DATA-(?:ATLAS|\d{2})-\d{3}$/,
  assumption: /^ASM-\d{2}-\d{3}$/,
  reproduction: /^REP-\d{2}-\d{3}$/,
  scene: /^SCN-\d{3}-\d{3}$/,
  study: /^STUDY-\d{3}$/,
});

export const ARTIFACT_CLASSES = Object.freeze(Object.keys(ARTIFACT_ID_PATTERNS));

export const FINDING_OUTCOMES = Object.freeze([
  "positive",
  "negative",
  "unresolved",
]);

export const EVIDENCE_TIERS = Object.freeze([
  "verified-baseline",
  "bounded-regime",
  "exploratory",
  "unresolved-boundary",
]);

export const DATACITE_RELATIONS = Object.freeze([
  "isDerivedFrom",
  "isVersionOf",
  "isSupplementTo",
  "isReferencedBy",
]);

export const SCIENTIFIC_RELATIONS = Object.freeze([
  "replicates",
  "contradicts",
  "dependsOnAssumption",
]);

export const ALL_RELATIONS = Object.freeze([
  ...DATACITE_RELATIONS,
  ...SCIENTIFIC_RELATIONS,
]);

export const RELATION_NAMESPACES = Object.freeze({
  isDerivedFrom: "datacite",
  isVersionOf: "datacite",
  isSupplementTo: "datacite",
  isReferencedBy: "datacite",
  replicates: "fractals-sci",
  contradicts: "fractals-sci",
  dependsOnAssumption: "fractals-sci",
});

const SHA256_RE = /^[0-9a-f]{64}$/;

export function classifyArtifactId(id) {
  if (typeof id !== "string" || id.length === 0) return null;
  for (const cls of ARTIFACT_CLASSES) {
    if (ARTIFACT_ID_PATTERNS[cls].test(id)) return cls;
  }
  return null;
}

export function isValidArtifactId(id, expectedClass) {
  const detected = classifyArtifactId(id);
  if (!detected) return false;
  if (expectedClass !== undefined && expectedClass !== null) {
    return detected === expectedClass;
  }
  return true;
}

export function isValidRelation(relation) {
  return typeof relation === "string" && Object.prototype.hasOwnProperty.call(RELATION_NAMESPACES, relation);
}

export function getRelationNamespace(relation) {
  if (!isValidRelation(relation)) return null;
  return RELATION_NAMESPACES[relation];
}

export function isSha256Hex(value) {
  return typeof value === "string" && SHA256_RE.test(value);
}

export function validateVerificationClaims(claims) {
  const errors = [];
  if (!claims || typeof claims !== "object" || Array.isArray(claims)) {
    errors.push("verificationClaims must be an object");
    return { valid: false, errors };
  }
  for (const key of VERIFICATION_CLAIM_KEYS) {
    if (typeof claims[key] !== "string" || claims[key].trim().length === 0) {
      errors.push("verificationClaims." + key + " must be a non-empty string");
    }
  }
  return { valid: errors.length === 0, errors };
}

export function validateArtifact(artifact) {
  const errors = [];
  if (!artifact || typeof artifact !== "object" || Array.isArray(artifact)) {
    return { valid: false, errors: ["artifact must be a plain object"] };
  }
  if (typeof artifact.id !== "string" || !artifact.id.length) {
    errors.push("artifact.id must be a non-empty string");
  }
  if (typeof artifact.artifactClass !== "string" || ARTIFACT_CLASSES.indexOf(artifact.artifactClass) === -1) {
    errors.push("artifact.artifactClass must be one of: " + ARTIFACT_CLASSES.join(", "));
  } else if (typeof artifact.id === "string" && !isValidArtifactId(artifact.id, artifact.artifactClass)) {
    errors.push("artifact.id '" + artifact.id + "' does not match pattern for class '" + artifact.artifactClass + "'");
  }
  if (typeof artifact.title !== "string" || artifact.title.trim().length === 0) {
    errors.push("artifact.title must be a non-empty string");
  }

  if (artifact.artifactClass === "finding") {
    if (FINDING_OUTCOMES.indexOf(artifact.outcome) === -1) {
      errors.push("finding.outcome must be one of: " + FINDING_OUTCOMES.join(", "));
    }
    if (EVIDENCE_TIERS.indexOf(artifact.evidenceTier) === -1) {
      errors.push("finding.evidenceTier must be one of: " + EVIDENCE_TIERS.join(", "));
    }
    if (!isValidArtifactId(artifact.experimentId, "experiment")) {
      errors.push("finding.experimentId must be a valid EXP-* ID");
    }
    if (!isValidArtifactId(artifact.instrumentId, "instrument")) {
      errors.push("finding.instrumentId must be a valid INS-* ID");
    }
    if (!isValidArtifactId(artifact.datasetId, "dataset")) {
      errors.push("finding.datasetId must be a valid DATA-* ID");
    }
    if (!artifact.archivedHashes || typeof artifact.archivedHashes !== "object") {
      errors.push("finding.archivedHashes is required");
    } else {
      if (!isSha256Hex(artifact.archivedHashes.recipeHash)) {
        errors.push("finding.archivedHashes.recipeHash must be a 64-char lowercase hex SHA-256");
      }
      if (!isSha256Hex(artifact.archivedHashes.resultHash)) {
        errors.push("finding.archivedHashes.resultHash must be a 64-char lowercase hex SHA-256");
      }
    }
    if (!Array.isArray(artifact.limitations) || artifact.limitations.length === 0) {
      errors.push("finding.limitations must be a non-empty array of strings");
    } else {
      for (let i = 0; i < artifact.limitations.length; i++) {
        if (typeof artifact.limitations[i] !== "string" || artifact.limitations[i].trim().length === 0) {
          errors.push("finding.limitations[" + i + "] must be a non-empty string");
        }
      }
    }
    if (!Array.isArray(artifact.assumptionIds) || artifact.assumptionIds.length === 0) {
      errors.push("finding.assumptionIds must be a non-empty array of ASM-* IDs");
    } else {
      for (let i = 0; i < artifact.assumptionIds.length; i++) {
        if (!isValidArtifactId(artifact.assumptionIds[i], "assumption")) {
          errors.push("finding.assumptionIds[" + i + "] is not a valid ASM-* ID");
        }
      }
    }
    const claimsCheck = validateVerificationClaims(artifact.verificationClaims);
    if (!claimsCheck.valid) {
      for (const e of claimsCheck.errors) errors.push("finding." + e);
    }
  }

  if (artifact.artifactClass === "dataset") {
    if (artifact.datasetKind === "atlas-package") {
      if (!Array.isArray(artifact.experimentIds) || artifact.experimentIds.length === 0) {
        errors.push("atlas-package dataset.experimentIds must be a non-empty array of EXP-* IDs");
      } else {
        for (let i = 0; i < artifact.experimentIds.length; i++) {
          if (!isValidArtifactId(artifact.experimentIds[i], "experiment")) {
            errors.push("atlas-package dataset.experimentIds[" + i + "] is not a valid EXP-* ID");
          }
        }
      }
      if (!isSha256Hex(artifact.manifestSha256)) {
        errors.push("atlas-package dataset.manifestSha256 must be a 64-char lowercase hex SHA-256");
      }
      if (!artifact.outcomeCounts || typeof artifact.outcomeCounts !== "object") {
        errors.push("atlas-package dataset.outcomeCounts is required");
      }
    } else {
      if (!isSha256Hex(artifact.recipeHash)) {
        errors.push("dataset.recipeHash must be a 64-char lowercase hex SHA-256");
      }
      if (!isSha256Hex(artifact.resultHash)) {
        errors.push("dataset.resultHash must be a 64-char lowercase hex SHA-256");
      }
      if (!isValidArtifactId(artifact.experimentId, "experiment")) {
        errors.push("dataset.experimentId must be a valid EXP-* ID");
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

export function validateRelationEdge(edge, knownIds) {
  const errors = [];
  if (!edge || typeof edge !== "object" || Array.isArray(edge)) {
    return { valid: false, errors: ["edge must be a plain object"] };
  }
  if (!isValidArtifactId(edge.source)) {
    errors.push("edge.source '" + String(edge.source) + "' is not a valid portable artifact ID");
  }
  if (!isValidArtifactId(edge.target)) {
    errors.push("edge.target '" + String(edge.target) + "' is not a valid portable artifact ID");
  }
  if (edge.source && edge.target && edge.source === edge.target) {
    errors.push("edge cannot be a self-loop: " + edge.source);
  }
  if (!isValidRelation(edge.relation)) {
    errors.push("edge.relation '" + String(edge.relation) + "' is not an allowed DataCite or namespaced scientific relation");
  } else {
    const expectedNs = getRelationNamespace(edge.relation);
    if (edge.namespace !== expectedNs) {
      errors.push("edge.namespace '" + String(edge.namespace) + "' does not match expected '" + expectedNs + "' for relation '" + edge.relation + "'");
    }
  }
  if (knownIds && typeof knownIds.has === "function") {
    if (typeof edge.source === "string" && !knownIds.has(edge.source)) {
      errors.push("edge.source '" + edge.source + "' does not exist in registry");
    }
    if (typeof edge.target === "string" && !knownIds.has(edge.target)) {
      errors.push("edge.target '" + edge.target + "' does not exist in registry");
    }
  }
  if (typeof edge.rationale !== "string" || edge.rationale.trim().length === 0) {
    errors.push("edge.rationale must be a non-empty string");
  }
  return { valid: errors.length === 0, errors };
}

export function validateVerificationReceipt(receipt) {
  const errors = [];
  if (!receipt || typeof receipt !== "object" || Array.isArray(receipt)) {
    return { valid: false, errors: ["receipt must be a plain object"] };
  }
  if (!isValidArtifactId(receipt.receiptId, "reproduction")) {
    errors.push("receipt.receiptId must be a valid REP-##-### ID");
  }
  if (receipt.findingId !== null && receipt.findingId !== undefined && !isValidArtifactId(receipt.findingId, "finding")) {
    errors.push("receipt.findingId must be null or a valid FINDING-##-### ID");
  }
  if (!isValidArtifactId(receipt.experimentId, "experiment")) {
    errors.push("receipt.experimentId must be a valid EXP-* ID");
  }
  if (!isSha256Hex(receipt.recipeHash)) {
    errors.push("receipt.recipeHash must be a 64-char lowercase hex SHA-256");
  }
  if (!isSha256Hex(receipt.liveResultHash)) {
    errors.push("receipt.liveResultHash must be a 64-char lowercase hex SHA-256");
  }
  if (!isSha256Hex(receipt.archivedResultHash)) {
    errors.push("receipt.archivedResultHash must be a 64-char lowercase hex SHA-256");
  }
  if (receipt.verificationState !== undefined) {
    if (["match", "mismatch", "incomplete", "invalid"].indexOf(receipt.verificationState) === -1) {
      errors.push("receipt.verificationState must be match, mismatch, incomplete, or invalid");
    } else if (receipt.exactMatch === true && receipt.verificationState !== "match") {
      errors.push("receipt.exactMatch cannot be true unless verificationState is match");
    }
  }
  if (receipt.runKey !== undefined && (typeof receipt.runKey !== "string" || !receipt.runKey.length)) {
    errors.push("receipt.runKey must be a non-empty string when present");
  }
  if (receipt.environment && receipt.environment.executionMode !== undefined &&
      ["worker", "main-thread", "cli", "unknown"].indexOf(receipt.environment.executionMode) === -1) {
    errors.push("receipt.environment.executionMode must be worker, main-thread, cli, or unknown");
  }
  if (typeof receipt.exactMatch !== "boolean") {
    errors.push("receipt.exactMatch must be a boolean");
  } else {
    const hashesEqual = receipt.liveResultHash === receipt.archivedResultHash && receipt.recipeHash === receipt.archivedRecipeHash;
    if (receipt.exactMatch && !hashesEqual) {
      errors.push("receipt.exactMatch is true but hashes differ");
    }
    if (receipt.verificationState === undefined && receipt.exactMatch !== hashesEqual) {
      errors.push("receipt.exactMatch does not match hash comparison");
    }
    if (receipt.verificationState === "match" && !(receipt.exactMatch && hashesEqual)) {
      errors.push("receipt.verificationState match requires exactMatch true and equal hashes");
    }
    if (receipt.verificationState !== undefined && receipt.verificationState !== "match" && receipt.exactMatch) {
      errors.push("receipt.exactMatch cannot be true unless verificationState is match");
    }
  }
  if (typeof receipt.timestampUtc !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(receipt.timestampUtc)) {
    errors.push("receipt.timestampUtc must be an ISO-8601 UTC timestamp");
  }
  const claimsCheck = validateVerificationClaims(receipt.verificationClaims);
  if (!claimsCheck.valid) {
    for (const e of claimsCheck.errors) errors.push("receipt." + e);
  }
  if (!receipt.zenodoDoi || typeof receipt.zenodoDoi.concept !== "string" || typeof receipt.zenodoDoi.version !== "string") {
    errors.push("receipt.zenodoDoi must include concept and version DOI strings");
  }
  return { valid: errors.length === 0, errors };
}

function canonicalStringify(value) {
  if (Array.isArray(value)) return "[" + value.map(canonicalStringify).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map((k) => JSON.stringify(k) + ":" + canonicalStringify(value[k])).join(",") + "}";
  }
  return JSON.stringify(value);
}

export function validateRegistryBundle(bundle) {
  const errors = [];
  if (!bundle || typeof bundle !== "object") {
    return { valid: false, errors: ["bundle must be an object"] };
  }
  const { researchIndex, findingRegistry, relationshipGraph } = bundle;
  if (!researchIndex || !findingRegistry || !relationshipGraph) {
    return { valid: false, errors: ["bundle requires researchIndex, findingRegistry, and relationshipGraph"] };
  }

  const knownIds = new Set();
  const artifactBuckets = [
    ["studies", researchIndex.studies],
    ["instruments", researchIndex.instruments],
    ["experiments", researchIndex.experiments],
    ["datasets", researchIndex.datasets],
    ["assumptions", researchIndex.assumptions],
    ["scenes", researchIndex.scenes],
    ["findings", researchIndex.findings],
  ];

  for (const [bucketName, list] of artifactBuckets) {
    if (!Array.isArray(list)) {
      errors.push("researchIndex." + bucketName + " must be an array");
      continue;
    }
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const check = validateArtifact(item);
      if (!check.valid) {
        for (const e of check.errors) errors.push(bucketName + "[" + i + "]: " + e);
      }
      if (item && typeof item.id === "string") {
        if (knownIds.has(item.id)) {
          errors.push("duplicate artifact ID: " + item.id);
        }
        knownIds.add(item.id);
      }
    }
  }

  // M1: guarded registry join between researchIndex.findings and findingRegistry.findings.
  if (!Array.isArray(findingRegistry.findings)) {
    errors.push("findingRegistry.findings must be an array");
  } else if (!Array.isArray(researchIndex.findings)) {
    errors.push("researchIndex.findings must be an array");
  } else {
    const indexById = new Map();
    for (let i = 0; i < researchIndex.findings.length; i++) {
      const f = researchIndex.findings[i];
      if (!f || typeof f.id !== "string") continue;
      if (indexById.has(f.id)) errors.push("duplicate researchIndex finding key: " + f.id);
      else indexById.set(f.id, f);
    }
    const registryById = new Map();
    for (let i = 0; i < findingRegistry.findings.length; i++) {
      const f = findingRegistry.findings[i];
      const check = validateArtifact(f);
      if (!check.valid) {
        for (const e of check.errors) errors.push("findingRegistry.findings[" + i + "]: " + e);
      }
      if (!f || typeof f.id !== "string") continue;
      if (registryById.has(f.id)) {
        errors.push("duplicate findingRegistry finding key: " + f.id);
        continue;
      }
      registryById.set(f.id, f);
    }
    // Exact ID-set equality (both directions).
    for (const id of registryById.keys()) {
      if (!indexById.has(id)) errors.push("findingRegistry finding '" + id + "' missing from researchIndex.findings");
    }
    for (const id of indexById.keys()) {
      if (!registryById.has(id)) errors.push("researchIndex finding '" + id + "' missing from findingRegistry.findings");
    }
    // Content consistency for joined keys.
    for (const [id, f] of registryById.entries()) {
      const other = indexById.get(id);
      if (!other) continue;
      // researchIndex.findings is a projection: compare every key it publishes.
      for (const k of Object.keys(other)) {
        if (canonicalStringify(f[k]) !== canonicalStringify(other[k])) {
          errors.push("finding '" + id + "' field '" + k + "' differs between researchIndex and findingRegistry");
        }
      }
      for (const k of ["claim", "outcome", "experimentId", "datasetId", "archivedHashes"]) {
        if (other[k] === undefined) errors.push("researchIndex finding '" + id + "' is missing field '" + k + "'");
      }
    }
    // Recomputed totals.
    const oc = findingRegistry.outcomeCounts;
    if (!oc || typeof oc !== "object") {
      errors.push("findingRegistry.outcomeCounts is required");
    } else {
      const recomputed = { positive: 0, negative: 0, unresolved: 0, total: registryById.size };
      for (const f of registryById.values()) {
        if (Object.prototype.hasOwnProperty.call(recomputed, f.outcome) && f.outcome !== "total") recomputed[f.outcome] += 1;
      }
      for (const k of ["positive", "negative", "unresolved", "total"]) {
        const v = oc[k];
        if (typeof v !== "number" || !Number.isInteger(v) || v < 0) {
          errors.push("findingRegistry.outcomeCounts." + k + " must be a non-negative integer");
        } else if (v !== recomputed[k]) {
          errors.push("findingRegistry.outcomeCounts." + k + " is " + v + " but recomputed value is " + recomputed[k]);
        }
      }
    }
  }

  // M1: researchIndex.counts must be recomputed from buckets and non-negative.
  if (researchIndex.counts && typeof researchIndex.counts === "object") {
    for (const [bucketName, list] of artifactBuckets) {
      if (!Array.isArray(list)) continue;
      const v = researchIndex.counts[bucketName];
      if (v === undefined) continue;
      if (typeof v !== "number" || !Number.isInteger(v) || v < 0) {
        errors.push("researchIndex.counts." + bucketName + " must be a non-negative integer");
      } else if (v !== list.length) {
        errors.push("researchIndex.counts." + bucketName + " is " + v + " but bucket length is " + list.length);
      }
    }
  }

  // M1: relationshipGraph node set must equal the researchIndex ID set exactly.
  if (Array.isArray(relationshipGraph && relationshipGraph.nodes)) {
    const graphIds = new Set(relationshipGraph.nodes.filter((n) => n && typeof n.id === "string").map((n) => n.id));
    for (const id of knownIds) {
      if (!graphIds.has(id)) errors.push("researchIndex artifact '" + id + "' missing from relationshipGraph.nodes");
    }
    if (relationshipGraph.nodeCount !== undefined && relationshipGraph.nodeCount !== relationshipGraph.nodes.length) {
      errors.push("relationshipGraph.nodeCount does not match nodes length");
    }
    if (relationshipGraph.edgeCount !== undefined && Array.isArray(relationshipGraph.edges) && relationshipGraph.edgeCount !== relationshipGraph.edges.length) {
      errors.push("relationshipGraph.edgeCount does not match edges length");
    }
  }

  if (!Array.isArray(relationshipGraph.nodes) || !Array.isArray(relationshipGraph.edges)) {
    errors.push("relationshipGraph requires nodes and edges arrays");
  } else {
    const nodeIds = new Set();
    for (let i = 0; i < relationshipGraph.nodes.length; i++) {
      const n = relationshipGraph.nodes[i];
      if (!n || !isValidArtifactId(n.id, n.artifactClass)) {
        errors.push("relationshipGraph.nodes[" + i + "] has invalid id/artifactClass");
      } else {
        if (!knownIds.has(n.id)) {
          errors.push("relationshipGraph node '" + n.id + "' not found in researchIndex");
        }
        if (nodeIds.has(n.id)) {
          errors.push("duplicate relationshipGraph node: " + n.id);
        }
        nodeIds.add(n.id);
      }
    }
    for (let i = 0; i < relationshipGraph.edges.length; i++) {
      const edgeCheck = validateRelationEdge(relationshipGraph.edges[i], nodeIds);
      if (!edgeCheck.valid) {
        for (const e of edgeCheck.errors) errors.push("relationshipGraph.edges[" + i + "]: " + e);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}
