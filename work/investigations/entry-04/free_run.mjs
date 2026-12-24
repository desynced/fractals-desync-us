// INV-04-002 (methodVersion 1.0.0): compare the four calculation paths for the
// four N = 40 witness points of the Entry 04 guided investigation.
//
// Run from the repository root:
//
//     node work/investigations/entry-04/free_run.mjs
//
// Paths, kept separate and never substituted for one another:
//   1. free-running Float64 orbit   (environment dependent; reported, never
//                                   asserted as a bit-exact fixture)
//   2. constrained exact-cycle Float64 (derivative products on the known
//                                   alternating pair; sign pattern asserted)
//   3. high-precision reference    (mpmath 115-digit direct SVD, recorded in
//                                   entry04_check.py --svd)
//   4. exact Q(sqrt(2)) certificate (orbit_check.py / entry04_check.py)
//
// Direct ES module imports of the repository instrument; no vendored copies.
import {
  evalQuatJuliaMembershipF64 as classify,
  quatStepF64 as step,
  mat4MulF64 as mul,
  quatDiffMatrix as jac,
  singularValues4x4 as sv,
} from "../../../site/fractals/experiments/entries/exp04_quat_julia.js";
import assert from "node:assert/strict";

const A = 1 + Math.SQRT2, X = A ** 3 - 1;
const WITNESS_COS = [0.01, 0, -1 / 80, -1 / 25];
const CERTIFIED_ABOVE_19 = [false, true, false, true];
// Path 3: recorded mpmath (115 decimal digits) normalized scores, percent.
// High-precision reference values for orientation only, not Float64 fixtures.
const HIGH_PRECISION_PERCENT = [16.17252753916445956097, 19.07005898097240491412, 18.8713635156528189602, 20.82407980727245787068];
const CYCLE_VS_REFERENCE_TOL_PERCENT = 1e-9;

console.log("Node", process.version, "| INV-04-002 free-run comparison, standard JS Math functions");
console.log("point,cosine,steps,escaped,maxRadius,finalDrift,bailoutRadius,constrainedCyclePercent,freeRunPercent,highPrecisionRefPercent,exactCertificate");
let failures = 0;
for (const [j, t] of WITNESS_COS.entries()) {
  const angle = Math.acos(t) * 180 / Math.PI, h = angle * Math.PI / 360;
  const u = Math.sqrt(X) * Math.cos(h), v = Math.sqrt(X) * Math.sin(h);
  const start = [-0.5, u / 2, v / 2, 0], other = [-0.5, u / 2, -v / 2, 0], c = [(X - 3) / 4, u, 0, 0];

  // Path 2: constrained exact-cycle Float64.
  const T = mul(jac(other), jac(start)).map((row) => row.map((z) => z / (A * A)));
  let P = T;
  for (let k = 1; k < 20; k++) P = mul(T, P);
  const stable = 100 / sv(P).sigmaMax;
  const signOk = (stable > 19) === CERTIFIED_ABOVE_19[j];
  const refOk = Math.abs(stable - HIGH_PRECISION_PERCENT[j]) < CYCLE_VS_REFERENCE_TOL_PERCENT;
  if (!signOk || !refOk) failures++;

  // Path 1: free-running Float64 orbit through the instrument's membership loop.
  const result = classify(start, c, 40);
  let q = start.slice(), J = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]], d = 1, max = 0;
  for (let k = 0; k <= result.steps; k++) {
    max = Math.max(Math.hypot(...q), max);
    if (k === result.steps) break;
    J = mul(jac(q), J);
    d *= 2 * Math.sqrt(q[0] ** 2 + q[1] ** 2 + q[2] ** 2 + q[3] ** 2);
    q = step(q, c);
  }
  const completed = result.status === "OK" && !result.escaped && result.steps === 40;
  if (!completed) failures++;
  const free = completed ? 100 * d / (sv(J).sigmaMax * A ** 20) : null;
  const drift = Math.hypot(...q.map((z, i) => z - start[i]));
  console.log([
    "ABCD"[j], t, result.steps, result.escaped, max, drift, 4,
    stable,
    Number.isFinite(free) ? free : "UNRESOLVED",
    HIGH_PRECISION_PERCENT[j],
    CERTIFIED_ABOVE_19[j] ? "> 19% (exact)" : "< 19% (exact)",
  ].join(","));
}
console.log("Note: free-run Float64 values depend on the JS engine and platform; they are observations, not fixtures.");
console.log("Note: completing 40 steps without bailout does not mean the free-running orbit stayed on the exact two-cycle (see finalDrift).");
assert.equal(failures, 0, "constrained-cycle sign/reference check or 40-step completion failed");
console.log("PASS free_run: 4/4 witnesses completed 40 steps; constrained-cycle signs match the exact certificate (< 19%, > 19%, < 19%, > 19%)");
