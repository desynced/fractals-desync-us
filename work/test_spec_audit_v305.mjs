import assert from "node:assert/strict";
import fs from "node:fs";
import { discreteCurvature, createSim } from "../site/fractals/delay-differential-silk-attractor/silk.js";
import { solveOil2, linearOilSystem, telemetry, OIL_RESIDUAL_TOL } from "../site/fractals/multivariate-quadric-trapdoor/math.js";
import { frobeniusNorm, buildLweBasis } from "../site/fractals/engine.js";
import { CATALOG, runKernel } from "../cli/kernels.mjs";

// Entry 08: unit circle discrete curvature is 1; collinear points give 0.
const circle = [];
for (let k = 0; k < 4; k++) circle.push([Math.cos(k * 0.3), Math.sin(k * 0.3), 0]);
assert.ok(Math.abs(discreteCurvature(circle[0], circle[1], circle[2]) - 1) < 1e-12);
assert.equal(discreteCurvature([0, 0, 0], [1, 1, 1], [2, 2, 2]), 0);
assert.equal(discreteCurvature([1, 0, 0], [1, 0, 0], [0, 1, 0]), 0);
// Right triangle legs 1: circumradius sqrt(2)/2, curvature sqrt(2).
assert.ok(Math.abs(discreteCurvature([0, 0, 0], [1, 0, 0], [1, 1, 0]) - Math.SQRT2) < 1e-12);
for (const kind of [0, 2]) {
  const sim = createSim(kind);
  sim.rebuild(8, 1.85);
  sim.preroll(1.85, 1, 1, 2400);
  let nz = 0, n = 0;
  for (let t = 0; t < 512; t++) {
    for (const s of sim.strands()) {
      const p = sim.stepStrand(s, 1.85, 1, 1);
      n++;
      if (p.curv > 0) nz++;
    }
  }
  assert.equal(n, 4096);
  assert.ok(nz > 4000, "kind " + kind + " curvature nonzero count " + nz);
}

// Entry 14: default is nonsingular but inconsistent. Reference residual 0.15819959121664756, minor 0.2005248.
const def = solveOil2(linearOilSystem(0.18, 0.46, 0));
assert.equal(def.nonsingular, true);
assert.ok(Math.abs(def.det - 0.2005248) < 1e-12);
assert.ok(Math.abs(def.residual - 0.15819959121664756) < 1e-12);
assert.equal(def.ok, false);
assert.equal(telemetry(1.08, 0, [0.18, 0.46]).linearSolvable, false);
const sing = solveOil2(linearOilSystem(0, 0, 0));
assert.equal(sing.nonsingular, false);
assert.equal(sing.ok, false);
// Consistent nonsingular square system: third row is the sum of the first two.
const good = solveOil2({ L: [[1, 0], [0, 1], [1, 1]], rhs: [2, 3, 5] });
assert.equal(good.nonsingular, true);
assert.ok(good.residual <= OIL_RESIDUAL_TOL);
assert.equal(good.ok, true);
assert.deepEqual(good.o, [2, 3]);
// Nonsingular but third row inconsistent.
const bad = solveOil2({ L: [[1, 0], [0, 1], [1, 1]], rhs: [2, 3, 6] });
assert.equal(bad.nonsingular, true);
assert.ok(Math.abs(bad.residual - 1) < 1e-12);
assert.equal(bad.ok, false);
const cli = runKernel(CATALOG.find((r) => r.entry === "14"), Object.freeze({}));
assert.equal(cli.linearSolvable, false);
assert.ok(Math.abs(cli.linearResidual - 0.15819959121664756) < 1e-12);

// Entry 07: Frobenius norm without the 1 + 1e-12 factor.
const b0 = buildLweBasis(0);
assert.ok(Math.abs(b0.specB - 1.7320508075688772) < 1e-14);
assert.ok(Math.abs(b0.specBinv - 1.7320508075688772) < 1e-14);
const b1 = buildLweBasis(0.45);
assert.ok(Math.abs(b1.specB - 1.8226652448206169) < 1e-14);
assert.ok(!/return Math\.hypot\([^)]*\) \* \(1 \+ 1e-12\)/.test(fs.readFileSync(new URL("../site/fractals/engine.js", import.meta.url), "utf8")));
assert.equal(typeof frobeniusNorm, "function");

// Ordered smoothstep edges: no literal call has edge0 > edge1.
for (const f of [
  "site/fractals/twin-spiral-kleinian-column/kleinian.js",
  "site/fractals/quaternion-julia-4d/quaternion.js",
  "site/fractals/fricke-vogt-quasicrystal-cavity/cavity.js",
  "site/fractals/multivariate-quadric-trapdoor/quadric.js",
]) {
  const src = fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
  for (const m of src.matchAll(/smoothstep\(\s*(-?[0-9.]+)\s*,\s*(-?[0-9.]+)\s*,/g)) {
    assert.ok(Number(m[1]) < Number(m[2]), f + " reversed " + m[0]);
  }
}

// Corrections page is listed for offline and precache.
assert.ok(fs.readFileSync(new URL("../site/sitemap.xml", import.meta.url), "utf8").includes("/corrections<"));
assert.ok(fs.readFileSync(new URL("../site/sw.js", import.meta.url), "utf8").includes('"/corrections.html"'));
assert.ok(fs.existsSync(new URL("../CORRECTIONS.md", import.meta.url)));
console.log("PASS test_spec_audit_v305");

const { fractals: registeredFractals } = await import("../site/fractals/registry.js");
const entry14Subtitle = "3D affine slice of a toy UOV-style quadric system with a hidden Oil subspace and a secret twist T";
assert.equal(registeredFractals.find((f) => f.index === "14").subtitle, entry14Subtitle);
const researchIndex = fs.readFileSync(new URL("../site/research-data/research-index.json", import.meta.url), "utf8");
assert.ok(researchIndex.includes('"subtitle": "' + entry14Subtitle + '"'));
assert.ok(!researchIndex.includes("3D affine slice of a UOV / MAYO quadric system"));
console.log("PASS Entry 14 subtitle");
