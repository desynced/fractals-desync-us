/* 3D Mandelbox Cathedral - WebGL2 real-time raymarched viewer for fractals.desync.us.
 * Genuine 3D AmazingBox / Mandelbox distance estimator with per-iteration 3D fold twist,
 * tetrahedral normals, 5-tap AO, soft penumbra shadows, Fresnel metallic rim, and
 * accumulated volumetric light shafts.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { PANEL_HTML } from "./panel.js?v=43";
import { createHashState } from "../hash-state.js?v=43";
import {
  createDrs, bindSliderScale, createGpuLoop, bindGpuWake, gpuIdleReady, createCameraInertia, bindCanvasInertia, noteGpuDraw, createAccum, nativeDpr, applyCanvasSize, bindStandardHotkeys,
  exportTiledPNG, stampName, toggleFullscreen, injectModePanel, mountChrome,
  updateHint, GLSL_HEAT, halton2,
} from "../engine.js?v=43";

export const VIEW_PRESETS = [
  { name: "Cathedral Nave", dist: 5.35, yaw: 0.56, pitch: 0.30, target: [0.0, 0.0, 0.0] },
  { name: "Vault Spire",    dist: 3.85, yaw: -0.78, pitch: -0.44, target: [0.0, 0.45, 0.0] },
  { name: "Deep Lattice",   dist: 2.95, yaw: 0.92, pitch: 0.36, target: [0.35, -0.15, 0.35] },
  { name: "Interior Nave",  dist: 2.15, yaw: 0.08, pitch: 0.06, target: [0.0, 0.18, 0.0] },
];

export const DEFAULTS = Object.freeze({
  view: 0, zoom: 1.0, yawOff: 0.0, pitchOff: 0.0,
  anim: true, speed: 1.0,
  scale: -1.94, twist: 0.10, minR: 0.48, glow: 1.10,
  pal: 0, qual: 0, mat: 0,
});

export function mount(host, opts = {}) {
  const MARKUP = `<canvas class="gl" aria-label="3D Mandelbox Cathedral raymarched fractal. Drag to orbit, scroll to zoom."></canvas>
<div class="viewer-bar">
  <button class="bar-btn back-btn" type="button" title="Back to the index (Esc)"><- index</button>
  <div class="bar-route"><span class="dim">fractals.desync.us</span><span class="sep">/</span><span class="route-slug">mandelbox-cathedral</span></div>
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

  const VERT = "#version 300 es\n" +
    "void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }";

  const FRAG = `#version 300 es
precision highp float;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform vec3 uCamPos;
uniform vec3 uCamTarget;
uniform float uScale;
uniform float uTwist;
uniform float uMinR;
uniform float uGlow;
uniform int uPal;
uniform int uQual;
uniform int uMode;
uniform int uHeat;
uniform int uMat;
uniform vec2 uJitter;
uniform vec2 uTileOrigin;
uniform vec2 uFullRes;
int gSteps;

mat2 rot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

// Returns vec2(DE, trapMetric), outputs full orbit trap in outTrap
vec4 gTrap;

float mapDE(vec3 p) {
  vec3 z = p;
  float dr = 1.0;
  float minR2 = max(uMinR * uMinR, 0.0225);
  const float fixedR2 = 1.0;
  float s = uScale;
  bool doTwist = uTwist > 0.001;
  mat2 rXY = doTwist ? rot2(uTwist) : mat2(1.0);
  mat2 rYZ = doTwist ? rot2(uTwist * 0.62) : mat2(1.0);

  vec4 trap = vec4(1e6);
  int maxIter = (uQual == 0) ? 11 : 13;

  for (int i = 0; i < 13; i++) {
    if (i >= maxIter) break;
    // Box fold
    z = clamp(z, -1.0, 1.0) * 2.0 - z;
    // Sphere fold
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
    if (doTwist) {
      z.xy = rXY * z.xy;
      z.yz = rYZ * z.yz;
    }
    z = z * s + p;
    dr = dr * abs(s) + 1.0;

    trap.x = min(trap.x, r2);
    trap.y = min(trap.y, abs(z.y));
    trap.z = min(trap.z, abs(z.x) + abs(z.z));
    trap.w = min(trap.w, length(z - vec3(0.65, 0.45, 0.65)));
    if (r2 > 256.0) break;
  }
  gTrap = trap;
  return (length(z) - 0.02) / abs(dr);
}

float mapFast(vec3 p) {
  vec3 z = p;
  float dr = 1.0;
  float minR2 = max(uMinR * uMinR, 0.0225);
  float s = uScale;
  bool doTwist = uTwist > 0.001;
  mat2 rXY = doTwist ? rot2(uTwist) : mat2(1.0);
  mat2 rYZ = doTwist ? rot2(uTwist * 0.62) : mat2(1.0);
  int maxIter = (uQual == 0) ? 11 : 13;
  for (int i = 0; i < 13; i++) {
    if (i >= maxIter) break;
    z = clamp(z, -1.0, 1.0) * 2.0 - z;
    float r2 = dot(z, z);
    if (r2 < minR2) {
      float t = 1.0 / minR2;
      z *= t; dr *= t;
    } else if (r2 < 1.0) {
      float t = 1.0 / r2;
      z *= t; dr *= t;
    }
    if (doTwist) {
      z.xy = rXY * z.xy;
      z.yz = rYZ * z.yz;
    }
    z = z * s + p;
    dr = dr * abs(s) + 1.0;
    if (r2 > 256.0) break;
  }
  return (length(z) - 0.02) / abs(dr);
}

vec3 calcNormal(vec3 p, float t) {
  float e = max(0.00055, t * 0.0011);
  vec2 k = vec2(1.0, -1.0);
  return normalize(
    k.xyy * mapFast(p + k.xyy * e) +
    k.yyx * mapFast(p + k.yyx * e) +
    k.yxy * mapFast(p + k.yxy * e) +
    k.xxx * mapFast(p + k.xxx * e)
  );
}

float calcAO(vec3 p, vec3 n) {
  float occ = 0.0;
  float sca = 1.0;
  for (int i = 0; i < 5; i++) {
    float h = 0.025 + 0.11 * float(i) / 4.0;
    float d = mapFast(p + h * n);
    occ += (h - d) * sca;
    sca *= 0.72;
  }
  return clamp(1.0 - 2.35 * occ, 0.08, 1.0);
}

float calcSoftShadow(vec3 ro, vec3 rd, float mint, float maxt, float k) {
  float res = 1.0;
  float t = mint;
  int steps = (uQual == 0) ? 14 : 24;
  for (int i = 0; i < 24; i++) {
    if (i >= steps) break;
    float h = mapFast(ro + rd * t);
    if (h < 0.0006) return 0.0;
    res = min(res, k * h / t);
    t += clamp(h, 0.02, 0.35);
    if (t > maxt) break;
  }
  return clamp(res, 0.0, 1.0);
}

struct PalColors {
  vec3 baseDark;
  vec3 midMetal;
  vec3 highlight;
  vec3 rim;
  vec3 glowCol;
  vec3 fogCol;
};

PalColors getPalette(int id) {
  PalColors c;
  if (id == 1) { // Phosphor Vault (desync.us)
    c.baseDark  = vec3(0.006, 0.028, 0.014);
    c.midMetal  = vec3(0.03, 0.26, 0.11);
    c.highlight = vec3(0.35, 1.00, 0.45);
    c.rim       = vec3(0.15, 0.95, 0.85);
    c.glowCol   = vec3(0.10, 0.95, 0.35);
    c.fogCol    = vec3(0.003, 0.014, 0.008);
  } else if (id == 2) { // Cathedral Ember
    c.baseDark  = vec3(0.03, 0.008, 0.008);
    c.midMetal  = vec3(0.32, 0.06, 0.025);
    c.highlight = vec3(1.00, 0.56, 0.16);
    c.rim       = vec3(1.00, 0.84, 0.45);
    c.glowCol   = vec3(1.00, 0.30, 0.06);
    c.fogCol    = vec3(0.018, 0.004, 0.004);
  } else if (id == 3) { // Cryo Chrome
    c.baseDark  = vec3(0.012, 0.022, 0.048);
    c.midMetal  = vec3(0.14, 0.30, 0.54);
    c.highlight = vec3(0.84, 0.95, 1.00);
    c.rim       = vec3(0.30, 0.84, 1.00);
    c.glowCol   = vec3(0.22, 0.72, 1.00);
    c.fogCol    = vec3(0.005, 0.012, 0.028);
  } else if (id == 4) { // Ultraviolet Relic
    c.baseDark  = vec3(0.022, 0.006, 0.052);
    c.midMetal  = vec3(0.28, 0.07, 0.48);
    c.highlight = vec3(0.95, 0.38, 0.92);
    c.rim       = vec3(0.22, 0.92, 1.00);
    c.glowCol   = vec3(0.72, 0.18, 1.00);
    c.fogCol    = vec3(0.012, 0.004, 0.028);
  } else { // 0: Gilded Obsidian
    c.baseDark  = vec3(0.018, 0.016, 0.024);
    c.midMetal  = vec3(0.34, 0.19, 0.07);
    c.highlight = vec3(1.00, 0.76, 0.28);
    c.rim       = vec3(0.18, 0.82, 1.00);
    c.glowCol   = vec3(1.00, 0.58, 0.16);
    c.fogCol    = vec3(0.006, 0.009, 0.020);
  }
  return c;
}

vec3 acesTone(vec3 x) {
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}
${GLSL_HEAT}
void main() {
  vec2 res = (uFullRes.x > 1.0) ? uFullRes : uResolution;
  vec2 frag = gl_FragCoord.xy + uTileOrigin + uJitter;
  vec2 uv = (frag - 0.5 * res) / min(res.x, res.y);

  // Camera basis
  vec3 ro = uCamPos;
  vec3 ta = uCamTarget;
  vec3 ww = normalize(ta - ro);
  vec3 uu = normalize(cross(ww, vec3(0.0, 1.0, 0.0)));
  vec3 vv = cross(uu, ww);
  float fov = 1.18;
  vec3 rd = normalize(uv.x * uu + uv.y * vv + fov * ww);

  PalColors pal = getPalette(uPal);

  // Dynamic cathedral key light & cool counter-fill
  float la = 0.55 + 0.18 * sin(uTime * 0.28);
  vec3 keyDir = normalize(vec3(cos(la) * 0.75, 0.72, sin(la) * 0.75));
  vec3 fillDir = normalize(vec3(-keyDir.x, -0.35, -keyDir.z));

  // Raymarch with volumetric shaft accumulation
  float t = 0.02;
  float maxT = 26.0;
  float hit = 0.0;
  float glowAcc = 0.0;
  float shaftAcc = 0.0;
  int maxSteps = (uQual == 0) ? 76 : ((uQual == 2) ? 120 : 96);
  // Step clamp when Fold Twist is non-zero: mitigates numerical overshoot; not a proof of a globally conservative estimator.
  float stepSafe = 0.88 / (1.0 + abs(uTwist) * 1.35);
  gSteps = 0;

  for (int i = 0; i < 120; i++) {
    if (i >= maxSteps) break;
    gSteps = i + 1;
    vec3 p = ro + rd * t;
    float d = mapDE(p);
    float eps = max(0.00045, t * 0.00095);

    // Volumetric glow near folded arches + directional light shafts
    float glowK = (uMat == 1) ? 0.38 : 1.0;
    float nearGlow = exp(-max(d, 0.0) * 20.0) / (1.0 + t * t * 0.14);
    glowAcc += nearGlow * 0.018 * glowK;
    float beam = pow(max(dot(rd, keyDir), 0.0), 5.0);
    float archWave = 0.5 + 0.5 * sin(p.x * 2.4 + p.y * 1.8 - uTime * 0.5);
    shaftAcc += (0.0022 + nearGlow * 0.024) * (0.18 + 0.82 * beam) * (0.45 + 0.55 * archWave) * exp(-t * 0.16) * glowK;

    if (d < eps) {
      hit = 1.0;
      break;
    }
    t += max(d * stepSafe, eps * 0.9);
    if (t > maxT) break;
  }

  // Deep atmospheric cathedral backdrop
  float skyGrad = clamp(0.5 + 0.5 * rd.y, 0.0, 1.0);
  float sunHalo = pow(max(dot(rd, keyDir), 0.0), 8.0);
  vec3 bg = mix(pal.fogCol * 0.5, pal.fogCol * 2.2 + pal.rim * 0.08, skyGrad)
          + pal.glowCol * sunHalo * (0.32 + 0.28 * uGlow);
  vec3 col = bg;

  if (hit > 0.5) {
    vec3 p = ro + rd * t;
    mapDE(p);
    vec4 trap = gTrap;
    vec3 n = calcNormal(p, t);
    float ao = calcAO(p, n);
    float sh = calcSoftShadow(p + n * 0.004, keyDir, 0.02, 4.5, 10.0);

    // Deep obsidian + burnished bronze + sharp gilded filigree from orbit traps
    float aoDeep = pow(ao, 1.75);
    float f1 = clamp(1.0 - exp(-trap.x * 1.1), 0.0, 1.0);
    float f2 = pow(clamp(exp(-trap.y * 3.8), 0.0, 1.0), 2.2);
    float f3 = pow(clamp(exp(-trap.z * 2.2), 0.0, 1.0), 2.0);
    float f4 = pow(clamp(exp(-trap.w * 3.2), 0.0, 1.0), 2.2);

    vec3 albedo = mix(pal.baseDark, pal.midMetal, f1 * 0.78 + 0.08);
    albedo = mix(albedo, pal.highlight, clamp(f2 * 0.55 + f4 * 0.45, 0.0, 0.85));
    albedo += pal.rim * f3 * 0.18;
    if (uMat == 1) {
      // Matte obsidian / restrained gold: keep recursive geometry readable.
      albedo = mix(pal.baseDark * 1.15, pal.midMetal * 0.55, f1 * 0.42 + 0.06);
      albedo = mix(albedo, pal.highlight * 0.55, clamp(f2 * 0.22 + f4 * 0.16, 0.0, 0.38));
    }

    // High-contrast cathedral lighting + crisp metallic specular
    float diffKey = max(dot(n, keyDir), 0.0);
    float diffFill = max(dot(n, fillDir), 0.0);
    vec3 hKey = normalize(keyDir - rd);
    vec3 hFill = normalize(fillDir - rd);
    float specPow = (uMat == 1) ? 18.0 : 56.0;
    float specKey = pow(max(dot(n, hKey), 0.0), specPow);
    float specFill = pow(max(dot(n, hFill), 0.0), 22.0);
    float fres = pow(1.0 - max(dot(n, -rd), 0.0), 4.2);
    float specAmt = (uMat == 1) ? 0.28 : 1.65;
    float fresAmt = (uMat == 1) ? 0.16 : 1.0;

    vec3 ref = reflect(rd, n);
    float refBand = smoothstep(-0.15, 0.75, ref.y);
    vec3 envRef = mix(pal.fogCol * 1.2, pal.rim * 0.75 + pal.highlight * 0.45, refBand);

    vec3 lit = albedo * (0.06 * aoDeep + 1.35 * diffKey * (0.08 + 0.92 * sh) * aoDeep);
    lit += albedo * pal.rim * 0.24 * diffFill * aoDeep;
    lit += mix(pal.highlight, vec3(1.0), 0.30) * specKey * (0.12 + 0.88 * sh) * specAmt;
    lit += pal.rim * specFill * 0.45 * aoDeep * ((uMat == 1) ? 0.25 : 1.0);
    lit += envRef * fres * (0.45 + 0.55 * aoDeep) * fresAmt;

    // Molten glowing filigree in deep arches
    float filigree = (uMat == 1) ? 0.28 : 1.0;
    lit += pal.glowCol * (f4 * 0.42 + f2 * 0.18) * uGlow * (0.35 + 0.65 * ao) * filigree;
    if (uMode == 1) {
      // Wider log trap / fold metrics across dark indigo -> teal -> amber.
      float foldT = clamp(log(1.0 + trap.x) / 2.65, 0.0, 1.0);
      float trapY = clamp(trap.y / 1.85, 0.0, 1.0);
      float trapZ = clamp(trap.z / 2.25, 0.0, 1.0);
      float trapW = clamp(trap.w / 2.40, 0.0, 1.0);
      float metric = clamp(0.34 * foldT + 0.24 * trapY + 0.22 * trapZ + 0.20 * trapW, 0.0, 1.0);
      metric = clamp((metric - 0.18) / 0.64, 0.0, 1.0);
      vec3 mathLo = vec3(0.03, 0.07, 0.32);
      vec3 mathMid = vec3(0.10, 0.72, 0.62);
      vec3 mathHi = vec3(0.95, 0.62, 0.16);
      vec3 mathCol = mix(mathLo, mathMid, smoothstep(0.0, 0.50, metric));
      mathCol = mix(mathCol, mathHi, smoothstep(0.38, 1.0, metric));
      float shade = ao * (0.35 + 0.65 * max(dot(n, keyDir), 0.0));
      lit = mathCol * shade;
    }

    if (uMode == 1) {
      col = lit;
    } else {
      float fog = 1.0 - exp(-t * t * 0.015);
      col = mix(lit, bg, clamp(fog, 0.0, 0.95));
    }
  } else if (uMode == 1) {
    col = pal.fogCol * 0.35;
  }

  // Add volumetric light shafts & arch glow. MATH / DEBUG skip glow washout.
  if (uMode == 0 && uHeat == 0) {
    col += pal.glowCol * glowAcc * 0.52 * uGlow;
    col += mix(pal.glowCol, pal.rim, 0.35) * shaftAcc * 1.05 * uGlow;
  }

  if (uHeat == 1 || uMode == 2) {
    col = heatRamp(float(gSteps) / float(max(maxSteps, 1)));
    fragColor = vec4(col, 1.0);
    return;
  }

  if (uMode == 1) {
    // MATH: diagnostic ramps straight to sRGB, no ACES or vignette.
    col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
    fragColor = vec4(col, 1.0);
    return;
  }

  // ACES filmic tone mapping + subtle radial vignette + gamma
  col = acesTone(col * 1.12);
  vec2 q = frag / res - 0.5;
  col *= clamp(1.08 - 0.55 * dot(q, q), 0.55, 1.0);
  col = pow(col, vec3(1.0 / 2.2));
  fragColor = vec4(col, 1.0);
}
`;

  const PALETTES = [
    { name: "Gilded Obsidian", stops: ["#0d0b0e", "#7a4f24", "#ffcc5c", "#47d6ff"] },
    { name: "Phosphor Vault",  stops: ["#05140a", "#0d6b2e", "#61ff7a", "#33f2d9"] },
    { name: "Cathedral Ember", stops: ["#140808", "#731f0f", "#ff9e38", "#ffdb8c"] },
    { name: "Cryo Chrome",     stops: ["#080f1f", "#3d70ad", "#d6f2ff", "#66d1ff"] },
    { name: "Ultraviolet Relic", stops: ["#0f051f", "#611f9e", "#f26beb", "#4deaff"] },
  ];

  let state = Object.assign({}, DEFAULTS);
  let simTime = 0;
  let uiVisible = true;
  const ZOOM_MIN = 0.45, ZOOM_MAX = 4.5;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const $ = (id) => host.querySelector("#" + id);

  const canvas = host.querySelector(".gl");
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
    fail("WebGL2 is not available in this browser.");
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
  let program;
  let vs = null, fs = null;
  try {
    program = gl.createProgram();
    vs = compile(gl.VERTEX_SHADER, VERT);
    fs = compile(gl.FRAGMENT_SHADER, FRAG);
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error("Program link error:\n" + gl.getProgramInfoLog(program));
    }
  } catch (e) { fail(String((e && e.message) || e)); program = null; }
  finally {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
  }
  gl.useProgram(program);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const U = {};
  ["uResolution","uTime","uCamPos","uCamTarget","uScale","uTwist","uMinR","uGlow","uPal","uQual",
   "uMode","uHeat","uMat","uJitter","uTileOrigin","uFullRes"]
    .forEach((n) => { U[n] = program ? gl.getUniformLocation(program, n) : null; });

  function isMobileViewport() {
    return window.innerWidth < 820 || (window.matchMedia && matchMedia("(pointer: coarse)").matches && window.innerWidth < 1100);
  }
  function effectiveQual() {
    if (state.qual === 1) return 0; // Fast
    if (state.qual === 2) return 2; // High
    return isMobileViewport() ? 0 : 1; // Auto
  }
  function effectiveDpr() {
    return nativeDpr(state.qual, { highCap: 2.0, autoCap: 1.5 });
  }

  const drs = createDrs({ isAuto: () => state.qual === 0, dragScale: 0.58 });
  bindSliderScale(drs, host, signal, () => { if (accum) accum.reset(); render(); });
  let gpuLoop = null;
  const inertia = createCameraInertia();
  let accum = null;
  try { accum = createAccum(gl); } catch (_) { accum = null; }
  let visMode = 0;
  let heatOn = false;
  let jitter = [0, 0];
  let tile = { x: 0, y: 0, fullW: 0, fullH: 0 };
  let chrome = null;
  let interacting = false;

  function resize() {
    const dpr = effectiveDpr() * drs.scale();
    applyCanvasSize(canvas, gl, dpr);
  }
  on(window, "resize", () => { resize(); if (accum) accum.reset(); render(); });

  function getCamera() {
    const p = VIEW_PRESETS[state.view] || VIEW_PRESETS[0];
    const t = simTime;
    const autoYaw = 0.16 * t;
    const autoPitch = 0.08 * Math.sin(t * 0.27);
    const autoBreath = 1.0 + 0.06 * Math.sin(t * 0.22);
    const yaw = p.yaw + state.yawOff + autoYaw;
    const pitch = clamp(p.pitch + state.pitchOff + autoPitch, -1.32, 1.32);
    const dist = clamp((p.dist / state.zoom) * autoBreath, 1.65, 13.5);
    const cp = Math.cos(pitch);
    const target = [p.target[0], p.target[1], p.target[2]];
    const pos = [
      target[0] + dist * cp * Math.sin(yaw),
      target[1] + dist * Math.sin(pitch),
      target[2] + dist * cp * Math.cos(yaw),
    ];
    return { pos, target };
  }

  function drawOnce() {
    gl.useProgram(program);
    const cam = getCamera();
    const fullW = tile.fullW || canvas.width;
    const fullH = tile.fullH || canvas.height;
    gl.uniform2f(U.uResolution, canvas.width, canvas.height);
    gl.uniform1f(U.uTime, simTime);
    gl.uniform3f(U.uCamPos, cam.pos[0], cam.pos[1], cam.pos[2]);
    gl.uniform3f(U.uCamTarget, cam.target[0], cam.target[1], cam.target[2]);
    gl.uniform1f(U.uScale, state.scale);
    gl.uniform1f(U.uTwist, state.twist);
    gl.uniform1f(U.uMinR, state.minR);
    gl.uniform1f(U.uGlow, state.glow);
    gl.uniform1i(U.uPal, state.pal | 0);
    gl.uniform1i(U.uQual, effectiveQual());
    gl.uniform1i(U.uMode, visMode | 0);
    gl.uniform1i(U.uHeat, heatOn ? 1 : 0);
    gl.uniform1i(U.uMat, state.mat | 0);
    gl.uniform2f(U.uJitter, jitter[0], jitter[1]);
    gl.uniform2f(U.uTileOrigin, tile.x, tile.y);
    gl.uniform2f(U.uFullRes, fullW, fullH);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function render(opt) {

    noteGpuDraw();
    if (!program || !alive) return;
    const tiling = opt && opt.tile;
    if (!tiling) resize();
    const settle = !interacting && drs.settled() && accum && !heatOn && visMode === 0 && !tiling;
    if (settle) {
      const s = accum.samples();
      jitter = s > 0 ? halton2(s + 1) : [0, 0];
      accum.captureCurr();
      drawOnce();
      accum.blendAndPresent();
    } else {
      jitter = [0, 0];
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      drawOnce();
      if (accum) accum.reset();
    }
    if (chrome) chrome.paintTelemetry();
  }

  // Animation loop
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
      interacting = true; drs.markInteract(); if (accum) accum.reset();
      syncUI(); render();
    } else if (!pointers.size) { interacting = false; drs.markSettle(); }
    const dt = clamp((now - lastT) / 1000, 0, 0.1);
    lastT = now;
    let dirty = false, zoomKey = false;
    if (keysHeld.has("ArrowUp"))   { state.zoom = clamp(state.zoom * Math.exp(0.90 * dt), ZOOM_MIN, ZOOM_MAX); dirty = true; zoomKey = true; }
    if (keysHeld.has("ArrowDown")) { state.zoom = clamp(state.zoom * Math.exp(-0.90 * dt), ZOOM_MIN, ZOOM_MAX); dirty = true; zoomKey = true; }
    if (state.anim && state.speed > 0) { simTime += dt * state.speed; dirty = true; interacting = true; drs.markInteract(); }
    drs.tick(now);
    if (!dirty && !interacting && accum && accum.needsMore() && drs.settled() && !heatOn && visMode === 0) {
      render();
    } else if (dirty) { if (zoomKey) syncUI(); render(); }
    if (!(state.anim && state.speed > 0) && !keysHeld.size) interacting = false;
  }

  // Pointer orbit & pinch zoom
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
    interacting = true; drs.markInteract(); if (accum) accum.reset();
  });
  on(canvas, "pointermove", (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    pointers.set(e.pointerId, cur);
    if (pointers.size === 1) {
      const k = 3.2 / Math.max(canvas.clientHeight, 320);
      state.yawOff -= (cur.x - prev.x) * k;
      state.pitchOff = clamp(state.pitchOff + (cur.y - prev.y) * k, -1.25, 1.25);
    } else if (pointers.size === 2 && lastPinch) {
      const p = pinchInfo();
      if (lastPinch.d > 0 && p.d > 0) {
        state.zoom = clamp(state.zoom * (p.d / lastPinch.d), ZOOM_MIN, ZOOM_MAX);
      }
      lastPinch = p;
    }
    syncUI(); render();
  });
  function endPointer(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinch = null;
    if (pointers.size === 0) { canvas.classList.remove("dragging"); interacting = false; drs.markSettle(); if (accum) accum.reset(); }
  }
  on(canvas, "pointerup", endPointer);
  on(canvas, "pointercancel", endPointer);
  on(canvas, "wheel", (e) => {
    e.preventDefault();
    let dy = e.deltaY;
    if (e.deltaMode === 1) dy *= 16; else if (e.deltaMode === 2) dy *= canvas.clientHeight;
    const factor = Math.exp(-dy * (e.ctrlKey ? 0.008 : 0.0014));
    state.zoom = clamp(state.zoom * factor, ZOOM_MIN, ZOOM_MAX);
    interacting = true; drs.markInteract(); if (accum) accum.reset();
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
      if (k === "v") { state.view = (state.view + 1) % VIEW_PRESETS.length; state.yawOff = 0; state.pitchOff = 0; state.zoom = 1; syncUI(); render(); toast("View: " + VIEW_PRESETS[state.view].name); }
    },
  });
  on(window, "keyup", (e) => { keysHeld.delete(e.key); });
  on(window, "blur", () => { keysHeld.clear(); });

  // URL hash state (shared helper): compact, defaults omitted, debounced replaceState.
  const hashState = createHashState({
    defaults: DEFAULTS,
    getState: () => state,
    delay: 200,
    fields: [
      { key: "view", hash: "v", type: "int", min: 0, max: VIEW_PRESETS.length - 1 },
      { key: "zoom", hash: "z", digits: 3, min: ZOOM_MIN, max: ZOOM_MAX },
      { key: "yawOff", hash: "yaw", digits: 3, min: -12, max: 12 },
      { key: "pitchOff", hash: "pit", digits: 3, min: -1.25, max: 1.25 },
      { key: "scale", hash: "sc", digits: 3, min: -2.6, max: -1.55 },
      { key: "twist", hash: "tw", digits: 3, min: 0, max: 1.2 },
      { key: "minR", hash: "mr", digits: 3, min: 0.15, max: 0.85 },
      { key: "glow", hash: "gl", digits: 2, min: 0, max: 2 },
      { key: "pal", hash: "pal", type: "int", min: 0, max: PALETTES.length - 1 },
      { key: "qual", hash: "q", type: "int", min: 0, max: 2 },
      { key: "mat", hash: "mt", type: "int", min: 0, max: 1 },
      { key: "speed", hash: "sp", digits: 2, min: 0, max: 2.5 },
      { key: "anim", hash: "anim", type: "bool" },
    ],
  });
  state = hashState.watch(state);
  function encodeHash() { return hashState.encode(); }
  function decodeHash() { hashState.decode(); }
  hashState.listen(() => {
    decodeHash();
    syncUI();
    resize();
    render();
  }, signal);

  // UI helpers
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
    syncUI(); render();
  }
  function resetAll() {
    Object.assign(state, DEFAULTS);
    simTime = 0;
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
    setR("scale", state.scale, state.scale.toFixed(2));
    setR("twist", state.twist, state.twist.toFixed(2) + " rad");
    setR("minR", state.minR, state.minR.toFixed(2));
    setR("glow", state.glow, Math.round(state.glow * 100) + "%");
    setR("speed", state.speed, state.speed.toFixed(2) + "x");

    const mark = (sel, onFn) => {
      host.querySelectorAll(sel).forEach((b) => {
        const pressed = !!onFn(b);
        b.setAttribute("aria-pressed", String(pressed));
        b.classList.toggle("active", pressed);
      });
    };
    mark("#viewSeg button", (b) => Number(b.dataset.view) === state.view);
    mark("#qualSeg button", (b) => Number(b.dataset.qual) === state.qual);
    mark("#matSeg button", (b) => Number(b.dataset.mat) === state.mat);
    mark("#palPresets button", (b) => Number(b.dataset.pal) === state.pal);
    mark("#modeViewSeg button", (b) => Number(b.dataset.vismode) === visMode);
    const pb = $("playBtn");
    if (pb) {
      pb.setAttribute("aria-pressed", String(state.anim));
      pb.textContent = state.anim ? "|| Pause" : "> Play";
    }
  }

  function bindUI() {
    // Palette buttons
    const palWrap = $("palPresets");
    palWrap.innerHTML = PALETTES.map((p, i) => {
      const grad = `linear-gradient(90deg, ${p.stops.join(",")})`;
      return `<button type="button" data-pal="${i}"><span class="swatch" style="background:${grad}"></span>${p.name}</button>`;
    }).join("");
    palWrap.querySelectorAll("button").forEach((b) => on(b, "click", () => {
      state.pal = Number(b.dataset.pal); syncUI(); render();
    }));

    host.querySelectorAll("#viewSeg button").forEach((b) => on(b, "click", () => {
      state.view = Number(b.dataset.view); state.yawOff = 0; state.pitchOff = 0; state.zoom = 1;
      syncUI(); render();
    }));
    host.querySelectorAll("#qualSeg button").forEach((b) => on(b, "click", () => {
      state.qual = Number(b.dataset.qual); syncUI(); render();
    }));
    host.querySelectorAll("#matSeg button").forEach((b) => on(b, "click", () => {
      state.mat = Number(b.dataset.mat); syncUI(); render();
    }));

    const bindRange = (name, fn) => {
      const el = host.querySelector(`[data-range="${name}"]`);
      if (el) on(el, "input", () => { fn(parseFloat(el.value)); syncUI(); render(); });
    };
    bindRange("zoom", (v) => { state.zoom = sliderToZoom(v); });
    bindRange("scale", (v) => { state.scale = v; });
    bindRange("twist", (v) => { state.twist = v; });
    bindRange("minR", (v) => { state.minR = v; });
    bindRange("glow", (v) => { state.glow = v; });
    bindRange("speed", (v) => { state.speed = v; });

    on($("playBtn"), "click", () => { state.anim = !state.anim; syncUI(); render(); });
    on($("resetViewBtn"), "click", () => { resetView(); toast("View reset"); });
    on($("resetAllBtn"), "click", () => { resetAll(); toast("All controls reset"); });
    on($("saveBtn"), "click", () => { saveHiRes(); });
    hashState.bindCopy($("linkBtn"), signal);

    on($("collapseBtn"), "click", () => { setCollapsed(!panel.classList.contains("collapsed")); });
    on($("hideBtn"), "click", () => setUIVisible(false));
    on($("showBtn"), "click", () => { setCollapsed(false); setUIVisible(true); });
    if (window.innerWidth < 700 && window.innerHeight > window.innerWidth) {
      setCollapsed(true);
    }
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
    toast("Exporting tiled PNG");
    try {
      const info = await exportTiledPNG({
        canvas, gl, slug: "mandelbox-cathedral", filename: stampName("mandelbox-cathedral"),
        renderTile: (t) => {
          tile = { x: t.tileX, y: t.tileY, fullW: t.fullW, fullH: t.fullH };
          render({ tile: true });
        },
        restore: () => { tile = { x: 0, y: 0, fullW: 0, fullH: 0 }; resize(); render(); },
      });
      toast("Saved PNG (" + info.width + "x" + info.height + ")");
    } catch (_) { toast("PNG export failed"); }
  }

  injectModePanel(host);
  updateHint(host);
  chrome = mountChrome(host, {
    signal,
    onMode: (m) => { visMode = m; if (accum) accum.reset(); render(); },
    onHeat: (v) => { heatOn = v; if (accum) accum.reset(); render(); },
    onToggleUI: () => setUIVisible(!uiVisible),
    getTelemetry: () => {
      const cam = getCamera();
      return "03 MANDELBOX  " + (["ART","MATH","DEBUG"][visMode]) +
        ((heatOn || visMode === 2) ? "  HEAT" : "") +
        "  twist " + state.twist.toFixed(2) +
        "  mat " + (state.mat ? "matte" : "metal") +
        "  drs " + drs.scale().toFixed(2) +
        "  cam " + cam.pos.map((n) => n.toFixed(2)).join(",");
    },
  });

  // Test / debug hook
  window.mandelbox = {
    state,
    render,
    simTime: () => simTime,
    snapshot: () => { render(); return canvas.toDataURL("image/png"); },
    glError: () => gl.getError(),
  };

  decodeHash();
  bindUI();
  syncUI();
  updateShowBtn();
  resize();
  render();
  bindCanvasInertia(canvas, inertia, signal);
  window.fractalsPerf = { accum: () => ({ n: accum ? accum.samples() : 0, max: accum ? accum.maxSamples() : 16 }) };
  gpuLoop = createGpuLoop({
    alive: () => alive,
    frame,
    shouldHalt: () => gpuIdleReady({
      drs,
      animating: !!(state.anim && state.speed > 0),
      interacting: interacting || keysHeld.size > 0,
      needsMore: !!(accum && accum.needsMore() && !heatOn && visMode === 0),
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
        if (accum) accum.dispose();
        if (program) gl.deleteProgram(program);
        if (vao) gl.deleteVertexArray(vao);
        const lose = gl && gl.getExtension("WEBGL_lose_context");
        if (lose) lose.loseContext();
      } catch (_) {}
      els.forEach((e) => e.remove());
      host.classList.remove("ui-hidden");
      if (window.mandelbox && window.mandelbox.state === state) delete window.mandelbox;
    },
  };
}
