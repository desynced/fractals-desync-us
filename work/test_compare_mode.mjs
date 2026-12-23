/* Deterministic Node tests for site/fractals/compare-mode.js.
 * Validates wipe ratio clamping/stepping, default A/B snapshot pairs across
 * all 14 entries, state capture/swap, and idempotent cleanup teardown.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import assert from "node:assert/strict";
import { fractals } from "../site/fractals/registry.js";
import {
  DEFAULT_WIPE_RATIO,
  MIN_WIPE_RATIO,
  MAX_WIPE_RATIO,
  clampWipeRatio,
  stepWipeRatio,
  defaultComparePair,
  createCompareController,
} from "../site/fractals/compare-mode.js";

// 1. Wipe ratio clamping and keyboard stepping
assert.equal(clampWipeRatio(0.5), 0.5);
assert.equal(clampWipeRatio(-0.5), MIN_WIPE_RATIO);
assert.equal(clampWipeRatio(2.0), MAX_WIPE_RATIO);
assert.equal(clampWipeRatio(NaN), DEFAULT_WIPE_RATIO);

assert.ok(Math.abs(stepWipeRatio(0.5, 0.02) - 0.52) < 1e-9);
assert.ok(Math.abs(stepWipeRatio(0.5, -0.10) - 0.40) < 1e-9);
assert.equal(stepWipeRatio(0.03, -0.10), MIN_WIPE_RATIO);
assert.equal(stepWipeRatio(0.95, 0.10), MAX_WIPE_RATIO);

// 2. Default A/B compare pair across all 14 registry entries
assert.equal(fractals.length, 14);
for (const entry of fractals) {
  const pair = defaultComparePair(entry.slug);
  assert.ok(pair.labelA && pair.labelB, "labels exist for " + entry.slug);
  assert.notEqual(pair.labelA, pair.labelB, "distinct default A/B labels for " + entry.slug);
  assert.ok(typeof pair.stateA === "object" && typeof pair.stateB === "object");
}

// 3. Controller lifecycle: enter, capture, swap, exit, destroy
const ctrl = createCompareController({ slug: "mandelbox-cathedral" });
assert.equal(ctrl.getState().active, false);
ctrl.enter();
assert.equal(ctrl.getState().active, true);
assert.equal(ctrl.setRatio(0.75), 0.75);
assert.ok(Math.abs(ctrl.stepRatio(-0.05) - 0.70) < 1e-9);

ctrl.captureA({ scale: -1.94, twist: 0.1 }, "Custom A");
ctrl.captureB({ scale: -2.15, twist: 0.35 }, "Custom B");
let st = ctrl.getState();
assert.equal(st.labelA, "Custom A");
assert.equal(st.stateA.scale, -1.94);
assert.equal(st.labelB, "Custom B");
assert.equal(st.stateB.scale, -2.15);

ctrl.swap();
st = ctrl.getState();
assert.equal(st.labelA, "Custom B");
assert.equal(st.stateA.scale, -2.15);
assert.equal(st.labelB, "Custom A");
assert.equal(st.stateB.scale, -1.94);

let cleaned = 0;
ctrl.onCleanup(() => { cleaned += 1; });
ctrl.destroy();
assert.equal(ctrl.getState().active, false);
assert.equal(cleaned, 1);
ctrl.destroy();
assert.equal(cleaned, 1, "destroy cleanup is idempotent");

console.log("PASS compare-mode: wipe clamping/stepping, all 14 A/B snapshot pairs, capture/swap, and teardown verified");
