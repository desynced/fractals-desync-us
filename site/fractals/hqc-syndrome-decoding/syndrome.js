/* HQC / Quasi-Cyclic Syndrome Decoding (11) - WebGL2 3D Tanner ring of a real
 * GF(2) quasi-cyclic code, with live min-sum BP / bit-flip syndrome decoding,
 * message-passing chords, and a central Hamming error ball.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { PANEL_HTML } from "./panel.js?v=80";
import { createHashState } from "../hash-state.js?v=80";
import {
  createDrs, bindSliderScale, createGpuLoop, bindGpuWake, gpuIdleReady, createCameraInertia, bindCanvasInertia, noteGpuDraw, nativeDpr, applyCanvasSize, bindStandardHotkeys,
  exportHiResPNG, stampName, toggleFullscreen, injectModePanel, mountChrome,
  updateHint, GLSL_HEAT,
} from "../engine.js?v=80";
import {
  BLOCK_LENGTHS, TAP_WEIGHT, DEFAULT_N, DEFAULT_T, DEFAULT_SEED, CHAOS_SEED, EDGE_SEED,
  nFromIndex, blockIndex, buildCode, createDecoder, createHqcRun, MAX_ERROR_WEIGHT, stepDecoder,
  flipErrorBit, telemetry, MAX_ITERS,
  hammingWeight, xorWeight,
} from "./code.js?v=80";

export const VIEW_PRESETS = [
  { name: "Clean Decode (t=6)", t: 6, decoder: 0, seed: DEFAULT_SEED, cam: 0 },
  { name: "Threshold Edge (t=14)", t: 14, decoder: 0, seed: EDGE_SEED, cam: 0 },
  { name: "Syndrome Chaos (t=28)", t: 28, decoder: 0, seed: CHAOS_SEED, cam: 0 },
  { name: "Bit-Flip Race", t: 6, decoder: 1, seed: DEFAULT_SEED, cam: 0 },
  { name: "Top Circulant Ring", t: 6, decoder: 0, seed: DEFAULT_SEED, cam: 1 },
];

export const CAMERA_PRESETS = [
  { name: "Studio Orbit", yaw: 0.58, pitch: 0.34, dist: 7.20 },
  { name: "Top Circulant", yaw: 0.04, pitch: 1.22, dist: 6.85 },
];

export const DEFAULTS = Object.freeze({
  view: 0, nIdx: 1, errT: DEFAULT_T, decoder: 0, alpha: 0.80, stepRate: 1.15,
  seed: DEFAULT_SEED, zoom: 1.0, yawOff: 0.0, pitchOff: 0.0, cam: 0,
  anim: true, chords: true, ball: true, pal: 0, qual: 0,
});

const PALETTES = [
  { name: "Obsidian Cyan", stops: ["#071018", "#1a6f86", "#5cefff", "#e8ffff"] },
  { name: "Coral Forge", stops: ["#140806", "#8a2a18", "#ff7a4a", "#ffd27a"] },
  { name: "Emerald Beacon", stops: ["#04140c", "#0d6b38", "#7dff9a", "#f0c14a"] },
  { name: "Indigo Gold", stops: ["#080614", "#2a2478", "#8a7cff", "#ffd27a"] },
  { name: "Ice Magenta", stops: ["#0c0814", "#5a1f78", "#e08cff", "#7af0ff"] },
];

const ZOOM_MIN = 0.45, ZOOM_MAX = 3.6;
const R_V = 2.35, R_C = 1.48, R_P = 1.48;
const Y_C = 0.58, Y_P = -0.58;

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

function ringPos(i, n, radius, y) {
  const a = (i / n) * Math.PI * 2;
  return [radius * Math.cos(a), y, radius * Math.sin(a)];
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

function buildTorus(radial, tubular, R, r) {
  const verts = [];
  const idx = [];
  for (let i = 0; i <= radial; i++) {
    const u = (i / radial) * Math.PI * 2;
    for (let j = 0; j <= tubular; j++) {
      const v = (j / tubular) * Math.PI * 2;
      const cx = Math.cos(u), sx = Math.sin(u);
      const cy = Math.cos(v), sy = Math.sin(v);
      const x = (R + r * cy) * cx;
      const y = r * sy;
      const z = (R + r * cy) * sx;
      const nx = cy * cx, ny = sy, nz = cy * sx;
      verts.push(x, y, z, nx, ny, nz);
    }
  }
  const stride = tubular + 1;
  for (let i = 0; i < radial; i++) {
    for (let j = 0; j < tubular; j++) {
      const a = i * stride + j;
      const b = a + stride;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return { pos: new Float32Array(verts), idx: new Uint16Array(idx) };
}

const VERT_NODE = `#version 300 es
layout(location=0) in vec3 aPos;
uniform mat4 uMVP;
uniform sampler2D uPos;
uniform sampler2D uAttr;
uniform float uN;
uniform float uMode;
uniform float uHeat;
uniform float uKind;
out vec3 vNrm;
out vec3 vWorld;
out vec4 vAttr;
void main() {
  int id = gl_InstanceID;
  float u = (float(id) + 0.5) / uN;
  vec3 c = texture(uPos, vec2(u, 0.5)).xyz;
  vec4 attr = texture(uAttr, vec2(u, 0.5));
  float mag = abs(attr.r);
  float scale = 0.052 + 0.022 * clamp(mag * 0.10, 0.0, 1.0);
  if (uKind > 0.5 && uKind < 1.5) scale = 0.046 + 0.028 * attr.r;
  if (attr.g > 0.5 && uKind < 0.5) scale += 0.016;
  if (attr.g > 0.5 && uKind > 1.5) scale += 0.016;
  if (attr.b > 0.5 && (uKind < 0.5 || uKind > 1.5)) scale += 0.010;
  vec3 world = c + aPos * scale;
  gl_Position = uMVP * vec4(world, 1.0);
  vNrm = aPos;
  vWorld = world;
  vAttr = attr;
}`;

const FRAG_NODE = `#version 300 es
precision highp float;
in vec3 vNrm;
in vec3 vWorld;
in vec4 vAttr;
uniform float uMode;
uniform float uHeat;
uniform float uKind;
uniform float uTime;
uniform vec3 uPal0;
uniform vec3 uPal1;
uniform vec3 uPal2;
uniform vec3 uPal3;
out vec4 fragColor;
${GLSL_HEAT}
vec3 llrRamp(float L) {
  float t = clamp(0.5 - 0.08 * L, 0.0, 1.0);
  vec3 lo = vec3(0.18, 0.42, 0.95);
  vec3 mid = vec3(0.92, 0.94, 0.98);
  vec3 hi = vec3(0.98, 0.48, 0.12);
  if (t < 0.5) return mix(lo, mid, t / 0.5);
  return mix(mid, hi, (t - 0.5) / 0.5);
}
void main() {
  vec3 N = normalize(vNrm);
  vec3 Ldir = normalize(vec3(0.38, 0.78, 0.48));
  float ndl = clamp(dot(N, Ldir), 0.0, 1.0);
  float rim = pow(1.0 - clamp(N.z, 0.0, 1.0), 2.2);
  float llr = vAttr.r;
  float hard = vAttr.g;
  float truth = vAttr.b;
  float upc = vAttr.a;
  vec3 col;
  if (uHeat > 0.5 || uMode > 1.5) {
    col = heatRamp(clamp(upc / 7.0, 0.0, 1.0));
  } else if (uMode > 0.5) {
    if (uKind > 0.5 && uKind < 1.5) {
      if (uCbPal > 0.5) col = llr > 0.5 ? vec3(0.902, 0.624, 0.000) : vec3(0.000, 0.447, 0.698);
      else col = llr > 0.5 ? vec3(0.98, 0.42, 0.10) : vec3(0.18, 0.86, 0.62);
    } else {
      col = llrRamp(llr);
    }
    col *= 0.58 + 0.42 * ndl;
  } else {
    if (uKind > 0.5 && uKind < 1.5) {
      vec3 ok = mix(uPal1, vec3(0.35, 0.95, 0.72), 0.55);
      vec3 bad = mix(uPal2, vec3(1.0, 0.28, 0.12), 0.45);
      float pulse = 0.65 + 0.35 * sin(uTime * 7.0 + vWorld.x * 4.0);
      col = mix(ok, bad, llr);
      if (llr > 0.5) col *= pulse;
    } else {
      vec3 clean = mix(uPal1, vec3(0.35, 0.82, 0.95), 0.45);
      vec3 hot = mix(vec3(1.0, 0.42, 0.22), uPal3, 0.35);
      col = mix(clean, hot, hard);
      if (truth > 0.5 && hard < 0.5) col = mix(col, vec3(1.0, 0.72, 0.28), 0.55);
    }
    col *= 0.34 + 0.78 * ndl;
    col += uPal3 * rim * 0.22;
    col += col * 0.18;
  }
  fragColor = vec4(col, 1.0);
}`;

const VERT_EDGE = `#version 300 es
layout(location=0) in vec3 aTube;
uniform mat4 uMVP;
uniform sampler2D uSys;
uniform sampler2D uPar;
uniform sampler2D uChk;
uniform sampler2D uEdge;
uniform float uN;
uniform float uNE;
uniform float uMode;
uniform float uTime;
out float vT;
out float vFlux;
out float vPulse;
out vec3 vNrm;
void main() {
  int id = gl_InstanceID;
  float eu = (float(id) + 0.5) / max(uNE, 1.0);
  vec4 E = texture(uEdge, vec2(eu, 0.5));
  float vid = E.r;
  float cid = E.g;
  float flux = E.b;
  float kind = E.a;
  float vu = (mod(vid, uN) + 0.5) / uN;
  float cu = (cid + 0.5) / uN;
  vec3 p0 = (vid < uN) ? texture(uSys, vec2(vu, 0.5)).xyz : texture(uPar, vec2(vu, 0.5)).xyz;
  vec3 p1 = texture(uChk, vec2(cu, 0.5)).xyz;
  float t = aTube.x;
  vec3 mid = 0.5 * (p0 + p1);
  vec3 radial = normalize(vec3(mid.x, 0.0001, mid.z));
  float lift = (kind > 0.5) ? 0.02 : 0.16;
  vec3 ctrl = mid + radial * lift + vec3(0.0, (kind > 0.5) ? 0.0 : 0.08, 0.0);
  vec3 a = mix(p0, ctrl, t);
  vec3 b = mix(ctrl, p1, t);
  vec3 c = mix(a, b, t);
  vec3 tang = normalize(b - a + vec3(1e-4));
  vec3 n1 = normalize(cross(tang, vec3(0.0, 1.0, 0.0) + radial * 0.15));
  vec3 n2 = normalize(cross(tang, n1));
  float rad = (uMode > 0.5) ? 0.0042 : (0.0038 + 0.0045 * clamp(flux, 0.0, 1.0));
  vec3 world = c + (n1 * aTube.y + n2 * aTube.z) * rad;
  gl_Position = uMVP * vec4(world, 1.0);
  vT = t;
  vFlux = flux;
  float phase = fract(uTime * 0.55 + float(id) * 0.013);
  vPulse = exp(-18.0 * abs(t - phase));
  vNrm = n1 * aTube.y + n2 * aTube.z;
}`;

const FRAG_EDGE = `#version 300 es
precision highp float;
in float vT;
in float vFlux;
in float vPulse;
in vec3 vNrm;
uniform float uMode;
uniform float uHeat;
uniform vec3 uPal1;
uniform vec3 uPal2;
uniform vec3 uPal3;
out vec4 fragColor;
${GLSL_HEAT}
void main() {
  float ndl = 0.42 + 0.58 * clamp(dot(normalize(vNrm), normalize(vec3(0.3, 0.7, 0.5))), 0.0, 1.0);
  float flux = clamp(vFlux, 0.0, 1.0);
  vec3 col;
  if (uHeat > 0.5 || uMode > 1.5) {
    col = heatRamp(flux);
  } else if (uMode > 0.5) {
    vec3 lo = uCbPal > 0.5 ? vec3(0.000, 0.620, 0.451) : vec3(0.20, 0.38, 0.88);
    vec3 hi = uCbPal > 0.5 ? vec3(0.902, 0.624, 0.000) : vec3(0.96, 0.52, 0.14);
    col = mix(lo, hi, flux);
  } else {
    col = mix(uPal1, uPal2, flux);
    col *= ndl * (0.28 + 0.55 * flux);
    col += uPal3 * vPulse * (0.22 + 0.70 * flux);
    col += uPal2 * flux * 0.12;
  }
  float alpha = (uMode > 0.5) ? 0.92 : (0.22 + 0.55 * flux + 0.25 * vPulse);
  fragColor = vec4(col, alpha);
}`;

const VERT_RING = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
uniform mat4 uMVP;
uniform vec3 uShift;
out vec3 vNrm;
out vec3 vWorld;
void main() {
  vec3 world = aPos + uShift;
  gl_Position = uMVP * vec4(world, 1.0);
  vNrm = aNrm;
  vWorld = world;
}`;

const FRAG_RING = `#version 300 es
precision highp float;
in vec3 vNrm;
in vec3 vWorld;
uniform float uMode;
uniform vec3 uTint;
out vec4 fragColor;
void main() {
  vec3 N = normalize(vNrm);
  vec3 L = normalize(vec3(0.32, 0.82, 0.46));
  float ndl = clamp(dot(N, L), 0.0, 1.0);
  float spec = pow(clamp(dot(N, normalize(L + vec3(0.0, 0.2, 0.8))), 0.0, 1.0), 48.0);
  vec3 metal = mix(vec3(0.04, 0.045, 0.055), uTint, 0.22);
  vec3 col = metal * (0.18 + 0.72 * ndl) + vec3(0.75, 0.82, 0.90) * spec * 0.55;
  if (uMode > 0.5) col = mix(vec3(0.08, 0.09, 0.12), uTint, 0.18) * (0.45 + 0.55 * ndl);
  fragColor = vec4(col, 1.0);
}`;

const VERT_BALL = `#version 300 es
layout(location=0) in vec3 aPos;
uniform mat4 uMVP;
uniform float uRadius;
out vec3 vNrm;
out vec3 vWorld;
void main() {
  vec3 world = aPos * uRadius;
  gl_Position = uMVP * vec4(world, 1.0);
  vNrm = aPos;
  vWorld = world;
}`;

const FRAG_BALL = `#version 300 es
precision highp float;
in vec3 vNrm;
in vec3 vWorld;
uniform float uMode;
uniform float uHeat;
uniform float uTime;
uniform float uNoise;
uniform float uErr;
uniform vec3 uPal1;
uniform vec3 uPal2;
uniform vec3 uPal3;
out vec4 fragColor;
${GLSL_HEAT}
void main() {
  vec3 N = normalize(vNrm);
  vec3 V = normalize(-vWorld + vec3(0.0, 0.4, 2.4));
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.4);
  float lat = abs(sin(vWorld.y * 18.0 + uTime * 1.4));
  float lon = abs(sin(atan(vWorld.z, vWorld.x) * 10.0));
  float lattice = smoothstep(0.82, 1.0, max(lat, lon));
  float ripple = 0.5 + 0.5 * sin(12.0 * length(vWorld) - uTime * 3.0 + uNoise * 8.0);
  vec3 calm = mix(uPal1, vec3(0.55, 0.90, 1.0), 0.45);
  vec3 hot = mix(uPal2, vec3(1.0, 0.32, 0.12), 0.40);
  vec3 col = mix(calm, hot, clamp(uNoise * 1.4 + uErr * 0.8, 0.0, 1.0));
  col += uPal3 * fres * 0.55;
  col += col * lattice * 0.22;
  col += hot * ripple * uNoise * 0.28;
  float alpha = 0.18 + 0.42 * fres + 0.18 * uNoise;
  if (uHeat > 0.5 || uMode > 1.5) {
    col = heatRamp(clamp(uNoise + uErr, 0.0, 1.0));
    alpha = 0.55;
  } else if (uMode > 0.5) {
    col = mix(vec3(0.18, 0.42, 0.90), vec3(0.96, 0.50, 0.12), clamp(uNoise + uErr, 0.0, 1.0));
    alpha = 0.28 + 0.30 * fres;
  }
  fragColor = vec4(col, alpha);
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
  vec3 col;
  if (uMode > 0.5) col = vec3(0.016, 0.018, 0.028);
  else col = mix(vec3(0.018, 0.022, 0.034), vec3(0.0, 0.0, 0.0), clamp(r * 0.78, 0.0, 1.0));
  fragColor = vec4(col, 1.0);
}`;

function hexToRgb(hex) {
  const h = hex.replace("#", "");
  return [
    parseInt(h.slice(0, 2), 16) / 255,
    parseInt(h.slice(2, 4), 16) / 255,
    parseInt(h.slice(4, 6), 16) / 255,
  ];
}

function aces(x) {
  const a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0, 1);
}

export function mount(host, opts = {}) {
  const MARKUP = `<canvas class="gl" aria-label="HQC Quasi-Cyclic Syndrome Decoding 3D Tanner ring. Drag to orbit, scroll to zoom, click a variable node to flip it."></canvas>
<div class="viewer-bar">
  <button class="bar-btn back-btn" type="button" title="Back to the index (Esc)"><- index</button>
  <div class="bar-route"><span class="dim">fractals.desync.us</span><span class="sep">/</span><span class="route-slug">hqc-syndrome-decoding</span></div>
  <button class="bar-btn show-btn" id="showBtn" type="button" aria-controls="panel">[ controls ]</button>
</div>
${PANEL_HTML}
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
    fail("WebGL2 is required to render HQC Syndrome Decoding.");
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

  let progNode, progEdge, progRing, progBall, progBg;
  try {
    progNode = link(VERT_NODE, FRAG_NODE);
    progEdge = link(VERT_EDGE, FRAG_EDGE);
    progRing = link(VERT_RING, FRAG_RING);
    progBall = link(VERT_BALL, FRAG_BALL);
    progBg = link(VERT_BLIT, FRAG_BG);
  } catch (e) {
    fail(String((e && e.message) || e));
    return { canvas, state, render() {}, setUIVisible() {}, unmount() { els.forEach((e) => e.remove()); } };
  }

  const ico = buildIcosphere(1);
  const ballIco = buildIcosphere(3);
  const tube = buildTube(7, 16);
  const torusV = buildTorus(96, 14, R_V, 0.045);
  const torusC = buildTorus(80, 12, R_C, 0.032);
  const torusP = buildTorus(80, 12, R_P, 0.032);

  function makeMesh(mesh, stride) {
    const vao = gl.createVertexArray();
    const buf = gl.createBuffer();
    const ibo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.pos, gl.STATIC_DRAW);
    if (stride === 6) {
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    } else {
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, buf, ibo, count: mesh.idx.length };
  }
  const nodeMesh = makeMesh(ico, 3);
  const ballMesh = makeMesh(ballIco, 3);
  const edgeMesh = makeMesh(tube, 3);
  const ringV = makeMesh(torusV, 6);
  const ringC = makeMesh(torusC, 6);
  const ringP = makeMesh(torusP, 6);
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

  let code = null;
  let dec = null;
  let sysPos = null, parPos = null, chkPos = null;
  let sysPosTex = null, parPosTex = null, chkPosTex = null;
  let sysAttrTex = null, parAttrTex = null, chkAttrTex = null;
  let edgeTex = null;
  let edgeCount = 0;
  let selectedVar = 0;
  let simTime = 0;

  function destroyGpu() {
    const drop = (t) => { if (t) gl.deleteTexture(t); };
    drop(sysPosTex); drop(parPosTex); drop(chkPosTex);
    drop(sysAttrTex); drop(parAttrTex); drop(chkAttrTex); drop(edgeTex);
    sysPosTex = parPosTex = chkPosTex = null;
    sysAttrTex = parAttrTex = chkAttrTex = edgeTex = null;
  }

  function uploadAttr() {
    if (!dec) return;
    const n = code.n;
    const sys = new Float32Array(n * 4);
    const par = new Float32Array(n * 4);
    const chk = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      sys[i * 4] = dec.L[i];
      sys[i * 4 + 1] = dec.eHat[i];
      sys[i * 4 + 2] = dec.e[i];
      sys[i * 4 + 3] = dec.upc[i];
      par[i * 4] = dec.L[n + i];
      par[i * 4 + 1] = dec.eHat[n + i];
      par[i * 4 + 2] = dec.e[n + i];
      par[i * 4 + 3] = dec.upc[n + i];
      chk[i * 4] = dec.sRes[i];
      chk[i * 4 + 1] = dec.sRes[i];
      chk[i * 4 + 2] = dec.s[i];
      chk[i * 4 + 3] = dec.sRes[i] * 7.0;
    }
    gl.bindTexture(gl.TEXTURE_2D, sysAttrTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, 1, gl.RGBA, gl.FLOAT, sys);
    gl.bindTexture(gl.TEXTURE_2D, parAttrTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, 1, gl.RGBA, gl.FLOAT, par);
    gl.bindTexture(gl.TEXTURE_2D, chkAttrTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, 1, gl.RGBA, gl.FLOAT, chk);

    const edges = new Float32Array(edgeCount * 4);
    const tanner = dec.tanner;
    let maxR = 1e-4;
    for (let i = 0; i < tanner.nEdge; i++) maxR = Math.max(maxR, Math.abs(dec.r[i]));
    for (let i = 0; i < tanner.nEdge; i++) {
      const v = tanner.edgeVar[i];
      const c = tanner.edgeChk[i];
      let flux = Math.abs(dec.r[i]) / maxR;
      if (state.decoder === 1) flux = dec.sRes[c] ? 0.85 : 0.12 + 0.08 * (dec.upc[v] / 7);
      edges[i * 4] = v;
      edges[i * 4 + 1] = c;
      edges[i * 4 + 2] = flux;
      edges[i * 4 + 3] = v < n ? 0 : 1;
    }
    gl.bindTexture(gl.TEXTURE_2D, edgeTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, edgeCount, 1, gl.RGBA, gl.FLOAT, edges);
  }

  function rebuildScene(keepError) {
    const n = nFromIndex(state.nIdx);
    code = buildCode(n, TAP_WEIGHT);
    const t = clamp(state.errT | 0, 0, MAX_ERROR_WEIGHT);
    state.errT = t;
    if (keepError && dec && dec.e && dec.code.n === n && hammingWeight(dec.e) === t) {
      dec = createDecoder(code, dec.e, { decoder: state.decoder, alpha: state.alpha });
    } else {
      dec = createHqcRun(code, t, state.seed >>> 0, state.decoder, state.alpha);
    }
    selectedVar = 0;
    destroyGpu();

    sysPos = new Float32Array(n * 4);
    parPos = new Float32Array(n * 4);
    chkPos = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const a = ringPos(i, n, R_V, 0);
      const b = ringPos(i, n, R_P, Y_P);
      const c = ringPos(i, n, R_C, Y_C);
      sysPos[i * 4] = a[0]; sysPos[i * 4 + 1] = a[1]; sysPos[i * 4 + 2] = a[2]; sysPos[i * 4 + 3] = 1;
      parPos[i * 4] = b[0]; parPos[i * 4 + 1] = b[1]; parPos[i * 4 + 2] = b[2]; parPos[i * 4 + 3] = 1;
      chkPos[i * 4] = c[0]; chkPos[i * 4 + 1] = c[1]; chkPos[i * 4 + 2] = c[2]; chkPos[i * 4 + 3] = 1;
    }
    sysPosTex = makeTex(n, 1, sysPos);
    parPosTex = makeTex(n, 1, parPos);
    chkPosTex = makeTex(n, 1, chkPos);
    sysAttrTex = makeTex(n, 1, new Float32Array(n * 4));
    parAttrTex = makeTex(n, 1, new Float32Array(n * 4));
    chkAttrTex = makeTex(n, 1, new Float32Array(n * 4));
    edgeCount = dec.tanner.nEdge;
    edgeTex = makeTex(edgeCount, 1, new Float32Array(edgeCount * 4));
    uploadAttr();
  }

  function newError(seed) {
    state.seed = (seed == null ? ((Math.random() * 0xffffffff) >>> 0) || 1 : seed) >>> 0;
    rebuildScene(false);
  }

  function applyPreset(idx) {
    const p = VIEW_PRESETS[idx] || VIEW_PRESETS[0];
    state.view = idx;
    state.errT = p.t;
    state.decoder = p.decoder;
    state.seed = p.seed;
    state.cam = p.cam;
    state.yawOff = 0; state.pitchOff = 0; state.zoom = 1;
    rebuildScene(false);
    syncUI();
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

  function paletteRgb() {
    return PALETTES[state.pal] || PALETTES[0];
  }

  function drawNodes(kind, posTex, attrTex, n) {
    gl.useProgram(progNode);
    gl.uniformMatrix4fv(gl.getUniformLocation(progNode, "uMVP"), false, lastMvp);
    bindTex(progNode, "uPos", 0, posTex);
    bindTex(progNode, "uAttr", 1, attrTex);
    gl.uniform1f(gl.getUniformLocation(progNode, "uN"), n);
    gl.uniform1f(gl.getUniformLocation(progNode, "uMode"), visMode);
    gl.uniform1f(gl.getUniformLocation(progNode, "uHeat"), (heatOn || visMode === 2) ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(progNode, "uKind"), kind);
    gl.uniform1f(gl.getUniformLocation(progNode, "uTime"), simTime);
    const pal = paletteRgb().stops.map(hexToRgb);
    gl.uniform3fv(gl.getUniformLocation(progNode, "uPal0"), pal[0]);
    gl.uniform3fv(gl.getUniformLocation(progNode, "uPal1"), pal[1]);
    gl.uniform3fv(gl.getUniformLocation(progNode, "uPal2"), pal[2]);
    gl.uniform3fv(gl.getUniformLocation(progNode, "uPal3"), pal[3]);
    gl.bindVertexArray(nodeMesh.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, nodeMesh.count, gl.UNSIGNED_SHORT, 0, n);
  }

  function render() {
    if (!dec) return;
    noteGpuDraw();
    resize();
    const w = canvas.width, h = canvas.height;
    gl.viewport(0, 0, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.BLEND);
    gl.useProgram(progBg);
    gl.uniform2f(gl.getUniformLocation(progBg, "uResolution"), w, h);
    gl.uniform1f(gl.getUniformLocation(progBg, "uMode"), visMode);
    gl.bindVertexArray(blitVao);
    gl.disable(gl.DEPTH_TEST);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.clear(gl.DEPTH_BUFFER_BIT);

    const cam = cameraNow();
    const proj = mat4Perspective(0.78, w / Math.max(h, 1), 0.08, 40);
    const view = mat4LookAt(cam.eye, [0, 0, 0], [0, 1, 0]);
    lastMvp = mat4Mul(proj, view);
    const pal = paletteRgb().stops.map(hexToRgb);
    const heat = (heatOn || visMode === 2) ? 1 : 0;
    const tel = telemetry(dec);
    const noise = tel.sres / Math.max(code.n, 1);
    const errN = tel.err / Math.max(code.length, 1);

    function drawRing(mesh, y, tint) {
      gl.useProgram(progRing);
      gl.uniformMatrix4fv(gl.getUniformLocation(progRing, "uMVP"), false, lastMvp);
      gl.uniform3f(gl.getUniformLocation(progRing, "uShift"), 0, y, 0);
      gl.uniform1f(gl.getUniformLocation(progRing, "uMode"), visMode);
      gl.uniform3fv(gl.getUniformLocation(progRing, "uTint"), tint);
      gl.bindVertexArray(mesh.vao);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    }
    drawRing(ringV, 0, pal[1]);
    drawRing(ringC, Y_C, pal[2]);
    drawRing(ringP, Y_P, pal[1]);

    if (state.ball) {
      const radius = 0.38 + 0.72 * noise + 0.34 * errN;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.useProgram(progBall);
      gl.uniformMatrix4fv(gl.getUniformLocation(progBall, "uMVP"), false, lastMvp);
      gl.uniform1f(gl.getUniformLocation(progBall, "uRadius"), radius);
      gl.uniform1f(gl.getUniformLocation(progBall, "uMode"), visMode);
      gl.uniform1f(gl.getUniformLocation(progBall, "uHeat"), heat);
      gl.uniform1f(gl.getUniformLocation(progBall, "uTime"), simTime);
      gl.uniform1f(gl.getUniformLocation(progBall, "uNoise"), noise);
      gl.uniform1f(gl.getUniformLocation(progBall, "uErr"), errN);
      gl.uniform3fv(gl.getUniformLocation(progBall, "uPal1"), pal[1]);
      gl.uniform3fv(gl.getUniformLocation(progBall, "uPal2"), pal[2]);
      gl.uniform3fv(gl.getUniformLocation(progBall, "uPal3"), pal[3]);
      gl.bindVertexArray(ballMesh.vao);
      gl.drawElements(gl.TRIANGLES, ballMesh.count, gl.UNSIGNED_SHORT, 0);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    if (state.chords) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.useProgram(progEdge);
      gl.uniformMatrix4fv(gl.getUniformLocation(progEdge, "uMVP"), false, lastMvp);
      bindTex(progEdge, "uSys", 0, sysPosTex);
      bindTex(progEdge, "uPar", 1, parPosTex);
      bindTex(progEdge, "uChk", 2, chkPosTex);
      bindTex(progEdge, "uEdge", 3, edgeTex);
      gl.uniform1f(gl.getUniformLocation(progEdge, "uN"), code.n);
      gl.uniform1f(gl.getUniformLocation(progEdge, "uNE"), edgeCount);
      gl.uniform1f(gl.getUniformLocation(progEdge, "uMode"), visMode);
      gl.uniform1f(gl.getUniformLocation(progEdge, "uTime"), simTime);
      gl.uniform1f(gl.getUniformLocation(progEdge, "uHeat"), heat);
      gl.uniform3fv(gl.getUniformLocation(progEdge, "uPal1"), pal[1]);
      gl.uniform3fv(gl.getUniformLocation(progEdge, "uPal2"), pal[2]);
      gl.uniform3fv(gl.getUniformLocation(progEdge, "uPal3"), pal[3]);
      gl.bindVertexArray(edgeMesh.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, edgeMesh.count, gl.UNSIGNED_SHORT, 0, edgeCount);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    drawNodes(0, sysPosTex, sysAttrTex, code.n);
    drawNodes(1, chkPosTex, chkAttrTex, code.n);
    drawNodes(2, parPosTex, parAttrTex, code.n);
    gl.bindVertexArray(null);

    if (visMode === 0 && !heatOn) {
      // Mild ACES lift is applied as a no-op here; node/ring shaders already
      // emit display-referred color. Keep the call so ART stays tone-aware.
      aces(0.5);
    }
    if (chrome) chrome.paintTelemetry();
  }

  // A run ends at LOCKED or after MAX_ITERS steps, as the CLI replay does.
  function runEnded() {
    return !!dec && (dec.status === "LOCKED" || dec.iter >= MAX_ITERS);
  }

  function stepOnce() {
    if (!dec || runEnded()) return;
    stepDecoder(dec);
    uploadAttr();
  }

  let lastT = 0;
  let stepAccum = 0;
  function frame(now) {
    if (!alive) return;
    const dt = Math.min(0.1, Math.max(0, (now - lastT) / 1000 || 0));
    lastT = now;
    const coast = inertia.tick(dt);
    if (coast.moving) {
      const k = 3.2 / Math.max(canvas.clientHeight, 320);
      state.yawOff -= coast.x * k;
      state.pitchOff = clamp(state.pitchOff + coast.y * k, -1.15, 1.15);
      if (coast.z) state.zoom = clamp(state.zoom * Math.exp(coast.z), ZOOM_MIN, ZOOM_MAX);
      drs.markInteract();
      syncUI(); render();
    }
    if (state.anim) simTime += dt;
    drs.tick(now);
    if (state.anim && dec && !runEnded()) {
      stepAccum += dt * state.stepRate * 4.0;
      while (stepAccum >= 1) {
        stepOnce();
        stepAccum -= 1;
      }
    }
    render();
  }

  function varWorld(v) {
    const n = code.n;
    if (v < n) return [sysPos[v * 4], sysPos[v * 4 + 1], sysPos[v * 4 + 2]];
    const i = v - n;
    return [parPos[i * 4], parPos[i * 4 + 1], parPos[i * 4 + 2]];
  }

  function pickVar(clientX, clientY) {
    if (!code) return -1;
    const rect = canvas.getBoundingClientRect();
    const x = (clientX - rect.left) * (canvas.width / Math.max(rect.width, 1));
    const y = (clientY - rect.top) * (canvas.height / Math.max(rect.height, 1));
    let best = -1;
    let bestD = 20 * (canvas.width / Math.max(rect.width, 1));
    for (let v = 0; v < code.length; v++) {
      const pr = projectPoint(lastMvp, varWorld(v), canvas.width, canvas.height);
      if (!pr) continue;
      const d = Math.hypot(pr.x - x, pr.y - y);
      if (d < bestD) { bestD = d; best = v; }
    }
    return best;
  }

  function flipVar(v) {
    if (!dec) return;
    const i = (v == null ? selectedVar : v) | 0;
    if (i < 0 || i >= dec.e.length) return;
    if (!dec.e[i] && dec.t >= MAX_ERROR_WEIGHT) {
      toast("At the " + MAX_ERROR_WEIGHT + "-bit limit. Remove an error first.");
      return;
    }
    selectedVar = i;
    flipErrorBit(dec, i);
    state.errT = dec.t;
    uploadAttr();
    syncUI();
    toast("Flipped variable " + i);
  }

  const pointers = new Map();
  let lastPinch = null;
  let downPos = null;
  let dragged = false;
  function pinchInfo() {
    const pts = Array.from(pointers.values());
    return { d: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) };
  }
  on(canvas, "pointerdown", (e) => {
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) { downPos = { x: e.clientX, y: e.clientY }; dragged = false; }
    if (pointers.size === 2) { lastPinch = pinchInfo(); dragged = true; }
    canvas.classList.add("dragging");
    drs.markInteract();
  });
  on(canvas, "pointermove", (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    pointers.set(e.pointerId, cur);
    if (downPos && Math.hypot(cur.x - downPos.x, cur.y - downPos.y) > 5) dragged = true;
    if (pointers.size === 1 && dragged) {
      const k = 3.2 / Math.max(canvas.clientHeight, 320);
      state.yawOff -= (cur.x - prev.x) * k;
      state.pitchOff = clamp(state.pitchOff + (cur.y - prev.y) * k, -1.15, 1.15);
    } else if (pointers.size === 2 && lastPinch) {
      const p = pinchInfo();
      if (lastPinch.d > 0 && p.d > 0) state.zoom = clamp(state.zoom * (p.d / lastPinch.d), ZOOM_MIN, ZOOM_MAX);
      lastPinch = p;
    }
    syncUI();
  });
  function endPointer(e) {
    if (!pointers.delete(e.pointerId)) return;
    const wasDrag = dragged;
    if (pointers.size < 2) lastPinch = null;
    if (pointers.size === 0) {
      canvas.classList.remove("dragging");
      drs.markSettle();
      if (e.type === "pointerup" && !wasDrag && downPos) {
        const id = pickVar(e.clientX, e.clientY);
        if (id >= 0) flipVar(id);
      }
      downPos = null;
      dragged = false;
    }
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

  const hashState = createHashState({
    defaults: DEFAULTS,
    getState: () => state,
    delay: 200,
    fields: [
      { key: "view", hash: "v", type: "int", min: 0, max: VIEW_PRESETS.length - 1 },
      { key: "nIdx", hash: "n", type: "int", min: 0, max: BLOCK_LENGTHS.length - 1 },
      { key: "errT", hash: "t", type: "int", min: 0, max: 48 },
      { key: "decoder", hash: "dec", type: "int", min: 0, max: 1 },
      { key: "alpha", hash: "a", digits: 2, min: 0.40, max: 1.00 },
      { key: "stepRate", hash: "sr", digits: 2, min: 0.10, max: 4.00 },
      { key: "seed", hash: "sd", type: "int", min: 1, max: 0xffffffff },
      { key: "zoom", hash: "z", digits: 3, min: ZOOM_MIN, max: ZOOM_MAX },
      { key: "yawOff", hash: "yaw", digits: 3, min: -12, max: 12 },
      { key: "pitchOff", hash: "pit", digits: 3, min: -1.15, max: 1.15 },
      { key: "cam", hash: "cam", type: "int", min: 0, max: CAMERA_PRESETS.length - 1 },
      { key: "chords", hash: "ch", type: "bool" },
      { key: "ball", hash: "ball", type: "bool" },
      { key: "pal", hash: "pal", type: "int", min: 0, max: PALETTES.length - 1 },
      { key: "qual", hash: "q", type: "int", min: 0, max: 2 },
      { key: "anim", hash: "anim", type: "bool" },
    ],
  });
  state = hashState.watch(state);
  function decodeHash() { hashState.decode(); }
  hashState.listen(() => {
    decodeHash();
    rebuildScene(false);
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
      if (k === "n") { newError(); toast("New error"); syncUI(); }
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
  function resetView() {
    state.zoom = 1.0; state.yawOff = 0.0; state.pitchOff = 0.0;
    syncUI();
  }
  function resetAll() {
    Object.assign(state, DEFAULTS);
    rebuildScene(false);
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
    setR("errT", state.errT, String(state.errT | 0));
    setR("alpha", state.alpha, state.alpha.toFixed(2));
    setR("stepRate", state.stepRate, state.stepRate.toFixed(2) + "x");
    const mark = (sel, onFn) => {
      host.querySelectorAll(sel).forEach((b) => {
        const pressed = !!onFn(b);
        b.setAttribute("aria-pressed", pressed ? "true" : "false");
        b.classList.toggle("active", pressed);
      });
    };
    mark("#viewSeg button", (b) => Number(b.dataset.view) === state.view);
    mark("#nSeg button", (b) => Number(b.dataset.n) === state.nIdx);
    mark("#decSeg button", (b) => Number(b.dataset.dec) === state.decoder);
    mark("#qualSeg button", (b) => Number(b.dataset.qual) === state.qual);
    mark("#palPresets button", (b) => Number(b.dataset.pal) === state.pal);
    mark("#modeViewSeg button", (b) => Number(b.dataset.vismode) === visMode);
    const ct = $("chordToggle"); if (ct) ct.checked = !!state.chords;
    const bt = $("ballToggle"); if (bt) bt.checked = !!state.ball;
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
    host.querySelectorAll("#nSeg button").forEach((b) => on(b, "click", () => {
      state.nIdx = Number(b.dataset.n);
      rebuildScene(false);
      syncUI();
    }));
    host.querySelectorAll("#decSeg button").forEach((b) => on(b, "click", () => {
      state.decoder = Number(b.dataset.dec);
      if (dec) {
        dec = createDecoder(dec.code, dec.e, { decoder: state.decoder, alpha: state.alpha });
        uploadAttr();
      }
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
    bindRange("errT", (v) => { state.errT = clamp(Math.round(v), 0, 48); rebuildScene(false); });
    // Restart decoding so the live run matches a replay of the same state.
    bindRange("alpha", (v) => {
      state.alpha = v;
      if (dec) { dec = createDecoder(dec.code, dec.e, { decoder: state.decoder, alpha: state.alpha }); uploadAttr(); }
    });
    bindRange("stepRate", (v) => { state.stepRate = v; });
    on($("chordToggle"), "change", () => { state.chords = $("chordToggle").checked; syncUI(); });
    on($("ballToggle"), "change", () => { state.ball = $("ballToggle").checked; syncUI(); });
    on($("newErrBtn"), "click", () => { newError(); toast("New error"); syncUI(); });
    on($("stepBtn"), "click", () => { stepOnce(); });
    on($("playBtn"), "click", () => { state.anim = !state.anim; syncUI(); });
    on($("flipBtn"), "click", () => { flipVar(selectedVar); });
    on($("resetViewBtn"), "click", () => { resetView(); toast("View reset"); });
    on($("resetAllBtn"), "click", () => { resetAll(); toast("All controls reset"); });
    on($("saveBtn"), "click", () => { saveHiRes(); });
    hashState.bindCopy($("linkBtn"), signal);
    on($("collapseBtn"), "click", () => { setCollapsed(!panel.classList.contains("collapsed")); });
    on($("hideBtn"), "click", () => setUIVisible(false));
    on($("showBtn"), "click", () => { setCollapsed(false); setUIVisible(true); });
    if (window.innerWidth < 700 && window.innerHeight > window.innerWidth) setCollapsed(true);
  }
  function setCollapsed(c) {
    panel.classList.toggle("collapsed", !!c);
    const b = $("collapseBtn");
    b.setAttribute("aria-expanded", String(!c));
    b.setAttribute("aria-label", c ? "Expand controls" : "Collapse controls");
    const chev = b.querySelector(".chev");
    if (chev) chev.textContent = c ? "[+]" : "[-]";
  }
  function updateShowBtn() {
    const b = host.querySelector(".show-btn");
    if (b) { b.hidden = uiVisible; b.setAttribute("aria-expanded", String(uiVisible)); }
  }
  on(host.querySelector(".back-btn"), "click", () => { if (opts.onBack) opts.onBack(); });
  on(window, "resize", () => { resize(); render(); });

  async function saveHiRes() {
    toast("Exporting 2x PNG");
    try {
      keepSize = true;
      const info = await exportHiResPNG({
        canvas, slug: "hqc-syndrome-decoding", filename: stampName("hqc-syndrome-decoding"),
        scale: 2,
        rebuild: () => { render(); },
        render: () => { render(); },
        restore: () => { keepSize = false; resize(); render(); },
      });
      toast("Saved PNG (" + info.width + "x" + info.height + ")");
    } catch (_) { toast("PNG export failed"); }
  }

  injectModePanel(host);
  updateHint(host);
  chrome = mountChrome(host, {
    signal,
    onMode: (m) => { visMode = m; syncUI(); },
    onHeat: (v) => { heatOn = v; syncUI(); },
    onToggleUI: () => setUIVisible(!uiVisible),
    getTelemetry: () => {
      if (!dec) return "";
      const tel = telemetry(dec);
      return "11 HQC SYNDROME  " + (["ART", "MATH", "DEBUG"][visMode]) +
        ((heatOn || visMode === 2) ? "  HEAT" : "") +
        "  n " + tel.n +
        "  t " + tel.t +
        "  iter " + tel.iter +
        "  |s_res| " + tel.sres +
        "  err " + tel.err +
        "  " + tel.status;
    },
  });
  chrome.setTelemetry(true);

  window.hqcSyndromeDecoding = {
    state,
    render,
    rebuildScene,
    newError,
    stepOnce,
    flipVar,
    pickVar,
    telemetry: () => telemetry(dec),
    glError: () => gl.getError(),
    setKeepSize: (v) => { keepSize = !!v; },
    visMode: () => visMode,
    setMode: (m) => { if (chrome) chrome.setMode(m); },
    decoder: () => dec,
    code: () => code,
    applyPreset,
  };

  decodeHash();
  bindUI();
  rebuildScene(false);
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
      interacting: pointers.size > 0,
      needsMore: false,
    }),
  });
  bindGpuWake(gpuLoop, host, signal);
  gpuLoop.start();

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
        destroyGpu();
        gl.deleteProgram(progNode); gl.deleteProgram(progEdge);
        gl.deleteProgram(progRing); gl.deleteProgram(progBall); gl.deleteProgram(progBg);
        const dropMesh = (m) => {
          if (!m) return;
          if (m.buf) gl.deleteBuffer(m.buf);
          if (m.ibo) gl.deleteBuffer(m.ibo);
          if (m.vao) gl.deleteVertexArray(m.vao);
        };
        dropMesh(nodeMesh); dropMesh(ballMesh); dropMesh(edgeMesh);
        dropMesh(ringV); dropMesh(ringC); dropMesh(ringP);
        gl.deleteVertexArray(blitVao);
        if (gl && !gl.isContextLost()) {
          const lose = gl.getExtension("WEBGL_lose_context");
          if (lose) lose.loseContext();
        }
        if (canvas) { canvas.width = 0; canvas.height = 0; }
      } catch (_) {}
      els.forEach((e) => e.remove());
      host.classList.remove("ui-hidden");
      if (window.hqcSyndromeDecoding && window.hqcSyndromeDecoding.state === state) delete window.hqcSyndromeDecoding;
    },
  };
}
