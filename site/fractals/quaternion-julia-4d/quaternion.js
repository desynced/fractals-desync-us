/* 4D Quaternion Julia Sculpture - WebGL2 real-time raymarched 4D viewer for fractals.desync.us.
 * Genuine 4D quaternion Julia set q_{n+1} = q_n^2 + c with scalar derivative-growth DE (not the exact noncommutative Frechet derivative),
 * bounding-sphere acceleration, studio HDR chrome reflections, subsurface scattering glow,
 * and continuous 4D seed/W-slice morphing.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { PANEL_HTML } from "./panel.js?v=80";
import { GLSL_KERNEL_ROT2, GLSL_KERNEL_QUATERNION } from "../glsl-kernels.js?v=80";
import { createHashState } from "../hash-state.js?v=80";
import {
  createDrs, bindSliderScale, createGpuLoop, bindGpuWake, gpuIdleReady, createCameraInertia, bindCanvasInertia, noteGpuDraw, createAccum, nativeDpr, applyCanvasSize, bindStandardHotkeys,
  exportTiledPNG, stampName, toggleFullscreen, injectModePanel, mountChrome,
  updateHint, GLSL_HEAT, halton2,
} from "../engine.js?v=80";

export const VIEW_PRESETS = [
  { name: "Hero Sculpture", dist: 3.10, yaw: 0.62, pitch: 0.26, target: [0.52, 0.0, 0.0] },
  { name: "Crystal Core",   dist: 2.05, yaw: -0.45, pitch: 0.14, target: [0.48, 0.02, 0.0] },
  { name: "Side Crest",     dist: 2.70, yaw: 1.62, pitch: -0.22, target: [0.46, 0.0, 0.0] },
];

export const DEFAULTS = Object.freeze({
  view: 0, zoom: 1.0, yawOff: 0.0, pitchOff: 0.0,
  anim: true, speed: 1.0,
  phase: 2.55, wslice: 0.0, twist: 0.25, glass: 0.95,
  rotXW: 0.35, rotYW: 0.0, rotZW: 0.0, absorb: 0.40,
  pal: 0, qual: 0,
});

export function mount(host, opts = {}) {
  const MARKUP = `<canvas class="gl" aria-label="4D Quaternion Julia Sculpture raymarched fractal. Drag to orbit, scroll to zoom."></canvas>
<div class="viewer-bar">
  <button class="bar-btn back-btn" type="button" title="Back to the index (Esc)"><- index</button>
  <div class="bar-route"><span class="dim">fractals.desync.us</span><span class="sep">/</span><span class="route-slug">quaternion-julia-4d</span></div>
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
uniform float uPhase;
uniform float uWSlice;
uniform float uTwist;
uniform float uGlass;
uniform float uRotXW;
uniform float uRotYW;
uniform float uRotZW;
uniform float uAbsorb;
uniform int uPal;
uniform int uQual;
uniform int uMode;
uniform int uHeat;
uniform vec2 uJitter;
uniform vec2 uTileOrigin;
uniform vec2 uFullRes;
int gSteps;

${GLSL_KERNEL_ROT2}
${GLSL_KERNEL_QUATERNION}

// Curated 4D quaternion Julia constant loop - always rich, sculptural, never vanishes
vec4 getSeedC() {
  float a = uPhase + uTime * 0.24;
  return vec4(
    -0.36 + 0.22 * cos(a) + 0.06 * sin(2.0 * a),
     0.54 + 0.16 * sin(a),
     0.24 * cos(a + 1.15),
     0.22 * sin(a - 0.75)
  );
}

float getW() {
  return clamp(uWSlice + 0.08 * sin(uTime * 0.32), -0.68, 0.68);
}

vec4 gTrap;

vec4 givens4(vec4 q) {
  float c, s, a, b;
  c = cos(uRotXW); s = sin(uRotXW);
  a = c * q.x - s * q.w; b = s * q.x + c * q.w; q.x = a; q.w = b;
  c = cos(uRotYW); s = sin(uRotYW);
  a = c * q.y - s * q.w; b = s * q.y + c * q.w; q.y = a; q.w = b;
  c = cos(uRotZW); s = sin(uRotZW);
  a = c * q.z - s * q.w; b = s * q.z + c * q.w; q.z = a; q.w = b;
  return q;
}

float mapDE(vec3 p, vec4 c, float wVal) {
  if (uTwist > 0.001) {
    p.xz = rot2(uTwist * p.y * 0.85) * p.xz;
  }
  vec4 q = givens4(vec4(p, wVal));
  vec4 dq = vec4(1.0, 0.0, 0.0, 0.0);
  vec4 trap = vec4(1e6);
  float m2 = 0.0;
  int maxIter = (uQual == 0) ? 10 : 12;

  for (int i = 0; i < 12; i++) {
    if (i >= maxIter) break;
    // Scalar derivative-growth bound, not the exact noncommutative derivative Df_q[h] = qh + hq.
    dq = 2.0 * qMul(q, dq);
    q = qSquare(q) + c;
    m2 = dot(q, q);
    trap.x = min(trap.x, m2);
    trap.y = min(trap.y, abs(q.y) + abs(q.w));
    trap.z = min(trap.z, abs(q.x));
    trap.w = min(trap.w, length(q.xz));
    if (m2 > 16.0) break;
  }
  gTrap = trap;
  float r = sqrt(max(m2, 1e-12));
  float de = 0.5 * r * log(max(r, 1.00001)) / max(length(dq), 1e-10);
  // Conservative step scaling when helically twisted
  return de / (1.0 + 0.32 * uTwist);
}

float mapFast(vec3 p, vec4 c, float wVal) {
  if (uTwist > 0.001) {
    p.xz = rot2(uTwist * p.y * 0.85) * p.xz;
  }
  vec4 q = givens4(vec4(p, wVal));
  vec4 dq = vec4(1.0, 0.0, 0.0, 0.0);
  float m2 = 0.0;
  int maxIter = (uQual == 0) ? 10 : 12;
  for (int i = 0; i < 12; i++) {
    if (i >= maxIter) break;
    // Scalar derivative-growth bound, not the exact noncommutative derivative Df_q[h] = qh + hq.
    dq = 2.0 * qMul(q, dq);
    q = qSquare(q) + c;
    m2 = dot(q, q);
    if (m2 > 16.0) break;
  }
  float r = sqrt(max(m2, 1e-12));
  float de = 0.5 * r * log(max(r, 1.00001)) / max(length(dq), 1e-10);
  return de / (1.0 + 0.32 * uTwist);
}

vec2 intersectSphere(vec3 ro, vec3 rd, float rad) {
  float b = dot(ro, rd);
  float c = dot(ro, ro) - rad * rad;
  float h = b * b - c;
  if (h < 0.0) return vec2(-1.0);
  h = sqrt(h);
  return vec2(-b - h, -b + h);
}

vec3 calcNormal(vec3 p, float t, vec4 c, float wVal) {
  float e = max(0.00045, t * 0.0009);
  vec2 k = vec2(1.0, -1.0);
  return normalize(
    k.xyy * mapFast(p + k.xyy * e, c, wVal) +
    k.yyx * mapFast(p + k.yyx * e, c, wVal) +
    k.yxy * mapFast(p + k.yxy * e, c, wVal) +
    k.xxx * mapFast(p + k.xxx * e, c, wVal)
  );
}

float calcAO(vec3 p, vec3 n, vec4 c, float wVal) {
  float occ = 0.0;
  float sca = 1.0;
  for (int i = 0; i < 5; i++) {
    float h = 0.02 + 0.095 * float(i) / 4.0;
    float d = mapFast(p + h * n, c, wVal);
    occ += (h - d) * sca;
    sca *= 0.72;
  }
  return clamp(1.0 - 2.6 * occ, 0.1, 1.0);
}

float calcSoftShadow(vec3 ro, vec3 rd, float mint, float maxt, float k, vec4 c, float wVal) {
  float res = 1.0;
  float t = mint;
  int steps = (uQual == 0) ? 14 : 22;
  for (int i = 0; i < 22; i++) {
    if (i >= steps) break;
    float h = mapFast(ro + rd * t, c, wVal);
    if (h < 0.0004) return 0.0;
    res = min(res, k * h / t);
    t += clamp(h, 0.012, 0.18);
    if (t > maxt) break;
  }
  return clamp(res, 0.0, 1.0);
}

struct PalColors {
  vec3 coreDark;
  vec3 chromeMid;
  vec3 keyAccent;
  vec3 rimAccent;
  vec3 sssGlow;
  vec3 bgLow;
  vec3 bgHigh;
};

PalColors getPalette(int id) {
  PalColors p;
  if (id == 1) { // Phosphor Glass (desync.us)
    p.coreDark  = vec3(0.02, 0.07, 0.04);
    p.chromeMid = vec3(0.14, 0.56, 0.30);
    p.keyAccent = vec3(0.55, 1.00, 0.65);
    p.rimAccent = vec3(0.18, 0.96, 0.85);
    p.sssGlow   = vec3(0.18, 1.00, 0.42);
    p.bgLow     = vec3(0.008, 0.03, 0.015);
    p.bgHigh    = vec3(0.025, 0.09, 0.045);
  } else if (id == 2) { // Molten Ruby
    p.coreDark  = vec3(0.07, 0.015, 0.03);
    p.chromeMid = vec3(0.58, 0.10, 0.22);
    p.keyAccent = vec3(1.00, 0.72, 0.32);
    p.rimAccent = vec3(1.00, 0.25, 0.55);
    p.sssGlow   = vec3(1.00, 0.18, 0.32);
    p.bgLow     = vec3(0.028, 0.008, 0.014);
    p.bgHigh    = vec3(0.095, 0.022, 0.042);
  } else if (id == 3) { // Iridescent Pearl
    p.coreDark  = vec3(0.12, 0.13, 0.18);
    p.chromeMid = vec3(0.76, 0.80, 0.88);
    p.keyAccent = vec3(1.00, 0.84, 0.72);
    p.rimAccent = vec3(0.42, 0.90, 1.00);
    p.sssGlow   = vec3(0.95, 0.62, 0.96);
    p.bgLow     = vec3(0.02, 0.025, 0.045);
    p.bgHigh    = vec3(0.08, 0.09, 0.14);
  } else if (id == 4) { // Void Violet
    p.coreDark  = vec3(0.05, 0.02, 0.11);
    p.chromeMid = vec3(0.36, 0.16, 0.66);
    p.keyAccent = vec3(0.90, 0.45, 1.00);
    p.rimAccent = vec3(0.24, 0.92, 1.00);
    p.sssGlow   = vec3(0.68, 0.24, 1.00);
    p.bgLow     = vec3(0.018, 0.008, 0.042);
    p.bgHigh    = vec3(0.065, 0.025, 0.13);
  } else { // 0: Liquid Mercury
    p.coreDark  = vec3(0.02, 0.026, 0.042);
    p.chromeMid = vec3(0.32, 0.38, 0.48);
    p.keyAccent = vec3(1.00, 0.74, 0.38);
    p.rimAccent = vec3(0.16, 0.86, 1.00);
    p.sssGlow   = vec3(0.16, 0.78, 1.00);
    p.bgLow     = vec3(0.004, 0.007, 0.014);
    p.bgHigh    = vec3(0.018, 0.028, 0.048);
  }
  return p;
}

// Procedural studio HDR reflection environment
vec3 sampleStudioEnv(vec3 r, PalColors pal) {
  float h = clamp(0.5 + 0.5 * r.y, 0.0, 1.0);
  vec3 env = mix(pal.bgLow * 2.2, pal.bgHigh * 2.8, h);
  // Overhead studio softbox strip
  float softbox = smoothstep(0.62, 0.92, r.y) * (1.0 - smoothstep(0.05, 0.65, abs(r.x)));
  env += mix(vec3(1.0), pal.keyAccent, 0.35) * softbox * 1.8;
  // Side neon rim strips
  float rimA = pow(max(dot(r, normalize(vec3(0.85, 0.25, 0.45))), 0.0), 12.0);
  float rimB = pow(max(dot(r, normalize(vec3(-0.82, 0.18, -0.52))), 0.0), 10.0);
  env += pal.keyAccent * rimA * 1.35 + pal.rimAccent * rimB * 1.45;
  // Crisp horizon band
  float horiz = exp(-abs(r.y) * 9.0);
  env += mix(pal.rimAccent, pal.keyAccent, 0.5 + 0.5 * r.x) * horiz * 0.45;
  return env;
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

  vec3 ro = uCamPos;
  vec3 ta = uCamTarget;
  vec3 ww = normalize(ta - ro);
  vec3 uu = normalize(cross(ww, vec3(0.0, 1.0, 0.0)));
  vec3 vv = cross(uu, ww);
  float fov = 1.55;
  vec3 rd = normalize(uv.x * uu + uv.y * vv + fov * ww);

  PalColors pal = getPalette(uPal);
  vec4 seedC = getSeedC();
  float wVal = getW();

  // Deep studio gallery backdrop with subtle radial halo behind sculpture
  float bgGrad = clamp(0.50 + 0.55 * rd.y, 0.0, 1.0);
  float centerGlow = exp(-dot(uv, uv) * 3.0);
  vec3 bg = mix(pal.bgLow, pal.bgHigh, bgGrad)
          + pal.sssGlow * centerGlow * (0.035 + 0.055 * uGlass);

  // Bounding sphere intersection (R = 2.15)
  vec2 sph = intersectSphere(ro, rd, 2.15);
  vec3 col = bg;
  float haloAcc = 0.0;
  int maxSteps = (uQual == 0) ? 72 : ((uQual == 2) ? 116 : 94);
  gSteps = 0;

  if (sph.y > 0.0) {
    float t = max(sph.x, 0.02);
    float maxT = sph.y;
    float hit = 0.0;

    for (int i = 0; i < 116; i++) {
      if (i >= maxSteps) break;
      gSteps = i + 1;
      vec3 p = ro + rd * t;
      float d = mapDE(p, seedC, wVal);
      float eps = max(0.00038, t * 0.0008);
      haloAcc += exp(-max(d, 0.0) * 16.0) * 0.018;
      if (d < eps) {
        hit = 1.0;
        break;
      }
      t += max(d * 0.86, eps * 0.9);
      if (t > maxT) break;
    }

    if (hit > 0.5) {
      vec3 p = ro + rd * t;
      mapDE(p, seedC, wVal);
      vec4 trap = gTrap;
      vec3 n = calcNormal(p, t, seedC, wVal);
      float ao = calcAO(p, n, seedC, wVal);

      vec3 keyDir = normalize(vec3(0.68, 0.72, 0.42));
      vec3 rimDir = normalize(vec3(-0.78, 0.25, -0.58));
      float sh = calcSoftShadow(p + n * 0.003, keyDir, 0.015, 2.4, 12.0, seedC, wVal);

      // Orbit-trap iridescence + brushed chrome base
      float t1 = clamp(1.0 - exp(-trap.x * 2.2), 0.0, 1.0);
      float t2 = clamp(exp(-trap.y * 2.6), 0.0, 1.0);
      float t3 = clamp(exp(-trap.z * 3.0), 0.0, 1.0);
      vec3 baseCol = mix(pal.coreDark, pal.chromeMid, t1 * 0.85 + 0.15);
      baseCol = mix(baseCol, pal.keyAccent, t2 * 0.42);
      baseCol = mix(baseCol, pal.rimAccent, t3 * 0.35);

      // Specular & studio chrome reflections
      vec3 ref = reflect(rd, n);
      vec3 envRef = sampleStudioEnv(ref, pal);
      float ndv = max(dot(n, -rd), 0.0);
      float fres = mix(0.10, 1.0, pow(1.0 - ndv, 3.8));

      float diffKey = max(dot(n, keyDir), 0.0);
      float diffRim = max(dot(n, rimDir), 0.0);
      float specKey = pow(max(dot(n, normalize(keyDir - rd)), 0.0), 64.0);
      float specRim = pow(max(dot(n, normalize(rimDir - rd)), 0.0), 28.0);

      // Subsurface scattering (SSS) / internal backlit glass glow
      float sssLight = clamp(mapFast(p + keyDir * 0.16, seedC, wVal) / 0.16, 0.0, 1.0);
      float sssThin  = clamp(mapFast(p - n * 0.12, seedC, wVal) / 0.12 + 0.55, 0.0, 1.0);
      float backGlow = pow(clamp(dot(-rd, keyDir) * 0.5 + 0.5, 0.0, 1.0), 2.5);
      float sssAmt = (0.35 * sssLight + 0.55 * sssThin + 0.45 * backGlow) * (0.4 + 0.6 * (1.0 - ndv));

      // High-contrast liquid chrome + backlit subsurface glass
      float aoDeep = pow(ao, 1.65);
      float glassMix = clamp(uGlass * 0.5, 0.0, 1.0);
      vec3 chromeCol = baseCol * (0.06 * aoDeep + 0.78 * diffKey * (0.14 + 0.86 * sh) * aoDeep)
                     + baseCol * pal.rimAccent * 0.28 * diffRim * aoDeep
                     + envRef * fres * (0.55 + 0.45 * aoDeep)
                     + mix(vec3(1.0), pal.keyAccent, 0.30) * specKey * (0.18 + 0.82 * sh) * 1.75
                     + pal.rimAccent * specRim * 0.65;

      // Internal glass refraction tint + focused SSS glow on thin edges
      vec3 refr = refract(rd, n, 0.76);
      vec3 envRefr = sampleStudioEnv(refr, pal);
      vec3 glassCol = mix(chromeCol * 0.78, envRefr * (0.25 + 0.55 * pal.sssGlow), 0.32 * glassMix)
                    + pal.sssGlow * pow(sssAmt, 1.55) * (0.48 * uGlass) * (0.30 + 0.70 * t2)
                    + pal.rimAccent * pow(1.0 - ndv, 3.0) * 0.52 * uGlass;

      col = mix(chromeCol, glassCol, clamp(uGlass, 0.0, 1.0));

      if (uMode == 0 && uAbsorb > 0.001) {
        // ART only: mapFast is an unsigned DE, so hd > 0 everywhere and a hard
        // interior test never accumulates thickness. March the refracted ray
        // and score occupancy with a smooth density against the unsigned DE.
        vec3 absorbDir = refr;
        if (dot(absorbDir, absorbDir) < 1e-6) absorbDir = rd;
        float thickness = 0.0;
        float td = 0.025;
        vec3 origin = p - n * 0.005;
        for (int k = 0; k < 10; k++) {
          vec3 ip = origin + absorbDir * td;
          float hd = mapFast(ip, seedC, wVal);
          float inside = 1.0 - smoothstep(0.003, 0.028, hd);
          thickness += inside * 0.065;
          td += 0.045;
        }
        vec3 beer = exp(-vec3(0.45, 0.95, 1.45) * thickness * uAbsorb * 3.2);
        col *= beer;
        col += pal.sssGlow * (1.0 - beer.b) * 0.35 * uGlass;
      }
      if (uMode == 1) {
        // Non-clipping log trap / potential metric across indigo -> teal -> amber.
        float trapT = clamp(log(1.0 + 6.0 * trap.x) / 2.15, 0.0, 1.0);
        float potT = clamp(trap.y / 1.15, 0.0, 1.0);
        float axisT = clamp(trap.z / 0.85, 0.0, 1.0);
        float metric = clamp(0.30 * trapT + 0.38 * potT + 0.32 * axisT, 0.0, 1.0);
        metric = clamp((metric - 0.12) / 0.70, 0.0, 1.0);
        vec3 mathLo = vec3(0.04, 0.07, 0.32);
        vec3 mathMid = vec3(0.08, 0.55, 0.52);
        vec3 mathHi = vec3(0.92, 0.62, 0.16);
        vec3 mathCol = mix(mathLo, mathMid, smoothstep(0.0, 0.48, metric));
        mathCol = mix(mathCol, mathHi, smoothstep(0.36, 1.0, metric));
        float shade = ao * (0.35 + 0.65 * max(dot(n, keyDir), 0.0));
        col = mathCol * shade;
      }
    }
  }

  // Subtle luminous atmospheric aura around thin 4D edges. MATH / DEBUG skip glow wash.
  if (uMode == 0 && uHeat == 0) col += pal.sssGlow * haloAcc * (0.18 * uGlass);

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

  // ACES tone map + subtle studio vignette + gamma
  col = acesTone(col * 1.08);
  vec2 q = frag / res - 0.5;
  col *= clamp(1.06 - 0.52 * dot(q, q), 0.58, 1.0);
  col = pow(col, vec3(1.0 / 2.2));
  fragColor = vec4(col, 1.0);
}
`;

  const PALETTES = [
    { name: "Liquid Mercury",    stops: ["#0d0f14", "#8c9eb8", "#ffc775", "#3de0ff"] },
    { name: "Phosphor Glass",    stops: ["#05120a", "#248f4d", "#8cff9e", "#2ef5d9"] },
    { name: "Molten Ruby",       stops: ["#120408", "#941a38", "#ffb852", "#ff408c"] },
    { name: "Iridescent Pearl",  stops: ["#1f212e", "#c2cce0", "#ffd6b8", "#6be6ff"] },
    { name: "Void Violet",       stops: ["#0d051c", "#5c29a8", "#e673ff", "#3debff"] },
  ];

  let state = Object.assign({}, DEFAULTS);
  let simTime = 0;
  let uiVisible = true;
  const ZOOM_MIN = 0.45, ZOOM_MAX = 4.2;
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
  ["uResolution","uTime","uCamPos","uCamTarget","uPhase","uWSlice","uTwist","uGlass",
   "uRotXW","uRotYW","uRotZW","uAbsorb","uPal","uQual","uMode","uHeat","uJitter","uTileOrigin","uFullRes"]
    .forEach((n) => { U[n] = program ? gl.getUniformLocation(program, n) : null; });

  function isMobileViewport() {
    return window.innerWidth < 820 || (window.matchMedia && matchMedia("(pointer: coarse)").matches && window.innerWidth < 1100);
  }
  function effectiveQual() {
    if (state.qual === 1) return 0;
    if (state.qual === 2) return 2;
    return isMobileViewport() ? 0 : 1;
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
    applyCanvasSize(canvas, gl, effectiveDpr() * drs.scale());
  }
  on(window, "resize", () => { resize(); if (accum) accum.reset(); render(); });

  function getCamera() {
    const p = VIEW_PRESETS[state.view] || VIEW_PRESETS[0];
    const t = simTime;
    const yaw = p.yaw + state.yawOff + 0.22 * t;
    const pitch = clamp(p.pitch + state.pitchOff + 0.06 * Math.sin(t * 0.31), -1.32, 1.32);
    const dist = clamp(p.dist / state.zoom, 1.25, 7.5);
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
    gl.uniform2f(U.uResolution, canvas.width, canvas.height);
    gl.uniform1f(U.uTime, simTime);
    gl.uniform3f(U.uCamPos, cam.pos[0], cam.pos[1], cam.pos[2]);
    gl.uniform3f(U.uCamTarget, cam.target[0], cam.target[1], cam.target[2]);
    gl.uniform1f(U.uPhase, state.phase);
    gl.uniform1f(U.uWSlice, state.wslice);
    gl.uniform1f(U.uTwist, state.twist);
    gl.uniform1f(U.uGlass, state.glass);
    gl.uniform1f(U.uRotXW, state.rotXW);
    gl.uniform1f(U.uRotYW, state.rotYW);
    gl.uniform1f(U.uRotZW, state.rotZW);
    gl.uniform1f(U.uAbsorb, state.absorb);
    gl.uniform1i(U.uPal, state.pal | 0);
    gl.uniform1i(U.uQual, effectiveQual());
    gl.uniform1i(U.uMode, visMode | 0);
    gl.uniform1i(U.uHeat, heatOn ? 1 : 0);
    gl.uniform2f(U.uJitter, jitter[0], jitter[1]);
    gl.uniform2f(U.uTileOrigin, tile.x, tile.y);
    gl.uniform2f(U.uFullRes, tile.fullW || canvas.width, tile.fullH || canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function render(opt) {
    if (!program || !alive) return;
    noteGpuDraw();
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
    clock: { get: () => simTime, set: (t) => { simTime = t; } },
    defaults: DEFAULTS,
    getState: () => state,
    delay: 200,
    fields: [
      { key: "view", hash: "v", type: "int", min: 0, max: VIEW_PRESETS.length - 1 },
      { key: "zoom", hash: "z", digits: 3, min: ZOOM_MIN, max: ZOOM_MAX },
      { key: "yawOff", hash: "yaw", digits: 3, min: -12, max: 12 },
      { key: "pitchOff", hash: "pit", digits: 3, min: -1.25, max: 1.25 },
      { key: "phase", hash: "ph", digits: 3, min: 0, max: 6.283 },
      { key: "wslice", hash: "w", digits: 3, min: -0.55, max: 0.55 },
      { key: "twist", hash: "tw", digits: 2, min: 0, max: 2.2 },
      { key: "glass", hash: "gl", digits: 2, min: 0, max: 2 },
      { key: "rotXW", hash: "xw", digits: 3, min: -1.57, max: 1.57 },
      { key: "rotYW", hash: "yw", digits: 3, min: -1.57, max: 1.57 },
      { key: "rotZW", hash: "zw", digits: 3, min: -1.57, max: 1.57 },
      { key: "absorb", hash: "ab", digits: 2, min: 0, max: 2 },
      { key: "pal", hash: "pal", type: "int", min: 0, max: PALETTES.length - 1 },
      { key: "qual", hash: "q", type: "int", min: 0, max: 2 },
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
    setR("phase", state.phase, state.phase.toFixed(2) + " rad");
    setR("wslice", state.wslice, (state.wslice >= 0 ? "+" : "") + state.wslice.toFixed(2));
    setR("twist", state.twist, state.twist.toFixed(2));
    setR("glass", state.glass, Math.round(state.glass * 100) + "%");
    setR("rotXW", state.rotXW, state.rotXW.toFixed(2) + " rad");
    setR("rotYW", state.rotYW, state.rotYW.toFixed(2) + " rad");
    setR("rotZW", state.rotZW, state.rotZW.toFixed(2) + " rad");
    setR("absorb", state.absorb, state.absorb.toFixed(2));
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

    const bindRange = (name, fn) => {
      const el = host.querySelector(`[data-range="${name}"]`);
      if (el) on(el, "input", () => { fn(parseFloat(el.value)); syncUI(); render(); });
    };
    bindRange("zoom", (v) => { state.zoom = sliderToZoom(v); });
    bindRange("phase", (v) => { state.phase = v; });
    bindRange("wslice", (v) => { state.wslice = v; });
    bindRange("twist", (v) => { state.twist = v; });
    bindRange("glass", (v) => { state.glass = v; });
    bindRange("rotXW", (v) => { state.rotXW = v; });
    bindRange("rotYW", (v) => { state.rotYW = v; });
    bindRange("rotZW", (v) => { state.rotZW = v; });
    bindRange("absorb", (v) => { state.absorb = v; });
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
        canvas, gl, slug: "quaternion-julia-4d", filename: stampName("quaternion-julia-4d"),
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
    getTelemetry: () => "04 JULIA  " + (["ART","MATH","DEBUG"][visMode]) +
      ((heatOn || visMode === 2) ? "  HEAT" : "") +
      "  XW " + state.rotXW.toFixed(2) + " YW " + state.rotYW.toFixed(2) +
      " ZW " + state.rotZW.toFixed(2) + "  absorb " + state.absorb.toFixed(2) +
      "  drs " + drs.scale().toFixed(2),
  });

  // Test / debug hook
  window.quatJulia = {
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
        if (gl && !gl.isContextLost()) {
          const lose = gl.getExtension("WEBGL_lose_context");
          if (lose) lose.loseContext();
        }
        if (canvas) { canvas.width = 0; canvas.height = 0; }
      } catch (_) {}
      els.forEach((e) => e.remove());
      host.classList.remove("ui-hidden");
      if (window.quatJulia && window.quatJulia.state === state) delete window.quatJulia;
    },
  };
}
