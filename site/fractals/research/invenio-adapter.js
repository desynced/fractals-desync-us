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

function artifactUrl(artifact) {
  if (typeof artifact.url === "string" && artifact.url.startsWith("https://")) {
    return artifact.url;
  }
  if (typeof artifact.url === "string" && artifact.url.startsWith("/")) {
    return PLATFORM_METADATA.siteUrl + artifact.url;
  }
  return PLATFORM_METADATA.siteUrl + "/research#" + encodeURIComponent(artifact.id);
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
      relation_type: { id: "isidenticalto" },
    },
  ];

  const scientificRelations = [];
  for (const edge of edges) {
    if (!edge || edge.source !== artifact.id) continue;
    if (DATACITE_RELATIONS.indexOf(edge.relation) !== -1) {
      relatedIdentifiers.push({
        identifier: PLATFORM_METADATA.siteUrl + "/research#" + encodeURIComponent(edge.target),
        scheme: "url",
        relation_type: { id: DATACITE_RELATION_MAP[edge.relation] },
      });
    } else if (SCIENTIFIC_RELATIONS.indexOf(edge.relation) !== -1) {
      scientificRelations.push({
        relation: "fractals:" + edge.relation,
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
        "Namespaced scientific relations (fractals-sci): " +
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
