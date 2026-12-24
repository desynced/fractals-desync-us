/* INV-04-002 (methodVersion 1.0.0) calculation helpers for the Entry 04
 * guided discovery lesson. Direct ES module imports of the repository
 * instrument code; no vendored or line-sliced copies.
 *
 * Four calculation paths are kept separate and never substituted:
 *   1. free-running Float64 orbit (environment dependent; observation only)
 *   2. constrained exact-cycle Float64 (derivative products on the known pair)
 *   3. high-precision reference (recorded mpmath 115-digit direct SVD)
 *   4. exact Q(sqrt(2)) certificate (recorded rational sign tests)
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import {
  finiteDiffJacobianCheck,
  quatStepF64,
  quatDiffMatrix,
  mat4MulF64,
  singularValues4x4,
  evalQuatJuliaMembershipF64,
  EXP04_C_PRESETS,
} from "../../fractals/experiments/entries/exp04_quat_julia.js";
import { createPrng } from "../../fractals/experiments/prng.js";

export const INV_ID = "INV-04-002";
export const METHOD_VERSION = "1.0.0";
export const FINDING_ID = "FINDING-04-002";

export const GAP_TOLERANCE = 1e-10;
export const A_CONST = 1 + Math.SQRT2;
export const X_CONST = A_CONST ** 3 - 1;
export const PEAK_DEGREES = Math.acos((A_CONST * A_CONST - 3 * A_CONST) / X_CONST) * 180 / Math.PI;
export const BAILOUT_RADIUS = 4;

/* The 24 seeded EXP-04-001 probe inputs (seeds, c presets, slice levels).
 * Seed inputs only; no EXP-04-001 report hash is attached. */
export const PROBE_SEEDS = Object.freeze([
  [0, "0d1161ddcd6f402f", "classic", 0], [1, "d119c2f8020744f7", "classic", 0],
  [2, "bbe62f224d4e22d0", "classic", 0], [3, "c9bcf3307a7574d9", "classic", 0],
  [4, "7756ea915e769fc6", "classic", 0.25], [5, "b04b4e99f5315094", "classic", 0.25],
  [6, "67561c61f20a6bb4", "classic", 0.25], [7, "d075bb84d83be83f", "classic", 0.25],
  [8, "ed73a8e2613cbd90", "spiral", 0], [9, "0ff03c943389eeb0", "spiral", 0],
  [10, "39afbc00cc9e2dd9", "spiral", 0], [11, "6bbbe66c9f09a5c7", "spiral", 0],
  [12, "0ea288e253e01986", "spiral", 0.25], [13, "8e22388b70720435", "spiral", 0.25],
  [14, "e692622228248d0d", "spiral", 0.25], [15, "7b6a3915c10a3cad", "spiral", 0.25],
  [16, "02d12569380bbb41", "dust", 0], [17, "7ec4f0310e8a256f", "dust", 0],
  [18, "c3fdae7c3368b119", "dust", 0], [19, "5e1b199444c3aaf2", "dust", 0],
  [20, "dc4dbe2f1cb77985", "dust", 0.25], [21, "80405497537c25ba", "dust", 0.25],
  [22, "c090f5708d81da3c", "dust", 0.25], [23, "242a383ede95bd67", "dust", 0.25],
].map((r) => Object.freeze({ id: r[0], seed: r[1], cPreset: r[2], sliceZ: r[3] })));

export const WITNESSES = Object.freeze([
  { label: "A", cosText: "1/100", cos: 0.01 },
  { label: "B", cosText: "0", cos: 0 },
  { label: "C", cosText: "-1/80", cos: -1 / 80 },
  { label: "D", cosText: "-1/25", cos: -1 / 25 },
].map((w) => Object.freeze(Object.assign(w, { degrees: Math.acos(w.cos) * 180 / Math.PI }))));

/* Path 4: exact Q(sqrt(2)) certificate results (entry04_check.py). */
export const EXACT_CERTIFICATE = Object.freeze({
  thresholdPercent: 19,
  above: Object.freeze([false, true, false, true]),
  signs: Object.freeze([
    Object.freeze([-1, -1, -1]), Object.freeze([1, 1, 1]),
    Object.freeze([1, 1, -1]), Object.freeze([1, 1, 1]),
  ]),
  radiusSquaredText: "(7 + 5 sqrt(2))/4",
  radiusSquaredApprox: (7 + 5 * Math.SQRT2) / 4,
  steps: 40,
});

/* Path 3: recorded high-precision reference (mpmath, 115 decimal digits,
 * direct SVD), normalized score in percent at N = 40. */
export const HIGH_PRECISION_PERCENT = Object.freeze([
  16.17252753916445956097,
  19.07005898097240491412,
  18.8713635156528189602,
  20.82407980727245787068,
]);

/* Sample 02 / 11 precision facts from the exact checks. */
export const SAMPLE_FACTS = Object.freeze({
  sample02DecimalMinor: "0",
  sample02Binary64Minor: "-2^-56",
  sample02HighPrecisionExcess: "1.3957e-33",
});

export function buildProbes() {
  return PROBE_SEEDS.map((s) => {
    const rng = createPrng(s.seed);
    const v = () => (rng.nextInt(121) - 60) / 100;
    return { id: s.id, seed: s.seed, cPreset: s.cPreset, q: [v(), v(), v(), s.sliceZ], c: EXP04_C_PRESETS[s.cPreset].slice() };
  });
}

export function ratioAt(q, c, n) {
  const r = finiteDiffJacobianCheck(q, c, n);
  if (r.status !== "OK" || !(r.scalarOverestRatio > 0)) return { status: "UNRESOLVED", ratio: null };
  return { status: "OK", ratio: r.scalarOverestRatio, sigmaMax: r.sigmaMax };
}

export function probeDepth(probes, n) {
  const readings = probes.map((p) => {
    const r = ratioAt(p.q, p.c, n);
    return { id: p.id, q: p.q.slice(), c: p.c.slice(), ratio: r.ratio, status: r.status, gap: r.ratio !== null && r.ratio > 1 + GAP_TOLERANCE };
  });
  return { depth: n, readings, gaps: readings.filter((x) => x.gap).length, exceptions: readings.filter((x) => x.ratio !== null && !x.gap).map((x) => x.id) };
}

/* Offset: sample 02 moves the j coordinate, sample 11 moves the real coordinate. */
export function offsetProbe(probe, delta) {
  const q = probe.q.slice();
  q[probe.id === 2 ? 2 : 0] += delta;
  const r = ratioAt(q, probe.c, 3);
  return { q, c: probe.c.slice(), ratio: r.ratio, status: r.status };
}

export function cycleState(deg) {
  const h = deg * Math.PI / 360;
  const u = deg === 180 ? 0 : Math.sqrt(X_CONST) * Math.cos(h);
  const v = Math.sqrt(X_CONST) * Math.sin(h);
  return { q: [-0.5, u / 2, v / 2, 0], q2: [-0.5, u / 2, -v / 2, 0], c: [(X_CONST - 3) / 4, u, 0, 0] };
}

/* Path 2: constrained exact-cycle Float64 normalized score S = R_n / A^(n/2). */
export function constrainedNormalized(deg, n) {
  if (n % 2 !== 0) throw new Error("constrained cycle path needs even depth");
  const p = cycleState(deg);
  const T = mat4MulF64(quatDiffMatrix(p.q2), quatDiffMatrix(p.q)).map((r) => r.map((x) => x / (A_CONST * A_CONST)));
  let M = T;
  for (let j = 1; j < n / 2; j++) M = mat4MulF64(T, M);
  const sv = singularValues4x4(M);
  if (!["OK", "SIGMA_MIN_UNRESOLVED"].includes(sv.status) || !(sv.sigmaMax > 0)) return { status: "UNRESOLVED", score: null };
  return { status: "OK", score: 1 / sv.sigmaMax };
}

export function constrainedRatio(deg, n) {
  const s = constrainedNormalized(deg, n);
  return s.score === null ? null : s.score * A_CONST ** (n / 2);
}

/* Path 1: free-running Float64 orbit. Environment dependent. */
export function freeRunOrbit(deg, n) {
  const p = cycleState(deg);
  const result = evalQuatJuliaMembershipF64(p.q, p.c, n);
  let q = p.q.slice();
  let J = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  let d = 1, maxRadius = 0;
  for (let k = 0; k <= result.steps; k++) {
    maxRadius = Math.max(Math.hypot(q[0], q[1], q[2], q[3]), maxRadius);
    if (k === result.steps) break;
    J = mat4MulF64(quatDiffMatrix(q), J);
    d *= 2 * Math.hypot(q[0], q[1], q[2], q[3]);
    q = quatStepF64(q, p.c);
  }
  const completed = result.status === "OK" && !result.escaped && result.steps === n;
  const sv = singularValues4x4(J);
  const ratio = completed && sv.sigmaMax > 0 ? d / sv.sigmaMax : null;
  const drift = Math.hypot(q[0] - p.q[0], q[1] - p.q[1], q[2] - p.q[2], q[3] - p.q[3]);
  return {
    path: "free-running Float64 orbit",
    status: completed ? "OK" : (result.escaped ? "ESCAPED" : "INCOMPLETE"),
    steps: result.steps,
    escaped: !!result.escaped,
    maxRadius,
    finalDrift: drift,
    ratio,
    normalizedPercent: ratio === null ? null : 100 * ratio / A_CONST ** (n / 2),
  };
}

export function witnessComparison(n = 40) {
  return WITNESSES.map((w, j) => {
    const cyc = constrainedNormalized(w.degrees, n);
    const free = freeRunOrbit(w.degrees, n);
    return {
      label: w.label,
      cosText: w.cosText,
      degrees: w.degrees,
      constrainedCyclePercent: cyc.score === null ? null : 100 * cyc.score,
      freeRun: free,
      highPrecisionPercent: n === 40 ? HIGH_PRECISION_PERCENT[j] : null,
      exactCertificate: n === 40 ? (EXACT_CERTIFICATE.above[j] ? "> 19%" : "< 19%") : null,
      exactSigns: n === 40 ? EXACT_CERTIFICATE.signs[j].slice() : null,
    };
  });
}

export function sweep(lo, hi, step, fn) {
  const out = [];
  const count = Math.round((hi - lo) / step);
  for (let i = 0; i <= count; i++) {
    const x = Number((lo + i * step).toFixed(6));
    out.push([x, fn(x)]);
  }
  return out;
}

export function localPeaks(data) {
  const peaks = [];
  for (let i = 1; i < data.length - 1; i++) {
    if (data[i - 1][1] < data[i][1] && data[i + 1][1] < data[i][1]) peaks.push(data[i]);
  }
  return peaks;
}
