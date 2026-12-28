/* v2.7.0 Track 1 / P1 unit tests for Entry 08 Cubic Hermite DDE (MG-HERMITE-08-v2).
 * Covers tau=2 and 32, r=1/2/4, ring wrap, time before lag, exact lag, first moving
 * midpoint, nonconstant cubic samples, equilibrium x0=1 beta=2 gamma=1, accepted slope
 * vs k4, bad history tags, NaN, and invalid ranges.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Daniel Ball.
 */

import assert from "node:assert/strict";
import {
  integrateMG, hermiteMid, mgRhs, readDelayedSegment,
  MG_HERMITE_METHOD_ID, MG_BASE_STEP_H,
} from "../site/fractals/research/mackey-glass-v2.js";
import { stepMackeyGlassFrozenDelay } from "../site/fractals/research/custom-runner-core.js";

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log("ok   " + name);
}

check("hermiteMid exact on cubic polynomial p(s) = c0 + c1*s + c2*s^2 + c3*s^3", () => {
  const h = 0.025;
  const c0 = 0.7, c1 = -0.4, c2 = 1.3, c3 = -0.9;
  const p = (s) => c0 + c1 * s + c2 * s * s + c3 * s * s * s;
  const dp = (s) => (c1 + 2 * c2 * s + 3 * c3 * s * s) / h;
  const a = p(0), b = p(1), hda = h * dp(0), hdb = h * dp(1);
  const mid = hermiteMid(a, b, hda, hdb);
  assert.ok(Math.abs(mid - p(0.5)) < 1e-15, "cubic midpoint exactness failed: " + mid + " vs " + p(0.5));
});

check("equilibrium x0=1, beta=2, gamma=1 stays fixed across r=1,2,4", () => {
  for (const r of [1, 2, 4]) {
    const res = integrateMG({ beta: 2, gamma: 1, tau: 10, steps: 32, refinement: r }, 1.0);
    assert.equal(res.ok, true);
    assert.equal(res.methodId, MG_HERMITE_METHOD_ID);
    assert.ok(Math.abs(res.finalX - 1.0) < 1e-14);
    assert.ok(res.span < 1e-14);
  }
});

check("fixed physical lag D=(tau-1)*H and horizon T=steps*H invariant under r=1,2,4", () => {
  for (const tau of [2, 10, 32]) {
    for (const r of [1, 2, 4]) {
      const res = integrateMG({ beta: 2, gamma: 1, tau, steps: 20, refinement: r }, 0.8);
      assert.equal(res.ok, true);
      assert.equal(res.lagSamples, (tau - 1) * r);
      assert.ok(Math.abs(res.lagTime - (tau - 1) * MG_BASE_STEP_H) < 1e-15);
      assert.ok(Math.abs(res.horizon - 20 * MG_BASE_STEP_H) < 1e-15);
      assert.equal(res.observationStride, r);
      assert.equal(res.internalSteps, 20 * r);
    }
  }
});

check("constant prehistory for j < 0 (no interpolation across t=0); first moving midpoint at step L", () => {
  const res = integrateMG({ beta: 2, gamma: 1, tau: 10, steps: 16, refinement: 1 }, 0.65, { recordTrace: true });
  assert.equal(res.ok, true);
  // L = (10 - 1) * 1 = 9: steps 0..8 have j < 0 -> d0 = dm = d1 = x0
  for (let n = 0; n < 9; n++) {
    const tr = res.trace[n];
    assert.equal(tr.d0, 0.65);
    assert.equal(tr.dm, 0.65);
    assert.equal(tr.d1, 0.65);
  }
  // Step 9 has j = 0 -> segment [0, 1], d0 = x0, d1 = x1 != x0, dm != x0
  const tr9 = res.trace[9];
  assert.equal(tr9.j, 0);
  assert.equal(tr9.d0, 0.65);
  assert.notEqual(tr9.d1, 0.65);
  assert.notEqual(tr9.dm, 0.65);
  assert.notEqual(tr9.dm, tr9.d0);
  assert.notEqual(tr9.dm, tr9.d1);
});

check("accepted slope F(y, d1) differs from RK4 stage k4 on non-equilibrium step", () => {
  const res = integrateMG({ beta: 2, gamma: 1, tau: 4, steps: 12, refinement: 1 }, 0.65, { recordTrace: true });
  assert.equal(res.ok, true);
  const tr0 = res.trace[0];
  assert.notEqual(tr0.k4, tr0.fAccepted);
  const expectedF = mgRhs(2, 1, tr0.xNext, tr0.d1);
  assert.equal(tr0.fAccepted, expectedF);
});

check("ring buffer wrap across long run (tau=2 and tau=32, steps=128, r=4)", () => {
  for (const tau of [2, 32]) {
    const res = integrateMG({ beta: 2.2, gamma: 1.0, tau, steps: 128, refinement: 4 }, 0.9);
    assert.equal(res.ok, true);
    assert.ok(Number.isFinite(res.finalX) && Number.isFinite(res.span));
  }
});

check("pre-delay stages agree with frozen-delay solver; post-delay stages diverge cleanly", () => {
  const p = { beta: 2, gamma: 1, tau: 10, steps: 9, refinement: 1 };
  const x0 = 0.72;
  const hRes = integrateMG(p, x0);
  const fRes = stepMackeyGlassFrozenDelay(p, new Array(10).fill(x0), x0);
  assert.ok(Math.abs(hRes.finalX - fRes.finalX) < 1e-14, "pre-delay trajectories must agree");

  const pLong = { beta: 2, gamma: 1, tau: 10, steps: 64, refinement: 1 };
  const hLong = integrateMG(pLong, x0);
  const fLong = stepMackeyGlassFrozenDelay(pLong, new Array(10).fill(x0), x0);
  assert.ok(Math.abs(hLong.finalX - fLong.finalX) > 1e-6, "post-delay trajectories should show measurable discrepancy");
});

check("bad/missing history tags abort cleanly with indexed error", () => {
  const ring = [{ idx: 0, x: 0.7, f: 0.1 }, { idx: 99, x: 0.8, f: 0.2 }];
  const bad = readDelayedSegment(ring, 2, 0, 0.7, 0.025);
  assert.equal(bad.ok, false);
  assert.ok(bad.error.includes("history tag"));
  const nanRing = [{ idx: 0, x: Number.NaN, f: 0.1 }, { idx: 1, x: 0.8, f: 0.2 }];
  const badNan = readDelayedSegment(nanRing, 2, 0, 0.7, 0.025);
  assert.equal(badNan.ok, false);
});

check("invalid ranges and NaN rejected without throwing", () => {
  assert.equal(integrateMG({ beta: 2, gamma: 1, tau: 10, steps: 16, refinement: 1 }, Number.NaN).ok, false);
  assert.equal(integrateMG({ beta: 0.01, gamma: 1, tau: 10, steps: 16, refinement: 1 }, 0.7).ok, false);
  assert.equal(integrateMG({ beta: 2, gamma: 1, tau: 1, steps: 16, refinement: 1 }, 0.7).ok, false);
  assert.equal(integrateMG({ beta: 2, gamma: 1, tau: 10, steps: 16, refinement: 3 }, 0.7).ok, false);
  assert.equal(integrateMG({ beta: 2, gamma: 1, tau: 10, steps: 4, refinement: 1 }, 0.7).ok, false);
});

console.log("PASS test_v27_dde (" + passed + " checks)");
