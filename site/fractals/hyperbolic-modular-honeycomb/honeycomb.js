/* Hyperbolic H3 Modular Honeycomb (06) - WebGL2 raymarched arithmetic geodesic labyrinth.
 * Upper half-space H^3 (z > 0) folded by the Picard modular group PSL(2, Z[i]):
 * Gaussian-integer lattice translations, unit-sphere inversion, and fundamental
 * domain reflections. A second mode extrudes the PSL(2, Z) modular tessellation as
 * a slice. Ford spheres and a cusp horosphere sit on the ideal boundary.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { PANEL_HTML } from "./panel.js?v=80";
import { createHashState } from "../hash-state.js?v=80";
import {
  createDrs, bindSliderScale, createGpuLoop, bindGpuWake, gpuIdleReady, createCameraInertia, bindCanvasInertia, noteGpuDraw, createAccum, nativeDpr, applyCanvasSize, bindStandardHotkeys,
  exportTiledPNG, stampName, toggleFullscreen, injectModePanel, mountChrome,
  updateHint, GLSL_HEAT, halton2,
} from "../engine.js?v=80";

export const VIEW_PRESETS = [
  { name: "Arch Nave",      dist: 3.55, yaw: 0.00, pitch: 0.22, target: [0.00, 0.55, 0.98], group: 0, cusp: 0.52 },
  { name: "Cusp Floor",     dist: 2.80, yaw: -0.08, pitch: 0.10, target: [0.00, 0.20, 0.46], group: 0, cusp: 0.88 },
  { name: "Infinity Vault", dist: 2.40, yaw: 0.10, pitch: 1.08, target: [0.00, 0.00, 0.72], group: 0, cusp: 0.34 },
  { name: "Modular Slice",  dist: 3.20, yaw: 0.00, pitch: 0.16, target: [0.00, 0.70, 0.98], group: 1, cusp: 0.46 },
  { name: "Ford Field",     dist: 2.70, yaw: -0.10, pitch: 0.12, target: [0.00, 0.15, 0.44], group: 0, cusp: 0.98 },
];

export const DEFAULTS = Object.freeze({
  view: 0, zoom: 1.0, yawOff: 0.0, pitchOff: 0.0,
  anim: true, speed: 0.85,
  group: 0, thick: 0.050, cusp: 0.52, twist: 0.03, metric: 1.00, glow: 1.10,
  pal: 0, qual: 0, mat: 0,
});

export function mount(host, opts = {}) {
  const MARKUP = `<canvas class="gl" aria-label="Hyperbolic H3 Modular Honeycomb raymarched arithmetic geodesic labyrinth. Drag to orbit, scroll to zoom."></canvas>
<div class="viewer-bar">
  <button class="bar-btn back-btn" type="button" title="Back to the index (Esc)"><- index</button>
  <div class="bar-route"><span class="dim">fractals.desync.us</span><span class="sep">/</span><span class="route-slug">hyperbolic-modular-honeycomb</span></div>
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
uniform float uThick;
uniform float uCusp;
uniform float uTwist;
uniform float uMetric;
uniform float uGlow;
uniform int uPal;
uniform int uQual;
uniform int uMode;
uniform int uHeat;
uniform int uMat;
uniform int uGroup;
uniform vec2 uJitter;
uniform vec2 uTileOrigin;
uniform vec2 uFullRes;
int gSteps;
float gFold;
float gCuspH;
vec3 gFoldP;

mat2 rot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

float mapScene(vec3 p) {
  float metric = max(uMetric, 0.40);
  vec3 q = p;
  q.z = max(q.z, 0.014);
  q /= metric;

  float tw = uTwist * log(max(q.z, 0.08));
  q.xy = rot2(tw) * q.xy;

  float scale = 1.0;
  float folds = 0.0;
  bool picard = (uGroup == 0);

  for (int i = 0; i < 10; i++) {
    if (picard) {
      q.x -= floor(q.x + 0.5);
      q.y -= floor(q.y + 0.5);
      q.x = abs(q.x);
      q.y = abs(q.y);
    } else {
      q.x -= floor(q.x + 0.5);
      q.x = abs(q.x);
    }
    float r2 = picard ? dot(q, q) : (q.x * q.x + q.z * q.z);
    if (r2 < 1.0) {
      float inv = 1.0 / max(r2, 1e-5);
      if (picard) q *= inv;
      else { q.x *= inv; q.z *= inv; }
      scale *= inv;
      folds += 1.0;
    } else {
      break;
    }
  }

  gFold = folds;
  gFoldP = q;
  gCuspH = max(p.z, 0.014);

  float thick = max(uThick, 0.010);
  float rad = length(q);
  float dBound;
  float dEdge;
  if (picard) {
    dBound = min(min(0.5 - q.x, 0.5 - q.y), rad - 1.0);
    float dVert = length(q.xy - vec2(0.5, 0.5));
    float dArcX = length(vec2(rad - 1.0, q.x - 0.5));
    float dArcY = length(vec2(rad - 1.0, q.y - 0.5));
    dEdge = min(dVert, min(dArcX, dArcY));
  } else {
    dBound = min(0.5 - q.x, length(q.xz) - 1.0);
    dEdge = min(abs(q.x - 0.5), abs(length(q.xz) - 1.0));
  }

  // Opaque wall membranes would fill the corridor, so the labyrinth is the
  // geodesic 1-skeleton: vertical posts and hemispherical arches.
  float d = dEdge - thick;
  d = d / max(scale, 1e-4);
  d *= metric;

  if (uCusp > 0.02) {
    float fordR = mix(0.08, 0.34, clamp(uCusp, 0.0, 1.0));
    float dFord;
    if (picard) {
      vec2 cell = p.xy / metric;
      cell -= floor(cell + 0.5);
      dFord = length(vec3(cell, p.z / metric - fordR)) - fordR;
    } else {
      float cx = p.x / metric;
      cx -= floor(cx + 0.5);
      dFord = length(vec2(cx, p.z / metric - fordR)) - fordR;
    }
    dFord *= metric;
    d = min(d, dFord);
  }

  return d;
}

float mapFast(vec3 p) {
  return mapScene(p);
}

vec3 calcNormal(vec3 p, float t) {
  float e = max(0.00055, t * 0.00105);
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
    float h = 0.022 + 0.10 * float(i) / 4.0;
    float d = mapFast(p + h * n);
    occ += (h - d) * sca;
    sca *= 0.72;
  }
  return clamp(1.0 - 2.30 * occ, 0.08, 1.0);
}

float calcSoftShadow(vec3 ro, vec3 rd, float mint, float maxt, float k) {
  float res = 1.0;
  float t = mint;
  int steps = (uQual == 0) ? 12 : 20;
  for (int i = 0; i < 20; i++) {
    if (i >= steps) break;
    float h = mapFast(ro + rd * t);
    if (h < 0.0006) return 0.0;
    res = min(res, k * h / t);
    t += clamp(h, 0.018, 0.32);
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
  if (id == 1) {
    c.baseDark  = vec3(0.006, 0.026, 0.014);
    c.midMetal  = vec3(0.03, 0.24, 0.10);
    c.highlight = vec3(0.38, 1.00, 0.48);
    c.rim       = vec3(0.16, 0.95, 0.82);
    c.glowCol   = vec3(0.12, 0.95, 0.38);
    c.fogCol    = vec3(0.003, 0.014, 0.008);
  } else if (id == 2) {
    c.baseDark  = vec3(0.028, 0.010, 0.006);
    c.midMetal  = vec3(0.34, 0.08, 0.03);
    c.highlight = vec3(1.00, 0.58, 0.18);
    c.rim       = vec3(1.00, 0.84, 0.42);
    c.glowCol   = vec3(1.00, 0.32, 0.08);
    c.fogCol    = vec3(0.016, 0.005, 0.003);
  } else if (id == 3) {
    c.baseDark  = vec3(0.010, 0.020, 0.046);
    c.midMetal  = vec3(0.12, 0.28, 0.52);
    c.highlight = vec3(0.86, 0.95, 1.00);
    c.rim       = vec3(0.28, 0.82, 1.00);
    c.glowCol   = vec3(0.22, 0.70, 1.00);
    c.fogCol    = vec3(0.004, 0.010, 0.026);
  } else if (id == 4) {
    c.baseDark  = vec3(0.020, 0.006, 0.048);
    c.midMetal  = vec3(0.26, 0.07, 0.46);
    c.highlight = vec3(0.95, 0.40, 0.92);
    c.rim       = vec3(0.24, 0.90, 1.00);
    c.glowCol   = vec3(0.70, 0.18, 1.00);
    c.fogCol    = vec3(0.012, 0.004, 0.026);
  } else {
    c.baseDark  = vec3(0.012, 0.010, 0.016);
    c.midMetal  = vec3(0.28, 0.16, 0.05);
    c.highlight = vec3(1.00, 0.74, 0.28);
    c.rim       = vec3(0.18, 0.72, 0.95);
    c.glowCol   = vec3(0.95, 0.52, 0.14);
    c.fogCol    = vec3(0.001, 0.002, 0.006);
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

  vec3 ro = uCamPos;
  vec3 ta = uCamTarget;
  vec3 ww = normalize(ta - ro);
  vec3 uu = normalize(cross(ww, vec3(0.0, 0.0, 1.0)));
  vec3 vv = cross(uu, ww);
  float fov = 1.16;
  vec3 rd = normalize(uv.x * uu + uv.y * vv + fov * ww);

  PalColors pal = getPalette(uPal);

  float la = 0.62 + 0.16 * sin(uTime * 0.24);
  vec3 keyDir = normalize(vec3(cos(la) * 0.72, sin(la) * 0.72, 0.78));
  vec3 fillDir = normalize(vec3(-keyDir.x, -keyDir.y, 0.22));

  float t = 0.02;
  float maxT = 26.0;
  float hit = 0.0;
  float glowAcc = 0.0;
  float cuspAcc = 0.0;
  int maxSteps = (uQual == 0) ? 72 : ((uQual == 2) ? 112 : 90);
  float stepSafe = 0.86 / (1.0 + abs(uTwist) * 1.15);
  gSteps = 0;
  gFold = 0.0;
  gCuspH = 1.0;

  for (int i = 0; i < 112; i++) {
    if (i >= maxSteps) break;
    gSteps = i + 1;
    vec3 p = ro + rd * t;
    if (p.z < 0.008 && rd.z < 0.0) break;
    float d = mapScene(p);
    // Gently grow the hit epsilon with ray distance so grazing corridors
    // do not over-refine distant silhouettes.
    float eps = max(0.00042, t * 0.00090) * (1.0 + t * 0.028);

    float glowK = (uMat == 3) ? 0.36 : 1.0;
    float nearGlow = exp(-max(d, 0.0) * 22.0) / (1.0 + t * t * 0.16);
    glowAcc += nearGlow * 0.016 * glowK;
    float cuspBand = exp(-abs(p.z - mix(0.06, 0.22, uCusp)) * 14.0) * uCusp;
    cuspAcc += cuspBand * 0.008 * exp(-t * 0.16) * glowK;

    if (d < eps) {
      hit = 1.0;
      break;
    }
    t += max(d * stepSafe, eps * 0.9);
    if (t > maxT) break;
    // Distance fog ~98% opaque: remaining corridor samples cannot change ART.
    float fogSat = 1.0 - exp(-t * t * 0.008 - (1.0 - clamp(p.z * 0.55, 0.0, 1.0)) * 0.08);
    if (fogSat >= 0.98) break;
  }

  float skyGrad = clamp(0.42 + 0.58 * rd.z, 0.0, 1.0);
  float sunHalo = pow(max(dot(rd, keyDir), 0.0), 8.0);
  float floorGlow = pow(max(-rd.z, 0.0), 2.4);
  vec3 bg = mix(pal.fogCol * 0.45, pal.fogCol * 2.4 + pal.rim * 0.07, skyGrad)
          + pal.glowCol * sunHalo * (0.28 + 0.26 * uGlow)
          + pal.rim * floorGlow * 0.10;
  vec3 col = bg;

  if (hit > 0.5) {
    vec3 p = ro + rd * t;
    mapScene(p);
    float foldT = clamp(gFold / 7.0, 0.0, 1.0);
    float cuspT = clamp(-log(max(gCuspH, 0.03)) / 3.6, 0.0, 1.0);
    float metricT = clamp((1.0 / max(gCuspH, 0.05)) / 7.5, 0.0, 1.0);
    vec3 n = calcNormal(p, t);
    float ao = calcAO(p, n);
    float sh = calcSoftShadow(p + n * 0.004, keyDir, 0.02, 4.2, 10.0);

    float aoDeep = pow(ao, 1.70);
    float fordMask = 0.0;
    if (uCusp > 0.02) {
      float fordR = mix(0.08, 0.34, clamp(uCusp, 0.0, 1.0));
      float dFord;
      if (uGroup == 0) {
        vec2 cell = p.xy / max(uMetric, 0.40);
        cell -= floor(cell + 0.5);
        dFord = abs(length(vec3(cell, p.z / max(uMetric, 0.40) - fordR)) - fordR);
      } else {
        float cx = p.x / max(uMetric, 0.40);
        cx -= floor(cx + 0.5);
        dFord = abs(length(vec2(cx, p.z / max(uMetric, 0.40) - fordR)) - fordR);
      }
      fordMask = 1.0 - smoothstep(0.0, 0.030, dFord);
    }
    float horoMask = exp(-abs(p.z - mix(0.06, 0.22, uCusp)) * 16.0) * uCusp;

    vec3 albedo = mix(pal.baseDark, pal.midMetal, 0.22 + 0.50 * foldT);
    albedo = mix(albedo, pal.highlight, clamp(0.22 + 0.58 * (1.0 - cuspT), 0.0, 0.90));
    albedo += pal.rim * (0.12 + 0.24 * metricT);
    albedo = mix(albedo, pal.glowCol, fordMask * 0.62 + horoMask * 0.18);
    if (uMat == 3) {
      albedo = mix(pal.baseDark * 1.12, pal.midMetal * 0.50, 0.18 + 0.28 * foldT);
      albedo = mix(albedo, pal.highlight * 0.52, 0.12 + 0.22 * (1.0 - cuspT));
    }

    float diffKey = max(dot(n, keyDir), 0.0);
    float diffFill = max(dot(n, fillDir), 0.0);
    vec3 hKey = normalize(keyDir - rd);
    vec3 hFill = normalize(fillDir - rd);
    float specPow = (uMat == 3) ? 16.0 : ((uMat == 2) ? 72.0 : 54.0);
    float specKey = pow(max(dot(n, hKey), 0.0), specPow);
    float specFill = pow(max(dot(n, hFill), 0.0), 22.0);
    float fres = pow(1.0 - max(dot(n, -rd), 0.0), 4.0);
    float specAmt = (uMat == 3) ? 0.26 : ((uMat == 2) ? 1.85 : 1.55);
    float fresAmt = (uMat == 3) ? 0.16 : 1.0;

    vec3 ref = reflect(rd, n);
    float refBand = smoothstep(-0.20, 0.80, ref.z);
    vec3 envRef = mix(pal.fogCol * 1.2, pal.rim * 0.72 + pal.highlight * 0.42, refBand);

    vec3 lit = albedo * (0.06 * aoDeep + 1.38 * diffKey * (0.08 + 0.92 * sh) * aoDeep);
    lit += albedo * pal.rim * 0.22 * diffFill * aoDeep;
    lit += mix(pal.highlight, vec3(1.0), 0.28) * specKey * (0.12 + 0.88 * sh) * specAmt;
    lit += pal.rim * specFill * 0.42 * aoDeep * ((uMat == 3) ? 0.22 : 1.0);
    lit += envRef * fres * (0.42 + 0.58 * aoDeep) * fresAmt;
    lit += pal.glowCol * (fordMask * 0.55 + horoMask * 0.22) * uGlow * (0.40 + 0.60 * ao);

    float fog = 1.0 - exp(-t * t * 0.008 - (1.0 - clamp(p.z * 0.55, 0.0, 1.0)) * 0.08);
    col = mix(lit, bg, clamp(fog, 0.0, 0.88));
  }

  // ART keeps volumetric glow; MATH / DEBUG skip it so false-color and heat stay readable.
  if (uMode == 0 && uHeat == 0) {
    col += pal.glowCol * glowAcc * 0.28 * uGlow;
    col += mix(pal.glowCol, pal.rim, 0.40) * cuspAcc * 0.55 * uGlow;
  }

  if (uMode == 1 && uHeat == 0) {
    // MATH is applied after base lighting / fog / glow so later writes cannot hide it.
    float foldT = 0.0;
    float cuspT = 0.0;
    float metricT = 0.0;
    float fordMask = 0.0;
    if (hit > 0.5) {
      vec3 p = ro + rd * t;
      mapScene(p);
      foldT = clamp(gFold / 7.0, 0.0, 1.0);
      cuspT = clamp(-log(max(gCuspH, 0.03)) / 3.6, 0.0, 1.0);
      metricT = clamp((1.0 / max(gCuspH, 0.05)) / 7.5, 0.0, 1.0);
      if (uCusp > 0.02) {
        float fordR = mix(0.08, 0.34, clamp(uCusp, 0.0, 1.0));
        if (uGroup == 0) {
          vec2 cell = p.xy / max(uMetric, 0.40);
          cell -= floor(cell + 0.5);
          fordMask = 1.0 - smoothstep(0.0, 0.030, abs(length(vec3(cell, p.z / max(uMetric, 0.40) - fordR)) - fordR));
        } else {
          float cx = p.x / max(uMetric, 0.40);
          cx -= floor(cx + 0.5);
          fordMask = 1.0 - smoothstep(0.0, 0.030, abs(length(vec2(cx, p.z / max(uMetric, 0.40) - fordR)) - fordR));
        }
      }
    } else {
      cuspT = clamp(-rd.z, 0.0, 1.0);
    }
    vec3 mathCol = mix(vec3(0.03, 0.07, 0.32), vec3(0.15, 0.85, 1.00), foldT);
    mathCol = mix(mathCol, vec3(1.00, 0.28, 0.08), cuspT);
    mathCol += vec3(0.95, 0.90, 0.20) * metricT * 0.55;
    mathCol = mix(mathCol, vec3(0.20, 1.00, 0.45), fordMask * 0.70);
    // The derivative must run on both sides of the hit mask.
    float oct = log2(max((ro + rd * t).z, 1e-4));
    float aa = max(fwidth(oct), 1e-4);
    if (hit > 0.5) {
      vec3 p = ro + rd * t;
      vec3 n = calcNormal(p, t);
      // Fresnel edge lift separates overlapping navy posts in the upper viewport.
      float fres = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
      mathCol += vec3(0.16, 0.38, 0.52) * fres * 0.42;
      // Upper half-space height is p.z. Octave horosphere contours at z = 1, 2, 4, ...
      float dOct = abs(fract(oct + 0.5) - 0.5);
      float contour = 1.0 - smoothstep(0.0, aa * 1.35, dOct);
      mathCol += vec3(0.42, 0.78, 0.95) * contour * 0.20;
    }
    // MATH: diagnostic ramps straight to sRGB, no ACES or vignette.
    mathCol = pow(clamp(mathCol, 0.0, 1.0), vec3(1.0 / 2.2));
    fragColor = vec4(mathCol, 1.0);
    return;
  }

  if (uHeat == 1 || uMode == 2) {
    col = heatRamp(float(gSteps) / float(max(maxSteps, 1)));
    fragColor = vec4(col, 1.0);
    return;
  }

  col = acesTone(col * 1.08);
  vec2 q = frag / res - 0.5;
  col *= clamp(1.08 - 0.55 * dot(q, q), 0.55, 1.0);
  col = pow(col, vec3(1.0 / 2.2));
  fragColor = vec4(col, 1.0);
}
`;

  const PALETTES = [
    { name: "Gilded Arch",     stops: ["#0d0b0e", "#7a4f24", "#ffcc5c", "#47d6ff"] },
    { name: "Phosphor Vault",  stops: ["#05140a", "#0d6b2e", "#61ff7a", "#33f2d9"] },
    { name: "Cusp Ember",      stops: ["#140808", "#731f0f", "#ff9e38", "#ffdb8c"] },
    { name: "Ice Geodesic",    stops: ["#080f1f", "#3d70ad", "#d6f2ff", "#66d1ff"] },
    { name: "Ultraviolet Cusp", stops: ["#0f051f", "#611f9e", "#f26beb", "#4deaff"] },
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
  ["uResolution","uTime","uCamPos","uCamTarget","uThick","uCusp","uTwist","uMetric","uGlow",
   "uPal","uQual","uMode","uHeat","uMat","uGroup","uJitter","uTileOrigin","uFullRes"]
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
    const dpr = effectiveDpr() * drs.scale();
    applyCanvasSize(canvas, gl, dpr);
  }
  on(window, "resize", () => { resize(); if (accum) accum.reset(); render(); });

  function getCamera() {
    const p = VIEW_PRESETS[state.view] || VIEW_PRESETS[0];
    const t = simTime;
    const autoYaw = 0.08 * t;
    const autoPitch = 0.06 * Math.sin(t * 0.25);
    const autoBreath = 1.0 + 0.05 * Math.sin(t * 0.20);
    const yaw = p.yaw + state.yawOff + autoYaw;
    const pitch = clamp(p.pitch + state.pitchOff + autoPitch, -0.15, 1.28);
    const dist = clamp((p.dist / state.zoom) * autoBreath, 1.15, 12.0);
    const cp = Math.cos(pitch);
    const target = [p.target[0], p.target[1], Math.max(p.target[2], 0.28)];
    const pos = [
      target[0] + dist * cp * Math.sin(yaw),
      target[1] + dist * cp * Math.cos(yaw),
      Math.max(target[2] + dist * Math.sin(pitch), 0.22),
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
    gl.uniform1f(U.uThick, state.thick);
    gl.uniform1f(U.uCusp, state.cusp);
    gl.uniform1f(U.uTwist, state.twist);
    gl.uniform1f(U.uMetric, state.metric);
    gl.uniform1f(U.uGlow, state.glow);
    gl.uniform1i(U.uPal, state.pal | 0);
    gl.uniform1i(U.uQual, effectiveQual());
    gl.uniform1i(U.uMode, visMode | 0);
    gl.uniform1i(U.uHeat, heatOn ? 1 : 0);
    gl.uniform1i(U.uMat, state.mat | 0);
    gl.uniform1i(U.uGroup, state.group | 0);
    gl.uniform2f(U.uJitter, jitter[0], jitter[1]);
    gl.uniform2f(U.uTileOrigin, tile.x, tile.y);
    gl.uniform2f(U.uFullRes, fullW, fullH);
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
      state.pitchOff = clamp(state.pitchOff + (cur.y - prev.y) * k, -0.35, 1.20);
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
      if (k === "v") { applyView((state.view + 1) % VIEW_PRESETS.length); toast("View: " + VIEW_PRESETS[state.view].name); }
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
      { key: "view", hash: "v", type: "int", min: 0, max: VIEW_PRESETS.length - 1 },
      { key: "zoom", hash: "z", digits: 3, min: ZOOM_MIN, max: ZOOM_MAX },
      { key: "yawOff", hash: "yaw", digits: 3, min: -12, max: 12 },
      { key: "pitchOff", hash: "pit", digits: 3, min: -0.35, max: 1.20 },
      { key: "group", hash: "g", type: "int", min: 0, max: 1 },
      { key: "thick", hash: "th", digits: 3, min: 0.012, max: 0.12 },
      { key: "cusp", hash: "cu", digits: 2, min: 0, max: 1 },
      { key: "twist", hash: "tw", digits: 3, min: 0, max: 1.2 },
      { key: "metric", hash: "ms", digits: 2, min: 0.55, max: 1.65 },
      { key: "glow", hash: "gl", digits: 2, min: 0, max: 2 },
      { key: "pal", hash: "pal", type: "int", min: 0, max: PALETTES.length - 1 },
      { key: "qual", hash: "q", type: "int", min: 0, max: 2 },
      { key: "mat", hash: "mt", type: "int", min: 0, max: 3 },
      { key: "speed", hash: "sp", digits: 2, min: 0, max: 2.5 },
      { key: "anim", hash: "anim", type: "bool" },
    ],
  });
  state = hashState.watch(state);
  function decodeHash() { hashState.decode(); }
  hashState.listen(() => {
    decodeHash();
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
    syncUI(); render();
  }
  function applyView(idx) {
    const p = VIEW_PRESETS[idx] || VIEW_PRESETS[0];
    state.view = idx;
    state.group = p.group;
    state.cusp = p.cusp;
    state.yawOff = 0; state.pitchOff = 0; state.zoom = 1;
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
    setR("thick", state.thick, state.thick.toFixed(3));
    setR("cusp", state.cusp, state.cusp.toFixed(2));
    setR("twist", state.twist, state.twist.toFixed(2));
    setR("metric", state.metric, state.metric.toFixed(2));
    setR("glow", state.glow, Math.round(state.glow * 100) + "%");
    setR("speed", state.speed, state.speed.toFixed(2) + "x");

    const mark = (sel, on) => {
      host.querySelectorAll(sel).forEach((b) => {
        const pressed = !!on(b);
        b.setAttribute("aria-pressed", pressed ? "true" : "false");
        b.classList.toggle("active", pressed);
      });
    };
    mark("#viewSeg button", (b) => Number(b.dataset.view) === state.view);
    mark("#groupSeg button", (b) => Number(b.dataset.group) === state.group);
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
    const palWrap = $("palPresets");
    palWrap.innerHTML = PALETTES.map((p, i) => {
      const grad = `linear-gradient(90deg, ${p.stops.join(",")})`;
      return `<button type="button" data-pal="${i}" aria-pressed="false"><span class="swatch" style="background:${grad}"></span>${p.name}</button>`;
    }).join("");
    palWrap.querySelectorAll("button").forEach((b) => on(b, "click", () => {
      state.pal = Number(b.dataset.pal); syncUI(); render();
    }));

    host.querySelectorAll("#viewSeg button").forEach((b) => on(b, "click", () => {
      applyView(Number(b.dataset.view));
    }));
    host.querySelectorAll("#groupSeg button").forEach((b) => on(b, "click", () => {
      state.group = Number(b.dataset.group); syncUI(); render();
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
    bindRange("thick", (v) => { state.thick = v; });
    bindRange("cusp", (v) => { state.cusp = v; });
    bindRange("twist", (v) => { state.twist = v; });
    bindRange("metric", (v) => { state.metric = v; });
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
        canvas, gl, slug: "hyperbolic-modular-honeycomb", filename: stampName("hyperbolic-modular-honeycomb"),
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
    onMode: (m) => { visMode = m; if (accum) accum.reset(); syncUI(); render(); },
    onHeat: (v) => { heatOn = v; if (accum) accum.reset(); syncUI(); render(); },
    onToggleUI: () => setUIVisible(!uiVisible),
    getTelemetry: () => {
      const cam = getCamera();
      return "06 HYPERBOLIC  " + (["ART","MATH","DEBUG"][visMode]) +
        ((heatOn || visMode === 2) ? "  HEAT" : "") +
        "  " + (state.group ? "PSL(2,Z)" : "PSL(2,Z[i])") +
        "  thick " + state.thick.toFixed(3) +
        "  cusp " + state.cusp.toFixed(2) +
        "  metric " + state.metric.toFixed(2) +
        "  drs " + drs.scale().toFixed(2) +
        "  cam " + cam.pos.map((n) => n.toFixed(2)).join(",");
    },
  });

  window.hyperbolicHoneycomb = {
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
      if (window.hyperbolicHoneycomb && window.hyperbolicHoneycomb.state === state) delete window.hyperbolicHoneycomb;
    },
  };
}
