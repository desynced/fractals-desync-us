/* Zenodo / InvenioRDM DataCite Metadata Export Adapter for fractals.desync.us.
 * Converts any portable artifact (FINDING-*, STUDY-*, DATA-*, EXP-*, INS-*,
 * ASM-*, REP-*, SCN-*) into an InvenioRDM / Zenodo DataCite-compatible JSON
 * metadata record, mapping DataCite relations into related_identifiers and
 * preserving namespaced scientific relations in additional_descriptions and
 * custom_fields.
 * Pure ES module. Zero DOM, zero storage, zero transcendental Math.* calls.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import {
  SCHEMA_VERSION,
  PLATFORM_METADATA,
  DATACITE_RELATIONS,
  SCIENTIFIC_RELATIONS,
  isValidArtifactId,
  validateArtifact,
} from "./artifact-schema.js";
import {
  BASELINE_DATASETS,
  ATLAS_DATASET_PACKAGE,
  ASSUMPTIONS,
} from "./catalog-data.js";

export const SCIENTIFIC_RELATION_NAMESPACE = "fractals-sci";

const RESOURCE_TYPE_MAP = Object.freeze({
  finding: { id: "publication-report", title: { en: "Report" } },
  study: { id: "publication-other", title: { en: "Collection" } },
  dataset: { id: "dataset", title: { en: "Dataset" } },
  experiment: { id: "software", title: { en: "Software" } },
  instrument: { id: "software", title: { en: "Software" } },
  assumption: { id: "publication-technicalnote", title: { en: "Technical note" } },
  reproduction: { id: "other", title: { en: "Verification receipt" } },
  scene: { id: "other", title: { en: "Interactive configuration" } },
});

const DATACITE_RELATION_MAP = Object.freeze({
  isDerivedFrom: "isderivedfrom",
  isVersionOf: "isversionof",
  isSupplementTo: "issupplementto",
  isReferencedBy: "isreferencedby",
});

function buildCreators() {
  const a = PLATFORM_METADATA.author;
  return [
    {
      person_or_org: {
        type: "personal",
        name: a.familyName + ", " + a.givenName,
        given_name: a.givenName,
        family_name: a.familyName,
        identifiers: [
          {
            scheme: "orcid",
            identifier: a.orcid,
          },
        ],
      },
    },
  ];
}

function buildRights(artifactClass) {
  const isCode = artifactClass === "instrument" || artifactClass === "experiment";
  if (isCode) {
    return [
      {
        id: "mit",
        title: { en: "MIT License" },
        link: "https://opensource.org/licenses/MIT",
      },
    ];
  }
  return [
    {
      id: "cc-by-4.0",
      title: { en: "Creative Commons Attribution 4.0 International" },
      link: "https://creativecommons.org/licenses/by/4.0/",
    },
  ];
}

/* H5: canonical artifact URL map. Every artifact ID resolves to a real,
 * same-origin URL on fractals.desync.us:
 *   STUDY-001, FINDING-*        -> /findings#<id> (finding cards carry id=<id>)
 *   INS-*                      -> the instrument page
 *   SCN-*                      -> the instrument page hosting the canonical scene
 *   EXP-*                      -> /research#<id> (experiment cards carry id=<id>)
 *   DATA-01..14-001            -> /research#<id> (static dataset anchors)
 *   DATA-ATLAS-001             -> /findings#DATA-ATLAS-001
 *   ASM-*                      -> /research#<id> (static assumption anchors)
 *   REP-*                      -> /research#<EXP id> (where the receipt is generated)
 */
const INSTRUMENT_PAGE_BY_ENTRY = Object.freeze({
  "01": "/twin-spiral-kleinian-column",
  "02": "/henon-atanh-bifolium-totem",
  "03": "/mandelbox-cathedral",
  "04": "/quaternion-julia-4d",
  "05": "/apollonian-crystal-tunnel",
  "06": "/hyperbolic-modular-honeycomb",
  "07": "/lwe-lattice-horizon",
  "08": "/delay-differential-silk-attractor",
  "09": "/supersingular-isogeny-expander",
  "10": "/fricke-vogt-quasicrystal-cavity",
  "11": "/hqc-syndrome-decoding",
  "12": "/fri-polynomial-folding",
  "13": "/genus2-richelot-humbert",
  "14": "/multivariate-quadric-trapdoor",
});

function buildCanonicalPathMap() {
  const m = new Map();
  m.set("STUDY-001", "/findings");
  for (const [n, page] of Object.entries(INSTRUMENT_PAGE_BY_ENTRY)) {
    m.set("INS-0" + n, page);
    m.set("SCN-0" + n + "-001", page);
    m.set("EXP-" + n + "-001", "/research#EXP-" + n + "-001");
  }
  for (const d of BASELINE_DATASETS) m.set(d.id, "/research#" + d.id);
  m.set(ATLAS_DATASET_PACKAGE.id, "/findings#" + ATLAS_DATASET_PACKAGE.id);
  for (const a of ASSUMPTIONS) m.set(a.id, "/research#" + a.id);
  for (const n of ["07", "04", "12", "08", "13"]) m.set("FINDING-" + n + "-001", "/findings#FINDING-" + n + "-001");
  return m;
}

export const CANONICAL_ARTIFACT_PATHS = buildCanonicalPathMap();

export function canonicalArtifactPath(id) {
  if (typeof id !== "string") return null;
  if (CANONICAL_ARTIFACT_PATHS.has(id)) return CANONICAL_ARTIFACT_PATHS.get(id);
  const rep = /^REP-(\d{2})-\d{3}$/.exec(id);
  if (rep && INSTRUMENT_PAGE_BY_ENTRY[rep[1]]) return "/research#EXP-" + rep[1] + "-001";
  return null;
}

export function canonicalArtifactUrl(id) {
  const p = canonicalArtifactPath(id);
  return p ? PLATFORM_METADATA.siteUrl + p : null;
}

function artifactUrl(artifact) {
  const canonical = canonicalArtifactUrl(artifact.id);
  if (canonical) return canonical;
  if (typeof artifact.url === "string" && artifact.url.startsWith("https://")) {
    return artifact.url;
  }
  if (typeof artifact.url === "string" && artifact.url.startsWith("/")) {
    return PLATFORM_METADATA.siteUrl + artifact.url;
  }
  throw new Error("no canonical URL for artifact " + String(artifact.id));
}

export function toInvenioRecord(artifact, options = {}) {
  if (!artifact || typeof artifact !== "object") {
    throw new Error("toInvenioRecord requires an artifact object");
  }
  const check = validateArtifact(artifact);
  if (!check.valid) {
    throw new Error("invalid artifact for InvenioRDM export: " + check.errors.join("; "));
  }

  const edges = Array.isArray(options.edges) ? options.edges : [];
  // The landing page documents the artifact; it is not an identical copy, so the
  // self link uses IsDocumentedBy. IsIdenticalTo is reserved for identical copies.
  const relatedIdentifiers = [
    {
      identifier: PLATFORM_METADATA.conceptDoi,
      scheme: "doi",
      relation_type: { id: "issupplementto" },
      resource_type: { id: "software" },
    },
    {
      identifier: PLATFORM_METADATA.baselineVersionDoi,
      scheme: "doi",
      relation_type: { id: "isderivedfrom" },
      resource_type: { id: "software" },
    },
    {
      identifier: artifactUrl(artifact),
      scheme: "url",
      relation_type: { id: "isdocumentedby" },
    },
  ];

  const scientificRelations = [];
  for (const edge of edges) {
    if (!edge || edge.source !== artifact.id) continue;
    if (DATACITE_RELATIONS.indexOf(edge.relation) !== -1) {
      const targetUrl = canonicalArtifactUrl(edge.target);
      if (!targetUrl) {
        throw new Error("no canonical URL for related artifact " + String(edge.target) + " (edge from " + artifact.id + ")");
      }
      relatedIdentifiers.push({
        identifier: targetUrl,
        scheme: "url",
        relation_type: { id: DATACITE_RELATION_MAP[edge.relation] },
      });
    } else if (SCIENTIFIC_RELATIONS.indexOf(edge.relation) !== -1) {
      scientificRelations.push({
        relation: SCIENTIFIC_RELATION_NAMESPACE + ":" + edge.relation,
        target: edge.target,
        rationale: edge.rationale,
      });
    }
  }

  const additionalDescriptions = [];
  if (scientificRelations.length > 0) {
    additionalDescriptions.push({
      type: { id: "methods" },
      description:
        "Namespaced scientific relations (" + SCIENTIFIC_RELATION_NAMESPACE + "): " +
        scientificRelations
          .map((r) => r.relation + " -> " + r.target + " (" + r.rationale + ")")
          .join("; "),
    });
  }
  if (Array.isArray(artifact.limitations) && artifact.limitations.length > 0) {
    additionalDescriptions.push({
      type: { id: "technical-info" },
      description: "Limitations: " + artifact.limitations.join(" "),
    });
  }

  const provenance = {
    baselineVersion: PLATFORM_METADATA.baselineVersion,
    baselineCommit: PLATFORM_METADATA.baselineCommit,
    freezeCommit: PLATFORM_METADATA.freezeCommit,
    zenodoConceptDoi: PLATFORM_METADATA.conceptDoi,
    zenodoVersionDoi: PLATFORM_METADATA.baselineVersionDoi,
    recipeHash:
      (artifact.archivedHashes && artifact.archivedHashes.recipeHash) ||
      artifact.recipeHash ||
      null,
    resultHash:
      (artifact.archivedHashes && artifact.archivedHashes.resultHash) ||
      artifact.resultHash ||
      null,
  };

  const descParts = [];
  for (const field of [artifact.summary, artifact.description, artifact.claim, artifact.statement]) {
    if (typeof field === "string") {
      const trimmed = field.trim();
      if (trimmed.length > 0 && descParts.indexOf(trimmed) === -1) {
        descParts.push(trimmed);
      }
    }
  }
  const descriptionText =
    descParts.length > 0
      ? descParts.join(" ")
      : (artifact.title + " (" + artifact.id + ") in fractals.desync.us.");

  return {
    schema: "https://zenodo.org/schemas/records/record-v1.0.0.json",
    metadata: {
      title: artifact.id + ": " + artifact.title,
      publication_date: options.publicationDate || PLATFORM_METADATA.publicationDate,
      resource_type: RESOURCE_TYPE_MAP[artifact.artifactClass] || { id: "other", title: { en: "Other" } },
      creators: buildCreators(),
      description: descriptionText,
      rights: buildRights(artifact.artifactClass),
      version: artifact.version || PLATFORM_METADATA.baselineVersion,
      languages: [{ id: "eng" }],
      identifiers: [
        {
          scheme: "other",
          identifier: artifact.id,
        },
      ],
      related_identifiers: relatedIdentifiers,
      additional_descriptions: additionalDescriptions,
      subjects: [
        { subject: "computational-mathematics" },
        { subject: "reproducible-research" },
        { subject: artifact.artifactClass },
      ],
    },
    custom_fields: {
      "fractals:schema_version": SCHEMA_VERSION,
      "fractals:artifact_id": artifact.id,
      "fractals:artifact_class": artifact.artifactClass,
      "fractals:outcome": artifact.outcome || null,
      "fractals:evidence_tier": artifact.evidenceTier || null,
      "fractals:scientific_relations": scientificRelations,
      "fractals:provenance": provenance,
    },
  };
}

/* B3: one shared exporter for graph-node exports and finding-card downloads.
 * Looks up the FULL artifact record by ID in research-index.json (all buckets)
 * and passes the complete relationship-graph edge list, so both download paths
 * emit identical, complete metadata. Missing metadata fails visibly (throws).
 */
export const RESEARCH_INDEX_BUCKETS = Object.freeze([
  "studies",
  "instruments",
  "experiments",
  "datasets",
  "assumptions",
  "scenes",
  "findings",
]);

export function indexArtifactsById(researchIndex) {
  if (!researchIndex || typeof researchIndex !== "object") {
    throw new Error("research-index.json metadata is missing or not loaded");
  }
  const map = new Map();
  for (const bucket of RESEARCH_INDEX_BUCKETS) {
    const list = researchIndex[bucket];
    if (!Array.isArray(list)) {
      throw new Error("research-index.json is missing bucket '" + bucket + "'");
    }
    for (const item of list) {
      if (!item || typeof item.id !== "string") {
        throw new Error("research-index.json bucket '" + bucket + "' contains an artifact without an id");
      }
      if (map.has(item.id)) {
        throw new Error("research-index.json contains duplicate artifact id " + item.id);
      }
      map.set(item.id, item);
    }
  }
  return map;
}

export function exportArtifactRecord(artifactId, researchIndex, graph, options = {}) {
  const byId = researchIndex instanceof Map ? researchIndex : indexArtifactsById(researchIndex);
  const artifact = byId.get(artifactId);
  if (!artifact) {
    throw new Error("artifact metadata for " + String(artifactId) + " not found in research-index.json; export aborted");
  }
  const edges = Array.isArray(graph) ? graph : graph && Array.isArray(graph.edges) ? graph.edges : null;
  if (!edges) {
    throw new Error("relationship-graph.json edges are missing; export aborted for " + String(artifactId));
  }
  return toInvenioRecord(artifact, Object.assign({}, options, { edges }));
}

/* M4: explicit receipt-to-artifact mapping. A generated Verification Receipt
 * (REP-##-###) is mapped onto a portable reproduction artifact so it exports
 * cleanly through toInvenioRecord. Throws on malformed receipts.
 */
export function receiptToArtifact(receipt) {
  if (!receipt || typeof receipt !== "object") {
    throw new Error("receiptToArtifact requires a verification receipt object");
  }
  if (typeof receipt.receiptId !== "string" || !/^REP-\d{2}-\d{3}$/.test(receipt.receiptId)) {
    throw new Error("receiptToArtifact: receipt.receiptId must be a REP-##-### ID");
  }
  const state = typeof receipt.verificationState === "string" ? receipt.verificationState : (receipt.exactMatch === true ? "match" : "mismatch");
  const summary =
    "Verification receipt " + receipt.receiptId +
    (receipt.runKey ? " (run " + receipt.runKey + ")" : "") +
    " for " + receipt.experimentId + " against archived dataset " + receipt.datasetId +
    ": verification state " + state +
    ", report status " + (receipt.reportStatus || "unknown") +
    ", executionMode " + ((receipt.environment && receipt.environment.executionMode) || "unknown") +
    ". Live recipeHash " + receipt.recipeHash + " vs archived " + receipt.archivedRecipeHash +
    "; live resultHash " + receipt.liveResultHash + " vs archived " + receipt.archivedResultHash + ".";
  return {
    id: receipt.receiptId,
    artifactClass: "reproduction",
    title: "Verification Receipt " + receipt.receiptId + " for " + receipt.experimentId,
    version: (receipt.buildMeta && receipt.buildMeta.version) || "unknown",
    url: canonicalArtifactPath(receipt.receiptId),
    summary,
    experimentId: receipt.experimentId,
    datasetId: receipt.datasetId,
    findingId: receipt.findingId === undefined ? null : receipt.findingId,
    recipeHash: receipt.recipeHash,
    resultHash: receipt.liveResultHash,
  };
}

export function receiptRelationEdges(receipt) {
  const edges = [
    { source: receipt.receiptId, target: receipt.experimentId, relation: "isDerivedFrom", namespace: "datacite", rationale: "Receipt records a local reproduction of " + receipt.experimentId + "." },
    { source: receipt.receiptId, target: receipt.datasetId, relation: "isDerivedFrom", namespace: "datacite", rationale: "Receipt compares against archived dataset " + receipt.datasetId + "." },
  ];
  if (receipt.findingId) {
    edges.push({ source: receipt.receiptId, target: receipt.findingId, relation: "isReferencedBy", namespace: "datacite", rationale: "Receipt is referenced by finding " + receipt.findingId + "." });
  }
  return edges;
}

export function toInvenioRecordFromReceipt(receipt, options = {}) {
  const artifact = receiptToArtifact(receipt);
  const edges = Array.isArray(options.edges) ? options.edges : receiptRelationEdges(receipt);
  return toInvenioRecord(artifact, Object.assign({}, options, { edges }));
}

export function validateInvenioRecord(record) {
  const errors = [];
  if (!record || typeof record !== "object") {
    return { valid: false, errors: ["record must be an object"] };
  }
  const m = record.metadata;
  if (!m || typeof m !== "object") {
    return { valid: false, errors: ["record.metadata is required"] };
  }
  if (typeof m.title !== "string" || !m.title.length) errors.push("metadata.title is required");
  if (typeof m.publication_date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(m.publication_date)) {
    errors.push("metadata.publication_date must be YYYY-MM-DD");
  }
  if (!m.resource_type || typeof m.resource_type.id !== "string") {
    errors.push("metadata.resource_type.id is required");
  }
  if (!Array.isArray(m.creators) || m.creators.length === 0) {
    errors.push("metadata.creators must be non-empty");
  } else {
    const c = m.creators[0];
    const ids = c && c.person_or_org && c.person_or_org.identifiers;
    const hasOrcid = Array.isArray(ids) && ids.some((x) => x.scheme === "orcid" && x.identifier === PLATFORM_METADATA.author.orcid);
    if (!hasOrcid) errors.push("metadata.creators[0] must include author ORCID " + PLATFORM_METADATA.author.orcid);
  }
  if (!Array.isArray(m.rights) || m.rights.length === 0) {
    errors.push("metadata.rights must be non-empty");
  }
  if (!Array.isArray(m.related_identifiers) || m.related_identifiers.length === 0) {
    errors.push("metadata.related_identifiers must be non-empty");
  }
  const cf = record.custom_fields;
  if (!cf || !isValidArtifactId(cf["fractals:artifact_id"])) {
    errors.push("custom_fields['fractals:artifact_id'] must be a valid portable artifact ID");
  }
  if (!cf || !cf["fractals:provenance"] || cf["fractals:provenance"].zenodoConceptDoi !== PLATFORM_METADATA.conceptDoi) {
    errors.push("custom_fields['fractals:provenance'].zenodoConceptDoi must match Concept DOI");
  }
  return { valid: errors.length === 0, errors };
}
