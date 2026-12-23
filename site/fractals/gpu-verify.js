/* Production CPU-to-GLSL differential verification for fractals.desync.us.
 * Executes real production GLSL math kernels from Entries 03, 04, 05, 07, and 10
 * into WebGL2 RGBA32F render targets (EXT_color_buffer_float) and compares readback
 * Float32 values against Float64 CPU reference implementations.
 * Plain ASCII. Zero client-side storage. MIT, Copyright (c) 2026 Joseph Ball.
 */

export const GPU_VERIFY_SCHEMA_VERSION = 1;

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

function rot2Cpu(a, x, y) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c * x - s * y, s * x + c * y];
}

// --- Entry 03: Mandelbox Cathedral (boxFold + sphereFold + twist + scale DE) ---
// Matches site/fractals/mandelbox-cathedral/mandelbox.js mapDE() with DEFAULTS:
// scale = -1.94, twist = 0.10, minR = 0.48, maxIter = 11.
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
    const xy = rot2Cpu(E03_TWIST, zx, zy);
    zx = xy[0]; zy = xy[1];
    const yz = rot2Cpu(E03_TWIST * 0.62, zy, zz);
    zy = yz[0]; zz = yz[1];
    zx = zx * s + p[0];
    zy = zy * s + p[1];
    zz = zz * s + p[2];
    dr = dr * Math.abs(s) + 1.0;
    if (r2 < trapX) trapX = r2;
    if (r2 > 256.0) break;
  }
  const lenZ = Math.hypot(zx, zy, zz);
  const absDr = Math.abs(dr);
  const de = (lenZ - 0.02) / absDr;
  const normDr = Math.max(absDr, 1.0);
  return [de, Math.min(trapX, 64.0), Math.log2(normDr), zz / normDr];
}

const GLSL_E03 = `
mat2 rot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}
vec4 evalKernel(vec3 p) {
  vec3 z = p;
  float dr = 1.0;
  float minR2 = max(0.48 * 0.48, 0.0225);
  const float fixedR2 = 1.0;
  float s = -1.94;
  mat2 rXY = rot2(0.10);
  mat2 rYZ = rot2(0.10 * 0.62);
  float trapX = 1e6;
  for (int i = 0; i < 11; i++) {
    z = clamp(z, -1.0, 1.0) * 2.0 - z;
    float r2 = dot(z, z);
    if (r2 < minR2) {
      float t = fixedR2 / minR2;
      z *= t;
      dr *= t;
    } else if (r2 < fixedR2) {
      float t = fixedR2 / r2;
      z *= t;
      dr *= t;
    }
    z.xy = rXY * z.xy;
    z.yz = rYZ * z.yz;
    z = z * s + p;
    dr = dr * abs(s) + 1.0;
    trapX = min(trapX, r2);
    if (r2 > 256.0) break;
  }
  float absDr = abs(dr);
  float de = (length(z) - 0.02) / absDr;
  float normDr = max(absDr, 1.0);
  return vec4(de, min(trapX, 64.0), log2(normDr), z.z / normDr);
}
`;

// --- Entry 04: 4D Quaternion Julia (qSquare, qMul, derivative DE) ---
// Matches site/fractals/quaternion-julia-4d/quaternion.js qSquare/qMul/mapDE().
const E04_C = [-0.52, 0.62, -0.18, 0.15];
const E04_W = 0.0;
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

function cpuEvalQuaternion(p) {
  let q = [p[0], p[1], p[2], E04_W];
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
  const lenDq = Math.hypot(dq[0], dq[1], dq[2], dq[3]);
  const de = 0.5 * r * Math.log(Math.max(r, 1.00001)) / Math.max(lenDq, 1e-10);
  return [de, r, Math.log2(Math.max(lenDq, 1.0)), q[0]];
}

const GLSL_E04 = `
vec4 qSquare(vec4 q) {
  return vec4(
    q.x * q.x - dot(q.yzw, q.yzw),
    2.0 * q.x * q.yzw
  );
}
vec4 qMul(vec4 a, vec4 b) {
  return vec4(
    a.x * b.x - dot(a.yzw, b.yzw),
    a.x * b.yzw + b.x * a.yzw + cross(a.yzw, b.yzw)
  );
}
vec4 evalKernel(vec3 p) {
  vec4 c = vec4(-0.52, 0.62, -0.18, 0.15);
  vec4 q = vec4(p, 0.0);
  vec4 dq = vec4(1.0, 0.0, 0.0, 0.0);
  float m2 = 0.0;
  for (int i = 0; i < 10; i++) {
    dq = 2.0 * qMul(q, dq);
    q = qSquare(q) + c;
    m2 = dot(q, q);
    if (m2 > 16.0) break;
  }
  float r = sqrt(max(m2, 1e-12));
  float lenDq = length(dq);
  float de = 0.5 * r * log(max(r, 1.00001)) / max(lenDq, 1e-10);
  return vec4(de, r, log2(max(lenDq, 1.0)), q.x);
}
`;

// --- Entry 05: Apollonian Crystal Tunnel (sphere inversion / Kleinian fold + scale) ---
// Matches site/fractals/apollonian-crystal-tunnel/apollonian.js mapDE() inner fold.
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
  const dApol = dArch + (dRib - dArch) * 0.28;
  const normSc = Math.max(sc, 1.0);
  return [dApol, Math.log2(normSc), zx / normSc, zy / normSc];
}

const GLSL_E05 = `
vec4 evalKernel(vec3 p) {
  vec3 z = p;
  float sc = 1.0;
  float invScale = 1.18;
  for (int i = 0; i < 7; i++) {
    z = -1.0 + 2.0 * fract(0.5 * z + 0.5);
    float r2 = dot(z, z);
    float k = invScale / max(r2, 0.065);
    z *= k;
    sc *= k;
  }
  float dArch = 0.24 * min(abs(z.y), abs(z.x)) / sc;
  float dRib = (0.26 * length(z.xy) - 0.015) / sc;
  float dApol = mix(dArch, dRib, 0.28);
  float normSc = max(sc, 1.0);
  return vec4(dApol, log2(normSc), z.x / normSc, z.y / normSc);
}
`;

// --- Entry 07: LWE Lattice Horizon (unimodular basis B = U * L, B*p, round-trip) ---
// Matches site/fractals/lwe-lattice-horizon/lwe.js buildBasis(s) column-major mat3.
const E07_SKEW = 0.85;

function mat3MulColMajor(A, B) {
  const out = new Array(9).fill(0);
  for (let col = 0; col < 3; col++) {
    for (let row = 0; row < 3; row++) {
      out[col * 3 + row] =
        A[0 * 3 + row] * B[col * 3 + 0] +
        A[1 * 3 + row] * B[col * 3 + 1] +
        A[2 * 3 + row] * B[col * 3 + 2];
    }
  }
  return out;
}

function mat3VecColMajor(M, v) {
  return [
    M[0] * v[0] + M[3] * v[1] + M[6] * v[2],
    M[1] * v[0] + M[4] * v[1] + M[7] * v[2],
    M[2] * v[0] + M[5] * v[1] + M[8] * v[2],
  ];
}

function cpuEvalLweBasis(p) {
  const s = E07_SKEW;
  const U = [1.0, 0.0, 0.0, 0.62 * s, 1.0, 0.0, 0.34 * s, 0.52 * s, 1.0];
  const Uinv = [1.0, 0.0, 0.0, -0.62 * s, 1.0, 0.0, -0.34 * s + 0.3224 * s * s, -0.52 * s, 1.0];
  const L = [1.0, 0.28 * s, -0.18 * s, 0.0, 1.0, 0.32 * s, 0.0, 0.0, 1.0];
  const Linv = [1.0, -0.28 * s, 0.18 * s + 0.0896 * s * s, 0.0, 1.0, -0.32 * s, 0.0, 0.0, 1.0];
  const B = mat3MulColMajor(U, L);
  const Binv = mat3MulColMajor(Linv, Uinv);
  const w = mat3VecColMajor(B, p);
  const back = mat3VecColMajor(Binv, w);
  const rtErr = Math.hypot(back[0] - p[0], back[1] - p[1], back[2] - p[2]);
  return [w[0], w[1], w[2], rtErr];
}

const GLSL_E07 = `
vec4 evalKernel(vec3 p) {
  float s = 0.85;
  mat3 U = mat3(
    1.0,     0.0,    0.0,
    0.62*s,  1.0,    0.0,
    0.34*s,  0.52*s, 1.0
  );
  mat3 Uinv = mat3(
    1.0,      0.0,     0.0,
    -0.62*s,  1.0,     0.0,
    -0.34*s + 0.3224*s*s, -0.52*s, 1.0
  );
  mat3 L = mat3(
    1.0,     0.28*s, -0.18*s,
    0.0,     1.0,     0.32*s,
    0.0,     0.0,     1.0
  );
  mat3 Linv = mat3(
    1.0,    -0.28*s,  0.18*s + 0.0896*s*s,
    0.0,     1.0,    -0.32*s,
    0.0,     0.0,     1.0
  );
  mat3 B = U * L;
  mat3 Binv = Linv * Uinv;
  vec3 w = B * p;
  vec3 back = Binv * w;
  return vec4(w, length(back - p));
}
`;

// --- Entry 10: Fricke-Vogt Quasicrystal Cavity (cubic F and analytical gradient) ---
// Matches site/fractals/fricke-vogt-quasicrystal-cavity/cavity.js invariantI/gradI/fieldF.
const E10_K = 0.25;

function cpuEvalFrickeVogt(p) {
  const x = p[0], y = p[1], z = p[2];
  const inv = x * x + y * y + z * z - 2.0 * x * y * z - 1.0;
  const f = inv - E10_K;
  const gx = 2.0 * x - 2.0 * y * z;
  const gy = 2.0 * y - 2.0 * x * z;
  const gz = 2.0 * z - 2.0 * x * y;
  return [f, gx, gy, gz];
}

const GLSL_E10 = `
float invariantI(vec3 p) {
  return p.x * p.x + p.y * p.y + p.z * p.z - 2.0 * p.x * p.y * p.z - 1.0;
}
vec3 gradI(vec3 p) {
  return vec3(
    2.0 * p.x - 2.0 * p.y * p.z,
    2.0 * p.y - 2.0 * p.x * p.z,
    2.0 * p.z - 2.0 * p.x * p.y
  );
}
vec4 evalKernel(vec3 p) {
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
    description: "11-iteration AmazingBox fold with 3D twist (s=-1.94, minR=0.48, twist=0.10).",
    tolerance: 2e-4,
    outputChannels: ["de", "trapR2", "log2(dr)", "z.z/dr"],
    testVectors: [
      [0.35, -0.25, 0.42],
      [-0.62, 0.48, -0.31],
      [1.15, 0.22, -0.75],
      [-0.18, -0.84, 0.56],
      [0.77, -0.61, -0.19],
      [1.45, -1.12, 0.88],
      [-1.32, 0.67, 1.05],
      [0.12, 0.28, -0.93],
    ],
    cpuEval: cpuEvalMandelbox,
    glslBody: GLSL_E03,
  },
  {
    id: "04-quaternion-julia",
    entry: "04",
    slug: "quaternion-julia-4d",
    name: "Quaternion qMul / qSquare + derivative DE",
    description: "10-iteration 4D quaternion Julia recurrence with running derivative bound.",
    tolerance: 2e-4,
    outputChannels: ["de", "r", "log2(|dq|)", "q.x"],
    testVectors: [
      [0.25, 0.15, -0.30],
      [-0.45, 0.32, 0.21],
      [0.82, -0.44, 0.51],
      [-0.71, -0.58, -0.29],
      [1.10, 0.35, -0.64],
      [-0.12, 0.94, 0.18],
      [0.53, -0.76, -0.42],
      [0.08, -0.22, 0.67],
    ],
    cpuEval: cpuEvalQuaternion,
    glslBody: GLSL_E04,
  },
  {
    id: "05-apollonian-fold",
    entry: "05",
    slug: "apollonian-crystal-tunnel",
    name: "Apollonian sphere inversion / Kleinian fold",
    description: "7-iteration Kleinian period fold and sphere inversion (invScale=1.18).",
    tolerance: 2e-4,
    outputChannels: ["dApol", "log2(sc)", "z.x/sc", "z.y/sc"],
    testVectors: [
      [0.37, -0.43, 0.29],
      [-0.54, 0.61, -0.38],
      [0.73, 0.24, -0.66],
      [-0.28, -0.71, 0.52],
      [0.44, -0.19, -0.81],
      [-0.63, 0.34, 0.47],
      [0.19, 0.58, 0.22],
      [-0.41, -0.33, -0.57],
    ],
    cpuEval: cpuEvalApollonian,
    glslBody: GLSL_E05,
  },
  {
    id: "07-lwe-basis",
    entry: "07",
    slug: "lwe-lattice-horizon",
    name: "Unimodular LWE basis B*v and round-trip",
    description: "Unimodular shear basis B = U*L (skew=0.85, det=1) and B^{-1}(B*v) residual.",
    tolerance: 1e-5,
    outputChannels: ["(Bv).x", "(Bv).y", "(Bv).z", "|B^-1 Bv - v|"],
    testVectors: [
      [1.0, 0.0, 0.0],
      [0.0, 1.0, 0.0],
      [0.0, 0.0, 1.0],
      [1.25, -0.75, 0.50],
      [-2.10, 1.40, -0.85],
      [0.65, 2.30, 1.75],
      [-0.90, -1.60, 2.20],
      [3.15, -2.45, 1.10],
    ],
    cpuEval: cpuEvalLweBasis,
    glslBody: GLSL_E07,
  },
  {
    id: "10-fricke-vogt-cubic",
    entry: "10",
    slug: "fricke-vogt-quasicrystal-cavity",
    name: "Fricke-Vogt cubic F(x,y,z) and analytic grad",
    description: "Cubic level set x^2+y^2+z^2-2xyz-1-k (k=0.25) and exact gradient.",
    tolerance: 1e-5,
    outputChannels: ["F(p)", "grad.x", "grad.y", "grad.z"],
    testVectors: [
      [0.20, -0.30, 0.40],
      [1.00, 1.00, 1.00],
      [-0.85, 0.62, 0.45],
      [0.74, -0.91, -0.33],
      [1.35, -0.48, 0.82],
      [-1.12, -0.65, 0.77],
      [0.05, 0.95, -0.88],
      [-0.42, 0.17, -1.25],
    ],
    cpuEval: cpuEvalFrickeVogt,
    glslBody: GLSL_E10,
  },
];

export function buildKernelFragmentShader(kernel) {
  const n = kernel.testVectors.length;
  const vecLines = kernel.testVectors
    .map((v) => "  vec3(" + f32Literal(v[0]) + ", " + f32Literal(v[1]) + ", " + f32Literal(v[2]) + ")")
    .join(",\n");
  return (
    "#version 300 es\n" +
    "precision highp float;\n" +
    "out vec4 fragColor;\n" +
    "const int N_SAMPLES = " + n + ";\n" +
    "const vec3 TEST_VECS[" + n + "] = vec3[" + n + "](\n" +
    vecLines + "\n" +
    ");\n" +
    kernel.glslBody.trim() + "\n" +
    "void main() {\n" +
    "  int idx = clamp(int(gl_FragCoord.x), 0, N_SAMPLES - 1);\n" +
    "  fragColor = evalKernel(TEST_VECS[idx]);\n" +
    "}\n"
  );
}

export function computeErrorMetrics(gpuValues, cpuValues, tolerance) {
  if (!gpuValues || !cpuValues || gpuValues.length !== cpuValues.length || gpuValues.length === 0) {
    throw new Error("gpuValues and cpuValues must be non-empty arrays of equal length");
  }
  const componentCount = cpuValues.length;
  const sampleCount = Math.floor(componentCount / 4);
  let maxAbsError = 0;
  let maxRelError = 0;
  let sqSum = 0;
  let sqComp = 0;
  let nanInfCount = 0;

  for (let i = 0; i < componentCount; i++) {
    const g = Number(gpuValues[i]);
    const c = Number(cpuValues[i]);
    if (!Number.isFinite(g) || !Number.isFinite(c)) {
      nanInfCount += 1;
      continue;
    }
    const absErr = Math.abs(g - c);
    const relErr = absErr / Math.max(Math.abs(c), 1e-12);
    if (absErr > maxAbsError) maxAbsError = absErr;
    if (relErr > maxRelError) maxRelError = relErr;
    // Kahan compensated sum for RMSE
    const y = absErr * absErr - sqComp;
    const t = sqSum + y;
    sqComp = (t - sqSum) - y;
    sqSum = t;
  }

  const finiteCount = componentCount - nanInfCount;
  const rmse = finiteCount > 0 ? Math.sqrt(sqSum / finiteCount) : Number.NaN;
  const pass = nanInfCount === 0 && maxAbsError <= tolerance;

  return {
    sampleCount,
    componentCount,
    maxAbsError,
    maxRelError,
    rmse: Number.isFinite(rmse) ? rmse : null,
    nanInfCount,
    tolerance,
    status: pass ? "PASS" : "FAIL",
  };
}

function compileShader(gl, type, source) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) || "shader compile failed";
    gl.deleteShader(sh);
    throw new Error(log);
  }
  return sh;
}

function linkProgram(gl, vertSrc, fragSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  let fs;
  try {
    fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  } catch (err) {
    gl.deleteShader(vs);
    throw err;
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) || "program link failed";
    gl.deleteProgram(prog);
    throw new Error(log);
  }
  return prog;
}

function buildSkippedReport(reason, hardware, meta) {
  const kernels = GPU_KERNELS.map((k) => ({
    id: k.id,
    entry: k.entry,
    slug: k.slug,
    name: k.name,
    description: k.description,
    status: "SKIPPED",
    tolerance: k.tolerance,
    sampleCount: k.testVectors.length,
    componentCount: k.testVectors.length * 4,
    maxAbsError: null,
    maxRelError: null,
    rmse: null,
    nanInfCount: 0,
    detail: reason,
  }));
  return {
    verificationSchemaVersion: GPU_VERIFY_SCHEMA_VERSION,
    reportType: "gpu-differential-verification",
    assetVersion: meta.assetVersion,
    gitCommit: meta.commit,
    commit: meta.commit,
    branch: meta.branch,
    timestamp: new Date().toISOString(),
    userAgent: typeof navigator !== "undefined" && navigator.userAgent ? navigator.userAgent : "",
    hardware,
    overallStatus: "SKIPPED",
    reason,
    summary: {
      passed: 0,
      failed: 0,
      skipped: kernels.length,
      total: kernels.length,
      totalSamples: kernels.reduce((acc, k) => acc + k.sampleCount, 0),
    },
    kernels,
  };
}

export function runGpuVerification(options = {}) {
  const buildMeta = options.buildMeta || {};
  const meta = {
    assetVersion: options.assetVersion || buildMeta.assetVersion || "v47",
    commit: buildMeta.commit || buildMeta.gitCommit || "stamped-at-deploy",
    branch: buildMeta.branch || null,
  };

  let canvas = null;
  try {
    if (typeof options.createCanvas === "function") {
      canvas = options.createCanvas();
    } else if (typeof document !== "undefined" && typeof document.createElement === "function") {
      canvas = document.createElement("canvas");
    }
  } catch (_) {
    canvas = null;
  }

  if (!canvas || typeof canvas.getContext !== "function") {
    return buildSkippedReport(
      "Canvas unavailable in this runtime",
      { webgl2Supported: false, floatFboSupported: false, renderer: "unavailable", vendor: "unavailable", glVersion: "unavailable" },
      meta,
    );
  }

  let gl = null;
  try {
    gl = canvas.getContext("webgl2", { preserveDrawingBuffer: false, antialias: false, depth: false, stencil: false });
  } catch (_) {
    gl = null;
  }

  if (!gl) {
    return buildSkippedReport(
      "WebGL2 context unavailable on this device/browser",
      { webgl2Supported: false, floatFboSupported: false, renderer: "unavailable", vendor: "unavailable", glVersion: "unavailable" },
      meta,
    );
  }

  const dbg = gl.getExtension("WEBGL_debug_renderer_info");
  const renderer = String((dbg && gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || "unknown");
  const vendor = String((dbg && gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL)) || gl.getParameter(gl.VENDOR) || "unknown");
  const glVersion = String(gl.getParameter(gl.VERSION) || "WebGL 2.0");

  const floatExt = gl.getExtension("EXT_color_buffer_float");
  if (!floatExt) {
    const lose = gl.getExtension("WEBGL_lose_context");
    if (lose) lose.loseContext();
    return buildSkippedReport(
      "Missing WebGL2 extension EXT_color_buffer_float (RGBA32F render target unsupported)",
      { webgl2Supported: true, floatFboSupported: false, renderer, vendor, glVersion },
      meta,
    );
  }

  const hardware = {
    webgl2Supported: true,
    floatFboSupported: true,
    renderer,
    vendor,
    glVersion,
  };

  const results = [];
  let passed = 0;
  let failed = 0;
  let skipped = 0;

  try {
    for (let kIdx = 0; kIdx < GPU_KERNELS.length; kIdx++) {
      const kernel = GPU_KERNELS[kIdx];
      const n = kernel.testVectors.length;
      const tex = gl.createTexture();
      const fbo = gl.createFramebuffer();
      let prog = null;
      try {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, n, 1, 0, gl.RGBA, gl.FLOAT, null);

        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        const fboStatus = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
        if (fboStatus !== gl.FRAMEBUFFER_COMPLETE) {
          hardware.floatFboSupported = false;
          skipped += 1;
          results.push({
            id: kernel.id,
            entry: kernel.entry,
            slug: kernel.slug,
            name: kernel.name,
            description: kernel.description,
            status: "SKIPPED",
            tolerance: kernel.tolerance,
            sampleCount: n,
            componentCount: n * 4,
            maxAbsError: null,
            maxRelError: null,
            rmse: null,
            nanInfCount: 0,
            detail: "RGBA32F framebuffer incomplete (status 0x" + fboStatus.toString(16) + ")",
          });
          continue;
        }

        const fragSrc = buildKernelFragmentShader(kernel);
        prog = linkProgram(gl, FULLSCREEN_VERT, fragSrc);
        gl.viewport(0, 0, n, 1);
        gl.useProgram(prog);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        const gpuOut = new Float32Array(n * 4);
        gl.readPixels(0, 0, n, 1, gl.RGBA, gl.FLOAT, gpuOut);

        const cpuOut = new Float64Array(n * 4);
        for (let i = 0; i < n; i++) {
          const ref = kernel.cpuEval(kernel.testVectors[i]);
          cpuOut[i * 4 + 0] = ref[0];
          cpuOut[i * 4 + 1] = ref[1];
          cpuOut[i * 4 + 2] = ref[2];
          cpuOut[i * 4 + 3] = ref[3];
        }

        const metrics = computeErrorMetrics(gpuOut, cpuOut, kernel.tolerance);
        if (metrics.status === "PASS") passed += 1;
        else failed += 1;
        results.push({
          id: kernel.id,
          entry: kernel.entry,
          slug: kernel.slug,
          name: kernel.name,
          description: kernel.description,
          status: metrics.status,
          tolerance: metrics.tolerance,
          sampleCount: metrics.sampleCount,
          componentCount: metrics.componentCount,
          maxAbsError: metrics.maxAbsError,
          maxRelError: metrics.maxRelError,
          rmse: metrics.rmse,
          nanInfCount: metrics.nanInfCount,
          detail: metrics.status === "PASS"
            ? "GPU Float32 matches CPU Float64 within tolerance"
            : "Exceeded Float32 tolerance or produced non-finite output",
        });
      } catch (err) {
        failed += 1;
        results.push({
          id: kernel.id,
          entry: kernel.entry,
          slug: kernel.slug,
          name: kernel.name,
          description: kernel.description,
          status: "FAIL",
          tolerance: kernel.tolerance,
          sampleCount: n,
          componentCount: n * 4,
          maxAbsError: null,
          maxRelError: null,
          rmse: null,
          nanInfCount: 0,
          detail: String(err && err.message ? err.message : err),
        });
      } finally {
        if (prog) gl.deleteProgram(prog);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.bindTexture(gl.TEXTURE_2D, null);
        if (fbo) gl.deleteFramebuffer(fbo);
        if (tex) gl.deleteTexture(tex);
      }
    }
  } finally {
    const lose = gl.getExtension("WEBGL_lose_context");
    if (lose) lose.loseContext();
  }

  let overallStatus = "PASS";
  let reason = null;
  if (failed > 0) {
    overallStatus = "FAIL";
    reason = failed + " GPU kernel(s) failed differential verification";
  } else if (skipped === results.length) {
    overallStatus = "SKIPPED";
    reason = "RGBA32F framebuffer unsupported on this device";
  }

  return {
    verificationSchemaVersion: GPU_VERIFY_SCHEMA_VERSION,
    reportType: "gpu-differential-verification",
    assetVersion: meta.assetVersion,
    gitCommit: meta.commit,
    commit: meta.commit,
    branch: meta.branch,
    timestamp: new Date().toISOString(),
    userAgent: typeof navigator !== "undefined" && navigator.userAgent ? navigator.userAgent : "",
    hardware,
    overallStatus,
    reason,
    summary: {
      passed,
      failed,
      skipped,
      total: results.length,
      totalSamples: results.reduce((acc, k) => acc + k.sampleCount, 0),
    },
    kernels: results,
  };
}
