/* Supersingular Isogeny Expander (09) - WebGL2 instanced 3D constellation of the
 * real supersingular 2-isogeny graph G_2(F_{p^2}) with GPU ping-pong random-walk
 * diffusion, Dirac impulses, F_p spine highlighting, and ART / MATH / DEBUG modes.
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
  PRIMES, buildGraph, incomingSlots, walkStep, totalVariation,
  isogenyCsvFromRows,
} from "./graph.js?v=80";

export const CAMERA_PRESETS = [
  { name: "Constellation", yaw: 0.58, pitch: 0.30, dist: 2.72 },
  { name: "F_p Spine Axis", yaw: 0.02, pitch: 0.06, dist: 2.58 },
  { name: "Polar Expander", yaw: 0.18, pitch: 1.18, dist: 2.95 },
  { name: "Close Orbit", yaw: 0.92, pitch: 0.20, dist: 2.05 },
];

export const DEFAULTS = Object.freeze({
  prime: 1, cam: 0, zoom: 1.0, yawOff: 0.0, pitchOff: 0.0,
  anim: true, stepRate: 1.15, lazy: 0.18, curve: 0.38, glow: 1.05,
  spine: true, autoImpulse: true,
  pal: 0, qual: 0,
});

const PALETTES = [
  { name: "Ramanujan Cyan", stops: ["#031018", "#0a6f86", "#5cefff", "#e8ffff"] },
  { name: "Frobenius Gold", stops: ["#140e04", "#8a5a12", "#ffd27a", "#fff4d2"] },
  { name: "Obsidian Emerald", stops: ["#04140c", "#0d6b38", "#7dff9a", "#d8ffe8"] },
  { name: "Ultraviolet Pulse", stops: ["#10061c", "#5a1f96", "#e08cff", "#7af0ff"] },
];

const ZOOM_MIN = 0.45, ZOOM_MAX = 3.8;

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

const VERT_NODE = `#version 300 es
layout(location=0) in vec3 aPos;
uniform mat4 uMVP;
uniform sampler2D uPos;
uniform sampler2D uProb;
uniform sampler2D uMeta;
uniform float uN;
uniform float uGlow;
uniform float uMode;
uniform float uSpineOn;
uniform float uHeat;
out vec3 vNrm;
out vec3 vWorld;
out float vProb;
out float vMeta;
out float vSpine;
out float vLog;
void main() {
  int id = gl_InstanceID;
  float u = (float(id) + 0.5) / uN;
  vec4 P = texture(uPos, vec2(u, 0.5));
  float pr = texture(uProb, vec2(u, 0.5)).r;
  vec4 meta = texture(uMeta, vec2(u, 0.5));
  float pi = max(meta.a, 1e-8);
  float mass = clamp(pr / pi, 0.0, 8.0);
  float scale = 0.028 + 0.034 * pow(mass, 0.45) * (0.55 + 0.45 * uGlow);
  if (uMode > 0.5) scale = 0.030 + 0.018 * pow(mass, 0.35);
  vec3 world = P.xyz + aPos * scale;
  gl_Position = uMVP * vec4(world, 1.0);
  vNrm = aPos;
  vWorld = world;
  vProb = pr;
  vMeta = meta.r;
  vSpine = meta.g;
  vLog = log2(max(pr / pi, 1e-8));
}`;

const FRAG_NODE = `#version 300 es
precision highp float;
in vec3 vNrm;
in vec3 vWorld;
in float vProb;
in float vMeta;
in float vSpine;
in float vLog;
uniform float uN;
uniform float uGlow;
uniform float uMode;
uniform float uSpineOn;
uniform float uHeat;
uniform vec3 uPal0;
uniform vec3 uPal1;
uniform vec3 uPal2;
uniform vec3 uPal3;
out vec4 fragColor;
${GLSL_HEAT}
vec3 mathRamp(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 a = vec3(0.18, 0.12, 0.55);
  vec3 b = vec3(0.10, 0.72, 0.68);
  vec3 c = vec3(0.96, 0.72, 0.18);
  if (t < 0.5) return mix(a, b, t / 0.5);
  return mix(b, c, (t - 0.5) / 0.5);
}
void main() {
  vec3 N = normalize(vNrm);
  vec3 L = normalize(vec3(0.35, 0.72, 0.55));
  float ndl = clamp(dot(N, L), 0.0, 1.0);
  float rim = pow(1.0 - clamp(N.z, 0.0, 1.0), 2.0);
  float mass = clamp(exp2(vLog), 0.0, 10.0);
  vec3 col;
  if (uHeat > 0.5 || uMode > 1.5) {
    float flux = clamp(0.18 * mass + 0.22 * vMeta, 0.0, 1.0);
    col = heatRamp(flux);
  } else if (uMode > 0.5) {
    float t = clamp(0.5 + 0.18 * vLog, 0.0, 1.0);
    col = mathRamp(t);
    col *= 0.55 + 0.45 * ndl;
    if (uSpineOn > 0.5 && vSpine > 0.5) col = mix(col, vec3(0.95, 0.82, 0.28), 0.35);
  } else {
    vec3 base = mix(uPal0, uPal1, clamp(mass * 0.35, 0.0, 1.0));
    vec3 hot = mix(uPal2, uPal3, clamp((mass - 1.0) * 0.25, 0.0, 1.0));
    col = mix(base, hot, clamp(mass * 0.22, 0.0, 1.0));
    col *= 0.28 + 0.72 * ndl;
    col += uPal3 * rim * 0.18 * uGlow;
    col += uPal2 * pow(mass, 0.7) * 0.18 * uGlow;
    if (uSpineOn > 0.5) {
      if (vSpine > 0.5) col = mix(col, vec3(1.0, 0.84, 0.32), 0.42);
      else col *= 0.62;
    }
  }
  fragColor = vec4(col, 1.0);
}`;

const VERT_EDGE = `#version 300 es
layout(location=0) in vec3 aTube;
uniform mat4 uMVP;
uniform sampler2D uPos;
uniform sampler2D uProb;
uniform sampler2D uEdge;
uniform sampler2D uMeta;
uniform float uN;
uniform float uGraphN;
uniform float uCurve;
uniform float uGlow;
uniform float uMode;
out float vT;
out float vProb;
out float vPi;
out float vSpine;
out float vMeta;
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
  vec4 m0 = texture(uMeta, vec2(iu, 0.5));
  vec4 m1 = texture(uMeta, vec2(ju, 0.5));
  float t = aTube.x;
  vec3 mid = 0.5 * (p0 + p1);
  vec3 radial = normalize(mid + vec3(0.0, 0.0001, 0.0));
  vec3 ctrl = mid + radial * uCurve * (0.18 + 0.22 * length(p1 - p0));
  vec3 a = mix(p0, ctrl, t);
  vec3 b = mix(ctrl, p1, t);
  vec3 c = mix(a, b, t);
  vec3 tang = normalize(b - a + vec3(1e-4));
  vec3 n1 = normalize(cross(tang, vec3(0.0, 1.0, 0.0) + radial * 0.2));
  vec3 n2 = normalize(cross(tang, n1));
  float rad = (uMode > 0.5) ? 0.0075 : (0.008 + 0.006 * uGlow);
  vec3 world = c + (n1 * aTube.y + n2 * aTube.z) * rad;
  gl_Position = uMVP * vec4(world, 1.0);
  vT = t;
  vProb = mix(pr0, pr1, t);
  vPi = max(0.5 * (m0.a + m1.a), 1e-8);
  vSpine = min(m0.g, m1.g);
  vMeta = 0.5 * (m0.r + m1.r);
  vNrm = n1 * aTube.y + n2 * aTube.z;
}`;

const VERT_LOOP = `#version 300 es
layout(location=0) in vec3 aLoop;
uniform mat4 uMVP;
uniform sampler2D uPos;
uniform sampler2D uProb;
uniform sampler2D uLoop;
uniform sampler2D uMeta;
uniform float uN;
uniform float uGraphN;
uniform float uGlow;
uniform float uMode;
out float vT;
out float vProb;
out float vPi;
out float vSpine;
out float vMeta;
out vec3 vNrm;
void main() {
  int id = gl_InstanceID;
  float lu = (float(id) + 0.5) / max(uN, 1.0);
  float vid = texture(uLoop, vec2(lu, 0.5)).r;
  float u = (vid + 0.5) / uGraphN;
  vec3 c0 = texture(uPos, vec2(u, 0.5)).xyz;
  float pr = texture(uProb, vec2(u, 0.5)).r;
  vec4 meta = texture(uMeta, vec2(u, 0.5));
  vec3 radial = normalize(c0 + vec3(0.0001, 0.02, 0.0));
  vec3 t1 = normalize(cross(radial, vec3(0.0, 1.0, 0.0)));
  vec3 t2 = normalize(cross(radial, t1));
  float R = 0.055;
  float r = (uMode > 0.5) ? 0.006 : 0.0075;
  float uu = aLoop.x;
  float vv = aLoop.y;
  vec3 center = c0 + radial * 0.07 + (t1 * cos(uu) + t2 * sin(uu)) * R;
  vec3 nrm = normalize(t1 * cos(uu) + t2 * sin(uu)) * cos(vv) + radial * sin(vv);
  vec3 world = center + nrm * r;
  gl_Position = uMVP * vec4(world, 1.0);
  vT = uu / 6.2831853;
  vProb = pr;
  vPi = max(meta.a, 1e-8);
  vSpine = meta.g;
  vMeta = meta.r;
  vNrm = nrm;
}`;

const FRAG_EDGE = `#version 300 es
precision highp float;
in float vT;
in float vProb;
in float vPi;
in float vSpine;
in float vMeta;
in vec3 vNrm;
uniform float uN;
uniform float uGlow;
uniform float uMode;
uniform float uSpineOn;
uniform float uHeat;
uniform vec3 uPal0;
uniform vec3 uPal1;
uniform vec3 uPal2;
uniform vec3 uPal3;
out vec4 fragColor;
${GLSL_HEAT}
vec3 mathRamp(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 a = vec3(0.18, 0.12, 0.55);
  vec3 b = vec3(0.10, 0.72, 0.68);
  vec3 c = vec3(0.96, 0.72, 0.18);
  if (t < 0.5) return mix(a, b, t / 0.5);
  return mix(b, c, (t - 0.5) / 0.5);
}
void main() {
  float ndl = 0.45 + 0.55 * clamp(dot(normalize(vNrm), normalize(vec3(0.3, 0.7, 0.5))), 0.0, 1.0);
  float mass = clamp(vProb / max(vPi, 1e-8), 0.0, 10.0);
  float logv = log2(max(vProb / max(vPi, 1e-8), 1e-8));
  vec3 col;
  if (uHeat > 0.5 || uMode > 1.5) {
    col = heatRamp(clamp(0.16 * mass + 0.20 * vMeta, 0.0, 1.0));
  } else if (uMode > 0.5) {
    col = mathRamp(clamp(0.5 + 0.18 * logv, 0.0, 1.0));
    if (uSpineOn > 0.5 && vSpine > 0.5) col = mix(col, vec3(0.20, 0.85, 0.48), 0.40);
  } else {
    col = mix(uPal1, uPal2, clamp(mass * 0.28, 0.0, 1.0));
    col *= 0.35 + 0.65 * ndl;
    col += uPal3 * pow(mass, 0.65) * 0.16 * uGlow;
    if (uSpineOn > 0.5) {
      if (vSpine > 0.5) col = mix(col, vec3(0.25, 0.95, 0.55), 0.45);
      else col *= 0.55;
    }
  }
  fragColor = vec4(col, 1.0);
}`;

const VERT_BLIT = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const FRAG_DIFFUSE = `#version 300 es
precision highp float;
uniform sampler2D uProb;
uniform sampler2D uIn0;
uniform sampler2D uIn1;
uniform float uN;
uniform float uLazy;
out vec4 fragColor;
float sampleP(float idx) {
  float u = (idx + 0.5) / uN;
  return texture(uProb, vec2(u, 0.5)).r;
}
void main() {
  float id = floor(gl_FragCoord.x);
  float u = (id + 0.5) / uN;
  vec4 a = texture(uIn0, vec2(u, 0.5));
  vec4 b = texture(uIn1, vec2(u, 0.5));
  float sum = 0.0;
  float ids[6];
  ids[0] = a.r; ids[1] = a.g; ids[2] = a.b; ids[3] = a.a;
  ids[4] = b.r; ids[5] = b.g;
  for (int i = 0; i < 6; i++) {
    if (ids[i] >= 0.0) sum += sampleP(ids[i]);
  }
  float self = texture(uProb, vec2(u, 0.5)).r;
  float nxt = (1.0 - uLazy) * (sum / 3.0) + uLazy * self;
  fragColor = vec4(nxt, nxt, nxt, 1.0);
}`;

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
  if (uMode > 0.5) col = vec3(0.015, 0.018, 0.028);
  else col = mix(vec3(0.012, 0.014, 0.022), vec3(0.0, 0.0, 0.0), clamp(r * 0.72, 0.0, 1.0));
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

export function mount(host, opts = {}) {
  const MARKUP = `<canvas class="gl" aria-label="Supersingular Isogeny Expander 3D constellation of the 2-isogeny Ramanujan graph. Drag to orbit, scroll to zoom, click a node to drop a Dirac impulse."></canvas>
<div class="viewer-bar">
  <button class="bar-btn back-btn" type="button" title="Back to the index (Esc)"><- index</button>
  <div class="bar-route"><span class="dim">fractals.desync.us</span><span class="sep">/</span><span class="route-slug">supersingular-isogeny-expander</span></div>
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
    fail("WebGL2 is required to render Supersingular Isogeny Expander.");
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

  let progNode, progEdge, progLoop, progDiff, progBg;
  try {
    progNode = link(VERT_NODE, FRAG_NODE);
    progEdge = link(VERT_EDGE, FRAG_EDGE);
    progLoop = link(VERT_LOOP, FRAG_EDGE);
    progDiff = link(VERT_BLIT, FRAG_DIFFUSE);
    progBg = link(VERT_BLIT, FRAG_BG);
  } catch (e) {
    fail(String((e && e.message) || e));
    return { canvas, state, render() {}, setUIVisible() {}, unmount() { els.forEach((e) => e.remove()); } };
  }

  const ico = buildIcosphere(1);
  const tube = buildTube(8, 14);
  const loopMesh = buildLoop(8, 18);

  function makeMesh(mesh) {
    const vao = gl.createVertexArray();
    const buf = gl.createBuffer();
    const ibo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.pos, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, buf, ibo, count: mesh.idx.length };
  }
  const nodeMesh = makeMesh(ico);
  const edgeMesh = makeMesh(tube);
  const loopGpu = makeMesh(loopMesh);
  const blitVao = gl.createVertexArray();

  const hasFloatFbo = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
  let useGpuDiff = hasFloatFbo;

  function makeTex(w, h, data, internal, format, type, filter) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter || gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter || gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
    return tex;
  }

  let graph = null;
  let incoming = null;
  let prob = null;
  let probTmp = null;
  let stepT = 0;
  let tvNow = 1;
  let impulseIndex = 0;
  let autoWait = 0;
  let walkRows = [];
  let builtPrime = -1;
  let walkLazy = null;
  let posTex = null, metaTex = null, edgeTex = null, loopTex = null;
  let inTex0 = null, inTex1 = null;
  let probTex = [null, null];
  let probFbo = [null, null];
  let probRead = 0;
  let edgeCount = 0, loopCount = 0;
  let edgeList = [];
  let loopList = [];
  let probTexW = 0;

  function destroyGraphGpu() {
    const dropT = (t) => { if (t) gl.deleteTexture(t); };
    const dropF = (f) => { if (f) gl.deleteFramebuffer(f); };
    dropT(posTex); dropT(metaTex); dropT(edgeTex); dropT(loopTex); dropT(inTex0); dropT(inTex1);
    dropT(probTex[0]); dropT(probTex[1]);
    dropF(probFbo[0]); dropF(probFbo[1]);
    posTex = metaTex = edgeTex = loopTex = inTex0 = inTex1 = null;
    probTex = [null, null];
    probFbo = [null, null];
    probTexW = 0;
  }

  function uploadProb() {
    if (!graph || !probTex[0] || !prob) return;
    const n = graph.n | 0;
    if (n < 1 || (probTexW && n > probTexW)) return;
    const data = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      data[i * 4] = prob[i];
      data[i * 4 + 1] = prob[i];
      data[i * 4 + 2] = prob[i];
      data[i * 4 + 3] = 1;
    }
    for (let k = 0; k < 2; k++) {
      if (!probTex[k]) continue;
      gl.bindTexture(gl.TEXTURE_2D, probTex[k]);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, 1, gl.RGBA, gl.FLOAT, data);
    }
  }

  function recordWalkSample() {
    if (!walkRows.length || walkRows[walkRows.length - 1].t !== stepT) {
      walkRows.push({ t: stepT, TV: tvNow });
    }
  }

  function rebuildGraph() {
    const p = PRIMES[clamp(state.prime | 0, 0, PRIMES.length - 1)];
    builtPrime = state.prime | 0;
    graph = buildGraph(p);
    incoming = incomingSlots(graph);
    prob = new Float64Array(graph.n);
    probTmp = new Float64Array(graph.n);
    impulseIndex = graph.j1728;
    destroyGraphGpu();
    dropImpulse(impulseIndex, false);

    const n = graph.n;
    const pos = new Float32Array(n * 4);
    const meta = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      pos[i * 4] = graph.layout[i * 3];
      pos[i * 4 + 1] = graph.layout[i * 3 + 1];
      pos[i * 4 + 2] = graph.layout[i * 3 + 2];
      pos[i * 4 + 3] = 1;
      meta[i * 4] = graph.verts[i].multi + graph.verts[i].loopCount;
      meta[i * 4 + 1] = graph.verts[i].spine ? 1 : 0;
      meta[i * 4 + 2] = graph.verts[i].conj;
      meta[i * 4 + 3] = graph.pi[i];
    }
    posTex = makeTex(n, 1, pos, gl.RGBA32F, gl.RGBA, gl.FLOAT);
    metaTex = makeTex(n, 1, meta, gl.RGBA32F, gl.RGBA, gl.FLOAT);

    edgeList = graph.edges.filter((e) => !e.loop);
    loopList = graph.verts.filter((v) => v.loop).map((v) => v.id);
    edgeCount = Math.max(1, edgeList.length);
    loopCount = Math.max(1, loopList.length);
    const edgeData = new Float32Array(edgeCount * 4);
    for (let i = 0; i < edgeList.length; i++) {
      edgeData[i * 4] = edgeList[i].u;
      edgeData[i * 4 + 1] = edgeList[i].w;
      edgeData[i * 4 + 2] = edgeList[i].mult;
      edgeData[i * 4 + 3] = 1;
    }
    const loopData = new Float32Array(loopCount * 4);
    for (let i = 0; i < loopList.length; i++) loopData[i * 4] = loopList[i];
    edgeTex = makeTex(edgeCount, 1, edgeData, gl.RGBA32F, gl.RGBA, gl.FLOAT);
    loopTex = makeTex(loopCount, 1, loopData, gl.RGBA32F, gl.RGBA, gl.FLOAT);

    const in0 = new Float32Array(n * 4);
    const in1 = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const inn = incoming[i];
      in0[i * 4] = inn[0] == null ? -1 : inn[0];
      in0[i * 4 + 1] = inn[1] == null ? -1 : inn[1];
      in0[i * 4 + 2] = inn[2] == null ? -1 : inn[2];
      in0[i * 4 + 3] = inn[3] == null ? -1 : inn[3];
      in1[i * 4] = inn[4] == null ? -1 : inn[4];
      in1[i * 4 + 1] = inn[5] == null ? -1 : inn[5];
      in1[i * 4 + 2] = -1;
      in1[i * 4 + 3] = -1;
    }
    inTex0 = makeTex(n, 1, in0, gl.RGBA32F, gl.RGBA, gl.FLOAT);
    inTex1 = makeTex(n, 1, in1, gl.RGBA32F, gl.RGBA, gl.FLOAT);

    const blank = new Float32Array(n * 4);
    probTex[0] = makeTex(n, 1, blank, gl.RGBA32F, gl.RGBA, gl.FLOAT);
    probTex[1] = makeTex(n, 1, blank, gl.RGBA32F, gl.RGBA, gl.FLOAT);
    probTexW = n;
    useGpuDiff = hasFloatFbo;
    if (useGpuDiff) {
      for (let k = 0; k < 2; k++) {
        probFbo[k] = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, probFbo[k]);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, probTex[k], 0);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) useGpuDiff = false;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    uploadProb();
    probRead = 0;
  }

  function dropImpulse(idx, randomize) {
    if (!graph) return;
    let id = idx;
    if (randomize) id = (Math.random() * graph.n) | 0;
    if (id == null || id < 0) id = graph.j1728;
    impulseIndex = id;
    walkLazy = state.lazy;
    prob.fill(0);
    prob[id] = 1;
    stepT = 0;
    tvNow = totalVariation(prob, graph.pi);
    autoWait = 0;
    walkRows = [];
    recordWalkSample();
    if (probTex[0]) uploadProb();
    probRead = 0;
  }

  function stepWalk() {
    if (!graph) return;
    if (useGpuDiff) {
      const write = 1 - probRead;
      gl.bindFramebuffer(gl.FRAMEBUFFER, probFbo[write]);
      gl.viewport(0, 0, graph.n, 1);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(progDiff);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, probTex[probRead]);
      gl.uniform1i(gl.getUniformLocation(progDiff, "uProb"), 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, inTex0);
      gl.uniform1i(gl.getUniformLocation(progDiff, "uIn0"), 1);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, inTex1);
      gl.uniform1i(gl.getUniformLocation(progDiff, "uIn1"), 2);
      gl.uniform1f(gl.getUniformLocation(progDiff, "uN"), graph.n);
      gl.uniform1f(gl.getUniformLocation(progDiff, "uLazy"), state.lazy);
      gl.bindVertexArray(blitVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      probRead = write;
    }
    walkStep(prob, incoming, state.lazy, probTmp);
    prob.set(probTmp);
    if (!useGpuDiff) uploadProb();
    stepT += 1;
    tvNow = totalVariation(prob, graph.pi);
    recordWalkSample();
  }

  function exportWalkCsv() {
    if (!graph) return "";
    if (!walkRows.length) recordWalkSample();
    return isogenyCsvFromRows(walkRows, {
      p: graph.p,
      n: graph.n,
      lazy: state.lazy,
      impulse: impulseIndex,
    });
  }

  function readGpuProb() {
    if (!graph || !useGpuDiff || !probFbo[probRead]) return null;
    const n = graph.n;
    const buf = new Float32Array(n * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, probFbo[probRead]);
    gl.readPixels(0, 0, n, 1, gl.RGBA, gl.FLOAT, buf);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = buf[i * 4];
    return out;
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
    const pal = paletteRgb();
    const cols = pal.stops.map(hexToRgb);
    const heat = (heatOn || visMode === 2) ? 1 : 0;

    function setCommon(prog) {
      gl.useProgram(prog);
      gl.uniformMatrix4fv(gl.getUniformLocation(prog, "uMVP"), false, mvp);
      bindTex(prog, "uPos", 0, posTex);
      bindTex(prog, "uProb", 1, useGpuDiff ? probTex[probRead] : probTex[0]);
      bindTex(prog, "uMeta", 2, metaTex);
      gl.uniform1f(gl.getUniformLocation(prog, "uN"), graph.n);
      gl.uniform1f(gl.getUniformLocation(prog, "uGlow"), state.glow);
      gl.uniform1f(gl.getUniformLocation(prog, "uMode"), visMode);
      gl.uniform1f(gl.getUniformLocation(prog, "uSpineOn"), state.spine ? 1 : 0);
      gl.uniform1f(gl.getUniformLocation(prog, "uHeat"), heat);
      gl.uniform3fv(gl.getUniformLocation(prog, "uPal0"), cols[0]);
      gl.uniform3fv(gl.getUniformLocation(prog, "uPal1"), cols[1]);
      gl.uniform3fv(gl.getUniformLocation(prog, "uPal2"), cols[2]);
      gl.uniform3fv(gl.getUniformLocation(prog, "uPal3"), cols[3]);
    }

    if (edgeList.length) {
      setCommon(progEdge);
      bindTex(progEdge, "uEdge", 3, edgeTex);
      gl.uniform1f(gl.getUniformLocation(progEdge, "uCurve"), state.curve);
      gl.uniform1f(gl.getUniformLocation(progEdge, "uGraphN"), graph.n);
      gl.uniform1f(gl.getUniformLocation(progEdge, "uN"), edgeCount);
      gl.bindVertexArray(edgeMesh.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, edgeMesh.count, gl.UNSIGNED_SHORT, 0, edgeList.length);
    }
    if (loopList.length) {
      setCommon(progLoop);
      bindTex(progLoop, "uLoop", 3, loopTex);
      gl.uniform1f(gl.getUniformLocation(progLoop, "uGraphN"), graph.n);
      gl.uniform1f(gl.getUniformLocation(progLoop, "uN"), loopCount);
      gl.bindVertexArray(loopGpu.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, loopGpu.count, gl.UNSIGNED_SHORT, 0, loopList.length);
    }
    setCommon(progNode);
    gl.uniform1f(gl.getUniformLocation(progNode, "uN"), graph.n);
    gl.bindVertexArray(nodeMesh.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, nodeMesh.count, gl.UNSIGNED_SHORT, 0, graph.n);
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
      const k = 3.2 / Math.max(canvas.clientHeight, 320);
      state.yawOff -= coast.x * k;
      state.pitchOff = clamp(state.pitchOff + coast.y * k, -1.15, 1.15);
      if (coast.z) state.zoom = clamp(state.zoom * Math.exp(coast.z), ZOOM_MIN, ZOOM_MAX);
      drs.markInteract();
      syncUI(); render();
    }
    drs.tick(now);
    if (state.anim && graph) {
      stepAccum += dt * state.stepRate * 6.0;
      while (stepAccum >= 1) {
        stepWalk();
        stepAccum -= 1;
      }
      if (state.autoImpulse && tvNow < 0.02) {
        autoWait += dt;
        if (autoWait > 1.15) dropImpulse(null, true);
      } else autoWait = 0;
    }
    render();
  }

  function pickNode(clientX, clientY) {
    if (!graph) return -1;
    const rect = canvas.getBoundingClientRect();
    const x = (clientX - rect.left) * (canvas.width / Math.max(rect.width, 1));
    const y = (clientY - rect.top) * (canvas.height / Math.max(rect.height, 1));
    let best = -1;
    let bestD = 18 * (canvas.width / Math.max(rect.width, 1));
    for (let i = 0; i < graph.n; i++) {
      const p = [graph.layout[i * 3], graph.layout[i * 3 + 1], graph.layout[i * 3 + 2]];
      const pr = projectPoint(lastMvp, p, canvas.width, canvas.height);
      if (!pr) continue;
      const d = Math.hypot(pr.x - x, pr.y - y);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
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
    const wasDrag = dragged;
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size < 2) lastPinch = null;
    if (pointers.size === 0) {
      canvas.classList.remove("dragging");
      drs.markSettle();
      if (e.type === "pointerup" && !wasDrag && downPos) {
        const id = pickNode(e.clientX, e.clientY);
        if (id >= 0) {
          dropImpulse(id, false);
          toast("Dirac impulse on node " + id);
        }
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
      { key: "prime", hash: "p", type: "int", min: 0, max: PRIMES.length - 1 },
      { key: "cam", hash: "cam", type: "int", min: 0, max: CAMERA_PRESETS.length - 1 },
      { key: "zoom", hash: "z", digits: 3, min: ZOOM_MIN, max: ZOOM_MAX },
      { key: "yawOff", hash: "yaw", digits: 3, min: -12, max: 12 },
      { key: "pitchOff", hash: "pit", digits: 3, min: -1.15, max: 1.15 },
      { key: "stepRate", hash: "sr", digits: 2, min: 0.10, max: 4.00 },
      { key: "lazy", hash: "lz", digits: 2, min: 0, max: 0.85 },
      { key: "curve", hash: "cv", digits: 2, min: 0, max: 1 },
      { key: "glow", hash: "glw", digits: 2, min: 0, max: 2 },
      { key: "spine", hash: "spn", type: "bool" },
      { key: "autoImpulse", hash: "ai", type: "bool" },
      { key: "pal", hash: "pal", type: "int", min: 0, max: PALETTES.length - 1 },
      { key: "qual", hash: "q", type: "int", min: 0, max: 2 },
      { key: "anim", hash: "anim", type: "bool" },
    ],
  });
  state = hashState.watch(state);
  function decodeHash() { hashState.decode(); }
  hashState.listen(() => {
    decodeHash();
    if ((state.prime | 0) !== builtPrime) rebuildGraph();
    else if (graph && state.lazy !== walkLazy) dropImpulse(graph.j1728, false);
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
        applyCam((state.cam + 1) % CAMERA_PRESETS.length);
        toast("Camera: " + CAMERA_PRESETS[state.cam].name);
      }
      if (k === "i") { dropImpulse(graph ? graph.j1728 : 0, false); toast("Dirac impulse on j = 1728"); }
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
  function applyCam(idx) {
    state.cam = idx;
    state.yawOff = 0; state.pitchOff = 0; state.zoom = 1;
    syncUI();
  }
  function applyPrime(idx) {
    state.prime = idx;
    rebuildGraph();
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
    setR("stepRate", state.stepRate, state.stepRate.toFixed(2) + "x");
    setR("lazy", state.lazy, state.lazy.toFixed(2));
    setR("curve", state.curve, state.curve.toFixed(2));
    setR("glow", state.glow, state.glow.toFixed(2));
    const mark = (sel, onFn) => {
      host.querySelectorAll(sel).forEach((b) => {
        const pressed = !!onFn(b);
        b.setAttribute("aria-pressed", pressed ? "true" : "false");
        b.classList.toggle("active", pressed);
      });
    };
    mark("#primeSeg button", (b) => Number(b.dataset.prime) === state.prime);
    mark("#camSeg button", (b) => Number(b.dataset.cam) === state.cam);
    mark("#qualSeg button", (b) => Number(b.dataset.qual) === state.qual);
    mark("#palPresets button", (b) => Number(b.dataset.pal) === state.pal);
    mark("#modeViewSeg button", (b) => Number(b.dataset.vismode) === visMode);
    const st = $("spineToggle"); if (st) st.checked = !!state.spine;
    const at = $("autoToggle"); if (at) at.checked = !!state.autoImpulse;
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
    host.querySelectorAll("#primeSeg button").forEach((b) => on(b, "click", () => applyPrime(Number(b.dataset.prime))));
    host.querySelectorAll("#camSeg button").forEach((b) => on(b, "click", () => applyCam(Number(b.dataset.cam))));
    host.querySelectorAll("#qualSeg button").forEach((b) => on(b, "click", () => {
      state.qual = Number(b.dataset.qual); syncUI(); resize();
    }));
    const bindRange = (name, fn) => {
      const el = host.querySelector(`[data-range="${name}"]`);
      if (el) on(el, "input", () => { fn(parseFloat(el.value)); syncUI(); });
    };
    bindRange("zoom", (v) => { state.zoom = sliderToZoom(v); });
    bindRange("stepRate", (v) => { state.stepRate = v; });
    bindRange("lazy", (v) => { state.lazy = v; dropImpulse(impulseIndex, false); });
    bindRange("curve", (v) => { state.curve = v; });
    bindRange("glow", (v) => { state.glow = v; });
    on($("spineToggle"), "change", () => { state.spine = $("spineToggle").checked; syncUI(); });
    on($("autoToggle"), "change", () => { state.autoImpulse = $("autoToggle").checked; syncUI(); });
    on($("impulseBtn"), "click", () => { dropImpulse(graph.j1728, false); toast("Dirac impulse on j = 1728"); });
    on($("stepBtn"), "click", () => { stepWalk(); });
    on($("playBtn"), "click", () => { state.anim = !state.anim; syncUI(); });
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

  async function saveHiRes() {
    toast("Exporting 2x PNG");
    try {
      keepSize = true;
      const info = await exportHiResPNG({
        canvas, slug: "supersingular-isogeny-expander", filename: stampName("supersingular-isogeny-expander"),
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
      if (!graph) return "";
      const p = graph.p;
      return "09 ISOGENY EXPANDER  " + (["ART", "MATH", "DEBUG"][visMode]) +
        ((heatOn || visMode === 2) ? "  HEAT" : "") +
        "  p " + p +
        "  |V| " + graph.n +
        "  log2(p) " + Math.log2(p).toFixed(2) +
        "  step " + stepT +
        "  TV " + tvNow.toFixed(4) +
        "  lazy " + state.lazy.toFixed(2) +
        "  " + (useGpuDiff ? "GPU32F" : "CPU") +
        "  spine " + graph.spine.length;
    },
  });
  chrome.setTelemetry(true);

  window.supersingularExpander = {
    state,
    render,
    rebuildGraph,
    dropImpulse: (idx, rnd) => dropImpulse(idx, rnd),
    stepWalk,
    step: () => stepT,
    tv: () => tvNow,
    n: () => (graph ? graph.n : 0),
    p: () => (graph ? graph.p : 0),
    spineCount: () => (graph ? graph.spine.length : 0),
    glError: () => gl.getError(),
    setKeepSize: (v) => { keepSize = !!v; },
    visMode: () => visMode,
    setMode: (m) => { if (chrome) chrome.setMode(m); },
    prob: () => prob,
    gpuProb: () => readGpuProb(),
    graph: () => graph,
    impulse: () => impulseIndex,
    walkRows: () => walkRows.slice(),
    csv: exportWalkCsv,
    pickNode,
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
        destroyGraphGpu();
        gl.deleteProgram(progNode); gl.deleteProgram(progEdge); gl.deleteProgram(progLoop);
        gl.deleteProgram(progDiff); gl.deleteProgram(progBg);
        const dropMesh = (m) => {
          if (!m) return;
          if (m.buf) gl.deleteBuffer(m.buf);
          if (m.ibo) gl.deleteBuffer(m.ibo);
          if (m.vao) gl.deleteVertexArray(m.vao);
        };
        dropMesh(nodeMesh); dropMesh(edgeMesh); dropMesh(loopGpu);
        gl.deleteVertexArray(blitVao);
        if (gl && !gl.isContextLost()) {
          const lose = gl.getExtension("WEBGL_lose_context");
          if (lose) lose.loseContext();
        }
        if (canvas) { canvas.width = 0; canvas.height = 0; }
      } catch (_) {}
      els.forEach((e) => e.remove());
      host.classList.remove("ui-hidden");
      if (window.supersingularExpander && window.supersingularExpander.state === state) delete window.supersingularExpander;
    },
  };
}
