/* Reproducible CPU + WebGL2 GPU hardware benchmark lab for fractals.desync.us.
 * Executes deterministic mathematical kernels (Entries 03, 04, 05, 07, 10) on CPU
 * and WebGL2 GPU, measuring median/p95 frame time, EXT_disjoint_timer_query_webgl2
 * GPU duration (with automatic disjoint filtering and frame-clock fallback),
 * CPU throughput (ops/sec), and numerical residuals / NaN-Inf counts.
 * Zero client-side storage. Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */

export const BENCHMARK_SCHEMA_VERSION = 2;
export const QUANTILE_METHOD = "linear-interpolation-r7";
export const FRAME_CLOCK_SOURCE = "performance.now";

const FULLSCREEN_VERT =
  "#version 300 es\n" +
  "void main() {\n" +
  "  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));\n" +
  "  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);\n" +
  "}\n";

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function fract(x) {
  return x - Math.floor(x);
}

function rot2(a, x, y) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c * x + s * y, -s * x + c * y];
}

// --- Deterministic coordinate mapping for grid index (ix, iy) in [0, N) ---
function gridPoint(ix, iy, n) {
  const u = (ix + 0.5) / n;
  const v = (iy + 0.5) / n;
  const px = (u * 2.0 - 1.0) * 1.15;
  const py = (v * 2.0 - 1.0) * 1.15;
  const pz = Math.sin(u * 6.283185307179586 + v * 3.141592653589793) * 0.55;
  return [px, py, pz];
}

// --- Entry 03: Mandelbox Cathedral DE ---
function cpuMandelbox(p) {
  let zx = p[0], zy = p[1], zz = p[2];
  let dr = 1.0;
  const minR2 = 0.48 * 0.48;
  const s = -1.94;
  for (let i = 0; i < 11; i++) {
    zx = clamp(zx, -1.0, 1.0) * 2.0 - zx;
    zy = clamp(zy, -1.0, 1.0) * 2.0 - zy;
    zz = clamp(zz, -1.0, 1.0) * 2.0 - zz;
    const r2 = zx * zx + zy * zy + zz * zz;
    if (r2 < minR2) {
      const t = 1.0 / minR2;
      zx *= t; zy *= t; zz *= t;
      dr *= t;
    } else if (r2 < 1.0) {
      const t = 1.0 / r2;
      zx *= t; zy *= t; zz *= t;
      dr *= t;
    }
    const xy = rot2(0.10, zx, zy);
    zx = xy[0]; zy = xy[1];
    const yz = rot2(0.062, zy, zz);
    zy = yz[0]; zz = yz[1];
    zx = zx * s + p[0];
    zy = zy * s + p[1];
    zz = zz * s + p[2];
    dr = dr * Math.abs(s) + 1.0;
    if (r2 > 256.0) break;
  }
  const absDr = Math.abs(dr);
  return (Math.hypot(zx, zy, zz) - 0.02) / absDr;
}

const GLSL_E03 = `
mat2 rot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}
float evalScalar(vec3 p) {
  vec3 z = p;
  float dr = 1.0;
  float minR2 = 0.48 * 0.48;
  float s = -1.94;
  mat2 rXY = rot2(0.10);
  mat2 rYZ = rot2(0.062);
  for (int i = 0; i < 11; i++) {
    z = clamp(z, -1.0, 1.0) * 2.0 - z;
    float r2 = dot(z, z);
    if (r2 < minR2) {
      float t = 1.0 / minR2;
      z *= t;
      dr *= t;
    } else if (r2 < 1.0) {
      float t = 1.0 / r2;
      z *= t;
      dr *= t;
    }
    z.xy = rXY * z.xy;
    z.yz = rYZ * z.yz;
    z = z * s + p;
    dr = dr * abs(s) + 1.0;
    if (r2 > 256.0) break;
  }
  return (length(z) - 0.02) / abs(dr);
}
`;

// --- Entry 04: Quaternion Julia 4D ---
function cpuQuatJulia(p) {
  let qx = p[0], qy = p[1], qz = p[2], qw = 0.12;
  let dx = 1.0, dy = 0.0, dz = 0.0, dw = 0.0;
  const cx = -0.24, cy = 0.62, cz = -0.28, cw = 0.18;
  for (let i = 0; i < 10; i++) {
    const ndx = 2.0 * (qx * dx - qy * dy - qz * dz - qw * dw);
    const ndy = 2.0 * (qx * dy + qy * dx + qz * dw - qw * dz);
    const ndz = 2.0 * (qx * dz - qy * dw + qz * dx + qw * dy);
    const ndw = 2.0 * (qx * dw + qy * dz - qz * dy + qw * dx);
    dx = ndx; dy = ndy; dz = ndz; dw = ndw;
    const nqx = qx * qx - qy * qy - qz * qz - qw * qw + cx;
    const nqy = 2.0 * qx * qy + cy;
    const nqz = 2.0 * qx * qz + cz;
    const nqw = 2.0 * qx * qw + cw;
    qx = nqx; qy = nqy; qz = nqz; qw = nqw;
    if (qx * qx + qy * qy + qz * qz + qw * qw > 16.0) break;
  }
  const r = Math.hypot(qx, qy, qz, qw);
  const dr = Math.max(Math.hypot(dx, dy, dz, dw), 1e-6);
  return 0.5 * r * Math.log(Math.max(r, 1.0001)) / dr;
}

const GLSL_E04 = `
vec4 qMul(vec4 a, vec4 b) {
  return vec4(
    a.x * b.x - a.y * b.y - a.z * b.z - a.w * b.w,
    a.x * b.y + a.y * b.x + a.z * b.w - a.w * b.z,
    a.x * b.z - a.y * b.w + a.z * b.x + a.w * b.y,
    a.x * b.w + a.y * b.z - a.z * b.y + a.w * b.x
  );
}
float evalScalar(vec3 p) {
  vec4 q = vec4(p, 0.12);
  vec4 dq = vec4(1.0, 0.0, 0.0, 0.0);
  vec4 c = vec4(-0.24, 0.62, -0.28, 0.18);
  for (int i = 0; i < 10; i++) {
    dq = 2.0 * qMul(q, dq);
    q = vec4(
      q.x * q.x - dot(q.yzw, q.yzw),
      2.0 * q.x * q.yzw
    ) + c;
    if (dot(q, q) > 16.0) break;
  }
  float r = length(q);
  float dr = max(length(dq), 1e-6);
  return 0.5 * r * log(max(r, 1.0001)) / dr;
}
`;

// --- Entry 05: Apollonian Crystal Tunnel ---
function cpuApollonian(p) {
  let x = p[0], y = p[1], z = p[2];
  let scale = 1.0;
  for (let i = 0; i < 10; i++) {
    x = -1.0 + 2.0 * fract(0.5 * x + 0.5);
    y = -1.0 + 2.0 * fract(0.5 * y + 0.5);
    z = -1.0 + 2.0 * fract(0.5 * z + 0.5);
    const r2 = Math.max(x * x + y * y + z * z, 0.05);
    const k = 1.32 / r2;
    x *= k; y *= k; z *= k;
    scale *= k;
  }
  return 0.25 * Math.abs(y) / Math.max(scale, 1e-6);
}

const GLSL_E05 = `
float evalScalar(vec3 p) {
  vec3 z = p;
  float scale = 1.0;
  for (int i = 0; i < 10; i++) {
    z = -1.0 + 2.0 * fract(0.5 * z + 0.5);
    float r2 = max(dot(z, z), 0.05);
    float k = 1.32 / r2;
    z *= k;
    scale *= k;
  }
  return 0.25 * abs(z.y) / max(scale, 1e-6);
}
`;

// --- Entry 07: Unimodular Shear Lattice - Basis-Coordinate Rounding Residual ---
// (inverse-basis coordinates are rounded independently; this is not Gram-Schmidt Babai nearest-plane)
function cpuLweLattice(p) {
  const skew = 0.45;
  const b1x = 1.0, b1y = 0.0;
  const b2x = skew, b2y = 1.0;
  // Unimodular inverse B^-1 = [[1, -skew], [0, 1]]
  const u1 = p[0] - skew * p[1];
  const u2 = p[1];
  const c1 = Math.round(u1);
  const c2 = Math.round(u2);
  const lx = c1 * b1x + c2 * b2x;
  const ly = c1 * b1y + c2 * b2y;
  const dx = p[0] - lx;
  const dy = p[1] - ly;
  return Math.hypot(dx, dy);
}

const GLSL_E07 = `
float evalScalar(vec3 p) {
  float skew = 0.45;
  vec2 b1 = vec2(1.0, 0.0);
  vec2 b2 = vec2(skew, 1.0);
  vec2 u = vec2(p.x - skew * p.y, p.y);
  vec2 c = floor(u + 0.5);
  vec2 lat = c.x * b1 + c.y * b2;
  return length(p.xy - lat);
}
`;

// --- Entry 10: Fricke-Vogt Cubic & Analytical Gradient ---
function cpuFrickeVogt(p) {
  const x = p[0], y = p[1], z = p[2];
  const f = x * x + y * y + z * z - 2.0 * x * y * z - 1.0;
  const gx = 2.0 * (x - y * z);
  const gy = 2.0 * (y - x * z);
  const gz = 2.0 * (z - x * y);
  const gnorm = Math.max(Math.hypot(gx, gy, gz), 1e-4);
  return Math.abs(f) / gnorm;
}

const GLSL_E10 = `
float evalScalar(vec3 p) {
  float f = dot(p, p) - 2.0 * p.x * p.y * p.z - 1.0;
  vec3 g = 2.0 * vec3(p.x - p.y * p.z, p.y - p.x * p.z, p.z - p.x * p.y);
  return abs(f) / max(length(g), 1e-4);
}
`;

export const BENCHMARK_RECIPES = [
  {
    id: "e03-mandelbox-de",
    entry: "03",
    slug: "mandelbox-cathedral",
    title: "Mandelbox Cathedral DE",
    description: "11-iteration boxFold + sphereFold + 2D twist distance estimator",
    cpuIters: 4000,
    gpuWarmup: 3,
    gpuPasses: 16,
    gridSize: 128,
    tolResidual: 5e-4,
    cpuEval: cpuMandelbox,
    glslKernel: GLSL_E03,
  },
  {
    id: "e04-quaternion-julia",
    entry: "04",
    slug: "quaternion-julia-4d",
    title: "Quaternion Julia 4D",
    description: "q -> q^2 + c Hamilton product with running derivative distance bound",
    cpuIters: 4000,
    gpuWarmup: 3,
    gpuPasses: 16,
    gridSize: 128,
    tolResidual: 5e-4,
    cpuEval: cpuQuatJulia,
    glslKernel: GLSL_E04,
  },
  {
    id: "e05-apollonian-fold",
    entry: "05",
    slug: "apollonian-crystal-tunnel",
    title: "Apollonian Crystal Tunnel",
    description: "10-iteration Kleinian box/sphere inversion scale accumulation",
    cpuIters: 4000,
    gpuWarmup: 3,
    gpuPasses: 16,
    gridSize: 128,
    tolResidual: 5e-4,
    cpuEval: cpuApollonian,
    glslKernel: GLSL_E05,
  },
  {
    id: "e07-lwe-lattice-dual",
    entry: "07",
    slug: "lwe-lattice-horizon",
    title: "Unimodular Shear Lattice - Basis-Coordinate Rounding Residual",
    description: "2D unimodular shear lattice: residual after rounding inverse-basis coordinates independently",
    cpuIters: 8000,
    gpuWarmup: 3,
    gpuPasses: 16,
    gridSize: 128,
    tolResidual: 1e-5,
    cpuEval: cpuLweLattice,
    glslKernel: GLSL_E07,
  },
  {
    id: "e10-fricke-vogt-cubic",
    entry: "10",
    slug: "fricke-vogt-quasicrystal-cavity",
    title: "Fricke-Vogt Cubic & Gradient",
    description: "Markoff-Fricke implicit cubic f(x,y,z) = x^2+y^2+z^2-2xyz-1 + gradient DE",
    cpuIters: 8000,
    gpuWarmup: 3,
    gpuPasses: 16,
    gridSize: 128,
    tolResidual: 5e-4,
    cpuEval: cpuFrickeVogt,
    glslKernel: GLSL_E10,
  },
];

// --- Benchmark Presets (P22) ---
export const BENCHMARK_PRESETS = Object.freeze({
  quick: Object.freeze({
    id: "quick",
    label: "Quick (10 warmup / 30 measured)",
    gpuWarmup: 10,
    gpuPasses: 30,
    cpuIters: 2048,
  }),
  scientific: Object.freeze({
    id: "scientific",
    label: "Scientific (30 warmup / 200 measured)",
    gpuWarmup: 30,
    gpuPasses: 200,
    cpuIters: 4096,
  }),
});

export function resolveBenchmarkPreset(presetId) {
  const key = typeof presetId === "string" ? presetId.toLowerCase() : "quick";
  return BENCHMARK_PRESETS[key] || BENCHMARK_PRESETS.quick;
}

// --- Pure statistical and timer-query helpers (Node + browser testable) ---

export function computePercentile(sortedValues, p) {
  if (!Array.isArray(sortedValues) || sortedValues.length === 0) return null;
  const clampedP = clamp(Number(p), 0, 100);
  if (sortedValues.length === 1) return sortedValues[0];
  const rank = (clampedP / 100) * (sortedValues.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  const frac = rank - lo;
  return sortedValues[lo] + (sortedValues[hi] - sortedValues[lo]) * frac;
}

export function computeTimingStats(samplesMs) {
  const list = Array.isArray(samplesMs) ? samplesMs : [];
  const rawSamples = [];
  let discardedSamples = 0;
  for (let i = 0; i < list.length; i++) {
    const v = list[i];
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) rawSamples.push(v);
    else discardedSamples += 1;
  }
  const clean = rawSamples.slice().sort((a, b) => a - b);
  if (clean.length === 0) {
    return {
      count: 0,
      discardedSamples,
      invalidObservations: discardedSamples,
      minMs: null,
      medianMs: null,
      p95Ms: null,
      p99Ms: null,
      maxMs: null,
      meanMs: null,
      quantileMethod: QUANTILE_METHOD,
      rawSamples: [],
    };
  }
  let sum = 0;
  for (let i = 0; i < clean.length; i++) sum += clean[i];
  return {
    count: clean.length,
    discardedSamples,
    invalidObservations: discardedSamples,
    minMs: clean[0],
    medianMs: computePercentile(clean, 50),
    p95Ms: computePercentile(clean, 95),
    p99Ms: computePercentile(clean, 99),
    maxMs: clean[clean.length - 1],
    meanMs: sum / clean.length,
    quantileMethod: QUANTILE_METHOD,
    rawSamples,
  };
}

export function filterTimerQuerySamples(records) {
  const validMs = [];
  let discardedDisjoint = 0;
  let discardedUnavailable = 0;
  const list = Array.isArray(records) ? records : [];
  for (let i = 0; i < list.length; i++) {
    const rec = list[i];
    if (!rec) continue;
    if (rec.disjoint) {
      discardedDisjoint += 1;
      continue;
    }
    if (!rec.available) {
      discardedUnavailable += 1;
      continue;
    }
    const ns = Number(rec.elapsedNs);
    if (!Number.isFinite(ns) || ns < 0) {
      discardedUnavailable += 1;
      continue;
    }
    validMs.push(ns / 1e6);
  }
  return {
    validMs,
    validTimerQueries: validMs.length,
    disjointQueries: discardedDisjoint,
    unavailableQueries: discardedUnavailable,
    discardedDisjoint,
    discardedUnavailable,
    totalSubmitted: list.length,
  };
}

function nowMs() {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}

function nextAnimationFrame() {
  if (typeof requestAnimationFrame === "function") {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()));
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}

// P26: Adaptive CPU throughput calibration.
// The old fixed-size loop used Math.max(elapsed, 0.001), which inflated throughput
// to billions of ops/sec when the loop finished below timer resolution. Instead,
// run an initial batch of the base workload and double the number of base passes
// until the measured elapsed time reaches the calibration target (default 120 ms),
// bounded by a batch cap and a wall-clock cap so Node/CI and browser runs stay fast.
export const CPU_CALIBRATION_DEFAULTS = Object.freeze({
  targetMs: 120,
  maxWallMs: 300,
  maxBatches: 4096,
});

export function runCpuBenchmark(recipe, opts = {}) {
  const preset = resolveBenchmarkPreset(opts.preset);
  const iters = Math.max(64, Number(opts.cpuIters != null ? opts.cpuIters : (opts.preset ? preset.cpuIters : (recipe.cpuIters || 4000))));
  const n = Math.max(16, Math.round(Math.sqrt(iters)));
  const points = [];
  for (let iy = 0; iy < n; iy++) {
    for (let ix = 0; ix < n; ix++) {
      points.push(gridPoint(ix, iy, n));
    }
  }
  const clock = typeof opts.now === "function" ? opts.now : nowMs;
  const targetMs = Number(opts.cpuTargetMs != null ? opts.cpuTargetMs : CPU_CALIBRATION_DEFAULTS.targetMs);
  const maxWallMs = Number(opts.cpuMaxWallMs != null ? opts.cpuMaxWallMs : CPU_CALIBRATION_DEFAULTS.maxWallMs);
  const maxBatches = Math.max(1, Math.floor(Number(opts.cpuMaxBatches != null ? opts.cpuMaxBatches : CPU_CALIBRATION_DEFAULTS.maxBatches)));

  // Warmup
  let warm = 0;
  for (let i = 0; i < Math.min(64, points.length); i++) warm += recipe.cpuEval(points[i]);

  let nanInfCount = 0;
  let checksum = 0;
  let maxSelfResidual = 0;
  let batches = 0; // number of base workload passes executed inside the timed window
  let nextPasses = 1;
  const baseOps = points.length;
  const t0 = clock();
  let t1 = t0;
  while (true) {
    // Never exceed the batch cap.
    const passes = Math.min(nextPasses, maxBatches - batches);
    for (let b = 0; b < passes; b++) {
      for (let i = 0; i < baseOps; i++) {
        const v = recipe.cpuEval(points[i]);
        if (!Number.isFinite(v)) {
          nanInfCount += 1;
        } else {
          checksum += v;
        }
      }
    }
    batches += passes;
    t1 = clock();
    const soFar = t1 - t0;
    if (soFar >= targetMs) break;
    if (soFar >= maxWallMs) break;
    if (batches >= maxBatches) break;
    nextPasses = passes * 2;
  }
  const elapsedMs = Math.max(t1 - t0, 0);
  // Determinism check on 16 probe points
  const step = Math.max(1, Math.floor(baseOps / 16));
  for (let i = 0; i < baseOps; i += step) {
    const a = recipe.cpuEval(points[i]);
    const b = recipe.cpuEval(points[i]);
    if (Number.isFinite(a) && Number.isFinite(b)) {
      const diff = Math.abs(a - b);
      if (diff > maxSelfResidual) maxSelfResidual = diff;
    } else {
      nanInfCount += 1;
    }
  }
  const totalOps = baseOps * batches;
  // Below timer resolution: report null instead of an inflated throughput.
  const resolvable = Number.isFinite(elapsedMs) && elapsedMs > 0;
  const opsPerSec = resolvable ? totalOps / (elapsedMs / 1000) : null;
  const cpuTimingStatus = resolvable ? "OK" : "BELOW_TIMER_RESOLUTION";
  // Live checksum: returned to callers so the JS engine cannot eliminate the loop.
  const liveChecksum = checksum + warm;
  return {
    totalOps,
    samples: totalOps,
    baseOps,
    batches,
    elapsedMs,
    opsPerSec,
    cpuTimingStatus,
    calibrationTargetMs: targetMs,
    calibrationReachedTarget: resolvable && elapsedMs >= targetMs,
    maxResidual: maxSelfResidual,
    repeatabilityResidual: maxSelfResidual,
    nanInfCount,
    checksum: Number.isFinite(liveChecksum) ? liveChecksum : 0,
    ok: nanInfCount === 0 && maxSelfResidual <= recipe.tolResidual,
  };
}

// --- Single GPU Result Factory (P18) ---
// Guarantees identical complete schema across success, CPU_ONLY/unsupported, and exception paths
// so consumers never throw a secondary TypeError accessing timing stats or metadata fields.
export function createGpuResult(overrides = {}) {
  const empty = computeTimingStats([]);
  const grid = Number(overrides.gridSize || 128);
  const dpr = overrides.dpr != null
    ? Number(overrides.dpr)
    : (typeof window !== "undefined" && window.devicePixelRatio ? window.devicePixelRatio : 1);
  const cpuSubmissionStats = overrides.cpuSubmissionStats || empty;
  const gpuExecutionStats = overrides.gpuExecutionStats || empty;
  const endToEndFrameStats = overrides.endToEndFrameStats || overrides.frameStats || empty;
  return {
    executed: Boolean(overrides.executed),
    timingSource: overrides.timingSource || "cpu-only",
    gpuTimerSupported: Boolean(overrides.gpuTimerSupported),
    timerExtensionAvailable: Boolean(
      overrides.timerExtensionAvailable != null ? overrides.timerExtensionAvailable : overrides.gpuTimerSupported
    ),
    usedFrameClockFallback: Boolean(
      overrides.usedFrameClockFallback != null ? overrides.usedFrameClockFallback : false
    ),
    floatReadbackSupported: Boolean(overrides.floatReadbackSupported),
    canvasResolution: overrides.canvasResolution || (grid + "x" + grid),
    dpr,
    sampleCount: Number(overrides.sampleCount || 0),
    renderedPixels: Number(overrides.renderedPixels != null ? overrides.renderedPixels : 0),
    numericallySampledPixels: Number(overrides.numericallySampledPixels != null ? overrides.numericallySampledPixels : 0),
    channelsVerified: Number(overrides.channelsVerified != null ? overrides.channelsVerified : 0),
    shaderCompileMs: overrides.shaderCompileMs != null ? overrides.shaderCompileMs : null,
    timeToFirstFrameMs: overrides.timeToFirstFrameMs != null ? overrides.timeToFirstFrameMs : null,
    cpuSubmissionStats,
    gpuExecutionStats,
    endToEndFrameStats,
    frameStats: endToEndFrameStats,
    gpuTimerStats: gpuExecutionStats,
    validTimerQueries: Number(overrides.validTimerQueries || 0),
    disjointQueries: Number(overrides.disjointQueries || 0),
    unavailableQueries: Number(overrides.unavailableQueries || 0),
    discardedDisjoint: Number(overrides.discardedDisjoint != null ? overrides.discardedDisjoint : (overrides.disjointQueries || 0)),
    maxResidual: overrides.maxResidual != null ? overrides.maxResidual : null,
    nanInfCount: Number(overrides.nanInfCount || 0),
  };
}

// --- WebGL2 GPU benchmark runner ---

function compileProgram(gl, fragSrc) {
  const vs = gl.createShader(gl.VERTEX_SHADER);
  gl.shaderSource(vs, FULLSCREEN_VERT);
  gl.compileShader(vs);
  if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
    const msg = gl.getShaderInfoLog(vs) || "vertex compile failed";
    gl.deleteShader(vs);
    throw new Error(msg);
  }
  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  gl.shaderSource(fs, fragSrc);
  gl.compileShader(fs);
  if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
    const msg = gl.getShaderInfoLog(fs) || "fragment compile failed";
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    throw new Error(msg);
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const msg = gl.getProgramInfoLog(prog) || "program link failed";
    gl.deleteProgram(prog);
    throw new Error(msg);
  }
  return prog;
}

function buildBenchFragment(recipe, floatOutput) {
  const outExpr = floatOutput
    ? "fragColor = vec4(val, p.x, p.y, p.z);"
    : "float enc = clamp(0.5 + 0.25 * val, 0.0, 1.0); fragColor = vec4(enc, enc, enc, 1.0);";
  return [
    "#version 300 es",
    "precision highp float;",
    "uniform float uGrid;",
    "out vec4 fragColor;",
    recipe.glslKernel,
    "void main() {",
    "  vec2 uv = gl_FragCoord.xy / uGrid;",
    "  vec3 p = vec3((uv.x * 2.0 - 1.0) * 1.15, (uv.y * 2.0 - 1.0) * 1.15, sin(uv.x * 6.2831853 + uv.y * 3.14159265) * 0.55);",
    "  float val = evalScalar(p);",
    "  " + outExpr,
    "}",
  ].join("\n");
}

function detectWebgl2Env() {
  if (typeof document === "undefined") {
    return {
      gl: null,
      canvas: null,
      extTimer: null,
      floatFboSupported: false,
      renderer: "headless-node",
      vendor: "none",
    };
  }
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const gl = canvas.getContext("webgl2", {
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
    powerPreference: "high-performance",
  });
  if (!gl) {
    return {
      gl: null,
      canvas,
      extTimer: null,
      floatFboSupported: false,
      renderer: "unavailable",
      vendor: "unavailable",
    };
  }
  const extTimer = gl.getExtension("EXT_disjoint_timer_query_webgl2") || null;
  const floatFboSupported = Boolean(gl.getExtension("EXT_color_buffer_float"));
  const dbg = gl.getExtension("WEBGL_debug_renderer_info");
  const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
  const vendor = dbg ? String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL)) : String(gl.getParameter(gl.VENDOR));
  return { gl, canvas, extTimer, floatFboSupported, renderer, vendor };
}

function releaseBenchmarkGlEnv(env) {
  if (!env) return;
  try {
    if (env.gl && !env.gl.isContextLost()) {
      env.gl.flush();
      const lose = env.gl.getExtension("WEBGL_lose_context");
      if (lose) lose.loseContext();
    }
  } catch (_) {}
  if (env.canvas) {
    try {
      env.canvas.width = 0;
      env.canvas.height = 0;
    } catch (_) {}
  }
}

export const CLOCK_RESOLUTION_SOURCES = Object.freeze([
  "MEASURED",
  "EXPLICIT_OVERRIDE",
  "ASSUMED_FALLBACK",
  "UNRESOLVED",
]);

export const DEFAULT_ASSUMED_CLOCK_RESOLUTION_MS = 0.005;

// P29 / B11: Structured effective frame clock resolution estimation.
// Returns { resolutionMs, source, observedTicks, discardedObservations } with
// distinct source enum values: MEASURED, EXPLICIT_OVERRIDE, ASSUMED_FALLBACK,
// UNRESOLVED.
export function estimateFrameClockResolution(samples, opts = {}) {
  const o = opts && typeof opts === "object" ? opts : {};
  const explicitRaw = o.explicitResolutionMs !== undefined ? o.explicitResolutionMs : o.frameClockResMs;
  if (typeof explicitRaw === "number" && Number.isFinite(explicitRaw) && explicitRaw > 0) {
    return {
      resolutionMs: explicitRaw,
      source: "EXPLICIT_OVERRIDE",
      observedTicks: 0,
      discardedObservations: 0,
    };
  }
  let minPositive = Infinity;
  let observedTicks = 0;
  let discardedObservations = 0;
  const shouldProbe = o.probeClock !== false;
  const clockNow = typeof o.clockNow === "function"
    ? o.clockNow
    : (typeof performance !== "undefined" && typeof performance.now === "function" ? () => performance.now() : null);
  if (shouldProbe && clockNow) {
    const start = clockNow();
    let prev = start;
    let ticks = 0;
    for (let i = 0; i < 4000 && ticks < 8; i++) {
      const cur = clockNow();
      if (typeof cur !== "number" || !Number.isFinite(cur)) {
        discardedObservations += 1;
        continue;
      }
      const dt = cur - prev;
      if (dt < 0) {
        discardedObservations += 1;
        prev = cur;
        continue;
      }
      if (dt > 0) {
        if (dt < minPositive) minPositive = dt;
        ticks += 1;
        observedTicks += 1;
        prev = cur;
      }
      if (cur - start > 3.0) break;
    }
  }
  if (Array.isArray(samples)) {
    for (let i = 0; i < samples.length; i++) {
      const v = samples[i];
      if (typeof v !== "number" || !Number.isFinite(v) || v < 0) {
        discardedObservations += 1;
        continue;
      }
      if (v > 0) {
        observedTicks += 1;
        if (v < minPositive) minPositive = v;
      }
    }
  }
  if (observedTicks > 0 && Number.isFinite(minPositive) && minPositive > 0) {
    return {
      resolutionMs: minPositive,
      source: "MEASURED",
      observedTicks,
      discardedObservations,
    };
  }
  if (o.allowFallback === false) {
    return {
      resolutionMs: null,
      source: "UNRESOLVED",
      observedTicks: 0,
      discardedObservations,
    };
  }
  const fallbackMs = typeof o.fallbackResolutionMs === "number" && Number.isFinite(o.fallbackResolutionMs) && o.fallbackResolutionMs > 0
    ? o.fallbackResolutionMs
    : DEFAULT_ASSUMED_CLOCK_RESOLUTION_MS;
  return {
    resolutionMs: fallbackMs,
    source: "ASSUMED_FALLBACK",
    observedTicks: 0,
    discardedObservations,
  };
}

// Backwards-compatible numeric helper returning resolved ms (positive number).
export function estimateFrameClockResolutionMs(samples, opts) {
  return estimateFrameClockResolution(samples, opts).resolutionMs;
}

// P29: Unified sub-resolution censoring rule used across UI, LaTeX, and PGFPlots.
export function isSubResolutionTiming(v, frameClockResMs, gpuMedianMs) {
  if (typeof v !== "number" || !Number.isFinite(v)) return false;
  const res = (typeof frameClockResMs === "number" && Number.isFinite(frameClockResMs) && frameClockResMs > 0)
    ? frameClockResMs
    : 0;
  const hasPositiveGpu = typeof gpuMedianMs === "number" && Number.isFinite(gpuMedianMs) && gpuMedianMs > 0;
  if (v <= 0) return hasPositiveGpu || res > 0;
  if (res > 0 && v < res) return true;
  return false;
}

// P29: Resolve a frame-clock quantile to null when censored or unmeasured while
// preserving the raw numeric quantile separately in exported JSON.
export function resolveTimingValue(v, frameClockResMs, gpuMedianMs) {
  if (typeof v !== "number" || !Number.isFinite(v)) {
    return { resolvedMs: null, censored: false, status: "UNMEASURED" };
  }
  if (isSubResolutionTiming(v, frameClockResMs, gpuMedianMs)) {
    return { resolvedMs: null, censored: true, status: "BELOW_TIMER_RESOLUTION" };
  }
  return { resolvedMs: v, censored: false, status: "OK" };
}

export function formatFrameMsUi(v, frameClockResMs, gpuMedianMs) {
  if (isSubResolutionTiming(v, frameClockResMs, gpuMedianMs)) return "< timer res";
  if (typeof v !== "number" || !Number.isFinite(v)) return "-";
  if (v > 0 && v < 0.005) return v >= 0.0001 ? v.toFixed(4) : "<0.0001";
  return v.toFixed(2);
}

export function formatFrameMsLatex(v, frameClockResMs, gpuMedianMs) {
  if (isSubResolutionTiming(v, frameClockResMs, gpuMedianMs)) return "\\textless{} timer res";
  if (typeof v !== "number" || !Number.isFinite(v)) return "--";
  if (v > 0 && v < 0.005) return v >= 0.0001 ? v.toFixed(4) : "\\textless{}0.0001";
  return fmtNum(v, 2);
}

// P22: Collect pending EXT_disjoint_timer_query_webgl2 queries asynchronously across animation frames.
async function collectPendingTimerQueries(gl, extTimer, pendingQueries, maxWaitFrames = 8) {
  const remaining = pendingQueries.slice();
  const records = [];
  let framesWaited = 0;

  while (remaining.length > 0 && framesWaited < maxWaitFrames) {
    await nextAnimationFrame();
    framesWaited += 1;
    const disjoint = Boolean(gl.getParameter(extTimer.GPU_DISJOINT_EXT));
    for (let i = remaining.length - 1; i >= 0; i--) {
      const q = remaining[i];
      const available = Boolean(gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE));
      if (available || disjoint) {
        const elapsedNs = (available && !disjoint)
          ? Number(gl.getQueryParameter(q, gl.QUERY_RESULT))
          : NaN;
        records.push({ elapsedNs, disjoint, available });
        gl.deleteQuery(q);
        remaining.splice(i, 1);
      }
    }
  }

  // Any queries still not ready after maxWaitFrames are recorded as unavailable and freed
  for (let i = 0; i < remaining.length; i++) {
    const q = remaining[i];
    records.push({ elapsedNs: NaN, disjoint: false, available: false });
    gl.deleteQuery(q);
  }
  return records;
}

async function runGpuRecipe(env, recipe, opts = {}) {
  const { gl, extTimer, floatFboSupported } = env;
  const preset = resolveBenchmarkPreset(opts.preset);
  const grid = Number(opts.gridSize || recipe.gridSize || 128);
  const warmup = Number(opts.gpuWarmup != null ? opts.gpuWarmup : preset.gpuWarmup);
  const passes = Number(opts.gpuPasses != null ? opts.gpuPasses : preset.gpuPasses);
  const dpr = typeof window !== "undefined" && window.devicePixelRatio ? window.devicePixelRatio : 1;

  if (!gl) {
    return createGpuResult({
      executed: false,
      timingSource: "cpu-only",
      gpuTimerSupported: false,
      timerExtensionAvailable: false,
      usedFrameClockFallback: false,
      floatReadbackSupported: false,
      gridSize: grid,
      dpr,
      sampleCount: 0,
      renderedPixels: 0,
      numericallySampledPixels: 0,
      channelsVerified: 0,
    });
  }

  const tStart = nowMs();
  const tCompile0 = nowMs();
  let prog = null;
  let vao = null;
  let tex = null;
  let fbo = null;
  const pendingQueries = [];
  let queriesCollected = false;
  try {
  prog = compileProgram(gl, buildBenchFragment(recipe, floatFboSupported));
  const shaderCompileMs = Math.max(0, nowMs() - tCompile0);

  vao = gl.createVertexArray();
  tex = gl.createTexture();
  fbo = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  if (floatFboSupported) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, grid, grid, 0, gl.RGBA, gl.FLOAT, null);
  } else {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, grid, grid, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  }

  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (status !== gl.FRAMEBUFFER_COMPLETE) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    gl.deleteVertexArray(vao);
    gl.deleteProgram(prog);
    throw new Error("Incomplete WebGL2 FBO status: 0x" + status.toString(16));
  }

  gl.viewport(0, 0, grid, grid);
  gl.useProgram(prog);
  gl.uniform1f(gl.getUniformLocation(prog, "uGrid"), grid);
  gl.bindVertexArray(vao);

  if (extTimer) {
    gl.getParameter(extTimer.GPU_DISJOINT_EXT);
  }

  // First rendered frame establishes time-to-first-frame
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.finish();
  const timeToFirstFrameMs = Math.max(0, nowMs() - tStart);

  // Remaining warmup passes
  for (let w = 1; w < warmup; w++) {
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.finish();
  }

  const cpuSubmissionSamples = [];
  const endToEndFrameSamples = [];
  for (let p = 0; p < passes; p++) {
    let q = null;
    if (extTimer) {
      q = gl.createQuery();
      gl.beginQuery(extTimer.TIME_ELAPSED_EXT, q);
    }
    const t0 = nowMs();
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (extTimer && q) {
      gl.endQuery(extTimer.TIME_ELAPSED_EXT);
      pendingQueries.push(q);
    }
    const tSubmit = nowMs();
    gl.finish();
    const t1 = nowMs();
    cpuSubmissionSamples.push(Math.max(0, tSubmit - t0));
    endToEndFrameSamples.push(Math.max(0, t1 - t0));
  }

  const timerRecords = (extTimer && pendingQueries.length > 0)
    ? await collectPendingTimerQueries(gl, extTimer, pendingQueries, 8)
    : [];
  queriesCollected = true;

  let maxResidual = null;
  let nanInfCount = 0;
  let numericallySampledPixels = 0;
  let channelsVerified = 0;
  const renderedPixels = grid * grid;

  if (floatFboSupported) {
    const pixels = new Float32Array(grid * grid * 4);
    pixels.fill(NaN);
    gl.readPixels(0, 0, grid, grid, gl.RGBA, gl.FLOAT, pixels);
    maxResidual = 0;
    channelsVerified = 1;
    const stride = Math.max(1, Math.floor(grid / 16));
    for (let iy = 0; iy < grid; iy += stride) {
      for (let ix = 0; ix < grid; ix += stride) {
        numericallySampledPixels += 1;
        const idx = (iy * grid + ix) * 4;
        const gpuVal = pixels[idx];
        const cpuVal = recipe.cpuEval(gridPoint(ix, iy, grid));
        if (!Number.isFinite(gpuVal) || !Number.isFinite(cpuVal)) {
          nanInfCount += 1;
        } else {
          const diff = Math.abs(gpuVal - cpuVal);
          if (diff > maxResidual) maxResidual = diff;
        }
      }
    }
  }

  const filtered = filterTimerQuerySamples(timerRecords);
  const cpuSubmissionStats = computeTimingStats(cpuSubmissionSamples);
  const endToEndFrameStats = computeTimingStats(endToEndFrameSamples);
  const gpuExecutionStats = computeTimingStats(filtered.validMs);
  const timerExtensionAvailable = Boolean(extTimer);
  const usedFrameClockFallback = !(timerExtensionAvailable && gpuExecutionStats.count > 0);
  const timingSource = !usedFrameClockFallback
    ? "EXT_disjoint_timer_query_webgl2"
    : "frame-clock-fallback (EXT_disjoint_timer_query_webgl2 unavailable)";

  return createGpuResult({
    executed: true,
    timingSource,
    gpuTimerSupported: timerExtensionAvailable,
    timerExtensionAvailable,
    usedFrameClockFallback,
    floatReadbackSupported: floatFboSupported,
    gridSize: grid,
    dpr,
    sampleCount: passes,
    renderedPixels,
    numericallySampledPixels,
    channelsVerified,
    shaderCompileMs,
    timeToFirstFrameMs,
    cpuSubmissionStats,
    gpuExecutionStats,
    endToEndFrameStats,
    validTimerQueries: filtered.validTimerQueries,
    disjointQueries: filtered.disjointQueries,
    unavailableQueries: filtered.unavailableQueries,
    discardedDisjoint: filtered.discardedDisjoint,
    maxResidual,
    nanInfCount,
  });
  } finally {
    try {
      if (gl && !gl.isContextLost()) {
        if (!queriesCollected) {
          for (let qi = 0; qi < pendingQueries.length; qi++) {
            gl.deleteQuery(pendingQueries[qi]);
          }
        }
        gl.useProgram(null);
        gl.bindVertexArray(null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.bindTexture(gl.TEXTURE_2D, null);
        if (fbo) gl.deleteFramebuffer(fbo);
        if (tex) gl.deleteTexture(tex);
        if (vao) gl.deleteVertexArray(vao);
        if (prog) gl.deleteProgram(prog);
      }
    } catch (_) {}
  }
}

export function collectHardwareInfo(env) {
  return {
    webgl2Supported: Boolean(env && env.gl),
    gpuTimerSupported: Boolean(env && env.extTimer),
    floatFboSupported: Boolean(env && env.floatFboSupported),
    renderer: (env && env.renderer) || "unknown",
    vendor: (env && env.vendor) || "unknown",
    hardwareConcurrency: (typeof navigator !== "undefined" && navigator.hardwareConcurrency) ? navigator.hardwareConcurrency : null,
    devicePixelRatio: (typeof window !== "undefined" && window.devicePixelRatio) ? window.devicePixelRatio : null,
    viewport: (typeof window !== "undefined") ? (window.innerWidth + "x" + window.innerHeight) : null,
    userAgent: (typeof navigator !== "undefined" && navigator.userAgent) ? navigator.userAgent : null,
  };
}

export function classifyGpuVerificationStatus(gpu, gpuError, tolResidual) {
  if (gpuError) return "ERROR";
  if (!gpu || !gpu.executed) return "CPU_ONLY";
  if (!gpu.floatReadbackSupported) return "UNVERIFIED";
  if (gpu.nanInfCount > 0) return "FAIL";
  if (gpu.maxResidual == null || !Number.isFinite(gpu.maxResidual)) return "FAIL";
  return gpu.maxResidual <= tolResidual ? "PASS" : "FAIL";
}

// P25: Separate aggregate workload completion from GPU verification.
// completed counts finished recipes; gpuPassed counts ONLY rows whose
// gpuVerificationStatus is "PASS". CPU_ONLY / UNVERIFIED rows never count as GPU passes.
export function summarizeBenchmarkResults(results) {
  const rows = Array.isArray(results) ? results : [];
  const count = (status) => rows.filter((r) => r && r.gpuVerificationStatus === status).length;
  return {
    completed: rows.length,
    gpuPassed: count("PASS"),
    gpuFailed: count("FAIL"),
    cpuOnly: count("CPU_ONLY"),
    unverified: count("UNVERIFIED"),
    errors: count("ERROR"),
    // Legacy aliases kept for existing consumers: totalRecipes = completed,
    // passed = rows whose overall ok flag is true (CPU checks + no GPU failure).
    totalRecipes: rows.length,
    passed: rows.filter((r) => r && r.ok).length,
    failed: rows.filter((r) => !(r && r.ok)).length,
  };
}

// Human-readable summary line for /benchmarks. Never prints "N/N PASS" for
// CPU_ONLY / UNVERIFIED rows.
export function formatBenchmarkSummary(summary) {
  const s = summary || {};
  const completed = Number(s.completed || 0);
  const gpuPassed = Number(s.gpuPassed || 0);
  const parts = [];
  if (s.gpuFailed) parts.push(s.gpuFailed + " GPU FAIL");
  if (s.cpuOnly) parts.push(s.cpuOnly + " CPU_ONLY");
  if (s.unverified) parts.push(s.unverified + " UNVERIFIED");
  if (s.errors) parts.push(s.errors + " ERROR");
  const suffix = " (" + (s.preset || "quick") + ", " + (s.timingSource || "unknown") + ")";
  if (completed > 0 && gpuPassed === completed) {
    return completed + "/" + completed + " GPU PASS (" + completed + "/" + completed + " workloads completed)" + suffix;
  }
  return completed + "/" + completed + " workloads completed, " + gpuPassed + "/" + completed
    + " GPU comparisons verified" + (parts.length ? " (" + parts.join(", ") + ")" : "") + suffix;
}

export async function runBenchmarkSuite(opts = {}) {
  const mode = opts.mode || "full";
  const preset = resolveBenchmarkPreset(opts.preset);
  const onProgress = typeof opts.onProgress === "function" ? opts.onProgress : null;
  const gpuRunner = typeof opts.gpuRunner === "function" ? opts.gpuRunner : runGpuRecipe;
  const env = opts.envOverride
    ? opts.envOverride
    : (mode === "cpu-only"
      ? { gl: null, canvas: null, extTimer: null, floatFboSupported: false, renderer: "cpu-only", vendor: "none" }
      : detectWebgl2Env());
  const recipes = Array.isArray(opts.recipes) && opts.recipes.length ? opts.recipes : BENCHMARK_RECIPES;
  const results = [];
  const hasExplicitRes = typeof opts.frameClockResMs === "number" && Number.isFinite(opts.frameClockResMs) && opts.frameClockResMs > 0;
  const suiteClockResolution = estimateFrameClockResolution(opts.observedFrameSamples, {
    explicitResolutionMs: hasExplicitRes ? opts.frameClockResMs : undefined,
    allowFallback: opts.allowFallback,
    probeClock: opts.probeClock,
  });
  const frameClockResMs = suiteClockResolution.resolutionMs;
  const clockResolutionMethod = hasExplicitRes
    ? "explicit-override"
    : "performance-now-probe-and-sample-floor";
  const hardware = collectHardwareInfo(env);
  hardware.frameClockResMs = frameClockResMs;
  hardware.frameClockResolution = suiteClockResolution;
  hardware.clockResolutionSource = suiteClockResolution.source;
  hardware.clockSource = FRAME_CLOCK_SOURCE;
  hardware.quantileMethod = QUANTILE_METHOD;
  hardware.clockResolutionMethod = clockResolutionMethod;
  const signal = opts.signal || null;
  const onAbortOrHide = () => {
    if (env && !opts.envOverride) releaseBenchmarkGlEnv(env);
  };
  if (typeof window !== "undefined") window.addEventListener("pagehide", onAbortOrHide);
  if (signal) signal.addEventListener("abort", onAbortOrHide, { once: true });

  try {
  for (let i = 0; i < recipes.length; i++) {
    if (signal && signal.aborted) break;
    const recipe = recipes[i];
    if (onProgress) onProgress(i, recipes.length, recipe);
    const cpu = runCpuBenchmark(recipe, opts);
    const grid = Number(opts.gridSize || recipe.gridSize || 128);
    const gpuWarmup = Number(opts.gpuWarmup != null ? opts.gpuWarmup : preset.gpuWarmup);
    const gpuPasses = Number(opts.gpuPasses != null ? opts.gpuPasses : preset.gpuPasses);

    let gpu;
    let gpuError = null;
    try {
      const rawGpu = await gpuRunner(env, recipe, Object.assign({}, opts, {
        gridSize: grid,
        gpuWarmup,
        gpuPasses,
        preset: preset.id,
      }));
      gpu = createGpuResult(Object.assign({ gridSize: grid }, rawGpu || {}));
    } catch (err) {
      gpuError = err && err.message ? err.message : String(err);
      gpu = createGpuResult({
        executed: false,
        timingSource: "error",
        gpuTimerSupported: Boolean(env && env.extTimer),
        timerExtensionAvailable: Boolean(env && env.extTimer),
        usedFrameClockFallback: true,
        floatReadbackSupported: false,
        gridSize: grid,
        sampleCount: 0,
        renderedPixels: 0,
        numericallySampledPixels: 0,
        channelsVerified: 0,
      });
    }

    // P18: Never substitute cpu.maxResidual for GPU/CPU agreement residual.
    const cpuRepeatabilityResidual = cpu.repeatabilityResidual;
    const gpuCpuAgreementResidual = (gpu.executed && gpu.floatReadbackSupported && gpu.maxResidual != null)
      ? gpu.maxResidual
      : null;
    const gpuVerificationStatus = classifyGpuVerificationStatus(gpu, gpuError, recipe.tolResidual);
    const totalNanInf = cpu.nanInfCount + gpu.nanInfCount;
    const ok = cpu.ok && totalNanInf === 0 && !gpuError && gpuVerificationStatus !== "FAIL";
    const observedRowSamples = Array.isArray(gpu.frameStats.rawSamples) ? gpu.frameStats.rawSamples : [];
    const rowClockResolution = hasExplicitRes
      ? suiteClockResolution
      : (observedRowSamples.length > 0
        ? estimateFrameClockResolution(observedRowSamples, {
          probeClock: false,
          fallbackResolutionMs: frameClockResMs,
        })
        : suiteClockResolution);
    const observedMinimumPositiveDurationMs =
      rowClockResolution.source === "MEASURED" && typeof rowClockResolution.resolutionMs === "number" && rowClockResolution.resolutionMs > 0
        ? rowClockResolution.resolutionMs
        : null;
    const suiteResolutionEstimateMs = frameClockResMs;
    const suiteResolutionStatus = suiteClockResolution.source;
    let effectiveRowResMs;
    let effectiveThresholdSource;
    if (hasExplicitRes) {
      effectiveRowResMs = suiteClockResolution.resolutionMs;
      effectiveThresholdSource = suiteClockResolution.source;
    } else if (typeof rowClockResolution.resolutionMs === "number" && rowClockResolution.resolutionMs > 0
      && typeof frameClockResMs === "number" && frameClockResMs > 0) {
      // B11: Never label an assumed suite floor (e.g. 0.005 ms) as MEASURED when
      // Math.min() selects the suite floor over a larger row duration (e.g. 0.10 ms).
      if (frameClockResMs < rowClockResolution.resolutionMs) {
        effectiveRowResMs = frameClockResMs;
        effectiveThresholdSource = suiteClockResolution.source;
      } else if (rowClockResolution.resolutionMs < frameClockResMs) {
        effectiveRowResMs = rowClockResolution.resolutionMs;
        effectiveThresholdSource = rowClockResolution.source;
      } else {
        effectiveRowResMs = rowClockResolution.resolutionMs;
        effectiveThresholdSource = (rowClockResolution.source === "MEASURED" || suiteClockResolution.source === "MEASURED")
          ? "MEASURED"
          : rowClockResolution.source;
      }
    } else if (rowClockResolution.resolutionMs != null) {
      effectiveRowResMs = rowClockResolution.resolutionMs;
      effectiveThresholdSource = rowClockResolution.source;
    } else {
      effectiveRowResMs = frameClockResMs;
      effectiveThresholdSource = suiteClockResolution.source;
    }
    const rowDiscardedTimingObservations =
      (gpu.cpuSubmissionStats.discardedSamples || 0) +
      (gpu.endToEndFrameStats.discardedSamples || 0) +
      (gpu.gpuExecutionStats.discardedSamples || 0) +
      (rowClockResolution.discardedObservations || 0);

    results.push({
      id: recipe.id,
      entry: recipe.entry,
      slug: recipe.slug,
      title: recipe.title,
      description: recipe.description,
      workloadKind: "representative-math-kernel",
      tolResidual: recipe.tolResidual,
      canvasResolution: gpu.canvasResolution,
      dpr: gpu.dpr,
      sampleCount: gpu.sampleCount,
      renderedPixels: gpu.renderedPixels,
      numericallySampledPixels: gpu.numericallySampledPixels,
      channelsVerified: gpu.channelsVerified,
      recipe: {
        id: recipe.id,
        entry: recipe.entry,
        slug: recipe.slug,
        preset: preset.id,
        gridSize: grid,
        gpuWarmup,
        gpuPasses,
        cpuSamples: cpu.totalOps,
      },
      shaderCompileMs: gpu.shaderCompileMs,
      timeToFirstFrameMs: gpu.timeToFirstFrameMs,
      cpuSubmissionMedianMs: gpu.cpuSubmissionStats.medianMs,
      cpuSubmissionP95Ms: gpu.cpuSubmissionStats.p95Ms,
      cpuSubmissionP99Ms: gpu.cpuSubmissionStats.p99Ms,
      gpuExecutionMedianMs: gpu.gpuExecutionStats.medianMs,
      gpuExecutionP95Ms: gpu.gpuExecutionStats.p95Ms,
      gpuExecutionP99Ms: gpu.gpuExecutionStats.p99Ms,
      endToEndMedianMs: gpu.endToEndFrameStats.medianMs,
      endToEndP95Ms: gpu.endToEndFrameStats.p95Ms,
      endToEndP99Ms: gpu.endToEndFrameStats.p99Ms,
      medianFrameMs: gpu.frameStats.medianMs,
      p95FrameMs: gpu.frameStats.p95Ms,
      p99FrameMs: gpu.frameStats.p99Ms,
      resolvedMedianFrameMs: resolveTimingValue(gpu.frameStats.medianMs, effectiveRowResMs, gpu.gpuExecutionStats.medianMs).resolvedMs,
      resolvedP95FrameMs: resolveTimingValue(gpu.frameStats.p95Ms, effectiveRowResMs, gpu.gpuExecutionStats.medianMs).resolvedMs,
      resolvedP99FrameMs: resolveTimingValue(gpu.frameStats.p99Ms, effectiveRowResMs, gpu.gpuExecutionStats.medianMs).resolvedMs,
      quantileMethod: QUANTILE_METHOD,
      clockSource: FRAME_CLOCK_SOURCE,
      clockResolutionMethod,
      clockResolutionSource: effectiveThresholdSource,
      frameClockResMs: effectiveRowResMs,
      suiteResolutionEstimateMs,
      suiteResolutionStatus,
      observedMinimumPositiveDurationMs,
      effectiveCensoringThresholdMs: effectiveRowResMs,
      effectiveThresholdSource,
      frameClockResolution: {
        resolutionMs: effectiveRowResMs,
        source: effectiveThresholdSource,
        suiteResolutionEstimateMs,
        suiteResolutionStatus,
        observedMinimumPositiveDurationMs,
        effectiveCensoringThresholdMs: effectiveRowResMs,
        effectiveThresholdSource,
        observedTicks: rowClockResolution.observedTicks,
        discardedObservations: rowClockResolution.discardedObservations,
      },
      discardedTimingObservations: rowDiscardedTimingObservations,
      frameClockTimingQuality: {
        frameClockResMs: effectiveRowResMs,
        resolutionSource: effectiveThresholdSource,
        suiteResolutionEstimateMs,
        suiteResolutionStatus,
        observedMinimumPositiveDurationMs,
        effectiveCensoringThresholdMs: effectiveRowResMs,
        effectiveThresholdSource,
        observedTicks: rowClockResolution.observedTicks,
        discardedObservations: rowDiscardedTimingObservations,
        quantileMethod: QUANTILE_METHOD,
        clockSource: FRAME_CLOCK_SOURCE,
        resolutionMethod: clockResolutionMethod,
        medianCensored: isSubResolutionTiming(gpu.frameStats.medianMs, effectiveRowResMs, gpu.gpuExecutionStats.medianMs),
        p95Censored: isSubResolutionTiming(gpu.frameStats.p95Ms, effectiveRowResMs, gpu.gpuExecutionStats.medianMs),
        p99Censored: isSubResolutionTiming(gpu.frameStats.p99Ms, effectiveRowResMs, gpu.gpuExecutionStats.medianMs),
        medianStatus: resolveTimingValue(gpu.frameStats.medianMs, effectiveRowResMs, gpu.gpuExecutionStats.medianMs).status,
        p95Status: resolveTimingValue(gpu.frameStats.p95Ms, effectiveRowResMs, gpu.gpuExecutionStats.medianMs).status,
        p99Status: resolveTimingValue(gpu.frameStats.p99Ms, effectiveRowResMs, gpu.gpuExecutionStats.medianMs).status,
      },
      rawSamples: {
        cpuSubmissionMs: Array.isArray(gpu.cpuSubmissionStats.rawSamples) ? gpu.cpuSubmissionStats.rawSamples : [],
        endToEndFrameMs: Array.isArray(gpu.endToEndFrameStats.rawSamples) ? gpu.endToEndFrameStats.rawSamples : [],
        gpuQueryMs: Array.isArray(gpu.gpuExecutionStats.rawSamples) ? gpu.gpuExecutionStats.rawSamples : [],
      },
      gpuTimerMedianMs: gpu.gpuTimerStats.medianMs,
      gpuTimerP95Ms: gpu.gpuTimerStats.p95Ms,
      timingSource: gpu.timingSource,
      timerExtensionAvailable: gpu.timerExtensionAvailable,
      usedFrameClockFallback: gpu.usedFrameClockFallback,
      validTimerQueries: gpu.validTimerQueries,
      disjointQueries: gpu.disjointQueries,
      unavailableQueries: gpu.unavailableQueries,
      discardedDisjoint: gpu.discardedDisjoint,
      cpuOpsPerSec: cpu.opsPerSec,
      cpuTotalOps: cpu.totalOps,
      cpuSamples: cpu.totalOps,
      cpuElapsedMs: cpu.elapsedMs,
      cpuBatches: cpu.batches,
      cpuBaseOps: cpu.baseOps,
      cpuTimingStatus: cpu.cpuTimingStatus,
      cpuRepeatabilityResidual,
      gpuCpuAgreementResidual,
      gpuVerificationStatus,
      maxResidual: gpuCpuAgreementResidual,
      nanInfCount: totalNanInf,
      floatReadbackSupported: gpu.floatReadbackSupported,
      gpuExecuted: gpu.executed,
      gpuError,
      ok,
    });

    if (typeof window !== "undefined" && typeof requestAnimationFrame === "function") {
      await nextAnimationFrame();
    }
  }

  } finally {
    if (typeof window !== "undefined") window.removeEventListener("pagehide", onAbortOrHide);
    if (signal) signal.removeEventListener("abort", onAbortOrHide);
    if (env && !opts.envOverride) releaseBenchmarkGlEnv(env);
  }
  const anyTimer = results.some((r) => r.timingSource === "EXT_disjoint_timer_query_webgl2");
  const timingSource = !hardware.webgl2Supported
    ? "cpu-only"
    : (anyTimer ? "EXT_disjoint_timer_query_webgl2" : "frame-clock-fallback");
  hardware.timingSource = timingSource;

  const summary = summarizeBenchmarkResults(results);
  const totalCpuOpsPerSec = results.reduce((acc, r) => acc + (typeof r.cpuOpsPerSec === "number" ? r.cpuOpsPerSec : 0), 0);
  const meta = opts.buildMeta || {};

  return {
    schemaVersion: BENCHMARK_SCHEMA_VERSION,
    kind: "fractals-hardware-benchmark",
    workloadScope: "representative-math-kernels",
    preset: preset.id,
    timestamp: new Date().toISOString(),
    provenance: {
      assetVersion: meta.assetVersion || "v51",
      commit: meta.commit || meta.gitCommit || "stamped-at-deploy",
      branch: meta.branch || null,
      url: (typeof location !== "undefined" && location.href) ? location.href : "https://fractals.desync.us/benchmarks",
    },
    hardware,
    summary: Object.assign({}, summary, {
      timingSource,
      preset: preset.id,
      totalCpuOpsPerSec,
    }),
    results,
  };
}

function texEscape(s) {
  return String(s == null ? "" : s)
    .replace(/\\/g, "\\textbackslash{}")
    .replace(/([&%$#_{}])/g, "\\$1");
}

function fmtNum(v, digits = 3) {
  if (typeof v !== "number" || !Number.isFinite(v)) return "--";
  return v.toFixed(digits);
}



export function buildBenchmarkLatex(report) {
  const rows = (report && Array.isArray(report.results)) ? report.results : [];
  const prov = (report && report.provenance) || {};
  const hw = (report && report.hardware) || {};
  const lines = [
    "% fractals.desync.us Hardware Benchmark Report (LaTeX + PGFPlots)",
    "% Commit: " + (prov.commit || "stamped-at-deploy") + " | Asset: " + (prov.assetVersion || "v51"),
    "% Renderer: " + (hw.renderer || "unknown") + " | Timing: " + (hw.timingSource || "unknown"),
    "% Scope: Representative mathematical kernels (not full raymarched viewer scenes)",
    "% Packages: \\usepackage{booktabs,pgfplots} \\pgfplotsset{compat=1.18}",
    "",
    "\\begin{table}[htbp]",
    "\\centering",
    "\\caption{Reproducible WebGL2 and CPU representative math-kernel benchmark scorecard for fractals.desync.us.}",
    "\\label{tab:fractals-benchmarks}",
    "\\begin{tabular}{llrrrrrrl}",
    "\\toprule",
    "Entry & Recipe & P50 (ms) & P95 (ms) & P99 (ms) & GPU (ms) & CPU (kops/s) & GPU/CPU Res & Status \\\\",
    "\\midrule",
  ];
  const medCoords = [];
  const p95Coords = [];
  const omittedBelowRes = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const kops = (r.cpuTimingStatus === "BELOW_TIMER_RESOLUTION" || r.cpuOpsPerSec === null)
      ? "\\textless{} timer res"
      : (typeof r.cpuOpsPerSec === "number" && Number.isFinite(r.cpuOpsPerSec)
        ? (r.cpuOpsPerSec / 1000).toFixed(1)
        : "--");
    const rowResMs = (typeof r.frameClockResMs === "number" && r.frameClockResMs > 0)
      ? r.frameClockResMs
      : ((typeof hw.frameClockResMs === "number" && hw.frameClockResMs > 0) ? hw.frameClockResMs : 0);
    const gpuMed = r.gpuTimerMedianMs != null ? r.gpuTimerMedianMs : r.gpuExecutionMedianMs;
    const res = typeof r.gpuCpuAgreementResidual === "number" ? r.gpuCpuAgreementResidual.toExponential(2) : "--";
    lines.push(
      texEscape(r.entry) + " & " +
      texEscape(r.title) + " & " +
      formatFrameMsLatex(r.medianFrameMs, rowResMs, gpuMed) + " & " +
      formatFrameMsLatex(r.p95FrameMs, rowResMs, gpuMed) + " & " +
      formatFrameMsLatex(r.p99FrameMs, rowResMs, gpuMed) + " & " +
      fmtNum(r.gpuTimerMedianMs, 2) + " & " +
      kops + " & " +
      res + " & " +
      texEscape(r.gpuVerificationStatus || (r.ok ? "PASS" : "FAIL")) + " \\\\"
    );
    if (isSubResolutionTiming(r.medianFrameMs, rowResMs, gpuMed)) {
      omittedBelowRes.push("Entry " + r.entry + " P50 (< timer res)");
    } else if (typeof r.medianFrameMs === "number" && Number.isFinite(r.medianFrameMs)) {
      medCoords.push("(" + (i + 1) + "," + r.medianFrameMs.toFixed(3) + ")");
    }
    if (isSubResolutionTiming(r.p95FrameMs, rowResMs, gpuMed)) {
      omittedBelowRes.push("Entry " + r.entry + " P95 (< timer res)");
    } else if (typeof r.p95FrameMs === "number" && Number.isFinite(r.p95FrameMs)) {
      p95Coords.push("(" + (i + 1) + "," + r.p95FrameMs.toFixed(3) + ")");
    }
  }
  lines.push("\\bottomrule", "\\end{tabular}", "\\end{table}", "");
  if (omittedBelowRes.length > 0) {
    lines.push("% Omitted below-timer-resolution frame-clock points (not plotted as 0.00): " + omittedBelowRes.join(", "));
  }
  if (medCoords.length > 0 || p95Coords.length > 0) {
    lines.push(
      "\\begin{figure}[htbp]",
      "\\centering",
      "\\begin{tikzpicture}",
      "\\begin{axis}[",
      "  ybar,",
      "  width=0.9\\linewidth,",
      "  height=5.5cm,",
      "  xlabel={Benchmark recipe index},",
      "  ylabel={Frame time (ms)},",
      "  legend pos=north west,",
      "  grid=major",
      "]"
    );
    if (medCoords.length > 0) {
      lines.push(
        "\\addplot coordinates { " + medCoords.join(" ") + " };",
        "\\addlegendentry{P50 (ms)}"
      );
    }
    if (p95Coords.length > 0) {
      lines.push(
        "\\addplot coordinates { " + p95Coords.join(" ") + " };",
        "\\addlegendentry{P95 (ms)}"
      );
    }
    lines.push(
      "\\end{axis}",
      "\\end{tikzpicture}",
      "\\caption{P50 and P95 WebGL2 pass frame times across deterministic benchmark recipes.}",
      "\\label{fig:fractals-benchmark-times}",
      "\\end{figure}"
    );
  }
  return lines.join("\n") + "\n";
}
