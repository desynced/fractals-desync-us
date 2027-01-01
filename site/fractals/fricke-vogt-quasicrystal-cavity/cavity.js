/* Fricke-Vogt / KKT Quasicrystal Cavity (10) - WebGL2 raymarched invariant cubic.
 * Level set I(x,y,z) = x^2 + y^2 + z^2 - 2xyz - 1 = C, clipped by |p| <= R.
 * Surface hits iterate the Fibonacci trace map T(x,y,z) = (y, z, 2yz - x)
 * and accumulate a local Lyapunov stretch of the surface-tangent Jacobian.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { PANEL_HTML } from "./panel.js?v=80";
import { GLSL_KERNEL_FRICKE_VOGT } from "../glsl-kernels.js?v=80";
import { createHashState } from "../hash-state.js?v=80";
import {
  createDrs, bindSliderScale, createGpuLoop, bindGpuWake, gpuIdleReady, createCameraInertia, bindCanvasInertia, noteGpuDraw, createAccum, nativeDpr, applyCanvasSize, bindStandardHotkeys,
  exportTiledPNG, stampName, toggleFullscreen, injectModePanel, mountChrome,
  updateHint, GLSL_HEAT, GLSL_SAFEGUARDED_BISECT, GLSL_DOUBLE_FLOAT, halton2,
} from "../engine.js?v=80";

export const VIEW_PRESETS = [
  { name: "Cayley Pinch (V = 0)", invC: 0.00, clipR: 2.45, dist: 4.55, yaw: 0.72, pitch: 0.38, target: [0.00, 0.00, 0.00], zoom: 1.00 },
  { name: "Quasicrystal Cavity (V = 0.45)", invC: 0.2025, clipR: 2.55, dist: 4.70, yaw: 0.68, pitch: 0.34, target: [0.00, 0.00, 0.00], zoom: 1.00 },
  { name: "Closed Pillow (C = -0.22)", invC: -0.22, clipR: 2.35, dist: 4.20, yaw: 0.80, pitch: 0.30, target: [0.00, 0.00, 0.00], zoom: 1.00 },
  { name: "Deep Throat Zoom", invC: 0.45, clipR: 2.70, dist: 2.20, yaw: 0.78, pitch: 0.52, target: [1.12, 1.12, 1.12], zoom: 1.28 },
];

export const DEFAULTS = Object.freeze({
  view: 0, zoom: 1.0, yawOff: 0.0, pitchOff: 0.0,
  anim: true, speed: 0.55,
  invC: 0.00, depth: 14, clipR: 2.45, phase: 0.18, glass: 0.92,
  singul: true, breath: false,
  pal: 0, qual: 0,
});

export function mount(host, opts = {}) {
  const MARKUP = `<canvas class="gl" aria-label="Fricke-Vogt Quasicrystal Cavity raymarched invariant cubic surface. Drag to orbit, scroll to zoom."></canvas>
<div class="viewer-bar">
  <button class="bar-btn back-btn" type="button" title="Back to the index (Esc)"><- index</button>
  <div class="bar-route"><span class="dim">fractals.desync.us</span><span class="sep">/</span><span class="route-slug">fricke-vogt-quasicrystal-cavity</span></div>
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
uniform float uInvC;
uniform float uClipR;
uniform float uDepth;
uniform float uPhase;
uniform float uGlass;
uniform int uSingul;
uniform int uPal;
uniform int uQual;
uniform int uMode;
uniform int uHeat;
uniform vec2 uJitter;
uniform vec2 uTileOrigin;
uniform vec2 uFullRes;
int gSteps;
float gEscape;
float gLyap;
float gGrad;

${GLSL_KERNEL_FRICKE_VOGT}

vec3 surfaceNormal(vec3 p, vec3 rd) {
  vec3 g = gradI(p);
  float glen = length(g);
  vec3 n;
  if (glen < 1e-5) {
    // Cayley pinch / singular level: fall back to a stable radial direction.
    n = length(p) > 1e-6 ? normalize(p) : vec3(0.0, 1.0, 0.0);
  } else {
    n = g / glen;
  }
  if (dot(n, rd) > 0.0) n = -n;
  return n;
}

float fieldF(vec3 p) {
  return invariantI(p) - uInvC;
}

float shellDE(vec3 p) {
  vec3 g = gradI(p);
  float de = abs(fieldF(p)) / max(length(g), 0.12);
  float clip = length(p) - uClipR;
  if (clip > 0.0) de = max(de, clip);
  return de;
}

vec2 intersectSphere(vec3 ro, vec3 rd, float rad) {
  float b = dot(ro, rd);
  float c = dot(ro, ro) - rad * rad;
  float h = b * b - c;
  if (h < 0.0) return vec2(1.0, -1.0);
  h = sqrt(h);
  return vec2(-b - h, -b + h);
}

vec3 cayleyPoint(int i) {
  if (i == 0) return vec3(1.0, 1.0, 1.0);
  if (i == 1) return vec3(1.0, -1.0, -1.0);
  if (i == 2) return vec3(-1.0, 1.0, -1.0);
  return vec3(-1.0, -1.0, 1.0);
}

float cayleyCollar(vec3 p) {
  float m = 0.0;
  for (int i = 0; i < 4; i++) {
    float d = length(p - cayleyPoint(i));
    m = max(m, 1.0 - smoothstep(0.0, 0.028, abs(d - 0.22)));
  }
  return clamp(m, 0.0, 1.0);
}

vec3 applyCayleyMarkers(vec3 col, vec3 ro, vec3 rd, bool hit, float tHit, vec3 pHit) {
  vec3 gold = vec3(1.00, 0.78, 0.28);
  vec3 amber = vec3(1.00, 0.58, 0.10);
  float tSurf = hit ? tHit : 1.0e5;
  if (hit) {
    col = mix(col, gold, cayleyCollar(pHit) * 0.62);
  }
  for (int i = 0; i < 4; i++) {
    vec3 c = cayleyPoint(i);
    float tPt = dot(c - ro, rd);
    if (tPt <= 0.0) continue;
    float dRay = length(cross(c - ro, rd));
    float vis = (tPt < tSurf) ? 1.0 : 0.25;
    float core = 1.0 - smoothstep(0.028, 0.045, dRay);
    float ring = 1.0 - smoothstep(0.0, 0.016, abs(dRay - 0.14));
    float glow = exp(-dRay * dRay / 0.018);
    col = mix(col, gold, clamp(core * vis, 0.0, 1.0));
    col += amber * ring * 0.95 * vis;
    col += gold * glow * 0.28 * vis;
  }
  return col;
}

void traceMap(vec3 p, vec3 n, out float escapeNu, out float lyap) {
  int nIter = int(clamp(floor(uDepth + 0.5), 4.0, 24.0));
  vec3 q = p;
  vec3 ref = abs(n.y) < 0.92 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 v = cross(n, ref);
  float vn = length(v);
  v = (vn > 1e-5) ? (v / vn) : vec3(1.0, 0.0, 0.0);
  float ph = uPhase * 6.2831853;
  vec3 t2 = normalize(cross(n, v));
  v = normalize(cos(ph) * v + sin(ph) * t2);

  float escR = 12.0;
  escapeNu = float(nIter);
  lyap = 0.0;
  int used = 0;
  bool escaped = false;
  float trap = 1e3;
  for (int i = 0; i < 24; i++) {
    if (i >= nIter) break;
    float x = q.x, y = q.y, z = q.z;
    vec3 dv = vec3(
      v.y,
      v.z,
      -v.x + 2.0 * z * v.y + 2.0 * y * v.z
    );
    float stretch = max(length(dv), 1e-8);
    lyap += log(stretch);
    v = dv / stretch;
    q = vec3(y, z, 2.0 * y * z - x);
    used = i + 1;
    float mx = max(abs(q.x), max(abs(q.y), abs(q.z)));
    trap = min(trap, abs(mx - 1.0));
    if (mx > escR) {
      float lg = log2(max(mx, 2.0));
      float lgR = log2(escR);
      escapeNu = float(i) + 1.0 - log2(max(lg / max(lgR, 1e-4), 1e-4));
      escapeNu = max(escapeNu, 0.0);
      escaped = true;
      break;
    }
  }
  if (!escaped) {
    // For traces that survive the iteration budget, fold a smooth trap into
    // the escape coordinate so the closed pillow still shows nested bands.
    escapeNu = float(nIter) * (0.42 + 0.58 * clamp(trap * 1.8, 0.0, 1.0));
  }
  lyap = lyap / float(max(used, 1));
}

struct PalColors {
  vec3 bg;
  vec3 ceramic;
  vec3 glaze;
  vec3 iridA;
  vec3 iridB;
  vec3 smoke;
};

PalColors getPalette(int id) {
  PalColors c;
  if (id == 1) {
    c.bg      = vec3(0.020, 0.024, 0.031);
    c.ceramic = vec3(0.10, 0.11, 0.13);
    c.glaze   = vec3(0.42, 0.46, 0.52);
    c.iridA   = vec3(0.55, 0.62, 0.78);
    c.iridB   = vec3(0.86, 0.78, 0.58);
    c.smoke   = vec3(0.028, 0.030, 0.036);
  } else if (id == 2) {
    c.bg      = vec3(0.020, 0.024, 0.031);
    c.ceramic = vec3(0.22, 0.14, 0.06);
    c.glaze   = vec3(0.78, 0.58, 0.22);
    c.iridA   = vec3(0.98, 0.82, 0.38);
    c.iridB   = vec3(0.92, 0.46, 0.16);
    c.smoke   = vec3(0.040, 0.030, 0.018);
  } else if (id == 3) {
    c.bg      = vec3(0.020, 0.024, 0.031);
    c.ceramic = vec3(0.08, 0.14, 0.28);
    c.glaze   = vec3(0.22, 0.42, 0.78);
    c.iridA   = vec3(0.38, 0.72, 0.98);
    c.iridB   = vec3(0.18, 0.38, 0.86);
    c.smoke   = vec3(0.024, 0.034, 0.055);
  } else {
    c.bg      = vec3(0.020, 0.024, 0.031);
    c.ceramic = vec3(0.62, 0.66, 0.70);
    c.glaze   = vec3(0.86, 0.90, 0.94);
    c.iridA   = vec3(0.42, 0.86, 0.78);
    c.iridB   = vec3(0.92, 0.62, 0.86);
    c.smoke   = vec3(0.030, 0.034, 0.042);
  }
  return c;
}

vec3 acesTone(vec3 x) {
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

vec3 studioEnv(vec3 r, PalColors pal) {
  float h = clamp(0.5 + 0.5 * r.y, 0.0, 1.0);
  vec3 env = mix(pal.smoke * 1.4, pal.glaze * 0.55, h);
  float box = smoothstep(0.55, 0.92, r.y) * (1.0 - smoothstep(0.08, 0.70, abs(r.x)));
  env += pal.glaze * box * 1.15;
  float rimA = pow(max(dot(r, normalize(vec3(0.82, 0.28, 0.46))), 0.0), 14.0);
  float rimB = pow(max(dot(r, normalize(vec3(-0.78, 0.16, -0.54))), 0.0), 12.0);
  env += pal.iridA * rimA * 0.85 + pal.iridB * rimB * 0.70;
  env += pal.iridA * exp(-abs(r.y) * 8.0) * 0.18;
  return env;
}

vec3 debugRamp(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.04, 0.10, 0.42);
  vec3 c1 = vec3(0.10, 0.82, 0.92);
  vec3 c2 = vec3(0.98, 0.86, 0.14);
  vec3 c3 = vec3(0.92, 0.12, 0.08);
  if (t < 0.33) return mix(c0, c1, t / 0.33);
  if (t < 0.66) return mix(c1, c2, (t - 0.33) / 0.33);
  return mix(c2, c3, (t - 0.66) / 0.34);
}

${GLSL_HEAT}
${GLSL_SAFEGUARDED_BISECT}
${GLSL_DOUBLE_FLOAT}

bool marchSurface(vec3 ro, vec3 rd, int maxSteps, out float tHit, out vec3 pHit) {
  float clipR = max(uClipR, 1.20);
  vec2 sph = intersectSphere(ro, rd, clipR);
  tHit = 0.0;
  pHit = ro;
  if (sph.y < 0.02) return false;
  float t = max(sph.x, 0.012);
  float tMax = sph.y;
  vec3 p = ro + rd * t;
  float fPrev = fieldF(p);
  float tPrev = t;
  gSteps = 0;

  for (int i = 0; i < 160; i++) {
    if (i >= maxSteps) break;
    gSteps = i + 1;
    p = ro + rd * t;
    float f = fieldF(p);
    vec3 g = gradI(p);
    float glen = length(g);
    float de = abs(f) / max(glen, 0.12);
    float stepSafe = (glen < 0.28) ? 0.42 : 0.68;
    float step = clamp(de * stepSafe, 0.00085, 0.078);

    bool crossed = bracketCrossed(fPrev, f);
    if (crossed) {
      float ta = tPrev;
      float tb = t;
      float fa = fPrev;
      for (int k = 0; k < 6; k++) {
        float tm = 0.5 * (ta + tb);
        float fm = fieldF(ro + rd * tm);
        bisectAdvance(ta, tb, fa, tm, fm);
      }
      tHit = 0.5 * (ta + tb);
      pHit = ro + rd * tHit;
      if (length(pHit) <= clipR + 0.012) return true;
      return false;
    }

    // Non-crossing rays: a loose near-zero test plus unbracketed bisection
    // snaps to t and paints a false grazing hit just before silhouette edges.
    bool nearZero = abs(f) < max(0.00018, 0.00045 * max(glen, 0.12));
    if (nearZero) {
      float tRef = t;
      float dfdt = dot(g, rd);
      float denom = f - fPrev;
      if (abs(dfdt) > 1.0e-4) {
        tRef = t - f / dfdt;
      } else if (abs(denom) > 1.0e-8) {
        tRef = t - f * (t - tPrev) / denom;
      }
      tRef = clamp(tRef, tPrev, t);
      vec3 pRef = ro + rd * tRef;
      float fRef = fieldF(pRef);
      if ((fPrev * fRef) <= 0.0) {
        float ta = tPrev;
        float tb = tRef;
        float fa = fPrev;
        for (int k = 0; k < 10; k++) {
          float tm = 0.5 * (ta + tb);
          float fm = fieldF(ro + rd * tm);
          if (fa * fm <= 0.0) {
            tb = tm;
          } else {
            ta = tm;
            fa = fm;
          }
        }
        tHit = 0.5 * (ta + tb);
        pHit = ro + rd * tHit;
        if (length(pHit) <= clipR + 0.012) return true;
        return false;
      }
      float glenRef = length(gradI(pRef));
      float epsRef = max(0.00018, 0.00045 * max(glenRef, 0.12));
      if (abs(fRef) < epsRef) {
        tHit = tRef;
        pHit = pRef;
        if (length(pHit) <= clipR + 0.012) return true;
        return false;
      }
    }

    tPrev = t;
    fPrev = f;
    t += step;
    if (t > tMax) break;
  }
  return false;
}

void main() {
  vec2 res = (uFullRes.x > 1.0) ? uFullRes : uResolution;
  vec2 frag = gl_FragCoord.xy + uTileOrigin + uJitter;
  vec2 uv = (frag - 0.5 * res) / min(res.x, res.y);

  vec3 ro = uCamPos;
  vec3 ta = uCamTarget;
  vec3 ww = normalize(ta - ro);
  vec3 uu = normalize(cross(ww, vec3(0.0, 1.0, 0.0)));
  vec3 vv = cross(uu, ww);
  float fov = 1.42;
  vec3 rd = normalize(uv.x * uu + uv.y * vv + fov * ww);

  PalColors pal = getPalette(uPal);
  vec3 keyDir = normalize(vec3(0.62, 0.74, 0.38));
  vec3 fillDir = normalize(vec3(-0.70, 0.22, -0.48));

  float bgGrad = clamp(0.48 + 0.52 * rd.y, 0.0, 1.0);
  vec3 bg = mix(pal.bg, pal.smoke, bgGrad);
  bg += pal.iridA * exp(-dot(uv, uv) * 2.6) * 0.025;
  vec3 col = bg;

  int maxSteps = (uQual == 0) ? 78 : ((uQual == 2) ? 148 : 108);
  gSteps = 0;
  gEscape = 0.0;
  gLyap = 0.0;
  gGrad = 1.0;

  float tHit;
  vec3 pHit;
  bool hit = marchSurface(ro, rd, maxSteps, tHit, pHit);

  if (hit) {
    vec3 p = pHit;
    vec3 g = gradI(p);
    gGrad = length(g);
    vec3 n = surfaceNormal(p, rd);

    float escapeNu, lyap;
    traceMap(p, n, escapeNu, lyap);
    gEscape = escapeNu;
    gLyap = lyap;

    float depthN = max(uDepth, 1.0);
    float escT = clamp(escapeNu / depthN, 0.0, 1.0);
    float lyapT = clamp((lyap + 0.05) / 1.45, 0.0, 1.0);
    float band = abs(fract(escapeNu * 0.92 + uPhase) - 0.5) * 2.0;
    float ridge = 1.0 - smoothstep(0.0, 0.16, band);
    float ndvRaw = max(dot(n, -rd), 0.0);
    float ndv = max(ndvRaw, 0.035);
    float fres = pow(1.0 - ndv, 3.4);
    float graze = smoothstep(0.0, 0.18, ndvRaw);
    float wrapKey = max((dot(n, keyDir) + 0.42) / 1.42, 0.0);
    float wrapFill = max((dot(n, fillDir) + 0.42) / 1.42, 0.0);
    float diffKey = mix(wrapKey, max(dot(n, keyDir), 0.0), graze);
    float diffFill = mix(wrapFill, max(dot(n, fillDir), 0.0), graze);
    float specKey = pow(max(dot(n, normalize(keyDir - rd)), 0.0), 72.0);
    float specFill = pow(max(dot(n, normalize(fillDir - rd)), 0.0), 28.0);

    vec3 irid = 0.5 + 0.5 * cos(6.2831853 * (ndv * 1.35 + escT * 0.85 + lyapT * 0.40 + uPhase + vec3(0.00, 0.31, 0.67)));
    vec3 albedo = mix(pal.ceramic, pal.glaze, 0.28 + 0.46 * (1.0 - escT));
    albedo = mix(albedo, pal.iridA, lyapT * 0.42);
    albedo = mix(albedo, pal.iridB, ridge * 0.48);
    albedo = mix(albedo, irid, clamp(uGlass * 0.22, 0.0, 0.62));
    albedo *= 0.82 + 0.18 * (1.0 - ridge);

    vec3 ref = reflect(rd, n);
    vec3 envRef = studioEnv(ref, pal);
    vec3 refr = refract(rd, n, 0.78);
    if (dot(refr, refr) < 1e-6) refr = rd;
    vec3 envRefr = studioEnv(refr, pal);

    float glassMix = clamp(uGlass * 0.5, 0.0, 1.0);
    vec3 ceramic = albedo * (0.10 + 0.78 * diffKey + 0.22 * diffFill);
    ceramic += pal.glaze * specKey * 1.15;
    ceramic += pal.iridA * specFill * 0.42;
    ceramic += envRef * mix(0.08, 1.0, fres) * (0.42 + 0.38 * glassMix);

    vec3 glassCol = mix(ceramic * 0.82, envRefr * (0.35 + 0.45 * pal.glaze), 0.34 * glassMix);
    glassCol += irid * fres * 0.55 * uGlass;
    glassCol += pal.iridB * pow(1.0 - ndv, 2.4) * 0.22 * uGlass;
    col = mix(ceramic, glassCol, clamp(uGlass, 0.0, 1.0));

    float clipEdge = 1.0 - smoothstep(0.0, 0.035, abs(length(p) - uClipR));
    col = mix(col, pal.glaze * 0.85 + pal.iridA * 0.25, clipEdge * 0.55);

    if (uMode == 1) {
      vec3 mathLo = vec3(0.05, 0.07, 0.34);
      vec3 mathMid = vec3(0.08, 0.58, 0.54);
      vec3 mathHi = vec3(0.94, 0.64, 0.16);
      vec3 mathCol = mix(mathLo, mathMid, smoothstep(0.0, 0.50, lyapT));
      mathCol = mix(mathCol, mathHi, smoothstep(0.38, 1.0, lyapT));
      float shade = 0.35 + 0.65 * diffKey;
      col = mathCol * shade;
    }
  } else if (uMode == 1) {
    col = vec3(0.015, 0.018, 0.030);
  }

  if (uHeat == 1 || uMode == 2) {
    float heatT = hit ? (float(gSteps) / float(max(maxSteps, 1))) : 0.04;
    if (hit) {
      float sing = 1.0 - clamp(gGrad / 1.15, 0.0, 1.0);
      heatT = clamp(heatT + sing * 0.42, 0.0, 1.0);
    }
    col = debugRamp(heatT);
    fragColor = vec4(col, 1.0);
    return;
  }

  if (uSingul == 1) {
    col = applyCayleyMarkers(col, ro, rd, hit, tHit, pHit);
  }

  if (uMode == 1) {
    col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
    fragColor = vec4(col, 1.0);
    return;
  }

  col = acesTone(col * 1.06);
  vec2 q = frag / res - 0.5;
  col *= clamp(1.06 - 0.50 * dot(q, q), 0.58, 1.0);
  col = pow(col, vec3(1.0 / 2.2));
  fragColor = vec4(col, 1.0);
}
`;

  const PALETTES = [
    { name: "Quasicrystal Opal", stops: ["#050608", "#9aa8b4", "#6ad8c8", "#ebb0dc"] },
    { name: "Cayley Obsidian",   stops: ["#050608", "#1c1e22", "#6b7584", "#dcc894"] },
    { name: "Fibonacci Gold",    stops: ["#140e08", "#c49438", "#fad15c", "#eb7528"] },
    { name: "Spectral Cobalt",   stops: ["#050814", "#163870", "#3d78d6", "#6ec4fa"] },
  ];

  let state = Object.assign({}, DEFAULTS);
  let simTime = 0;
  let uiVisible = true;
  const ZOOM_MIN = 0.45, ZOOM_MAX = 4.8;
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
  ["uResolution","uTime","uCamPos","uCamTarget","uInvC","uClipR","uDepth","uPhase","uGlass",
   "uSingul","uPal","uQual","uMode","uHeat","uJitter","uTileOrigin","uFullRes"]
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

  function liveC() {
    let c = state.invC;
    if (state.breath && state.anim && state.speed > 0) {
      c += 0.10 * Math.sin(simTime * 0.42);
    }
    return clamp(c, -0.40, 1.40);
  }

  function resize() {
    const dpr = effectiveDpr() * drs.scale();
    applyCanvasSize(canvas, gl, dpr);
  }
  on(window, "resize", () => { resize(); if (accum) accum.reset(); render(); });

  function getCamera() {
    const p = VIEW_PRESETS[state.view] || VIEW_PRESETS[0];
    const t = simTime;
    const autoYaw = 0.11 * t;
    const autoPitch = 0.045 * Math.sin(t * 0.27);
    const yaw = p.yaw + state.yawOff + autoYaw;
    const pitch = clamp(p.pitch + state.pitchOff + autoPitch, -1.15, 1.15);
    const dist = clamp(p.dist / state.zoom, 0.85, 14.0);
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
    gl.uniform1f(U.uInvC, liveC());
    gl.uniform1f(U.uClipR, state.clipR);
    gl.uniform1f(U.uDepth, state.depth);
    gl.uniform1f(U.uPhase, state.phase);
    gl.uniform1f(U.uGlass, state.glass);
    gl.uniform1i(U.uSingul, state.singul ? 1 : 0);
    gl.uniform1i(U.uPal, state.pal | 0);
    gl.uniform1i(U.uQual, effectiveQual());
    gl.uniform1i(U.uMode, visMode | 0);
    gl.uniform1i(U.uHeat, heatOn ? 1 : 0);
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
      state.pitchOff = clamp(state.pitchOff + (cur.y - prev.y) * k, -1.15, 1.15);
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
      { key: "pitchOff", hash: "pit", digits: 3, min: -1.15, max: 1.15 },
      { key: "invC", hash: "c", digits: 3, min: -0.40, max: 1.40 },
      { key: "depth", hash: "n", type: "int", min: 4, max: 24 },
      { key: "clipR", hash: "r", digits: 2, min: 1.35, max: 3.60 },
      { key: "phase", hash: "ph", digits: 3, min: 0, max: 1 },
      { key: "glass", hash: "gl", digits: 2, min: 0, max: 2 },
      { key: "singul", hash: "sg", type: "bool" },
      { key: "breath", hash: "br", type: "bool" },
      { key: "pal", hash: "pal", type: "int", min: 0, max: PALETTES.length - 1 },
      { key: "qual", hash: "q", type: "int", min: 0, max: 2 },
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
    state.zoom = VIEW_PRESETS[state.view] ? VIEW_PRESETS[state.view].zoom : 1.0;
    state.yawOff = 0.0; state.pitchOff = 0.0;
    simTime = 0;
    hashState.schedule();
    syncUI(); render();
  }
  function applyView(idx) {
    const p = VIEW_PRESETS[idx] || VIEW_PRESETS[0];
    state.view = idx;
    state.invC = p.invC;
    state.clipR = p.clipR;
    state.zoom = p.zoom;
    state.yawOff = 0; state.pitchOff = 0;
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

  function cReadout(c) {
    // Negative levels extend the geometry beyond the real-potential family.
    const potential = c < 0 ? "no real V" : "V " + Math.sqrt(c).toFixed(3);
    return "C " + c.toFixed(4) + "  " + potential;
  }

  function syncUI() {
    const setR = (name, val, text) => {
      const inp = host.querySelector(`[data-range="${name}"]`);
      const out = host.querySelector(`[data-val="${name}"]`);
      if (inp) { inp.value = String(val); setRangeFill(inp); }
      if (out) out.textContent = text;
    };
    setR("zoom", zoomToSlider(state.zoom), state.zoom.toFixed(2) + "x");
    setR("invC", state.invC, cReadout(state.invC));
    setR("depth", state.depth, String(Math.round(state.depth)));
    setR("clipR", state.clipR, state.clipR.toFixed(2));
    setR("phase", state.phase, state.phase.toFixed(2));
    setR("glass", state.glass, Math.round(state.glass * 100) + "%");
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
    const sg = $("singulToggle");
    if (sg) sg.checked = !!state.singul;
    const br = $("breathToggle");
    if (br) br.checked = !!state.breath;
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
    host.querySelectorAll("#qualSeg button").forEach((b) => on(b, "click", () => {
      state.qual = Number(b.dataset.qual); syncUI(); render();
    }));

    const bindRange = (name, fn) => {
      const el = host.querySelector(`[data-range="${name}"]`);
      if (el) on(el, "input", () => { fn(parseFloat(el.value)); syncUI(); render(); });
    };
    bindRange("zoom", (v) => { state.zoom = sliderToZoom(v); });
    bindRange("invC", (v) => { state.invC = v; });
    bindRange("depth", (v) => { state.depth = Math.round(v); });
    bindRange("clipR", (v) => { state.clipR = v; });
    bindRange("phase", (v) => { state.phase = v; });
    bindRange("glass", (v) => { state.glass = v; });
    bindRange("speed", (v) => { state.speed = v; });

    on($("singulToggle"), "change", () => { state.singul = $("singulToggle").checked; syncUI(); render(); });
    on($("breathToggle"), "change", () => { state.breath = $("breathToggle").checked; syncUI(); render(); });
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
        canvas, gl, slug: "fricke-vogt-quasicrystal-cavity", filename: stampName("fricke-vogt-quasicrystal-cavity"),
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
      const c = liveC();
      return "10 FRICKE-VOGT  " + (["ART","MATH","DEBUG"][visMode]) +
        ((heatOn || visMode === 2) ? "  HEAT" : "") +
        "  " + cReadout(c) +
        "  N " + Math.round(state.depth) +
        "  R " + state.clipR.toFixed(2) +
        "  drs " + drs.scale().toFixed(2);
    },
  });

  window.frickeVogtCavity = {
    state,
    render,
    simTime: () => simTime,
    snapshot: () => { render(); return canvas.toDataURL("image/png"); },
    glError: () => gl.getError(),
    setMode: (m) => { if (chrome) chrome.setMode(m); },
    setHeat: (v) => { if (chrome) chrome.setHeat(v); },
    setUIVisible,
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
      if (window.frickeVogtCavity && window.frickeVogtCavity.state === state) delete window.frickeVogtCavity;
    },
  };
}
