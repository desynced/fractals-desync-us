/* Authoritative shared GLSL mathematical kernels for fractals.desync.us.
 * Imported by BOTH the live production WebGL2 renderers (Entries 03, 04, 05, 07, 10)
 * AND the CPU-to-GLSL differential verification module (site/fractals/gpu-verify.js),
 * ensuring GPU verification compiles and executes the exact production math functions.
 * Plain ASCII. Zero DOM, zero storage. MIT, Copyright (c) 2026 Joseph Ball.
 */

export const GLSL_KERNEL_ROT2 = `
mat2 rot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}
`;

// Entry 03: Mandelbox Cathedral - single AmazingBox fold + sphere fold + twist + scale step.
export const GLSL_KERNEL_MANDELBOX = `
void mandelboxStep(
  inout vec3 z,
  inout float dr,
  vec3 p,
  float s,
  float minR2,
  bool doTwist,
  mat2 rXY,
  mat2 rYZ,
  out float r2
) {
  // Box fold
  z = clamp(z, -1.0, 1.0) * 2.0 - z;
  // Sphere fold
  r2 = dot(z, z);
  const float fixedR2 = 1.0;
  if (r2 < minR2) {
    float t = fixedR2 / minR2;
    z *= t;
    dr *= t;
  } else if (r2 < fixedR2) {
    float t = fixedR2 / r2;
    z *= t;
    dr *= t;
  }
  if (doTwist) {
    z.xy = rXY * z.xy;
    z.yz = rYZ * z.yz;
  }
  z = z * s + p;
  dr = dr * abs(s) + 1.0;
}
`;

// Entry 04: 4D Quaternion Julia - Hamilton quaternion square and product.
export const GLSL_KERNEL_QUATERNION = `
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
`;

// Entry 05: Apollonian Crystal Tunnel - Kleinian periodic fold + sphere inversion step.
export const GLSL_KERNEL_APOLLONIAN = `
void apollonianStep(inout vec3 z, inout float sc, float invScale, out float r2) {
  z = -1.0 + 2.0 * fract(0.5 * z + 0.5);
  r2 = dot(z, z);
  float k = invScale / max(r2, 0.065);
  z *= k;
  sc *= k;
}
`;

// Entry 07: LWE Lattice Horizon - unimodular shear basis B = U * L and exact inverse B^-1.
export const GLSL_KERNEL_LWE_BASIS = `
void lweBuildBasis(float s, out mat3 B, out mat3 Binv) {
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
  B = U * L;
  Binv = Linv * Uinv;
}
`;

// Entry 10: Fricke-Vogt Quasicrystal Cavity - cubic invariant I(p) and exact gradient gradI(p).
export const GLSL_KERNEL_FRICKE_VOGT = `
float invariantI(vec3 p) {
  return p.x * p.x + p.y * p.y + p.z * p.z - 2.0 * p.x * p.y * p.z - 1.0;
}

vec3 gradI(vec3 p) {
  // Exact gradient of I(x,y,z) = x^2 + y^2 + z^2 - 2xyz - 1.
  return vec3(
    2.0 * p.x - 2.0 * p.y * p.z,
    2.0 * p.y - 2.0 * p.x * p.z,
    2.0 * p.z - 2.0 * p.x * p.y
  );
}
`;

export const GLSL_KERNEL_SOURCES = Object.freeze({
  rot2: GLSL_KERNEL_ROT2,
  mandelbox: GLSL_KERNEL_MANDELBOX,
  quaternion: GLSL_KERNEL_QUATERNION,
  apollonian: GLSL_KERNEL_APOLLONIAN,
  lweBasis: GLSL_KERNEL_LWE_BASIS,
  frickeVogt: GLSL_KERNEL_FRICKE_VOGT,
});

// Deterministic 64-bit FNV-1a hex digest (two independent 32-bit lanes) of canonical GLSL source.
export function hashGlslSource(text) {
  const s = String(text == null ? "" : text);
  let h1 = 0x811c9dc5;
  let h2 = 0x050c5d1f;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (ch ^ ((i * 31) & 0xff));
    h2 = Math.imul(h2, 0x01000193) >>> 0;
  }
  return "fnv1a64:" + h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

export const GLSL_KERNELS_SOURCE_HASH = hashGlslSource(
  Object.keys(GLSL_KERNEL_SOURCES)
    .sort()
    .map((k) => k + ":" + GLSL_KERNEL_SOURCES[k])
    .join("\n---\n")
);
