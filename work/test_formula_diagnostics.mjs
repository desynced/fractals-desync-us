// Independent checks of the geometry diagnostics, not the frozen research kernels.
import { fileURLToPath, pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const load = (p) => import(pathToFileURL(path.join(root, p)).href);
const { runKernel, resolveEntry } = await load("cli/kernels.mjs");
const { tropicalPoly } = await load("site/fractals/tropical-padic-tree/math.js");
const tests = [];
const scalar = resolveEntry("02");
const divergent = runKernel(scalar, {}, 1);
assert.equal(divergent.diverged, true);
assert.equal(divergent.reliabilityStatus, "caution");
assert.deepEqual([divergent.x, divergent.y, divergent.r], [null, null, null]);
const short = runKernel(scalar, { maxIter: 4 }, 1);
assert.equal(short.diverged, false);
assert.equal(short.reliabilityStatus, "nominal");
assert.ok(Number.isFinite(short.r));
assert.equal(short.heuristicNumericalSensitivity, divergent.heuristicNumericalSensitivity);
function check(label, actual, expected) {
  const ok = Number.isFinite(actual) && Math.abs(actual - expected) < 1e-10;
  console.log(ok ? "PASS" : "FAIL", label, actual, expected);
  tests.push(ok);
}
for (let y = 0; y <= 2; y++) {
  const r = tropicalPoly(0.30, y / 100, 0);
  check("ridge value " + y, r.value, Math.max(32 - y, 30 + y) / 100);
  check("gap " + y, r.ridgeGap, Math.abs(2 - 2 * y) / 100);
}
for (const iters of [2, 4, 8, 11]) {
  const p = [0.35, -0.22, 0.18], s = -1.94;
  let v = p.slice(), dr = 1;
  for (let i = 0; i < iters; i++) {
    v = v.map((x) => x > 1 ? 2 - x : x < -1 ? -2 - x : x);
    const r2 = v.reduce((a, b) => a + b * b, 0), k = 1 / Math.min(1, Math.max(0.48 ** 2, r2));
    v = v.map((x, j) => x * k * s + p[j]);
    dr = dr * k * Math.abs(s) + 1;
  }
  check("03 untwisted DE n=" + iters, runKernel(resolveEntry("03"), { iters }, 1).de, (Math.hypot(...v) - 0.02) / dr);
  v = [0.42, 0.18, -0.27];
  for (let i = 0; i < iters; i++) {
    v = v.map((x) => ((x + 1) % 2 + 2) % 2 - 1);
    const k = 1.28 / Math.max(0.065, v.reduce((a, b) => a + b * b, 0));
    v = v.map((x) => x * k);
  }
  const r = runKernel(resolveEntry("05"), { iters }, 1);
  for (const [j, key] of ["x", "y", "z"].entries()) check("05 wrapped " + key + " n=" + iters, r[key], v[j]);
}
const invariant = ([x, y, z]) => x * x + y * y + z * z - 2 * x * y * z - 1;
let count = 0;
for (let x = -2; x <= 2; x += 0.5) for (let y = -2; y <= 2; y += 0.5) for (let z = -2; z <= 2; z += 0.5) {
  assert.equal(invariant([x, y, z]), invariant([y, z, 2 * y * z - x]));
  count++;
}
console.log("Trace identity", count);
console.log("Total failures", tests.filter((t) => !t).length);
if (tests.includes(false)) process.exitCode = 1;
