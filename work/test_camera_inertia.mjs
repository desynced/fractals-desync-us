/* Deterministic camera inertia checks across display rates. Plain ASCII.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { createCameraInertia } from "../site/fractals/engine.js";

let fail = 0;
function check(cond, msg) {
  if (!cond) {
    console.log("FAIL", msg);
    fail += 1;
  } else {
    console.log("ok  ", msg);
  }
}

function coast(fps, seconds) {
  const inertia = createCameraInertia({ damp: 7.4, eps: 0 });
  inertia.noteOrbit(12, -5, 1 / 60);
  inertia.noteZoom(0.24, 1 / 60);
  inertia.release();
  const dt = 1 / fps;
  const steps = Math.round(seconds * fps);
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < steps; i++) {
    const c = inertia.tick(dt);
    x += c.x;
    y += c.y;
    z += c.z;
  }
  return { x: x, y: y, z: z };
}

const a = coast(30, 1);
const b = coast(60, 1);
const c = coast(144, 1);
const tol = 1e-9;
check(Math.abs(a.x - b.x) < tol && Math.abs(a.x - c.x) < tol, "orbit x displacement matches 30/60/144");
check(Math.abs(a.y - b.y) < tol && Math.abs(a.y - c.y) < tol, "orbit y displacement matches 30/60/144");
check(Math.abs(a.z - b.z) < tol && Math.abs(a.z - c.z) < tol, "zoom displacement matches 30/60/144");

const zero = createCameraInertia({ damp: 0, eps: 0 });
zero.noteOrbit(6, 0, 1 / 60);
zero.release();
const z1 = zero.tick(1 / 30);
const z2 = zero.tick(1 / 30);
check(Number.isFinite(z1.x) && Number.isFinite(z2.x), "k === 0 stays finite");
check(Math.abs(z1.x - z2.x) < 1e-12, "k === 0 keeps constant displacement per equal dt");

const spike = createCameraInertia({ damp: 7.4, eps: 0 });
spike.noteOrbit(12, 0, 1 / 60);
spike.release();
const huge = spike.tick(5);
check(Number.isFinite(huge.x) && huge.x > 0, "tab-switch dt is clamped");

if (fail) {
  console.log("FAILED", fail);
  process.exit(1);
}
console.log("PASS camera inertia 30/60/144");
