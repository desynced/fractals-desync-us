/* Research experiment registry for fractals.desync.us v1.4.
 * Lists the 14 planned research experiments (EXP-01-001 .. EXP-14-001), one per
 * directory entry in ../registry.js, plus the deterministic smoke fixture
 * EXP-00-SMOKE used for engine verification in Packet P1.
 * Pure ES module (Node + browser). Bare relative imports only. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import { fractals } from "../registry.js";

export const EXPERIMENT_STATUSES = Object.freeze([
  "PASS",
  "FAIL",
  "SKIPPED",
  "UNSUPPORTED",
  "NOT_IMPLEMENTED",
  "INCONCLUSIVE",
  "INCOMPLETE",
]);

/* Static per-entry research experiment metadata. The entry fields
 * (entryNumber, slug, title, entryUrl) are read from ../registry.js so the
 * two registries cannot drift. Backends and budgets describe the planned
 * implementation; every research experiment stays NOT_IMPLEMENTED until its
 * packet lands (P2 / P5 flagships, later packets for the rest).
 */
const RESEARCH_PLAN = [
  { n: "01", scopeTag: "limit-set-geometry", backends: ["cpu-f64", "cpu-mpmath"], plannedPacket: "later" },
  { n: "02", scopeTag: "orbit-dynamics", backends: ["cpu-f64"], plannedPacket: "later" },
  { n: "03", scopeTag: "escape-time-distance", backends: ["cpu-f64", "webgl2-f32"], plannedPacket: "later" },
  { n: "04", scopeTag: "escape-time-distance", backends: ["cpu-f64", "webgl2-f32"], plannedPacket: "later" },
  { n: "05", scopeTag: "sphere-inversion-geometry", backends: ["cpu-f64", "cpu-mpmath"], plannedPacket: "later" },
  { n: "06", scopeTag: "modular-group-geometry", backends: ["cpu-f64", "cpu-exact"], plannedPacket: "later" },
  { n: "07", scopeTag: "lattice-decoding", backends: ["cpu-f64", "cpu-exact"], plannedPacket: "P5" },
  { n: "08", scopeTag: "delay-embedding-dynamics", backends: ["cpu-f64"], plannedPacket: "later" },
  { n: "09", scopeTag: "isogeny-graph", backends: ["cpu-exact", "cpu-f64"], plannedPacket: "P2" },
  { n: "10", scopeTag: "trace-map-surface", backends: ["cpu-f64", "cpu-mpmath"], plannedPacket: "later" },
  { n: "11", scopeTag: "syndrome-decoding", backends: ["cpu-exact"], plannedPacket: "later" },
  { n: "12", scopeTag: "polynomial-folding", backends: ["cpu-exact"], plannedPacket: "later" },
  { n: "13", scopeTag: "genus2-isogeny-graph", backends: ["cpu-exact", "cpu-f64"], plannedPacket: "later" },
  { n: "14", scopeTag: "multivariate-quadric", backends: ["cpu-exact", "cpu-f64"], plannedPacket: "later" },
];

const DEFAULT_RESEARCH_BUDGET = Object.freeze({
  maxSweepPoints: 10000,
  maxSamples: 1000000,
  maxReplicates: 1000,
  maxWallMs: 120000,
});

function entryForIndex(n) {
  return fractals.find((f) => f.index === n) || null;
}

function buildResearchExperiment(plan) {
  const entry = entryForIndex(plan.n);
  if (!entry) {
    throw new Error("experiments/registry.js: no directory entry with index " + plan.n);
  }
  return Object.freeze({
    id: "EXP-" + plan.n + "-001",
    entryNumber: plan.n,
    entryId: entry.id,
    slug: entry.slug,
    title: entry.title,
    entryUrl: "/" + entry.slug,
    scopeTag: plan.scopeTag,
    backends: Object.freeze(plan.backends.slice()),
    defaultBudget: DEFAULT_RESEARCH_BUDGET,
    status: "NOT_IMPLEMENTED",
    isSmokeFixture: false,
    extensions: Object.freeze({ plannedPacket: plan.plannedPacket }),
  });
}

export const RESEARCH_EXPERIMENTS = Object.freeze(RESEARCH_PLAN.map(buildResearchExperiment));

/* Deterministic math smoke fixture for P1 engine verification.
 * For sample i with sweep value x: u = prng float in [0, 1);
 * y = x * x + 0.5 * u. The runner (P1b) computes summary statistics of y.
 * It is never listed as a research result.
 */
export const SMOKE_EXPERIMENT = Object.freeze({
  id: "EXP-00-SMOKE",
  entryNumber: null,
  entryId: null,
  slug: null,
  title: "Deterministic Engine Smoke Fixture",
  entryUrl: null,
  scopeTag: "engine-smoke",
  backends: Object.freeze(["cpu-f64"]),
  defaultBudget: Object.freeze({
    maxSweepPoints: 10000,
    maxSamples: 1000000,
    maxReplicates: 1000,
    maxWallMs: 30000,
  }),
  status: "PASS",
  isSmokeFixture: true,
  definition: Object.freeze({
    formula: "y = x * x + 0.5 * u, u = nextFloat() from deriveSampleSeed(recipeHash, sweepIndexTuple, replicateIndex)",
    defaultSeed: 12345,
  }),
  extensions: Object.freeze({ plannedPacket: "P1" }),
});

export function listResearchExperiments() {
  return RESEARCH_EXPERIMENTS.slice();
}

export function listAllExperiments(options) {
  const includeSmoke = !!(options && options.includeSmoke);
  const out = RESEARCH_EXPERIMENTS.slice();
  if (includeSmoke) out.push(SMOKE_EXPERIMENT);
  return out;
}

export function getExperimentById(id) {
  if (typeof id !== "string") return null;
  if (id === SMOKE_EXPERIMENT.id) return SMOKE_EXPERIMENT;
  return RESEARCH_EXPERIMENTS.find((e) => e.id === id) || null;
}
