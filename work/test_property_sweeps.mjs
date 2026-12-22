/* Seeded property and edge-case sweeps. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { nearlyEqual } from "../site/fractals/nearly.js";
import { runPropertySweeps } from "../site/fractals/property-sweeps.js";

let fail = 0;
function check(cond, msg) {
  if (!cond) {
    console.log("FAIL", msg);
    fail += 1;
  } else {
    console.log("ok  ", msg);
  }
}

check(nearlyEqual(1, 1 + 1e-13, 1e-12, 1e-12), "nearlyEqual accepts tiny abs error");
check(!nearlyEqual(1, 1.01, 1e-12, 1e-9), "nearlyEqual rejects large error");
check(!nearlyEqual(NaN, 1, 1e-12, 1e-12), "nearlyEqual rejects NaN");

const quick = runPropertySweeps({ profile: "quick", seed: 1 });
check(quick.ok && quick.passed === quick.total, "quick property sweep");
check(quick.profile === "quick" && quick.seed === 1, "quick profile metadata");
for (let i = 0; i < quick.checks.length; i++) {
  const c = quick.checks[i];
  check(c.ok, c.id + " " + c.detail + " residual=" + c.residual);
  check(c.margin == null || Number.isFinite(c.margin), c.id + " margin is JSON-safe");
}

const again = runPropertySweeps({ profile: "quick", seed: 1 });
check(again.passed === quick.passed && again.checks[1].residual === quick.checks[1].residual, "quick sweep is deterministic");

if (fail) {
  console.log("FAILED", fail);
  process.exit(1);
}
console.log("PASS property sweeps " + quick.passed + " / " + quick.total);
