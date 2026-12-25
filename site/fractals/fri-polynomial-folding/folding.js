/* ZK-STARK / FRI Polynomial Folding (12) - WebGL2 3D stacked spectral folding
 * cascade. Exact roots-of-unity evaluations and FRI butterfly folds from fri.js.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { PANEL_HTML } from "./panel.js?v=58";
import { createHashState } from "../hash-state.js?v=58";
import {
  createDrs, bindSliderScale, createGpuLoop, bindGpuWake, gpuIdleReady, createCameraInertia, bindCanvasInertia, noteGpuDraw, nativeDpr, applyCanvasSize, bindStandardHotkeys,
  exportHiResPNG, stampName, toggleFullscreen, injectModePanel, mountChrome,
  updateHint, GLSL_HEAT,
} from "../engine.js?v=58";
import {
  DOMAIN_SIZES, BLOWUPS, DEFAULT_N, DEFAULT_B, DEFAULT_SEED, DEFAULT_QUERY_SEED,
  DEFAULT_FRAUD_INDEX, DEFAULT_ALPHA_PHASE, DEFAULT_FRAUD_AMP, QUERY_COUNT,
  nFromIndex, bFromIndex, foldRounds, buildInstance, queryPath,
  telemetry, cAbs, complexMean, friCsv,
} from "./fri.js?v=58";

export const VIEW_PRESETS = [
  { name: "Honest Codeword", nIdx: 1, bIdx: 1, highDegree: false, fraudOn: false, cam: 0, foldFocus: 0 },
  { name: "Single-Leaf Corruption", nIdx: 1, bIdx: 1, highDegree: false, fraudOn: true, cam: 0, foldFocus: 0 },
  { name: "High-Degree Cheat", nIdx: 1, bIdx: 1, highDegree: true, fraudOn: false, cam: 0, foldFocus: 0 },
  { name: "Deep Blowup (1/8)", nIdx: 1, bIdx: 2, highDegree: false, fraudOn: false, cam: 0, foldFocus: 0 },
  { name: "Apex Constant View", nIdx: 1, bIdx: 1, highDegree: false, fraudOn: false, cam: 1, foldFocus: 5 },
];

export const CAMERA_PRESETS = [
  { name: "Studio Tower", yaw: 0.58, pitch: 0.34, dist: 7.70 },
  { name: "Apex Constant", yaw: 0.10, pitch: 1.16, dist: 5.35 },
];

export const DEFAULTS = Object.freeze({
  view: 0, nIdx: 1, bIdx: 1, alphaPhase: DEFAULT_ALPHA_PHASE, fraudAmp: DEFAULT_FRAUD_AMP,
  foldFocus: 0, seed: DEFAULT_SEED, querySeed: DEFAULT_QUERY_SEED,
  zoom: 1.0, yawOff: 0.0, pitchOff: 0.0, cam: 0,
  anim: true, butterflies: true, queriesOn: true, pal: 0, qual: 0,
  fraudOn: false, fraudIdx: DEFAULT_FRAUD_INDEX, fraudList: "", highDegree: false,
});

const PALETTES = [
  { name: "Obsidian Cyan", stops: ["#071018", "#1a6f86", "#5cefff", "#e8ffff"] },
  { name: "Coral Forge", stops: ["#140806", "#8a2a18", "#ff7a4a", "#ffd27a"] },
  { name: "Emerald Beacon", stops: ["#04140c", "#0d6b38", "#7dff9a", "#f0c14a"] },
  { name: "Indigo Gold", stops: ["#080614", "#2a2478", "#8a7cff", "#ffd27a"] },
  { name: "Ice Magenta", stops: ["#0c0814", "#5a1f78", "#e08cff", "#7af0ff"] },
];

const ZOOM_MIN = 0.45, ZOOM_MAX = 3.6;
const MAX_N = 256;
const MAX_LAYERS = 9;
const TAU = Math.PI * 2;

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

function layerM(N, r) { return N >> r; }
function layerY(r, R) { return -1.92 + r * (3.72 / Math.max(R, 1)); }
function layerRadius(M, N) { return 0.52 + 1.70 * (M / N); }

function layerLiftScale(evals, apex, meanRe) {
  let m = 1e-6;
  for (let i = 0; i < evals.length; i++) {
    const z = evals[i];
    m = Math.max(m, apex ? Math.abs(z.re - meanRe) + 0.35 * cAbs(z) : Math.abs(z.re) + 0.25 * cAbs(z));
  }
  return (apex ? 0.34 : 0.46) / m;
}

function leafWorld(inst, r, j, meanRe) {
  const M = inst.layers[r].length;
  const N = inst.N;
  const R = inst.R;
  const z = inst.layers[r][j];
  const ang = (j / M) * TAU;
  const rad = layerRadius(M, N);
  const y0 = layerY(r, R);
  const mag = cAbs(z);
  const scale = layerLiftScale(inst.layers[r], r === R, meanRe);
  const lift = (r === R) ? scale * (z.re - meanRe) : scale * (0.78 * z.re + 0.22 * mag);
  return [rad * Math.cos(ang), y0 + lift, rad * Math.sin(ang)];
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
      const a = (s / sides) * TAU;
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

function buildRibbon(ringSegs, widthSegs) {
  const verts = [];
  const idx = [];
  for (let i = 0; i <= ringSegs; i++) {
    const u = i / ringSegs;
    for (let j = 0; j <= widthSegs; j++) {
      const v = j / widthSegs;
      verts.push(u, v, 0);
    }
  }
  const stride = widthSegs + 1;
  for (let i = 0; i < ringSegs; i++) {
    for (let j = 0; j < widthSegs; j++) {
      const a = i * stride + j;
      const b = a + stride;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return { pos: new Float32Array(verts), idx: new Uint16Array(idx) };
}

function buildBar() {
  const pos = new Float32Array([
    -1, 0, -1, 1, 0, -1, 1, 1, -1, -1, 1, -1,
    -1, 0, 1, 1, 0, 1, 1, 1, 1, -1, 1, 1,
  ]);
  const idx = new Uint16Array([
    0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6,
    0, 4, 5, 0, 5, 1, 3, 2, 6, 3, 6, 7,
    0, 3, 7, 0, 7, 4, 1, 5, 6, 1, 6, 2,
  ]);
  return { pos, idx };
}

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
  else col = mix(vec3(0.016, 0.020, 0.034), vec3(0.0, 0.0, 0.0), clamp(r * 0.78, 0.0, 1.0));
  fragColor = vec4(col, 1.0);
}`;

const VERT_RIBBON = `#version 300 es
layout(location=0) in vec3 aUV;
uniform mat4 uMVP;
uniform sampler2D uEval;
uniform sampler2D uDisc;
uniform float uM;
uniform float uLayer;
uniform float uRadius;
uniform float uY;
uniform float uApex;
uniform float uMeanRe;
uniform float uLift;
uniform float uMode;
uniform float uFocus;
out vec3 vNrm;
out vec3 vWorld;
out vec4 vEval;
out float vDisc;
out float vU;
vec4 fetchEval(int j) {
  return texelFetch(uEval, ivec2(j, int(uLayer + 0.5)), 0);
}
void main() {
  float u = aUV.x;
  float v = aUV.y;
  float fj = u * uM;
  int j0 = int(floor(fj)) % int(uM + 0.5);
  int j1 = (j0 + 1) % int(uM + 0.5);
  float t = fract(fj);
  vec4 e0 = fetchEval(j0);
  vec4 e1 = fetchEval(j1);
  vec4 ev = mix(e0, e1, t);
  float disc = mix(texelFetch(uDisc, ivec2(j0, int(uLayer + 0.5)), 0).r,
                   texelFetch(uDisc, ivec2(j1, int(uLayer + 0.5)), 0).r, t);
  float mag = length(ev.xy);
  float ang = u * 6.28318530718;
  float flare = 0.028 + 0.030 * mag;
  float discN = disc / (1.0 + disc);
  float apexDev = abs(ev.x - uMeanRe) * uLift;
  if (uApex > 0.5) flare = 0.048 + 0.070 * clamp(apexDev, 0.0, 1.0) + 0.050 * discN;
  float rad = uRadius + (v - 0.5) * flare * 2.0;
  float lift;
  if (uApex > 0.5) lift = uLift * (ev.x - uMeanRe) + 0.10 * discN * sin(ang * 7.0);
  else lift = uLift * (0.78 * ev.x + 0.22 * mag);
  if (uMode > 0.5 && uMode < 1.5) lift *= 0.72;
  vec3 world = vec3(rad * cos(ang), uY + lift, rad * sin(ang));
  float dLift = lift;
  vec3 nrm = normalize(vec3(cos(ang), 0.55 + 0.35 * dLift, sin(ang)));
  gl_Position = uMVP * vec4(world, 1.0);
  vNrm = nrm;
  vWorld = world;
  vEval = ev;
  vDisc = disc;
  vU = u;
}`;

const FRAG_RIBBON = `#version 300 es
precision highp float;
in vec3 vNrm;
in vec3 vWorld;
in vec4 vEval;
in float vDisc;
in float vU;
uniform float uMode;
uniform float uHeat;
uniform float uTime;
uniform float uFocus;
uniform float uLayer;
uniform float uAccept;
uniform vec3 uPal1;
uniform vec3 uPal2;
uniform vec3 uPal3;
out vec4 fragColor;
${GLSL_HEAT}
vec3 aces(vec3 x) {
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}
vec3 phaseWheel(float ph) {
  float h = fract(ph * 0.15915494309 + 0.5);
  vec3 k = vec3(0.0, 0.6666667, 0.3333333);
  vec3 p = abs(fract(h + k) * 6.0 - 3.0);
  return clamp(p - 1.0, 0.0, 1.0);
}
void main() {
  vec3 N = normalize(vNrm);
  vec3 L = normalize(vec3(0.34, 0.80, 0.48));
  float ndl = clamp(dot(N, L), 0.0, 1.0);
  float mag = length(vEval.xy);
  float ph = atan(vEval.y, vEval.x);
  vec3 col;
  if (uHeat > 0.5 || uMode > 1.5) {
    float d = clamp(vDisc / (1.0 + vDisc), 0.0, 1.0);
    col = mix(vec3(0.16, 0.22, 0.30), heatRamp(d), 0.42 + 0.58 * d);
  } else if (uMode > 0.5) {
    col = phaseWheel(ph);
    col *= 0.55 + 0.45 * clamp(mag * 0.55, 0.0, 1.0);
  } else {
    vec3 irid = mix(uPal2, uPal3, 0.35 + 0.45 * (0.5 + 0.5 * sin(ph)));
    irid = mix(irid, phaseWheel(ph), 0.28);
    col = irid * (0.48 + 0.70 * ndl);
    col += uPal3 * pow(1.0 - ndl, 1.8) * 0.42;
    float pulse = 0.5 + 0.5 * sin(uTime * 2.4 + vU * 18.0);
    col += irid * pulse * 0.16;
    col += irid * 0.22;
    col = aces(col * 1.28);
  }
  float focus = 1.0 - 0.55 * abs(uLayer - uFocus);
  col *= clamp(focus, 0.45, 1.0);
  if (uAccept < 0.5 && uMode < 0.5) col = mix(col, vec3(1.0, 0.28, 0.12), 0.10);
  fragColor = vec4(col, 1.0);
}`;

const VERT_NODE = `#version 300 es
layout(location=0) in vec3 aPos;
uniform mat4 uMVP;
uniform sampler2D uEval;
uniform sampler2D uDisc;
uniform float uM;
uniform float uLayer;
uniform float uRadius;
uniform float uY;
uniform float uApex;
uniform float uMeanRe;
uniform float uLift;
uniform float uMode;
out vec3 vNrm;
out vec3 vWorld;
out vec4 vEval;
out float vDisc;
out float vFraud;
void main() {
  int id = gl_InstanceID;
  vec4 ev = texelFetch(uEval, ivec2(id, int(uLayer + 0.5)), 0);
  vec4 ds = texelFetch(uDisc, ivec2(id, int(uLayer + 0.5)), 0);
  float mag = length(ev.xy);
  float ang = (float(id) / uM) * 6.28318530718;
  float lift;
  if (uApex > 0.5) lift = uLift * (ev.x - uMeanRe);
  else lift = uLift * (0.78 * ev.x + 0.22 * mag);
  vec3 c = vec3(uRadius * cos(ang), uY + lift, uRadius * sin(ang));
  float scale = 0.042 + 0.020 * clamp(mag * 0.35, 0.0, 1.0);
  if (ds.b > 0.5) scale += 0.018;
  if (ds.a > 0.5) scale += 0.012;
  vec3 world = c + aPos * scale;
  gl_Position = uMVP * vec4(world, 1.0);
  vNrm = aPos;
  vWorld = world;
  vEval = ev;
  vDisc = ds.r;
  vFraud = ds.b;
}`;

const FRAG_NODE = `#version 300 es
precision highp float;
in vec3 vNrm;
in vec3 vWorld;
in vec4 vEval;
in float vDisc;
in float vFraud;
uniform float uMode;
uniform float uHeat;
uniform float uTime;
uniform vec3 uPal1;
uniform vec3 uPal2;
uniform vec3 uPal3;
out vec4 fragColor;
${GLSL_HEAT}
vec3 phaseWheel(float ph) {
  float h = fract(ph * 0.15915494309 + 0.5);
  vec3 k = vec3(0.0, 0.6666667, 0.3333333);
  vec3 p = abs(fract(h + k) * 6.0 - 3.0);
  return clamp(p - 1.0, 0.0, 1.0);
}
void main() {
  vec3 N = normalize(vNrm);
  vec3 L = normalize(vec3(0.36, 0.78, 0.50));
  float ndl = clamp(dot(N, L), 0.0, 1.0);
  float mag = length(vEval.xy);
  float ph = atan(vEval.y, vEval.x);
  vec3 col;
  if (uHeat > 0.5 || uMode > 1.5) {
    float d = clamp(vDisc / (1.0 + vDisc), 0.0, 1.0);
    col = mix(vec3(0.18, 0.24, 0.32), heatRamp(d), 0.38 + 0.62 * d);
    col *= 0.62 + 0.38 * ndl;
  } else if (uMode > 0.5) {
    col = phaseWheel(ph);
    col *= 0.58 + 0.42 * ndl;
  } else {
    col = mix(uPal2, uPal3, 0.40 + 0.40 * (0.5 + 0.5 * sin(ph)));
    col = mix(col, phaseWheel(ph), 0.22);
    if (vFraud > 0.5) col = mix(col, vec3(1.0, 0.28, 0.10), 0.72);
    col *= 0.42 + 0.70 * ndl;
    col += uPal3 * pow(1.0 - ndl, 2.2) * 0.28;
    col += col * 0.16;
  }
  fragColor = vec4(col, 1.0);
}`;

const VERT_ARC = `#version 300 es
layout(location=0) in vec3 aTube;
uniform mat4 uMVP;
uniform sampler2D uArc;
uniform float uCount;
uniform float uTime;
uniform float uKind;
out float vT;
out float vPulse;
out float vHot;
out vec3 vNrm;
void main() {
  int id = gl_InstanceID;
  float u = (float(id) + 0.5) / max(uCount, 1.0);
  vec4 A = texture(uArc, vec2(u, 0.25));
  vec4 B = texture(uArc, vec2(u, 0.75));
  vec3 p0 = A.xyz;
  vec3 p1 = B.xyz;
  float hot = A.w;
  float t = aTube.x;
  vec3 mid = 0.5 * (p0 + p1);
  vec3 radial = normalize(vec3(mid.x, 0.0001, mid.z));
  float lift = (uKind > 0.5) ? 0.22 : 0.12;
  vec3 ctrl = mid + radial * lift + vec3(0.0, 0.10, 0.0);
  vec3 a = mix(p0, ctrl, t);
  vec3 b = mix(ctrl, p1, t);
  vec3 c = mix(a, b, t);
  vec3 tang = normalize(b - a + vec3(1e-4));
  vec3 n1 = normalize(cross(tang, vec3(0.0, 1.0, 0.0) + radial * 0.12));
  vec3 n2 = normalize(cross(tang, n1));
  float rad = (uKind > 0.5) ? 0.016 : 0.0095;
  vec3 world = c + (n1 * aTube.y + n2 * aTube.z) * rad;
  gl_Position = uMVP * vec4(world, 1.0);
  vT = t;
  float phase = fract(uTime * 0.55 + float(id) * 0.017);
  vPulse = exp(-16.0 * abs(t - phase));
  vHot = hot;
  vNrm = n1 * aTube.y + n2 * aTube.z;
}`;

const FRAG_ARC = `#version 300 es
precision highp float;
in float vT;
in float vPulse;
in float vHot;
in vec3 vNrm;
uniform float uMode;
uniform float uHeat;
uniform float uAccept;
uniform float uKind;
uniform vec3 uPal1;
uniform vec3 uPal2;
uniform vec3 uPal3;
out vec4 fragColor;
${GLSL_HEAT}
void main() {
  float ndl = 0.42 + 0.58 * clamp(dot(normalize(vNrm), normalize(vec3(0.3, 0.7, 0.5))), 0.0, 1.0);
  vec3 col;
  if (uHeat > 0.5 || uMode > 1.5) {
    col = heatRamp(clamp(vHot, 0.0, 1.0));
  } else if (uMode > 0.5) {
    col = mix(vec3(0.20, 0.42, 0.90), vec3(0.96, 0.52, 0.14), vHot);
  } else if (uKind > 0.5) {
    vec3 ok = mix(vec3(0.95, 0.82, 0.28), vec3(0.35, 0.95, 0.62), uAccept);
    vec3 bad = mix(vec3(1.0, 0.22, 0.10), vec3(1.0, 0.62, 0.12), 0.35);
    col = mix(bad, ok, uAccept);
    col += vec3(1.0, 0.92, 0.55) * vPulse * 0.55;
  } else {
    col = mix(uPal2, uPal3, 0.40 + 0.40 * vPulse);
    col *= 0.55 + 0.45 * ndl;
    col += uPal3 * vPulse * 0.70;
    col += uPal2 * 0.18;
  }
  float alpha = (uMode > 0.5) ? 0.90 : (0.28 + 0.42 * vPulse + 0.18 * uKind);
  fragColor = vec4(col, alpha);
}`;

const VERT_BAR = `#version 300 es
layout(location=0) in vec3 aPos;
uniform mat4 uMVP;
uniform float uY;
uniform float uH;
uniform float uX;
out vec3 vNrm;
void main() {
  vec3 world = vec3(uX + aPos.x * 0.018, uY + aPos.y * uH, aPos.z * 0.018);
  gl_Position = uMVP * vec4(world, 1.0);
  vNrm = normalize(aPos + vec3(0.0, 0.2, 0.0));
}`;

const FRAG_BAR = `#version 300 es
precision highp float;
in vec3 vNrm;
uniform float uRes;
uniform float uMode;
out vec4 fragColor;
void main() {
  float t = clamp(uRes / (1.0 + uRes), 0.0, 1.0);
  vec3 col = mix(vec3(0.18, 0.78, 0.62), vec3(0.98, 0.42, 0.12), t);
  if (uMode < 0.5) col *= 0.55;
  fragColor = vec4(col, 0.92);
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
  const MARKUP = `<canvas class="gl" aria-label="FRI Polynomial Folding 3D spectral cascade on the complex roots of unity. Drag to orbit, scroll to zoom, click a base leaf to corrupt it."></canvas>
<div class="viewer-bar">
  <button class="bar-btn back-btn" type="button" title="Back to the index (Esc)"><- index</button>
  <div class="bar-route"><span class="dim">fractals.desync.us</span><span class="sep">/</span><span class="route-slug">fri-polynomial-folding</span></div>
  <button class="bar-btn show-btn" id="showBtn" type="button" aria-controls="panel">[ controls ]</button>
</div>
${PANEL_HTML}
<div class="math-hud" id="mathHud" hidden>Complex roots-of-unity FRI demo, not a finite-field STARK protocol. Apex std is a deterministic constant check, not Merkle / Fiat-Shamir verification. Discrepancy is an oracle-reference teaching diagnostic; a real FRI verifier does not hold the honest polynomial.</div>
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
    fail("WebGL2 is required to render FRI Polynomial Folding.");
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

  let progRibbon, progNode, progArc, progBar, progBg;
  try {
    progRibbon = link(VERT_RIBBON, FRAG_RIBBON);
    progNode = link(VERT_NODE, FRAG_NODE);
    progArc = link(VERT_ARC, FRAG_ARC);
    progBar = link(VERT_BAR, FRAG_BAR);
    progBg = link(VERT_BLIT, FRAG_BG);
  } catch (e) {
    fail(String((e && e.message) || e));
    return { canvas, state, render() {}, setUIVisible() {}, unmount() { els.forEach((e) => e.remove()); } };
  }

  const ico = buildIcosphere(1);
  const tube = buildTube(6, 14);
  const ribbonHi = buildRibbon(384, 5);
  const ribbonLo = buildRibbon(160, 4);
  const barMesh = buildBar();

  function makeMesh(mesh, stride) {
    const vao = gl.createVertexArray();
    const buf = gl.createBuffer();
    const ibo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.pos, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, buf, ibo, count: mesh.idx.length };
  }
  const nodeMesh = makeMesh(ico, 12);
  const edgeMesh = makeMesh(tube, 12);
  const ribbonMeshHi = makeMesh(ribbonHi, 12);
  const ribbonMeshLo = makeMesh(ribbonLo, 12);
  const barGpu = makeMesh(barMesh, 12);
  const blitVao = gl.createVertexArray();

  function makeTex(w, h, data, filter) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter || gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter || gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, data);
    return tex;
  }

  let inst = null;
  let evalTex = null, discTex = null, arcTex = null, queryTex = null;
  let arcCount = 0, queryCount = 0;
  let fraudMask = null;
  let simTime = 0;
  let apexMeanRe = 0;
  let orbitYaw = 0;

  function destroyGpu() {
    const drop = (t) => { if (t) gl.deleteTexture(t); };
    drop(evalTex); drop(discTex); drop(arcTex); drop(queryTex);
    evalTex = discTex = arcTex = queryTex = null;
  }

  function fraudAmpLive() {
    return (Number(state.fraudAmp) || 0) > 0;
  }

  function serializeFraudMask() {
    if (!fraudMask) return "";
    const ids = [];
    for (let i = 0; i < fraudMask.length; i++) if (fraudMask[i]) ids.push(i);
    return ids.join(",");
  }

  function applyFraudList(list, N) {
    fraudMask = new Uint8Array(N);
    const raw = String(list || "");
    if (!raw) return;
    raw.split(",").forEach((part) => {
      const i = Number(part);
      if (Number.isInteger(i) && i >= 0 && i < N) fraudMask[i] = 1;
    });
  }

  function syncFraudState() {
    state.fraudList = serializeFraudMask();
    state.fraudOn = !!(fraudMask && currentFraudsRaw().length);
    if (state.fraudOn) {
      const ids = currentFraudsRaw();
      if (ids.indexOf(state.fraudIdx) < 0) state.fraudIdx = ids[0];
    }
  }

  function currentFraudsRaw() {
    const ids = [];
    if (!fraudMask) return ids;
    for (let i = 0; i < fraudMask.length; i++) if (fraudMask[i]) ids.push(i);
    return ids;
  }

  function currentFrauds() {
    const frauds = [];
    if (!fraudMask || !fraudAmpLive()) return frauds;
    for (let i = 0; i < fraudMask.length; i++) {
      if (fraudMask[i]) frauds.push({ index: i, amp: state.fraudAmp });
    }
    return frauds;
  }

  function uploadScene() {
    if (!inst) return;
    const evals = new Float32Array(MAX_N * MAX_LAYERS * 4);
    const discs = new Float32Array(MAX_N * MAX_LAYERS * 4);
    const queryHit = [];
    for (let r = 0; r <= inst.R; r++) queryHit.push(new Uint8Array(inst.layers[r].length));
    if (state.queriesOn) {
      for (let qi = 0; qi < inst.queries.length; qi++) {
        const path = queryPath(inst.queries[qi], inst.N, inst.R);
        for (let r = 0; r < path.length; r++) {
          const step = path[r];
          queryHit[r][step.queried] = 1;
          if (step.antipode >= 0) queryHit[r][step.antipode] = 1;
        }
      }
    }
    apexMeanRe = complexMean(inst.apex).re;
    for (let r = 0; r <= inst.R; r++) {
      const layer = inst.layers[r];
      const M = layer.length;
      for (let j = 0; j < M; j++) {
        const z = layer[j];
        const mag = cAbs(z);
        const ph = Math.atan2(z.im, z.re);
        const o = (r * MAX_N + j) * 4;
        evals[o] = z.re; evals[o + 1] = z.im; evals[o + 2] = mag; evals[o + 3] = ph;
        discs[o] = inst.disc[r][j];
        discs[o + 1] = inst.residuals[r];
        discs[o + 2] = (r === 0 && fraudAmpLive() && fraudMask && fraudMask[j]) ? 1 : 0;
        discs[o + 3] = queryHit[r][j];
      }
    }
    if (!evalTex) evalTex = makeTex(MAX_N, MAX_LAYERS, evals);
    else {
      gl.bindTexture(gl.TEXTURE_2D, evalTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MAX_N, MAX_LAYERS, gl.RGBA, gl.FLOAT, evals);
    }
    if (!discTex) discTex = makeTex(MAX_N, MAX_LAYERS, discs);
    else {
      gl.bindTexture(gl.TEXTURE_2D, discTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MAX_N, MAX_LAYERS, gl.RGBA, gl.FLOAT, discs);
    }

    const arcs = [];
    for (let r = 0; r < inst.R; r++) {
      const M = inst.layers[r].length;
      const half = M >> 1;
      for (let j = 0; j < half; j++) {
        const p0 = leafWorld(inst, r, j, apexMeanRe);
        const p1 = leafWorld(inst, r, j + half, apexMeanRe);
        const p2 = leafWorld(inst, r + 1, j, apexMeanRe);
        const hot = Math.max(inst.disc[r][j], inst.disc[r][j + half], inst.disc[r + 1][j]);
        arcs.push({ p0, p1: p2, hot });
        arcs.push({ p0: p1, p1: p2, hot });
      }
    }
    arcCount = arcs.length;
    const arcData = new Float32Array(Math.max(arcCount, 1) * 2 * 4);
    for (let i = 0; i < arcCount; i++) {
      arcData[i * 4] = arcs[i].p0[0];
      arcData[i * 4 + 1] = arcs[i].p0[1];
      arcData[i * 4 + 2] = arcs[i].p0[2];
      arcData[i * 4 + 3] = arcs[i].hot;
      const o = (Math.max(arcCount, 1) + i) * 4;
      arcData[o] = arcs[i].p1[0];
      arcData[o + 1] = arcs[i].p1[1];
      arcData[o + 2] = arcs[i].p1[2];
      arcData[o + 3] = arcs[i].hot;
    }
    if (arcTex) gl.deleteTexture(arcTex);
    arcTex = makeTex(Math.max(arcCount, 1), 2, arcData, gl.NEAREST);

    const qArcs = [];
    const accept = inst.status === "ACCEPT" ? 1 : 0;
    for (let qi = 0; qi < inst.queries.length; qi++) {
      const path = queryPath(inst.queries[qi], inst.N, inst.R);
      for (let r = 0; r < inst.R; r++) {
        const step = path[r];
        const child = path[r + 1];
        const a = leafWorld(inst, r, step.queried, apexMeanRe);
        const b = leafWorld(inst, r, step.antipode, apexMeanRe);
        const c = leafWorld(inst, r + 1, child.queried, apexMeanRe);
        const hot = accept ? 0.15 : 0.92;
        qArcs.push({ p0: a, p1: c, hot });
        qArcs.push({ p0: b, p1: c, hot });
      }
    }
    queryCount = qArcs.length;
    const qData = new Float32Array(Math.max(queryCount, 1) * 2 * 4);
    for (let i = 0; i < queryCount; i++) {
      qData[i * 4] = qArcs[i].p0[0];
      qData[i * 4 + 1] = qArcs[i].p0[1];
      qData[i * 4 + 2] = qArcs[i].p0[2];
      qData[i * 4 + 3] = qArcs[i].hot;
      const o = (Math.max(queryCount, 1) + i) * 4;
      qData[o] = qArcs[i].p1[0];
      qData[o + 1] = qArcs[i].p1[1];
      qData[o + 2] = qArcs[i].p1[2];
      qData[o + 3] = qArcs[i].hot;
    }
    if (queryTex) gl.deleteTexture(queryTex);
    queryTex = makeTex(Math.max(queryCount, 1), 2, qData, gl.NEAREST);
  }

  function rebuildScene() {
    const N = nFromIndex(state.nIdx);
    const B = bFromIndex(state.bIdx);
    const R = foldRounds(N, B);
    state.foldFocus = clamp(state.foldFocus | 0, 0, R);
    if (!fraudMask || fraudMask.length !== N) {
      if (state.fraudList) applyFraudList(state.fraudList, N);
      else fraudMask = new Uint8Array(N);
    }
    if (state.fraudOn && currentFraudsRaw().length === 0) {
      const idx = ((state.fraudIdx % N) + N) % N;
      fraudMask[idx] = 1;
    }
    syncFraudState();
    inst = buildInstance({
      N: N, B: B, seed: state.seed >>> 0, querySeed: state.querySeed >>> 0,
      alphaPhase: state.alphaPhase, highDegree: !!state.highDegree,
      frauds: currentFrauds(), queryCount: QUERY_COUNT,
    });
    destroyGpu();
    uploadScene();
  }

  function applyPreset(idx) {
    const p = VIEW_PRESETS[idx] || VIEW_PRESETS[0];
    state.view = idx;
    state.nIdx = p.nIdx;
    state.bIdx = p.bIdx;
    state.highDegree = p.highDegree;
    state.fraudOn = p.fraudOn;
    state.cam = p.cam;
    state.foldFocus = p.foldFocus;
    state.yawOff = 0; state.pitchOff = 0; state.zoom = 1;
    const N = nFromIndex(state.nIdx);
    fraudMask = new Uint8Array(N);
    if (state.fraudOn) fraudMask[state.fraudIdx % N] = 1;
    syncFraudState();
    rebuildScene();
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
    const yaw = preset.yaw + state.yawOff + orbitYaw;
    const pitch = clamp(preset.pitch + state.pitchOff, -1.25, 1.25);
    const dist = preset.dist / Math.max(state.zoom, 0.2);
    const eye = [
      dist * Math.cos(pitch) * Math.sin(yaw),
      dist * Math.sin(pitch) + 0.15,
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
    if (!inst) return;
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
    const view = mat4LookAt(cam.eye, [0, 0.05, 0], [0, 1, 0]);
    lastMvp = mat4Mul(proj, view);
    const pal = paletteRgb().stops.map(hexToRgb);
    const heat = (heatOn || visMode === 2) ? 1 : 0;
    const accept = inst.status === "ACCEPT" ? 1 : 0;
    const ribbon = (state.qual === 1) ? ribbonMeshLo : ribbonMeshHi;

    for (let r = 0; r <= inst.R; r++) {
      const M = inst.layers[r].length;
      const y = layerY(r, inst.R);
      const rad = layerRadius(M, inst.N);
      const apex = r === inst.R ? 1 : 0;
      const lift = layerLiftScale(inst.layers[r], r === inst.R, apexMeanRe);
      gl.useProgram(progRibbon);
      gl.uniformMatrix4fv(gl.getUniformLocation(progRibbon, "uMVP"), false, lastMvp);
      bindTex(progRibbon, "uEval", 0, evalTex);
      bindTex(progRibbon, "uDisc", 1, discTex);
      gl.uniform1f(gl.getUniformLocation(progRibbon, "uM"), M);
      gl.uniform1f(gl.getUniformLocation(progRibbon, "uLayer"), r);
      gl.uniform1f(gl.getUniformLocation(progRibbon, "uRadius"), rad);
      gl.uniform1f(gl.getUniformLocation(progRibbon, "uY"), y);
      gl.uniform1f(gl.getUniformLocation(progRibbon, "uApex"), apex);
      gl.uniform1f(gl.getUniformLocation(progRibbon, "uMeanRe"), apexMeanRe);
      gl.uniform1f(gl.getUniformLocation(progRibbon, "uLift"), lift);
      gl.uniform1f(gl.getUniformLocation(progRibbon, "uMode"), visMode);
      gl.uniform1f(gl.getUniformLocation(progRibbon, "uFocus"), state.foldFocus);
      gl.uniform1f(gl.getUniformLocation(progRibbon, "uHeat"), heat);
      gl.uniform1f(gl.getUniformLocation(progRibbon, "uTime"), simTime);
      gl.uniform1f(gl.getUniformLocation(progRibbon, "uAccept"), accept);
      gl.uniform3fv(gl.getUniformLocation(progRibbon, "uPal1"), pal[1]);
      gl.uniform3fv(gl.getUniformLocation(progRibbon, "uPal2"), pal[2]);
      gl.uniform3fv(gl.getUniformLocation(progRibbon, "uPal3"), pal[3]);
      gl.bindVertexArray(ribbon.vao);
      gl.drawElements(gl.TRIANGLES, ribbon.count, gl.UNSIGNED_SHORT, 0);

      gl.useProgram(progNode);
      gl.uniformMatrix4fv(gl.getUniformLocation(progNode, "uMVP"), false, lastMvp);
      bindTex(progNode, "uEval", 0, evalTex);
      bindTex(progNode, "uDisc", 1, discTex);
      gl.uniform1f(gl.getUniformLocation(progNode, "uM"), M);
      gl.uniform1f(gl.getUniformLocation(progNode, "uLayer"), r);
      gl.uniform1f(gl.getUniformLocation(progNode, "uRadius"), rad);
      gl.uniform1f(gl.getUniformLocation(progNode, "uY"), y);
      gl.uniform1f(gl.getUniformLocation(progNode, "uApex"), apex);
      gl.uniform1f(gl.getUniformLocation(progNode, "uMeanRe"), apexMeanRe);
      gl.uniform1f(gl.getUniformLocation(progNode, "uLift"), lift);
      gl.uniform1f(gl.getUniformLocation(progNode, "uMode"), visMode);
      gl.uniform1f(gl.getUniformLocation(progNode, "uHeat"), heat);
      gl.uniform1f(gl.getUniformLocation(progNode, "uTime"), simTime);
      gl.uniform3fv(gl.getUniformLocation(progNode, "uPal1"), pal[1]);
      gl.uniform3fv(gl.getUniformLocation(progNode, "uPal2"), pal[2]);
      gl.uniform3fv(gl.getUniformLocation(progNode, "uPal3"), pal[3]);
      gl.bindVertexArray(nodeMesh.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, nodeMesh.count, gl.UNSIGNED_SHORT, 0, M);

      if (visMode === 1) {
        gl.useProgram(progBar);
        gl.uniformMatrix4fv(gl.getUniformLocation(progBar, "uMVP"), false, lastMvp);
        gl.uniform1f(gl.getUniformLocation(progBar, "uY"), y);
        gl.uniform1f(gl.getUniformLocation(progBar, "uH"), 0.04 + 0.42 * (inst.residuals[r] / (1.0 + inst.residuals[r])));
        gl.uniform1f(gl.getUniformLocation(progBar, "uX"), rad + 0.22);
        gl.uniform1f(gl.getUniformLocation(progBar, "uRes"), inst.residuals[r]);
        gl.uniform1f(gl.getUniformLocation(progBar, "uMode"), visMode);
        gl.bindVertexArray(barGpu.vao);
        gl.drawElements(gl.TRIANGLES, barGpu.count, gl.UNSIGNED_SHORT, 0);
      }
    }

    function drawArcs(tex, count, kind) {
      if (!tex || count < 1) return;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.useProgram(progArc);
      gl.uniformMatrix4fv(gl.getUniformLocation(progArc, "uMVP"), false, lastMvp);
      bindTex(progArc, "uArc", 0, tex);
      gl.uniform1f(gl.getUniformLocation(progArc, "uCount"), count);
      gl.uniform1f(gl.getUniformLocation(progArc, "uTime"), simTime);
      gl.uniform1f(gl.getUniformLocation(progArc, "uKind"), kind);
      gl.uniform1f(gl.getUniformLocation(progArc, "uMode"), visMode);
      gl.uniform1f(gl.getUniformLocation(progArc, "uHeat"), heat);
      gl.uniform1f(gl.getUniformLocation(progArc, "uAccept"), accept);
      gl.uniform3fv(gl.getUniformLocation(progArc, "uPal1"), pal[1]);
      gl.uniform3fv(gl.getUniformLocation(progArc, "uPal2"), pal[2]);
      gl.uniform3fv(gl.getUniformLocation(progArc, "uPal3"), pal[3]);
      gl.bindVertexArray(edgeMesh.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, edgeMesh.count, gl.UNSIGNED_SHORT, 0, count);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    if (state.butterflies) drawArcs(arcTex, arcCount, 0);
    if (state.queriesOn) drawArcs(queryTex, queryCount, 1);

    gl.bindVertexArray(null);
    if (chrome) chrome.paintTelemetry();
  }

  let lastT = 0;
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
    if (state.anim) orbitYaw += dt * 0.11;
    render();
  }

  function pickBase(clientX, clientY) {
    if (!inst) return -1;
    const rect = canvas.getBoundingClientRect();
    const x = (clientX - rect.left) * (canvas.width / Math.max(rect.width, 1));
    const y = (clientY - rect.top) * (canvas.height / Math.max(rect.height, 1));
    let best = -1;
    let bestD = 22 * (canvas.width / Math.max(rect.width, 1));
    const N = inst.N;
    for (let j = 0; j < N; j++) {
      const pr = projectPoint(lastMvp, leafWorld(inst, 0, j, apexMeanRe), canvas.width, canvas.height);
      if (!pr) continue;
      const d = Math.hypot(pr.x - x, pr.y - y);
      if (d < bestD) { bestD = d; best = j; }
    }
    return best;
  }

  function setFraudLeaf(j, onFlag) {
    if (!inst) return;
    const N = inst.N;
    const i = ((j % N) + N) % N;
    if (!fraudMask || fraudMask.length !== N) fraudMask = new Uint8Array(N);
    fraudMask[i] = onFlag ? 1 : 0;
    if (onFlag) state.fraudIdx = i;
    syncFraudState();
    if (!state.fraudOn) state.fraudIdx = i;
    if (state.fraudOn) state.highDegree = false;
    rebuildScene();
    syncUI();
  }

  function injectFraud() {
    const N = nFromIndex(state.nIdx);
    if (!fraudMask || fraudMask.length !== N) fraudMask = new Uint8Array(N);
    const i = ((state.fraudIdx % N) + N) % N;
    fraudMask[i] = fraudMask[i] ? 0 : 1;
    syncFraudState();
    state.highDegree = false;
    rebuildScene();
    syncUI();
  }

  function clearFraud() {
    const N = nFromIndex(state.nIdx);
    fraudMask = new Uint8Array(N);
    state.fraudOn = false;
    state.fraudList = "";
    state.highDegree = false;
    rebuildScene();
    syncUI();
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
    if (pointers.size === 2) lastPinch = pinchInfo();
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
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinch = null;
    if (pointers.size === 0) {
      canvas.classList.remove("dragging");
      drs.markSettle();
      if (!wasDrag && downPos) {
        const id = pickBase(e.clientX, e.clientY);
        if (id >= 0) {
          const onNow = !(fraudMask && fraudMask[id]);
          setFraudLeaf(id, onNow);
          toast((onNow ? "Corrupted" : "Restored") + " leaf " + id);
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
      { key: "view", hash: "v", type: "int", min: 0, max: VIEW_PRESETS.length - 1 },
      { key: "nIdx", hash: "n", type: "int", min: 0, max: DOMAIN_SIZES.length - 1 },
      { key: "bIdx", hash: "b", type: "int", min: 0, max: BLOWUPS.length - 1 },
      { key: "alphaPhase", hash: "a", digits: 3, min: 0, max: TAU },
      { key: "fraudAmp", hash: "fa", digits: 2, min: 0, max: 2 },
      { key: "foldFocus", hash: "ff", type: "int", min: 0, max: 7 },
      { key: "seed", hash: "sd", type: "int", min: 1, max: 0xffffffff },
      { key: "querySeed", hash: "qs", type: "int", min: 1, max: 0xffffffff },
      { key: "zoom", hash: "z", digits: 3, min: ZOOM_MIN, max: ZOOM_MAX },
      { key: "yawOff", hash: "yaw", digits: 3, min: -12, max: 12 },
      { key: "pitchOff", hash: "pit", digits: 3, min: -1.15, max: 1.15 },
      { key: "cam", hash: "cam", type: "int", min: 0, max: CAMERA_PRESETS.length - 1 },
      { key: "butterflies", hash: "bf", type: "bool" },
      { key: "queriesOn", hash: "qb", type: "bool" },
      { key: "pal", hash: "pal", type: "int", min: 0, max: PALETTES.length - 1 },
      { key: "qual", hash: "q", type: "int", min: 0, max: 2 },
      { key: "anim", hash: "anim", type: "bool" },
      { key: "fraudOn", hash: "fr", type: "bool" },
      { key: "fraudIdx", hash: "fi", type: "int", min: 0, max: 255 },
      { key: "fraudList", hash: "fm", type: "str" },
      { key: "highDegree", hash: "hd", type: "bool" },
    ],
  });
  state = hashState.watch(state);
  function decodeHash() { hashState.decode(); }
  hashState.listen(() => {
    decodeHash();
    const N = nFromIndex(state.nIdx);
    if (state.fraudList) applyFraudList(state.fraudList, N);
    else {
      fraudMask = new Uint8Array(N);
      if (state.fraudOn) fraudMask[state.fraudIdx % N] = 1;
    }
    syncFraudState();
    rebuildScene();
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
      if (k === "n") { newPoly(); toast("New polynomial"); syncUI(); }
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
    fraudMask = new Uint8Array(nFromIndex(state.nIdx));
    syncFraudState();
    rebuildScene();
    syncUI();
  }
  function newPoly() {
    state.seed = ((Math.random() * 0xffffffff) >>> 0) || 1;
    rebuildScene();
  }
  function newQueries() {
    state.querySeed = ((Math.random() * 0xffffffff) >>> 0) || 1;
    rebuildScene();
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
    setR("alphaPhase", state.alphaPhase, state.alphaPhase.toFixed(2));
    setR("fraudAmp", state.fraudAmp, state.fraudAmp.toFixed(2));
    const R = inst ? inst.R : 5;
    const ff = host.querySelector('[data-range="foldFocus"]');
    if (ff) ff.max = String(R);
    setR("foldFocus", state.foldFocus, String(state.foldFocus | 0));
    const mark = (sel, onFn) => {
      host.querySelectorAll(sel).forEach((b) => {
        const pressed = !!onFn(b);
        b.setAttribute("aria-pressed", pressed ? "true" : "false");
        b.classList.toggle("active", pressed);
      });
    };
    mark("#viewSeg button", (b) => Number(b.dataset.view) === state.view);
    mark("#nSeg button", (b) => Number(b.dataset.n) === state.nIdx);
    mark("#bSeg button", (b) => Number(b.dataset.b) === state.bIdx);
    mark("#qualSeg button", (b) => Number(b.dataset.qual) === state.qual);
    mark("#palPresets button", (b) => Number(b.dataset.pal) === state.pal);
    mark("#modeViewSeg button", (b) => Number(b.dataset.vismode) === visMode);
    const mathHud = $("mathHud");
    if (mathHud) mathHud.hidden = visMode !== 1;
    const at = $("arcToggle"); if (at) at.checked = !!state.butterflies;
    const qt = $("queryToggle"); if (qt) qt.checked = !!state.queriesOn;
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
      const N = nFromIndex(state.nIdx);
      if (state.fraudList) applyFraudList(state.fraudList, N);
      else {
        fraudMask = new Uint8Array(N);
        if (state.fraudOn) fraudMask[state.fraudIdx % N] = 1;
      }
      syncFraudState();
      rebuildScene();
      syncUI();
    }));
    host.querySelectorAll("#bSeg button").forEach((b) => on(b, "click", () => {
      state.bIdx = Number(b.dataset.b);
      rebuildScene();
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
    bindRange("alphaPhase", (v) => { state.alphaPhase = v; rebuildScene(); });
    bindRange("fraudAmp", (v) => { state.fraudAmp = v; rebuildScene(); });
    bindRange("foldFocus", (v) => { state.foldFocus = Math.round(v); });
    on($("arcToggle"), "change", () => { state.butterflies = $("arcToggle").checked; uploadScene(); syncUI(); });
    on($("queryToggle"), "change", () => { state.queriesOn = $("queryToggle").checked; uploadScene(); syncUI(); });
    on($("fraudBtn"), "click", () => { injectFraud(); toast(state.fraudOn ? "Injected single-leaf evaluation corruption" : "Corruption toggled off"); });
    on($("clearBtn"), "click", () => { clearFraud(); toast("Honest codeword restored"); });
    on($("polyBtn"), "click", () => { newPoly(); toast("New polynomial"); syncUI(); });
    on($("queryBtn"), "click", () => { newQueries(); toast("New queries"); syncUI(); });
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
  on(window, "resize", () => { resize(); render(); });

  async function saveHiRes() {
    toast("Exporting 2x PNG");
    try {
      keepSize = true;
      const info = await exportHiResPNG({
        canvas, slug: "fri-polynomial-folding", filename: stampName("fri-polynomial-folding"),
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
    getTelemetry: () => telemetry(inst, visMode, heatOn),
  });
  chrome.setTelemetry(true);

  window.friPolynomialFolding = {
    state,
    render,
    rebuildScene,
    injectFraud,
    clearFraud,
    setFraudLeaf,
    pickBase,
    newPoly,
    newQueries,
    applyPreset,
    telemetry: () => telemetry(inst, visMode, heatOn),
    csv: () => friCsv(inst),
    glError: () => gl.getError(),
    setKeepSize: (v) => { keepSize = !!v; },
    visMode: () => visMode,
    setMode: (m) => { if (chrome) chrome.setMode(m); },
    instance: () => inst,
  };

  decodeHash();
  {
    const N0 = nFromIndex(state.nIdx);
    if (state.fraudList) applyFraudList(state.fraudList, N0);
    else {
      fraudMask = new Uint8Array(N0);
      if (state.fraudOn) fraudMask[state.fraudIdx % N0] = 1;
    }
    syncFraudState();
  }
  bindUI();
  rebuildScene();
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
        gl.deleteProgram(progRibbon); gl.deleteProgram(progNode);
        gl.deleteProgram(progArc); gl.deleteProgram(progBar); gl.deleteProgram(progBg);
        const dropMesh = (m) => {
          if (!m) return;
          if (m.buf) gl.deleteBuffer(m.buf);
          if (m.ibo) gl.deleteBuffer(m.ibo);
          if (m.vao) gl.deleteVertexArray(m.vao);
        };
        dropMesh(nodeMesh); dropMesh(edgeMesh);
        dropMesh(ribbonMeshHi); dropMesh(ribbonMeshLo); dropMesh(barGpu);
        gl.deleteVertexArray(blitVao);
        if (gl && !gl.isContextLost()) {
          const lose = gl.getExtension("WEBGL_lose_context");
          if (lose) lose.loseContext();
        }
        if (canvas) { canvas.width = 0; canvas.height = 0; }
      } catch (_) {}
      els.forEach((e) => e.remove());
      host.classList.remove("ui-hidden");
      if (window.friPolynomialFolding && window.friPolynomialFolding.state === state) delete window.friPolynomialFolding;
    },
  };
}
