/* Tropical Polytope and p-adic Tree (18) - WebGL2 interactive raymarched viewer.
 * Plain ASCII. MIT, Copyright (c) 2026 Joseph Ball.
 */
import { PANEL_HTML } from "./panel.js?v=79";
import { createHashState } from "../hash-state.js?v=79";
import {
  createDrs, bindSliderScale, createGpuLoop, bindGpuWake, gpuIdleReady,
  createCameraInertia, bindCanvasInertia, noteGpuDraw, createAccum,
  nativeDpr, applyCanvasSize, bindStandardHotkeys, exportTiledPNG,
  stampName, toggleFullscreen, injectModePanel, mountChrome,
  updateHint, GLSL_HEAT, GLSL_AGX, halton2,
} from "../engine.js?v=79";
import { tropicalPadicMetrics, VIEW_PRESETS, viewPresetState, TROPICAL_SAMPLE } from "./math.js?v=79";

export { VIEW_PRESETS };


export const DEFAULTS = Object.freeze({
  "view": 0,
  "zoom": 1,
  "yawOff": 0,
  "pitchOff": 0,
  "anim": true,
  "speed": 0.35,
  "primeIdx": 1,
  "bend": 0.35,
  "depth": 4,
  "blend": 0.52,
  "pal": 1,
  "qual": 0
});

export function mount(host, opts = {}) {
  const MARKUP = `<canvas class="gl" aria-label="Tropical max-plus polyhedral complex and ultrametric p-adic Bruhat-Tits tree. Drag to orbit, scroll to zoom."></canvas>
<div class="viewer-bar">
  <button class="bar-btn back-btn" type="button" title="Back to the index (Esc)"><- index</button>
  <div class="bar-route"><span class="dim">fractals.desync.us</span><span class="sep">/</span><span class="route-slug">tropical-padic-tree</span></div>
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

  const VERT = "#version 300 es\n" +
    "void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }";

  const FRAG = `#version 300 es
precision highp float;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform vec3 uCamPos;
uniform vec3 uCamTarget;
uniform vec4 uParams;
uniform int uPal;
uniform int uQual;
uniform int uMode;
uniform int uHeat;
uniform vec2 uJitter;
uniform vec2 uTileOrigin;
uniform vec2 uFullRes;

${GLSL_HEAT}
${GLSL_AGX}

struct Pal {
  vec3 bg0;
  vec3 bg1;
  vec3 primary;
  vec3 accent;
  vec3 alert;
};

Pal getPal(int idx) {
  if (idx == 1) return Pal(vec3(0.05, 0.03, 0.01), vec3(0.14, 0.09, 0.03), vec3(0.95, 0.74, 0.34), vec3(1.00, 0.94, 0.76), vec3(0.98, 0.34, 0.24));
  if (idx == 2) return Pal(vec3(0.01, 0.04, 0.07), vec3(0.04, 0.14, 0.18), vec3(0.26, 0.88, 0.82), vec3(0.84, 0.98, 0.95), vec3(0.98, 0.42, 0.56));
  if (idx == 3) return Pal(vec3(0.02, 0.03, 0.08), vec3(0.08, 0.12, 0.28), vec3(0.42, 0.66, 0.98), vec3(0.84, 0.72, 1.00), vec3(1.00, 0.54, 0.28));
  return Pal(vec3(0.02, 0.03, 0.05), vec3(0.07, 0.10, 0.16), vec3(0.38, 0.86, 0.78), vec3(0.90, 0.70, 0.88), vec3(0.98, 0.38, 0.30));
}

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

mat2 rot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

float sdCapsule(vec3 p, vec3 a, vec3 b, float r) {
  vec3 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h) - r;
}

float sdTorus(vec3 p, vec2 t) {
  vec2 q = vec2(length(p.xz) - t.x, p.y);
  return length(q) - t.y;
}


vec4 mapScene(vec3 p) {
  float prime = uParams.x;
  float bend = clamp(uParams.y, -1.0, 1.0);
  float depth = clamp(uParams.z, 2.0, 6.0);
  float blend = clamp(uParams.w, 0.0, 1.0);

  // 1. Tropical max-plus polyhedral surface (5 affine ReLU faces; synced with math.js TROPICAL_COEFFS)
  float x = p.x, z = p.z;
  float t0 = x + z + bend * 0.25;
  float t1 = -x + 0.5 * z - 0.30;
  float t2 = 0.4 * x - z + 0.20;
  float t3 = -0.8 * x - 0.7 * z + 0.45 - bend * 0.20;
  float t4 = 0.15 + bend * 0.35;
  // Track the two largest values including exact ties so tied ridges yield gap 0
  float m1 = t0;
  float m2 = -1e9;
  if (t1 > m1) { m2 = m1; m1 = t1; } else if (t1 > m2) { m2 = t1; }
  if (t2 > m1) { m2 = m1; m1 = t2; } else if (t2 > m2) { m2 = t2; }
  if (t3 > m1) { m2 = m1; m1 = t3; } else if (t3 > m2) { m2 = t3; }
  if (t4 > m1) { m2 = m1; m1 = t4; } else if (t4 > m2) { m2 = t4; }
  float ridge = 1.0 - smoothstep(0.0, 0.16, m1 - m2);

  float ySurf = m1 * 0.55 - 0.75 - blend * 0.38;
  float polyWeight = 1.0 - blend;
  float polyRad = mix(0.25, 2.45, smoothstep(0.0, 0.85, polyWeight));
  float dPoly = max(abs(p.y - ySurf) - mix(0.025, 0.062, polyWeight), length(p.xz) - polyRad);
  if (blend > 0.995) dPoly += 2.0;

  // 2. Ultrametric (p+1)-valent p-adic Bruhat-Tits tree canopy
  float deg = prime + 1.0;
  float sector = 6.2831853 / deg;
  float treeLift = mix(-0.95, -0.22, blend);
  float treeReach = mix(0.28, 0.62, blend);
  float treeThick = mix(0.024, 0.064, blend);
  vec3 q = p - vec3(0.0, treeLift, 0.0);
  float scale = 1.0;
  float dTree = 9.0;
  float treeLvl = 0.0;
  for (int i = 0; i < 6; i++) {
    if (float(i) >= depth) break;
    float fi = float(i);
    float ang = all(equal(q.xz, vec2(0.0))) ? 0.0 : atan(q.z, q.x);
    float aFold = mod(ang + 0.5 * sector, sector) - 0.5 * sector;
    float r = length(q.xz);
    q.x = r * cos(aFold);
    q.z = r * sin(aFold);

    vec3 a = vec3(0.0, 0.0, 0.0);
    vec3 b = vec3(treeReach, 0.44 * mix(0.55, 1.08, blend), 0.0);
    float seg = sdCapsule(q, a, b, treeThick) / scale;
    float nd = (length(q - b) - treeThick * 1.55) / scale;
    float dt = min(seg, nd);
    if (dt < dTree) {
      dTree = dt;
      treeLvl = fi / max(depth, 1.0);
    }
    q = (q - b) * 1.46;
    q.xz = rot2(0.35 + fi * 0.28) * q.xz;
    scale *= 1.46;
  }
  if (blend < 0.005) dTree += 2.0;

  float dMin = dPoly;
  float colorT = (0.35 + 0.65 * ridge) * mix(0.55, 1.0, polyWeight);
  float alertT = ridge * 0.72 * mix(0.45, 1.0, polyWeight);
  float glowW = (0.45 + 0.55 * ridge) * mix(0.45, 1.0, polyWeight);

  if (dTree < dMin) {
    dMin = dTree;
    colorT = (1.0 - treeLvl * 0.75) * mix(0.45, 1.0, blend);
    alertT = treeLvl * 0.35 * blend;
    glowW = 0.75 * mix(0.35, 1.0, blend);
  }
  return vec4(dMin, colorT, alertT, glowW);
}


vec3 calcNormal(vec3 p) {
  vec2 e = vec2(0.0022, -0.0022);
  return normalize(
    e.xyy * mapScene(p + e.xyy).x +
    e.yyx * mapScene(p + e.yyx).x +
    e.yxy * mapScene(p + e.yxy).x +
    e.xxx * mapScene(p + e.xxx).x
  );
}

void main() {
  vec2 res = uFullRes.x > 0.5 ? uFullRes : uResolution;
  vec2 frag = gl_FragCoord.xy + uTileOrigin + uJitter;
  vec2 uv = (frag - 0.5 * res) / max(res.y, 1.0);

  vec3 ro = uCamPos;
  vec3 ta = uCamTarget;
  vec3 ww = normalize(ta - ro);
  vec3 uu = normalize(cross(ww, vec3(0.0, 1.0, 0.0)));
  vec3 vv = cross(uu, ww);
  vec3 rd = normalize(uv.x * uu + uv.y * vv + 1.55 * ww);

  Pal pal = getPal(uPal);
  vec3 bg = mix(pal.bg0, pal.bg1, clamp(uv.y + 0.55, 0.0, 1.0));
  vec3 col = bg;

  int maxSteps = (uQual == 0) ? 56 : (uQual == 1 ? 84 : 112);
  float t = 0.0;
  float tMax = 16.0;
  bool hit = false;
  vec3 hitMeta = vec3(0.0);
  int steps = 0;
  float glow = 0.0;

  for (int i = 0; i < 120; i++) {
    if (i >= maxSteps) break;
    steps = i + 1;
    vec3 p = ro + rd * t;
    vec4 d = mapScene(p);
    glow += exp(-max(d.x, 0.0) * 6.5) * 0.018 * (0.4 + 0.6 * d.z);
    if (d.x < 0.0022) {
      hit = true;
      hitMeta = d.yzw;
      break;
    }
    t += clamp(d.x * 0.82, 0.004, 0.45);
    if (t > tMax) break;
  }

  if (uHeat == 1 || uMode == 2) {
    float ht = float(steps) / float(max(maxSteps, 1));
    col = heatRamp(ht);
    fragColor = vec4(col, 1.0);
    return;
  }

  if (hit) {
    vec3 p = ro + rd * t;
    vec3 n = calcNormal(p);
    vec3 l1 = normalize(vec3(0.65, 0.85, 0.45));
    vec3 l2 = normalize(vec3(-0.75, 0.30, -0.55));
    float diff1 = max(dot(n, l1), 0.0);
    float diff2 = max(dot(n, l2), 0.0);
    float fres = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
    vec3 h1 = normalize(l1 - rd);
    float spec = pow(max(dot(n, h1), 0.0), 36.0);

    vec3 baseCol = mix(pal.primary, pal.accent, clamp(hitMeta.x, 0.0, 1.0));
    baseCol = mix(baseCol, pal.alert, clamp(hitMeta.y, 0.0, 1.0));

    if (uMode == 1) {
      vec3 mCol = mix(vec3(0.08, 0.14, 0.42), pal.primary, clamp(hitMeta.x, 0.0, 1.0));
      mCol = mix(mCol, vec3(1.0, 0.32, 0.22), clamp(hitMeta.y, 0.0, 1.0));
      col = mCol * (0.35 + 0.65 * diff1) + vec3(0.15) * fres;
    } else {
      col = baseCol * (0.14 + 0.78 * diff1 + 0.22 * diff2);
      col += pal.accent * spec * 0.85;
      col += mix(pal.primary, pal.alert, clamp(hitMeta.y, 0.0, 1.0)) * fres * 0.55;
      col = mix(col, bg, smoothstep(7.5, 15.5, t));
    }
  }

  col += mix(pal.primary, pal.alert, clamp(hitMeta.y, 0.0, 1.0)) * glow;
  if (uMode == 1) {
    col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  } else {
    col = agxTone(col * 1.12);
    vec2 q = frag / res - 0.5;
    col *= clamp(1.05 - 0.48 * dot(q, q), 0.60, 1.0);
  }
  fragColor = vec4(col, 1.0);
}
`;

  const PALETTES = [
  {
    "name": "Ultrametric Obsidian",
    "stops": [
      "#05080f",
      "#268a7a",
      "#60dcc8",
      "#ebb0dc"
    ]
  },
  {
    "name": "Tropical Gold",
    "stops": [
      "#140c03",
      "#8a5a12",
      "#ffd27a",
      "#ff7248"
    ]
  },
  {
    "name": "Bruhat Cyan",
    "stops": [
      "#031018",
      "#186478",
      "#68f0e4",
      "#ff7898"
    ]
  },
  {
    "name": "Amoeba Cobalt",
    "stops": [
      "#050818",
      "#204088",
      "#68a0ff",
      "#e888ff"
    ]
  }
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
  let program = null, vs = null, fs = null;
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
  if (program) gl.useProgram(program);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const U = {};
  ["uResolution","uTime","uCamPos","uCamTarget","uParams","uPal","uQual","uMode","uHeat","uJitter","uTileOrigin","uFullRes"]
    .forEach((n) => { U[n] = program ? gl.getUniformLocation(program, n) : null; });

  function isMobileViewport() {
    return window.innerWidth < 820 || (window.matchMedia && matchMedia("(pointer: coarse)").matches && window.innerWidth < 1100);
  }
  function isSoftwareGpu() {
    try {
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "") : "";
      return /swiftshader|llvmpipe|softpipe|software|microsoft basic render/i.test(renderer);
    } catch (_) { return false; }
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
  let dragActive = false;
  const keysHeld = new Set();

  function resize() {
    const dpr = effectiveDpr() * drs.scale();
    applyCanvasSize(canvas, gl, dpr);
  }
  on(window, "resize", () => { resize(); if (accum) accum.reset(); render(); });

  function getCamera() {
    const vp = VIEW_PRESETS[state.view] || VIEW_PRESETS[0];
    const yaw = vp.yaw + state.yawOff + simTime * 0.22;
    const pitch = clamp(vp.pitch + state.pitchOff, -1.25, 1.25);
    const dist = vp.dist / clamp(state.zoom, ZOOM_MIN, ZOOM_MAX);
    const cx = Math.cos(pitch) * Math.sin(yaw) * dist;
    const cy = Math.sin(pitch) * dist;
    const cz = Math.cos(pitch) * Math.cos(yaw) * dist;
    return { pos: [cx, cy, cz], target: [0, 0, 0] };
  }

  function render(optsRender) {
    if (!program || !alive) return;
    const isTile = !!(optsRender && optsRender.tile);
    if (!isTile) resize();
    const cam = getCamera();
    const drawFrame = () => {
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(U.uResolution, canvas.width, canvas.height);
      gl.uniform1f(U.uTime, simTime);
      gl.uniform3f(U.uCamPos, cam.pos[0], cam.pos[1], cam.pos[2]);
      gl.uniform3f(U.uCamTarget, cam.target[0], cam.target[1], cam.target[2]);
      const p4 = [[2, 3, 5][Math.round(state.primeIdx)] || 3, state.bend, state.depth, state.blend];
      gl.uniform4f(U.uParams, p4[0], p4[1], p4[2], p4[3]);
      gl.uniform1i(U.uPal, state.pal | 0);
      gl.uniform1i(U.uQual, effectiveQual());
      gl.uniform1i(U.uMode, visMode | 0);
      gl.uniform1i(U.uHeat, heatOn ? 1 : 0);
      gl.uniform2f(U.uJitter, jitter[0], jitter[1]);
      gl.uniform2f(U.uTileOrigin, isTile ? tile.x : 0, isTile ? tile.y : 0);
      gl.uniform2f(U.uFullRes, isTile ? tile.fullW : 0, isTile ? tile.fullH : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      noteGpuDraw();
    };
    const settle = !isTile && !interacting && drs.settled() && accum && !heatOn && visMode === 0 && !(state.anim && state.speed > 0);
    if (settle) {
      const s = accum.samples();
      jitter = s > 0 ? halton2(s + 1) : [0, 0];
      accum.captureCurr();
      drawFrame();
      accum.blendAndPresent();
      jitter = [0, 0];
    } else {
      jitter = [0, 0];
      if (!isTile) gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      drawFrame();
      if (accum && !isTile) accum.reset();
    }
  }

  let lastTs = 0;
  function frame(ts) {
    if (!alive) return;
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) * 0.001) : 0;
    lastTs = ts;
    let dirty = false;
    let zoomKey = false;
    if (state.anim && state.speed > 0) {
      simTime += dt * state.speed;
      dirty = true;
      interacting = true;
      drs.markInteract();
      if (accum) accum.reset();
    }
    if (keysHeld.has("ArrowUp")) {
      state.zoom = clamp(state.zoom * (1 + dt * 0.8), ZOOM_MIN, ZOOM_MAX);
      dirty = true;
      zoomKey = true;
      interacting = true;
      drs.markInteract();
      if (accum) accum.reset();
    }
    if (keysHeld.has("ArrowDown")) {
      state.zoom = clamp(state.zoom / (1 + dt * 0.8), ZOOM_MIN, ZOOM_MAX);
      dirty = true;
      zoomKey = true;
      interacting = true;
      drs.markInteract();
      if (accum) accum.reset();
    }
    if (!(state.anim && state.speed > 0) && !keysHeld.size && !dragActive && interacting) {
      interacting = false;
      drs.markSettle();
    }
    const wasSettled = drs.settled();
    drs.tick(ts);
    const justSettled = !wasSettled && drs.settled();
    if (dirty) {
      if (zoomKey) syncUI();
      render();
    } else if (justSettled) {
      render();
    } else if (!interacting && accum && accum.needsMore() && drs.settled() && !heatOn && visMode === 0) {
      render();
    }
  }

  const toastEl = host.querySelector(".toast");
  let toastTimer = 0;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 1800);
  }

  const reducedMotion = !!(opts.reducedMotion || (typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches));
  const hashDefaults = Object.assign({}, DEFAULTS, { anim: !reducedMotion });
  const hashState = createHashState({
    clock: { get: () => simTime, set: (t) => { simTime = t; } },
    defaults: hashDefaults,
    reducedMotion: reducedMotion,
    fields: [
      { key: "view", hash: "v", type: "int", min: 0, max: VIEW_PRESETS.length - 1 },
      { key: "primeIdx", hash: "pr", type: "int", min: 0, max: 2 },
      { key: "bend", hash: "bd", type: "float", min: -1, max: 1, digits: 2 },
      { key: "depth", hash: "d", type: "int", min: 2, max: 6 },
      { key: "blend", hash: "bl", type: "float", min: 0, max: 1, digits: 2 },
      { key: "zoom", hash: "z", type: "float", min: ZOOM_MIN, max: ZOOM_MAX, digits: 3 },
      { key: "yawOff", hash: "ya", type: "float", min: -6.2832, max: 6.2832, digits: 3 },
      { key: "pitchOff", hash: "pi", type: "float", min: -1.2, max: 1.2, digits: 3 },
      { key: "speed", hash: "os", type: "float", min: 0, max: 2.5, digits: 2 },
      { key: "anim", hash: "an", type: "bool" },
      { key: "pal", hash: "p", type: "int", min: 0, max: PALETTES.length - 1 },
      { key: "qual", hash: "q", type: "int", min: 0, max: 2 },
    ],
    getState: () => state,
    signal,
  });
  state = hashState.watch(state);
  hashState.listen(() => {
    if (!hashState.isLiveApply()) hashState.decode();
    if (accum) accum.reset();
    syncUI();
    resize();
    render();
    if (gpuLoop) gpuLoop.wake();
  }, signal);

  let lastSpeed = DEFAULTS.speed > 0 ? DEFAULTS.speed : 0.4;
  function togglePlay() {
    if (state.speed > 0) lastSpeed = state.speed;
    state.anim = !state.anim;
    if (state.anim && !(state.speed > 0)) state.speed = lastSpeed;
    if (!state.anim && !keysHeld.size && !dragActive) { interacting = false; drs.markSettle(); }
    syncUI(); hashState.schedule(); render(); if (gpuLoop) gpuLoop.wake();
  }

  function applyView(idx) {
    const i = clamp(idx | 0, 0, VIEW_PRESETS.length - 1);
    Object.assign(state, viewPresetState(i));
    if (accum) accum.reset();
    syncUI();
    hashState.schedule();
    render();
  }

  function resetView() {
    state.yawOff = 0;
    state.pitchOff = 0;
    state.zoom = 1.0;
    if (accum) accum.reset();
    syncUI();
    hashState.schedule();
    render();
  }

  function zoomToSlider(z) { return (Math.log(clamp(z, ZOOM_MIN, ZOOM_MAX)) - Math.log(ZOOM_MIN)) / (Math.log(ZOOM_MAX) - Math.log(ZOOM_MIN)); }
  function sliderToZoom(u) { return ZOOM_MIN * Math.pow(ZOOM_MAX / ZOOM_MIN, clamp(u, 0, 1)); }

  // Probe position lives in memory only (not in the URL hash or recipes).
  const probe = { probeX: TROPICAL_SAMPLE.x, probeY: TROPICAL_SAMPLE.y };

  function syncUI() {
    host.querySelectorAll("#viewSeg button").forEach((b) => {
      b.setAttribute("aria-pressed", Number(b.dataset.view) === state.view ? "true" : "false");
    });
    host.querySelectorAll("#qualSeg button").forEach((b) => {
      b.setAttribute("aria-pressed", Number(b.dataset.qual) === state.qual ? "true" : "false");
    });
    host.querySelectorAll("#palPresets button").forEach((b, i) => {
      b.setAttribute("aria-pressed", i === state.pal ? "true" : "false");
    });
    const playBtn = $("playBtn");
    if (playBtn) {
      playBtn.setAttribute("aria-pressed", state.anim ? "true" : "false");
      playBtn.textContent = state.anim ? "|| Pause" : "> Play";
    }
    
    const primes = [2, 3, 5];
    for (const [k, fmt] of [["primeIdx", (v) => "p=" + (primes[Math.round(v)] || 3)], ["bend", (v) => v.toFixed(2)], ["depth", (v) => String(Math.round(v))], ["blend", (v) => v.toFixed(2)]]) {
      const el = $(k); if (el) el.value = String(state[k]);
      const vl = host.querySelector('[data-val="' + k + '"]'); if (vl) vl.textContent = fmt(state[k]);
    }
    // Probe sliders are in-memory only: they never enter the URL hash or recipes.
    for (const k of ["probeX", "probeY"]) {
      const el = $(k); if (el) el.value = String(probe[k]);
      const vl = host.querySelector('[data-val="' + k + '"]'); if (vl) vl.textContent = probe[k].toFixed(2);
    }
    const probeOut = $("probeReadout");
    if (probeOut) {
      const pm = tropicalPadicMetrics([2, 3, 5][Math.round(state.primeIdx)] || 3, state.bend, state.depth, probe.probeX, probe.probeY);
      probeOut.textContent = "Probe (" + pm.sampleX.toFixed(2) + ", " + pm.sampleY.toFixed(2) + "): tropical value " + pm.tropicalValue.toFixed(3) + ", ridge gap " + pm.ridgeGap.toFixed(3) + ". Default sample is (0.42, -0.31). The probe is not saved in links or recipes.";
    }
    const ridge = $("ridgeResult");
    if (ridge) {
      const y = probe.probeY;
      const inLesson = state.bend === 0 && probe.probeX === 0.3 && y >= 0 && y <= 0.02;
      const left = 0.32 - y, right = 0.30 + y;
      const lead = y === 0.01 ? "The planes tie here. The maximum changes slope." :
        (y < 0.01 ? "The falling plane leads." : "The rising plane leads.");
      const message = inLesson ? "0.32 - Y = " + left.toFixed(3) + " and 0.30 + Y = " +
        right.toFixed(3) + ". " + lead : "Each sample sets Bend, X and Y. Reset All restores the original probe.";
      if (ridge.textContent !== message) ridge.textContent = message;
    }
    const zEl = $("zoom");
    if (zEl) zEl.value = String(zoomToSlider(state.zoom));
    const zVal = host.querySelector('[data-val="zoom"]');
    if (zVal) zVal.textContent = state.zoom.toFixed(2) + "x";
    const sEl = $("speed");
    if (sEl) sEl.value = String(state.speed);
    const sVal = host.querySelector('[data-val="speed"]');
    if (sVal) sVal.textContent = state.speed.toFixed(2);
    const pEl = $("primeIdx");
    if (pEl) pEl.setAttribute("aria-valuetext", "p=" + (primes[Math.round(state.primeIdx)] || 3));
    if (chrome) chrome.paintTelemetry();
    try { window.dispatchEvent(new Event("fractals-sync-ui")); } catch (_) {}
  }

  function bindUI() {
    const palWrap = $("palPresets");
    if (palWrap) {
      palWrap.replaceChildren();
      PALETTES.forEach((p, i) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "pal-chip";
        b.setAttribute("aria-pressed", i === state.pal ? "true" : "false");
        const sw = document.createElement("span");
        sw.className = "sw";
        sw.style.background = "linear-gradient(90deg," + p.stops.join(",") + ")";
        const lbl = document.createElement("span");
        lbl.textContent = p.name;
        b.appendChild(sw);
        b.appendChild(lbl);
        on(b, "click", () => { state.pal = i; if (accum) accum.reset(); syncUI(); hashState.schedule(); render(); });
        palWrap.appendChild(b);
      });
    }
    host.querySelectorAll("#viewSeg button").forEach((b) => {
      on(b, "click", () => applyView(Number(b.dataset.view)));
    });
    host.querySelectorAll("#qualSeg button").forEach((b) => {
      on(b, "click", () => { state.qual = Number(b.dataset.qual); resize(); if (accum) accum.reset(); syncUI(); hashState.schedule(); render(); });
    });
    
    host.querySelectorAll("[data-ridge-y]").forEach((button) => {
      on(button, "click", () => {
        probe.probeX = 0.30;
        probe.probeY = Number(button.dataset.ridgeY);
        const bend = $("bend");
        bend.value = "0";
        bend.dispatchEvent(new Event("input", { bubbles: true }));
      });
    });
    for (const k of ["probeX", "probeY"]) {
      const el = $(k);
      if (el) on(el, "input", () => { probe[k] = Number(el.value); syncUI(); });
    }
    for (const k of ["primeIdx", "bend", "depth", "blend"]) {
      const el = $(k);
      if (el) on(el, "input", () => { state[k] = Number(el.value); if (accum) accum.reset(); syncUI(); hashState.schedule(); render(); });
    }
    const zEl = $("zoom");
    if (zEl) on(zEl, "input", () => { state.zoom = sliderToZoom(Number(zEl.value)); if (accum) accum.reset(); syncUI(); hashState.schedule(); render(); });
    const sEl = $("speed");
    if (sEl) on(sEl, "input", () => { state.speed = Number(sEl.value); if (state.speed > 0) lastSpeed = state.speed; syncUI(); hashState.schedule(); if (gpuLoop) gpuLoop.wake(); });
    const playBtn = $("playBtn");
    if (playBtn) on(playBtn, "click", togglePlay);
    const rvBtn = $("resetViewBtn");
    if (rvBtn) on(rvBtn, "click", () => { resetView(); toast("View reset"); });
    const rAll = $("resetBtn");
    if (rAll) on(rAll, "click", () => {
      Object.assign(state, hashDefaults);
      probe.probeX = TROPICAL_SAMPLE.x;
      probe.probeY = TROPICAL_SAMPLE.y;
      if (reducedMotion) { state.anim = false; state.speed = 0; }
      simTime = 0;
      if (!(state.anim && state.speed > 0) && !keysHeld.size && !dragActive) { interacting = false; drs.markSettle(); }
      if (accum) accum.reset(); resize(); syncUI(); hashState.schedule(); render();
      if (gpuLoop) gpuLoop.wake();
      toast("Reset to defaults");
    });
    const shotBtn = $("shotBtn");
    if (shotBtn) on(shotBtn, "click", () => saveHiRes());
    const copyBtn = $("copyBtn");
    if (copyBtn) on(copyBtn, "click", () => hashState.copyLink(copyBtn));
    const colBtn = $("collapseBtn");
    if (colBtn) on(colBtn, "click", () => setCollapsed(!host.querySelector("#panel").classList.contains("collapsed")));

    let drag = null;
    on(canvas, "pointerdown", (e) => {
      if (e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      drag = { x: e.clientX, y: e.clientY };
      dragActive = true;
      interacting = true;
      drs.markInteract();
    });
    on(canvas, "pointermove", (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      drag = { x: e.clientX, y: e.clientY };
      state.yawOff -= dx * 0.0065;
      state.pitchOff = clamp(state.pitchOff + dy * 0.0055, -1.2, 1.2);
      if (accum) accum.reset();
      render();
    });
    const endDrag = () => {
      if (drag) {
        drag = null;
        dragActive = false;
        if (!keysHeld.size && !(state.anim && state.speed > 0)) {
          interacting = false;
          drs.markSettle();
        }
        hashState.schedule();
        if (gpuLoop) gpuLoop.wake();
      }
    };
    on(canvas, "pointerup", endDrag);
    on(canvas, "pointercancel", endDrag);
    on(canvas, "wheel", (e) => {
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.0012);
      state.zoom = clamp(state.zoom * factor, ZOOM_MIN, ZOOM_MAX);
      if (accum) accum.reset();
      syncUI();
      hashState.schedule();
      render();
    }, { passive: false });
  }

  function updateShowBtn() {
    const sb = $("showBtn");
    if (sb) sb.textContent = uiVisible ? "[ hide ]" : "[ controls ]";
  }
  function setUIVisible(v) {
    uiVisible = !!v;
    host.classList.toggle("ui-hidden", !uiVisible);
    updateShowBtn();
  }
  function setCollapsed(c) {
    const panel = $("panel");
    if (!panel) return;
    panel.classList.toggle("collapsed", !!c);
    const b = $("collapseBtn");
    if (b) {
      b.setAttribute("aria-expanded", String(!c));
      b.querySelector(".chev").textContent = c ? "[+]" : "[-]";
    }
  }

  async function saveHiRes() {
    try {
      const info = await exportTiledPNG({
        canvas, gl, slug: "tropical-padic-tree",
        filename: stampName("tropical-padic-tree"),
        renderTile: (t) => { tile = { x: t.tileX, y: t.tileY, fullW: t.fullW, fullH: t.fullH }; render({ tile: true }); },
        restore: () => { tile = { x: 0, y: 0, fullW: 0, fullH: 0 }; resize(); render(); },
      });
      toast("Saved PNG (" + info.width + "x" + info.height + ")");
    } catch (_) { toast("PNG export failed"); }
  }

  bindStandardHotkeys({
    signal,
    onSpace: () => togglePlay(),
    onR: () => { resetView(); toast("View reset"); },
    onH: () => { setUIVisible(!uiVisible); },
    onF: () => { toggleFullscreen(host); },
    onM: () => { if (chrome) chrome.cycleMode(); },
    onD: () => { if (chrome) chrome.toggleHeat(); },
    onC: () => { hashState.copyLink($("copyBtn")); },
    onS: () => { saveHiRes(); },
    onExtra: (e) => {
      if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); keysHeld.add(e.key); interacting = true; drs.markInteract(); return; }
      if (e.key.toLowerCase() === "v") { applyView((state.view + 1) % VIEW_PRESETS.length); toast("View: " + VIEW_PRESETS[state.view].name); }
    },
  });
  on(window, "keyup", (e) => {
    const hadZoomKey = keysHeld.delete(e.key) && (e.key === "ArrowUp" || e.key === "ArrowDown");
    if (!keysHeld.size && !dragActive && !(state.anim && state.speed > 0)) {
      interacting = false;
      drs.markSettle();
    }
    if (hadZoomKey) {
      hashState.schedule();
      if (gpuLoop) gpuLoop.wake();
    }
  });
  on(window, "blur", () => {
    const hadKeys = keysHeld.size > 0;
    keysHeld.clear();
    dragActive = false;
    if (!(state.anim && state.speed > 0)) {
      interacting = false;
      drs.markSettle();
    }
    if (hadKeys) {
      hashState.schedule();
      if (gpuLoop) gpuLoop.wake();
    }
  });

  injectModePanel(host);
  updateHint(host);
  chrome = mountChrome(host, {
    signal,
    onMode: (m) => { visMode = m; syncUI(); render(); },
    onHeat: (v) => { heatOn = v; if (accum) accum.reset(); syncUI(); render(); },
    onToggleUI: () => setUIVisible(!uiVisible),
    getTelemetry: () => {
      
      const p = [2, 3, 5][Math.round(state.primeIdx)] || 3;
      const m = tropicalPadicMetrics(p, state.bend, state.depth, probe.probeX, probe.probeY);
      return "18 Tropical & p-adic  " + (["ART","MATH","DEBUG"][visMode]) +
        "  p=" + m.prime + " deg=" + m.branchDegree + " abstractNodes=" + m.treeNodes +
        "  probe=(" + m.sampleX.toFixed(2) + "," + m.sampleY.toFixed(2) + ") value=" + m.tropicalValue.toFixed(3) +
        "  ridgeGap=" + m.ridgeGap.toFixed(3) +
        "  ultrametric=" + (m.ultrametricOk ? "OK" : "FAIL");
    },
  });
  chrome.setTelemetry(true);

  hashState.decode();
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
  on($("showBtn"), "click", () => setUIVisible(true));

  return {
    canvas, state, render, setUIVisible,
    unmount() {
      if (!alive) return;
      alive = false;
      if (gpuLoop) gpuLoop.stop();
      inertia.stop();
      if (window.fractalsPerf) window.fractalsPerf = null;
      ac.abort();
      clearTimeout(toastTimer);
      hashState.dispose();
      try {
        if (accum) accum.dispose();
        if (program) gl.deleteProgram(program);
        gl.deleteVertexArray(vao);
        if (gl && !gl.isContextLost()) {
          const lose = gl.getExtension("WEBGL_lose_context");
          if (lose) lose.loseContext();
        }
        if (canvas) { canvas.width = 0; canvas.height = 0; }
      } catch (_) {}
      els.forEach((e) => e.remove());
      host.classList.remove("ui-hidden");
    },
  };
}
