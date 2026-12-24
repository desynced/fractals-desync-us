/* /learn/pqc Post-Quantum Cryptography Academy curriculum data (v1.5 Phase 2).
 * Six progressive stages, one per verified crypto/ZK instrument (07, 09, 11, 12,
 * 13, 14). Every archived hash and baseline metric below is read from or checked
 * against the frozen v1.4.0 baselines in catalog-data.js; nothing is invented.
 * Pure ES module, zero storage, zero network. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { BASELINE_DATASETS, FINDINGS, ATLAS_DATASET_PACKAGE } from "../fractals/research/catalog-data.js";

export const ACADEMY_ID = "ACADEMY-PQC-001";
export const ACADEMY_URL = "/learn/pqc";
export const ATLAS_PACKAGE_ID = ATLAS_DATASET_PACKAGE.id;

const BASELINE_BY_EXP = new Map(BASELINE_DATASETS.map((d) => [d.experimentId, d]));
const FINDING_BY_EXP = new Map(FINDINGS.map((f) => [f.experimentId, f]));

function stage(def) {
  const base = BASELINE_BY_EXP.get(def.experimentId) || null;
  const finding = FINDING_BY_EXP.get(def.experimentId) || null;
  return Object.freeze(Object.assign({}, def, {
    datasetId: base ? base.id : null,
    archivedRecipeHash: base ? base.recipeHash : null,
    archivedResultHash: base ? base.resultHash : null,
    archivedSampleCount: base ? base.sampleCount : null,
    findingId: finding ? finding.id : null,
    findingUrl: finding ? "/findings#" + finding.id : null,
    researchUrl: "/research#" + def.experimentId,
    atlasUrl: "/findings#" + ATLAS_DATASET_PACKAGE.id,
  }));
}

export const PQC_STAGES = Object.freeze([
  stage({
    stageNumber: 1,
    entryNumber: "07",
    instrumentId: "INS-007",
    experimentId: "EXP-07-001",
    entryUrl: "/lwe-lattice-horizon",
    title: "Learning With Errors (LWE) & Lattice Short-Vector Noise Boundaries",
    shortName: "LWE lattices",
    objective:
      "Explain why a lattice decoder can fail for two different reasons: a skewed basis that misleads the decoder, or noise so large that the planted vector is no longer the closest lattice point.",
    intuition:
      "Picture a grid of dots on a plane. A secret message is hidden at one dot, then nudged slightly by random noise. Decoding means finding the nearest dot. If the grid lines you measure along are nearly perpendicular, simple rounding works. If they are stretched and skewed, rounding along those lines can land on the wrong dot even though a better dot exists. And if the noise pushes the point past the halfway line between two dots, even a perfect decoder returns a different dot than the one that was planted.",
    formalLabels:
      "Formal labels: Learning With Errors (LWE), lattice basis, unimodular shear, Babai nearest-plane decoding, Gauss/LLL basis reduction, closest vector problem (CVP), Voronoi cell.",
    failureBoundary:
      "EXP-07-001 sweeps basis skew in {0, 1, 2, 4} and Gaussian noise sigma in {0, 0.15, 0.35} on toy 2D cubic lattices (48 paired decoding instances). Coordinate rounding and unreduced Babai nearest-plane each miss the exact CVP solution in 15/48 instances, while Gauss-reduced Babai misses 0/48. Separately, 8/48 planted vectors are not CVP-optimal because the noise left the Voronoi cell.",
    exercise:
      "Run the frozen recipe and watch the two failure types separate: basis-skew failures disappear after Gauss reduction (reduced Babai CVP failures should be 0), while the planted-vector failures that remain match exact CVP (8), which marks the noise-boundary cases.",
    metrics: [
      { label: "Paired decoding instances", path: ["completedSamples"], format: "int" },
      { label: "Rounding CVP failures", path: ["summary", "pooledDescriptive", "decoders", "rounding", "cvpFailCount"], format: "int", baseline: 15 },
      { label: "Unreduced Babai CVP failures", path: ["summary", "pooledDescriptive", "decoders", "babai", "cvpFailCount"], format: "int", baseline: 15 },
      { label: "Gauss-reduced Babai CVP failures", path: ["summary", "pooledDescriptive", "decoders", "reducedBabai", "cvpFailCount"], format: "int", baseline: 0 },
      { label: "Exact CVP planted-vector failures (noise outside Voronoi cell)", path: ["summary", "pooledDescriptive", "decoders", "exactCvp", "plantedFailCount"], format: "int", baseline: 8 },
    ],
  }),
  stage({
    stageNumber: 2,
    entryNumber: "09",
    instrumentId: "INS-009",
    experimentId: "EXP-09-001",
    entryUrl: "/supersingular-isogeny-expander",
    title: "Supersingular Isogenies & Endomorphism Graph Walks",
    shortName: "Supersingular isogenies",
    objective:
      "Describe how repeated small-degree isogeny steps form a walk on the supersingular graph, and how the spectral gap controls how quickly such walks spread out (mix) over the graph.",
    intuition:
      "Imagine stepping from one elliptic curve to a neighboring curve by a small isogeny, again and again. After a few steps you want your position to look random among all supersingular curves. How fast that happens depends on how well connected the graph is, which is measured by its spectral gap. A larger gap means fewer steps are needed before the walk looks spread out.",
    formalLabels:
      "Formal labels: supersingular elliptic curves, l-isogeny graph, expander graph, Ramanujan bound, spectral gap, total-variation (TV) distance to the stationary distribution, mixing.",
    failureBoundary:
      "EXP-09-001 sweeps primes p in {47, 83, 131} and walk lengths in {2, 4, 8} steps (36 walk trials). It checks the Ramanujan bound on every graph and compares exact TV distances against a 0.15 threshold: the automorphism-weighted walk is within threshold in 6 trials and the uniform walk in 3 trials, so short walks on these small graphs are often still far from mixed.",
    exercise:
      "Run the frozen recipe and compare the within-threshold counts for the automorphism-weighted and uniform walks. Notice that all Ramanujan checks pass even though most short walks have not yet mixed below the TV threshold.",
    metrics: [
      { label: "Walk trials", path: ["completedSamples"], format: "int" },
      { label: "Aut-weighted walks within TV threshold 0.15", path: ["summary", "pooledDescriptive", "autWithinThresholdCount"], format: "int", baseline: 6 },
      { label: "Uniform walks within TV threshold 0.15", path: ["summary", "pooledDescriptive", "unifWithinThresholdCount"], format: "int", baseline: 3 },
      { label: "Empirical walks within TV threshold 0.15", path: ["summary", "pooledDescriptive", "empWithinThresholdCount"], format: "int", baseline: 6 },
      { label: "Minimum Ramanujan margin", path: ["summary", "invariants", "minRamanujanMargin"], format: "num" },
      { label: "All graphs satisfy the Ramanujan bound", path: ["summary", "invariants", "allRamanujanSatisfied"], format: "bool", baseline: true },
    ],
  }),
  stage({
    stageNumber: 3,
    entryNumber: "11",
    instrumentId: "INS-011",
    experimentId: "EXP-11-001",
    entryUrl: "/hqc-syndrome-decoding",
    title: "Hamming Quasi-Cyclic (HQC) & Code-Based Decoding Failure Thresholds",
    shortName: "HQC decoding",
    objective:
      "Identify when iterative binary syndrome decoders fail as the error weight grows, and how those failures compare with an exact maximum-likelihood (ML) decoder.",
    intuition:
      "A codeword is sent with a few bits flipped. The receiver computes a syndrome, a short fingerprint of the errors, and tries to work backward to the flipped bits. Simple iterative decoders flip bits that look suspicious and repeat. When too many bits are flipped, they can settle on a different error pattern, stall, or run out of iterations.",
    formalLabels:
      "Formal labels: quasi-cyclic codes, syndrome decoding, Gallager bit-flipping, min-sum belief propagation (BP), maximum-likelihood decoding, decoding failure rate (DFR).",
    failureBoundary:
      "EXP-11-001 sweeps block lengths n in {13, 19} and error weights in {1, 2, 3} (24 decoding trials). Gallager bit-flipping misses the planted error in 3/24 trials, min-sum BP misses it in 3/24 and fails its syndrome check in 3/24 (all 3 BP runs hit the iteration limit), while exact ML misses the planted error in 1/24.",
    exercise:
      "Run the frozen recipe and compare each decoder against exact ML. Look for the BP trials that stop at MAX_ITERATIONS. Then open sample row 11 (sampleIndex 11, n = 13, planted error weight 3): the planted error has weight 3, the minimum weight found by exact ML is also 3, and there are three tied minimum-weight solutions (mlTieCount = 3). The planted error is itself ML-optimal (plantedIsMlOptimal = true), but the ML decoder selected a different one of the three tied minimum-weight optima, so it is counted as a planted-error miss even though no lower-weight error exists. Compare the displayed metric 'Exact ML planted-error failures' (baseline 1).",
    metrics: [
      { label: "Decoding trials", path: ["completedSamples"], format: "int" },
      { label: "Gallager bit-flipping planted-error failures", path: ["summary", "pooledDescriptive", "decoders", "gallager", "plantedFailCount"], format: "int", baseline: 3 },
      { label: "Min-sum BP planted-error failures", path: ["summary", "pooledDescriptive", "decoders", "minSumBp", "plantedFailCount"], format: "int", baseline: 3 },
      { label: "Min-sum BP syndrome-check failures", path: ["summary", "pooledDescriptive", "decoders", "minSumBp", "syndromeFailCount"], format: "int", baseline: 3 },
      { label: "Min-sum BP runs stopped at MAX_ITERATIONS", path: ["summary", "pooledDescriptive", "bpExecutionStatusCounts", "MAX_ITERATIONS"], format: "int", baseline: 3 },
      { label: "Exact ML planted-error failures", path: ["summary", "pooledDescriptive", "decoders", "exactMl", "plantedFailCount"], format: "int", baseline: 1 },
    ],
  }),
  stage({
    stageNumber: 4,
    entryNumber: "12",
    instrumentId: "INS-012",
    experimentId: "EXP-12-001",
    entryUrl: "/fri-polynomial-folding",
    title: "ZK-STARK / FRI Low-Degree Testing & Proximity Gaps",
    shortName: "FRI low-degree testing",
    objective:
      "Show why a low-degree test needs enough random queries: a corrupted evaluation table can slip past a single FRI query, and a small query count still misses some corruptions.",
    intuition:
      "A prover claims that a long list of values comes from a low-degree polynomial. FRI repeatedly folds the list in half; an honest low-degree list folds down to a constant. A verifier then spot-checks a few random positions. If only a few positions were changed, a single spot-check often lands somewhere untouched and wrongly accepts.",
    formalLabels:
      "Formal labels: Reed-Solomon codes, FRI (Fast Reed-Solomon Interactive Oracle Proof of Proximity), low-degree testing, proximity gap, query checks.",
    failureBoundary:
      "EXP-12-001 sweeps domain sizes in {32, 64} and corruption counts in {0, 4, 12} over the prime field F_65537 (24 instances). 16/24 instances violate the exact Reed-Solomon degree bound. A single verifier query rejects only 6/16 of those violations, and the multi-query fixture (4 queries) rejects 13/16, The 8 zero-corruption control instances are accepted. The missed rejections are missed violations in this fixture only: they are not a protocol soundness result and not a security estimate.",
    exercise:
      "Run the frozen recipe and compare the exact-degree rejection count with the single-query and multi-query rejection counts. The gaps 16 - 6 = 10 and 16 - 13 = 3 count missed violations in this fixture at those query counts; describe them as fixture observations, not as protocol soundness.",
    metrics: [
      { label: "FRI folding instances", path: ["completedSamples"], format: "int" },
      { label: "Exact Reed-Solomon degree-bound violations", path: ["summary", "pooledDescriptive", "exactDegreeRejectCount"], format: "int", baseline: 16 },
      { label: "Single-query rejections", path: ["summary", "pooledDescriptive", "singleQueryRejectCount"], format: "int", baseline: 6 },
      { label: "Multi-query rejections", path: ["summary", "pooledDescriptive", "multiQueryRejectCount"], format: "int", baseline: 13 },
      { label: "Corruptions landing on an alternate codeword", path: ["summary", "pooledDescriptive", "alternateCodewordCount"], format: "int", baseline: 0 },
      { label: "All valid codewords accepted", path: ["summary", "invariants", "allValidCodewordsAccepted"], format: "bool", baseline: true },
    ],
  }),
  stage({
    stageNumber: 5,
    entryNumber: "13",
    instrumentId: "INS-013",
    experimentId: "EXP-13-001",
    entryUrl: "/genus2-richelot-humbert",
    title: "Genus-2 Richelot Isogenies, Kummer Surfaces & Splitting Geometry",
    shortName: "Richelot isogenies",
    objective:
      "Trace Richelot (2,2)-isogeny walks on superspecial genus-2 curves and see how often walks reach the split locus, where the Jacobian splits into a product of elliptic curves.",
    intuition:
      "Genus-2 curves play the role that elliptic curves played in Stage 2, and Richelot isogenies are the steps between them. Most steps land on another genuine genus-2 curve, but some land on a split point that is really two elliptic curves glued together. Those split points sit on a special surface (the Humbert surface) inside the moduli space, which is classically described using Kummer surfaces.",
    formalLabels:
      "Formal labels: genus-2 curves, Jacobians, Richelot (2,2)-isogenies, superspecial abelian surfaces, Humbert surface H_1, split Jacobians E_1 x E_2, Kummer surfaces.",
    failureBoundary:
      "EXP-13-001 sweeps primes p in {11, 19, 23} and walk lengths in {1, 3, 6} steps (36 walk trials). Exact F_p^2 arithmetic verifies 595 smooth genus-2 branches and 122 split (E x E) Humbert branches. Non-backtracking walks hit the Humbert split locus in 15/36 trials, versus 11/36 for uniform walks and 9/36 at step 1.",
    exercise:
      "Run the frozen recipe and compare the Humbert split-locus hit counts for non-backtracking walks, uniform walks, and the step-1 baseline. Check that all 15 symplectic partitions and the dual round-trips verify.",
    metrics: [
      { label: "Richelot walk trials", path: ["completedSamples"], format: "int" },
      { label: "Verified smooth genus-2 branches", path: ["summary", "pooledDescriptive", "verifiedSmoothBranchTotal"], format: "int", baseline: 595 },
      { label: "Split (E x E) Humbert branches", path: ["summary", "pooledDescriptive", "naSplitBranchTotal"], format: "int", baseline: 122 },
      { label: "Non-backtracking walks hitting the split locus", path: ["summary", "pooledDescriptive", "nonBacktrackingHitCount"], format: "int", baseline: 15 },
      { label: "Uniform walks hitting the split locus", path: ["summary", "pooledDescriptive", "uniformHitCount"], format: "int", baseline: 11 },
      { label: "Uniform step-1 split-locus hits", path: ["summary", "pooledDescriptive", "uniformStep1HitCount"], format: "int", baseline: 9 },
    ],
  }),
  stage({
    stageNumber: 6,
    entryNumber: "14",
    instrumentId: "INS-014",
    experimentId: "EXP-14-001",
    entryUrl: "/multivariate-quadric-trapdoor",
    title: "Multivariate Quadratic (UOV / MAYO) Trapdoor & Rank-Collapse Geometry",
    shortName: "UOV / MAYO trapdoors",
    objective:
      "Explain how the secret Oil subspace turns a hard system of quadratic equations into an easy linear one, and when the linear system loses full rank and must be retried.",
    intuition:
      "The public key is a set of tangled quadratic equations. The secret is a hidden subspace, called Oil, on which all the quadratic terms vanish. Knowing it, the signer fixes the other variables and solves a plain linear system. A linear system that is rank deficient is not necessarily inconsistent: it can be consistent and have more than one solution, or it can be inconsistent. This demo applies its own retry rule: if the first vinegar choice does not give a full-rank system that solves on the first try, it picks new random vinegar values and tries again, up to the configured retry limit.",
    formalLabels:
      "Formal labels: multivariate quadratic (MQ) problem, Unbalanced Oil and Vinegar (UOV), MAYO, Oil and Vinegar subspaces, linear-system rank, rank collapse, vinegar retries.",
    failureBoundary:
      "EXP-14-001 sweeps scheme mode in {uov, mayo} and field sizes q in {17, 31} (24 system instances). The first vinegar choice gives a full-rank linear system in 23/24 instances and solves on the first try in 23/24; with retries, 24/24 are solved and 24/24 pass public verification.",
    exercise:
      "Run the frozen recipe and find the single instance where the first vinegar choice is rank deficient (sample row 1, sampleIndex 1, uov mode, q = 17: firstTryFullRank = false, attemptsUsed = 2). Confirm that the retry rule recovers it (Solved after retries = 24) and that every solved instance passes public verification (Public verification passes = 24). Note that the unwhipped rank is also deficient in all 12 MAYO instances, which the demo handles separately from the first-try vinegar system.",
    metrics: [
      { label: "Quadratic system instances", path: ["completedSamples"], format: "int" },
      { label: "First-try full-rank linear systems", path: ["summary", "pooledDescriptive", "firstTryFullRankCount"], format: "int", baseline: 23 },
      { label: "First-try solved instances", path: ["summary", "pooledDescriptive", "firstTrySolvedCount"], format: "int", baseline: 23 },
      { label: "Solved after retries", path: ["summary", "pooledDescriptive", "retrySolvedCount"], format: "int", baseline: 24 },
      { label: "Public verification passes", path: ["summary", "pooledDescriptive", "publicVerifyPassCount"], format: "int", baseline: 24 },
    ],
  }),
]);

export const HONEST_FRAMING = Object.freeze({
  heading: "Scope and Honest Verification Framing",
  deterministic: Object.freeze([
    "(a) Deterministically verified bit-for-bit: the frozen v1.4.0 recipes EXP-07-001, EXP-09-001, EXP-11-001, EXP-12-001, EXP-13-001, and EXP-14-001 are reduced-scale exact-arithmetic and IEEE-754 models. Historical archived statement: the Node CLI, Chromium, and WebKit produced identical SHA-256 recipe and result hashes for all 15 recipes (recorded in docs/EXPERIMENT-METHODS.md), and each stage reproduction on this page recomputes those hashes locally and compares them with the archived v1.4.0 values.",
    "Independent Python cross-checks exist for each of the 6 experiments, and lean/FractalsProofs.lean declares theorems only for Entries 07, 10, 11, and 14 (unimodular shear determinants, Vieta/Fricke invariance, GF(2) syndrome linearity, and integer UOV Oil identities; the Entry 14 theorems are integer identities, not finite-field proofs). Entries 09, 12, and 13 have no corresponding Lean theorem; the Lean proofs do not cover the full experiments.",
  ]),
  illustrative: Object.freeze([
    "(b) Visual and illustrative: the WebGL2 instruments linked from each stage draw schematic or real-valued slices of the underlying objects. They are pictures for intuition; their pixels are not part of any hash comparison and are not evidence for the measured counts.",
  ]),
  notClaimed: Object.freeze([
    "(c) Not claimed: these educational and structural probes are reduced-parameter instruments. They are not production NIST ML-KEM, HQC, MAYO, or STARK implementations, they do not use cryptographic parameter sizes, and they are not security proofs or security estimates for any cryptosystem.",
    "Measured run durations depend on the local device. A matching receipt shows that this browser reproduced the archived hashes; it does not certify any external implementation.",
  ]),
});

export function readPath(obj, path) {
  let cur = obj;
  for (const key of path || []) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[key];
  }
  return cur;
}

export function getStageByNumber(n) {
  return PQC_STAGES.find((s) => s.stageNumber === n) || null;
}
