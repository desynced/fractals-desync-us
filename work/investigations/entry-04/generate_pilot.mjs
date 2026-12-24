// Regenerate the INV-04-002 pilot table (pilot.csv) from the live repository
// modules. Direct ES module imports; no vendored copies or line-sliced code.
// Run from the repository root:
//
//     node work/investigations/entry-04/generate_pilot.mjs
//
// The custom depths and probes here are distinct from the official EXP-04-001
// report. No EXP-04-001 report hash is attached to this output.
import {
  finiteDiffJacobianCheck as probe,
  quatStepF64,
  EXP04_C_PRESETS,
} from "../../../site/fractals/experiments/entries/exp04_quat_julia.js";
import { createPrng } from "../../../site/fractals/experiments/prng.js";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import assert from "node:assert/strict";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const a = 1 + Math.SQRT2, b = Math.sqrt(3 * a), x = a * a + b * b;
const q = [-0.5, a / 2, b / 2, 0], c = [(5 * a - 2) / 4, a, 0, 0];
const minus = [-0.5, a / 2, -b / 2, 0];
function close(u, v, tol = 2e-11) {
  assert.ok(Number.isFinite(u) && Number.isFinite(v) && Math.abs(u - v) < tol * Math.max(1, Math.abs(v)), u + " vs " + v);
}
quatStepF64(q, c).forEach((z, i) => close(z, minus[i]));
quatStepF64(minus, c).forEach((z, i) => close(z, q[i]));
const rows = [["case", "index", "degrees", "n", "qw", "qx", "qy", "qz", "cw", "cx", "cy", "cz", "sigmaMax", "scalarOverestRatio", "fdVerified", "fdMaxAbsError"]];
function record(name, id, theta, n, p, k) {
  const r = probe(p, k, n);
  assert.equal(r.status, "OK");
  assert.ok(r.scalarBoundHolds && r.scalarOverestRatio > 0);
  rows.push([name, id, theta, n, ...p, ...k, r.sigmaMax, r.scalarOverestRatio, Number(r.verified), r.maxErr]);
  return r;
}
const recorded = JSON.parse(readFileSync(path.join(HERE, "reference-seeds.json"), "utf8"));
assert.equal(recorded.probes.length, 24);
for (const s of recorded.probes) {
  const random = createPrng(s.seed), gen = () => (random.nextInt(121) - 60) / 100;
  const p = [gen(), gen(), gen(), s.sliceZ], k = EXP04_C_PRESETS[s.cPreset];
  for (const n of [1, 2, 3, 5]) {
    const r = record("reference-" + s.cPreset, s.sampleIndex, "", n, p, k);
    if (n <= 2) close(r.scalarOverestRatio, 1);
    if (n === 5) close(r.scalarOverestRatio, s.scalarOverestRatio);
  }
}
const thetaStar = Math.acos((a * a - b * b) / x) * 180 / Math.PI;
console.log("Constructed orbit angle", thetaStar, "degrees");
for (let n = 1; n <= 8; n++) {
  const r = record("sharp", 0, thetaStar, n, q, c);
  console.log(n, r.scalarOverestRatio, r.sigmaMax, "FD", r.verified);
  if (n === 8) { close(r.scalarOverestRatio, a ** 4); close(r.sigmaMax, a ** 8); assert.ok(r.verified); }
}
for (const n of [1, 2, 3, 5, 8, 14, 28]) {
  const r = record("dyadic", 0, 90, n, [-0.5, 0.5, 0, 0], [-0.5, 0.5, 0.5, 0]);
  if (n === 28) console.log("Dyadic, n=28", r.scalarOverestRatio, "FD", r.verified);
}
// Both endpoints are commuting controls. The zero-degree endpoint is a fixed point.
for (let i = 0; i <= 720; i++) {
  const theta = i / 4, h = theta * Math.PI / 360;
  const u = i === 720 ? 0 : Math.sqrt(x) * Math.cos(h), v = Math.sqrt(x) * Math.sin(h);
  const p = [-0.5, u / 2, v / 2, 0], k = [(x - 3) / 4, u, 0, 0];
  const r = record("angular", i, theta, 8, p, k);
  assert.ok(r.scalarOverestRatio <= a ** 4 + 1e-8);
  if (i === 0 || i === 720) close(r.scalarOverestRatio, 1, 1e-8);
}
const out = rows.map((row) => row.join(",")).join("\r\n") + "\r\n";
const target = path.join(HERE, "pilot.csv");
if (process.argv.includes("--check")) {
  const have = readFileSync(target, "utf8");
  assert.equal(have, out, "pilot.csv drift");
  console.log("PASS generate_pilot --check: pilot.csv matches regeneration byte-for-byte (" + (rows.length - 1) + " rows)");
} else {
  writeFileSync(target, out);
  console.log("Data rows", rows.length - 1);
}
