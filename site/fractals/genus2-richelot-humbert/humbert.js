/* Genus-2 Richelot / Humbert Slice (13) - WebGL2 translucent Humbert membrane
 * pierced by the exact superspecial Richelot (2,2)-isogeny lattice, with
 * elliptic-product nodes on H_1 and gold splitting bridges.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { PANEL_HTML } from "./panel.js?v=60";
import { createHashState } from "../hash-state.js?v=60";
import {
  createDrs, bindSliderScale, createGpuLoop, bindGpuWake, gpuIdleReady, createCameraInertia, bindCanvasInertia, noteGpuDraw, nativeDpr, applyCanvasSize, bindStandardHotkeys,
  exportHiResPNG, stampName, toggleFullscreen, injectModePanel, mountChrome,
  updateHint, GLSL_HEAT,
} from "../engine.js?v=60";
import {
  PRIMES, buildGraph, walkInit, walkStep, massSum, splitMass,
  firstJacobian, firstProduct, humbertHeight,
} from "./richelot.js?v=60";

export const VIEW_PRESETS = [
  { name: "Humbert Wall Overview", prime: 1, cam: 0, opacity: 0.52, wall: true, splitHi: true, impulse: "jac" },
  { name: "Splitting Bridge Dive", prime: 1, cam: 1, opacity: 0.48, wall: true, splitHi: true, impulse: "jac" },
  { name: "SIKE Break Impulse", prime: 2, cam: 1, opacity: 0.55, wall: true, splitHi: true, impulse: "jac" },
  { name: "Prime p = 11 (Compact)", prime: 0, cam: 0, opacity: 0.70, wall: true, splitHi: true, impulse: "jac" },
  { name: "Top Igusa Slice", prime: 1, cam: 2, opacity: 0.40, wall: true, splitHi: false, impulse: "split" },
];

export const CAMERA_PRESETS = [
  { name: "Wall Overview", yaw: 0.95, pitch: 0.58, dist: 3.85 },
  { name: "Bridge Dive", yaw: 0.22, pitch: 0.18, dist: 2.35 },
  { name: "Top Igusa", yaw: 0.10, pitch: 1.08, dist: 3.25 },
];

export const DEFAULTS = Object.freeze({
  view: 0, prime: 1, cam: 0, zoom: 1.0, yawOff: 0.0, pitchOff: 0.0,
  anim: true, stepRate: 1.05, lazy: 0.16, glow: 1.10, opacity: 0.52,
  wall: true, splitHi: true, pal: 0, qual: 0,
});

const PALETTES = [
  { name: "Siegel Glass", stops: ["#061018", "#1a6a78", "#7af0e0", "#f4fff8"] },
  { name: "Humbert Gold", stops: ["#140e04", "#8a5a12", "#ffd27a", "#fff6d8"] },
  { name: "Split Emerald", stops: ["#04140c", "#0d6b38", "#7dff9a", "#e8ffe8"] },
  { name: "Igusa Violet", stops: ["#10061c", "#5a1f96", "#e08cff", "#7af0ff"] },
  { name: "Obsidian Arc", stops: ["#08080c", "#3a3a48", "#c8c8d8", "#ffe08a"] },
];

const ZOOM_MIN = 0.45, ZOOM_MAX = 3.6;

function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }

function mat4Identity() {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}
function mat4Mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return o;
}
function mat4Perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2);
  const o = new Float32Array(16);
  o[0] = f / aspect; o[5] = f;
  o[10] = (far + near) / (near - far);
  o[11] = -1;
  o[14] = (2 * far * near) / (near - far);
  return o;
}
function mat4LookAt(eye, target, up) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let zl = Math.hypot(zx, zy, zz) || 1;
  zx /= zl; zy /= zl; zz /= zl;
  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  let xl = Math.hypot(xx, xy, xz) || 1;
  xx /= xl; xy /= xl; xz /= xl;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  const o = mat4Identity();
  o[0] = xx; o[1] = yx; o[2] = zx;
  o[4] = xy; o[5] = yy; o[6] = zy;
  o[8] = xz; o[9] = yz; o[10] = zz;
  o[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  o[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  o[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  return o;
}
function projectPoint(mvp, p, w, h) {
  const x = mvp[0] * p[0] + mvp[4] * p[1] + mvp[8] * p[2] + mvp[12];
  const y = mvp[1] * p[0] + mvp[5] * p[1] + mvp[9] * p[2] + mvp[13];
  const z = mvp[2] * p[0] + mvp[6] * p[1] + mvp[10] * p[2] + mvp[14];
  const ww = mvp[3] * p[0] + mvp[7] * p[1] + mvp[11] * p[2] + mvp[15];
  if (ww <= 1e-6) return null;
  return {
    x: (x / ww * 0.5 + 0.5) * w,
    y: (1 - (y / ww * 0.5 + 0.5)) * h,
    z: z / ww,
    w: ww,
  };
}
function hexToRgb(h) {
  return [
    parseInt(h.slice(1, 3), 16) / 255,
    parseInt(h.slice(3, 5), 16) / 255,
    parseInt(h.slice(5, 7), 16) / 255,
  ];
}

function buildIcosphere(subdiv) {
  const t = (1 + Math.sqrt(5)) / 2;
  let verts = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
    [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ].map((v) => {
    const n = Math.hypot(v[0], v[1], v[2]);
    return [v[0] / n, v[1] / n, v[2] / n];
  });
  let faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  const midCache = new Map();
  function midpoint(a, b) {
    const key = a < b ? a + "," + b : b + "," + a;
    if (midCache.has(key)) return midCache.get(key);
    const va = verts[a], vb = verts[b];
    const m = [(va[0] + vb[0]) * 0.5, (va[1] + vb[1]) * 0.5, (va[2] + vb[2]) * 0.5];
    const n = Math.hypot(m[0], m[1], m[2]) || 1;
    const id = verts.length;
    verts.push([m[0] / n, m[1] / n, m[2] / n]);
    midCache.set(key, id);
    return id;
  }
  for (let s = 0; s < subdiv; s++) {
    const next = [];
    midCache.clear();
    for (let i = 0; i < faces.length; i++) {
      const f = faces[i];
      const a = midpoint(f[0], f[1]);
      const b = midpoint(f[1], f[2]);
      const c = midpoint(f[2], f[0]);
      next.push([f[0], a, c], [f[1], b, a], [f[2], c, b], [a, b, c]);
    }
    faces = next;
  }
  const pos = new Float32Array(verts.length * 3);
  for (let i = 0; i < verts.length; i++) {
    pos[i * 3] = verts[i][0]; pos[i * 3 + 1] = verts[i][1]; pos[i * 3 + 2] = verts[i][2];
  }
  const idx = new Uint16Array(faces.length * 3);
  for (let i = 0; i < faces.length; i++) {
    idx[i * 3] = faces[i][0]; idx[i * 3 + 1] = faces[i][1]; idx[i * 3 + 2] = faces[i][2];
  }
  return { pos, idx };
}

function buildTube(sides, segs) {
  const verts = [];
  const idx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      verts.push(t, Math.cos(a), Math.sin(a));
    }
  }
  const stride = sides + 1;
  for (let i = 0; i < segs; i++) {
    for (let s = 0; s < sides; s++) {
      const a = i * stride + s;
      const b = a + stride;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return { pos: new Float32Array(verts), idx: new Uint16Array(idx) };
}

function buildLoop(sides, segs) {
  const verts = [];
  const idx = [];
  for (let i = 0; i <= segs; i++) {
    const u = (i / segs) * Math.PI * 2;
    for (let s = 0; s <= sides; s++) {
      const v = (s / sides) * Math.PI * 2;
      verts.push(u, v, 0);
    }
  }
  const stride = sides + 1;
  for (let i = 0; i < segs; i++) {
    for (let s = 0; s < sides; s++) {
      const a = i * stride + s;
      const b = a + stride;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return { pos: new Float32Array(verts), idx: new Uint16Array(idx) };
}

function buildMembrane(n) {
  const verts = [];
  const idx = [];
  const ext = 1.42;
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const x = -ext + (2 * ext) * (i / n);
      const z = -ext + (2 * ext) * (j / n);
      const y = humbertHeight(x, z);
      const dx = 0.02;
      const yx = (humbertHeight(x + dx, z) - humbertHeight(x - dx, z)) / (2 * dx);
      const yz = (humbertHeight(x, z + dx) - humbertHeight(x, z - dx)) / (2 * dx);
      let nx = -yx, ny = 1, nz = -yz;
      const nl = Math.hypot(nx, ny, nz) || 1;
      verts.push(x, y, z, nx / nl, ny / nl, nz / nl, i / n, j / n);
    }
  }
  const stride = n + 1;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  return { pos: new Float32Array(verts), idx: new Uint16Array(idx) };
}

const VERT_MEM = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec2 aUV;
uniform mat4 uMVP;
uniform float uTime;
out vec3 vNrm;
out vec3 vWorld;
out vec2 vUV;
void main() {
  vec3 p = aPos;
  float ripple = 0.018 * sin(9.0 * p.x + 1.7 * uTime) * cos(8.0 * p.z - 1.3 * uTime);
  p.y += ripple;
  gl_Position = uMVP * vec4(p, 1.0);
  vNrm = aNrm;
  vWorld = p;
  vUV = aUV;
}`;

const FRAG_MEM = `#version 300 es
precision highp float;
in vec3 vNrm;
in vec3 vWorld;
in vec2 vUV;
uniform float uOpacity;
uniform float uMode;
uniform float uTime;
uniform vec3 uPal0;
uniform vec3 uPal1;
uniform vec3 uPal2;
uniform vec3 uPal3;
uniform vec3 uEye;
out vec4 fragColor;
void main() {
  vec3 N = normalize(vNrm);
  vec3 V = normalize(uEye - vWorld);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 1.8);
  float igusa = 0.5 + 0.5 * sin(6.2831853 * (vUV.x * 4.0 + 0.15 * uTime))
                    * cos(6.2831853 * (vUV.y * 3.0 - 0.11 * uTime));
  float saddle = clamp(0.5 + 0.42 * (vWorld.x * vWorld.x - vWorld.z * vWorld.z), 0.0, 1.0);
  float edge = smoothstep(0.0, 0.08, vUV.x) * smoothstep(0.0, 0.08, vUV.y)
             * smoothstep(0.0, 0.08, 1.0 - vUV.x) * smoothstep(0.0, 0.08, 1.0 - vUV.y);
  vec3 glass = mix(uPal1, uPal2, saddle);
  glass = mix(glass, uPal3, 0.28 * igusa + 0.45 * fres);
  glass += uPal3 * fres * 0.65;
  float alpha = uOpacity * edge * (0.34 + 0.46 * fres + 0.16 * igusa);
  if (uMode > 0.5) {
    glass = mix(vec3(0.10, 0.28, 0.34), vec3(0.22, 0.78, 0.66), saddle);
    glass = mix(glass, vec3(0.95, 0.78, 0.22), igusa * 0.40 + fres * 0.25);
    alpha = uOpacity * edge * (0.38 + 0.36 * fres);
  }
  if (uMode > 1.5) {
    glass = mix(vec3(0.08, 0.12, 0.22), vec3(0.90, 0.58, 0.14), igusa);
    alpha = uOpacity * edge * 0.50;
  }
  fragColor = vec4(glass, clamp(alpha, 0.0, 0.88));
}`;

const VERT_NODE = `#version 300 es
layout(location=0) in vec3 aPos;
uniform mat4 uMVP;
uniform sampler2D uPos;
uniform sampler2D uProb;
uniform sampler2D uMeta;
uniform float uN;
uniform float uGlow;
uniform float uMode;
out vec3 vNrm;
out vec3 vWorld;
out float vProb;
out float vKind;
out float vDist;
out float vDeg;
void main() {
  int id = gl_InstanceID;
  float u = (float(id) + 0.5) / uN;
  vec4 P = texture(uPos, vec2(u, 0.5));
  float pr = texture(uProb, vec2(u, 0.5)).r;
  vec4 meta = texture(uMeta, vec2(u, 0.5));
  float scale = 0.048 + 0.046 * pow(clamp(pr * uN, 0.0, 8.0), 0.42) * (0.55 + 0.45 * uGlow);
  if (meta.r > 0.5) scale *= 1.22;
  if (uMode > 0.5) scale = 0.044 + 0.024 * pow(clamp(pr * uN, 0.0, 6.0), 0.35);
  vec3 world = P.xyz + aPos * scale;
  gl_Position = uMVP * vec4(world, 1.0);
  vNrm = aPos;
  vWorld = world;
  vProb = pr;
  vKind = meta.r;
  vDist = meta.g;
  vDeg = meta.b;
}`;

const FRAG_NODE = `#version 300 es
precision highp float;
in vec3 vNrm;
in vec3 vWorld;
in float vProb;
in float vKind;
in float vDist;
in float vDeg;
uniform float uN;
uniform float uGlow;
uniform float uMode;
uniform float uHeat;
uniform vec3 uPal0;
uniform vec3 uPal1;
uniform vec3 uPal2;
uniform vec3 uPal3;
out vec4 fragColor;
${GLSL_HEAT}
vec3 mathRamp(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 a = vec3(0.16, 0.10, 0.48);
  vec3 b = vec3(0.12, 0.70, 0.62);
  vec3 c = vec3(0.96, 0.74, 0.20);
  if (t < 0.5) return mix(a, b, t / 0.5);
  return mix(b, c, (t - 0.5) / 0.5);
}
void main() {
  vec3 N = normalize(vNrm);
  vec3 L = normalize(vec3(0.32, 0.78, 0.48));
  float ndl = clamp(dot(N, L), 0.0, 1.0);
  float rim = pow(1.0 - clamp(N.z, 0.0, 1.0), 2.0);
  float mass = clamp(vProb * uN, 0.0, 10.0);
  vec3 col;
  if (uHeat > 0.5 || uMode > 1.5) {
    col = heatRamp(clamp(0.12 * mass + 0.18 * vDeg + 0.25 * vKind, 0.0, 1.0));
  } else if (uMode > 0.5) {
    float t = vKind > 0.5 ? 0.92 : clamp(vDist / 5.0, 0.0, 1.0);
    col = mathRamp(t);
    col *= 0.55 + 0.45 * ndl;
  } else if (vKind > 0.5) {
    col = mix(vec3(0.95, 0.72, 0.18), vec3(0.35, 0.95, 0.55), 0.35 + 0.25 * sin(vWorld.x * 4.0));
    col *= 0.40 + 0.60 * ndl;
    col += vec3(1.0, 0.86, 0.40) * rim * 0.35 * uGlow;
    col += vec3(1.0, 0.78, 0.22) * pow(mass, 0.6) * 0.22 * uGlow;
  } else {
    vec3 base = mix(uPal0, uPal1, clamp(0.25 + 0.12 * vDist, 0.0, 1.0));
    vec3 hot = mix(uPal2, uPal3, clamp(mass * 0.25, 0.0, 1.0));
    col = mix(base, hot, clamp(0.20 + mass * 0.18, 0.0, 1.0));
    col *= 0.30 + 0.70 * ndl;
    col += uPal3 * rim * 0.16 * uGlow;
  }
  fragColor = vec4(col, 1.0);
}`;

const VERT_EDGE = `#version 300 es
layout(location=0) in vec3 aTube;
uniform mat4 uMVP;
uniform sampler2D uPos;
uniform sampler2D uProb;
uniform sampler2D uEdge;
uniform float uN;
uniform float uGraphN;
uniform float uGlow;
uniform float uMode;
uniform float uSplitPass;
out float vT;
out float vProb;
out float vSplit;
out vec3 vNrm;
void main() {
  int id = gl_InstanceID;
  float eu = (float(id) + 0.5) / max(uN, 1.0);
  vec4 E = texture(uEdge, vec2(eu, 0.5));
  float iu = (E.r + 0.5) / uGraphN;
  float ju = (E.g + 0.5) / uGraphN;
  vec3 p0 = texture(uPos, vec2(iu, 0.5)).xyz;
  vec3 p1 = texture(uPos, vec2(ju, 0.5)).xyz;
  float pr0 = texture(uProb, vec2(iu, 0.5)).r;
  float pr1 = texture(uProb, vec2(ju, 0.5)).r;
  float split = E.b;
  float t = aTube.x;
  vec3 mid = 0.5 * (p0 + p1);
  vec3 ctrl;
  if (split > 0.5) {
    ctrl = vec3(mid.x, max(p0.y, p1.y) + 0.28, mid.z);
  } else {
    vec3 lift = vec3(0.0, 0.16 + 0.10 * length(p1 - p0), 0.0);
    ctrl = mid + lift;
  }
  vec3 a = mix(p0, ctrl, t);
  vec3 b = mix(ctrl, p1, t);
  vec3 c = mix(a, b, t);
  vec3 tang = normalize(b - a + vec3(1e-4));
  vec3 n1 = normalize(cross(tang, vec3(0.0, 1.0, 0.0) + vec3(0.2, 0.0, 0.1)));
  vec3 n2 = normalize(cross(tang, n1));
  float rad = (split > 0.5) ? (0.012 + 0.008 * uGlow) : ((uMode > 0.5) ? 0.0065 : (0.007 + 0.005 * uGlow));
  vec3 world = c + (n1 * aTube.y + n2 * aTube.z) * rad;
  gl_Position = uMVP * vec4(world, 1.0);
  vT = t;
  vProb = mix(pr0, pr1, t);
  vSplit = split;
  vNrm = n1 * aTube.y + n2 * aTube.z;
}`;

const FRAG_EDGE = `#version 300 es
precision highp float;
in float vT;
in float vProb;
in float vSplit;
in vec3 vNrm;
uniform float uN;
uniform float uGlow;
uniform float uMode;
uniform float uHeat;
uniform float uSplitHi;
uniform vec3 uPal0;
uniform vec3 uPal1;
uniform vec3 uPal2;
uniform vec3 uPal3;
out vec4 fragColor;
${GLSL_HEAT}
void main() {
  float ndl = 0.45 + 0.55 * clamp(dot(normalize(vNrm), normalize(vec3(0.3, 0.7, 0.5))), 0.0, 1.0);
  float mass = clamp(vProb * uN, 0.0, 10.0);
  vec3 col;
  if (uHeat > 0.5 || uMode > 1.5) {
    col = heatRamp(clamp(0.15 * mass + 0.55 * vSplit, 0.0, 1.0));
  } else if (vSplit > 0.5) {
    float bolt = 0.55 + 0.45 * sin(28.0 * vT + mass);
    col = mix(vec3(1.0, 0.72, 0.16), vec3(1.0, 0.94, 0.55), bolt);
    if (uSplitHi < 0.5) col *= 0.45;
    col += vec3(1.0, 0.85, 0.30) * 0.25 * uGlow;
  } else if (uMode > 0.5) {
    col = mix(vec3(0.18, 0.55, 0.62), vec3(0.85, 0.78, 0.30), clamp(mass * 0.2, 0.0, 1.0));
  } else {
    col = mix(uPal1, uPal2, clamp(mass * 0.25, 0.0, 1.0));
    col *= 0.35 + 0.65 * ndl;
    col += uPal3 * pow(mass, 0.6) * 0.14 * uGlow;
  }
  fragColor = vec4(col, 1.0);
}`;

const VERT_RING = `#version 300 es
layout(location=0) in vec3 aLoop;
uniform mat4 uMVP;
uniform sampler2D uPos;
uniform sampler2D uProb;
uniform sampler2D uRing;
uniform float uN;
uniform float uGraphN;
uniform float uGlow;
uniform float uTime;
out float vT;
out float vProb;
out vec3 vNrm;
void main() {
  int id = gl_InstanceID;
  float lu = (float(id) + 0.5) / max(uN, 1.0);
  float vid = texture(uRing, vec2(lu, 0.5)).r;
  float u = (vid + 0.5) / uGraphN;
  vec3 c0 = texture(uPos, vec2(u, 0.5)).xyz;
  float pr = texture(uProb, vec2(u, 0.5)).r;
  float uu = aLoop.x;
  float vv = aLoop.y;
  float R = 0.070 + 0.018 * sin(uTime * 2.2 + vid);
  float r = 0.0075;
  vec3 t1 = vec3(1.0, 0.0, 0.0);
  vec3 t2 = vec3(0.0, 0.0, 1.0);
  vec3 radial = vec3(0.0, 1.0, 0.0);
  vec3 center = c0 + (t1 * cos(uu) + t2 * sin(uu)) * R;
  vec3 nrm = normalize(t1 * cos(uu) + t2 * sin(uu)) * cos(vv) + radial * sin(vv);
  vec3 world = center + nrm * r;
  gl_Position = uMVP * vec4(world, 1.0);
  vT = uu / 6.2831853;
  vProb = pr;
  vNrm = nrm;
}`;

const FRAG_RING = `#version 300 es
precision highp float;
in float vT;
in float vProb;
in vec3 vNrm;
uniform float uGlow;
uniform float uMode;
uniform float uCbPal;
out vec4 fragColor;
vec3 cividisRamp(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.000, 0.135, 0.305);
  vec3 c1 = vec3(0.478, 0.490, 0.431);
  vec3 c2 = vec3(0.996, 0.909, 0.145);
  if (t < 0.5) return mix(c0, c1, t / 0.5);
  return mix(c1, c2, (t - 0.5) / 0.5);
}
void main() {
  vec3 col = (uMode > 0.5) ? vec3(0.95, 0.78, 0.22) : vec3(1.0, 0.82, 0.28);
  col += vec3(0.3, 0.9, 0.5) * 0.25;
  if (uCbPal > 0.5) col = cividisRamp(clamp(vProb * 8.0, 0.0, 1.0));
  col *= 0.7 + 0.3 * uGlow;
  fragColor = vec4(col, 1.0);
}`;

const VERT_BLIT = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const FRAG_BG = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uMode;
out vec4 fragColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec2 p = uv * 2.0 - 1.0;
  float r = length(p * vec2(uResolution.x / max(uResolution.y, 1.0), 1.0));
  vec3 col = mix(vec3(0.015, 0.03, 0.04), vec3(0.0, 0.0, 0.0), clamp(r * 0.85, 0.0, 1.0));
  if (uMode > 0.5) col = mix(vec3(0.02, 0.03, 0.05), vec3(0.0), clamp(r, 0.0, 1.0));
  fragColor = vec4(col, 1.0);
}`;

export function mount(host, opts = {}) {
  const MARKUP = `<canvas class="gl" aria-label="Genus-2 Richelot Humbert slice with a schematic translucent H_1 membrane and splitting bridges. Drag to orbit, scroll to zoom, click a vertex to drop a Dirac impulse."></canvas>
<div class="viewer-bar">
  <button class="bar-btn back-btn" type="button" title="Back to the index (Esc)"><- index</button>
  <div class="bar-route"><span class="dim">fractals.desync.us</span><span class="sep">/</span><span class="route-slug">genus2-richelot-humbert</span></div>
  <button class="bar-btn show-btn" id="showBtn" type="button" aria-controls="panel">[ controls ]</button>
</div>
${PANEL_HTML}
<div class="math-hud" id="mathHud" hidden>Schematic 3D embedding of the Humbert locus H_1, not a literal Euclidean realization of the genus-2 moduli space.</div>
<div class="toast" role="status" aria-live="polite"></div>
<div class="error" hidden></div>`;
  host.insertAdjacentHTML("beforeend", MARKUP);
  const els = Array.from(host.children);
  const ac = new AbortController();
  const signal = ac.signal;
  const on = (target, type, fn, o) => target.addEventListener(type, fn, Object.assign({ signal }, o || {}));
  let alive = true;
  let rafId = 0;

  let state = Object.assign({}, DEFAULTS);
  let uiVisible = true;
  const $ = (id) => host.querySelector("#" + id);
  const canvas = host.querySelector(".gl");
  const errorBox = host.querySelector(".error");
  function fail(msg) {
    errorBox.hidden = false;
    errorBox.textContent = msg;
    console.error(msg);
  }

  const gl = canvas.getContext("webgl2", {
    antialias: true, alpha: false, depth: true, stencil: false,
    preserveDrawingBuffer: true, powerPreference: "high-performance",
  });
  if (!gl) {
    fail("WebGL2 is required to render Genus-2 Richelot Humbert.");
    return { canvas, state, render() {}, setUIVisible() {}, unmount() { els.forEach((e) => e.remove()); } };
  }

  function compile(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error("Shader compile error:\n" + log);
    }
    return sh;
  }
  function link(vSrc, fSrc) {
    const prog = gl.createProgram();
    const vs = compile(gl.VERTEX_SHADER, vSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fSrc);
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteProgram(prog);
      throw new Error("Program link error:\n" + gl.getProgramInfoLog(prog));
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return prog;
  }

  let progMem, progNode, progEdge, progRing, progBg;
  try {
    progMem = link(VERT_MEM, FRAG_MEM);
    progNode = link(VERT_NODE, FRAG_NODE);
    progEdge = link(VERT_EDGE, FRAG_EDGE);
    progRing = link(VERT_RING, FRAG_RING);
    progBg = link(VERT_BLIT, FRAG_BG);
  } catch (e) {
    fail(String((e && e.message) || e));
    return { canvas, state, render() {}, setUIVisible() {}, unmount() { els.forEach((e) => e.remove()); } };
  }

  const ico = buildIcosphere(1);
  const tube = buildTube(8, 16);
  const loopMesh = buildLoop(8, 20);
  const membrane = buildMembrane(72);

  function makeMesh(mesh, stride) {
    const vao = gl.createVertexArray();
    const buf = gl.createBuffer();
    const ibo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.pos, gl.STATIC_DRAW);
    const st = stride || 3;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, st * 4, 0);
    if (st >= 6) {
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, st * 4, 12);
    }
    if (st >= 8) {
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, st * 4, 24);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, buf, ibo, count: mesh.idx.length };
  }
  const nodeMesh = makeMesh(ico);
  const edgeMesh = makeMesh(tube);
  const ringGpu = makeMesh(loopMesh);
  const memMesh = makeMesh(membrane, 8);
  const blitVao = gl.createVertexArray();

  function makeTex(w, h, data) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, data);
    return tex;
  }

  let graph = null;
  let prob = null;
  let stepT = 0;
  let splitNow = 0;
  let massNow = 1;
  let impulseIndex = 0;
  let posTex = null, metaTex = null, edgeTex = null, ringTex = null, probTex = null;
  let edgeCount = 0, ringCount = 0;
  let edgeList = [];
  let ringList = [];
  let timeSec = 0;

  function destroyGraphGpu() {
    const dropT = (t) => { if (t) gl.deleteTexture(t); };
    dropT(posTex); dropT(metaTex); dropT(edgeTex); dropT(ringTex); dropT(probTex);
    posTex = metaTex = edgeTex = ringTex = probTex = null;
  }

  function uploadProb() {
    if (!graph || !probTex) return;
    const n = graph.n;
    const data = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      data[i * 4] = prob[i];
      data[i * 4 + 1] = prob[i];
      data[i * 4 + 2] = prob[i];
      data[i * 4 + 3] = 1;
    }
    gl.bindTexture(gl.TEXTURE_2D, probTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, 1, gl.RGBA, gl.FLOAT, data);
  }

  function rebuildGraph() {
    const p = PRIMES[clamp(state.prime | 0, 0, PRIMES.length - 1)];
    graph = buildGraph(p);
    destroyGraphGpu();
    const n = graph.n;
    const pos = new Float32Array(n * 4);
    const meta = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      pos[i * 4] = graph.pos[i * 3];
      pos[i * 4 + 1] = graph.pos[i * 3 + 1];
      pos[i * 4 + 2] = graph.pos[i * 3 + 2];
      pos[i * 4 + 3] = 1;
      meta[i * 4] = graph.verts[i].kind === "E" ? 1 : 0;
      meta[i * 4 + 1] = Math.min(graph.distH[i], 8);
      meta[i * 4 + 2] = graph.adj[i].length / 15;
      meta[i * 4 + 3] = graph.verts[i].splitCount || 0;
    }
    posTex = makeTex(n, 1, pos);
    metaTex = makeTex(n, 1, meta);

    edgeList = graph.edges.slice();
    ringList = [];
    for (let i = 0; i < n; i++) if (graph.verts[i].kind === "E") ringList.push(i);
    edgeCount = Math.max(1, edgeList.length);
    ringCount = Math.max(1, ringList.length);
    const edgeData = new Float32Array(edgeCount * 4);
    for (let i = 0; i < edgeList.length; i++) {
      edgeData[i * 4] = edgeList[i].u;
      edgeData[i * 4 + 1] = edgeList[i].v;
      edgeData[i * 4 + 2] = edgeList[i].split ? 1 : 0;
      edgeData[i * 4 + 3] = edgeList[i].mult;
    }
    const ringData = new Float32Array(ringCount * 4);
    for (let i = 0; i < ringList.length; i++) ringData[i * 4] = ringList[i];
    edgeTex = makeTex(edgeCount, 1, edgeData);
    ringTex = makeTex(ringCount, 1, ringData);
    const blank = new Float32Array(n * 4);
    probTex = makeTex(n, 1, blank);
    dropImpulse(firstJacobian(graph), false);
  }

  function dropImpulse(idx, randomize) {
    if (!graph) return;
    let id = idx;
    if (randomize) id = (Math.random() * graph.n) | 0;
    if (id == null || id < 0) id = firstJacobian(graph);
    impulseIndex = id;
    prob = walkInit(graph, id);
    stepT = 0;
    massNow = massSum(prob);
    splitNow = splitMass(graph, prob);
    uploadProb();
  }

  function stepWalk() {
    if (!graph || !prob) return;
    prob = walkStep(graph, prob, state.lazy);
    stepT += 1;
    massNow = massSum(prob);
    splitNow = splitMass(graph, prob);
    uploadProb();
  }

  const drs = createDrs({ isAuto: () => state.qual === 0, dragScale: 0.62 });
  bindSliderScale(drs, host, signal, () => { render(); });
  let gpuLoop = null;
  const inertia = createCameraInertia();
  let visMode = 0, heatOn = false, chrome = null;
  let keepSize = false;
  let lastMvp = mat4Identity();

  function cameraNow() {
    const preset = CAMERA_PRESETS[state.cam] || CAMERA_PRESETS[0];
    const yaw = preset.yaw + state.yawOff;
    const pitch = clamp(preset.pitch + state.pitchOff, -1.25, 1.25);
    const dist = preset.dist / Math.max(state.zoom, 0.2);
    const eye = [
      dist * Math.cos(pitch) * Math.sin(yaw),
      dist * Math.sin(pitch),
      dist * Math.cos(pitch) * Math.cos(yaw),
    ];
    return { eye, yaw, pitch, dist };
  }

  function resize() {
    if (keepSize) return;
    const dpr = nativeDpr(state.qual, { highCap: 1.75, autoCap: 1.35 }) * drs.scale();
    applyCanvasSize(canvas, gl, dpr);
  }

  function bindTex(prog, name, unit, tex) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(gl.getUniformLocation(prog, name), unit);
  }

  function render() {
    if (!graph) return;
    noteGpuDraw();
    resize();
    const w = canvas.width, h = canvas.height;
    gl.viewport(0, 0, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.useProgram(progBg);
    gl.uniform2f(gl.getUniformLocation(progBg, "uResolution"), w, h);
    gl.uniform1f(gl.getUniformLocation(progBg, "uMode"), visMode);
    gl.bindVertexArray(blitVao);
    gl.disable(gl.DEPTH_TEST);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.DEPTH_BUFFER_BIT);

    const cam = cameraNow();
    const proj = mat4Perspective(0.82, w / Math.max(h, 1), 0.08, 40);
    const view = mat4LookAt(cam.eye, [0, 0, 0], [0, 1, 0]);
    const mvp = mat4Mul(proj, view);
    lastMvp = mvp;
    const pal = PALETTES[state.pal] || PALETTES[0];
    const cols = pal.stops.map(hexToRgb);
    const heat = (heatOn || visMode === 2) ? 1 : 0;

    function setPal(prog) {
      gl.uniform3fv(gl.getUniformLocation(prog, "uPal0"), cols[0]);
      gl.uniform3fv(gl.getUniformLocation(prog, "uPal1"), cols[1]);
      gl.uniform3fv(gl.getUniformLocation(prog, "uPal2"), cols[2]);
      gl.uniform3fv(gl.getUniformLocation(prog, "uPal3"), cols[3]);
    }

    if (state.wall && state.opacity > 0.001) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(true);
      gl.useProgram(progMem);
      gl.uniformMatrix4fv(gl.getUniformLocation(progMem, "uMVP"), false, mvp);
      gl.uniform1f(gl.getUniformLocation(progMem, "uTime"), timeSec);
      gl.uniform1f(gl.getUniformLocation(progMem, "uOpacity"), state.opacity);
      gl.uniform1f(gl.getUniformLocation(progMem, "uMode"), visMode);
      gl.uniform3fv(gl.getUniformLocation(progMem, "uEye"), cam.eye);
      setPal(progMem);
      gl.bindVertexArray(memMesh.vao);
      gl.drawElements(gl.TRIANGLES, memMesh.count, gl.UNSIGNED_SHORT, 0);
      gl.disable(gl.BLEND);
    }

    if (edgeList.length) {
      gl.useProgram(progEdge);
      gl.uniformMatrix4fv(gl.getUniformLocation(progEdge, "uMVP"), false, mvp);
      bindTex(progEdge, "uPos", 0, posTex);
      bindTex(progEdge, "uProb", 1, probTex);
      bindTex(progEdge, "uEdge", 2, edgeTex);
      gl.uniform1f(gl.getUniformLocation(progEdge, "uN"), edgeCount);
      gl.uniform1f(gl.getUniformLocation(progEdge, "uGraphN"), graph.n);
      gl.uniform1f(gl.getUniformLocation(progEdge, "uGlow"), state.glow);
      gl.uniform1f(gl.getUniformLocation(progEdge, "uMode"), visMode);
      gl.uniform1f(gl.getUniformLocation(progEdge, "uHeat"), heat);
      gl.uniform1f(gl.getUniformLocation(progEdge, "uSplitHi"), state.splitHi ? 1 : 0);
      gl.uniform1f(gl.getUniformLocation(progEdge, "uSplitPass"), 0);
      setPal(progEdge);
      gl.bindVertexArray(edgeMesh.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, edgeMesh.count, gl.UNSIGNED_SHORT, 0, edgeList.length);
    }

    gl.useProgram(progNode);
    gl.uniformMatrix4fv(gl.getUniformLocation(progNode, "uMVP"), false, mvp);
    bindTex(progNode, "uPos", 0, posTex);
    bindTex(progNode, "uProb", 1, probTex);
    bindTex(progNode, "uMeta", 2, metaTex);
    gl.uniform1f(gl.getUniformLocation(progNode, "uN"), graph.n);
    gl.uniform1f(gl.getUniformLocation(progNode, "uGlow"), state.glow);
    gl.uniform1f(gl.getUniformLocation(progNode, "uMode"), visMode);
    gl.uniform1f(gl.getUniformLocation(progNode, "uHeat"), heat);
    setPal(progNode);
    gl.bindVertexArray(nodeMesh.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, nodeMesh.count, gl.UNSIGNED_SHORT, 0, graph.n);

    if (ringList.length) {
      gl.useProgram(progRing);
      gl.uniformMatrix4fv(gl.getUniformLocation(progRing, "uMVP"), false, mvp);
      bindTex(progRing, "uPos", 0, posTex);
      bindTex(progRing, "uProb", 1, probTex);
      bindTex(progRing, "uRing", 2, ringTex);
      gl.uniform1f(gl.getUniformLocation(progRing, "uN"), ringCount);
      gl.uniform1f(gl.getUniformLocation(progRing, "uGraphN"), graph.n);
      gl.uniform1f(gl.getUniformLocation(progRing, "uGlow"), state.glow);
      gl.uniform1f(gl.getUniformLocation(progRing, "uTime"), timeSec);
      gl.uniform1f(gl.getUniformLocation(progRing, "uMode"), visMode);
      gl.bindVertexArray(ringGpu.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, ringGpu.count, gl.UNSIGNED_SHORT, 0, ringList.length);
    }

    gl.bindVertexArray(null);
    if (chrome) chrome.paintTelemetry();
  }

  let lastT = 0;
  let stepAccum = 0;
  function frame(now) {
    if (!alive) return;
    const dt = Math.min(0.1, Math.max(0, (now - lastT) / 1000 || 0));
    lastT = now;
    const coast = inertia.tick(dt);
    if (coast.moving) {
      state.yawOff += coast.x * 0.005;
      state.pitchOff = clamp(state.pitchOff - coast.y * 0.005, -1.15, 1.15);
      if (coast.z) state.zoom = clamp(state.zoom * Math.exp(coast.z), ZOOM_MIN, ZOOM_MAX);
      drs.markInteract();
      syncUI(); render();
    }
    if (state.anim) timeSec += dt;
    drs.tick(now);
    if (state.anim && graph) {
      stepAccum += dt * state.stepRate * 5.0;
      while (stepAccum >= 1) {
        stepWalk();
        stepAccum -= 1;
      }
    }
    render();
  }

  function pickNode(clientX, clientY) {
    if (!graph) return -1;
    const rect = canvas.getBoundingClientRect();
    const x = (clientX - rect.left) * (canvas.width / Math.max(rect.width, 1));
    const y = (clientY - rect.top) * (canvas.height / Math.max(rect.height, 1));
    let best = -1;
    let bestD = 22 * (canvas.width / Math.max(rect.width, 1));
    for (let i = 0; i < graph.n; i++) {
      const p = [graph.pos[i * 3], graph.pos[i * 3 + 1], graph.pos[i * 3 + 2]];
      const pr = projectPoint(lastMvp, p, canvas.width, canvas.height);
      if (!pr) continue;
      const d = Math.hypot(pr.x - x, pr.y - y);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  function applyPreset(idx) {
    const p = VIEW_PRESETS[idx] || VIEW_PRESETS[0];
    state.view = idx;
    state.prime = p.prime;
    state.cam = p.cam;
    state.opacity = p.opacity;
    state.wall = p.wall;
    state.splitHi = p.splitHi;
    state.yawOff = 0;
    state.pitchOff = 0;
    state.zoom = 1;
    rebuildGraph();
    if (p.impulse === "split") dropImpulse(firstProduct(graph), false);
    else dropImpulse(firstJacobian(graph), false);
    syncUI();
  }

  const hashState = createHashState({
    defaults: DEFAULTS,
    getState: () => state,
    delay: 200,
    fields: [
      { key: "view", hash: "v", type: "int", min: 0, max: VIEW_PRESETS.length - 1 },
      { key: "prime", hash: "p", type: "int", min: 0, max: PRIMES.length - 1 },
      { key: "cam", hash: "cam", type: "int", min: 0, max: CAMERA_PRESETS.length - 1 },
      { key: "zoom", hash: "z", digits: 3, min: ZOOM_MIN, max: ZOOM_MAX },
      { key: "yawOff", hash: "yaw", digits: 3, min: -12, max: 12 },
      { key: "pitchOff", hash: "pit", digits: 3, min: -1.15, max: 1.15 },
      { key: "stepRate", hash: "sr", digits: 2, min: 0.1, max: 4 },
      { key: "lazy", hash: "lz", digits: 2, min: 0, max: 0.85 },
      { key: "glow", hash: "glw", digits: 2, min: 0, max: 2 },
      { key: "opacity", hash: "op", digits: 2, min: 0, max: 1 },
      { key: "wall", hash: "wall", type: "bool" },
      { key: "splitHi", hash: "sp", type: "bool" },
      { key: "pal", hash: "pal", type: "int", min: 0, max: PALETTES.length - 1 },
      { key: "qual", hash: "q", type: "int", min: 0, max: 2 },
      { key: "anim", hash: "anim", type: "bool" },
    ],
  });
  state = hashState.watch(state);
  function decodeHash() { hashState.decode(); }
  hashState.listen(() => {
    decodeHash();
    rebuildGraph();
    syncUI();
    resize();
    render();
  }, signal);

  bindStandardHotkeys({
    signal,
    onSpace: () => { state.anim = !state.anim; syncUI(); },
    onR: () => { resetView(); toast("View reset"); },
    onH: () => { setUIVisible(!uiVisible); },
    onF: () => { toggleFullscreen(host); },
    onM: () => { if (chrome) chrome.cycleMode(); },
    onD: () => { if (chrome) chrome.toggleHeat(); },
    onC: () => { hashState.copyLink($("linkBtn")); },
    onS: () => { saveHiRes(); },
    onExtra: (e) => {
      const k = (e.key || "").toLowerCase();
      if (k === "v") {
        applyPreset((state.view + 1) % VIEW_PRESETS.length);
        toast("Preset: " + VIEW_PRESETS[state.view].name);
      }
      if (k === "i") { dropImpulse(firstJacobian(graph), false); toast("Injected at Jacobian"); }
    },
  });

  const panel = $("panel");
  const toastEl = host.querySelector(".toast");
  let toastTimer = 0;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 1700);
  }
  function setUIVisible(vis) {
    uiVisible = !!vis;
    host.classList.toggle("ui-hidden", !uiVisible);
    updateShowBtn();
  }
  function updateShowBtn() {
    const b = $("showBtn");
    if (b) b.hidden = uiVisible;
  }
  function resetView() {
    state.zoom = 1.0; state.yawOff = 0.0; state.pitchOff = 0.0;
    syncUI();
  }
  function resetAll() {
    Object.assign(state, DEFAULTS);
    rebuildGraph();
    syncUI();
  }

  const zoomToSlider = (z) => (Math.log(z) - Math.log(ZOOM_MIN)) / (Math.log(ZOOM_MAX) - Math.log(ZOOM_MIN));
  const sliderToZoom = (s) => Math.exp(Math.log(ZOOM_MIN) + s * (Math.log(ZOOM_MAX) - Math.log(ZOOM_MIN)));
  function setRangeFill(el) {
    const min = parseFloat(el.min) || 0, max = parseFloat(el.max) || 1, v = parseFloat(el.value);
    el.style.setProperty("--pct", clamp(((v - min) / (max - min)) * 100, 0, 100).toFixed(1) + "%");
  }
  function syncUI() {
    const setR = (name, val, text) => {
      const inp = host.querySelector(`[data-range="${name}"]`);
      const out = host.querySelector(`[data-val="${name}"]`);
      if (inp) { inp.value = String(val); setRangeFill(inp); }
      if (out) out.textContent = text;
    };
    setR("zoom", zoomToSlider(state.zoom), state.zoom.toFixed(2) + "x");
    setR("opacity", state.opacity, state.opacity.toFixed(2));
    setR("lazy", state.lazy, state.lazy.toFixed(2));
    setR("stepRate", state.stepRate, state.stepRate.toFixed(2));
    setR("glow", state.glow, state.glow.toFixed(2));
    const mark = (sel, onFn) => {
      host.querySelectorAll(sel).forEach((b) => {
        const pressed = !!onFn(b);
        b.setAttribute("aria-pressed", pressed ? "true" : "false");
        b.classList.toggle("active", pressed);
      });
    };
    mark("#viewSeg button", (b) => Number(b.dataset.view) === state.view);
    mark("#primeSeg button", (b) => Number(b.dataset.prime) === state.prime);
    mark("#qualSeg button", (b) => Number(b.dataset.qual) === state.qual);
    mark("#palPresets button", (b) => Number(b.dataset.pal) === state.pal);
    mark("#modeViewSeg button", (b) => Number(b.dataset.vismode) === visMode);
    const mathHud = $("mathHud");
    if (mathHud) mathHud.hidden = visMode !== 1;
    const wt = $("wallToggle"); if (wt) wt.checked = !!state.wall;
    const st = $("splitToggle"); if (st) st.checked = !!state.splitHi;
    const pb = $("playBtn");
    if (pb) {
      pb.setAttribute("aria-pressed", String(state.anim));
      pb.textContent = state.anim ? "|| Pause" : "> Play";
    }
  }

  function bindUI() {
    const palWrap = $("palPresets");
    palWrap.innerHTML = PALETTES.map((p, i) => {
      const grad = `linear-gradient(90deg, ${p.stops.join(",")})`;
      return `<button type="button" data-pal="${i}" aria-pressed="false"><span class="swatch" style="background:${grad}"></span>${p.name}</button>`;
    }).join("");
    palWrap.querySelectorAll("button").forEach((b) => on(b, "click", () => {
      state.pal = Number(b.dataset.pal); syncUI();
    }));
    host.querySelectorAll("#viewSeg button").forEach((b) => on(b, "click", () => applyPreset(Number(b.dataset.view))));
    host.querySelectorAll("#primeSeg button").forEach((b) => on(b, "click", () => {
      state.prime = Number(b.dataset.prime);
      rebuildGraph();
      syncUI();
    }));
    host.querySelectorAll("#qualSeg button").forEach((b) => on(b, "click", () => {
      state.qual = Number(b.dataset.qual); syncUI(); resize();
    }));
    const bindRange = (name, fn) => {
      const el = host.querySelector(`[data-range="${name}"]`);
      if (el) on(el, "input", () => { fn(parseFloat(el.value)); syncUI(); });
    };
    bindRange("zoom", (v) => { state.zoom = sliderToZoom(v); });
    bindRange("opacity", (v) => { state.opacity = v; });
    bindRange("lazy", (v) => { state.lazy = v; });
    bindRange("stepRate", (v) => { state.stepRate = v; });
    bindRange("glow", (v) => { state.glow = v; });
    on($("wallToggle"), "change", () => { state.wall = $("wallToggle").checked; syncUI(); });
    on($("splitToggle"), "change", () => { state.splitHi = $("splitToggle").checked; syncUI(); });
    on($("jacBtn"), "click", () => { dropImpulse(firstJacobian(graph), false); toast("Injected at Jacobian"); });
    on($("splitBtn"), "click", () => { dropImpulse(firstProduct(graph), false); toast("Injected at H_1 split"); });
    on($("stepBtn"), "click", () => { stepWalk(); toast("Walk step " + stepT); });
    on($("playBtn"), "click", () => { state.anim = !state.anim; syncUI(); });
    on($("resetViewBtn"), "click", () => { resetView(); toast("View reset"); });
    on($("resetAllBtn"), "click", () => { resetAll(); toast("All controls reset"); });
    on($("saveBtn"), "click", () => { saveHiRes(); });
    on($("collapseBtn"), "click", () => {
      const collapsed = panel.classList.toggle("collapsed");
      $("collapseBtn").setAttribute("aria-expanded", collapsed ? "false" : "true");
      $("collapseBtn").querySelector(".chev").textContent = collapsed ? "[+]" : "[-]";
    });
    on($("backBtn") || host.querySelector(".back-btn"), "click", () => { if (opts.onBack) opts.onBack(); });
  }

  async function saveHiRes() {
    try {
      const info = await exportHiResPNG({
        canvas, gl,
        scale: 2,
        name: stampName("genus2-richelot-humbert"),
        render: () => { render(); },
        restore: () => { keepSize = false; resize(); render(); },
      });
      keepSize = true;
      toast("Saved PNG (" + info.width + "x" + info.height + ")");
    } catch (_) { toast("PNG export failed"); }
  }

  let dragging = false, lastX = 0, lastY = 0, downPos = null, wasDrag = false;
  on(canvas, "pointerdown", (e) => {
    dragging = true; wasDrag = false;
    lastX = e.clientX; lastY = e.clientY;
    downPos = { x: e.clientX, y: e.clientY };
    canvas.classList.add("dragging");
    canvas.setPointerCapture(e.pointerId);
    drs.markInteract();
  });
  on(canvas, "pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 4) wasDrag = true;
    lastX = e.clientX; lastY = e.clientY;
    if (wasDrag) {
      state.yawOff += dx * 0.005;
      state.pitchOff = clamp(state.pitchOff - dy * 0.005, -1.15, 1.15);
    }
  });
  function endPointer(e) {
    if (!dragging) return;
    dragging = false;
    canvas.classList.remove("dragging");
    drs.markSettle();
    if (!wasDrag && downPos) {
      const id = pickNode(e.clientX, e.clientY);
      if (id >= 0) {
        dropImpulse(id, false);
        const kind = graph.verts[id].kind === "E" ? "H_1 split" : "Jacobian";
        toast("Dirac impulse at " + kind + " " + id);
      }
    }
    downPos = null;
    wasDrag = false;
  }
  on(canvas, "pointerup", endPointer);
  on(canvas, "pointercancel", endPointer);
  on(canvas, "wheel", (e) => {
    e.preventDefault();
    let dy = e.deltaY;
    if (e.deltaMode === 1) dy *= 16; else if (e.deltaMode === 2) dy *= canvas.clientHeight;
    const factor = Math.exp(-dy * (e.ctrlKey ? 0.008 : 0.0014));
    state.zoom = clamp(state.zoom * factor, ZOOM_MIN, ZOOM_MAX);
    drs.markInteract();
    syncUI();
    drs.markSettle();
  }, { passive: false });
  on(canvas, "dblclick", () => { resetView(); toast("View reset"); });

  injectModePanel(host);
  updateHint(host);
  chrome = mountChrome(host, {
    signal,
    onMode: (m) => { visMode = m; syncUI(); },
    onHeat: (v) => { heatOn = v; syncUI(); },
    onToggleUI: () => setUIVisible(!uiVisible),
    getTelemetry: () => {
      if (!graph) return "";
      const pct = (100 * splitNow).toFixed(1);
      return "13 RICHELOT HUMBERT  " + (["ART", "MATH", "DEBUG"][visMode]) +
        ((heatOn || visMode === 2) ? "  HEAT" : "") +
        "  p " + graph.p +
        "  |J| " + graph.nJ +
        "  |E x E| " + graph.nE +
        "  split edges " + graph.splitEdges +
        "  t " + stepT +
        "  H_1 mass " + pct + "%" +
        "  sum " + massNow.toFixed(6);
    },
  });
  chrome.setTelemetry(true);

  window.genus2RichelotHumbert = {
    state,
    render,
    rebuildGraph,
    dropImpulse: (idx, rnd) => dropImpulse(idx, rnd),
    stepWalk,
    step: () => stepT,
    mass: () => massNow,
    splitMass: () => splitNow,
    nJ: () => (graph ? graph.nJ : 0),
    nE: () => (graph ? graph.nE : 0),
    splitEdges: () => (graph ? graph.splitEdges : 0),
    p: () => (graph ? graph.p : 0),
    glError: () => gl.getError(),
    setKeepSize: (v) => { keepSize = !!v; },
    visMode: () => visMode,
    setMode: (m) => { if (chrome) chrome.setMode(m); },
    applyPreset,
    graph: () => graph,
    impulse: () => impulseIndex,
    pickNode,
    prob: () => prob,
  };

  decodeHash();
  bindUI();
  rebuildGraph();
  syncUI();
  updateShowBtn();
  resize();
  render();
  bindCanvasInertia(canvas, inertia, signal);
  window.fractalsPerf = { accum: () => ({ n: 0, max: 0 }) };
  gpuLoop = createGpuLoop({
    alive: () => alive,
    frame,
    shouldHalt: () => gpuIdleReady({
      drs,
      animating: !!state.anim,
      interacting: dragging,
      needsMore: false,
    }),
  });
  bindGpuWake(gpuLoop, host, signal);
  gpuLoop.start();

  const back = host.querySelector(".back-btn");
  if (back) on(back, "click", () => { if (opts.onBack) opts.onBack(); });
  on($("hideBtn"), "click", () => setUIVisible(false));
  on($("showBtn"), "click", () => { setUIVisible(true); });
  hashState.bindCopy($("linkBtn"), signal);

  return {
    canvas,
    state,
    render,
    setUIVisible,
    unmount() {
      if (!alive) return;
      alive = false;
      if (gpuLoop) gpuLoop.stop();
      inertia.stop();
      if (window.fractalsPerf) window.fractalsPerf = null;
      if (window.fractalsInertia === inertia) window.fractalsInertia = null;
      ac.abort();
      clearTimeout(toastTimer);
      hashState.dispose();
      try {
        destroyGraphGpu();
        gl.deleteProgram(progMem); gl.deleteProgram(progNode);
        gl.deleteProgram(progEdge); gl.deleteProgram(progRing); gl.deleteProgram(progBg);
        const dropMesh = (m) => {
          if (!m) return;
          if (m.buf) gl.deleteBuffer(m.buf);
          if (m.ibo) gl.deleteBuffer(m.ibo);
          if (m.vao) gl.deleteVertexArray(m.vao);
        };
        dropMesh(nodeMesh); dropMesh(edgeMesh); dropMesh(ringGpu); dropMesh(memMesh);
        gl.deleteVertexArray(blitVao);
        if (gl && !gl.isContextLost()) {
          const lose = gl.getExtension("WEBGL_lose_context");
          if (lose) lose.loseContext();
        }
        if (canvas) { canvas.width = 0; canvas.height = 0; }
      } catch (_) {}
      els.forEach((e) => e.remove());
      host.classList.remove("ui-hidden");
      if (window.genus2RichelotHumbert && window.genus2RichelotHumbert.state === state) delete window.genus2RichelotHumbert;
    },
  };
}
