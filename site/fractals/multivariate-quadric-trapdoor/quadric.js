/* Multivariate Quadratic Trapdoor (14) - WebGL2 raymarched UOV / MAYO
 * quadric slice. Public maps P_i(x) = F_i(T x) with a hidden isotropic
 * Oil subspace. Analytic gradients, clamped Newton / bisection hits,
 * and Entry 10 silhouette lighting. Plain ASCII. MIT, (c) 2026 Joseph Ball.
 */
import { PANEL_HTML } from "./panel.js?v=79";
import { createHashState } from "../hash-state.js?v=79";
import {
  createDrs, bindSliderScale, createGpuLoop, bindGpuWake, gpuIdleReady, createCameraInertia, bindCanvasInertia, noteGpuDraw, createAccum, nativeDpr, applyCanvasSize, bindStandardHotkeys,
  exportTiledPNG, stampName, toggleFullscreen, injectModePanel, mountChrome,
  updateHint, GLSL_HEAT, GLSL_AGX, GLSL_SAFEGUARDED_BISECT, GLSL_DOUBLE_FLOAT, halton2,
} from "../engine.js?v=79";
import {
  CENTRAL, twistMatrix, mat4Inverse, mat4Vec, telemetry, formatSci,
  linearOilSystem, solveOil2, publicFromSecret, embedSlice, uovCsv,
} from "./math.js?v=79";

export const VIEW_PRESETS = [
  { name: "Public Key (Twisted)", twist: 1.08, vinegar: 0.46, vAnchor: 0.18, whip: 0.00, reveal: false, q3: true, dist: 6.85, yaw: 0.74, pitch: 0.36, zoom: 1.00 },
  { name: "Reveal Oil Plane", twist: 0.00, vinegar: 0.00, vAnchor: 0.00, whip: 0.00, reveal: true, q3: true, dist: 6.55, yaw: 0.92, pitch: 0.22, zoom: 1.00 },
  { name: "Hyperboloid Rulings", twist: 0.00, vinegar: 0.42, vAnchor: 0.00, whip: 0.00, reveal: true, q3: true, dist: 6.70, yaw: 0.88, pitch: 0.28, zoom: 1.00 },
  { name: "Toy Oil Mix", twist: 0.70, vinegar: 0.30, vAnchor: 0.12, whip: 0.84, reveal: true, q3: true, dist: 6.75, yaw: 0.70, pitch: 0.34, zoom: 1.00 },
  { name: "Linear Solve (v Fixed)", twist: 0.00, vinegar: 0.34, vAnchor: 0.26, whip: 0.00, reveal: true, q3: true, dist: 6.40, yaw: 0.84, pitch: 0.20, zoom: 1.00 },
];

export const DEFAULTS = Object.freeze({
  view: 0, zoom: 1.0, yawOff: 0.0, pitchOff: 0.0,
  anim: true, speed: 0.42,
  twist: 1.08, vinegar: 0.46, vAnchor: 0.18, whip: 0.00,
  reveal: false, q3: true, glass: 0.78,
  pal: 0, qual: 0,
});

export function mount(host, opts = {}) {
  const MARKUP = `<canvas class="gl" aria-label="Toy UOV-style multivariate quadric trapdoor. Drag to orbit, scroll to zoom, click to pick a Vinegar anchor."></canvas>
<div class="viewer-bar">
  <button class="bar-btn back-btn" type="button" title="Back to the index (Esc)"><- index</button>
  <div class="bar-route"><span class="dim">fractals.desync.us</span><span class="sep">/</span><span class="route-slug">multivariate-quadric-trapdoor</span></div>
  <button class="bar-btn show-btn" id="showBtn" type="button" aria-controls="panel">[ controls ]</button>
</div>
${PANEL_HTML}
<div class="math-hud" id="mathHud" hidden></div>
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
uniform mat4 uT;
uniform mat4 uTinv;
uniform mat4 uA0;
uniform mat4 uA1;
uniform mat4 uA2;
uniform vec4 uB0;
uniform vec4 uB1;
uniform vec4 uB2;
uniform mat4 uMwhip;
uniform float uWhip;
uniform float uSlice;
uniform float uClipR;
uniform float uGlass;
uniform int uReveal;
uniform int uQ3;
uniform int uPal;
uniform int uQual;
uniform int uMode;
uniform int uHeat;
uniform vec2 uJitter;
uniform vec2 uTileOrigin;
uniform vec2 uFullRes;
uniform vec3 uFiberP;
uniform vec3 uFiberD;
uniform vec3 uSolveP;
uniform float uShowFiber;
uniform int uOilMode;
uniform vec3 uOilP;
uniform vec3 uOilN;
uniform vec3 uOilD;
int gSteps;
float gGrad;
float gResid;
int gHitId;

vec4 embedSlice(vec3 p) {
  return vec4(p.x, uSlice, p.y, p.z);
}

float evalF(mat4 A, vec4 b, vec4 u) {
  return dot(u, A * u) + dot(b, u);
}

vec4 gradF(mat4 A, vec4 b, vec4 u) {
  return 2.0 * (A * u) + b;
}

float evalWhip(mat4 A, vec4 b, vec4 u) {
  float w = uWhip;
  if (abs(w) < 1e-6) return evalF(A, b, u);
  vec4 Mu = uMwhip * u;
  vec4 up = u + Mu;
  float fu = evalF(A, b, u);
  float fm = evalF(A, b, Mu);
  float fp = evalF(A, b, up);
  return (1.0 - w) * fu + w * fp + (w * w - w) * fm;
}

vec4 gradWhip(mat4 A, vec4 b, vec4 u) {
  float w = uWhip;
  if (abs(w) < 1e-6) return gradF(A, b, u);
  vec4 Mu = uMwhip * u;
  vec4 up = u + Mu;
  vec4 gU = gradF(A, b, u);
  vec4 gP = gradF(A, b, up);
  vec4 gM = gradF(A, b, Mu);
  vec4 acc = (1.0 - w) * gU;
  acc += w * (gP + transpose(uMwhip) * gP);
  acc += (w * w - w) * (transpose(uMwhip) * gM);
  return acc;
}

void formAt(int i, out mat4 A, out vec4 b) {
  if (i == 0) { A = uA0; b = uB0; }
  else if (i == 1) { A = uA1; b = uB1; }
  else { A = uA2; b = uB2; }
}

float publicP(int i, vec3 p) {
  mat4 A; vec4 b;
  formAt(i, A, b);
  vec4 u = uT * embedSlice(p);
  return evalWhip(A, b, u);
}

vec3 publicGrad(int i, vec3 p) {
  mat4 A; vec4 b;
  formAt(i, A, b);
  vec4 x = embedSlice(p);
  vec4 u = uT * x;
  vec4 gU = gradWhip(A, b, u);
  vec4 gX = transpose(uT) * gU;
  return vec3(gX.x, gX.z, gX.w);
}

float minAbsP(vec3 p) {
  float a0 = abs(publicP(0, p));
  float a1 = abs(publicP(1, p));
  float m = min(a0, a1);
  if (uQ3 == 1) m = min(m, abs(publicP(2, p)));
  return m;
}

float shellDE(vec3 p, out int hitId, out float glen) {
  float best = 1e5;
  hitId = 0;
  glen = 1.0;
  int n = (uQ3 == 1) ? 3 : 2;
  for (int i = 0; i < 3; i++) {
    if (i >= n) break;
    float f = publicP(i, p);
    vec3 g = publicGrad(i, p);
    float gl = length(g);
    float de = abs(f) / max(gl, 0.10);
    if (de < best) {
      best = de;
      hitId = i;
      glen = gl;
    }
  }
  float clip = length(p) - uClipR;
  if (clip > 0.0) best = max(best, clip);
  return best;
}

vec2 intersectSphere(vec3 ro, vec3 rd, float rad) {
  float b = dot(ro, rd);
  float c = dot(ro, ro) - rad * rad;
  float h = b * b - c;
  if (h < 0.0) return vec2(1.0, -1.0);
  h = sqrt(h);
  return vec2(-b - h, -b + h);
}

${GLSL_SAFEGUARDED_BISECT}
${GLSL_DOUBLE_FLOAT}
float fieldOf(int i, vec3 p) {
  return publicP(i, p);
}

bool marchSurface(vec3 ro, vec3 rd, int maxSteps, out float tHit, out vec3 pHit, out int hitId) {
  float clipR = max(uClipR, 1.20);
  vec2 sph = intersectSphere(ro, rd, clipR);
  tHit = 0.0;
  pHit = ro;
  hitId = 0;
  gResid = 1e3;
  if (sph.y < 0.02) return false;
  float t = max(sph.x, 0.012);
  float tMax = sph.y;
  vec3 p = ro + rd * t;
  int dummyId;
  float glen0;
  float fPrev = minAbsP(p);
  float tPrev = t;
  gSteps = 0;
  float minAlong = fPrev;

  for (int i = 0; i < 168; i++) {
    if (i >= maxSteps) break;
    gSteps = i + 1;
    p = ro + rd * t;
    float de = shellDE(p, dummyId, glen0);
    float f = minAbsP(p);
    minAlong = min(minAlong, f);
    float stepSafe = (glen0 < 0.28) ? 0.42 : 0.68;
    float step = clamp(de * stepSafe, 0.00085, 0.078);

    bool crossed = false;
    int n = (uQ3 == 1) ? 3 : 2;
    int crossId = 0;
    float bestCrossT = 1e5;
    for (int k = 0; k < 3; k++) {
      if (k >= n) break;
      float fa = fieldOf(k, ro + rd * tPrev);
      float fb = fieldOf(k, p);
      if (bracketCrossed(fa, fb)) {
        float ta = tPrev;
        float tb = t;
        float faa = fa;
        for (int s = 0; s < 6; s++) {
          float tm = 0.5 * (ta + tb);
          float fm = fieldOf(k, ro + rd * tm);
          bisectAdvance(ta, tb, faa, tm, fm);
        }
        float tc = 0.5 * (ta + tb);
        if (tc < bestCrossT) {
          bestCrossT = tc;
          crossId = k;
          crossed = true;
        }
      }
    }
    if (crossed) {
      tHit = bestCrossT;
      pHit = ro + rd * tHit;
      hitId = crossId;
      gResid = minAbsP(pHit);
      if (length(pHit) <= clipR + 0.012) return true;
      return false;
    }

    bool nearZero = f < max(0.00018, 0.00045 * max(glen0, 0.12));
    if (nearZero) {
      int nid = dummyId;
      float tRef = t;
      vec3 g = publicGrad(nid, p);
      float dfdt = dot(g, rd);
      float fSigned = fieldOf(nid, p);
      float fPrevS = fieldOf(nid, ro + rd * tPrev);
      if (abs(dfdt) > 1.0e-4) tRef = t - fSigned / dfdt;
      else {
        float denom = fSigned - fPrevS;
        if (abs(denom) > 1.0e-8) tRef = t - fSigned * (t - tPrev) / denom;
      }
      tRef = clamp(tRef, tPrev, t);
      vec3 pRef = ro + rd * tRef;
      float fRef = fieldOf(nid, pRef);
      if (fPrevS * fRef <= 0.0) {
        float ta = tPrev;
        float tb = tRef;
        float faa = fPrevS;
        for (int s = 0; s < 10; s++) {
          float tm = 0.5 * (ta + tb);
          float fm = fieldOf(nid, ro + rd * tm);
          if (faa * fm <= 0.0) tb = tm;
          else { ta = tm; faa = fm; }
        }
        tHit = 0.5 * (ta + tb);
        pHit = ro + rd * tHit;
        hitId = nid;
        gResid = minAbsP(pHit);
        if (length(pHit) <= clipR + 0.012) return true;
        return false;
      }
      float glenRef = length(publicGrad(nid, pRef));
      float epsRef = max(0.00018, 0.00045 * max(glenRef, 0.12));
      if (abs(fRef) < epsRef) {
        tHit = tRef;
        pHit = pRef;
        hitId = nid;
        gResid = minAbsP(pHit);
        if (length(pHit) <= clipR + 0.012) return true;
        return false;
      }
    }

    tPrev = t;
    fPrev = f;
    t += step;
    if (t > tMax) break;
  }
  gResid = minAlong;
  return false;
}

struct PalColors {
  vec3 bg;
  vec3 ceramic;
  vec3 glaze;
  vec3 iridA;
  vec3 iridB;
  vec3 smoke;
  vec3 oil;
  vec3 vinegar;
};

PalColors getPalette(int id) {
  PalColors c;
  c.bg = vec3(0.027, 0.035, 0.059);
  c.smoke = vec3(0.018, 0.022, 0.032);
  c.oil = vec3(1.00, 0.78, 0.28);
  c.vinegar = vec3(0.28, 0.78, 0.92);
  if (id == 1) {
    c.ceramic = vec3(0.10, 0.11, 0.13);
    c.glaze = vec3(0.42, 0.46, 0.52);
    c.iridA = vec3(0.55, 0.62, 0.78);
    c.iridB = vec3(0.86, 0.78, 0.58);
  } else if (id == 2) {
    c.ceramic = vec3(0.22, 0.14, 0.06);
    c.glaze = vec3(0.78, 0.58, 0.22);
    c.iridA = vec3(0.98, 0.82, 0.38);
    c.iridB = vec3(0.92, 0.46, 0.16);
  } else if (id == 3) {
    c.ceramic = vec3(0.08, 0.14, 0.28);
    c.glaze = vec3(0.22, 0.42, 0.78);
    c.iridA = vec3(0.38, 0.72, 0.98);
    c.iridB = vec3(0.18, 0.38, 0.86);
  } else {
    c.ceramic = vec3(0.28, 0.32, 0.36);
    c.glaze = vec3(0.62, 0.70, 0.76);
    c.iridA = vec3(0.42, 0.86, 0.78);
    c.iridB = vec3(0.92, 0.62, 0.86);
  }
  return c;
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
${GLSL_AGX}

float oilAmount(vec3 p) {
  vec4 u = uT * embedSlice(p);
  return length(u.xy);
}

vec3 applyOilOverlay(vec3 col, vec3 ro, vec3 rd, bool hit, float tHit, PalColors pal) {
  if (uReveal == 0) return col;
  float tSurf = hit ? tHit : 1.0e5;
  vec3 gold = pal.oil;
  vec3 amber = vec3(1.00, 0.58, 0.10);

  if (uOilMode == 1) {
    float denom = dot(rd, uOilN);
    if (abs(denom) > 1e-5) {
      float tPl = dot(uOilP - ro, uOilN) / denom;
      if (tPl > 0.02) {
        vec3 hp = ro + rd * tPl;
        if (length(hp) <= uClipR) {
          float vis = (tPl < tSurf + 0.01) ? 0.88 : 0.20;
          col = mix(col, gold, vis);
          col += amber * vis * 0.28;
        }
      }
    }
  } else if (uOilMode == 2) {
    vec3 dir = normalize(uOilD);
    vec3 w0 = ro - uOilP;
    float b = dot(rd, dir);
    float d = dot(rd, w0);
    float e = dot(dir, w0);
    float den = 1.0 - b * b;
    if (abs(den) > 1e-6) {
      float tRay = (b * e - d) / den;
      float tLin = (e - b * d) / den;
      if (tRay > 0.02) {
        vec3 pr = ro + rd * tRay;
        vec3 pl = uOilP + dir * tLin;
        float dist = length(pr - pl);
        if (length(pl) <= uClipR + 0.05) {
          float vis = (tRay < tSurf) ? 1.0 : 0.24;
          float core = 1.0 - smoothstep(0.010, 0.028, dist);
          col = mix(col, gold, core * vis);
          col += amber * exp(-dist * dist / 0.0016) * 0.50 * vis;
        }
      }
    }
  }

  if (hit && uOilMode != 0) {
    float d = oilAmount(ro + rd * tHit);
    float collar = 1.0 - smoothstep(0.0, 0.055, d);
    col = mix(col, gold, collar * 0.70);
  }

  // Both Oil axes lie in the slice only in plane mode.
  if (uOilMode == 1) {
  vec3 o1 = normalize((uTinv * vec4(0.0, 0.0, 1.0, 0.0)).xzw);
  vec3 o2 = normalize((uTinv * vec4(0.0, 0.0, 0.0, 1.0)).xzw);
  vec3 origin = (uTinv * vec4(0.0, 0.0, 0.0, 0.0)).xzw;
  for (int k = 0; k < 2; k++) {
    vec3 dir = (k == 0) ? o1 : o2;
    vec3 w0 = ro - origin;
    float a = dot(rd, rd);
    float b = dot(rd, dir);
    float c = dot(dir, dir);
    float d = dot(rd, w0);
    float e = dot(dir, w0);
    float den = a * c - b * b;
    if (abs(den) < 1e-6) continue;
    float tRay = (b * e - c * d) / den;
    float tLin = (a * e - b * d) / den;
    if (tRay < 0.02) continue;
    vec3 pr = ro + rd * tRay;
    vec3 pl = origin + dir * tLin;
    if (length(pl) > uClipR) continue;
    float dist = length(pr - pl);
    float vis = (tRay < tSurf) ? 1.0 : 0.22;
    float core = 1.0 - smoothstep(0.010, 0.028, dist);
    col = mix(col, gold, core * vis);
    col += amber * exp(-dist * dist / 0.0018) * 0.45 * vis;
  }

  }

  if (uShowFiber > 0.5) {
    vec3 w0 = ro - uFiberP;
    vec3 dir = normalize(uFiberD);
    float a = 1.0;
    float b = dot(rd, dir);
    float c = 1.0;
    float d = dot(rd, w0);
    float e = dot(dir, w0);
    float den = a * c - b * b;
    if (abs(den) > 1e-6) {
      float tRay = (b * e - c * d) / den;
      float tLin = (a * e - b * d) / den;
      if (tRay > 0.02) {
        vec3 pr = ro + rd * tRay;
        vec3 pl = uFiberP + dir * tLin;
        if (length(pl) <= uClipR) {
          float dist = length(pr - pl);
          float vis = (tRay < tSurf) ? 1.0 : 0.25;
          float core = 1.0 - smoothstep(0.012, 0.030, dist);
          col = mix(col, vec3(1.0, 0.92, 0.45), core * vis);
        }
      }
    }
    float tS = dot(uSolveP - ro, rd);
    if (tS > 0.02 && length(uSolveP) <= uClipR) {
      float dS = length(cross(uSolveP - ro, rd));
      float vis = (tS < tSurf) ? 1.0 : 0.30;
      col = mix(col, gold, (1.0 - smoothstep(0.018, 0.040, dS)) * vis);
    }
  }
  return col;
}

vec3 applyMathRulings(vec3 col, vec3 p, PalColors pal) {
  float gx = 1.0 - smoothstep(0.0, 0.018, abs(fract(p.x * 2.0 + 0.5) - 0.5) / 2.0);
  float gy = 1.0 - smoothstep(0.0, 0.018, abs(fract(p.y * 2.0 + 0.5) - 0.5) / 2.0);
  float gz = 1.0 - smoothstep(0.0, 0.018, abs(fract(p.z * 2.0 + 0.5) - 0.5) / 2.0);
  float grid = max(gx, max(gy, gz));
  col = mix(col, vec3(0.12, 0.85, 0.28), grid * 0.28);
  vec4 u = uT * embedSlice(p);
  float oil = 1.0 - smoothstep(0.0, 0.12, length(u.xy));
  float vin = 1.0 - oil;
  col = mix(col, pal.oil, oil * 0.55);
  col = mix(col, pal.vinegar, vin * 0.12);
  return col;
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
  gGrad = 1.0;
  gResid = 1.0;
  gHitId = 0;

  float tHit;
  vec3 pHit;
  int hitId;
  bool hit = marchSurface(ro, rd, maxSteps, tHit, pHit, hitId);
  gHitId = hitId;

  if (hit) {
    vec3 p = pHit;
    vec3 g = publicGrad(hitId, p);
    gGrad = length(g);
    vec3 n = normalize(g + vec3(1e-6));
    if (dot(n, rd) > 0.0) n = -n;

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

    float idT = float(hitId) / 2.0;
    vec3 irid = 0.5 + 0.5 * cos(6.2831853 * (ndv * 1.35 + idT * 0.55 + vec3(0.00, 0.31, 0.67)));
    vec3 albedo = mix(pal.ceramic, pal.glaze, 0.28 + 0.40 * (1.0 - idT));
    albedo = mix(albedo, pal.iridA, idT * 0.35);
    albedo = mix(albedo, irid, clamp(uGlass * 0.22, 0.0, 0.62));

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
      vec3 mathMid = pal.vinegar;
      vec3 mathHi = pal.oil;
      vec4 u = uT * embedSlice(p);
      float oilT = 1.0 - smoothstep(0.0, 0.35, length(u.xy));
      vec3 mathCol = mix(mathLo, mathMid, 0.55 + 0.45 * idT);
      mathCol = mix(mathCol, mathHi, oilT);
      float shade = 0.35 + 0.65 * diffKey;
      col = mathCol * shade;
      col = applyMathRulings(col, p, pal);
    }
  } else if (uMode == 1) {
    col = vec3(0.015, 0.018, 0.030);
  }

  col = applyOilOverlay(col, ro, rd, hit, tHit, pal);

  if (uHeat == 1) {
    float heatT = hit ? (float(gSteps) / float(max(maxSteps, 1))) : 0.04;
    col = heatRamp(heatT);
    fragColor = vec4(col, 1.0);
    return;
  }

  if (uMode == 2) {
    float r = max(gResid, 1e-8);
    float heatT = clamp((log(r) + 6.0) / 6.0, 0.0, 1.0);
    float stepT = float(gSteps) / float(max(maxSteps, 1));
    col = mix(debugRamp(heatT), heatRamp(stepT), 0.35);
    if (hit) {
      float sing = 1.0 - clamp(gGrad / 1.15, 0.0, 1.0);
      col = mix(col, vec3(0.95, 0.95, 0.20), sing * 0.35);
    }
    fragColor = vec4(col, 1.0);
    return;
  }

  if (uMode == 1) {
    col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
    fragColor = vec4(col, 1.0);
    return;
  }

  col += pal.oil * exp(-max(gResid, 0.0) * 18.0) * 0.08;
  col = agxTone(col * 1.08);
  vec2 q = frag / res - 0.5;
  col *= clamp(1.06 - 0.50 * dot(q, q), 0.58, 1.0);
  fragColor = vec4(col, 1.0);
}
`;

  const PALETTES = [
    { name: "Obsidian Glass", stops: ["#07090f", "#9aa8b4", "#6ad8c8", "#ebb0dc"] },
    { name: "Oil Gold",       stops: ["#140e04", "#8a5a12", "#ffd27a", "#fff6d8"] },
    { name: "Vinegar Cyan",   stops: ["#041018", "#1a6a78", "#7af0e0", "#f4fff8"] },
    { name: "MQ Cobalt",      stops: ["#050814", "#163870", "#3d78d6", "#6ec4fa"] },
  ];

  let state = Object.assign({}, DEFAULTS);
  let simTime = 0;
  let uiVisible = true;
  const ZOOM_MIN = 0.45, ZOOM_MAX = 4.8;
  const CLIP_R = 2.55;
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
  ["uResolution","uTime","uCamPos","uCamTarget","uT","uTinv","uA0","uA1","uA2",
   "uB0","uB1","uB2","uMwhip","uWhip","uSlice","uClipR","uGlass","uReveal","uQ3",
   "uPal","uQual","uMode","uHeat","uJitter","uTileOrigin","uFullRes",
   "uFiberP","uFiberD","uSolveP","uShowFiber","uOilMode","uOilP","uOilN","uOilD"]
    .forEach((n) => { U[n] = program ? gl.getUniformLocation(program, n) : null; });

  function isMobileViewport() {
    return window.innerWidth < 820 || (window.matchMedia && matchMedia("(pointer: coarse)").matches && window.innerWidth < 1100);
  }
  function isSoftwareGpu() {
    try {
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "") : "";
      return /swiftshader|llvmpipe|softpipe|software|microsoft basic render/i.test(renderer);
    } catch (_) {
      return false;
    }
  }
  function effectiveQual() {
    if (state.qual === 1) return 0;
    if (state.qual === 2) return 2;
    return (isMobileViewport() || isSoftwareGpu()) ? 0 : 1;
  }
  function effectiveDpr() {
    if (state.qual === 0 && (isMobileViewport() || isSoftwareGpu())) {
      return Math.min(1.0, nativeDpr(0, { highCap: 2.0, autoCap: 1.0 }));
    }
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

  function liveReveal() {
    return state.reveal || state.twist < 0.06;
  }

  function liveTelemetry() {
    return telemetry(state.twist, state.whip, [state.vAnchor, state.vinegar]);
  }

  function oilLocus() {
    const T = twistMatrix(state.twist);
    const slice = state.vinegar;
    const vin = (p) => {
      const u = mat4Vec(T, [p[0], slice, p[1], p[2]]);
      return [u[0], u[1]];
    };
    const v0 = vin([0, 0, 0]);
    const vx = vin([1, 0, 0]);
    const vy = vin([0, 1, 0]);
    const vz = vin([0, 0, 1]);
    const ax = [vx[0] - v0[0], vy[0] - v0[0], vz[0] - v0[0]];
    const ay = [vx[1] - v0[1], vy[1] - v0[1], vz[1] - v0[1]];
    const nx = Math.hypot(ax[0], ax[1], ax[2]);
    const ny = Math.hypot(ay[0], ay[1], ay[2]);
    const cx = [
      ax[1] * ay[2] - ax[2] * ay[1],
      ax[2] * ay[0] - ax[0] * ay[2],
      ax[0] * ay[1] - ax[1] * ay[0],
    ];
    const cn = Math.hypot(cx[0], cx[1], cx[2]);
    if (nx < 1e-8 && ny < 1e-8) {
      const on = Math.hypot(v0[0], v0[1]) < 1e-6;
      return { mode: on ? 1 : 0, p: [0, 0, 0], n: [1, 0, 0], d: [0, 1, 0] };
    }
    if (cn < 1e-12) {
      const n = nx >= ny ? ax : ay;
      const nn = nx >= ny ? nx : ny;
      const c0 = nx >= ny ? v0[0] : v0[1];
      const p = [-n[0] * c0 / (nn * nn), -n[1] * c0 / (nn * nn), -n[2] * c0 / (nn * nn)];
      // A rank-one system may be inconsistent in this affine slice.
      if (Math.hypot(...vin(p)) > 1e-12) return { mode: 0, p, n: [1, 0, 0], d: [0, 1, 0] };
      return { mode: 1, p, n: [n[0] / nn, n[1] / nn, n[2] / nn], d: [0, 1, 0] };
    }
    // Line: solve ax.p = -v0x, ay.p = -v0y, and p parallel to the free direction.
    const dir = [cx[0] / cn, cx[1] / cn, cx[2] / cn];
    const A11 = ax[0] * ax[0] + ax[1] * ax[1] + ax[2] * ax[2];
    const A12 = ax[0] * ay[0] + ax[1] * ay[1] + ax[2] * ay[2];
    const A22 = ay[0] * ay[0] + ay[1] * ay[1] + ay[2] * ay[2];
    const det = cn * cn;
    let p = [0, 0, 0];
    {
      const rx = -v0[0], ry = -v0[1];
      const lx = (A22 * rx - A12 * ry) / det;
      const ly = (A11 * ry - A12 * rx) / det;
      p = [
        ax[0] * lx + ay[0] * ly,
        ax[1] * lx + ay[1] * ly,
        ax[2] * lx + ay[2] * ly,
      ];
    }
    return { mode: 2, p, n: ax, d: dir };
  }

  function fiberData() {
    const sys = linearOilSystem(state.vAnchor, state.vinegar, state.whip);
    const sol = solveOil2(sys);
    const u0 = [state.vAnchor, state.vinegar, sol.o[0], sol.o[1]];
    const x0 = publicFromSecret(u0, state.twist);
    const p0 = [x0[0], x0[2], x0[3]];
    const u1 = [state.vAnchor, state.vinegar, sol.o[0] + 0.8, sol.o[1]];
    const x1 = publicFromSecret(u1, state.twist);
    const dir = [x1[0] - x0[0], x1[2] - x0[2], x1[3] - x0[3]];
    // A projection of a 4D candidate need not solve even the first two
    // equations in this slice. Draw only a contained point and direction.
    const inside = Math.abs(x0[1] - state.vinegar) <= 1e-10 &&
      Math.abs(x1[1] - state.vinegar) <= 1e-10;
    const show = liveReveal() && sol.nonsingular && inside && sol.squareResidual <= 1e-9 ? 1 : 0;
    return { p: p0, d: dir, show, sol };
  }

  function resize() {
    const dpr = effectiveDpr() * drs.scale();
    applyCanvasSize(canvas, gl, dpr);
  }
  on(window, "resize", () => { resize(); if (accum) accum.reset(); render(); });

  function getCamera() {
    const p = VIEW_PRESETS[state.view] || VIEW_PRESETS[0];
    const t = simTime;
    const autoYaw = 0.10 * t;
    const autoPitch = 0.040 * Math.sin(t * 0.27);
    const yaw = p.yaw + state.yawOff + autoYaw;
    const pitch = clamp(p.pitch + state.pitchOff + autoPitch, -1.15, 1.15);
    const dist = clamp(p.dist / state.zoom, 0.85, 14.0);
    const cp = Math.cos(pitch);
    const target = [0, 0, 0];
    const pos = [
      target[0] + dist * cp * Math.sin(yaw),
      target[1] + dist * Math.sin(pitch),
      target[2] + dist * cp * Math.cos(yaw),
    ];
    return { pos, target };
  }

  function setMat4(loc, m) {
    gl.uniformMatrix4fv(loc, false, new Float32Array(m));
  }

  function oilMix(whip) {
    const ang = whip * 0.5 * Math.PI;
    const c = Math.cos(ang), s = Math.sin(ang);
    return [
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, c, -s,
      0, 0, s, c,
    ];
  }

  function drawOnce() {
    gl.useProgram(program);
    const cam = getCamera();
    const fullW = tile.fullW || canvas.width;
    const fullH = tile.fullH || canvas.height;
    const T = twistMatrix(state.twist);
    const Tinv = mat4Inverse(T);
    const fib = fiberData();
    gl.uniform2f(U.uResolution, canvas.width, canvas.height);
    gl.uniform1f(U.uTime, simTime);
    gl.uniform3f(U.uCamPos, cam.pos[0], cam.pos[1], cam.pos[2]);
    gl.uniform3f(U.uCamTarget, cam.target[0], cam.target[1], cam.target[2]);
    setMat4(U.uT, T);
    setMat4(U.uTinv, Tinv);
    setMat4(U.uA0, CENTRAL[0].A);
    setMat4(U.uA1, CENTRAL[1].A);
    setMat4(U.uA2, CENTRAL[2].A);
    gl.uniform4f(U.uB0, CENTRAL[0].b[0], CENTRAL[0].b[1], CENTRAL[0].b[2], CENTRAL[0].b[3]);
    gl.uniform4f(U.uB1, CENTRAL[1].b[0], CENTRAL[1].b[1], CENTRAL[1].b[2], CENTRAL[1].b[3]);
    gl.uniform4f(U.uB2, CENTRAL[2].b[0], CENTRAL[2].b[1], CENTRAL[2].b[2], CENTRAL[2].b[3]);
    setMat4(U.uMwhip, oilMix(state.whip));
    gl.uniform1f(U.uWhip, state.whip);
    gl.uniform1f(U.uSlice, state.vinegar);
    gl.uniform1f(U.uClipR, CLIP_R);
    gl.uniform1f(U.uGlass, state.glass);
    gl.uniform1i(U.uReveal, liveReveal() ? 1 : 0);
    gl.uniform1i(U.uQ3, state.q3 ? 1 : 0);
    gl.uniform1i(U.uPal, state.pal | 0);
    gl.uniform1i(U.uQual, effectiveQual());
    gl.uniform1i(U.uMode, visMode | 0);
    gl.uniform1i(U.uHeat, heatOn ? 1 : 0);
    gl.uniform2f(U.uJitter, jitter[0], jitter[1]);
    gl.uniform2f(U.uTileOrigin, tile.x, tile.y);
    gl.uniform2f(U.uFullRes, fullW, fullH);
    gl.uniform3f(U.uFiberP, fib.p[0], fib.p[1], fib.p[2]);
    gl.uniform3f(U.uFiberD, fib.d[0], fib.d[1], fib.d[2]);
    gl.uniform3f(U.uSolveP, fib.p[0], fib.p[1], fib.p[2]);
    gl.uniform1f(U.uShowFiber, fib.show);
    const oil = oilLocus();
    gl.uniform1i(U.uOilMode, liveReveal() ? oil.mode : 0);
    gl.uniform3f(U.uOilP, oil.p[0], oil.p[1], oil.p[2]);
    gl.uniform3f(U.uOilN, oil.n[0], oil.n[1], oil.n[2]);
    gl.uniform3f(U.uOilD, oil.d[0], oil.d[1], oil.d[2]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function paintHud() {
    const hud = $("mathHud");
    if (!hud) return;
    const show = visMode === 1 || visMode === 2;
    hud.hidden = !show;
    if (!show) return;
    const tel = liveTelemetry();
    hud.textContent =
      "secret |M_OO| " + formatSci(tel.secretMOO) +
      "   public |M_OO| " + formatSci(tel.publicMOO) +
      "   ||U^T M_pub U|| " + formatSci(tel.hiddenMOO) +
      "   |P(T^-1 o)| " + formatSci(tel.oilResidual) +
      "   MQ degree " + tel.mqDegree +
      "   sampled rank " + tel.mqRank +
      "   schematic Oil width " + tel.schematicOilWidth.toFixed(2) +
      "   dim(O) " + tel.oilDimInteger +
      "   rows 1-2 " + (tel.oilSolveNonsingular ? "solved" : "singular") +
      "   all 3 " + (tel.linearSolvable ? "ok" : "not ok") +
      "   full residual " + (tel.oilSolveNonsingular ? formatSci(tel.linearResidual) : "n/a");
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
    paintHud();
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
      state.pitchOff = clamp(state.pitchOff + coast.y * k, -1.15, 1.15);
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

  function canvasRay(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * 2 - 1;
    const y = 1 - ((clientY - rect.top) / rect.height) * 2;
    const cam = getCamera();
    const ww = (() => {
      const t = [cam.target[0] - cam.pos[0], cam.target[1] - cam.pos[1], cam.target[2] - cam.pos[2]];
      const n = Math.hypot(t[0], t[1], t[2]) || 1;
      return [t[0] / n, t[1] / n, t[2] / n];
    })();
    let uu = [ww[2], 0, -ww[0]];
    const un = Math.hypot(uu[0], uu[1], uu[2]) || 1;
    uu = [uu[0] / un, uu[1] / un, uu[2] / un];
    const vv = [
      ww[1] * uu[2] - ww[2] * uu[1],
      ww[2] * uu[0] - ww[0] * uu[2],
      ww[0] * uu[1] - ww[1] * uu[0],
    ];
    const aspect = canvas.clientWidth / Math.max(canvas.clientHeight, 1);
    const fov = 1.42;
    const rd = [
      x * aspect * uu[0] / fov + y * vv[0] / fov + ww[0],
      x * aspect * uu[1] / fov + y * vv[1] / fov + ww[1],
      x * aspect * uu[2] / fov + y * vv[2] / fov + ww[2],
    ];
    const rn = Math.hypot(rd[0], rd[1], rd[2]) || 1;
    return { ro: cam.pos, rd: [rd[0] / rn, rd[1] / rn, rd[2] / rn] };
  }

  function pickVinegar(clientX, clientY) {
    const ray = canvasRay(clientX, clientY);
    let best = null;
    let bestD = 1e5;
    for (let i = 0; i < 80; i++) {
      const t = 0.4 + i * 0.08;
      const p = [
        ray.ro[0] + ray.rd[0] * t,
        ray.ro[1] + ray.rd[1] * t,
        ray.ro[2] + ray.rd[2] * t,
      ];
      if (Math.hypot(p[0], p[1], p[2]) > CLIP_R) continue;
      const x = embedSlice(p, state.vinegar);
      const u = mat4Vec(twistMatrix(state.twist), x);
      const d = Math.hypot(p[0], p[1], p[2]);
      if (d < bestD) { bestD = d; best = u; }
    }
    if (!best) return;
    state.vAnchor = clamp(best[0], -1.20, 1.20);
    state.vinegar = clamp(best[1], -1.20, 1.20);
    syncUI();
    render();
    toast("Vinegar anchor v = (" + state.vAnchor.toFixed(2) + ", " + state.vinegar.toFixed(2) + ")");
  }

  const pointers = new Map();
  let lastPinch = null;
  let downPos = null;
  let wasDrag = false;
  function pinchInfo() {
    const pts = Array.from(pointers.values());
    const a = pts[0], b = pts[1];
    return { d: Math.hypot(a.x - b.x, a.y - b.y) };
  }
  on(canvas, "pointerdown", (e) => {
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    downPos = { x: e.clientX, y: e.clientY };
    wasDrag = false;
    if (pointers.size === 2) lastPinch = pinchInfo();
    canvas.classList.add("dragging");
    interacting = true; drs.markInteract(); if (accum) accum.reset();
  });
  on(canvas, "pointermove", (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    pointers.set(e.pointerId, cur);
    if (downPos && Math.hypot(cur.x - downPos.x, cur.y - downPos.y) > 4) wasDrag = true;
    if (pointers.size === 1 && wasDrag) {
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
    if (pointers.size === 0) {
      canvas.classList.remove("dragging");
      interacting = false; drs.markSettle(); if (accum) accum.reset();
      if (!wasDrag && downPos) pickVinegar(e.clientX, e.clientY);
    }
    downPos = pointers.size ? downPos : null;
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
      { key: "twist", hash: "tw", digits: 3, min: 0, max: 1.35 },
      { key: "vinegar", hash: "vg", digits: 3, min: -1.20, max: 1.20 },
      { key: "vAnchor", hash: "va", digits: 3, min: -1.20, max: 1.20 },
      { key: "whip", hash: "wh", digits: 3, min: 0, max: 1 },
      { key: "glass", hash: "gl", digits: 2, min: 0, max: 2 },
      { key: "reveal", hash: "rv", type: "bool" },
      { key: "q3", hash: "q3", type: "bool" },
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
  function updateShowBtn() {
    const b = $("showBtn");
    if (b) b.hidden = uiVisible;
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
    state.twist = p.twist;
    state.vinegar = p.vinegar;
    state.vAnchor = p.vAnchor;
    state.whip = p.whip;
    state.reveal = p.reveal;
    state.q3 = p.q3;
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

  function syncUI() {
    const setR = (name, val, text) => {
      const inp = host.querySelector(`[data-range="${name}"]`);
      const out = host.querySelector(`[data-val="${name}"]`);
      if (inp) { inp.value = String(val); setRangeFill(inp); }
      if (out) out.textContent = text;
    };
    setR("zoom", zoomToSlider(state.zoom), state.zoom.toFixed(2) + "x");
    setR("twist", state.twist, state.twist.toFixed(2));
    setR("vinegar", state.vinegar, state.vinegar.toFixed(2));
    setR("vAnchor", state.vAnchor, state.vAnchor.toFixed(2));
    setR("whip", state.whip, state.whip.toFixed(2));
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
    const rv = $("revealToggle");
    if (rv) rv.checked = !!state.reveal;
    const q3 = $("q3Toggle");
    if (q3) q3.checked = !!state.q3;
    const pb = $("playBtn");
    if (pb) {
      pb.setAttribute("aria-pressed", String(state.anim));
      pb.textContent = state.anim ? "|| Pause" : "> Play";
    }
    paintHud();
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
    bindRange("twist", (v) => { state.twist = v; });
    bindRange("vinegar", (v) => { state.vinegar = v; });
    bindRange("vAnchor", (v) => { state.vAnchor = v; });
    bindRange("whip", (v) => { state.whip = v; });
    bindRange("glass", (v) => { state.glass = v; });
    bindRange("speed", (v) => { state.speed = v; });

    on($("revealToggle"), "change", () => { state.reveal = $("revealToggle").checked; syncUI(); render(); });
    on($("q3Toggle"), "change", () => { state.q3 = $("q3Toggle").checked; syncUI(); render(); });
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
    b.querySelector(".chev").textContent = c ? "[+]" : "[-]";
  }

  async function saveHiRes() {
    try {
      const info = await exportTiledPNG({
        canvas, gl, slug: "multivariate-quadric-trapdoor",
        filename: stampName("multivariate-quadric-trapdoor"),
        renderTile: (t) => {
          tile = { x: t.tileX, y: t.tileY, fullW: t.fullW, fullH: t.fullH };
          render({ tile: true });
        },
        restore: () => {
          tile = { x: 0, y: 0, fullW: 0, fullH: 0 };
          resize();
          render();
        },
      });
      toast("Saved PNG (" + info.width + "x" + info.height + ")");
    } catch (_) { toast("PNG export failed"); }
  }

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

  injectModePanel(host);
  updateHint(host);
  chrome = mountChrome(host, {
    signal,
    onMode: (m) => { visMode = m; syncUI(); render(); },
    onHeat: (v) => { heatOn = v; if (accum) accum.reset(); syncUI(); render(); },
    onToggleUI: () => setUIVisible(!uiVisible),
    getTelemetry: () => {
      const tel = liveTelemetry();
      return "14 TOY UOV  " + (["ART", "MATH", "DEBUG"][visMode]) +
        ((heatOn || visMode === 2) ? "  HEAT" : "") +
        "  |M_OO| sec " + formatSci(tel.secretMOO) +
        "  pub " + formatSci(tel.publicMOO) +
        "  UMU " + formatSci(tel.hiddenMOO) +
        "  |P(T^-1 o)| " + formatSci(tel.oilResidual) +
        "  MQ deg " + tel.mqDegree +
        "  sampled rank " + tel.mqRank +
        "  schematic Oil width " + tel.schematicOilWidth.toFixed(2) +
        "  dim(O) " + tel.oilDimInteger;
    },
  });
  chrome.setTelemetry(true);

  window.uovMayoQuadric = {
    state,
    render,
    applyView,
    telemetry: liveTelemetry,
    csv: () => uovCsv({
      twist: state.twist,
      whip: state.whip,
      vinegar: [state.vAnchor, state.vinegar],
    }),
    glError: () => gl.getError(),
    visMode: () => visMode,
    setMode: (m) => { if (chrome) chrome.setMode(m); },
    reveal: () => liveReveal(),
    setKeepSize: () => {},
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

  const back = host.querySelector(".back-btn");
  if (back) on(back, "click", () => { if (opts.onBack) opts.onBack(); });
  on($("hideBtn"), "click", () => setUIVisible(false));
  on($("showBtn"), "click", () => { setUIVisible(true); });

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
        if (accum) accum.dispose();
        gl.deleteProgram(program);
        gl.deleteVertexArray(vao);
        if (gl && !gl.isContextLost()) {
          const lose = gl.getExtension("WEBGL_lose_context");
          if (lose) lose.loseContext();
        }
        if (canvas) { canvas.width = 0; canvas.height = 0; }
      } catch (_) {}
      els.forEach((e) => e.remove());
      host.classList.remove("ui-hidden");
      if (window.uovMayoQuadric && window.uovMayoQuadric.state === state) delete window.uovMayoQuadric;
    },
  };
}
