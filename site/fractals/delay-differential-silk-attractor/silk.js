/* Delay-Differential Silk Attractor (08) - WebGL2 GPU point-splat of chaotic delay flows.
 * Mackey-Glass and sine-delay flows are integrated on the CPU and embedded with
 * delay coordinates (x(t), x(t-tau), x(t-2*tau)). Ikeda uses (x, y, x(t-tau));
 * GPU work is rendering of the history buffer, not trajectory integration.
 * RK4 staging uses one interpolated delay sample per step from the circular history, so this
 * is not a claim of 4th-order DDE convergence across continuous delays.
 * Chua uses native (x, y, z). Trajectories are splatted into a progressive additive HDR buffer.
 * Log-density AgX tone mapping, velocity / curvature spectral coloring, MATH false-color,
 * and a DEBUG density heatmap complete the viewer.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { PANEL_HTML } from "./panel.js?v=80";
import { createHashState } from "../hash-state.js?v=80";
import {
  createDrs, bindSliderScale, createGpuLoop, bindGpuWake, gpuIdleReady, createCameraInertia, bindCanvasInertia, noteGpuDraw, nativeDpr, applyCanvasSize, bindStandardHotkeys,
  exportHiResPNG, stampName, toggleFullscreen, injectModePanel, mountChrome,
  updateHint, GLSL_HEAT, GLSL_AGX, halton2,
} from "../engine.js?v=80";

export const ATTRACTOR_PRESETS = [
  { name: "Mackey-Glass Silk",       kind: 0, tau: 1.85, gain: 1.00, damp: 1.00, yaw: 0.42, pitch: 0.28, dist: 3.35 },
  { name: "Ikeda Ribbon",            kind: 1, tau: 1.15, gain: 1.00, damp: 0.88, yaw: -0.28, pitch: 0.36, dist: 3.05 },
  { name: "Sine-Delay Vortex",       kind: 2, tau: 2.20, gain: 1.18, damp: 0.74, yaw: 0.55, pitch: 0.34, dist: 3.45 },
  { name: "Double-Scroll Filaments", kind: 3, tau: 1.55, gain: 1.10, damp: 0.92, yaw: 0.42, pitch: 1.08, dist: 3.50 },
];

export const DEFAULTS = Object.freeze({
  view: 0, zoom: 1.0, yawOff: 0.0, pitchOff: 0.0,
  anim: true, speed: 0.85,
  tau: 1.85, gain: 1.00, damp: 1.00,
  density: 0.82, splat: 2.55, exposure: 1.22,
  pal: 0, qual: 0,
});

const PALETTES = [
  { name: "Silk Phosphor", stops: ["#04140c", "#0d6b38", "#7dff9a", "#d8ffe8"] },
  { name: "Copper Ribbon", stops: ["#140806", "#7a3414", "#ffb15a", "#ffe2b0"] },
  { name: "Ice Filament",  stops: ["#061018", "#2a5f96", "#b9e7ff", "#f2fbff"] },
  { name: "Ultraviolet",   stops: ["#10061c", "#5a1f96", "#e08cff", "#7af0ff"] },
  { name: "Ember Trace",   stops: ["#160606", "#8a1c12", "#ff6a3a", "#ffd27a"] },
];

const VERT_BLIT = "#version 300 es\n" +
  "void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }";

const VERT_SPLAT = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aAttr;
uniform mat4 uMVP;
uniform float uSplat;
uniform vec2 uResolution;
uniform vec2 uJitter;
out vec4 vAttr;
void main() {
  vec4 clip = uMVP * vec4(aPos, 1.0);
  clip.xy += uJitter * clip.w * 2.0 / max(uResolution, vec2(1.0));
  gl_Position = clip;
  float dist = max(clip.w, 0.18);
  gl_PointSize = clamp(uSplat * (uResolution.y / 900.0) * (2.15 / dist), 1.0, 28.0);
  vAttr = aAttr;
}`;

const FRAG_SPLAT = `#version 300 es
precision highp float;
in vec4 vAttr;
uniform int uIsFloat;
out vec4 fragColor;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float w = exp(-r2 * 3.15) * (1.0 - r2);
  float age = clamp(vAttr.w, 0.0, 1.0);
  w *= mix(0.28, 1.0, age);
  if (uIsFloat == 0) w *= 0.045;
  fragColor = vec4(w, w * vAttr.x, w * vAttr.y, w * vAttr.z);
}`;

const VERT_CAPSULE = `#version 300 es
layout(location=0) in vec3 aP0;
layout(location=1) in vec3 aP1;
layout(location=2) in vec4 aAttr;
uniform mat4 uMVP;
uniform float uSplat;
uniform vec2 uResolution;
uniform vec2 uJitter;
out vec4 vAttr;
out vec2 vLocal;
out float vHalfW;
out float vLen;
void main() {
  int vid = gl_VertexID;
  float along = ((vid == 1) || (vid == 4) || (vid == 5)) ? 1.0 : 0.0;
  float side  = ((vid == 2) || (vid == 3) || (vid == 5)) ? 1.0 : -1.0;
  vec4 c0 = uMVP * vec4(aP0, 1.0);
  vec4 c1 = uMVP * vec4(aP1, 1.0);
  c0.xy += uJitter * c0.w * 2.0 / max(uResolution, vec2(1.0));
  c1.xy += uJitter * c1.w * 2.0 / max(uResolution, vec2(1.0));
  float w0 = max(c0.w, 0.08);
  float w1 = max(c1.w, 0.08);
  vec2 n0 = c0.xy / w0;
  vec2 n1 = c1.xy / w1;
  vec2 dir = n1 - n0;
  float lenN = length(dir);
  vec2 tang = (lenN > 1e-5) ? (dir / lenN) : vec2(1.0, 0.0);
  vec2 nrm = vec2(-tang.y, tang.x);
  float dist = mix(w0, w1, along);
  float px = clamp(uSplat * (uResolution.y / 900.0) * (2.15 / max(dist, 0.18)), 1.0, 22.0);
  vec2 rad = vec2(px / max(uResolution.x, 1.0), px / max(uResolution.y, 1.0)) * 2.0;
  float radN = length(rad);
  vec2 ndc = mix(n0, n1, along);
  ndc += tang * ((along * 2.0 - 1.0) * radN);
  ndc += nrm * (side * radN);
  float w = mix(c0.w, c1.w, along);
  float z = mix(c0.z / w0, c1.z / w1, along) * w;
  gl_Position = vec4(ndc * w, z, w);
  vAttr = aAttr;
  vLocal = vec2(along, side);
  vHalfW = px;
  vLen = length((n1 - n0) * 0.5 * uResolution);
}`;

const FRAG_CAPSULE = `#version 300 es
precision highp float;
in vec4 vAttr;
in vec2 vLocal;
in float vHalfW;
in float vLen;
uniform int uIsFloat;
out vec4 fragColor;
void main() {
  float x = mix(-vHalfW, vLen + vHalfW, vLocal.x);
  float y = vLocal.y * vHalfW;
  float cx = clamp(x, 0.0, max(vLen, 0.0));
  float d = length(vec2(x - cx, y));
  if (d > vHalfW) discard;
  float r = d / max(vHalfW, 0.001);
  float w = exp(-r * r * 3.15) * (1.0 - r);
  float age = clamp(vAttr.w, 0.0, 1.0);
  w *= mix(0.28, 1.0, age);
  if (uIsFloat == 0) w *= 0.045;
  fragColor = vec4(w, w * vAttr.x, w * vAttr.y, w * vAttr.z);
}`;

const FRAG_FADE = `#version 300 es
precision highp float;
uniform sampler2D uPrev;
uniform vec2 uResolution;
uniform float uDecay;
out vec4 fragColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  fragColor = texture(uPrev, uv) * uDecay;
}`;

const FRAG_TONE = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uResolution;
uniform float uExposure;
uniform int uPal;
uniform int uMode;
uniform int uHeat;
uniform int uIsFloat;
out vec4 fragColor;
${GLSL_HEAT}
${GLSL_AGX}

vec3 palColor(int id, float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 a, b, c, d;
  if (id == 1) {
    a = vec3(0.08, 0.03, 0.02); b = vec3(0.48, 0.20, 0.08);
    c = vec3(1.00, 0.69, 0.35); d = vec3(1.00, 0.89, 0.69);
  } else if (id == 2) {
    a = vec3(0.02, 0.06, 0.10); b = vec3(0.16, 0.37, 0.59);
    c = vec3(0.73, 0.91, 1.00); d = vec3(0.95, 0.98, 1.00);
  } else if (id == 3) {
    a = vec3(0.06, 0.02, 0.11); b = vec3(0.35, 0.12, 0.59);
    c = vec3(0.88, 0.55, 1.00); d = vec3(0.48, 0.94, 1.00);
  } else if (id == 4) {
    a = vec3(0.09, 0.02, 0.02); b = vec3(0.54, 0.11, 0.07);
    c = vec3(1.00, 0.42, 0.23); d = vec3(1.00, 0.82, 0.48);
  } else {
    a = vec3(0.02, 0.08, 0.05); b = vec3(0.05, 0.42, 0.22);
    c = vec3(0.49, 1.00, 0.60); d = vec3(0.85, 1.00, 0.91);
  }
  if (t < 0.33) return mix(a, b, t / 0.33);
  if (t < 0.66) return mix(b, c, (t - 0.33) / 0.33);
  return mix(c, d, (t - 0.66) / 0.34);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec4 acc = texture(uTex, uv);
  float dens = max(acc.r, 0.0);
  float inv = 1.0 / max(dens, 1e-5);
  float vel = clamp(acc.g * inv, 0.0, 1.0);
  float curv = clamp(acc.b * inv, 0.0, 1.0);
  float phase = clamp(acc.a * inv, 0.0, 1.0);
  float scale = (uIsFloat == 1) ? 1.0 : 18.0;
  float ld = log(1.0 + dens * scale * uExposure);

  if (uHeat == 1 || uMode == 2) {
    float t = clamp(ld / 3.4, 0.0, 1.0);
    fragColor = vec4(heatRamp(t), 1.0);
    return;
  }

  if (uMode == 1) {
    vec3 mathCol = mix(vec3(0.04, 0.08, 0.34), vec3(0.18, 0.92, 1.00), vel);
    mathCol = mix(mathCol, vec3(1.00, 0.32, 0.10), curv);
    mathCol += vec3(0.95, 0.86, 0.18) * phase * 0.55;
    mathCol *= clamp(ld * 0.62, 0.0, 1.35);
    fragColor = vec4(clamp(mathCol, 0.0, 1.0), 1.0);
    return;
  }

  float hue = clamp(0.12 + 0.58 * vel + 0.30 * curv, 0.0, 1.0);
  vec3 silk = palColor(uPal, hue);
  silk = mix(silk, palColor(uPal, phase), 0.18);
  vec3 hdr = silk * ld * 1.08 + silk * dens * scale * 0.020;
  vec3 col = agxTone(hdr);
  vec2 q = uv - 0.5;
  col *= clamp(1.10 - 0.58 * dot(q, q), 0.52, 1.0);
  fragColor = vec4(col, 1.0);
}`;

function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }

function axisLabelsForKind(kind) {
  if (kind === 1) return ["x", "y", "x-tau"];
  if (kind === 3) return ["x", "y", "z"];
  return ["x(t)", "x(t-tau)", "x(t-2tau)"];
}

function projectPoint(mvp, p, w, h) {
  const x = mvp[0] * p[0] + mvp[4] * p[1] + mvp[8] * p[2] + mvp[12];
  const y = mvp[1] * p[0] + mvp[5] * p[1] + mvp[9] * p[2] + mvp[13];
  const ww = mvp[3] * p[0] + mvp[7] * p[1] + mvp[11] * p[2] + mvp[15];
  if (!(ww > 0.06)) return null;
  const ndcX = x / ww;
  const ndcY = y / ww;
  return {
    x: (ndcX * 0.5 + 0.5) * w,
    y: (1.0 - (ndcY * 0.5 + 0.5)) * h,
  };
}

function mat4Identity() {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

function mat4Mul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] =
        a[0 * 4 + r] * b[c * 4 + 0] +
        a[1 * 4 + r] * b[c * 4 + 1] +
        a[2 * 4 + r] * b[c * 4 + 2] +
        a[3 * 4 + r] * b[c * 4 + 3];
    }
  }
  return o;
}

function mat4Perspective(fovy, aspect, near, far) {
  const f = 1.0 / Math.tan(fovy * 0.5);
  const nf = 1.0 / (near - far);
  return [
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ];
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
  return [
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
    1,
  ];
}

// Discrete curvature of the circle through three points A, B, C:
// 2 * ||(B - A) x (C - A)|| / (||B - A|| * ||C - B|| * ||C - A||).
// Collinear distinct points give 0. A repeated point is unavailable and returns 0.
export function discreteCurvature(a, b, c) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const cb = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
  const ca = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const cross = [
    ab[1] * ca[2] - ab[2] * ca[1],
    ab[2] * ca[0] - ab[0] * ca[2],
    ab[0] * ca[1] - ab[1] * ca[0],
  ];
  const denom = Math.hypot(...ab) * Math.hypot(...cb) * Math.hypot(...ca);
  if (!(denom > 0)) return 0;
  return 2 * Math.hypot(...cross) / denom;
}

function physTau(kind, tau) {
  if (kind === 0) return 9.0 + tau * 6.4;
  if (kind === 1) return 6.0 + tau * 5.0;
  if (kind === 2) return 7.5 + tau * 5.6;
  return 8.0 + tau * 5.2;
}

function chuaBeta(u) { return 24.0 + 3.4 * u; }

export function createSim(kind) {
  // Tighter ODE integration tolerance: Float64 history buffer, continuous
  // fractional delay interpolation, and 2x finer RK4 substeps.
  // Chua uses two lags in its color proxy, up to 2*(8+5.2*3.2)/.006.
  const histMax = kind === 3 ? 8224 : 8192;
  const strands = [];
  let dt = 0.04;
  let substeps = 2;
  let delayExact = 48.0;
  let delaySteps = 48;


  function makeStrand(seed) {
    const hx = new Float64Array(histMax);
    const hy = new Float64Array(histMax);
    let x = 0.85 + 0.08 * Math.sin(seed * 1.7);
    let y = 0.12 * Math.cos(seed * 2.3);
    let z = 0.0;
    if (kind === 1) { x = 0.1 + 0.04 * seed; y = 0.05 * seed; }
    if (kind === 2) { x = 0.35 + 0.05 * seed; y = 0.0; }
    if (kind === 3) { x = 0.12 + 0.03 * seed; y = 0.02 * seed; z = 0.04 * seed; }
    for (let i = 0; i < histMax; i++) { hx[i] = x; hy[i] = y; }
    return { hx, hy, x, y, z, i: 0, phaseStep: 0, seed, prevA: null, prevB: null };
  }

  function sampleHist(s, delay) {
    const d = Math.max(0, Math.min(histMax - 4, delay));
    const i0 = Math.floor(d);
    const frac = d - i0;
    const idx0 = (s.i - i0 + histMax * 4) % histMax;
    const idx1 = (s.i - i0 - 1 + histMax * 4) % histMax;
    return {
      x: s.hx[idx0] * (1.0 - frac) + s.hx[idx1] * frac,
      y: s.hy[idx0] * (1.0 - frac) + s.hy[idx1] * frac,
    };
  }

  function rhsMackey(x, xTau, gain, damp) {
    const n = 10.0;
    const xt = Math.abs(xTau);
    return (0.20 * gain) * xTau / (1.0 + Math.pow(xt, n)) - (0.10 * damp) * x;
  }

  function stepStrand(s, tau, gain, damp) {
    if (s.escaped) return null;
    const d1 = sampleHist(s, delayExact);
    const d2 = sampleHist(s, delayExact * 2.0);
    if (kind === 0) {
      const k1 = rhsMackey(s.x, d1.x, gain, damp);
      const k2 = rhsMackey(s.x + 0.5 * dt * k1, d1.x, gain, damp);
      const k3 = rhsMackey(s.x + 0.5 * dt * k2, d1.x, gain, damp);
      const k4 = rhsMackey(s.x + dt * k3, d1.x, gain, damp);
      s.x += (dt / 6.0) * (k1 + 2 * k2 + 2 * k3 + k4);
      s.y = d1.x;
    } else if (kind === 1) {
      const u = 0.72 + 0.18 * gain;
      const r2 = s.x * s.x + s.y * s.y;
      const t = 0.40 - 6.0 / (1.0 + r2) + 0.05 * (damp - 1.0);
      const c = Math.cos(t), sn = Math.sin(t);
      const nx = 1.0 + u * (s.x * c - s.y * sn);
      const ny = u * (s.x * sn + s.y * c);
      s.x = nx; s.y = ny;
    } else if (kind === 2) {
      const f = (x, xd) => gain * 1.15 * Math.sin(xd) - damp * 0.55 * x;
      const k1 = f(s.x, d1.x);
      const k2 = f(s.x + 0.5 * dt * k1, d1.x);
      const k3 = f(s.x + 0.5 * dt * k2, d1.x);
      const k4 = f(s.x + dt * k3, d1.x);
      s.x += (dt / 6.0) * (k1 + 2 * k2 + 2 * k3 + k4);
      s.y = d1.x;
    } else {
      const alpha = 13.8 + 2.6 * gain;
      const beta = chuaBeta(tau);
      const m0 = -1.143, m1 = -0.714;
      const chuaF = (v) => m1 * v + 0.5 * (m0 - m1) * (Math.abs(v + 1.0) - Math.abs(v - 1.0));
      const fx = (x, y) => alpha * (y - x - chuaF(x));
      const fy = (x, y, z) => x - y + z;
      const fz = (y, z) => -beta * y - damp * 0.12 * z;
      const k1x = fx(s.x, s.y), k1y = fy(s.x, s.y, s.z), k1z = fz(s.y, s.z);
      const k2x = fx(s.x + 0.5 * dt * k1x, s.y + 0.5 * dt * k1y);
      const k2y = fy(s.x + 0.5 * dt * k1x, s.y + 0.5 * dt * k1y, s.z + 0.5 * dt * k1z);
      const k2z = fz(s.y + 0.5 * dt * k1y, s.z + 0.5 * dt * k1z);
      const k3x = fx(s.x + 0.5 * dt * k2x, s.y + 0.5 * dt * k2y);
      const k3y = fy(s.x + 0.5 * dt * k2x, s.y + 0.5 * dt * k2y, s.z + 0.5 * dt * k2z);
      const k3z = fz(s.y + 0.5 * dt * k2y, s.z + 0.5 * dt * k2z);
      const k4x = fx(s.x + dt * k3x, s.y + dt * k3y);
      const k4y = fy(s.x + dt * k3x, s.y + dt * k3y, s.z + dt * k3z);
      const k4z = fz(s.y + dt * k3y, s.z + dt * k3z);
      s.x += (dt / 6.0) * (k1x + 2 * k2x + 2 * k3x + k4x);
      s.y += (dt / 6.0) * (k1y + 2 * k2y + 2 * k3y + k4y);
      s.z += (dt / 6.0) * (k1z + 2 * k2z + 2 * k3z + k4z);
    }
    // Stop outside the finite display envelope used by packTrail.
    // Never wrap a divergent orbit back into the attractor.
    if (!(Math.max(Math.abs(s.x), Math.abs(s.y), Math.abs(s.z)) < 1e9)) {
      s.escaped = true;
      return null;
    }
    s.i = (s.i + 1) % histMax;
    s.hx[s.i] = s.x;
    s.hy[s.i] = s.y;
    const p1 = sampleHist(s, delayExact);
    const p2 = sampleHist(s, delayExact * 2.0);
    let px, py, pz;
    if (kind === 1) {
      px = s.x; py = s.y; pz = p1.x;
    } else if (kind === 3) {
      px = s.x; py = s.y; pz = s.z;
    } else {
      px = s.x; py = p1.x; pz = p2.x;
    }
    const vx = s.x - p1.x;
    const vy = (kind === 1) ? (s.y - p1.y) : ((kind === 3) ? (s.y - p1.y) : (p1.x - p2.x));
    const vel = Math.hypot(vx, vy);
    let curv;
    if (kind === 0 || kind === 2) {
      // Delay embeddings (x, x_tau, x_2tau): discrete curvature of three
      // successive plotted positions on this strand. The old cross term
      // vx * (p1.x - p2.x) - vy * (s.x - p1.x) was identically zero because
      // vx = s.x - p1.x and vy = p1.x - p2.x.
      curv = (s.prevA && s.prevB) ? discreteCurvature(s.prevA, s.prevB, [px, py, pz]) : 0;
      s.prevA = s.prevB;
      s.prevB = [px, py, pz];
    } else {
      curv = Math.abs(vx * (p1.x - p2.x) - vy * (s.x - p1.x));
    }
    // Keep the legacy palette phase independent of the history capacity.
    s.phaseStep = (s.phaseStep + 1) % 8192;
    const phase = 0.5 + 0.5 * Math.sin(s.phaseStep * 0.017 + s.seed);
    return { px, py, pz, vel, curv, phase, d2x: d2.x };
  }

  function rebuild(count, tau) {
    strands.length = 0;
    substeps = (kind === 1) ? 1 : 2;
    dt = (kind === 1) ? 1.0 : ((kind === 3) ? 0.006 : 0.0425);
    delayExact = Math.max(4.0, Math.min(histMax - 12, physTau(kind, tau) / dt));
    delaySteps = Math.round(delayExact);
    for (let i = 0; i < count; i++) strands.push(makeStrand(i + 1));
  }

  function preroll(tau, gain, damp, steps) {
    for (let n = 0; n < steps; n++) {
      for (let i = 0; i < strands.length; i++) stepStrand(strands[i], tau, gain, damp);
    }
  }

  return {
    rebuild, preroll, stepStrand,
    strands: () => strands,
    delaySteps: () => delaySteps,
  };
}

export function mount(host, opts = {}) {
  const MARKUP = `<canvas class="gl" aria-label="Delay-Differential Silk Attractor GPU point-splat of chaotic delay embeddings. Drag to orbit, scroll to zoom."></canvas>
<canvas class="silk-triad" aria-hidden="true"></canvas>
<div class="viewer-bar">
  <button class="bar-btn back-btn" type="button" title="Back to the index (Esc)"><- index</button>
  <div class="bar-route"><span class="dim">fractals.desync.us</span><span class="sep">/</span><span class="route-slug">delay-differential-silk-attractor</span></div>
  <button class="bar-btn show-btn" id="showBtn" type="button" aria-controls="panel">[ controls ]</button>
</div>
${PANEL_HTML}
<div id="escapeBanner" role="status" hidden></div>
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
  let simTime = 0;
  let uiVisible = true;
  const ZOOM_MIN = 0.45, ZOOM_MAX = 4.2;
  const $ = (id) => host.querySelector("#" + id);
  const canvas = host.querySelector(".gl");
  const triadCanvas = host.querySelector(".silk-triad");
  const triadCtx = triadCanvas ? triadCanvas.getContext("2d") : null;
  const errorBox = host.querySelector(".error");
  function fail(msg) {
    errorBox.hidden = false;
    errorBox.textContent = msg;
    console.error(msg);
  }

  const gl = canvas.getContext("webgl2", {
    antialias: false, alpha: false, depth: false, stencil: false,
    preserveDrawingBuffer: true, powerPreference: "high-performance",
  });
  if (!gl) {
    fail("WebGL2 is required to render Delay-Differential Silk Attractor.");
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

  let progSplat = null, progFade = null, progTone = null, progCapsule = null;
  try {
    progSplat = link(VERT_SPLAT, FRAG_SPLAT);
    progCapsule = link(VERT_CAPSULE, FRAG_CAPSULE);
    progFade = link(VERT_BLIT, FRAG_FADE);
    progTone = link(VERT_BLIT, FRAG_TONE);
  } catch (e) {
    fail(String((e && e.message) || e));
    return { canvas, state, render() {}, setUIVisible() {}, unmount() { els.forEach((e) => e.remove()); } };
  }

  const blitVao = gl.createVertexArray();
  const splatVao = gl.createVertexArray();
  const capVao = gl.createVertexArray();
  const posBuf = gl.createBuffer();
  const attrBuf = gl.createBuffer();
  const capP0Buf = gl.createBuffer();
  const capP1Buf = gl.createBuffer();
  const capAttrBuf = gl.createBuffer();
  gl.bindVertexArray(splatVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, attrBuf);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(capVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, capP0Buf);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(0, 1);
  gl.bindBuffer(gl.ARRAY_BUFFER, capP1Buf);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(1, 1);
  gl.bindBuffer(gl.ARRAY_BUFFER, capAttrBuf);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(2, 1);
  gl.bindVertexArray(null);

  const US = {};
  ["uMVP", "uSplat", "uResolution", "uJitter", "uIsFloat"].forEach((n) => {
    US[n] = gl.getUniformLocation(progSplat, n);
  });
  const UC = {};
  ["uMVP", "uSplat", "uResolution", "uJitter", "uIsFloat"].forEach((n) => {
    UC[n] = gl.getUniformLocation(progCapsule, n);
  });
  const UF = {};
  ["uPrev", "uResolution", "uDecay"].forEach((n) => { UF[n] = gl.getUniformLocation(progFade, n); });
  const UT = {};
  ["uTex", "uResolution", "uExposure", "uPal", "uMode", "uHeat", "uIsFloat"].forEach((n) => {
    UT[n] = gl.getUniformLocation(progTone, n);
  });

  const hasFloatExt = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
  const hasFloatBlend = !!gl.getExtension("EXT_float_blend");
  let useFloatFbo = hasFloatExt && hasFloatBlend;

  let accumTex = [null, null], accumFbo = [null, null];
  let fboW = 0, fboH = 0, accumRead = 0;
  let needClear = true;

  function createTarget(w, h, useFloat) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (useFloat) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return { tex, fbo, ok: status === gl.FRAMEBUFFER_COMPLETE };
  }

  function destroyTargets() {
    for (let i = 0; i < 2; i++) {
      if (accumFbo[i]) gl.deleteFramebuffer(accumFbo[i]);
      if (accumTex[i]) gl.deleteTexture(accumTex[i]);
      accumFbo[i] = accumTex[i] = null;
    }
  }

  function rebuildTargets(w, h) {
    destroyTargets();
    fboW = w; fboH = h;
    let t0 = createTarget(w, h, useFloatFbo);
    if (!t0.ok && useFloatFbo) {
      gl.deleteFramebuffer(t0.fbo);
      gl.deleteTexture(t0.tex);
      useFloatFbo = false;
      t0 = createTarget(w, h, false);
    }
    const t1 = createTarget(w, h, useFloatFbo);
    accumTex = [t0.tex, t1.tex];
    accumFbo = [t0.fbo, t1.fbo];
    accumRead = 0;
    needClear = true;
  }

  function isMobileViewport() {
    return window.innerWidth < 820 || (window.matchMedia && matchMedia("(pointer: coarse)").matches && window.innerWidth < 1100);
  }
  function effectiveDpr() {
    return nativeDpr(state.qual, { highCap: 1.75, autoCap: 1.35 });
  }
  function strandCount() {
    const base = state.qual === 1 ? 6 : (state.qual === 2 ? 16 : (isMobileViewport() ? 7 : 11));
    return Math.max(3, Math.round(base * (0.45 + 0.70 * state.density)));
  }
  function stepsPerFrame() {
    const kind = (ATTRACTOR_PRESETS[state.view] || ATTRACTOR_PRESETS[0]).kind;
    const base = state.qual === 1 ? 36 : (state.qual === 2 ? 96 : 64);
    const scaled = Math.max(12, Math.round(base * (0.50 + 0.70 * state.density)));
    return kind === 3 ? scaled * 3 : scaled;
  }
  function trailCap() {
    return state.qual === 1 ? 12000 : (state.qual === 2 ? 30000 : 22000);
  }

  const drs = createDrs({ isAuto: () => state.qual === 0, dragScale: 0.58 });
  bindSliderScale(drs, host, signal, () => { needClear = true; render(); });
  let gpuLoop = null;
  const inertia = createCameraInertia();
  let visMode = 0, heatOn = false, chrome = null;
  let interacting = false;
  let jitter = [0, 0];
  const STILL_SAMPLES = 16;
  let stillSamples = 0;
  let keepSize = false;

  const MAX_POINTS = 36000;
  const posData = new Float32Array(MAX_POINTS * 3);
  const attrData = new Float32Array(MAX_POINTS * 4);
  const capP0Data = new Float32Array(MAX_POINTS * 3);
  const capP1Data = new Float32Array(MAX_POINTS * 3);
  const capAttrData = new Float32Array(MAX_POINTS * 4);
  let pointCount = 0;
  let segCount = 0;
  let trail = [];
  let segs = [];
  let lastByStrand = [];
  let samplePhase = 0;
  let sim = createSim(0);
  let center = [0, 0, 0];
  let scaleN = 1.0;
  let velMax = 0.2, curvMax = 0.05;

  let escaped = false;
  function resetSim() {
    escaped = false;
    $("escapeBanner").hidden = true;
    $("escapeBanner").textContent = "";
    const note = $("escapeNote");
    if (note) { note.hidden = true; note.textContent = ""; }
    const preset = ATTRACTOR_PRESETS[state.view] || ATTRACTOR_PRESETS[0];
    sim = createSim(preset.kind);
    sim.rebuild(strandCount(), state.tau);
    const kind = (ATTRACTOR_PRESETS[state.view] || ATTRACTOR_PRESETS[0]).kind;
    const pre = kind === 3 ? (state.qual === 1 ? 3600 : 6400) : (state.qual === 1 ? 1400 : 2400);
    sim.preroll(state.tau, state.gain, state.damp, pre);
    trail = [];
    segs = [];
    lastByStrand = [];
    pointCount = 0;
    segCount = 0;
    samplePhase = 0;
    velMax = 0.2;
    curvMax = 0.05;
    needClear = true;
    ingest(Math.min(trailCap(), 2400));
  }

  function pushPoint(p) {
    trail.push(p);
    velMax = Math.max(velMax * 0.999, p.vel, 0.04);
    curvMax = Math.max(curvMax * 0.999, p.curv, 0.01);
  }

  function lerpPoint(a, b, u) {
    return {
      px: a.px + (b.px - a.px) * u,
      py: a.py + (b.py - a.py) * u,
      pz: a.pz + (b.pz - a.pz) * u,
      vel: a.vel + (b.vel - a.vel) * u,
      curv: a.curv + (b.curv - a.curv) * u,
      phase: a.phase + (b.phase - a.phase) * u,
    };
  }

  function ingest(steps) {
    if (escaped) return;
    const strands = sim.strands();
    if (lastByStrand.length !== strands.length) lastByStrand = new Array(strands.length).fill(null);
    samplePhase = (samplePhase + 0.38196601125) % 1;
    sampleLoop: for (let n = 0; n < steps; n++) {
      for (let i = 0; i < strands.length; i++) {
        const p = sim.stepStrand(strands[i], state.tau, state.gain, state.damp);
        if (!p) {
          escaped = true;
          $("escapeBanner").hidden = false;
          $("escapeBanner").textContent = "Sampling stopped at the display limit. Lower gain or change preset.";
          const note = $("escapeNote");
          if (note) {
            note.hidden = false;
            note.textContent = "Sampling stopped. A strand left the display range (abs coordinate >= 1e9). Change gain, damping or preset to restart.";
          }
          break sampleLoop;
        }
        const prev = lastByStrand[i];
        const kind = (ATTRACTOR_PRESETS[state.view] || ATTRACTOR_PRESETS[0]).kind;
        if (prev && kind !== 1) {
          pushPoint(lerpPoint(prev, p, 0.5));
        }
        if (prev) {
          const gap = Math.hypot(p.px - prev.px, p.py - prev.py, p.pz - prev.pz);
          if (gap > 0.028) {
            const u0 = 0.18 + 0.28 * samplePhase;
            const u1 = 0.54 + 0.28 * ((samplePhase + 0.37) % 1);
            pushPoint(lerpPoint(prev, p, u0));
            pushPoint(lerpPoint(prev, p, u1));
          }
          segs.push({
            ax: prev.px, ay: prev.py, az: prev.pz,
            bx: p.px, by: p.py, bz: p.pz,
            vel: (prev.vel + p.vel) * 0.5,
            curv: (prev.curv + p.curv) * 0.5,
            phase: (prev.phase + p.phase) * 0.5,
          });
        }
        pushPoint(p);
        lastByStrand[i] = p;
      }
    }
    const cap = trailCap();
    if (trail.length > cap) trail.splice(0, trail.length - cap);
    if (segs.length > cap) segs.splice(0, segs.length - cap);
    packTrail();
  }

  function packTrail() {
    const n = Math.min(trail.length, MAX_POINTS);
    const start = trail.length - n;
    let minx = 1e9, miny = 1e9, minz = 1e9, maxx = -1e9, maxy = -1e9, maxz = -1e9;
    for (let i = 0; i < n; i++) {
      const p = trail[start + i];
      if (p.px < minx) minx = p.px; if (p.px > maxx) maxx = p.px;
      if (p.py < miny) miny = p.py; if (p.py > maxy) maxy = p.py;
      if (p.pz < minz) minz = p.pz; if (p.pz > maxz) maxz = p.pz;
    }
    center = [(minx + maxx) * 0.5, (miny + maxy) * 0.5, (minz + maxz) * 0.5];
    const ext = Math.max(maxx - minx, maxy - miny, maxz - minz, 0.35);
    scaleN = 2.15 / ext;
    for (let i = 0; i < n; i++) {
      const p = trail[start + i];
      const age = (i + 1) / n;
      posData[i * 3 + 0] = (p.px - center[0]) * scaleN;
      posData[i * 3 + 1] = (p.py - center[1]) * scaleN;
      posData[i * 3 + 2] = (p.pz - center[2]) * scaleN;
      attrData[i * 4 + 0] = clamp(p.vel / velMax, 0, 1);
      attrData[i * 4 + 1] = clamp(p.curv / curvMax, 0, 1);
      attrData[i * 4 + 2] = clamp(p.phase, 0, 1);
      attrData[i * 4 + 3] = age;
    }
    pointCount = n;
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, posData.subarray(0, n * 3), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, attrBuf);
    gl.bufferData(gl.ARRAY_BUFFER, attrData.subarray(0, n * 4), gl.DYNAMIC_DRAW);

    const sn = Math.min(segs.length, MAX_POINTS);
    const s0 = segs.length - sn;
    for (let i = 0; i < sn; i++) {
      const s = segs[s0 + i];
      const age = (i + 1) / Math.max(sn, 1);
      capP0Data[i * 3 + 0] = (s.ax - center[0]) * scaleN;
      capP0Data[i * 3 + 1] = (s.ay - center[1]) * scaleN;
      capP0Data[i * 3 + 2] = (s.az - center[2]) * scaleN;
      capP1Data[i * 3 + 0] = (s.bx - center[0]) * scaleN;
      capP1Data[i * 3 + 1] = (s.by - center[1]) * scaleN;
      capP1Data[i * 3 + 2] = (s.bz - center[2]) * scaleN;
      capAttrData[i * 4 + 0] = clamp(s.vel / velMax, 0, 1);
      capAttrData[i * 4 + 1] = clamp(s.curv / curvMax, 0, 1);
      capAttrData[i * 4 + 2] = clamp(s.phase, 0, 1);
      capAttrData[i * 4 + 3] = age;
    }
    segCount = sn;
    gl.bindBuffer(gl.ARRAY_BUFFER, capP0Buf);
    gl.bufferData(gl.ARRAY_BUFFER, capP0Data.subarray(0, sn * 3), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, capP1Buf);
    gl.bufferData(gl.ARRAY_BUFFER, capP1Data.subarray(0, sn * 3), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, capAttrBuf);
    gl.bufferData(gl.ARRAY_BUFFER, capAttrData.subarray(0, sn * 4), gl.DYNAMIC_DRAW);
  }

  function resizeTriad() {
    if (!triadCanvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (triadCanvas.width !== w || triadCanvas.height !== h) {
      triadCanvas.width = w;
      triadCanvas.height = h;
    }
  }

  function resize() {
    const dpr = effectiveDpr() * drs.scale();
    applyCanvasSize(canvas, gl, dpr);
    resizeTriad();
    if (canvas.width !== fboW || canvas.height !== fboH) rebuildTargets(canvas.width, canvas.height);
  }
  on(window, "resize", () => { resize(); needClear = true; render(); });

  function getCamera() {
    const p = ATTRACTOR_PRESETS[state.view] || ATTRACTOR_PRESETS[0];
    const t = simTime;
    const autoYaw = 0.10 * t;
    const autoPitch = 0.05 * Math.sin(t * 0.27);
    const yaw = p.yaw + state.yawOff + autoYaw;
    const pitch = clamp(p.pitch + state.pitchOff + autoPitch, -1.15, 1.15);
    const dist = clamp(p.dist / state.zoom, 1.15, 9.5);
    const cp = Math.cos(pitch);
    const eye = [
      dist * cp * Math.sin(yaw),
      dist * Math.sin(pitch),
      dist * cp * Math.cos(yaw),
    ];
    return { eye, target: [0, 0, 0], yaw, pitch, dist };
  }

  function mvpMatrix() {
    const cam = getCamera();
    const aspect = Math.max(canvas.width, 1) / Math.max(canvas.height, 1);
    const proj = mat4Perspective(0.92, aspect, 0.08, 24.0);
    const view = mat4LookAt(cam.eye, cam.target, [0, 1, 0]);
    return mat4Mul(proj, view);
  }

  function splatPoints() {
    if (pointCount < 1 && segCount < 1) return;
    const mvp = mvpMatrix();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    if (segCount > 0) {
      gl.useProgram(progCapsule);
      gl.bindVertexArray(capVao);
      gl.uniformMatrix4fv(UC.uMVP, false, mvp);
      gl.uniform1f(UC.uSplat, state.splat);
      gl.uniform2f(UC.uResolution, fboW, fboH);
      gl.uniform2f(UC.uJitter, jitter[0], jitter[1]);
      gl.uniform1i(UC.uIsFloat, useFloatFbo ? 1 : 0);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, segCount);
    }
    if (pointCount > 0) {
      gl.useProgram(progSplat);
      gl.bindVertexArray(splatVao);
      gl.uniformMatrix4fv(US.uMVP, false, mvp);
      gl.uniform1f(US.uSplat, state.splat);
      gl.uniform2f(US.uResolution, fboW, fboH);
      gl.uniform2f(US.uJitter, jitter[0], jitter[1]);
      gl.uniform1i(US.uIsFloat, useFloatFbo ? 1 : 0);
      gl.drawArrays(gl.POINTS, 0, pointCount);
    }
    gl.disable(gl.BLEND);
    gl.bindVertexArray(blitVao);
  }

  function drawTriad() {
    if (!triadCtx || !triadCanvas) return;
    resizeTriad();
    const w = triadCanvas.width;
    const h = triadCanvas.height;
    triadCtx.setTransform(1, 0, 0, 1, 0, 0);
    triadCtx.clearRect(0, 0, w, h);
    if (visMode !== 1) return;
    const kind = (ATTRACTOR_PRESETS[state.view] || ATTRACTOR_PRESETS[0]).kind;
    const labels = axisLabelsForKind(kind);
    const mvp = mvpMatrix();
    const origin = [-center[0] * scaleN, -center[1] * scaleN, -center[2] * scaleN];
    const axisLen = 0.62;
    const o = projectPoint(mvp, origin, w, h);
    if (!o) return;
    const axes = [
      [origin[0] + axisLen, origin[1], origin[2]],
      [origin[0], origin[1] + axisLen, origin[2]],
      [origin[0], origin[1], origin[2] + axisLen],
    ];
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    triadCtx.lineCap = "round";
    triadCtx.lineJoin = "round";
    triadCtx.strokeStyle = "rgba(0, 255, 0, 0.38)";
    triadCtx.fillStyle = "rgba(0, 255, 0, 0.62)";
    triadCtx.lineWidth = Math.max(1, 1.15 * dpr);
    triadCtx.font = Math.round(11 * dpr) + "px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
    triadCtx.textBaseline = "middle";
    for (let a = 0; a < 3; a++) {
      const tip = projectPoint(mvp, axes[a], w, h);
      if (!tip) continue;
      triadCtx.beginPath();
      triadCtx.moveTo(o.x, o.y);
      triadCtx.lineTo(tip.x, tip.y);
      triadCtx.stroke();
      const dx = tip.x - o.x;
      const dy = tip.y - o.y;
      const len = Math.hypot(dx, dy) || 1;
      const tx = dx / len;
      const ty = dy / len;
      const nx = -ty;
      const ny = tx;
      for (let k = 1; k <= 3; k++) {
        const u = k / 4;
        const px = o.x + dx * u;
        const py = o.y + dy * u;
        const tick = 4.2 * dpr;
        triadCtx.beginPath();
        triadCtx.moveTo(px - nx * tick, py - ny * tick);
        triadCtx.lineTo(px + nx * tick, py + ny * tick);
        triadCtx.stroke();
      }
      const ah = 8.5 * dpr;
      const aw = 3.6 * dpr;
      triadCtx.beginPath();
      triadCtx.moveTo(tip.x, tip.y);
      triadCtx.lineTo(tip.x - tx * ah + nx * aw, tip.y - ty * ah + ny * aw);
      triadCtx.lineTo(tip.x - tx * ah - nx * aw, tip.y - ty * ah - ny * aw);
      triadCtx.closePath();
      triadCtx.fill();
      triadCtx.fillText(labels[a], tip.x + tx * 10 * dpr + 4 * dpr, tip.y + ty * 10 * dpr);
    }
    triadCtx.beginPath();
    triadCtx.arc(o.x, o.y, 2.2 * dpr, 0, Math.PI * 2);
    triadCtx.fill();
  }

  function render(opt) {
    if (!progSplat || !alive) return;
    noteGpuDraw();
    const tiling = opt && opt.tile;
    if (!tiling && !keepSize) resize();
    const write = 1 - accumRead;
    gl.bindFramebuffer(gl.FRAMEBUFFER, accumFbo[write]);
    gl.viewport(0, 0, fboW, fboH);
    if (needClear) {
      stillSamples = 0;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    } else {
      const decay = (state.anim && state.speed > 0 && visMode === 0 && !heatOn) ? 0.90 : 0.985;
      gl.useProgram(progFade);
      gl.bindVertexArray(blitVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, accumTex[accumRead]);
      gl.uniform1i(UF.uPrev, 0);
      gl.uniform2f(UF.uResolution, fboW, fboH);
      gl.uniform1f(UF.uDecay, decay);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    splatPoints();
    accumRead = write;
    needClear = false;

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(progTone);
    gl.bindVertexArray(blitVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, accumTex[accumRead]);
    gl.uniform1i(UT.uTex, 0);
    gl.uniform2f(UT.uResolution, canvas.width, canvas.height);
    gl.uniform1f(UT.uExposure, state.exposure);
    gl.uniform1i(UT.uPal, state.pal | 0);
    gl.uniform1i(UT.uMode, visMode | 0);
    gl.uniform1i(UT.uHeat, heatOn ? 1 : 0);
    gl.uniform1i(UT.uIsFloat, useFloatFbo ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    drawTriad();
    if (chrome) chrome.paintTelemetry();
  }

  function accumulate(n) {
    for (let i = 0; i < n; i++) {
      jitter = halton2(i + 1);
      render();
    }
    jitter = [0, 0];
  }

  let lastT = performance.now();
  const keysHeld = new Set();
  function frame(now) {
    const dtInertia = Math.min(Math.max((now - lastT) / 1000, 0), 0.1);
    const coast = inertia.tick(dtInertia);
    if (coast.moving) {
      const k = 3.2 / Math.max(canvas.clientHeight, 320);
      state.yawOff -= coast.x * k;
      state.pitchOff = clamp(state.pitchOff + coast.y * k, -1.25, 1.25);
      if (coast.z) state.zoom = clamp(state.zoom * Math.exp(coast.z), ZOOM_MIN, ZOOM_MAX);
      interacting = true; drs.markInteract(); needClear = true;
      syncUI(); render();
    } else if (!pointers.size) { interacting = false; drs.markSettle(); }
    const dt = clamp((now - lastT) / 1000, 0, 0.1);
    lastT = now;
    let dirty = false, zoomKey = false;
    if (keysHeld.has("ArrowUp")) { state.zoom = clamp(state.zoom * Math.exp(0.90 * dt), ZOOM_MIN, ZOOM_MAX); dirty = true; zoomKey = true; }
    if (keysHeld.has("ArrowDown")) { state.zoom = clamp(state.zoom * Math.exp(-0.90 * dt), ZOOM_MIN, ZOOM_MAX); dirty = true; zoomKey = true; }
    if (state.anim && state.speed > 0 && !escaped) {
      simTime += dt * state.speed;
      ingest(Math.max(1, Math.round(stepsPerFrame() * dt * 18 * state.speed)));
      dirty = true;
      interacting = true;
      drs.markInteract();
    } else if (!interacting && visMode === 0 && !heatOn && stillSamples < STILL_SAMPLES) {
      stillSamples++;
      jitter = halton2(stillSamples);
      dirty = true;
    }
    drs.tick(now);
    if (dirty) { if (zoomKey) syncUI(); render(); }
    if (!(state.anim && state.speed > 0 && !escaped) && !keysHeld.size) interacting = false;
  }

  const pointers = new Map();
  let lastPinch = null;
  function pinchInfo() {
    const pts = Array.from(pointers.values());
    const a = pts[0], b = pts[1];
    return { d: Math.hypot(a.x - b.x, a.y - b.y) };
  }
  on(canvas, "pointerdown", (e) => {
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) lastPinch = pinchInfo();
    canvas.classList.add("dragging");
    interacting = true; drs.markInteract(); needClear = true;
  });
  on(canvas, "pointermove", (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    pointers.set(e.pointerId, cur);
    if (pointers.size === 1) {
      const k = 3.2 / Math.max(canvas.clientHeight, 320);
      state.yawOff -= (cur.x - prev.x) * k;
      state.pitchOff = clamp(state.pitchOff + (cur.y - prev.y) * k, -1.10, 1.10);
    } else if (pointers.size === 2 && lastPinch) {
      const p = pinchInfo();
      if (lastPinch.d > 0 && p.d > 0) state.zoom = clamp(state.zoom * (p.d / lastPinch.d), ZOOM_MIN, ZOOM_MAX);
      lastPinch = p;
    }
    needClear = true;
    syncUI(); render();
  });
  function endPointer(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinch = null;
    if (pointers.size === 0) { canvas.classList.remove("dragging"); interacting = false; drs.markSettle(); }
  }
  on(canvas, "pointerup", endPointer);
  on(canvas, "pointercancel", endPointer);
  on(canvas, "wheel", (e) => {
    e.preventDefault();
    let dy = e.deltaY;
    if (e.deltaMode === 1) dy *= 16; else if (e.deltaMode === 2) dy *= canvas.clientHeight;
    const factor = Math.exp(-dy * (e.ctrlKey ? 0.008 : 0.0014));
    state.zoom = clamp(state.zoom * factor, ZOOM_MIN, ZOOM_MAX);
    interacting = true; drs.markInteract(); needClear = true;
    syncUI(); render();
    interacting = false; drs.markSettle();
  }, { passive: false });
  on(canvas, "dblclick", () => { resetView(); toast("View reset"); });

  bindStandardHotkeys({
    signal,
    onSpace: () => { state.anim = !state.anim; syncUI(); render(); },
    onR: () => { resetView(); toast("View reset"); },
    onH: () => { setUIVisible(!uiVisible); },
    onF: () => { toggleFullscreen(host); },
    onM: () => { if (chrome) chrome.cycleMode(); },
    onD: () => { if (chrome) chrome.toggleHeat(); },
    onC: () => { hashState.copyLink($("linkBtn")); },
    onS: () => { saveHiRes(); },
    onExtra: (e) => {
      if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); keysHeld.add(e.key); interacting = true; drs.markInteract(); return; }
      const k = e.key.toLowerCase();
      if (k === "v") { applyView((state.view + 1) % ATTRACTOR_PRESETS.length); toast("Attractor: " + ATTRACTOR_PRESETS[state.view].name); }
    },
  });
  on(window, "keyup", (e) => { keysHeld.delete(e.key); });
  on(window, "blur", () => { keysHeld.clear(); });

  const hashState = createHashState({
    clock: { get: () => simTime, set: (t) => { simTime = t; } },
    defaults: DEFAULTS,
    getState: () => state,
    delay: 200,
    fields: [
      { key: "view", hash: "v", type: "int", min: 0, max: ATTRACTOR_PRESETS.length - 1 },
      { key: "zoom", hash: "z", digits: 3, min: ZOOM_MIN, max: ZOOM_MAX },
      { key: "yawOff", hash: "yaw", digits: 3, min: -12, max: 12 },
      { key: "pitchOff", hash: "pit", digits: 3, min: -1.10, max: 1.10 },
      { key: "tau", hash: "tau", digits: 2, min: 0.55, max: 3.20 },
      { key: "gain", hash: "g", digits: 2, min: 0.35, max: 1.85 },
      { key: "damp", hash: "dmp", digits: 2, min: 0.25, max: 1.80 },
      { key: "density", hash: "den", digits: 2, min: 0.20, max: 1.00 },
      { key: "splat", hash: "sp", digits: 2, min: 1.20, max: 7.50 },
      { key: "exposure", hash: "ex", digits: 2, min: 0.25, max: 2.80 },
      { key: "pal", hash: "pal", type: "int", min: 0, max: PALETTES.length - 1 },
      { key: "qual", hash: "q", type: "int", min: 0, max: 2 },
      { key: "speed", hash: "spd", digits: 2, min: 0, max: 2.5 },
      { key: "anim", hash: "anim", type: "bool" },
    ],
  });
  state = hashState.watch(state);
  function decodeHash() { hashState.decode(); }
  hashState.listen(() => {
    decodeHash();
    resetSim();
    syncUI();
    resize();
    render();
  }, signal);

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
    simTime = 0;
    hashState.schedule();
    needClear = true;
    syncUI(); render();
  }
  function applyView(idx) {
    const p = ATTRACTOR_PRESETS[idx] || ATTRACTOR_PRESETS[0];
    state.view = idx;
    state.tau = p.tau;
    state.gain = p.gain;
    state.damp = p.damp;
    state.yawOff = 0; state.pitchOff = 0; state.zoom = 1;
    resetSim();
    syncUI(); render();
  }
  function resetAll() {
    Object.assign(state, DEFAULTS);
    simTime = 0;
    resetSim();
    syncUI(); render();
  }

  const zoomToSlider = (z) => (Math.log(z) - Math.log(ZOOM_MIN)) / (Math.log(ZOOM_MAX) - Math.log(ZOOM_MIN));
  const sliderToZoom = (s) => Math.exp(Math.log(ZOOM_MIN) + s * (Math.log(ZOOM_MAX) - Math.log(ZOOM_MIN)));

  function setRangeFill(el) {
    const min = parseFloat(el.min) || 0, max = parseFloat(el.max) || 1, v = parseFloat(el.value);
    const pct = clamp(((v - min) / (max - min)) * 100, 0, 100);
    el.style.setProperty("--pct", pct.toFixed(1) + "%");
  }

  function syncUI() {
    const setR = (name, val, text) => {
      const inp = host.querySelector(`[data-range="${name}"]`);
      const out = host.querySelector(`[data-val="${name}"]`);
      if (inp) { inp.value = String(val); setRangeFill(inp); }
      if (out) out.textContent = text;
    };
    setR("zoom", zoomToSlider(state.zoom), state.zoom.toFixed(2) + "x");
    setR("tau", state.tau, state.tau.toFixed(2));
    const readout = $("lagReadout");
    if (readout) {
      const kind = ATTRACTOR_PRESETS[state.view].kind;
      const lag = physTau(kind, state.tau).toFixed(3);
      readout.textContent = kind === 3 ? "Chua beta = " + chuaBeta(state.tau).toFixed(3)
        : kind === 1 ? "Depth lag = " + lag + " iterations"
        : "Model delay = " + lag + " time units";
    }
    setR("gain", state.gain, state.gain.toFixed(2));
    setR("damp", state.damp, state.damp.toFixed(2));
    setR("density", state.density, Math.round(state.density * 100) + "%");
    setR("splat", state.splat, state.splat.toFixed(2));
    setR("exposure", state.exposure, state.exposure.toFixed(2));
    setR("speed", state.speed, state.speed.toFixed(2) + "x");

    const mark = (sel, onFn) => {
      host.querySelectorAll(sel).forEach((b) => {
        const pressed = !!onFn(b);
        b.setAttribute("aria-pressed", pressed ? "true" : "false");
        b.classList.toggle("active", pressed);
      });
    };
    mark("#viewSeg button", (b) => Number(b.dataset.view) === state.view);
    mark("#qualSeg button", (b) => Number(b.dataset.qual) === state.qual);
    mark("#palPresets button", (b) => Number(b.dataset.pal) === state.pal);
    mark("#modeViewSeg button", (b) => Number(b.dataset.vismode) === visMode);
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
      state.pal = Number(b.dataset.pal); needClear = true; syncUI(); render();
    }));

    host.querySelectorAll("#viewSeg button").forEach((b) => on(b, "click", () => {
      applyView(Number(b.dataset.view));
    }));
    host.querySelectorAll("#qualSeg button").forEach((b) => on(b, "click", () => {
      state.qual = Number(b.dataset.qual); resetSim(); syncUI(); resize(); render();
    }));

    const bindRange = (name, fn, rebuild) => {
      const el = host.querySelector(`[data-range="${name}"]`);
      if (el) on(el, "input", () => {
        fn(parseFloat(el.value));
        if (rebuild) resetSim();
        else needClear = true;
        syncUI(); render();
      });
    };
    bindRange("zoom", (v) => { state.zoom = sliderToZoom(v); }, false);
    bindRange("tau", (v) => { state.tau = v; }, true);
    bindRange("gain", (v) => { state.gain = v; }, true);
    bindRange("damp", (v) => { state.damp = v; }, true);
    bindRange("density", (v) => { state.density = v; }, true);
    bindRange("splat", (v) => { state.splat = v; }, false);
    bindRange("exposure", (v) => { state.exposure = v; }, false);
    bindRange("speed", (v) => { state.speed = v; }, false);

    on($("playBtn"), "click", () => { state.anim = !state.anim; syncUI(); render(); });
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
        canvas, slug: "delay-differential-silk-attractor", filename: stampName("delay-differential-silk-attractor"),
        scale: 2,
        rebuild: (w, h) => { rebuildTargets(w, h); needClear = true; accumulate(10); },
        render: () => { render(); },
        restore: () => { keepSize = false; resize(); needClear = true; render(); },
      });
      toast("Saved PNG (" + info.width + "x" + info.height + ")");
    } catch (_) { toast("PNG export failed"); }
  }

  injectModePanel(host);
  updateHint(host);
  chrome = mountChrome(host, {
    signal,
    onMode: (m) => { visMode = m; needClear = true; syncUI(); render(); },
    onHeat: (v) => { heatOn = v; needClear = true; syncUI(); render(); },
    onToggleUI: () => setUIVisible(!uiVisible),
    getTelemetry: () => {
      const cam = getCamera();
      const preset = ATTRACTOR_PRESETS[state.view] || ATTRACTOR_PRESETS[0];
      return "08 SILK ATTRACTOR  " + (["ART", "MATH", "DEBUG"][visMode]) +
        ((heatOn || visMode === 2) ? "  HEAT" : "") +
        "  " + preset.name + (escaped ? "  ESCAPED" : "") +
        "  u " + state.tau.toFixed(2) +
        "  gain " + state.gain.toFixed(2) +
        "  damp " + state.damp.toFixed(2) +
        "  pts " + pointCount +
        "  " + (useFloatFbo ? "HDR16F" : "RGBA8") +
        "  drs " + drs.scale().toFixed(2) +
        "  cam " + cam.eye.map((n) => n.toFixed(2)).join(",");
    },
  });

  window.silkAttractor = {
    state,
    render,
    accumulate,
    resetSim,
    simTime: () => simTime,
    pointCount: () => pointCount,
    isFloatFbo: () => useFloatFbo,
    snapshot: () => { render(); return canvas.toDataURL("image/png"); },
    glError: () => gl.getError(),
    setKeepSize: (v) => { keepSize = !!v; },
    visMode: () => visMode,
    axisLabels: () => axisLabelsForKind((ATTRACTOR_PRESETS[state.view] || ATTRACTOR_PRESETS[0]).kind),
    triadVisible: () => visMode === 1,
    segCount: () => segCount,
  };

  decodeHash();
  bindUI();
  resetSim();
  syncUI();
  updateShowBtn();
  resize();
  accumulate(8);
  bindCanvasInertia(canvas, inertia, signal);
  window.fractalsPerf = { accum: () => ({ n: 0, max: 0 }) };
  gpuLoop = createGpuLoop({
    alive: () => alive,
    frame,
    shouldHalt: () => gpuIdleReady({
      drs,
      animating: !!(state.anim && state.speed > 0 && !escaped),
      interacting: interacting || keysHeld.size > 0,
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
      keysHeld.clear();
      try {
        destroyTargets();
        if (progSplat) gl.deleteProgram(progSplat);
        if (progCapsule) gl.deleteProgram(progCapsule);
        if (progFade) gl.deleteProgram(progFade);
        if (progTone) gl.deleteProgram(progTone);
        if (posBuf) gl.deleteBuffer(posBuf);
        if (attrBuf) gl.deleteBuffer(attrBuf);
        if (capP0Buf) gl.deleteBuffer(capP0Buf);
        if (capP1Buf) gl.deleteBuffer(capP1Buf);
        if (capAttrBuf) gl.deleteBuffer(capAttrBuf);
        if (splatVao) gl.deleteVertexArray(splatVao);
        if (capVao) gl.deleteVertexArray(capVao);
        if (blitVao) gl.deleteVertexArray(blitVao);
        if (triadCtx && triadCanvas) triadCtx.clearRect(0, 0, triadCanvas.width, triadCanvas.height);
        if (gl && !gl.isContextLost()) {
          const lose = gl.getExtension("WEBGL_lose_context");
          if (lose) lose.loseContext();
        }
        if (canvas) { canvas.width = 0; canvas.height = 0; }
      } catch (_) {}
      els.forEach((e) => e.remove());
      host.classList.remove("ui-hidden");
      if (window.silkAttractor && window.silkAttractor.state === state) delete window.silkAttractor;
    },
  };
}
