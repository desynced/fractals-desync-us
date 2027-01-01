/* Deterministic Node tests for site/fractals/compare-mode.js.
 * Validates wipe ratio clamping/stepping, default A/B snapshot pairs across
 * all 18 entries, state capture/swap, and idempotent cleanup teardown.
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
  SCIENTIFIC_COMPARE_PAIRS,
  CAMERA_SYNC_KEYS,
  syncCameraIntoStates,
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

// 2. Default A/B compare pair across all 18 registry entries
assert.equal(fractals.length, 18);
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

// 4. Phase 3 safeguards: scientific A/B pairs for all 18 entries, synchronized cameras, zero cross-contamination
assert.equal(Object.keys(SCIENTIFIC_COMPARE_PAIRS).length, 18, "scientific A/B pair for every entry");
assert.equal(SCIENTIFIC_COMPARE_PAIRS["lwe-lattice-horizon"].stateA.sigma, 0);
assert.ok(SCIENTIFIC_COMPARE_PAIRS["lwe-lattice-horizon"].stateB.sigma > 0.2);
assert.equal(SCIENTIFIC_COMPARE_PAIRS["fri-polynomial-folding"].stateA.fraudAmp, 0);
assert.ok(SCIENTIFIC_COMPARE_PAIRS["fri-polynomial-folding"].stateB.fraudAmp > 0.5);
// Compare should change one leaf even after a high-degree or multi-leaf view.
const { buildViewerInstance, fraudMaskFromState } = await import("../site/fractals/fri-polynomial-folding/fri.js");
const { DEFAULTS } = await import("../site/fractals/fri-polynomial-folding/folding.js");
const fri = SCIENTIFIC_COMPARE_PAIRS["fri-polynomial-folding"];
for (const initial of [DEFAULTS, { ...DEFAULTS, highDegree: true, fraudOn: true, fraudList: "2,17" }]) {
  const a = { ...initial, ...fri.stateA };
  const b = { ...a, ...fri.stateB };
  for (const [s, n, status] of [[a, 0, "ACCEPT"], [b, 1, "REJECT"]]) {
    const mask = fraudMaskFromState(128, s.fraudList, s.fraudOn, s.fraudIdx);
    const instance = buildViewerInstance(128, 4, s, mask);
    assert.equal(instance.frauds.length, n);
    assert.equal(instance.status, status);
    if (n) assert.equal(instance.frauds[0].index, 11);
  }
}
assert.equal(SCIENTIFIC_COMPARE_PAIRS["multivariate-quadric-trapdoor"].stateA.twist, 0);
assert.ok(SCIENTIFIC_COMPARE_PAIRS["multivariate-quadric-trapdoor"].stateB.twist > 0.5);

const lweCtrl = createCompareController({ slug: "lwe-lattice-horizon" });
lweCtrl.syncCameras({ zoom: 1.45, yawOff: 0.3, pitchOff: -0.1, sigma: 999 });
const synced = lweCtrl.getState();
assert.equal(synced.stateA.zoom, 1.45);
assert.equal(synced.stateB.zoom, 1.45);
assert.equal(synced.stateA.yawOff, 0.3);
assert.equal(synced.stateB.yawOff, 0.3);
// Camera sync MUST NOT contaminate mathematical parameters
assert.equal(synced.stateA.sigma, 0.0);
assert.equal(synced.stateB.sigma, 0.38);

// Mutating returned stateA must not cross-contaminate internal stateA or stateB
synced.stateA.sigma = 42;
assert.equal(lweCtrl.getState().stateA.sigma, 0.0);
assert.equal(lweCtrl.getState().stateB.sigma, 0.38);
assert.ok(CAMERA_SYNC_KEYS.includes("zoom"));


// 5. P19: Honest Snapshot A (frozen 2D) / Live B (WebGL2) semantics + captured params/camera
const snapState = lweCtrl.captureA({ sigma: 0.12, zoom: 1.8, yawOff: 0.25 }, "Frozen Test A");
assert.equal(snapState.mode, "snapshot-a-live-b");
assert.equal(snapState.sideAMode, "frozen-2d-snapshot");
assert.equal(snapState.sideBMode, "live-webgl2");
assert.equal(snapState.capturedParamsA.sigma, 0.12);
assert.equal(snapState.capturedCameraA.zoom, 1.8);
assert.equal(snapState.capturedCameraA.yawOff, 0.25);
assert.ok(typeof snapState.capturedAtA === "string" && snapState.capturedAtA.length > 0);

console.log("PASS compare-mode: wipe clamping/stepping, " + Object.keys(SCIENTIFIC_COMPARE_PAIRS).length + " scientific A/B pairs, synced cameras, zero cross-contamination, teardown verified");
