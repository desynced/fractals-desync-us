/* Production CPU-to-GLSL differential verification for fractals.desync.us.
 * Compiles and executes the EXACT shared production GLSL math kernels from
 * site/fractals/glsl-kernels.js (Entries 03, 04, 05, 07, and 10) into WebGL2
 * RGBA32F render targets (EXT_color_buffer_float) and compares readback Float32
 * outputs against Float64 CPU reference implementations.
 * Plain ASCII. Zero client-side storage. MIT, Copyright (c) 2026 Joseph Ball.
 */

import {
  GLSL_KERNEL_ROT2,
  GLSL_KERNEL_MANDELBOX,
  GLSL_KERNEL_QUATERNION,
  GLSL_KERNEL_APOLLONIAN,
  GLSL_KERNEL_LWE_BASIS,
  GLSL_KERNEL_FRICKE_VOGT,
  GLSL_KERNELS_SOURCE_HASH,
  hashGlslSource,
} from "./glsl-kernels.js?v=56";
import { kahanSum } from "./numerical.js?v=56";

export const GPU_VERIFY_SCHEMA_VERSION = 2;

const FULLSCREEN_VERT = "#version 300 es\n" +
  "void main() {\n" +
  "  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));\n" +
  "  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);\n" +
  "}\n";

function f32Literal(n) {
  const s = Number(n).toPrecision(8);
  return s.indexOf(".") >= 0 || s.indexOf("e") >= 0 || s.indexOf("E") >= 0 ? s : s + ".0";
}

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function fract(x) {
  return x - Math.floor(x);
}

// Matches GLSL column-major mat2(c, -s, s, c) * vec2(x, y):
// col0 = (c, -s), col1 = (s, c) => (c*x + s*y, -s*x + c*y).
export function rot2Cpu(a, x, y) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c * x + s * y, -s * x + c * y];
}

// --- Entry 03: Mandelbox Cathedral (boxFold + sphereFold + twist + scale DE) ---
const E03_SCALE = -1.94;
const E03_TWIST = 0.10;
const E03_MIN_R = 0.48;
const E03_MAX_ITER = 11;

function cpuEvalMandelbox(p) {
  let zx = p[0], zy = p[1], zz = p[2];
  let dr = 1.0;
  const minR2 = Math.max(E03_MIN_R * E03_MIN_R, 0.0225);
  const fixedR2 = 1.0;
  const s = E03_SCALE;
  let trapX = 1e6;
  for (let i = 0; i < E03_MAX_ITER; i++) {
    zx = clamp(zx, -1.0, 1.0) * 2.0 - zx;
    zy = clamp(zy, -1.0, 1.0) * 2.0 - zy;
    zz = clamp(zz, -1.0, 1.0) * 2.0 - zz;
    const r2 = zx * zx + zy * zy + zz * zz;
    if (r2 < minR2) {
      const t = fixedR2 / minR2;
      zx *= t; zy *= t; zz *= t;
      dr *= t;
    } else if (r2 < fixedR2) {
      const t = fixedR2 / r2;
      zx *= t; zy *= t; zz *= t;
      dr *= t;
    }
    const rxy = rot2Cpu(E03_TWIST, zx, zy);
    zx = rxy[0]; zy = rxy[1];
    const ryz = rot2Cpu(E03_TWIST * 0.62, zy, zz);
    zy = ryz[0]; zz = ryz[1];
    zx = zx * s + p[0];
    zy = zy * s + p[1];
    zz = zz * s + p[2];
    dr = dr * Math.abs(s) + 1.0;
    if (r2 < trapX) trapX = r2;
    if (r2 > 256.0) break;
  }
  const lenZ = Math.hypot(zx, zy, zz);
  const de = (lenZ - 0.02) / Math.abs(dr);
  return [de, trapX, Math.log2(Math.abs(dr)), zz / Math.abs(dr)];
}

const GLSL_E03 = `
${GLSL_KERNEL_ROT2}
${GLSL_KERNEL_MANDELBOX}
vec4 evalKernel(vec4 v) {
  vec3 p = v.xyz;
  vec3 z = p;
  float dr = 1.0;
  float minR2 = max(0.48 * 0.48, 0.0225);
  float s = -1.94;
  mat2 rXY = rot2(0.10);
  mat2 rYZ = rot2(0.10 * 0.62);
  float trapX = 1e6;
  for (int i = 0; i < 11; i++) {
    float r2;
    mandelboxStep(z, dr, p, s, minR2, true, rXY, rYZ, r2);
    trapX = min(trapX, r2);
    if (r2 > 256.0) break;
  }
  float de = (length(z) - 0.02) / abs(dr);
  return vec4(de, trapX, log2(abs(dr)), z.z / abs(dr));
}
`;

// --- Entry 04: 4D Quaternion Julia (qMul + qSquare + derivative DE) ---
// Input vec4(x, y, z, w) supports both zero-W and nonzero-W 4D slices.
const E04_C = [-0.45, 0.42, 0.16, -0.11];
const E04_MAX_ITER = 10;

function qMulCpu(a, b) {
  return [
    a[0] * b[0] - (a[1] * b[1] + a[2] * b[2] + a[3] * b[3]),
    a[0] * b[1] + b[0] * a[1] + (a[2] * b[3] - a[3] * b[2]),
    a[0] * b[2] + b[0] * a[2] + (a[3] * b[1] - a[1] * b[3]),
    a[0] * b[3] + b[0] * a[3] + (a[1] * b[2] - a[2] * b[1]),
  ];
}

function qSquareCpu(q) {
  return [
    q[0] * q[0] - (q[1] * q[1] + q[2] * q[2] + q[3] * q[3]),
    2.0 * q[0] * q[1],
    2.0 * q[0] * q[2],
    2.0 * q[0] * q[3],
  ];
}

function cpuEvalQuaternion(v) {
  let q = [v[0], v[1], v[2], v.length > 3 ? v[3] : 0.0];
  let dq = [1.0, 0.0, 0.0, 0.0];
  let m2 = 0.0;
  for (let i = 0; i < E04_MAX_ITER; i++) {
    const prod = qMulCpu(q, dq);
    dq = [2.0 * prod[0], 2.0 * prod[1], 2.0 * prod[2], 2.0 * prod[3]];
    const sq = qSquareCpu(q);
    q = [sq[0] + E04_C[0], sq[1] + E04_C[1], sq[2] + E04_C[2], sq[3] + E04_C[3]];
    m2 = q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3];
    if (m2 > 16.0) break;
  }
  const r = Math.sqrt(Math.max(m2, 1e-12));
  const lenDq = Math.sqrt(dq[0] * dq[0] + dq[1] * dq[1] + dq[2] * dq[2] + dq[3] * dq[3]);
  const de = 0.5 * r * Math.log(Math.max(r, 1.00001)) / Math.max(lenDq, 1e-10);
  return [de, r, Math.log2(Math.max(lenDq, 1e-10)), q[0]];
}

const GLSL_E04 = `
${GLSL_KERNEL_QUATERNION}
vec4 evalKernel(vec4 v) {
  vec4 c = vec4(-0.45, 0.42, 0.16, -0.11);
  vec4 q = v;
  vec4 dq = vec4(1.0, 0.0, 0.0, 0.0);
  float m2 = 0.0;
  for (int i = 0; i < 10; i++) {
    dq = 2.0 * qMul(q, dq);
    q = qSquare(q) + c;
    m2 = dot(q, q);
    if (m2 > 16.0) break;
  }
  float r = sqrt(max(m2, 1e-12));
  float lenDq = max(length(dq), 1e-10);
  float de = 0.5 * r * log(max(r, 1.00001)) / lenDq;
  return vec4(de, r, log2(lenDq), q.x);
}
`;

// --- Entry 05: Apollonian Crystal Tunnel (sphere inversion / Kleinian fold) ---
const E05_INV_SCALE = 1.18;
const E05_ITERS = 7;

function cpuEvalApollonian(p) {
  let zx = p[0], zy = p[1], zz = p[2];
  let sc = 1.0;
  for (let i = 0; i < E05_ITERS; i++) {
    zx = -1.0 + 2.0 * fract(0.5 * zx + 0.5);
    zy = -1.0 + 2.0 * fract(0.5 * zy + 0.5);
    zz = -1.0 + 2.0 * fract(0.5 * zz + 0.5);
    const r2 = zx * zx + zy * zy + zz * zz;
    const k = E05_INV_SCALE / Math.max(r2, 0.065);
    zx *= k; zy *= k; zz *= k;
    sc *= k;
  }
  const dArch = 0.24 * Math.min(Math.abs(zy), Math.abs(zx)) / sc;
  const dRib = (0.26 * Math.hypot(zx, zy) - 0.015) / sc;
  const dApol = dArch * (1.0 - 0.28) + dRib * 0.28;
  return [dApol, Math.log2(sc), zx / sc, zy / sc];
}

const GLSL_E05 = `
${GLSL_KERNEL_APOLLONIAN}
vec4 evalKernel(vec4 v) {
  vec3 z = v.xyz;
  float sc = 1.0;
  for (int i = 0; i < 7; i++) {
    float r2;
    apollonianStep(z, sc, 1.18, r2);
  }
  float dArch = 0.24 * min(abs(z.y), abs(z.x)) / sc;
  float dRib = (0.26 * length(z.xy) - 0.015) / sc;
  float dApol = mix(dArch, dRib, 0.28);
  return vec4(dApol, log2(sc), z.x / sc, z.y / sc);
}
`;

// --- Entry 07: LWE Lattice Horizon (unimodular basis B = U * L, B^-1, residual) ---
// Input vec4(x, y, z, skew) tests zero shear (0.0), default (0.95), and max shear (1.8).
function mat3MulColMajor(A, B) {
  const C = new Array(9).fill(0);
  for (let col = 0; col < 3; col++) {
    for (let row = 0; row < 3; row++) {
      let s = 0;
      for (let k = 0; k < 3; k++) {
        s += A[k * 3 + row] * B[col * 3 + k];
      }
      C[col * 3 + row] = s;
    }
  }
  return C;
}

function mat3VecColMajor(M, v) {
  return [
    M[0] * v[0] + M[3] * v[1] + M[6] * v[2],
    M[1] * v[0] + M[4] * v[1] + M[7] * v[2],
    M[2] * v[0] + M[5] * v[1] + M[8] * v[2],
  ];
}

function cpuEvalLweBasis(v) {
  const p = [v[0], v[1], v[2]];
  const s = v.length > 3 ? v[3] : 0.95;
  const U = [
    1.0, 0.0, 0.0,
    0.62 * s, 1.0, 0.0,
    0.34 * s, 0.52 * s, 1.0,
  ];
  const Uinv = [
    1.0, 0.0, 0.0,
    -0.62 * s, 1.0, 0.0,
    -0.34 * s + 0.3224 * s * s, -0.52 * s, 1.0,
  ];
  const L = [
    1.0, 0.28 * s, -0.18 * s,
    0.0, 1.0, 0.32 * s,
    0.0, 0.0, 1.0,
  ];
  const Linv = [
    1.0, -0.28 * s, 0.18 * s + 0.0896 * s * s,
    0.0, 1.0, -0.32 * s,
    0.0, 0.0, 1.0,
  ];
  const B = mat3MulColMajor(U, L);
  const Binv = mat3MulColMajor(Linv, Uinv);
  const bp = mat3VecColMajor(B, p);
  const rt = mat3VecColMajor(Binv, bp);
  const res = Math.hypot(rt[0] - p[0], rt[1] - p[1], rt[2] - p[2]);
  return [bp[0], bp[1], bp[2], res];
}

const GLSL_E07 = `
${GLSL_KERNEL_LWE_BASIS}
vec4 evalKernel(vec4 v) {
  vec3 p = v.xyz;
  float s = v.w;
  mat3 B;
  mat3 Binv;
  lweBuildBasis(s, B, Binv);
  vec3 bp = B * p;
  vec3 rt = Binv * bp;
  float res = length(rt - p);
  return vec4(bp.x, bp.y, bp.z, res);
}
`;

// --- Entry 10: Fricke-Vogt Quasicrystal Cavity (cubic invariant & gradient) ---
function cpuEvalFrickeVogt(p) {
  const x = p[0], y = p[1], z = p[2];
  const inv = x * x + y * y + z * z - 2.0 * x * y * z - 1.0;
  const f = inv - 0.25;
  const gx = 2.0 * x - 2.0 * y * z;
  const gy = 2.0 * y - 2.0 * x * z;
  const gz = 2.0 * z - 2.0 * x * y;
  return [f, gx, gy, gz];
}

const GLSL_E10 = `
${GLSL_KERNEL_FRICKE_VOGT}
vec4 evalKernel(vec4 v) {
  vec3 p = v.xyz;
  float f = invariantI(p) - 0.25;
  vec3 g = gradI(p);
  return vec4(f, g.x, g.y, g.z);
}
`;

export const GPU_KERNELS = [
  {
    id: "03-mandelbox-de",
    entry: "03",
    slug: "mandelbox-cathedral",
    name: "Mandelbox boxFold + sphereFold + scale DE",
    description: "11-iteration AmazingBox fold with 3D twist (s=-1.94, minR=0.48, twist=0.10), including fold-edge and minR boundaries.",
    params: { scale: E03_SCALE, twist: E03_TWIST, minR: E03_MIN_R, maxIter: E03_MAX_ITER },
    tolerance: 2e-4,
    channelTolerances: [
      { abs: 1e-4, rel: 2e-4 },
      { abs: 2e-4, rel: 2e-4 },
      { abs: 1e-4, rel: 1e-4 },
      { abs: 2e-4, rel: 2e-4 },
    ],
    outputChannels: ["de", "trapR2", "log2(dr)", "z.z/dr"],
    testVectors: [
      [0.35, -0.25, 0.42, 0.0],
      [-0.62, 0.48, -0.31, 0.0],
      [1.15, 0.22, -0.75, 0.0],
      [-0.18, -0.84, 0.56, 0.0],
      [0.77, -0.61, -0.19, 0.0],
      [1.45, -1.12, 0.88, 0.0],
      [-1.32, 0.67, 1.05, 0.0],
      [0.12, 0.28, -0.93, 0.0],
      // Boundary & fold-edge vectors (+/-1 box fold edges, origin, minR sphere)
      [1.0, 0.0, 0.0, 0.0],
      [-1.0, 1.0, -1.0, 0.0],
      [0.0, 0.0, 0.0, 0.0],
      [0.48, 0.0, 0.0, 0.0],
    ],
    cpuEval: cpuEvalMandelbox,
    glslBody: GLSL_E03,
  },
  {
    id: "04-quaternion-julia",
    entry: "04",
    slug: "quaternion-julia-4d",
    name: "Quaternion qMul / qSquare + derivative DE",
    description: "10-iteration 4D quaternion Julia recurrence with running derivative bound, including pure imaginary and nonzero-W slices.",
    params: { c: E04_C, maxIter: E04_MAX_ITER },
    tolerance: 2e-4,
    channelTolerances: [
      { abs: 1e-4, rel: 2e-4 },
      { abs: 2e-4, rel: 2e-4 },
      { abs: 1e-4, rel: 1e-4 },
      { abs: 2e-4, rel: 2e-4 },
    ],
    outputChannels: ["de", "r", "log2(|dq|)", "q.x"],
    testVectors: [
      [0.25, 0.15, -0.30, 0.0],
      [-0.45, 0.32, 0.21, 0.0],
      [0.82, -0.44, 0.51, 0.0],
      [-0.71, -0.58, -0.29, 0.0],
      [1.10, 0.35, -0.64, 0.0],
      [-0.12, 0.94, 0.18, 0.0],
      [0.53, -0.76, -0.42, 0.0],
      [0.08, -0.22, 0.67, 0.0],
      // Pure imaginary & nonzero-W 4D slice vectors
      [0.0, 0.50, -0.50, 0.0],
      [0.0, 0.0, 0.35, -0.45],
      [0.25, 0.15, -0.30, 0.42],
      [-0.31, 0.28, 0.19, -0.55],
    ],
    cpuEval: cpuEvalQuaternion,
    glslBody: GLSL_E04,
  },
  {
    id: "05-apollonian-fold",
    entry: "05",
    slug: "apollonian-crystal-tunnel",
    name: "Apollonian sphere inversion / Kleinian fold",
    description: "7-iteration Kleinian period fold and sphere inversion (invScale=1.18), including cell seam and clamp boundary.",
    params: { invScale: E05_INV_SCALE, iters: E05_ITERS, clampR2: 0.065 },
    tolerance: 2e-4,
    channelTolerances: [
      { abs: 1e-4, rel: 2e-4 },
      { abs: 1e-4, rel: 1e-4 },
      { abs: 2e-4, rel: 2e-4 },
      { abs: 2e-4, rel: 2e-4 },
    ],
    outputChannels: ["dApol", "log2(sc)", "z.x/sc", "z.y/sc"],
    testVectors: [
      [0.37, -0.43, 0.29, 0.0],
      [-0.54, 0.61, -0.38, 0.0],
      [0.73, 0.24, -0.66, 0.0],
      [-0.28, -0.71, 0.52, 0.0],
      [0.44, -0.19, -0.81, 0.0],
      [-0.63, 0.34, 0.47, 0.0],
      [0.19, 0.58, 0.22, 0.0],
      [-0.41, -0.33, -0.57, 0.0],
      // Seam and near-origin r2 clamp boundaries
      [0.999, -0.999, 0.0, 0.0],
      [0.02, -0.01, 0.01, 0.0],
      [0.5, 0.5, 0.5, 0.0],
    ],
    cpuEval: cpuEvalApollonian,
    glslBody: GLSL_E05,
  },
  {
    id: "07-lwe-basis",
    entry: "07",
    slug: "lwe-lattice-horizon",
    name: "LWE unimodular shear basis B = U * L & B^-1",
    description: "Unimodular basis transform and inverse round-trip across zero shear (0.0), default (0.95), and max shear (1.80).",
    params: { skewValues: [0.0, 0.95, 1.8] },
    tolerance: 1e-4,
    channelTolerances: [
      { abs: 5e-5, rel: 1e-5 },
      { abs: 5e-5, rel: 1e-5 },
      { abs: 5e-5, rel: 1e-5 },
      { abs: 1e-4, rel: 1e-4 },
    ],
    outputChannels: ["(Bp).x", "(Bp).y", "(Bp).z", "|B^-1 Bp - p|"],
    testVectors: [
      [1.0, 0.0, 0.0, 0.95],
      [0.0, 1.0, 0.0, 0.95],
      [0.0, 0.0, 1.0, 0.95],
      [1.5, -2.25, 0.75, 0.95],
      [-0.85, 1.40, -1.95, 0.95],
      [2.10, 0.65, -1.30, 0.95],
      // Zero shear (identity) and max shear (skew=1.80) boundary tests
      [1.5, -2.25, 0.75, 0.0],
      [-0.85, 1.40, -1.95, 0.0],
      [1.5, -2.25, 0.75, 1.8],
      [-1.25, 1.75, -1.50, 1.8],
      [0.0, 0.0, 0.0, 1.8],
    ],
    cpuEval: cpuEvalLweBasis,
    glslBody: GLSL_E07,
  },
  {
    id: "10-fricke-vogt-cubic",
    entry: "10",
    slug: "fricke-vogt-quasicrystal-cavity",
    name: "Fricke-Vogt cubic I(p) & analytical gradI(p)",
    description: "Level-set residual I(p) - C and exact gradient, including all 4 Cayley singularities (product=+1) and perturbations.",
    params: { C: 0.25 },
    tolerance: 1e-4,
    channelTolerances: [
      { abs: 5e-5, rel: 1e-5 },
      { abs: 5e-5, rel: 1e-5 },
      { abs: 5e-5, rel: 1e-5 },
      { abs: 5e-5, rel: 1e-5 },
    ],
    outputChannels: ["I(p)-C", "dI/dx", "dI/dy", "dI/dz"],
    testVectors: [
      [0.45, -0.35, 0.62, 0.0],
      [-0.82, 0.54, -0.27, 0.0],
      [1.15, 0.73, -0.48, 0.0],
      [-0.31, -0.94, 0.88, 0.0],
      [0.0, 0.5, -0.5, 0.0],
      [1.42, -1.08, 0.91, 0.0],
      // All 4 Cayley singularities (x*y*z = +1, gradI = 0)
      [1.0, 1.0, 1.0, 0.0],
      [1.0, -1.0, -1.0, 0.0],
      [-1.0, 1.0, -1.0, 0.0],
      [-1.0, -1.0, 1.0, 0.0],
      // Perturbations around Cayley singularities
      [1.001, 1.0, 1.0, 0.0],
      [1.0, -1.002, -1.0, 0.0],
    ],
    cpuEval: cpuEvalFrickeVogt,
    glslBody: GLSL_E10,
  },
];

// 5 targeted GPU fault-injection mutations (P10). Each mutant must FAIL real WebGL verification
// while the unmodified kernel PASSES.
export const GPU_MUTATIONS = [
  {
    id: "mut-03-fold-scale",
    kernelId: "03-mandelbox-de",
    description: "Incorrect Mandelbox fold scale (s = -1.84 instead of -1.94)",
    mutateGlsl(glslBody) {
      return glslBody.replace("float s = -1.94;", "float s = -1.84;");
    },
  },
  {
    id: "mut-04-quat-order",
    kernelId: "04-quaternion-julia",
    description: "Reversed quaternion component ordering (q.wzyx in qSquare)",
    mutateGlsl(glslBody) {
      return glslBody.replace("q = qSquare(q) + c;", "q = qSquare(q.wzyx) + c;");
    },
  },
  {
    id: "mut-05-inv-radius",
    kernelId: "05-apollonian-fold",
    description: "Incorrect Apollonian inversion radius (invScale = 1.28 instead of 1.18)",
    mutateGlsl(glslBody) {
      return glslBody.replace("apollonianStep(z, sc, 1.18, r2);", "apollonianStep(z, sc, 1.28, r2);");
    },
  },
  {
    id: "mut-07-lwe-transpose",
    kernelId: "07-lwe-basis",
    description: "Transposed LWE basis (transpose(B) * p instead of B * p)",
    mutateGlsl(glslBody) {
      return glslBody.replace("vec3 bp = B * p;", "vec3 bp = transpose(B) * p;");
    },
  },
  {
    id: "mut-10-fricke-grad",
    kernelId: "10-fricke-vogt-cubic",
    description: "Incorrect Fricke-Vogt gradient coefficient (+2.0*p.y*p.z instead of -2.0*p.y*p.z)",
    mutateGlsl(glslBody) {
      return glslBody.replace("2.0 * p.x - 2.0 * p.y * p.z,", "2.0 * p.x + 2.0 * p.y * p.z,");
    },
  },
];

export function buildKernelFragmentShader(kernel, glslBodyOverride) {
  const vecs = kernel.testVectors;
  const n = vecs.length;
  const initList = vecs.map((v) => {
    const w = v.length > 3 ? v[3] : 0.0;
    return "vec4(" + f32Literal(v[0]) + ", " + f32Literal(v[1]) + ", " + f32Literal(v[2]) + ", " + f32Literal(w) + ")";
  }).join(",\n    ");
  const body = glslBodyOverride != null ? glslBodyOverride : kernel.glslBody;
  return [
    "#version 300 es",
    "precision highp float;",
    "out vec4 fragColor;",
    body,
    "void main() {",
    "  const vec4 VECS[" + n + "] = vec4[" + n + "](",
    "    " + initList,
    "  );",
    "  int idx = clamp(int(floor(gl_FragCoord.x)), 0, " + (n - 1) + ");",
    "  fragColor = evalKernel(VECS[idx]);",
    "}",
    "",
  ].join("\n");
}

// Channel-specific combined tolerance: |g_i - c_i| <= a_i + r_i * |c_i|.
// P20 & P21: Strict dimension checks, Kahan-summed RMSE, and explicit maxNormalizedRatio.
export function computeErrorMetrics(gpuValues, cpuValues, tolerance, opts = {}) {
  if (!gpuValues || !cpuValues || typeof gpuValues.length !== "number" || typeof cpuValues.length !== "number") {
    throw new RangeError("computeErrorMetrics requires array-like gpuValues and cpuValues");
  }
  const n = gpuValues.length;
  if (n !== cpuValues.length) {
    throw new RangeError("computeErrorMetrics length mismatch: gpuValues.length=" + n + " !== cpuValues.length=" + cpuValues.length);
  }
  if (n === 0) {
    throw new RangeError("computeErrorMetrics requires non-empty output arrays");
  }
  if (n % 4 !== 0) {
    throw new RangeError("computeErrorMetrics length must be a multiple of 4 (RGBA), got " + n);
  }

  const channelTols = Array.isArray(opts.channelTolerances) ? opts.channelTolerances : null;
  const channelNames = Array.isArray(opts.outputChannels) ? opts.outputChannels : ["c0", "c1", "c2", "c3"];
  const vectors = Array.isArray(opts.testVectors) ? opts.testVectors : null;
  const params = opts.params || null;

  let maxAbsError = 0;
  let maxRelError = 0;
  let maxNormalizedRatio = 0;
  const sqErrors = [];
  let finiteCount = 0;
  let nanInfCount = 0;
  let exceededCount = 0;
  let worstOffender = null;

  for (let i = 0; i < n; i++) {
    const g = Number(gpuValues[i]);
    const c = Number(cpuValues[i]);
    const vecIdx = Math.floor(i / 4);
    const chIdx = i % 4;
    const chTol = channelTols && channelTols[chIdx]
      ? channelTols[chIdx]
      : { abs: tolerance, rel: tolerance };
    const allowed = chTol.abs + chTol.rel * Math.abs(Number.isFinite(c) ? c : 0);

    if (!Number.isFinite(g) || !Number.isFinite(c)) {
      nanInfCount += 1;
      exceededCount += 1;
      maxNormalizedRatio = Infinity;
      worstOffender = {
        vectorIndex: vecIdx,
        vector: vectors && vectors[vecIdx] ? vectors[vecIdx].slice() : null,
        channelIndex: chIdx,
        channel: channelNames[chIdx] || ("c" + chIdx),
        gpu: Number.isFinite(g) ? g : String(g),
        cpu: Number.isFinite(c) ? c : String(c),
        absError: null,
        relError: null,
        allowed: allowed,
        normalizedRatio: Infinity,
        params: params,
      };
      continue;
    }

    const absErr = Math.abs(g - c);
    const relErr = absErr / Math.max(Math.abs(c), 1e-12);
    const ratio = allowed > 0 ? absErr / allowed : (absErr > 0 ? Infinity : 0);

    if (absErr > maxAbsError) maxAbsError = absErr;
    if (relErr > maxRelError) maxRelError = relErr;
    if (absErr > allowed) exceededCount += 1;

    if (ratio >= maxNormalizedRatio) {
      maxNormalizedRatio = ratio;
      worstOffender = {
        vectorIndex: vecIdx,
        vector: vectors && vectors[vecIdx] ? vectors[vecIdx].slice() : null,
        channelIndex: chIdx,
        channel: channelNames[chIdx] || ("c" + chIdx),
        gpu: g,
        cpu: c,
        absError: absErr,
        relError: relErr,
        allowed: allowed,
        normalizedRatio: ratio,
        params: params,
      };
    }

    sqErrors.push(absErr * absErr);
    finiteCount += 1;
  }

  const sumSq = finiteCount > 0 ? kahanSum(sqErrors, { strict: true }) : NaN;
  const rmse = finiteCount > 0 ? Math.sqrt(sumSq / finiteCount) : NaN;
  const pass = nanInfCount === 0 && exceededCount === 0 && finiteCount === n && n > 0;
  return {
    pass,
    maxAbsError,
    maxRelError,
    maxNormalizedRatio,
    rmse,
    nanInfCount,
    exceededCount,
    finiteCount,
    totalComponents: n,
    worstOffender,
  };
}

export function classifyOverallStatus(counts) {
  const { passed, failed, skipped, total } = counts;
  if (failed > 0) return "FAIL";
  if (total === 0 || skipped === total) return "SKIPPED";
  if (skipped > 0 && passed > 0) return "PARTIAL";
  if (passed === total) return "PASS";
  return "PARTIAL";
}

function compileShader(gl, type, source) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(sh) || "shader compile error";
    gl.deleteShader(sh);
    throw new Error(info);
  }
  return sh;
}

function linkProgram(gl, vertSrc, fragSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog) || "program link error";
    gl.deleteProgram(prog);
    throw new Error(info);
  }
  return prog;
}

function executeKernelOnGl(gl, kernel, glslBodyOverride) {
  const n = kernel.testVectors.length;
  const cpuFlat = new Float64Array(n * 4);
  for (let i = 0; i < n; i++) {
    const out = kernel.cpuEval(kernel.testVectors[i]);
    cpuFlat[i * 4 + 0] = out[0];
    cpuFlat[i * 4 + 1] = out[1];
    cpuFlat[i * 4 + 2] = out[2];
    cpuFlat[i * 4 + 3] = out[3];
  }

  let tex = null;
  let fbo = null;
  let prog = null;
  try {
    if (gl.isContextLost()) {
      return {
        status: "FAIL",
        executed: false,
        detail: "WebGL context lost before kernel execution",
        metrics: null,
        glError: "CONTEXT_LOST",
      };
    }

    // Drain any prior GL errors cleanly
    while (gl.getError() !== gl.NO_ERROR) {}

    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, n, 1, 0, gl.RGBA, gl.FLOAT, null);

    fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

    const fbStatus = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (fbStatus !== gl.FRAMEBUFFER_COMPLETE) {
      return {
        status: "SKIPPED",
        executed: false,
        detail: "RGBA32F framebuffer incomplete (status 0x" + fbStatus.toString(16) + ")",
        metrics: null,
        glError: null,
      };
    }

    const fragSrc = buildKernelFragmentShader(kernel, glslBodyOverride);
    prog = linkProgram(gl, FULLSCREEN_VERT, fragSrc);

    gl.viewport(0, 0, n, 1);
    gl.useProgram(prog);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.finish();

    // P12: Pre-fill readback buffer with NaN so unwritten pixels are immediately caught.
    const gpuFlat = new Float32Array(n * 4);
    gpuFlat.fill(NaN);
    gl.readPixels(0, 0, n, 1, gl.RGBA, gl.FLOAT, gpuFlat);

    const glErr = gl.getError();
    const ctxLost = gl.isContextLost();
    if (ctxLost || glErr !== gl.NO_ERROR) {
      return {
        status: "FAIL",
        executed: true,
        detail: ctxLost
          ? "WebGL context lost during readPixels"
          : "WebGL error 0x" + glErr.toString(16) + " during execution/readback",
        metrics: null,
        glError: ctxLost ? "CONTEXT_LOST" : "0x" + glErr.toString(16),
      };
    }

    const metrics = computeErrorMetrics(gpuFlat, cpuFlat, kernel.tolerance, {
      channelTolerances: kernel.channelTolerances,
      outputChannels: kernel.outputChannels,
      testVectors: kernel.testVectors,
      params: kernel.params,
    });

    return {
      status: metrics.pass ? "PASS" : "FAIL",
      executed: true,
      detail: metrics.pass
        ? "GPU Float32 matches CPU Float64 within channel tolerances"
        : "Exceeded Float32 channel tolerance or produced non-finite output",
      metrics,
      glError: "NO_ERROR",
    };
  } catch (err) {
    return {
      status: "FAIL",
      executed: true,
      detail: String(err && err.message ? err.message : err),
      metrics: null,
      glError: "EXCEPTION",
    };
  } finally {
    try {
      gl.useProgram(null);
      if (prog) gl.deleteProgram(prog);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      if (fbo) gl.deleteFramebuffer(fbo);
      if (tex) gl.deleteTexture(tex);
    } catch (_) {}
  }
}

function buildSkippedReport(reason, hardware, meta, kernels) {
  const list = kernels || GPU_KERNELS;
  const plannedSamples = list.reduce((acc, k) => acc + k.testVectors.length, 0);
  return {
    verificationSchemaVersion: GPU_VERIFY_SCHEMA_VERSION,
    reportType: "gpu-differential-verification",
    assetVersion: meta.assetVersion,
    gitCommit: meta.commit,
    commit: meta.commit,
    branch: meta.branch,
    shaderSourceHash: GLSL_KERNELS_SOURCE_HASH,
    timestamp: new Date().toISOString(),
    userAgent: typeof navigator !== "undefined" && navigator.userAgent ? navigator.userAgent : "",
    hardware,
    overallStatus: "SKIPPED",
    reason,
    summary: {
      passed: 0,
      failed: 0,
      skipped: list.length,
      total: list.length,
      plannedSamples,
      executedSamples: 0,
      passedSamples: 0,
      failedSamples: 0,
      skippedSamples: plannedSamples,
      totalSamples: plannedSamples,
    },
    kernels: list.map((k) => ({
      id: k.id,
      entry: k.entry,
      slug: k.slug,
      name: k.name,
      description: k.description,
      status: "SKIPPED",
      tolerance: k.tolerance,
      channelTolerances: k.channelTolerances,
      sampleCount: k.testVectors.length,
      plannedSamples: k.testVectors.length,
      executedSamples: 0,
      componentCount: k.testVectors.length * 4,
      maxAbsError: null,
      maxRelError: null,
      maxNormalizedRatio: null,
      rmse: null,
      nanInfCount: 0,
      exceededCount: 0,
      worstOffender: null,
      detail: reason,
    })),
  };
}

function createVerificationGlContext() {
  const canvas = document.createElement("canvas");
  canvas.width = 16;
  canvas.height = 1;
  const gl = canvas.getContext("webgl2", {
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
  });
  return { canvas, gl };
}

function releaseVerificationGlContext(gl, canvas) {
  try {
    if (gl && !gl.isContextLost()) {
      gl.flush();
      if (gl && !gl.isContextLost()) {
        const lose = gl.getExtension("WEBGL_lose_context");
        if (lose) lose.loseContext();
      }
      if (canvas) { canvas.width = 0; canvas.height = 0; }
    }
  } catch (_) {}
  if (canvas) {
    canvas.width = 0;
    canvas.height = 0;
  }
}

function readHardwareInfo(gl) {
  const hardware = {
    webgl2: !!gl,
    floatColorBuffer: false,
    vendor: "unavailable",
    renderer: "unavailable",
    unmaskedVendor: null,
    unmaskedRenderer: null,
    glVersion: null,
    shadingLanguageVersion: null,
  };
  if (!gl) return hardware;
  hardware.vendor = String(gl.getParameter(gl.VENDOR) || "");
  hardware.renderer = String(gl.getParameter(gl.RENDERER) || "");
  hardware.glVersion = String(gl.getParameter(gl.VERSION) || "");
  hardware.shadingLanguageVersion = String(gl.getParameter(gl.SHADING_LANGUAGE_VERSION) || "");
  const dbg = gl.getExtension("WEBGL_debug_renderer_info");
  if (dbg) {
    hardware.unmaskedVendor = String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || "");
    hardware.unmaskedRenderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "");
  }
  const floatExt = gl.getExtension("EXT_color_buffer_float");
  hardware.floatColorBuffer = !!floatExt;
  return hardware;
}

export function runGpuVerification(options = {}) {
  const meta = {
    assetVersion: options.assetVersion || "v47",
    commit: options.commit || "stamped-at-deploy",
    branch: options.branch || "v1.3-scientific-engine",
  };
  const hardware = {
    webgl2: false,
    floatColorBuffer: false,
    vendor: "unavailable",
    renderer: "unavailable",
    unmaskedVendor: null,
    unmaskedRenderer: null,
    glVersion: null,
    shadingLanguageVersion: null,
  };

  if (typeof document === "undefined") {
    return buildSkippedReport("No DOM / WebGL2 context available in this environment", hardware, meta);
  }

  const { canvas, gl } = createVerificationGlContext();
  if (!gl) {
    releaseVerificationGlContext(null, canvas);
    return buildSkippedReport("WebGL2 is not supported or disabled on this device", hardware, meta);
  }

  const onPageHide = () => releaseVerificationGlContext(gl, canvas);
  if (typeof window !== "undefined") window.addEventListener("pagehide", onPageHide);

  const hw = readHardwareInfo(gl);
  if (!hw.floatColorBuffer) {
    if (typeof window !== "undefined") window.removeEventListener("pagehide", onPageHide);
    releaseVerificationGlContext(gl, canvas);
    return buildSkippedReport(
      "EXT_color_buffer_float is unsupported on this device (RGBA32F readback unavailable)",
      hw,
      meta
    );
  }

  const results = [];
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  let plannedSamples = 0;
  let executedSamples = 0;
  let passedSamples = 0;
  let failedSamples = 0;
  let skippedSamples = 0;

  try {
    for (let kIdx = 0; kIdx < GPU_KERNELS.length; kIdx++) {
      const kernel = GPU_KERNELS[kIdx];
      const n = kernel.testVectors.length;
      plannedSamples += n;
      const exec = executeKernelOnGl(gl, kernel, null);

      if (exec.status === "PASS") {
        passed += 1;
        executedSamples += n;
        passedSamples += n;
      } else if (exec.status === "SKIPPED") {
        skipped += 1;
        skippedSamples += n;
      } else {
        failed += 1;
        if (exec.executed) {
          executedSamples += n;
          failedSamples += n;
        } else {
          skippedSamples += n;
        }
      }

      const m = exec.metrics;
      results.push({
        id: kernel.id,
        entry: kernel.entry,
        slug: kernel.slug,
        name: kernel.name,
        description: kernel.description,
        status: exec.status,
        tolerance: kernel.tolerance,
        channelTolerances: kernel.channelTolerances,
        outputChannels: kernel.outputChannels,
        shaderHash: hashGlslSource(kernel.glslBody),
        sampleCount: n,
        plannedSamples: n,
        executedSamples: exec.executed ? n : 0,
        componentCount: n * 4,
        maxAbsError: m ? m.maxAbsError : null,
        maxRelError: m ? m.maxRelError : null,
        maxNormalizedRatio: m ? m.maxNormalizedRatio : null,
        rmse: m ? m.rmse : null,
        nanInfCount: m ? m.nanInfCount : 0,
        exceededCount: m ? m.exceededCount : 0,
        worstOffender: m ? m.worstOffender : null,
        glError: exec.glError,
        detail: exec.detail,
      });
    }
  } finally {
    if (typeof window !== "undefined") window.removeEventListener("pagehide", onPageHide);
    releaseVerificationGlContext(gl, canvas);
  }

  const overallStatus = classifyOverallStatus({
    passed,
    failed,
    skipped,
    total: results.length,
  });
  let reason = null;
  if (overallStatus === "FAIL") {
    reason = failed + " GPU kernel(s) failed differential verification";
  } else if (overallStatus === "SKIPPED") {
    reason = "RGBA32F framebuffer unsupported on this device";
  } else if (overallStatus === "PARTIAL") {
    reason = skipped + " GPU kernel(s) skipped while " + passed + " passed";
  }

  return {
    verificationSchemaVersion: GPU_VERIFY_SCHEMA_VERSION,
    reportType: "gpu-differential-verification",
    assetVersion: meta.assetVersion,
    gitCommit: meta.commit,
    commit: meta.commit,
    branch: meta.branch,
    shaderSourceHash: GLSL_KERNELS_SOURCE_HASH,
    timestamp: new Date().toISOString(),
    userAgent: typeof navigator !== "undefined" && navigator.userAgent ? navigator.userAgent : "",
    hardware: hw,
    overallStatus,
    reason,
    summary: {
      passed,
      failed,
      skipped,
      total: results.length,
      plannedSamples,
      executedSamples,
      passedSamples,
      failedSamples,
      skippedSamples,
      totalSamples: plannedSamples,
    },
    kernels: results,
  };
}

// Runs all 5 targeted GPU fault-injection mutations in real WebGL2:
// asserts each unmodified baseline PASSES and each mutated kernel FAILS.
export function runGpuMutationTests() {
  if (typeof document === "undefined") {
    return { overallStatus: "SKIPPED", killed: 0, total: GPU_MUTATIONS.length, results: [] };
  }
  const { canvas, gl } = createVerificationGlContext();
  if (!gl) {
    releaseVerificationGlContext(null, canvas);
    return { overallStatus: "SKIPPED", killed: 0, total: GPU_MUTATIONS.length, results: [] };
  }
  const onPageHide = () => releaseVerificationGlContext(gl, canvas);
  if (typeof window !== "undefined") window.addEventListener("pagehide", onPageHide);
  const hw = readHardwareInfo(gl);
  if (!hw.floatColorBuffer) {
    if (typeof window !== "undefined") window.removeEventListener("pagehide", onPageHide);
    releaseVerificationGlContext(gl, canvas);
    return { overallStatus: "SKIPPED", killed: 0, total: GPU_MUTATIONS.length, results: [] };
  }

  const results = [];
  let killed = 0;
  try {
    for (let i = 0; i < GPU_MUTATIONS.length; i++) {
      const mut = GPU_MUTATIONS[i];
      const kernel = GPU_KERNELS.find((k) => k.id === mut.kernelId);
      const mutatedGlsl = mut.mutateGlsl(kernel.glslBody);
      if (mutatedGlsl === kernel.glslBody) {
        results.push({
          id: mut.id,
          kernelId: mut.kernelId,
          description: mut.description,
          baselineStatus: "FAIL",
          mutatedStatus: "FAIL",
          killed: false,
          detail: "Mutation replacement did not alter GLSL source",
        });
        continue;
      }
      const baseExec = executeKernelOnGl(gl, kernel, null);
      const mutExec = executeKernelOnGl(gl, kernel, mutatedGlsl);
      const ok = baseExec.status === "PASS" && mutExec.status === "FAIL";
      if (ok) killed += 1;
      results.push({
        id: mut.id,
        kernelId: mut.kernelId,
        description: mut.description,
        baselineStatus: baseExec.status,
        mutatedStatus: mutExec.status,
        baselineMaxAbsError: baseExec.metrics ? baseExec.metrics.maxAbsError : null,
        mutatedMaxAbsError: mutExec.metrics ? mutExec.metrics.maxAbsError : null,
        killed: ok,
      });
    }
  } finally {
    if (typeof window !== "undefined") window.removeEventListener("pagehide", onPageHide);
    releaseVerificationGlContext(gl, canvas);
  }

  return {
    overallStatus: killed === GPU_MUTATIONS.length ? "PASS" : "FAIL",
    killed,
    total: GPU_MUTATIONS.length,
    shaderSourceHash: GLSL_KERNELS_SOURCE_HASH,
    results,
  };
}
