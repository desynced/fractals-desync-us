import assert from "node:assert/strict";
import { CATALOG, runKernel } from "../cli/kernels.mjs";

function result(id, params) {
  return runKernel(CATALOG.find(row => row.entry === id), Object.freeze(params));
}

const level = result("10", { C: 0.2025 });
assert.equal(level.C, 0.2025);
assert.equal(level.heuristicNumericalSensitivity, 4.306);
assert.equal(level.reliabilityStatus, "nominal");
assert.equal(result("10", { C: 0 }).reliabilityStatus, "extreme");
assert.equal(result("11", { t: 0 }).heuristicNumericalSensitivity, 1);
assert.equal(result("11", { t: 6 }).heuristicNumericalSensitivity, 5.8);
for (const [id, key, value, score] of [
  ["13", "lazy", 0.16, 1.19],
  ["17", "depth", 1.5, 3.024],
]) {
  const a = result(id, {});
  const b = result(id, { [key]: value });
  assert.equal(a[key], value);
  assert.equal(a.heuristicNumericalSensitivity, score);
  assert.equal(a.heuristicNumericalSensitivity, b.heuristicNumericalSensitivity);
  assert.equal(a.reliabilityStatus, b.reliabilityStatus);
}
console.log("Effective input readouts passed for 10, 11, 13 and 17.");
