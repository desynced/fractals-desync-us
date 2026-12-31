/* Apollonian Crystal Tunnel (05) - WebGL2 multi-pass raymarched viewer for fractals.desync.us.
 * Inside-the-world infinite 3D Apollonian sphere-inversion gasket carved along a sinusoidal tunnel path,
 * with helical tunnel twist, one traced reflection plus an environment second bounce, chromatic RGB glass dispersion, separable half-res
 * HDR optical bloom, AgX tone mapping, and progressive temporal subpixel AA + DoF bokeh.
 * MIT, Copyright (c) 2026 Joseph Ball.
 */
import { PANEL_HTML } from "./panel.js?v=73";
import { GLSL_KERNEL_ROT2, GLSL_KERNEL_APOLLONIAN } from "../glsl-kernels.js?v=73";
import { createHashState } from "../hash-state.js?v=73";
import {
  createDrs, bindSliderScale, createGpuLoop, bindGpuWake, gpuIdleReady, createCameraInertia, bindCanvasInertia, noteGpuDraw, nativeDpr, bindStandardHotkeys, exportHiResPNG, stampName,
  toggleFullscreen, injectModePanel, mountChrome, updateHint, GLSL_HEAT, GLSL_AGX,
} from "../engine.js?v=73";

export const VIEW_PRESETS = [
  { name: "Infinite Nave",    zOff: 0.0,  xOff: 0.00, yOff: 0.00, yaw: 0.00,  pitch: 0.02, zoom: 1.00, focus: 2.65 },
  { name: "Prism Vault",      zOff: 4.15, xOff: 0.14, yOff: -0.09, yaw: -0.26, pitch: 0.16, zoom: 1.28, focus: 1.96 },
  { name: "Deep Singularity", zOff: 8.60, xOff: -0.10, yOff: 0.08, yaw: 0.18,  pitch: -0.10, zoom: 0.86, focus: 3.10 },
];

export const DEFAULTS = Object.freeze({
  mode: 0, // 0 = Autopilot, 1 = Free Look
  view: 0,
  zoom: 1.0,
  yawOff: 0.0,
  pitchOff: 0.0,
  zFree: 0.0,
  anim: true,
  speed: 1.0,
  invScale: 1.28,
  twist: 0.38,
  bloom: 1.00,
  dispersion: 1.00,
  aperture: 0.65,
  focusDist: 2.65,
  pal: 0,
  qual: 0,
});

const MAX_SAMPLES = 32;

export function mount(host, opts = {}) {
  const MARKUP = `<canvas class="gl" aria-label="Apollonian Crystal Tunnel 3D raymarched fractal. Drag to look around, scroll to zoom."></canvas>
<div class="viewer-bar">
  <button class="bar-btn back-btn" type="button" title="Back to the index (Esc)"><- index</button>
  <div class="bar-route"><span class="dim">fractals.desync.us</span><span class="sep">/</span><span class="route-slug">apollonian-crystal-tunnel</span></div>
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
    "out vec2 vUv;" +
    "void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }";

  // Pass 1: HDR Raymarch + 2-Bounce Reflections + Chromatic RGB Dispersion + Temporal Accumulation (AA + DoF)
  const FRAG_MARCH = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform float uCamZ;
uniform vec2 uCamOffset;
uniform float uYaw;
uniform float uPitch;
uniform float uRoll;
uniform float uZoom;
uniform float uFocus;
uniform float uInvScale;
uniform float uTwist;
uniform float uBloom;
uniform float uDispersion;
uniform float uAperture;
uniform float uFocusDist;
uniform int uPal;
uniform int uQual;
uniform int uSample;
uniform int uIsFloat;
uniform int uMode;
uniform int uHeat;
uniform sampler2D uPrevTex;
int gSteps;
float gInvScale;

${GLSL_KERNEL_ROT2}
${GLSL_KERNEL_APOLLONIAN}

vec2 tunnelPath(float z) {
  return vec2(
    0.46 * sin(z * 0.23) + 0.20 * cos(z * 0.13),
    0.32 * cos(z * 0.19) - 0.15 * sin(z * 0.11)
  );
}

float smax(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return max(a, b) + h * h * k * 0.25;
}

vec4 gTrap;

float mapDE(vec3 p) {
  vec2 pc = p.xy - tunnelPath(p.z);
  float rCyl = length(pc);
  float tw = uTwist * p.z * 0.44;
  vec2 qxy = rot2(tw) * pc;

  vec3 z = vec3(qxy, p.z);
  float sc = 1.0;
  vec4 trap = vec4(1e6);
  int iters = (uQual == 0) ? 7 : ((uQual == 2) ? 9 : 8);

  for (int i = 0; i < 9; i++) {
    if (i >= iters) break;
    float r2;
    apollonianStep(z, sc, uInvScale, r2);
    trap.x = min(trap.x, r2);
    trap.y = min(trap.y, abs(z.x) + abs(z.y));
    trap.z = min(trap.z, abs(z.z));
    trap.w = min(trap.w, length(z.xy));
  }

  gTrap = trap;
  gInvScale = sc;
  float dArch = 0.24 * min(abs(z.y), abs(z.x)) / sc;
  float dRib  = (0.26 * length(z.xy) - 0.015) / sc;
  float dApol = mix(dArch, dRib, 0.28);

  float tunnelR = 0.62 + 0.08 * sin(p.z * 1.35) + 0.04 * cos(p.z * 2.7);
  float dCarve = tunnelR - rCyl;
  return smax(dApol, dCarve, 0.095);
}

float mapFast(vec3 p) {
  vec2 pc = p.xy - tunnelPath(p.z);
  float rCyl = length(pc);
  float tw = uTwist * p.z * 0.44;
  vec2 qxy = rot2(tw) * pc;

  vec3 z = vec3(qxy, p.z);
  float sc = 1.0;
  int iters = (uQual == 0) ? 6 : 7;
  for (int i = 0; i < 7; i++) {
    if (i >= iters) break;
    float r2;
    apollonianStep(z, sc, uInvScale, r2);
  }
  float dArch = 0.24 * min(abs(z.y), abs(z.x)) / sc;
  float dRib  = (0.26 * length(z.xy) - 0.015) / sc;
  float dApol = mix(dArch, dRib, 0.28);
  float tunnelR = 0.62 + 0.08 * sin(p.z * 1.35) + 0.04 * cos(p.z * 2.7);
  return smax(dApol, tunnelR - rCyl, 0.095);
}

vec3 calcNormal(vec3 p, float t) {
  float e = max(0.0006, 0.0009 * t);
  const vec2 k = vec2(1.0, -1.0);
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
  for (int i = 0; i < 4; i++) {
    float h = 0.02 + 0.07 * float(i);
    float d = mapFast(p + h * n);
    occ += (h - d) * sca;
    sca *= 0.65;
  }
  return clamp(1.0 - 3.3 * occ, 0.04, 1.0);
}

float calcSoftShadow(vec3 ro, vec3 rd, float maxT) {
  float res = 1.0;
  float t = 0.03;
  for (int i = 0; i < 14; i++) {
    float h = mapFast(ro + rd * t);
    res = min(res, 7.0 * h / t);
    t += clamp(h, 0.03, 0.28);
    if (res < 0.02 || t > maxT) break;
  }
  return clamp(res, 0.06, 1.0);
}

// 5 curated palettes: returns base albedo, emissive core, fog/env tint, accent
void getPalette(int id, float t1, float t2, out vec3 baseCol, out vec3 glowCol, out vec3 fogCol, out vec3 specTint) {
  if (id == 0) {
    // Prism Obsidian: volcanic dark obsidian glass + prismatic cyan/magenta/gold caustics + luminous warm-white core
    vec3 darkGlass = mix(vec3(0.014, 0.020, 0.042), vec3(0.065, 0.048, 0.115), t1);
    vec3 veinTint  = mix(vec3(0.06, 0.24, 0.48), vec3(0.62, 0.38, 0.12), t2);
    baseCol  = mix(darkGlass, veinTint, 0.36);
    glowCol  = mix(vec3(0.14, 0.78, 1.0), vec3(1.0, 0.76, 0.40), t2);
    fogCol   = vec3(0.008, 0.014, 0.032);
    specTint = vec3(0.92, 0.90, 1.0);
  } else if (id == 1) {
    // Phosphor Lattice: desync.us emerald/cyan terminal cathedral
    baseCol  = mix(vec3(0.006, 0.042, 0.024), vec3(0.035, 0.22, 0.14), t1);
    glowCol  = mix(vec3(0.06, 1.0, 0.34), vec3(0.16, 0.92, 0.88), t2);
    fogCol   = vec3(0.003, 0.020, 0.012);
    specTint = vec3(0.45, 1.0, 0.72);
  } else if (id == 2) {
    // Solar Foundry: molten gold / amber / crimson
    baseCol  = mix(vec3(0.055, 0.012, 0.008), vec3(0.32, 0.11, 0.025), t1);
    glowCol  = mix(vec3(1.0, 0.34, 0.05), vec3(1.0, 0.84, 0.32), t2);
    fogCol   = vec3(0.028, 0.007, 0.004);
    specTint = vec3(1.0, 0.78, 0.42);
  } else if (id == 3) {
    // Cryo Glass: glacial sapphire / diamond
    baseCol  = mix(vec3(0.012, 0.038, 0.095), vec3(0.12, 0.34, 0.58), t1);
    glowCol  = mix(vec3(0.22, 0.76, 1.0), vec3(0.86, 0.96, 1.0), t2);
    fogCol   = vec3(0.007, 0.022, 0.055);
    specTint = vec3(0.75, 0.94, 1.0);
  } else {
    // Ultraviolet Void: electric violet / neon rose
    baseCol  = mix(vec3(0.035, 0.009, 0.075), vec3(0.22, 0.045, 0.32), t1);
    glowCol  = mix(vec3(0.62, 0.16, 1.0), vec3(1.0, 0.22, 0.66), t2);
    fogCol   = vec3(0.018, 0.005, 0.038);
    specTint = vec3(0.95, 0.62, 1.0);
  }
}

// Iridescent thin-film rainbow spectrum for chromatic glass dispersion
vec3 prismSpectrum(float phase) {
  return 0.55 + 0.45 * cos(6.28318 * (phase + vec3(0.0, 0.33, 0.67)));
}

// Environment radiance along ray direction (distant tunnel core + spectral caustics)
vec3 envRadiance(vec3 rd, vec3 fogCol, vec3 glowCol, float phaseOff) {
  float fwd = max(rd.z, 0.0);
  float core = pow(fwd, 48.0);
  float halo = pow(fwd, 9.0);
  vec3 prism = prismSpectrum(atan(rd.y, rd.x) * 0.45 + rd.z * 1.1 + phaseOff);
  return fogCol * (0.35 + 0.65 * halo) + glowCol * (core * 1.25 + halo * 0.08 * (0.4 + 0.6 * uBloom)) + prism * (uBloom * 0.05 * halo);
}

// Low-discrepancy Halton sequence for progressive AA & DoF
float halton(int idx, int base) {
  float f = 1.0;
  float r = 0.0;
  int i = idx;
  for (int k = 0; k < 10; k++) {
    if (i <= 0) break;
    f /= float(base);
    r += f * float(i - (i / base) * base);
    i /= base;
  }
  return r;
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// Encode/decode HDR if running in RGBA8 fallback
vec3 encodeHdr(vec3 c) {
  if (uIsFloat == 1) return c;
  return c / (1.0 + c);
}
vec3 decodeHdr(vec3 c) {
  if (uIsFloat == 1) return c;
  return c / max(1.0 - c, 0.002);
}
${GLSL_HEAT}
void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 jitter = vec2(0.0);
  if (uSample > 0) {
    float h = hash21(frag + float(uSample) * 17.13);
    jitter = vec2(
      fract(halton(uSample + 1, 2) + h),
      fract(halton(uSample + 1, 3) + h * 1.618)
    ) - 0.5;
  }

  vec2 uv = ((frag + jitter) - 0.5 * uResolution) / min(uResolution.x, uResolution.y);

  // Camera position strictly inside the carved tunnel
  vec2 p0 = tunnelPath(uCamZ);
  vec2 pAhead = tunnelPath(uCamZ + 2.35);
  vec3 ro = vec3(p0 + uCamOffset, uCamZ);
  vec3 fwd = normalize(vec3(pAhead - (p0 + uCamOffset * 0.4), 2.35));
  vec3 worldUp = vec3(sin(uRoll), cos(uRoll), 0.0);
  vec3 right = normalize(cross(worldUp, fwd));
  vec3 up = cross(fwd, right);

  // Apply user look yaw & pitch
  float cy = cos(uYaw), sy = sin(uYaw);
  vec3 fwd1 = fwd * cy + right * sy;
  right = normalize(right * cy - fwd * sy);
  float cp = cos(uPitch), sp = sin(uPitch);
  vec3 lookDir = normalize(fwd1 * cp + up * sp);
  up = normalize(cross(lookDir, right));

  float fovScale = 1.15 * uZoom;
  vec3 rd = normalize(lookDir * fovScale + right * uv.x + up * uv.y);

  // Thin-lens Depth of Field bokeh during progressive refinement. ART only.
  float focusD = (uFocusDist > 0.05) ? uFocusDist : uFocus;
  if (uMode == 0 && uHeat == 0 && uSample > 0 && uAperture > 0.005) {
    float h = hash21(frag * 0.73 + float(uSample) * 31.7);
    float a = 6.28318 * fract(halton(uSample + 1, 5) + h);
    float r = sqrt(fract(halton(uSample + 1, 7) + h * 1.414));
    vec2 disk = vec2(cos(a), sin(a)) * r * (uAperture * 0.13);
    vec3 focusPt = ro + rd * focusD;
    ro += right * disk.x + up * disk.y;
    rd = normalize(focusPt - ro);
  }

  // Traveling lights ahead down the tunnel
  vec3 l1Pos = vec3(tunnelPath(uCamZ + 2.65), uCamZ + 2.65);
  vec3 l2Pos = vec3(tunnelPath(uCamZ + 6.40), uCamZ + 6.40);

  // Primary raymarch + volumetric glow accumulation
  int maxSteps = (uQual == 0) ? 72 : ((uQual == 2) ? 116 : 92);
  float t = 0.02;
  float maxDist = 18.0;
  bool hit = false;
  vec3 volGlow = vec3(0.0);
  vec4 hitTrap = vec4(1.0);
  gSteps = 0;
  float hitScale = 1.0;

  // Palette base for volumetric pass
  vec3 pBase0, pGlow0, pFog0, pSpec0;
  getPalette(uPal, 0.5, 0.5, pBase0, pGlow0, pFog0, pSpec0);

  for (int i = 0; i < 116; i++) {
    if (i >= maxSteps) break;
    gSteps = i + 1;
    vec3 pos = ro + rd * t;
    float d = mapDE(pos);

    // Selective volumetric energy filaments deep in crystal folds
    float foldEnergy = pow(clamp(1.0 - gTrap.x * 1.35, 0.0, 1.0), 3.2);
    float archGlow = exp(-abs(d) * 58.0) * (0.0008 + 0.0038 * uBloom) * foldEnergy;
    float pulse = 0.65 + 0.35 * sin(pos.z * 2.4 - uTime * 1.6 + gTrap.x * 6.0);
    vec3 filCol = mix(pGlow0, prismSpectrum(pos.z * 0.20 + gTrap.x * 1.8), clamp(uBloom * 0.45, 0.0, 0.80));
    volGlow += filCol * archGlow * pulse * exp(-t * 0.26) * smoothstep(0.4, 2.0, t);

    if (d < 0.0012 * (1.0 + t * 0.55)) {
      hit = true;
      hitTrap = gTrap;
      hitScale = gInvScale;
      break;
    }
    t += d * 0.78;
    if (t > maxDist) break;
  }

  vec3 col;
  if (hit) {
    vec3 p = ro + rd * t;
    vec3 n = calcNormal(p, t);
    float ao = calcAO(p, n);

    float t1 = clamp(hitTrap.x * 0.85, 0.0, 1.0);
    float t2 = clamp(exp(-hitTrap.y * 1.35), 0.0, 1.0);
    vec3 baseCol, glowCol, fogCol, specTint;
    getPalette(uPal, t1, t2, baseCol, glowCol, fogCol, specTint);

    // Direct lighting from Light 1 (near core) and Light 2 (deep nave beacon)
    vec3 toL1 = l1Pos - p;
    float dL1 = length(toL1);
    vec3 l1Dir = toL1 / max(dL1, 0.001);
    float att1 = 1.0 / (1.0 + 0.16 * dL1 * dL1);
    float sh1 = calcSoftShadow(p + n * 0.006, l1Dir, min(dL1, 4.5));
    float diff1 = max(dot(n, l1Dir), 0.0);
    vec3 h1 = normalize(l1Dir - rd);
    // Cone-traced roughness: widen the specular lobe with pixel cone angle to calm autopilot shimmer.
    float cone = t * (1.15 / max(uResolution.y, 1.0));
    float rough = clamp(0.08 + cone * 18.0 + 0.04 * log(max(hitScale, 1.0)), 0.08, 0.85);
    float specPow1 = mix(42.0, 10.0, rough);
    float spec1 = pow(max(dot(n, h1), 0.0), specPow1);

    vec3 toL2 = l2Pos - p;
    float dL2 = length(toL2);
    vec3 l2Dir = toL2 / max(dL2, 0.001);
    float att2 = 1.0 / (1.0 + 0.07 * dL2 * dL2);
    float diff2 = max(dot(n, l2Dir), 0.0);
    vec3 h2 = normalize(l2Dir - rd);
    float spec2 = pow(max(dot(n, h2), 0.0), mix(28.0, 8.0, rough));

    // Emissive orbit-trap veins trapped inside crystal folds
    float veinMask = pow(clamp(1.0 - hitTrap.x * 1.45, 0.0, 1.0), 3.6) * (0.55 + 0.45 * sin(p.z * 2.6 - uTime * 1.8));
    vec3 emissive = glowCol * veinMask * (0.18 + 0.58 * uBloom);

    // Direct surface radiance (high-contrast obsidian & crystal lighting)
    vec3 direct = baseCol * (0.08 * ao + 1.55 * diff1 * att1 * sh1 * (0.35 + 0.65 * glowCol) + 0.95 * diff2 * att2 * specTint)
                + specTint * (1.80 * spec1 * att1 * sh1 + 0.75 * spec2 * att2)
                + emissive;

    // Fresnel & 2-Bounce Reflection + Chromatic RGB Dispersion
    float NdotV = max(dot(n, -rd), 0.0);
    float fres = 0.04 + 0.96 * pow(1.0 - NdotV, 3.2);
    vec3 rDir = reflect(rd, n);

    // Bounce 1 fast raymarch along reflection ray
    int reflSteps = (uQual == 0) ? 20 : ((uQual == 2) ? 36 : 28);
    float rt = 0.025;
    bool rHit = false;
    for (int i = 0; i < 36; i++) {
      if (i >= reflSteps) break;
      float hd = mapFast(p + rDir * rt);
      if (hd < 0.004 * (1.0 + rt)) { rHit = true; break; }
      rt += hd * 0.85;
      if (rt > 7.5) break;
    }

    vec3 reflCol;
    if (rHit) {
      vec3 rp = p + rDir * rt;
      vec3 rn = calcNormal(rp, rt);
      vec3 rlDir = normalize(l1Pos - rp);
      float rDiff = max(dot(rn, rlDir), 0.0);
      float rSpec = pow(max(dot(rn, normalize(rlDir - rDir)), 0.0), 28.0);
      vec3 rDir2 = reflect(rDir, rn);
      vec3 b2Env = envRadiance(rDir2, fogCol, glowCol, 0.25);
      reflCol = baseCol * (0.14 + 0.85 * rDiff) + glowCol * (0.75 * rSpec) + b2Env * 0.35;
      reflCol = mix(reflCol, fogCol, 1.0 - exp(-rt * 0.28));
    } else {
      reflCol = envRadiance(rDir, fogCol, glowCol, 0.0);
    }

    // Chromatic RGB Glass Dispersion: prismatic rainbow edges & RGB-split specular caustics
    float dispAmt = 0.11 * uDispersion;
    vec3 dispCol = vec3(0.0);
    if (uDispersion > 0.01) {
      vec3 rR = normalize(rDir + n * dispAmt + right * (dispAmt * 0.8));
      vec3 rG = rDir;
      vec3 rB = normalize(rDir - n * dispAmt - right * (dispAmt * 0.8));
      float cR = envRadiance(rR, fogCol, glowCol, 0.00).r + pow(max(dot(rR, l1Dir), 0.0), 14.0) * 2.1;
      float cG = envRadiance(rG, fogCol, glowCol, 0.33).g + pow(max(dot(rG, l1Dir), 0.0), 14.0) * 2.1;
      float cB = envRadiance(rB, fogCol, glowCol, 0.67).b + pow(max(dot(rB, l1Dir), 0.0), 14.0) * 2.1;
      vec3 irid = prismSpectrum(NdotV * 2.4 + t1 * 1.1 + p.z * 0.18);
      dispCol = vec3(cR, cG, cB) * (0.40 * uDispersion) + irid * (pow(1.0 - NdotV, 2.2) * (0.35 * uDispersion * uDispersion + 0.25 * uDispersion));
    }

    col = direct * ao + (reflCol * (0.42 + 0.38 * fres) + dispCol * (0.28 + 0.72 * fres)) * fres;

    // MATH: false-color the accumulated inversion scale so it reads clearly vs ART.
    if (uMode == 1) {
      float s = clamp(log(max(hitScale, 1.0)) / 5.5, 0.0, 1.0);
      vec3 mathCol;
      if (s < 0.33) mathCol = mix(vec3(0.08, 0.02, 0.28), vec3(0.92, 0.08, 0.62), s / 0.33);
      else if (s < 0.66) mathCol = mix(vec3(0.92, 0.08, 0.62), vec3(1.00, 0.55, 0.08), (s - 0.33) / 0.33);
      else mathCol = mix(vec3(1.00, 0.55, 0.08), vec3(1.00, 0.95, 0.28), (s - 0.66) / 0.34);
      float lit = 0.42 + 0.58 * clamp(diff1 * att1 * 0.85 + 0.25, 0.0, 1.0);
      col = mathCol * lit;
    }

    // Deep atmospheric tunnel recession. MATH / DEBUG skip fog washout so
    // diagnostic ramps stay crisp. ART uses a lower fog floor so voids stay obsidian.
    if (uMode == 0 && uHeat == 0) {
      float fogAmt = 1.0 - exp(-t * t * 0.016 - t * 0.065);
      vec3 deepFog = mix(fogCol * 0.08, envRadiance(rd, fogCol, glowCol, 0.0) * 0.22, 0.22);
      col = mix(col, deepFog, clamp(fogAmt, 0.0, 0.94));
    }
  } else {
    col = envRadiance(rd, pFog0, pGlow0, 0.0);
    if (uMode == 0 && uHeat == 0) col = mix(pFog0 * 0.18, col, 0.38);
    else if (uMode == 1) col *= 0.12;
  }

  if (uMode == 0 && uHeat == 0) col += min(volGlow, vec3(0.45));
  col = max(col, vec3(0.0));
  if (uHeat == 1 || uMode == 2) {
    col = heatRamp(float(gSteps) / float(max(maxSteps, 1)));
  }

  // Progressive temporal accumulation blend
  float normDepth = clamp(t / 14.0, 0.0, 1.0);
  if (uSample > 0) {
    vec3 prev = decodeHdr(texture(uPrevTex, vUv).rgb);
    float w = 1.0 / float(uSample + 1);
    col = mix(prev, col, w);
    normDepth = texture(uPrevTex, vUv).a;
  }

  fragColor = vec4(encodeHdr(col), normDepth);
}`;

  // Pass 2A: Bright-pass HDR threshold + Horizontal 9-tap Gaussian Blur
  const FRAG_BLOOM_H = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform vec2 uTexelSize;
uniform int uIsFloat;
uniform float uBloom;

vec3 decodeHdr(vec3 c) {
  if (uIsFloat == 1) return c;
  return c / max(1.0 - c, 0.002);
}

vec3 brightPass(vec3 c) {
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float knee = 0.55;
  float soft = max(lum - knee, 0.0);
  float contrib = soft / max(lum, 0.0001);
  return c * contrib;
}

void main() {
  if (uBloom <= 0.005) { fragColor = vec4(0.0); return; }
  const float w[5] = float[5](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);
  vec3 acc = brightPass(decodeHdr(texture(uTex, vUv).rgb)) * w[0];
  for (int i = 1; i < 5; i++) {
    vec2 off = vec2(uTexelSize.x * float(i) * 1.85, 0.0);
    acc += brightPass(decodeHdr(texture(uTex, vUv + off).rgb)) * w[i];
    acc += brightPass(decodeHdr(texture(uTex, vUv - off).rgb)) * w[i];
  }
  vec3 outCol = (uIsFloat == 1) ? acc : (acc / (1.0 + acc));
  fragColor = vec4(outCol, 1.0);
}`;

  // Pass 2B: Vertical 9-tap Gaussian Blur
  const FRAG_BLOOM_V = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform vec2 uTexelSize;
uniform int uIsFloat;

vec3 decodeHdr(vec3 c) {
  if (uIsFloat == 1) return c;
  return c / max(1.0 - c, 0.002);
}

void main() {
  const float w[5] = float[5](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);
  vec3 acc = decodeHdr(texture(uTex, vUv).rgb) * w[0];
  for (int i = 1; i < 5; i++) {
    vec2 off = vec2(0.0, uTexelSize.y * float(i) * 1.85);
    acc += decodeHdr(texture(uTex, vUv + off).rgb) * w[i];
    acc += decodeHdr(texture(uTex, vUv - off).rgb) * w[i];
  }
  vec3 outCol = (uIsFloat == 1) ? acc : (acc / (1.0 + acc));
  fragColor = vec4(outCol, 1.0);
}`;

  // Pass 3: Optical Composite (Chromatic Edge Aberration + Additive HDR Bloom + Vignette + AgX)
  const FRAG_COMP = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSceneTex;
uniform sampler2D uBloomTex;
uniform float uBloom;
uniform float uAperture;
uniform float uFocusDist;
uniform vec2 uResolution;
uniform int uIsFloat;
uniform int uBypassTone;
uniform int uSample;
uniform int uMode;
uniform int uHeat;

vec3 decodeHdr(vec3 c) {
  if (uIsFloat == 1) return c;
  return c / max(1.0 - c, 0.002);
}

${GLSL_AGX}
${GLSL_HEAT}

void main() {
  vec2 d = vUv - 0.5;
  float r2 = dot(d, d);

  if (uBypassTone == 1) {
    // MATH / DEBUG: diagnostic ramps straight to the canvas, no bloom, CA, DoF, vignette, or AgX.
    vec3 col = decodeHdr(texture(uSceneTex, vUv).rgb);
    col = clamp(col, 0.0, 1.0);
    if (uMode == 1 && uHeat == 0) {
      col = pow(col, vec3(1.0 / 2.2));
    }
    fragColor = vec4(col, 1.0);
    return;
  }

  // Subtle optical radial chromatic aberration near lens periphery
  vec2 caOff = d * (0.0042 * uBloom * r2);
  vec3 scene;
  bool liveDof = (uBypassTone == 0 && uMode == 0 && uSample == 0 && uAperture > 0.01);
  if (liveDof) {
    float depth = texture(uSceneTex, vUv).a;
    float focusN = clamp(uFocusDist / 14.0, 0.0, 1.0);
    float coc = clamp(abs(depth - focusN) / max(focusN, 0.0286) * uAperture, 0.0, 1.0);
    float radiusPx = coc * 10.0;
    vec2 texel = 1.0 / max(uResolution, vec2(1.0));
    vec2 poisson[8] = vec2[8](
      vec2(-0.326, -0.406), vec2(-0.840, -0.074), vec2(-0.696, 0.457), vec2(-0.203, 0.621),
      vec2(0.962, -0.195), vec2(0.473, -0.480), vec2(0.519, 0.767), vec2(0.185, -0.893)
    );
    vec3 acc = decodeHdr(texture(uSceneTex, vUv).rgb);
    for (int i = 0; i < 8; i++) {
      vec2 uv = clamp(vUv + poisson[i] * radiusPx * texel, 0.001, 0.999);
      acc += decodeHdr(texture(uSceneTex, uv).rgb);
    }
    scene = acc / 9.0;
  } else {
    scene.r = decodeHdr(texture(uSceneTex, clamp(vUv + caOff, 0.001, 0.999)).rgb).r;
    scene.g = decodeHdr(texture(uSceneTex, vUv).rgb).g;
    scene.b = decodeHdr(texture(uSceneTex, clamp(vUv - caOff, 0.001, 0.999)).rgb).b;
  }

  vec3 bloom = decodeHdr(texture(uBloomTex, vUv).rgb);
  vec3 col = scene + bloom * (0.38 * uBloom * uBloom + 0.18 * uBloom);

  // Cinematic optical vignette
  float vig = 1.0 - 0.42 * r2;
  col *= vig;

  // Exposure + AgX tone mapping to preserve cyan chromatic dispersion + sRGB gamma
  col = agxTone(col * 1.18);
  col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));
  // Display-space shadow anchoring after gamma so AgX toe lift does not wash voids.
  col = max(col - vec3(0.045), vec3(0.0)) / 0.955;
  col = pow(max(col, vec3(0.0)), vec3(1.38));
  vec3 curved = col * col * (3.0 - 2.0 * col);
  col = mix(col, curved, 0.34);
  fragColor = vec4(col, 1.0);
}`;

  const PALETTE_META = [
    { name: "Prism Obsidian",   swatches: ["#0d1424", "#2e8cd9", "#f2b85a", "#e8f6ff"] },
    { name: "Phosphor Lattice", swatches: ["#051e14", "#18a868", "#1aff6b", "#40f2eb"] },
    { name: "Solar Foundry",    swatches: ["#240a08", "#9e4812", "#ff6b14", "#ffe673"] },
    { name: "Cryo Glass",       swatches: ["#0a1a38", "#529ee0", "#59d1ff", "#ebfbff"] },
    { name: "Ultraviolet Void", swatches: ["#17082e", "#731f94", "#ad38ff", "#ff4db8"] },
  ];

  let state = Object.assign({}, DEFAULTS);
  let simTime = 0.0;
  let sampleCount = 0;
  let accumRead = 0;
  let uiVisible = true;
  let toastTimer = 0;

  const ZOOM_MIN = 0.55, ZOOM_MAX = 2.40;
  const $ = (id) => host.querySelector("#" + id);
  const canvas = host.querySelector(".gl");
  const panel = $("panel");
  const toastEl = host.querySelector(".toast");
  const errEl = host.querySelector(".error");

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2000);
  }
  function fail(msg) {
    errEl.hidden = false;
    errEl.textContent = msg;
  }

  const gl = canvas.getContext("webgl2", {
    antialias: false,
    depth: false,
    stencil: false,
    alpha: false,
    preserveDrawingBuffer: true,
    powerPreference: "high-performance",
  });
  if (!gl) {
    fail("WebGL2 is required to render Apollonian Crystal Tunnel.");
    return { unmount() { els.forEach((e) => e.remove()); } };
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

  let progMarch = null, progBloomH = null, progBloomV = null, progComp = null;
  try {
    progMarch  = link(VERT, FRAG_MARCH);
    progBloomH = link(VERT, FRAG_BLOOM_H);
    progBloomV = link(VERT, FRAG_BLOOM_V);
    progComp   = link(VERT, FRAG_COMP);
  } catch (e) {
    fail(String((e && e.message) || e));
    return { unmount() { els.forEach((e) => e.remove()); } };
  }

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const getUniforms = (prog, names) => {
    const m = {};
    names.forEach((n) => { m[n] = gl.getUniformLocation(prog, n); });
    return m;
  };
  const UM = getUniforms(progMarch, [
    "uResolution","uTime","uCamZ","uCamOffset","uYaw","uPitch","uRoll","uZoom","uFocus",
    "uInvScale","uTwist","uBloom","uDispersion","uAperture","uFocusDist","uPal","uQual","uSample","uIsFloat","uMode","uHeat","uPrevTex",
  ]);
  const UBH = getUniforms(progBloomH, ["uTex","uTexelSize","uIsFloat","uBloom"]);
  const UBV = getUniforms(progBloomV, ["uTex","uTexelSize","uIsFloat"]);
  const UC  = getUniforms(progComp,   ["uSceneTex","uBloomTex","uBloom","uAperture","uFocusDist","uResolution","uIsFloat","uBypassTone","uSample","uMode","uHeat"]);

  // Detect float render target support cleanly with RGBA8 fallback
  const hasFloatExt = !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
  let useFloatFbo = hasFloatExt;

  let accumTex = [null, null], accumFbo = [null, null];
  let bloomTex = [null, null], bloomFbo = [null, null];
  let fboW = 0, fboH = 0, bloomW = 0, bloomH = 0;

  function createTarget(w, h, useFloat) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (useFloat) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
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
      if (bloomFbo[i]) gl.deleteFramebuffer(bloomFbo[i]);
      if (bloomTex[i]) gl.deleteTexture(bloomTex[i]);
      accumFbo[i] = accumTex[i] = bloomFbo[i] = bloomTex[i] = null;
    }
  }

  function rebuildTargets(w, h) {
    destroyTargets();
    fboW = w;
    fboH = h;
    bloomW = Math.max(1, w >> 1);
    bloomH = Math.max(1, h >> 1);

    let t0 = createTarget(fboW, fboH, useFloatFbo);
    if (!t0.ok && useFloatFbo) {
      gl.deleteFramebuffer(t0.fbo);
      gl.deleteTexture(t0.tex);
      useFloatFbo = false;
      t0 = createTarget(fboW, fboH, false);
    }
    const t1 = createTarget(fboW, fboH, useFloatFbo);
    const b0 = createTarget(bloomW, bloomH, useFloatFbo);
    const b1 = createTarget(bloomW, bloomH, useFloatFbo);
    accumTex = [t0.tex, t1.tex];
    accumFbo = [t0.fbo, t1.fbo];
    bloomTex = [b0.tex, b1.tex];
    bloomFbo = [b0.fbo, b1.fbo];
    sampleCount = 0;
    accumRead = 0;
  }

  function isMobileViewport() {
    return window.innerWidth < 820 || (window.matchMedia && matchMedia("(pointer: coarse)").matches && window.innerWidth < 1100);
  }
  function effectiveQual() {
    if (state.qual === 1) return 0; // Fast
    if (state.qual === 2) return 2; // High
    return isMobileViewport() ? 0 : 1; // Auto
  }
  function effectiveDpr() {
    return nativeDpr(state.qual, { highCap: 1.75, autoCap: 1.35 }) * drs.scale();
  }
  const drs = createDrs({ isAuto: () => state.qual === 0, dragScale: 0.58 });
  bindSliderScale(drs, host, signal, () => { resetAccum(); render(false); });
  let gpuLoop = null;
  const inertia = createCameraInertia();
  let visMode = 0, heatOn = false, chrome = null;

  function resetAccum() {
    sampleCount = 0;
    updateRefineUI();
  }

  function resize() {
    const dpr = effectiveDpr();
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h || fboW !== w || fboH !== h) {
      canvas.width = w;
      canvas.height = h;
      rebuildTargets(w, h);
    }
  }
  on(window, "resize", () => { resize(); render(); });

  function getCameraParams() {
    const p = VIEW_PRESETS[state.view] || VIEW_PRESETS[0];
    const zPos = (state.mode === 0) ? (p.zOff + simTime * 1.15) : (p.zOff + state.zFree);
    // Gentle banking roll proportional to tunnel curvature in Autopilot
    const bank = (state.mode === 0)
      ? (0.14 * Math.cos(zPos * 0.23) - 0.06 * Math.sin(zPos * 0.13))
      : 0.0;
    const xOff = clamp(p.xOff, -0.22, 0.22);
    const yOff = clamp(p.yOff, -0.22, 0.22);
    const yaw = p.yaw + state.yawOff;
    const pitch = clamp(p.pitch + state.pitchOff, -1.25, 1.25);
    const effZoom = clamp(p.zoom * state.zoom, 0.45, 3.2);
    return { zPos, xOff, yOff, yaw, pitch, roll: bank, zoom: effZoom, focus: p.focus };
  }

  function isMoving() {
    return (state.anim && state.speed > 0 && state.mode === 0) || dragging || keysHeld.size > 0;
  }

  function updateRefineUI() {
    const row = $("refineStatus");
    const lbl = $("refineLabel");
    if (!row || !lbl) return;
    if (isMoving()) {
      row.classList.remove("refined");
      lbl.textContent = "Live Flight";
    } else if (sampleCount >= MAX_SAMPLES) {
      row.classList.add("refined");
      lbl.textContent = `Refined (${MAX_SAMPLES}x)`;
    } else {
      row.classList.remove("refined");
      lbl.textContent = `Refining ${Math.max(1, sampleCount)}/${MAX_SAMPLES}`;
    }
  }

  let keepSize = false;
  function render(stepSample = false) {
    if (!alive || !progMarch) return;
    noteGpuDraw();
    if (!keepSize) resize();

    const writeIdx = 1 - accumRead;
    const cam = getCameraParams();
    const sIdx = stepSample ? sampleCount : 0;

    // Pass 1: HDR Raymarch + Accumulation
    gl.bindFramebuffer(gl.FRAMEBUFFER, accumFbo[writeIdx]);
    gl.viewport(0, 0, fboW, fboH);
    gl.useProgram(progMarch);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, accumTex[accumRead]);
    gl.uniform1i(UM.uPrevTex, 0);
    gl.uniform2f(UM.uResolution, fboW, fboH);
    gl.uniform1f(UM.uTime, simTime);
    gl.uniform1f(UM.uCamZ, cam.zPos);
    gl.uniform2f(UM.uCamOffset, cam.xOff, cam.yOff);
    gl.uniform1f(UM.uYaw, cam.yaw);
    gl.uniform1f(UM.uPitch, cam.pitch);
    gl.uniform1f(UM.uRoll, cam.roll);
    gl.uniform1f(UM.uZoom, cam.zoom);
    gl.uniform1f(UM.uFocus, cam.focus);
    gl.uniform1f(UM.uInvScale, state.invScale);
    gl.uniform1f(UM.uTwist, state.twist);
    gl.uniform1f(UM.uBloom, state.bloom);
    gl.uniform1f(UM.uDispersion, state.dispersion);
    gl.uniform1f(UM.uAperture, state.aperture);
    gl.uniform1f(UM.uFocusDist, state.focusDist);
    gl.uniform1i(UM.uPal, state.pal | 0);
    gl.uniform1i(UM.uQual, effectiveQual());
    gl.uniform1i(UM.uSample, sIdx);
    gl.uniform1i(UM.uIsFloat, useFloatFbo ? 1 : 0);
    gl.uniform1i(UM.uMode, visMode | 0);
    gl.uniform1i(UM.uHeat, heatOn ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Swap accumulation read/write
    accumRead = writeIdx;
    if (stepSample) {
      sampleCount = Math.min(sampleCount + 1, MAX_SAMPLES);
    } else {
      sampleCount = 1;
    }

    const opticsOn = visMode === 0 && !heatOn;

    // Pass 2: separable bloom. MATH / DEBUG skip both bloom draws.
    if (opticsOn) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomFbo[0]);
      gl.viewport(0, 0, bloomW, bloomH);
      gl.useProgram(progBloomH);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, accumTex[accumRead]);
      gl.uniform1i(UBH.uTex, 0);
      gl.uniform2f(UBH.uTexelSize, 1.0 / bloomW, 1.0 / bloomH);
      gl.uniform1i(UBH.uIsFloat, useFloatFbo ? 1 : 0);
      gl.uniform1f(UBH.uBloom, state.bloom);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomFbo[1]);
      gl.viewport(0, 0, bloomW, bloomH);
      gl.useProgram(progBloomV);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, bloomTex[0]);
      gl.uniform1i(UBV.uTex, 0);
      gl.uniform2f(UBV.uTexelSize, 1.0 / bloomW, 1.0 / bloomH);
      gl.uniform1i(UBV.uIsFloat, useFloatFbo ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // Pass 3: Optical Composite to Screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(progComp);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, accumTex[accumRead]);
    gl.uniform1i(UC.uSceneTex, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, bloomTex[1]);
    gl.uniform1i(UC.uBloomTex, 1);
    gl.uniform1f(UC.uBloom, opticsOn ? state.bloom : 0.0);
    gl.uniform1f(UC.uAperture, state.aperture);
    gl.uniform1f(UC.uFocusDist, state.focusDist);
    gl.uniform2f(UC.uResolution, canvas.width, canvas.height);
    gl.uniform1i(UC.uIsFloat, useFloatFbo ? 1 : 0);
    gl.uniform1i(UC.uBypassTone, opticsOn ? 0 : 1);
    gl.uniform1i(UC.uSample, sIdx);
    gl.uniform1i(UC.uMode, visMode | 0);
    gl.uniform1i(UC.uHeat, heatOn ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    updateRefineUI();
    if (chrome) chrome.paintTelemetry();
  }

  // Animation & progressive refinement loop
  let lastT = performance.now();
  const keysHeld = new Set();
  let dragging = false;

  function frame(now) {
    const dtInertia = Math.min(Math.max((now - lastT) / 1000, 0), 0.1);
    const coast = inertia.tick(dtInertia);
    if (coast.moving) {
      state.yawOff -= coast.x * 0.0052;
      state.pitchOff = clamp(state.pitchOff + coast.y * 0.0046, -1.25, 1.25);
      if (coast.z) state.zoom = clamp(state.zoom * Math.exp(coast.z), ZOOM_MIN, ZOOM_MAX);
      resetAccum();
      render(false);
    }
    const dt = clamp((now - lastT) / 1000, 0, 0.1);
    lastT = now;
    drs.tick(now);
    let moved = false, zoomKey = false;
    if (keysHeld.has("ArrowUp")) {
      if (state.mode === 1) { state.zFree += 1.6 * dt; }
      else { state.zoom = clamp(state.zoom * Math.exp(0.90 * dt), ZOOM_MIN, ZOOM_MAX); zoomKey = true; }
      moved = true;
    }
    if (keysHeld.has("ArrowDown")) {
      if (state.mode === 1) { state.zFree -= 1.6 * dt; }
      else { state.zoom = clamp(state.zoom * Math.exp(-0.90 * dt), ZOOM_MIN, ZOOM_MAX); zoomKey = true; }
      moved = true;
    }
    if (state.anim && state.speed > 0 && state.mode === 0) {
      simTime += dt * state.speed;
      moved = true;
    }

    if (moved) {
      if (zoomKey) syncUI();
      sampleCount = 0;
      drs.markInteract();
      render(false);
    } else if (!dragging && sampleCount < MAX_SAMPLES) {
      drs.markSettle();
      // Progressive subpixel AA + DoF bokeh refinement while still/paused
      render(true);
    }
  }

  // Pointer drag to look / steer + wheel / pinch to zoom or dolly
  const ptrs = new Map();
  let lastX = 0, lastY = 0, pinchDist = 0, pinchZoom = 1;
  on(canvas, "pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      canvas.classList.add("dragging");
      drs.markInteract();
    } else if (ptrs.size === 2) {
      const [a, b] = Array.from(ptrs.values());
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      pinchZoom = state.zoom;
    }
  });
  on(canvas, "pointermove", (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1 && dragging) {
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      state.yawOff -= dx * 0.0052;
      state.pitchOff = clamp(state.pitchOff + dy * 0.0046, -1.25, 1.25);
      resetAccum();
      render(false);
    } else if (ptrs.size === 2) {
      const [a, b] = Array.from(ptrs.values());
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      state.zoom = clamp(pinchZoom * (d / pinchDist), ZOOM_MIN, ZOOM_MAX);
      syncUI();
      resetAccum();
      render(false);
    }
  });
  const endPtr = (e) => {
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinchDist = 0;
    if (ptrs.size === 0) {
      dragging = false;
      canvas.classList.remove("dragging");
      drs.markSettle();
    }
  };
  on(canvas, "pointerup", endPtr);
  on(canvas, "pointercancel", endPtr);
  on(canvas, "wheel", (e) => {
    e.preventDefault();
    if (state.mode === 1) {
      state.zFree -= e.deltaY * 0.0035;
    } else {
      state.zoom = clamp(state.zoom * Math.exp(-e.deltaY * 0.0014), ZOOM_MIN, ZOOM_MAX);
      syncUI();
    }
    drs.markInteract();
    resetAccum();
    render(false);
    drs.markSettle();
  }, { passive: false });
  on(canvas, "dblclick", () => { resetView(); toast("View reset"); });

  bindStandardHotkeys({
    signal,
    onSpace: () => {
      state.anim = !state.anim;
      syncUI();
      if (!state.anim) resetAccum();
      toast(state.anim ? "Playing flight" : "Paused / refining optics");
    },
    onR: () => { resetView(); toast("View reset"); },
    onH: () => { setUIVisible(!uiVisible); },
    onF: () => { toggleFullscreen(host); },
    onM: () => { if (chrome) chrome.cycleMode(); },
    onD: () => { if (chrome) chrome.toggleHeat(); },
    onC: () => { hashState.copyLink($("linkBtn")); },
    onS: () => { saveHiRes(); },
    onExtra: (e) => {
      if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); keysHeld.add(e.key); return; }
      if (e.key === "v" || e.key === "V") {
        state.view = (state.view + 1) % VIEW_PRESETS.length;
        state.yawOff = 0; state.pitchOff = 0; state.zoom = 1.0; state.zFree = 0;
        state.focusDist = VIEW_PRESETS[state.view].focus;
        syncUI(); resetAccum(); render(false);
        toast("View: " + VIEW_PRESETS[state.view].name);
      }
    },
  });
  on(window, "keyup", (e) => { keysHeld.delete(e.key); });

  function resetView() {
    state.yawOff = 0;
    state.pitchOff = 0;
    state.zoom = 1.0;
    state.zFree = 0;
    syncUI();
    resetAccum();
    render(false);
  }
  function resetAll() {
    Object.assign(state, DEFAULTS);
    simTime = 0.0;
    syncUI();
    resetAccum();
    render(false);
  }

  // URL hash state (shared helper): compact, defaults omitted, debounced replaceState.
  const hashState = createHashState({
    clock: { get: () => simTime, set: (t) => { simTime = t; }, held: () => state.mode !== 0 },
    defaults: DEFAULTS,
    getState: () => state,
    delay: 200,
    fields: [
      { key: "mode", hash: "m", type: "int", min: 0, max: 1 },
      { key: "view", hash: "v", type: "int", min: 0, max: VIEW_PRESETS.length - 1 },
      { key: "zoom", hash: "z", digits: 3, min: ZOOM_MIN, max: ZOOM_MAX },
      { key: "yawOff", hash: "yo", digits: 3, min: -6.28, max: 6.28 },
      { key: "pitchOff", hash: "po", digits: 3, min: -1.25, max: 1.25 },
      { key: "zFree", hash: "zf", digits: 3 },
      { key: "invScale", hash: "is", digits: 3, min: 1.05, max: 1.55 },
      { key: "twist", hash: "tw", digits: 2, min: 0, max: 1.2 },
      { key: "bloom", hash: "bl", digits: 2, min: 0, max: 2 },
      { key: "dispersion", hash: "ds", digits: 2, min: 0, max: 2 },
      { key: "aperture", hash: "ap", digits: 2, min: 0, max: 1.5 },
      { key: "focusDist", hash: "fd", digits: 2, min: 0.6, max: 6 },
      { key: "pal", hash: "pal", type: "int", min: 0, max: PALETTE_META.length - 1 },
      { key: "qual", hash: "q", type: "int", min: 0, max: 2 },
      { key: "speed", hash: "sp", digits: 2, min: 0, max: 2.5 },
      { key: "anim", hash: "p", type: "invbool" },
    ],
    afterDecode: (map) => {
      if (!("p" in map) && "a" in map) state.anim = map.a !== "0";
      if (!("ap" in map) && "df" in map) {
        const v = parseFloat(map.df);
        if (Number.isFinite(v)) state.aperture = v;
      }
    },
  });
  state = hashState.watch(state);
  function encodeHash() {
    const q = hashState.encode();
    return q ? "#" + q : "";
  }
  function decodeHash() { hashState.decode(); }
  hashState.listen(() => {
    decodeHash();
    syncUI();
    resize();
    resetAccum();
    render(false);
  }, signal);

  function setUIVisible(v) {
    uiVisible = !!v;
    host.classList.toggle("ui-hidden", !uiVisible);
    updateShowBtn();
  }

  const fmt = {
    zoom: (v) => v.toFixed(2) + "x",
    invScale: (v) => v.toFixed(3),
    twist: (v) => v.toFixed(2),
    bloom: (v) => v.toFixed(2),
    dispersion: (v) => v.toFixed(2),
    aperture: (v) => v.toFixed(2),
    focusDist: (v) => v.toFixed(2),
    speed: (v) => v.toFixed(2) + "x",
  };

  function syncUI() {
    panel.querySelectorAll("[data-range]").forEach((inp) => {
      const k = inp.dataset.range;
      inp.value = String(state[k]);
      const min = parseFloat(inp.min), max = parseFloat(inp.max);
      const pct = ((state[k] - min) / (max - min)) * 100;
      inp.style.setProperty("--pct", clamp(pct, 0, 100).toFixed(1) + "%");
      const vEl = panel.querySelector(`[data-val="${k}"]`);
      if (vEl && fmt[k]) vEl.textContent = fmt[k](state[k]);
    });
    const mark = (sel, onFn) => {
      panel.querySelectorAll(sel).forEach((b) => {
        const pressed = !!onFn(b);
        b.setAttribute("aria-pressed", String(pressed));
        b.classList.toggle("active", pressed);
      });
    };
    mark("#modeSeg button", (b) => Number(b.dataset.mode) === state.mode);
    mark("#viewSeg button", (b) => Number(b.dataset.view) === state.view);
    mark("#qualSeg button", (b) => Number(b.dataset.qual) === state.qual);
    mark("#palPresets button", (b) => Number(b.dataset.pal) === state.pal);
    mark("#modeViewSeg button", (b) => Number(b.dataset.vismode) === visMode);
    const pb = $("playBtn");
    if (pb) {
      pb.textContent = state.anim ? "|| Pause" : "> Play";
      pb.setAttribute("aria-pressed", String(state.anim));
    }
    updateRefineUI();
  }

  function bindUI() {
    const palWrap = $("palPresets");
    PALETTE_META.forEach((p, idx) => {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.pal = String(idx);
      const grad = `linear-gradient(90deg, ${p.swatches.join(", ")})`;
      b.innerHTML = `<span class="swatch" style="background:${grad}"></span><span>${p.name}</span>`;
      on(b, "click", () => {
        state.pal = idx;
        syncUI(); resetAccum(); render(false);
      });
      palWrap.appendChild(b);
    });

    panel.querySelectorAll("[data-range]").forEach((inp) => {
      on(inp, "input", () => {
        const k = inp.dataset.range;
        state[k] = parseFloat(inp.value);
        syncUI(); resetAccum(); render(false);
      });
    });

    panel.querySelectorAll("#modeSeg button").forEach((b) => {
      on(b, "click", () => {
        const nextMode = Number(b.dataset.mode);
        if (nextMode === 1 && state.mode === 0) {
          state.zFree = simTime * 1.15;
        }
        state.mode = nextMode;
        syncUI(); resetAccum(); render(false);
      });
    });

    panel.querySelectorAll("#viewSeg button").forEach((b) => {
      on(b, "click", () => {
        state.view = Number(b.dataset.view);
        state.yawOff = 0; state.pitchOff = 0; state.zoom = 1.0; state.zFree = 0;
        state.focusDist = (VIEW_PRESETS[state.view] || VIEW_PRESETS[0]).focus;
        syncUI(); resetAccum(); render(false);
      });
    });

    panel.querySelectorAll("#qualSeg button").forEach((b) => {
      on(b, "click", () => {
        state.qual = Number(b.dataset.qual);
        syncUI(); resize(); resetAccum(); render(false);
      });
    });

    on($("playBtn"), "click", () => {
      state.anim = !state.anim;
      syncUI();
      if (!state.anim) resetAccum();
    });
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
      render(false);
      keepSize = true;
      const info = await exportHiResPNG({
        canvas, gl, slug: "apollonian-crystal-tunnel", filename: stampName("apollonian-crystal-tunnel"),
        scale: 2,
        rebuild: (w, h) => { rebuildTargets(w, h); },
        render: () => { render(false); },
        restore: () => { keepSize = false; resize(); resetAccum(); render(false); },
      });
      toast("Saved PNG (" + info.width + "x" + info.height + ")");
    } catch (_) { toast("PNG export failed"); }
  }

  injectModePanel(host);
  updateHint(host);
  chrome = mountChrome(host, {
    signal,
    onMode: (m) => { visMode = m; resetAccum(); render(false); },
    onHeat: (v) => { heatOn = v; resetAccum(); render(false); },
    onToggleUI: () => setUIVisible(!uiVisible),
    getTelemetry: () => "05 APOLLONIAN  " + (["ART","MATH","DEBUG"][visMode]) +
      ((heatOn || visMode === 2) ? "  HEAT" : "") +
      "  inv " + state.invScale.toFixed(3) +
      "  disp " + state.dispersion.toFixed(2) +
      "  bloom " + state.bloom.toFixed(2) +
      "  f/" + state.aperture.toFixed(2) +
      "  focus " + state.focusDist.toFixed(2) +
      "  drs " + drs.scale().toFixed(2),
  });

  // Test / debug hook
  window.apollonian = {
    state,
    render: (step = false) => render(step),
    resetAccum,
    simTime: () => simTime,
    sampleCount: () => sampleCount,
    isFloatFbo: () => useFloatFbo,
    snapshot: () => { render(false); return canvas.toDataURL("image/png"); },
    glError: () => gl.getError(),
  };

  decodeHash();
  bindUI();
  syncUI();
  updateShowBtn();
  resize();
  render(false);
  bindCanvasInertia(canvas, inertia, signal);
  window.fractalsPerf = { accum: () => ({ n: sampleCount, max: MAX_SAMPLES }) };
  gpuLoop = createGpuLoop({
    alive: () => alive,
    frame,
    shouldHalt: () => gpuIdleReady({
      drs,
      animating: !!(state.anim && state.speed > 0 && state.mode === 0),
      interacting: dragging || keysHeld.size > 0,
      needsMore: sampleCount < MAX_SAMPLES,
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
        if (progMarch)  gl.deleteProgram(progMarch);
        if (progBloomH) gl.deleteProgram(progBloomH);
        if (progBloomV) gl.deleteProgram(progBloomV);
        if (progComp)   gl.deleteProgram(progComp);
        if (vao) gl.deleteVertexArray(vao);
        if (gl && !gl.isContextLost()) {
          const lose = gl.getExtension("WEBGL_lose_context");
          if (lose) lose.loseContext();
        }
        if (canvas) { canvas.width = 0; canvas.height = 0; }
      } catch (_) {}
      els.forEach((e) => e.remove());
      host.classList.remove("ui-hidden");
      if (window.apollonian && window.apollonian.state === state) delete window.apollonian;
    },
  };
}
