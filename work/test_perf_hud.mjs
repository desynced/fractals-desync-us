/* Performance HUD idle snap regression. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { noteGpuDraw, gpuDrawStats, resetGpuDrawStats } from "../site/fractals/engine.js";

let fail = 0;
function check(cond, msg) {
  if (!cond) {
    console.log("FAIL", msg);
    fail += 1;
  } else {
    console.log("ok  ", msg);
  }
}

resetGpuDrawStats();
const cold = gpuDrawStats(0);
check(cold.drawsPerSec === 0 && cold.idle === true, "cold start is idle at 0 renders/s");

noteGpuDraw(0);
noteGpuDraw(80);
noteGpuDraw(160);
noteGpuDraw(240);
noteGpuDraw(320);
const live = gpuDrawStats(320);
check(live.drawsPerSec > 0 && live.idle === false, "active renders report live renders/s");

const partial = gpuDrawStats(900);
check(partial.idle === false && partial.drawsPerSec > 0, "partial window before 1000 ms stays live");

const idle = gpuDrawStats(1320);
check(idle.drawsPerSec === 0, "expired window snaps to 0 renders/s");
check(idle.idle === true, "expired window reports idle true");
check(idle.rendersPerSec === 0, "rendersPerSec matches drawsPerSec snap");

if (fail) {
  console.log("FAILED", fail);
  process.exit(1);
}
console.log("PASS perf HUD idle snap");
