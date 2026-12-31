/* Guided-discovery investigation catalog for fractals.desync.us v1.5.x.
 * Separate from catalog-data.js on purpose: investigations carry their own
 * versioned method identity and never reuse frozen v1.4.0 EXP-* report hashes.
 * Keeping them out of the v1.5.0 registry projections leaves the 68-node
 * research graph and the 15 frozen v1.4.0 baseline hashes unchanged.
 * Pure ES module. Zero DOM, zero storage. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

export const INVESTIGATION_ID_PATTERN = /^INV-\d{2}-\d{3}$/;

export const INVESTIGATION_CLAIM_STATUSES = Object.freeze([
  "derived proposition awaiting review",
  "open question",
]);

export const INVESTIGATIONS = Object.freeze([
  {
    id: "INV-04-002",
    artifactClass: "investigation",
    entryNumber: "04",
    methodVersion: "1.0.0",
    title: "Entry 04 Guided Discovery: when the scalar stretch estimate loses the orbit",
    url: "/learn/investigate/entry-04/",
    instrumentId: "INS-004",
    relatedExperimentId: "EXP-04-001",
    relationshipNote:
      "INV-04-002 uses the EXP-04-001 instrument code and its 24 seeded probe inputs with custom depths. It is a separate investigation with its own method identity and does not reuse any EXP-04-001 recipe or report hash.",
    findingIds: Object.freeze(["FINDING-04-002"]),
    proofPath: "docs/investigations/entry-04/proof.md",
    priorArt: Object.freeze([
      "Shizuo Nakane, Dynamics of a family of quadratic maps in the quaternion space, Academic Reports, Faculty of Engineering, Tokyo Institute of Polytechnics 25(1), 1-5 (2002): general quaternionic two-cycle family (p. 4, before Lemma 4.4), real derivative and invariant planes. The two-cycle family used in Entry 04 is this known family; it is not claimed as new.",
      "Shizuo Nakane, Dynamics of a family of quadratic maps in the quaternion space, Internat. J. Bifur. Chaos 15(8), 2535-2543 (2005), doi 10.1142/S0218127405013460: longer article with the same title; full-text check still outstanding.",
    ]),
    verificationScripts: Object.freeze([
      "work/investigations/entry-04/generate_pilot.mjs",
      "work/investigations/entry-04/verify.py",
      "work/investigations/entry-04/orbit_check.py",
      "work/investigations/entry-04/entry04_check.py",
      "work/investigations/entry-04/free_run.mjs",
    ]),
    stages: Object.freeze([
      "01 PROBE",
      "02 EXPLAIN",
      "03 ORBIT",
      "04 INSPECT",
      "05 BAILOUT & DRIFT",
      "06 EXPLORE",
    ]),
  },
  {
    id: "INV-08-002",
    artifactClass: "investigation",
    entryNumber: "08",
    methodVersion: "1.2.0",
    title: "Entry 08 Guided Discovery: Delay History and Cubic Hermite DDE",
    url: "/learn/investigate/entry-08/",
    instrumentId: "INS-008",
    relatedExperimentId: "EXP-08-001",
    relationshipNote:
      "INV-08-002 compares the custom runner legacy frozen-delay method (MG-FROZEN-08-v1, 1.1.0) against the cubic Hermite DDE method (MG-HERMITE-08-v2, 1.2.0) without modifying frozen EXP-08-001.",
    status: "derived proposition awaiting review",
  },
]);

export const INVESTIGATION_FINDINGS = Object.freeze([
  {
    id: "FINDING-04-002",
    artifactClass: "finding",
    investigationId: "INV-04-002",
    methodVersion: "1.0.0",
    entryNumber: "04",
    title: "Scalar stretch overestimate on quaternion quadratic orbits: sharp two-cycle bound, third-step criterion, and a 40-step secondary feature",
    claimStatus: "derived proposition awaiting review",
    url: "/learn/investigate/entry-04/",
    claim:
      "For F(q) = q^2 + c on the quaternions, the scalar product d_n overestimates the operator norm of the real 4x4 derivative J_n by a ratio R_n that is exactly 1 through step 2 (when d_n > 0), and for n >= 3 equals 1 exactly iff Re(q_0) = 0 or q_0 commutes with c. On a constructed two-cycle with A = 1 + sqrt(2), R_8 = 17 + 12 sqrt(2), the sharp upper bound for that family. At N = 40 the normalized score at cos(theta) in {1/100, 0, -1/80, -1/25} is below, above, below, above 19 percent, certifying a secondary feature.",
    evidenceClassification: Object.freeze({
      claimStatus: "derived proposition awaiting review",
      formalProofStatus: "partial-integer-domain",
      leanStatus: "Lean checks six exact statements over integer quaternions for FINDING-04-002. The real-valued derivation, cycle certificates and floating-point implementation have separate evidence. External review remains open.",
      symbolicCheck: "paper proof + SymPy / exact rational arithmetic",
      numericalCheck: "Float64 instrument evaluation and constrained exact-cycle Float64 derivative products (tolerance-based)",
      highPrecisionCheck: "optional mpmath 115-digit direct SVD cross-check",
      peerReviewStatus: "external review and prior-art search open",
      priorArtNote: "The underlying quaternionic two-cycle family is due to Nakane (2002). Candidate contributions are the finite-time stretch bound, the third-step criterion, the saturation at multiples of eight, and the 40-step non-unimodality certificate; all remain a derived proposition awaiting review.",
      newTheoremClaim: false,
    }),
    limitations: Object.freeze([
      "R_n is undefined when d_n = 0; statements assume d_n > 0.",
      "The bound 17 + 12 sqrt(2) is a maximum for the constrained fixed-norm two-cycle family at depth eight, not a global maximum over all quaternion maps.",
      "The secondary-feature certificate does not locate the turning points, prove uniqueness, or settle the limiting scaling.",
      "Free-running Float64 orbit values are environment dependent and are not bit-exact fixtures.",
      "Derivative comparisons do not imply surface distance or rendered-image error factors.",
    ]),
  },
]);

export function validateInvestigationCatalog(investigations = INVESTIGATIONS, findings = INVESTIGATION_FINDINGS) {
  const errors = [];
  const ids = new Set();
  for (const inv of investigations) {
    if (!INVESTIGATION_ID_PATTERN.test(inv.id)) errors.push("invalid investigation id " + inv.id);
    if (ids.has(inv.id)) errors.push("duplicate investigation id " + inv.id);
    ids.add(inv.id);
    if (!/^\d+\.\d+\.\d+$/.test(inv.methodVersion)) errors.push(inv.id + " methodVersion must be semver");
  }
  const fids = new Set();
  for (const f of findings) {
    if (!/^FINDING-\d{2}-\d{3}$/.test(f.id)) errors.push("invalid finding id " + f.id);
    if (fids.has(f.id)) errors.push("duplicate finding id " + f.id);
    fids.add(f.id);
    if (!ids.has(f.investigationId)) errors.push(f.id + " references unknown investigation");
    if (INVESTIGATION_CLAIM_STATUSES.indexOf(f.claimStatus) === -1) errors.push(f.id + " unknown claimStatus");
    const ev = f.evidenceClassification || {};
    for (const k of ["claimStatus", "formalProofStatus", "leanStatus", "symbolicCheck"]) {
      if (typeof ev[k] !== "string" || !ev[k]) errors.push(f.id + " missing evidenceClassification." + k);
    }
    if (f.archivedHashes !== undefined) errors.push(f.id + " must not carry archivedHashes from a frozen baseline report");
    const text = JSON.stringify(f);
    if (/[0-9a-f]{64}/.test(text)) errors.push(f.id + " must not embed 64-hex report hashes");
  }
  return { valid: errors.length === 0, errors };
}
