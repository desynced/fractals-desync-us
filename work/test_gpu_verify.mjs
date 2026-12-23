import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  GPU_VERIFY_SCHEMA_VERSION,
  GPU_KERNELS,
  GPU_MUTATIONS,
  rot2Cpu,
  buildKernelFragmentShader,
  computeErrorMetrics,
  classifyOverallStatus,
  runGpuVerification,
} from "../site/fractals/gpu-verify.js";
import { GLSL_KERNELS_SOURCE_HASH } from "../site/fractals/glsl-kernels.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, "../site/fractals");

// 1. P9: Explicit basis-vector rotation tests at 0, 90, 180, 270 degrees
// GLSL mat2(c, -s, s, c) is column-major: col0=(c, -s), col1=(s, c)
// so mat2(c, -s, s, c) * vec2(x, y) = vec2(c*x + s*y, -s*x + c*y) (rotation by -theta).
const angles = [
  { deg: 0,   rad: 0,               e1: [1, 0],  e2: [0, 1] },
  { deg: 90,  rad: Math.PI / 2,     e1: [0, -1], e2: [1, 0] },
  { deg: 180, rad: Math.PI,         e1: [-1, 0], e2: [0, -1] },
  { deg: 270, rad: 3 * Math.PI / 2, e1: [0, 1],  e2: [-1, 0] },
];
for (const tc of angles) {
  const r1 = rot2Cpu(tc.rad, 1, 0);
  const r2 = rot2Cpu(tc.rad, 0, 1);
  assert.ok(Math.abs(r1[0] - tc.e1[0]) < 1e-12 && Math.abs(r1[1] - tc.e1[1]) < 1e-12,
    "rot2Cpu(e1) mismatch at " + tc.deg + " deg: " + JSON.stringify(r1));
  assert.ok(Math.abs(r2[0] - tc.e2[0]) < 1e-12 && Math.abs(r2[1] - tc.e2[1]) < 1e-12,
    "rot2Cpu(e2) mismatch at " + tc.deg + " deg: " + JSON.stringify(r2));
}

// 2. P10: Verify all 5 production renderers import shared glsl-kernels.js
const rendererFiles = [
  "mandelbox-cathedral/mandelbox.js",
  "quaternion-julia-4d/quaternion.js",
  "apollonian-crystal-tunnel/apollonian.js",
  "lwe-lattice-horizon/lwe.js",
  "fricke-vogt-quasicrystal-cavity/cavity.js",
];
for (const rel of rendererFiles) {
  const src = fs.readFileSync(path.join(SITE_DIR, rel), "utf8");
  assert.ok(src.includes("glsl-kernels.js"), rel + " must import shared glsl-kernels.js");
}
assert.ok(GLSL_KERNELS_SOURCE_HASH.startsWith("fnv1a64:"), "shader source hash format");

// 3. Schema & kernel metadata checks
assert.equal(GPU_VERIFY_SCHEMA_VERSION, 2);
assert.equal(GPU_KERNELS.length, 5);
assert.equal(GPU_MUTATIONS.length, 5);

for (const k of GPU_KERNELS) {
  assert.ok(k.id && k.entry && k.slug && k.name);
  assert.ok(Array.isArray(k.testVectors) && k.testVectors.length >= 11, k.id + " must include boundary vectors");
  assert.ok(Array.isArray(k.channelTolerances) && k.channelTolerances.length === 4, k.id + " channel tolerances");
  const frag = buildKernelFragmentShader(k);
  assert.ok(frag.includes("#version 300 es"));
  assert.ok(frag.includes("evalKernel("));

  const cpuFlat = new Float64Array(k.testVectors.length * 4);
  const f32Sim = new Float32Array(k.testVectors.length * 4);
  for (let i = 0; i < k.testVectors.length; i++) {
    const out = k.cpuEval(k.testVectors[i]);
    assert.equal(out.length, 4);
    for (let j = 0; j < 4; j++) {
      assert.ok(Number.isFinite(out[j]), k.id + " non-finite CPU output at vec " + i + " ch " + j);
      cpuFlat[i * 4 + j] = out[j];
      f32Sim[i * 4 + j] = Math.fround(out[j]);
    }
  }
  const m = computeErrorMetrics(f32Sim, cpuFlat, k.tolerance, {
    channelTolerances: k.channelTolerances,
    outputChannels: k.outputChannels,
    testVectors: k.testVectors,
    params: k.params,
  });
  assert.equal(m.pass, true, k.id + " Float32 simulation must pass");
  assert.equal(m.nanInfCount, 0);
  assert.ok(m.worstOffender && typeof m.worstOffender.channel === "string");
}

// 4. Verify all 4 Fricke-Vogt Cayley singularities have gradI == (0,0,0) and I(p) == 0
const fvKernel = GPU_KERNELS.find((k) => k.id === "10-fricke-vogt-cubic");
const cayley = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]];
for (const pt of cayley) {
  const out = fvKernel.cpuEval(pt);
  assert.ok(Math.abs(out[0] - (-0.25)) < 1e-12, "I(p)-0.25 at Cayley point");
  assert.ok(Math.abs(out[1]) < 1e-12 && Math.abs(out[2]) < 1e-12 && Math.abs(out[3]) < 1e-12, "gradI=0 at Cayley point");
}

// 5. Verify 5 GPU mutations each modify their target kernel GLSL
for (const mut of GPU_MUTATIONS) {
  const k = GPU_KERNELS.find((x) => x.id === mut.kernelId);
  assert.ok(k, "Mutation targets valid kernel " + mut.kernelId);
  const mutated = mut.mutateGlsl(k.glslBody);
  assert.notEqual(mutated, k.glslBody, "Mutation " + mut.id + " must alter GLSL");
}

// 6. P12: 4-state status classification & NaN readback rejection
assert.equal(classifyOverallStatus({ passed: 5, failed: 0, skipped: 0, total: 5 }), "PASS");
assert.equal(classifyOverallStatus({ passed: 3, failed: 0, skipped: 2, total: 5 }), "PARTIAL");
assert.equal(classifyOverallStatus({ passed: 0, failed: 0, skipped: 5, total: 5 }), "SKIPPED");
assert.equal(classifyOverallStatus({ passed: 4, failed: 1, skipped: 0, total: 5 }), "FAIL");

const nanMetrics = computeErrorMetrics([NaN, 1, 2, 3], [0, 1, 2, 3], 1e-4);
assert.equal(nanMetrics.pass, false);
assert.equal(nanMetrics.nanInfCount, 1);

// 7. Headless Node report schema (no DOM -> SKIPPED with separate sample counts)
const rep = runGpuVerification({ assetVersion: "v48", commit: "testsha" });
assert.equal(rep.overallStatus, "SKIPPED");
assert.equal(rep.shaderSourceHash, GLSL_KERNELS_SOURCE_HASH);
assert.equal(rep.summary.plannedSamples, GPU_KERNELS.reduce((a, k) => a + k.testVectors.length, 0));
assert.equal(rep.summary.executedSamples, 0);
assert.equal(rep.summary.skippedSamples, rep.summary.plannedSamples);

console.log("PASS test_gpu_verify.mjs (P9 rot2Cpu 0/90/180/270 + P10 shared GLSL + 5 mutations + P12/P13 metrics)");
